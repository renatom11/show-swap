"""Makes src/lib/day-art/type.ts: the outlines of Archivo's letters in the three cuts the day poster uses, so that its picture
needs no font on the phone. Run it only to change a cut or add letters:

  python3 -m venv venv && venv/bin/pip install fonttools brotli
  venv/bin/python scripts/day-type.py <archivo woff2 files, e.g. .next/dev/static/media/*.woff2> > src/lib/day-art/type.ts

Archivo is (c) The Archivo Project Authors, SIL Open Font License 1.1. A variable file with the wght and wdth axes is needed.
"""
import json
import sys
import unicodedata
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

CUTS = {"display": {"wght": 850, "wdth": 118}, "body": {"wght": 620, "wdth": 100}, "narrow": {"wght": 800, "wdth": 80}}
WANTED = [*range(0x20, 0x7F), *range(0xA1, 0x180), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2192, 0x2116]
KERNED = [chr(c) for c in range(0x21, 0x7F)] + ["’", "“", "”", "é"]


class Relative(BasePen):
    """Path data with relative steps and whole font units, y pointing down."""

    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.out, self.at = [], (0, 0)

    def step(self, letter, *points):
        pts = [(round(x), -round(y)) for x, y in points]
        text = ""
        for x, y in pts:
            for n in (x - self.at[0], y - self.at[1]):
                text += f"{'' if n < 0 or not text else ' '}{n}"
        self.out.append(letter + text)
        self.at = pts[-1]

    def _moveTo(self, p): self.step("m", p); self.start = self.at
    def _lineTo(self, p): self.step("l", p)
    def _qCurveToOne(self, a, b): self.step("q", a, b)
    def _curveToOne(self, a, b, c): self.step("c", a, b, c)
    def _closePath(self): self.out.append("z"); self.at = self.start


def kerning(font, names):
    """{(left, right): units} from the pair adjustments of the kern feature."""
    pairs, gpos = {}, font["GPOS"].table
    lookups = {i for f in gpos.FeatureList.FeatureRecord if f.FeatureTag == "kern" for i in f.Feature.LookupListIndex}
    for i in sorted(lookups):
        for sub in gpos.LookupList.Lookup[i].SubTable:
            sub = getattr(sub, "ExtSubTable", sub)
            if sub.LookupType != 2:
                continue
            covered = set(sub.Coverage.glyphs)
            for a in names:
                if a not in covered:
                    continue
                if sub.Format == 1:
                    for r in sub.PairSet[sub.Coverage.glyphs.index(a)].PairValueRecord:
                        if r.SecondGlyph in names and r.Value1:
                            pairs.setdefault((a, r.SecondGlyph), r.Value1.XAdvance if hasattr(r.Value1, "XAdvance") else 0)
                else:
                    row = sub.Class1Record[sub.ClassDef1.classDefs.get(a, 0)]
                    for b in names:
                        v = row.Class2Record[sub.ClassDef2.classDefs.get(b, 0)].Value1
                        if v and getattr(v, "XAdvance", 0):
                            pairs.setdefault((a, b), v.XAdvance)
    return pairs


def beside(glyph):
    """A letter stands next to the ones made from it ("e", "é", "ē"): gzip then keeps the outline once, which is 10 KB less in the Worker."""
    return unicodedata.normalize("NFD", glyph[0])[0], glyph[0]


cuts = {}
for name, axes in CUTS.items():
    glyphs, kern = {}, {}
    for path in sys.argv[1:]:
        font = instantiateVariableFont(TTFont(path), axes)
        assert font["head"].unitsPerEm == 1000
        cmap, shapes = font.getBestCmap(), font.getGlyphSet()
        for c in WANTED:
            if c in cmap and chr(c) not in glyphs:
                pen = Relative(shapes)
                shapes[cmap[c]].draw(pen)
                glyphs[chr(c)] = [round(shapes[cmap[c]].width), "".join(pen.out)]
        if ord("A") in cmap:
            names = {cmap[ord(c)]: c for c in KERNED if ord(c) in cmap}
            for (a, b), v in kerning(font, names).items():
                if abs(v) >= 6:
                    kern.setdefault(names[a], {}).setdefault(round(v), []).append(names[b])
    # left letter -> "units:letters" groups
    kern = {a: [[v, "".join(sorted(bs))] for v, bs in sorted(g.items())] for a, g in sorted(kern.items())}
    cuts[name] = {"glyphs": dict(sorted(glyphs.items(), key=beside)), "kern": kern}

print("// Made by scripts/day-type.py. Do not edit. Outlines of Archivo, (c) The Archivo Project Authors, SIL Open Font License 1.1.")
print("export type Cut = \"display\" | \"body\" | \"narrow\";")
print("/** 1000 units to the letter's height. glyphs: how far to move on, and the outline from the baseline. kern: left letter -> [units, right letters]. */")
print("export interface CutData { glyphs: Record<string, [advance: number, outline: string]>; kern: Record<string, [units: number, rights: string][]> }")
print("export const TYPE = JSON.parse(")
print("  " + json.dumps(json.dumps(cuts, ensure_ascii=False, separators=(",", ":")), ensure_ascii=False) + ",")
print(") as Record<Cut, CutData>;")
