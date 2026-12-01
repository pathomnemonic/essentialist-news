#!/usr/bin/env python3
"""Generate the PWA icon PNGs with the standard library only.

Motif: three horizontal bars of decreasing width — headlines, filtered —
on a dusk navy ground; the shortest bar carries the soft sky accent.
The same motif is drawn by hand in favicon.svg and in assets/logo.svg;
keep them in step. Colors are the iteration 3 blue system.

Iteration 4: the tile's corners are rounded (radius 24 percent of the
canvas, as in favicon.svg), so the mark sits softly in the system.
Pixels outside the rounded tile are transparent, which is why the
PNGs are RGBA. The exports carry a subtle lighter outline along the
rounded edge: the navy tile is deep, so on a pure black ground its
edge would vanish. The outline lives in the exports only; the logo
SVGs keep the plain tile.
"""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "icons"
WEB = OUT.parent
INK = (11, 30, 63)       # dusk navy tile, #0b1e3f
PAPER = (242, 247, 253)  # rules, #f2f7fd
ACCENT = (138, 180, 255)  # soft sky, #8ab4ff
OUTLINE = (70, 100, 143)  # #46648f


def png_bytes(size, draw):
    rows = []
    for y in range(size):
        row = bytearray(b"\x00")
        for x in range(size):
            row += bytes(draw(x, y))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def make(size, scale):
    # Bars live in a centered box of `scale` fraction of the canvas.
    box = size * scale
    off = (size - box) / 2
    bars = []  # (y0, y1, width fraction, color)
    heights = [0.16, 0.16, 0.16]
    gap = 0.11
    y = off + box * 0.14
    widths = [0.86, 0.62, 0.38]
    for i, h in enumerate(heights):
        color = ACCENT if i == 2 else PAPER
        bars.append((y, y + box * h, box * widths[i], color))
        y += box * (h + gap)

    def draw(x, yy):
        # Signed distance to the rounded tile (negative inside). The
        # tile fills the canvas; its corners round at 24 percent.
        r = size * 0.24
        px, py = x + 0.5, yy + 0.5
        qx = abs(px - size / 2) - (size / 2 - r)
        qy = abs(py - size / 2) - (size / 2 - r)
        d = math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r
        if d > 0:
            return (0, 0, 0, 0)
        edge = max(1.0, size * 0.0075)
        if d > -edge:
            return OUTLINE + (255,)
        for y0, y1, w, color in bars:
            if y0 <= yy < y1 and off <= x < off + w:
                return color + (255,)
        return INK + (255,)

    return png_bytes(size, draw)


def ico_bytes(images):
    """Pack PNG renders into one ICO container. ``images`` is a list of
    (size, png_data). PNG entries inside ICO are supported by every
    current browser and by Windows Vista and later."""
    header = struct.pack("<HHH", 0, 1, len(images))
    entries = b""
    offset = 6 + 16 * len(images)
    for size, data in images:
        entries += struct.pack(
            "<BBBBHHII",
            size if size < 256 else 0, size if size < 256 else 0,
            0, 0, 1, 32, len(data), offset)
        offset += len(data)
    return header + entries + b"".join(data for _, data in images)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, size, scale in [
        ("icon-192.png", 192, 1.0),
        ("icon-512.png", 512, 1.0),
        ("icon-maskable-512.png", 512, 0.78),  # safe-zone padding
        ("apple-touch-icon.png", 180, 1.0),
    ]:
        (OUT / name).write_bytes(make(size, scale))
        print("wrote", OUT / name)
    ico = ico_bytes([(s, make(s, 1.0)) for s in (16, 32, 48)])
    (WEB / "favicon.ico").write_bytes(ico)
    print("wrote", WEB / "favicon.ico")


if __name__ == "__main__":
    main()
