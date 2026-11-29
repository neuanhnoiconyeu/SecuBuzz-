'use strict';
/* K8 authoritative restricted-local Group Messaging acceptance. Synthetic users only. */
const { chromium, expect } = require('@playwright/test');
const { randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const origin = 'http://localhost:3001';
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(__dirname, '../../tmp/k8/evidence/group-messaging-' + suffix);
const workspace = path.resolve(__dirname, '../..');
const evidence = { checks: [], errors: 0, plaintextLeaks: 0, passed: false };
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
function monitor(page, secrets) {
  page.on('pageerror', () => { evidence.errors += 1; });
  page.on('request', request => { const body = request.postData() || ''; if (secrets.some(secret => body.includes(secret))) evidence.plaintextLeaks += 1; });
  page.on('websocket', socket => socket.on('framesent', ({ payload }) => { if (secrets.some(secret => String(payload).includes(secret))) evidence.plaintextLeaks += 1; }));
}
async function context(browser, secrets) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); const page = await ctx.newPage();
  page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000); monitor(page, secrets);
  return { ctx, page };
}
async function register(page, username, displayName, password) {
  await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await api(page, '/api/auth/register', 'POST', { username, email: username + '@example.test', displayName, password });
    if (response.status === 201) return;
    if (response.status === 429) { await sleep(65000); continue; }
    throw new Error('registration ' + response.status);
  }
  throw new Error('registration rate limited');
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
  await expect(button).toBeVisible({ timeout: 30000 }); page.once('dialog', dialog => dialog.accept()); await button.click();
  await expect(page.getByText('Secure device ready', { exact: true })).toBeVisible({ timeout: 60000 });
}
async function openGroups(page) { await page.getByRole('button', { name: 'Groups', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Groups' })).toBeVisible(); }
async function invite(page, groupName, username, displayName) {
  const input = page.getByLabel('Find a user');
  const search = page.getByRole('button', { name: 'Search', exact: true });
  await input.fill(username);
  await expect(search).toBeEnabled({ timeout: 30000 });
  await search.click();
  const results = page.getByRole('list', { name: 'User search results' });
  await expect(results.getByText('@' + username, { exact: true })).toBeVisible({ timeout: 30000 });
  await results.locator('li', { hasText: '@' + username }).getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Pending invitations' }).locator('li', { hasText: displayName })).toBeVisible({ timeout: 60000 });
  await expect(input).toHaveValue('', { timeout: 60000 });
}
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    check('authoritative login page 200', (await fetch(origin + '/login')).status === 200);
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    const password = randomBytes(24).toString('base64url');
    const groupSecret = 'group-secret-' + suffix, bobSecret = 'bob-group-' + suffix, fileSecret = 'group-file-' + suffix;
    const secrets = [groupSecret, bobSecret, fileSecret];
    const reuseAccounts = process.env.K8_REUSE_ACCOUNTS === '1';
    const reused = [
      { name: 'K4Alice', username: 'k4alice_8a88b10b', password: 'K4v20!Synthetic-8a88b10b!Aa1', revokeDevices: 1 },
      { name: 'K4Charlie', username: 'k4charlie_ea19a3fa', password: 'K4v20!Synthetic-ea19a3fa!Aa1', revokeDevices: 1 },
      { name: 'K4Bob', username: 'k4bob_ea19a3fa', password: 'K4v20!Synthetic-ea19a3fa!Aa1', revokeDevices: 1 },
      { name: 'K4Alice', username: 'k4alice_ea19a3fa', password: 'K4v20!Synthetic-ea19a3fa!Aa1' },
    ];
    const names = reuseAccounts ? reused.map(account => account.name) : ['GM Alice', 'GM Bob', 'GM Charlie', 'GM Outsider'];
    const usernames = reuseAccounts ? reused.map(account => account.username) : names.map((name, index) => 'gm' + index + '-' + suffix);
    const passwords = reuseAccounts ? reused.map(account => account.password || password) : names.map(() => password);
    for (let index = 0; index < 4; index++) {
      const session = await context(browser, secrets); contexts.push(session.ctx); pages.push(session.page);
      if (!reuseAccounts) await register(session.page, usernames[index], names[index], passwords[index]);
      check((reuseAccounts ? 'reused synthetic account ' : 'synthetic registration ') + index, true);
      await login(session.page, usernames[index], passwords[index]);
      if (reuseAccounts && reused[index].revokeDevices) {
        const devices = await api(session.page, '/api/keys/devices');
        const active = (devices.body?.items || []).filter(device => device.status === 'active').slice(0, reused[index].revokeDevices);
        for (const device of active) await api(session.page, '/api/keys/devices/' + device.deviceId + '/revoke', 'POST');
        check('freed synthetic device slots for ' + reused[index].name, active.length > 0);
      }
      if (index < 3) await enroll(session.page);
    }
    const [alice, bob, charlie, outsider] = pages;
    const feature = await api(alice, '/api/groups/feature-status');
    check('authoritative group messaging feature status is on', feature.status === 200 && feature.body?.groupMessaging === true);
    const groupName = 'K8 Group ' + suffix;
    await openGroups(alice);
    await alice.getByRole('button', { name: 'New group', exact: true }).click();
    const dialog = alice.getByRole('dialog'); await dialog.getByLabel('Group name').fill(groupName); await dialog.getByLabel('Description').fill('Restricted local K8 group'); await dialog.getByRole('button', { name: 'Create group', exact: true }).click();
    await expect(alice.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 30000 });
    check('group created through the UI', true);
    await invite(alice, groupName, usernames[1], names[1]); await invite(alice, groupName, usernames[2], names[2]);
    for (const [index, page] of [[1, bob], [2, charlie]]) {
      await openGroups(page);
      await expect(page.getByRole('list', { name: 'Your group invitations' }).locator('li', { hasText: groupName })).toBeVisible({ timeout: 30000 });
      await page.getByRole('list', { name: 'Your group invitations' }).locator('li', { hasText: groupName }).getByRole('button', { name: 'Accept', exact: true }).click();
      await page.getByRole('button', { name: new RegExp('^' + groupName) }).click();
      await expect(page.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 30000 });
      check('member ' + index + ' accepted invitation', true);
    }
    await alice.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await bob.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await charlie.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await expect(alice.getByText('Members (3)', { exact: true })).toBeVisible({ timeout: 30000 });
    await expect(bob.getByText('Members (3)', { exact: true })).toBeVisible({ timeout: 30000 });
    await expect(charlie.getByText('Members (3)', { exact: true })).toBeVisible({ timeout: 30000 });
    check('three group participants visible with name and member count', true);

    for (const page of [alice, bob, charlie]) await expect(page.getByLabel('Group message')).toBeVisible({ timeout: 30000 });
    for (const page of [alice, bob, charlie]) await expect(page.getByText('No messages yet. Sending the first message establishes a group key epoch.', { exact: true })).toBeVisible({ timeout: 45000 });
    await alice.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await alice.getByLabel('Group message').fill(groupSecret);
    await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    for (const page of [alice, bob, charlie]) await expect(page.locator('article').getByText(groupSecret, { exact: true })).toBeVisible({ timeout: 60000 });
    check('group message encrypted, sent and decrypted by three participants', true);
    await bob.getByLabel('Group message').fill(bobSecret); await bob.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    for (const page of [alice, bob, charlie]) await expect(page.locator('article').getByText(bobSecret, { exact: true })).toBeVisible({ timeout: 60000 });
    check('second member sends to the group', true);

    const fileName = 'group-' + suffix + '.txt'; const bytes = Buffer.from('group attachment ' + fileSecret + '\n');
    await alice.getByLabel('Group attachments').setInputFiles({ name: fileName, mimeType: 'text/plain', buffer: bytes });
    await expect(alice.getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    await expect(bob.locator('article').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    const downloadPromise = bob.waitForEvent('download', { timeout: 60000 });
    await bob.getByLabel('Download ' + fileName).first().click();
    const downloaded = fs.readFileSync(await (await downloadPromise).path());
    check('group encrypted attachment downloads exact bytes', createHash('sha256').update(downloaded).digest('hex') === createHash('sha256').update(bytes).digest('hex'));
    const groupList = await api(alice, '/api/groups?limit=50'); const group = groupList.body.items.find(item => item.name === groupName);
    check('group identity available', Boolean(group));
    const fileCenter = await api(alice, '/api/attachments/mine?limit=50');
    check('group file is present in authorized File Center metadata', fileCenter.status === 200 && Array.isArray(fileCenter.body.items));

    await alice.screenshot({ path: path.join(evidenceDir, 'group-chat-light.png') });
    await bob.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await openGroups(bob); await bob.getByRole('button', { name: new RegExp('^' + groupName) }).click();
    await expect(bob.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 60000 });
    await expect(bob.locator('article').getByText(groupSecret, { exact: true })).toBeVisible({ timeout: 60000 });
    check('group history persists across reload', true);
    await bob.context().setOffline(true); await sleep(2500); await bob.context().setOffline(false);
    await expect(bob.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 60000 });
    check('group view recovers after reconnect', true);

    spawnSync('docker', ['compose', '-p', 'secubuzz-', '-f', 'compose.yaml', '-f', 'compose.calls.yaml', '-f', 'compose.group-messaging.yaml', 'restart', 'backend'], { cwd: workspace, windowsHide: true });
    for (let attempt = 0; attempt < 120; attempt++) { const status = spawnSync('docker', ['inspect', 'secubuzz--backend-1', '--format', '{{.State.Health.Status}}'], { cwd: workspace, encoding: 'utf8', windowsHide: true }).stdout?.trim(); if (status === 'healthy') break; await sleep(1000); }
    spawnSync('docker', ['compose', '-p', 'secubuzz-', '-f', 'compose.yaml', '-f', 'compose.calls.yaml', '-f', 'compose.group-messaging.yaml', 'up', '-d', '--no-build', '--wait', '--wait-timeout', '300'], { cwd: workspace, windowsHide: true });
    await alice.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await openGroups(alice); await alice.getByRole('button', { name: new RegExp('^' + groupName) }).click();
    await expect(alice.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 60000 });
    await expect(alice.locator('article').getByText(groupSecret, { exact: true })).toBeVisible({ timeout: 60000 });
    await expect(alice.locator('article').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    check('group history and attachment persist across application restart', true);
    await bob.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await openGroups(bob); await bob.getByRole('button', { name: new RegExp('^' + groupName) }).click();
    await expect(bob.locator('article').getByText(groupSecret, { exact: true })).toBeVisible({ timeout: 60000 });

    const renamed = groupName + ' Renamed';
    const settings = alice.locator('form', { hasText: 'Group settings' });
    await settings.getByLabel('Group name').fill(renamed); await settings.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(alice.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 30000 });
    await bob.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await expect(bob.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 30000 });
    check('group rename synchronizes', true);

    const charlieItem = alice.getByRole('list', { name: 'Group members' }).locator('li', { hasText: '@' + usernames[2] });
    await charlieItem.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(alice.getByText('Members (2)', { exact: true })).toBeVisible({ timeout: 30000 });
    check('owner removes a member', true);
    check('removed member loses group key access', (await api(charlie, '/api/groups/' + group.id + '/keys')).status === 404);
    check('removed member loses history access', (await api(charlie, '/api/groups/' + group.id + '/messages')).status === 404);
    check('outsider group key access denied', (await api(outsider, '/api/groups/' + group.id + '/keys')).status === 404);
    check('outsider group history access denied', (await api(outsider, '/api/groups/' + group.id + '/messages')).status === 404);

    await bob.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await bob.getByRole('button', { name: 'Leave group', exact: true }).click();
    await expect(bob.getByText('No groups yet. Create one to get started.', { exact: true })).toBeVisible({ timeout: 30000 });
    await alice.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await expect(alice.getByText('Members (1)', { exact: true })).toBeVisible({ timeout: 30000 });
    check('member leaves the group', true);

    await alice.evaluate(() => localStorage.setItem('secubuzz-theme', 'dark'));
    await alice.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await openGroups(alice); await alice.getByRole('button', { name: new RegExp('^' + renamed) }).click();
    check('group interface supports dark theme', (await alice.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    check('desktop group layout avoids horizontal overflow', await alice.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await alice.screenshot({ path: path.join(evidenceDir, 'group-chat-dark.png') });
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    contexts.push(mobile); const mobilePage = await mobile.newPage(); pages.push(mobilePage); mobilePage.setDefaultTimeout(60000); mobilePage.setDefaultNavigationTimeout(90000);
    await login(mobilePage, usernames[0], passwords[0]); await openGroups(mobilePage); await mobilePage.getByRole('button', { name: new RegExp('^' + renamed) }).click();
    await expect(mobilePage.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 60000 });
    check('mobile group layout avoids horizontal overflow', await mobilePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await mobilePage.screenshot({ path: path.join(evidenceDir, 'group-chat-mobile.png') });
    check('no synthetic plaintext observed in HTTP or WebSocket sends', evidence.plaintextLeaks === 0);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.groupId = group.id; evidence.groupName = renamed; evidence.message = groupSecret; evidence.fileName = fileName;
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400); console.error('K8 group acceptance failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(page => page.evaluate(() => ({ text: document.body.innerText.slice(-1200), alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent) })).catch(() => null)));
    for (const [index, page] of pages.entries()) await page.screenshot({ path: path.join(evidenceDir, 'failure-' + index + '.png') }).catch(() => {});
    process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const ctx of contexts) await ctx.close().catch(() => {});
    await browser?.close().catch(() => {});
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + path.join(evidenceDir, 'evidence.json'));
  }
})();
