#!/usr/bin/env python3
"""Build fonts/TaameyD-Shnayim.woff2 from fonts/Taamey_D.woff2 (Taamey D 1.2).

Modification: sheva na, qamats qatan, hataf qamats and yetiv are redrawn, at
their own codepoints.
- U+05C8 shevana, two solid rectangles upstream, becomes a sheva with two
  larger round dots. It fills the same box as upstream, so its clearance from
  neighbouring marks is unchanged.
- U+05C7 qamatsqatan (the kamatz pronounced "o") keeps its shape, with a
  slightly wider bar, a longer tail and a larger tip.
- U+05B3 xatafqamats (also pronounced "o"), and its ligature with meteg, use
  that same redrawn qamats. Their sheva and meteg are untouched.
- U+059A yetiv, the same outline as mahapakh upstream, becomes a thin hollow
  triangle lying on its side, as printed in a tikkun: blunt tip on the left,
  upright back on the right. Its left edge and top are where upstream had
  them, so vowels keep their clearance. Mahapakh U+05A4 is untouched.
Advances and all GPOS anchors are untouched, so mark attachment to base
letters is unchanged. Ordinary sheva U+05B0 and qamats U+05B8 are untouched.

Requires: pip install fonttools==4.69.1 brotli==1.2.1
Usage:    python3 tools/build-bold-mudgash.py [src.woff2] [out.woff2]
Defaults: fonts/Taamey_D.woff2 -> fonts/TaameyD-Shnayim.woff2

Taamey D is GPL-2.0 with the font-embedding exception; see fonts/FONT-NOTICE.txt
and fonts/MODIFICATION.txt. This script is the corresponding source for the
modification. The derivative family is named "Taamey D Shnayim" (the upstream
name is a reserved font name).
"""

import hashlib
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

# Font units, UPM 2048. The ordinary sheva has 140x164 dots.
SHEVA_NA_DOT = (192, 208)
SHEVA_NA_CENTERS = (-234, -522)

# Heights in the upstream qamatsqatan outline: bar top, bar bottom, where the
# tail starts to widen into the tip, and the bottom of the tip.
QAMATS_FROM_Y = (-184, -278, -460, -640)
QAMATS_TO_Y = (-184, -282, -512, -748)
QAMATS_BAR_SX = 1.15
QAMATS_TAIL_SX = 1.2
QAMATS_TIP_SX = 1.4

# Hataf qamats glyphs, whose qamats component becomes the redrawn qamatsqatan.
# The upstream qamatsqatan sits 10 units higher than qamats; DY levels the bars.
HATAF_QAMATS_GLYPHS = ("xatafqamats", "xatafqamats_meteg")
HATAF_QAMATS_DY = -10

# Outline (clockwise) and counter (counter-clockwise). Wider than the upstream
# yetiv box, growing to the right, away from the vowel under the same letter.
YETIV_CONTOURS = (
    ((294, -447), (-138, -347), (-138, -271), (294, -171)),
    ((-8, -309), (228, -364), (228, -254)),
)
STOCK_SHA256 = "34e415bd2a28d4d0d407aa2138a43a1a87d9519a6df39933ec05976051032b2c"
NEW_FAMILY = "Taamey D Shnayim"
NEW_PS_NAME = "TaameyD-Shnayim"
MOD_NOTICE = (
    " Modified for Shnayim Mikra (2026): U+05C8 shevana, U+05C7 "
    "qamatsqatan, U+05B3 xatafqamats and U+059A yetiv redrawn; see tools/build-bold-mudgash.py."
)


def draw_dot(pen, cy, width, height):
    rx, ry = width / 2, height / 2
    k = 0.41421356  # tan(22.5 deg): an ellipse from eight quadratic arcs
    unit = [(k, 1), (1, k), (1, -k), (k, -1), (-k, -1), (-1, -k), (-1, k), (-k, 1)]
    pen.qCurveTo(*[(round(x * rx), round(cy + y * ry)) for x, y in unit], None)
    pen.closePath()


def shevana_glyph():
    pen = TTGlyphPen(None)
    for cy in SHEVA_NA_CENTERS:
        draw_dot(pen, cy, *SHEVA_NA_DOT)
    return pen.glyph()


