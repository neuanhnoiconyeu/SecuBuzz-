'use strict';

const { createHash } = require('node:crypto');

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

/**
 * Password recovery email delivery. One production-capable adapter (Resend HTTP API) plus a disabled
 * default. Credentials stay in the server environment and are never returned, logged or sent to the
 * browser. A delivery failure is swallowed after a fixed warning; callers always return a generic
 * response, and the raw token never reaches a log line.
 */
function createPasswordResetMailer(config, env = process.env) {
    const provider = env.PASSWORD_RESET_EMAIL_PROVIDER === 'resend' ? 'resend' : 'disabled';
    const apiKey = typeof env.RESEND_API_KEY === 'string' ? env.RESEND_API_KEY.trim() : '';
    const from = typeof env.PASSWORD_RESET_EMAIL_FROM === 'string' ? env.PASSWORD_RESET_EMAIL_FROM.trim() : '';
    const configured = provider === 'resend' && apiKey.length >= 8 && /^[^\r\n]{3,320}$/.test(from);
    const timeoutMs = 8000;

    function message(resetUrl, expiresMinutes) {
        const safeUrl = resetUrl.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const text = [
            'SecuBuzz password reset',
            '',
            'We received a request to reset the password for your SecuBuzz account.',
            `Reset your password: ${resetUrl}`,
            '',
            `This link expires in ${expiresMinutes} minutes and can be used once.`,
            'If you did not request a password reset, ignore this email; your password stays unchanged.',
        ].join('\n');
        const html = `<p>We received a request to reset the password for your SecuBuzz account.</p>
<p><a href="${safeUrl}">Reset your password</a></p>
<p>This link expires in ${expiresMinutes} minutes and can be used once.</p>
<p>If you did not request a password reset, ignore this email; your password stays unchanged.</p>`;
        return { subject: 'Reset your SecuBuzz password', text, html };
    }

    return Object.freeze({
        configured,
        provider,
        /** Best-effort; never throws and never returns token material. */
        async send({ to, resetUrl, expiresMinutes }) {
            if (!configured || typeof to !== 'string' || typeof resetUrl !== 'string') return { delivered: false };
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                const body = message(resetUrl, expiresMinutes);
                const response = await fetch(RESEND_ENDPOINT, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ from, to: [to], subject: body.subject, text: body.text, html: body.html }),
                    signal: controller.signal,
                    redirect: 'error',
                });
                // Do not read or log the provider body: it can echo the recipient or metadata.
                return { delivered: response.ok };
            } catch {
                return { delivered: false };
            } finally { clearTimeout(timer); }
        },
    });
}

/** Test/local adapter: records deliveries in memory. Never flush to real email. */
function createCapturePasswordResetMailer() {
    const deliveries = [];
    return Object.freeze({
        configured: true,
        provider: 'capture',
        deliveries,
        async send(input) { deliveries.push({ ...input }); return { delivered: true }; },
    });
}

module.exports = { createPasswordResetMailer, createCapturePasswordResetMailer };
