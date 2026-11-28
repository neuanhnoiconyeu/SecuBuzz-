'use strict';
/* K6 isolated screen-sharing acceptance. Synthetic canvas capture only; never captures the desktop. */
const { chromium, expect } = require('@playwright/test');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const authoritative = process.argv.includes('--authoritative');
let origin = 'http://localhost:3001';
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(__dirname, authoritative ? '../../tmp/k6/evidence/authoritative-screen-share-' + suffix : '../../.cache/k6-screen-share-' + suffix);
const evidence = { checks: [], errors: 0, displayCalls: 0, passed: false };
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
      NEXT_PUBLIC_LIVEKIT_ENABLED: 'false', NEXT_PUBLIC_DIRECT_CALLS_ENABLED: 'true', NEXT_PUBLIC_VOICE_ROOMS_ENABLED: 'false', NEXT_PUBLIC_LIVEKIT_URL: env.LIVEKIT_URL, CLIENT_TEST_DIST_DIR: '.next-e2ee-k6share-' + suffix });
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
async function newContext(browser) {
  const context = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => {
    window.__callPCs = []; window.__callTracks = []; window.__displayCalls = []; window.__displayTracks = [];
    window.__displayBehavior = 'allow';
    const PC = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends PC { constructor(...args) { super(...args); window.__callPCs.push(this); } };
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async options => { const stream = await capture(options); window.__callTracks.push(...stream.getTracks()); return stream; };
    const display = navigator.mediaDevices.getDisplayMedia?.bind(navigator.mediaDevices);
    navigator.mediaDevices.getDisplayMedia = async options => {
      const observed = { state: 'pending', at: Date.now() }; window.__displayCalls.push(observed);
      if (window.__displayBehavior === 'deny') { observed.state = 'NotAllowedError'; throw new DOMException('Synthetic permission denial', 'NotAllowedError'); }
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360; const ctx = canvas.getContext('2d');
      let frame = 0;
      const draw = () => { ctx.fillStyle = `hsl(${frame % 360} 45% 35%)`; ctx.fillRect(0, 0, 640, 360); ctx.fillStyle = '#fff'; ctx.font = '24px sans-serif'; ctx.fillText('Synthetic K6 screen share', 20, 40); frame += 1; };
      draw(); const timer = setInterval(draw, 66);
      const stream = canvas.captureStream(15);
      const track = stream.getVideoTracks()[0];
      track.addEventListener('ended', () => clearInterval(timer));
      observed.state = 'resolved'; window.__displayTracks.push(track);
      try { if (typeof display === 'function') { /* preserve browser permission hooks in real use */ } } catch {}
      return stream;
    };
  });
  const page = await context.newPage(); page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000);
  page.on('pageerror', () => { evidence.errors += 1; });
  return { context, page };
}
async function login(page, username, password) {
  await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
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
async function callAndAnswer(alice, bob) {
  await alice.getByRole('button', { name: 'Voice call Share Bob', exact: true }).click();
  await expect(bob.getByRole('button', { name: 'Answer', exact: true })).toBeEnabled({ timeout: 30000 });
  await bob.getByRole('button', { name: 'Answer', exact: true }).click();
  for (const page of [alice, bob]) await expect(page.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected', { timeout: 45000 });
}
async function hangUp(pages) {
  for (const page of pages) { const button = page.getByRole('button', { name: 'Hang up call', exact: true }); if (await button.isVisible().catch(() => false)) await button.click().catch(() => {}); }
  for (const page of pages) {
    for (let attempt = 0; attempt < 30; attempt++) { const close = page.getByRole('button', { name: 'Close call', exact: true }); if (!(await close.isVisible().catch(() => false))) break; await close.click().catch(() => {}); await page.waitForTimeout(400); }
  }
}
async function tracksEnded(pages) { for (const page of pages) await expect.poll(() => page.evaluate(() => window.__callTracks.every(track => track.readyState === 'ended') && window.__displayTracks.every(track => track.readyState === 'ended')), { timeout: 30000 }).toBe(true); }
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    if (!authoritative) await isolated(); else evidence.origin = origin;
    const videoFixture = path.join(evidenceDir, 'synthetic.y4m'), width = 320, height = 240;
    const frames = [Buffer.from(`YUV4MPEG2 W${width} H${height} F15:1 Ip A1:1 C420jpeg\n`)];
    for (let i = 0; i < 600; i++) { const pixels = Buffer.alloc(width * height * 3 / 2, 128); pixels.fill(30 + (i % 30) * 6, 0, width * height); frames.push(Buffer.from('FRAME\n'), pixels); }
    fs.writeFileSync(videoFixture, Buffer.concat(frames));
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true,
      args: ['--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + videoFixture, '--autoplay-policy=no-user-gesture-required'] });
    const password = randomBytes(24).toString('base64url');
    for (let index = 0; index < 2; index++) {
      const session = await newContext(browser); contexts.push(session.context); pages.push(session.page);
      const username = 'k6share-' + index + '-' + suffix, displayName = index ? 'Share Bob' : 'Share Alice';
      await session.page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
      check('synthetic registration ' + index, (await api(session.page, '/api/auth/register', 'POST', { username, email: username + '@example.test', displayName, password })).status === 201);
      await login(session.page, username, password);
    }
    const [alice, bob] = pages;
    const users = [ (await api(alice, '/api/auth/me')).body.user, (await api(bob, '/api/auth/me')).body.user ];
    const friend = await api(alice, '/api/friends/requests', 'POST', { userId: users[1].id }); check('friendship request', friend.status === 201);
    check('friendship acceptance', (await api(bob, '/api/friends/requests/' + friend.body.request.id + '/accept', 'POST')).status === 200);
    check('direct conversation', [200, 201].includes((await api(alice, '/api/conversations/dm', 'POST', { recipientId: users[1].id })).status));
    await select(alice, 'Share Bob'); await select(bob, 'Share Alice');
    await callAndAnswer(alice, bob);
    check('voice call connected before sharing', true);

    const share = alice.getByRole('button', { name: 'Share screen', exact: true });
    const stop = alice.getByRole('button', { name: 'Stop sharing screen', exact: true });
    await share.click();
    await expect(stop).toBeVisible({ timeout: 30000 });
    await expect(alice.getByText('You are sharing your screen.', { exact: true })).toBeVisible();
    await expect(bob.locator('.call-screen-stage')).toBeVisible({ timeout: 30000 });
    await expect(bob.locator('.call-screen-stage video')).toBeVisible();
    await alice.screenshot({ path: path.join(evidenceDir, 'screen-share-local.png') });
    await bob.screenshot({ path: path.join(evidenceDir, 'screen-share-remote.png') });
    check('user-initiated synthetic screen share publishes and renders remotely', (await alice.evaluate(() => window.__displayCalls.length)) === 1 && (await alice.evaluate(() => window.__displayTracks[0].readyState)) === 'live');

    await alice.getByRole('button', { name: 'Turn call camera on', exact: true }).click();
    await expect(alice.getByRole('button', { name: 'Turn call camera off', exact: true })).toBeEnabled({ timeout: 30000 });
    await expect(bob.locator('.call-screen-stage')).toBeVisible();
    check('camera and microphone coexist with screen sharing', true);
    await alice.getByRole('button', { name: 'Turn call camera off', exact: true }).click();

    await stop.click();
    await expect(bob.locator('.call-screen-stage')).toHaveCount(0, { timeout: 30000 });
    await expect.poll(() => alice.evaluate(() => window.__displayTracks.every(track => track.readyState === 'ended'))).toBe(true);
    check('stop sharing removes remote stage and ends capture track', true);

    await share.click(); await expect(stop).toBeVisible({ timeout: 30000 }); await stop.click();
    await share.click(); await expect(stop).toBeVisible({ timeout: 30000 }); await stop.click();
    check('repeated start/stop cycles succeed', (await alice.evaluate(() => window.__displayCalls.length)) >= 3);

    await alice.evaluate(() => { window.__displayBehavior = 'deny'; });
    await share.click();
    await expect(alice.getByText(/Screen sharing could not start or was cancelled/)).toBeVisible({ timeout: 20000 });
    await expect(alice.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected');
    check('screen permission denial is explained and voice stays connected', true);
    await alice.evaluate(() => { window.__displayBehavior = 'allow'; });

    await share.click(); await expect(stop).toBeVisible({ timeout: 30000 });
    await bob.context().setOffline(true); await sleep(3000); await bob.context().setOffline(false);
    await expect(bob.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected', { timeout: 60000 });
    await expect(bob.locator('.call-screen-stage')).toBeVisible({ timeout: 30000 });
    check('network interruption reconnects while sharing', true);

    const extra = await newContext(browser); contexts.push(extra.context); pages.push(extra.page);
    await login(extra.page, 'k6share-0-' + suffix, password);
    await sleep(3000);
    check('additional tab never auto-starts screen capture', (await extra.page.evaluate(() => window.__displayCalls.length)) === 0);
    await extra.context.close();

    // Native browser Stop-sharing via the picker/source-ended path cannot be faithfully driven by
    // the synthetic canvas in headless Chrome; it remains PENDING physical-browser acceptance.
    evidence.nativeStopPending = true;

    await hangUp([alice, bob]);
    await tracksEnded([alice, bob]);
    await expect(bob.locator('.call-screen-stage')).toHaveCount(0);
    check('call termination while sharing releases screen/call resources', true);

    await select(alice, 'Share Bob'); await select(bob, 'Share Alice');
    await callAndAnswer(alice, bob);
    await share.click(); await expect(stop).toBeVisible({ timeout: 30000 });
    await api(alice, '/api/auth/logout', 'POST');
    await tracksEnded([alice, bob]);
    await expect(bob.locator('.call-screen-stage')).toHaveCount(0, { timeout: 30000 });
    check('logout/session revocation stops sharing and call media', true);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400);
    console.error('Screen-share acceptance failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(page => page.evaluate(() => ({ callState: document.querySelector('.direct-call-status')?.dataset.state, displayCalls: window.__displayCalls, tracks: window.__displayTracks.map(track => track.readyState), alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent) })).catch(() => null)));
    for (const [index, page] of pages.entries()) await page.screenshot({ path: path.join(evidenceDir, 'failure-' + index + '.png') }).catch(() => {});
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
