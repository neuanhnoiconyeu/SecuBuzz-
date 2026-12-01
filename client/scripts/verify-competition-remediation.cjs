'use strict';

const { chromium, expect: playwrightExpect } = require('@playwright/test');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const expect = playwrightExpect.configure({ timeout: 30000 });

const origin = 'http://localhost:3001';
const phase = ['before', 'after', 'acceptance', 'private', 'group-messaging', 'legacy-gate'].includes(process.argv[2]) ? process.argv[2] : 'acceptance';
const rootEvidence = path.resolve(__dirname, '../../tmp/competition-remediation');
const evidence = process.env.COMPETITION_EVIDENCE_DIR ? path.resolve(process.env.COMPETITION_EVIDENCE_DIR)
  : ['acceptance', 'private', 'group-messaging', 'legacy-gate'].includes(phase) ? path.join(rootEvidence, 'authorized-data') : rootEvidence;
const enrollFixture = ['before', 'after', 'group-messaging'].includes(phase);
const suffix = randomBytes(4).toString('hex');
const password = randomBytes(24).toString('base64url');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const nav = (page, name) => page.getByRole('button', { name, exact: true });
const reuse = process.env.COMPETITION_ACCOUNTS_FILE
  ? JSON.parse(fs.readFileSync(process.env.COMPETITION_ACCOUNTS_FILE, 'utf8')) : [];
const profileRoot = process.env.COMPETITION_PROFILE_DIR;
const benchmark = phase === 'before' || phase === 'after';
const focused = process.env.COMPETITION_FOCUSED_ACCEPTANCE === '1';
const chromeOptions = {
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'],
};
const wire = new WeakMap();

function observeWire(page) {
  page.on('requestfinished', request => {
    const sample = wire.get(page);
    if (!sample) return;
    const pathname = new URL(request.url()).pathname;
    const endpoint = /^\/api\/(?:conversations|groups)\/[^/]+\/(messages|keys)(?:\/epochs(?:\/[^/]+)?)?$/.exec(pathname);
    if (!endpoint || endpoint[1] === 'messages' && request.method() !== 'GET') return;
    const timing = request.timing();
    if (timing.responseEnd >= 0) sample.http.push({ stage: endpoint[1], start: timing.startTime, end: timing.startTime + timing.responseEnd });
  });
  page.on('websocket', socket => {
    if (!new URL(socket.url()).pathname.includes('socket.io')) return;
    const pending = new Map();
    const observe = (payload, sent) => {
      const sample = wire.get(page);
      if (!sample || typeof payload !== 'string') return;
      const packet = /^4([23])(?:\/[^,]+,)?(\d+)?(\[.*\])$/.exec(payload);
      if (!packet) return;
      const [, type, id, json] = packet;
      let values;
      try { values = JSON.parse(json); } catch { return; }
      const [event, record] = values;
      if (type === '2' && sent && event === 'message:send' && id && typeof record?.id === 'string') {
        pending.clear();
        pending.set(id, record.id);
        sample.sent = { messageId: record.id, time: Date.now() };
      } else if (type === '3' && !sent && sample.sent?.messageId && pending.get(id) === sample.sent.messageId && event?.status === 'sent') {
        sample.ack = Date.now();
        pending.delete(id);
      } else if (type === '2' && !sent && event === 'message:new' && typeof record?.id === 'string') {
        sample.received.set(record.id, Date.now());
      }
    };
    socket.on('framesent', ({ payload }) => observe(payload, true));
    socket.on('framereceived', ({ payload }) => observe(payload, false));
  });
}

