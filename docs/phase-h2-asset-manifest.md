# Phase H2 — Asset Manifest

All H2 artwork is original, project-owned inline SVG/CSS. No third-party, stock, Yahoo/Windows, paid or
externally generated assets were used (no image-generation service was available or called). No raster
files were added; a broader raster sprite pack remains deferred.

| Asset | Source file | Format / viewbox | Use | Notes |
| --- | --- | --- | --- | --- |
| Afterlife night scene (46 stars, pixel moon, 3 cloud bands, mountains, gothic castle, water + moon reflection, flowers, CRT + flip phone, black cat, friendly ghost, chrome ribbon, CSS fog/vignette) | `client/src/components/afterlife/AuthExperience.tsx` (`AfterlifeScene`) | Inline SVG 1600×1000 + CSS | Full-viewport auth background | `aria-hidden`, pointer-events none, `slice` scaling; mobile hides CRT/cat/ghost/one cloud |
| Sculptural chrome emblem (layered ribbons, orbit ellipse, specular flares, spark stars, sheen wordmark) | same file (`ChromeEmblem`) | Inline SVG 520×190 + CSS gradient text | Auth brand | Not plain block text; animated background-position sheen |
| SecuBot mascot (idle/thinking/success/error/unavailable) | `client/src/components/afterlife/AfterlifeArt.tsx` | Inline SVG 32×34 | Auth + AI Hub | State bound to real busy/unavailable state |
| Auth panel chrome strip / bevels / clipped corners | `client/src/styles/afterlife-auth.css` | CSS | Auth panel + scene motion | Transform/opacity only; reduced-motion disabled |
| Pixel icons | existing `lucide-react` | SVG | Navigation/controls | No new dependency |

License: original work, project-owned. Dimensions above are viewboxes; the shipped payload is two TSX
modules + two CSS files. No external asset requests. Performance: SVG/CSS only; no new JS dependency.
