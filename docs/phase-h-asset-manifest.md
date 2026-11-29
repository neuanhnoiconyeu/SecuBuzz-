# Phase H — Asset Manifest (Afterlife V3)

All artwork is project-owned and remains in its original location. No provided asset was deleted,
recoloured, cropped into a new file, or replaced with a screenshot. No reference image is used as an
application background.

## Reference art

| File | Dimensions | Size | Inspection |
| --- | --- | --- | --- |
| `design/afterlife/login-reference.png` | 1672 × 941 | 2,364,089 B | Dimensions verified; **visual content not inspected** (model has no image input) |
| `design/afterlife/messenger-reference.png` | 1672 × 941 | 2,116,757 B | Dimensions verified; **visual content not inspected** |

The references informed composition/typography intent only at the level of the written brief. No fidelity
claim is made.

## Provided graphical assets (`client/public/afterlife/`)

Validation method: decoded with `System.Drawing` (dimensions + corner alpha), then served and rendered by
Chrome in the screenshot harness. Transparent assets report corner alpha 0.

| Asset | Dimensions | Size | Transparency | Use in the UI | Notes |
| --- | --- | --- | --- | --- | --- |
| `night-landscape.png` | 1672 × 941 | 1,794,728 B | opaque (alpha 255) | Auth dark background; low-opacity app backdrop | Cover-positioned via CSS |
| `daylight-landscape.png` | 1672 × 941 | 2,495,486 B | opaque | Auth light background; light app backdrop | Genuinely light palette |
| `afterlife-wordmark.png` | 2172 × 724 | 2,479,882 B | alpha 0 | Auth brand wordmark; Messenger title/sidebar/nav mark; empty states | Replaces legacy BrandLogo in primary compositions |
| `chrome-ribbon.png` | 2172 × 724 | 1,591,551 B | alpha 0 | Auth scene, window ornament, File Center accent, AI hero | Restrained opacity |
| `chrome-orbit.png` | 2172 × 724 | 2,007,343 B | alpha 0 | Auth wordmark orbit; scene atmosphere | Decorative only |
| `chrome-halo.png` | 1947 × 808 | 1,151,368 B | alpha 0 | Auth scene top-right halo | Decorative only |
| `chrome-wings.png` | 2172 × 724 | 1,471,509 B | alpha 0 | Auth brand column accent | Hidden below 1180 px |
| `chrome-thorns.png` | 2172 × 724 | 2,378,039 B | alpha 0 | Auth brand column accent | Hidden below 1180 px |
| `chrome-butterfly.png` | 1536 × 1024 | 2,295,545 B | alpha 0 | Auth scene floating accent | Disabled under reduced motion / small screens |
| `ghost-mascot.png` | 1312 × 1199 | 935,826 B | alpha 0 | Auth mascot, AI Hub accent, empty states, call stage, Groups/Files empty states | Decorative only |

## Loading and safety rules

- Every decorative layer uses `aria-hidden="true"` and `pointer-events: none`; images are CSS
  backgrounds, so they never become focus targets and never intercept input.
- Decorative art is layered behind functional surfaces at controlled opacity. Chat content, form fields
  and controls stay in the foreground.
- Original files are preserved. Sizing is done with `background-size: cover/contain`; no destructive
  reprocessing was performed, preserving pixel-art sharpness and alpha.
- Only the theme-appropriate landscape is visible: night for dark, daylight for light.
- The brand wordmark is exposed to assistive technology as `role="img"` with the label
  “SecuBuzz Afterlife V3” where it is the primary brand; otherwise it is decorative.

## Removed broken reference

`client/src/app/globals.css` referenced `/cursors/pixel-hand.png`, which is not present in the repository
(115 404s per screenshot run). The global cursor override was removed in favour of native cursors; this is
an accessibility/usability improvement and eliminates the failed requests.

## Licences

All assets above are original project-owned work. No third-party, stock, Yahoo/Windows, paid or externally
generated artwork was introduced.
