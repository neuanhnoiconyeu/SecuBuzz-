# Phase I — Performance and Asset Report (I9)

## Method

- Measured in the authoritative Docker Compose development environment (`http://localhost:3001`) with
  Chrome headless, fresh browser contexts (cold cache), 1440 × 900, 2026-11-27.
- Captured `PerformanceResourceTiming` entries for `/afterlife/*` on `/login` (dark and light) and `/`
  after real API login. `transferSize` includes HTTP overhead on the local dev server.
- Production bundle sizes are from `next build`.
- No Lighthouse or FPS instrument was available; no performance score or 60 FPS claim is made.
- Pixel-difference (MAE) and alpha checks were computed in Chrome against the original PNG at display
  size. This is automated fidelity evidence, not visual sign-off.

## Approved originals (preserved)

| Original | Dimensions | Bytes |
| --- | --- | --- |
| `night-landscape.png` | 1672 × 941 | 1,477,314 |
| `daylight-landscape.png` | 1672 × 941 | 1,569,629 |
| `afterlife-wordmark.png` | 2172 × 724 | 2,479,882 |
| `ghost-mascot.png` | 1312 × 1199 | 935,826 |
| `chrome-ribbon.png` | 2172 × 724 | 1,591,551 |
| `chrome-halo.png` | 1947 × 808 | 1,151,368 |

## Derivatives (original PNGs retained)

| Derivative | Dimensions | Bytes | Reduction | Use |
| --- | --- | --- | --- | --- |
| `night-landscape.webp` | 1672 × 941 | 14,566 | 99.0% | dark scene |
| `daylight-landscape.webp` | 1672 × 941 | 26,726 | 98.3% | light scene |
| `afterlife-wordmark-display.webp` | 1086 × 362 | 259,266 | 89.5% | auth wordmark (display size) |
| `ghost-mascot-display.webp` | 512 × 468 | 64,254 | 93.1% | rail/empty/AI ghost (display size) |
| `chrome-ribbon-display.webp` | 1086 × 362 | 162,130 | 89.8% | auth/File/AI ribbon (display size) |
| `chrome-halo.webp` | 1947 × 808 | 427,186 | 62.9% | retained derivative; halo hidden on auth/app |

Full-size WebP derivatives for the wordmark, ghost, ribbon and halo are also present for future use but
are not referenced by the current UI. The approved PNG originals are unchanged.

## Fidelity checks at display size

| Pair | Opaque RGB MAE | Alpha MAE | Dimensions |
| --- | --- | --- | --- |
| wordmark PNG → display WebP | 3.70 / 255 | 0 | 1086 × 362 |
| ghost PNG → display WebP | 2.23 / 255 | 0 | 512 × 468 |
| ribbon PNG → display WebP | 3.26 / 255 | 0 | 1086 × 362 |
| night PNG → full WebP | 0.87 / 255 | 0 | 1672 × 941 |
| daylight PNG → full WebP | 1.11 / 255 | 0 | 1672 × 941 |

Transparent-pixel counts are preserved; alpha MAE is zero. Final visual acceptance is still owner work.

## Measured cold asset transfer

| Page | Assets requested | Total transfer |
| --- | --- | --- |
| `/login` dark | wordmark picture (259,566), night (14,866), ribbon (162,430), ghost (64,554) | **501,416 B** |
| `/login` light | wordmark picture (259,566), daylight (27,026), ribbon (162,430), ghost (64,554) | **513,576 B** |
| `/` after login, dark | night (14,866), ribbon (162,430), ghost (64,554) | **241,850 B** |

Before the final display-size and compact-loading pass, the measured `/` and `/login` `/afterlife/*`
transfer was **1,886,438 B**; the final app page is **241,850 B** (87% lower) and auth is **~0.50 MB**
(73% lower). The app no longer downloads the wordmark: the brief auth-loading shell now uses the ghost
compact brand, and the full wordmark is a `<picture>` on the auth pages only.

## Delivery strategy

- WebP derivatives with PNG fallback via `image-set()` / `<picture>`.
- Display-size derivatives for wordmark/ghost/ribbon; original art preserved.
- Nonessential ornaments removed/hidden; orbit/butterfly/wings/thorns are not rendered on auth.
- Hidden app halo/ribbon are excluded from layout; the ribbon retains a display-size derivative for
  File Center/AI contexts.
- No new frontend dependency was added for optimization.
- Motion remains transform/opacity-based and disabled under reduced motion.

## Production build

```text
/                217 kB  First Load JS 381 kB
/login           285 B   First Load JS 168 kB
/signup          285 B   First Load JS 168 kB
/forgot-password 1.94 kB First Load JS 157 kB
/reset-password  4.93 kB First Load JS 160 kB
shared chunk              87.5 kB
```

Bundle size is effectively unchanged from the Phase H baseline (login 168 kB, home 381 kB, shared 87.5 kB);
Phase I added no JS dependency.

## Limitations

- Development-server transfer includes dev overhead; it is a cold-cache comparison, not a production CDN
  measurement.
- No Lighthouse score, FPS trace, INP or layout-shift measurement was made.
- The final screenshot set was captured before the last display-derivative delivery/compact-loading pass,
  but the same approved artwork is shown at the same display sizes; MAE/alpha checks document equivalence.
