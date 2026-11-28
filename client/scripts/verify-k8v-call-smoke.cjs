'use strict';
/* Post-Voice-Rooms authoritative private call + screen share smoke. */
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');

const origin = 'http://localhost:3001';
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(__dirname, '../../tmp/k8v/evidence/call-smoke-' + suffix);
const evidence = { checks: [], errors: 0, passed: false };
const check = (name, value = true) => { evidence.checks.push({ name, passed: Boolean(value) }); console.log((value ? 'PASS ' : 'FAIL ') + name); if (!value) throw new Error(name); };
async function api(page, route, method = 'GET', body) { return page.evaluate(async ({ route, method, body }) => { const headers = { Accept: 'application/json' }; if (method !== 'GET') { const c = await (await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' })).json(); headers['X-CSRF-Token'] = c.csrfToken; } if (body !== undefined) headers['Content-Type'] = 'application/json'; const r = await fetch(route, { method, headers, credentials: 'same-origin', cache: 'no-store', ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const t = await r.text(); let b = null; try { b = t ? JSON.parse(t) : null; } catch {} return { status: r.status, body: b }; }, { route, method, body }); }
async function login(page, username, password) { await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 }); await page.getByLabel('Username or email').fill(username); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: 'Sign In', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 90000 }); }
async function select(page, peer) { await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 }); await expect(page.getByRole('status', { name: 'Live connection' })).toContainText('Connected', { timeout: 90000 }); const button = page.getByRole('navigation', { name: 'Direct conversations' }).getByRole('button', { name: new RegExp('^' + peer + ',') }); await button.click(); await expect(page.getByRole('button', { name: 'Voice call ' + peer, exact: true })).toBeEnabled({ timeout: 45000 }); }
async function stats(page) { return page.evaluate(async () => { const rows = []; for (const pc of window.__pcs.filter(p => p.connectionState === 'connected')) for (const v of (await pc.getStats()).values()) if (v.type === 'inbound-rtp' && !v.isRemote) rows.push({ kind: v.kind, bytes: v.bytesReceived || 0, frames: v.framesDecoded || 0, samples: v.totalSamplesReceived || 0, energy: v.totalAudioEnergy || 0 }); return rows; }); }
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
    for (const account of [
      { username: 'k4alice_8a88b10b', password: 'K4v20!Synthetic-8a88b10b!Aa1', name: 'K4Alice' },
      { username: 'k4charlie_ea19a3fa', password: 'K4v20!Synthetic-ea19a3fa!Aa1', name: 'K4Charlie' },
    ]) {
      const ctx = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 } }); contexts.push(ctx);
      await ctx.addInitScript(() => {
        window.__pcs = []; window.__displayTracks = [];
        const PC = window.RTCPeerConnection; window.RTCPeerConnection = class extends PC { constructor(...a) { super(...a); window.__pcs.push(this); } };
        navigator.mediaDevices.getDisplayMedia = async () => { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'); let f = 0; const draw = () => { g.fillStyle = `hsl(${f++ % 360} 45% 35%)`; g.fillRect(0, 0, 640, 360); g.fillStyle = '#fff'; g.font = '24px sans-serif'; g.fillText('K8 private call screen', 20, 40); }; draw(); const id = setInterval(draw, 66); const stream = c.captureStream(15); const track = stream.getVideoTracks()[0]; track.addEventListener('ended', () => clearInterval(id)); window.__displayTracks.push(track); return stream; };
      });
      const page = await ctx.newPage(); pages.push(page); page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000); page.on('pageerror', () => { evidence.errors += 1; });
      await login(page, account.username, account.password); check('login ' + account.name, true);
    }
    const [alice, charlie] = pages;
    const me = [await api(alice, '/api/auth/me'), await api(charlie, '/api/auth/me')];
    const request = await api(alice, '/api/friends/requests', 'POST', { userId: me[1].body.user.id });
    if (request.status === 201) await api(charlie, '/api/friends/requests/' + request.body.request.id + '/accept', 'POST');
    const dm = await api(alice, '/api/conversations/dm', 'POST', { recipientId: me[1].body.user.id });
    check('private conversation available', [200, 201].includes(dm.status));
    await select(alice, 'K4Charlie'); await select(charlie, 'K4Alice');
    await alice.getByRole('button', { name: 'Voice call K4Charlie', exact: true }).click();
    await expect(charlie.getByRole('button', { name: 'Answer', exact: true })).toBeEnabled({ timeout: 30000 }); await charlie.getByRole('button', { name: 'Answer', exact: true }).click();
    for (const page of [alice, charlie]) await expect(page.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected', { timeout: 45000 });
    await expect.poll(async () => (await stats(alice)).some(r => r.kind === 'audio' && r.bytes > 0 && r.samples > 0), { timeout: 45000 }).toBe(true);
    await expect.poll(async () => (await stats(charlie)).some(r => r.kind === 'audio' && r.bytes > 0 && r.samples > 0), { timeout: 45000 }).toBe(true);
    check('private voice call bidirectional after Voice Rooms activation', true);
    await alice.getByRole('button', { name: 'Turn call camera on', exact: true }).click();
    await expect.poll(async () => (await stats(charlie)).some(r => r.kind === 'video' && r.frames > 0), { timeout: 45000 }).toBe(true);
    check('private video track works alongside Voice Rooms', true);
    await alice.getByRole('button', { name: 'Share screen', exact: true }).click();
    await expect(charlie.locator('.call-screen-stage')).toBeVisible({ timeout: 30000 });
    await expect(charlie.locator('.call-screen-stage video')).toBeVisible();
    await alice.getByRole('button', { name: 'Stop sharing screen', exact: true }).click();
    await expect(charlie.locator('.call-screen-stage')).toHaveCount(0, { timeout: 30000 });
    check('private screen sharing start/stop works alongside Voice Rooms', true);
    await alice.screenshot({ path: path.join(evidenceDir, 'private-call-screen.png') });
    for (const page of [alice, charlie]) { const hang = page.getByRole('button', { name: 'Hang up call', exact: true }); if (await hang.isVisible().catch(() => false)) await hang.click().catch(() => {}); }
    await expect.poll(() => alice.evaluate(() => window.__pcs.every(pc => pc.connectionState === 'closed' || pc.connectionState === 'new'))).toBe(true);
    check('private call cleanup after Voice Rooms activation', true);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400); console.error('Post-Voice-Rooms call smoke failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(p => p.evaluate(() => ({ state: document.querySelector('.direct-call-status')?.dataset.state, alerts: [...document.querySelectorAll('[role="alert"]')].map(n => n.textContent) })).catch(() => null)));
    for (const [i, page] of pages.entries()) await page.screenshot({ path: path.join(evidenceDir, 'failure-' + i + '.png') }).catch(() => {});
    process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const ctx of contexts) await ctx.close().catch(() => {});
    await browser?.close().catch(() => {});
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + path.join(evidenceDir, 'evidence.json'));
  }
})();
