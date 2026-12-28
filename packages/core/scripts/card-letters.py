#!/usr/bin/env python3
"""Writes src/card/letters.data.ts: the outlines of Rubik's letters, for the pictures the server draws by itself.

  pip install fonttools brotli
  python3 -I scripts/card-letters.py ../../node_modules/@fontsource-variable/rubik/files > src/card/letters.data.ts

Rubik is the app's font for headings and amounts (SIL Open Font License 1.1, its text comes with the npm package
@fontsource-variable/rubik). Taken from it: one weight of all the Latin and Cyrillic letters, and a bolder one of what an
amount is written with.

The data is text, a line for each letter, so that nothing has to be unpacked before a letter is looked up: the letter
itself, then numbers as source maps write them (base 64, five bits a character, the sign in the lowest bit). First the
advance; then, for a letter made of others (an accent over a letter), a nought, how many there are, and which, each with
where it stands; or how many outlines there are, and for each how many points and the points: how far across from the
last one, times two, and one more where the outline passes through the point (it bends towards the others), and how far
up. Everything in five hundredths of the letter's height. Lines that begin with a tab are kerning: the first letter,
then for each distance the letters it stands before.
"""
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext"]
STEP = 2             # units of the font in one of ours: it has a thousand in the height of a letter
TEXT, SUMS = 600, 700
AMOUNT = "0123456789.,'’-−+%\u00a0\u202f " + "ABCDEFGHIJKLMNOPQRSTUVWXYZ" + "$£¥€₪₮₴₸₹₽"
KERNED = 10          # less than that is not seen
BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"


def number(value: int) -> str:
    value = (-value << 1 | 1) if value < 0 else value << 1
    out = ""
    while True:
        digit, value = value & 31, value >> 5
        out += BASE64[digit | (32 if value else 0)]
        if not value:
            return out


def scaled(value: float) -> int:
    return round(value / STEP)


def outline(glyph, glyf) -> str:
    coords, ends, flags = glyph.getCoordinates(glyf)
    out, start, at = number(len(ends)), 0, (0, 0)
    for end in ends:
        out += number(end - start + 1)
        for i in range(start, end + 1):
            point = (scaled(coords[i][0]), scaled(coords[i][1]))
            out += number((point[0] - at[0]) * 2 + (flags[i] & 1)) + number(point[1] - at[1])
            at = point
        start = end + 1
    return out


def kerning(font, cmap) -> dict:
    """The distances between plain letters: with an accent the same distance can be too little."""
    wanted = {}
    for code, name in cmap.items():
        wanted.setdefault(name, []).append(chr(code))
    gpos = font["GPOS"].table
    lookups = {i for record in gpos.FeatureList.FeatureRecord if record.FeatureTag == "kern" for i in record.Feature.LookupListIndex}
    found = {}
    for i in sorted(lookups):
        seen = {}
        for table in gpos.LookupList.Lookup[i].SubTable:
            covered = {name: at for at, name in enumerate(table.Coverage.glyphs)}
            for first in wanted.keys() & covered.keys():
                if table.Format == 1:
                    for record in table.PairSet[covered[first]].PairValueRecord:
                        if record.SecondGlyph in wanted:
                            seen.setdefault((first, record.SecondGlyph), getattr(record.Value1, "XAdvance", 0) or 0)
                else:
                    row = table.Class1Record[table.ClassDef1.classDefs.get(first, 0)].Class2Record
                    for second in wanted:
                        value = row[table.ClassDef2.classDefs.get(second, 0)].Value1
                        seen.setdefault((first, second), getattr(value, "XAdvance", 0) or 0)
        for pair, value in seen.items():
            found[pair] = found.get(pair, 0) + value
    return {(a, b): value for (first, second), value in found.items() for a in wanted[first] for b in wanted[second]}


def plain(letter: str) -> bool:
    import unicodedata
    return unicodedata.normalize("NFD", letter) == letter


def letters(folder: str, weight: int, only: str | None) -> list[str]:
    lines, pairs, spare = {}, {}, 0xE000
    for name in SETS:
        font = TTFont(f"{folder}/rubik-{name}-wght-normal.woff2")
        font = instancer.instantiateVariableFont(font, {"wght": weight})
        cmap = {code: glyph for code, glyph in font.getBestCmap().items() if only is None or chr(code) in only}
        glyf, widths = font["glyf"], font["hmtx"]
        # What a letter is made of has a line of its own: under the letter it is, or under a private one.
        known = {}
        for code, glyph in cmap.items():
            known.setdefault(glyph, chr(code))

        def line(letter: str, glyph_name: str) -> None:
            nonlocal spare
            if letter in lines:
                return
            lines[letter] = ""
            glyph, head = glyf[glyph_name], number(scaled(widths[glyph_name][0]))
            if glyph.isComposite() and all(not hasattr(part, "transform") and hasattr(part, "x") for part in glyph.components):
                parts = ""
                for part in glyph.components:
                    if part.glyphName not in known:
                        known[part.glyphName] = chr(spare)
                        spare += 1
                    line(known[part.glyphName], part.glyphName)
                    parts += known[part.glyphName] + number(scaled(part.x)) + number(scaled(part.y))
                lines[letter] = head + number(0) + number(len(glyph.components)) + parts
            elif glyph.numberOfContours == 0:
                lines[letter] = head + number(0) + number(0)
            else:
                lines[letter] = head + outline(glyph, glyf)

        for code, glyph in cmap.items():
            line(chr(code), glyph)
        for (a, b), value in kerning(font, cmap).items():
            if abs(value) >= KERNED and plain(a) and plain(b):
                pairs.setdefault(a, {}).setdefault(scaled(value), []).append(b)
    out = [letter + data for letter, data in lines.items()]
    for first, rows in pairs.items():
        out.append("\t" + first + "".join(number(value) + "".join(sorted(set(seconds))) + "\t" for value, seconds in sorted(rows.items())))
    return out


def main() -> None:
    folder = sys.argv[1]
    import json
    text = lambda lines: json.dumps("\n" + "\n".join(lines) + "\n", ensure_ascii=False).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    print("// Written by scripts/card-letters.py from the font Rubik (SIL Open Font License 1.1, https://github.com/googlefonts/rubik).")
    print("// What stands in it is told there.")
    print("/* eslint-disable */")
    print(f"export const TEXT_LETTERS =\n  {text(letters(folder, TEXT, None))};")
    print(f"export const SUM_LETTERS =\n  {text(letters(folder, SUMS, AMOUNT))};")


main()
