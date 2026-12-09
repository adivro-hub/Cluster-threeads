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
 * Writes one PNG per variant and state (map present, map missing, values missing, rpm in the red).
 */
const fs = require('fs');
const path = require('path');
const { Canvas } = require('./art');
const { Theme } = require('./theme');
const { FakeCR } = require('./fake_cr');
const L = require('./layout');
const S = require('./shaders');

const CLASS = { ambient: 0, content: 1, overlay: 2, alert: 3 };

/** A made-up navigation map, 1088x480 (what Maps on cluster would send). */
function fakeMap() {
    const w = L.MAP_SRC.w, h = L.MAP_SRC.h, cv = new Canvas(w, h);
    cv.clear('#141b26');
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 60; i++) cv.roundRect(rnd() * w, rnd() * h, 30 + rnd() * 120, 24 + rnd() * 90, 5, '#1a2331');
    cv.roundRect(w * 0.70, h * 0.08, w * 0.16, h * 0.22, 14, '#17271f');
    for (let i = 1; i < 9; i++) cv.line(w * i / 9, 0, w * i / 9 + w * 0.04, h, 4, '#263244');
    for (let i = 1; i < 6; i++) cv.line(0, h * i / 6, w, h * i / 6 - h * 0.05, 4, '#263244');
    cv.polyline([[w * 0.05, h], [w * 0.3, h * 0.62], [w * 0.6, h * 0.48], [w, h * 0.35]], 12, '#3a4a61');
    cv.line(w * 0.62, 0, w * 0.58, h, 11, '#3a4a61');
    cv.polyline([[w * 0.5, h], [w * 0.5, h * 0.6], [w * 0.52, h * 0.47], [w * 0.585, h * 0.44], [w * 0.6, 0]], 11, '#2f8cff');
    const ax = w * 0.5, ay = h * 0.74;
    cv.arc(ax, ay, 0, 24, 0, 360, [47, 140, 255, 70]);
    cv.convex([[ax, ay - 19], [ax + 14, ay + 15], [ax, ay + 7], [ax - 14, ay + 15]], '#ffffff');
    return cv;
}

/** What is under the panel: the BMW gauges (grey stripes, so any unwanted hole stands out) and the bottom strip. */
function stockUnder(cv, bmw) {
    for (let x = -720; x < 1920; x += 40) cv.line(x, 0, x + 720, 720, 10, '#3b3f46');
    cv.fillRect(0, L.STRIP_Y, 1920, 720 - L.STRIP_Y, '#0e1218');
    const y = L.STRIP_Y + 46;   // baseline
    cv.text('14:32', 60, y, 30, '#c9d1dc', { literal: true });
    cv.text('612 km', 960, y, 30, '#c9d1dc', { literal: true, align: 'center' });
    cv.text('4 C', 1500, y, 30, '#c9d1dc', { literal: true });
    cv.text('D', 1810, y + 4, 44, '#ffffff', { literal: true, font: 'bold' });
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
    // the BMW on-board computer, made up, where the variant assumes it is (to be measured in the car)
    const b = bmw || L.VARIANTS.b2.bmw;
    cv.fillRect(b.x, b.y, b.w, b.h, '#0b0d11');
    cv.text('Avg consumption', b.x + 30, b.y + 60, 30, '#8a96a8', { literal: true });
    cv.text('7.4 l/100 km', b.x + 30, b.y + 130, 56, '#ffffff', { literal: true, font: 'bold' });
    cv.text('Trip 1  -  128 km', b.x + 30, b.y + Math.min(178, b.h - 18), 26, '#8a96a8', { literal: true });
}

