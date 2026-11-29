'use strict';
/* K8 isolated three-participant Group Messaging acceptance. Fresh disposable data. */
const { chromium, expect } = require('@playwright/test');
const { randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '../..'); const client = path.join(root, 'client');
const suffix = randomBytes(4).toString('hex');
const scratch = path.resolve(root, '.cache/k8-group-three-' + suffix);
const evidenceDir = path.resolve(root, 'tmp/k8/evidence/group-three-' + suffix);
const evidence = { checks: [], errors: 0, leaks: 0, passed: false };
const children = []; const sleep = ms => new Promise(r => setTimeout(r, ms));
const check = (name, value = true) => { evidence.checks.push({ name, passed: Boolean(value) }); console.log((value ? 'PASS ' : 'FAIL ') + name); if (!value) throw new Error(name); };
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p; }
async function healthy(url) { for (let i = 0; i < 180; i++) { try { if ((await fetch(url, { signal: AbortSignal.timeout(2000) })).ok) return; } catch {} await sleep(500); } throw new Error('startup failed'); }
async function api(page, route, method = 'GET', body) {
  return page.evaluate(async ({ route, method, body }) => {
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') { const c = await (await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' })).json(); headers['X-CSRF-Token'] = c.csrfToken; }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(route, { method, headers, credentials: 'same-origin', cache: 'no-store', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const t = await r.text(); let b = null; try { b = t ? JSON.parse(t) : null; } catch {}
    return { status: r.status, body: b };
  }, { route, method, body });
}
async function login(page, origin, username, password) { await page.goto(origin + '/login'); await page.getByLabel('Username or email').fill(username); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: 'Sign In', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 60000 }); }
async function enroll(page) { const button = page.getByRole('button', { name: /^Enroll this browser/ }); await expect(button).toBeVisible({ timeout: 30000 }); page.once('dialog', d => d.accept()); await button.click(); await expect(page.getByText('Secure device ready', { exact: true })).toBeVisible({ timeout: 60000 }); }
async function openGroups(page) { await page.getByRole('button', { name: 'Groups', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Groups' })).toBeVisible({ timeout: 30000 }); }
async function invite(page, groupName, username, displayName) {
  const input = page.getByLabel('Find a user'), search = page.getByRole('button', { name: 'Search', exact: true });
  await input.fill(username); await expect(search).toBeEnabled({ timeout: 30000 }); await search.click();
  const results = page.getByRole('list', { name: 'User search results' }); await expect(results.getByText('@' + username, { exact: true })).toBeVisible({ timeout: 30000 });
  await results.locator('li', { hasText: '@' + username }).getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Pending invitations' }).locator('li', { hasText: displayName })).toBeVisible({ timeout: 60000 });
}
(async () => {
  fs.mkdirSync(scratch, { recursive: true }); fs.mkdirSync(evidenceDir, { recursive: true });
  let browser; const contexts = [], pages = []; let origin;
  try {
    const backendPort = await freePort(), frontendPort = await freePort(); origin = `http://localhost:${frontendPort}`;
    const start = (name, args, cwd, env) => { const out = fs.createWriteStream(path.join(scratch, name + '.log')); const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); children.push(child); child.stdout.pipe(out); child.stderr.pipe(out); child.on('error', () => {}); };
    start('backend', ['src/data/main.ts'], path.join(root, 'server'), { NODE_ENV: 'test', DATA_ROOT: path.join(root, 'DATA'), DB_PATH: path.join(scratch, 'isolated.sqlite'), E2EE_ATTACHMENT_STORAGE_DIR: path.join(scratch, 'attachments'), HOST: '127.0.0.1', PORT: String(backendPort), AUTH_ALLOWED_ORIGINS: origin, AUTH_ALLOW_HTTP_LOCAL: 'true', GROUPS_API_ENABLED: 'true', GROUP_MESSAGING_ENABLED: 'true', GROUP_MAX_MEMBERS: '50', GROUP_MAX_PENDING_INVITATIONS_PER_GROUP: '20', GROUP_MAX_PENDING_INVITATIONS_PER_GROUP: '20', GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE: '10' });
    await healthy(`http://127.0.0.1:${backendPort}/healthz`);
    start('frontend', [require.resolve('next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', String(frontendPort)], client, { NODE_ENV: 'development', AUTH_BACKEND_URL: `http://127.0.0.1:${backendPort}`, NEXT_PUBLIC_AUTH_MODE: 'api', NEXT_PUBLIC_AUTH_API_READY: 'true', NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth', CLIENT_TEST_DIST_DIR: '.next-e2ee-k8three-' + suffix });
    await healthy(origin + '/login');
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    const password = randomBytes(24).toString('base64url'); const names = ['Three Alice', 'Three Bob', 'Three Charlie']; const usernames = names.map((n, i) => 'three' + i + '-' + suffix);
    const secrets = ['three-secret-' + suffix, 'three-bob-' + suffix, 'three-charlie-' + suffix, 'three-file-' + suffix];
    for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); contexts.push(ctx); const page = await ctx.newPage(); pages.push(page);
      page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000); page.on('pageerror', () => { evidence.errors += 1; });
      page.on('request', r => { const b = r.postData() || ''; if (secrets.some(s => b.includes(s))) evidence.leaks += 1; });
      page.on('websocket', s => s.on('framesent', ({ payload }) => { if (secrets.some(x => String(payload).includes(x))) evidence.leaks += 1; }));
      await page.goto(origin + '/login'); const reg = await api(page, '/api/auth/register', 'POST', { username: usernames[i], email: usernames[i] + '@example.test', displayName: names[i], password }); check('registration ' + i, reg.status === 201);
      await login(page, origin, usernames[i], password); await enroll(page);
    }
    const [alice, bob, charlie] = pages; const groupName = 'Three Group ' + suffix; const secret = secrets[0];
    await openGroups(alice); await alice.getByRole('button', { name: 'New group', exact: true }).click();
    const dialog = alice.getByRole('dialog'); await dialog.getByLabel('Group name').fill(groupName); await dialog.getByRole('button', { name: 'Create group', exact: true }).click(); await expect(alice.getByRole('heading', { name: groupName })).toBeVisible();
    await invite(alice, groupName, usernames[1], names[1]); await invite(alice, groupName, usernames[2], names[2]);
    for (const [index, page] of [[1, bob], [2, charlie]]) { await openGroups(page); await expect(page.getByRole('list', { name: 'Your group invitations' }).locator('li', { hasText: groupName })).toBeVisible({ timeout: 30000 }); await page.getByRole('list', { name: 'Your group invitations' }).locator('li', { hasText: groupName }).getByRole('button', { name: 'Accept', exact: true }).click(); await page.getByRole('button', { name: new RegExp('^' + groupName) }).click(); await expect(page.getByRole('heading', { name: groupName })).toBeVisible({ timeout: 30000 }); check('member accept ' + index, true); }
    for (const page of pages) { await page.getByRole('button', { name: 'Refresh groups', exact: true }).click(); await expect(page.getByText('Members (3)', { exact: true })).toBeVisible({ timeout: 30000 }); }
    for (const page of pages) { await expect(page.getByLabel('Group message')).toBeVisible({ timeout: 30000 }); await expect(page.getByText('No messages yet. Sending the first message establishes a group key epoch.', { exact: true })).toBeVisible({ timeout: 45000 }); }
    await alice.getByLabel('Group message').fill(secret); await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    for (const page of pages) await expect(page.locator('article').getByText(secret, { exact: true })).toBeVisible({ timeout: 60000 });
    check('three participants decrypt the first group message', true);
    await bob.getByLabel('Group message').fill(secrets[1]); await bob.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    for (const page of pages) await expect(page.locator('article').getByText(secrets[1], { exact: true })).toBeVisible({ timeout: 60000 });
    await charlie.getByLabel('Group message').fill(secrets[2]); await charlie.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    for (const page of pages) await expect(page.locator('article').getByText(secrets[2], { exact: true })).toBeVisible({ timeout: 60000 });
    check('all three members can send and receive', true);
    const fileName = 'three-' + suffix + '.txt', bytes = Buffer.from(secrets[3] + '\n');
    await alice.getByLabel('Group attachments').setInputFiles({ name: fileName, mimeType: 'text/plain', buffer: bytes }); await expect(alice.getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 }); await alice.getByRole('button', { name: 'Send encrypted', exact: true }).click();
    await expect(bob.locator('article').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    const dl = bob.waitForEvent('download', { timeout: 60000 }); await bob.getByLabel('Download ' + fileName).first().click(); const got = fs.readFileSync(await (await dl).path());
    check('group attachment exact bytes', createHash('sha256').update(got).digest('hex') === createHash('sha256').update(bytes).digest('hex'));
    const group = (await api(alice, '/api/groups?limit=50')).body.items.find(g => g.name === groupName); check('group identity', Boolean(group));
    await alice.evaluate(() => localStorage.setItem('secubuzz-theme', 'dark'));
    await alice.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await openGroups(alice); await alice.getByRole('button', { name: new RegExp('^' + groupName) }).click();
    check('group UI supports dark theme', (await alice.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    check('group desktop layout avoids horizontal overflow', await alice.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await alice.screenshot({ path: path.join(evidenceDir, 'three-group-dark.png') });
    await alice.setViewportSize({ width: 390, height: 844 });
    check('group mobile layout avoids horizontal overflow', await alice.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await alice.screenshot({ path: path.join(evidenceDir, 'three-group-mobile.png') });
    await alice.setViewportSize({ width: 1440, height: 1000 });
    const renamed = groupName + ' Renamed'; const settings = alice.locator('form', { hasText: 'Group settings' }); await settings.getByLabel('Group name').fill(renamed); await settings.getByRole('button', { name: 'Save changes', exact: true }).click(); await expect(alice.getByRole('heading', { name: renamed })).toBeVisible();
    const charlieItem = alice.getByRole('list', { name: 'Group members' }).locator('li', { hasText: '@' + usernames[2] }); await charlieItem.getByRole('button', { name: 'Remove', exact: true }).click(); await expect(alice.getByText('Members (2)', { exact: true })).toBeVisible({ timeout: 30000 });
    check('owner removes third member', true);
    check('removed member key/history denied', (await api(charlie, '/api/groups/' + group.id + '/keys')).status === 404 && (await api(charlie, '/api/groups/' + group.id + '/messages')).status === 404);
    await bob.getByRole('button', { name: 'Refresh groups', exact: true }).click(); await bob.getByRole('button', { name: 'Leave group', exact: true }).click(); await alice.getByRole('button', { name: 'Refresh groups', exact: true }).click(); await expect(alice.getByText('Members (1)', { exact: true })).toBeVisible({ timeout: 30000 });
    check('member leave and owner removal', true);
    check('no plaintext leaks', evidence.leaks === 0); check('no runtime errors', evidence.errors === 0);
    await alice.screenshot({ path: path.join(evidenceDir, 'three-group.png') }); evidence.passed = true;
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400); console.error('Three-member group acceptance failed: ' + evidence.failure);
    evidence.diagnostics = await Promise.all(pages.map(p => p.evaluate(() => ({ text: document.body.innerText.slice(-1000), alerts: [...document.querySelectorAll('[role="alert"]')].map(n => n.textContent) })).catch(() => null)));
    process.exitCode = 1;
  } finally {
    for (const page of pages) await api(page, '/api/auth/logout', 'POST').catch(() => {});
    for (const ctx of contexts) await ctx.close().catch(() => {});
    await browser?.close().catch(() => {});
    for (const child of children.reverse()) { if (child.exitCode !== null) continue; if (process.platform === 'win32') await new Promise(resolve => { const p = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); p.once('exit', resolve); p.once('error', resolve); }); else child.kill('SIGTERM'); }
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + path.join(evidenceDir, 'evidence.json'));
  }
})();
