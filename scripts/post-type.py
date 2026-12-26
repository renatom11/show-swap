"""Makes src/lib/post-art/type.ts: the outlines of Archivo in the three cuts that pictures are lettered in. Only the server needs them,
to draw link previews; a phone uses the page's own font. Run it only to change a cut or add letters:

  python3 -m venv venv && venv/bin/pip install fonttools brotli
  venv/bin/python scripts/post-type.py <archivo woff2 files, e.g. .next/static/media/*.woff2> > src/lib/post-art/type.ts

Archivo is (c) The Archivo Project Authors, SIL Open Font License 1.1. The files need the wght and wdth axes.
"""
import json
import sys
import unicodedata
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

# Widths a canvas can ask for by name (semi-expanded, normal, condensed), so that both ways of drawing give the same letters.
CUTS = {"display": {"wght": 850, "wdth": 112.5}, "body": {"wght": 620, "wdth": 100}, "narrow": {"wght": 800, "wdth": 75}}
WANTED = [*range(0x20, 0x7F), *range(0xC0, 0x100), *map(ord, "¡¿°£€·×–—‘’“”•…→ĀāĆćČčĎďĐđĒēĘęĚěĞğĪīİıŁłŃńŇňŌōŐőŒœŘřŚśŞşŠšŤťŪūŮůŰűŹźŻżŽž№™®")]
KERNED = [chr(c) for c in range(0x21, 0x7F)] + ["’", "é"]


class Outline(BasePen):
    """Whole font units, y down: m x y, l x y, q cx cy x y, each relative to the point before."""

    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.out, self.at = [], (0, 0)

    def step(self, letter, *points):
        nums = []
        for x, y in points:
            p = (round(x), -round(y))
            nums += [p[0] - self.at[0], p[1] - self.at[1]]
            if len(points) == 1 or (x, y) == points[-1]:
                self.at = p
        self.out.append(letter + " ".join(map(str, nums)))

    def _moveTo(self, p): self.step("m", p)
    def _lineTo(self, p): self.step("l", p)
    def _qCurveToOne(self, a, b): self.step("q", a, b)
    def _curveToOne(self, a, b, c): raise SystemExit("cubic outlines are not expected in this font")
    def _closePath(self): pass


def kerning(font, names):
    pairs, gpos = {}, font["GPOS"].table
    lookups = sorted({i for f in gpos.FeatureList.FeatureRecord if f.FeatureTag == "kern" for i in f.Feature.LookupListIndex})
    for i in lookups:
        for sub in gpos.LookupList.Lookup[i].SubTable:
            sub = getattr(sub, "ExtSubTable", sub)
            if sub.LookupType != 2:
                continue
            covered = sub.Coverage.glyphs
            for a in names:
                if a not in covered:
                    continue
                if sub.Format == 1:
                    for r in sub.PairSet[covered.index(a)].PairValueRecord:
                        if r.SecondGlyph in names:
                            pairs.setdefault((a, r.SecondGlyph), getattr(r.Value1, "XAdvance", 0) if r.Value1 else 0)
                else:
                    row = sub.Class1Record[sub.ClassDef1.classDefs.get(a, 0)]
                    for b in names:
                        v = getattr(row.Class2Record[sub.ClassDef2.classDefs.get(b, 0)].Value1, "XAdvance", 0)
                        if v:
                            pairs.setdefault((a, b), v)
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
                pen = Outline(shapes)
                shapes[cmap[c]].draw(pen)
                glyphs[chr(c)] = [round(shapes[cmap[c]].width), "".join(pen.out)]
        if ord("A") in cmap:
            names = {cmap[ord(c)]: c for c in KERNED if ord(c) in cmap}
            for (a, b), v in kerning(font, names).items():
                if abs(v) >= 10:
                    kern.setdefault(names[a], {}).setdefault(round(v), []).append(names[b])
    kern = {a: [[v, "".join(sorted(bs))] for v, bs in sorted(g.items())] for a, g in sorted(kern.items())}
    cuts[name] = {"glyphs": dict(sorted(glyphs.items(), key=beside)), "kern": kern}

# The body cut is the poster's too: only the letters that one has not are written out here.
day = open("src/lib/day-art/type.ts", encoding="utf8").read()
day = json.loads(json.loads(day[day.index("JSON.parse(") + 11:day.rindex(") as Record")].strip().rstrip(",")))
cuts["body"]["glyphs"] = {c: g for c, g in cuts["body"]["glyphs"].items() if c not in day["body"]["glyphs"]}

print("// Made by scripts/post-type.py. Do not edit. Outlines of Archivo, (c) The Archivo Project Authors, SIL Open Font License 1.1.")
print('import { TYPE as DAY } from "@/lib/day-art/type";')
print('import type { Cut } from "./pen";')
print("/** 1000 units to the letter's height. glyphs: how far to move on, and the outline from the baseline. kern: left letter -> [units, right letters]. */")
print("export interface CutData { glyphs: Record<string, [advance: number, outline: string]>; kern: Record<string, [units: number, rights: string][]> }")
print("const OWN = JSON.parse(")
print("  " + json.dumps(json.dumps(cuts, ensure_ascii=False, separators=(",", ":")), ensure_ascii=False) + ",")
print(") as Record<Cut, CutData>;")
print("/** The body cut's letters are the day poster's, once for both. */")
print("export const TYPE: Record<Cut, CutData> = { ...OWN, body: { ...OWN.body, glyphs: { ...DAY.body.glyphs, ...OWN.body.glyphs } } };")
