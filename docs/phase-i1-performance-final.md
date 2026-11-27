# Phase I.1 — Final Performance Audit

## Environment and method

- Authoritative Docker Compose dev stack, `http://localhost:3001`, Chrome headless, fresh contexts
  (cold cache), 1440×900, 2026-11-27.
- `PerformanceResourceTiming` filtered to `/afterlife/*`; production bundle from the final `next build`.
- No Lighthouse/LCP/INP/FPS tooling was available. No performance score, FPS or layout-shift figure is
  claimed.
- Evidence: `client/tmp/phase-i1-perf.json`, `client/tmp/phase-i1-perf-run.log`,
  `client/tmp/phase-i1-build-final.log`.

## Asset transfer (final)

| Page | Requests | Transfer |
| --- | --- | --- |
| `/login` dark | wordmark picture 259,566; night 14,866; ribbon 162,430; ghost 64,554 | **501,416 B** |
| `/login` light | wordmark picture 259,566; daylight 27,026; ribbon 162,430; ghost 64,554 | **513,576 B** |
| `/` after login, dark | night 14,866; ribbon 162,430; ghost 64,554 | **241,850 B** |

The app does not download the wordmark. The brief auth-loading shell uses the compact ghost brand; the
wordmark is a `<picture>` on auth pages only. Phase I's intermediate measured transfer was 1,886,438 B on
both pages; the final app is **87% lower** and auth is **~73% lower**. Approved PNG originals remain on
disk; WebP derivatives with PNG fallback are used (`image-set()` / `<picture>`). Display derivatives:
wordmark 259,266 B (1086×362), ghost 64,254 B (512×468), ribbon 162,130 B (1086×362); landscapes 14,566 /
26,726 B. Opaque-color MAE/alpha checks from Phase I remain valid (3.70/2.23/3.26; alpha 0).

## Build output (final)

```text
/                218 kB  First Load JS 382 kB
/login           285 B   First Load JS 168 kB
/signup          285 B   First Load JS 168 kB
/forgot-password 1.94 kB First Load JS 157 kB
/reset-password  4.93 kB First Load JS 160 kB
shared chunk              87.5 kB
```

Home increased by ~1 kB from Phase I (381 → 382 kB) due to the tooltip/More-menu interaction code; no
dependency was added and the Motion boundary was already present. `/login` remains 168 kB.

## Cursor/tooltip/navigation overhead

- Cursor changes are CSS-only; no cursor asset or network request. Browser checks recorded no 404s and no
  failed asset requests.
- Tooltip is a tiny portal component (no library) rendered only while open; one tooltip at a time.
- More menu renders only when open; no continuous animation or polling.
- No large blur is used for the new tooltip/menu surfaces.

## Missing-asset / request check

- Compose pending/tooltip/axe/responsive sessions: no `/cursors/` requests, no cursor 404, no missing
  WebP/PNG request. Remaining 401s are expected unauthenticated `/api/auth/me` probes; one normal
  conversation-history 404 occurred in an isolated E2EE pre-creation state, not an asset failure.
- WebP assets served 200 with `image/webp`; PNG fallbacks remain available.

## Limitations

- Dev-server transfer includes development overhead; this is not a production CDN/Lighthouse result.
- No Lighthouse/Core Web Vitals trace, no FPS trace, no formal CLS measurement.
- The final screenshots were captured after the final asset/build changes; no further asset changes were
  made after capture.