def reshape_qamats(x, y):
    neck = QAMATS_FROM_Y[2]
    if y <= neck:
        sx = QAMATS_TAIL_SX if y == neck else QAMATS_TIP_SX
    else:
        sx = QAMATS_BAR_SX if abs(x) > 100 else QAMATS_TAIL_SX
    for i in range(3):
        if y >= QAMATS_FROM_Y[i + 1] or i == 2:
            y0, y1 = QAMATS_FROM_Y[i:i + 2]
            t0, t1 = QAMATS_TO_Y[i:i + 2]
            return round(x * sx), round(t0 + (y - y0) * (t1 - t0) / (y1 - y0))


def qamatsqatan_glyph(font):
    """Reshapes the outline point by point, so its curves are preserved."""
    recorded = RecordingPen()
    font.getGlyphSet()["qamatsqatan"].draw(recorded)
    pen = TTGlyphPen(None)
    for op, args in recorded.value:
        getattr(pen, op)(*[reshape_qamats(*point) for point in args])
    return pen.glyph()


def hataf_qamats_glyph(font, name):
    """Swaps the qamats component only; the sheva (and meteg) stay in place."""
    glyph = font["glyf"][name]
    (qamats,) = [c for c in glyph.components if c.glyphName == "qamats"]
    qamats.glyphName = "qamatsqatan"
    qamats.y += HATAF_QAMATS_DY
    return glyph


def yetiv_glyph():
    pen = TTGlyphPen(None)
    for start, *points in YETIV_CONTOURS:
        pen.moveTo(start)
        for point in points:
            pen.lineTo(point)
        pen.closePath()
    return pen.glyph()


def rename_family(font):
    name_table = font["name"]
    for record in list(name_table.names):
        value = record.toUnicode()
        platform = (record.platformID, record.platEncID, record.langID)
        if record.nameID == 1 and value == "Taamey D":
            name_table.setName(NEW_FAMILY, 1, *platform)
        elif record.nameID == 4 and value == "Taamey D":
            name_table.setName(NEW_FAMILY, 4, *platform)
        elif record.nameID == 6 and value == "Taamey_D":
            name_table.setName(NEW_PS_NAME, 6, *platform)
        elif record.nameID == 0:
            name_table.setName(value + MOD_NOTICE, 0, *platform)
    for platform in [(3, 1, 0x409), (1, 0, 0)]:
        name_table.setName(NEW_FAMILY, 16, *platform)
        name_table.setName("Medium", 17, *platform)
        name_table.setName("Shnayim1.0;TaameyD-Shnayim;2026", 3, *platform)


def main():
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("fonts/Taamey_D.woff2")
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("fonts/TaameyD-Shnayim.woff2")

    digest = hashlib.sha256(src.read_bytes()).hexdigest()
    if digest != STOCK_SHA256:
        raise SystemExit(f"unexpected input font SHA-256 {digest} (expected {STOCK_SHA256})")

    # Keep the upstream timestamp, so a rebuild is byte-for-byte reproducible.
    font = TTFont(src, recalcTimestamp=False)
    font.flavor = "woff2"
    cmap = font.getBestCmap()
    glyf = font["glyf"]
    assert cmap[0x05C8] == "shevana" and cmap[0x05C7] == "qamatsqatan"
    assert cmap[0x059A] == "yetiv" and cmap[0x05B3] == "xatafqamats"

    hmtx = font["hmtx"]
    redrawn = [
        ("shevana", shevana_glyph()),
        ("qamatsqatan", qamatsqatan_glyph(font)),
        ("yetiv", yetiv_glyph()),
        *((name, hataf_qamats_glyph(font, name)) for name in HATAF_QAMATS_GLYPHS),
    ]
    for name, glyph in redrawn:
        glyf[name] = glyph
        glyph.recalcBounds(glyf)
        advance, _lsb = hmtx[name]
        hmtx[name] = (advance, glyph.xMin)
        print(f"{name}: bbox ({glyph.xMin},{glyph.yMin},{glyph.xMax},{glyph.yMax})")

    rename_family(font)
    dst.parent.mkdir(parents=True, exist_ok=True)
    font.save(dst)
    out_digest = hashlib.sha256(dst.read_bytes()).hexdigest()
    print(f"wrote {dst} ({dst.stat().st_size} bytes, sha256 {out_digest})")


if __name__ == "__main__":
    main()
