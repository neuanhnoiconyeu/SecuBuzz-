'use strict';
/* K6 isolated multi-participant community voice-room acceptance. */
const { chromium, expect } = require('@playwright/test');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

let origin = 'http://localhost:3001';
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(__dirname, '../../.cache/k6-voice-rooms-multi-' + suffix);
const evidence = { checks: [], errors: 0, passed: false };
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
  start('backend', ['src/data/main.ts'], path.join(root, 'server'), { ...env, NODE_ENV: 'test', DATA_ROOT: path.join(root, 'DATA'), DB_PATH: path.join(evidenceDir, 'isolated.sqlite'), HOST: '127.0.0.1', PORT: String(backendPort), AUTH_ALLOWED_ORIGINS: origin, AUTH_ALLOW_HTTP_LOCAL: 'true', VOICE_ROOMS_ENABLED: 'true' });
  await healthy(`http://127.0.0.1:${backendPort}/healthz`);
  start('frontend', [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(frontendPort)], client,
    { NODE_ENV: 'development', AUTH_BACKEND_URL: `http://127.0.0.1:${backendPort}`, NEXT_PUBLIC_AUTH_MODE: 'api', NEXT_PUBLIC_AUTH_API_READY: 'true', NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth',
      NEXT_PUBLIC_LIVEKIT_ENABLED: 'true', NEXT_PUBLIC_DIRECT_CALLS_ENABLED: 'true', NEXT_PUBLIC_VOICE_ROOMS_ENABLED: 'true', NEXT_PUBLIC_LIVEKIT_URL: env.LIVEKIT_URL, CLIENT_TEST_DIST_DIR: '.next-e2ee-k6rooms-' + suffix });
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
}
async function newContext(browser) {
  const context = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => {
    window.__roomPCs = []; window.__roomTracks = [];
    const PC = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends PC { constructor(...args) { super(...args); window.__roomPCs.push(this); } };
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async options => { const stream = await capture(options); window.__roomTracks.push(...stream.getTracks()); return stream; };
  });
  const page = await context.newPage(); page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000); monitor(page);
  return { context, page };
}
async function login(page, username, password) {
  await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 90000 });
  await page.getByRole('button', { name: 'Open Voice Rooms', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lounge', exact: true })).toBeVisible({ timeout: 60000 });
}
async function stats(page) {
  return page.evaluate(async () => {
    const rows = [];
    for (const pc of window.__roomPCs.filter(peer => peer.connectionState === 'connected')) for (const value of (await pc.getStats()).values()) if (value.type === 'inbound-rtp' && !value.isRemote) rows.push({ kind: value.kind, bytes: value.bytesReceived || 0, samples: value.totalSamplesReceived || 0, energy: value.totalAudioEnergy || 0 });
    return rows;
  });
}
async function audio(page, label) {
  await expect.poll(async () => (await stats(page)).some(row => row.kind === 'audio' && row.bytes > 0 && row.samples > 0 && row.energy > 0), { timeout: 45000 }).toBe(true);
  const enable = page.getByRole('button', { name: 'Enable sound', exact: true }); if (await enable.isVisible().catch(() => false)) await enable.click();
  await expect.poll(() => page.locator('.voice-audio-output audio').evaluateAll(nodes => nodes.some(node => node.currentTime > 0 && !node.paused && node.srcObject?.getAudioTracks().some(track => track.readyState === 'live'))), { timeout: 20000 }).toBe(true);
  check(label + ' receives remote audio', true);
}
async function participants(page) { return page.getByRole('list', { name: 'Room participants' }).locator('li').count(); }
async function clean(page) { await expect.poll(() => page.evaluate(() => window.__roomTracks.every(track => track.readyState === 'ended') && window.__roomPCs.every(peer => peer.connectionState === 'closed' || peer.connectionState === 'new' && !peer.localDescription && !peer.remoteDescription)), { timeout: 20000 }).toBe(true); }
async function join(page, roomName) {
  await page.getByRole('button', { name: new RegExp('^' + roomName + ',') }).click();
  await page.getByRole('button', { name: 'Join room', exact: true }).click();
}
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    await isolated();
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true,
      args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
    const password = randomBytes(24).toString('base64url');
    for (let index = 0; index < 3; index++) {
      const session = await newContext(browser); contexts.push(session.context); pages.push(session.page);
      const username = 'k6rooms-' + index + '-' + suffix, displayName = 'Rooms ' + String.fromCharCode(65 + index);
      await session.page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
      check('synthetic registration ' + index, (await api(session.page, '/api/auth/register', 'POST', { username, email: username + '@example.test', displayName, password })).status === 201);
      await login(session.page, username, password);
    }
    const [a, b, c] = pages;
    const roomName = 'K6 Room ' + suffix;
    await a.getByRole('button', { name: 'Create room', exact: true }).click();
    let dialog = a.getByRole('dialog');
    await dialog.getByLabel('Room name').fill(roomName);
    await dialog.getByRole('button', { name: 'Create room', exact: true }).click();
    await expect(a.getByRole('heading', { name: roomName, exact: true })).toBeVisible();
    const room = (await api(a, '/api/voice/rooms')).body.items.find(item => item.name === roomName);
    check('room created under authenticated owner', Boolean(room));
    check('invalid catalog room token is denied', [403, 404].includes((await api(a, '/api/voice/token', 'POST', { roomId: 'not-a-room-' + suffix })).status));
    check('community token path rejects a direct-call-shaped room id', [403, 404].includes((await api(a, '/api/voice/token', 'POST', { roomId: '00000000-0000-4000-8000-000000000000' })).status));
    check('unauthenticated room catalog is rejected', (await fetch(origin + '/api/voice/rooms', { headers: { Origin: origin } })).status === 401);

    // Concurrent joins of three participants prove the effective room capacity is not the direct-call limit of 2.
    await Promise.all([join(a, roomName), join(b, roomName), join(c, roomName)]);
    for (const page of pages) await expect(page.getByRole('list', { name: 'Room participants' }).locator('li')).toHaveCount(3, { timeout: 60000 });
    for (const [index, page] of pages.entries()) await audio(page, 'Participant ' + String.fromCharCode(65 + index));
    check('three simultaneous participants coexist beyond the direct-call limit', true);
    await a.getByRole('button', { name: 'Mute microphone', exact: true }).click();
    await expect(a.getByRole('button', { name: 'Unmute microphone', exact: true })).toBeVisible();
    await expect(b.getByRole('list', { name: 'Room participants' }).locator('li').filter({ hasText: 'Rooms A' }).getByLabel('Microphone muted')).toBeVisible();
    await a.getByRole('button', { name: 'Unmute microphone', exact: true }).click();
    check('mute state propagates to other participants', true);

    // Cross-room isolation: A remains in the first room, B and C join a second room.
    await b.getByRole('button', { name: 'Leave room', exact: true }).click(); await clean(b);
    await c.getByRole('button', { name: 'Leave room', exact: true }).click(); await clean(c);
    await expect(a.getByRole('list', { name: 'Room participants' }).locator('li')).toHaveCount(1, { timeout: 30000 });
    const secondName = 'K6 Side ' + suffix;
    await b.getByRole('button', { name: 'Create room', exact: true }).click(); dialog = b.getByRole('dialog');
    await dialog.getByLabel('Room name').fill(secondName); await dialog.getByRole('button', { name: 'Create room', exact: true }).click();
    await expect(b.getByRole('heading', { name: secondName, exact: true })).toBeVisible();
    await Promise.all([join(b, secondName), join(c, secondName)]);
    for (const page of [b, c]) await expect(page.getByRole('list', { name: 'Room participants' }).locator('li')).toHaveCount(2, { timeout: 60000 });
    await audio(b, 'Side room B'); await audio(c, 'Side room C');
    await expect(a.getByRole('list', { name: 'Room participants' }).locator('li')).toHaveCount(1);
    const aStatsBefore = (await stats(a)).filter(row => row.kind === 'audio').reduce((sum, row) => sum + row.bytes, 0);
    await sleep(2000);
    const aStatsAfter = (await stats(a)).filter(row => row.kind === 'audio').reduce((sum, row) => sum + row.bytes, 0);
    check('cross-room participants remain isolated', aStatsAfter === aStatsBefore && (await participants(a)) === 1);

    // Multiple tabs for the same session must not create a duplicate visible participant.
    const extra = await a.context().newPage(); extra.setDefaultTimeout(60000); extra.setDefaultNavigationTimeout(90000);
    await extra.goto(origin, { waitUntil: 'domcontentloaded', timeout: 90000 });
    const openRooms = extra.getByRole('button', { name: 'Open Voice Rooms', exact: true });
    if (await openRooms.isVisible().catch(() => false)) await openRooms.click();
    const duplicateJoin = extra.getByRole('button', { name: 'Join room', exact: true });
    if (await duplicateJoin.isVisible().catch(() => false)) await duplicateJoin.click();
    await sleep(4000);
    check('duplicate session tab does not add a duplicate participant', (await participants(a)) <= 1 || (await a.getByRole('list', { name: 'Room participants' }).locator('li').filter({ hasText: 'Rooms A' }).count()) <= 1);
    await extra.close();

    // Session revocation removes one participant and stops its media without affecting others.
    await api(c, '/api/auth/logout', 'POST');
    await expect(b.getByRole('list', { name: 'Room participants' }).locator('li')).toHaveCount(1, { timeout: 30000 });
    await clean(c);
    check('session revocation removes a room participant and releases media', true);
    check('revoked session cannot request another room token', [401, 403].includes((await c.evaluate(() => fetch('/api/voice/token', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomId: 'lounge' }) }).then(response => response.status)))));
    await b.getByRole('button', { name: 'Leave room', exact: true }).click(); await clean(b);
    await a.getByRole('button', { name: 'Leave room', exact: true }).click(); await clean(a);
    check('participant departure cleans media tracks', true);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400);
    console.error('Voice-room multiparty acceptance failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(page => page.evaluate(() => ({ pc: window.__roomPCs.map(peer => peer.connectionState), tracks: window.__roomTracks.map(track => track.readyState), alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent) })).catch(() => null)));
    process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const context of contexts) await context.close().catch(() => {});
    await browser?.close().catch(() => {});
    for (const child of owned.reverse()) {
      if (child.exitCode !== null) continue;
      if (process.platform === 'win32') await new Promise(resolve => { const stopProcess = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); stopProcess.once('exit', resolve); stopProcess.once('error', resolve); });
      else child.kill('SIGTERM');
    }
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + evidenceDir);
  }
})();
