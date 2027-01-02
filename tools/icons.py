# Makes css/icons.woff2: the line icons of the app's looks, from Lucide (ISC licence: css/icons.LICENSE.txt).
# Each is where the emoji it stands for is (so the app's words stay as they are), and from U+E000 on (for css/looks.css).
# Run: python3 tools/icons.py <the folder of lucide-static's font: lucide.ttf, codepoints.json>   (needs: pip install fonttools brotli)
import json, os, sys
from fontTools.ttLib import TTFont
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

ICONS = [  # (the order is the order from U+E000: add new ones at the end)
    ('📅', 'calendar'), ('👥', 'users'), ('📄', 'file-text'), ('✎', 'pencil'), ('＋', 'plus'), ('🏗', 'building-2'), ('🔍🔎', 'search'), ('🎙', 'mic'), ('📷', 'camera'), ('🎧', 'headphones'),
    ('↶', 'undo-2'), ('↷', 'redo-2'), ('⋯', 'ellipsis'), ('☁', 'cloud'), ('📎', 'paperclip'), ('✉', 'mail'), ('📁', 'folder'), ('📂', 'folder-open'), ('🗑', 'trash-2'), ('✏', 'pencil-line'),
    ('⇪', 'upload'), ('⤓', 'download'), ('🔒', 'lock'), ('⌨', 'keyboard'), ('✍', 'pen-line'), ('🗂', 'layers'), ('🗒', 'notebook-text'), ('🔗', 'link'), ('📝', 'notebook-pen'), ('⚙', 'settings'),
    ('👤', 'user'), ('🗺', 'map'), ('🖥', 'monitor'), ('🏢', 'building'), ('🏷', 'tag'), ('⚡', 'zap'), ('📋', 'clipboard-list'), ('⏱', 'timer'), ('☕', 'coffee'), ('💬', 'message-square'),
    ('📞', 'phone'), ('📕📙', 'book'), ('📊', 'chart-column'), ('📐', 'ruler'), ('🖼', 'image'), ('☑', 'square-check'), ('☐', 'square'), ('⇅', 'arrow-up-down'), ('⇤', 'indent-decrease'), ('⇥', 'indent-increase'),
    ('⌫', 'delete'), ('↵', 'corner-down-left'), ('', 'chevron-left'), ('🎨', 'palette'), ('', 'square-pen'), ('', 'panel-left'), ('', 'type'),
    ('ⓘ', 'info'), ('☰', 'list'), ('⧉', 'copy'), ('⇩', 'download'), ('⤢', 'maximize-2'), ('⟳', 'refresh-cw'),
]
UPM, SIZE, WIDE, MID = 1000, 1130, 1220, 355      # a bit bigger than a letter, its middle at the middle of a capital

src = sys.argv[1]
font, cps = TTFont(os.path.join(src, 'lucide.ttf')), json.load(open(os.path.join(src, 'codepoints.json')))
glyphs, cmap, upm = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm
out, chars, wide = {'.notdef': TTGlyphPen(None).glyph()}, {}, {'.notdef': (600, 0)}
for i, (at, name) in enumerate(ICONS):
    g = glyphs[cmap[cps[name]]]
    box = BoundsPen(glyphs); g.draw(box)
    full, k = font['hmtx'][cmap[cps[name]]][0], SIZE / upm
    asc = font['hhea'].ascent
    pen = TTGlyphPen(None)
    # the icon's own square is as wide as it's tall, from the bottom of the font to the top
    low = asc - full if asc - full < 0 else 0
    g.draw(TransformPen(pen, (k, 0, 0, k, (WIDE - full * k) / 2, MID - (low + full / 2) * k)))
    out[name] = pen.glyph(); wide[name] = (WIDE, 0)
    chars[0xE000 + i] = name
    for c in at: chars[ord(c)] = name
b = FontBuilder(UPM, isTTF=True)
b.setupGlyphOrder(list(out)); b.setupCharacterMap(chars); b.setupGlyf(out)
b.setupHorizontalMetrics({n: (w, out[n].xMin if hasattr(out[n], 'xMin') and out[n].numberOfContours else 0) for n, (w, _) in wide.items()})
b.setupHorizontalHeader(ascent=930, descent=-240); b.setupNameTable({'familyName': 'Notesmith Icons', 'styleName': 'Regular'})
b.setupOS2(sTypoAscender=930, sTypoDescender=-240, usWinAscent=1000, usWinDescent=300); b.setupPost()
b.font.flavor = 'woff2'
to = os.path.join(os.path.dirname(__file__), '..', 'css', 'icons.woff2')
b.save(to)
print(os.path.getsize(to), 'bytes;', 'unicode-range:', ', '.join(f'U+{c:X}' for c in sorted(chars) if not 0xE000 <= c < 0xF000), ', U+E000-E%03X' % (len(ICONS) - 1))
print({n: f'{0xE000 + i:X}' for i, (_, n) in enumerate(ICONS)})
