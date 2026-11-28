'use strict';
/* K5 isolated call UI acceptance: incoming/outgoing, controls, themes, mobile, keyboard, reduced motion. */
const { chromium, expect } = require('@playwright/test');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

let origin = 'http://localhost:3001';
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(__dirname, '../../.cache/k5-call-ui-' + suffix);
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
  start('backend', ['src/data/main.ts'], path.join(root, 'server'), { ...env, NODE_ENV: 'test', DATA_ROOT: path.join(root, 'DATA'), DB_PATH: path.join(evidenceDir, 'isolated.sqlite'), HOST: '127.0.0.1', PORT: String(backendPort), AUTH_ALLOWED_ORIGINS: origin, AUTH_ALLOW_HTTP_LOCAL: 'true' });
  await healthy(`http://127.0.0.1:${backendPort}/healthz`);
  start('frontend', [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(frontendPort)], client,
    { NODE_ENV: 'development', AUTH_BACKEND_URL: `http://127.0.0.1:${backendPort}`, NEXT_PUBLIC_AUTH_MODE: 'api', NEXT_PUBLIC_AUTH_API_READY: 'true', NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth',
      NEXT_PUBLIC_LIVEKIT_ENABLED: 'false', NEXT_PUBLIC_DIRECT_CALLS_ENABLED: 'true', NEXT_PUBLIC_LIVEKIT_URL: env.LIVEKIT_URL, CLIENT_TEST_DIST_DIR: '.next-e2ee-k5ui-' + suffix });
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
async function newContext(browser, theme, options = {}) {
  const context = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 }, colorScheme: 'light', ...options });
  await context.addInitScript(({ theme }) => {
    try { if (location.hostname === 'localhost' && !localStorage.getItem('secubuzz-theme')) localStorage.setItem('secubuzz-theme', theme); } catch {}
    window.__callPCs = []; window.__callTracks = []; window.__callCaptures = [];
    const NativePC = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends NativePC { constructor(...args) { super(...args); window.__callPCs.push(this); } };
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async input => { const observed = { audio: Boolean(input.audio), video: Boolean(input.video), state: 'pending' }; window.__callCaptures.push(observed); try { const stream = await capture(input); observed.state = 'resolved'; window.__callTracks.push(...stream.getTracks()); return stream; } catch (error) { observed.state = error.name; throw error; } };
  }, { theme });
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
async function connected(pages) { for (const page of pages) await expect(page.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected', { timeout: 45000 }); }
async function closeCall(pages) {
  for (const page of pages) {
    const close = page.getByRole('button', { name: 'Close call', exact: true });
    if (await close.isVisible().catch(() => false)) await close.click().catch(() => {});
  }
}
async function hangUp(pages) {
  for (const page of pages) { const button = page.getByRole('button', { name: 'Hang up call', exact: true }); if (await button.isVisible().catch(() => false)) await button.click().catch(() => {}); }
  await sleep(1000); await closeCall(pages);
}
async function noOverflow(page) { return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); }
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    await isolated();
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true,
      args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
    const password = randomBytes(24).toString('base64url');
    const desktop = [];
    for (let index = 0; index < 2; index++) {
      const session = await newContext(browser, 'light'); contexts.push(session.context); pages.push(session.page); desktop.push(session.page);
      const username = 'k5ui-' + index + '-' + suffix, displayName = index ? 'UI Bob' : 'UI Alice';
      await session.page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
      const registration = await api(session.page, '/api/auth/register', 'POST', { username, email: username + '@example.test', displayName, password });
      check('synthetic UI registration ' + index, registration.status === 201);
      await login(session.page, username, password);
    }
    const [alice, bob] = desktop;
    const friend = await api(alice, '/api/friends/requests', 'POST', { userId: (await api(bob, '/api/auth/me')).body.user.id });
    check('UI friendship request', friend.status === 201);
    check('UI friendship acceptance', (await api(bob, '/api/friends/requests/' + friend.body.request.id + '/accept', 'POST')).status === 200);
    check('UI direct conversation', [200, 201].includes((await api(alice, '/api/conversations/dm', 'POST', { recipientId: (await api(bob, '/api/auth/me')).body.user.id })).status));
    await select(alice, 'UI Bob'); await select(bob, 'UI Alice');

    check('light theme applied by preference', (await alice.evaluate(() => document.documentElement.dataset.theme)) === 'light');
    await alice.getByRole('button', { name: 'Voice call UI Bob', exact: true }).click();
    const outgoing = alice.locator('.floating-call-panel[aria-label="Call with UI Bob"]');
    await expect(outgoing).toBeVisible({ timeout: 30000 });
    await expect(outgoing.locator('.direct-call-status')).toHaveAttribute('data-state', 'ringing');
    await expect(outgoing.getByText('Ringing', { exact: true })).toBeVisible();
    check('outgoing call state visible before capture', (await alice.evaluate(() => window.__callCaptures.length)) === 0);
    const incoming = bob.locator('.incoming-call-notification');
    await expect(incoming).toBeVisible({ timeout: 30000 });
    await expect(incoming.getByText(/UI Alice is calling\. Incoming voice call\./)).toBeVisible();
    await expect(incoming.getByRole('button', { name: 'Decline', exact: true })).toBeVisible();
    const answer = incoming.getByRole('button', { name: 'Answer', exact: true });
    await expect(answer).toBeVisible();
    await bob.evaluate(() => document.body.focus());
    let keyboardReached = false;
    for (let i = 0; i < 80; i++) {
      await bob.keyboard.press('Tab');
      keyboardReached = await bob.evaluate(() => document.activeElement?.textContent?.trim() === 'Answer' && Boolean(document.activeElement.closest('.incoming-call-notification')));
      if (keyboardReached) break;
    }
    check('incoming dialog controls are keyboard reachable', keyboardReached);
    await answer.click();
    await connected([alice, bob]);
    await expect(alice.getByRole('group', { name: 'Call controls' })).toBeVisible();
    await expect(alice.getByRole('button', { name: /call microphone/i })).toBeVisible();
    await expect(alice.getByRole('button', { name: /call camera/i })).toBeVisible();
    await expect(alice.getByRole('button', { name: 'Hang up call', exact: true })).toBeVisible();
    await expect(alice.getByText(/LiveKit transport encryption/)).toBeVisible();
    await expect(alice.getByText(/End-to-end media encryption is not enabled/)).toBeVisible();
    check('active voice UI, controls and transport-encryption disclosure present', true);
    check('accepted call captures synthetic microphone on both endpoints',
      (await alice.evaluate(() => window.__callCaptures.some(capture => capture.audio && capture.state === 'resolved'))) &&
      (await bob.evaluate(() => window.__callCaptures.some(capture => capture.audio && capture.state === 'resolved'))));
    await hangUp([alice, bob]);

    // Dark theme, video call interface.
    for (const page of [alice, bob]) {
      await page.evaluate(() => localStorage.setItem('secubuzz-theme', 'dark'));
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
      await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 90000 });
    }
    await select(alice, 'UI Bob'); await select(bob, 'UI Alice');
    check('dark theme applied by preference', (await alice.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    await alice.getByRole('button', { name: 'Video call UI Bob', exact: true }).click();
    await expect(alice.locator('.floating-call-panel[aria-label="Call with UI Bob"]')).toBeVisible({ timeout: 30000 });
    await expect(bob.locator('.incoming-call-notification').getByText(/UI Alice is calling\. Incoming video call\./)).toBeVisible({ timeout: 30000 });
    await bob.locator('.incoming-call-notification').getByRole('button', { name: 'Answer', exact: true }).click();
    await connected([alice, bob]);
    await expect(alice.locator('video').first()).toBeVisible({ timeout: 30000 });
    check('active video interface renders local video and dark theme', true);
    await hangUp([alice, bob]);
    await contexts[1].close();

    // Mobile + reduced-motion recipient.
    const bobSession = await newContext(browser, 'light', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    contexts.push(bobSession.context); pages.push(bobSession.page);
    await bobSession.page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await login(bobSession.page, 'k5ui-1-' + suffix, password);
    await select(bobSession.page, 'UI Alice');
    check('reduced-motion preference is active', await bobSession.page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
    check('mobile workspace has no horizontal overflow before call', await noOverflow(bobSession.page));
    await alice.getByRole('button', { name: 'Voice call UI Bob', exact: true }).click();
    await expect(bobSession.page.locator('.incoming-call-notification')).toBeVisible({ timeout: 30000 });
    check('mobile incoming dialog fits without horizontal overflow', await noOverflow(bobSession.page));
    await bobSession.page.locator('.incoming-call-notification').getByRole('button', { name: 'Answer', exact: true }).click();
    await connected([alice, bobSession.page]);
    check('mobile active call fits without horizontal overflow', await noOverflow(bobSession.page));
    await expect(bobSession.page.getByRole('group', { name: 'Call controls' })).toBeVisible();
    check('mobile active call exposes call controls under reduced motion', true);
    await hangUp([alice, bobSession.page]);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400);
    console.error('Call UI acceptance failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(page => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, width: innerWidth, scrollWidth: document.documentElement.scrollWidth, alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent), callState: document.querySelector('.direct-call-status')?.dataset.state })).catch(() => null)));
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
