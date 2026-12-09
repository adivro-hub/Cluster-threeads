'use strict';
// Cluster theme prototype tests (no unit, no SDK):  node test/cluster_tema.test.js
const assert = require('assert');
const L = require('../apps/threeads_cluster/layout');
const S = require('../apps/threeads_cluster/shaders');
const { Theme, GRACE_MS } = require('../apps/threeads_cluster/theme');
const { FakeCR } = require('../apps/threeads_cluster/fake_cr');
const T = require('../apps/threeads_cluster/turn');
const nav = require('../apps/threeads_cluster/nav');
const realArt = require('../apps/threeads_cluster/art');

let n = 0;
function test(name, fn) { fn(); n++; console.log('ok  ' + name); }

/* fake art: same shapes, no fonts (protocol tests don't need glyphs) */
const ART = {
    digitAtlas: () => ({ w: 12 * 54, h: 96, d: new Uint8Array(12 * 54 * 96), aspect: 0.56 }),
    label: (t, w, h) => Buffer.alloc(w * h * 4),
};
function make(variant) {
    const clock = { t: 0 };
    const cr = new FakeCR();
    const th = new Theme(cr, { variant: variant, art: ART, now: () => clock.t }).build();
    return { cr: cr, th: th, clock: clock };
}
const sentSince = (cr, i) => cr.msgs.slice(i);
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('srcCrop: same aspect as the window, inside the map, even numbers', () => {
    Object.keys(L.VARIANTS).forEach((k) => {
        const m = L.VARIANTS[k].map, c = L.srcCrop(m.w, m.h, m.biasY);
        assert.ok(Math.abs(c.src_w / c.src_h - m.w / m.h) / (m.w / m.h) < 0.01, k + ': aspect');
        assert.ok(c.src_x >= 0 && c.src_y >= 0 && c.src_x + c.src_w <= L.MAP_SRC.w && c.src_y + c.src_h <= L.MAP_SRC.h, k + ': inside the map');
        [c.src_x, c.src_y, c.src_w, c.src_h].forEach((v) => assert.strictEqual(v % 2, 0));
        assert.ok(c.src_w >= L.MIN_HOST.w && c.src_h >= L.MIN_HOST.h && m.w >= L.MIN_HOST.w && m.h >= L.MIN_HOST.h);
    });
    assert.deepStrictEqual(L.srcCrop(1088, 480), { src_x: 0, src_y: 0, src_w: 1088, src_h: 480 });
});

test('layout: map and gauges inside the panel, above the BMW strip (gear letter, seatbelt light)', () => {
    Object.keys(L.VARIANTS).forEach((k) => {
        const v = L.VARIANTS[k], boxes = [v.map];
        Object.keys(v.gauges).forEach((g) => { const G = v.gauges[g]; [G.box, G.num, G.num2].concat(G.labels || [G.label]).forEach((b) => { if (b) boxes.push(b); }); });
        boxes.forEach((b) => {
            assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= L.PANEL.w, k + ': inside the panel');
            assert.ok(b.y + b.h <= L.stripY(v), k + ': above the bottom BMW area');
        });
    });
});

test('variant A: map corners and dials are not under the hood; dials do not cover the map', () => {
    const v = L.VARIANTS.a, m = v.map;
    // rounded corners: the point on the diagonal at radius r from the corner
    const k = m.r * (1 - Math.SQRT1_2);
    [[m.x + k, m.y + k], [m.x + m.w - k, m.y + k]].forEach((p) => assert.ok(L.hoodY(p[0]) <= p[1], 'corner at x=' + p[0]));
    ['speed', 'rpm'].forEach((g) => {
        const b = v.gauges[g].box, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        // top of the circle (radius 114) and the two points at 45 degrees
        [[cx, cy - 114], [cx - 80, cy - 80], [cx + 80, cy - 80]].forEach((p) => assert.ok(L.hoodY(p[0]) <= p[1], g + ' at x=' + p[0]));
        assert.ok(!overlap(b, m), g + ' over the map');
    });
});

test('formatting: integer speed, rpm in thousands with one decimal, unknown', () => {
    assert.strictEqual(L.fmtSpeed(87.4), '87');
    assert.strictEqual(L.fmtSpeed(null), '--');
    assert.strictEqual(L.fmtRpm(1849), '1.8');
    assert.strictEqual(L.fmtRpm(1850), '1.9');
    assert.strictEqual(L.fmtRpm(undefined), '-.-');
    assert.deepStrictEqual(S.encode('1.8'), { text: [1, 10, 8, 99], len: 3 });
    assert.deepStrictEqual(S.encode('--'), { text: [11, 11, 99, 99], len: 2 });
});

test('build: map host in the panel, with the variant crop; window closed until the map arrives', () => {
    const t = make('a');
    const h = t.cr.hosts.get('map');
    assert.ok(h && h.into === 'panel');
    assert.deepStrictEqual(h.opts, L.hostOpts(L.VARIANTS.a));
    assert.strictEqual(h.opts.shown, true);
    const bg = t.cr.layers.get(t.th.refs.bg);
    assert.strictEqual(bg.opts.fs, S.BG_FS);
    assert.strictEqual(bg.opts.klass, 'content');
    assert.strictEqual(bg.uniforms.u_shape[3], 0, 'closed');
    // the background covers the map rectangle -> it is the anchor (map drawn right under it)
    assert.ok(overlap(bg.opts, h.opts));
    // gauges are above the background (overlay)
    t.cr.layers.forEach((l, ref) => { if (ref !== t.th.refs.bg && l.kind !== 'asset') assert.strictEqual(l.opts.klass, 'overlay'); });
});

test('window: opens when the map is in the panel, closes GRACE_MS after it leaves', () => {
    const t = make('a'), bg = () => t.cr.layers.get(t.th.refs.bg).uniforms.u_shape[3];
    t.cr.serviceHost('panel');
    assert.strictEqual(bg(), 1);
    t.clock.t = 1000;
    t.cr.serviceHost('');                         // the map went back to its slot
    t.clock.t = 1000 + GRACE_MS - 1; t.th.tick();
    assert.strictEqual(bg(), 1, 'still open (a short rebuild)');
    t.clock.t = 1000 + GRACE_MS; t.th.tick();
    assert.strictEqual(bg(), 0, 'closed');
    t.cr.serviceHost('panel');
    assert.strictEqual(bg(), 1);
});

test('host elsewhere (e.g. HUD) or shown 0 does not open the window', () => {
    const t = make('a'), bg = () => t.cr.layers.get(t.th.refs.bg).uniforms.u_shape[3];
    t.cr.emit('host', 'map', { into: 'hud', shown: 1 });
    assert.strictEqual(bg(), 0);
    t.cr.emit('host', 'map', { into: 'panel', shown: 0 });
    assert.strictEqual(bg(), 0);
    t.cr.emit('host', 'hud', { into: 'panel', shown: 1 });
    assert.strictEqual(bg(), 0);
});

test('budget: startup sends little, a speed change ~ a few hundred bytes, same value nothing', () => {
    ['a', 'b'].forEach((v) => {
        const t = make(v);
        assert.ok(t.cr.bytes < 200 * 1024, v + ': startup ' + t.cr.bytes + ' B');
        t.clock.t = 1000; t.th.setValues(87, 1800);
        const b0 = t.cr.bytes, i0 = t.cr.msgs.length;
        t.clock.t = 2000; t.th.setValues(88, 1800);
        const sent = sentSince(t.cr, i0);
        assert.ok(sent.every((m) => m.op === 'uniform'), 'uniforms only');
        assert.ok(sent.length === 3 && t.cr.bytes - b0 < 400, v + ': ' + sent.length + ' messages, ' + (t.cr.bytes - b0) + ' B');
        const b1 = t.cr.bytes;
        t.clock.t = 3000; t.th.setValues(88.2, 1820);  // same display: 88 / 1.8
        assert.strictEqual(t.cr.bytes, b1);
    });
});

test('at most MAX_HZ updates per second; the last value arrives on tick', () => {
    const t = make('a'), num = () => t.cr.layers.get(t.th.refs.speed.num).uniforms.u_text;
    t.clock.t = 1000; t.th.setValues(50, 1500);
    const i0 = t.cr.msgs.length;
    for (let k = 1; k <= 20; k++) { t.clock.t = 1000 + k * 4; t.th.setValues(50 + k, 1500); }
    assert.strictEqual(sentSince(t.cr, i0).length, 0, 'held back');
    t.clock.t = 1200; t.th.tick();
    assert.deepStrictEqual(num(), S.encode('70').text);
});

test('unknown values: dashes, empty arc', () => {
    const t = make('a');
    t.clock.t = 1000; t.th.setValues(null, null);
    const sp = t.cr.layers.get(t.th.refs.speed.box).uniforms.u_val;
    assert.strictEqual(sp[2], 0);
    assert.deepStrictEqual(t.cr.layers.get(t.th.refs.rpm.num).uniforms.u_text, S.encode('-.-').text);
});

test('red zone: rpm only, from 4400 of 5000', () => {
    const t = make('a');
    assert.strictEqual(t.cr.layers.get(t.th.refs.speed.box).uniforms.u_val[1], 2);
    assert.ok(Math.abs(t.cr.layers.get(t.th.refs.rpm.box).uniforms.u_val[1] - 0.88) < 1e-9);
});

test('background (JS twin): BMW strip transparent, opaque black elsewhere, window open / closed', () => {
    const m = L.VARIANTS.a.map;
    const u = (open) => ({ u_size: [1920, 720], u_rect: [m.x, m.y, m.w, m.h], u_shape: [m.r, m.vig, L.STRIP_Y, open] });
    const o = S.js.bg(u(1)), c = S.js.bg(u(0));
    assert.strictEqual(o(1810, 690)[3], 0, 'gear letter free');
    assert.strictEqual(o(606, 680)[3], 0, 'seatbelt light free');
    assert.strictEqual(o(100, 600)[3], 1, 'BMW gauges covered');
    assert.strictEqual(o(960, 20)[3], 1);
    assert.ok(o(960, 300)[3] < 0.01, 'map visible in the center');
    assert.ok(o(m.x + 3, 300)[3] > 0.7, 'vignette on the edge');
    assert.strictEqual(c(960, 300)[3], 1, 'closed: nothing visible from under the panel');
    assert.strictEqual(o(m.x + 2, m.y + 2)[3], 1, 'rounded corner is opaque');
});

