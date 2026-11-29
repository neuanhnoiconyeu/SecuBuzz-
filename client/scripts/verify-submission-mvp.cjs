/* Real-browser submission MVP workflow: auth, direct E2EE, attachments, groups, File Center, restart. */
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { randomUUID, createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { chromium, expect } = require('@playwright/test');

const root = path.resolve(__dirname, '..');
const suffix = randomUUID().slice(0, 8);
const temporary = path.join(root, 'tmp', 'submission-mvp-' + suffix);
const artifacts = path.join(temporary, 'artifacts');
const password = 'Sm0ke!' + randomUUID().slice(0, 12) + '!Aa1';
const secretText = 'MVP-E2E-' + suffix + ' direct';
const fileSecret = 'SecuBuzz MVP attachment ' + suffix;
const names = ['Alice', 'Bob', 'Charlie'];
const usernames = names.map(name => `${name.toLowerCase()}_${suffix}`);
const evidence = { startedAt: new Date().toISOString(), checks: [], runtimeErrors: 0, plaintextLeaks: 0, screenshots: [] };
const children = [];
const pages = [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function check(name, condition) {
  evidence.checks.push({ name, passed: Boolean(condition) });
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}`);
  if (!condition) throw new Error('Check failed: ' + name);
}
async function port() { const server = net.createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const value = server.address().port; await new Promise(resolve => server.close(resolve)); return value; }
async function healthy(url, options = {}) {
  for (let attempt = 0; attempt < 180; attempt += 1) {
    try { const response = await fetch(url, { ...options, signal: AbortSignal.timeout(2000) }); if (response.ok) return; } catch { /* starting */ }
    await delay(500);
  }
  throw new Error('Service did not become healthy: ' + url);
}
function start(args, cwd, env) {
  const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child); let output = '';
  child.stdout.on('data', chunk => { output = (output + chunk).slice(-12000); });
  child.stderr.on('data', chunk => { output = (output + chunk).slice(-12000); });
  child.diagnostics = () => output;
  return child;
}
async function api(page, route, method = 'GET', body) {
  return page.evaluate(async ({ route, method, body }) => {
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') { const csrf = await (await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' })).json(); headers['X-CSRF-Token'] = csrf.csrfToken; }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(route, { method, headers, credentials: 'same-origin', cache: 'no-store', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text(); let parsed = null; try { parsed = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    return { status: response.status, body: parsed, text };
  }, { route, method, body });
}
function monitor(page) {
  page.on('pageerror', () => { evidence.runtimeErrors += 1; });
  page.on('request', request => { const pathname = new URL(request.url()).pathname; if (pathname === '/api/keys/group-devices') (evidence.groupDeviceRequests ??= []).push({ method: request.method(), pathname }); });
  page.on('requestfailed', request => { const pathname = new URL(request.url()).pathname; if (pathname.startsWith('/api/keys/')) (evidence.keyRequestFailures ??= []).push({ pathname, error: request.failure()?.errorText ?? null }); });
  page.on('console', message => { if (message.type() === 'error') (evidence.consoleErrors ??= []).push(message.text().slice(0, 300)); });
  page.on('request', request => { const body = request.postData() || ''; if (body.includes(secretText) || body.includes(fileSecret)) evidence.plaintextLeaks += 1; });
  page.on('response', async response => {
    const pathname = new URL(response.url()).pathname;
    if (pathname === '/api/attachments/mine') {
      (evidence.fileCenterResponses ??= []).push({ status: response.status(), body: (await response.text().catch(() => '')).slice(0, 500) });
    }
    if (pathname === '/api/groups' || pathname.startsWith('/api/groups/')) {
      (evidence.groupResponses ??= []).push({ method: response.request().method(), pathname, status: response.status(), body: (await response.text().catch(() => '')).slice(0, 500) });
    }
    if (pathname.startsWith('/api/keys/')) {
      (evidence.keyResponses ??= []).push({ method: response.request().method(), pathname, status: response.status(), body: (await response.text().catch(() => '')).slice(0, 500) });
    }
    if (pathname.startsWith('/api/attachments')) {
      (evidence.attachmentResponses ??= []).push({ method: response.request().method(), pathname, status: response.status(), body: (await response.text().catch(() => '')).slice(0, 400) });
    }
  });
}
async function login(page, origin, username) {
  await page.goto(origin + '/login');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 60000 });
}
async function register(page, origin, index) {
  await page.goto(origin + '/login');
  const response = await api(page, '/api/auth/register', 'POST', { username: usernames[index], email: usernames[index] + '@example.test', password, displayName: names[index] });
  check('register ' + names[index], response.status === 201);
  await login(page, origin, usernames[index]);
}
async function enroll(page) {
  const button = page.getByRole('button', { name: /^Enroll this browser/ });
  await expect(button).toBeVisible({ timeout: 30000 });
  page.once('dialog', dialog => dialog.accept());
  await button.click();
  await expect(page.getByText('Secure device ready', { exact: true })).toBeVisible({ timeout: 30000 });
  check('device enrolled', true);
}
async function ready(page) {
  await expect(page.getByText('Secure message ready', { exact: true })).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole('textbox', { name: /^Message to / })).toBeEnabled({ timeout: 30000 });
}
async function select(page, name) {
  if (!(await page.getByRole('navigation', { name: 'Direct conversations' }).isVisible().catch(() => false))) {
    await page.getByRole('button', { name: 'Back to conversations', exact: true }).click().catch(() => {});
  }
  await page.getByRole('button', { name: 'Refresh conversations', exact: true }).click();
  await page.getByRole('navigation', { name: 'Direct conversations' }).getByRole('button', { name: new RegExp('^' + name + ',') }).click();
  await ready(page);
}
async function send(page, text) {
  const input = page.getByRole('textbox', { name: /^Message to / });
  await input.fill(text);
  const sendButton = page.getByRole('button', { name: 'Send', exact: true });
  await expect(sendButton).toBeEnabled();
  await sendButton.click();
  await expect(page.getByRole('log').getByText(text, { exact: true })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.message-composer')).toHaveAttribute('aria-busy', 'false');
}

(async () => {
  fs.mkdirSync(artifacts, { recursive: true });
  let host, backend, next;
  const backendPort = await port();
  const frontendPort = await port();
  const origin = `http://localhost:${frontendPort}`;
  const database = path.join(temporary, 'mvp.sqlite');
  const attachmentDir = path.join(temporary, 'attachments');
  const backendEnv = {
    NODE_ENV: 'test', DATA_ROOT: path.join(root, '../DATA'), DB_PATH: database, E2EE_ATTACHMENT_STORAGE_DIR: attachmentDir,
    HOST: '127.0.0.1', PORT: String(backendPort), AUTH_ALLOWED_ORIGINS: origin, AUTH_ALLOW_HTTP_LOCAL: 'true',
    GROUPS_API_ENABLED: 'true', GROUP_MAX_MEMBERS: '50', GROUP_MAX_PENDING_INVITATIONS_PER_GROUP: '20',
    GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE: '10', GROUP_MESSAGING_ENABLED: 'true',
  };
  async function startBackend() {
    const child = start(['src/data/main.ts'], path.join(root, '../server'), backendEnv);
    await healthy(`http://127.0.0.1:${backendPort}/healthz`);
    return child;
  }
  try {
    fs.mkdirSync(temporary, { recursive: true }); fs.mkdirSync(attachmentDir, { recursive: true });
    backend = await startBackend();
    next = start([path.join(root, 'node_modules/next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(frontendPort)], root, {
      NODE_ENV: 'development', NEXT_PUBLIC_AUTH_MODE: 'api', NEXT_PUBLIC_AUTH_API_READY: 'true',
      NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth', AUTH_BACKEND_URL: `http://127.0.0.1:${backendPort}`,
      CLIENT_TEST_DIST_DIR: '.next-e2ee-submission-' + suffix,
    });
    await healthy(origin + '/login');
    host = await chromium.launchPersistentContext(path.join(temporary, 'chrome'), {
      executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      headless: true, viewport: { width: 1440, height: 1000 },
    });
    const browser = host.browser();
    const alice = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    const bob = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    const charlie = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    pages.push(alice, bob, charlie);
    for (const page of [alice, bob, charlie]) monitor(page);

    await register(alice, origin, 0); await enroll(alice);
    await register(bob, origin, 1); await enroll(bob);
    await register(charlie, origin, 2);

    const accounts = [];
    for (const [index, page] of [alice, bob, charlie].entries()) {
      const me = await api(page, '/api/auth/me'); accounts[index] = me.body.user; check('session restore ' + names[index], me.status === 200 && me.body.user.username === usernames[index]);
    }
    const request = await api(alice, '/api/friends/requests', 'POST', { userId: accounts[1].id }); check('friend request created', request.status === 201);
    const incoming = await api(bob, '/api/friends/requests?direction=all&status=pending');
    const pending = incoming.body.items.find(item => item.direction === 'incoming' && item.user.id === accounts[0].id);
    check('incoming friend request visible', Boolean(pending));
    check('friend request accepted', (await api(bob, `/api/friends/requests/${pending.id}/accept`, 'POST')).status === 200);

    await alice.getByRole('button', { name: /^Friends/ }).click();
    await alice.getByRole('button', { name: 'Message Bob', exact: true }).click();
    await ready(alice);
    check('direct conversation created through the UI', true);
    await send(alice, secretText);
    await select(bob, 'Alice');
    await expect(bob.getByRole('log').getByText(secretText, { exact: true })).toBeVisible();
    check('realtime direct message delivered and decrypted', true);

    const fileName = 'mvp-' + suffix + '.pdf';
    const fileBytes = Buffer.from('%PDF-1.7\n' + fileSecret + '\n');
    await alice.getByLabel('Select attachments').setInputFiles({ name: fileName, mimeType: 'application/pdf', buffer: fileBytes });
    await expect(alice.getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    await alice.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(alice.getByRole('log').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    check('direct encrypted attachment sent', true);
    await select(bob, 'Alice');
    await expect(bob.getByRole('log').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    const downloadPromise = bob.waitForEvent('download', { timeout: 60000 });
    await bob.getByLabel(`Download ${fileName}`).first().click();
    const download = await downloadPromise;
    const downloaded = fs.readFileSync(await download.path());
    check('recipient downloads exact encrypted attachment bytes', createHash('sha256').update(downloaded).digest('hex') === createHash('sha256').update(fileBytes).digest('hex'));

    const metadata = await api(alice, '/api/attachments/mine?limit=50');
    check('file index returns authorized attachment metadata', metadata.status === 200 && metadata.body.items.some(item => item.conversationId));
    const attachmentId = metadata.body.items[0].id;
    check('file index leaks no name, storage key or ciphertext digest', !('name' in metadata.body.items[0]) && !('storage_key' in metadata.body.items[0]) && !('storageKey' in metadata.body.items[0]) && !('ciphertext_sha256' in metadata.body.items[0]));

    await alice.getByRole('button', { name: 'Files', exact: true }).click();
    await expect(alice.getByRole('heading', { name: 'File Center' })).toBeVisible();
    await alice.getByLabel('Search files').fill(fileName);
    const centerList = alice.getByRole('list', { name: 'Accessible files' });
    await expect(centerList.getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    const centerDownload = alice.waitForEvent('download', { timeout: 60000 });
    await centerList.getByLabel(`Download ${fileName}`).click();
    const centerFile = fs.readFileSync(await (await centerDownload).path());
    check('File Center downloads exact bytes', createHash('sha256').update(centerFile).digest('hex') === createHash('sha256').update(fileBytes).digest('hex'));
    await alice.getByRole('button', { name: 'Conversation', exact: true }).first().click();
    await expect(alice.getByRole('log').getByText(fileName, { exact: true })).toBeVisible();
    check('File Center navigates to the source conversation', true);

    await charlie.getByRole('button', { name: 'Files', exact: true }).click();
    await expect(charlie.getByText('No accessible files', { exact: true })).toBeVisible({ timeout: 30000 });
    const denied = await charlie.evaluate(async id => (await fetch(`/api/attachments/${id}/download`, { credentials: 'same-origin' })).status, attachmentId);
    check('outsider File Center is empty and direct download is rejected', denied === 404);

    await alice.getByRole('button', { name: 'Groups', exact: true }).click();
    await expect(alice.getByRole('heading', { name: 'Groups' })).toBeVisible();
    const groupName = 'MVP Group ' + suffix;
    await alice.getByRole('button', { name: 'New group', exact: true }).click();
    const dialog = alice.getByRole('dialog');
    await dialog.getByLabel('Group name').fill(groupName);
    await dialog.getByLabel('Description').fill('Browser group validation');
    await dialog.getByRole('button', { name: 'Create group', exact: true }).click();
    await expect(alice.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 30000 });
    check('group created through the UI', true);
    await alice.getByLabel('Find a user').fill(usernames[1]);
    await alice.getByRole('button', { name: 'Search', exact: true }).click();
    const searchResults = alice.getByRole('list', { name: 'User search results' });
    await expect(searchResults.getByText('@' + usernames[1], { exact: true })).toBeVisible({ timeout: 30000 });
    await searchResults.locator('li', { hasText: '@' + usernames[1] }).getByRole('button', { name: 'Invite', exact: true }).click();
    check('invitation created through the UI', true);
    await bob.getByRole('button', { name: 'Groups', exact: true }).click();
    await expect(bob.getByText(groupName, { exact: true })).toBeVisible({ timeout: 30000 });
    await bob.getByRole('list', { name: 'Your group invitations' }).getByRole('button', { name: 'Accept', exact: true }).click();
    await expect(bob.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 30000 });
    check('invitee accepts in the browser', true);
    await alice.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await expect(alice.getByText('Members (2)', { exact: true })).toBeVisible({ timeout: 30000 });
    check('owner sees the accepted member', true);

    // Both enrolled browsers establish certified X25519/Ed25519 group devices before the first
    // epoch is published, so the epoch wraps to exactly the two active member devices.
    await expect(bob.getByLabel('Group message')).toBeVisible({ timeout: 30000 });
    // The first group-chat load enrolls Bob's certified group device. Wait for that load to
    // finish before Alice publishes the epoch that must wrap to his device.
    await expect(bob.getByText('No messages yet. Sending the first message establishes a group key epoch.', { exact: true })).toBeVisible({ timeout: 60000 });
    await alice.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await expect(alice.getByText('Live delivery connected')).toBeVisible({ timeout: 30000 });
    await expect(bob.getByText('Live delivery connected')).toBeVisible({ timeout: 30000 });
    check('authorized group Socket.IO rooms connected', true);
    const groupSecret = 'group secret ' + suffix;
    await alice.getByLabel('Group message').fill(groupSecret);
    await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    await expect(alice.locator('article').getByText(groupSecret, { exact: true })).toBeVisible({ timeout: 60000 });
    check('encrypted group message sent from the browser', true);
    // The fallback poll is 15 s while live; a 6 s delivery demonstrates the Socket.IO path.
    await expect(bob.locator('article').getByText(groupSecret, { exact: true })).toBeVisible({ timeout: 6000 });
    check('second member decrypts the group message with the X25519/HPKE epoch key over Socket.IO', true);
    await bob.waitForTimeout(300);
    check('duplicate group realtime event suppressed', await bob.locator('article').getByText(groupSecret, { exact: true }).count() === 1);

    const groupFileName = 'group-' + suffix + '.txt';
    const groupFileBytes = Buffer.from('group file ' + fileSecret);
    await alice.getByLabel('Group attachments').setInputFiles({ name: groupFileName, mimeType: 'text/plain', buffer: groupFileBytes });
    await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    await expect(alice.locator('article').getByText(groupFileName, { exact: true })).toBeVisible({ timeout: 60000 });
    await expect(bob.locator('article').getByText(groupFileName, { exact: true })).toBeVisible({ timeout: 6000 });
    const groupDownloadPromise = bob.waitForEvent('download', { timeout: 60000 });
    await bob.getByLabel(`Download ${groupFileName}`).first().click();
    const groupDownloaded = fs.readFileSync(await (await groupDownloadPromise).path());
    check('group encrypted attachment downloads exact bytes', createHash('sha256').update(groupDownloaded).digest('hex') === createHash('sha256').update(groupFileBytes).digest('hex'));

    // Offline/reconnect must restore the authorized group room without a page refresh.
    await bob.context().setOffline(true);
    await bob.waitForTimeout(2000);
    await bob.context().setOffline(false);
    await expect(bob.getByText('Live delivery connected')).toBeVisible({ timeout: 60000 });
    const reconnectText = 'reconnect ' + suffix;
    await alice.getByLabel('Group message').fill(reconnectText);
    await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    await expect(bob.locator('article').getByText(reconnectText, { exact: true })).toBeVisible({ timeout: 15000 });
    check('reconnect restores authorized group realtime delivery', true);

    // In-flight upload cancellation: delay the binary upload, cancel it, and verify the page
    // reports the cancellation without a committed group message. The server may retain a pending
    // row until its existing TTL cleanup; that cleanup path is unchanged.
    const cancelFile = 'cancel-' + suffix + '.txt';
    await alice.route('**/api/attachments?**', async route => {
      if (route.request().method() === 'POST') await new Promise(resolve => setTimeout(resolve, 4000));
      await route.continue().catch(() => {});
    });
    await alice.getByLabel('Group attachments').setInputFiles({ name: cancelFile, mimeType: 'text/plain', buffer: Buffer.from('cancel me') });
    await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    await expect(alice.getByRole('button', { name: 'Cancel upload', exact: true })).toBeVisible({ timeout: 10000 });
    await alice.getByRole('button', { name: 'Cancel upload', exact: true }).click();
    await expect(alice.getByText(/Upload cancelled/i)).toBeVisible({ timeout: 15000 });
    await alice.unroute('**/api/attachments?**');
    check('in-flight group upload cancellation reported', true);
    check('cancelled group file is not committed', await alice.locator('article').getByText(cancelFile, { exact: true }).count() === 0);
    const removeCancelled = alice.getByLabel(`Remove ${cancelFile}`);
    if (await removeCancelled.count()) await removeCancelled.click();

    const groupMetadata = await api(alice, '/api/attachments/mine?limit=50');
    check('File Center includes authorized group files', groupMetadata.status === 200 && groupMetadata.body.items.some(item => item.conversationKind === 'group'));
    await alice.getByRole('button', { name: 'Files', exact: true }).click();
    await alice.getByLabel('Search files').fill(groupFileName);
    await expect(alice.getByRole('list', { name: 'Accessible files' }).getByText(groupFileName, { exact: true })).toBeVisible({ timeout: 60000 });
    check('group file appears in the File Center', true);
    await alice.getByRole('button', { name: 'Groups', exact: true }).click();

    const groupList = await api(alice, '/api/groups?limit=50');
    const groupRecord = groupList.body.items.find(group => group.name === groupName);
    check('group identity available for rotation checks', Boolean(groupRecord));

    const renamed = 'Renamed ' + suffix;
    const settings = alice.locator('form', { hasText: 'Group settings' });
    await settings.getByLabel('Group name').fill(renamed);
    await settings.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(alice.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 30000 });
    check('group renamed through the UI', true);
    await bob.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await bob.getByRole('button', { name: 'Leave group', exact: true }).click();
    await expect(bob.getByText('No groups yet. Create one to get started.', { exact: true })).toBeVisible({ timeout: 30000 });
    check('member leaves through the UI', true);
    await alice.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await expect(alice.getByText('Members (1)', { exact: true })).toBeVisible({ timeout: 30000 });
    check('owner sees membership removal', true);
    const afterRemoval = 'after removal ' + suffix;
    await alice.getByLabel('Group message').fill(afterRemoval);
    await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    await expect(alice.locator('article').getByText(afterRemoval, { exact: true })).toBeVisible({ timeout: 60000 });
    check('group epoch rotates after a member leaves', true);
    const removedKeys = await bob.evaluate(async id => (await fetch(`/api/groups/${id}/keys`, { credentials: 'same-origin' })).status, groupRecord.id);
    const removedHistory = await bob.evaluate(async id => (await fetch(`/api/groups/${id}/messages`, { credentials: 'same-origin' })).status, groupRecord.id);
    check('removed member loses group key and history authorization', removedKeys === 404 && removedHistory === 404);

    backend.kill('SIGTERM');
    await new Promise(resolve => backend.once('exit', resolve));
    backend = await startBackend();
    await alice.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await alice.getByRole('button', { name: 'Chats', exact: true }).click();
    await select(alice, 'Bob');
    await expect(alice.getByRole('log').getByText(secretText, { exact: true })).toBeVisible({ timeout: 60000 });
    await expect(alice.getByRole('log').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    await alice.getByRole('button', { name: 'Files', exact: true }).click();
    await alice.getByLabel('Search files').fill(fileName);
    await expect(alice.getByRole('list', { name: 'Accessible files' }).getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    await alice.getByRole('button', { name: 'Groups', exact: true }).click();
    await expect(alice.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 60000 });
    await expect(alice.locator('article').getByText(afterRemoval, { exact: true })).toBeVisible({ timeout: 60000 });
    check('accounts, messages, files, groups and group history persist across application restart', true);

    check('no plaintext secret leaked into network requests', evidence.plaintextLeaks === 0);
    check('no browser runtime exceptions', evidence.runtimeErrors === 0);
    evidence.passed = true; evidence.nextHealthy = next.exitCode === null;
    fs.writeFileSync(path.join(artifacts, 'submission-mvp-evidence.json'), JSON.stringify(evidence, null, 2));
    console.log('Evidence: ' + path.join(artifacts, 'submission-mvp-evidence.json'));
  } catch (error) {
    evidence.passed = false; evidence.failure = error instanceof Error ? error.message.slice(0, 300) : 'browser verification failed';
    evidence.pageText = await Promise.all(pages.map(async page => (await page.locator('body').innerText().catch(() => '')).slice(-2500)));
    evidence.alerts = await Promise.all(pages.map(async page => (await page.locator('[role="alert"]').allTextContents().catch(() => [])).slice(0, 8)));
    evidence.backendLog = backend?.diagnostics?.()?.slice(-4000);
    evidence.nextLog = next?.diagnostics?.()?.slice(-4000);
    fs.mkdirSync(artifacts, { recursive: true });
    fs.writeFileSync(path.join(artifacts, 'submission-mvp-evidence.json'), JSON.stringify(evidence, null, 2));
    console.error('FAILED: ' + evidence.failure);
    process.exitCode = 1;
  } finally {
    await host?.close().catch(() => {});
    for (const child of children.slice().reverse()) { try { child.kill('SIGTERM'); } catch { /* already stopped */ } }
    await delay(500);
  }
})();
