import { HttpAuthService } from '../httpAuthService';
import type { AuthUser } from '../authModel';

const user: AuthUser = { id: 'server-user-1', username: 'person', displayName: 'Person', avatar: 'star', isDemo: false };
const login = { identifier: ' person ', password: '  keep spaces  ' };
const register = { username: 'person', email: 'person@example.test', password: '  keep spaces  ' };

function response(status: number, body?: unknown): Response {
  return { status, json: jest.fn().mockResolvedValue(body) } as unknown as Response;
}

function adapter(...responses: Response[]) {
  const request = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
  for (const next of responses) request.mockResolvedValueOnce(next);
  const service = new HttpAuthService({ fetch: request as unknown as typeof fetch, getCsrfToken: () => 'test-csrf-token' });
  return { service, request };
}

afterEach(() => jest.restoreAllMocks());

test('login uses same-origin credentialed no-store requests with CSRF, exact password and identity allowlisting', async () => {
  const { service, request } = adapter(response(200, { user: { ...user, accessToken: 'never-forward', email: 'private@example.test' } }), response(200, { user }));
  expect(await service.login(login)).toEqual({ user });
  expect(request).toHaveBeenCalledWith('/api/auth/login', {
    method: 'POST', credentials: 'same-origin', mode: 'same-origin', redirect: 'error', cache: 'no-store',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-Token': 'test-csrf-token' },
    body: JSON.stringify({ identifier: 'person', password: login.password }), signal: expect.any(AbortSignal),
  });
});

test.each([null, '', ' ', '\r\ninvalid'])('missing/invalid CSRF token fails closed without sending credentials: %s', async (token) => {
  const request = jest.fn();
  const service = new HttpAuthService({ fetch: request, getCsrfToken: () => token });
  await expect(service.login(login)).rejects.toMatchObject({ code: 'unavailable' });
  await expect(service.register(register)).rejects.toMatchObject({ code: 'unavailable' });
  await expect(service.logout()).rejects.toMatchObject({ code: 'unavailable' });
  expect(request).not.toHaveBeenCalled();
});

test('CSRF bootstrap failure never sends a mutation', async () => {
  const request = jest.fn();
  const service = new HttpAuthService({ fetch: request, getCsrfToken: () => { throw new Error('private bootstrap details'); } });
  await expect(service.login(login)).rejects.toMatchObject({ code: 'network' });
  expect(request).not.toHaveBeenCalled();
});

test.each(['https://untrusted.example/auth', '//untrusted.example/auth', '/api/../auth', '/api/auth?next=other', '/api\\auth'])('rejects unsafe endpoint configuration: %s', (endpoint) => {
  expect(() => new HttpAuthService({ endpoints: { login: endpoint }, getCsrfToken: () => 'x' })).toThrow();
});

test('restores only a validated server identity and treats confirmed absence as signed out', async () => {
  const { service, request } = adapter(response(200, { user }), response(200, { user: null }), response(401));
  expect(await service.getCurrentUser()).toEqual(user);
  expect(await service.getCurrentUser()).toBeNull();
  expect(await service.getCurrentUser()).toBeNull();
  expect(request.mock.calls[0]?.[1]).toEqual({ method: 'GET', credentials: 'same-origin', mode: 'same-origin',
    redirect: 'error', cache: 'no-store', headers: { Accept: 'application/json' }, signal: expect.any(AbortSignal) });
});

test.each([
  { ...user, id: '' }, { ...user, username: '' }, { ...user, displayName: ' ' },
  { ...user, avatar: 'remote-unknown-avatar' }, { ...user, isDemo: true }, { ...user, id: 'local-user' },
  { ...user, id: 'demo-session-nova' }, { ...user, displayName: 'bad\nname' }, null,
])('rejects malformed or demo identities returned by APIs', async (invalidUser) => {
  const { service } = adapter(response(200, { user: invalidUser }));
  await expect(service.login(login)).rejects.toMatchObject({ code: 'invalid_response' });
});

test('DB-2 registration requires explicit login and rejects an auto-authentication response', async () => {
  const { service } = adapter(response(201, { status: 'authenticated', user }), response(201, { status: 'requires-login' }));
  await expect(service.register(register)).rejects.toMatchObject({ code: 'invalid_response' });
  expect(await service.register(register)).toEqual({ status: 'requires-login' });
});

test('registration never assumes session establishment from an unspecified success shape', async () => {
  const { service } = adapter(response(201, { user }), response(201, { status: 'authenticated', user: null }));
  await expect(service.register(register)).rejects.toMatchObject({ code: 'invalid_response' });
  await expect(service.register(register)).rejects.toMatchObject({ code: 'invalid_response' });
});