test('shaders: GLSL ES 1.00, small, the uniforms sent exist in the shader', () => {
    const t = make('a');
    const used = new Map();
    t.cr.msgs.forEach((msg) => {
        if (msg.op !== 'uniform' && msg.op !== 'bind') return;
        const l = t.cr.layers.get(msg.ref);
        if (!used.has(l.opts.fs)) used.set(l.opts.fs, new Set());
        used.get(l.opts.fs).add(msg.name || msg.sampler);
    });
    [S.BG_FS, S.RING_FS, S.CHIP_FS, S.SHADE_FS, S.DIGITS_FS, S.ARROW_FS, S.LANES_FS].forEach((fs) => {
        assert.ok(/^#version 100\n/.test(fs));
        assert.ok(!/\b(for|while)\s*\(/.test(fs), 'no loops (KOMBI watchdog)');
        // mediump: at least +-2^14 guaranteed; a larger literal may become infinity on the cluster GPU
        (fs.match(/\b\d+(\.\d*)?(e\d+)?\b/g) || []).forEach((x) => assert.ok(Number(x) < 16384, 'literal ' + x));
        assert.ok(/void main\(\)/.test(fs));
        assert.ok(Buffer.byteLength(fs) < 4096, 'small shader');
        assert.ok(!/\bin\b|\bout\b|texture\(/.test(fs.replace(/\/\*[\s\S]*?\*\//g, '')), 'no GLSL 3 syntax');
    });
    used.forEach((names, fs) => names.forEach((nm) => assert.ok(new RegExp('uniform \\w+ ' + nm + '\\b').test(fs), nm)));
});

test('stop: unhost + close the connection (the map goes back to its slot)', () => {
    const t = make('b');
    t.th.stop();
    assert.ok(!t.cr.hosts.has('map'));
    assert.ok(t.cr.closed);
});

test('B2: cutout for the BMW trip computer, inside the map, above the strip; adjustable from settings; closed on stop', () => {
    const t = make('b2');
    const c = t.cr.cutouts.get('panel 1'), b = L.VARIANTS.b2.bmw;
    assert.deepStrictEqual([c.x, c.y, c.w, c.h], [b.x, b.y, b.w, b.h]);
    assert.ok(b.y + b.h <= L.STRIP_Y && b.x + b.w <= L.PANEL.w);
    Object.keys(L.VARIANTS.b2.gauges).forEach((g) => assert.ok(!overlap(L.VARIANTS.b2.gauges[g].box, b), g));
    assert.deepStrictEqual(t.cr.layers.get(t.th.refs.bg).uniforms.u_hole, [b.x, b.y, b.w, b.h]);
    const cr2 = new FakeCR();
    new Theme(cr2, { variant: 'b2', art: ART, bmwRect: { x: 1400, y: 400, w: 480, h: 220 } }).build();
    assert.strictEqual(cr2.cutouts.get('panel 1').x, 1400);
    const cr3 = new FakeCR();
    new Theme(cr3, { variant: 'b2', art: ART, bmwRect: { x: 1400, y: 600, w: 480, h: 220 } }).build();   // in the BMW strip: rejected
    assert.strictEqual(cr3.cutouts.get('panel 1').y, b.y);
    assert.strictEqual(make('a').cr.cutouts.size, 0);
    const tc = L.VARIANTS.b2.turn;   // reserved turn card: visible (under the hood) and away from the rest
    [tc.x, tc.x + tc.w].forEach((x) => assert.ok(L.hoodY(x) <= tc.y, 'card at x=' + x));
    assert.ok(!overlap(tc, b));
    t.th.stop();
    assert.strictEqual(t.cr.cutouts.size, 0);
});

test('B3: speed and rpm in one chip, no fuel; BMW window where the trip computer is', () => {
    const v = L.VARIANTS.b3, t = make('b3');
    assert.ok(!v.gauges.fuel && !t.th.refs.fuel);
    const sp = v.gauges.speed, rp = v.gauges.rpm;
    assert.ok(sp.num.x + 3 * sp.num.h * 0.56 <= rp.num.x, 'speed "142" up to the rpm');
    assert.ok(3 * rp.num.h * 0.56 <= rp.num.w, 'rpm "4.6" inside its rect');
    const in_ = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
    assert.ok(in_(rp.box, sp.box), 'rpm (digit + bar) inside the speed chip');
    assert.deepStrictEqual([rp.box.x + rp.bar.x, rp.box.y + rp.bar.y], [291, 554]);   // as in Figma
    // measured from photos with the theme off (07.12.2026): the trip computer is in the middle of the tachometer
    assert.deepStrictEqual(L.bmwWindow(v), { x: 1150, y: 190, w: 320, h: 320, r: 22 });
    assert.strictEqual(t.cr.cutouts.get('panel 1').h, 320);
    assert.ok(!overlap(v.turn, v.bmw), 'card next to the window, not over it');
    t.clock.t = 1000; t.th.setValues(142, 4600);
    const u = t.cr.layers.get(t.th.refs.rpm.box).uniforms.u_val;
    assert.ok(u[0] >= u[1], 'rpm in the red zone');
});

test('chip: above the red zone the filled bar turns red (JS twin)', () => {
    const f = S.js.chip({ u_size: [112, 106], u_bar: [4, 96, 104, 10], u_bg: [0], u_val: [0.95, 0.88, 1, 0], u_color: [0.95, 0.96, 0.97, 1] });
    assert.ok(f(10, 101)[0] > 0.8 && f(10, 101)[1] < 0.3, 'red above 4400');
    const g = S.js.chip({ u_size: [112, 106], u_bar: [4, 96, 104, 10], u_bg: [0], u_val: [0.4, 0.88, 1, 0], u_color: [0.95, 0.96, 0.97, 1] });
    assert.ok(g(10, 101)[1] > 0.8, 'white normally');
});

test('turn: arrow from the car direction; unknown = dot, never a guessed arrow', () => {
    const A = (m) => { const a = T.arrowOf(m); return [a.mode, a.angle, a.side]; };
    assert.deepStrictEqual(A({ kind: 'turn', dir: 'RIGHT' }), [T.MODE.ARROW, 90, 0]);
    assert.deepStrictEqual(A({ kind: 'turn', dir: 'SLIGHT_LEFT' }), [T.MODE.ARROW, -45, 0]);
    assert.deepStrictEqual(A({ kind: 'turn', dir: 'UTURN_LEFT' }), [T.MODE.UTURN, 0, -1]);
    assert.deepStrictEqual(A({ kind: 'branch', dir: 'HIGHWAY_OUT_RIGHT' }), [T.MODE.ARROW, 40, 0]);
    assert.deepStrictEqual(A({ kind: 'roundabout', exitAngle: 270, side: 'right' }), [T.MODE.ROUNDABOUT, -90, 1]);
    assert.strictEqual(T.arrowOf({ kind: 'roundabout', exitAngle: null }).angle, 999, 'unknown exit: no arm');
    assert.strictEqual(T.arrowOf({ kind: 'destination', dir: 'LEFT' }).mode, T.MODE.DESTINATION);
    assert.strictEqual(T.arrowOf({ kind: 'turn', dir: 'NONE' }).mode, T.MODE.DOT);
    assert.strictEqual(T.arrowOf({ kind: 'follow', dir: 'tunnelX' }).mode, T.MODE.DOT);
    assert.strictEqual(T.arrowOf(null).mode, T.MODE.NONE);
});

test('ETA: Romania time (winter +2, summer +3) + remaining time; finalDestinationInfo without a route = nothing', () => {
    assert.strictEqual(T.clockRO(Date.UTC(2026, 11, 7, 12, 32)), '14:32');
    assert.strictEqual(T.clockRO(Date.UTC(2026, 6, 1, 12, 0)), '15:00');
    assert.strictEqual(T.clockRO(Date.UTC(2026, 2, 29, 0, 59)), '02:59');   // before the switch to summer time
    assert.strictEqual(T.clockRO(Date.UTC(2026, 2, 29, 1, 0)), '04:00');
    assert.deepStrictEqual(T.destinationOf({ travelTime: 4294967295, delayTime: 4294967295 }), { travelS: null, distM: null });
    assert.deepStrictEqual(T.destinationOf({ travelTime: 1560, distance: 18200 }), { travelS: 1560, distM: 18200 });
    assert.deepStrictEqual(T.destinationOf({ travelTime: 90, remainingDistance: { value: 900 } }), { travelS: 90, distM: 900 });
    assert.deepStrictEqual(T.destinationOf({ travelTime: 999999999 }), { travelS: null, distM: null });
    assert.deepStrictEqual(T.destinationOf(null), { travelS: null, distM: null });
    assert.strictEqual(T.fmtLeft(1560), '26 min');
    assert.strictEqual(T.fmtLeft(3900), '1 h 05');
    assert.strictEqual(T.fmtLeft(10), '1 min');
    assert.strictEqual(T.fmtKm(650), '650 m');
    assert.strictEqual(T.fmtKm(8440), '8.4 km');
    assert.strictEqual(T.fmtKm(18200), '18 km');
    assert.strictEqual(T.fmtKm(null), '');
});

test('card: texts (street without diacritics, shortened), roundabout with exit, no ETA when missing', () => {
    const now = Date.UTC(2026, 11, 7, 12, 32), w = (s) => s.length * 10;
    const c = T.cardView({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Șoseaua Ștefan cel Mare', dtd: 18000 }, { travelS: 1560, distM: null }, now, w, 150);
    assert.deepStrictEqual([c.dist, c.eta, c.left, c.km], ['300 m', '14:58', '26 min', '18 km']);
    assert.ok(c.road.length * 10 <= 150 && /^Soseaua Stef.*\.\.\.$/.test(c.road), c.road);
    const r = T.cardView({ kind: 'roundabout', exit: 2, exitAngle: 60, side: 'right', dist: '1,2', unit: 'km', road: 'Pipera' }, null, now);
    assert.deepStrictEqual([r.dist, r.road, r.eta, r.left, r.km], ['1,2 km', 'Exit 2 - Pipera', '', '', '']);
    assert.strictEqual(T.cardView(null, { travelS: 60 }, now), null, 'no maneuver: hidden');
    assert.strictEqual(T.ascii('Câmpineanu – nr. 11 ✓'), 'Campineanu nr. 11');
});

test('card in the theme: hidden until a maneuver arrives, then only changes; null hides it; A has no card', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { variant: 'b3', now: () => clock.t }).build();
    const r = th.refs.turn, all = [r.bg, r.arrow].concat(Object.keys(r.texts).map((k) => r.texts[k]));
    assert.ok(cr.bytes < 200 * 1024, 'startup with fonts: ' + cr.bytes + ' B');
    all.forEach((ref) => assert.strictEqual(cr.layers.get(ref).opts.visible, false));
    const m = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', dtd: 18000 };
    th.setTurn(m, { travelS: 1560, distM: null });
    all.forEach((ref) => assert.strictEqual(cr.layers.get(ref).opts.visible, true));
    assert.strictEqual(cr.layers.get(r.texts.dist).text, '300 m');
    assert.deepStrictEqual(cr.layers.get(r.arrow).uniforms.u_arrow, [1, 90, 0, 0]);
    let i = cr.msgs.length;
    th.setTurn(m, { travelS: 1560, distM: null });
    assert.strictEqual(cr.msgs.length, i, 'same maneuver: nothing sent');
    const b0 = cr.bytes;
    th.setTurn(Object.assign({}, m, { dist: '250' }), { travelS: 1560, distM: null });
    assert.deepStrictEqual(cr.msgs.slice(i).map((x) => x.op), ['text']);
    assert.ok(cr.bytes - b0 < 100, 'new distance: one small message');
    i = cr.msgs.length;
    th.setTurn(null, null);
    assert.ok(cr.msgs.slice(i).every((x) => x.op === 'set' && x.visible === false) && cr.msgs.length - i === all.length);
    assert.ok(!new Theme(new FakeCR(), { variant: 'a', now: () => 0 }).build().refs.turn);
    // in the card and visible (under the hood); texts inside the card rectangle
    const R = L.VARIANTS.b3.turn;
    Object.keys(r.texts).forEach((k) => {
        const o = cr.layers.get(r.texts[k]).opts;
        assert.ok(o.x >= R.x && o.y >= R.y && o.x + o.w <= R.x + R.w && o.y + o.h <= R.y + R.h, k + ' inside the card');
        assert.ok(L.hoodY(o.x) <= o.y && L.hoodY(o.x + o.w) <= o.y, k + ' under the hood');
    });
});

test('card fonts: from the kit atlases, small, with the needed characters', () => {
    const f = realArt.turnFonts();
    assert.ok(f.big.w * f.big.h < 64 * 1024 && f.small.w * f.small.h < 64 * 1024);
    const has = (font, ch) => new RegExp('(^| )' + ch.charCodeAt(0) + ':').test(font.glyphs);
    '0123456789.,: km'.split('').forEach((ch) => assert.ok(has(f.big, ch), 'big ' + ch));
    realArt.ASCII_CHARS.split('').forEach((ch) => assert.ok(has(f.small, ch), 'small ' + ch));
    assert.ok(f.small.width('Bd. Aviatorilor', 26) > 100 && f.small.width('Bd. Aviatorilor', 26) < 250);
});

test('arrow (JS twin): right has ink on the right, not the left; none = transparent', () => {
    const at = (mode, angle, side, x, y) => S.js.arrow({ u_size: [90, 90], u_arrow: [mode, angle, side, 0], u_color: [1, 1, 1, 1] })(x, y)[3];
    assert.ok(at(1, 90, 0, 72, 50) > 0.9 && at(1, 90, 0, 18, 50) < 0.01, 'right');
    assert.ok(at(1, -90, 0, 18, 50) > 0.9 && at(1, -90, 0, 72, 50) < 0.01, 'left');
    assert.ok(at(1, 0, 0, 45, 20) > 0.9, 'straight ahead');
    assert.ok(at(3, 0, -1, 32, 50) > 0.9 && at(3, 0, -1, 58, 70) > 0.9, 'U-turn: goes up on the right, down on the left');
    assert.ok(at(0, 0, 0, 45, 45) === 0);
});

test('nav.js -> card: a CarPlay route with a right turn reaches the card; no route, nothing', () => {
    const tr = nav.Tracker(), now = 10000;
    tr.field('carplay', 'projectedGuidanceActive', true, now);
    tr.events({ viewContent: [{ eventsInView: [{ intersection: { uid: 3, direction: 'RIGHT', formattedDistance: { distance: '300', unit: 'METER' },
        distanceToDestination: 17700, description: { elements: [{ text: 'Bd. Aviatorilor' }] } } }] }] }, now, now);
    const m = tr.view('route', now + 500).show;
    const c = T.cardView(m, null, Date.UTC(2026, 11, 7, 12, 32));
    assert.deepStrictEqual([c.arrow.angle, c.dist, c.road, c.km], [90, '300 m', 'Bd. Aviatorilor', '18 km']);
    assert.strictEqual(tr.view('route', now + 500 + nav.STALE_MS).show, null, 'the old turn no longer shows');
    const tr2 = nav.Tracker();
    assert.strictEqual(tr2.view('route', now).show, null);
});

const lane = (f, hi, o) => ({ follow: f, follows: f === 'NONE' ? [] : [f], others: o || [], hi: !!hi, info: 'NONE' });

test('lanes: codes (to follow white, rest gray), solid lines, at most 8 around the ones to follow', () => {
    const r = T.lanesOf({ lanes: [lane('NONE', 0, ['LEFT']), lane('STRAIGHT_ON', 1), lane('RIGHT', 1, ['STRAIGHT_ON']), lane('NONE', 0, [])],
        markers: ['SOLID', 'DASHED', 'DASHED', 'DASHED', 'SOLID'] });
    assert.deepStrictEqual(r.codes, [2, 10, 16, 9, 9, 9, 9, 9]);
    assert.deepStrictEqual([r.n, r.solid, r.cutL, r.cutR], [4, 1 + 16, false, false]);
    // no highlighted lane: any lane for the route is white
    assert.deepStrictEqual(T.lanesOf({ lanes: [lane('LEFT', 0), lane('NONE', 0, ['RIGHT'])] }).codes.slice(0, 2), [12, 6]);
    const many = [];
    for (let i = 0; i < 12; i++) many.push(i === 9 || i === 10 ? lane('RIGHT', 1) : lane('NONE', 0, ['STRAIGHT_ON']));
    const w = T.lanesOf({ lanes: many, rec: 9 });
    assert.strictEqual(w.n, 8);
    assert.ok(w.cutL && !w.cutR, 'more lanes only on the left');
    assert.strictEqual(w.codes.filter((c) => c === 16).length, 2, 'lanes to follow inside the window');
    assert.strictEqual(T.lanesOf(null), null);
    assert.strictEqual(T.lanesOf({ lanes: [] }), null);
});

test('then: arrow of the next turn and the distance to it (only when known)', () => {
    const now = Date.UTC(2026, 11, 7, 12, 32);
    const c = T.cardView({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', then: { kind: 'turn', dir: 'LEFT', gap: 120 } }, null, now);
    assert.deepStrictEqual([c.then.arrow.angle, c.then.gap], [-90, '120 m']);
    const d = T.cardView({ kind: 'roundabout', exit: 1, then: { kind: 'destination', flag: true, gap: null } }, null, now);
    assert.deepStrictEqual([d.then.arrow.mode, d.then.gap], [T.MODE.DESTINATION, '']);
    assert.strictEqual(T.cardView({ kind: 'turn', dir: 'LEFT' }, null, now).then, null);
});

test('row under the card: shown only with lanes or "then", shrinks to the lanes, sends only changes', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { variant: 'b3', now: () => clock.t }).build(), r = th.refs.turn, St = L.TURN_CARD.strip;
    const vis = (ref) => cr.layers.get(ref).opts.visible;
    const base = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'X' };
    th.setTurn(base, null);
    assert.ok(vis(r.bg) && !vis(r.strip) && !vis(r.lanes) && !vis(r.thenText), 'no lanes and no then: card only');
    const lanes = { lanes: [lane('NONE', 0, ['STRAIGHT_ON']), lane('RIGHT', 1), lane('RIGHT', 1)], markers: [] };
    th.setTurn(Object.assign({}, base, { lanes: lanes }), null);
    assert.ok(vis(r.strip) && vis(r.lanes) && !vis(r.thenArrow));
    assert.strictEqual(cr.layers.get(r.strip).opts.w, St.pad * 2 + 3 * St.cell, 'row shrunk to 3 lanes');
    assert.deepStrictEqual(cr.layers.get(r.lanes).uniforms.u_l0, [0, 16, 16, 9]);
    let i = cr.msgs.length;
    th.setTurn(Object.assign({}, base, { lanes: lanes, dist: '250' }), null);
    assert.deepStrictEqual(cr.msgs.slice(i).map((x) => x.op), ['text'], 'same lanes: only the new distance');
    th.setTurn(Object.assign({}, base, { lanes: lanes, then: { kind: 'turn', dir: 'LEFT', gap: 120 } }), null);
    assert.ok(vis(r.thenText) && vis(r.thenArrow) && vis(r.thenGap));
    assert.strictEqual(cr.layers.get(r.thenGap).text, '120 m');
    const so = cr.layers.get(r.strip).opts, R = L.VARIANTS.b3.turn;
    assert.ok(so.w <= R.w && so.y + so.h <= L.STRIP_Y && so.y >= R.y + R.h, 'under the card, within its width');
    [r.thenText, r.thenArrow, r.thenGap].forEach((ref) => { const o = cr.layers.get(ref).opts; assert.ok(o.x + o.w <= so.x + so.w + 1, 'then inside the row'); });
    th.setTurn(null, null);
    [r.strip, r.lanes, r.thenText, r.thenArrow, r.thenGap].forEach((ref) => assert.strictEqual(vis(ref), false));
});

test('lanes (JS twin): lane to follow white, others gray, solid line between lanes', () => {
    const f = S.js.lanes({ u_size: [146, 56], u_l0: [0, 10, 9, 9], u_l1: [9, 9, 9, 9], u_meta: [2, 1, 0, 0], u_cell: [42, 0.5] });
    const x0 = (146 - 84) / 2;
    const stem = (c) => f(x0 + c * 42 + 21, 0.7 * 56);
    assert.ok(stem(1)[3] > 0.9 && stem(1)[0] > 0.99, 'second lane: white');
    assert.ok(stem(0)[3] > 0.4 && stem(0)[3] < 0.6 && stem(0)[0] < 0.6, 'first: gray');
    assert.ok(f(x0, 0.5 * 56)[3] > 0.4, 'solid line on the left');
    assert.ok(f(x0 + 42, 0.62 * 56)[3] === 0, 'dashed line: has gaps');
    assert.strictEqual(f(x0 + 84 + 8, 28)[3], 0, 'no dots when there are no more lanes');
});

const CAM = { x: L.CAMERA[0], y: L.CAMERA[1], w: L.CAMERA[2] - L.CAMERA[0], h: L.CAMERA[3] - L.CAMERA[1] };

test('driver camera: no card, lane row or BMW window under it (B2, B3, B4, B5)', () => {
    ['b2', 'b3', 'b4', 'b5'].forEach((k) => {
        const v = L.VARIANTS[k], C = L.turnCard(v), R = v.turn, St = C.strip;
        assert.ok(!overlap(R, CAM), k + ': the card');
        assert.ok(!overlap({ x: R.x, y: R.y, w: C.texts.road.x + C.texts.road.w, h: R.h }, CAM), k + ': the card texts');
        const sw = St.maxW || R.w, sx = St.center ? R.x + (R.w - sw) / 2 : R.x;
        assert.ok(!overlap({ x: sx, y: R.y + St.y, w: sw, h: St.h }, CAM), k + ': the lane row');
        if (v.bmw) assert.ok(!overlap(v.bmw, CAM), k + ': the BMW window');
    });
});

test('B4: the map stops at 568, bottom BMW area (speed limit, messages) transparent, nothing of ours there', () => {
    const v = L.VARIANTS.b4, t = make('b4');
    assert.strictEqual(L.stripY(v), 568);
    assert.strictEqual(t.cr.cutouts.size, 0, 'no BMW window');
    assert.strictEqual(t.cr.layers.get(t.th.refs.bg).uniforms.u_shape[2], 568);
    const m = v.map, bg = S.js.bg({ u_size: [1920, 720], u_rect: [m.x, m.y, m.w, m.h], u_shape: [m.r, m.vig, 568, 1] });
    [[495, 613], [920, 620], [1180, 600], [340, 600]].forEach((p) => assert.strictEqual(bg(p[0], p[1])[3], 0, 'free at ' + p));
    t.cr.layers.forEach((l, ref) => {
        if (l.kind === 'asset' || l.kind === 'font' || !l.opts.h || ref === t.th.refs.bg) return;
        assert.ok(l.opts.y + l.opts.h <= 568, 'layer ' + l.kind + ' at y ' + l.opts.y + ' to ' + (l.opts.y + l.opts.h));
    });
});

test('B4: card on the right, no background, lanes above and centered; everything under the hood', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { variant: 'b4', now: () => clock.t }).build();
    const r = th.refs.turn, R = L.VARIANTS.b4.turn;
    assert.strictEqual(r.bg, null, 'no background');
    const lanes = { lanes: [{ follow: 'NONE', follows: [], others: ['LEFT'], hi: false, info: 'NONE' },
        { follow: 'RIGHT', follows: ['RIGHT'], others: [], hi: true, info: 'NONE' }], rec: 1, markers: [] };
    const card = th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', lanes: lanes },
        { travelS: 1560, distM: 18200 });
    assert.ok(card && card.lanes.n === 2);
    const so = cr.layers.get(r.strip).opts, lo = cr.layers.get(r.lanes).opts;
    assert.strictEqual(so.visible, true);
    assert.ok(so.y + so.h <= R.y, 'lanes above the card');
    assert.ok(Math.abs(so.x + so.w / 2 - (R.x + R.w / 2)) <= 1, 'centered on the card');
    assert.ok(lo.x >= so.x - 10 && lo.x + lo.w <= so.x + so.w + 10);
    [so].concat(Object.keys(r.texts).map((k) => cr.layers.get(r.texts[k]).opts), [cr.layers.get(r.arrow).opts]).forEach((o) => {
        assert.ok(L.hoodY(o.x) <= o.y && L.hoodY(o.x + o.w) <= o.y, 'under the hood at x ' + o.x);
        assert.ok(o.x + o.w <= L.PANEL.w);
    });
    assert.strictEqual(cr.layers.get(r.texts.eta).text, '14:58');
    th.setTurn(null, null);
    assert.strictEqual(cr.layers.get(r.strip).opts.visible, false);
});

test('B4: consumption "average / instant": hidden without values, only changes; defensive signal reading', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b4', now: () => 0 }).build();
    const c = th.refs.cons;
    assert.ok(c && cr.layers.get(c.value).opts.visible === false && cr.layers.get(c.unit).opts.visible === false);
    assert.strictEqual(th.setCons(7.2, 27.44), '7.2 / 27.4');
    assert.strictEqual(cr.layers.get(c.value).text, '7.2 / 27.4');
    assert.strictEqual(cr.layers.get(c.value).opts.align, 'right');
    assert.strictEqual(cr.layers.get(c.unit).opts.visible, true);
    const i = cr.msgs.length;
    th.setCons(7.2, 27.4);
    assert.strictEqual(cr.msgs.length, i, 'same value: nothing');
    assert.strictEqual(th.setCons(null, 9), '-- / 9.0');
    th.setCons(null, null);
    assert.strictEqual(cr.layers.get(c.value).opts.visible, false);
    assert.strictEqual(th.setCons(7.24, null), '7.2', 'average only');
    assert.strictEqual(L.bcAvgOf({ consumptionAverage1BC1: 98, statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_L_S_100KM' }), 9.8);
    assert.strictEqual(L.bcAvgOf({ consumptionAverage1BC1: '72' }), 7.2);
    assert.strictEqual(L.bcAvgOf({ consumptionAverage1BC1: 98, statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_MPG_UK' }), null, 'other unit');
    [{ consumptionAverage1BC1: 65535 }, { consumptionAverage1BC1: 0 }, { consumptionAverage1BC1: -3 }, {}, null, 0, 74, 'x']
        .forEach((x) => assert.strictEqual(L.bcAvgOf(x), null, JSON.stringify(x)));
    assert.strictEqual(L.fmtCons(null, null), '');
    // the big font has everything needed for consumption
    const f = realArt.turnFonts(), has = (ch) => new RegExp('(^| )' + ch.charCodeAt(0) + ':').test(f.big.glyphs);
    '0123456789./- '.split('').forEach((ch) => assert.ok(has(ch), 'big ' + ch));
    assert.ok(!new Theme(new FakeCR(), { variant: 'b3', art: ART, now: () => 0 }).build().refs.cons, 'B3 without consumption');
});

test('"Map" setting: whole map = everything the phone sends, centered, less stretched; default full width', () => {
    ['b', 'b2', 'b3', 'b4'].forEach((k) => {
        const v0 = L.VARIANTS[k], v = L.withFit(v0, 'full'), m = v.map, c = L.srcCrop(m.w, m.h, m.biasY);
        assert.deepStrictEqual([c.src_x, c.src_y, c.src_w, c.src_h], [0, 0, L.MAP_SRC.w, L.MAP_SRC.h], k + ': whole map');
        assert.strictEqual(m.h, v0.map.h);
        assert.ok(Math.abs(m.x + m.w / 2 - L.PANEL.w / 2) <= 2, k + ': centered');
        assert.ok(m.w / L.MAP_SRC.w < L.PANEL.w / L.MAP_SRC.w, k + ': less stretched');
        assert.ok(m.x >= 0 && m.x + m.w <= L.PANEL.w && m.w % 2 === 0 && m.x % 2 === 0);
        assert.strictEqual(L.VARIANTS[k].map.w, 1920, k + ': variant unchanged');
        assert.strictEqual(L.withFit(v0, 'fill'), v0);
        assert.strictEqual(L.withFit(v0, undefined), v0);
        if (v.bmw) assert.ok(v.bmw.x >= m.x && v.bmw.x + v.bmw.w <= m.x + m.w, k + ': BMW window inside the map');
    });
    assert.strictEqual(L.withFit(L.VARIANTS.a, 'full'), L.VARIANTS.a, 'A has its own map');
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b4', art: ART, now: () => 0, mapFit: 'full' }).build();
    const h = cr.hosts.get('map').opts, m = L.withFit(L.VARIANTS.b4, 'full').map;
    assert.deepStrictEqual([h.x, h.w, h.src_w, h.src_h], [m.x, m.w, 1088, 480]);
    assert.deepStrictEqual(cr.layers.get(th.refs.bg).uniforms.u_rect, [m.x, m.y, m.w, m.h]);
    const bg = S.js.bg({ u_size: [1920, 720], u_rect: [m.x, m.y, m.w, m.h], u_shape: [m.r, m.vig, 568, 1] });
    assert.strictEqual(bg(100, 300)[3], 1, 'margins outside the map: black');
    assert.ok(bg(960, 300)[3] < 0.01, 'map visible in the center');
    assert.ok(bg(m.x + 10, 300)[3] > 0.8, 'the map edge fades into black');
});

test('B5: map on the left 2/3 of the full screen, 25 degree slanted edge with M stripes on the map, black right side with speed, bottom row', () => {
    const v = L.VARIANTS.b5, t = make('b5'), m = v.map;
    assert.strictEqual(L.stripY(v), 720, 'no bottom BMW area');
    // no invisible chip (no background and no bar): in the car a black rectangle cut the speed
    t.cr.layers.forEach((l) => assert.ok(l.opts.fs !== S.CHIP_FS, 'chip ' + l.opts.x + ',' + l.opts.y));
    assert.strictEqual(t.th.refs.speed.box, 0);
    // the car (middle of the stream) ends up left of the camera
    const c = L.srcCrop(m.w, m.h, m.biasY, m.biasX), carX = m.x + (L.MAP_SRC.w / 2 - c.src_x) * m.w / c.src_w;
    assert.ok(carX < L.CAMERA[0] - 60, 'car at x ' + carX);
    assert.strictEqual(L.withFit(v, 'full'), v, 'the Map setting does not change B5');
    // the edge: 25 degrees from vertical, like "/", inside the map, on average at ~2/3
    const x0 = L.slantX(v, 0), x1 = L.slantX(v, 720);
    assert.ok(Math.abs(Math.atan((x0 - x1) / 720) * 180 / Math.PI - 25) < 0.01);
    assert.ok(x0 <= m.x + m.w && x1 > 0 && Math.abs((x0 + x1) / 2 - 1280) < 20, 'average ' + (x0 + x1) / 2);
    const u = t.cr.layers.get(t.th.refs.bg).uniforms;
    assert.deepStrictEqual(u.u_slant, L.slantU(v));
    const bg = S.js.bg(Object.assign({}, u, { u_shape: [m.r, m.vig, 720, 1] }));   // map arrived in the panel
    assert.ok(bg(600, 300)[3] < 0.01, 'map on the left');
    [[600, 717], [600, 719], [1, 400], [1, 700], [300, 719]].forEach((p) => assert.ok(bg(p[0], p[1])[3] < 0.01, 'no edge (bottom, left) at ' + p));
    [[1700, 300], [1300, 690], [1200, 700]].forEach((p) => assert.strictEqual(bg(p[0], p[1])[3], 1, 'black at ' + p));
    // M stripes on the map, against the edge: from the left light blue, dark blue, red, then black
    const y = 360, xs = L.slantX(v, y), cs = Math.cos(25 * Math.PI / 180), b = v.slant.band / cs;
    const at = (k) => bg(Math.round(xs - b * k), y);
    assert.ok(at(2.5)[2] > 0.8 && at(2.5)[0] < 0.3, 'light blue');
    assert.ok(at(1.5)[2] > 0.5 && at(1.5)[1] < 0.3, 'dark blue');
    assert.ok(at(0.5)[0] > 0.8 && at(0.5)[2] < 0.2, 'red');
    assert.deepStrictEqual(at(-1).slice(0, 3), [0, 0, 0], 'then black');
    assert.strictEqual(S.js.bg({ u_size: [1920, 720], u_rect: [0, 0, 1920, 568], u_shape: [0, 120, 568, 1] })(1700, 300)[3] < 0.01, true, 'without u_slant: as before');
    // what is on the right stays right of the edge (with stripes) and under the hood
    t.cr.layers.forEach((l, ref) => {
        if (l.kind === 'asset' || l.kind === 'font' || !l.opts.h || ref === t.th.refs.bg || ref === t.th.refs.shade) return;
        const o = l.opts;
        assert.ok(o.y + o.h <= 720 && L.hoodY(o.x) <= o.y + 2, 'under the hood: ' + l.kind + ' at ' + o.x + ',' + o.y);
        if (o.x > 1000 && o.align !== 'right') assert.ok(o.x >= L.slantX(v, o.y) + 20, l.kind + ' at ' + o.x + ',' + o.y + ' over the edge');
    });
    // rpm: the white line on the edge, on the map side, filled bottom-up (red above 4400)
    const rv = { cr: new FakeCR(), t: 1000 };
    rv.th = new Theme(rv.cr, { variant: 'b5', art: ART, now: () => rv.t }).build();
    rv.th.setValues(50, 1800);
    const ru = rv.cr.layers.get(rv.th.refs.bg).uniforms;
    assert.ok(Math.abs(ru.u_rev[0] - 0.36) < 1e-9 && ru.u_rev[2] === 1 && ru.u_rev[3] === v.gauges.rpm.slant);
    const lb = S.js.bg(Object.assign({}, ru, { u_shape: [m.r, m.vig, 720, 1] }));
    const lineD = (3 * v.slant.band + 4 + v.gauges.rpm.slant / 2) / Math.cos(25 * Math.PI / 180);   // left of the stripes
    const onLine = (yy) => lb(Math.round(L.slantX(v, yy) - lineD), yy);
    assert.deepStrictEqual(onLine(650).slice(0, 4), [1, 1, 1, 1], 'bottom: white (filled)');
    assert.ok(onLine(200)[0] < 0.5 && onLine(200)[3] === 1, 'top: empty');
    assert.ok(onLine(30)[0] > 0.4 && onLine(30)[2] < 0.2, 'red zone at the top');
    rv.t += 1000;
    rv.th.setValues(50, 4700);
    const lr = S.js.bg(Object.assign({}, rv.cr.layers.get(rv.th.refs.bg).uniforms, { u_shape: [m.r, m.vig, 720, 1] }));
    const red = lr(Math.round(L.slantX(v, 650) - lineD), 650);
    assert.ok(red[0] > 0.8 && red[1] < 0.3, 'above 4400: red');
    assert.strictEqual(v.gauges.rpm.bar, null, 'no horizontal bar');
    // bottom-right row: range, rpm in thousands, average consumption; right-aligned, like the left row
    const rg = { cr: new FakeCR(), t: 1000 };
    rg.th = new Theme(rg.cr, { variant: 'b5', now: () => rg.t }).build();
    assert.ok(!rg.th.refs.cons && !rg.th.refs.range && rg.th.refs.info, 'B5: a single bottom row');
    const it = rg.cr.layers.get(rg.th.refs.info.text);
    assert.ok(it.opts.visible === false && it.opts.align === 'right' && it.opts.x + it.opts.w === v.info.right);
    assert.strictEqual(it.opts.y, L.turnCard(v).trip.y, 'on the same line as the arrival time');
    rg.th.setRange(611.4);
    assert.ok(it.opts.visible && it.text === '611 km');
    rg.th.setValues(50, 2180);
    rg.th.setCons(7.43, null);
    assert.strictEqual(it.text, '611 km     2.2     7.4 l');
    const k0 = rg.cr.msgs.length;
    rg.th.setCons(7.41, null);
    assert.strictEqual(rg.cr.msgs.length, k0, 'only on change');
    rg.th.setRange(null); rg.th.setCons(null, null); rg.t += 1000; rg.th.setValues(50, null);
    assert.strictEqual(it.opts.visible, false, 'hidden without data');
    assert.strictEqual(L.bottomText(null, 3950, null), '4.0');
    assert.strictEqual(L.bottomText(452, null, 12.06), '452 km     12.1 l');
    assert.strictEqual(L.bottomText(452, null, null, 'SPORT'), 'SPORT     452 km');
    assert.strictEqual(L.rangeOf({ range: 452, mileageKilometre: 23817 }), 452);
    assert.strictEqual(L.rangeOf({ range: '85' }), 85);
    [{ range: 4095 }, { range: -1 }, {}, null, 452].forEach((x) => assert.strictEqual(L.rangeOf(x), null, JSON.stringify(x)));
    // no gear and no mode (BMW draws P at the bottom, over the theme): setDrive changes nothing
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b5', now: () => Date.UTC(2026, 11, 7, 12, 32) }).build();
    assert.ok(!th.refs.drive, 'no row for gear / mode');
    const bt = cr.layers.get(th.refs.info.text);
    th.setRange(341);
    const i = cr.msgs.length;
    th.setReady('D4', 'COMFORT');
    assert.strictEqual(cr.msgs.length, i, 'gear and mode change nothing');
    assert.strictEqual(bt.text, '341 km');
    // speed: box outside the map window (x >= 1440), centered where it was (1630)
    const sp = v.gauges.speed.num;
    assert.ok(sp.x >= m.x + m.w && sp.x + sp.w / 2 === 1630, 'speed at ' + sp.x);
    const f = realArt.turnFonts();
    'PRNDSM'.split('').forEach((ch) => assert.ok(new RegExp('(^| )' + ch.charCodeAt(0) + ':').test(f.big.glyphs), 'big ' + ch));
    assert.strictEqual(L.gearOf({ statusActualStageDrive: 'D', statusActualGearDrive: 'G4' }), 'D4');
    assert.strictEqual(L.gearOf({ statusActualStageDrive: 4, statusActualGearDrive: 9 }), 'D7');
    assert.strictEqual(L.gearOf({ statusActualStageDrive: 'P' }), 'P');
    assert.strictEqual(L.gearOf(null, { statusGearSelectionDrive: '_3' }), 'D3');
    assert.strictEqual(L.gearOf(null, { statusGearSelectionDrive: 2 }), 'R');
    assert.strictEqual(L.gearOf({ statusActualStageDrive: 'SIGNAL_UNGUELTIG' }, { statusGearSelectionDrive: 4 }), null);
    assert.strictEqual(L.modeOf({ actualValueModeDrivingExperience: 'SPORT_DYNAMIC' }), 'SPORT');
    assert.strictEqual(L.modeOf({ actualValueModeDrivingExperience: 4 }), 'COMFORT');
    assert.strictEqual(L.modeOf({ actualValueModeDrivingExperience: 10 }), 'ADAPTIVE');
    assert.strictEqual(L.modeOf({ actualValueModeDrivingExperience: 'COMFORT_PLUS' }), 'COMFORT PLUS');
    [null, {}, { actualValueModeDrivingExperience: 'SIGNAL_UNBEFUELLT' }, { actualValueModeDrivingExperience: 0 }]
        .forEach((x) => assert.strictEqual(L.modeOf(x), null, JSON.stringify(x)));
    // the (bigger) card: inside the map, left of the camera; lanes under it
    const r = th.refs.turn, R = v.turn;
    assert.strictEqual(r.bg, null);
    assert.ok(L.turnCard(v).texts.dist.em > L.TURN_CARD_RIGHT.texts.dist.em, 'bigger font than in B4');
    const card = th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor',
        lanes: { lanes: [{ follow: 'NONE', follows: [], others: ['LEFT'], hi: false, info: 'NONE' },
            { follow: 'RIGHT', follows: ['RIGHT'], others: [], hi: true, info: 'NONE' }], rec: 1, markers: [] } }, { travelS: 1560, distM: 18200 });
    const so = cr.layers.get(r.strip).opts;
    assert.ok(so.visible && so.y >= R.y + R.h - 10 && so.x >= R.x, 'lanes under the card');
    assert.ok(Math.abs(so.x + so.w / 2 - th._turnCx(card)) <= 1, 'lanes centered under arrow + distance / street');
    // arrival time, remaining time and km: one bottom row, at the same distance from the edge as the right row
    const tr = cr.layers.get(r.trip);
    assert.ok(tr.opts.visible && /^\d\d:\d\d   26 min   18 km$/.test(tr.text), tr.text);
    assert.strictEqual(tr.opts.y, v.info.y);
    // other street, other width: lanes re-center
    const card2 = th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Str. X',
        lanes: { lanes: [{ follow: 'NONE', follows: [], others: ['LEFT'], hi: false, info: 'NONE' },
            { follow: 'RIGHT', follows: ['RIGHT'], others: [], hi: true, info: 'NONE' }], rec: 1, markers: [] } }, { travelS: 1560, distM: 18200 });
    assert.ok(Math.abs(cr.layers.get(r.strip).opts.x + so.w / 2 - th._turnCx(card2)) <= 1 && th._turnCx(card2) < th._turnCx(card));
    [so, tr.opts].concat(Object.keys(r.texts).map((k) => cr.layers.get(r.texts[k]).opts)).forEach((o) => {
        assert.ok(o.x + o.w <= L.CAMERA[0], 'left of the camera: ' + (o.x + o.w));
        assert.ok(L.hoodY(o.x) <= o.y, 'under the hood');
    });
});

test('B6: speed at the bottom right-aligned, below the square area; outside temperature and oil line above', () => {
    const v = L.VARIANTS.b6, sp = v.gauges.speed.num, T = v.temps;
    assert.strictEqual(sp.align, 1);
    assert.ok(sp.y + 17 > 445, 'speed digits below the square area (y 270-445)');
    assert.ok(T.cy + T.oil.h / 2 < sp.y + 17, 'temperature row above the speed');
    assert.ok(T.oil.x + T.oil.w <= sp.x + sp.w, 'line aligned with the speed');
    // values, like Live Data / kit/car.js
    assert.strictEqual(L.outsideOf({ temperatureExterior: 103 }), 11.5);
    assert.strictEqual(L.outsideOf({ temperatureExterior: 255 }), null);
    assert.strictEqual(L.oilOf({ temperatureEngineOilDrive: 150 }), 102);
    assert.strictEqual(L.oilOf({ temperatureEngineOilDrive: 255 }), null);
    assert.strictEqual(L.fmtTemp(4.4), '4\u00b0');
    assert.strictEqual(L.fmtTemp(-3.4), '-3\u00b0');
    assert.strictEqual(L.fmtTemp(null), '');
    assert.deepStrictEqual(L.oilBar(55, T.oil).color, [0.31, 0.64, 1, 1], 'cold: blue');
    assert.deepStrictEqual(L.oilBar(105, T.oil).color, [0.95, 0.96, 0.97, 1], 'warm: white');
    assert.deepStrictEqual(L.oilBar(135, T.oil).color, [0.86, 0.20, 0.17, 1], 'too hot: red');
    assert.strictEqual(L.oilBar(20, T.oil).frac, 0);
    assert.strictEqual(L.oilBar(200, T.oil).frac, 1);
    assert.strictEqual(L.oilBar(null, T.oil).known, false);
    // theme: hidden until values arrive, then only on change
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b6', now: () => 0 }).build(), r = th.refs.temps;
    assert.ok(r && r.ext && r.oil);
    assert.strictEqual(cr.layers.get(r.oil).opts.fs, S.BAR_FS);
    assert.strictEqual(cr.layers.get(r.ext).opts.visible, false);
    assert.strictEqual(cr.layers.get(r.oil).opts.visible, false);
    th.setTemps(4, 55);
    assert.strictEqual(cr.layers.get(r.ext).text, '4\u00b0');
    assert.strictEqual(cr.layers.get(r.ext).opts.visible, true);
    assert.strictEqual(cr.layers.get(r.oil).opts.visible, true);
    assert.ok(Math.abs(cr.layers.get(r.oil).uniforms.u_val[0] - 15 / 110) < 1e-9);
    assert.strictEqual(cr.layers.get(r.oil).uniforms.u_val[2], 0, 'B6: oil from the left');
    const k = cr.msgs.length;
    th.setTemps(4.2, 55);
    assert.strictEqual(cr.msgs.length, k, 'nothing new to send');
    th.setTemps(null, null);
    assert.strictEqual(cr.layers.get(r.ext).opts.visible, false);
    assert.strictEqual(cr.layers.get(r.oil).opts.visible, false);
    // the font has the degree sign; variants without temperatures have no row
    assert.ok(require('../apps/threeads_cluster/barlow').sizes[0].glyphs[176]);
    assert.ok(!new Theme(new FakeCR(), { variant: 'b5', now: () => 0 }).build().refs.temps);
    // the line: filled blue on the left, gray on the right, transparent outside
    const bar = S.js.bar({ u_size: [180, 12], u_val: [0.5, 1, 0, 0], u_color: [0.31, 0.64, 1, 1] });
    assert.deepStrictEqual(bar(40, 6).slice(0, 3), [0.31, 0.64, 1]);
    assert.ok(bar(150, 6)[0] > 0.2 && bar(150, 6)[2] < 0.4);
    assert.ok(bar(0.2, 0.2)[3] < 0.1, 'rounded corner');
});

test('B7: map on the left of the full screen (car left of the camera), black outline, speed and consumption on the right', () => {
    const v = L.VARIANTS.b7, m = v.map;
    assert.strictEqual(L.stripY(v), 720);
    assert.deepStrictEqual([m.x, m.w, m.h], [0, 1288, 720]);
    const c = L.srcCrop(m.w, m.h, m.biasY, m.biasX), carX = m.x + (L.MAP_SRC.w / 2 - c.src_x) * m.w / c.src_w;
    assert.ok(carX < L.CAMERA[0] - 60, 'car at x ' + carX);
    Object.keys(v.gauges).forEach((k) => assert.ok(v.gauges[k].box.x >= m.x + m.w, k + ' on black'));
    assert.ok(v.cons.value.x >= m.x + m.w);
    assert.strictEqual(v.card, 'left');
    const t = make('b7'), u = t.cr.layers.get(t.th.refs.bg).uniforms;
    assert.deepStrictEqual(u.u_opt, [1, 1, 0, 0]);
    const bg = S.js.bg(Object.assign({}, u, { u_shape: [m.r, m.vig, 720, 1] }));   // map arrived
    assert.strictEqual(bg(1288, 300)[0], 0, 'map outline black');
    assert.ok(bg(640, 300)[3] < 0.01, 'map visible');
    assert.ok(bg(2, 300)[3] < 0.5, 'no vignette on the panel edge');
    assert.strictEqual(bg(1600, 300)[3], 1, 'right side black');
    const t5 = make('b5');
    assert.deepStrictEqual(t5.cr.layers.get(t5.th.refs.bg).uniforms.u_opt, [0, 0, 0, 0]);
});

test('B8: COMFORT / P line free (hole + cutout), M edge at its corner, speed centered', () => {
    const v = L.VARIANTS.b8, f = v.free;
    assert.deepStrictEqual([f.x, f.y, f.w, f.h], [1190, 660, 260, 60]);
    assert.ok(L.slantX(v, 660) < f.x && L.slantX(v, 720) < f.x, 'M edge left of the free area');
    assert.ok(Math.abs(L.slantX(v, 672) - 1160) < 3, 'edge at y 672: ' + L.slantX(v, 672));
    const m = v.map, c0 = L.srcCrop(m.w, m.h, m.biasY, m.biasX), carX = m.x + (L.MAP_SRC.w / 2 - c0.src_x) * m.w / c0.src_w;
    assert.ok(Math.abs(carX - L.slantX(v, 360) / 2) < 40, 'route in the middle of the visible map: ' + carX);
    assert.ok(L.slantX(v, 0) <= m.x + m.w, 'map up to the edge');
    const sp = v.gauges.speed.num;
    assert.strictEqual(sp.align, 1);
    assert.deepStrictEqual([sp.y, sp.h], [301, 128], 'speed (0.8.2: 20% smaller, same center as in Figma 45:2)');
    assert.ok(v.temps.ext.y < v.temps.oil.y && v.temps.oil.y < sp.y, 'temperature, then oil, above the speed');
    const t = make('b8'), u = t.cr.layers.get(t.th.refs.bg).uniforms;
    assert.deepStrictEqual(u.u_hole2, [1190, 660, 260, 60]);
    const c = t.cr.cutouts.get('panel 2');
    assert.ok(c && c.x === 1190 && c.y === 660 && c.w === 260 && c.h === 60, 'cutout over the map');
    const bg = S.js.bg(Object.assign({}, u, { u_shape: [v.map.r, v.map.vig, 720, 1] }));
    assert.ok(bg(1300, 700)[3] < 0.01, 'free area');
    assert.strictEqual(bg(1600, 650)[3], 1, 'rest of the strip covered');
    assert.strictEqual(bg(1300, 650)[3], 1, 'black above the area');
    t.th.stop();
    assert.ok(!t.cr.cutouts.get('panel 2'), 'cutout removed on stop');
});
test('B8 0.7.5: temperatures and rpm line 40 px from the speed, nothing in the curved dashboard corner (x 1775+, y < 125)', () => {
    const v = L.VARIANTS.b8, E = v.temps.ext, O = v.temps.oil;
    // speed digits: num.y + 0.1125 h ... num.y + 0.92 h (real rendering: 303-432 at y 285, h 160)
    const sp = v.gauges.speed.num, top = Math.round(sp.y + 0.1125 * sp.h), bot = Math.round(sp.y + 0.92 * sp.h);
    assert.strictEqual(top - (O.y + O.h), 40, 'oil -> speed');
    const kmh = v.gauges.speed.label;
    assert.ok(kmh.text === 'km/h' && kmh.align === 'right' && kmh.x + kmh.w === 1823, 'km/h under the speed, right-aligned (0.8.3)');
    assert.strictEqual(kmh.y - bot, 8, 'speed -> km/h');
    assert.strictEqual(v.rpmBar.y - (kmh.y + kmh.h), 20, 'km/h -> rpm line');
    assert.strictEqual(v.gauges.rpm.box.y, v.rpmBar.y, 'rpm chip on the line');
    assert.ok(v.clock.y > v.rpmBar.y + v.rpmBar.h, 'date under the line');
    assert.ok(E.y >= 125 && O.y >= 125, 'temperature clears the curved corner');
});

test('0.12.0 units: metric unchanged; UK / US: mph, miles, mpg, psi, deg F; the bottom row stays out of the BMW zone', () => {
    const U = require('../apps/threeads_cluster/units');
    const us = U.of('us'), uk = U.of('uk'), m = U.of('nonsense');
    assert.strictEqual(m.id, 'metric');
    assert.strictEqual(U.speed(100, m), 100);
    assert.strictEqual(Math.round(U.speed(100, us)), 62);
    assert.strictEqual(Math.round(U.temp(-2, us)), 28);
    assert.strictEqual(U.temp(-2, uk), -2, 'UK keeps Celsius');
    assert.strictEqual(Math.round(U.cons(7.4, uk) * 10) / 10, 38.2, 'mpg UK');
    assert.strictEqual(Math.round(U.cons(7.4, us) * 10) / 10, 31.8, 'mpg US');
    assert.strictEqual(U.cons(0, us), null);
    assert.strictEqual(U.pressText(2.4, us), '35');
    assert.strictEqual(U.pressText(2.4, m), '2.4');
    assert.deepStrictEqual(U.inst({ n: 3.785411784, u: 'l/h' }, us), { n: 1, u: 'gal/h' });
    assert.strictEqual(U.fmtDist(18200, us), '11 mi');
    assert.strictEqual(U.fmtDist(650, us), '0.4 mi');
    assert.strictEqual(U.fmtDist(100, us), '330 ft');
    assert.strictEqual(U.fmtDist(100, uk), '110 yd');
    assert.strictEqual(U.fmtDist(650, m), '650 m');
    const v = U.labels(L.variant('b8'), us);
    assert.strictEqual(v.gauges.speed.label.text, 'mph');
    assert.strictEqual(v.temps.ext.unit, ' \u00b0F');
    assert.strictEqual(L.variant('b8').gauges.speed.label.text, 'km/h', 'the variant itself is not changed');
    let now = 0;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', units: 'us', now: () => now }).build(), r = th.refs.info;
    const txt = (ref) => cr.layers.get(ref).text, K = L.VARIANTS.b8.info, f = realArt.turnFonts().small;
    now += 1000; th.setValues(100, 2200); th.setCons(7.4, null); th.setTank(52); th.setRange(611);
    assert.deepStrictEqual([txt(r.text), txt(r.mid[0]), txt(r.post)], ['2.2', '380 mi', '52%  32 mpg']);
    const row = L.bottomText(999, 2200, 99, null, 'rpm', 100, { dist: 'mi', cons: 'mpg' });
    assert.ok(K.right - f.width(row, K.em) >= 1450, 'the longest bottom row stays right of x 1450: ' + (K.right - f.width(row, K.em)));
    th.setRange(70);
    assert.strictEqual(txt(r.mid[1]), '43 mi', 'the warning colors still go by km (70 km = yellow)');
    th.setTemps(-2, 90);
    assert.strictEqual(txt(th.refs.temps.ext), '28 \u00b0F');
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '0.2', unit: 'mi', road: 'Main St' }, { travelS: 1560, distM: 18200 });
    assert.ok(Array.from(cr.layers.values()).some((l) => l.kind === 'text' && l.text && /11 mi/.test(l.text)), 'miles to go on the card');
    new Theme(new FakeCR(), { variant: 'b8' });
    assert.strictEqual(T.fmtKm(18200), '18 km', 'a metric theme puts the card back in km');
});

test('0.10.0: the clock follows the car (the offset the cluster shows); Romanian time only until it is known', () => {
    const T = require('../apps/threeads_cluster/turn');
    const at = Date.UTC(2026, 11, 8, 11, 30);
    try {
        T.setCarClock(() => 60);
        assert.strictEqual(T.dateRO(at), 'Tuesday, 08.12.2026 12:30', 'UTC+1 (e.g. Germany in winter)');
        assert.strictEqual(T.clockRO(at), '12:30', 'the arrival time uses the same clock');
        T.setCarClock(() => -300);
        assert.strictEqual(T.dateRO(at), 'Tuesday, 08.12.2026 06:30', 'UTC-5');
        T.setCarClock(() => 330);
        assert.strictEqual(T.clockRO(at), '17:00', 'UTC+5:30');
        T.setCarClock(() => null);
        assert.strictEqual(T.clockRO(at), '13:30', 'not known yet: Romanian time');
    } finally { T.setCarClock(null); }
});

test('B8 0.7.0 (Figma): rpm as a line under the speed, date and time, "-2 °C", green oil, bottom row with rpm first', () => {
    const T = require('../apps/threeads_cluster/turn');
    assert.strictEqual(T.dateRO(Date.UTC(2026, 11, 8, 11, 30)), 'Tuesday, 08.12.2026 13:30');
    assert.strictEqual(T.dateRO(Date.UTC(2026, 6, 4, 21, 5)), 'Sunday, 05.07.2026 00:05', 'summer time, after midnight');
    assert.strictEqual(L.bottomText(611, 2200, 7.4, null, 'rpm'), '2.2   611 km   7.4 l');
    assert.strictEqual(L.bottomText(611, 2200, 7.4, null), '611 km     2.2     7.4 l', 'B5/B6 same as before');
    assert.strictEqual(L.bottomText(611, 2200, 7.4, null, 'rpm', 51.6), '2.2   611 km  52%   7.4 l', '0.8.6: tank next to the range');
    assert.strictEqual(L.bottomText(null, null, null, null, 'rpm', 40), '40%');
    const fw = realArt.turnFonts().small, vb8 = L.VARIANTS.b8;
    assert.ok(fw.width(L.bottomText(1050, 2200, 12.4, null, 'rpm', 100), vb8.info.em) <= vb8.info.right - (vb8.free.x + vb8.free.w), 'the longest bottom row does not enter the free BMW area');
    assert.ok(Math.abs(L.tankOf({ fluidLevelFuelTank: 41 }) - 51.25) < 1e-9);
    assert.strictEqual(L.tankOf({ fluidLevelFuelTank: 255 }), null);
    assert.strictEqual(L.tankOf({ fluidLevelFuelTank: 95 }), 100);
    assert.strictEqual(L.turnCard(L.VARIANTS.b8).trip.x, 78);
    assert.strictEqual(L.turnCard(L.VARIANTS.b6).trip.x, 105);
    assert.deepStrictEqual(L.oilBar(90, L.VARIANTS.b8.temps.oil).color, [0.53, 0.84, 0.52, 1]);
    assert.deepStrictEqual(L.oilBar(90, L.VARIANTS.b6.temps.oil).color, [0.95, 0.96, 0.97, 1]);
    let now = Date.UTC(2026, 11, 8, 11, 30);
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => now }).build();
    const u = cr.layers.get(th.refs.bg).uniforms;
    assert.strictEqual(L.VARIANTS.b8.gauges.rpm.slant, undefined, 'no rpm line on the edge');
    assert.strictEqual(cr.layers.get(th.refs.clock).text, 'Tuesday, 08.12.2026 13:30');
    now += 60000; th.tick();
    assert.strictEqual(cr.layers.get(th.refs.clock).text, 'Tuesday, 08.12.2026 13:31');
    const bar = cr.layers.get(th.refs.rpmBar);
    assert.strictEqual(bar.opts.visible, false);
    now += 1000; th.setValues(50, 2200);
    assert.ok(bar.opts.visible !== false && Math.abs(bar.uniforms.u_val[0] - 0.44) < 0.01);
    assert.strictEqual(bar.uniforms.u_val[2], 1, 'from the right');
    const fb = S.js.bar(Object.assign({}, bar.uniforms, { u_size: [298, 12] }));
    assert.deepStrictEqual(fb(290, 6).slice(0, 3), [1, 1, 1], 'filled on the right');
    assert.ok(fb(10, 6)[0] < 0.3, 'empty on the left');
    th.setTemps(-2, 92);
    assert.strictEqual(cr.layers.get(th.refs.temps.oil).uniforms.u_val[2], 1, 'oil also from the right (0.8.4)');
    assert.deepStrictEqual(bar.uniforms.u_color, [1, 1, 1, 1]);
    now += 1000; th.setValues(50, 4600);
    assert.deepStrictEqual(bar.uniforms.u_color, [0.86, 0.20, 0.17, 1], 'red from 4400');
    th.setTemps(-2, 90);
    assert.strictEqual(cr.layers.get(th.refs.temps.ext).text, '-2 °C');
    assert.deepStrictEqual(u.u_rev, [0, 0, 0, 0]);
});

