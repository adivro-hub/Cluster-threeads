'use strict';
/**
 * art.js - pixelii trimisi O SINGURA DATA: atlasul de cifre (r8, Barlow Medium, OFL, din barlow.js) si
 * etichetele mici ("km/h", "x1000 rpm") ca imagini RGBA. Desenate cu canvas.js din kit, deci la fel pe unitate
 * si in preview.
 *
 * Node 8.
 */
let canvasMod;
try { canvasMod = require('./kit/canvas'); } catch (e) { canvasMod = require('../../kit/runtime/canvas'); }
const Canvas = canvasMod.Canvas;
const { CHARS } = require('./shaders');
const zlib = require('zlib');
const BARLOW = require('./barlow');

/*
 * Fontul temei: Barlow Medium (OFL, apropiat de fontul BMW de pe cluster, ales de utilizator 07.12.2026), copt de
 * scripts/bake-barlow.py in barlow.js. Kitul are doar Ubuntu; glifele noastre le desenam cu _blit-ul canvasului kitului.
 */
/** Cea mai mica marime coapta >= size (micsorarea arata mai bine), altfel cea mai mare; doar cu toate caracterele. */
function bfont(size, chars) {
    const ok = BARLOW.sizes.filter((f) => !chars || Array.from(chars).every((ch) => f.glyphs[ch.codePointAt(0)]));
    if (!ok.length) return null;
    const up = ok.filter((f) => f.size >= size);
    const best = up.length ? up.reduce((a, f) => (f.size < a.size ? f : a)) : ok.reduce((a, f) => (f.size > a.size ? f : a));
    if (!best.alpha) best.alpha = zlib.inflateSync(Buffer.from(best.alpha0, 'base64'));
    return best;
}
BARLOW.sizes.forEach((f) => { if (typeof f.alpha === 'string') { f.alpha0 = f.alpha; f.alpha = null; } });

/** Textul s cu Barlow pe canvas (y = linia de baza, align left / center / right, culoarea '#rrggbb'). */
function drawText(cv, s, x, y, size, color, align) {
    const str = String(s), f = bfont(size, str);
    const k = size / f.size, c = canvasMod.rgba(color);
    let w = 0;
    for (const ch of str) { const g = f.glyphs[ch.codePointAt(0)]; if (g) w += g[6] * k; }
    let pen = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    for (const ch of str) {
        const g = f.glyphs[ch.codePointAt(0)];
        if (!g) continue;
        if (g[2] && g[3]) cv._blit(f, g[0], g[1], g[2], g[3], pen + g[4] * k, y + g[5] * k, k, c);
        pen += g[6] * k;
    }
    return w;
}

/** Inaltimea celulei in atlas si raportul latime/inaltime (u_fmt.z). */
const CELL_H = 96;
const CELL_ASPECT = 0.66;   // cifrele Barlow sunt mai late decat Ubuntu

/** { w, h, d (r8), aspect }: CHARS in celule egale, albe pe transparent, centrate. */
function digitAtlas(cellH) {
    // 0.8.34: celula multiplu de 4 px, ca latimea atlasului (r8, 1 octet / pixel) sa fie multiplu de 4: GL-ul
    // clusterului citeste randurile aliniate la 4 octeti (UNPACK_ALIGNMENT), iar la 819 px fiecare rand aluneca
    // cu un pixel = cifre inclinate si stricate in masina ("--" iesea "_(_(", 122 strambat). Pe PC nu se vede
    const ch = cellH || CELL_H, cw = Math.round(ch * CELL_ASPECT / 4) * 4, n = CHARS.length;
    const cv = new Canvas(cw * n, ch);
    cv.clear([0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
        drawText(cv, CHARS[i], i * cw + cw / 2, Math.round(ch * 0.92), ch * 1.15, '#ffffff', 'center');
    }
    const d = new Uint8Array(cv.w * cv.h);
    for (let p = 0; p < d.length; p++) d[p] = cv.d[p * 4 + 3];
    return { w: cv.w, h: cv.h, d: d, aspect: cw / ch };
}

/** RGBA (Buffer) w x h cu textul centrat, gri. (y-ul lui canvas.text e linia de baza.) */
function label(text, w, h, color, align) {
    const cv = new Canvas(w, h);
    cv.clear([0, 0, 0, 0]);
    // align 'right': lipit de marginea dreapta a casetei (eticheta de sub o cifra aliniata la dreapta)
    if (align === 'right') drawText(cv, text, w - 1, Math.round(h * 0.82), Math.round(h * 0.95), color || '#8a96a8', 'right');
    else drawText(cv, text, w / 2, Math.round(h * 0.82), Math.round(h * 0.95), color || '#8a96a8', 'center');
    return Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length);
}

/** Conturul masinii din cercul presiunii (Figma 37:62): dreptunghi rotunjit (raza 26), linie de 3 px alba 70%. RGBA. */
function carOutline(w, h) {
    const cv = new Canvas(w, h);
    cv.clear([0, 0, 0, 0]);
    cv.strokeRoundRect(1.5, 1.5, w - 3, h - 3, 24.5, 3, '#ffffffb3');
    return Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length);
}

/* Ce caractere are fiecare font de text al cardului de viraj (PROTOCOL.md "Text": un atlas r8 + tabelul glifelor). */
const ASCII_CHARS = (() => { let s = ''; for (let c = 32; c < 127; c++) s += String.fromCharCode(c); return s + '°'; })();   // + gradul
/** Distanta, ora sosirii, consumul ("7.2") si treapta ("D4"): cifre, unitati (km, m, mi, yd, ft) si P R N D S M, deci un atlas mic la marime mare. */
const DIST_CHARS = '0123456789.,: kmiydft/-PRNDSM';

