'use strict';
/* K6: real 300s empty-room expiry timing for a community catalog room. */
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { randomBytes, randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const { spawn } = require('node:child_process');
const { chromium, expect } = require('@playwright/test');

const root = path.resolve(__dirname, '../..');
const client = path.join(root, 'client');
const serverRequire = createRequire(path.join(root, 'server/package.json'));
const { RoomServiceClient } = serverRequire('livekit-server-sdk');
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(root, 'tmp/k6/evidence');
const scratch = path.resolve(root, '.cache/k6-room-expiry-' + suffix);
const evidence = { checks: [], passed: false };
const children = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, value = true) => { evidence.checks.push({ name, passed: Boolean(value) }); console.log((value ? 'PASS ' : 'FAIL ') + name); if (!value) throw new Error(name); };
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function healthy(url) { for (let i = 0; i < 180; i++) { try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) return; } catch {} await sleep(500); } throw new Error('isolated startup failed'); }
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
(async () => {
  fs.mkdirSync(scratch, { recursive: true }); fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const pages = [], contexts = [];
  try {
    const env = Object.fromEntries(fs.readFileSync(path.join(root, 'docker/secrets/livekit/backend.env'), 'utf8').trim().split('\n').map(line => line.split('=')));
    const backendPort = await freePort(), frontendPort = await freePort(), origin = `http://localhost:${frontendPort}`;
    const start = (name, args, cwd, extra) => { const out = fs.createWriteStream(path.join(scratch, name + '.log')); const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...extra }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); children.push(child); child.stdout.pipe(out); child.stderr.pipe(out); child.on('error', () => {}); };
    start('backend', ['src/data/main.ts'], path.join(root, 'server'), { ...env, NODE_ENV: 'test', DATA_ROOT: path.join(root, 'DATA'), DB_PATH: path.join(scratch, 'isolated.sqlite'), HOST: '127.0.0.1', PORT: String(backendPort), AUTH_ALLOWED_ORIGINS: origin, AUTH_ALLOW_HTTP_LOCAL: 'true', VOICE_ROOMS_ENABLED: 'true' });
    await healthy(`http://127.0.0.1:${backendPort}/healthz`);
    start('frontend', [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(frontendPort)], client,
      { NODE_ENV: 'development', AUTH_BACKEND_URL: `http://127.0.0.1:${backendPort}`, NEXT_PUBLIC_AUTH_MODE: 'api', NEXT_PUBLIC_AUTH_API_READY: 'true', NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth',
        NEXT_PUBLIC_LIVEKIT_ENABLED: 'true', NEXT_PUBLIC_DIRECT_CALLS_ENABLED: 'false', NEXT_PUBLIC_VOICE_ROOMS_ENABLED: 'true', NEXT_PUBLIC_LIVEKIT_URL: env.LIVEKIT_URL, CLIENT_TEST_DIST_DIR: '.next-e2ee-k6expiry-' + suffix });
    await healthy(origin + '/login');
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
    const context = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 } }); contexts.push(context);
    await context.addInitScript(() => { const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = input => capture(input); });
    const page = await context.newPage(); pages.push(page); page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000);
    const username = 'k6expiry-' + suffix, password = randomBytes(24).toString('base64url');
    await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
    check('synthetic registration', (await api(page, '/api/auth/register', 'POST', { username, email: username + '@example.test', displayName: 'Expiry User', password })).status === 201);
    await page.getByLabel('Username or email').fill(username); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 90000 });
    await page.getByRole('button', { name: 'Open Voice Rooms', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Lounge', exact: true })).toBeVisible({ timeout: 60000 });
    const roomName = 'Expiry ' + suffix;
    await page.getByRole('button', { name: 'Create room', exact: true }).click();
    const dialog = page.getByRole('dialog'); await dialog.getByLabel('Room name').fill(roomName); await dialog.getByRole('button', { name: 'Create room', exact: true }).click();
    await expect(page.getByRole('heading', { name: roomName, exact: true })).toBeVisible();
    const room = (await api(page, '/api/voice/rooms')).body.items.find(item => item.name === roomName);
    check('catalog room created', Boolean(room));
    await page.getByRole('button', { name: 'Join room', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Room participants' }).locator('li')).toHaveCount(1, { timeout: 60000 });
    await page.getByRole('button', { name: 'Leave room', exact: true }).click();
    await expect.poll(() => page.evaluate(() => true), { timeout: 5000 }).toBe(true);
    const service = new RoomServiceClient(env.LIVEKIT_URL.replace(/^ws/, 'http'), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, { requestTimeout: 5 });
    const livekitRoomName = 'voice:' + require('node:crypto').createHash('sha256').update('catalog:' + room.id).digest('hex');
    const roomsAfterLeave = await service.listRooms();
    check('room still exists immediately after the last participant leaves', roomsAfterLeave.some(item => item.name === livekitRoomName));
    const departureStart = Date.now(); let departureGone = false;
    while (Date.now() - departureStart < 90000) {
      await sleep(5000);
      const rooms = await service.listRooms();
      if (!rooms.some(item => item.name === livekitRoomName)) { departureGone = true; break; }
    }
    const departureSeconds = Math.round((Date.now() - departureStart) / 1000);
    evidence.departureCleanupSeconds = departureSeconds;
    check('configured departure cleanup removes the room after the last participant', departureGone && departureSeconds >= 20 && departureSeconds <= 75);

    // Initial empty-room expiration: create the catalog room and request a token, but never join.
    const emptyName = 'Empty ' + suffix;
    const emptyCreated = await api(page, '/api/voice/rooms', 'POST', { name: emptyName, requestId: randomUUID() });
    check('initial empty catalog room created', emptyCreated.status === 201);
    const emptyRoom = emptyCreated.body.room;
    const emptyToken = await api(page, '/api/voice/token', 'POST', { roomId: emptyRoom.id });
    check('catalog token prepared an initially empty LiveKit room', emptyToken.status === 200);
    const emptyLivekitName = 'voice:' + require('node:crypto').createHash('sha256').update('catalog:' + emptyRoom.id).digest('hex');
    check('initially empty room exists before expiry', (await service.listRooms()).some(item => item.name === emptyLivekitName));
    const emptyStart = Date.now(); let emptyGone = false;
    while (Date.now() - emptyStart < 360000) {
      await sleep(10000);
      const rooms = await service.listRooms();
      if (!rooms.some(item => item.name === emptyLivekitName)) { emptyGone = true; break; }
    }
    const emptySeconds = Math.round((Date.now() - emptyStart) / 1000);
    evidence.emptyRoomExpirySeconds = emptySeconds;
    check('configured 300s initial empty-room expiry removes the LiveKit room', emptyGone && emptySeconds >= 280 && emptySeconds <= 350);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400); console.error('Room expiry acceptance failed: ' + evidence.failure); process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const context of contexts) await context.close().catch(() => {});
    await browser?.close().catch(() => {});
    for (const child of children.reverse()) { if (child.exitCode !== null) continue; if (process.platform === 'win32') await new Promise(resolve => { const stopProcess = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); stopProcess.once('exit', resolve); stopProcess.once('error', resolve); }); else child.kill('SIGTERM'); }
    fs.writeFileSync(path.join(evidenceDir, 'community-voice-rooms-expiry.json'), JSON.stringify(evidence, null, 2));
    console.log('Evidence: ' + path.join(evidenceDir, 'community-voice-rooms-expiry.json'));
  }
})();
