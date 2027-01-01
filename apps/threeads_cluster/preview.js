#!/usr/bin/env node
'use strict';
/**
 * preview.js - the theme on a PC, as 1920x720 PNGs, without the unit and without the SDK.
 *
 *   node apps/threeads_cluster/preview.js [folder]      (default preview/cluster_tema)
 *
 * Runs theme.js on top of FakeCR, then composes what the cluster would draw, bottom to top:
 *   1. "BMW under the panel": the stock gauges (striped grey, to show if anything is transparent where it should not be)
 *      and the BMW bottom strip (clock, range, temperature, gear letter);
 *   2. the hosted map (a map drawn here, 1088x480, cropped with src_* and scaled into the rectangle) - only if
 *      the service said it is in the panel, right under the anchor (our background);
 *   3. our layers in class and z order, with the JS twin of each shader.
 * Writes one PNG per state (navigation, BC cards, media, warnings, units, no map, no data...).
 */
const fs = require('fs');
const path = require('path');
const { Canvas } = require('./art');
const { Theme } = require('./theme');
const { CirclesTheme } = require('./circles');
const { OneTheme } = require('./one');
const { FakeCR } = require('./fake_cr');
const L = require('./layout');
const S = require('./shaders');

const CLASS = { ambient: 0, content: 1, overlay: 2, alert: 3 };

/** A made-up navigation map, 1088x480 (what Maps on cluster would send). */
function fakeMap(carAt) {
    const w = L.MAP_SRC.w, h = L.MAP_SRC.h, cv = new Canvas(w, h);
    // PREVIEW_BRIGHT=1: a light map like Google Maps over Android Auto in the car (photos 26.12.2026)
    const B = process.env.PREVIEW_BRIGHT ? { bg: '#46bac2', blk: '#4e68b6', park: '#3fae9a', st: '#dcecf0', big: '#eef6f8', route: '#bff8ee' }
        : { bg: '#141b26', blk: '#1a2331', park: '#17271f', st: '#263244', big: '#3a4a61', route: '#2f8cff' };
    cv.clear(B.bg);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 60; i++) cv.roundRect(rnd() * w, rnd() * h, 30 + rnd() * 120, 24 + rnd() * 90, 5, B.blk);
    cv.roundRect(w * 0.70, h * 0.08, w * 0.16, h * 0.22, 14, B.park);
    for (let i = 1; i < 9; i++) cv.line(w * i / 9, 0, w * i / 9 + w * 0.04, h, 4, B.st);
    for (let i = 1; i < 6; i++) cv.line(0, h * i / 6, w, h * i / 6 - h * 0.05, 4, B.st);
    cv.polyline([[w * 0.05, h], [w * 0.3, h * 0.62], [w * 0.6, h * 0.48], [w, h * 0.35]], 12, B.big);
    cv.line(w * 0.62, 0, w * 0.58, h, 11, B.big);
    cv.polyline([[w * 0.5, h], [w * 0.5, h * 0.6], [w * 0.52, h * 0.47], [w * 0.585, h * 0.44], [w * 0.6, 0]], 11, B.route);
    // the car: B8's shots as before; 0.24.0 circles: at the stream's centre, where the phone puts it
    const ax = w * 0.5, ay = h * (carAt || 0.74);
    cv.arc(ax, ay, 0, 24, 0, 360, [47, 140, 255, 70]);
    cv.convex([[ax, ay - 19], [ax + 14, ay + 15], [ax, ay + 7], [ax - 14, ay + 15]], '#ffffff');
    return cv;
}

/** What is under the panel: the BMW gauges (grey stripes, so any unwanted hole stands out) and the bottom strip. */
function stockUnder(cv) {
    for (let x = -720; x < 1920; x += 40) cv.line(x, 0, x + 720, 720, 10, '#3b3f46');
    cv.fillRect(0, L.STRIP_Y, 1920, 720 - L.STRIP_Y, '#0e1218');
    const y = L.STRIP_Y + 46;   // baseline
    cv.text('14:32', 60, y, 30, '#c9d1dc', { literal: true });
    cv.text('612 km', 960, y, 30, '#c9d1dc', { literal: true, align: 'center' });
    cv.text('4 C', 1500, y, 30, '#c9d1dc', { literal: true });
    cv.text('D', 1810, y + 4, 44, '#ffffff', { literal: true, font: 'bold' });
    // what the car draws in the theme's free zone (x 1190-1450): the driving mode and P
    cv.text('COMFORT', 1206, 702, 26, '#c9d1dc', { literal: true });
    cv.text('P', 1404, 704, 34, '#ffffff', { literal: true, font: 'bold' });
    cv.roundRect(L.BELT[0], L.BELT[1], L.BELT[2] - L.BELT[0], L.BELT[3] - L.BELT[1], 6, '#d9342b');
    // what BMW draws above the strip (photos with the theme off, 07.12.2026): speed limit, set speed,
    // the Check Control message, the triangle; a theme that covers y >= 568 hides them
    cv.fillRect(0, 568, 1920, L.STRIP_Y - 568, '#0e1218');
    cv.circle(495, 613, 32, '#d62828'); cv.circle(495, 613, 24, '#ffffff');
    cv.text('50', 495, 624, 28, '#141414', { literal: true, font: 'bold', align: 'center' });
    cv.text('0 km/h', 340, 622, 24, '#dce0e6', { literal: true });
    cv.fillRect(110, 640, 560, 3, '#dce0e6'); cv.fillRect(1150, 640, 400, 3, '#dce0e6');
    cv.roundRect(700, 596, 440, 52, 26, '#1e2228');
    cv.text('Door open.', 920, 632, 26, '#ffffff', { literal: true, font: 'bold', align: 'center' });
    cv.text('(!)', 1170, 622, 24, '#dce0e6', { literal: true });
    // the BMW on-board computer, made up, where the photos with the theme off show it (x ~1150-1470, y ~190-510)
    const b = { x: 1150, y: 190, w: 320, h: 320 };
    cv.fillRect(b.x, b.y, b.w, b.h, '#0b0d11');
    cv.text('Avg consumption', b.x + 30, b.y + 60, 30, '#8a96a8', { literal: true });
    cv.text('7.4 l/100 km', b.x + 30, b.y + 130, 56, '#ffffff', { literal: true, font: 'bold' });
    cv.text('Trip 1  -  128 km', b.x + 30, b.y + Math.min(178, b.h - 18), 26, '#8a96a8', { literal: true });
}

/** Blends the pixel (r, g, b, a in 0..1, straight alpha) over the canvas. */
function over(cv, x, y, p) {
    const a = p[3];
    if (a <= 0 || x < 0 || x >= cv.w || y < 0 || y >= cv.h) return;   // off the panel: not drawn (it wrapped to the other edge)
    const i = (y * cv.w + x) * 4, d = cv.d;
    d[i] = Math.round(p[0] * 255 * a + d[i] * (1 - a));
    d[i + 1] = Math.round(p[1] * 255 * a + d[i + 1] * (1 - a));
    d[i + 2] = Math.round(p[2] * 255 * a + d[i + 2] * (1 - a));
    d[i + 3] = 255;
}

function drawEffect(cv, l, cr) {
    const o = l.opts, u = l.uniforms;
    let fn;
    if (o.fs === S.BG_FS) fn = S.js.bg(u);
    else if (o.fs === S.CHIP_FS) fn = S.js.chip(u);
    else if (o.fs === S.ARROW_FS) fn = S.js.arrow(u);
    else if (o.fs === S.LANES_FS) fn = S.js.lanes(u);
    else if (o.fs === S.SHADE_FS) fn = S.js.shade(u);
    else if (o.fs === S.BAR_FS) fn = S.js.bar(u);
    else if (o.fs === S.DIGITS_FS) {
        const a = cr.layers.get(l.binds.u_font);
        fn = S.js.digits(u, { w: a.opts.w, h: a.opts.h, d: a.pixels });
    } else throw new Error('unknown shader');
    for (let y = 0; y < o.h; y++) {
        for (let x = 0; x < o.w; x++) over(cv, o.x + x, o.y + y, fn(x + 0.5, y + 0.5, o.w, o.h));
    }
}

