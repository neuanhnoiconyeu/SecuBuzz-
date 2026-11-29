'use strict';
/* K8 authoritative group messaging smoke on the real local runtime. Synthetic accounts only. */
const { chromium, expect } = require('@playwright/test');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const origin = 'http://localhost:3001';
const suffix = Math.random().toString(16).slice(2, 10);
const workspace = path.resolve(__dirname, '../..');
const evidenceDir = path.resolve(workspace, 'tmp/k8/evidence/group-smoke-' + suffix);
const evidence = { checks: [], errors: 0, leaks: 0, passed: false };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (name, value = true) => { evidence.checks.push({ name, passed: Boolean(value) }); console.log((value ? 'PASS ' : 'FAIL ') + name); if (!value) throw new Error(name); };
async function api(page, route, method = 'GET', body) {
  return page.evaluate(async ({ route, method, body }) => {
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') { const csrf = await (await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' })).json(); headers['X-CSRF-Token'] = csrf.csrfToken; }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(route, { method, headers, credentials: 'same-origin', cache: 'no-store', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const t = await r.text(); let b = null; try { b = t ? JSON.parse(t) : null; } catch {}
    return { status: r.status, body: b };
  }, { route, method, body });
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
async function freeSlot(page) {
  const list = await api(page, '/api/keys/devices');
  const device = (list.body?.items || []).find(item => item.status === 'active');
  if (device) await api(page, '/api/keys/devices/' + device.deviceId + '/revoke', 'POST');
  return Boolean(device);
}
async function openGroups(page) { await page.getByRole('button', { name: 'Groups', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Groups' })).toBeVisible(); }
async function invite(page, groupName, username, displayName) {
  const input = page.getByLabel('Find a user'), search = page.getByRole('button', { name: 'Search', exact: true });
  await input.fill(username); await expect(search).toBeEnabled({ timeout: 30000 }); await search.click();
  const results = page.getByRole('list', { name: 'User search results' });
  await expect(results.getByText('@' + username, { exact: true })).toBeVisible({ timeout: 30000 });
  await results.locator('li', { hasText: '@' + username }).getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Pending invitations' }).locator('li', { hasText: displayName })).toBeVisible({ timeout: 60000 });
}
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = [];
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    const accounts = [
      { username: 'k4alice_8a88b10b', password: 'K4v20!Synthetic-8a88b10b!Aa1' },
      { username: 'k4charlie_ea19a3fa', password: 'K4v20!Synthetic-ea19a3fa!Aa1' },
      { username: 'k4bob_ea19a3fa', password: 'K4v20!Synthetic-ea19a3fa!Aa1' },
    ];
    for (let index = 0; index < 2; index++) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); contexts.push(ctx);
      const page = await ctx.newPage(); pages.push(page); page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000);
      page.on('pageerror', () => { evidence.errors += 1; });
      await login(page, accounts[index].username, accounts[index].password);
      await freeSlot(page); await enroll(page);
    }
    const outsiderCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); contexts.push(outsiderCtx);
    const outsider = await outsiderCtx.newPage(); pages.push(outsider); outsider.setDefaultTimeout(60000);
    await login(outsider, accounts[2].username, accounts[2].password);
    const [alice, charlie] = pages;
    const feature = await api(alice, '/api/groups/feature-status');
    check('authoritative group messaging feature on', feature.status === 200 && feature.body?.groupMessaging === true);
    const groupName = 'K8 Smoke ' + suffix, secret = 'authoritative group secret ' + suffix, fileSecret = 'authoritative group file ' + suffix, fileName = 'k8-' + suffix + '.txt';
    const bytes = Buffer.from(fileSecret + '\n');
    await openGroups(alice);
    await alice.getByRole('button', { name: 'New group', exact: true }).click();
    const dialog = alice.getByRole('dialog'); await dialog.getByLabel('Group name').fill(groupName); await dialog.getByRole('button', { name: 'Create group', exact: true }).click();
    await expect(alice.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 30000 });
    check('authoritative group created', true);
    await invite(alice, groupName, accounts[1].username, 'K4Charlie');
    await openGroups(charlie);
    await expect(charlie.getByRole('list', { name: 'Your group invitations' }).locator('li', { hasText: groupName })).toBeVisible({ timeout: 30000 });
    await charlie.getByRole('list', { name: 'Your group invitations' }).locator('li', { hasText: groupName }).getByRole('button', { name: 'Accept', exact: true }).click();
    await charlie.getByRole('button', { name: new RegExp('^' + groupName) }).click();
    await expect(charlie.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 30000 });
    await alice.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await charlie.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await expect(alice.getByText('Members (2)', { exact: true })).toBeVisible({ timeout: 30000 });
    check('member accepted and member count visible', true);
    await expect(alice.getByText('No messages yet. Sending the first message establishes a group key epoch.', { exact: true })).toBeVisible({ timeout: 45000 });
    await expect(charlie.getByText('No messages yet. Sending the first message establishes a group key epoch.', { exact: true })).toBeVisible({ timeout: 45000 });
    await alice.getByLabel('Group message').fill(secret); await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    for (const page of [alice, charlie]) await expect(page.locator('article').getByText(secret, { exact: true })).toBeVisible({ timeout: 60000 });
    check('authoritative group message sent and decrypted by both members', true);
    await alice.getByLabel('Group attachments').setInputFiles({ name: fileName, mimeType: 'text/plain', buffer: bytes });
    await expect(alice.getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    await expect(charlie.locator('article').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    const download = charlie.waitForEvent('download', { timeout: 60000 }); await charlie.getByLabel('Download ' + fileName).first().click();
    const got = fs.readFileSync(await (await download).path());
    check('authoritative group attachment exact bytes', createHash('sha256').update(got).digest('hex') === createHash('sha256').update(bytes).digest('hex'));
    const group = (await api(alice, '/api/groups?limit=50')).body.items.find(item => item.name === groupName);
    check('group identity available', Boolean(group));
    check('outsider group key denied', (await api(outsider, '/api/groups/' + group.id + '/keys')).status === 404);
    check('outsider group history denied', (await api(outsider, '/api/groups/' + group.id + '/messages')).status === 404);
    const renamed = groupName + ' Renamed';
    const settings = alice.locator('form', { hasText: 'Group settings' });
    await settings.getByLabel('Group name').fill(renamed); await settings.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(alice.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 30000 });
    check('authoritative group renamed', true);
    await alice.screenshot({ path: path.join(evidenceDir, 'group-smoke.png') });
    spawnSync('docker', ['compose', '-p', 'secubuzz-', '-f', 'compose.yaml', '-f', 'compose.calls.yaml', '-f', 'compose.group-messaging.yaml', 'restart', 'backend'], { cwd: workspace, windowsHide: true });
    for (let i = 0; i < 120; i++) { const status = spawnSync('docker', ['inspect', 'secubuzz--backend-1', '--format', '{{.State.Health.Status}}'], { cwd: workspace, encoding: 'utf8', windowsHide: true }).stdout?.trim(); if (status === 'healthy') break; await sleep(1000); }
    spawnSync('docker', ['compose', '-p', 'secubuzz-', '-f', 'compose.yaml', '-f', 'compose.calls.yaml', '-f', 'compose.group-messaging.yaml', 'up', '-d', '--no-build', '--wait', '--wait-timeout', '300'], { cwd: workspace, windowsHide: true });
    await alice.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await openGroups(alice); await alice.getByRole('button', { name: new RegExp('^' + renamed) }).click();
    await expect(alice.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 60000 });
    await expect(alice.locator('article').getByText(secret, { exact: true })).toBeVisible({ timeout: 60000 });
    await expect(alice.locator('article').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    check('authoritative group history and attachment persist across backend restart', true);
    await charlie.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await openGroups(charlie); await charlie.getByRole('button', { name: new RegExp('^' + renamed) }).click();
    await expect(charlie.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 60000 });
    await charlie.getByRole('button', { name: 'Leave group', exact: true }).click();
    await expect(charlie.getByRole('heading', { name: renamed })).toHaveCount(0, { timeout: 30000 });
    await alice.getByRole('button', { name: 'Refresh groups', exact: true }).click();
    await expect(alice.getByText('Members (1)', { exact: true })).toBeVisible({ timeout: 30000 });
    check('member leaves authoritative group', true);
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400); console.error('K8 group smoke failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(page => page.evaluate(() => ({ text: document.body.innerText.slice(-1200), alerts: [...document.querySelectorAll('[role="alert"]')].map(n => n.textContent) })).catch(() => null)));
    for (const [i, page] of pages.entries()) await page.screenshot({ path: path.join(evidenceDir, 'failure-' + i + '.png') }).catch(() => {});
    process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const ctx of contexts) await ctx.close().catch(() => {});
    await browser?.close().catch(() => {});
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + path.join(evidenceDir, 'evidence.json'));
  }
})();
