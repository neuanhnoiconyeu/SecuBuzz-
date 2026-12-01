/** Server-only Next.js routing. Preserve browser security headers and cookie attributes. */
function authProxyRewrites(env = process.env) {
  const basePath = env.NEXT_PUBLIC_AUTH_API_BASE_PATH || '/api/auth';
  if (!/^\/(?!\/)[A-Za-z0-9/_-]+$/.test(basePath) || basePath.endsWith('/')) throw new Error('Invalid authentication API base path.');
  const target = env.AUTH_BACKEND_URL || (env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:5000');
  if (!target) return [];
  let url;
  try { url = new URL(target); } catch { throw new Error('Invalid AUTH_BACKEND_URL.'); }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' || /[\s\\]/.test(target) ||
    !['http:', 'https:'].includes(url.protocol) ||
    (url.protocol === 'http:' && (env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('AUTH_BACKEND_URL requires HTTPS, or loopback HTTP in development.');
  }
  return ['csrf', 'register', 'login', 'me', 'logout', 'forgot-password', 'reset-password'].map(operation => ({
    source: `${basePath}/${operation}`, destination: `${url.origin}/api/auth/${operation}`,
  }));
}

function socialProxyRewrites(env = process.env) {
  const auth = authProxyRewrites(env);
  if (!auth.length) return [];
  const origin = new URL(auth[0].destination).origin;
  return [
    '/api/users/search', '/api/users/me/avatar', '/api/users/me', '/api/users/:id/avatar', '/api/users/:id',
    '/api/friends/requests/:id/accept', '/api/friends/requests/:id/decline',
    '/api/friends/requests/:id', '/api/friends/requests', '/api/friends/:id', '/api/friends',
    '/api/blocks/:userId', '/api/blocks',
  ].map(source => ({ source, destination: `${origin}${source}` }));
}

function messagingProxyRewrites(env = process.env) {
  const auth = authProxyRewrites(env); if (!auth.length) return [];
  const origin = new URL(auth[0].destination).origin;
  return ['/api/keys/devices/:deviceId/revoke', '/api/keys/devices', '/api/keys/group-devices',
    '/api/conversations/:id/keys/epochs/:keyId', '/api/conversations/:id/keys/epochs', '/api/conversations/:id/keys',
    '/api/conversations/:id/messages', '/api/conversations/:id/pins', '/api/conversations/:id/reactions', '/api/conversations/:id/preferences', '/api/conversations/:id/group-preferences', '/api/conversations/:id/nickname-events', '/api/conversations/dm', '/api/conversations/:id', '/api/conversations',
    '/api/messages/:id/reaction', '/api/messages/:id/pin', '/api/messages/:id/read', '/api/messages/:id',
    '/api/attachments/limits','/api/attachments/mine','/api/attachments/batches/:cid/:mid','/api/attachments/:id/download','/api/attachments/:id','/api/attachments','/api/calls/token',
    '/api/voice/presence','/api/voice/token','/api/voice/rooms/:id/attachments/:attachmentId/download','/api/voice/rooms/:id/attachments','/api/voice/rooms/:id/messages/:messageId','/api/voice/rooms/:id/messages','/api/voice/rooms/:id','/api/voice/rooms'].map(source => ({ source, destination: `${origin}${source}` }));
}
function groupsProxyRewrites(env = process.env) {
  const auth = authProxyRewrites(env); if (!auth.length) return [];
  const origin = new URL(auth[0].destination).origin;
  return [
    '/api/groups/feature-status',
    '/api/groups/invitations/:invitationId/accept', '/api/groups/invitations/:invitationId/decline', '/api/groups/invitations',
    '/api/groups/:id/members/:userId', '/api/groups/:id/members', '/api/groups/:id/leave', '/api/groups/:id/transfer',
    '/api/groups/:id/messages/:messageId/receipts', '/api/groups/:id/messages/:messageId', '/api/groups/:id/messages',
    '/api/groups/:id/read-position',
    '/api/groups/:id/keys/epochs/:keyId', '/api/groups/:id/keys/epochs', '/api/groups/:id/keys',
    '/api/groups/:id/archive', '/api/groups/:id/invitations/:invitationId', '/api/groups/:id/invitations', '/api/groups/:id', '/api/groups',
  ].map(source => ({ source, destination: `${origin}${source}` }));
}
function realtimeProxyRewrites(env = process.env) {
  const auth = authProxyRewrites(env); if (!auth.length) return [];
  // Engine.IO requires the trailing slash. An empty Next wildcard removes it.
  return [{ source: '/socket.io', destination: `${new URL(auth[0].destination).origin}/socket.io/` }];
}
function aiProxyRewrites(env = process.env) {
  const auth = authProxyRewrites(env); if (!auth.length) return [];
  const origin = new URL(auth[0].destination).origin;
  return ['/api/ai/consent', '/api/ai/requests'].map(source => ({ source, destination: `${origin}${source}` }));
}
module.exports = { authProxyRewrites, socialProxyRewrites, messagingProxyRewrites, groupsProxyRewrites, realtimeProxyRewrites, aiProxyRewrites };