/**
 * Un font pentru stratul de text al lui cluster-render, din atlasele Barlow (bfont; `family` ramane pentru compatibilitate), doar cu
 * caracterele `chars`, reimpachetate pe rafturi intr-un atlas r8 cat mai mic.
 * Intoarce { w, h, pixels (Buffer r8), line, glyphs ('cod:x,y,w,h,left,top,advance ...'), size (marimea fontului),
 *   width(str, em) (latimea in px la marimea em), px(em) (inaltimea liniei la em: `size`-ul layer-ului text) }.
 * Glifele fara pixeli (spatiul) primesc o cutie de 1x1 pe un pixel gol (0, 0).
 */
function textFont(family, size, chars) {
    const f = bfont(size, chars);
    if (!f) return null;
    const W = 512, list = [];
    for (const ch of chars) { const code = ch.codePointAt(0), g = f.glyphs[code]; if (g) list.push({ code: code, g: g }); }
    list.sort((a, b) => b.g[3] - a.g[3]);
    let x = 2, y = 0, rowH = 0;
    list.forEach((e) => {
        const gw = e.g[2], gh = e.g[3];
        if (!gw || !gh) { e.x = 0; e.y = 0; e.w = 1; e.h = 1; return; }
        if (x + gw + 1 > W) { x = 2; y += rowH + 1; rowH = 0; }
        e.x = x; e.y = y; e.w = gw; e.h = gh;
        x += gw + 1; rowH = Math.max(rowH, gh);
    });
    const H = Math.max(2, y + rowH);
    const px = Buffer.alloc(W * H);
    list.forEach((e) => {
        const g = e.g;
        if (!g[2] || !g[3]) return;
        for (let r = 0; r < g[3]; r++) {
            const src = (g[1] + r) * f.atlasW + g[0];
            f.alpha.copy(px, (e.y + r) * W + e.x, src, src + g[2]);
        }
    });
    const line = f.ascent + f.descent, adv = {};
    const glyphs = list.map((e) => {
        adv[e.code] = Math.round(e.g[6]);
        return e.code + ':' + [e.x, e.y, e.w, e.h, Math.round(e.g[4]), f.ascent + e.g[5], adv[e.code]].join(',');
    }).join(' ');
    const space = adv[32] || Math.round(size / 4);
    return {
        w: W, h: H, pixels: px, line: line, glyphs: glyphs, size: f.size,
        width(str, em) { let w = 0; for (const ch of String(str)) w += adv[ch.codePointAt(0)] || space; return w * em / f.size; },
        px(em) { return Math.round(em * line / f.size); },
    };
}

/** Fonturile cardului: `big` (distanta, ora sosirii) si `small` (strada, timpul si km ramasi). */
function turnFonts() {
    return { big: textFont('bold', 64, DIST_CHARS), small: textFont('label', 32, ASCII_CHARS) };
}

/** Semnul de limita (0.8.7): disc alb cu margine rosie (ca indicatorul), d x d, RGBA; cifra e un layer text peste. */
function limitSign(d) {
    const cv = new Canvas(d, d), r = d / 2;
    cv.clear([0, 0, 0, 0]);
    cv.circle(r, r, r - 0.5, '#ffffff');
    cv.arc(r, r, r * 0.8, r - 0.5, 0, 360, '#e3201b');
    return Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length);
}

/** 0.8.16: semnul "depasirea interzisa" (Figma 68:67): disc alb, margine rosie, doua masini din spate (rosie stanga, neagra dreapta). */
function noPassSign(d) {
    const cv = new Canvas(d, d), r = d / 2, k = d / 100;
    cv.clear([0, 0, 0, 0]);
    cv.circle(r, r, r - 0.5, '#ffffff');
    cv.arc(r, r, r * 0.8, r - 0.5, 0, 360, '#e3201b');
    const rr = (x, y, w, h, rad, c) => cv.roundRect(x * k, y * k, w * k, h * k, rad * k, c);
    [[32, '#dd211c'], [68, '#141414']].forEach((m) => {
        const cx = m[0], c = m[1];
        rr(cx - 10, 37, 20, 12, 4, c);   // acoperisul
        rr(cx - 14, 47, 28, 16, 4, c);   // caroseria
        rr(cx - 12, 62, 6, 7, 2, c); rr(cx + 6, 62, 6, 7, 2, c);   // rotile
        rr(cx - 7, 40, 14, 6, 2, '#ffffff');   // luneta
    });
    return Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length);
}

/** 0.9.0: triunghiul de avertizare (Figma 119:2), desenat de noi (nu pictograma BMW): colorat, semnul exclamarii decupat. */
function warnSign(w, h, color) {
    const cv = new Canvas(w, h);
    cv.clear([0, 0, 0, 0]);
    const k = w / 100, kh = h / 88;
    cv.triangle([[50 * k, 3 * kh], [98 * k, 85 * kh], [2 * k, 85 * kh]], color);
    cv.roundRect(44.5 * k, 28 * kh, 11 * k, 33 * kh, 5 * k, '#000000');
    cv.circle(50 * k, 72 * kh, 6.5 * k, '#000000');
    return Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length);
}

module.exports = { warnSign, noPassSign, limitSign, digitAtlas, label, carOutline, textFont, turnFonts, ASCII_CHARS, DIST_CHARS, CELL_H, CELL_ASPECT, Canvas };
