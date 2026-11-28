'use strict';
/* K8 UI theme/navigation acceptance for Voice Rooms and AI Hub (isolated, no external calls). */
const { chromium, expect } = require('@playwright/test');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '../..'), client = path.join(root, 'client');
const suffix = randomBytes(4).toString('hex');
const scratch = path.resolve(root, '.cache/k8-ui-theme-' + suffix);
const evidenceDir = path.resolve(root, 'tmp/k8/evidence/ui-theme-' + suffix);
const evidence = { checks: [], errors: 0, passed: false };
const children = []; const sleep = ms => new Promise(r => setTimeout(r, ms));
const check = (name, value = true) => { evidence.checks.push({ name, passed: Boolean(value) }); console.log((value ? 'PASS ' : 'FAIL ') + name); if (!value) throw new Error(name); };
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function healthy(url) { for (let i = 0; i < 180; i++) { try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) return; } catch {} await sleep(500); } throw new Error('startup failed'); }
async function api(page, route, method = 'GET', body) { return page.evaluate(async ({ route, method, body }) => { const headers = { Accept: 'application/json' }; if (method !== 'GET') { const c = await (await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' })).json(); headers['X-CSRF-Token'] = c.csrfToken; } if (body !== undefined) headers['Content-Type'] = 'application/json'; const r = await fetch(route, { method, headers, credentials: 'same-origin', cache: 'no-store', ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const t = await r.text(); let b = null; try { b = t ? JSON.parse(t) : null; } catch {} return { status: r.status, body: b }; }, { route, method, body }); }
(async () => {
  fs.mkdirSync(scratch, { recursive: true }); fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; let origin;
  try {
    const env = Object.fromEntries(fs.readFileSync(path.join(root, 'docker/secrets/livekit/backend.env'), 'utf8').trim().split('\n').map(line => line.split('=')));
    const backendPort = await freePort(), frontendPort = await freePort(); origin = `http://localhost:${frontendPort}`;
    const start = (name, args, cwd, extra) => { const out = fs.createWriteStream(path.join(scratch, name + '.log')); const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...extra }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); children.push(child); child.stdout.pipe(out); child.stderr.pipe(out); child.on('error', () => {}); };
    start('backend', ['src/data/main.ts'], path.join(root, 'server'), { ...env, NODE_ENV: 'test', DATA_ROOT: path.join(root, 'DATA'), DB_PATH: path.join(scratch, 'isolated.sqlite'), HOST: '127.0.0.1', PORT: String(backendPort), AUTH_ALLOWED_ORIGINS: origin, AUTH_ALLOW_HTTP_LOCAL: 'true', VOICE_ROOMS_ENABLED: 'true', AI_REMOTE_ENABLED: 'false' });
    await healthy(`http://127.0.0.1:${backendPort}/healthz`);
    start('frontend', [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(frontendPort)], client, { NODE_ENV: 'development', AUTH_BACKEND_URL: `http://127.0.0.1:${backendPort}`, NEXT_PUBLIC_AUTH_MODE: 'api', NEXT_PUBLIC_AUTH_API_READY: 'true', NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth', NEXT_PUBLIC_LIVEKIT_ENABLED: 'true', NEXT_PUBLIC_DIRECT_CALLS_ENABLED: 'true', NEXT_PUBLIC_VOICE_ROOMS_ENABLED: 'true', NEXT_PUBLIC_LIVEKIT_URL: env.LIVEKIT_URL, NEXT_PUBLIC_AI_REMOTE_READY: 'false', CLIENT_TEST_DIST_DIR: '.next-e2ee-k8uitheme-' + suffix });
    await healthy(origin + '/login');
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); const page = await ctx.newPage();
    page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000); page.on('pageerror', () => { evidence.errors += 1; });
    const username = 'k8ui-' + suffix, password = randomBytes(24).toString('base64url');
    await page.goto(origin + '/login'); check('registration', (await api(page, '/api/auth/register', 'POST', { username, email: username + '@example.test', displayName: 'K8 UI', password })).status === 201);
    await page.getByLabel('Username or email').fill(username); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 60000 });
    for (const name of ['Chats', 'Friends', 'Groups', 'Files', 'AI Hub', 'Security']) check('navigation entry ' + name, await page.getByRole('button', { name: new RegExp('^' + name) }).count() > 0);
    check('Voice Rooms entry visible when enabled', await page.getByRole('button', { name: 'Open Voice Rooms', exact: true }).isVisible());
    await page.getByRole('button', { name: 'Open Voice Rooms', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Lounge', exact: true })).toBeVisible({ timeout: 60000 });
    check('Voice Rooms light theme and catalog load', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light');
    check('Voice Rooms desktop no overflow', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.screenshot({ path: path.join(evidenceDir, 'voice-rooms-light.png') });
    await page.evaluate(() => localStorage.setItem('secubuzz-theme', 'dark'));
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByRole('button', { name: 'Open Voice Rooms', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Lounge', exact: true })).toBeVisible({ timeout: 60000 });
    check('Voice Rooms dark theme', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    await page.screenshot({ path: path.join(evidenceDir, 'voice-rooms-dark.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    check('Voice Rooms mobile no overflow', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.screenshot({ path: path.join(evidenceDir, 'voice-rooms-mobile.png') });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('button', { name: 'Back to account', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 60000 });
    await page.getByRole('button', { name: /^AI Hub/ }).click();
    await expect(page.getByRole('heading', { name: 'AI Hub', exact: true })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole('status').filter({ hasText: /connected yet/i })).toBeVisible({ timeout: 30000 });
    check('AI Hub truthful unavailable state (no fake success)', true);
    await page.screenshot({ path: path.join(evidenceDir, 'ai-hub-dark.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    check('AI Hub mobile no overflow', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.screenshot({ path: path.join(evidenceDir, 'ai-hub-mobile.png') });
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
    await ctx.close();
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400); console.error('K8 UI theme acceptance failed: ' + evidence.failure); process.exitCode = 1;
  } finally {
    await browser?.close().catch(() => {});
    for (const child of children.reverse()) { if (child.exitCode !== null) continue; if (process.platform === 'win32') await new Promise(resolve => { const p = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); p.once('exit', resolve); p.once('error', resolve); }); else child.kill('SIGTERM'); }
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + path.join(evidenceDir, 'evidence.json'));
  }
})();
