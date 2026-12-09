#!/usr/bin/env python3
"""bake-barlow.py - fontul temei de cluster (av_cluster): Barlow Medium (SIL OFL 1.1, The Barlow Project Authors,
https://github.com/google/fonts/tree/main/ofl/barlow), copt in atlase de glife ca kit/tools/bake_fonts.py, dar scris
ca modul .js (apps/av_cluster/barlow.js): build-ul impacheteaza doar fisierele .js din folderul aplicatiei.

Formatul unei marimi e acelasi ca in kit/runtime/fonts/*.json: {size, ascent, descent, atlasW, atlasH,
alpha: base64(zlib(alfa pe 8 biti)), glyphs: {cod: [x, y, w, h, ox, oy, avans]}} (ox / oy fata de creion si linia de baza).

Cere Pillow.   python scripts/bake-barlow.py /cale/spre/Barlow-Medium.ttf
"""
import base64, os, sys, zlib
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'apps', 'av_cluster', 'barlow.js')
TEXT = ''.join(chr(c) for c in range(32, 127)) + '°'   # + semnul de grad (temperaturile din B6)
DIGITS = '0123456789.-%'
SIZES = [(32, TEXT), (64, TEXT), (110, DIGITS)]


def bake(path, size, charset):
    font = ImageFont.truetype(path, size)
    ascent, descent = font.getmetrics()
    imgs = []
    for ch in dict.fromkeys(charset):
        bbox = font.getbbox(ch, anchor='ls')
        adv = font.getlength(ch)
        w, h = max(0, bbox[2] - bbox[0]), max(0, bbox[3] - bbox[1])
        im = None
        if w and h:
            im = Image.new('L', (w, h), 0)
            ImageDraw.Draw(im).text((-bbox[0], -bbox[1]), ch, font=font, fill=255, anchor='ls')
        imgs.append((ch, im, bbox, adv))
    W, x, y, rowh, place = 1024, 0, 0, 0, {}
    for ch, im, bbox, adv in imgs:
        if im is None:
            place[ch] = (0, 0, 0, 0)
            continue
        if x + im.width > W:
            x, y, rowh = 0, y + rowh + 1, 0
        place[ch] = (x, y, im.width, im.height)
        x += im.width + 1
        rowh = max(rowh, im.height)
    H = y + rowh + 1
    atlas = Image.new('L', (W, H), 0)
    glyphs = {}
    for ch, im, bbox, adv in imgs:
        px, py, pw, ph = place[ch]
        if im is not None:
            atlas.paste(im, (px, py))
        glyphs[ord(ch)] = [px, py, pw, ph, bbox[0], bbox[1], round(adv, 2)]
    return {'size': size, 'ascent': ascent, 'descent': descent, 'atlasW': W, 'atlasH': H,
            'alpha': base64.b64encode(zlib.compress(atlas.tobytes(), 9)).decode(), 'glyphs': glyphs}


def js(v):
    if isinstance(v, dict):
        return '{' + ','.join(('%s:%s' % (k, js(x)) if str(k).isidentifier() else "'%s':%s" % (k, js(x))) for k, x in v.items()) + '}'
    if isinstance(v, list):
        return '[' + ','.join(js(x) for x in v) + ']'
    if isinstance(v, str):
        return "'" + v + "'"
    return repr(v)


def main():
    src = sys.argv[1]
    sizes = [bake(src, s, cs) for s, cs in SIZES]
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write("'use strict';\n/* Barlow Medium (SIL Open Font License 1.1, Copyright 2017 The Barlow Project Authors,\n"
                " * https://github.com/jpt/barlow; licenta in OFL-Barlow.txt). Generat de scripts/bake-barlow.py - nu edita. */\n")
        f.write('module.exports = { family: \'barlow\', sizes: [\n')
        for s in sizes:
            f.write('    ' + js(s) + ',\n')
        f.write('] };\n')
    print('%s: %s -> %d KiB' % (OUT, [s for s, _ in SIZES], os.path.getsize(OUT) // 1024))


if __name__ == '__main__':
    main()
