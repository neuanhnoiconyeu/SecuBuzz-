'use client';

import type { ReactNode } from 'react';
import { AuthExperience } from '@/components/afterlife/AuthExperience';

/** Shared Afterlife V3 authentication presentation. Functional behavior stays in the pages/forms. */
export function AuthShell({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  return <AuthExperience compact={compact}>{children}</AuthExperience>;
}

/** Branded restoration state without an auth-provider dependency. */
export function AuthLoading({ message = 'Restoring your session…' }: { message?: string }) {
  return (
    <AuthShell compact>
      <section className="al3-auth__status" role="status" aria-live="polite" aria-atomic="true">
        <span className="al3-auth__spinner" aria-hidden="true" />
        <h1 className="al3-auth__status-title display-heading">One moment.</h1>
        <p className="al3-auth__status-copy">{message}</p>
      </section>
    </AuthShell>
  );
}
