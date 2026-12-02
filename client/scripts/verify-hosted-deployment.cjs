/*
 * Hosted SecuBuzz smoke test.
 *
 * Requires pre-provisioned accounts (restricted judge demo) and a deployed HTTPS origin.
 * Environment:
 *   SECUBUZZ_BASE_URL=https://your-app.up.railway.app
 *   SECUBUZZ_ACCOUNT_A_USERNAME=...  SECUBUZZ_ACCOUNT_A_PASSWORD=...
 *   SECUBUZZ_ACCOUNT_B_USERNAME=...  SECUBUZZ_ACCOUNT_B_PASSWORD=...
 *   SECUBUZZ_BROWSER_PATH=(optional Chrome/Chromium path)
 *
 * Tests: health, secure session cookies, login, friendship, direct E2EE message,
 * reload persistence, encrypted attachment upload/download exact-byte integrity.
 * Never prints credentials, cookies, tokens, message plaintext, or file plaintext.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { chromium, expect } = require('@playwright/test');

const base = (process.env.SECUBUZZ_BASE_URL || '').replace(/\/+$/, '');
const accountA = { username: process.env.SECUBUZZ_ACCOUNT_A_USERNAME || '', password: process.env.SECUBUZZ_ACCOUNT_A_PASSWORD || '' };
const accountB = { username: process.env.SECUBUZZ_ACCOUNT_B_USERNAME || '', password: process.env.SECUBUZZ_ACCOUNT_B_PASSWORD || '' };
const suffix = randomUUID().slice(0, 8);
const secretText = 'hosted-smoke-' + suffix;
const fileBytes = Buffer.from('%PDF-1.7\nhosted-smoke-' + suffix + '\n');
const fileName = 'hosted-smoke-' + suffix + '.pdf';
const evidence = { startedAt: new Date().toISOString(), base, checks: [], runtimeErrors: 0, plaintextLeaks: 0 };
const artifactDir = path.join(__dirname, '..', 'tmp', 'hosted-smoke-' + suffix);
let exitCode = 0;

function check(name, condition) {
  evidence.checks.push({ name, passed: Boolean(condition) });
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}`);
  if (!condition) throw new Error('Check failed: ' + name);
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
async function login(page, account) {
  await page.goto(base + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByLabel('Username or email').fill(account.username);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your conversations', exact: true })).toBeVisible({ timeout: 90000 });
}
async function enroll(page) {
  const ready = page.getByText('Secure device ready', { exact: true });
  if (await ready.count()) return;
  const button = page.getByRole('button', { name: /^Enroll this browser/ });
  await expect(button).toBeVisible({ timeout: 45000 });
  page.once('dialog', dialog => dialog.accept());
  await button.click();
  await expect(ready).toBeVisible({ timeout: 60000 });
}
async function select(page, displayName) {
  if (!(await page.getByRole('navigation', { name: 'Direct conversations' }).isVisible().catch(() => false))) {
    await page.getByRole('button', { name: 'Back to conversations', exact: true }).click().catch(() => {});
  }
  await page.getByRole('button', { name: 'Refresh conversations', exact: true }).click();
  await page.getByRole('navigation', { name: 'Direct conversations' }).getByRole('button', { name: new RegExp('^' + displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ',') }).click();
  await expect(page.getByText('Secure message ready', { exact: true })).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole('textbox', { name: /^Message to / })).toBeEnabled({ timeout: 30000 });
}
async function send(page, text) {
  const input = page.getByRole('textbox', { name: /^Message to / });
  await input.fill(text);
  const sendButton = page.getByRole('button', { name: 'Send', exact: true });
  await expect(sendButton).toBeEnabled();
  await sendButton.click();
  await expect(page.getByRole('log').getByText(text, { exact: true })).toBeVisible({ timeout: 30000 });
}
function monitor(page) {
  page.on('pageerror', () => { evidence.runtimeErrors += 1; });
  page.on('request', request => { const body = request.postData() || ''; if (body.includes(secretText) || body.includes(fileBytes.toString('utf8'))) evidence.plaintextLeaks += 1; });
}
(async () => {
  if (!base) throw new Error('SECUBUZZ_BASE_URL is required.');
  if (!/^https:\/\//i.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(base)) throw new Error('Hosted smoke requires HTTPS (localhost HTTP is allowed for local verification).');
  if (!accountA.username || !accountA.password || !accountB.username || !accountB.password) throw new Error('Two account username/password pairs are required.');
  fs.mkdirSync(artifactDir, { recursive: true });
  const health = await fetch(base + '/healthz', { signal: AbortSignal.timeout(15000) });
  check('health endpoint returns 200', health.status === 200);
  check('health endpoint returns status ok', (await health.json()).status === 'ok');

  const browser = await chromium.launch({
    ...(process.env.SECUBUZZ_BROWSER_PATH || process.env.CHROME_PATH ? { executablePath: process.env.SECUBUZZ_BROWSER_PATH || process.env.CHROME_PATH } : {}),
    headless: true,
  });
  const contexts = [];
  try {
    const ctxA = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const ctxB = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    contexts.push(ctxA, ctxB);
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    for (const page of [a, b]) { page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000); monitor(page); }

    await login(a, accountA);
    await login(b, accountB);
    const cookies = await ctxA.cookies(base);
    const session = cookies.find(cookie => cookie.name.endsWith('secubuzz_session'));
    check('authenticated session cookie present', Boolean(session));
    check('session cookie is HttpOnly', Boolean(session && session.httpOnly));
    check('session cookie is SameSite=Lax', Boolean(session && session.sameSite === 'Lax'));
    if (/^https:/i.test(base)) {
      check('production session cookie is Secure', Boolean(session && session.secure));
      check('production session cookie uses __Host- prefix', Boolean(session && session.name.startsWith('__Host-')));
    }

    await enroll(a); await enroll(b);
    check('E2EE device enrollment ready for both accounts', true);

    const meA = await api(a, '/api/auth/me');
    const meB = await api(b, '/api/auth/me');
    check('session A resolves', meA.status === 200 && meA.body.user.username === accountA.username);
    check('session B resolves', meB.status === 200 && meB.body.user.username === accountB.username);
    const idA = meA.body.user.id, idB = meB.body.user.id;

    const request = await api(a, '/api/friends/requests', 'POST', { userId: idB });
    if (request.status === 201 && request.body && request.body.request && request.body.request.id) {
      await api(b, '/api/friends/requests/' + request.body.request.id + '/accept', 'POST');
    }
    check('friend relationship available', request.status === 200 || request.status === 201 || request.status === 409);
    const dm = await api(a, '/api/conversations/dm', 'POST', { recipientId: idB });
    check('direct conversation available', dm.status === 200 || dm.status === 201);

    await a.reload({ waitUntil: 'domcontentloaded' });
    await b.reload({ waitUntil: 'domcontentloaded' });
    await select(a, meB.body.user.displayName);
    await select(b, meA.body.user.displayName);
    await send(a, secretText);
    await expect(b.getByRole('log').getByText(secretText, { exact: true })).toBeVisible({ timeout: 30000 });
    check('direct E2EE message delivered and decrypted', true);

    await b.reload({ waitUntil: 'domcontentloaded' });
    await select(b, meA.body.user.displayName);
    await expect(b.getByRole('log').getByText(secretText, { exact: true })).toBeVisible({ timeout: 30000 });
    check('direct E2EE message persists after reload', true);

    await a.getByLabel('Select attachments').setInputFiles({ name: fileName, mimeType: 'application/pdf', buffer: fileBytes });
    await expect(a.getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    await a.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(a.getByRole('log').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    await expect(b.getByRole('log').getByText(fileName, { exact: true })).toBeVisible({ timeout: 60000 });
    const downloadPromise = b.waitForEvent('download', { timeout: 60000 });
    await b.getByLabel('Download ' + fileName).first().click();
    const downloaded = fs.readFileSync(await (await downloadPromise).path());
    const expectedHash = createHash('sha256').update(fileBytes).digest('hex');
    const actualHash = createHash('sha256').update(downloaded).digest('hex');
    check('encrypted attachment downloads exact bytes', expectedHash === actualHash);

    check('no plaintext message or file leak observed in requests', evidence.plaintextLeaks === 0);
    check('no browser runtime errors', evidence.runtimeErrors === 0);
  } catch (error) {
    exitCode = 1;
    evidence.failure = String(error && error.message || error);
    console.error('HOSTED SMOKE FAILED: ' + evidence.failure);
  } finally {
    evidence.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(artifactDir, 'evidence.json'), JSON.stringify(evidence, null, 2));
    for (const context of contexts) await context.close().catch(() => {});
    await browser.close().catch(() => {});
    console.log('Evidence: ' + path.join(artifactDir, 'evidence.json'));
  }
  process.exitCode = exitCode;
})().catch(error => { console.error('HOSTED SMOKE FAILED: ' + String(error && error.message || error)); process.exitCode = 1; });
