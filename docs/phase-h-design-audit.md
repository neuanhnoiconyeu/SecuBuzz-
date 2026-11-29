# Phase H — Afterlife V3 Design Audit (H0)

Status: implemented design layer + structural verification; pixel-level visual acceptance BLOCKED (this
model cannot view images). No backend, security or gate change.

## Existing UI inventory (before Phase H)
- Layout: `client/src/app/layout.tsx` imports NES.css, motion/themes/globals/auth/realtime/typography/
  ai/voice-rooms/direct-calls/friends CSS. Fonts: Bungee (display) + Space Grotesk (body).
- Themes: `ThemeProvider` + `data-theme="light|dark"` with `system` preference; tokens in
  `styles/themes.css`; no third theme.
- Auth: `AuthShell` (brand panel + card panel), `AuthForm` (login/signup), `PasswordField`, Phase G
  forgot/reset pages, `AuthLoading`.
- Messenger: `app-shell` → `messenger-app` (window chrome, `MainNavigation`, conversation sidebar,
  `chat-window`, message list/bubbles/composer, debug console), AI Hub, File Center, Friends, Groups,
  Profile, Settings, direct-call and voice-room surfaces.
- Animation: `styles/motion.css`; existing reduced-motion handling in components.
- Tests: Jest + Testing Library (134 suites, 1399 tests), Playwright submission/direct-E2EE harness.

## Dependencies
No Phase H dependency was added. Reused: Next 14, React 18, Tailwind/NES.css, lucide-react, existing
Bungee/Space Grotesk. No new animation engine (Motion/GSAP/etc.) was installed; CSS transitions/keyframes
were sufficient and avoid bundle/SSR risk.

## Interaction contracts to preserve
Auth request/CSRF/session flow, Phase G reset tokens, E2EE send/decrypt, realtime/offline/retry,
attachments, AI consent/privacy, LiveKit authorization, feature gates. Phase H changed only presentation.

## Visual weaknesses observed
- Light-first palette; violet identity not used as an atmospheric system.
- Uniform rounded cards; little asymmetric framing or pixel identity.
- Fake desktop window controls in the messenger chrome (explicitly forbidden).
- No signature artwork or mascot; AI Hub generic.
- Backgrounds flat compared with the Afterlife brief.

## Reusable building blocks
Existing semantic CSS variables, `.display-heading` (Bungee), `AuthShell`/`PasswordField`, `MainNavigation`,
`.message-bubble`/`.composer-dock`, `.ai-*` classes, `Button`/`TextInput`, theme token pipeline.

## Risks and mitigations
- Global token changes could reduce contrast → dark palette keeps `#f2edf8` text on `#15131c` surfaces;
  light theme retained.
- CSS-only overrides avoid logic changes → no security/E2EE regressions.
- Adding artwork could crowd forms → decorative layers are `aria-hidden`, absolutely positioned, hidden
  on small screens where needed.

## Proposed sequence (executed)
H1 tokens/typography → H2 SVG/CSS artwork → H3 motion tokens → H4 auth → H5 shell/chat → H7 AI →
H9 signature details → H10 responsive/reduced motion → H11 checks → H12 docs.

## Baseline evidence
Client `npm run test:ci` 134 suites/1399 tests; type-check, lint and production build pass; auth routes
render. Screenshot capture occurred after implementation (see `phase-h-visual-verification.md`).