test('B8 0.8.19: BC button - pressure card, consumption card, nothing (only BAR_FS + images)', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build(), r = th.refs.bc;
    assert.ok(r && r.card);
    const L_ = (ref) => cr.layers.get(ref), vis = (m) => Object.keys(r.t[m]).every((k) => L_(r.t[m][k]).opts.visible === true);
    // no new shader: everything drawing the circle is BAR_FS (works in the car) or an image
    r.dots.forEach((ref) => assert.strictEqual(L_(ref).opts.fs, S.BAR_FS));
    assert.strictEqual(L_(r.car).kind, 'image'); assert.strictEqual(L_(r.card).kind, 'image');
    assert.strictEqual(L_(r.card).opts.visible, false);
    th.setCons(7.4, null); th.setRange(611); th.setAvgSpeed(58.3);
    th.setTyres([2.4, 2.4, 2.5, 2.1], [2.5, 2.5, 2.7, 2.7]);
    th.setBc(1);
    assert.deepStrictEqual([L_(r.card).opts.x, L_(r.card).opts.y, L_(r.card).opts.w, L_(r.card).opts.h, L_(r.card).opts.visible], [1051, 224, 324, 318, true], 'same place as the media card');
    assert.ok(L_(r.car).opts.visible && L_(r.dots[0]).opts.visible);
    assert.strictEqual(L_(r.car).pixels.length, 64 * 130 * 4, 'outline drawn by us (public repo)');
    assert.deepStrictEqual(r.dots.map((d) => L_(d).uniforms.u_color[0]), [0.53, 0.53, 1, 0.9], 'green, green, yellow (0.2 below), red (0.6 below)');
    assert.ok(vis(1));
    assert.strictEqual(L_(r.t[1].rr).text, '2.1');
    th.setBc(2);
    assert.ok(vis(2) && !Object.keys(r.t[1]).some((k) => L_(r.t[1][k]).opts.visible));
    assert.ok(!L_(r.car).opts.visible && L_(r.card).opts.visible);
    assert.strictEqual(L_(r.t[2].cons).text, '7.4');
    assert.strictEqual(L_(r.t[2].inst).text, '--', '0.8.5: instant consumption instead of the range');
    th.setInstCons(L.instCons(3.6, 60));
    assert.strictEqual(L_(r.t[2].inst).text, '6.0');
    th.setInstCons(L.instCons(0.9, 0));
    assert.strictEqual(L_(r.t[2].inst).text, '0.9 l/h', 'standing still: l/h');
    assert.strictEqual(L_(r.t[2].speed).text, '58 km/h');
    // injection counter: 16 bits, rate over at least one second, 0 when it stops changing
    const fl = new L.FuelFlow();
    fl.feed(65000, 0); fl.feed(65250, 500); fl.feed(36, 1000);
    assert.strictEqual(fl.rate, 572, 'wraps past 65535');
    assert.ok(Math.abs(fl.lph(1000) - 572 * 0.0036) < 1e-9);
    assert.strictEqual(fl.lph(5000), 0, 'engine off');
    fl.feed(100, 9000);
    assert.strictEqual(fl.total, 572, 'after a pause the jump is not counted');
    assert.strictEqual(L.instCons(null, 50), null);
    th.setBc(3);
    assert.ok(![r.card, r.car].some((ref) => L_(ref).opts.visible), 'fourth step: nothing');
    assert.ok(!Object.keys(r.t[2]).some((k) => L_(r.t[2][k]).opts.visible));
    // car data
    assert.deepStrictEqual(L.tyresOf({ actualValuePressureTyreFLH: 24, actualValuePressureTyreFRH: 65535, actualValuePressureTyreRLH: '25' }, 'actualValuePressureTyre'), [2.4, null, 2.5, null]);
    assert.strictEqual(L.avgSpeedOf({ speedAverage1BC1: 583 }), 58.3);
    assert.strictEqual(L.avgSpeedOf({ speedAverage1BC1: 65535 }), null);
    assert.strictEqual(L.tyreState(null, 2.5), 0);
    // 0.8.20: yellow = other than recommended (also above), red = alarm (0.4 below) or dropping relative to its axle pair
    assert.deepStrictEqual([2.5, 2.6, 2.7, 2.3, 2.1, 2.4].map((p) => L.tyreState(p, 2.5)), [1, 1, 2, 2, 3, 1]);
    assert.strictEqual(L.tyreState(2.4, null), 1);
    assert.deepStrictEqual(L.tyreStates([2.4, 2.4, 1.7, 2.9], [2.5, 2.5, 2.5, 2.5]), [1, 1, 3, 2]);
    assert.deepStrictEqual(L.tyreStates([2.8, 2.8, 2.8, 2.8], [2.5, 2.5, 2.5, 2.5]), [2, 2, 2, 2], 'warm: above, yellow, not an alarm');
    assert.deepStrictEqual(L.tyreStates([2.3, 2.6, 2.5, 2.5], [2.5, 2.5, 2.5, 2.5]), [3, 1, 1, 1], 'FL drops relative to FR');
    assert.deepStrictEqual(L.tyreStates([2.6, 2.9, 2.5, 2.5], [2.5, 2.5, 2.5, 2.5]), [1, 2, 1, 1], 'lower than the pair but above recommended: no');
    assert.deepStrictEqual(L.tyreStates([null, 2.4, 2.5, 2.5], [2.5, 2.5, 2.5, 2.5]), [0, 1, 1, 1]);
    // the BAR_FS disc with w = h is a filled circle
    const f = S.js.bar({ u_size: [346, 346], u_val: [1, 1, 0, 0], u_color: [1, 1, 1, 1] });
    assert.deepStrictEqual(f(173, 173), [1, 1, 1, 1]);
    assert.ok(f(5, 5)[3] === 0 && f(173, 1)[3] > 0.4);
    assert.ok(!new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build().refs.bc, 'B8 only');
});

