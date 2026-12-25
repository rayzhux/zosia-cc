#!/usr/bin/env python3
"""
Regenerates ../type.json, the outline data the kinetic pages draw with.

You only need this to add a language or a letter. The site itself never runs it.

  pip install fonttools brotli uharfbuzz
  python3 kinetic/tools/build_type.py <folder with the font files>

Fonts (all SIL Open Font License, from github.com/google/fonts):
  ScienceGothic.ttf   ofl/sciencegothic      the site's one typeface
  NotoSansSC.ttf      ofl/notosanssc         Chinese
  Noto<Script>.ttf    ofl/notosans<script>   every other script

type.json holds:
  voices   the word for "we" in many languages, already shaped, as SVG paths
  glyphs   letters as TrueType quadratics at 3 widths x 3 weights, so the page
           can interpolate any width and weight itself
  han      Chinese characters, one path per stroke, so strokes can move alone
"""
import json, os, sys
import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.varLib.iup import iup_delta
from fontTools.varLib.models import normalizeLocation, piecewiseLinearMap, supportScalar

SRC = sys.argv[1] if len(sys.argv) > 1 else '.'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'type.json')
SG = 'ScienceGothic.ttf'

# word, language, font, width axis (None: the font has no width axis)
VOICES = [
    ('WE', 'English', SG, 120), ('我们', 'Chinese', 'NotoSansSC.ttf', None), ('MY', 'Polish', SG, 120),
    ('MË', 'Kashubian', SG, 100), ('ME', 'Finnish', SG, 140), ('NOUS', 'French', SG, 90),
    ('WIR', 'German', SG, 100), ('NOI', 'Italian', SG, 110), ('NOSOTROS', 'Spanish', SG, 70),
    ('NÓS', 'Portuguese', SG, 110), ('МЫ', 'Russian', SG, 110), ('МИ', 'Ukrainian', SG, 120),
    ('НИЕ', 'Bulgarian', SG, 90), ('БІЗ', 'Kazakh', SG, 100), ('БИД', 'Mongolian', SG, 90),
    ('VI', 'Swedish', SG, 140), ('WIJ', 'Dutch', SG, 110), ('ONS', 'Afrikaans', SG, 110),
    ('VIÐ', 'Icelandic', SG, 100), ('MES', 'Lithuanian', SG, 100), ('MĒS', 'Latvian', SG, 100),
    ('MEIE', 'Estonian', SG, 80), ('MI', 'Hungarian', SG, 140), ('BİZ', 'Turkish', SG, 110),
    ('NE', 'Albanian', SG, 140), ('GU', 'Basque', SG, 140), ('NI', 'Welsh', SG, 140),
    ('MUID', 'Irish', SG, 90), ('AĦNA', 'Maltese', SG, 80), ('SISI', 'Swahili', SG, 100),
    ('THINA', 'Zulu', SG, 80), ('MU', 'Hausa', SG, 130), ('KITA', 'Indonesian', SG, 90),
    ('TAYO', 'Tagalog', SG, 90), ('CHÚNG TA', 'Vietnamese', SG, 70), ('TĀTOU', 'Māori', SG, 80),
    ('KĀKOU', 'Hawaiian', SG, 80), ('ΕΜΕΙΣ', 'Greek', 'NotoSans.ttf', 100),
    ('私たち', 'Japanese', 'NotoJP.ttf', None), ('우리', 'Korean', 'NotoKR.ttf', None),
    ('نحن', 'Arabic', 'NotoArabic.ttf', 100), ('ما', 'Persian', 'NotoArabic.ttf', 100),
    ('ہم', 'Urdu', 'NotoArabic.ttf', 100), ('אנחנו', 'Hebrew', 'NotoHebrew.ttf', 100),
    ('हम', 'Hindi', 'NotoDevanagari.ttf', 100), ('हामी', 'Nepali', 'NotoDevanagari.ttf', 100),
    ('আমরা', 'Bengali', 'NotoBengali.ttf', 100), ('ਅਸੀਂ', 'Punjabi', 'NotoGurmukhi.ttf', 100),
    ('અમે', 'Gujarati', 'NotoGujarati.ttf', 100), ('நாம்', 'Tamil', 'NotoTamil.ttf', 100),
    ('మనం', 'Telugu', 'NotoTelugu.ttf', 100), ('ನಾವು', 'Kannada', 'NotoKannada.ttf', 100),
    ('നമ്മൾ', 'Malayalam', 'NotoMalayalam.ttf', 100), ('අපි', 'Sinhala', 'NotoSinhala.ttf', 100),
    ('เรา', 'Thai', 'NotoThai.ttf', 100), ('ເຮົາ', 'Lao', 'NotoLao.ttf', 100),
    ('យើង', 'Khmer', 'NotoKhmer.ttf', 100), ('ჩვენ', 'Georgian', 'NotoGeorgian.ttf', 100),
    ('ՄԵՆՔ', 'Armenian', 'NotoArmenian.ttf', 100), ('እኛ', 'Amharic', 'NotoEthiopic.ttf', 100),
    ('ᐅᕙᒍᑦ', 'Inuktitut', 'NotoCanad.ttf', None),
]
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZŃ0123456789.,!?&'-ih"
HAN = '我们一人众'
WIDTHS, WEIGHTS = [50, 100, 200], [100, 400, 900]