test('invalid credentials and account conflicts use generic messages without echoing server bodies', async () => {
  const { service } = adapter(response(401, { message: 'This email exists; private secret' }), response(409, { message: 'username person exists' }));
  await expect(service.login(login)).rejects.toMatchObject({ code: 'invalid_credentials', message: 'Sign-in failed. Check your credentials and try again.' });
  await expect(service.register(register)).rejects.toMatchObject({ code: 'account_unavailable', message: 'An account could not be created with these details. Try different details or sign in.' });
});

test('backend validation maps only known field names to fixed text', async () => {
  const { service } = adapter(response(422, { fields: ['email', 'password', 'private-token'], message: 'sensitive raw details' }));
  await expect(service.register(register)).rejects.toMatchObject({ code: 'validation', fieldErrors: {
    email: 'Check your email.', password: 'Check your password.',
  } });
});

test('network and backend failures never manufacture identities or switch to a demo adapter', async () => {
  const { service, request } = adapter(response(503, { user }));
  await expect(service.login(login)).rejects.toMatchObject({ code: 'service_unavailable' });
  request.mockRejectedValueOnce(new Error('private network stack'));
  await expect(service.login(login)).rejects.toMatchObject({ code: 'network' });
  expect(service.mode).toBe('api');
  expect(service).not.toHaveProperty('continueAsDemo');
});

test('malformed/non-JSON responses fail closed', async () => {
  const malformed = { status: 200, json: jest.fn().mockRejectedValue(new Error('sensitive parser data')) } as unknown as Response;
  const { service } = adapter(malformed, response(200, []));
  await expect(service.login(login)).rejects.toMatchObject({ code: 'invalid_response' });
  await expect(service.getCurrentUser()).rejects.toMatchObject({ code: 'invalid_response' });
});

test('logout only confirms DB-2 204 success; other response shapes never claim revocation', async () => {
  const { service } = adapter(response(204), response(200, { success: true }), response(401), response(200, { success: false }), response(500));
  await expect(service.logout()).resolves.toBeUndefined();
  await expect(service.logout()).rejects.toMatchObject({ code: 'logout_failed' });
  await expect(service.logout()).rejects.toMatchObject({ code: 'logout_failed' });
  await expect(service.logout()).rejects.toMatchObject({ code: 'logout_failed' });
  await expect(service.logout()).rejects.toMatchObject({ code: 'logout_failed' });
});

test('session invalidation notifies subscribers safely and does not treat wrong login credentials as expiry', async () => {
  const { service } = adapter(response(401), response(401), response(204), response(401));
  service.subscribeToInvalidation(() => { throw new Error('subscriber failure'); });
  const listener = jest.fn();
  const unsubscribe = service.subscribeToInvalidation(listener);
  await expect(service.login(login)).rejects.toMatchObject({ code: 'invalid_credentials' });
  expect(listener).not.toHaveBeenCalled();
  expect(await service.getCurrentUser()).toBeNull();
  expect(listener).toHaveBeenCalledTimes(1);
  await service.logout();
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
  expect(await service.getCurrentUser()).toBeNull();
  expect(listener).toHaveBeenCalledTimes(2);
});

test('invalid inputs never enter transport and no storage or credential logs are used', async () => {
  const { service, request } = adapter();
  const spies = [jest.spyOn(Storage.prototype, 'setItem'), jest.spyOn(console, 'error'), jest.spyOn(console, 'log'), jest.spyOn(console, 'debug')];
  await expect(service.login({ identifier: '', password: '' })).rejects.toMatchObject({ code: 'validation' });
  await expect(service.register({ username: '', email: '', password: '' })).rejects.toMatchObject({ code: 'validation' });
  expect(request).not.toHaveBeenCalled();
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});

