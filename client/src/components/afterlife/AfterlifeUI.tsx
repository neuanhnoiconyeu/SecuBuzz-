import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, LoaderCircle, WifiOff } from 'lucide-react';

export type AfterlifeOrnament =
  | 'ribbon'
  | 'orbit'
  | 'halo'
  | 'wings'
  | 'thorns'
  | 'butterfly'
  | 'wordmark'
  | 'ghost';

/**
 * Decorative artwork is always presentational: aria-hidden and pointer-events
 * none by CSS. The real assets live in /public/afterlife and are referenced
 * through CSS backgrounds so they can be swapped per theme without layout work.
 */
export function Ornament({ variant, className = '' }: { variant: AfterlifeOrnament; className?: string }) {
  return <span className={`al3-ornament al3-ornament--${variant} ${className}`.trim()} aria-hidden="true" />;
}

/** Full-viewport layered scene: day/night landscape plus chrome atmosphere. */
export function AfterlifeScene({ variant = 'auth' }: { variant?: 'auth' | 'app' }) {
  return (
    <div className={`al3-scene al3-scene--${variant}`} aria-hidden="true">
      <span className="al3-scene__landscape" />
      <span className="al3-scene__nebula" />
      <Ornament variant="halo" className="al3-scene__halo" />
      <Ornament variant="orbit" className="al3-scene__orbit" />
      <Ornament variant="ribbon" className="al3-scene__ribbon" />
      <Ornament variant="butterfly" className="al3-scene__butterfly" />
      <span className="al3-scene__fog al3-scene__fog--a" />
      <span className="al3-scene__fog al3-scene__fog--b" />
      <span className="al3-scene__scanlines" />
      <span className="al3-scene__vignette" />
    </div>
  );
}

export function ChromeTitleBar({
  left,
  center,
  right,
  status,
}: {
  left?: ReactNode;
  center?: ReactNode;
  right?: ReactNode;
  status?: ReactNode;
}) {
  return (
    <div className="al3-titlebar">
      <div className="al3-titlebar__slot al3-titlebar__slot--left">{left}</div>
      <div className="al3-titlebar__slot al3-titlebar__slot--center">{center}</div>
      <div className="al3-titlebar__slot al3-titlebar__slot--right">
        {status ? <span className="al3-titlebar__status">{status}</span> : null}
        {right}
      </div>
    </div>
  );
}

export function PixelBadge({
  children,
  tone = 'violet',
  icon,
}: {
  children: ReactNode;
  tone?: 'violet' | 'silver' | 'success' | 'warning' | 'danger' | 'muted';
  icon?: ReactNode;
}) {
  return (
    <span className={`al3-badge al3-badge--${tone}`}>
      {icon ? <span className="al3-badge__icon" aria-hidden="true">{icon}</span> : null}
      {children}
    </span>
  );
}

export function GlassPanel({
  children,
  className = '',
  as: Tag = 'section',
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'aside';
}) {
  return <Tag className={`al3-glass ${className}`.trim()}>{children}</Tag>;
}

export function SectionHeader({
  eyebrow,
  title,
  description,
  actions,
  id,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  id?: string;
}) {
  return (
    <header className="al3-section-header">
      <div className="al3-section-header__copy">
        {eyebrow ? <p className="al3-eyebrow">{eyebrow}</p> : null}
        <h1 id={id} className="display-heading al3-section-header__title">{title}</h1>
        {description ? <p className="al3-section-header__description">{description}</p> : null}
      </div>
      {actions ? <div className="al3-section-header__actions">{actions}</div> : null}
    </header>
  );
}

const stateIcons = {
  loading: LoaderCircle,
  empty: Inbox,
  error: AlertTriangle,
  offline: WifiOff,
  unavailable: AlertTriangle,
};

/** Shared empty/loading/error/offline/unavailable presentation. */
export function StatePanel({
  kind,
  title,
  children,
  action,
  mascot = false,
}: {
  kind: keyof typeof stateIcons;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  mascot?: boolean;
}) {
  const Icon = stateIcons[kind];
  return (
    <div className={`al3-state al3-state--${kind}`} role={kind === 'loading' ? 'status' : undefined}>
      {mascot ? <span className="al3-state__mascot" aria-hidden="true" /> : null}
      <span className="al3-state__icon" aria-hidden="true">
        <Icon size={26} className={kind === 'loading' ? 'al3-spin' : undefined} />
      </span>
      <h2 className="display-heading al3-state__title">{title}</h2>
      {children ? <div className="al3-state__copy">{children}</div> : null}
      {action ? <div className="al3-state__action">{action}</div> : null}
    </div>
  );
}

export function Toast({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'success' | 'error' }) {
  return (
    <div className={`al3-toast al3-toast--${tone}`} role="status" aria-live="polite">
      {children}
    </div>
  );
}
