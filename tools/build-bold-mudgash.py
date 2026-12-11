#!/usr/bin/env python3
"""Build fonts/TaameyD-Shnayim.woff2 from fonts/Taamey_D.woff2 (Taamey D 1.2).

Modification: the mudgash glyphs and qamats qatan are made bolder.
- U+05C8 shevana is a composite of two `shevana.rectangle` bars; that leaf
  glyph (used nowhere else) is expanded by DX/DY units on every side, and
  the two components are pitched DY-inward-outward (PITCH) so the inter-bar
  gap stays readable at small sizes.
- U+05C9 dageshxazaq (a single rectangle, shared by the precomposed
  *.xazaq glyphs) is expanded by the same DX/DY.
- U+05C7 qamatsqatan (the kamatz pronounced "o") is scaled about its
  bbox center (QAMATS_SX x QAMATS_SY) so it is visibly bolder/larger than
  regular qamats U+05B8, which is untouched.
Centers, advances and all GPOS anchors are untouched, so mark attachment
to base letters is unchanged; only stroke weight (and, for qamatsqatan,
overall mark size) grows.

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

DX = 38   # horizontal expansion per side (font units, UPM 2048)
DY = 20   # vertical expansion per side
PITCH = 15  # extra separation between the shevana bars
QAMATS_SX = 1.75  # qamatsqatan horizontal scale about its bbox center
QAMATS_SY = 1.75  # qamatsqatan vertical scale about its bbox center
STOCK_SHA256 = "34e415bd2a28d4d0d407aa2138a43a1a87d9519a6df39933ec05976051032b2c"
NEW_FAMILY = "Taamey D Shnayim"
NEW_PS_NAME = "TaameyD-Shnayim"
MOD_NOTICE = (
    " Modified for Shnayim Mikra (2026): mudgash glyphs U+05C8/U+05C9 "
    f"expanded by {DX}/{DY} units with {PITCH}-unit bar pitch, and "
    f"U+05C7 qamatsqatan scaled {QAMATS_SX}x{QAMATS_SY}; see "
    "tools/build-bold-mudgash.py."
)


def expand_glyph(name, glyph, glyf, dx, dy):
    """Expand every contour of a simple glyph outward by dx/dy per side."""
    coords, end_pts, _flags = glyph.getCoordinates(glyf)
    pts = [list(p) for p in coords]
    contours = []
    start = 0
    for end in end_pts:
        contour = pts[start:end + 1]
        xs = [p[0] for p in contour]
        ys = [p[1] for p in contour]
        cx = (min(xs) + max(xs)) / 2
        cy = (min(ys) + max(ys)) / 2
        for p in contour:
            p[0] = round(p[0] + dx if p[0] > cx else p[0] - dx) if p[0] != cx else p[0]
            p[1] = round(p[1] + dy if p[1] > cy else p[1] - dy) if p[1] != cy else p[1]
        contours.append([tuple(p) for p in contour])
        start = end + 1

    pen = TTGlyphPen(None)
    for contour in contours:
        pen.moveTo(contour[0])
        for point in contour[1:]:
            pen.lineTo(point)
        pen.closePath()
    new_glyph = pen.glyph()
    glyf[name] = new_glyph
    new_glyph.recalcBounds(glyf)
    return new_glyph


def scale_glyph(name, glyph, glyf, font, sx, sy):
    """Scale all outline points about the glyph bbox center by (sx, sy).

    Goes through a RecordingPen so curve segment types (on/off-curve
    points of the kamatz stem hook) are preserved exactly.
    """
    cx = (glyph.xMin + glyph.xMax) / 2
    cy = (glyph.yMin + glyph.yMax) / 2

    def xform(arg):
        if isinstance(arg, tuple) and len(arg) == 2 and all(isinstance(v, (int, float)) for v in arg):
            return (round(cx + (arg[0] - cx) * sx), round(cy + (arg[1] - cy) * sy))
        if isinstance(arg, tuple):
            return tuple(xform(a) for a in arg)
        return arg

    recorded = RecordingPen()
    font.getGlyphSet()[name].draw(recorded)
    scaled = RecordingPen()
    scaled.value = [(op, tuple(xform(a) for a in args)) for op, args in recorded.value]
    pen = TTGlyphPen(None)
    scaled.replay(pen)
    new_glyph = pen.glyph()
    glyf[name] = new_glyph
    new_glyph.recalcBounds(glyf)
    return new_glyph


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

    font = TTFont(src)
    font.flavor = "woff2"
    cmap = font.getBestCmap()
    glyf = font["glyf"]
    assert cmap[0x05C8] == "shevana" and cmap[0x05C9] == "dageshxazaq" and cmap[0x05C7] == "qamatsqatan"
    shevana = glyf["shevana"]
    assert shevana.isComposite() and len(shevana.components) == 2
    assert all(c.glyphName == "shevana.rectangle" for c in shevana.components)

    leaf = expand_glyph("shevana.rectangle", glyf["shevana.rectangle"], glyf, DX, DY)
    block = expand_glyph("dageshxazaq", glyf["dageshxazaq"], glyf, DX, DY)
    qatan = scale_glyph("qamatsqatan", glyf["qamatsqatan"], glyf, font, QAMATS_SX, QAMATS_SY)

    # Pitch the two shevana bars apart by PITCH each (components are ordered
    # lower bar first, upper bar second in the stock font).
    shevana.components[0].y -= PITCH
    shevana.components[1].y += PITCH
    shevana.recalcBounds(glyf)

    hmtx = font["hmtx"]
    for name, glyph in [("shevana.rectangle", leaf), ("shevana", shevana),
                        ("dageshxazaq", block), ("qamatsqatan", qatan)]:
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
