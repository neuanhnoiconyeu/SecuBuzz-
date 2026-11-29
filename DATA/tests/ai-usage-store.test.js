'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { migrate } = require('../server/database/migrate');
const { createSqliteAiUsageStore } = require('../server/ai/usageStore');

const LIMITS = Object.freeze({ userPerMinute: 2, userPerDay: 3, scopePerMinute: 4, scopePerDay: 5, scopeTokensPerMinute: 250000, maxConcurrentPerScope: 2 });
const SCOPE = 'test:gemini-3.5-flash-lite';

function fresh() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  migrate(db);
  for (const id of ['u1', 'u2', 'u3', 'u4', 'day-user', 'exp-user']) db.prepare('INSERT INTO Users(user_id,username,display_name) VALUES(?,?,?)').run(id, id, id);
  return { db, store: createSqliteAiUsageStore(db) };
}
let sequence = 0;
function request(userId, now, { leaseMs = 30_000, limits = LIMITS } = {}) {
  sequence += 1;
  return { scope: SCOPE, userId, reservationId: `reservation-${sequence}`, now, leaseExpiresAt: new Date(now.getTime() + leaseMs), limits, estimatedInputTokens: 1, reservedInputTokens: 1 };
}

test('durable AI usage: reservations, concurrency, refusals and release', async () => {
  const { store } = fresh();
  const t0 = new Date('2026-11-26T12:00:00Z');
  const r1 = request('u1', t0);
  const first = await store.reserve(r1);
  assert.equal(first.status, 'reserved');
  // A user holds one lease at a time; a refusal must not change counters.
  assert.equal((await store.reserve(request('u1', t0))).status, 'user_busy');
  await store.release(SCOPE, r1.reservationId);
  const r2 = request('u1', t0);
  const second = await store.reserve(r2);
  assert.equal(second.status, 'reserved');
  // Two events were counted; the per-minute limit is independent of lease release.
  await store.release(SCOPE, r2.reservationId);
  assert.equal((await store.reserve(request('u1', t0))).status, 'user_minute');
  // Scope concurrency: two distinct users occupy both leases.
  assert.equal((await store.reserve(request('u2', t0))).status, 'reserved');
  assert.equal((await store.reserve(request('u3', t0))).status, 'reserved');
  assert.equal((await store.reserve(request('u4', t0))).status, 'scope_busy');
});

test('durable AI usage: per-minute and Pacific-day windows reset correctly', async () => {
  const { store } = fresh();
  const t0 = new Date('2026-11-26T12:00:00Z');
  const d1 = request('day-user', t0);
  await store.reserve(d1);
  await store.release(SCOPE, d1.reservationId);
  const d2 = request('day-user', t0);
  await store.reserve(d2);
  await store.release(SCOPE, d2.reservationId);
  // Minute window blocks a third request inside the same minute.
  assert.equal((await store.reserve(request('day-user', new Date(t0.getTime() + 30_000)))).status, 'user_minute');
  // After the window advances, the third daily event is allowed; the fourth exceeds userPerDay.
  const d3 = request('day-user', new Date(t0.getTime() + 61_000));
  const third = await store.reserve(d3);
  assert.equal(third.status, 'reserved');
  await store.release(SCOPE, d3.reservationId);
  assert.equal((await store.reserve(request('day-user', new Date(t0.getTime() + 122_000)))).status, 'user_day');
});

test('durable AI usage: expired leases do not block and events stay bounded', async () => {
  const { db, store } = fresh();
  const t0 = new Date('2026-11-26T12:00:00Z');
  const leased = await store.reserve(request('exp-user', t0, { leaseMs: 1 }));
  assert.equal(leased.status, 'reserved');
  // The lease is expired after two seconds: it is pruned (crash safety) and does not block the user.
  assert.equal((await store.reserve(request('exp-user', new Date(t0.getTime() + 2_000)))).status, 'reserved');
  const oldest = db.prepare('SELECT min(at_ms) AS oldest FROM AiUsageEvents').get();
  assert.equal(oldest.oldest, t0.getTime());
  // Advancing beyond the 25 h retention prunes the old event rows.
  await store.reserve(request('exp-user', new Date(t0.getTime() + 26 * 3_600_000)));
  const retained = db.prepare('SELECT min(at_ms) AS oldest FROM AiUsageEvents').get();
  assert.ok(retained.oldest >= t0.getTime() + 3_600_000, 'old events must be pruned');
});

