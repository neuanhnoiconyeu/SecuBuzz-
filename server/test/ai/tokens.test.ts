import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GeminiInputTokenCounter, parseTokenPreflight } from '../../src/ai/tokens.ts';

test('token preflight accepts a bounded count and a conservative reservation', () => {
  assert.deepEqual(parseTokenPreflight({
    estimatedInputTokens: 1_000,
    countedInputTokens: 900,
    reservedInputTokens: 1_000,
  }, 250_000), {
    estimatedInputTokens: 1_000,
    countedInputTokens: 900,
    reservedInputTokens: 1_000,
  });
});

test('token preflight accepts the exact project TPM boundary', () => {
  assert.ok(parseTokenPreflight({
    estimatedInputTokens: 250_000,
    countedInputTokens: 250_000,
    reservedInputTokens: 250_000,
  }, 250_000));
});

test('token preflight rejects invalid, oversized, under-reserved and unknown fields', () => {
  const base = { estimatedInputTokens: 10, countedInputTokens: 10, reservedInputTokens: 10 };
  for (const value of [
    { ...base, countedInputTokens: 0 },
    { ...base, countedInputTokens: 250_001 },
    { ...base, reservedInputTokens: 250_001 },
    { ...base, reservedInputTokens: 9 },
    { ...base, estimatedInputTokens: 250_001 },
    { ...base, input: 'must not be accepted' },
    null,
    [],
  ]) assert.equal(parseTokenPreflight(value, 250_000), null);
});


const prompt = { systemInstruction: 'system rules', userText: 'BEGIN\nhello\nEND' };

test('Gemini countTokens uses the fixed endpoint, server key and exact prompt shape', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const counter = new GeminiInputTokenCounter({
    model: 'gemini-3.5-flash-lite', apiKey: 'test-key-not-real', timeoutMs: 1000,
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(JSON.stringify({ totalTokens: 123 }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch,
  });
  const result = await counter.countInputTokens(prompt, new AbortController().signal);
  assert.equal(calls.length, 1);
  const call = calls[0]; assert.ok(call);
  assert.equal(call.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:countTokens');
  assert.equal((call.init.headers as Record<string, string>)['x-goog-api-key'], 'test-key-not-real');
  const body = JSON.parse(String(call.init.body));
  assert.deepEqual(body, {
    generateContentRequest: {
      model: 'models/gemini-3.5-flash-lite',
      systemInstruction: { parts: [{ text: 'system rules' }] },
      contents: [{ role: 'user', parts: [{ text: 'BEGIN\nhello\nEND' }] }],
    },
  });
  assert.equal(result.countedInputTokens, 123);
  assert.equal(result.estimatedInputTokens, 123);
  assert.ok(result.reservedInputTokens >= result.countedInputTokens);
});

test('Gemini countTokens rejects non-200, malformed and oversized responses without retrying', async () => {
  for (const response of [
    new Response('{"error":"x"}', { status: 429 }),
    new Response('{"totalTokens":0}', { status: 200 }),
    new Response('{"totalTokens":"123"}', { status: 200 }),
    new Response('not json', { status: 200 }),
    new Response('', { status: 200 }),
  ]) {
    let calls = 0;
    const counter = new GeminiInputTokenCounter({
      model: 'gemini-3.5-flash-lite', apiKey: 'test-key-not-real', timeoutMs: 1000,
      fetch: (async () => { calls += 1; return response.clone(); }) as typeof fetch,
    });
    await assert.rejects(() => counter.countInputTokens(prompt, new AbortController().signal));
    assert.equal(calls, 1);
  }
});

test('Gemini countTokens respects an already-aborted signal without network use', async () => {
  let calls = 0;
  const counter = new GeminiInputTokenCounter({
    model: 'gemini-3.5-flash-lite', apiKey: 'test-key-not-real', timeoutMs: 1000,
    fetch: (async () => { calls += 1; return new Response('{}'); }) as typeof fetch,
  });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(() => counter.countInputTokens(prompt, controller.signal));
  assert.equal(calls, 0);
});
