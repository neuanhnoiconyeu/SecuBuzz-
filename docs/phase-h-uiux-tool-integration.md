# Phase H — UI/UX Tool Integration

Registry access was rechecked in the current process with `NODE_OPTIONS="--use-system-ca"`. `npm view
motion version` returned `14.14.0`; installation succeeded without disabling TLS verification.

## Installed dependency

| Package | Version | License | Peer dependencies | Reason |
| --- | --- | --- | --- | --- |
| `motion` | `14.14.0` (exact) | MIT | `react ^18 || ^19`, `react-dom ^18 || ^19` | Motion for React animation boundary |
| `motion-dom` | `14.14.0` (transitive) | MIT | — | Motion runtime |
| `motion-utils` | `14.7.0` (transitive) | MIT | — | Motion utilities |

No React or Next.js upgrade occurred. No other package was added for the redesign.

## Motion for React integration

Location: `client/src/components/afterlife/AfterlifeMotion.tsx`.

- `Reveal` — entrance for the authentication brand column and access panel. Only `opacity` and `y`
  (transform) animate. `NODE_ENV=test` renders the final state immediately; reduced motion removes the
  duration (no SSR/client style divergence).
- `Pressable` — spring hover/press affordance for new decorative cards (available for future screens).
- `FloatingOrnament` — reduced-motion-aware floating wrapper for decorative art.

Used in the actual application by `AuthExperience` (`/login`, `/signup`, `/forgot-password`,
`/reset-password`). The existing 1399-test client suite passes with Motion present.

## Source-based component adaptations

These are source patterns, not installed packages; each was rewritten locally and documented with its
origin and licence.

| Component | Source / pattern | Licence | Location | Real usage |
| --- | --- | --- | --- | --- |
| `SpotlightCard` | React Bits “Spotlight Card” — https://reactbits.dev/components/spotlight-card | MIT | `client/src/components/afterlife/SpotlightCard.tsx` | AI Hub tool cards (`AIHub.tsx`) |
| `SlidingTabs` | Animate UI / shadcn-style sliding tabs — https://animate-ui.com/docs/components/radix/tabs | MIT | `client/src/components/afterlife/SlidingTabs.tsx` | File Center direction tabs (`FileManagementCenter.tsx`) |

`SlidingTabs` uses Motion’s `layoutId` indicator (spring), keeps native buttons, `role="tab"`,
`aria-selected`, and roving `tabIndex`. It does not introduce Radix or any new dependency.

## What was deliberately not installed

- Whole Animate UI / React Bits / Aceternity / Magic UI collections: not installed; only the two source
  patterns above were adapted.
- GSAP: not needed.
- Lucide and NES.css were already present and remain in use.

## Bundle / performance note

The production build reports First Load JS: `/login` 168 kB, `/signup` 168 kB, `/reset-password` 160 kB,
`/forgot-password` 157 kB, `/` 381 kB (shared 87.5 kB). Motion accounts for part of the client increase;
only transform/opacity animations are used and all atmospheric CSS motion is disabled under
`prefers-reduced-motion`.

## Verification

- `npx tsc --noEmit` — PASS.
- `npm run lint` — PASS (0 warnings/errors).
- `npm run build` — PASS.
- `npm run test:ci` — 134 suites, 1399/1399 tests.
- `npm run test:e2ee:browser` — 40 checks pass in a real browser against isolated DATA.
