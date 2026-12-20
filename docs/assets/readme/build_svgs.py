"""Builds README banner, divider and badge SVGs with text converted to outlines.
Inputs: Bungee-Regular.ttf and SpaceGrotesk-Variable.ttf (both SIL OFL 1.1) and the ghost mascot.
Usage: python build_svgs.py <bungee.ttf> <spacegrotesk.ttf> <ghost.webp> <outdir>
"""
import sys, base64, io, random
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image

bungee_p, grotesk_p, ghost_p, out = sys.argv[1:5]
bungee = TTFont(bungee_p)
grotesk = instantiateVariableFont(TTFont(grotesk_p), {"wght": 600}, inplace=False)
grotesk_regular = instantiateVariableFont(TTFont(grotesk_p), {"wght": 400}, inplace=False)

def text_path(font, text, size, x, y, letter=0.0):
    gs, cmap = font.getGlyphSet(), font.getBestCmap()
    upm = font["head"].unitsPerEm
    scale = size / upm
    pen = SVGPathPen(gs, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
    cx = x
    for ch in text:
        g = cmap.get(ord(ch))
        if g is None:
            continue
        tp = TransformPen(pen, (scale, 0, 0, -scale, cx, y))
        gs[g].draw(tp)
        cx += gs[g].width * scale + letter
    return pen.getCommands(), cx - x - letter

def width(font, text, size, letter=0.0):
    return text_path(font, text, size, 0, 0, letter)[1]

def ghost_data(px):
    im = Image.open(ghost_p).convert("RGBA")
    im.thumbnail((px, px))
    buf = io.BytesIO(); im.save(buf, "WEBP", quality=84, method=6)
    return base64.b64encode(buf.getvalue()).decode(), im.size

def hero(theme):
    W, H = 1280, 400
    dark = theme == "dark"
    bg0, bg1, bg2 = ("#0b0716", "#1a0f33", "#2a1750") if dark else ("#f3edfb", "#e4d6f7", "#d3bff0")
    ink, soft, acc = ("#f6efff", "#cdb8f5", "#b589f5") if dark else ("#24153f", "#4d3a78", "#6a3fc7")
    star = "#e9dcff" if dark else "#7a56c9"
    rnd = random.Random(7)
    stars = "".join('<circle cx="%d" cy="%d" r="%.1f" fill="%s" opacity="%.2f"/>' % (rnd.randint(10, W-10), rnd.randint(8, H-8), rnd.choice([0.8, 1.0, 1.4, 1.8]), star, rnd.uniform(.25, .85)) for _ in range(70))
    word, ww = text_path(bungee, "SECUBUZZ", 118, 0, 0, 4)
    tag, tw = text_path(grotesk, "Where secrets never die.", 34, 0, 0)
    sub, sw = text_path(grotesk_regular, "A retro-modern secure messenger  \u00b7  Kiroween 2026", 20, 0, 0, 0.6)
    gdata, (gw, gh) = ghost_data(300)
    left = 88
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-labelledby="t d">
  <title id="t">SecuBuzz</title>
  <desc id="d">SecuBuzz banner: a purple ghost wearing headphones beside the SecuBuzz wordmark and the tagline Where secrets never die.</desc>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{bg0}"/><stop offset=".55" stop-color="{bg1}"/><stop offset="1" stop-color="{bg2}"/></linearGradient>
    <radialGradient id="glow" cx=".78" cy=".5" r=".45"><stop offset="0" stop-color="{acc}" stop-opacity="{'.38' if dark else '.30'}"/><stop offset="1" stop-color="{acc}" stop-opacity="0"/></radialGradient>
    <linearGradient id="word" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{ink}"/><stop offset="1" stop-color="{soft}"/></linearGradient>
    <linearGradient id="rule" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{acc}"/><stop offset="1" stop-color="{acc}" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="{W}" height="{H}" rx="18" fill="url(#bg)"/>
  <rect width="{W}" height="{H}" rx="18" fill="url(#glow)"/>
  <g>{stars}</g>
  <path d="M0 {H-70} Q 320 {H-120} 640 {H-82} T {W} {H-96} V {H} H 0 Z" fill="{acc}" opacity="{'.10' if dark else '.14'}"/>
  <g transform="translate({left},{165})"><path d="{word}" fill="url(#word)"/></g>
  <rect x="{left}" y="190" width="{ww:.0f}" height="3" rx="1.5" fill="url(#rule)"/>
  <g transform="translate({left},248)"><path d="{tag}" fill="{ink}"/></g>
  <g transform="translate({left},292)"><path d="{sub}" fill="{soft}"/></g>
  <image x="{W-gw-86}" y="{(H-gh)//2}" width="{gw}" height="{gh}" href="data:image/webp;base64,{gdata}"/>
</svg>
'''

def divider(theme):
    dark = theme == "dark"
    acc = "#9b6df0" if dark else "#7a4fd6"
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="14" viewBox="0 0 1280 14" role="img" aria-label="Section divider">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{acc}" stop-opacity="0"/><stop offset=".5" stop-color="{acc}"/><stop offset="1" stop-color="{acc}" stop-opacity="0"/></linearGradient></defs>
  <rect y="6" width="1280" height="2" fill="url(#g)"/>
  <path d="M640 0 L647 7 L640 14 L633 7 Z" fill="{acc}"/>
</svg>
'''

def badge(label, value, color):
    size, pad, h = 12, 9, 22
    lw = width(grotesk, label, size) + pad * 2
    vw = width(grotesk, value, size) + pad * 2
    lp, _ = text_path(grotesk, label, size, pad, 15)
    vp, _ = text_path(grotesk, value, size, lw + pad, 15)
    total = lw + vw
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{total:.0f}" height="{h}" viewBox="0 0 {total:.0f} {h}" role="img" aria-label="{label}: {value}">
  <title>{label}: {value}</title>
  <clipPath id="r"><rect width="{total:.0f}" height="{h}" rx="5"/></clipPath>
  <g clip-path="url(#r)"><rect width="{lw:.0f}" height="{h}" fill="#2b1d4a"/><rect x="{lw:.0f}" width="{vw:.0f}" height="{h}" fill="{color}"/></g>
  <path d="{lp}" fill="#eadfff"/><path d="{vp}" fill="#ffffff"/>
</svg>
'''

import os
os.makedirs(out, exist_ok=True)
for t in ("dark", "light"):
    for name, content in ((f"hero-{t}.svg", hero(t)), (f"divider-{t}.svg", divider(t))):
        with open(os.path.join(out, name), "w", encoding="utf-8", newline="\n") as fh:
            fh.write(content)
BADGES = [
    ("Next.js", "14", "#4a2f8f", "next"), ("React", "18", "#3b5fa8", "react"), ("TypeScript", "5", "#2f6fb0", "typescript"),
    ("Node.js", "24", "#3f7a52", "node"), ("Express", "5", "#5a4a7a", "express"), ("Socket.IO", "4", "#3a3a3a", "socketio"),
    ("SQLite", "WAL", "#2d6a8a", "sqlite"), ("LiveKit", "SFU", "#a0316b", "livekit"),
    ("Docker", "Compose", "#2b6cb0", "docker"), ("License", "MIT", "#6a3fc7", "license"),
]
for label, value, color, slug in BADGES:
    with open(os.path.join(out, f"badge-{slug}.svg"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(badge(label, value, color))
print("ok")

