'use strict';
/**
 * hud_text.js - 0.22.17: street names in Thai, Chinese / Japanese, Greek and Cyrillic on the HUD.
 *
 * The HUD picture (card.js / hud-nav.js) is drawn on the kit's Canvas, whose fonts have Latin (and Hangul / CJK only in
 * some builds), so hud-nav.js left such names out. The cluster's own fonts have them: noto.js (Noto Sans and Noto Sans
 * Thai, with the Thai marks placed by turn.clean) and cjk_glyphs.js (cjk.js: Chinese and Japanese, loaded only at the
 * first such character). This measures and draws a string with those, glyph by glyph, through the Canvas's own
 * scaled, tinted blit, so the text looks like the rest of the card.
 *
 *   H.needs(s)                        a name only these fonts can write (Thai, CJK, Greek, Cyrillic)
 *   H.prep(s)                         the string as drawn (turn.clean: NFC, what the fonts have, Thai marks placed)
 *   H.width(s, size)                  px at size
 *   H.text(cv, s, x, y, size, color)  drawn at x, baseline y; returns the width
 *   H.canvasFor(cv)                   { textWidth, text } with the Canvas's signatures, for hud-nav.js's fit / wrap
 *
 * Node 8.
 */
const zlib = require('zlib');
const T = require('./turn');
const CJK = require('./cjk');

const NEEDS = /[ก-๛Ͱ-ϿЀ-ԯ　-ヿ㐀-䶿一-鿿豈-﫿！-～]/;

let font = null;
/** Noto at 32 px (the size with every glyph), its atlas inflated once. */
function noto() {
    if (font) return font;
    const N = require('./noto'), s = N.sizes.filter((z) => z.size === 32)[0] || N.sizes[0];
    // 0.22.18: art.js (the theme) moves the packed atlas to alpha0 when it loads and puts the inflated one in alpha
    // when it first uses it, on the same object: inflating that again threw "unknown compression method" on every HUD
    // frame with a Thai name (the 330e in Thailand, 0.22.17); the tests drew the HUD without the theme
    let a = s.alpha;
    if (typeof a === 'string') a = zlib.inflateSync(Buffer.from(a, 'base64'));
    else if (!a && typeof s.alpha0 === 'string') { a = zlib.inflateSync(Buffer.from(s.alpha0, 'base64')); s.alpha = a; }
    font = { size: s.size, ascent: s.ascent, atlasW: s.atlasW, glyphs: s.glyphs, alpha: a };
    return font;
}

function needs(s) { return NEEDS.test(String(s || '')); }
/** 0.22.18: the fonts load (else hud-nav.js leaves the name out, as before 0.22.17, and the HUD still draws). */
let okLoad = null;
function ready() { if (okLoad === null) { try { noto(); okLoad = true; } catch (e) { okLoad = false; } } return okLoad; }
function prep(s) { return T.clean(s); }

/** The pieces of s: [{ kind: 'noto', g } | { kind: 'cjk', ch } | { kind: 'space' }] with their advance at 32 px. */
function glyphs(s) {
    const f = noto(), out = [];
    for (const ch of String(s || '')) {
        if (CJK.isCjk(ch)) { out.push({ kind: 'cjk', ch: ch, adv: CJK.SIZE }); continue; }
        const g = f.glyphs[ch.codePointAt(0)] || f.glyphs[63];
        if (g) out.push({ kind: 'noto', g: g, adv: g[6] });
    }
    return out;
}

function width(s, size) {
    const k = size / noto().size;
    return glyphs(s).reduce((a, p) => a + p.adv, 0) * k;
}

function text(cv, s, x, y, size, color) {
    const f = noto(), k = size / f.size;
    let pen = x;
    glyphs(s).forEach((p) => {
        if (p.kind === 'noto') {
            const g = p.g;
            if (g[2] && g[3]) cv._blit(f, g[0], g[1], g[2], g[3], pen + g[4] * k, y + g[5] * k, k, color);
        } else {
            const g = CJK.glyph(p.ch);
            // the glyph in its cell (cjk.CELL: x, y of the cell from the pen and the baseline), at 32 px
            if (g && g.w && g.h) cv._blit({ alpha: g.a, atlasW: g.w }, 0, 0, g.w, g.h, pen + (CJK.CELL[0] + g.dx) * k, y + (CJK.CELL[1] + g.dy) * k, k, color);
        }
        pen += p.adv * k;
    });
    return pen - x;
}

/** A stand-in for the Canvas's text calls (opts ignored: one font), drawing on cv. */
function canvasFor(cv) {
    return {
        textWidth: (s, size) => width(s, size),
        text: (s, x, y, size, color) => text(cv, s, x, y, size, rgba(color)),
    };
}

/** The Canvas's colour forms ('#rrggbb', '#rrggbbaa', [r, g, b, a] 0-255) as [r, g, b, a]. */
function rgba(c) {
    if (Array.isArray(c)) return c.length === 4 ? c : c.concat([255]);
    const h = String(c || '#ffffff').replace('#', '');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length >= 8 ? n(6) : 255];
}

module.exports = { needs, ready, prep, width, text, canvasFor, rgba, NEEDS };
