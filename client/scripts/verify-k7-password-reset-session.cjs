'use strict';
/* K7: password reset revokes sessions, terminates an active call, preserves existing E2EE device/history. */
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { randomBytes, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { chromium, expect } = require('@playwright/test');

const root = path.resolve(__dirname, '../..');
const client = path.join(root, 'client');
const suffix = randomBytes(4).toString('hex');
const scratch = path.resolve(root, '.cache/k7-reset-session-' + suffix);
const evidenceDir = path.resolve(root, 'tmp/k7/evidence');
const tokenFile = path.join(scratch, 'reset-url.txt');
const evidence = { checks: [], errors: 0, passed: false };
let origin;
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
async function newContext(browser) {
  const context = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => {
    window.__callTracks = []; window.__callPCs = [];
    const PC = window.RTCPeerConnection; window.RTCPeerConnection = class extends PC { constructor(...args) { super(...args); window.__callPCs.push(this); } };
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async options => { const stream = await capture(options); window.__callTracks.push(...stream.getTracks()); return stream; };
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
async function enroll(page) {
  const button = page.getByRole('button', { name: /^Enroll this browser/ });
  await expect(button).toBeVisible({ timeout: 30000 });
  page.once('dialog', dialog => dialog.accept()); await button.click();
  await expect(page.getByText('Secure device ready', { exact: true })).toBeVisible({ timeout: 60000 });
}
async function deviceId(page, actor) {
  return page.evaluate(async actor => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('secubuzz-e2ee-v1', 1); request.onsuccess = () => resolve(request.result); request.onerror = reject; });
    try { const value = await new Promise((resolve, reject) => { const request = db.transaction('records', 'readonly').objectStore('records').get(JSON.stringify([actor, 'device', ''])); request.onsuccess = () => resolve(request.result); request.onerror = reject; }); return value?.deviceId ?? null; }
    finally { db.close(); }
  }, actor);
}
async function select(page, peer) {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await expect(page.getByRole('status', { name: 'Live connection' })).toContainText('Connected', { timeout: 90000 });
  await page.getByRole('navigation', { name: 'Direct conversations' }).getByRole('button', { name: new RegExp('^' + peer + ',') }).click();
  await expect(page.getByText('Secure message ready', { exact: true })).toBeVisible({ timeout: 60000 });
}
async function connected(pages) { for (const page of pages) await expect(page.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected', { timeout: 45000 }); }
async function tracksEnded(pages) { for (const page of pages) await expect.poll(() => page.evaluate(() => window.__callTracks.every(track => track.readyState === 'ended')), { timeout: 45000 }).toBe(true); }
(async () => {
  fs.mkdirSync(scratch, { recursive: true }); fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    const env = Object.fromEntries(fs.readFileSync(path.join(root, 'docker/secrets/livekit/backend.env'), 'utf8').trim().split('\n').map(line => line.split('=')));
    const backendPort = await freePort(), frontendPort = await freePort(); origin = `http://localhost:${frontendPort}`;
    const start = (name, args, cwd, extra) => { const out = fs.createWriteStream(path.join(scratch, name + '.log')); const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...extra }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); children.push(child); child.stdout.pipe(out); child.stderr.pipe(out); child.on('error', () => {}); };
    start('backend', [path.join(client, 'tmp/k7-capture-realtime-backend.ts'), tokenFile], root, { ...env, NODE_ENV: 'test', DATA_ROOT: path.join(root, 'DATA'), DB_PATH: path.join(scratch, 'reset.sqlite'), HOST: '127.0.0.1', PORT: String(backendPort), AUTH_ALLOWED_ORIGINS: origin, AUTH_ALLOW_HTTP_LOCAL: 'true', PASSWORD_RESET_APP_ORIGIN: origin, PASSWORD_RESET_TTL_SECONDS: '600', PASSWORD_RESET_EMAIL_PROVIDER: 'capture', VOICE_ROOMS_ENABLED: 'false' });
    await healthy(`http://127.0.0.1:${backendPort}/healthz`);
    start('frontend', [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(frontendPort)], client,
      { NODE_ENV: 'development', AUTH_BACKEND_URL: `http://127.0.0.1:${backendPort}`, NEXT_PUBLIC_AUTH_MODE: 'api', NEXT_PUBLIC_AUTH_API_READY: 'true', NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth',
        NEXT_PUBLIC_LIVEKIT_ENABLED: 'true', NEXT_PUBLIC_DIRECT_CALLS_ENABLED: 'true', NEXT_PUBLIC_VOICE_ROOMS_ENABLED: 'false', NEXT_PUBLIC_LIVEKIT_URL: env.LIVEKIT_URL, CLIENT_TEST_DIST_DIR: '.next-e2ee-k7reset-' + suffix });
    await healthy(origin + '/login');
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
    const password = randomBytes(24).toString('base64url'), newPassword = randomBytes(24).toString('base64url');
    const users = [];
    for (let index = 0; index < 2; index++) {
      const session = await newContext(browser); contexts.push(session.context); pages.push(session.page);
      const username = 'k7reset-' + index + '-' + suffix, displayName = index ? 'K7 Bob' : 'K7 Alice';
      await session.page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
      check('synthetic registration ' + index, (await api(session.page, '/api/auth/register', 'POST', { username, email: username + '@example.test', displayName, password })).status === 201);
      await login(session.page, username, password); await enroll(session.page);
      users.push({ username, displayName, id: (await api(session.page, '/api/auth/me')).body.user.id });
    }
    const [alice, bob] = pages;
    const aliceDevice = await deviceId(alice, users[0].id); check('Alice device enrolled before reset', Boolean(aliceDevice));
    const friend = await api(alice, '/api/friends/requests', 'POST', { userId: users[1].id }); check('friendship request', friend.status === 201);
    check('friendship acceptance', (await api(bob, '/api/friends/requests/' + friend.body.request.id + '/accept', 'POST')).status === 200);
    check('direct conversation', [200, 201].includes((await api(alice, '/api/conversations/dm', 'POST', { recipientId: users[1].id })).status));
    await select(alice, 'K7 Bob'); await select(bob, 'K7 Alice');
    const message = 'Before reset ' + suffix;
    await alice.getByRole('textbox', { name: /^Message to / }).fill(message);
    await alice.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(bob.getByRole('log').getByText(message, { exact: true })).toBeVisible({ timeout: 30000 });
    check('encrypted message delivered before reset', true);

    await alice.getByRole('button', { name: 'Voice call K7 Bob', exact: true }).click();
    await expect(bob.getByRole('button', { name: 'Answer', exact: true })).toBeEnabled({ timeout: 30000 });
    await bob.getByRole('button', { name: 'Answer', exact: true }).click();
    await connected([alice, bob]);
    check('active call connected before password reset', true);

    const forgot = await api(alice, '/api/auth/forgot-password', 'POST', { email: users[0].username + '@example.test' });
    check('forgot-password generic response', forgot.status === 200 && forgot.body?.status === 'accepted');
    for (let i = 0; i < 80 && !(fs.existsSync(tokenFile) && fs.readFileSync(tokenFile, 'utf8').length); i++) await sleep(100);
    const resetUrl = fs.readFileSync(tokenFile, 'utf8');
    const resetToken = new URL(resetUrl).searchParams.get('token');
    check('capture provider produced a reset token', /^[A-Za-z0-9_-]{43}$/.test(resetToken || ''));
    const resetContext = await browser.newContext(); const resetPage = await resetContext.newPage(); resetPage.setDefaultTimeout(60000);
    await resetPage.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
    const reset = await api(resetPage, '/api/auth/reset-password', 'POST', { token: resetToken, password: newPassword });
    check('password reset accepted', reset.status === 200 && reset.body?.status === 'reset');
    const oldLogin = await api(resetPage, '/api/auth/login', 'POST', { identifier: users[0].username, password });
    check('old password rejected', oldLogin.status === 401);
    await resetContext.close();

    await tracksEnded([alice, bob]);
    check('active call terminated after password reset revoked the session', true);
    check('old session is revoked', (await api(alice, '/api/auth/me')).status === 401);
    await alice.context().clearCookies();
    await login(alice, users[0].username, newPassword);
    await expect(alice.getByText('Secure device ready', { exact: true })).toBeVisible({ timeout: 60000 });
    check('existing enrolled device signs in with the new password', (await deviceId(alice, users[0].id)) === aliceDevice);
    await select(alice, 'K7 Bob');
    await expect(alice.getByRole('log').getByText(message, { exact: true })).toBeVisible({ timeout: 30000 });
    check('existing encrypted history remains decryptable on the same device', true);

    const fresh = await newContext(browser); contexts.push(fresh.context); pages.push(fresh.page);
    await login(fresh.page, users[0].username, newPassword);
    await expect(fresh.page.getByRole('button', { name: /^Enroll this browser/ })).toBeVisible({ timeout: 30000 });
    check('fresh browser has no enrolled device and cannot claim history recovery', (await deviceId(fresh.page, users[0].id)) === null);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400); console.error('K7 reset/session acceptance failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(page => page.evaluate(() => ({ callState: document.querySelector('.direct-call-status')?.dataset.state, tracks: window.__callTracks?.map(track => track.readyState), alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent) })).catch(() => null)));
    process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const context of contexts) await context.close().catch(() => {});
    await browser?.close().catch(() => {});
    for (const child of children.reverse()) { if (child.exitCode !== null) continue; if (process.platform === 'win32') await new Promise(resolve => { const stopProcess = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); stopProcess.once('exit', resolve); stopProcess.once('error', resolve); }); else child.kill('SIGTERM'); }
    if (fs.existsSync(tokenFile)) fs.rmSync(tokenFile, { force: true });
    fs.writeFileSync(path.join(evidenceDir, 'password-reset-session-e2ee.json'), JSON.stringify(evidence, null, 2));
    console.log('Evidence: ' + path.join(evidenceDir, 'password-reset-session-e2ee.json'));
  }
})();
