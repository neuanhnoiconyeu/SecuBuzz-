'use strict';
/* Authoritative v20 direct-call acceptance. Synthetic accounts only; never touches owner conversations. */
const { chromium, expect } = require('@playwright/test');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const origin = 'http://localhost:3001';
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(__dirname, '../../tmp/k6/evidence/authoritative-calls-' + suffix);
const evidence = { checks: [], tokenClaims: [], errors: 0, passed: false, origin };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, value = true) => { evidence.checks.push({ name, passed: Boolean(value) }); console.log((value ? 'PASS ' : 'FAIL ') + name); if (!value) throw new Error(name); };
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
    try {
      const url = new URL(response.url());
      if (url.pathname !== '/api/calls/token' || response.status() !== 200) return;
      const body = await response.json();
      const payload = String(body.token || '').split('.')[1];
      if (!payload) return;
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      evidence.tokenClaims.push({ sub: claims.sub, issPresent: typeof claims.iss === 'string' && claims.iss.length > 0,
        ttl: Number.isInteger(claims.iat) ? claims.exp - claims.iat : claims.exp - Math.floor(Date.now() / 1000),
        video: claims.video, roomName: body.roomName, participantIdentity: body.participantIdentity, peerIdentity: body.peerIdentity, expiresAt: body.expiresAt });
    } catch { /* never persist a token */ }
  });
}
async function newContext(browser) {
  const context = await browser.newContext({ permissions: ['microphone', 'camera'], viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => {
    window.__callPCs = []; window.__callTracks = []; window.__callCaptures = [];
    const PC = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends PC { constructor(...args) { super(...args); window.__callPCs.push(this); } };
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async options => { const observed = { audio: Boolean(options.audio), video: Boolean(options.video), state: 'pending' }; window.__callCaptures.push(observed); try { const stream = await capture(options); observed.state = 'resolved'; window.__callTracks.push(...stream.getTracks()); return stream; } catch (error) { observed.state = error.name; throw error; } };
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
    for (const pc of window.__callPCs.filter(peer => peer.connectionState === 'connected')) for (const value of (await pc.getStats()).values()) if (value.type === 'inbound-rtp' && !value.isRemote) rows.push({ kind: value.kind, bytes: value.bytesReceived || 0, frames: value.framesDecoded || 0, samples: value.totalSamplesReceived || 0, energy: value.totalAudioEnergy || 0 });
    return rows;
  });
}
async function audioFlowing(page) { await expect.poll(async () => (await stats(page)).some(row => row.kind === 'audio' && row.bytes > 0 && row.samples > 0 && row.energy > 0), { timeout: 45000 }).toBe(true); }
async function videoFlowing(page) { await expect.poll(async () => (await stats(page)).some(row => row.kind === 'video' && row.bytes > 0 && row.frames > 0), { timeout: 45000 }).toBe(true); }
async function connected(pages) { for (const page of pages) await expect(page.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected', { timeout: 45000 }); }
async function invite(alice, bob, kind) {
  await alice.getByRole('button', { name: kind + ' call Auth Bob', exact: true }).click();
  await expect(bob.getByRole('button', { name: 'Answer', exact: true })).toBeEnabled({ timeout: 30000 });
}
async function accept(alice, bob, kind) {
  await invite(alice, bob, kind);
  await bob.getByRole('button', { name: 'Answer', exact: true }).click();
  await connected([alice, bob]);
}
async function hangUp(pages) {
  for (const page of pages) { const button = page.getByRole('button', { name: 'Hang up call', exact: true }); if (await button.isVisible().catch(() => false)) await button.click().catch(() => {}); }
  for (const page of pages) {
    for (let attempt = 0; attempt < 30; attempt++) { const close = page.getByRole('button', { name: 'Close call', exact: true }); if (!(await close.isVisible().catch(() => false))) break; await close.click().catch(() => {}); await page.waitForTimeout(400); }
    await expect(page.locator('.floating-call-panel')).toHaveCount(0, { timeout: 20000 });
  }
}
async function tracksEnded(pages) { for (const page of pages) await expect.poll(() => page.evaluate(() => window.__callTracks.every(track => track.readyState === 'ended')), { timeout: 30000 }).toBe(true); }
async function register(page, username, displayName, password) {
  await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await api(page, '/api/auth/register', 'POST', { username, email: username + '@example.test', displayName, password });
    if (response.status === 201) return;
    if (response.status === 429) { evidence.registrationWaits = (evidence.registrationWaits || 0) + 1; await sleep(65000); continue; }
    throw new Error('registration failed ' + response.status);
  }
  throw new Error('registration rate limited');
}
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    check('authoritative login page 200', (await fetch(origin + '/login')).status === 200);
    check('unauthenticated same-origin API 401', (await fetch(origin + '/api/auth/me', { headers: { Origin: origin } })).status === 401);
    const videoFixture = path.join(evidenceDir, 'synthetic.y4m'), width = 320, height = 240;
    const frames = [Buffer.from(`YUV4MPEG2 W${width} H${height} F15:1 Ip A1:1 C420jpeg\n`)];
    for (let i = 0; i < 900; i++) { const pixels = Buffer.alloc(width * height * 3 / 2, 128); pixels.fill(30 + (i % 30) * 6, 0, width * height); frames.push(Buffer.from('FRAME\n'), pixels); }
    fs.writeFileSync(videoFixture, Buffer.concat(frames));
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true,
      args: ['--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + videoFixture, '--autoplay-policy=no-user-gesture-required'] });
    const password = randomBytes(24).toString('base64url');
    for (let index = 0; index < 2; index++) {
      const session = await newContext(browser); contexts.push(session.context); pages.push(session.page);
      const username = 'authcall-' + index + '-' + suffix, displayName = index ? 'Auth Bob' : 'Auth Alice';
      await register(session.page, username, displayName, password);
      check('authoritative synthetic registration ' + index, true);
      await login(session.page, username, password);
    }
    const [alice, bob] = pages;
    const users = [ (await api(alice, '/api/auth/me')).body.user, (await api(bob, '/api/auth/me')).body.user ];
    const friend = await api(alice, '/api/friends/requests', 'POST', { userId: users[1].id }); check('synthetic friendship request', friend.status === 201);
    check('synthetic friendship acceptance', (await api(bob, '/api/friends/requests/' + friend.body.request.id + '/accept', 'POST')).status === 200);
    check('synthetic direct conversation', [200, 201].includes((await api(alice, '/api/conversations/dm', 'POST', { recipientId: users[1].id })).status));
    await select(alice, 'Auth Bob'); await select(bob, 'Auth Alice');
    await alice.screenshot({ path: path.join(evidenceDir, 'conversation-call-buttons.png') });
    check('conversation header shows voice and video call controls',
      await alice.getByRole('button', { name: 'Voice call Auth Bob', exact: true }).isVisible() &&
      await alice.getByRole('button', { name: 'Video call Auth Bob', exact: true }).isVisible());
    check('community voice rooms are not exposed on the authoritative runtime', (await alice.getByRole('button', { name: 'Open Voice Rooms', exact: true }).count()) === 0);
    const roomToken = await api(alice, '/api/voice/token', 'POST', { roomId: 'lounge' });
    check('authoritative community room token remains disabled', [403, 503].includes(roomToken.status));
    const unauthorizedCall = await api(alice, '/api/calls/token', 'POST', { callId: '00000000-0000-4000-8000-000000000000', connectionId: 'not-owner' });
    check('unauthorized direct-call token denied', [403, 404].includes(unauthorizedCall.status));

    await invite(alice, bob, 'Voice');
    await alice.screenshot({ path: path.join(evidenceDir, 'incoming-outgoing-voice.png') });
    await bob.screenshot({ path: path.join(evidenceDir, 'incoming-voice-dialog.png') });
    await expect(bob.locator('.incoming-call-notification')).toBeVisible();
    await bob.getByRole('button', { name: 'Answer', exact: true }).click();
    await connected([alice, bob]);
    await audioFlowing(alice); await audioFlowing(bob);
    await alice.screenshot({ path: path.join(evidenceDir, 'active-voice-call.png') });
    check('authoritative voice call delivers synthetic audio both ways', true);
    await alice.getByRole('button', { name: 'Mute call microphone', exact: true }).click();
    await expect(alice.getByRole('button', { name: 'Unmute call microphone', exact: true })).toBeEnabled();
    await alice.getByRole('button', { name: 'Unmute call microphone', exact: true }).click();
    await audioFlowing(bob);
    check('authoritative mute/unmute works', true);
    await hangUp([alice, bob]); await tracksEnded([alice, bob]);
    check('voice hangup releases media', true);

    await accept(alice, bob, 'Video');
    await audioFlowing(alice); await audioFlowing(bob); await videoFlowing(alice); await videoFlowing(bob);
    await alice.screenshot({ path: path.join(evidenceDir, 'active-video-call.png') });
    check('authoritative video call delivers synthetic audio and video both ways', true);
    await alice.getByRole('button', { name: 'Turn call camera off', exact: true }).click();
    await expect(bob.locator('video:not(.is-local)')).toHaveCount(0, { timeout: 20000 });
    await alice.getByRole('button', { name: 'Turn call camera on', exact: true }).click();
    await videoFlowing(bob);
    check('authoritative camera off/on and re-subscription works', true);
    await hangUp([alice, bob]); await tracksEnded([alice, bob]);
    check('video hangup releases media', true);

    await invite(alice, bob, 'Voice'); await bob.getByRole('button', { name: 'Decline', exact: true }).click();
    await expect(alice.getByRole('button', { name: 'Close call', exact: true })).toBeVisible({ timeout: 30000 }); await hangUp([alice, bob]);
    check('incoming decline synchronizes', true);
    await invite(alice, bob, 'Voice'); await alice.getByRole('button', { name: 'Hang up call', exact: true }).click();
    await expect(bob.getByRole('button', { name: 'Close call', exact: true })).toBeVisible({ timeout: 30000 }); await hangUp([alice, bob]);
    check('outgoing cancellation synchronizes', true);

    const beforeTimeoutCaptures = await alice.evaluate(() => window.__callCaptures.length);
    await invite(alice, bob, 'Voice');
    await expect(alice.getByRole('button', { name: 'Close call', exact: true })).toBeVisible({ timeout: 45000 });
    check('unanswered call reaches ring timeout without media capture', (await alice.evaluate(() => window.__callCaptures.length)) === beforeTimeoutCaptures);
    await hangUp([alice, bob]);

    check('real participant JWTs were captured', evidence.tokenClaims.length >= 2);
    for (const claim of evidence.tokenClaims.slice(-2)) {
      check('direct token is private and room-scoped', /^direct:[a-f0-9]{64}$/.test(claim.roomName) && claim.video?.room === claim.roomName && claim.video?.roomJoin === true);
      check('direct token has no administrative grants', !claim.video?.roomAdmin && !claim.video?.roomCreate && !claim.video?.roomList && claim.video?.canPublishData === false);
      check('direct token TTL is short', claim.issPresent && Number.isInteger(claim.ttl) && claim.ttl > 0 && claim.ttl <= 30);
    }

    await accept(alice, bob, 'Voice'); await audioFlowing(alice);
    const beforeOffline = (await stats(bob)).filter(row => row.kind === 'audio').reduce((sum, row) => sum + row.bytes, 0);
    await bob.context().setOffline(true); await sleep(3000); await bob.context().setOffline(false);
    await connected([alice, bob]);
    await expect.poll(async () => (await stats(bob)).filter(row => row.kind === 'audio').reduce((sum, row) => sum + row.bytes, 0), { timeout: 60000 }).toBeGreaterThan(beforeOffline);
    check('authoritative network interruption reconnects', true);
    const extra = await alice.context().newPage(); extra.setDefaultTimeout(60000); extra.setDefaultNavigationTimeout(90000);
    await extra.goto(origin, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await sleep(3000);
    check('multiple tab does not capture a second media session', (await extra.evaluate(() => window.__callCaptures?.length ?? 0)) === 0);
    await extra.close();
    await connected([alice, bob]);
    await hangUp([alice, bob]); await tracksEnded([alice, bob]);
    check('multi-tab closure leaves the owning call intact', true);

    await accept(alice, bob, 'Voice'); await audioFlowing(alice);
    await api(alice, '/api/auth/logout', 'POST');
    await tracksEnded([alice, bob]);
    check('authoritative logout/session revocation stops call media', true);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400);
    console.error('Authoritative direct-call acceptance failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(page => page.evaluate(() => ({ callState: document.querySelector('.direct-call-status')?.dataset.state, captures: window.__callCaptures, tracks: window.__callTracks.map(track => track.readyState), alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent) })).catch(() => null)));
    for (const [index, page] of pages.entries()) await page.screenshot({ path: path.join(evidenceDir, 'failure-' + index + '.png') }).catch(() => {});
    process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const context of contexts) await context.close().catch(() => {});
    await browser?.close().catch(() => {});
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + evidenceDir);
  }
})();
