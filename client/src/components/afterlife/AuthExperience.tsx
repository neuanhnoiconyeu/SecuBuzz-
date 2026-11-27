'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown, MessageCircle, ShieldCheck, Users } from 'lucide-react';
import { AppearanceSelector } from '@/components/appearance/AppearanceSelector';
import { AfterlifeScene } from './AfterlifeUI';
import { Reveal } from './AfterlifeMotion';

/**
 * SecuBuzz Afterlife V3 authentication composition.
 *
 * The landscape, wordmark and ghost mascot are the real project assets from
 * /public/afterlife. Chrome is intentionally limited to the scene edges so it
 * never competes with the wordmark, feature copy or form controls.
 */
export function AuthExperience({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  return (
    <main className={`al3-auth ${compact ? 'al3-auth--compact' : ''}`.trim()} data-afterlife>
      <AfterlifeScene />

      <header className="al3-auth__utility">
        <Link href="/login" className="al3-auth__home" aria-label="SecuBuzz home">
          <span aria-hidden="true">+</span> SECUBUZZ
        </Link>
        <details className="al3-auth__appearance">
          <summary>
            <ChevronDown size={14} aria-hidden="true" />
            <span>Appearance</span>
          </summary>
          <div className="al3-auth__appearance-panel">
            <AppearanceSelector />
          </div>
        </details>
      </header>

      <div className="al3-auth__grid">
        <section className="al3-auth__brand" aria-labelledby="al3-brand-title">
          <Reveal>
            <div className="al3-auth__wordmark-stage">
              {compact ? (
                <span className="al3-rail-brand al3-auth__compact-mark" aria-hidden="true" />
              ) : (
                <picture className="al3-wordmark">
                  <source type="image/webp" srcSet="/afterlife/afterlife-wordmark-display.webp" />
                  <img src="/afterlife/afterlife-wordmark.png" alt="SecuBuzz Afterlife V3" width={2172} height={724} decoding="async" />
                </picture>
              )}
            </div>

            <p className="al3-eyebrow">SecuBuzz &middot; Afterlife V3</p>
            <h1 id="al3-brand-title" className="al3-auth__title display-heading">Where secrets never die.</h1>
            <p className="al3-auth__tagline">
              A familiar messenger for the quiet hours. Encrypted conversations, a little chrome,
              and a ghost who keeps the lights on.
            </p>

            <ul className="al3-auth__features">
              <li><MessageCircle size={16} aria-hidden="true" /><span>Your people, in one haunted little city.</span></li>
              <li><Users size={16} aria-hidden="true" /><span>Direct and group chats with real browser encryption.</span></li>
              <li><ShieldCheck size={16} aria-hidden="true" /><span>Honest security status at every step.</span></li>
            </ul>

            <div className="al3-auth__mascot" aria-hidden="true" />
          </Reveal>
        </section>

        <section className="al3-auth__panel" aria-label="Account access">
          <Reveal delay={0.12}>
            <div className="al3-auth__panel-frame">
              <span className="al3-auth__panel-accent" aria-hidden="true" />
              <div className="al3-auth__panel-body">{children}</div>
            </div>
            <p className="al3-auth__fineprint">Retro Gothic &middot; Pixel Art &middot; Liquid Chrome</p>
          </Reveal>
        </section>
      </div>
    </main>
  );
}
