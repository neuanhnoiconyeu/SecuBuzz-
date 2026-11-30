'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, TextInput } from '@/components/ui';
import { AuthShell } from '@/components/auth/AuthShell';
import { PasswordResetApi, PasswordResetError } from '@/auth/passwordResetApi';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (submitting) return;
    setFieldError(null); setFormError(null); setMessage(null);
    if (!email.trim()) { setFieldError('Enter your email.'); return; }
    setSubmitting(true);
    try {
      await new PasswordResetApi().request(email);
      setDone(true);
      setMessage('If an account exists for this email address, you will receive a password reset link.');
    } catch (error) {
      if (error instanceof PasswordResetError && error.code === 'invalid_email') setFieldError(error.message);
      else setFormError('We could not process the request. Try again.');
    } finally { setSubmitting(false); }
  };

  return <AuthShell>
    <section className="auth-card" aria-labelledby="forgot-title">
      <h1 id="forgot-title" className="auth-heading display-heading">Forgot your password?</h1>
      <p className="auth-description">Enter the email on your account and we will send a one-time reset link.</p>
      <form className="auth-form" noValidate aria-busy={submitting} onSubmit={event => { event.preventDefault(); void submit(); }}>
        <TextInput id="forgot-email" label="Email" type="email" value={email} autoComplete="email" inputMode="email"
          autoCapitalize="none" spellCheck={false} required placeholder="you@example.com"
          onChange={event => setEmail(event.target.value)} disabled={submitting}
          {...(fieldError ? { error: fieldError } : {})} />
        <Button type="submit" className="auth-submit" loading={submitting} disabled={submitting}>
          {done ? 'Send another link' : 'Send reset link'}
        </Button>
      </form>
      {message && <p className="auth-feedback auth-feedback--success" role="status">{message}</p>}
      {formError && <p className="auth-feedback auth-feedback--error" role="alert">{formError}</p>}
      <p className="auth-forgot"><Link href="/login">Back to sign in</Link></p>
    </section>
  </AuthShell>;
}
