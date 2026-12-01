import { messagingProxyRewrites } from '../../../authProxy.cjs';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
test('key/conversation/message/preferences/voice rewrites expose only explicit DATA contracts in static-first order', () => {
  const expectedSources = [
    '/api/keys/devices/:deviceId/revoke',
    '/api/keys/devices',
    '/api/keys/group-devices',
    '/api/conversations/:id/keys/epochs/:keyId',
    '/api/conversations/:id/keys/epochs',
    '/api/conversations/:id/keys',
    '/api/conversations/:id/messages',
    '/api/conversations/:id/pins',
    '/api/conversations/:id/reactions',
    '/api/conversations/:id/preferences',
    '/api/conversations/:id/group-preferences',
    '/api/conversations/:id/nickname-events',
    '/api/conversations/dm',
    '/api/conversations/:id',
    '/api/conversations',
    '/api/messages/:id/reaction',
    '/api/messages/:id/pin',
    '/api/messages/:id/read',
    '/api/messages/:id',
    '/api/attachments/limits',
    '/api/attachments/mine',
    '/api/attachments/batches/:cid/:mid',
    '/api/attachments/:id/download',
    '/api/attachments/:id',
    '/api/attachments',
    '/api/calls/token',
    '/api/voice/presence',
    '/api/voice/token',
    '/api/voice/rooms/:id/attachments/:attachmentId/download',
    '/api/voice/rooms/:id/attachments',
    '/api/voice/rooms/:id/messages/:messageId',
    '/api/voice/rooms/:id/messages',
    '/api/voice/rooms/:id',
    '/api/voice/rooms',
  ];
  const routes = messagingProxyRewrites({ NODE_ENV: 'development', AUTH_BACKEND_URL: 'http://127.0.0.1:5119' });
  expect(routes).toHaveLength(expectedSources.length);
  const sources = routes.map((r: { source: string }) => r.source);
  expect(sources).toEqual(expectedSources);
  expect(sources.indexOf('/api/conversations/:id/preferences')).toBeLessThan(sources.indexOf('/api/conversations/:id'));
  expect(sources.indexOf('/api/conversations/:id/group-preferences')).toBeLessThan(sources.indexOf('/api/conversations/:id'));
  expect(sources.indexOf('/api/conversations/dm')).toBeLessThan(sources.indexOf('/api/conversations/:id'));
  expect(sources.indexOf('/api/voice/rooms/:id/messages')).toBeLessThan(sources.indexOf('/api/voice/rooms/:id'));
  expect(sources.indexOf('/api/voice/rooms/:id/messages/:messageId')).toBeLessThan(sources.indexOf('/api/voice/rooms/:id/messages'));
  for (const route of routes) {
    expect(Object.keys(route).sort()).toEqual(['destination', 'source']);
    expect(route.destination).toBe('http://127.0.0.1:5119' + route.source);
    expect(route.source).not.toMatch(/\*|logs|contacts|internal/);
  }
  expect(messagingProxyRewrites({ NODE_ENV: 'production' })).toEqual([]);
  expect(() => messagingProxyRewrites({ NODE_ENV: 'production', AUTH_BACKEND_URL: 'http://127.0.0.1:5119' })).toThrow();
});

test('existing custom-room message URLs need the packaged message-item rewrite to reach DATA', () => {
  const roomId = 'room-8d480fc5-aad9-48f5-a8a8-84e9bce6a2c2';
  const messageId = '264c154a-65bc-4b06-a42a-10ac79c0432f';
  const path = `/api/voice/rooms/${roomId}/messages/${messageId}`;
  const routes = messagingProxyRewrites({ NODE_ENV: 'development', AUTH_BACKEND_URL: 'http://127.0.0.1:5000' });
  const route = routes.find((candidate: { source: string }) => getPathMatch(candidate.source)(path));
  expect(route?.source).toBe('/api/voice/rooms/:id/messages/:messageId');
  expect(getPathMatch(route!.source)(path)).toEqual({ id: roomId, messageId });
  expect(route?.destination.replace(':id', roomId).replace(':messageId', messageId)).toBe(`http://127.0.0.1:5000${path}`);
  // The deployed v17 proxy has the collection/room rewrites, but none matches an item URL.
  const legacyRoutes = routes.filter((candidate: { source: string }) => candidate.source !== '/api/voice/rooms/:id/messages/:messageId');
  expect(legacyRoutes.some((candidate: { source: string }) => getPathMatch(candidate.source)(path))).toBe(false);
});
