import { PasswordResetApi, PasswordResetError } from '../passwordResetApi';

const CSRF = 'A'.repeat(43);
const TOKEN = 'B'.repeat(43);

function response(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

function recorder(replies: Array<ReturnType<typeof response>>) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetchStub = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const next = replies.shift();
    if (!next) throw new Error('unexpected fetch');
    return next;
  }) as typeof fetch;
  return { calls, fetchStub };
}

test('request sends only the email with a fresh CSRF token and tolerates the generic body', async () => {
  const { calls, fetchStub } = recorder([response(200, { csrfToken: CSRF }), response(200, { status: 'accepted' })]);
  await new PasswordResetApi({ fetch: fetchStub }).request('  user@example.test ');
  expect(calls.map(call => call.url)).toEqual(['/api/auth/csrf', '/api/auth/forgot-password']);
  expect(calls[1].init?.method).toBe('POST');
  expect(JSON.parse(String(calls[1].init?.body))).toEqual({ email: 'user@example.test' });
  expect((calls[1].init?.headers as Record<string, string>)['X-CSRF-Token']).toBe(CSRF);
  expect(calls[1].init?.credentials).toBe('same-origin');
});

test('reset sends the token and password and maps token failures', async () => {
  const ok = recorder([response(200, { csrfToken: CSRF }), response(200, { status: 'reset' })]);
  await new PasswordResetApi({ fetch: ok.fetchStub }).reset(TOKEN, 'abcdefgh');
  expect(JSON.parse(String(ok.calls[1].init?.body))).toEqual({ token: TOKEN, password: 'abcdefgh' });

  const expired = recorder([response(200, { csrfToken: CSRF }), response(400, { code: 'INVALID_RESET_TOKEN', fields: [] })]);
  await expect(new PasswordResetApi({ fetch: expired.fetchStub }).reset(TOKEN, 'abcdefgh')).rejects.toMatchObject({ code: 'invalid_token' });

  const weak = recorder([response(200, { csrfToken: CSRF }), response(400, { code: 'VALIDATION_ERROR', fields: ['password'] })]);
  await expect(new PasswordResetApi({ fetch: weak.fetchStub }).reset(TOKEN, 'abcdefgh')).rejects.toMatchObject({ code: 'invalid_password' });
});

test('client-side validation rejects short passwords, mismatched tokens and rate limits', async () => {
  const api = new PasswordResetApi({ fetch: (async () => { throw new Error('should not fetch'); }) as typeof fetch });
  await expect(api.reset(TOKEN, 'abcdefg')).rejects.toMatchObject({ code: 'invalid_password' });
  await expect(api.reset('short', 'abcdefgh')).rejects.toMatchObject({ code: 'invalid_token' });
  await expect(api.request('not-an-email')).rejects.toMatchObject({ code: 'invalid_email' });

  const limited = recorder([response(200, { csrfToken: CSRF }), response(429, { code: 'RATE_LIMITED' })]);
  await expect(new PasswordResetApi({ fetch: limited.fetchStub }).request('user@example.test'))
    .rejects.toMatchObject({ code: 'rate_limited' });
});

test('a malformed CSRF bootstrap fails closed without submitting', async () => {
  const bad = recorder([response(200, { csrfToken: 'short' })]);
  await expect(new PasswordResetApi({ fetch: bad.fetchStub }).request('user@example.test')).rejects.toMatchObject({ code: 'csrf' });
  expect(bad.calls).toHaveLength(1);
  expect(new PasswordResetError('csrf', 'x').code).toBe('csrf');
});

