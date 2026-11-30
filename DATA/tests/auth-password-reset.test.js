'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { httpGroupFixture, createClock, PASSWORD } = require('./support/groups');
const { createCapturePasswordResetMailer } = require('../server/auth/email');

function tokenFrom(url) {
  const parsed = new URL(url);
  assert.equal(parsed.pathname, '/reset-password');
  const token = parsed.searchParams.get('token');
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  return token;
}

async function post(browser, path, body) {
  const csrf = await browser.csrf();
  return browser.request(path, { method: 'POST', body, headers: { 'X-CSRF-Token': csrf } });
}

async function boot(t, overrides = {}) {
  const clock = createClock();
  const mailer = createCapturePasswordResetMailer();
  const f = await httpGroupFixture(t, {
    createGroup: false, clock, passwordResetMailer: mailer,
    env: { PASSWORD_RESET_TTL_SECONDS: '300', PASSWORD_RESET_APP_ORIGIN: 'http://localhost:3000', ...(overrides.env || {}) },
    ...overrides,
  });
  const email = `${f.actors.member.username}@example.test`;
  return { f, clock, mailer, email };
}

test('forgot-password is generic, does not leak tokens, and reset enforces the 8-character policy', async t => {
  const { f, mailer, email } = await boot(t);
  const publicBrowser = f.actors.unauthenticated.browser;

  const existing = await post(publicBrowser, '/api/auth/forgot-password', { email });
  assert.equal(existing.status, 200);
  assert.deepEqual(existing.body, { status: 'accepted' });
  assert.equal(JSON.stringify(existing.body).includes('token'), false);
  assert.equal(mailer.deliveries.length, 1);
  const token = tokenFrom(mailer.deliveries[0].resetUrl);

  const missing = await post(publicBrowser, '/api/auth/forgot-password', { email: 'nobody@example.test' });
  assert.equal(missing.status, 200);
  assert.deepEqual(missing.body, { status: 'accepted' });
  assert.equal(mailer.deliveries.length, 1, 'no delivery for a nonexistent account');

  // Seven characters are rejected and the token is not consumed.
  const short = await post(publicBrowser, '/api/auth/reset-password', { token, password: 'abcdefg' });
  assert.equal(short.status, 400);
  assert.deepEqual(short.body.fields, ['password']);

  // Exactly eight characters are accepted.
  const reset = await post(publicBrowser, '/api/auth/reset-password', { token, password: 'abcdefgh' });
  assert.equal(reset.status, 200);
  assert.deepEqual(reset.body, { status: 'reset' });

  // The old password no longer works and the new one does.
  assert.equal((await f.browser().login(f.actors.member.username, PASSWORD)).status, 401);
  assert.equal((await f.browser().login(f.actors.member.username, 'abcdefgh')).status, 200);

  // The previously authenticated session is revoked by the password change.
  assert.equal((await f.actors.member.browser.request('/api/auth/me')).status, 401);

  // The token is single-use.
  const reuse = await post(publicBrowser, '/api/auth/reset-password', { token, password: 'abcdefgh' });
  assert.equal(reuse.status, 400);
  assert.equal(reuse.body.code, 'INVALID_RESET_TOKEN');
});

test('expired, invalid and concurrent reset tokens fail safely', async t => {
  const { f, clock, mailer, email } = await boot(t);
  const publicBrowser = f.actors.unauthenticated.browser;

  assert.equal((await post(publicBrowser, '/api/auth/forgot-password', { email })).status, 200);
  const token = tokenFrom(mailer.deliveries[0].resetUrl);

  const invalid = await post(publicBrowser, '/api/auth/reset-password', { token: 'A'.repeat(43), password: 'abcdefgh' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.code, 'INVALID_RESET_TOKEN');

  clock.advance(301_000);
  const expired = await post(publicBrowser, '/api/auth/reset-password', { token, password: 'abcdefgh' });
  assert.equal(expired.status, 400);
  assert.equal(expired.body.code, 'INVALID_RESET_TOKEN');

  // Fresh token, consumed concurrently by two independent clients: exactly one succeeds.
  assert.equal((await post(publicBrowser, '/api/auth/forgot-password', { email })).status, 200);
  const concurrent = tokenFrom(mailer.deliveries.at(-1).resetUrl);
  const first = f.browser(); const second = f.browser();
  const results = await Promise.all([
    post(first, '/api/auth/reset-password', { token: concurrent, password: 'winner111' }),
    post(second, '/api/auth/reset-password', { token: concurrent, password: 'winner222' }),
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
});

test('forgot-password is rate limited and email delivery failure stays generic', async t => {
  const failing = { configured: true, send: async () => { throw new Error('provider down'); } };
  const counts = new Map();
  const limiter = { consume(buckets) { for (const bucket of buckets) { if (!bucket.key.startsWith('forgot:')) continue; const next = (counts.get(bucket.key) || 0) + 1; counts.set(bucket.key, next); if (next > bucket.limit) return { allowed: false, retryAfterSeconds: 60 }; } return { allowed: true }; } };
  const { f, email } = await boot(t, { passwordResetMailer: failing, limiter });
  const publicBrowser = f.actors.unauthenticated.browser;
  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push((await post(publicBrowser, '/api/auth/forgot-password', { email })).status);
  assert.ok(statuses.includes(429), 'per-email/per-source limit applies');
  assert.ok(statuses.filter(status => status === 200).length >= 1, 'delivery failure never changes the public result');
});

test('a reset token survives a server restart until it expires', async t => {
  const { f, mailer, email } = await boot(t);
  assert.equal((await post(f.actors.unauthenticated.browser, '/api/auth/forgot-password', { email })).status, 200);
  const token = tokenFrom(mailer.deliveries[0].resetUrl);
  const restarted = await f.anotherServer();
  const reset = await post(restarted, '/api/auth/reset-password', { token, password: 'restart8' });
  assert.equal(reset.status, 200);
  assert.equal((await restarted.login(f.actors.member.username, 'restart8')).status, 200);
});