test('bounds slow fetches and body parsing to 15 seconds without retrying or confirming a late logout', async () => {
  jest.useFakeTimers();
  try {
    const request = jest.fn().mockImplementation(() => new Promise(() => undefined));
    const service = new HttpAuthService({ fetch: request, getCsrfToken: () => 'test-csrf' });
    const loginAttempt = service.login(login);
    const rejectedLogin = expect(loginAttempt).rejects.toMatchObject({ code: 'network' });
    await Promise.resolve();
    await Promise.resolve();
    jest.advanceTimersByTime(15_000);
    await rejectedLogin;
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[1]?.signal.aborted).toBe(true);

    let finishBody!: (value: unknown) => void;
    const slowBody = new Promise((resolve) => { finishBody = resolve; });
    const bodyRequest = jest.fn().mockResolvedValue({ status: 200, json: () => slowBody });
    const bodyService = new HttpAuthService({ fetch: bodyRequest, getCsrfToken: () => 'test-csrf' });
    const invalidated = jest.fn();
    bodyService.subscribeToInvalidation(invalidated);
    const restoreAttempt = bodyService.getCurrentUser();
    const rejectedRestore = expect(restoreAttempt).rejects.toMatchObject({ code: 'network' });
    await Promise.resolve();
    await Promise.resolve();
    jest.advanceTimersByTime(15_000);
    await rejectedRestore;
    finishBody({ user });
    await Promise.resolve();
    await Promise.resolve();
    expect(invalidated).not.toHaveBeenCalled();
    expect(bodyRequest).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  } finally { jest.useRealTimers(); }
});

test('session binary upload accepts 200 for avatar updates while keeping 201 for voice room attachments', async () => {
  const validCsrf = 'a'.repeat(43);
  const avatarStatuses = [200, 201];
  const fetchMock = jest.fn(async (url: RequestInfo | URL) => {
    const path = String(url);
    if (path === '/api/auth/me') return response(200, { user });
    if (path === '/api/auth/csrf') return response(200, { csrfToken: validCsrf, expiresAt: new Date(Date.now() + 60_000).toISOString() });
    if (path === '/api/users/me/avatar') return response(avatarStatuses.shift()!, { profile: { ...user, avatarUrl: '/api/users/server-user-1/avatar?v=1' } });
    if (path === '/api/voice/rooms/lounge/attachments') return response(201, { attachment: { id: 'att-1' } });
    throw new Error(`unexpected ${path}`);
  });
  const service = new HttpAuthService({ fetch: fetchMock as unknown as typeof fetch, getCsrfToken: () => validCsrf });
  const session = service.createSessionApi(user);
  const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });

  const uploaded = await session.binary!('/api/users/me/avatar', { method: 'POST', body: blob });
  expect((uploaded as { profile: { avatarUrl: string } }).profile.avatarUrl).toBe('/api/users/server-user-1/avatar?v=1');
  await expect(session.binary!('/api/users/me/avatar', { method: 'POST', body: blob })).rejects.toMatchObject({ code: 'invalid_response' });
  await expect(session.binary!('/api/voice/rooms/lounge/attachments', {
    method: 'POST',
    body: blob,
    headers: { 'X-File-Name': 'a.png', 'Content-Type': 'image/png' },
  })).resolves.toEqual({ attachment: { id: 'att-1' } });
  session.dispose();
});

test('session request allowlists GET, PATCH, and DELETE for individual voice room messages', async () => {
  const messageId = '00000000-0000-4000-8000-000000000123';
  const validCsrf = 'b'.repeat(43);
  const fetchMock = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = String(url);
    const method = init?.method ?? 'GET';
    if (path === '/api/auth/me') return response(200, { user });
    if (path === '/api/auth/csrf') return response(200, { csrfToken: validCsrf, expiresAt: new Date(Date.now() + 60_000).toISOString() });
    if (path === `/api/voice/rooms/lounge/messages/${messageId}` && method === 'GET') {
      return response(200, { roomId: 'lounge', message: { id: messageId, body: 'hi' } });
    }
    if (path === `/api/voice/rooms/lounge/messages/${messageId}` && method === 'PATCH') {
      return response(200, { outcome: 'updated', roomId: 'lounge', message: { id: messageId, body: 'edited' } });
    }
    if (path === `/api/voice/rooms/lounge/messages/${messageId}` && method === 'DELETE') {
      return response(200, { outcome: 'deleted', roomId: 'lounge', message: { id: messageId, body: '', deleted: true } });
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  const service = new HttpAuthService({ fetch: fetchMock as unknown as typeof fetch, getCsrfToken: () => validCsrf });
  const session = service.createSessionApi(user);

  await expect(session.request(`/api/voice/rooms/lounge/messages/${messageId}`)).resolves.toMatchObject({ roomId: 'lounge' });
  await expect(session.request(`/api/voice/rooms/lounge/messages/${messageId}`, { method: 'PATCH', body: { body: 'edited' } })).resolves.toMatchObject({ outcome: 'updated' });
  await expect(session.request(`/api/voice/rooms/lounge/messages/${messageId}`, { method: 'DELETE' })).resolves.toMatchObject({ outcome: 'deleted' });
  await expect(session.request('/api/voice/rooms/lounge/messages/not-a-uuid', { method: 'PATCH', body: { body: 'x' } })).rejects.toMatchObject({ code: 'unavailable' });
  session.dispose();
});

test('session request allowlists GET /api/voice/presence cleanly', async () => {
  const fetchMock = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = String(url);
    const method = init?.method ?? 'GET';
    if (path === '/api/auth/me') return response(200, { user });
    if (path === '/api/voice/presence' && method === 'GET') {
      return response(200, { status: 'available', rooms: { lounge: { count: 1, participants: [] } } });
    }
    throw new Error(`unexpected ${method} ${path}`);
  });
  const service = new HttpAuthService({ fetch: fetchMock as unknown as typeof fetch, getCsrfToken: () => 'c'.repeat(43) });
  const session = service.createSessionApi(user);
  await expect(session.request('/api/voice/presence')).resolves.toMatchObject({ status: 'available' });
  await expect(session.request('/api/voice/presence', { method: 'POST', body: {} })).rejects.toMatchObject({ code: 'unavailable' });
  session.dispose();
});