/** Blends the pixel (r, g, b, a in 0..1, straight alpha) over the canvas. */
function over(cv, x, y, p) {
    const a = p[3];
    if (a <= 0) return;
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
    else if (o.fs === S.RING_FS) fn = S.js.ring(u);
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
    for (let y = 0; y < o.h; y++) {
        for (let x = 0; x < o.w; x++) {
            const i = (y * o.w + x) * 4;
            over(cv, o.x + x, o.y + y, [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, px[i + 3] / 255]);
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
    const C = o.color;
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
function compose(cr, mapCv, mapInPanel, bmw) {
    const cv = new Canvas(L.PANEL.w, L.PANEL.h);
    cv.clear('#000000');
    stockUnder(cv, bmw);
    const list = [];
    cr.layers.forEach((l, ref) => { if (l.kind !== 'asset' && l.kind !== 'font' && l.opts.visible !== false) list.push({ ref: ref, l: l }); });
    list.sort((a, b) => (CLASS[a.l.opts.klass || 'content'] - CLASS[b.l.opts.klass || 'content']) ||
        ((a.l.opts.z || 0) - (b.l.opts.z || 0)) || (a.ref - b.ref));
    const host = cr.hosts.get('map');
    list.forEach((e, i) => {
        // the map: right under the anchor (our first layer covering the rectangle) = the background
        if (i === 0 && host && mapInPanel) drawMap(cv, mapCv, host);
        if (e.l.kind === 'effect') drawEffect(cv, e.l, cr); else if (e.l.kind === 'text') drawText(cv, e.l, cr); else drawImage(cv, e.l);
    });
    // cutouts: what is under the panel shows through all our layers and through the map
    if (cr.cutouts.size) {
        const under = new Canvas(L.PANEL.w, L.PANEL.h);
        under.clear('#000000');
        stockUnder(under, bmw);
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
    const shots = [
        { v: 'a', name: 'a-map', map: true, speed: 87, rpm: 1800 },
        { v: 'a', name: 'a-no-map', map: false, speed: 87, rpm: 1800 },
        { v: 'a', name: 'a-rpm-red', map: true, speed: 142, rpm: 4600 },
        { v: 'a', name: 'a-no-values', map: true, speed: null, rpm: null },
        { v: 'b', name: 'b-map', map: true, speed: 87, rpm: 1800 },
        { v: 'b', name: 'b-rpm-red', map: true, speed: 142, rpm: 4600 },
        { v: 'b2', name: 'b2-map-board-computer', map: true, speed: 87, rpm: 1800 },
        { v: 'b2', name: 'b2-no-map', map: false, speed: 52, rpm: 1400 },
        { v: 'b3', name: 'b3-map-board-computer', map: true, speed: 87, rpm: 1800 },
        { v: 'b3', name: 'b3-142-rpm-red', map: true, speed: 142, rpm: 4600 },
        { v: 'b3', name: 'b3-no-data', map: true, speed: null, rpm: null },
        // the turn card + ETA (Apple / Google Maps via CarPlay); Waze sends no manoeuvre: no card
        { v: 'b3', name: 'b3-turn-right', map: true, speed: 52, rpm: 1400, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', dtd: 18000 } },
        { v: 'b3', name: 'b3-turn-roundabout', map: true, speed: 38, rpm: 1300, dest: { travelS: 4500, distM: 92000 },
            turn: { kind: 'roundabout', exit: 2, exitAngle: 60, side: 'right', dist: '1,2', unit: 'km', road: 'Șoseaua Pipera' } },
        { v: 'b3', name: 'b3-turn-uturn', map: true, speed: 24, rpm: 1100, dest: { travelS: 300, distM: 2100 },
            turn: { kind: 'turn', dir: 'UTURN_LEFT', dist: '80', unit: 'm', road: '' } },
        { v: 'b3', name: 'b3-turn-destination', map: true, speed: 18, rpm: 1000, dest: { travelS: 60, distM: 150 },
            turn: { kind: 'destination', dir: 'RIGHT', flag: true, dist: '150', unit: 'm', road: 'Strada Ion Câmpineanu 11' } },
        { v: 'b3', name: 'b3-turn-no-eta', map: true, speed: 87, rpm: 1800, dest: null,
            turn: { kind: 'branch', dir: 'HIGHWAY_OUT_RIGHT', dist: '2,5', unit: 'km', road: 'A3 Ploiesti - Brasov - iesirea 12 Moara Vlasiei' } },
        // lanes and "then" (the row under the card)
        { v: 'b3', name: 'b3-turn-lanes-then', map: true, speed: 44, rpm: 1300, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', dtd: 18000,
                lanes: { lanes: [lane('NONE', 0, ['LEFT']), lane('NONE', 0, ['STRAIGHT_ON']), lane('NONE', 0, ['STRAIGHT_ON']), lane('RIGHT', 1), lane('RIGHT', 1)],
                    rec: 4, markers: ['SOLID', 'DASHED', 'DASHED', 'SOLID', 'DASHED', 'SOLID'] },
                then: { kind: 'turn', dir: 'LEFT', gap: 120 } } },
        { v: 'b3', name: 'b3-turn-12-lanes', map: true, speed: 71, rpm: 1600, dest: { travelS: 600, distM: 7000 },
            turn: { kind: 'turn', dir: 'STRAIGHT_ON', dist: '1,5', unit: 'km', road: 'Centura',
                lanes: { lanes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (i === 5 || i === 6 ? lane('STRAIGHT_ON', 1)
                    : lane('NONE', 0, [i < 3 ? 'LEFT' : i > 9 ? 'RIGHT' : 'STRAIGHT_ON']))), rec: 5, markers: [] } } },
        { v: 'b3', name: 'b3-turn-then-destination', map: true, speed: 30, rpm: 1200, dest: { travelS: 200, distM: 900 },
            turn: { kind: 'roundabout', exit: 2, exitAngle: 0, side: 'right', dist: '150', unit: 'm', road: '',
                then: { kind: 'destination', dir: 'RIGHT', flag: true, gap: null } } },
    ];
    // B4 (Figma, 07.12.2026): speed + consumption on the left, navigation on the right, bottom BMW area free
    const benzi = { lanes: [lane('NONE', 0, ['LEFT']), lane('NONE', 0, ['STRAIGHT_ON']), lane('RIGHT', 1), lane('RIGHT', 1)],
        rec: 3, markers: ['SOLID', 'DASHED', 'DASHED', 'DASHED', 'SOLID'] };
    shots.push(
        { v: 'b4', name: 'b4-turn-lanes', map: true, speed: 52, rpm: 1800, cons: [7.2, null], dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', dtd: 18000, lanes: benzi } },
        { v: 'b4', name: 'b4-turn-lanes-then', map: true, speed: 128, rpm: 2400, cons: [7.2, null], dest: { travelS: 4500, distM: 92000 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '1,2', unit: 'km', road: 'A3 Ploiesti - Brasov', lanes: benzi,
                then: { kind: 'turn', dir: 'LEFT', gap: 120 } } },
        { v: 'b4', name: 'b4-no-route', map: true, speed: 87, rpm: 1700, cons: [7.4, null] },
        { v: 'b4', name: 'b4-no-data', map: true, speed: null, rpm: null, cons: null },
        { v: 'b4', name: 'b4-full-map', fit: 'full', map: true, speed: 52, rpm: 1800, cons: [7.2, null], dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', dtd: 18000, lanes: benzi } },
        { v: 'b3', name: 'b3-full-map', fit: 'full', map: true, speed: 87, rpm: 1800 },
        { v: 'b4', name: 'b4-no-map', map: false, speed: 0, rpm: 800, cons: [7.2, null] });
    // B5 (07.12.2026): map on the left 2/3 with navigation, speed and rpm on the right
    shots.push(
        { v: 'b5', name: 'b5-turn-lanes', map: true, speed: 52, rpm: 1800, cons: [7.2, null], drive: ['D4', 'COMFORT'], range: 612, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', dtd: 18000, lanes: benzi } },
        { v: 'b5', name: 'b5-turn-lanes-then', map: true, speed: 128, rpm: 4600, cons: [8.4, null], drive: ['S5', 'SPORT+'], range: 438, dest: { travelS: 4500, distM: 92000 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '1,2', unit: 'km', road: 'A3 Ploiesti - Brasov', lanes: benzi,
                then: { kind: 'turn', dir: 'LEFT', gap: 120 } } },
        { v: 'b5', name: 'b5-no-route', map: true, speed: 87, rpm: 1700, cons: [7.4, null], drive: ['D6', 'ECO PRO'], range: 85 },
        { v: 'b5', name: 'b5-no-data', map: true, speed: null, rpm: null, cons: null });
    // B8 0.8.0: the BC button circle (Figma 37:2 / 37:73)
    shots.push(
        { v: 'b8', name: 'b8-bc-pressure', map: true, tank: 52, limit: 50, temps: [-2, 92], speed: 135, rpm: 2200, cons: [7.4, null], range: 611, bc: 1, dest: { travelS: 1560, distM: 18200 },
            tyres: [[2.4, 2.4, 2.5, 2.2], [2.5, 2.5, 2.7, 2.7]], turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', lanes: benzi } },
        { v: 'b8', name: 'b8-warning-red', map: true, tank: 52, temps: [-2, 92], speed: 135, rpm: 2200, cons: [7.4, null], range: 611,
            warn: { level: 'red', text: 'Low engine oil pressure', fresh: true, more: 1 }, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor' } },
        { v: 'b8', name: 'b8-warning-yellow-old', map: true, tank: 52, temps: [-2, 92], speed: 135, rpm: 2200, cons: [7.4, null], range: 611,
            warn: { level: 'yellow', text: 'Driver door open', fresh: false, more: 0 } },
        { v: 'b8', name: 'b8-bc-consumption', map: true, limit: 130, inst: { n: 6.8, u: 'l/100' }, temps: [-2, 92], speed: 135, rpm: 2200, cons: [7.4, null], range: 611, bc: 2, avgSpeed: 58, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', lanes: benzi } },
        // media without a cover (radio with no station image): the orange placeholder, in the card and blurred on the right
        { v: 'b8', name: 'b8-media-no-cover', map: true, tank: 52, temps: [-2, 92], speed: 72, rpm: 1600, cons: [7.4, null], range: 611,
            media: { show: true, title: 'Radio Station', radio: true, freq: '90.8', unit: 'MHz' } },
        // 0.12.0: US units (mph, miles, deg F, mpg), the consumption circle
        { v: 'b8', name: 'b8-units-us', units: 'us', map: true, limit: 65, inst: { n: 6.8, u: 'l/100' }, temps: [-2, 92], speed: 105, rpm: 2200, cons: [7.4, null], range: 611, tank: 52, bc: 2, avgSpeed: 58, dest: { travelS: 1560, distM: 18200 },
            turn: { kind: 'turn', dir: 'RIGHT', dist: '0.2', unit: 'mi', road: 'Main Street', lanes: benzi } },
        // the car not ready to drive (before the engine starts / after it stops): the map window closed
        { v: 'b8', name: 'b8-not-ready', map: true, ready: false, tank: 52, temps: [-2, 92], speed: 0, rpm: 0, cons: [7.4, null], range: 611 });
    shots.forEach((s) => {
        let t = 0;
        const cr = new FakeCR();
        const th = new Theme(cr, { variant: s.v, now: () => t, mapFit: s.fit, units: s.units }).build();
        if (s.map) cr.serviceHost('panel');
        t += 1000;
        th.setValues(s.speed, s.rpm);
        if (s.cons) th.setCons(s.cons[0], s.cons[1]);
        if (s.drive) th.setDrive(s.drive[0], s.drive[1]);
        if (s.range != null) th.setRange(s.range);
        if (s.tank != null) th.setTank(s.tank);
        if (s.tyres) th.setTyres(s.tyres[0], s.tyres[1]);
        if (s.avgSpeed != null) th.setAvgSpeed(s.avgSpeed);
        if (s.bc) th.setBc(s.bc);
        if (s.temps) th.setTemps(s.temps[0], s.temps[1]);
        if (s.inst) th.setInstCons(s.inst);
        if (s.limit) th.setLimit(s.limit);
        if (s.warn) th.setWarn(s.warn);
        if (s.media) th.setMedia(s.media);
        if (s.ready === false) th.setReady(false);
        if (s.turn) { t = Date.UTC(2026, 11, 7, 12, 32); th.setTurn(s.turn, s.dest); }
        const f = path.join(out, s.name + '.png');
        fs.writeFileSync(f, compose(cr, map, s.map, th.bmw).png());
        console.log(f + '  (' + cr.layers.size + ' layers/assets, ' + Math.round(cr.bytes / 1024) + ' KB sent at startup)');
    });
}

/*
 * Simulation (B5): PNG frames at 10 per second from a made-up drive - pulling away, gear changes, SPORT with rpm in
 * the red, approaching a turn (lanes under 600 m), then the next turn and slowing down. From the frames: a GIF (see README).
 *   node apps/threeads_cluster/preview.js <folder> --sim
 */
function sim(out) {
    if (!fs.existsSync(out)) fs.mkdirSync(out);
    const map = fakeMap(), T0 = Date.UTC(2026, 11, 7, 12, 32), FPS = 10, SEC = 12;
    let t = T0;
    const cr = new FakeCR();
    const th = new Theme(cr, { variant: 'b5', now: () => t }).build();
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
        const turn = n === 0 ? { kind: 'turn', dir: 'RIGHT', dist: d, unit: dist >= 1000 ? 'km' : 'm', road: 'Bulevardul Aviatorilor',
            lanes: dist < 600 ? benzi : undefined, then: dist < 300 ? { kind: 'turn', dir: 'LEFT', gap: 120 } : undefined }
            : { kind: 'roundabout', exit: 2, exitAngle: 60, side: 'right', dist: d, unit: dist >= 1000 ? 'km' : 'm', road: 'Piata Presei Libere' };
        t = T0 + Math.round(s * 1000);
        th.setValues(v, rpm);
        th.setDrive(s < 0.6 ? 'P' : 'D' + gear, sport ? 'SPORT' : 'COMFORT');
        th.setRange(range);
        th.setCons(7.4, null);
        th.setTurn(turn, { travelS: Math.round(left), distM: 18200 - (700 - dist) });
        fs.writeFileSync(path.join(out, 'f' + String(f).padStart(4, '0') + '.png'), compose(cr, map, true, th.bmw).png());
        if (f % 20 === 0) console.log('frame ' + f + ': ' + Math.round(v) + ' km/h, ' + Math.round(rpm) + ' rpm, D' + gear + ', ' + d);
    }
}

if (require.main === module) { if (process.argv.indexOf('--sim') > 0) sim(path.resolve(process.argv[2])); else main(); }
module.exports = { compose, fakeMap };
