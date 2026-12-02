type Route = { source: string; destination: string };
function load(overrides: Record<string, string>) {
  jest.resetModules();
  jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'development', AUTH_BACKEND_URL: 'http://127.0.0.1:5100',
    NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth', SECUBUZZ_DEV_CALLS_PROXY: 'false', ...overrides });
  return jest.requireActual('../../../next.config.js');
}
afterEach(() => jest.restoreAllMocks());

test('normal routing retains DATA cookie/CSRF, encrypted persistence and Socket.IO destinations', async () => {
  const config = load({});
  const routes: Route[] = await config.rewrites();
  for (const source of ['/api/auth/csrf', '/api/auth/login', '/api/auth/logout', '/api/keys/devices',
    '/api/conversations/:id/messages', '/api/friends/requests']) {
    expect(routes).toContainEqual({ source, destination: 'http://127.0.0.1:5100' + source });
  }
  expect(routes).toContainEqual({ source: '/socket.io', destination: 'http://127.0.0.1:5100/socket.io/' });
  // Standard Engine.IO polling and WebSocket requests use /socket.io/.
  // Next must proxy them directly rather than redirecting to /socket.io first.
  expect(config.skipTrailingSlashRedirect).toBe(true);
  const headers = (await config.headers())[0].headers;
  expect(headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value).toContain("object-src 'none'");
  expect(config.typescript.tsconfigPath).toBe('./tsconfig.json');
});

test('explicit local calling overrides only its own paths while retaining DATA routes', async () => {
  const config = load({ SECUBUZZ_DEV_CALLS_PROXY: 'true', DEV_CALLS_BACKEND_URL: 'http://127.0.0.1:5101' });
  const routes = await config.rewrites();
  expect(routes.beforeFiles).toContainEqual({ source: '/api/auth/login', destination: 'http://127.0.0.1:5101/api/auth/login' });
  expect(routes.beforeFiles).toContainEqual({ source: '/socket.io', destination: 'http://127.0.0.1:5101/socket.io/' });
  expect(routes.afterFiles.some((r: Route) => ['/api/auth/login', '/socket.io'].includes(r.source))).toBe(false);
  expect(routes.afterFiles).toContainEqual({ source: '/api/conversations/:id/messages', destination: 'http://127.0.0.1:5100/api/conversations/:id/messages' });
  expect(config.skipTrailingSlashRedirect).toBe(true);
});

test('calling proxy still rejects production activation and non-loopback destinations', () => {
  expect(() => load({ NODE_ENV: 'production', SECUBUZZ_DEV_CALLS_PROXY: 'true' })).toThrow('Calling proxy requires next dev');
  expect(() => load({ SECUBUZZ_DEV_CALLS_PROXY: 'true', DEV_CALLS_BACKEND_URL: 'http://remote.example.test' })).toThrow();
});

test('configured production realtime routing preserves the Engine.IO slash without the calling harness', () => {
  const config = load({ NODE_ENV: 'production', AUTH_BACKEND_URL: 'https://data.example.test' });
  expect(config.skipTrailingSlashRedirect).toBe(true);
});

test('production without a realtime backend retains Next default slash normalization', async () => {
  const config = load({ NODE_ENV: 'production', AUTH_BACKEND_URL: '' });
  expect(config.skipTrailingSlashRedirect).toBeUndefined();
  expect(await config.rewrites()).toEqual([]);
});

async function connectSources(overrides: Record<string, string>) {
  const config = load({ NODE_ENV: 'production', AUTH_BACKEND_URL: '', NEXT_PUBLIC_LIVEKIT_ENABLED: 'false',
    NEXT_PUBLIC_DIRECT_CALLS_ENABLED: 'false', ...overrides });
  const headers = (await config.headers())[0].headers;
  const policy = headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value;
  return policy.split('; ').find((directive: string) => directive.startsWith('connect-src ')).split(' ').slice(1);
}

test.each(['NEXT_PUBLIC_LIVEKIT_ENABLED', 'NEXT_PUBLIC_DIRECT_CALLS_ENABLED'])('%s enables the LiveKit Cloud HTTPS origins', async flag => {
  expect(await connectSources({ [flag]: 'true', NEXT_PUBLIC_LIVEKIT_URL: 'wss://judging-1.livekit.cloud/' }))
    .toEqual(["'self'", 'blob:', 'wss:', 'ws:', 'https://judging-1.livekit.cloud', 'https://*.production.livekit.cloud']);
});

test.each([
  ['false', 'wss://judging-1.livekit.cloud'],
  ['true', 'wss://judging-1.livekit.cloud.invalid'],
  ['true', 'wss://other.invalid@judging-1.livekit.cloud'],
  ['true', 'wss://judging-1.livekit.cloud/;connect-src *'],
  ['true', 'ws://localhost:7880'],
])('media setting %s with URL %s grants no new HTTPS sources', async (enabled, url) => {
  expect(await connectSources({ NEXT_PUBLIC_LIVEKIT_ENABLED: enabled, NEXT_PUBLIC_LIVEKIT_URL: url }))
    .toEqual(["'self'", 'blob:', 'wss:', 'ws:']);
});
