'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { migrate } = require('../server/database/migrate');
const { createSqliteAiUsageStore } = require('../server/ai/usageStore');

const LIMITS = Object.freeze({ userPerMinute: 2, userPerDay: 3, scopePerMinute: 4, scopePerDay: 5, maxConcurrentPerScope: 2 });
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
  return { scope: SCOPE, userId, reservationId: `reservation-${sequence}`, now, leaseExpiresAt: new Date(now.getTime() + leaseMs), limits };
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