test('durable AI usage: consent nonces are single-use, expire and survive a restart', async () => {
  const { db, store } = fresh();
  const t0 = new Date('2026-11-26T12:00:00Z');
  const expires = new Date(t0.getTime() + 60_000);
  assert.equal(await store.consumeConsentNonce(SCOPE, 'nonce-1', expires, t0), true);
  assert.equal(await store.consumeConsentNonce(SCOPE, 'nonce-1', expires, t0), false);
  // A new process instance over the same database still refuses the consumed nonce.
  const restarted = createSqliteAiUsageStore(db);
  assert.equal(await restarted.consumeConsentNonce(SCOPE, 'nonce-1', expires, t0), false);
  // After expiry the nonce is pruned and may be issued again.
  assert.equal(await restarted.consumeConsentNonce(SCOPE, 'nonce-1', new Date(t0.getTime() + 120_000), new Date(t0.getTime() + 61_000)), true);
});

test('confirmed K4 Free Tier request limits persist across store instances', async () => {
  const { db, store } = fresh();
  const limits = { userPerMinute: 3, userPerDay: 25, scopePerMinute: 15, scopePerDay: 500, scopeTokensPerMinute: 250000, maxConcurrentPerScope: 2 };
  const t0 = new Date('2026-11-26T12:00:00Z');
  for (let index = 0; index < 20; index += 1) {
    const id = `quota-user-${index}`;
    db.prepare('INSERT INTO Users(user_id,username,display_name) VALUES(?,?,?)').run(id, id, id);
  }
  let accepted = 0;
  for (let minute = 0; minute < 34; minute += 1) {
    const now = new Date(t0.getTime() + minute * 61_000);
    for (let slot = 0; slot < 15 && accepted < 500; slot += 1) {
      const userId = `quota-user-${accepted % 20}`;
      const item = request(userId, now, { limits });
      assert.equal((await store.reserve(item)).status, 'reserved');
      await store.release(SCOPE, item.reservationId);
      accepted += 1;
    }
    if (minute === 0) {
      assert.equal((await store.reserve(request('u1', now, { limits }))).status, 'scope_minute');
      assert.equal(db.prepare('SELECT count(*) AS total FROM AiUsageEvents').get().total, 15);
    }
  }
  assert.equal(accepted, 500);
  const restarted = createSqliteAiUsageStore(db);
  const later = new Date(t0.getTime() + 34 * 61_000);
  assert.equal((await restarted.reserve(request('u1', later, { limits }))).status, 'scope_day');
  assert.equal(db.prepare('SELECT count(*) AS total FROM AiUsageEvents').get().total, 500);
  assert.equal(db.prepare('SELECT count(*) AS total FROM AiUsageEvents WHERE user_id = ?').get('quota-user-0').total, 25);
  assert.equal((await restarted.reserve(request('quota-user-0', later, { limits: { ...limits, scopePerDay: 501 } }))).status, 'user_day');
  assert.equal(db.prepare('SELECT count(*) AS total FROM AiUsageEvents').get().total, 500);
});

test('input TPM admits 249999 and 250000 exactly, refuses 250001 and survives restart', async () => {
  const { db, store } = fresh();
  const limits = { ...LIMITS, userPerMinute: 10, scopePerMinute: 10, scopeTokensPerMinute: 250000 };
  const now = new Date('2026-11-26T12:00:00Z');
  const first = { ...request('u1', now, { limits }), estimatedInputTokens: 249999, reservedInputTokens: 249999 };
  assert.equal((await store.reserve(first)).status, 'reserved');
  await store.release(SCOPE, first.reservationId);
  const second = request('u2', now, { limits });
  assert.equal((await createSqliteAiUsageStore(db).reserve(second)).status, 'reserved');
  await store.release(SCOPE, second.reservationId);
  assert.equal((await store.reserve(request('u3', now, { limits }))).status, 'scope_tokens');
  const tooLarge = { ...request('u3', now, { limits }), estimatedInputTokens: 250001, reservedInputTokens: 250001 };
  await assert.rejects(store.reserve(tooLarge), /Invalid AI input-token reservation/);
  assert.equal(db.prepare('SELECT count(*) AS total FROM AiUsageEvents').get().total, 2);
  const later = new Date(now.getTime() + 60001);
  assert.equal((await createSqliteAiUsageStore(db).reserve(request('u3', later, { limits }))).status, 'reserved');
});

