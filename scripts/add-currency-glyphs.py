"""Adds the UAE dirham sign (U+20C3) and Saudi riyal sign (U+20C1) to the app fonts.

Both signs are newer than the bundled fonts and most Android system fonts, so without this
they render as empty boxes. Each sign is scaled to the height of the font's own rupee sign
and placed on the same baseline, so amounts line up in every currency.

Run from the repo root:  python3 scripts/add-currency-glyphs.py
Safe to run again: a font that already has both signs is left alone.
Sources and licences: scripts/currency-glyphs/.
"""
import glob
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent
DIRHAM, RIYAL = 0x20C3, 0x20C1
RUPEE = 0x20B9
SOURCES = {
    DIRHAM: {'regular': ROOT / 'currency-glyphs/dirham-sans.ttf', 'bold': ROOT / 'currency-glyphs/dirham-sans.ttf'},
    RIYAL: {'regular': ROOT / 'currency-glyphs/saudi_riyal-regular.ttf', 'bold': ROOT / 'currency-glyphs/saudi_riyal-bold.ttf'},
}
NAMES = {DIRHAM: 'uni20C3', RIYAL: 'uni20C1'}


def bounds(font, name):
    pen = BoundsPen(font.getGlyphSet())
    font.getGlyphSet()[name].draw(pen)
    return pen.bounds


def add_sign(target, codepoint, source_path):
    source = TTFont(source_path)
    source_name = source.getBestCmap()[codepoint]
    sx0, sy0, sx1, sy1 = bounds(source, source_name)
    rupee = target.getBestCmap()[RUPEE]
    tx0, ty0, tx1, ty1 = bounds(target, rupee)
    rupee_advance, rupee_lsb = target['hmtx'][rupee]

    # Same height and baseline as the rupee sign; side bearings copied from it.
    scale = (ty1 - ty0) / (sy1 - sy0)
    width = (sx1 - sx0) * scale
    right_bearing = rupee_advance - rupee_lsb - (tx1 - tx0)
    dx = rupee_lsb - sx0 * scale
    dy = ty0 - sy0 * scale

    pen = TTGlyphPen(None)
    source.getGlyphSet()[source_name].draw(TransformPen(pen, (scale, 0, 0, scale, dx, dy)))
    glyph = pen.glyph()

    name = NAMES[codepoint]
    order = target.getGlyphOrder()
    if name not in order:
        target.setGlyphOrder(order + [name])
    target['glyf'][name] = glyph
    glyph.recalcBounds(target['glyf'])
    target['hmtx'][name] = (round(rupee_lsb + width + right_bearing), glyph.xMin)
    for table in target['cmap'].tables:
        if table.isUnicode():
            table.cmap[codepoint] = name
    target['maxp'].numGlyphs = len(target.getGlyphOrder())


def main():
    for path in sorted(glob.glob(str(ROOT.parent / 'mobile/assets/fonts/*.ttf'))):
        font = TTFont(path)
        cmap = font.getBestCmap()
        if DIRHAM in cmap and RIYAL in cmap:
            print(f'{Path(path).name}: already has both signs')
            continue
        weight = 'bold' if font['OS/2'].usWeightClass >= 600 else 'regular'
        for codepoint in (DIRHAM, RIYAL):
            if codepoint not in cmap:
                add_sign(font, codepoint, SOURCES[codepoint][weight])
        font.save(path)
        print(f'{Path(path).name}: added dirham and riyal signs ({weight})')


if __name__ == '__main__':
    main()
