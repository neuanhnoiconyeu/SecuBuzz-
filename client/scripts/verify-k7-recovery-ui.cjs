'use strict';
/* K7 recovery UI acceptance on authoritative public pages (no account writes). */
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const origin = 'http://localhost:3001';
const suffix = randomBytes(4).toString('hex');
const evidenceDir = path.resolve(__dirname, '../../tmp/k7/evidence/recovery-ui-' + suffix);
const evidence = { checks: [], errors: 0, passed: false };
const check = (name, value = true) => { evidence.checks.push({ name, passed: Boolean(value) }); console.log((value ? 'PASS ' : 'FAIL ') + name); if (!value) throw new Error(name); };
async function noOverflow(page) { return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); }
(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
    await context.addInitScript(() => { try { if (location.hostname === 'localhost' && !localStorage.getItem('secubuzz-theme')) localStorage.setItem('secubuzz-theme', 'light'); } catch {} });
    const page = await context.newPage(); page.setDefaultTimeout(60000); page.on('pageerror', () => { evidence.errors += 1; });
    check('login page 200', (await page.goto(origin + '/login', { waitUntil: 'domcontentloaded', timeout: 90000 })).status() === 200);
    const forgotLink = page.getByRole('link', { name: 'Forgot password?', exact: true });
    await expect(forgotLink).toBeVisible();
    await forgotLink.click(); await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByRole('heading', { name: 'Forgot your password?', exact: true })).toBeVisible();
    await expect(page.getByLabel('Email')).toBeVisible();
    check('login navigation reaches forgot-password page', true);
    await page.evaluate(() => document.body.focus());
    let focused = false;
    for (let i = 0; i < 60; i++) { await page.keyboard.press('Tab'); focused = await page.evaluate(() => document.activeElement?.id === 'forgot-email'); if (focused) break; }
    check('forgot-password email is keyboard reachable', focused);
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    await expect(page.getByText('Enter your email.', { exact: true })).toBeVisible();
    check('empty email validation shown', true);
    await page.getByLabel('Email').fill('not-an-email');
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    await expect(page.getByText('Enter a valid email address.', { exact: true })).toBeVisible();
    check('invalid email validation shown without submitting', true);
    await page.screenshot({ path: path.join(evidenceDir, 'forgot-light.png') });
    check('light theme active', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light');
    await page.evaluate(() => localStorage.setItem('secubuzz-theme', 'dark'));
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await expect(page.getByRole('heading', { name: 'Forgot your password?', exact: true })).toBeVisible();
    check('dark theme applies to recovery page', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    await page.screenshot({ path: path.join(evidenceDir, 'forgot-dark.png') });

    await page.goto(origin + '/reset-password', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await expect(page.getByText(/This reset link is invalid or has expired/)).toBeVisible();
    check('missing reset token shows invalid/expired state', true);
    await page.goto(origin + '/reset-password?token=' + 'B'.repeat(43), { waitUntil: 'domcontentloaded', timeout: 90000 });
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Confirm new password', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show new password', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show confirm new password', exact: true })).toBeVisible();
    check('reset form exposes labelled fields and password visibility controls', true);
    await page.getByLabel('New password', { exact: true }).fill('abcdefgh');
    await page.getByLabel('Confirm new password', { exact: true }).fill('abcdefgi');
    await page.getByRole('button', { name: 'Reset password', exact: true }).click();
    await expect(page.getByText('Passwords do not match.', { exact: true })).toBeVisible();
    check('reset mismatch validation shown before submission', true);
    await page.screenshot({ path: path.join(evidenceDir, 'reset-dark.png') });
    check('desktop recovery pages avoid horizontal overflow', await noOverflow(page));

    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'light' });
    const mobilePage = await mobile.newPage(); mobilePage.setDefaultTimeout(60000); mobilePage.on('pageerror', () => { evidence.errors += 1; });
    await mobilePage.goto(origin + '/forgot-password', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await expect(mobilePage.getByLabel('Email')).toBeVisible();
    check('mobile forgot-password layout has no horizontal overflow', await noOverflow(mobilePage));
    await mobilePage.screenshot({ path: path.join(evidenceDir, 'forgot-mobile.png') });
    await mobilePage.goto(origin + '/reset-password?token=' + 'C'.repeat(43), { waitUntil: 'domcontentloaded', timeout: 90000 });
    await expect(mobilePage.getByLabel('New password', { exact: true })).toBeVisible();
    check('mobile reset layout has no horizontal overflow', await noOverflow(mobilePage));
    await mobilePage.screenshot({ path: path.join(evidenceDir, 'reset-mobile.png') });
    check('no browser runtime exceptions', evidence.errors === 0);
    evidence.passed = true;
    await mobile.close(); await context.close();
  } catch (error) {
    evidence.failure = String(error && error.message || error).slice(0, 400); console.error('Recovery UI acceptance failed: ' + evidence.failure); process.exitCode = 1;
  } finally {
    await browser?.close().catch(() => {});
    fs.writeFileSync(path.join(evidenceDir, 'evidence.json'), JSON.stringify(evidence, null, 2)); console.log('Evidence: ' + path.join(evidenceDir, 'evidence.json'));
  }
})();
