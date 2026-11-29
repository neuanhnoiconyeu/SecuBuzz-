# Phase H — Afterlife V3 Design System

Implemented in `client/src/styles/afterlife.css` (imported last in `layout.tsx`) with original SVG
artwork in `client/src/components/afterlife/AfterlifeArt.tsx`.

## Direction
Retro Gothic × Y2K messenger × pixel art × liquid chrome: obsidian/graphite surfaces, violet identity,
pale-lavender text, restrained chrome highlights, beveled/asymmetric frames, calm atmospheric night
scene. No fake OS window controls; no dense horror; no pervasive glow.

## Tokens (dark = Afterlife showcase; light = Daylight)
- Backgrounds: `#0b0b10` / `#15131c` / `#1d1926` / `#24212d`.
- Text: `#f2edf8` primary, `#c4b5fd`/`#9d93b5` secondary.
- Brand: `#8b5cf6` (phantom), `#a78bfa` (spectral), `#57338c` (deep amethyst), `#c4b5fd`/`#e5d9fa`.
- Chrome: `#f2edf8 → #777185 → #d9d4e5 → #8b5cf6` (`--life-chrome`).
- Functional: success `#43d9a3`, error `#e06a7a`, warning `#d6b36a` (muted), accessible on dark surfaces.
- Also tokens for borders, focus (`#c4b5fd`), shadows, pixel outline (`--life-pixel-outline`), spring easing
  (`--life-spring`), radii/spacing inherited from existing globals.

## Typography
- Brand/display: existing Bungee (`--font-display`) via `.display-heading` and `.afterlife-wordmark`.
- Body: existing Space Grotesk (`--font-body`) — used for all messages/forms (pixel fonts are not used for
  body copy, preserving Vietnamese/international readability).
- Technical metadata: monospace fallback (`--font-mono`).

## Geometry
Angular clipped window corners (`clip-path`), beveled inner highlights, pixel outlines on chrome strips,
asymmetric bright edge on message bubbles (incoming vs outgoing), chrome wordmark gradient. Dialogs keep
genuine close controls; decorative controls were removed.

## Themes
Existing `light|dark|system` infrastructure preserved (no new preference, no persistence change).
Afterlife is the dark showcase; Daylight keeps a readable light palette with violet accents.

## Motion
Micro 120–180 ms, hover 150–250 ms, transitions 200–350 ms, spring only on small nav movement. Only
transform/opacity/background animations; `prefers-reduced-motion` disables atmospheric motion. No layout
thrash, no chat remounts, no artificial auth delay.

## Component language
- `.messenger-app`/`.auth-window`: clipped chrome frame with layered shadow.
- Navigation: dark rail, violet active underline/glow, pixel icons (existing lucide icons retained).
- Conversation list: layered violet selection, secondary metadata.
- Bubbles: pixel-bevel corners, incoming graphite vs outgoing amethyst, restrained shadows.
- Composer: inset graphite dock, violet focus ring, existing BUZZ control kept distinct from send.
- AI: spectral hero panel + SecuBot mascot reflecting busy/unavailable state.
- Auth: chrome wordmark, pixel title strip, sculpted panel, mascot; forms remain native/accessible.
