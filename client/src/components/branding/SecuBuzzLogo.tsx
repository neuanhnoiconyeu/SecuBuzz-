'use client';

/**
 * SecuBuzz brand components.
 *
 * The mark/mascot artwork is the original purple ghost-with-headphones asset
 * (`/afterlife/ghost-mascot.png`) restored exactly as it was before the rejected
 * logo redesign — no redraw, recolor or simplification. It is rendered as a
 * decorative background (like the original asset usage), and the SECUBUZZ
 * wordmark is Bungee text.
 */

interface MarkProps { className?: string; title?: string | undefined }

export function SecuBuzzMark({ className = '', title }: MarkProps) {
  return (
    <span
      className={`sb-mark ${className}`.trim()}
      role={title ? 'img' : 'presentation'}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      data-artwork="ghost-mascot"
    />
  );
}

export function SecuBuzzMascot({ className = '' }: { className?: string }) {
  return <span className={className} aria-hidden="true" data-artwork="ghost-mascot" />;
}

export function SecuBuzzAppIcon({ className = '' }: { className?: string }) {
  return <span className={`sb-app-icon ${className}`.trim()} aria-hidden="true" data-artwork="ghost-mascot" />;
}

export type SecuBuzzLogoVariant = 'full' | 'compact' | 'icon';
export type SecuBuzzLogoSize = 'sm' | 'md' | 'lg';

interface LogoProps {
  variant?: SecuBuzzLogoVariant;
  size?: SecuBuzzLogoSize;
  className?: string;
  decorative?: boolean;
  label?: string;
}

/** Horizontal lockup: original ghost mark + SECUBUZZ wordmark (Bungee via CSS). */
export function SecuBuzzLogo({ variant = 'full', size = 'md', className = '', decorative = false, label = 'SecuBuzz' }: LogoProps) {
  if (variant === 'icon') {
    return <SecuBuzzMark className={`sb-logo-mark ${className}`.trim()} title={decorative ? undefined : label} />;
  }
  return (
    <span className={`sb-logo sb-logo--${size} ${className}`.trim()} role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label} aria-hidden={decorative || undefined}>
      <SecuBuzzMark className="sb-logo-mark" />
      <span className="sb-wordmark" aria-hidden="true">SECUBUZZ</span>
    </span>
  );
}