test('B8 0.8.7: speed limit from the camera (TrafficSignRecognitionFrontCamera), sign next to the speed', () => {
    const ev = (signs, unit) => ({ extendedQualifier: 'NORMAL_OPERATION_MODE', trafficSignRecognition: { version: 98, numberSigns: signs.length, speedLimitUnit: unit || 'KM_H' }, trafficSign: signs });
    assert.strictEqual(L.limitOf(ev([{ timestamp: 1, value: 50, type: 'SPEED_LIMIT' }])), 50, 'as in the car, 09.12.2026');
    assert.strictEqual(L.limitOf(ev([{ value: 0, type: 'NO_PASSING' }, { value: 30, type: 'SPEED_LIMIT' }])), 30);
    assert.strictEqual(L.limitOf(ev([{ value: 50, type: 'SPEED_LIMIT_END' }])), 0, 'end of the limit');
    assert.strictEqual(L.limitOf(ev([{ value: 50, type: 'SPEED_LIMIT' }], 'MPH')), undefined);
    assert.strictEqual(L.limitOf(ev([{ value: 0, type: 'SPEED_LIMIT' }])), undefined);
    // 0.8.8 (car log): all signs, empty slots, supplemental plates, most recent / nearest
    const U = { timestamp: 4294967295, value: 255, type: 'SIGNAL_UNFILLED', firstSupplementalType: 'SIGNAL_UNFILLED', timestampSec: 4294967295, location: { x: 0 } };
    const S = (type, value, t, x, sup) => ({ type, value, timestampSec: t, firstSupplementalType: sup || 'SIGNAL_UNFILLED', location: { x } });
    assert.strictEqual(L.limitOf(ev([S('GIVE_WAY', 0, 2470, 3.8), S('ROUNDABOUT_SIGN', 0, 2470, 3.3, 'GENERIC_SUPPLEMENTAL'), U, U])), undefined, 'no limit: the old one stays');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 30, 2470, 5), S('SPEED_LIMIT', 50, 2474, 9), U])), 50, 'most recent');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 70, 2474, 30), S('SPEED_LIMIT', 50, 2474, 9)])), 50, 'nearest');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 40, 2474, 5, 'GENERIC_SUPPLEMENTAL'), S('SPEED_LIMIT', 60, 2470, 8)])), 60, 'without a plate');
    assert.strictEqual(L.limitOf(ev([S('END_OF_ALL_RESTRICTIONS', 0, 2480, 5), S('SPEED_LIMIT', 60, 2470, 8)])), 0);
    assert.strictEqual(L.limitOf(ev([S('WITHDRAWAL_SPEED_LIMIT_3_DIGITS', 0, 2480, 5)])), 0, '0.8.10: this is how it comes in the car');
    assert.strictEqual(L.limitOf(ev([S('GENERAL_WITHDRAWAL', 0, 2480, 5)])), 0, '0.8.11: end of all restrictions');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 5, 2480, 5)])), undefined, '0.8.12: 5 km/h (yard) ignored');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 20, 2480, 5)])), 20);
    assert.strictEqual(L.limitOf(ev([S('NO_PASSING_SIGN_END', 0, 2480, 5)])), undefined, 'end of no-passing is not a limit');
    assert.strictEqual(L.limitOf(ev([S('DS_SLIPPERY_ROAD', 0, 2480, 5), S('MOTORWAY_START_OF', 0, 2480, 6)])), undefined);
    const b = L.signsBrief(ev([Object.assign(S('SPEED_LIMIT', 40, 2470, 12.34), { position: { right: true }, location: { x: 12.34, y: -8.06 } }), U]));
    assert.strictEqual(b, 'SPEED_LIMIT 40 [R x12.3 y-8.1 t2470]');
    assert.strictEqual(L.limitOf(null), undefined);
    assert.deepStrictEqual(L.signTypesOf(ev([{ type: 'SPEED_LIMIT' }, {}])), ['SPEED_LIMIT', '?']);
    // 0.8.33: the limit is removed from the screen (off); no sign, no colored digits. The rest of the test runs with it on
    const c0 = new FakeCR(), t0 = new Theme(c0, { variant: 'b8', now: () => 0 }).build();
    assert.ok(L.VARIANTS.b8.limit.off && !t0.refs.limit, 'no sign on screen');
    t0.setValues(130, 2000); t0.setLimit(50);
    assert.deepStrictEqual(c0.layers.get(t0.refs.speed.nums.num).uniforms.u_color, L.VARIANTS.b8.gauges.speed.num.color || [1, 1, 1, 1], 'no red either');
    L.VARIANTS.b8.limit.off = false;
    let now = 0;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => now }).build(), r = th.refs.limit;
    assert.ok(r && r.sign && r.num);
    assert.strictEqual(cr.layers.get(r.sign).kind, 'image', 'no new shader');
    assert.strictEqual(cr.layers.get(r.sign).opts.visible, false);
    th.setLimit(50);
    assert.ok(cr.layers.get(r.sign).opts.visible && cr.layers.get(r.num).opts.visible);
    assert.strictEqual(cr.layers.get(r.num).text, '50');
    const k = cr.msgs.length; th.setLimit(50); assert.strictEqual(cr.msgs.length, k, 'nothing new');
    // 0.8.9: speed digits yellow up to 10 over, red from 11 over
    assert.deepStrictEqual([49, 50, 51, 60, 60.4, 61, null].map((v) => L.overLimit(v, 50)), [0, 0, 1, 1, 1, 2, 0]);
    assert.strictEqual(L.overLimit(90, null), 0, 'no limit: normal');
    const num = () => cr.layers.get(th.refs.speed.nums.num).uniforms.u_color, K8 = L.VARIANTS.b8.limit;
    now += 1000; th.setValues(55, 1500); assert.deepStrictEqual(num(), K8.yellow);
    now += 1000; th.setValues(62, 1500); assert.deepStrictEqual(num(), K8.red);
    th.setLimit(70); assert.deepStrictEqual(num(), [1, 1, 1, 1], 'below the new limit: white');
    th.setLimit(50);
    th.setLimit(null);
    assert.deepStrictEqual(num(), [1, 1, 1, 1], 'no limit: white');
    assert.strictEqual(cr.layers.get(r.sign).opts.visible, false);
    const K = L.VARIANTS.b8.limit, sp = L.VARIANTS.b8.gauges.speed.num;
    assert.ok(K.x > L.VARIANTS.b8.bc.card.x + L.VARIANTS.b8.bc.card.w && K.x + K.d < 1585, 'between the BC card and the speed digits (3 digits from x ~1590)');
    assert.ok(Math.abs((K.y + K.d / 2) - (sp.y + sp.h * 0.52)) < 6, 'centered on the digits');
    assert.ok(!new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build().refs.limit, 'B8 only');
    L.VARIANTS.b8.limit.off = true;
});
test('B8 0.8.14: range yellow below 100 km, red below 50, rest of the row white, same position', () => {
    assert.deepStrictEqual([null, 100, 99.4, 50, 49.6, 49.4, 0].map(L.rangeWarn), [0, 0, 1, 1, 1, 2, 2]);
    [[611, 2200, 7.4, null, 'rpm', 51.6], [86, null, 7.4, null, 'rpm', 20], [42, 2200, null, null, 'rpm', null],
        [null, 2200, 7.4, null, 'rpm', 40], [611, 2200, 7.4, 'SPORT'], [86, null, null, null, 'rpm', null]].forEach((a) => {
        const p = L.bottomParts.apply(null, a);
        assert.strictEqual(p.pre + p.preSep + p.mid + p.postSep + p.post, L.bottomText.apply(null, a), JSON.stringify(a));
        [p.pre, p.mid, p.post].forEach((x) => assert.strictEqual(x, x.trim(), 'no spaces at the ends'));
    });
    let now = 0;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => now }).build(), r = th.refs.info;
    const K = L.VARIANTS.b8.info, f = realArt.turnFonts().small;
    const vis = (ref) => cr.layers.get(ref).opts.visible, txt = (ref) => cr.layers.get(ref).text;
    const xr = (ref) => cr.layers.get(ref).opts.x + 700;
    now += 1000; th.setValues(50, 2200); th.setCons(7.4, null); th.setTank(52); th.setRange(611);
    assert.deepStrictEqual(r.mid.map(vis), [true, false, false]);
    assert.deepStrictEqual([txt(r.text), txt(r.mid[0]), txt(r.post)], ['2.2', '611 km', '52%   7.4 l']);
    assert.strictEqual(xr(r.post), K.right);
    assert.strictEqual(xr(r.mid[0]), Math.round(K.right - f.width('52%   7.4 l', K.em) - f.width('  ', K.em)));
    th.setRange(86);
    assert.deepStrictEqual(r.mid.map(vis), [false, true, false]);
    assert.strictEqual(txt(r.mid[1]), '86 km');
    assert.deepStrictEqual(cr.layers.get(r.mid[1]).opts.color, K.rangeWarn.yellow);
    th.setRange(42);
    assert.deepStrictEqual(r.mid.map(vis), [false, false, true]);
    assert.deepStrictEqual(cr.layers.get(r.mid[2]).opts.color, K.rangeWarn.red);
    th.setRange(null);
    assert.deepStrictEqual(r.mid.map(vis), [false, false, false]);
    assert.strictEqual(txt(r.text), '2.2   52%   7.4 l');
    assert.strictEqual(xr(r.text), K.right);
    const b6 = new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build();
    assert.ok(!(b6.refs.info && b6.refs.info.mid), 'B8 only');
});
test('B8 0.8.15: shadow centered on the turn card, only when the card is shown', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build(), sd = L.VARIANTS.b8.shade;
    const o = () => cr.layers.get(th.refs.shade).opts;
    assert.strictEqual(o().visible, false, 'no card (Waze): no shadow');
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor' }, { travelS: 1560, distM: 18200 });
    assert.strictEqual(o().visible, true);
    th.setTurn(null, null);
    assert.strictEqual(o().visible, false);
    const R = L.VARIANTS.b8.turn, cx = sd.x + sd.w / 2, cy = sd.y + sd.h / 2;
    assert.ok(Math.abs(cx - 274) < 70 && cx < R.x + R.w, 'shadow center on the card (content x ~78-470), not right of it');
    assert.ok(Math.abs(cy - 375) < 20, 'vertically on the card (y ~285-465)');
    assert.ok(new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build().refs.shade, 'B6 stays as before');
});
test('B8 0.8.16: no-passing from the camera, left of the limit (without a limit, in its place)', () => {
    const ev = (signs) => ({ trafficSignRecognition: { speedLimitUnit: 'KM_H' }, trafficSign: signs });
    const S = (type, t, x, sup) => ({ type, value: 0, timestampSec: t, firstSupplementalType: sup || 'SIGNAL_UNFILLED', location: { x } });
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_SIGN', 10, 8)])), true);
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING', 10, 8)])), true);
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_SIGN_END', 10, 8)])), false, 'seen in the car');
    assert.strictEqual(L.noPassOf(ev([S('GENERAL_WITHDRAWAL', 10, 8)])), false);
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_TRUCKS', 10, 8)])), undefined, 'trucks only: no');
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_SIGN', 10, 8, 'GENERIC_SUPPLEMENTAL')])), undefined, 'with a plate: no');
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_SIGN_END', 9, 8), S('NO_PASSING_SIGN', 12, 30)])), true, 'most recent');
    assert.strictEqual(L.noPassOf(ev([S('SPEED_LIMIT', 10, 8), S('GIVE_WAY', 10, 4)])), undefined);
    assert.strictEqual(L.noPassOf(null), undefined);
    assert.strictEqual(L.limitOf(ev([Object.assign(S('SPEED_LIMIT', 10, 8), { value: 50 }), S('NO_PASSING_SIGN', 11, 8)])), 50, 'the limit stays');
    // 0.8.32: removed from the screen (requested); the signal is only read, into the log
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build();
    assert.ok(!L.VARIANTS.b8.noPass && !th.refs.noPass, 'no sign on screen');
    const k = cr.msgs.length; th.setNoPass(true); assert.strictEqual(cr.msgs.length, k, 'nothing sent');
});
test('B8 0.8.17: without CarPlay the window stays closed and the text appears', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build();
    const bg = () => cr.layers.get(th.refs.bg).uniforms.u_shape[3], txt = () => cr.layers.get(th.refs.noPhone).opts;
    assert.strictEqual(txt().visible, false);
    assert.strictEqual(cr.layers.get(th.refs.noPhone).text, 'Connect your phone to CarPlay');
    cr.emit('host', 'map', { into: 'panel', shown: 1 });
    assert.strictEqual(bg(), 1, 'unknown: as before');
    th.setPhone(false);
    assert.strictEqual(bg(), 0, 'no phone: closed');
    assert.strictEqual(txt().visible, true);
    const k = cr.msgs.length; th.setPhone(false); assert.strictEqual(cr.msgs.length, k, 'nothing new');
    th.cardVis = true; th._noPhoneVis(); assert.strictEqual(txt().visible, false, 'not under the turn card (BMW navigation)');
    th.cardVis = false; th._noPhoneVis(); assert.strictEqual(txt().visible, true);
    th.setPhone(true);
    assert.strictEqual(bg(), 1); assert.strictEqual(txt().visible, false);
    const P = L.VARIANTS.b8.noPhone;
    assert.ok(P.x + P.w <= L.slantX(L.VARIANTS.b8, P.y), 'left of the M edge');
    const t6 = new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build();
    t6.setPhone(false); assert.ok(!t6.refs.noPhone, 'B8 only');
});
const TINY_JPG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD9IK+Z/wDgop/zJ/8A3EP/AG2r4jr5l/4KL/8AMnf9xD/22r+WOCPB/wD4yjD/AO3fz/8ALr+5L/p4f1F9KTwG/wCNE5v/AMKP/QP/AMuf+oqh/wBPT7eor8h6K/oH/iD/AP1Hf+Uv/uh/j/8A8QG/6mP/AJR/+6n/2Q==';
test('0.8.18: media - texts, time, title on two lines, volume', () => {
    const M = require('../apps/threeads_cluster/media');
    assert.deepStrictEqual(M.metaOf({ firstLineText: 'Mihail - Dorul', secondLineText: 'Mihail' }, { uiType: 'TWO_LINES' }), { song: 'Dorul', artist: 'Mihail', show: true, title: 'Mihail - Dorul', radio: false, freq: '', unit: '' });
    assert.deepStrictEqual(M.metaOf({ firstLineText: '90.8 MHz', secondLineText: 'MAGIC FM BUCUREST' }, { uiType: 'THREE_ROWS_TEXT' }), { song: 'MAGIC FM BUCUREST', artist: '', show: true, title: 'MAGIC FM BUCUREST', radio: true, freq: '90.8', unit: 'MHz' });
    assert.strictEqual(M.metaOf({ firstLineText: 'Media/Radio', secondLineText: 'Niciun dispozitiv' }, { uiType: 'UNDEFINED' }).show, false);
    assert.strictEqual(M.metaOf(null, null).show, false);
    assert.strictEqual(M.metaOf({ firstLineText: 'Dorul și țara' }, { uiType: 'TWO_LINES' }).title, 'Dorul si tara');
    assert.strictEqual(M.fmtTime(114), '1:54'); assert.strictEqual(M.fmtTime(5), '0:05'); assert.strictEqual(M.fmtTime(3725), '1:02:05');
    assert.deepStrictEqual(M.progressOf({ elapsed: 30, total: 200, hasProgress: true }), { elapsed: 30, total: 200 });
    assert.strictEqual(M.progressOf({ elapsed: 0, total: 0 }), null);
    assert.strictEqual(M.progressOf({ elapsed: 10, total: 100, hasProgress: false }), null);
    const w = (x) => x.length * 10;
    assert.deepStrictEqual(M.wrap2('Scurt', 100, w), ['Scurt', '']);
    assert.deepStrictEqual(M.wrap2('Mihail - Dorul - End Of', 100, w), ['Mihail -', 'Dorul -...']);
    assert.deepStrictEqual(M.wrap2('Supercalifragilistic', 100, w), ['Superca...', '']);
    assert.strictEqual(M.volumeOf({ sinkID: 1, volume: 23 }), 23);
    assert.strictEqual(M.volumeOf({ sinkID: 2, volume: 23 }), null);
    assert.strictEqual(M.volumeOf(null), null);
    const fsF = { readdirSync: () => ['a.jpg', 'b.jpg', 'x.txt'], statSync: (p) => ({ mtime: new Date(p.endsWith('b.jpg') ? 2000 : 1000), size: 5 }) };
    assert.strictEqual(M.newestCover(fsF, '/c').path, '/c/b.jpg');
    assert.strictEqual(M.newestCover({ readdirSync: () => { throw new Error('no'); } }, '/c'), null);
});