function drawImage(cv, l) {
    const o = l.opts, px = l.pixels;
    if (!px) return;
    const iw = o.iw || o.w, ih = o.ih || o.h, op = o.opacity == null ? 1 : o.opacity;
    if (op <= 0) return;
    for (let y = 0; y < o.h; y++) {
        const sy = iw === o.w && ih === o.h ? y : Math.min(ih - 1, Math.floor((y + 0.5) * ih / o.h));
        for (let x = 0; x < o.w; x++) {
            const sx = iw === o.w ? x : Math.min(iw - 1, Math.floor((x + 0.5) * iw / o.w));
            const i = (sy * iw + sx) * 4;
            over(cv, o.x + x, o.y + y, [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, px[i + 3] / 255 * op]);
        }
    }
}

/**
 * A text layer, laid out as the service does (PROTOCOL.md "Text"): the font scaled to `size`, each glyph's corner on
 * whole pixels, aligned in the rectangle, clipped at the edges; bilinear sampling from the atlas.
 */
function drawText(cv, l, cr) {
    const o = l.opts, f = cr.layers.get(o.font), atlas = cr.layers.get(f.opts.asset);
    const A = atlas.pixels, AW = atlas.opts.w, AH = atlas.opts.h;
    const size = o.size || o.h, k = size / f.opts.line, space = f.glyphs['32'] ? f.glyphs['32'][6] : 0;
    const chars = Array.from(l.text).slice(0, o.max || 64);
    let w = 0;
    chars.forEach((ch, i) => { const g = f.glyphs[String(ch.codePointAt(0))]; w += (g ? g[6] : space) * k + (i ? o.spacing || 0 : 0); });
    let pen = o.align === 'center' ? (o.w - w) / 2 : o.align === 'right' ? o.w - w : 0;
    pen = Math.round(pen);
    const C = o.opacity == null ? o.color : [o.color[0], o.color[1], o.color[2], o.color[3] * o.opacity];
    const at = (x, y) => (x < 0 || y < 0 || x >= AW || y >= AH ? 0 : A[y * AW + x] / 255);
    chars.forEach((ch) => {
        const g = f.glyphs[String(ch.codePointAt(0))];
        if (!g) { pen += space * k; return; }
        const gx = Math.round(pen + g[4] * k), gy = Math.round(g[5] * k), gw = g[2] * k, gh = g[3] * k;
        for (let y = 0; y < Math.ceil(gh); y++) {
            for (let x = 0; x < Math.ceil(gw); x++) {
                const X = gx + x, Y = gy + y;
                if (X < 0 || Y < 0 || X >= o.w || Y >= o.h) continue;
                const u = g[0] + (x + 0.5) / k - 0.5, v = g[1] + (y + 0.5) / k - 0.5;
                const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
                const cl = (xx, yy) => (xx < g[0] || yy < g[1] || xx >= g[0] + g[2] || yy >= g[1] + g[3] ? 0 : at(xx, yy));
                const ink = (cl(x0, y0) * (1 - fx) + cl(x0 + 1, y0) * fx) * (1 - fy) + (cl(x0, y0 + 1) * (1 - fx) + cl(x0 + 1, y0 + 1) * fx) * fy;
                over(cv, o.x + X, o.y + Y, [C[0], C[1], C[2], C[3] * ink]);
            }
        }
        pen += g[6] * k + (o.spacing || 0);
    });
}

/** The map, cropped (src_*) and scaled into the host rectangle, nearest pixel. */
function drawMap(cv, map, h) {
    const o = h.opts;
    for (let y = 0; y < o.h; y++) {
        const sy = Math.min(map.h - 1, Math.floor(o.src_y + (y + 0.5) * o.src_h / o.h));
        for (let x = 0; x < o.w; x++) {
            const sx = Math.min(map.w - 1, Math.floor(o.src_x + (x + 0.5) * o.src_w / o.w));
            const i = (sy * map.w + sx) * 4, j = ((o.y + y) * cv.w + o.x + x) * 4;
            cv.d[j] = map.d[i]; cv.d[j + 1] = map.d[i + 1]; cv.d[j + 2] = map.d[i + 2]; cv.d[j + 3] = 255;
        }
    }
}

/** Composes the panel as the cluster would draw it. */
function compose(cr, mapCv, mapInPanel) {
    const cv = new Canvas(L.PANEL.w, L.PANEL.h);
    cv.clear('#000000');
    stockUnder(cv);
    const list = [];
    cr.layers.forEach((l, ref) => { if (l.kind !== 'asset' && l.kind !== 'font' && l.opts.visible !== false) list.push({ ref: ref, l: l }); });
    list.sort((a, b) => (CLASS[a.l.opts.klass || 'content'] - CLASS[b.l.opts.klass || 'content']) ||
        ((a.l.opts.z || 0) - (b.l.opts.z || 0)) || (a.ref - b.ref));
    const host = cr.hosts.get('map');
    list.forEach((e, i) => {
        // the map: right under the anchor (our first layer covering the rectangle) = the background
        if (i === 0 && host && mapInPanel) {
            // PREVIEW_PHOTO=<file.rgba>: a map photographed in the car (1920 x 720 RGBA, panel px) in the map's window
            if (process.env.PREVIEW_PHOTO) {
                const P = fs.readFileSync(process.env.PREVIEW_PHOTO), o = host.opts;
                for (let y = Math.max(0, o.y); y < Math.min(720, o.y + o.h); y++) P.copy(cv.d, (y * 1920 + Math.max(0, o.x)) * 4, (y * 1920 + Math.max(0, o.x)) * 4, (y * 1920 + Math.min(1920, o.x + o.w)) * 4);
            } else drawMap(cv, mapCv, host);
        }
        if (e.l.kind === 'effect') drawEffect(cv, e.l, cr); else if (e.l.kind === 'text') drawText(cv, e.l, cr); else drawImage(cv, e.l);
    });
    // cutouts: what is under the panel shows through all our layers and through the map
    if (cr.cutouts.size) {
        const under = new Canvas(L.PANEL.w, L.PANEL.h);
        under.clear('#000000');
        stockUnder(under);
        cr.cutouts.forEach((c) => {
            for (let y = c.y; y < c.y + c.h; y++) {
                const i = (y * cv.w + c.x) * 4;
                cv.d.set(under.d.subarray(i, i + c.w * 4), i);
            }
        });
    }
    return cv;
}

/** A lane as in nav.js decodeLanes. */
function lane(follow, hi, others) {
    return { follow: follow, follows: follow === 'NONE' ? [] : [follow], others: others || [], hi: !!hi, info: 'NONE' };
}