async function api(page, route, method = 'GET', body) {
  return page.evaluate(async ({ route, method, body }) => {
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') {
      const csrf = await fetch('/api/auth/csrf').then(response => response.json());
      headers['X-CSRF-Token'] = csrf.csrfToken;
    }
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(route, { method, headers, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { route, method, body });
}

function requireStatus(result, expected, label) {
  if (!expected.includes(result.status)) throw new Error(label + ' HTTP ' + result.status);
  return result.body;
}

async function account(browser, index) {
  const options = { viewport: { width: 1440, height: 920 }, permissions: ['microphone', 'camera'] };
  const context = await (profileRoot ? chromium.launchPersistentContext(path.resolve(profileRoot, 'profile-' + index), { ...chromeOptions, ...options })
    : browser.newContext(options));
  try {
  await context.addInitScript(() => {
    window.secubuzzMessageTiming = (stage, time, id) => {
      if (window.competitionStages?.length < 1000) window.competitionStages.push({ stage, time, id });
    };
    const devices = [];
    const peerConnection = window.RTCPeerConnection;
    window.RTCPeerConnection = new Proxy(peerConnection, {
      construct(target, args) {
        const peer = Reflect.construct(target, args);
        devices.push(peer);
        return peer;
      },
    });
    window.competitionMedia = async () => {
      const counts = { audio: 0, video: 0, videoSent: 0, videoPackets: 0, videoElements: 0 };
      for (const peer of devices.filter(connection => connection.connectionState === 'connected')) {
        for (const report of (await peer.getStats()).values()) {
          const kind = report.kind ?? report.mediaType;
          if (report.type === 'outbound-rtp' && kind === 'video' && report.framesEncoded > 0) counts.videoSent++;
          if (report.type !== 'inbound-rtp' || !report.bytesReceived) continue;
          if (kind === 'audio' && report.totalAudioEnergy > 0) counts.audio += 1;
          if (kind === 'video') {
            counts.videoPackets += report.packetsReceived ?? 0;
            if (report.framesDecoded > 0) counts.video += 1;
          }
        }
      }
      counts.videoElements = [...document.querySelectorAll('video')].filter(video => video.getClientRects().length && video.videoWidth > 0 && video.readyState >= 2).length;
      return counts;
    };
    const captureVideo = (width, height) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const drawing = canvas.getContext('2d');
      const stream = canvas.captureStream(0);
      let frame = 0;
      const track = stream.getVideoTracks()[0];
      const drawFrame = () => {
        drawing.fillStyle = frame++ % 2 ? '#613da3' : '#d4c1ed';
        drawing.fillRect(0, 0, canvas.width, canvas.height);
        track.requestFrame?.();
      };
      drawFrame();
      const draw = setInterval(() => { if (track.readyState === 'ended') clearInterval(draw); else drawFrame(); }, 66);
      return stream;
    };
    if (navigator.mediaDevices) {
      const native = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async constraints => {
        if (!constraints?.video) return native(constraints);
        const stream = captureVideo(640, 360);
        if (constraints.audio) (await native({ audio: constraints.audio })).getAudioTracks().forEach(track => stream.addTrack(track));
        return stream;
      };
      navigator.mediaDevices.getDisplayMedia = async () => captureVideo(640, 360);
    }
  });
  const page = await context.newPage();
  if (benchmark) observeWire(page);
  page.setDefaultTimeout(20000);
  const fixture = reuse[index];
  const username = fixture?.username ?? 'cmp' + index + '_' + suffix;
  const displayName = ['Fixture Alpha', 'Fixture Bravo', 'Fixture Charlie', 'Fixture Delta'][index];
  await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
  const existingSession = await api(page, '/api/auth/me');
  if (!fixture && existingSession.status !== 200) requireStatus(await api(page, '/api/auth/register', 'POST', {
    username, email: username + '@example.test', displayName, password,
  }), [201], 'Registration');
  if (existingSession.status !== 200) {
    await page.getByLabel('Username or email').fill(username);
    await page.getByLabel('Password', { exact: true }).fill(fixture?.password ?? password);
    await nav(page, 'Sign In').click();
  } else {
    await page.goto(origin + '/#chats', { waitUntil: 'domcontentloaded' });
    await expect(nav(page, 'Chats')).toBeVisible();
    await nav(page, 'Chats').click();
  }
  await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible().catch(async error => {
    const status = await page.locator('[role="alert"]:visible').allTextContents();
    throw new Error('Fixture ' + (index + 1) + ' sign-in failed. ' + status.join(' ') + '\n' + error.message);
  });
  if (enrollFixture) {
    const enroll = page.getByRole('button', { name: /^Enroll this browser/ });
    const ready = page.getByText('Secure device ready', { exact: true });
    await expect(enroll.or(ready)).toBeVisible();
    if (await enroll.isVisible()) {
      page.once('dialog', dialog => dialog.accept());
      const response = page.waitForResponse(reply => new URL(reply.url()).pathname === '/api/keys/devices' && reply.request().method() === 'POST');
      await enroll.click();
      const result = await response;
      if (![200, 201].includes(result.status())) {
        const code = (await result.json().catch(() => ({}))).code;
        throw new Error(`Benchmark fixture ${index + 1} enrollment HTTP ${result.status()} ${String(code ?? '')}`);
      }
    }
    await expect(page.getByText('Secure device ready', { exact: true })).toBeVisible();
  }
  const me = requireStatus(await api(page, '/api/auth/me'), [200], 'Current account');
  const keyIds = enrollFixture
    ? requireStatus(await api(page, '/api/keys/devices'), [200], 'Fixture device directory').items
      .filter(device => !device.revokedAt).map(device => device.deviceKeyId) : [];
  return { context, page, id: me.user.id, displayName: me.user.displayName, keyIds };
  } catch (error) { await context.close(); throw error; }
}

async function startObservation(page, marker, sender) {
  await page.evaluate(({ marker, sender }) => {
    const now = () => performance.timeOrigin + performance.now();
    const visible = element => Boolean(element?.getClientRects().length);
    const input = [...document.querySelectorAll('.message-composer textarea')].find(visible);
    const form = input?.closest('form');
    const panel = input?.closest('.chat-window');
    if (!panel || !form) throw new Error('Visible composer not found');
    const result = window.competitionTimings = {};
    window.competitionStages = [];
    const scan = () => {
      const bubble = [...panel.querySelectorAll('article[data-message-id]')].find(node => node.textContent.includes(marker));
      if (visible(bubble)) {
        result.render ??= now();
        const hasPending = bubble.dataset.deliveryStatus === 'sending' ||
          /sending|pending/i.test(bubble.querySelector('.message-delivery')?.textContent ?? '');
        if (!hasPending) result.settled ??= now();
      }
      if (sender && input.value === '') result.composer ??= now();
    };
    if (sender) input.addEventListener('keydown', event => {
      if (event.key === 'Enter') result.start = now();
    }, { capture: true, once: true });
    const observer = new MutationObserver(scan);
    observer.observe(panel, { subtree: true, childList: true, attributes: true, characterData: true });
    window.stopCompetitionTiming?.();
    window.stopCompetitionTiming = () => observer.disconnect();
  }, { marker, sender });
}

async function measure(sender, recipient, scope) {
  const samples = [];
  for (let index = 0; index < 13; index++) {
    const marker = scope + ' timing ' + suffix + ' #' + index + ' end';
    const input = sender.locator('.message-composer textarea:visible');
    await input.fill(marker);
    await Promise.all([startObservation(sender, marker, true), startObservation(recipient, marker, false)]);
    const senderWire = { received: new Map(), http: [] };
    const recipientWire = { received: new Map(), http: [] };
    wire.set(sender, senderWire);
    wire.set(recipient, recipientWire);
    await input.press('Enter');
    await Promise.all([
      sender.waitForFunction(() => window.competitionTimings?.settled && window.competitionTimings?.composer, undefined, { timeout: 20000 }),
      recipient.waitForFunction(() => window.competitionTimings?.render, undefined, { timeout: 20000 }),
    ]).catch(async () => {
      const senderState = await sender.evaluate(() => {
        const timing = window.competitionTimings ?? {};
        return { rendered: Boolean(timing.render), cleared: Boolean(timing.composer), settled: Boolean(timing.settled) };
      });
      const statuses = await sender.locator('.chat-window:visible [role="alert"]').allTextContents();
      throw new Error(scope + ' sample ' + index + ' timed out. ' + JSON.stringify(senderState) + ' ' + statuses.join(' '));
    });
    const from = await sender.evaluate(() => window.competitionTimings);
    const to = await recipient.evaluate(() => window.competitionTimings);
    const received = recipientWire.received.get(senderWire.sent?.messageId);
    const keyRequests = senderWire.http.filter(entry => entry.stage === 'keys' && entry.start >= from.start && entry.end <= (senderWire.sent?.time ?? 0));
    const history = received ? recipientWire.http.filter(entry => entry.stage === 'messages' && entry.start >= received && entry.end <= to.render).at(-1) : null;
    const [senderStages, recipientStages] = await Promise.all([sender, recipient].map(page => page.evaluate(() => window.competitionStages ?? [])));
    const messageId = senderWire.sent?.messageId;
    const stageAt = (stages, stage) => stages.find(event => event.stage === stage && event.id === messageId)?.time;
    const stageSpan = (events, first, last, key) => {
      const start = stageAt(events, first), end = stageAt(events, last);
      return Number.isFinite(start) && Number.isFinite(end) && end >= start ? { [key]: end - start } : {};
    };
    const reconciliation = stageAt(recipientStages, 'reconcile-end');
    const historyWindow = recipientStages.filter(event => !event.id && received && event.time >= received && event.time <= (reconciliation ?? to.render));
    const historyEnd = historyWindow.findLast(event => event.stage === 'history-decrypt-end')?.time;
    const historyFetch = historyWindow.findLast(event => event.stage === 'history-fetch-end' && event.time <= historyEnd)?.time;
    const historyStart = historyWindow.findLast(event => event.stage === 'history-start' && event.time <= historyFetch)?.time;
    samples.push({
      firstSenderRenderMs: from.render - from.start,
      composerClearMs: from.composer - from.start,
      settledSenderRenderMs: from.settled - from.start,
      recipientRenderMs: to.render - from.start,
      ...(senderWire.sent ? { socketEmitMs: senderWire.sent.time - from.start } : {}),
      ...(senderWire.sent && senderWire.ack ? { socketAckRoundTripMs: senderWire.ack - senderWire.sent.time } : {}),
      ...(received ? { socketRecipientEventMs: received - from.start, recipientEventToRenderMs: to.render - received } : {}),
      ...(keyRequests.length ? { senderKeyHttpSpanMs: Math.max(...keyRequests.map(entry => entry.end)) - Math.min(...keyRequests.map(entry => entry.start)) } : {}),
      ...(history ? { recipientHistoryHttpMs: history.end - history.start, recipientHistoryResponseToRenderMs: to.render - history.end } : {}),
      ...stageSpan(senderStages, 'prepare-start', 'prepare-end', 'keyPreparationMs'),
      ...stageSpan(senderStages, 'prepare-end', 'encrypt-end', 'encryptionMs'),
      ...stageSpan(recipientStages, 'receive-decrypt-start', 'receive-decrypt-end', 'recipientEventDecryptionMs'),
      ...(Number.isFinite(historyStart) && Number.isFinite(historyEnd) ? { recipientHistoryFetchMs: historyFetch - historyStart,
        recipientHistoryDecryptionMs: historyEnd - historyFetch } : {}),
      ...(reconciliation && received ? { recipientReconciliationMs: reconciliation - received,
        ...(to.render >= reconciliation ? { recipientCommitToRenderMs: to.render - reconciliation } : {}) } : {}),
    });
    await delay(450);
  }
  const warm = samples.slice(1);
  const stats = Object.fromEntries([...new Set(warm.flatMap(Object.keys))].map(key => {
    const sorted = warm.map(sample => sample[key]).filter(Number.isFinite).sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return [key, { median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
      p95: sorted[Math.ceil(sorted.length * .95) - 1], samples: sorted.length }];
  }));
  return { warmSamples: warm.length, cold: samples[0], stats };
}

async function openGroups(page) {
  await nav(page, 'Groups').click();
  await expect(page.getByRole('heading', { name: 'Groups', exact: true })).toBeVisible();
}

async function verifyDirectFixture(page, peer) {
  const input = page.locator('.message-composer textarea:visible');
  const trust = nav(page, 'Trust these device changes');
  await Promise.race([
    expect(input).toBeEnabled(),
    expect(trust).toBeEnabled(),
  ]);
  if (await trust.isVisible()) {
    const current = await page.getByText(/^Current devices:/).textContent();
    const indicated = current.replace(/^Current devices:\s*/, '').split(',').map(id => id.trim());
    if (!indicated.length || indicated.some(id => !peer.keyIds.includes(id))) {
      throw new Error('Synthetic peer device directory did not match the review screen');
    }
    await trust.click();
  }
  await expect(input).toBeEnabled({ timeout: 20000 });
}

async function main() {
  fs.mkdirSync(evidence, { recursive: true });
  const browser = profileRoot ? null : await chromium.launch(chromeOptions);
  const contexts = [];
  const useAccount = async index => {
    const accountDetails = await account(browser, index);
    contexts.push(accountDetails.context);
    return accountDetails;
  };
  const report = focused ? { focused: true } : {};
  try {
    const alpha = await useAccount(0);
    if (phase === 'legacy-gate') {
      await collectLegacyGate(alpha.page, report);
      return;
    }
    const bravo = await useAccount(1);
    const alice = alpha.page, bob = bravo.page;
    if (phase === 'private') {
      await collectPrivateCall(alpha, bravo, (page, name) => page.screenshot({ path: path.join(evidence, name + '.png') }), report);
      return;
    }
    if (phase === 'before' || phase === 'after') {
      try {
        const friend = await api(alice, '/api/friends/requests', 'POST', { userId: bravo.id });
        if (friend.status === 201) requireStatus(await api(bob, '/api/friends/requests/' + friend.body.request.id + '/accept', 'POST'), [200], 'Friend accept');
        requireStatus(await api(alice, '/api/conversations/dm', 'POST', { recipientId: bravo.id }), [200, 201], 'Direct conversation');
        for (const [page, peer] of [[alice, bravo], [bob, alpha]]) {
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
          await page.getByRole('navigation', { name: 'Direct conversations' }).getByRole('button', { name: new RegExp('^' + peer.displayName + ',') }).click();
          await verifyDirectFixture(page, peer);
        }
        report.direct = await measure(alice, bob, 'direct');
        console.log('Direct timing samples recorded');
      } catch (error) {
        report.directError = { reason: error.message };
      }
    }
    const groupName = 'Competition fixture ' + suffix;
    const group = requireStatus(await api(alice, '/api/groups', 'POST', { name: groupName, description: 'Synthetic acceptance group.' }), [200, 201], 'Create group').group;
    const invite = requireStatus(await api(alice, '/api/groups/' + group.id + '/invitations', 'POST', { userId: bravo.id }), [200, 201], 'Invite member').invitation;
    requireStatus(await api(bob, '/api/groups/invitations/' + invite.id + '/accept', 'POST'), [200], 'Accept group');
    const members = [alice, bob];
    let outsider = null;
    if (phase === 'acceptance' && reuse.length >= 4) {
      const charlie = await useAccount(2);
      outsider = (await useAccount(3)).page;
      const third = requireStatus(await api(alice, '/api/groups/' + group.id + '/invitations', 'POST', { userId: charlie.id }), [200, 201], 'Invite third member').invitation;
      requireStatus(await api(charlie.page, '/api/groups/invitations/' + third.id + '/accept', 'POST'), [200], 'Accept third member');
      members.push(charlie.page);
    }
    for (const page of members) {
      await openGroups(page);
      await page.getByRole('button', { name: new RegExp(groupName) }).click();
      await expect(page.locator('.message-composer textarea:visible')).toBeInViewport();
    }
    if (phase === 'before' || phase === 'after') {
      try {
        for (const page of [alice, bob]) {
          await expect(page.getByRole('button', { name: /Security details:.*End-to-end encrypted group/i })).toBeVisible();
        }
        report.group = await measure(alice, bob, 'group');
        console.log('Group timing samples recorded');
      } catch (error) { report.groupError = { reason: error.message }; }
    }
    if (phase === 'group-messaging') await collectGroupMessaging(alice, bob, group, report);
    if (phase === 'acceptance') await collectAcceptance(alice, bob, group, evidence, report, alpha, bravo, members, outsider);
  } catch (error) {
    report.failure = error.message;
    throw error;
  } finally {
    fs.writeFileSync(path.join(evidence, 'messaging-' + phase + '.json'), JSON.stringify(report, null, 2) + '\n');
    await Promise.all(contexts.map(context => context.close()));
    await browser?.close();
  }
}

async function collectLegacyGate(page, report) {
  await expect(nav(page, 'Open Voice Rooms')).toHaveCount(0);
  await page.screenshot({ path: path.join(evidence, '14-direct-chat-group-voice-cutover.png') });
  for (const endpoint of ['/api/voice/rooms', '/api/voice/rooms/lounge', '/api/voice/rooms/lounge/messages']) {
    requireStatus(await api(page, endpoint), [404], 'Historical room route gate');
  }
  requireStatus(await api(page, '/api/voice/token', 'POST', { roomId: 'lounge' }), [403], 'Community admission gate');
  const group = requireStatus(await api(page, '/api/groups', 'POST', { name: 'Cutover fixture ' + suffix }), [201], 'Cutover group').group;
  requireStatus(await api(page, '/api/voice/token', 'POST', { roomId: 'group-' + group.id }), [403], 'Deterministic admission gate');
  const catalog = '/api/voice/rooms?groupId=' + group.id;
  const room = requireStatus(await api(page, catalog, 'POST', { name: 'Cutover room', requestId: crypto.randomUUID() }), [201], 'Scoped room creation').room;
  const presence = requireStatus(await api(page, '/api/voice/presence'), [200], 'Scoped presence');
  expect(presence.rooms.lounge).toBeUndefined();
  requireStatus(await api(page, '/api/voice/token', 'POST', { roomId: room.id }), [200], 'Scoped admission');
  await openGroups(page);
  await page.getByRole('button', { name: new RegExp(group.name) }).click();
  await nav(page, 'Voice Rooms').click();
  await expect(page.getByRole('list', { name: 'Available voice rooms' }).getByRole('button', { name: /^Cutover room,/ })).toBeVisible();
  await page.screenshot({ path: path.join(evidence, '26-group-catalog-after-cutover.png') });
  report.legacyEntryRemoved = true;
  report.legacyRouteDenied = true;
  report.scopedAdmission = true;
}

async function collectGroupMessaging(alice, bob, group, report) {
  const text = 'Encrypted group message ' + suffix;
  const changed = 'Edited group message ' + suffix;
  const composer = page => page.locator('.message-composer textarea:visible');
  const article = (page, content) => page.locator('article[data-message-id]').filter({ hasText: content });
  const action = async (page, content, name) => {
    const row = article(page, content);
    await row.hover();
    await row.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  };
  for (const page of [alice, bob]) await expect(page.getByRole('button', { name: /Security details:.*End-to-end encrypted group/i })).toBeVisible();
  await composer(alice).fill(text);
  await composer(alice).press('Enter');
  await expect(article(bob, text)).toBeVisible();
  await expect(article(alice, text)).toHaveAttribute('data-delivery-status', 'sent');
  report.encryptedDelivery = true;
  const editResponse = alice.waitForResponse(response => new URL(response.url()).pathname.startsWith('/api/groups/') && response.request().method() === 'PATCH');
  await action(alice, text, 'Edit');
  await alice.getByRole('textbox', { name: 'Edit message' }).fill(changed);
  await nav(alice, 'Save edit').click();
  report.editHttpStatus = (await editResponse).status();
  await expect(article(bob, changed)).toBeVisible().catch(async error => {
    report.editDiagnostics = await Promise.all([alice, bob].map(page => page.locator('.chat-window:visible [role="alert"], .chat-window:visible [role="status"]').allTextContents()));
    await bob.screenshot({ path: path.join(evidence, 'diagnostic-group-edit.png') });
    throw error;
  });
  await expect(article(bob, text)).toHaveCount(0);
  report.edit = true;
  const bobRow = article(bob, changed);
  await bobRow.hover();
  await bobRow.getByRole('button', { name: 'React to message' }).click();
  await bob.getByRole('menuitemcheckbox', { name: 'React 👍' }).click();
  await expect(article(alice, changed).getByRole('button', { name: '👍 1' })).toBeVisible();
  report.reaction = true;
  await article(alice, changed).getByRole('button', { name: 'Delivery details' }).click();
  const receipts = alice.getByRole('dialog', { name: 'Delivery details' });
  await expect(receipts.getByText(/(?:Read|Delivered)$/)).toBeVisible();
  await receipts.getByRole('button', { name: 'Close dialog' }).click();
  report.receipt = true;
  await action(alice, changed, 'Pin');
  await expect(bob.getByRole('region', { name: 'Pinned messages' }).or(bob.getByText('Pinned (1):', { exact: true }))).toBeVisible();
  report.pin = true;
  await action(alice, changed, 'Forward');
  const dialog = alice.getByRole('dialog', { name: 'Forward to' });
  await dialog.getByRole('button', { name: group.name }).click();
  await dialog.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(article(bob, changed)).toHaveCount(2);
  await expect(article(bob, changed).filter({ hasText: 'Forwarded' })).toBeVisible();
  report.forward = true;
  await bob.screenshot({ path: path.join(evidence, '22-group-encrypted-metadata.png') });
  const buzz = nav(alice, 'Send BUZZ alert');
  await expect(buzz).toBeEnabled();
  await buzz.click();
  await expect(bob.getByRole('status', { name: 'Buzz notification' })).toBeVisible();
  report.buzz = true;
  await bob.bringToFront();
  await composer(alice).pressSequentially('Typing probe');
  await expect(bob.getByText(/ typing…$/)).toBeVisible();
  report.typing = true;
  await composer(alice).fill('');
  await nav(bob, 'Chats').click();
  const notice = 'Group notification ' + suffix;
  await composer(alice).fill(notice);
  await composer(alice).press('Enter');
  await expect(bob.getByRole('status', { name: 'Message notification' })).toContainText(group.name);
  report.backgroundNotification = true;
  await bob.screenshot({ path: path.join(evidence, '23-group-background-notification.png') });
}

async function collectAcceptance(alice, bob, group, folder, report, alpha, bravo, members, outsider) {
  const groupName = group.name;
  const shot = (page, name) => page.screenshot({ path: path.join(folder, name + '.png') });
  await expect(alice.getByRole('heading', { name: 'Chat with ' + groupName, exact: true })).toBeVisible();
  const fit = page => page.evaluate(() => ({
    horizontal: document.documentElement.scrollWidth <= innerWidth,
    vertical: document.documentElement.scrollHeight <= innerHeight,
  }));
  report.desktop = await fit(alice);
  expect(report.desktop).toEqual({ horizontal: true, vertical: true });
  await shot(alice, '01-desktop-group');
  await alice.emulateMedia({ colorScheme: 'dark' });
  await expect(alice.locator('html')).toHaveAttribute('data-theme', 'dark');
  await shot(alice, '01-desktop-group-dark');
  await alice.emulateMedia({ colorScheme: 'light' });
  await nav(alice, 'Group Info').click();
  await expect(alice.getByRole('complementary', { name: 'Group Info' })).toBeVisible();
  await shot(alice, '02-desktop-group-info');
  await alice.getByText('Customize Chat', { exact: true }).click();
  await shot(alice, '03-group-customize');
  await nav(alice, 'Change theme').click();
  const themeDialog = alice.getByRole('dialog', { name: 'Change group theme' });
  await expect(themeDialog).toBeVisible();
  await themeDialog.getByRole('button', { name: /Forest/ }).click();
  for (const page of [alice, bob]) await expect(page.locator('.chat-window:visible')).toHaveAttribute('data-chat-theme', 'forest');
  await shot(alice, '19-group-shared-theme');
  await themeDialog.getByRole('button', { name: 'Close dialog' }).click();
  await nav(alice, 'Edit nicknames').click();
  const nicknameDialog = alice.getByRole('dialog', { name: 'Edit group nicknames' });
  await nicknameDialog.getByLabel('Group member').selectOption(bravo.id);
  await nicknameDialog.getByRole('textbox').fill('Fixture nickname');
  await nicknameDialog.getByRole('button', { name: 'Save nicknames' }).click();
  const prefsPath = '/api/conversations/' + group.id + '/group-preferences';
  await expect.poll(async () => (await api(bob, prefsPath)).body?.preferences?.nicknames?.[bravo.id]).toBe('Fixture nickname');
  await shot(alice, '20-group-shared-nickname');
  await nicknameDialog.getByRole('button', { name: 'Close dialog' }).click();
  if (outsider) requireStatus(await api(outsider, prefsPath), [404], 'Outsider group preferences');
  await bob.reload({ waitUntil: 'domcontentloaded' });
  await openGroups(bob);
  await bob.getByRole('button', { name: new RegExp(groupName) }).click();
  await expect(bob.locator('.chat-window:visible')).toHaveAttribute('data-chat-theme', 'forest');
  report.preferences = { themeVisibleOnBoth: true, nicknameAuthoritative: true, reload: true };
  await nav(alice, 'Close Group Info').click();
  await alice.setViewportSize({ width: 390, height: 740 });
  await expect(alice.locator('.message-composer textarea:visible')).toBeInViewport();
  report.mobile = await fit(alice);
  expect(report.mobile).toEqual({ horizontal: true, vertical: true });
  await shot(alice, '16-mobile-group');
  await nav(alice, 'Group Info').click();
  await shot(alice, '17-mobile-group-info');
  await nav(alice, 'Close Group Info').click();
  await nav(alice, 'Voice Rooms').click();
  await shot(alice, '18-mobile-voice');
  await nav(alice, 'Close Voice Rooms').click();
  await alice.setViewportSize({ width: 1440, height: 920 });
  await expect(alice.locator('html')).toHaveAttribute('data-theme', 'light');
  const tokenStatuses = [];
  for (const page of members) {
    page.on('response', response => {
      if (new URL(response.url()).pathname === '/api/voice/token') tokenStatuses.push(response.status());
    });
    await nav(page, 'Voice Rooms').click();
  }
  const list = page => page.getByRole('list', { name: 'Available voice rooms' });
  const selectRoom = (page, name) => list(page).getByRole('button', { name: new RegExp('^' + name + ',') }).click();
  for (const name of ['Team voice', 'Room chat sandbox']) {
    await nav(alice, 'Create room').click();
    const create = alice.getByRole('dialog', { name: 'Create voice room' });
    await create.getByLabel('Room name').fill(name);
    await create.getByRole('button', { name: 'Create room', exact: true }).click();
    await expect(create).toBeHidden();
  }
  await nav(alice, 'Rename room').click();
  const rename = alice.getByRole('dialog', { name: 'Rename voice room' });
  await rename.getByLabel('Room name').fill('Independent room');
  await rename.getByRole('button', { name: 'Save name' }).click();
  await expect(rename).toBeHidden();
  const roomPath = '/api/voice/rooms';
  const rooms = requireStatus(await api(alice, roomPath + '?groupId=' + group.id), [200], 'Group catalog').items;
  expect(rooms.map(room => room.name).sort()).toEqual(['Independent room', 'Team voice']);
  const primary = rooms.find(room => room.name === 'Team voice');
  const secondary = rooms.find(room => room.name === 'Independent room');
  if (outsider) {
    requireStatus(await api(outsider, roomPath + '?groupId=' + group.id), [404], 'Outsider catalog');
    requireStatus(await api(outsider, roomPath + '/' + primary.id), [404], 'Outsider room details');
    requireStatus(await api(outsider, '/api/voice/token', 'POST', { roomId: primary.id }), [403], 'Outsider admission');
    const snapshot = requireStatus(await api(outsider, '/api/voice/presence'), [200], 'Outsider presence');
    expect(snapshot.rooms[primary.id]).toBeUndefined();
    report.outsiderIsolation = true;
  }
  for (const page of members) await selectRoom(page, 'Team voice');
  for (const page of [alice, bob]) await nav(page, 'Open room chat').click();
  const marker = 'Competition room message ' + suffix;
  const aliceChat = alice.getByRole('complementary', { name: 'Team voice chat' });
  const bobChat = bob.getByRole('complementary', { name: 'Team voice chat' });
  if (outsider) requireStatus(await api(outsider, roomPath + '/' + primary.id + '/messages'), [404], 'Outsider room chat');
  await alice.getByPlaceholder('Message #Team voice').fill(marker);
  await aliceChat.getByRole('button', { name: 'Send message' }).click();
  await expect(bob.getByText(marker, { exact: true })).toBeVisible();
  report.catalog = { multipleRooms: true, renamed: true, roomChatReceived: true };
  if (process.env.COMPETITION_VERIFY_BACKEND_RESTART === '1') {
    const message = aliceChat.locator('.voice-chat-item').filter({ hasText: marker });
    const editedMarker = `${marker} edited`;
    await message.getByRole('button', { name: 'More actions' }).click();
    await alice.getByRole('menuitem', { name: 'Edit' }).click();
    await aliceChat.getByRole('textbox', { name: 'Edit message' }).fill(editedMarker);
    await aliceChat.getByRole('button', { name: 'Save edit' }).click();
    await expect(bobChat.getByText(editedMarker, { exact: true })).toBeVisible();
    await message.getByRole('button', { name: 'More actions' }).click();
    await alice.getByRole('menuitem', { name: 'Delete' }).click();
    await alice.getByRole('dialog', { name: 'Delete message?' }).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(bobChat.getByText('Message deleted.', { exact: true })).toBeVisible();
    report.catalog.messageEdit = true;
    report.catalog.messageDelete = true;
  }
  try {
    await expect(aliceChat.getByRole('button', { name: 'Attach files' })).toBeEnabled({ timeout: 7000 });
    await aliceChat.getByLabel('Choose attachments').setInputFiles({ name: 'room-evidence.txt', mimeType: 'text/plain', buffer: Buffer.from('Synthetic room fixture') });
    await expect(aliceChat.getByRole('button', { name: 'Remove room-evidence.txt' })).toBeVisible({ timeout: 7000 });
    await aliceChat.getByRole('button', { name: 'Send message' }).click({ timeout: 7000 });
    await expect(bobChat.getByText('room-evidence.txt', { exact: true }).first()).toBeVisible({ timeout: 12000 });
    report.catalog.attachmentReceived = true;
  } catch (error) { report.catalog.attachmentError = { reason: error.message, alerts: await aliceChat.getByRole('alert').allTextContents() }; }
  if (!focused) try {
    await aliceChat.getByRole('button', { name: 'Record voice message' }).click({ timeout: 7000 });
    await expect(aliceChat.getByText(/Recording 0:0[2-9]/)).toBeVisible({ timeout: 7000 });
    await aliceChat.getByRole('button', { name: 'Stop recording', exact: true }).click({ timeout: 7000 });
    await expect(aliceChat.getByLabel('Recorded voice message preview')).toBeVisible({ timeout: 7000 });
    await aliceChat.getByRole('button', { name: 'Send message' }).click({ timeout: 7000 });
    const voiceNote = bobChat.getByLabel(/^Voice message from /);
    await expect(voiceNote).toBeVisible({ timeout: 12000 });
    await voiceNote.evaluate(audio => audio.play());
    report.catalog.voiceNoteReceived = true;
  } catch (error) { report.catalog.voiceNoteError = { reason: error.message, alerts: await aliceChat.getByRole('alert').allTextContents() }; }
  await shot(bob, '21-group-room-chat');
  await selectRoom(bob, 'Independent room');
  await nav(bob, 'Open room chat').click();
  await expect(bob.getByPlaceholder('Message #Independent room')).toBeVisible();
  await expect(bob.getByText(marker, { exact: true })).toHaveCount(0);
  await selectRoom(bob, 'Team voice');
  await selectRoom(alice, 'Independent room');
  await nav(alice, 'Delete room').click();
  await alice.getByRole('dialog', { name: 'Delete voice room' }).getByRole('button', { name: 'Delete room', exact: true }).click();
  await expect.poll(async () => (await api(alice, roomPath + '/' + secondary.id)).status).toBe(404);
  report.catalog.deleted = true;
  await selectRoom(alice, 'Team voice');
  report.catalog.independentHistory = true;
  await shot(alice, '07-group-voice-discovery');
  for (const page of members) {
    await nav(page, 'Join room').click();
    try {
      await expect(nav(page, 'Leave room')).toBeEnabled({ timeout: 25000 });
    } catch (error) {
      if (!(await nav(page, 'Join room').isEnabled().catch(() => false))) throw error;
      await nav(page, 'Join room').click();
    }
  }
  try {
    await expect(alice.locator('.voice-stage')).toHaveAttribute('data-participant-count', String(members.length), { timeout: 30000 });
  } catch (error) {
    report.voiceFailure = {
      tokenStatuses, messages: await Promise.all([alice, bob].map(page =>
        page.getByRole('dialog', { name: 'Voice Rooms' }).locator('[role="alert"], [role="status"]').allTextContents())),
    };
    await shot(alice, 'diagnostic-group-voice');
    throw error;
  }
  await shot(alice, '10-active-group-voice');
  const mediaIssues = async () => Promise.all([alice, bob].map(page =>
    page.getByRole('dialog', { name: 'Voice Rooms' }).locator('[role="alert"]').allTextContents()));
  report.media = { bidirectionalAudio: false, ...(!focused ? { video: false, screenShare: false } : {}) };
  try {
    for (const page of [alice, bob]) {
      const unmute = nav(page, 'Unmute microphone');
      if (await unmute.isVisible()) await unmute.click();
    }
    await expect.poll(async () => (await Promise.all([alice, bob].map(page => page.evaluate(() => window.competitionMedia()))))
      .every(streams => streams.audio > 0), { timeout: 12000 }).toBe(true);
    report.media.bidirectionalAudio = true;
  } catch (error) { report.media.audioError = error.message; }
  if (!focused) try {
    await nav(alice, 'Turn camera on').click({ timeout: 5000 });
    await expect(nav(alice, 'Turn camera off')).toBeEnabled({ timeout: 12000 });
    await bob.bringToFront();
    await expect.poll(async () => (await bob.evaluate(() => window.competitionMedia())).video, { timeout: 18000 }).toBeGreaterThan(0);
    report.media.video = true;
    await shot(bob, '24-group-camera-decoded');
  } catch (error) { report.media.videoError = { reason: error.message, issues: await mediaIssues(), tracks: await Promise.all([alice, bob].map(page => page.evaluate(() => window.competitionMedia()))) }; }
  const camera = nav(alice, 'Turn camera off');
  if (await camera.isEnabled().catch(() => false)) await camera.click();
  if (!focused) try {
    await nav(alice, 'Share screen').click();
    const watch = bob.getByRole('button', { name: /^Watch .*'s screen$/ });
    await expect(watch).toBeVisible({ timeout: 12000 });
    await watch.click();
    await expect.poll(async () => (await bob.evaluate(() => window.competitionMedia())).video, { timeout: 12000 }).toBeGreaterThan(0);
    report.media.screenShare = true;
    await shot(bob, '25-group-screen-decoded');
    await nav(alice, 'Stop sharing screen').click();
  } catch (error) { report.media.screenError = { reason: error.message, issues: await mediaIssues(), tracks: await Promise.all([alice, bob].map(page => page.evaluate(() => window.competitionMedia()))) }; }
  if (members[2]) {
    const removed = requireStatus(await api(members[2], '/api/auth/me'), [200], 'Third member identity').user;
    requireStatus(await api(alice, '/api/groups/' + group.id + '/members/' + removed.id, 'DELETE'), [204], 'Remove joined member');
    await expect(nav(members[2], 'Leave room')).toBeHidden({ timeout: 18000 });
    requireStatus(await api(members[2], '/api/voice/token', 'POST', { roomId: primary.id }), [403], 'Removed member admission');
    requireStatus(await api(members[2], roomPath + '/' + primary.id + '/messages'), [404], 'Removed member room chat');
    report.media.membershipRevocation = true;
  }
  if (process.env.COMPETITION_VERIFY_BACKEND_RESTART === '1') {
    const workerPid = () => execFileSync('docker', ['exec', 'secubuzz--backend-1', 'node', '-e',
      `const fs=require('node:fs');for(const pid of fs.readdirSync('/proc')){if(!/^[0-9]+$/.test(pid))continue;try{if(fs.readFileSync('/proc/'+pid+'/cmdline','utf8').split(String.fromCharCode(0))[1]==='src/data/main.ts'){console.log(pid);break;}}catch{}}`], { encoding: 'utf8', timeout: 10000 }).trim();
    const previousPid = workerPid();
    expect(previousPid).toMatch(/^\d+$/);
    execFileSync('docker', ['kill', '--signal=HUP', 'secubuzz--backend-1'], { stdio: 'ignore', timeout: 60000 });
    await expect.poll(() => { try { const id = workerPid(); return Boolean(id) && id !== previousPid; } catch { return false; } }, { timeout: 45000 }).toBe(true);
    await expect.poll(async () => (await api(alice, '/api/auth/me').catch(() => ({}))).status, { timeout: 45000 }).toBe(200);
    await expect(alice.locator('.voice-stage')).toHaveAttribute('data-participant-count', '2', { timeout: 30000 });
    report.media.backendRestart = true;
    requireStatus(await api(bob, '/api/auth/logout', 'POST'), [204], 'Revoke active room session');
    await expect(alice.locator('.voice-stage')).toHaveAttribute('data-participant-count', '1', { timeout: 25000 });
    requireStatus(await api(bob, '/api/voice/token', 'POST', { roomId: primary.id }), [401, 403], 'Revoked session admission');
    report.media.sessionRevocation = true;
    return;
  }
  await alice.getByRole('button', { name: 'Close Voice Rooms' }).click();
  await nav(alice, 'Chats').click();
  await expect(alice.getByRole('complementary', { name: /Active voice room/ })).toBeVisible();
  await shot(alice, '12-voice-persists-direct');
  await nav(alice, 'Files').click();
  await expect(alice.getByRole('complementary', { name: /Active voice room/ })).toBeVisible();
  const second = 'Another fixture ' + suffix;
  requireStatus(await api(alice, '/api/groups', 'POST', { name: second }), [200, 201], 'Create second group');
  await openGroups(alice);
  await alice.getByRole('button', { name: new RegExp(second) }).click();
  await expect(alice.getByRole('complementary', { name: /Active voice room/ })).toBeVisible();
  await shot(alice, '13-voice-persists-other-group');
  await nav(alice, 'Leave room').click();
  await expect(alice.getByRole('complementary', { name: /Active voice room/ })).toHaveCount(0);
  report.voice = { participantCount: members.length, persistedWhileBrowsing: ['Chats', 'Files', 'second group'], explicitLeave: true };
  for (const page of members.slice(1)) {
    if (await nav(page, 'Leave room').isVisible()) await nav(page, 'Leave room').click();
    await nav(page, 'Close Voice Rooms').click();
  }
  try { await collectPrivateCall(alpha, bravo, shot, report); }
  catch (error) { report.privateCallError = error.message; }
}

async function collectPrivateCall(alpha, bravo, shot, report) {
  const alice = alpha.page, bob = bravo.page;
  const friend = await api(alice, '/api/friends/requests', 'POST', { userId: bravo.id });
  if (friend.status === 201) requireStatus(await api(bob, '/api/friends/requests/' + friend.body.request.id + '/accept', 'POST'), [200], 'Friend accept');
  requireStatus(await api(alice, '/api/conversations/dm', 'POST', { recipientId: bravo.id }), [200, 201], 'Direct conversation');
  for (const [page, peer] of [[alice, bravo], [bob, alpha]]) {
    await nav(page, 'Chats').click();
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByRole('navigation', { name: 'Direct conversations' }).getByRole('button', { name: new RegExp('^' + peer.displayName + ',') }).click();
  }
  const pageHeight = await alice.evaluate(() => document.documentElement.scrollHeight);
  await nav(alice, 'Voice call ' + bravo.displayName).click();
  try {
    await expect(alice.locator('.floating-call-panel')).toBeVisible();
  } catch (error) {
    const errors = await alice.locator('.voice-device-error:visible').allTextContents();
    throw new Error(errors.length ? `${error.message}\nCall UI: ${errors.join(', ')}` : error.message);
  }
  await nav(bob, 'Answer').click();
  await expect(alice.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected');
  await expect(bob.locator('.direct-call-status')).toHaveAttribute('data-state', 'connected');
  expect(await alice.evaluate(() => document.documentElement.scrollHeight)).toBe(pageHeight);
  await shot(alice, '15-floating-private-call');
  await expect.poll(async () => (await Promise.all([alice, bob].map(page => page.evaluate(() => window.competitionMedia()))))
    .every(streams => streams.audio > 0), { timeout: 12000 }).toBe(true);
  report.privateCall = { connected: true, bidirectionalAudio: true, documentHeightUnchanged: true };
  const window = alice.locator('.floating-call-panel');
  await nav(alice, 'Minimize call').click();
  await expect(window).toHaveAttribute('data-display-mode', 'minimized');
  await nav(alice, 'Restore call').click();
  await expect(window).toHaveAttribute('data-display-mode', 'mini');
  await nav(alice, 'Expand call').click();
  await expect(window).toHaveAttribute('data-display-mode', 'expanded');
  await nav(alice, 'Restore call').click();
  await nav(alice, 'Enter fullscreen').click();
  await expect(window).toHaveAttribute('data-display-mode', 'fullscreen');
  await nav(alice, 'Exit fullscreen').click();
  report.privateCall.displayModes = ['mini', 'minimized', 'expanded', 'fullscreen'];
  if (!focused) try {
    await nav(alice, 'Turn call camera on').click();
    await expect.poll(async () => (await bob.evaluate(() => window.competitionMedia())).video, { timeout: 12000 }).toBeGreaterThan(0);
    report.privateCall.camera = true;
    await nav(alice, 'Turn call camera off').click();
  } catch (error) { report.privateCall.cameraError = error.message; }
  if (!focused) try {
    await nav(alice, 'Share screen').click();
    await expect.poll(async () => (await bob.locator('.call-screen-stage video').evaluateAll(videos =>
      videos.some(video => video.videoWidth > 0))), { timeout: 12000 }).toBe(true);
    report.privateCall.screenShare = true;
    await nav(alice, 'Stop sharing screen').click();
  } catch (error) { report.privateCall.screenError = error.message; }
  await nav(alice, 'Hang up call').click();
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
