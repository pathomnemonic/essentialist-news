#!/usr/bin/env python3
"""Generate the Open Graph share image (assets/og-image.png, 1200x630).

Drawn with PIL and the system Noto Serif faces only: no downloaded
fonts, no external images, no cost. The mark repeats the icon motif
(three rules of decreasing length on a dusk navy tile, the shortest in
the soft sky accent), drawn as plain rectangles so it stays in step
with tools/make_icons.py and assets/logo.svg. Colors are the
iteration 3 blue system, on the pale sky mist ground.

    python3 tools/make_og_image.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WEB = Path(__file__).resolve().parent.parent
OUT = WEB / "assets" / "og-image.png"

W, H = 1200, 630
PAPER = (237, 243, 250)   # the light ground, #edf3fa
INK = (28, 43, 58)        # #1c2b3a
TILE = (11, 30, 63)       # dusk navy, #0b1e3f
RULE = (242, 247, 253)    # #f2f7fd
ACCENT = (138, 180, 255)  # soft sky, #8ab4ff
MUTED = (82, 104, 127)    # #52687f

FONT_DIR = Path("/usr/share/fonts/truetype/noto")
SERIF_BOLD = FONT_DIR / "NotoSerif-Bold.ttf"
SERIF_REGULAR = FONT_DIR / "NotoSerif-Regular.ttf"

NAME = "Essentialist News"
LINE = "Only the news that matters, scored for significance."


def draw_mark(d, x, y, size):
    """The icon motif at (x, y) in a square of the given size, using the
    proportions of favicon.svg and assets/logo.svg: bars inset from the
    tile's left edge, decreasing in width, the shortest in accent. The
    tile's corners round at 24 percent of its size, as everywhere."""
    d.rounded_rectangle([x, y, x + size, y + size], radius=size * 0.24,
                        fill=TILE)
    bx = x + size * 0.14
    widths = [0.62, 0.45, 0.27]
    yy = y + size * 0.22
    for i, w in enumerate(widths):
        color = ACCENT if i == 2 else RULE
        d.rectangle([bx, yy, bx + size * w, yy + size * 0.13], fill=color)
        yy += size * (0.13 + 0.09)


def centered(d, text, font, y, fill):
    box = d.textbbox((0, 0), text, font=font)
    w = box[2] - box[0]
    d.text(((W - w) / 2 - box[0], y), text, font=font, fill=fill)


def main():
    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)

    tile = 168
    draw_mark(d, (W - tile) // 2, 92, tile)

    name_font = ImageFont.truetype(str(SERIF_BOLD), 96)
    centered(d, NAME, name_font, 318, INK)

    line_font = ImageFont.truetype(str(SERIF_REGULAR), 41)
    centered(d, LINE, line_font, 462, MUTED)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT, "PNG")
    print("wrote", OUT)


if __name__ == "__main__":
    main()