function main() {
    const out = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'preview', 'cluster_tema'));
    [path.dirname(out), out].forEach((d) => { if (!fs.existsSync(d)) fs.mkdirSync(d); });
    const map = fakeMap();
    const shots = [];
    const benzi = { lanes: [lane('NONE', 0, ['LEFT']), lane('NONE', 0, ['STRAIGHT_ON']), lane('RIGHT', 1), lane('RIGHT', 1)],
        rec: 3, markers: ['SOLID', 'DASHED', 'DASHED', 'DASHED', 'SOLID'] };
    // 0.8.19: the BC button cards (Figma 82:687 pressure, 82:797 consumption)
    shots.push(
        { name: 'b8-bc-pressure', map: true, tank: 52, temps: [-2, 92], speed: 135, rpm: 2200, cons: [7.4, null], range: 611, bc: 1, dest: { travelS: 1560, distM: 18200 },
            tyres: [[2.4, 2.4, 2.5, 2.2], [2.5, 2.5, 2.7, 2.7]], turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Main Street', lanes: benzi } },
        { name: 'b8-warning-red', map: true, tank: 52, temps: [-2, 92], speed: 135, rpm: 2200, cons: [7.4, null], range: 611,
            warn: { level: 'red', text: 'Low engine oil pressure', fresh: true, more: 1 }, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Main Street' } },
        { name: 'b8-warning-yellow-old', map: true, tank: 52, temps: [-2, 92], speed: 135, rpm: 2200, cons: [7.4, null], range: 611,
            warn: { level: 'yellow', text: 'Driver door open', fresh: false, more: 0 } },
        { name: 'b8-bc-consumption', map: true, inst: { n: 6.8, u: 'l/100' }, temps: [-2, 92], speed: 135, rpm: 2200, cons: [7.4, null], range: 611, bc: 2, avgSpeed: 58, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Main Street', lanes: benzi } },
        // media without a cover (radio with no station image): the orange placeholder, in the card and blurred on the right
        { name: 'b8-media-no-cover', map: true, tank: 52, temps: [-2, 92], speed: 72, rpm: 1600, cons: [7.4, null], range: 611,
            media: { show: true, title: 'Radio Station', radio: true, freq: '90.8', unit: 'MHz' } },
        // 0.12.0: US units (mph, miles, deg F, mpg), the consumption circle
        { name: 'b8-units-us', units: 'us', map: true, inst: { n: 6.8, u: 'l/100' }, temps: [-2, 92], speed: 105, rpm: 2200, cons: [7.4, null], range: 611, tank: 52, bc: 2, avgSpeed: 58, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '0.2', unit: 'mi', road: 'Main Street', lanes: benzi } },
        // the car not ready to drive (before the engine starts / after it stops): the map window closed
        { name: 'b8-not-ready', map: true, ready: false, tank: 52, temps: [-2, 92], speed: 0, rpm: 0, cons: [7.4, null], range: 611 },
        // the states the old variants' shots covered, now on B8
        { name: 'b8-turn-lanes-then', map: true, tank: 52, temps: [-2, 92], speed: 128, rpm: 4600, cons: [8.4, null], range: 438, dest: { travelS: 4500, distM: 92000 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '1,2', unit: 'km', road: 'A3 North', lanes: benzi,
                then: { kind: 'turn', dir: 'LEFT', gap: 120 } } },
        { name: 'b8-turn-roundabout', map: true, tank: 52, temps: [-2, 92], speed: 38, rpm: 1300, cons: [7.4, null], range: 611, dest: { travelS: 4500, distM: 92000 },
            turn: { kind: 'roundabout', exit: 2, exitAngle: 60, side: 'right', dist: '1,2', unit: 'km', road: 'Central Square' } },
        { name: 'b8-turn-destination', map: true, tank: 52, temps: [-2, 92], speed: 18, rpm: 1000, cons: [7.4, null], range: 611, dest: { travelS: 60, distM: 150 },
            turn: { kind: 'destination', dir: 'RIGHT', flag: true, dist: '150', unit: 'm', road: 'Main Street 11' } },
        { name: 'b8-turn-12-lanes', map: true, tank: 52, temps: [-2, 92], speed: 71, rpm: 1600, cons: [7.4, null], range: 611, dest: { travelS: 600, distM: 7000 },
            turn: { kind: 'turn', dir: 'STRAIGHT_ON', dist: '1,5', unit: 'km', road: 'Ring road',
                lanes: { lanes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (i === 5 || i === 6 ? lane('STRAIGHT_ON', 1)
                    : lane('NONE', 0, [i < 3 ? 'LEFT' : i > 9 ? 'RIGHT' : 'STRAIGHT_ON']))), rec: 5, markers: [] } } },
        { name: 'b8-no-route', map: true, tank: 12, temps: [24, 105], speed: 87, rpm: 1700, cons: [7.4, null], range: 85 },
        { name: 'b8-no-data', map: true, speed: null, rpm: null, cons: null },
        { name: 'b8-no-map', map: false, tank: 52, temps: [-2, 92], speed: 0, rpm: 800, cons: [7.2, null], range: 611 },
        { name: 'b8-turn-lanes', map: true, tank: 52, temps: [-2, 92], speed: 52, rpm: 1800, cons: [7.2, null], range: 611, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Main Street', dtd: 18000, lanes: benzi } },
        { name: 'b8-units-uk', units: 'uk', map: true, tank: 52, temps: [3, 88], speed: 70, rpm: 1900, cons: [6.1, null], range: 480 },
        // 0.21.0: Noto Sans + Thai: a Thai cluster (street, card, BC title, warning, music) and Romanian diacritics
        { name: 'th-bc-pressure', lang: 'th', map: true, tank: 52, temps: [34, 92], speed: 62, rpm: 1500, cons: [7.4, null], range: 611, bc: 1, dest: { travelS: 1560, distM: 18200 },
            tyres: [[2.7, 2.6, 2.9, 2.9], [2.4, 2.4, 2.9, 2.9]], turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: '\u0e16\u0e19\u0e19\u0e2a\u0e38\u0e02\u0e38\u0e21\u0e27\u0e34\u0e17 \u0e0b\u0e2d\u0e22 \u0e17\u0e48\u0e32\u0e19\u0e49\u0e33\u0e1b\u0e35\u0e48', lanes: benzi } },
        { name: 'th-warning-media', lang: 'th', map: true, tank: 34, temps: [34, 88], speed: 0, rpm: 950, cons: [7.4, null], range: 307,
            warn: { level: 'yellow', text: 'Driver door open', fresh: true, more: 0 }, media: { show: true, title: '\u0e1b\u0e32\u0e25\u0e4c\u0e21\u0e21\u0e35 - \u0e40\u0e1e\u0e25\u0e07\u0e17\u0e35\u0e48\u0e44\u0e21\u0e48\u0e40\u0e04\u0e22\u0e40\u0e1b\u0e25\u0e35\u0e48\u0e22\u0e19', radio: false },
            turn: { kind: 'roundabout', exit: 2, exitAngle: 60, side: 'right', dist: '1,2', unit: 'km', road: '' } },
        { name: 'ro-diacritics', lang: 'ro', map: true, tank: 52, temps: [-2, 92], speed: 52, rpm: 1800, cons: [7.2, null], range: 611, dest: { travelS: 1560, distM: 18200 },
            warn: { level: 'red', text: 'Presiune ulei motor scăzută', fresh: true, more: 0 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Șoseaua Ștefan cel Mare', lanes: benzi } });
    // 0.22.15: Chinese (Simplified / Traditional) and Japanese through the font's slots, with a cover; Cyrillic / Greek / Vietnamese
    shots.push({ name: 'zh-media', map: true, tank: 52, temps: [30, 90], speed: 48, rpm: 1500, cons: [7.4, null], range: 480, dest: { travelS: 1560, distM: 18200 },
        media: { show: true, title: '晴天', song: '晴天', artist: '周杰倫', radio: false }, cover: true,
        turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: '中山北路二段', lanes: benzi } });
    shots.push({ name: 'ja-media', map: true, tank: 52, temps: [30, 90], speed: 48, rpm: 1500, cons: [7.4, null], range: 480,
        media: { show: true, title: '夜に駆ける', song: '夜に駆ける', artist: 'YOASOBI', radio: false }, cover: true,
        turn: { kind: 'turn', dir: 'LEFT', dist: '150', unit: 'm', road: '東京都道 新宿通り', lanes: benzi } });
    shots.push({ name: 'ru-vi-media', map: true, tank: 52, temps: [-5, 90], speed: 48, rpm: 1500, cons: [7.4, null], range: 480,
        media: { show: true, title: 'Nơi này có anh', song: 'Nơi này có anh', artist: 'Sơn Tùng M-TP', radio: false }, cover: true,
        turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Тверская улица', lanes: benzi } });
    // 0.22.5: the pressure unit alone (kPa, three digits, the widest)
    // 0.22.10: the volume pill as wide as its text, in each language
    ['en', 'ro', 'th'].forEach((lang) => shots.push({ name: 'volume-' + lang, lang: lang, map: true, tank: 52, temps: [3, 88], speed: 50, rpm: 1500,
        cons: [7.4, null], range: 480, media: { show: true, title: 'Freehand - Finally Shine', radio: false }, volume: 12 }));
    shots.push({ name: 'b8-bc-pressure-kpa', pressure: 'kpa', map: true, tank: 52, temps: [-2, 92], speed: 62, rpm: 1500, cons: [7.4, null], range: 611, bc: 1,
        tyres: [[2.7, 2.6, 2.9, 2.9], [2.4, 2.4, 2.9, 2.9]] });
    // 0.22.17: km/l (setting "Consumption unit"), the bottom row and the BC consumption card, in Thai
    shots.push({ name: 'b8-bc-consumption-kml', consUnit: 'kml', lang: 'th', map: true, inst: { n: 4.2, u: 'l/100' }, temps: [30, 92], speed: 62, rpm: 1500, cons: [3.3, null], range: 303, tank: 65, bc: 2, avgSpeed: 38 });
    // 0.22.1: engine off without the car picture: the last drive alone
    shots.push({ name: 'b8-engine-off-trip', map: true, tank: 52, temps: [-2, 92], speed: 0, rpm: 0, cons: [7.2, null], range: 611, ready: false, trip: { km: 18.2, min: 26, cons: 7.4 } });
    // 0.22.0: the traffic signs (signs.js), one per shot, left of the speed
    Object.keys(require('./sign_img')).forEach((k) => shots.push({ name: 'sign-' + k, map: true, tank: 52,
        temps: [-2, 92], speed: 48, rpm: 1500, cons: [7.2, null], range: 611, sign: k, dest: { travelS: 1560, distM: 18200 },
        turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Main Street', lanes: benzi } }));
    // 0.23.0: the side camera window on a turn signal (no picture yet), with music playing
    shots.push({ name: 'b8-side-camera', map: true, tank: 52, temps: [9, 92], speed: 0, rpm: 800, cons: [8.4, null], range: 356, side: 'right',
        media: { show: true, title: 'Mihail - Dorul', radio: false }, dest: { travelS: 1560, distM: 18200 },
        turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Main Street', lanes: benzi } });
    // 0.23.2: a plug-in hybrid's battery in the consumption's place (setting "Hybrid battery")
    shots.push({ name: 'b8-hybrid-battery', map: true, tank: 95, temps: [31, 92], speed: 52, rpm: 0, cons: [3.3, null], range: 368, soc: 62,
        dest: { travelS: 420, distM: 4900 }, turn: { kind: 'turn', dir: 'LEFT', dist: '2.0', unit: 'km', road: 'Main Street', lanes: benzi } });
    // 0.27.0: the round card (Figma 240:21): turn + song, song alone, turn alone, radio, lanes, the classic card
    {
        const B = { map: true, tank: 52, temps: [4, 92], speed: 49, rpm: 1700, cons: [7.4, null], range: 611, dest: { travelS: 2100, distM: 30000 } };
        const rt = { kind: 'roundabout', exit: 2, exitAngle: -90, side: 'left', dist: '14', unit: 'km', road: 'Centura Bucuresti' };
        const sg = { media: { show: true, title: 'Keane - Somewhere Only We Know', song: 'Somewhere Only We Know', artist: 'Keane', radio: false }, cover: true, progress: { elapsed: 94, total: 232 } };
        [['b8-round-turn-music', Object.assign({ turn: rt }, sg)], ['b8-round-music', sg], ['b8-round-turn', { turn: rt }],
            ['b8-round-lanes-music', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei', lanes: benzi } }, sg)],
            ['b8-round-radio', { turn: rt, media: { show: true, title: 'Kiss FM', radio: true, freq: '96.1', unit: 'MHz' } }],
            ['b8-round-volume', Object.assign({ turn: rt, volume: 14 }, sg)], ['b8-round-pressure', Object.assign({ turn: rt, bc: 1 }, sg)],
            ['b8-classic-turn-music', Object.assign({ turn: rt, cardStyle: 'classic' }, sg)],
            ['b8-none-turn-music', Object.assign({ turn: rt, cardStyle: 'none' }, sg)], ['b8-none-turn', { turn: rt, cardStyle: 'none' }],
            ['b8-none-carplay', Object.assign({ turn: rt, cardStyle: 'none', carplay: true, lang: 'ro' }, sg)],
            ['b8-none-volume', Object.assign({ turn: rt, cardStyle: 'none', carplay: true, lang: 'ro', volume: 14 }, sg)],
            ['b8-none-carplay-short', Object.assign({ turn: { kind: 'turn', dir: 'LEFT', dist: '1.5', unit: 'km', road: 'Str. Lunga' }, cardStyle: 'none', carplay: true, lang: 'ro' }, sg)],
            ['b8-none-carplay-right', Object.assign({ turn: rt, cardStyle: 'none', carplay: true, lang: 'ro', gPos: { stack: true, x: 1338, y: 120, rpmX: 1640 } }, sg)],
            ['b8-none-carplay-right-lanes', Object.assign({ turn: Object.assign({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei', then: { kind: 'turn', dir: 'LEFT', gap: 120 }, lanes: benzi }), cardStyle: 'none', carplay: true, lang: 'ro', gPos: { stack: true, x: 1338, y: 70, rpmX: 1640 } }, sg)],
            ['b8-none-carplay-clean', Object.assign({ turn: rt, cardStyle: 'none', carplay: true, lang: 'ro', gPos: { clean: true, x: 1345, y: 160, rpmX: 1640 } }, sg)],
            ['b8-none-carplay-clean-short', Object.assign({ turn: { kind: 'turn', dir: 'LEFT', dist: '1.5', unit: 'km', road: 'Str. Lunga' }, cardStyle: 'none', carplay: true, lang: 'ro', gPos: { clean: true, x: 1345, y: 160, rpmX: 1640 } }, sg)],
            ['b8-none-carplay-clean-lanes', Object.assign({ turn: Object.assign({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei', then: { kind: 'turn', dir: 'LEFT', gap: 120 }, lanes: benzi }), cardStyle: 'none', carplay: true, lang: 'ro', gPos: { clean: true, x: 1345, y: 110, rpmX: 1640 } }, sg)],
            ['b8-none-carplay-then', Object.assign({ turn: { kind: 'turn', dir: 'LEFT', dist: '10', unit: 'm', road: 'Turn left', then: { kind: 'turn', dir: 'RIGHT', gap: 120 } }, cardStyle: 'none', carplay: true, lang: 'ro' }, sg)],
            ['b8-none-carplay-center', Object.assign({ turn: rt, cardStyle: 'none', carplay: true, lang: 'ro', gCenter: true }, sg)],
            ['b8-none-carplay-center-then', Object.assign({ turn: { kind: 'turn', dir: 'LEFT', dist: '10', unit: 'm', road: 'Turn left', then: { kind: 'turn', dir: 'RIGHT', gap: 120 } }, cardStyle: 'none', carplay: true, lang: 'ro', gCenter: true }, sg)],
            ['b8-none-carplay-center-lanes', Object.assign({ turn: Object.assign({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei', then: { kind: 'turn', dir: 'LEFT', gap: 120 }, lanes: benzi }), cardStyle: 'none', carplay: true, lang: 'ro', gCenter: true }, sg)],
            ['b8-none-wide-right', Object.assign({ turn: rt, cardStyle: 'none', carplay: true, lang: 'ro', slantX: 1130, gPos: { k: 1, x: 1110, y: 150, rpmX: 1640 } }, sg)],
            ['b8-none-wide-right-short', Object.assign({ turn: { kind: 'turn', dir: 'LEFT', dist: '10', unit: 'm', road: 'Exit the parking lot' }, cardStyle: 'none', carplay: true, lang: 'en', slantX: 1130, gPos: { k: 1, x: 1110, y: 150, rpmX: 1640 } }, sg)],
            // 0.31.1: every sign in the card (the same left padding)
            ...[['straight', { kind: 'turn', dir: 'STRAIGHT_ON' }], ['slight-right', { kind: 'turn', dir: 'SLIGHT_RIGHT' }], ['right', { kind: 'turn', dir: 'RIGHT' }],
                ['left', { kind: 'turn', dir: 'LEFT' }], ['sharp-left', { kind: 'turn', dir: 'HARD_LEFT' }], ['keep-right', { kind: 'keep', dir: 'RIGHT' }],
                ['uturn-left', { kind: 'turn', dir: 'UTURN_LEFT' }], ['roundabout', { kind: 'roundabout', exit: 1, exitAngle: 90, side: 'right' }],
                ['roundabout-left', { kind: 'roundabout', exit: 3, exitAngle: 270, side: 'right' }], ['destination', { kind: 'destination' }]]
                .map((e) => ['b8-none-sign-' + e[0], Object.assign({ turn: Object.assign({ dist: '300', unit: 'm', road: 'Calea Victoriei' }, e[1]), cardStyle: 'none', carplay: true, lang: 'ro' }, sg)]),
            // 0.49.1: the user's simulation: 149 km/h, a national road, a motorway, a county road; one address line and two
            ...[['dn-1', 'DN1 Calea Bucureștilor', 'SLIGHT_RIGHT'], ['dn-2', 'DN1 Calea Bucureștilor spre Ploiești și Brașov', 'SLIGHT_RIGHT'],
                ['a-1', 'A1 spre Pitești', 'RIGHT'], ['a-2', 'A1 Autostrada București - Pitești spre Sibiu', 'RIGHT'],
                ['dj-1', 'DJ401 Bulevardul 1 Mai', 'LEFT'], ['dj-2', 'DJ401 Șoseaua Olteniței spre Popești-Leordeni', 'LEFT']]
                .map((e) => ['pc-sim-' + e[0], Object.assign({ turn: { kind: 'turn', dir: e[2], dist: '2.4', unit: 'km', road: e[1] }, dest: { travelS: 4200, distM: 96000 }, cardStyle: 'card', carplay: true, lang: 'ro', limit: 130, range: 611 }, sg, { speed: 149 })]),
            // the same simulation on Full (cardStyle g), night and day, and its tyre card
            ...[['dn-1', 'DN1 Calea Bucureștilor', 'SLIGHT_RIGHT'], ['dn-2', 'DN1 Calea Bucureștilor spre Ploiești și Brașov', 'SLIGHT_RIGHT'],
                ['a-1', 'A1 spre Pitești', 'RIGHT'], ['a-2', 'A1 Autostrada București - Pitești spre Sibiu', 'RIGHT'],
                ['dj-1', 'DJ401 Bulevardul 1 Mai', 'LEFT'], ['dj-2', 'DJ401 Șoseaua Olteniței spre Popești-Leordeni', 'LEFT'],
                ['day-1', 'A1 spre Pitești', 'RIGHT', { cardDay: 'day' }], ['day-2', 'DJ401 Șoseaua Olteniței spre Popești-Leordeni', 'LEFT', { cardDay: 'day' }],
                ['bc-tyres', 'A1 spre Pitești', 'RIGHT', { bc: 1, tyres: [[2.4, 2.4, 2.5, 2.2], [2.4, 2.4, 2.5, 2.5], [27, 27, 28, 26]] }]]
                .map((e) => ['g-sim-' + e[0], Object.assign({ turn: { kind: 'turn', dir: e[2], dist: '2.4', unit: 'km', road: e[1] }, dest: { travelS: 4200, distM: 96000 }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, tank: 52, temps: [4, 92], range: 611, cons: [7.4, null] }, sg, e[3] || {}, { speed: 149 })]),
            ['pc-bc-cons', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '2.4', unit: 'km', road: 'A1 spre Pitești' }, dest: { travelS: 4200, distM: 96000 }, cardStyle: 'card', carplay: true, lang: 'ro', limit: 130, bc: 2, tank: 52, temps: [4, 92], range: 611, cons: [7.4, null], avgSpeed: 58, inst: { n: 6.8, u: 'l/100' }, tyres: [[2.4, 2.4, 2.5, 2.5], [2.4, 2.4, 2.5, 2.5]] }, sg, { speed: 124 })],   // 0.49.2: the instant consumption bottom right, the turn stays
            ['pc-bc-cons-stop', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '2.4', unit: 'km', road: 'A1 spre Pitești' }, dest: { travelS: 4200, distM: 96000 }, cardStyle: 'card', carplay: true, lang: 'ro', limit: 130, bc: 2, tank: 52, temps: [4, 92], range: 611, cons: [7.4, null], avgSpeed: 58, inst: { n: 0.9, u: 'l/h' }, tyres: [[2.4, 2.4, 2.5, 2.5], [2.4, 2.4, 2.5, 2.5]] }, sg, { speed: 0 })],   // 0.49.2: the instant consumption bottom right, the turn stays
            ['pc-bc-tyres', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '2.4', unit: 'km', road: 'A1 spre Pitești' }, dest: { travelS: 4200, distM: 96000 }, cardStyle: 'card', carplay: true, lang: 'ro', limit: 130, bc: 1, tank: 52, temps: [4, 92], range: 611, cons: [7.4, null], tyres: [[2.4, 2.4, 2.5, 2.2], [2.4, 2.4, 2.5, 2.5], [27, 27, 28, 26]] }, sg, { speed: 124 })],
            ['pc-sim-day-1', Object.assign({ cardDay: 'day', range: 611, turn: { kind: 'turn', dir: 'RIGHT', dist: '2.4', unit: 'km', road: 'A1 spre Pitești' }, dest: { travelS: 4200, distM: 96000 }, cardStyle: 'card', carplay: true, lang: 'ro', limit: 130 }, sg, { speed: 149 })],
            ['pc-sim-day-2', Object.assign({ cardDay: 'day', range: 611, turn: { kind: 'turn', dir: 'LEFT', dist: '2.4', unit: 'km', road: 'DJ401 Șoseaua Olteniței spre Popești-Leordeni' }, dest: { travelS: 4200, distM: 96000 }, cardStyle: 'card', carplay: true, lang: 'ro', limit: 130 }, sg, { speed: 149 })],
            // 0.49.1: Part's circle with road numbers and a street on two lines
            ...[['code', 'DJ401 Bulevardul 1 Mai', 'RIGHT'], ['code-a', 'A1 spre Pitești', 'SLIGHT_RIGHT'], ['two', 'Bulevardul Regina Elisabeta spre Piața Universității', 'LEFT'],
                ['two-code', 'DN7 Calea Bucureștilor spre Găești', 'RIGHT'], ['e-code', 'E81 Autostrada Soarelui', 'STRAIGHT_ON']]
                .map((e) => ['pc-road-' + e[0], Object.assign({ turn: { kind: 'turn', dir: e[2], dist: '1.2', unit: 'km', road: e[1] }, dest: { travelS: 2100, distM: 30000 }, cardStyle: 'card', carplay: true, lang: 'ro', limit: 90 }, sg, { speed: 84 })]),
            // 0.49.1: every sign in Part's circle (the same room above the sign and under the arrival)
            ...[['straight', { kind: 'turn', dir: 'STRAIGHT_ON' }], ['slight-right', { kind: 'turn', dir: 'SLIGHT_RIGHT' }], ['right', { kind: 'turn', dir: 'RIGHT' }],
                ['left', { kind: 'turn', dir: 'LEFT' }], ['sharp-left', { kind: 'turn', dir: 'HARD_LEFT' }], ['keep-right', { kind: 'keep', dir: 'RIGHT' }],
                ['uturn-left', { kind: 'turn', dir: 'UTURN_LEFT' }], ['roundabout', { kind: 'roundabout', exit: 1, exitAngle: 90, side: 'right' }],
                ['roundabout-left', { kind: 'roundabout', exit: 3, exitAngle: 270, side: 'right' }], ['destination', { kind: 'destination' }]]
                .map((e) => ['pc-sign-' + e[0], Object.assign({ turn: Object.assign({ dist: '300', unit: 'm', road: 'Strada Plopilor' }, e[1]), dest: { travelS: 2100, distM: 30000 }, cardStyle: 'card', carplay: true, lang: 'ro' }, sg)]),
            ['b8-none-limit', Object.assign({ turn: rt, cardStyle: 'none', carplay: true, lang: 'ro', limit: 130 }, sg, { speed: 138 })],
            ['b8-none-limit-50', Object.assign({ turn: rt, cardStyle: 'none', carplay: true, lang: 'ro', limit: 50 }, sg, { speed: 49 })],
            ['b8-none-thai', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'ถนนสุขุมวิท' }, cardStyle: 'none', carplay: true, lang: 'en' }, sg,
                { media: { show: true, title: 'บอดี้สแลม - ความเชื่อ', song: 'ความเชื่อ', artist: 'บอดี้สแลม', radio: false } })],
            ['g-oil-cold', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, cover: true }, sg, { speed: 38, temps: [4, 52] })],
            ['g-thai', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'ถนนสุขุมวิท' }, cardStyle: 'g', carplay: true, lang: 'th', limit: 130, cover: true }, sg, { speed: 138, media: { show: true, title: 'บอดี้สแลม - ความเชื่อ', song: 'ความเชื่อ', artist: 'บอดี้สแลม', radio: false } })],
            ['g-hybrid', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, cover: true }, sg, { speed: 0, soc: 100 })],
            ['g-carplay', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, cover: true }, sg, { speed: 138 })],
            ['g-temp-row', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, gTemp: 'row' }, sg, { speed: 138 })],
            ['g-side', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, gSide: true, warn: { level: 'yellow', text: 'Usa sofer deschisa', fresh: false, more: 0 } }, sg, { speed: 138 })],
            ['g-next1', Object.assign({ turn: { kind: 'turn', dir: 'STRAIGHT_ON', dist: '800', unit: 'm', road: 'toward DJ401 Bulevardul 1 Mai', next: { kind: 'turn', dir: 'RIGHT', road: 'DJ401 Bulevardul 1 Mai', gap: 0 } }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50 }, sg, { speed: 74 })],
            ['g-next2', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai', next: { kind: 'turn', dir: 'LEFT', road: 'Strada Miorița', gap: 1200 } }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50 }, sg, { speed: 74 })],
            ['g-next3', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '2.5', unit: 'km', road: 'A1 spre Pitești', next: { kind: 'turn', dir: 'RIGHT', road: 'Ieșirea 12 DN7 Găești', gap: 18000 } }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130 }, sg, { speed: 120 })],
            ['g-dest', Object.assign({ turn: { kind: 'destination', dist: '300', unit: 'm', road: 'Home', flag: true }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg, { speed: 20 })],
            ['g-day1', Object.assign({ cardDay: 'day', turn: { kind: 'turn', dir: 'STRAIGHT_ON', dist: '800', unit: 'm', road: 'toward DJ401 Bulevardul 1 Mai', next: { kind: 'turn', dir: 'RIGHT', road: 'DJ401 Bulevardul 1 Mai', gap: 0 } }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50 }, sg, { speed: 74 })],
            ['g-day2', Object.assign({ cardDay: 'day', turn: { kind: 'turn', dir: 'RIGHT', dist: '2.5', unit: 'km', road: 'A1 spre Pitești', next: { kind: 'turn', dir: 'RIGHT', road: 'Ieșirea 12 DN7 Găești', gap: 18000 } }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130 }, sg, { speed: 120 })],
            ['g-day-song', Object.assign({ cardDay: 'day', turn: { kind: 'turn', dir: 'STRAIGHT_ON', dist: '0', unit: 'm', road: 'toward Strada Mecanizarii', next: { kind: 'turn', dir: 'LEFT', road: 'Strada Mecanizarii' } }, cardStyle: 'g', carplay: true, lang: 'ro', warn: { level: 'yellow', text: 'Usa sofer deschisa', fresh: false, more: 0 } }, sg, { speed: 0 })],
            ['g-day-nodist', Object.assign({ cardDay: 'day', turn: { kind: 'turn', dir: 'STRAIGHT_ON', dist: '', unit: 'm', road: 'toward Strada Mecanizarii', next: { kind: 'turn', dir: 'LEFT', road: 'Strada Mecanizarii' } }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg, { speed: 0 })],
            ['g-nodist', Object.assign({ turn: { kind: 'turn', dir: 'STRAIGHT_ON', dist: '', unit: 'm', road: 'toward Strada Mecanizarii' }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg, { speed: 0 })],
            ['g-w-night-fuel', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, warn: { level: 'yellow', text: 'Rezerva de combustibil', fresh: true, more: 0 } }, sg, { speed: 48 })],
            ['g-w-night-fuelgrey', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, warn: { level: 'yellow', text: 'Rezerva de combustibil', fresh: false, more: 0 } }, sg, { speed: 48 })],
            ['g-w-night-ice', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, warn: { level: 'yellow', text: 'Pericol de polei', fresh: true, more: 0 } }, sg, { speed: 48 })],
            ['g-w-night-door', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, warn: { level: 'yellow', text: 'Usa sofer deschisa', fresh: true, more: 1 } }, sg, { speed: 48 })],
            ['g-w-day-fuel', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, cardDay: 'day', warn: { level: 'yellow', text: 'Rezerva de combustibil', fresh: true, more: 0 } }, sg, { speed: 48 })],
            ['g-w-day-fuelgrey', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, cardDay: 'day', warn: { level: 'yellow', text: 'Rezerva de combustibil', fresh: false, more: 0 } }, sg, { speed: 48 })],
            ['g-w-day-ice', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, cardDay: 'day', warn: { level: 'yellow', text: 'Pericol de polei', fresh: true, more: 0 } }, sg, { speed: 48 })],
            ['g-w-day-door', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, cardDay: 'day', warn: { level: 'yellow', text: 'Usa sofer deschisa', fresh: true, more: 1 } }, sg, { speed: 48 })],
            ['g-red', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, blink: true }, sg, { speed: 74 })],
            ['g-red-off', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, blink: 300 }, sg, { speed: 74 })],   // 0.48.0: the sign's red flash off
            ['g-red-day', Object.assign({ cardDay: 'day', turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50, blink: true }, sg, { speed: 74 })],
            ['part-card', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai', next: { kind: 'turn', dir: 'LEFT', road: 'Strada Miorita', gap: 1200 } }, cardStyle: 'card', carplay: true, lang: 'ro' }, sg)],
            ['part-card-limit', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Strada Plopilor', next: { kind: 'turn', dir: 'LEFT', road: 'Strada Miorita', gap: 1200 } }, cardStyle: 'card', carplay: true, lang: 'ro', limit: 130, road2: 1 }, sg, { speed: 124 })],   // 0.49.1: the limit on the circle's rim,
            ['part-card-day', Object.assign({ cardDay: 'day', turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai', next: { kind: 'turn', dir: 'LEFT', road: 'Strada Miorita', gap: 1200 } }, cardStyle: 'card', carplay: true, lang: 'ro' }, sg)],
            ['g-arr-ok', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai', next: { kind: 'turn', dir: 'LEFT', road: 'Strada Miorita', gap: 1200 } }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg)],
            ['g-arr-low', Object.assign({ range: 110, turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg)],
            ['g-arr-out', Object.assign({ range: 60, turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg)],
            ['g-arr-day', Object.assign({ cardDay: 'day', range: 110, turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg)],
            ['g-arr-day-out', Object.assign({ cardDay: 'day', range: 12, turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg)],
            ['g-arr-photo', Object.assign({ range: 324, turn: { kind: 'turn', dir: 'STRAIGHT_ON', dist: '0', unit: 'm', road: 'toward Strada Mecanizarii', next: { kind: 'turn', dir: 'RIGHT', road: 'Str. Plopilor' } }, dest: { travelS: 2760, distM: 29000 }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg, { speed: 0 })],
            ['g-arr-long', Object.assign({ range: 324, turn: { kind: 'turn', dir: 'STRAIGHT_ON', dist: '0', unit: 'm', road: 'toward Strada Mecanizarii', next: { kind: 'turn', dir: 'LEFT', road: 'Strada Mecanizarii' } }, dest: { travelS: 9540, distM: 217000 }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg, { speed: 0 })],
            ['g-inst', Object.assign({ inst: { n: 12.4, u: 'l/100' }, turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg)],
            ['g-inst-stop', Object.assign({ inst: { n: 1.3, u: 'l/h' }, turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'DJ401 Bulevardul 1 Mai' }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg)],
            ['g-day3', Object.assign({ cardDay: 'day', turn: { kind: 'destination', dist: '300', unit: 'm', road: 'Home', flag: true }, cardStyle: 'g', carplay: true, lang: 'ro' }, sg, { speed: 20 })],
            ['g-next4', Object.assign({ turn: { kind: 'turn', dir: 'LEFT', dist: '150', unit: 'm', road: 'Strada Toporași' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 50 }, sg, { speed: 40 })],
            ['g-tyres', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, bc: 1, tyres: [[2.4, 2.4, 2.6, 2.1], [2.4, 2.4, 2.6, 2.6], [27, 27, 28, 26]] }, sg, { speed: 138 })],
            ['g-tr-k85', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, gCardTR: { k: 0.85, x: 1585, y: 180 } }, sg, { speed: 138 })],
            ['g-m-left', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, gM: 'left' }, sg, { speed: 138 })],
            ['g-m-top', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, gM: 'top' }, sg, { speed: 138 })],
            ['g-m-band', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, gM: 'band' }, sg, { speed: 138 })],
            ['g-temp-band', Object.assign({ turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, cardStyle: 'g', carplay: true, lang: 'ro', limit: 130, gTemp: 'band' }, sg, { speed: 138 })],
            ['g-android', Object.assign({ turn: rt, cardStyle: 'g', lang: 'ro' }, sg, { speed: 49 })],
            ['g-volume', Object.assign({ turn: { kind: 'turn', dir: 'LEFT', dist: '1.5', unit: 'km', road: 'Soseaua Kiseleff' }, cardStyle: 'g', carplay: true, lang: 'ro', volume: 14, cover: true }, sg, { speed: 72 })],
            ['b8-none-carplay-lanes', Object.assign({ turn: Object.assign({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei', then: { kind: 'turn', dir: 'LEFT', gap: 120 }, lanes: benzi }), cardStyle: 'none', carplay: true, lang: 'ro' }, sg)],
            // 0.30.0 (Figma 255:2 / 255:41): the BC card under the map, the song under the speed
            ['b8-none-consumption', Object.assign({ turn: rt, cardStyle: 'none', bc: 2, inst: { n: 12.7, u: 'l/100' }, cons: [7.4, null], avgSpeed: 58 }, sg)],
            ['b8-none-pressure', Object.assign({ turn: rt, cardStyle: 'none', bc: 1, tyres: [[2.4, 2.4, 1.7, 2.6], [2.4, 2.4, 2.4, 2.4]] }, sg)]]
            .forEach((e) => shots.push(Object.assign({ name: e[0] }, B, e[1])));
    }
    // 0.24.0: the two circles layout (circles.js, Figma "Doua cercuri")
    const C0 = { circles: true, map: true, tank: 62, temps: [5, 92], speed: 87, rpm: 2300, cons: [6.8, null], range: 512, drive: { km: 34.2, min: 42 } };
    const route = { dest: { travelS: 1860, distM: 19000 }, turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei', lanes: benzi } };
    const song = { media: { show: true, title: 'Keane - Somewhere Only We Know', song: 'Somewhere Only We Know', artist: 'Keane', radio: false }, cover: true, progress: { elapsed: 94, total: 232 } };
    [['circles-0-route', route], ['circles-0b-route-music', Object.assign({}, route, song)], ['circles-music', song], ['circles-computer', {}],
        ['circles-pressure', { bc: 1, tyres: [[2.4, 2.4, 2.3, 2.5], [2.4, 2.4, 2.4, 2.4]] }], ['circles-pressure-route', Object.assign({ bc: 1, tyres: [[2.4, 2.4, 1.9, 2.5], [2.4, 2.4, 2.4, 2.4]] }, route)],
        ['circles-computer-route-red', Object.assign({ bc: 2, rpm: 4700, speed: 132 }, route)], ['circles-low-range', { range: 42, tank: 6 }],
        ['circles-radio-route', Object.assign({ media: { show: true, title: 'Kiss FM', radio: true, freq: '96.1', unit: 'MHz' } }, route)],
        ['circles-volume', Object.assign({ volume: 14 }, song)], ['circles-warning', { warn: { level: 'yellow', text: 'Driver door open', fresh: true, more: 0 } }],
        ['circles-th-route-music', Object.assign({ lang: 'th' }, route, song)], ['circles-not-ready', { ready: false, speed: 0, rpm: 0, trip: { km: 18.2, min: 26, cons: 7.4 } }],
        ['circles-no-data', { speed: null, rpm: null, cons: null, range: null, tank: null }]]
        .forEach((e) => shots.push(Object.assign({ name: e[0] }, C0, e[1])));
    // 0.29.0: the full map with one circle (one.js, Figma 243:18 / 243:43)
    [['one-route', route], ['one-route-music', Object.assign({}, route, song)], ['one-music', song], ['one-idle', {}],
        ['one-low-range', Object.assign({ range: 42, tank: 6 }, route)], ['one-volume', Object.assign({ volume: 14 }, route, song)],
        ['one-not-sharp', Object.assign({ sharpMap: 'off' }, route)]]
        .forEach((e) => shots.push(Object.assign({ name: e[0] }, C0, { circles: false, one: true }, e[1])));
    shots.filter((s) => !process.env.PREVIEW_MATCH || s.name.indexOf(process.env.PREVIEW_MATCH) >= 0).forEach((s) => {
        let t = Date.UTC(2026, 11, 7, 10, 30);   // 12:30 in Romania (the clock's fallback without the car's offset)
        const cr = new FakeCR();
        const th = new (s.one ? OneTheme : s.circles ? CirclesTheme : Theme)(cr, { now: () => t, sharpMap: s.sharpMap, units: s.units, pressure: s.pressure, cons: s.consUnit, lang: s.lang, cardStyle: s.cardStyle || process.env.PREVIEW_CARD, cardDay: s.cardDay, gPos: s.gPos, gCenter: s.gCenter, slantX: s.slantX, gTemp: s.gTemp, gM: s.gM, gCard: s.gCard, gCardTR: s.gCardTR, gSide: s.gSide, timers: false, mapBright: process.env.PREVIEW_DIM, accent: process.env.PREVIEW_ACCENT ? process.env.PREVIEW_ACCENT.split(',').map(Number) : null }).build();   // 0.20.0: fades at their end
        if (s.map) cr.serviceHost('panel');
        t += 1000;
        th.setValues(s.speed, s.rpm);
        if (s.cons) th.setCons(s.cons[0], s.cons[1]);
        if (s.soc != null) th.setSoc(s.soc);
        if (s.range != null) th.setRange(s.range);
        if (s.tank != null) th.setTank(s.tank);
        if (s.tyres) th.setTyres(s.tyres[0], s.tyres[1], s.tyres[2]);
        if (s.avgSpeed != null) th.setAvgSpeed(s.avgSpeed);
        if (s.bc) th.setBc(th.circle && s.bc === 2 ? 0 : s.bc);   // 0.49.2: Part's step 2 is the bottom row (main.js bcApply)
        if (s.temps) th.setTemps(s.temps[0], s.temps[1]);
        if (s.inst) th.setInstCons(s.inst);
        if (s.warn) th.setWarn(s.warn);
        if (s.side) th.setSide(s.side);
        if (s.media) th.setMedia(s.media);
        if (s.cover && process.env.PREVIEW_COVER) {   // a real cover (a baseline JPEG) to look at the blur / dim
            th.setCover(require('./jpeg').decode(fs.readFileSync(process.env.PREVIEW_COVER)));
        } else if (s.cover) {   // a gradient as the cover
            const W = 64, d = Buffer.alloc(W * W * 4, 255);   // RGBA, as jpeg.decode
            for (let i = 0; i < W * W; i++) { d[i * 4] = 40 + (i % W) * 3; d[i * 4 + 1] = 60; d[i * 4 + 2] = 120 + Math.floor(i / W) * 2; }
            th.setCover({ width: W, height: W, data: d });
        }
        if (s.volume !== undefined) th.setVolume(s.volume);   // 0.22.10
        if (s.inst) { th.setInstCons(s.inst); if (th.g || (th.circle && s.bc === 2)) th.setConsInst(true); }   // 0.44.0 (0.49.2: Part's BC step 2)
        if (s.limit !== undefined) { th.setLimit(s.limit); th.limitStep(th.limitT0 + (s.blink ? (typeof s.blink === 'number' ? s.blink : 200) : 6000)); }   // 0.31.2; 0.31.4: past the blink; 0.41.0: s.blink, in it
        if (s.progress) th.setProgress(s.progress);
        if (s.drive) th.setDrive(s.drive);
        if (s.trip) th.setTrip(s.trip);
        if (s.ready === false) th.setReady(false);
        if (s.carplay) th.setAaGuiding(false);   // 0.30.1: CarPlay draws no card of its own
        if (s.turn) { t = Date.UTC(2026, 11, 7, 12, 32); th.setTurn(s.turn, s.dest); }
        if (s.sign) { th.showSign(s.sign); t += 4000; th.signStep(); }
        const f = path.join(out, s.name + '.png');
        fs.writeFileSync(f, compose(cr, map, s.map).png());
        console.log(f + '  (' + cr.layers.size + ' layers/assets, ' + Math.round(cr.bytes / 1024) + ' KB sent at startup)');
    });
    // 0.19.0: the car picture (car.js): the entry after the engine stops, frame by frame, and the start entry fading out
    const Car = require('./car'), pic = Car.pick('JU81');
    if (pic) {
        [[300, 'stopped'], [800, 'stopped'], [1300, 'stopped'], [2200, 'stopped'], [2700, 'intro'], [2200, 'door']].forEach((e) => {
            let t = Date.UTC(2026, 11, 7, 10, 30);
            const cr = new FakeCR();
            const th = new Theme(cr, { now: () => t, car: pic, timers: false }).build();
            cr.serviceHost('panel');
            th.setValues(0, 0); th.setTemps(-2, 92); th.setRange(611); th.setTank(52); th.setCons(7.4, null);
            th.setTrip({ km: 18.2, min: 26, cons: 7.4 });   // 0.20.0: the last drive under the car
            if (e[1] === 'door') th.setDoorText('Usa sofer deschisa');   // 0.20.1: centered under the car
            th.setReady(e[1] === 'intro');
            t += e[0]; th.carStep();
            const f = path.join(out, 'b8-car-' + e[1] + '-' + e[0] + 'ms.png');
            fs.writeFileSync(f, compose(cr, map, true).png());
            console.log(f);
        });
    }
}

/*
 * Simulation: PNG frames at 10 per second from a made-up drive - pulling away, gear changes, SPORT with rpm in
 * the red, approaching a turn (lanes under 600 m), then the next turn and slowing down. From the frames: a GIF (see README).
 *   node apps/threeads_cluster/preview.js <folder> --sim
 */
function sim(out) {
    if (!fs.existsSync(out)) fs.mkdirSync(out);
    const map = fakeMap(), T0 = Date.UTC(2026, 11, 7, 12, 32), FPS = 10, SEC = 12;
    let t = T0;
    const cr = new FakeCR();
    const th = new Theme(cr, { now: () => t }).build();
    cr.serviceHost('panel');
    const R = [0, 105, 62, 43, 33, 26, 21, 17, 14];          // rpm per km/h in gears 1..8
    const benzi = { lanes: [lane('NONE', 0, ['LEFT']), lane('NONE', 0, ['STRAIGHT_ON']), lane('RIGHT', 1), lane('RIGHT', 1)],
        rec: 3, markers: ['SOLID', 'DASHED', 'DASHED', 'DASHED', 'SOLID'] };
    let v = 0, gear = 1, dist = 700, left = 1500, range = 612, n = 0;
    for (let f = 0; f < FPS * SEC; f++) {
        const s = f / FPS, dt = 1 / FPS, sport = s >= 4 && s < 7.5;
        // speed: accelerating, SPORT (hard acceleration), cruising, braking before the turn
        const acc = s < 4 ? 12 : sport ? 18 : s < 9.5 ? 0 : -14;      // km/h per second
        v = Math.max(0, Math.min(115, v + acc * dt));
        let rpm = Math.max(800, v * R[gear]);
        const up = sport ? 4900 : 2600;
        if (rpm > up && gear < 8) { gear++; rpm = Math.max(800, v * R[gear]); }
        if (rpm < 1100 && gear > 1 && acc <= 0) { gear--; rpm = Math.max(800, v * R[gear]); }
        if (s < 0.6) { v = 0; rpm = 800; }
        dist -= 5 * v / 3.6 * dt; left -= 5 * dt; range -= 5 * v / 3.6 * dt / 1000;   // the drive 5x faster, so the turn shows up
        if (dist < 20) { dist = 2400; n++; }
        const d = dist >= 1000 ? (Math.round(dist / 100) / 10).toFixed(1).replace('.', ',') : String(Math.max(10, Math.round(dist / 10) * 10));
        const turn = n === 0 ? { kind: 'turn', dir: 'RIGHT', dist: d, unit: dist >= 1000 ? 'km' : 'm', road: 'Main Street',
            lanes: dist < 600 ? benzi : undefined, then: dist < 300 ? { kind: 'turn', dir: 'LEFT', gap: 120 } : undefined }
            : { kind: 'roundabout', exit: 2, exitAngle: 60, side: 'right', dist: d, unit: dist >= 1000 ? 'km' : 'm', road: 'Central Square' };
        t = T0 + Math.round(s * 1000);
        th.setValues(v, rpm);
        th.setRange(range);
        th.setCons(7.4, null);
        th.setTurn(turn, { travelS: Math.round(left), distM: 18200 - (700 - dist) });
        fs.writeFileSync(path.join(out, 'f' + String(f).padStart(4, '0') + '.png'), compose(cr, map, true).png());
        if (f % 20 === 0) console.log('frame ' + f + ': ' + Math.round(v) + ' km/h, ' + Math.round(rpm) + ' rpm, D' + gear + ', ' + d);
    }
}

if (require.main === module) { if (process.argv.indexOf('--sim') > 0) sim(path.resolve(process.argv[2])); else main(); }
module.exports = { compose, fakeMap };
