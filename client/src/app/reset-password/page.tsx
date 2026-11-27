'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui';
import { AuthShell } from '@/components/auth/AuthShell';
import { PasswordField } from '@/components/auth/PasswordField';
import { AUTH_PASSWORD_MAX_BYTES, AUTH_PASSWORD_MIN_CODE_POINTS } from '@/auth/authModel';
import { PasswordResetApi, PasswordResetError } from '@/auth/passwordResetApi';

function passwordError(password: string): string | null {
  if ([...password].length < AUTH_PASSWORD_MIN_CODE_POINTS) return `Use at least ${AUTH_PASSWORD_MIN_CODE_POINTS} characters.`;
  if (new TextEncoder().encode(password).length > AUTH_PASSWORD_MAX_BYTES) return 'Use at most 1024 UTF-8 bytes.';
  return null;
}

export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passwordIssue, setPasswordIssue] = useState<string | null>(null);
  const [confirmIssue, setConfirmIssue] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get('token') ?? '');
  }, []);

  const submit = async () => {
    if (submitting || !token) return;
    setPasswordIssue(null); setConfirmIssue(null); setFormError(null);
    const issue = passwordError(password);
    if (issue) { setPasswordIssue(issue); return; }
    if (password !== confirm) { setConfirmIssue('Passwords do not match.'); return; }
    setSubmitting(true);
    try {
      await new PasswordResetApi().reset(token, password);
      setDone(true);
    } catch (error) {
      if (error instanceof PasswordResetError) {
        if (error.code === 'invalid_password') setPasswordIssue(error.message);
        else if (error.code === 'invalid_token') setFormError('This reset link is invalid or has expired. Request a new one.');
        else setFormError('The password could not be reset. Try again.');
      } else setFormError('The password could not be reset. Try again.');
    } finally { setSubmitting(false); }
  };

  return <AuthShell>
    <section className="auth-card" aria-labelledby="reset-title">
      <h1 id="reset-title" className="auth-heading display-heading">Choose a new password</h1>
      <p className="auth-description">Your other signed-in sessions will be signed out after the reset.</p>
      {token === null ? <p className="auth-description" role="status">Checking your reset link…</p>
        : !token ? <div className="auth-feedback auth-feedback--error" role="alert">
          This reset link is invalid or has expired. <Link href="/forgot-password">Request a new link</Link>.
        </div>
          : done ? <div className="auth-feedback auth-feedback--success" role="status">
            Your password has been reset. <Link href="/login">Sign in with your new password</Link>.
          </div>
            : <>
              <form className="auth-form" noValidate aria-busy={submitting} onSubmit={event => { event.preventDefault(); void submit(); }}>
                <PasswordField id="reset-password" label="New password" value={password} autoComplete="new-password"
                  required placeholder="At least 8 characters" disabled={submitting}
                  onChange={event => setPassword(event.target.value)}
                  hint="At least 8 characters, up to 1024 UTF-8 bytes. Spaces are allowed."
                  {...(passwordIssue ? { error: passwordIssue } : {})} />
                <PasswordField id="reset-confirm" label="Confirm new password" value={confirm} autoComplete="new-password"
                  required placeholder="Enter the new password again" disabled={submitting}
                  onChange={event => setConfirm(event.target.value)}
                  {...(confirmIssue ? { error: confirmIssue } : {})} />
                <Button type="submit" className="auth-submit" loading={submitting} disabled={submitting}>Reset password</Button>
              </form>
              {formError && <p className="auth-feedback auth-feedback--error" role="alert">{formError}</p>}
            </>}
      <p className="auth-forgot"><Link href="/login">Back to sign in</Link></p>
    </section>
  </AuthShell>;
}