test('nickname-events history loads initial and cursor pages with same-origin session checks', async () => {
  const firstPath = '/api/conversations/dm-one/nickname-events?limit=50';
  const nextPath = `${firstPath}&cursor=next-page`;
  const firstPage = { items: [{ eventId: 'event-one' }], nextCursor: 'next-page' };
  const nextPage = { items: [], nextCursor: null };
  const fetchMock = jest.fn(async (url: RequestInfo | URL) => {
    if (url === '/api/auth/me') return response(200, { user });
    if (url === firstPath) return response(200, firstPage);
    if (url === nextPath) return response(200, nextPage);
    throw new Error(`Unexpected request: ${String(url)}`);
  });
  const session = new HttpAuthService({ fetch: fetchMock }).createSessionApi(user);
  try {
    await expect(session.request(firstPath)).resolves.toEqual(firstPage);
    await expect(session.request(nextPath)).resolves.toEqual(nextPage);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/auth/me', firstPath, '/api/auth/me', '/api/auth/me', nextPath, '/api/auth/me',
    ]);
    for (const path of [firstPath, nextPath]) {
      expect(fetchMock).toHaveBeenCalledWith(path, {
        method: 'GET', credentials: 'same-origin', mode: 'same-origin', redirect: 'error', cache: 'no-store',
        headers: { Accept: 'application/json' }, signal: expect.any(AbortSignal),
      });
    }
  } finally { session.dispose(); }
});

test.each([401, 403])('nickname-events history preserves server authorization denials: %i', async status => {
  const path = '/api/conversations/dm-one/nickname-events?limit=50';
  const fetchMock = jest.fn(async (url: RequestInfo | URL) => url === '/api/auth/me'
    ? response(200, { user }) : response(status, { code: 'FORBIDDEN' }));
  const service = new HttpAuthService({ fetch: fetchMock });
  const invalidated = jest.fn();
  service.subscribeToInvalidation(invalidated);
  const session = service.createSessionApi(user);
  try {
    // Session invalidation cancels the in-flight request before returning any data.
    await expect(session.request(path)).rejects.toMatchObject({ code: status === 401 ? 'cancelled' : 'forbidden' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(invalidated).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
    if (status === 401) {
      await expect(session.request(path)).rejects.toMatchObject({ code: 'cancelled' });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    }
  } finally { session.dispose(); }
});

test('nickname-events history rejects a changed account before fetching conversation data', async () => {
  const fetchMock = jest.fn(async () => response(200, { user: { ...user, id: 'another-account' } }));
  const service = new HttpAuthService({ fetch: fetchMock });
  const invalidated = jest.fn();
  service.subscribeToInvalidation(invalidated);
  const session = service.createSessionApi(user);
  try {
    await expect(session.request('/api/conversations/dm-one/nickname-events?limit=50')).rejects.toMatchObject({ code: 'cancelled' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.anything());
    expect(invalidated).toHaveBeenCalledTimes(1);
  } finally { session.dispose(); }
});

test.each([
  'https://untrusted.example/api/conversations/dm-one/nickname-events?limit=50',
  '//untrusted.example/api/conversations/dm-one/nickname-events?limit=50',
  '/api/conversations/dm-one/nickname-events-extra?limit=50',
  '/api/conversations/../nickname-events?limit=50',
])('nickname-events history rejects unsafe or unrelated paths before transport: %s', async path => {
  const fetchMock = jest.fn();
  const session = new HttpAuthService({ fetch: fetchMock }).createSessionApi(user);
  try {
    await expect(session.request(path)).rejects.toMatchObject({ code: 'unavailable' });
    expect(fetchMock).not.toHaveBeenCalled();
  } finally { session.dispose(); }
});
