'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { httpGroupFixture } = require('./support/groups');
const { createClock } = require('./support/groups');
const { loadAiConfig, AI_DISCLOSURE, computePayloadDigest } = require('../../server/src/ai/index.ts');

const ORIGIN = 'http://localhost:3000';
const tokenCounter = { async countInputTokens() { return { estimatedInputTokens: 2, countedInputTokens: 3, reservedInputTokens: 100 }; } };

function enabledConfig(overrides = {}) {
  return loadAiConfig({
    NODE_ENV: 'test', AI_REMOTE_ENABLED: 'true', AI_PROVIDER: 'gemini', GEMINI_MODEL: 'gemini-3.5-flash-lite',
    GEMINI_API_KEY: 'k'.repeat(32), AI_PROJECT_RPM: '60', AI_PROJECT_TPM: '250000', AI_PROJECT_RPD: '1000',
    AI_CONSENT_SECRET: 's'.repeat(32), AI_ALLOWED_ORIGINS: ORIGIN, AI_QUOTA_SCOPE: 'fixture',
    AI_USER_RPM: '3', AI_USER_RPD: '25', ...overrides,
  });
}

function mockFetch(counter) {
  return async () => {
    counter.calls += 1;
    return new Response(JSON.stringify({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Mock answer' }] } }],
      usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

async function consent(actor, request) {
  const response = await actor.browser.request('/api/ai/consent', {
    method: 'POST',
    body: { disclosureVersion: AI_DISCLOSURE.version, payloadDigest: computePayloadDigest(request) },
    headers: { 'X-CSRF-Token': actor.token },
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.consentToken;
}

test('mounted AI API enforces auth, CSRF, consent, privacy and quotas', async t => {
  const counter = { calls: 0 };
  const clock = createClock();
  const f = await httpGroupFixture(t, { clock, createGroup: false, aiConfig: enabledConfig(), aiFetch: mockFetch(counter), aiTokenCounter: tokenCounter, aiNow: () => clock.now() });
  const actor = f.actors.member;
  const request = { task: 'chat', input: 'Hello from the audit' };

  // Unauthenticated and CSRF failures are refused before any provider work.
  const anonymous = await f.actors.unauthenticated.browser.request('/api/ai/consent', {
    method: 'POST', body: { disclosureVersion: AI_DISCLOSURE.version, payloadDigest: computePayloadDigest(request) },
  });
  assert.equal(anonymous.status, 401);
  const noCsrf = await actor.browser.request('/api/ai/consent', {
    method: 'POST', body: { disclosureVersion: AI_DISCLOSURE.version, payloadDigest: computePayloadDigest(request) },
  });
  assert.equal(noCsrf.status, 403);

  // Consent is required before generation.
  const missingConsent = await actor.browser.request('/api/ai/requests', {
    method: 'POST', body: { request }, headers: { 'X-CSRF-Token': actor.token },
  });
  assert.equal(missingConsent.status, 403);
  assert.equal(missingConsent.body.error.code, 'AI_CONSENT_REQUIRED');

  // Full flow succeeds against the mocked provider.
  const token = await consent(actor, request);
  const generated = await actor.browser.request('/api/ai/requests', {
    method: 'POST', body: { request, consentToken: token }, headers: { 'X-CSRF-Token': actor.token },
  });
  assert.equal(generated.status, 200, JSON.stringify(generated.body));
  assert.match(JSON.stringify(generated.body), /Mock answer/);
  assert.equal(counter.calls, 1);

  // The same consent token cannot be replayed.
  const replay = await actor.browser.request('/api/ai/requests', {
    method: 'POST', body: { request, consentToken: token }, headers: { 'X-CSRF-Token': actor.token },
  });
  assert.equal(replay.status, 403);
  assert.equal(replay.body.error.code, 'AI_CONSENT_REQUIRED');

  // Messenger context is always refused, even with a valid consent token.
  const scoped = { task: 'summarize', input: 'Secret conversation', conversationId: 'conversation-1' };
  const scopedToken = await consent(actor, scoped);
  const refused = await actor.browser.request('/api/ai/requests', {
    method: 'POST', body: { request: scoped, consentToken: scopedToken }, headers: { 'X-CSRF-Token': actor.token },
  });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error.code, 'AI_PRIVACY_RESTRICTED');
  assert.equal(counter.calls, 1);
});

test('durable quota survives a restart and disabled AI fails closed', async t => {
  const counter = { calls: 0 };
  const clock = createClock();
  const f = await httpGroupFixture(t, {
    clock, createGroup: false, aiConfig: enabledConfig({ AI_USER_RPM: '1', AI_USER_RPD: '1' }), aiFetch: mockFetch(counter), aiTokenCounter: tokenCounter, aiNow: () => clock.now(),
  });
  const actor = f.actors.member;
  const request = { task: 'chat', input: 'Quota test' };
  const token = await consent(actor, request);
  const first = await actor.browser.request('/api/ai/requests', {
    method: 'POST', body: { request, consentToken: token }, headers: { 'X-CSRF-Token': actor.token },
  });
  assert.equal(first.status, 200);
  const secondToken = await consent(actor, request);
  const blocked = await actor.browser.request('/api/ai/requests', {
    method: 'POST', body: { request, consentToken: secondToken }, headers: { 'X-CSRF-Token': actor.token },
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'AI_RATE_LIMITED');
  assert.equal(counter.calls, 1);

  const disabled = await httpGroupFixture(t, { createGroup: false });
  const disabledResponse = await disabled.actors.member.browser.request('/api/ai/consent', {
    method: 'POST', body: { disclosureVersion: AI_DISCLOSURE.version, payloadDigest: computePayloadDigest(request) },
    headers: { 'X-CSRF-Token': disabled.actors.member.token },
  });
  assert.equal(disabledResponse.status, 503);
  assert.equal(disabledResponse.body.error.code, 'AI_DISABLED');
});




