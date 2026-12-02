# SecuBuzz brand assets

The official product is **SecuBuzz**. The product mark and mascot are the **original purple
ghost-with-headphones artwork** (`/afterlife/ghost-mascot.png`), restored exactly as authored before
the logo redesign — not redrawn, simplified, recolored or reinterpreted. The **SECUBUZZ** wordmark is
rendered as Bungee text beside the ghost (body copy: Space Grotesk).

## Files

| Asset | Use |
| --- | --- |
| `client/public/afterlife/ghost-mascot.png` (+ `.webp`, `-display.webp`) | Original ghost-with-headphones mark/mascot. Used in the navigation rail, authentication artwork, empty states and AI Hub. |
| `client/public/branding/yahoo-security-icon.png` | Original detailed application icon artwork (unchanged; not a favicon reference). |
| `client/public/branding/yahoo-security-logo-source.png` | Original full logo source artwork (unchanged). |
| `client/public/branding/favicon.ico` (+ `client/public/favicon.ico`) | Multi-size ICO (16/32/48) of the original ghost-with-headphones artwork, centered on a transparent square. |
| `client/public/branding/favicon-16.png` / `favicon-32.png` | 16/32 px transparent PNG favicons derived by resizing the exact original ghost artwork (alpha-trimmed, proportions preserved). |
| `client/public/branding/apple-touch-icon.png` | 180 px transparent Apple touch icon from the same original ghost artwork. |
| `client/public/branding/favicon-badge.svg` | Self-contained unread-notification badge source: the exact ghost PNG embedded as a data URI (plus a runtime red dot), used by the tab-notification hook. |

## Usage

- In-app components live in `client/src/components/branding` (`SecuBuzzMark`, `SecuBuzzLogo`,
  `SecuBuzzMascot`, `SecuBuzzAppIcon`, plus the `BrandLogo`/`BrandIcon` wrappers). They display the
  original ghost artwork and the Bungee SECUBUZZ wordmark, and are theme aware.
- In app: `BrandLogo` supports `full`, `compact`, `icon` variants and `sm`/`md`/`lg` sizes, with an
  accessible name unless marked `decorative`.
- The favicon (ICO + 16/32 PNG) and Apple touch icon use the **original ghost-with-headphones
  artwork**, resized (not redrawn) onto transparent square canvases. The obsolete Yahoo favicon
  artwork was removed; icon URLs carry `?v=ghost1` and are served with a revalidating cache policy.
- Internal `afterlife` identifiers (CSS variables, component names, asset path namespace, encryption
  namespaces) are preserved for compatibility; only visible product text is SecuBuzz. Visible
  AFTERLIFE branding is not restored.
