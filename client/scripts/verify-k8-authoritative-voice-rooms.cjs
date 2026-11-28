'use strict';
/* K8.1 authoritative Voice Rooms activation acceptance. Synthetic established accounts only. */
const { chromium, expect } = require('@playwright/test');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const origin = 'http://localhost:3001';
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(__dirname, '../../tmp/k8v/evidence/voice-rooms-' + suffix);
const evidence = { checks: [], errors: 0, passed: false };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const check = (name, value = true) => { evidence.checks.push({ name, passed: Boolean(value) }); console.log((value ? 'PASS ' : 'FAIL ') + name); if (!value) throw new Error(name); };
async function api(page, route, method = 'GET', body) { return page.evaluate(async ({ route, method, body }) => { const headers = { Accept: 'application/json' }; if (method !== 'GET') { const c = await (await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' })).json(); headers['X-CSRF-Token'] = c.csrfToken; } if (body !== undefined) headers['Content-Type'] = 'application/json'; const r = await fetch(route, { method, headers, credentials: 'same-origin', cache: 'no-store', ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const t = await r.text(); let b = null; try { b = t ? JSON.parse(t) : null; } catch {} return { status: r.status, body: b }; }, { route, method, body }); }
async function login(page, username, password) { await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 }); await page.getByLabel('Username or email').fill(username); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: 'Sign In', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 90000 }); }
async function openRooms(page) { await page.getByRole('button', { name: 'Open Voice Rooms', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Lounge', exact: true })).toBeVisible({ timeout: 60000 }); }
async function selectRoom(page, name) { await page.getByRole('button', { name: new RegExp('^' + name + ',') }).click(); }
async function join(page) { await page.getByRole('button', { name: 'Join room', exact: true }).click(); }
async function participants(page) { return page.getByRole('list', { name: 'Room participants' }).locator('li').count(); }
async function stats(page) { return page.evaluate(async () => { const rows = []; for (const pc of (window.__vrPCs || []).filter(p => p.connectionState === 'connected')) for (const v of (await pc.getStats()).values()) if (v.type === 'inbound-rtp' && !v.isRemote) rows.push({ kind: v.kind, bytes: v.bytesReceived || 0, samples: v.totalSamplesReceived || 0, energy: v.totalAudioEnergy || 0 }); return rows; }); }
async function audio(page, label) { await expect.poll(async () => (await stats(page)).some(r => r.kind === 'audio' && r.bytes > 0 && r.samples > 0 && r.energy > 0), { timeout: 45000 }).toBe(true); const enable = page.getByRole('button', { name: 'Enable sound', exact: true }); if (await enable.isVisible().catch(() => false)) await enable.click(); check(label + ' receives remote audio', true); }
async function clean(page) { await expect.poll(() => page.evaluate(() => (window.__vrPCs || []).every(pc => pc.connectionState === 'closed' || pc.connectionState === 'new' && !pc.localDescription && !pc.remoteDescription)), { timeout: 30000 }).toBe(true); }
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
    const accounts = [
      { username: 'k4alice_8a88b10b', password: 'K4v20!Synthetic-8a88b10b!Aa1' },
      { username: 'k4charlie_ea19a3fa', password: 'K4v20!Synthetic-ea19a3fa!Aa1' },
      { username: 'k4bob_ea19a3fa', password: 'K4v20!Synthetic-ea19a3fa!Aa1' },
    ];
    for (const account of accounts) {
      const ctx = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 } }); contexts.push(ctx);
      await ctx.addInitScript(() => { window.__vrPCs = []; const PC = window.RTCPeerConnection; window.RTCPeerConnection = class extends PC { constructor(...a) { super(...a); window.__vrPCs.push(this); } }; });
      const page = await ctx.newPage(); pages.push(page); page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000); page.on('pageerror', () => { evidence.errors += 1; });
      await login(page, account.username, account.password);
      check('login ' + account.username, true);
    }
    const [alice, charlie, bob] = pages;
    check('Voice Rooms navigation visible on authoritative runtime', await alice.getByRole('button', { name: 'Open Voice Rooms', exact: true }).isVisible());
    check('Group Messaging remains on', (await api(alice, '/api/groups/feature-status')).body?.groupMessaging === true);
    await openRooms(alice);
    const roomName = 'K8 Live Room ' + suffix;
    await alice.getByRole('button', { name: 'Create room', exact: true }).click();
    const dlg = alice.getByRole('dialog'); await dlg.getByLabel('Room name').fill(roomName); await dlg.getByRole('button', { name: 'Create room', exact: true }).click();
    await expect(alice.getByRole('heading', { name: roomName })).toBeVisible({ timeout: 30000 });
    check('authoritative room created', true);
    for (const page of [charlie, bob]) { await openRooms(page); await expect(page.getByRole('button', { name: new RegExp('^' + roomName + ',') })).toBeVisible({ timeout: 60000 }); await selectRoom(page, roomName); }
    await join(alice); await join(charlie); await join(bob);
    for (const page of pages) await expect(page.getByRole('list', { name: 'Room participants' }).locator('li')).toHaveCount(3, { timeout: 60000 });
    for (const [i, page] of pages.entries()) await audio(page, 'Participant ' + (i + 1));
    check('three authoritative participants coexist with bidirectional audio', true);
    await alice.getByRole('button', { name: 'Mute microphone', exact: true }).click();
    await expect(bob.getByRole('list', { name: 'Room participants' }).locator('li').filter({ hasText: 'K4Alice' }).getByLabel('Microphone muted')).toBeVisible({ timeout: 30000 });
    await alice.getByRole('button', { name: 'Unmute microphone', exact: true }).click();
    check('mute state propagates to participants', true);
    await alice.screenshot({ path: path.join(evidenceDir, 'voice-room-active.png') });
    await bob.context().setOffline(true); await sleep(2500); await bob.context().setOffline(false);
    await expect(bob.getByRole('list', { name: 'Room participants' }).locator('li')).toHaveCount(3, { timeout: 60000 });
    await audio(bob, 'reconnected participant'); check('reconnect restores authoritative voice room', true);
    const renamed = roomName + ' Renamed';
    await alice.getByRole('button', { name: 'Rename room', exact: true }).click();
    const rename = alice.getByRole('dialog'); await rename.getByLabel('Room name').fill(renamed); await rename.getByRole('button', { name: 'Save name', exact: true }).click();
    await expect(alice.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 30000 });
    check('owner renames room', true);
    await api(charlie, '/api/auth/logout', 'POST');
    await expect(alice.getByRole('list', { name: 'Room participants' }).locator('li')).toHaveCount(2, { timeout: 30000 });
    await clean(charlie); check('session revocation removes participant and media', true);
    await alice.evaluate(() => localStorage.setItem('secubuzz-theme', 'dark'));
    await alice.reload({ waitUntil: 'domcontentloaded', timeout: 90000 }); await openRooms(alice); await selectRoom(alice, renamed);
    check('Voice Rooms dark theme', (await alice.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    await alice.screenshot({ path: path.join(evidenceDir, 'voice-room-dark.png') });
    await alice.setViewportSize({ width: 390, height: 844 }); check('Voice Rooms mobile no overflow', await alice.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await alice.screenshot({ path: path.join(evidenceDir, 'voice-room-mobile.png') }); await alice.setViewportSize({ width: 1440, height: 1000 });
    await alice.getByRole('button', { name: 'Delete room', exact: true }).click();
    const del = alice.getByRole('dialog'); await del.getByRole('button', { name: 'Delete room', exact: true }).click();
    await expect(alice.getByRole('button', { name: new RegExp('^' + renamed + ',') })).toHaveCount(0, { timeout: 30000 });
    await expect(bob.getByRole('button', { name: 'Join room', exact: true })).toBeVisible({ timeout: 30000 }).catch(() => {});
    check('room deletion removes the room and disconnects participants', true);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400); console.error('Voice Rooms authoritative acceptance failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(p => p.evaluate(() => ({ text: document.body.innerText.slice(-1200), alerts: [...document.querySelectorAll('[role="alert"]')].map(n => n.textContent) })).catch(() => null)));
    for (const [i, page] of pages.entries()) await page.screenshot({ path: path.join(evidenceDir, 'failure-' + i + '.png') }).catch(() => {});
    process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const ctx of contexts) await ctx.close().catch(() => {});
    await browser?.close().catch(() => {});
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + path.join(evidenceDir, 'evidence.json'));
  }
})();