test('parallel workers atomically reserve input TPM and retain debits after lease expiry', async () => {
  const { db, store } = fresh();
  const other = createSqliteAiUsageStore(db);
  const now = new Date('2026-11-26T12:00:00Z');
  const limits = { ...LIMITS, maxConcurrentPerScope: 2, scopeTokensPerMinute: 250000 };
  const a = { ...request('u1', now, { limits, leaseMs: 1 }), estimatedInputTokens: 125000, reservedInputTokens: 125000 };
  const b = { ...request('u2', now, { limits, leaseMs: 1 }), estimatedInputTokens: 125000, reservedInputTokens: 125000 };
  const results = await Promise.all([store.reserve(a), other.reserve(b)]);
  assert.deepEqual(results.map(result => result.status), ['reserved', 'reserved']);
  const third = request('u3', new Date(now.getTime() + 2), { limits });
  assert.equal((await other.reserve(third)).status, 'scope_tokens');
  assert.equal(db.prepare('SELECT sum(reserved_input_tokens) AS total FROM AiUsageEvents').get().total, 250000);
});

test('usage reconciliation is idempotent, never refunds, and conflicting counts fail closed across restart', async () => {
  const { db, store } = fresh();
  const now = new Date('2026-11-26T12:00:00Z');
  const limits = { ...LIMITS, scopeTokensPerMinute: 250000 };
  const r = { ...request('u1', now, { limits }), estimatedInputTokens: 100, reservedInputTokens: 250000 };
  assert.equal((await store.reserve(r)).status, 'reserved');
  assert.equal((await store.reconcile(SCOPE, r.reservationId, 100, now)).status, 'recorded');
  assert.equal((await createSqliteAiUsageStore(db).reconcile(SCOPE, r.reservationId, 100, now)).status, 'already');
  await store.release(SCOPE, r.reservationId);
  assert.equal((await store.reserve(request('u2', now, { limits }))).status, 'scope_tokens', 'reported usage cannot refund reservation');
  assert.equal((await store.reconcile(SCOPE, r.reservationId, 101, now)).status, 'invariant');
  assert.equal((await createSqliteAiUsageStore(db).reserve(request('u2', new Date(now.getTime() + 60001), { limits }))).status, 'quota_invariant');
  assert.equal(db.prepare('SELECT actual_input_tokens, token_state FROM AiUsageEvents WHERE reservation_id=?').get(r.reservationId).actual_input_tokens, 100);
});

test('unknown usage, actual over reservation, missing events and clock reversal fail conservatively', async () => {
  for (const mode of ['unknown', 'over', 'missing', 'clock']) {
    const { db, store } = fresh();
    const now = new Date('2026-11-26T12:00:00Z');
    const item = { ...request('u1', now), estimatedInputTokens: 10, reservedInputTokens: 100 };
    assert.equal((await store.reserve(item)).status, 'reserved');
    if (mode === 'unknown') {
      assert.equal((await store.reconcile(SCOPE, item.reservationId, null, now)).status, 'recorded');
      assert.equal((await store.reconcile(SCOPE, item.reservationId, null, now)).status, 'already');
      assert.equal(db.prepare('SELECT token_state FROM AiUsageEvents WHERE reservation_id=?').get(item.reservationId).token_state, 'unknown');
      assert.equal(db.prepare('SELECT count(*) AS total FROM AiQuotaInvariantFailures').get().total, 0);
    } else {
      if (mode === 'over') assert.equal((await store.reconcile(SCOPE, item.reservationId, 101, now)).status, 'invariant');
      if (mode === 'missing') assert.equal((await store.reconcile(SCOPE, 'not-an-event', null, now)).status, 'missing');
      if (mode === 'clock') assert.equal((await store.reserve(request('u2', new Date(now.getTime() - 1)))).status, 'quota_invariant');
      assert.equal((await createSqliteAiUsageStore(db).reserve(request('u2', new Date(now.getTime() + 1)))).status, 'quota_invariant');
      assert.equal(db.prepare('SELECT count(*) AS total FROM AiQuotaInvariantFailures').get().total, 1);
    }
  }
});

test('preflight attempts are durable and bounded independently of generation, with no text storage', async () => {
  const { db, store } = fresh();
  const now = new Date('2026-11-26T12:00:00Z');
  const limits = { ...LIMITS, userPerMinute: 2, scopePerMinute: 4 };
  assert.equal((await store.admitPreflight(SCOPE, 'u1', now, limits)).status, 'reserved');
  assert.equal((await createSqliteAiUsageStore(db).admitPreflight(SCOPE, 'u1', now, limits)).status, 'reserved');
  assert.equal((await store.admitPreflight(SCOPE, 'u1', now, limits)).status, 'user_minute');
  assert.equal(db.prepare('SELECT count(*) AS total FROM AiUsageEvents').get().total, 0);
  for (const table of ['AiUsageEvents', 'AiTokenPreflights', 'AiQuotaInvariantFailures']) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name);
    assert.ok(cols.every(col => !/prompt|response|credential|secret|api_key|body|content/i.test(col)), table);
  }
});