test('0.8.18: jpeg - decodes baseline 4:2:0, scales and crops', () => {
    const J = require('../apps/threeads_cluster/jpeg');
    // 24 x 16: left red-yellow, right dark blue; brighter at the top (PIL, quality 95, 4:2:0)
    const img = J.decode(Buffer.from(TINY_JPG, 'base64'));
    assert.strictEqual(img.width, 24); assert.strictEqual(img.height, 16); assert.strictEqual(img.data.length, 24 * 16 * 4);
    const px = (x, y) => Array.from(img.data.slice((y * 24 + x) * 4, (y * 24 + x) * 4 + 4));
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 12);
    assert.ok(near(px(2, 2), [255, 200, 60, 255]), 'top left ' + px(2, 2));
    assert.ok(near(px(21, 13), [0, 40, 60, 255]), 'bottom right ' + px(21, 13));
    const s = J.scaleCrop(img, 4, 4);   // center crop: 16 x 16
    assert.strictEqual(s.length, 64);
    assert.ok(s[0] > 200 && s[12] < 40, 'left red, right without red');
    assert.throws(() => J.decode(Buffer.from('not a jpeg')), /not a JPEG/);
    const M = require('../apps/threeads_cluster/media');
    const c = M.coverPixels(img, 32, 18, 6, J.scaleCrop);
    // 0.8.21: square logo -> fitted whole on the card color, not cropped
    const sq = { width: 10, height: 10, data: Buffer.alloc(400, 255) };
    const f = M.coverPixels(sq, 32, 18, 0, J.scaleCrop, [10, 13, 18, 255]);
    assert.deepStrictEqual(Array.from(f.slice((9 * 32 + 2) * 4, (9 * 32 + 2) * 4 + 4)), [10, 13, 18, 255], 'margin: card color');
    assert.deepStrictEqual(Array.from(f.slice((9 * 32 + 16) * 4, (9 * 32 + 16) * 4 + 4)), [255, 255, 255, 255], 'middle: the logo');
    assert.strictEqual(M.newestCover({ readdirSync: () => ['a.jpg', 'b.png'], statSync: (p) => ({ mtime: new Date(p.endsWith('png') ? 9 : 1), size: 1 }) }, '/c', true).path, '/c/b.png');
    assert.strictEqual(c[3], 0, 'rounded corner is transparent'); assert.strictEqual(c[(9 * 32 + 16) * 4 + 3], 255);
});

