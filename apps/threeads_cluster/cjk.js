'use strict';
/**
 * cjk.js - 0.22.15: Chinese (Simplified and Traditional) and Japanese on the cluster, without a CJK font on the GPU.
 *
 * The small font (art.textFont) has N empty cells ("slots", private-use code points U+E000 + i). When a text layer gets
 * a string with CJK characters, Slots.map() puts each character in a slot (its glyph from cjk_glyphs.js, drawn into the
 * cell of the font's atlas: one pixels update) and gives back the string with the slot code points. A slot stays taken
 * while a text layer shows it; the least recently used free one is reused. Characters not in cjk_glyphs.js (rare
 * ones) are a blank of the same width (BLANK).
 *
 * cjk_glyphs.js (~2.7 MB, scripts/bake-cjk.py) is loaded only at the first CJK character.
 *
 * Node 8.
 */
const zlib = require('zlib');

/** Characters drawn from cjk_glyphs.js (CJK punctuation, kana, the unified ideographs, full-width forms). */
const RANGE = /[　-ヿ㐀-䶿一-鿿豈-﫿！-～]/;
/** The cell all glyphs fit in, relative to the pen and the baseline (cjk_glyphs.cell; a test keeps them equal). */
const CELL = [-1, -31, 34, 39];
const SIZE = 32, BASE = 0xE000, BLANK = 0xE0FF;

let G = null, index = null;
const cache = new Map();   // chunk -> inflated bytes (the last few)
function load() {
    if (G) return G;
    G = require('./cjk_glyphs');
    index = new Map();
    Array.from(G.codes).forEach((ch, i) => index.set(ch, i));
    G.mb = Buffer.from(G.m, 'base64');
    return G;
}

function isCjk(ch) { return RANGE.test(ch); }

/** The glyph of ch: { w, h, dx, dy (in the cell), a (Buffer w * h, 8-bit alpha) }, or null. */
function glyph(ch) {
    const g = load(), i = index.get(ch);
    if (i === undefined) return null;
    const c = Math.floor(i / g.per);
    let bytes = cache.get(c);
    if (!bytes) {
        bytes = zlib.inflateSync(Buffer.from(g.chunks[c], 'base64'));
        cache.set(c, bytes);
        if (cache.size > 8) cache.delete(cache.keys().next().value);
    }
    let off = 0;
    for (let k = c * g.per; k < i; k++) off += Math.ceil(g.mb[k * 4] * g.mb[k * 4 + 1] / 2);
    const m = g.mb, w = m[i * 4], h = m[i * 4 + 1], a = Buffer.alloc(w * h);
    for (let p = 0; p < w * h; p++) {
        const b = bytes[off + (p >> 1)];
        a[p] = ((p & 1 ? b : b >> 4) & 15) * 17;
    }
    return { w: w, h: h, dx: m[i * 4 + 2], dy: m[i * 4 + 3], a: a };
}

/** The cell of ch, CELL[2] x CELL[3], 8-bit alpha (blank if ch has no glyph). */
function cellPixels(ch) {
    const W = CELL[2], H = CELL[3], px = Buffer.alloc(W * H), g = glyph(ch);
    if (g) for (let y = 0; y < g.h; y++) g.a.copy(px, (g.dy + y) * W + g.dx, y * g.w, (y + 1) * g.w);
    return px;
}

/**
 * The slots of one font. cells: [{ x, y }] in its atlas (art.textFont's font.slots.cells).
 * map(ref, text) -> { text, rects, px }: rects / px for cr.pixels on the atlas (null: nothing to draw).
 */
class Slots {
    constructor(cells) {
        this.cells = cells;
        this.ch = cells.map(() => null);
        this.users = cells.map(() => 0);
        this.last = cells.map(() => 0);
        this.byCh = new Map();
        this.byRef = new Map();
        this.tick = 0;
    }

    _release(ref) {
        const used = this.byRef.get(ref);
        if (!used) return;
        used.forEach((s) => { this.users[s]--; });
        this.byRef.delete(ref);
    }

    _free() {
        let best = -1;
        for (let s = 0; s < this.cells.length; s++) {
            if (this.users[s] > 0) continue;
            if (best < 0 || this.last[s] < this.last[best]) best = s;
        }
        return best;
    }

    map(ref, text) {
        text = String(text);
        if (!RANGE.test(text)) { this._release(ref); return { text: text, rects: null, px: null }; }
        this._release(ref);
        const used = [], rects = [], pxs = [];
        let out = '';
        for (const ch of text) {
            if (!RANGE.test(ch)) { out += ch; continue; }
            let s = this.byCh.get(ch);
            if (s === undefined) {
                load();
                if (!index.has(ch)) { out += String.fromCharCode(BLANK); continue; }
                s = this._free();
                if (s < 0) { out += String.fromCharCode(BLANK); continue; }   // more distinct characters on screen than slots
                if (this.ch[s] !== null) this.byCh.delete(this.ch[s]);
                this.ch[s] = ch; this.byCh.set(ch, s);
                rects.push({ x: this.cells[s].x, y: this.cells[s].y, w: CELL[2], h: CELL[3] });
                pxs.push(cellPixels(ch));
            }
            this.users[s]++; this.last[s] = ++this.tick; used.push(s);
            out += String.fromCharCode(BASE + s);
        }
        this.byRef.set(ref, used);
        return { text: out, rects: rects.length ? rects : null, px: rects.length ? Buffer.concat(pxs) : null };
    }
}

module.exports = { RANGE, CELL, SIZE, BASE, BLANK, isCjk, glyph, cellPixels, Slots, load };