class PathPen(BasePen):
    """Integer SVG path in a y-down, 1000-unit em."""
    def __init__(self, glyphs, scale, ox, oy):
        super().__init__(glyphs)
        self.d, self.scale, self.ox, self.oy = [], scale, ox, oy
        self.box = [1e9, 1e9, -1e9, -1e9]

    def pt(self, p):
        x, y = p[0] * self.scale + self.ox, -(p[1] * self.scale + self.oy)
        b = self.box
        b[0], b[1], b[2], b[3] = min(b[0], x), min(b[1], y), max(b[2], x), max(b[3], y)
        return f'{round(x)} {round(y)}'

    def _moveTo(self, p): self.d.append('M' + self.pt(p))
    def _lineTo(self, p): self.d.append('L' + self.pt(p))
    def _curveToOne(self, a, b, c): self.d.append(f'C{self.pt(a)} {self.pt(b)} {self.pt(c)}')
    def _qCurveToOne(self, a, b): self.d.append(f'Q{self.pt(a)} {self.pt(b)}')
    def _closePath(self): self.d.append('Z')


fonts = {}
def font(name):
    if name not in fonts:
        path = os.path.join(SRC, name)
        fonts[name] = hb.Face(hb.Blob.from_file_path(path)), TTFont(path)
    return fonts[name]


def shape(word, name, width):
    face, tt = font(name)
    axes = {'wght': 900, **({'wdth': width} if width else {})}
    f = hb.Font(face)
    f.set_variations(axes)
    buf = hb.Buffer()
    buf.add_str(word)
    buf.guess_segment_properties()
    hb.shape(f, buf, {'kern': True})
    glyphs, order, scale = tt.getGlyphSet(location=axes), tt.getGlyphOrder(), 1000 / face.upem
    x, d, box = 0, [], [1e9, 1e9, -1e9, -1e9]
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        pen = PathPen(glyphs, scale, (x + pos.x_offset) * scale, pos.y_offset * scale)
        glyphs[order[info.codepoint]].draw(pen)
        d += pen.d
        box = [min(box[0], pen.box[0]), min(box[1], pen.box[1]), max(box[2], pen.box[2]), max(box[3], pen.box[3])]
        x += pos.x_advance
    return ''.join(d), [round(v) for v in box]


def master(tt, gname, loc):
    """A glyph's raw points at a design-space location, straight from gvar."""
    pts, ctrl = tt['glyf']._getCoordinatesAndControls(gname, tt['hmtx'].metrics)
    pts = [tuple(p) for p in pts]
    axes = {a.axisTag: (a.minValue, a.defaultValue, a.maxValue) for a in tt['fvar'].axes}
    n = {k: piecewiseLinearMap(v, tt['avar'].segments[k]) for k, v in normalizeLocation(loc, axes).items()}
    out = [list(p) for p in pts]
    for var in tt['gvar'].variations[gname]:
        s = supportScalar(n, var.axes)
        if not s:
            continue
        delta = var.coordinates
        if None in delta:
            delta = iup_delta(delta, pts, ctrl.endPts)
        for i, q in enumerate(delta):
            out[i][0] += s * q[0]
            out[i][1] += s * q[1]
    return out


voices = []
for word, lang, name, width in VOICES:
    d, box = shape(word, name, width)
    voices.append({'w': word, 'l': lang, 'b': box, 'd': d})

_, sg = font(SG)
glyphs = {}
for ch in LETTERS:
    g = sg.getBestCmap()[ord(ch)]
    pts, ends, flags = sg['glyf'][g].getCoordinates(sg['glyf'])
    masters = []
    for weight in WEIGHTS:
        for width in WIDTHS:
            c = master(sg, g, {'wdth': width, 'wght': weight})
            n = len(pts)
            left, advance = c[n][0], c[n + 1][0] - c[n][0]
            masters.append([round(advance / 2)] + [round(v / 2) for p in c[:n] for v in (p[0] - left, p[1])])
    glyphs[ch] = {'e': list(ends), 'f': ''.join(str(f & 1) for f in flags), 'm': masters}

_, sc = font('NotoSansSC.ttf')
han = {}
for ch in HAN:
    pen = PathPen(sc.getGlyphSet(location={'wght': 900}), 1, 0, 0)
    pen.glyphSet[sc.getBestCmap()[ord(ch)]].draw(pen)
    strokes, cur = [], []
    for part in pen.d:
        cur.append(part)
        if part == 'Z':
            strokes.append(''.join(cur))
            cur = []
    han[ch] = {'b': [round(v) for v in pen.box], 's': strokes}

with open(OUT, 'w') as f:
    json.dump({'voices': voices, 'glyphs': glyphs, 'han': han, 'wd': WIDTHS, 'wg': WEIGHTS}, f, ensure_ascii=False, separators=(',', ':'))
print(f'{len(voices)} voices, {len(glyphs)} letters, {len(han)} characters, {os.path.getsize(OUT) // 1024} KB')