test('0.8.25: radio - station name from any line (not the frequency); new files in mediaramdisk (besides covers/)', () => {
    const M = require('../apps/threeads_cluster/media');
    const g = M.metaOf({ firstLineText: '94.8 MHz', secondLineText: '94.8 MHz', thirdLineText: 'GUERILLA' }, { uiType: 'THREE_ROWS_TEXT' });
    assert.ok(g.radio && g.title === 'GUERILLA' && g.freq === '94.8', JSON.stringify(g));
    assert.strictEqual(M.metaOf({ firstLineText: '94.8 MHz', secondLineText: 'Ascultati 94.8 MHz', thirdLineText: 'GUERILLA' }, { uiType: 'THREE_ROWS_TEXT' }).title, 'GUERILLA');
    assert.strictEqual(M.metaOf({ firstLineText: '90.8 MHz', secondLineText: 'MAGIC FM BUCUREST', thirdLineText: 'Hit-uri' }, { uiType: 'THREE_ROWS_TEXT' }).title, 'MAGIC FM BUCUREST');
    assert.strictEqual(M.metaOf({ firstLineText: '94.8 MHz', secondLineText: '' }, { uiType: 'THREE_ROWS_TEXT' }).title, '94.8 MHz', 'no name: frequency');
    const R = '/var/cache/mediaramdisk', tree = { [R]: ['covers', 'radio', 'x.txt'], [R + '/covers']: ['c.jpg'], [R + '/radio']: ['slides'], [R + '/radio/slides']: ['s1.jpg', 'old.jpg'] };
    const times = { [R + '/x.txt']: 50, [R + '/covers/c.jpg']: 500, [R + '/radio/slides/s1.jpg']: 300, [R + '/radio/slides/old.jpg']: 10 };
    const fsF = { readdirSync: (d) => { if (!tree[d]) throw new Error('ENOENT'); return tree[d]; },
        statSync: (p) => ({ isDirectory: () => !!tree[p], mtime: new Date(times[p] || 0), size: 1234 }) };
    assert.deepStrictEqual(M.newFiles(fsF, R, 40, 2).map((f) => f.path), [R + '/radio/slides/s1.jpg', R + '/x.txt']);
    assert.deepStrictEqual(M.newFiles(fsF, R, 40, 1).map((f) => f.path), [R + '/x.txt'], 'depth');
});

