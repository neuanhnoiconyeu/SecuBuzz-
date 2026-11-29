'use strict';
/* K5 isolated real-SFU lifecycle acceptance: token claims, reconnect, multi-tab, logout. */
const { chromium, expect } = require('@playwright/test');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

let origin = 'http://localhost:3001';
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(__dirname, '../../.cache/k5-livekit-lifecycle-' + suffix);
const evidence = { checks: [], tokenClaims: [], media: [], errors: 0, passed: false };
const owned = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, value = true) => { evidence.checks.push({ name, passed: Boolean(value) }); console.log((value ? 'PASS ' : 'FAIL ') + name); if (!value) throw new Error(name); };
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function healthy(url) { for (let i = 0; i < 180; i++) { try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) return; } catch {} await sleep(500); } throw new Error('isolated startup failed'); }
async function isolated() {
  const root = path.resolve(__dirname, '../..'), client = path.join(root, 'client');
  const backendPort = await freePort(), frontendPort = await freePort();
  origin = `http://localhost:${frontendPort}`; evidence.origin = origin;
  const env = Object.fromEntries(fs.readFileSync(path.join(root, 'docker/secrets/livekit/backend.env'), 'utf8').trim().split('\n').map(line => line.split('=')));
  const start = (name, args, cwd, extra) => { const out = fs.createWriteStream(path.join(evidenceDir, name + '.log')); const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...extra }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); owned.push(child); child.stdout.pipe(out); child.stderr.pipe(out); child.on('error', () => {}); };
  start('backend', ['src/data/main.ts'], path.join(root, 'server'), { ...env, NODE_ENV: 'test', DATA_ROOT: path.join(root, 'DATA'), DB_PATH: path.join(evidenceDir, 'isolated.sqlite'), HOST: '127.0.0.1', PORT: String(backendPort), AUTH_ALLOWED_ORIGINS: origin, AUTH_ALLOW_HTTP_LOCAL: 'true' });
  await healthy(`http://127.0.0.1:${backendPort}/healthz`);
  start('frontend', [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(frontendPort)], client,
    { NODE_ENV: 'development', AUTH_BACKEND_URL: `http://127.0.0.1:${backendPort}`, NEXT_PUBLIC_AUTH_MODE: 'api', NEXT_PUBLIC_AUTH_API_READY: 'true', NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth',
      NEXT_PUBLIC_LIVEKIT_ENABLED: 'false', NEXT_PUBLIC_DIRECT_CALLS_ENABLED: 'true', NEXT_PUBLIC_LIVEKIT_URL: env.LIVEKIT_URL, CLIENT_TEST_DIST_DIR: '.next-e2ee-k5life-' + suffix });
  await healthy(origin + '/login');
}
async function api(page, route, method = 'GET', body) {
  return page.evaluate(async ({ route, method, body }) => {
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') { const csrf = await (await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' })).json(); headers['X-CSRF-Token'] = csrf.csrfToken; }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(route, { method, headers, credentials: 'same-origin', cache: 'no-store', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text(); let parsed = null; try { parsed = text ? JSON.parse(text) : null; } catch {}
    return { status: response.status, body: parsed };
  }, { route, method, body });
}
function monitor(page) {
  page.on('pageerror', () => { evidence.errors += 1; });
  page.on('response', async response => {
    let url;
    try { url = new URL(response.url()); } catch { return; }
    if (url.pathname !== '/api/calls/token' || response.status() !== 200) return;
    try {
      const body = await response.json();
      const [header, payload] = String(body.token || '').split('.');
      if (!header || !payload) return;
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      evidence.tokenClaims.push({ sub: claims.sub, issPresent: typeof claims.iss === 'string' && claims.iss.length > 0, iat: claims.iat, exp: claims.exp,
        ttl: Number.isInteger(claims.iat) ? claims.exp - claims.iat : claims.exp - Math.floor(Date.now() / 1000), video: claims.video, roomName: body.roomName, participantIdentity: body.participantIdentity,
        peerIdentity: body.peerIdentity, serverUrl: body.serverUrl, expiresAt: body.expiresAt });
    } catch { /* Never persist an unparseable token. */ }
  });
}
async function login(page, username, password) {
  await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
  if (await page.getByRole('heading', { name: 'Your conversations', exact: true }).isVisible().catch(() => false)) return;
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 90000 });
}
async function select(page, peer) {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await expect(page.getByRole('status', { name: 'Live connection' })).toContainText('Connected', { timeout: 90000 });
  await page.getByRole('navigation', { name: 'Direct conversations' }).getByRole('button', { name: new RegExp('^' + peer + ',') }).click();
  await expect(page.getByRole('button', { name: 'Voice call ' + peer, exact: true })).toBeEnabled({ timeout: 45000 });
}
async function stats(page) {
  return page.evaluate(async () => {
    const rows = [];
    for (const pc of window.__callPCs.filter(peer => peer.connectionState === 'connected')) {
      for (const value of (await pc.getStats()).values()) if (value.type === 'inbound-rtp' && !value.isRemote) rows.push({ kind: value.kind, bytes: value.bytesReceived || 0, packets: value.packetsReceived || 0, energy: value.totalAudioEnergy || 0, samples: value.totalSamplesReceived || 0 });
    }
    return rows;
  });
}
async function audioFlowing(page) {
  await expect.poll(async () => (await stats(page)).some(row => row.kind === 'audio' && row.bytes > 0 && row.samples > 0 && row.energy > 0), { timeout: 45000 }).toBe(true);
}
async function connected(pages) { for (const page of pages) await expect(page.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected', { timeout: 45000 }); }
async function startCall(alice, bob) {
  await alice.getByRole('button', { name: 'Voice call Life Bob', exact: true }).click();
  await expect(bob.getByRole('button', { name: 'Answer', exact: true })).toBeEnabled({ timeout: 30000 });
  await bob.getByRole('button', { name: 'Answer', exact: true }).click();
}
async function closeIfPresent(pages) {
  for (const page of pages) {
    const close = page.getByRole('button', { name: 'Close call', exact: true });
    if (await close.isVisible().catch(() => false)) await close.click().catch(() => {});
  }
}
async function ended(pages) {
  for (const page of pages) {
    await expect.poll(() => page.evaluate(() => window.__callTracks.every(track => track.readyState === 'ended')), { timeout: 30000 }).toBe(true);
  }
  await closeIfPresent(pages);
}
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    await isolated();
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true,
      args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
    const password = randomBytes(24).toString('base64url'), users = [];
    for (let index = 0; index < 2; index++) {
      const context = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 } }); contexts.push(context);
      await context.addInitScript(() => {
        window.__callPCs = []; window.__callTracks = []; window.__callCaptures = [];
        const NativePC = window.RTCPeerConnection;
        window.RTCPeerConnection = class extends NativePC { constructor(...args) { super(...args); window.__callPCs.push(this); } };
        const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async options => {
          const observed = { audio: Boolean(options.audio), video: Boolean(options.video), state: 'pending' }; window.__callCaptures.push(observed);
          try { const stream = await capture(options); observed.state = 'resolved'; window.__callTracks.push(...stream.getTracks()); return stream; }
          catch (error) { observed.state = error.name; throw error; }
        };
      });
      const page = await context.newPage(); pages.push(page); monitor(page);
      page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000);
      const username = 'k5life-' + index + '-' + suffix, displayName = index ? 'Life Bob' : 'Life Alice';
      await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
      const registration = await api(page, '/api/auth/register', 'POST', { username, email: username + '@example.test', displayName, password });
      check('synthetic registration ' + index, registration.status === 201);
      await login(page, username, password);
      users.push((await api(page, '/api/auth/me')).body.user);
    }
    const [alice, bob] = pages;
    const request = await api(alice, '/api/friends/requests', 'POST', { userId: users[1].id }); check('friend request', request.status === 201);
    check('friend acceptance', (await api(bob, '/api/friends/requests/' + request.body.request.id + '/accept', 'POST')).status === 200);
    const dm = await api(alice, '/api/conversations/dm', 'POST', { recipientId: users[1].id }); check('direct conversation', [200, 201].includes(dm.status));
    await select(alice, 'Life Bob'); await select(bob, 'Life Alice');

    await startCall(alice, bob); await connected(pages); await audioFlowing(alice); await audioFlowing(bob);
    await expect.poll(() => evidence.tokenClaims.length, { timeout: 30000 }).toBeGreaterThanOrEqual(2);
    const claims = evidence.tokenClaims.slice(-2);
    check('two room-scoped participant tokens issued', claims.length === 2 && claims[0].sub !== claims[1].sub);
    for (const claim of claims) {
      check('token room name is call-specific and private', /^direct:[a-f0-9]{64}$/.test(claim.roomName) && claim.video && claim.video.room === claim.roomName);
      check('token identities are derived, not client-supplied', /^[a-f0-9]{64}$/.test(claim.participantIdentity) && /^[a-f0-9]{64}$/.test(claim.peerIdentity) && claim.participantIdentity !== claim.peerIdentity);
      check('token grants join/publish/subscribe only', claim.video.roomJoin === true && claim.video.canPublish === true && claim.video.canSubscribe === true && !claim.video.canPublishData && !claim.video.canUpdateOwnMetadata);
      check('token has no administrative grants', !claim.video.roomAdmin && !claim.video.roomCreate && !claim.video.roomList && !claim.video.hidden);
      check('token publish sources are microphone/camera/screen only', Array.isArray(claim.video.canPublishSources) &&
        claim.video.canPublishSources.length === 3 && ['microphone', 'camera', 'screen_share'].every(source => claim.video.canPublishSources.includes(source)));
      check('token TTL is short and session-bound', claim.issPresent && Number.isInteger(claim.ttl) && claim.ttl > 0 && claim.ttl <= 30);
    }

    // Network interruption: the real SFU/transport reconnects and the call continues.
    const beforeOffline = (await stats(bob)).filter(row => row.kind === 'audio').reduce((sum, row) => sum + row.bytes, 0);
    await bob.context().setOffline(true); await sleep(4000); await bob.context().setOffline(false);
    await connected(pages);
    await expect.poll(async () => (await stats(bob)).filter(row => row.kind === 'audio').reduce((sum, row) => sum + row.bytes, 0), { timeout: 60000 }).toBeGreaterThan(beforeOffline);
    await audioFlowing(alice); await audioFlowing(bob);
    check('network interruption reconnects and preserves the active call', true);

    // Multiple tabs for the caller must not capture or disrupt the owning tab.
    const extra = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 } }); contexts.push(extra);
    const extraPage = await extra.newPage(); pages.push(extraPage); extraPage.setDefaultTimeout(60000); extraPage.setDefaultNavigationTimeout(90000);
    // Reuse duplicate capture observation in the extra tab.
    await extraPage.addInitScript(() => {
      window.__callPCs = []; window.__callTracks = []; window.__callCaptures = [];
      const NativePC = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends NativePC { constructor(...args) { super(...args); window.__callPCs.push(this); } };
      const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async options => { const observed = { audio: Boolean(options.audio), video: Boolean(options.video), state: 'pending' }; window.__callCaptures.push(observed); try { const stream = await capture(options); observed.state = 'resolved'; window.__callTracks.push(...stream.getTracks()); return stream; } catch (error) { observed.state = error.name; throw error; } };
    });
    await login(extraPage, 'k5life-0-' + suffix, password);
    await sleep(4000);
    check('second tab does not capture or claim active call media', (await extraPage.evaluate(() => window.__callCaptures.length)) === 0);
    await connected([alice, bob]);
    const beforeExtra = (await stats(bob)).filter(row => row.kind === 'audio').reduce((sum, row) => sum + row.bytes, 0);
    await sleep(3000);
    const afterExtra = (await stats(bob)).filter(row => row.kind === 'audio').reduce((sum, row) => sum + row.bytes, 0);
    check('owning call continues while another tab is open', afterExtra > beforeExtra);
    await extra.close(); await sleep(1500);
    await connected([alice, bob]);
    check('closing the extra tab does not end the owning call', true);

    // Session revocation/logout terminates the media session and releases tracks.
    await api(alice, '/api/auth/logout', 'POST');
    await ended([alice, bob]);
    check('logout/session revocation stops call media and releases tracks', true);
    const denied = await alice.evaluate(() => fetch('/api/calls/token', { method: 'POST', credentials: 'same-origin', headers: { Origin: location.origin, 'Content-Type': 'application/json' }, body: '{}' }).then(response => response.status));
    check('revoked session cannot request another call token', denied === 401 || denied === 403);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400);
    console.error('Lifecycle acceptance failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(page => page.evaluate(() => ({ tracks: window.__callTracks.map(track => ({ kind: track.kind, state: track.readyState })), captures: window.__callCaptures })).catch(() => null)));
    process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const context of contexts) await context.close().catch(() => {});
    await browser?.close().catch(() => {});
    for (const child of owned.reverse()) {
      if (child.exitCode !== null) continue;
      if (process.platform === 'win32') await new Promise(resolve => { const stop = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); stop.once('exit', resolve); stop.once('error', resolve); });
      else child.kill('SIGTERM');
    }
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + evidenceDir);
  }
})();