test('0.8.25: predefined station images (data/radio/): by name (contained), then frequency; radio_img.js is up to date', () => {
    const R = require('../apps/threeads_cluster/radio_find');
    assert.deepStrictEqual(R.keyOf('Kiss FM'), { name: 'KISSFM' });
    assert.deepStrictEqual(R.keyOf('94.8'), { freq: '94.8' });
    assert.deepStrictEqual(R.keyOf('104,20'), { freq: '104.2' });
    const list = [{ file: 'GUERILLA.jpg', name: 'GUERILLA' }, { file: 'Radio.png', name: 'RADIO' }, { file: '90.8.jpg', freq: '90.8' }, { file: 'Kiss FM.png', name: 'KISSFM' }];
    assert.strictEqual(R.find(list, 'RADIO GUERILLA', '94.8').file, 'GUERILLA.jpg', 'longest matching name');
    assert.strictEqual(R.find(list, 'Kiss-FM', '96.1').file, 'Kiss FM.png', 'ignoring spaces, punctuation, case');
    assert.strictEqual(R.find(list, 'MAGIC FM BUCUREST', '90.8').file, '90.8.jpg', 'by frequency');
    assert.strictEqual(R.find(list, 'EUROPA FM', '106.7'), null);
    // 0.8.28: short names only as a whole word; "FM" may be missing on iDrive
    const l2 = [{ file: 'ZU', name: 'ZU' }, { file: 'DIGI FM', name: 'DIGIFM' }, { file: 'DIGI24 FM', name: 'DIGI24FM' }, { file: 'ROMANTIC FM', name: 'ROMANTICFM' }, { file: 'PRO FM', name: 'PROFM' }];
    assert.strictEqual(R.find(l2, 'RADIO ZU', '89.0').file, 'ZU');
    assert.strictEqual(R.find(l2, 'BUZAU FM', '1'), null, 'ZU not in BUZAU');
    assert.strictEqual(R.find(l2, 'DIGI 24', '1').file, 'DIGI24 FM');
    assert.strictEqual(R.find(l2, 'DIGI FM', '1').file, 'DIGI FM');
    assert.strictEqual(R.find(l2, 'DIGI24 FM', '1').file, 'DIGI24 FM', 'not DIGI FM');
    assert.strictEqual(R.find(l2, 'ROMANTIC', '1').file, 'ROMANTIC FM');
    assert.strictEqual(R.find(l2, 'PRO', '1'), null, 'PRO (3 letters) does not match without FM');
    assert.strictEqual(R.find(l2, 'PRO FM', '1').file, 'PRO FM');
    const r = require('child_process').spawnSync(process.execPath, [require('path').join(__dirname, '..', 'scripts', 'radio.js'), '--check'], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, (r.stderr || '') + (r.stdout || ''));
    assert.ok(Array.isArray(require('../apps/threeads_cluster/radio_img')));
});

test('0.8.27: radio with logo and cover: logo on the card, background from the cover; the script groups them per station', () => {
    let t = 1000;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => t }).build();
    th.setMedia({ show: true, title: 'GUERILLA', radio: true, freq: '94.8', unit: 'MHz' });
    const r = th.refs.media, vis = (ref) => cr.layers.get(ref).opts.visible;
    const cover = { width: 32, height: 18, data: Buffer.alloc(32 * 18 * 4) }, logo = { width: 20, height: 20, data: Buffer.alloc(20 * 20 * 4) };
    for (let k = 0; k < 32 * 18; k++) { cover.data[k * 4] = 250; cover.data[k * 4 + 3] = 255; }       // red
    for (let k = 0; k < 20 * 20; k++) { logo.data[k * 4 + 2] = 250; logo.data[k * 4 + 3] = 255; }     // blue
    th.setCover(cover, logo);
    assert.ok(vis(r.logo) && vis(r.bg) && !vis(r.cover) && !vis(r.phCover) && vis(r.label));
    const lp = cr.layers.get(r.logo).pixels, bp = cr.layers.get(r.bg).pixels, Bg = L.VARIANTS.b8.media.bg;
    const o = (72 * 144 + 72) * 4, ob = ((300 - Bg.y) * Bg.w + 200) * 4;
    assert.ok(lp[o + 2] > 200 && lp[o] < 50, 'logo on the card');
    assert.ok(bp[ob] > 100 && bp[ob + 2] < 30, 'background from the cover');
    th.setCover(null, logo); assert.ok(vis(r.logo) && vis(r.bg), 'logo only: background from the logo too');
    // a long name (two lines) under the logo pushes the frequency down so they don't overlap
    const y1 = cr.layers.get(r.label).opts.y;
    th.setMedia({ show: true, title: 'RADIO ROMANIA ACTUALITATI', radio: true, freq: '91.8', unit: 'MHz' });
    assert.ok(cr.layers.get(r.title[1]).text !== '' && cr.layers.get(r.label).opts.y === y1 + L.VARIANTS.b8.media.title.lh, 'frequency under the second line');
    assert.ok(cr.layers.get(r.label).opts.y + 24 <= 224 + 318, 'still inside the card');
    // the script: "X.png" = cover, "X logo.png" = X's logo, in a single entry
    const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
    const png = (w, h, rgb) => {
        const raw = Buffer.alloc((w * 3 + 1) * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgb.forEach((v, c) => { raw[y * (w * 3 + 1) + 1 + x * 3 + c] = v; });
        const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); return Buffer.concat([l, Buffer.from(ty), d, Buffer.alloc(4)]); };
        const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
        return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
    };
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'radio-')), out = path.join(d, 'out.js');
    fs.writeFileSync(path.join(d, 'GUERILLA.png'), png(64, 36, [250, 0, 0]));
    fs.writeFileSync(path.join(d, 'Guerilla logo.png'), png(30, 30, [0, 0, 250]));
    fs.writeFileSync(path.join(d, '94.8.png'), png(30, 30, [0, 250, 0]));
    const run = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'radio.js')],
        { encoding: 'utf8', env: Object.assign({}, process.env, { RADIO_DIR: d, RADIO_OUT: out }) });
    assert.strictEqual(run.status, 0, run.stderr);
    const list = require(out);
    assert.strictEqual(list.length, 2);
    const g = list.filter((e) => e.name === 'GUERILLA')[0];
    assert.ok(g && g.cover.w === 256 && g.cover.h === 144 && g.logo.w === 144 && g.logo.h === 144, JSON.stringify(g && [g.file, g.cover && g.cover.w]));
    assert.ok(list.filter((e) => e.freq === '94.8')[0].logo === null, 'cover only (square)');
    const R = require('../apps/threeads_cluster/radio_find');
    assert.strictEqual(R.find(list, 'RADIO GUERILLA', '94.8'), g, 'name beats frequency');
    fs.writeFileSync(path.join(d, 'GUERILLA_logo.png'), png(30, 30, [9, 9, 9]));
    const dup = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'radio.js')],
        { encoding: 'utf8', env: Object.assign({}, process.env, { RADIO_DIR: d, RADIO_OUT: out }) });
    assert.ok(dup.status !== 0 && /a second logo/.test(dup.stderr), dup.stderr);
});

// 0.8.23: the AntenaPlay cover can be progressive JPEG or PNG (here 40x24, gradient r = 6x, g = 10y, b = 200 - 4x)
const PROG_JPG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wgARCAAYACgDASIAAhEBAxEB/8QAGAABAQEBAQAAAAAAAAAAAAAAAAUHBAj/xAAWAQEBAQAAAAAAAAAAAAAAAAAHBgn/2gAMAwEAAhADEAAAAfL9XSarTI5vV0mqPNebNeFq301RazIq1gea6oLFv//EABYQAAMAAAAAAAAAAAAAAAAAAAADBf/aAAgBAQABBQJMUTFExRMUTFExRMUTFExRMUTFExRMUTFExT//xAAcEQACAgMBAQAAAAAAAAAAAAAEIQAFAQYxEyP/2gAIAQMBAT8Bodm45Q7NxwLZvhhyhPJTlCeSnAjyfDDn/8QAGxEAAgMBAQEAAAAAAAAAAAAAAAUEITEDEyP/2gAIAQIBAT8BdvtsdvtsmPvvo7md7sdzO92TJnf20//EABUQAQEAAAAAAAAAAAAAAAAAAAAy/9oACAEBAAY/AoSlKUISlKUISl//xAAXEAADAQAAAAAAAAAAAAAAAAAAAfAQ/9oACAEBAAE/IZImiaJrHJEkTRNE0TRJEkTRNH//2gAMAwEAAgADAAAAEFQvXYvv/8QAFBEBAAAAAAAAAAAAAAAAAAAAIP/aAAgBAwEBPxBXde/9/8QAFxEBAAMAAAAAAAAAAAAAAAAAEAARIf/aAAgBAgEBPxA2dzpSzj//xAAYEAEBAAMAAAAAAAAAAAAAAAAAMQEhwf/aAAgBAQABPxCYy6UVFT5RERFTUVFRExFTX//Z';
const PAL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAACgAAAAYBAMAAAB6qqLzAAAAMFBMVEXMyECNyGrMh0CNh2o216Q2tKRRh5IYh7jMS0CNS2rMFECNFGpRS5IYS7hRFJIYFLi2SxnyAAAAXUlEQVR4nGP8z8DA8P8DAwPD3wswFgMTAxbARJkgyz24RXAWTSxiwmr7LBp58z4WwX8M79FsZ2D494CB4b0gwz9kv4PEGBje/96ApB0ixsAAVgLTfh7K+Eu+O9EBAMcfJkVawApsAAAAAElFTkSuQmCC';
test('0.8.23: progressive JPEG (jpeg-js) and PNG (also paletted) covers decode; the baseline decoder rejects progressive', () => {
    const J = require('../apps/threeads_cluster/jpeg');
    const err = (img) => { let e = 0; for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) { const o = (y * 40 + x) * 4; e += Math.abs(img.data[o] - x * 6) + Math.abs(img.data[o + 1] - y * 10) + Math.abs(img.data[o + 2] - (200 - x * 4)); } return e / 960 / 3; };
    const pj = J.decode(Buffer.from(PROG_JPG, 'base64'));
    assert.ok(pj.width === 40 && pj.height === 24 && pj.data.length === 40 * 24 * 4 && err(pj) < 5, 'progressive: ' + err(pj));
    assert.throws(() => J.decodeBaseline(Buffer.from(PROG_JPG, 'base64')), /unsupported JPEG \(SOF2\)/);
    const pp = J.decode(Buffer.from(PAL_PNG, 'base64'));
    assert.ok(pp.width === 40 && pp.height === 24 && err(pp) < 20 && pp.data[3] === 255, 'paletted png (16 colors, like PIL): ' + err(pp));
    assert.throws(() => J.decode(Buffer.from('nothing to see here')), /not a JPEG/);
});

test('B8 0.8.26: shows / tracks without a cover: after 4 s the artist image (orange), like for music', () => {
    let t = 1000;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => t }).build();
    th.setMedia({ show: true, title: 'S18 E11 | Chefi la cutite', radio: false });
    th.setProgress({ elapsed: 16, total: 3600 });
    const r = th.refs.media, vis = (ref) => cr.layers.get(ref).opts.visible;
    th.tick();
    assert.ok(vis(r.title[0]) && !vis(r.phCover) && !vis(r.phBg), 'first seconds: no image (a cover may arrive)');
    t += 4000; th.tick();
    assert.ok(vis(r.card) && vis(r.phCover) && vis(r.phBg) && vis(r.title[0]) && vis(r.time) && vis(r.bar) && !vis(r.cover) && !vis(r.bg));
    const pc = cr.layers.get(r.phCover).pixels, o = (72 * 256 + 20) * 4;
    assert.ok(pc[o] > 150 && pc[o] > pc[o + 2] + 60, 'orange on the left of the image');
    // a cover arrives: the cover
    th.setCover(require('../apps/threeads_cluster/jpeg').decode(Buffer.from(TINY_JPG, 'base64')));
    assert.ok(vis(r.cover) && vis(r.bg) && !vis(r.phCover) && !vis(r.phBg));
    th.setCover(null); th.setBc(1); assert.ok(!vis(r.phCover) && !vis(r.phBg));
});

test('B8 0.8.18/0.8.19: media card at BC button step 0, hidden at pressure, consumption and nothing', () => {
    const J = require('../apps/threeads_cluster/jpeg');
    let t = 0;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => t }).build();
    assert.ok(!th.refs.media, 'layers only on the first song');
    th.setMedia({ show: false, title: '' }); assert.ok(!th.refs.media);
    th.setMedia({ show: true, title: 'Mihail - Dorul - End Of Summer Session', radio: false });
    const r = th.refs.media, vis = (ref) => cr.layers.get(ref).opts.visible;
    assert.ok(vis(r.card) && vis(r.title[0]) && vis(r.title[1]));
    assert.strictEqual(cr.layers.get(r.title[0]).text + ' ' + cr.layers.get(r.title[1]).text, 'Mihail - Dorul - End Of Summer Session');
    assert.ok(!vis(r.cover) && !vis(r.bg) && !vis(r.time) && !vis(r.bar), 'no cover and progress yet');
    th.setProgress({ elapsed: 114, total: 342 });
    assert.strictEqual(cr.layers.get(r.time).text, '1:54'); assert.ok(vis(r.bar));
    assert.strictEqual(cr.layers.get(r.bar).uniforms.u_val[0], 0.335);
    th.setCover(J.decode(Buffer.from(TINY_JPG, 'base64')));
    assert.ok(vis(r.cover) && vis(r.bg));
    assert.ok(cr.layers.get(r.cover).pixels && cr.layers.get(r.bg).pixels);
    th.setBc(1);
    [r.card, r.cover, r.bg, r.title[0], r.time, r.bar].forEach((ref) => assert.strictEqual(vis(ref), false, 'hidden under the circle'));
    th.setBc(2); assert.strictEqual(vis(r.card), false);
    th.setBc(3); assert.strictEqual(vis(r.card), false, 'fourth step: nothing');
    th.setBc(0); assert.ok(vis(r.card) && vis(r.cover));
    // 0.8.26: radio without an image: the artist image (orange) right away, the station, "90.8 MHz" on the time row
    th.setCover(null);
    th.setMedia({ show: true, title: 'MAGIC FM BUCUREST', radio: true, freq: '90.8', unit: 'MHz' });
    assert.ok(vis(r.card) && vis(r.phCover) && vis(r.phBg) && !vis(r.cover) && !vis(r.bg) && !vis(r.logo) && vis(r.title[0]) && vis(r.label));
    assert.ok(!vis(r.time) && !vis(r.bar));
    assert.strictEqual(cr.layers.get(r.label).text, '90.8 MHz');
    const k2 = cr.msgs.length; t += 1000; th.tick(); assert.ok(cr.msgs.slice(k2).every((m) => m.ref !== r.phBg), 'static');
    // with a logo (Figma 92:1149): square logo, title lower, "90.8 MHz", blurred background
    // 0.8.25: a wide image (station picture, as for Guerilla) = like music: cover, title, "90.8 MHz" on the time row
    const tj = J.decode(Buffer.from(TINY_JPG, 'base64'));
    th.setCover({ width: 32, height: 18, data: Buffer.alloc(32 * 18 * 4, 128) });
    assert.ok(vis(r.cover) && vis(r.bg) && !vis(r.logo) && vis(r.title[0]) && vis(r.label) && !vis(r.time) && !vis(r.phCover));
    assert.strictEqual(cr.layers.get(r.label).opts.y, 224 + 262);
    assert.strictEqual(cr.layers.get(r.title[0]).opts.y, 224 + 186);
    // square = logo
    th.setCover({ width: 24, height: 24, data: Buffer.alloc(24 * 24 * 4, 200) }); assert.ok(tj.width > 0);
    assert.ok(vis(r.logo) && vis(r.bg) && !vis(r.cover) && !vis(r.phCover) && vis(r.label) && vis(r.title[0]));
    assert.strictEqual(cr.layers.get(r.label).opts.y, 224 + 245);
    assert.strictEqual(cr.layers.get(r.label).text, '90.8 MHz');
    assert.strictEqual(cr.layers.get(r.title[0]).opts.y, 224 + 205);
    th.setBc(1); assert.ok(!vis(r.label) && !vis(r.logo)); th.setBc(0);
    assert.ok(!vis(r.phBg), 'with a logo: background from the logo, not orange');
    th.setMedia({ show: true, title: 'Piesa', radio: false });
    assert.ok(!vis(r.label) && !vis(r.logo) && vis(r.cover) && vis(r.time) && vis(r.bar), 'music: back to cover, time and progress');
    assert.strictEqual(cr.layers.get(r.title[0]).opts.y, 224 + 186);
    th.setMedia({ show: false, title: '' });
    assert.strictEqual(vis(r.card), false);
    // volume: 5 s after the last click, against the left of the card (0.8.19), below it
    assert.strictEqual(L.VARIANTS.b8.media.vol.x + L.VARIANTS.b8.media.vol.w, 1054);
    th.setVolume(23);
    assert.strictEqual(cr.layers.get(r.volText).text, 'Volume 23'); assert.ok(vis(r.vol));
    t = 2000; th.setVolume(24); t = 6500; th.tick(); assert.ok(vis(r.vol), '5 s from the last one');
    t = 7100; th.tick(); assert.strictEqual(vis(r.vol), false);
    // the card in place of the BC circle (Figma 82:376); background above the free BMW area (y 660+)
    const K = L.VARIANTS.b8.media, B = L.VARIANTS.b8.bc;
    assert.deepStrictEqual(K.card, B.card, 'same place as the BC screens');
    assert.ok(K.bg.y + K.bg.h <= 660);
    const t6 = new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build();
    t6.setMedia({ show: true, title: 'x' }); t6.setVolume(3); assert.ok(!t6.refs.media, 'B8 only');
});

test('0.8.30: music - song and artist separately (Figma 112:2)', () => {
    const M = require('../apps/threeads_cluster/media'), T2 = { uiType: 'TWO_LINES' };
    const sa = (a, b) => { const m = M.metaOf({ firstLineText: a, secondLineText: b }, T2); return [m.song, m.artist]; };
    assert.deepStrictEqual(sa('Mihail - Dorul - End Of Summer Session', ''), ['Dorul - End Of Summer Session', 'Mihail'], 'one line: at the first " - "');
    assert.deepStrictEqual(sa('Mihail - Dorul', 'Mihail'), ['Dorul', 'Mihail'], 'artist repeated');
    assert.deepStrictEqual(sa('Dorul', 'Mihail'), ['Dorul', 'Mihail'], 'separate');
    assert.deepStrictEqual(sa('S18 E11 | Las Fierbinti', ''), ['S18 E11 | Las Fierbinti', ''], 'no artist');
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build();
    th.setMedia({ show: true, title: 'Mihail - Dorul - End Of Summer Session', song: 'Dorul - End Of Summer Session', artist: 'Mihail', radio: false });
    const r = th.refs.media;
    const tx = (id) => cr.layers.get(id).text, vis = (id) => cr.layers.get(id).opts.visible !== false;
    assert.strictEqual(tx(r.artist), 'Mihail'); assert.ok(vis(r.artist), 'artist visible');
    assert.ok(tx(r.title[0]).indexOf('Dorul') === 0 && tx(r.title[1]) === '', 'song on one line');
    th.setMedia({ show: true, title: 'RADIO ZU', radio: true, freq: '89.0', unit: 'MHz' });
    assert.ok(!vis(r.artist), 'no artist on radio');
    th.setMedia({ show: true, title: 'S18 E11 | Las Fierbinti - a really long episode', song: '', artist: '', radio: false });
    assert.ok(!vis(r.artist) && tx(r.title[1]) !== '', 'show: title on two lines');
});
test("0.8.31: no speed (car off) - Let's Go instead of the digits (Figma 115:2)", () => {
    let t = 0;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => t }).build(), r = th.refs.speed;
    const vis = (id) => cr.layers.get(id).opts.visible !== false, digits = () => cr.layers.get(r.num).uniforms.u_text;
    th.setValues(null, null);
    assert.ok(vis(r.idle) && cr.layers.get(r.idle).text === "Let's Go", "Let's Go visible");
    assert.deepStrictEqual(digits(), [99, 99, 99, 99], 'no "--"');
    assert.ok(r.labels.every((lb) => !vis(lb)), 'no km/h');
    t += 1000; th.setValues(0, 800);
    assert.ok(!vis(r.idle) && r.labels.every(vis) && digits()[0] === 0, 'at 0 km/h the digit 0');
    const t6 = new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build();
    assert.ok(!t6.refs.speed.idle, 'B8 only');
});
test('0.8.34: r8 textures (digit atlas, fonts) have a width that is a multiple of 4 (GL reads rows aligned to 4)', () => {
    const A = require('../apps/threeads_cluster/art'), a = A.digitAtlas(), n = require('../apps/threeads_cluster/shaders').CHARS.length;
    assert.strictEqual(a.w % 4, 0, 'digit atlas: ' + a.w);
    assert.strictEqual(a.w % n, 0, 'equal cells');
    const f = A.turnFonts(); Object.keys(f).forEach((k) => assert.strictEqual(f[k].w % 4, 0, 'font ' + k));
});
test('0.8.35: remaining distance 0 m with minutes left is not shown (seen in the car after a recalculation)', () => {
    const now = Date.UTC(2026, 11, 9, 15, 24);
    const km = (m, d) => T.cardView(m, d, now).km;
    const dest = { kind: 'destination', dist: '1,3', unit: 'km', road: 'Kindergarten' };
    assert.strictEqual(km(dest, { travelS: 540, distM: 0 }), '1.3 km', 'photo: 9 min and 0 m -> distance of the destination maneuver');
    assert.strictEqual(km(Object.assign({ dtd: 4200 }, dest), { travelS: 540, distM: 0 }), '4.2 km', 'distanceToDestination of the maneuver');
    assert.strictEqual(km({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm' }, { travelS: 540, distM: 0 }), '', 'no other source: empty, not 0 m');
    assert.strictEqual(km({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm' }, { travelS: 1560, distM: 8000 }), '8.0 km', 'normal');
    assert.strictEqual(km(dest, { travelS: 30, distM: 0 }), '0 m', 'on arrival 0 stays');
});
test('0.8.36: without READY (engine off) the map window closes immediately', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build();
    const bg = () => cr.layers.get(th.refs.bg).uniforms.u_shape[3], txt = () => cr.layers.get(th.refs.noPhone).opts;
    cr.emit('host', 'map', { into: 'panel', shown: 1 });
    th.setPhone(true);
    assert.strictEqual(bg(), 1, 'unknown: open, as before');
    th.setReady(true); assert.strictEqual(bg(), 1, 'READY: open');
    th.setReady(false); assert.strictEqual(bg(), 0, 'engine off: closed, although Maps on cluster says it is in the panel');
    th.setPhone(false); assert.strictEqual(txt().visible, false, 'no phone text with the car off');
    th.setPhone(true); th.setReady(true); assert.strictEqual(bg(), 1, 'READY again: open');
    const C = require('../kit/runtime/car');
    assert.strictEqual(C.conditionOf('FAHREN'), 10); assert.strictEqual(C.conditionOf('WOHNEN'), 5); assert.strictEqual(C.conditionOf(15), undefined);
});
console.log('\n' + n + ' tests OK');
