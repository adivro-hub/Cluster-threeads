'use strict';
// Cluster theme prototype tests (no unit, no SDK):  node test/cluster_tema.test.js
const assert = require('assert');
const L = require('../apps/threeads_cluster/layout');
const S = require('../apps/threeads_cluster/shaders');
const { Theme: RoundTheme, GRACE_MS, MAX_HZ } = require('../apps/threeads_cluster/theme');
// 0.27.0: the round card is the default; the older tests check the classic card (tests of the round one use RoundTheme)
class Theme extends RoundTheme { constructor(cr, o) { super(cr, Object.assign({ cardStyle: 'classic' }, o)); } }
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
function make() {
    const clock = { t: 0 };
    const cr = new FakeCR();
    const th = new Theme(cr, { art: ART, now: () => clock.t }).build();
    return { cr: cr, th: th, clock: clock };
}
const sentSince = (cr, i) => cr.msgs.slice(i);
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/* where the car (the middle of the stream) lands on the panel */
const carXOf = (m) => { const c = L.srcCrop(m.w, m.h, m.biasY, m.biasX); return m.x + (L.MAP_SRC.w / 2 - c.src_x) * m.w / c.src_w; };

test('srcCrop: same aspect as the window, inside the map, even numbers', () => {
    const m = L.B8.map;
    [L.srcCrop(m.w, m.h, m.biasY), L.srcCrop(m.w, m.h, m.biasY, m.biasX)].forEach((c) => {
        assert.ok(Math.abs(c.src_w / c.src_h - m.w / m.h) / (m.w / m.h) < 0.01, 'aspect');
        assert.ok(c.src_x >= 0 && c.src_y >= 0 && c.src_x + c.src_w <= L.MAP_SRC.w && c.src_y + c.src_h <= L.MAP_SRC.h, 'inside the map');
        [c.src_x, c.src_y, c.src_w, c.src_h].forEach((v) => assert.strictEqual(v % 2, 0));
        assert.ok(c.src_w >= L.MIN_HOST.w && c.src_h >= L.MIN_HOST.h && m.w >= L.MIN_HOST.w && m.h >= L.MIN_HOST.h);
    });
    assert.deepStrictEqual(L.srcCrop(1088, 480), { src_x: 0, src_y: 0, src_w: 1088, src_h: 480 });
});

test('layout: map and gauges inside the panel; gauges on black, clear of the free BMW zone', () => {
    const v = L.B8, boxes = [v.map], gauges = [];
    Object.keys(v.gauges).forEach((g) => { const G = v.gauges[g]; [G.box, G.num, G.label].forEach((b) => { if (b) gauges.push(b); }); });
    boxes.concat(gauges).forEach((b) => {
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= L.PANEL.w, 'inside the panel');
        assert.ok(b.y + b.h <= L.stripY(v), 'above the bottom BMW area');
    });
    assert.strictEqual(L.stripY(v), 720, 'no transparent bottom BMW area, only the free zone');
    gauges.forEach((b) => assert.ok(!overlap(b, v.free), 'gauge at ' + b.x + ',' + b.y + ' over the free zone'));
    // speed: outside the map window (on black)
    assert.ok(v.gauges.speed.num.x >= v.map.x + v.map.w, 'speed at ' + v.gauges.speed.num.x);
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

test('build: map host in the panel, with the layout crop; window closed until the map arrives', () => {
    const t = make();
    const h = t.cr.hosts.get('map');
    assert.ok(h && h.into === 'panel');
    assert.deepStrictEqual(h.opts, L.hostOpts(L.B8, true, null, null, true), '0.28.0: with the map layout');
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
    const t = make(), bg = () => t.cr.layers.get(t.th.refs.bg).uniforms.u_shape[3];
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
    const t = make(), bg = () => t.cr.layers.get(t.th.refs.bg).uniforms.u_shape[3];
    t.cr.emit('host', 'map', { into: 'hud', shown: 1 });
    assert.strictEqual(bg(), 0);
    t.cr.emit('host', 'map', { into: 'panel', shown: 0 });
    assert.strictEqual(bg(), 0);
    t.cr.emit('host', 'hud', { into: 'panel', shown: 1 });
    assert.strictEqual(bg(), 0);
});

test('budget: a speed change ~ a few hundred bytes, same value nothing', () => {
    const t = make();
    t.clock.t = 1000; t.th.setValues(87, 1800);
    const b0 = t.cr.bytes, i0 = t.cr.msgs.length;
    t.clock.t = 2000; t.th.setValues(88, 1800);
    const sent = sentSince(t.cr, i0);
    assert.ok(sent.every((m) => m.op === 'uniform'), 'uniforms only');
    assert.ok(sent.length === 2 && t.cr.bytes - b0 < 400, sent.length + ' messages, ' + (t.cr.bytes - b0) + ' B');
    const b1 = t.cr.bytes;
    t.clock.t = 3000; t.th.setValues(88.2, 1820);  // same display: 88 / 1.8
    assert.strictEqual(t.cr.bytes, b1);
});

test('at most MAX_HZ updates per second; the last value arrives on tick', () => {
    const t = make(), num = () => t.cr.layers.get(t.th.refs.speed.num).uniforms.u_text;
    t.clock.t = 1000; t.th.setValues(50, 1500);
    const i0 = t.cr.msgs.length;
    for (let k = 1; k <= 20; k++) { t.clock.t = 1000 + k * 4; t.th.setValues(50 + k, 1500); }
    assert.strictEqual(sentSince(t.cr, i0).length, 0, 'held back');
    t.clock.t = 1000 + 1000 / MAX_HZ; t.th.tick();
    assert.deepStrictEqual(num(), S.encode('70').text);
});

test('unknown values: dashes (no fonts, no "Let\'s Go"), rpm line hidden', () => {
    const t = make(), num = () => t.cr.layers.get(t.th.refs.speed.num).uniforms.u_text, bar = () => t.cr.layers.get(t.th.refs.rpmBar).opts;
    assert.deepStrictEqual(num(), S.encode('--').text, 'at startup');
    assert.strictEqual(bar().visible, false);
    assert.strictEqual(t.th.refs.rpm.num, null, 'rpm has no digits of its own');
    t.clock.t = 1000; t.th.setValues(50, 1500);
    assert.deepStrictEqual(num(), S.encode('50').text);
    assert.strictEqual(bar().visible, true);
    t.clock.t = 2000; t.th.setValues(null, null);
    assert.deepStrictEqual(num(), S.encode('--').text);
    assert.strictEqual(bar().visible, false);
});

test('red zone: rpm only, from 4400 of 5000', () => {
    assert.strictEqual(L.B8.gauges.speed.red, null);
    assert.ok(Math.abs(L.B8.gauges.rpm.red / L.B8.gauges.rpm.max - 0.88) < 1e-9);
    const t = make(), bar = () => t.cr.layers.get(t.th.refs.rpmBar).uniforms.u_color;
    const speedColor = t.cr.layers.get(t.th.refs.speed.num).uniforms.u_color.slice();
    t.clock.t = 1000; t.th.setValues(250, 4300);
    assert.deepStrictEqual(bar(), [1, 1, 1, 1], '4300: white');
    t.clock.t = 2000; t.th.setValues(250, 4400);
    assert.deepStrictEqual(bar(), [0.86, 0.20, 0.17, 1], '4400: red');
    assert.deepStrictEqual(t.cr.layers.get(t.th.refs.speed.num).uniforms.u_color, speedColor, 'the speed never turns red');
});

test('background (JS twin): map on the left, black right of the M edge (with stripes), free BMW zone, window open / closed', () => {
    const t = make(), m = L.B8.map, u = t.cr.layers.get(t.th.refs.bg).uniforms;
    assert.deepStrictEqual(u.u_rect, [m.x, m.y, m.w, m.h]);
    assert.deepStrictEqual(u.u_slant, L.slantU(L.B8));
    assert.deepStrictEqual([u.u_hole, u.u_holer, u.u_rev, u.u_opt], [[0, 0, 0, 0], [0], [0, 0, 0, 0], [0, 0, 0, 0]], 'options of the old layouts off');
    const at = (open) => S.js.bg(Object.assign({}, u, { u_shape: [m.r, m.vig, L.stripY(L.B8), open] }));
    const o = at(1), c = at(0);
    assert.ok(o(600, 360)[3] < 0.01, 'map visible');
    assert.ok(o(960, 20)[3] < 0.01, 'map visible up to the top');
    [[1, 400], [1, 700], [600, 719]].forEach((p) => assert.ok(o(p[0], p[1])[3] < 0.01, 'no vignette on the panel edge at ' + p));
    assert.strictEqual(c(600, 360)[3], 1, 'closed: nothing visible from under the panel');
    [[1700, 300], [1810, 690], [1600, 650], [1300, 650]].forEach((p) => assert.strictEqual(o(p[0], p[1])[3], 1, 'black at ' + p));
    assert.ok(o(1300, 700)[3] < 0.01 && c(1300, 700)[3] < 0.01, 'free BMW zone, open or closed');
    // M stripes on the map, against the edge: from the left light blue, dark blue, red, then black
    const y = 360, xs = L.slantX(L.B8, y), cs = Math.cos(L.B8.slant.deg * Math.PI / 180), b = L.B8.slant.band / cs;
    const px = (k) => o(Math.round(xs - b * k), y);
    assert.ok(px(2.5)[2] > 0.8 && px(2.5)[0] < 0.3, 'light blue');
    assert.ok(px(1.5)[2] > 0.5 && px(1.5)[1] < 0.3, 'dark blue');
    assert.ok(px(0.5)[0] > 0.8 && px(0.5)[2] < 0.2, 'red');
    assert.deepStrictEqual(px(-1).slice(0, 3), [0, 0, 0], 'then black');
    assert.ok(px(4)[3] > 0.5 && px(4)[3] < 1, 'the map fades into the stripes (vignette)');
});

test('shaders: GLSL ES 1.00, small, the uniforms sent exist in the shader', () => {
    const cr = new FakeCR(), th = new Theme(cr, { now: () => Date.UTC(2026, 11, 7, 12, 32) }).build();
    th.setValues(50, 1800); th.setTemps(4, 90);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'X', then: { kind: 'turn', dir: 'LEFT', gap: 120 },
        lanes: { lanes: [lane('NONE', 0, ['STRAIGHT_ON']), lane('RIGHT', 1)], markers: [] } }, null);
    th.setTyres([2.4, 2.4, 2.5, 2.1], [2.5, 2.5, 2.7, 2.7]); th.setBc(1);
    const used = new Map();
    cr.msgs.forEach((msg) => {
        if (msg.op !== 'uniform' && msg.op !== 'bind') return;
        const l = cr.layers.get(msg.ref);
        if (!used.has(l.opts.fs)) used.set(l.opts.fs, new Set());
        used.get(l.opts.fs).add(msg.name || msg.sampler);
    });
    const all = [S.BG_FS, S.CHIP_FS, S.SHADE_FS, S.BAR_FS, S.DIGITS_FS, S.ARROW_FS, S.LANES_FS];
    all.forEach((fs) => {
        assert.ok(/^#version 100\n/.test(fs));
        assert.ok(!/\b(for|while)\s*\(/.test(fs), 'no loops (KOMBI watchdog)');
        // mediump: at least +-2^14 guaranteed; a larger literal may become infinity on the cluster GPU
        (fs.match(/\b\d+(\.\d*)?(e\d+)?\b/g) || []).forEach((x) => assert.ok(Number(x) < 16384, 'literal ' + x));
        assert.ok(/void main\(\)/.test(fs));
        assert.ok(Buffer.byteLength(fs) < 4096, 'small shader');
        assert.ok(!/\bin\b|\bout\b|texture\(/.test(fs.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')), 'no GLSL 3 syntax (comments aside)');
    });
    // 0.26.6: SHADE_FS only in the circles layout (the halos): B8 has no shade under its card any more
    assert.deepStrictEqual(all.filter((fs) => !used.has(fs) && fs !== S.SHADE_FS), [], 'every shader is used');
    used.forEach((names, fs) => names.forEach((nm) => assert.ok(new RegExp('uniform \\w+ ' + nm + '\\b').test(fs), nm)));
});

test('stop: unhost + close the connection (the map goes back to its slot)', () => {
    const t = make();
    t.th.stop();
    assert.ok(!t.cr.hosts.has('map'));
    assert.ok(t.cr.closed);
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

test('ETA clock format switches on an active route and handles midnight and noon', () => {
    const midnight = Date.UTC(2026, 11, 7, 22, 5); // 00:05 in Bucharest
    assert.strictEqual(T.clockRO(midnight, '12h'), '12:05 AM');
    assert.strictEqual(T.clockRO(midnight + 12 * 3600000, '12h'), '12:05 PM');
    const cr = new FakeCR(), th = new Theme(cr, { now: () => midnight, timers: false }).build();
    th.setTurn({ kind: 'destination' }, { travelS: 60, distM: 500 });
    const trip = () => cr.layers.get(th.refs.turn.trip).text;
    const original = trip();
    assert.ok(original.startsWith('00:06'));
    th.setTimeFormat('12h');
    assert.strictEqual(trip(), original.replace('00:06', '12:06 AM'));
    th.setTimeFormat('24h');
    assert.strictEqual(trip(), original);
});

test('card: texts (street with its diacritics since 0.21.0, shortened), roundabout with exit, no ETA when missing', () => {
    const now = Date.UTC(2026, 11, 7, 12, 32), w = (s) => s.length * 10;
    const c = T.cardView({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Șoseaua Ștefan cel Mare', dtd: 18000 }, { travelS: 1560, distM: null }, now, w, 150);
    assert.deepStrictEqual([c.dist, c.eta, c.left, c.km], ['300 m', '14:58', '26 min', '18 km']);
    assert.ok(c.road.length * 10 <= 150 && /^Șoseaua Ștef.*\.\.\.$/.test(c.road), c.road);
    const r = T.cardView({ kind: 'roundabout', exit: 2, exitAngle: 60, side: 'right', dist: '1,2', unit: 'km', road: 'Pipera' }, null, now);
    assert.deepStrictEqual([r.dist, r.road, r.eta, r.left, r.km], ['1,2 km', 'Exit 2 - Pipera', '', '', '']);
    assert.strictEqual(T.cardView(null, { travelS: 60 }, now), null, 'no maneuver: hidden');
    assert.strictEqual(T.ascii('Câmpineanu – nr. 11 ✓'), 'Campineanu nr. 11');
    assert.strictEqual(T.clean('Câmpineanu – nr. 11 ✓'), 'Câmpineanu – nr. 11', '0.21.0: the cluster font has the diacritics');
});

test('card in the theme: hidden until a maneuver arrives, then only changes; null hides it; no fonts, no card', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { now: () => clock.t }).build();
    const r = th.refs.turn, all = [r.arrow, r.trip].concat(Object.keys(r.texts).map((k) => r.texts[k]));
    assert.strictEqual(r.bg, undefined, 'no background layer');
    all.forEach((ref) => assert.strictEqual(cr.layers.get(ref).opts.visible, false));
    const m = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', dtd: 18000 };
    th.setTurn(m, { travelS: 1560, distM: null });
    all.forEach((ref) => assert.strictEqual(cr.layers.get(ref).opts.visible, true));
    assert.strictEqual(cr.layers.get(r.texts.dist).text, '300 m');
    assert.deepStrictEqual(cr.layers.get(r.arrow).uniforms.u_arrow, [1, 90, 0, 0]);
    // arrival time, remaining time and km: one row at the bottom
    assert.strictEqual(cr.layers.get(r.trip).text, '14:58   26 min   18 km');
    assert.strictEqual(cr.layers.get(r.trip).opts.y, L.TURN_CARD.trip.y);
    assert.strictEqual(cr.layers.get(r.trip).opts.x, L.B8.trip.x, 'aligned with the arrow (trip.x)');
    let i = cr.msgs.length;
    th.setTurn(m, { travelS: 1560, distM: null });
    assert.strictEqual(cr.msgs.length, i, 'same maneuver: nothing sent');
    const b0 = cr.bytes;
    th.setTurn(Object.assign({}, m, { dist: '250' }), { travelS: 1560, distM: null });
    assert.deepStrictEqual(cr.msgs.slice(i).map((x) => x.op), ['text']);
    assert.ok(cr.bytes - b0 < 100, 'new distance: one small message');
    i = cr.msgs.length;
    th.setTurn(null, null);
    const hid = cr.msgs.slice(i);
    assert.ok(hid.every((x) => x.op === 'set' && x.visible === false), 'only hides');
    assert.deepStrictEqual(hid.map((x) => x.ref).sort(), all.slice().sort(), '0.26.6: the card (no shade any more)');
    assert.ok(!make().th.refs.turn, 'art without fonts: no card');
    // in the card and visible (under the hood); texts inside the card rectangle (horizontally)
    const R = L.B8.turn;
    Object.keys(r.texts).concat(['arrow']).forEach((k) => {
        const o = cr.layers.get(k === 'arrow' ? r.arrow : r.texts[k]).opts;
        assert.ok(o.x >= R.x && o.y >= R.y && o.x + o.w <= R.x + R.w, k + ' inside the card');
        assert.ok(L.hoodY(o.x) <= o.y && L.hoodY(o.x + o.w) <= o.y, k + ' under the hood');
    });
});

test('card fonts: from the kit atlases, small, with the needed characters', () => {
    realArt.useFont('noto');   // 0.26.6: B8 builds with Inter now; Noto's atlas is the one with every script
    const f = realArt.turnFonts();
    assert.ok(f.big.w * f.big.h < 64 * 1024 && f.small.w * f.small.h < 512 * 1024, "0.22.15: with Latin diacritics, Thai, Greek, Cyrillic, Vietnamese and 128 CJK cells, under 512 K");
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

function lane(f, hi, o) { return { follow: f, follows: f === 'NONE' ? [] : [f], others: o || [], hi: !!hi, info: 'NONE' }; }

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

test('row under the card: shown only with lanes or "then", shrinks to the lanes, centered, sends only changes', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { now: () => clock.t }).build(), r = th.refs.turn, St = L.TURN_CARD.strip;
    const vis = (ref) => cr.layers.get(ref).opts.visible;
    // a long street: its width sets the card width, so a new distance does not move the row
    const base = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor' };
    th.setTurn(base, null);
    assert.ok(vis(r.arrow) && !vis(r.strip) && !vis(r.lanes) && !vis(r.thenText), 'no lanes and no then: card only');
    const lanes = { lanes: [lane('NONE', 0, ['STRAIGHT_ON']), lane('RIGHT', 1), lane('RIGHT', 1)], markers: [] };
    const card = th.setTurn(Object.assign({}, base, { lanes: lanes }), null);
    assert.ok(vis(r.strip) && vis(r.lanes) && !vis(r.thenArrow));
    assert.strictEqual(cr.layers.get(r.strip).opts.w, St.pad * 2 + 3 * St.cell, 'row shrunk to 3 lanes');
    assert.deepStrictEqual(cr.layers.get(r.lanes).uniforms.u_l0, [0, 16, 16, 9]);
    const so0 = cr.layers.get(r.strip).opts, lo = cr.layers.get(r.lanes).opts;
    assert.ok(Math.abs(so0.x + so0.w / 2 - th._turnCx(card)) <= 1, 'centered under arrow + distance / street');
    assert.ok(lo.x >= so0.x - 10 && lo.x + lo.w <= so0.x + so0.w + 10, 'lanes inside the row');
    let i = cr.msgs.length;
    th.setTurn(Object.assign({}, base, { lanes: lanes, dist: '250' }), null);
    assert.deepStrictEqual(cr.msgs.slice(i).map((x) => x.op), ['text'], 'same lanes: only the new distance');
    // other street, other width: the row re-centers
    const card2 = th.setTurn(Object.assign({}, base, { lanes: lanes, road: 'Str. X' }), null);
    assert.ok(th._turnCx(card2) < th._turnCx(card));
    assert.ok(Math.abs(cr.layers.get(r.strip).opts.x + so0.w / 2 - th._turnCx(card2)) <= 1, 're-centered');
    th.setTurn(Object.assign({}, base, { lanes: lanes, then: { kind: 'turn', dir: 'LEFT', gap: 120 } }), null);
    assert.ok(vis(r.thenText) && vis(r.thenArrow) && vis(r.thenGap));
    assert.strictEqual(cr.layers.get(r.thenGap).text, '120 m');
    const so = cr.layers.get(r.strip).opts, R = L.B8.turn;
    assert.ok(so.w <= St.maxW && so.y >= R.y + R.h && so.y + so.h <= L.TURN_CARD.trip.y, 'under the card, above the arrival-time row');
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

test('driver camera: nothing of ours under it (card, lane row, right column); the car on the map lands left of it', () => {
    const v = L.B8, C = L.turnCard(v), R = v.turn, St = C.strip;
    assert.ok(!overlap(R, CAM), 'the card');
    assert.ok(!overlap({ x: R.x, y: R.y, w: C.texts.road.x + C.texts.road.w, h: R.h }, CAM), 'the card texts');
    // the lane row is centered under the card: at most maxW wide, around a center inside the card
    assert.ok(!overlap({ x: R.x - St.maxW / 2, y: R.y + St.y, w: R.w + St.maxW, h: St.h }, CAM), 'the lane row');
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { now: () => clock.t }).build();
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', then: { kind: 'turn', dir: 'LEFT', gap: 120 },
        lanes: { lanes: [lane('NONE', 0, ['STRAIGHT_ON']), lane('RIGHT', 1)], markers: [] } }, { travelS: 1560, distM: 18200 });
    th.setTyres([2.4, 2.4, 2.5, 2.1], [2.5, 2.5, 2.7, 2.7]); th.setBc(1);
    cr.layers.forEach((l, ref) => {
        if (l.kind === 'asset' || l.kind === 'font' || ref === th.refs.bg || ref === (th.refs.side && th.refs.side.bg)) return;   // backgrounds (the side camera window is one, full height)
        assert.ok(!overlap(l.opts, CAM), l.kind + ' at ' + l.opts.x + ',' + l.opts.y + ' under the camera');
    });
    assert.ok(carXOf(v.map) < L.CAMERA[0], 'car at x ' + carXOf(v.map));
});

test('everything we draw is under the hood (the cowl hides the top corners)', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { now: () => clock.t }).build();
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor' }, { travelS: 1560, distM: 18200 });
    th.setMedia({ show: true, title: 'Mihail - Dorul', radio: false }); th.setVolume(20);
    th.setTemps(4, 90); th.setRange(611); th.setWarn({ level: 'yellow', text: 'Check engine', fresh: true, more: 2 });
    cr.layers.forEach((l, ref) => {
        // the background, the turn card's shade (fades out at its edges), the blurred media background and the side camera
        // window (0.23.0, like the map) are full-bleed
        if (l.kind === 'asset' || l.kind === 'font' || !l.opts.h || ref === th.refs.bg || ref === th.refs.shade ||
            ref === th.refs.media.bg || ref === th.refs.media.phBg || ref === (th.refs.side && th.refs.side.bg)) return;
        const o = l.opts;
        assert.ok(o.y + o.h <= L.PANEL.h, l.kind + ' inside the panel');
        assert.ok(L.hoodY(o.x) <= o.y + 2 && L.hoodY(o.x + o.w) <= o.y + 2, 'under the hood: ' + l.kind + ' at ' + o.x + ',' + o.y);
    });
});

test('car data: average consumption (BC), range, defensive signal reading', () => {
    assert.strictEqual(L.bcAvgOf({ consumptionAverage1BC1: 98, statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_L_S_100KM' }), 9.8);
    assert.strictEqual(L.bcAvgOf({ consumptionAverage1BC1: '72' }), 7.2);
    assert.strictEqual(L.bcAvgOf({ consumptionAverage1BC1: 98, statusUnitOfMeasurementConsumptionBC: 'SOMETHING_ELSE' }), null, 'unknown unit');
    [{ consumptionAverage1BC1: 65535 }, { consumptionAverage1BC1: 4093 }, { consumptionAverage1BC1: 0 }, { consumptionAverage1BC1: -3 }, {}, null, 0, 74, 'x']
        .forEach((x) => assert.strictEqual(L.bcAvgOf(x), null, JSON.stringify(x)));
    assert.strictEqual(L.fmtCons(null, null), '');
    assert.strictEqual(L.fmtCons(7.24, null), '7.2');
    assert.strictEqual(L.fmtCons(7.2, 27.44), '7.2 / 27.4');
    assert.strictEqual(L.fmtCons(null, 9), '-- / 9.0');
    assert.strictEqual(L.rangeOf({ range: 452, mileageKilometre: 23817 }), 452);
    assert.strictEqual(L.rangeOf({ range: '85' }), 85);
    [{ range: 4095 }, { range: -1 }, {}, null, 452].forEach((x) => assert.strictEqual(L.rangeOf(x), null, JSON.stringify(x)));
    // the big font has everything needed for consumption (BC card)
    const f = realArt.turnFonts(), has = (ch) => new RegExp('(^| )' + ch.charCodeAt(0) + ':').test(f.big.glyphs);
    '0123456789./- '.split('').forEach((ch) => assert.ok(has(ch), 'big ' + ch));
});

test('bottom row in the theme: hidden without data, right-aligned at info.right, only on change', () => {
    const v = L.B8;
    let now = 1000;
    const cr = new FakeCR(), th = new Theme(cr, { now: () => now }).build(), r = th.refs.info;
    const it = cr.layers.get(r.text);
    assert.ok(it.opts.visible === false && it.opts.align === 'right' && it.opts.x + it.opts.w === v.info.right);
    assert.strictEqual(it.opts.y, v.info.y);
    th.setRange(611.4);
    assert.ok(cr.layers.get(r.mid[0]).opts.visible && cr.layers.get(r.mid[0]).text === '611 km');
    th.setValues(50, 2180);
    th.setCons(7.43);
    assert.deepStrictEqual([it.text, cr.layers.get(r.post).text], ['2.2', '7.4 l']);
    const k0 = cr.msgs.length;
    th.setCons(7.41);
    assert.strictEqual(cr.msgs.length, k0, 'only on change');
    th.setRange(null); th.setCons(null); now += 1000; th.setValues(50, null);
    [r.text, r.post].concat(r.mid).forEach((ref) => assert.strictEqual(cr.layers.get(ref).opts.visible, false, 'hidden without data'));
    assert.strictEqual(L.bottomText(null, 3950, null), '4.0');
    assert.strictEqual(L.bottomText(452, null, 12.06), '452 km   12.1 l');
    assert.strictEqual(L.bottomText(null, null, null, null), '');
});

test('temperatures: outside and oil line above the speed; hidden until values arrive, then only on change', () => {
    const v = L.B8, sp = v.gauges.speed.num, O = v.temps.oil, E = v.temps.ext;
    assert.ok(E.right === sp.x + sp.w && O.x + O.w === sp.x + sp.w, 'right-aligned with the speed');
    // values, like Live Data / kit/car.js
    assert.strictEqual(L.outsideOf({ temperatureExterior: 103 }), 11.5);
    assert.strictEqual(L.outsideOf({ temperatureExterior: 255 }), null);
    assert.strictEqual(L.oilOf({ temperatureEngineOilDrive: 150 }), 102);
    assert.strictEqual(L.oilOf({ temperatureEngineOilDrive: 255 }), null);
    assert.strictEqual(L.fmtTemp(4.4), '4°');
    assert.strictEqual(L.fmtTemp(-3.4), '-3°');
    assert.strictEqual(L.fmtTemp(4.4, ' °C'), '4 °C');
    assert.strictEqual(L.fmtTemp(null), '');
    assert.deepStrictEqual(L.oilBar(55, O).color, [0.31, 0.64, 1, 1], 'cold: blue');
    assert.deepStrictEqual(L.oilBar(105, O).color, O.normal, 'warm: green');
    assert.deepStrictEqual(L.oilBar(135, O).color, [0.86, 0.20, 0.17, 1], 'too hot: red');
    assert.strictEqual(L.oilBar(20, O).frac, 0);
    assert.strictEqual(L.oilBar(200, O).frac, 1);
    assert.strictEqual(L.oilBar(null, O).known, false);
    const cr = new FakeCR(), th = new Theme(cr, { now: () => 0 }).build(), r = th.refs.temps;
    assert.ok(r && r.ext && r.oil);
    assert.strictEqual(cr.layers.get(r.oil).opts.fs, S.BAR_FS);
    assert.strictEqual(cr.layers.get(r.ext).opts.visible, false);
    assert.strictEqual(cr.layers.get(r.oil).opts.visible, false);
    th.setTemps(4, 55);
    assert.strictEqual(cr.layers.get(r.ext).text, '4 °C');
    assert.strictEqual(cr.layers.get(r.ext).opts.visible, true);
    assert.strictEqual(cr.layers.get(r.oil).opts.visible, true);
    assert.ok(Math.abs(cr.layers.get(r.oil).uniforms.u_val[0] - 15 / 110) < 1e-9);
    const k = cr.msgs.length;
    th.setTemps(4.2, 55);
    assert.strictEqual(cr.msgs.length, k, 'nothing new to send');
    th.setTemps(null, null);
    assert.strictEqual(cr.layers.get(r.ext).opts.visible, false);
    assert.strictEqual(cr.layers.get(r.oil).opts.visible, false);
    // the font has the degree sign
    assert.ok(require('../apps/threeads_cluster/noto').sizes[0].glyphs[176]);
    // the line: filled blue on the left, gray on the right, transparent outside
    const bar = S.js.bar({ u_size: [180, 12], u_val: [0.5, 1, 0, 0], u_color: [0.31, 0.64, 1, 1] });
    assert.deepStrictEqual(bar(40, 6).slice(0, 3), [0.31, 0.64, 1]);
    assert.ok(bar(150, 6)[0] > 0.2 && bar(150, 6)[2] < 0.4);
    assert.ok(bar(0.2, 0.2)[3] < 0.1, 'rounded corner');
});

test('0.6.0: COMFORT / P line free (hole + cutout), M edge at its corner, speed centered', () => {
    const v = L.B8, f = v.free;
    assert.deepStrictEqual([f.x, f.y, f.w, f.h], [1190, 660, 260, 60]);
    assert.ok(L.slantX(v, 660) < f.x && L.slantX(v, 720) < f.x, 'M edge left of the free area');
    assert.ok(Math.abs(L.slantX(v, 672) - 1160) < 3, 'edge at y 672: ' + L.slantX(v, 672));
    const m = v.map, carX = carXOf(m);
    assert.ok(Math.abs(carX - L.slantX(v, 360) / 2) < 40, 'route in the middle of the visible map: ' + carX);
    assert.ok(L.slantX(v, 0) <= m.x + m.w, 'map up to the edge');
    const sp = v.gauges.speed.num;
    assert.strictEqual(sp.align, 1);
    assert.deepStrictEqual([sp.y, sp.h], [301, 128], 'speed (0.8.2: 20% smaller, same center as in Figma 45:2)');
    assert.ok(v.temps.ext.y < v.temps.oil.y && v.temps.oil.y < sp.y, 'temperature, then oil, above the speed');
    const t = make(), u = t.cr.layers.get(t.th.refs.bg).uniforms;
    assert.deepStrictEqual(u.u_hole2, [1190, 660, 260, 60]);
    const c = t.cr.cutouts.get('panel 2');
    assert.ok(c && c.x === 1190 && c.y === 660 && c.w === 260 && c.h === 60, 'cutout over the map');
    assert.strictEqual(t.cr.cutouts.size, 1, 'the only cutout');
    const bg = S.js.bg(Object.assign({}, u, { u_shape: [v.map.r, v.map.vig, 720, 1] }));
    assert.ok(bg(1300, 700)[3] < 0.01, 'free area');
    assert.strictEqual(bg(1600, 650)[3], 1, 'rest of the strip covered');
    assert.strictEqual(bg(1300, 650)[3], 1, 'black above the area');
    t.th.stop();
    assert.ok(!t.cr.cutouts.get('panel 2'), 'cutout removed on stop');
});
test('0.7.5: temperatures and rpm line 40 px from the speed, nothing in the curved dashboard corner (x 1775+, y < 125)', () => {
    const v = L.B8, E = v.temps.ext, O = v.temps.oil;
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
    const v = U.labels(L.B8, us);
    assert.strictEqual(v.gauges.speed.label.text, 'mph');
    assert.strictEqual(v.temps.ext.unit, ' °F');
    assert.strictEqual(L.B8.gauges.speed.label.text, 'km/h', 'the layout itself is not changed');
    assert.strictEqual(U.labels(L.B8, m), L.B8, 'metric: the layout as is');
    let now = 0;
    const cr = new FakeCR(), th = new Theme(cr, { units: 'us', now: () => now }).build(), r = th.refs.info;
    const txt = (ref) => cr.layers.get(ref).text, K = L.B8.info, f = realArt.turnFonts().small;
    now += 1000; th.setValues(100, 2200); th.setCons(7.4); th.setTank(52); th.setRange(611);
    assert.deepStrictEqual([txt(r.text), txt(r.mid[0]), txt(r.post)], ['2.2', '380 mi', '52%  32 mpg']);
    const row = L.bottomText(999, 2200, 99, 100, { dist: 'mi', cons: 'mpg' });
    assert.ok(K.right - f.width(row, K.em) >= 1450, 'the longest bottom row stays right of x 1450: ' + (K.right - f.width(row, K.em)));
    th.setRange(70);
    assert.strictEqual(txt(r.mid[1]), '43 mi', 'the warning colors still go by km (70 km = yellow)');
    th.setTemps(-2, 90);
    assert.strictEqual(txt(th.refs.temps.ext), '28 °F');
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '0.2', unit: 'mi', road: 'Main St' }, { travelS: 1560, distM: 18200 });
    assert.ok(Array.from(cr.layers.values()).some((l) => l.kind === 'text' && l.text && /11 mi/.test(l.text)), 'miles to go on the card');
    new Theme(new FakeCR(), {});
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

test('0.7.0 (Figma): rpm as a line under the speed, date and time, "-2 °C", green oil, bottom row with rpm first', () => {
    const T = require('../apps/threeads_cluster/turn');
    assert.strictEqual(T.dateRO(Date.UTC(2026, 11, 8, 11, 30)), 'Tuesday, 08.12.2026 13:30');
    assert.strictEqual(T.dateRO(Date.UTC(2026, 6, 4, 21, 5)), 'Sunday, 05.07.2026 00:05', 'summer time, after midnight');
    assert.strictEqual(L.bottomText(611, 2200, 7.4), '2.2   611 km   7.4 l');
    assert.strictEqual(L.bottomText(611, 2200, 7.4, 51.6), '2.2   611 km  52%   7.4 l', '0.8.6: tank next to the range');
    assert.strictEqual(L.bottomText(null, null, null, 40), '40%');
    const fw = realArt.turnFonts().small, vb8 = L.B8;
    assert.ok(fw.width(L.bottomText(1050, 2200, 12.4, 100), vb8.info.em) <= vb8.info.right - (vb8.free.x + vb8.free.w), 'the longest bottom row does not enter the free BMW area');
    assert.ok(Math.abs(L.tankOf({ fluidLevelFuelTank: 41 }) - 51.25) < 1e-9);
    assert.strictEqual(L.tankOf({ fluidLevelFuelTank: 255 }), null);
    assert.strictEqual(L.tankOf({ fluidLevelFuelTank: 95 }), 100);
    assert.strictEqual(L.turnCard(L.B8).trip.x, 78);
    assert.strictEqual(L.turnCard(L.B8).trip.y, L.TURN_CARD.trip.y, 'the rest of the trip row from TURN_CARD');
    assert.deepStrictEqual(L.oilBar(90, L.B8.temps.oil).color, [0.53, 0.84, 0.52, 1]);
    let now = Date.UTC(2026, 11, 8, 11, 30);
    const cr = new FakeCR(), th = new Theme(cr, { now: () => now }).build();
    const u = cr.layers.get(th.refs.bg).uniforms;
    assert.strictEqual(cr.layers.get(th.refs.clock).text, 'Tuesday, 08.12.2026 13:30');
    now += 60000; th.tick();
    assert.strictEqual(cr.layers.get(th.refs.clock).text, 'Tuesday, 08.12.2026 13:31');
    th.setTimeFormat('12h');
    assert.strictEqual(cr.layers.get(th.refs.clock).text, 'Tuesday, 08.12.2026 1:31 PM');
    now += 60000; th.tick();
    assert.strictEqual(cr.layers.get(th.refs.clock).text, 'Tuesday, 08.12.2026 1:32 PM');
    th.setTimeFormat('24h');
    assert.strictEqual(cr.layers.get(th.refs.clock).text, 'Tuesday, 08.12.2026 13:32');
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
test('optional per-wheel temperatures follow the display units and clear missing readings', () => {
    const raw = { actualValueTemperatureTyreFLH: 140, actualValueTemperatureTyreFRH: '40',
        actualValueTemperatureTyreRLH: 65535, actualValueTemperatureTyreRRH: '' };
    const temps = L.tyreTemperaturesOf(raw);
    assert.deepStrictEqual(temps, [100, 0, null, null]);
    const cr = new FakeCR(), th = new Theme(cr, { timers: false, tyreTemperature: 'F' }).build();
    th.setTyres([2.4, 2.4, 2.5, 2.5], null, temps);
    th.setBc(1);
    const text = (key) => cr.layers.get(th.refs.bc.t[1][key]).text;
    assert.strictEqual(text('flTemp'), '38 °C');
    assert.strictEqual(text('frTemp'), '-18 °C');
    assert.strictEqual(text('rlTemp'), '');
    th.setTyres(null, null, L.tyreTemperaturesOf(null));
    assert.strictEqual(text('flTemp'), '');
    assert.strictEqual(text('fl'), '2.4');
    const us = new Theme(new FakeCR(), { timers: false, units: 'us', tyreTemperature: 'C' }).build();
    us.setBc(1);
    us.setTyres(null, null, [0, null, null, null]);
    assert.strictEqual(us.cr.layers.get(us.refs.bc.t[1].flTemp).text, '32 °F');
});

test('0.8.19: BC button - pressure card, consumption card, nothing (only BAR_FS + images)', () => {
    const cr = new FakeCR(), th = new Theme(cr, { now: () => 0, timers: false }).build(), r = th.refs.bc;
    assert.ok(r && r.card === null, '0.15.0: the card image is not sent at startup');
    const L_ = (ref) => cr.layers.get(ref), vis = (m) => Object.keys(r.t[m]).every((k) => L_(r.t[m][k]).opts.visible === true);
    // no new shader: everything drawing the circle is BAR_FS (works in the car) or an image
    r.dots.forEach((ref) => assert.strictEqual(L_(ref).opts.fs, S.BAR_FS));
    assert.strictEqual(L_(r.car).kind, 'image');
    th.setCons(7.4); th.setRange(611); th.setAvgSpeed(58.3);
    th.setTyres([2.4, 2.4, 2.5, 2.1], [2.5, 2.5, 2.7, 2.7]);
    th.setBc(3); assert.strictEqual(r.card, null, 'the empty step sends no card either');
    th.setBc(0);
    th.setBc(1);
    assert.strictEqual(L_(r.card).kind, 'image');
    assert.strictEqual(L_(r.card).pixels.length, (324 + 72) * (318 + 72) * 4, '0.20.0: with the shadow, 36 px around');
    assert.deepStrictEqual([L_(r.card).opts.x, L_(r.card).opts.y, L_(r.card).opts.w, L_(r.card).opts.h, L_(r.card).opts.visible], [1051 - 36, 224 - 36, 324 + 72, 318 + 72, true], 'same place as the media card');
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
});

test('0.8.7: speed limit from the camera (TrafficSignRecognitionFrontCamera), read for the log only', () => {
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
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 50, 10, 8), S('NO_PASSING_SIGN', 0, 11, 8)])), 50, 'a no-passing sign does not change the limit');
    const b = L.signsBrief(ev([Object.assign(S('SPEED_LIMIT', 40, 2470, 12.34), { position: { right: true }, location: { x: 12.34, y: -8.06 } }), U]));
    assert.strictEqual(b, 'SPEED_LIMIT 40 [R x12.3 y-8.1 t2470]');
    assert.strictEqual(L.signsBrief(ev([U, U])), '', 'empty slots are not logged');
    assert.strictEqual(L.limitOf(null), undefined);
    assert.deepStrictEqual(L.signTypesOf(ev([{ type: 'SPEED_LIMIT' }, {}])), ['SPEED_LIMIT', '?']);
});
test('0.8.14: range yellow below 100 km, red below 50, rest of the row white, same position', () => {
    assert.deepStrictEqual([null, 100, 99.4, 50, 49.6, 49.4, 0].map(L.rangeWarn), [0, 0, 1, 1, 1, 2, 2]);
    [[611, 2200, 7.4, 51.6], [86, null, 7.4, 20], [42, 2200, null, null], [null, 2200, 7.4, 40], [611, 2200, 7.4],
        [86, null, null, null], [380, 2200, 32, 52, { dist: 'mi', cons: 'mpg' }]].forEach((a) => {
        const p = L.bottomParts.apply(null, a);
        assert.strictEqual(p.pre + p.preSep + p.mid + p.postSep + p.post, L.bottomText.apply(null, a), JSON.stringify(a));
        [p.pre, p.mid, p.post].forEach((x) => assert.strictEqual(x, x.trim(), 'no spaces at the ends'));
    });
    let now = 0;
    const cr = new FakeCR(), th = new Theme(cr, { now: () => now }).build(), r = th.refs.info;
    const K = L.B8.info, f = realArt.turnFonts().small;
    const vis = (ref) => cr.layers.get(ref).opts.visible, txt = (ref) => cr.layers.get(ref).text;
    const xr = (ref) => cr.layers.get(ref).opts.x + 700;
    now += 1000; th.setValues(50, 2200); th.setCons(7.4); th.setTank(52); th.setRange(611);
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
});
test('0.26.6: no shade under the turn card ("Nu mai vreau umbra de la indicatie")', () => {
    assert.ok(!new Theme(new FakeCR(), { now: () => 0 }).build().refs.shade);
});
test('0.8.17: without CarPlay the window stays closed and the text appears', () => {
    const cr = new FakeCR(), th = new Theme(cr, { now: () => 0 }).build();
    const bg = () => cr.layers.get(th.refs.bg).uniforms.u_shape[3], txt = () => cr.layers.get(th.refs.noPhone).opts;
    assert.strictEqual(txt().visible, false);
    assert.strictEqual(cr.layers.get(th.refs.noPhone).text, 'Connect your phone (CarPlay / Android Auto)');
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
    const P = L.B8.noPhone;
    assert.ok(P.x + P.w <= L.slantX(L.B8, P.y), 'left of the M edge');
});
const TINY_JPG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD9IK+Z/wDgop/zJ/8A3EP/AG2r4jr5l/4KL/8AMnf9xD/22r+WOCPB/wD4yjD/AO3fz/8ALr+5L/p4f1F9KTwG/wCNE5v/AMKP/QP/AMuf+oqh/wBPT7eor8h6K/oH/iD/AP1Hf+Uv/uh/j/8A8QG/6mP/AJR/+6n/2Q==';
test('0.8.18: media - texts, time, title on two lines, volume', () => {
    const M = require('../apps/threeads_cluster/media');
    assert.deepStrictEqual(M.metaOf({ firstLineText: 'Mihail - Dorul', secondLineText: 'Mihail' }, { uiType: 'TWO_LINES' }), { song: 'Dorul', artist: 'Mihail', show: true, title: 'Mihail - Dorul', id: 'Mihail - Dorul', radio: false, freq: '', unit: '' });
    assert.deepStrictEqual(M.metaOf({ firstLineText: '90.8 MHz', secondLineText: 'MAGIC FM BUCUREST' }, { uiType: 'THREE_ROWS_TEXT' }), { song: 'MAGIC FM BUCUREST', artist: '', show: true, title: 'MAGIC FM BUCUREST', id: 'MAGIC FM BUCUREST', radio: true, freq: '90.8', unit: 'MHz' });
    assert.strictEqual(M.metaOf({ firstLineText: 'Media/Radio', secondLineText: 'Niciun dispozitiv' }, { uiType: 'UNDEFINED' }).show, false);
    assert.strictEqual(M.metaOf(null, null).show, false);
    assert.strictEqual(M.metaOf({ firstLineText: 'Dorul și țara' }, { uiType: 'TWO_LINES' }).title, 'Dorul și țara', '0.21.0: with its diacritics');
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
    const cr = new FakeCR(), th = new Theme(cr, { now: () => t }).build();
    th.setMedia({ show: true, title: 'GUERILLA', radio: true, freq: '94.8', unit: 'MHz' });
    const r = th.refs.media, vis = (ref) => cr.layers.get(ref).opts.visible;
    const cover = { width: 32, height: 18, data: Buffer.alloc(32 * 18 * 4) }, logo = { width: 20, height: 20, data: Buffer.alloc(20 * 20 * 4) };
    for (let k = 0; k < 32 * 18; k++) { cover.data[k * 4] = 250; cover.data[k * 4 + 3] = 255; }       // red
    for (let k = 0; k < 20 * 20; k++) { logo.data[k * 4 + 2] = 250; logo.data[k * 4 + 3] = 255; }     // blue
    th.setCover(cover, logo);
    assert.ok(vis(r.logo) && vis(r.bg) && !vis(r.cover) && !vis(r.phCover) && vis(r.label));
    const lp = cr.layers.get(r.logo).pixels, bp = cr.layers.get(r.bg).pixels, Bg = L.B8.media.bg;
    const o = (72 * 144 + 72) * 4, ob = (Math.floor((300 - Bg.y) * Bg.ih / Bg.h) * Bg.iw + Math.floor(200 * Bg.iw / Bg.w)) * 4;
    assert.ok(lp[o + 2] > 200 && lp[o] < 50, 'logo on the card');
    assert.ok(bp[ob] > 100 && bp[ob + 2] < 30, 'background from the cover');
    th.setCover(null, logo); assert.ok(vis(r.logo) && vis(r.bg), 'logo only: background from the logo too');
    // a long name (two lines) under the logo pushes the frequency down so they don't overlap
    const y1 = cr.layers.get(r.label).opts.y;
    th.setMedia({ show: true, title: 'RADIO ROMANIA ACTUALITATI', radio: true, freq: '91.8', unit: 'MHz' });
    assert.ok(cr.layers.get(r.title[1]).text !== '' && cr.layers.get(r.label).opts.y === y1 + L.B8.media.title.lh, 'frequency under the second line');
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

test('0.8.26: shows / tracks without a cover: after 4 s the artist image (orange), like for music', () => {
    let t = 1000;
    const cr = new FakeCR(), th = new Theme(cr, { now: () => t }).build();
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

test('0.8.18/0.8.19: media card at BC button step 0, hidden at pressure, consumption and nothing', () => {
    const J = require('../apps/threeads_cluster/jpeg');
    let t = 0;
    const cr = new FakeCR(), th = new Theme(cr, { now: () => t }).build();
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
    assert.strictEqual(cr.layers.get(r.label).opts.y, 224 + 275, '0.26.6: Inter is wider, the station takes two lines');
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
    assert.strictEqual(L.B8.media.vol.x + L.B8.media.vol.w, 1054);
    th.setVolume(23);
    assert.strictEqual(cr.layers.get(r.volText).text, 'Volume 23'); assert.ok(vis(r.vol));
    t = 2000; th.setVolume(24); t = 6500; th.tick(); assert.ok(vis(r.vol), '5 s from the last one');
    t = 7100; th.tick(); assert.strictEqual(vis(r.vol), false);
    // the card in place of the BC circle (Figma 82:376); background above the free BMW area (y 660+)
    const K = L.B8.media, B = L.B8.bc;
    assert.deepStrictEqual(K.card, B.card, 'same place as the BC screens');
    assert.ok(K.bg.y + K.bg.h <= 660);
});

test('0.8.30: music - song and artist separately (Figma 112:2)', () => {
    const M = require('../apps/threeads_cluster/media'), T2 = { uiType: 'TWO_LINES' };
    const sa = (a, b) => { const m = M.metaOf({ firstLineText: a, secondLineText: b }, T2); return [m.song, m.artist]; };
    assert.deepStrictEqual(sa('Mihail - Dorul - End Of Summer Session', ''), ['Dorul - End Of Summer Session', 'Mihail'], 'one line: at the first " - "');
    assert.deepStrictEqual(sa('Mihail - Dorul', 'Mihail'), ['Dorul', 'Mihail'], 'artist repeated');
    assert.deepStrictEqual(sa('Dorul', 'Mihail'), ['Dorul', 'Mihail'], 'separate');
    assert.deepStrictEqual(sa('S18 E11 | Las Fierbinti', ''), ['S18 E11 | Las Fierbinti', ''], 'no artist');
    const cr = new FakeCR(), th = new Theme(cr, { now: () => 0 }).build();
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
    const cr = new FakeCR(), th = new Theme(cr, { now: () => t }).build(), r = th.refs.speed;
    const vis = (id) => cr.layers.get(id).opts.visible !== false, digits = () => cr.layers.get(r.num).uniforms.u_text;
    th.setValues(null, null);
    assert.ok(vis(r.idle) && cr.layers.get(r.idle).text === "Let's Go", "Let's Go visible");
    assert.deepStrictEqual(digits(), [99, 99, 99, 99], 'no "--"');
    assert.ok(r.labels.every((lb) => !vis(lb)), 'no km/h');
    t += 1000; th.setValues(0, 800);
    assert.ok(!vis(r.idle) && r.labels.every(vis) && digits()[0] === 0, 'at 0 km/h the digit 0');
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
    assert.strictEqual(km(Object.assign({ dtd: 4200 }, dest), { travelS: 540, distM: 0 }), '5.5 km', 'the manoeuvre\'s distanceToDestination plus the way to it (0.49.4)');
    assert.strictEqual(km({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm' }, { travelS: 540, distM: 0 }), '', 'no other source: empty, not 0 m');
    assert.strictEqual(km({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm' }, { travelS: 1560, distM: 8000 }), '8.0 km', 'normal');
    assert.strictEqual(km(Object.assign({}, dest, { dist: '0', unit: 'm' }), { travelS: 30, distM: 0 }), '0 m', 'on arrival 0 stays');
    assert.strictEqual(km(dest, { travelS: 30, distM: 0 }), '1.3 km', '0.37.1: never under the way to the destination itself');
});
test('0.8.36: without READY (engine off) the map window closes immediately', () => {
    const cr = new FakeCR(), th = new Theme(cr, { now: () => 0 }).build();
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
test('0.17.0: Romanian (setting "Language"): the texts on the cluster, the date, the turn card; English by default', () => {
    const I = require('../apps/threeads_cluster/i18n');
    assert.strictEqual(I.tr('ro', 'then'), 'apoi'); assert.strictEqual(I.tr('en', 'then'), 'then');
    assert.strictEqual(I.tr('ro', 'not in the table'), 'not in the table', 'no translation: English');
    assert.strictEqual(I.of('de'), 'en', 'unknown language: English');
    Object.keys(I.RO).forEach((k) => assert.ok(/^[\x20-\x7e]*$/.test(I.RO[k]), 'no diacritics (the fonts have none): ' + I.RO[k]));
    const cr = new FakeCR(), th = new Theme(cr, { now: () => 0, lang: 'ro' }).build();
    assert.strictEqual(cr.layers.get(th.refs.noPhone).text, 'Conecteaza telefonul (CarPlay / Android Auto)');
    assert.strictEqual(T.dateRO(Date.UTC(2026, 11, 8, 11, 30)), 'Marti, 08.12.2026 13:30');
    const card = T.cardView({ kind: 'roundabout', exit: 2, road: 'Pipera', dist: '1,2', unit: 'km' }, null, 0, (x) => x.length * 10, 2000);
    assert.strictEqual(card.road, 'Iesirea 2 - Pipera');
    assert.strictEqual(T.cardView({ kind: 'destination', road: '' }, null, 0, (x) => x.length * 10, 2000).road, 'Destinatia');
    th.setVolume(23); assert.strictEqual(cr.layers.get(th.refs.media.volText).text, 'Volum 23');
    const en = new Theme(new FakeCR(), { now: () => 0 }).build();
    assert.strictEqual(T.dateRO(Date.UTC(2026, 11, 8, 11, 30)), 'Tuesday, 08.12.2026 13:30', 'a theme without lang: English again');
    assert.ok(en);
    const app = require('../apps/threeads_cluster/app.json'), set = app.settings.filter((x) => x.key === 'lang')[0];
    assert.ok(set && set.default === 'en' && set.options.map((o) => o[0]).join() === 'en,ro,th');
});
test('0.20.4: BC cards: the old contents out first, then the new in (no overlap); the card has a shadow', () => {
    let t = 0;
    const cr = new FakeCR(), th = new Theme(cr, { now: () => t }).build(), r = th.refs.bc, L_ = (ref) => cr.layers.get(ref);
    th.setBc(1);
    assert.strictEqual(L_(r.card).opts.opacity, 0, 'appears from 0');
    t = 75; th.fadeStep();
    assert.ok(Math.abs(L_(r.card).opts.opacity - 0.5) < 0.05 && L_(r.t[1].fl).opts.visible === false, '0.20.7: the card first, the texts not yet');
    t = 225; th.fadeStep();
    assert.ok(L_(r.card).opts.opacity === 1 && L_(r.t[1].fl).opts.visible && Math.abs(L_(r.t[1].fl).opts.opacity - 0.5) < 0.05, 'then the texts');
    t = 400; th.fadeStep();
    assert.strictEqual(L_(r.t[1].fl).opts.opacity, 1);
    th.setBc(2);
    assert.strictEqual(L_(r.card).opts.opacity, 1, 'the card stays');
    t = 460; th.fadeStep();
    assert.ok(Math.abs(L_(r.t[1].fl).opts.opacity - 0.5) < 0.05 && L_(r.t[2].cons).opts.opacity === 0, 'old half out, new not yet');
    assert.strictEqual(L_(r.t[2].cons).opts.visible, false, '0.20.5: the new not visible before its turn (opacity may not apply on the cluster)');
    t = 520; th.fadeStep();
    assert.strictEqual(L_(r.t[1].fl).opts.visible, false, 'old gone');
    t = 595; th.fadeStep();
    assert.ok(Math.abs(L_(r.t[2].cons).opts.opacity - 0.5) < 0.05, 'new half in');
    t = 800; th.fadeStep();
    assert.strictEqual(L_(r.t[1].fl).opts.visible, false);
    assert.ok(L_(r.t[2].cons).opts.visible && L_(r.t[2].cons).opts.opacity === 1);
    th.setBc(3);
    assert.strictEqual(L_(r.card).opts.visible, false, 'goes at once');
    const px = L_(r.card).pixels, W = L_(r.card).opts.w;
    assert.strictEqual(px[3], 0, 'corner clear');
    assert.ok(px[((36 + 318 + 10) * W + 36 + 162) * 4 + 3] > 60, 'shadow under the card');
    th.stop();
});

test('0.21.0: Noto Sans with Thai; tone marks low without an upper vowel, moved left after a tall consonant', () => {
    realArt.useFont('noto');   // Thai: Noto (the theme uses it for th)
    const T = require('../apps/threeads_cluster/turn'), f = realArt.turnFonts().small;
    const cp = (s) => Array.from(s).map((c) => c.codePointAt(0).toString(16));
    assert.deepStrictEqual(cp(T.thai('\u0e01\u0e48')), ['e01', 'f70a'], 'ก่ : low tone');
    assert.deepStrictEqual(cp(T.thai('\u0e17\u0e35\u0e48')), ['e17', 'e35', 'e48'], 'ที่ : high tone over the vowel');
    assert.deepStrictEqual(cp(T.thai('\u0e19\u0e49\u0e33')), ['e19', 'e49', 'e33'], 'น้ำ : high (sara am)');
    assert.deepStrictEqual(cp(T.thai('\u0e1b\u0e35\u0e48')), ['e1b', 'f722', 'f728'], 'ปี่ : tall consonant, both left');
    assert.deepStrictEqual(cp(T.thai('\u0e1b\u0e48')), ['e1b', 'f730'], 'ป่ : low and left');
    assert.strictEqual(T.clean(T.thai('\u0e01\u0e48')), T.thai('\u0e01\u0e48'), 'clean keeps the extra marks, thai twice is the same');
    const has = (ch) => new RegExp('(^| )' + ch.codePointAt(0) + ':').test(f.glyphs);
    ['ก', 'ฮ', 'ั', '่', '\uf70a', '\uf734', 'ș', 'ț', 'Ă', 'é', '€'].forEach((ch) => assert.ok(has(ch), 'font has ' + ch.codePointAt(0).toString(16)));
    assert.strictEqual(f.width('\u0e01\u0e48', 32), f.width('\u0e01', 32), 'marks take no width');
    const I = require('../apps/threeads_cluster/i18n');
    assert.strictEqual(I.tr('th', 'PRESSURE'), 'แรงดันลมยาง'); assert.strictEqual(I.tr('th', 'Map'), 'Map', 'status screen: English');
    assert.strictEqual(I.days('th')[5], 'วันศุกร์');
});

test('0.22.0: tyre pressure in x0.1 psi (a car set to psi, issue #1)', () => {
    const p = L.tyresOf({ actualValuePressureTyreFLH: 380, actualValuePressureTyreFRH: 380, actualValuePressureTyreRLH: 400, actualValuePressureTyreRRH: 65535 }, 'actualValuePressureTyre');
    assert.ok(Math.abs(p[0] - 2.62) < 0.01 && Math.abs(p[2] - 2.76) < 0.01 && p[3] === null, JSON.stringify(p));
    assert.deepStrictEqual(L.tyresOf({ targetPressureTyreFLH: 24 }, 'targetPressureTyre').slice(0, 2), [2.4, null], 'x0.1 bar as before');
});

test('0.22.0: traffic signs: chosen, blinking, gone by themselves, not repeated', () => {
    const Sg = require('../apps/threeads_cluster/signs');
    const ev = (list) => ({ trafficSign: list.concat([{ type: 'SIGNAL_UNFILLED', value: 255 }]) });
    const g = new Sg.Signs();
    assert.strictEqual(g.feed(ev([{ type: 'SPEED_LIMIT', value: 50, timestampSec: 1 }]), 0), null, 'limits are not shown');
    assert.strictEqual(g.feed(ev([{ type: 'NO_PASSING_SIGN', timestampSec: 2 }, { type: 'GIVE_WAY', timestampSec: 2 }]), 1000), 'give_way', 'the more important one');
    assert.strictEqual(g.feed(ev([{ type: 'GIVE_WAY', timestampSec: 2 }]), 1500), null, 'the same sign in the next event');
    assert.strictEqual(g.feed(ev([{ type: 'DS_PEDESTRIAN_CROSSING', timestampSec: 3 }]), 2000), null, 'less important while one shows');
    assert.strictEqual(g.feed(ev([{ type: 'STOP_SIGN', timestampSec: 3 }]), 2500), 'stop', 'more important replaces it');
    assert.strictEqual(g.feed(ev([{ type: 'GIVE_WAY', timestampSec: 9 }]), 20000), null, 'the same type within 30 s');
    assert.strictEqual(g.feed(ev([{ type: 'GIVE_WAY', timestampSec: 40 }]), 40000), 'give_way', 'after 30 s again');
    assert.strictEqual(Sg.litAt(0, 100), true); assert.strictEqual(Sg.litAt(0, 700), false); assert.strictEqual(Sg.litAt(0, 5000), true);
    assert.strictEqual(Sg.litAt(0, Sg.BLINK_MS + Sg.HOLD_MS), null);
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { now: () => clock.t, timers: false }).build();
    th.showSign('stop');
    const ref = th.refs.signs.stop, l = cr.layers.get(ref);
    assert.ok(l && l.opts.visible === true, 'lit at once');
    clock.t += 600; th.signStep(); assert.strictEqual(cr.layers.get(ref).opts.visible, false, 'blinks off');
    clock.t += 4000; th.signStep(); assert.strictEqual(cr.layers.get(ref).opts.visible, true, 'held on');
    clock.t += 4000; th.signStep(); assert.strictEqual(cr.layers.get(ref).opts.visible, false, 'gone');
    assert.strictEqual(th.sign, null);
    th.showSign('roundabout'); th.showSign('give_way');
    assert.strictEqual(cr.layers.get(th.refs.signs.roundabout).opts.visible, false, 'one at a time');
    assert.strictEqual(cr.layers.get(th.refs.signs.give_way).opts.visible, true);
    const imgs = require('../apps/threeads_cluster/sign_img');
    Sg.TYPES.forEach((t) => assert.ok(imgs[Sg.KEYS[t]] && imgs[Sg.KEYS[t]].w === 100, t));
    // 0.22.16: signs off, the setting gone (the camera reports them too late)
    assert.ok(!require('../apps/threeads_cluster/app.json').settings.some((o) => o.key === 'signs'), 'no setting');
});

test('0.22.1: the last drive without the car picture, engine off only', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { now: () => clock.t, timers: false }).build();
    cr.serviceHost('panel');
    th.setTrip({ km: 18.2, min: 26, cons: 7.4 });
    assert.ok(!th.tripRef, 'not while ready is unknown');
    th.setReady(false);
    const l = cr.layers.get(th.tripRef);
    assert.ok(l && /18 km/.test(l.text) && /26 min/.test(l.text) && l.opts.visible !== false, l && l.text);
    th.setReady(true); assert.strictEqual(cr.layers.get(th.tripRef).opts.visible, false, 'hidden when driving');
    th.setReady(false); th.setTrip({ km: 3.1, min: 7, cons: null });
    assert.ok(/3\.1 km/.test(cr.layers.get(th.tripRef).text) && cr.layers.get(th.tripRef).opts.visible === true);
});

test('0.22.5: the tyre pressure unit apart from the other units', () => {
    const U = require('../apps/threeads_cluster/units');
    assert.strictEqual(U.pressText(2.4, U.of('metric', 'psi')), '35');
    assert.strictEqual(U.pressText(2.4, U.of('metric', 'kpa')), '240');
    assert.strictEqual(U.pressText(2.4, U.of('uk', 'bar')), '2.4');
    assert.strictEqual(U.pressText(2.4, U.of('us', 'auto')), '35');
    assert.strictEqual(U.of('metric', 'psi').speed, 'km/h', 'the rest stays');
    assert.strictEqual(U.of('metric', 'auto'), U.of('metric'));
    const set = require('../apps/threeads_cluster/app.json').settings.filter((o) => o.key === 'pressure')[0];
    assert.ok(set && set.default === 'auto' && set.options.map((o) => o[0]).join() === 'auto,bar,psi,kpa');
});

test('0.22.6: the fuel tank size as a setting', () => {
    assert.ok(Math.abs(L.tankOf({ fluidLevelFuelTank: 26 }, '40') - 65) < 1e-9, '330e');
    assert.ok(Math.abs(L.tankOf({ fluidLevelFuelTank: 26 }) - 32.5) < 1e-9, '80 l by default');
    assert.ok(Math.abs(L.tankOf({ fluidLevelFuelTank: 26 }, 'x') - 32.5) < 1e-9, 'unknown: 80 l');
    const set = require('../apps/threeads_cluster/app.json').settings.filter((o) => o.key === 'tank')[0];
    assert.ok(set && set.default === 'auto' && set.options.slice(1).every((o) => L.tankOf({ fluidLevelFuelTank: Number(o[0]) }, o[0]) === 100));
    // 0.22.7: Automatic by the type code
    assert.strictEqual(L.tankSize('auto', '54EB'), 40); assert.strictEqual(L.tankSize('auto', 'ju81'), 80);
    assert.strictEqual(L.tankSize('auto', 'ZZZZ'), 80); assert.strictEqual(L.tankSize('auto', ''), 80); assert.strictEqual(L.tankSize('59', '54EB'), 59, 'the setting wins');
});

test('0.22.9: the turn card / ETA can be turned off', () => {
    const cr = new FakeCR(), th = new Theme(cr, { now: () => Date.UTC(2026, 11, 7, 12, 32), timers: false }).build();
    cr.serviceHost('panel');
    const m = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Main Street' };
    assert.ok(th.setTurn(m, { travelS: 600, distM: 5000 }), 'on by default');
    th.setCardOff(true); th.setEtaOff(true);   // 0.22.17: the setting's default for the ETA row follows the card
    assert.strictEqual(cr.layers.get(th.refs.turn.arrow).opts.visible, false, 'hidden');
    assert.strictEqual(th.setTurn(m, null), null);
    th.setCardOff(false); th.setEtaOff(false);
    assert.strictEqual(cr.layers.get(th.refs.turn.arrow).opts.visible, true, 'back');
    // 0.31.3: no setting any more: on, off while Android Auto guides (main.js cardSync)
    assert.ok(!require('../apps/threeads_cluster/app.json').settings.some((o) => o.key === 'card' || o.key === 'eta'), 'no Turn card / Arrival setting');
    assert.ok(/theme\.setCardOff\(!!st\.aa\)/.test(require('fs').readFileSync(require.resolve('../apps/threeads_cluster/main.js'), 'utf8')));
});

test('0.22.17: the turn card and the ETA row each on their own', () => {
    const cr = new FakeCR(), th = new Theme(cr, { now: () => Date.UTC(2026, 11, 7, 12, 32), timers: false }).build();
    cr.serviceHost('panel');
    const m = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Main Street' }, d = { travelS: 600, distM: 5000 };
    const vis = (ref) => cr.layers.get(ref).opts.visible;
    th.setTurn(m, d);
    assert.ok(vis(th.refs.turn.arrow) && vis(th.refs.turn.trip), 'both by default');
    th.setEtaOff(true);
    assert.strictEqual(vis(th.refs.turn.arrow), true, 'card stays');
    assert.strictEqual(vis(th.refs.turn.trip), false, 'ETA row hidden');
    th.setEtaOff(false); th.setCardOff(true);
    assert.strictEqual(vis(th.refs.turn.arrow), false, 'card hidden');
    assert.strictEqual(vis(th.refs.turn.trip), true, 'ETA row alone');
    assert.ok(th.setTurn(m, d), 'the ETA row alone still returns the card data (status line)');
    th.setEtaOff(true);
    assert.strictEqual(vis(th.refs.turn.trip), false);
    assert.strictEqual(th.setTurn(m, d), null, 'both off');
    assert.ok(/theme\.setEtaOff\(!!st\.aa\)/.test(require('fs').readFileSync(require.resolve('../apps/threeads_cluster/main.js'), 'utf8')), '0.31.3: off with Android Auto');
});

test('0.22.15: Chinese / Japanese titles: the card and its cover stay, the characters through the font slots', () => {
    const CJK = require('../apps/threeads_cluster/cjk'), G = require('../apps/threeads_cluster/cjk_glyphs');
    const M = require('../apps/threeads_cluster/media');
    assert.deepStrictEqual(CJK.CELL, G.cell, 'cjk.CELL = cjk_glyphs.cell (bake-cjk.py)');
    assert.strictEqual(CJK.SIZE, G.size);
    ['中', '愛', '說', 'の', 'カ', '！'].forEach((ch) => assert.ok(CJK.glyph(ch) && CJK.glyph(ch).a.some((v) => v > 0), 'glyph ' + ch));
    // the song from the user in Thailand: only Chinese characters; before 0.22.15 clean() left '' and the card hid (cover too)
    const T2 = { uiType: 'TWO_LINES' };
    const zh = M.metaOf({ firstLineText: '晴天', secondLineText: '周杰倫' }, T2);
    assert.ok(zh.show && zh.song === '晴天' && zh.artist === '周杰倫', JSON.stringify(zh));
    const ko = M.metaOf({ firstLineText: '사랑해' }, T2);
    assert.ok(ko.show && ko.title === '' && ko.id === '사랑해', 'Korean (not in the font): the card stays, without a title');
    assert.ok(M.metaOf({ firstLineText: 'Привет мир' }, T2).title === 'Привет мир', 'Cyrillic in the font');
    assert.ok(T.clean('Ελλάδα Tiếng Việt') === 'Ελλάδα Tiếng Việt', 'Greek, Vietnamese');

    const cr = new FakeCR(), th = new Theme(cr, { now: () => Date.UTC(2026, 11, 7, 12, 32), timers: false }).build();
    cr.serviceHost('panel');
    th.setMedia(Object.assign({}, zh));
    const r = th.refs.media, small = th.fontRefs.small, asset = cr.layers.get(cr.layers.get(small).opts.asset);
    const txt = cr.layers.get(r.title[0]).text, cps = Array.from(txt).map((c) => c.codePointAt(0));
    assert.ok(cps.length === 2 && cps.every((c) => c >= CJK.BASE && c < CJK.BASE + 128), 'slot code points: ' + cps);
    const g = cr.layers.get(small).glyphs[String(cps[0])];
    let ink = 0;
    for (let y = 0; y < g[3]; y++) for (let x = 0; x < g[2]; x++) ink += asset.pixels[(g[1] + y) * asset.opts.w + g[0] + x];
    assert.ok(ink > 0, 'the cell has the glyph');
    th.setCover({ width: 4, height: 4, data: Buffer.alloc(64, 200) });
    assert.ok(cr.layers.get(r.card).opts.visible && cr.layers.get(r.cover).opts.visible, 'card and cover visible');
    // many tracks: slots reused, never more than 128, the characters on screen stay theirs
    const hz = Array.from(G.codes).filter((c) => c >= '一');
    for (let i = 0; i < 40; i++) th.setMedia({ show: true, song: hz.slice(i * 7, i * 7 + 7).join(''), artist: hz.slice(i * 7 + 300, i * 7 + 303).join(''), title: 'x' + i });
    const shown = Array.from(cr.layers.get(r.title[0]).text).concat(Array.from(cr.layers.get(r.artist).text));
    assert.ok(shown.length >= 10 && shown.every((c) => th.cjk.ch[c.codePointAt(0) - CJK.BASE] !== null), 'every char shown has its slot');
    const want = hz.slice(39 * 7, 39 * 7 + 7).join('');
    assert.strictEqual(Array.from(cr.layers.get(r.title[0]).text).map((c) => th.cjk.ch[c.codePointAt(0) - CJK.BASE]).join(''), want);
    assert.ok(th.fonts.small.width('晴天', 25) > th.fonts.small.width('ab', 25), 'width counts CJK full width');
});

test('0.22.16: the pictures fit cluster-render\'s pixel memory with the media card, its backgrounds and the BC card', () => {
    // the user's car (0.22.15): ~6.4 MB with music playing, the BC card's background refused. Keep well under that.
    const cr = new FakeCR(), th = new Theme(cr, { art: realArt, now: () => Date.UTC(2026, 11, 12, 10, 0) }).build();
    th.setMedia({ show: true, title: 'Drive', song: 'Drive', artist: 'Incubus', radio: false });
    th.setCover({ width: 256, height: 256, data: Buffer.alloc(256 * 256 * 4, 128) });
    th.setBc(1); th.setBc(2);
    let px = 0;
    cr.layers.forEach((l) => {
        if (l.kind !== 'image' && l.kind !== 'asset') return;
        px += (l.opts.iw || l.opts.w) * (l.opts.ih || l.opts.h) * (l.opts.format === 'r8' ? 1 : 4);
    });
    assert.ok(th.refs.bc.card, 'the BC card exists');
    assert.ok(px < 4 * 1024 * 1024, 'pixel memory ' + px);
});

test('0.23.4: the BC card refused (pixel memory full): sent again, not texts over the map until a restart', () => {
    const cr = new FakeCR(), th = new Theme(cr, { art: realArt, now: () => Date.UTC(2026, 11, 25, 10, 0) }).build();
    th.setBc(1);
    const first = th.refs.bc.card;
    assert.ok(first, 'the card is made at the first press');
    cr.emit('refused', 'pixels', first, 'the service\'s pixel memory is full');
    assert.ok(th.bcCardBad && th.bcRetryT, 'a retry is due');
    clearTimeout(th.bcRetryT); th.bcRetryT = null;
    th.setBc(2); th.setBc(3); th.setBc(1);
    const again = th.refs.bc.card;
    assert.ok(again && again !== first, 'a new card image at the next press');
    assert.ok(!cr.layers.has(first), 'the refused one dropped');
    assert.ok(!th.bcCardBad, 'no longer marked');
    cr.emit('refused', 'pixels', 99999, 'other');
    assert.ok(!th.bcCardBad, 'another layer refused: not the card');
    th.stop();
});

test('0.22.17: average consumption in km/l or mpg (a 330e in Thailand), the "Consumption unit" setting', () => {
    const U = require('../apps/threeads_cluster/units');
    const v = (n, u) => ({ consumptionAverage1BC1: n, statusUnitOfMeasurementConsumptionBC: u });
    assert.strictEqual(L.bcUnitOf(v(1, 'VERBRAUCH_IN_KM_S_L')), 'kml');
    assert.strictEqual(L.bcUnitOf(v(1, 'VERBRAUCH_IN_L_S_100KM')), 'l100');
    assert.strictEqual(L.bcUnitOf(v(1, 'VERBRAUCH_IN_MPG_US')), 'mpgus');
    assert.strictEqual(L.bcUnitOf(v(1, 'VERBRAUCH_IN_MPG_UK')), 'mpguk');
    assert.strictEqual(L.bcUnitOf({ consumptionAverage1BC1: 1 }), null);
    assert.ok(Math.abs(L.bcAvgOf(v(304, 'VERBRAUCH_IN_KM_S_L')) - 3.29) < 0.01, '30.4 km/l = 3.29 l/100');
    assert.ok(Math.abs(L.bcAvgOf(v(400, 'VERBRAUCH_IN_MPG_UK')) - 7.06) < 0.01, '40 mpg UK');
    assert.ok(Math.abs(L.bcAvgOf(v(300, 'VERBRAUCH_IN_MPG_US')) - 7.84) < 0.01, '30 mpg US');
    assert.strictEqual(L.bcAvgOf(v(4093, 'VERBRAUCH_IN_KM_S_L')), null, '4093 = no data');
    // the display unit
    const k = U.of('metric', 'auto', 'kml');
    assert.strictEqual(k.cons, 'km/l'); assert.strictEqual(k.consLabel, 'km/l average');
    assert.ok(Math.abs(U.cons(3.29, k) - 30.4) < 0.1);
    assert.deepStrictEqual(U.inst({ n: 5, u: 'l/100' }, k), { n: 20, u: 'km/l' });
    assert.deepStrictEqual(U.inst({ n: 0.8, u: 'l/h' }, k), { n: 0.8, u: 'l/h' });
    assert.strictEqual(U.inst({ n: 0, u: 'l/100' }, k), null);
    assert.strictEqual(U.of('metric', 'auto', 'auto'), U.UNITS.metric, 'auto = as the units');
    assert.strictEqual(U.of('uk', 'auto', 'l100').cons, 'l');
    assert.strictEqual(U.of('uk', 'auto', 'l100').gal, null);
    assert.strictEqual(U.of('metric', 'auto', 'mpg').gal, U.UNITS.uk.gal);
    assert.strictEqual(U.of('us', 'auto', 'mpg'), U.UNITS.us);
    assert.strictEqual(L.bottomParts(611, null, 30.4, null, { dist: 'km', cons: 'km/l' }).post, '30 km/l');
    const f = realArt.turnFonts().small, K = L.B8.info, row = L.bottomText(999, 7900, 99.9, 100, { dist: 'km', cons: 'km/l' });
    assert.ok(K.right - f.width(row, K.em) >= 1450, 'the longest km/l bottom row stays right of x 1450: ' + (K.right - f.width(row, K.em)));
    const cs = require('../apps/threeads_cluster/app.json').settings.filter((x) => x.key === 'cons')[0];
    assert.strictEqual(cs.default, 'auto');
    assert.deepStrictEqual(cs.options.map((o) => o[0]), ['auto', 'l100', 'kml', 'mpg']);
    // the theme with km/l: the label and the bottom row
    const th = new Theme(new FakeCR(), { units: 'metric', cons: 'kml', timers: false }).build();
    assert.strictEqual(th.u.cons, 'km/l');
});

test('0.23.0 side camera window: the signal, 1.5 s after, hazards never; hides the cards; stops before the M stripes', () => {
    const SC = require('../apps/threeads_cluster/side');
    assert.strictEqual(SC.turnOf({ activeFunctionIndicateDirection: 'DAUERBLINKEN_RECHTS' }), 'right');
    assert.strictEqual(SC.turnOf({ activeFunctionIndicateDirection: 9 }), 'left');
    assert.strictEqual(SC.turnOf({ activeFunctionIndicateDirection: 'WARNBLINKEN_MANUELL' }), 'both');
    assert.strictEqual(SC.turnOf({ activeFunctionIndicateDirection: 'AUS' }), null);
    const sd = new SC.Side();
    assert.strictEqual(sd.view(0), null);
    sd.input('right', 0); assert.strictEqual(sd.view(100), 'right');
    sd.input(null, 1000); assert.strictEqual(sd.view(1000 + SC.HOLD_MS - 1), 'right', 'stays HOLD_MS');
    assert.strictEqual(sd.view(1000 + SC.HOLD_MS), null);
    sd.input('left', 5000); sd.input('right', 5100); assert.strictEqual(sd.view(5200), 'right', 'switches side at once');
    sd.input('both', 5300); assert.strictEqual(sd.view(5300), null, 'hazards close it at once');

    const cr = new FakeCR(), th = new Theme(cr, { now: () => 0 }).build();
    // 0.23.2: no picture until the first signal (its pixel memory: the turn card's background was refused)
    assert.ok(!th.refs.side && ![...cr.layers.values()].some((l) => l.opts && l.opts.x === L.B8.side.x && l.opts.h === 720), 'not built at start');
    th.setSide(null);
    assert.ok(!th.refs.side, 'not built by a closed state');
    th.setSide('left'); th.setSide(null);
    const r = th.refs.side, vis = (ref) => cr.layers.get(ref).opts.visible !== false;
    assert.ok(r && !vis(r.bg), 'built on the first signal, hidden after');
    const v = L.B8, o = cr.layers.get(r.bg).opts, px = cr.layers.get(r.bg).pixels;
    [0, 360, 719].forEach((y) => {
        const yi = Math.floor(y * o.ih / o.h), stripes = L.slantX(v, y) - 3 * v.slant.band / Math.cos(v.slant.deg * Math.PI / 180);
        let last = -1;
        for (let x = 0; x < o.iw; x++) if (px[(yi * o.iw + x) * 4 + 3] > 0) last = x;
        const right = o.x + (last + 1) * o.w / o.iw;
        assert.ok(right <= stripes + 1 && right >= stripes - 6, 'y ' + y + ': window to ' + right + ', stripes from ' + Math.round(stripes));
    });
    assert.ok(!overlap({ x: o.x, y: 0, w: L.slantX(v, 660) - v.side.gap - o.x, h: 720 }, v.free), 'the free BMW zone');
    // 0.23.1: the left edge fades in: transparent at the start, rising, opaque after `fade`
    const a = (x) => px[(360 * o.ih / o.h * o.iw + Math.floor((x - o.x) * o.iw / o.w)) * 4 + 3];
    assert.ok(a(o.x) < 10 && a(o.x + v.side.fade / 2) > 60 && a(o.x + v.side.fade / 2) < 200 && a(o.x + v.side.fade + 4) === 255,
        'fade ' + a(o.x) + ' / ' + a(o.x + v.side.fade / 2) + ' / ' + a(o.x + v.side.fade + 4));
    th.setTyres([2.4, 2.4, 2.5, 2.1], [2.5, 2.5, 2.7, 2.7]);
    th.setBc(2);
    assert.strictEqual(th.bcState.mode, 2);
    th.setSide('right');
    assert.ok(vis(r.bg) && th.bcState.mode === 0, 'open: the card hidden');
    th.setBc(1);
    assert.strictEqual(th.bcState.mode, 0, 'BC pressed while open: still hidden');
    th.setSide(null);
    assert.ok(!vis(r.bg) && th.bcState.mode === 1, 'closed: the chosen card back');
});

test('0.23.2: a hybrid\'s battery on the bottom row in the consumption\'s place; the side window built only when wanted', () => {
    const un = { dist: 'km', cons: 'km/l' };
    const p = L.bottomParts(368, 0, 30, 95, un, 62.4);
    assert.strictEqual(p.mid, '368 km');
    assert.ok(/E 62%$/.test(p.post) && !/km\/l/.test(p.post), 'battery in place of the consumption: ' + p.post);
    assert.ok(/km\/l/.test(L.bottomParts(368, 0, 30, 95, un, null).post), 'no battery: the consumption');
    assert.ok(/E 100%$/.test(L.bottomParts(368, 0, 30, 95, un, 140).post), 'clamped');
    const cr = new FakeCR(), th = new Theme(cr, { art: realArt, now: () => 0 }).build();
    th.setRange(368); th.setTank(95); th.setCons(5.1); th.setSoc(62);
    assert.ok(/E 62%/.test(th.bot.text), th.bot.text);
    th.setSoc(null);
    assert.ok(!/E \d/.test(th.bot.text), th.bot.text);
    // the pixel memory with the side window off: as before 0.23.0
    let px = 0;
    cr.layers.forEach((l) => { if (l.kind === 'image' || l.kind === 'asset') px += (l.opts.iw || l.opts.w) * (l.opts.ih || l.opts.h) * (l.opts.format === 'r8' ? 1 : 4); });
    assert.ok(!th.refs.side, 'no side window picture');
});

test('0.23.3: the road data\'s shape is logged, never its text (is a road number apart from the street?)', () => {
    assert.strictEqual(nav.shapeOf('Strada Leordeni'), '<15>');
    assert.strictEqual(nav.shapeOf('13'), 'NUM2');
    assert.strictEqual(nav.shapeOf('DN1'), 'NUM3');
    assert.strictEqual(nav.shapeOf('13 Strada Leordeni'), 'NUM+18');
    const reply = { viewContent: [{ eventsInView: [{ intersection: { direction: 'LEFT', formattedDistance: { distance: '280', unit: 'METER' },
        description: { elements: [{ text: '13' }, { text: 'Strada Leordeni' }] }, roadlinks: { nil: 'NO_VALUE' } } }] }] };
    const sh = nav.roadShape(reply);
    assert.strictEqual(sh, 'intersection description={elements:[2: {text:NUM2}, {text:<15>}]} roadlinks={nil:<8>}');
    assert.ok(!/Leordeni|13\b/.test(sh.replace('NUM2', '')), 'no text in it');
    // in the log, once per shape, as a warning with who guides
    const lines = [];
    const log = { info() {}, warn: (m) => lines.push(m) };
    const d = nav.start({ signals: { watch: () => Promise.resolve({ shutdown() {} }) } }, log, {});
    d.tap('events', 'reply', reply, Date.now()); d.tap('events', 'reply', reply, Date.now());
    d.stop();
    assert.strictEqual(lines.length, 1, lines.join(' | '));
    assert.ok(/^road data shape 1\/30 \(/.test(lines[0]) && !/Leordeni/.test(lines[0]), lines[0]);
});

test('0.24.0: the two circles layout: under 64 layers, the right circle by the BC button, the free zone kept', () => {
    const { CirclesTheme } = require('../apps/threeads_cluster/circles');
    let t = Date.UTC(2026, 11, 26, 10, 0);
    const cr = new FakeCR(), th = new CirclesTheme(cr, { art: realArt, now: () => t, timers: false }).build();
    // 0.24.1: cluster-render takes at most 64 layers from an app (0.24.0 made 119: no texts in the car)
    const layers = () => Array.from(cr.layers.values()).filter((l) => l.kind !== 'asset' && l.kind !== 'font').length;
    assert.ok(layers() <= 54, layers() + ' layers');
    const h = cr.hosts.get('map');
    assert.deepStrictEqual([h.opts.x, h.opts.y, h.opts.w, h.opts.h], [0, 0, 1920, 720], 'the map over the whole panel');
    assert.deepStrictEqual([h.opts.src_x, h.opts.src_y, h.opts.src_w, h.opts.src_h], [0, 36, 1088, 408], 'the stream\'s whole width');
    // the car (row ~355 of the stream, ~3/4 of its height) between the circles, above the bottom
    const carY = (355 - h.opts.src_y) * 720 / h.opts.src_h;
    assert.ok(carY > 540 && carY < 590, String(carY));
    const cut = cr.cutouts.get('panel 2');
    assert.ok(cut.x <= 1190 && cut.y <= 660 && cut.x + cut.w >= 1450 && cut.y + cut.h >= 720, 'the free BMW zone inside the frame');
    const vis = (ref) => cr.layers.get(ref).opts.visible !== false;
    const shown = () => th.slots.filter(vis).map((r) => cr.layers.get(r).text);
    th.setValues(87, 2300); th.setRange(512); th.setTank(62); th.setCons(6.8);
    th.setDrive({ km: 34.2, min: 42 });
    // no route, nothing playing: the on-board computer
    assert.strictEqual(th.view, 'comp');
    assert.ok(vis(th.refs.cons) && !vis(th.refs.nav.arrow));
    assert.ok(shown().indexOf('34 km') >= 0 && shown().indexOf('0:42') >= 0, shown().join(' | '));
    assert.strictEqual(cr.layers.get(th.refs.fuel.txt).text, '512 km');
    // a route: the turn in the circle, Theme's card at the top hidden
    const turn = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Main Street' }, dest = { travelS: 1860, distM: 19000 };
    th.setTurn(turn, dest);
    assert.strictEqual(th.view, 'nav');
    assert.ok(vis(th.refs.nav.arrow) && vis(th.refs.nav.dist) && !vis(th.refs.turn.arrow), 'in the circle, not at the top');
    assert.ok(shown().indexOf('19 km  \u00b7  31 min  \u00b7  12:31') >= 0, shown().join(' | '));
    // music: its cover behind the turn, the song under it
    th.setMedia({ show: true, title: 'A - B', song: 'B', artist: 'A', radio: false });
    const W = 32, d = Buffer.alloc(W * W * 4, 200);
    th.setCover({ width: W, height: W, data: d });
    assert.ok(vis(th.refs.cover) && vis(th.refs.nav.sep) && shown().indexOf('B') >= 0 && shown().indexOf('A') >= 0, shown().join(' | '));
    // BC: pressure (the turn goes to the small card at the top), the computer, the music, back to automatic
    th.setTyres([2.4, 2.4, 1.9, 2.5], [2.4, 2.4, 2.4, 2.4]);
    th.setBc(1);
    assert.strictEqual(th.view, 'press');
    assert.ok(vis(th.refs.turn.arrow) && !vis(th.refs.cover) && vis(th.refs.carOutline), 'the card at the top, no cover behind the pressure');
    assert.ok(shown().indexOf('Check the tyres') >= 0, shown().join(' | '));
    th.setBc(2); assert.strictEqual(th.view, 'comp');
    th.setBc(3); assert.strictEqual(th.view, 'music');
    assert.ok(vis(th.refs.turn.arrow), 'music full: the turn at the top');
    th.setBc(0); assert.strictEqual(th.view, 'nav');
    // the rpm ring: lit dots up to the rpm (sent as their squares), red from 4400
    const R = th.K.ring, lit = th.ring.segs.filter((x) => x.col === R.on0.map((v) => Math.round(v * 100)).join() || (x.col !== R.off.map((v) => Math.round(v * 100)).join() && x.col !== R.offRed.map((v) => Math.round(v * 100)).join())).length;
    assert.strictEqual(lit, Math.round(2300 / 5000 * R.n));
    t += 2000; th.setValues(87, 4900);
    assert.ok(th.ring.segs[Math.round(4900 / 5000 * R.n) - 1].col === R.onRed.map((v) => Math.round(v * 100)).join());
    // the range: red under 50 km, the same layer
    th.setRange(42);
    assert.deepStrictEqual(cr.layers.get(th.refs.fuel.txt).opts.color, [0.93, 0.18, 0.15, 1]);
    th.setReady(false);
    th.stop();
    // 0.24.4: the settings "Map zoom" and "Map position" (two circles)
    const hostOf = (o) => { const c2 = new FakeCR(), t2 = new CirclesTheme(c2, Object.assign({ art: realArt, timers: false }, o)).build(); const r = c2.hosts.get('map').opts; t2.stop(); return r; };
    let o = hostOf({ mapZoom: '250', mapPos: 'highest' });
    assert.deepStrictEqual([o.x, o.w, o.src_x, o.src_y, o.src_w, o.src_h], [0, 1920, 160, 192, 768, 288]);
    o = hostOf({ mapZoom: '150' });
    assert.deepStrictEqual([o.x, o.w, o.src_y, o.src_h], [144, 1632, 0, 480]);
    o = hostOf({ mapZoom: '200', mapPos: 'lowest' });
    assert.deepStrictEqual([o.src_y, o.src_h], [0, 360]);
});

test('0.24.5: the map\'s real size from the service\'s hello: the crop again for it', () => {
    const { CirclesTheme } = require('../apps/threeads_cluster/circles');
    assert.deepStrictEqual(L.mapSize('map:1088x480,panel:1920x720,hud:800x480'), { w: 1088, h: 480 });
    assert.deepStrictEqual(L.mapSize('panel:1920x720,map:1280x720'), { w: 1280, h: 720 });
    assert.strictEqual(L.mapSize('panel:1920x720'), null);
    assert.strictEqual(L.mapSize(undefined), null);
    const lines = [], log = { info: (m) => lines.push(m), warn: () => {}, error: () => {} };
    // the circles at the whole width: of a 1280 x 720 map the whole width, 480 of its rows (the panel is wider)
    let cr = new FakeCR(), th = new CirclesTheme(cr, { art: realArt, timers: false, log: log }).build();
    cr.targets = 'map:1280x720,panel:1920x720';
    cr.emit('ready');
    let o = cr.hosts.get('map').opts;
    assert.deepStrictEqual([o.src_x, o.src_y, o.src_w, o.src_h], [0, 120, 1280, 480]);
    assert.ok(lines.some((m) => /^map: 1280x720, crop /.test(m)), lines.join(' | '));
    // the same hello again: nothing sent
    const before = cr.msgs ? cr.msgs.length : 0;
    cr.emit('ready');
    if (cr.msgs) assert.strictEqual(cr.msgs.length, before);
    th.stop();
    // a zoom keeps its look on a bigger map (2x of 1088 x 480 = the same part of a 2176 x 960 map)
    cr = new FakeCR(); th = new CirclesTheme(cr, { art: realArt, timers: false, mapZoom: '200', mapPos: 'mid' }).build();
    const a = cr.hosts.get('map').opts;
    cr.targets = 'map:2176x960'; cr.emit('ready');
    const b = cr.hosts.get('map').opts;
    assert.deepStrictEqual([b.src_w, b.src_h], [a.src_w * 2, a.src_h * 2]);
    th.stop();
    // B8 too
    cr = new FakeCR(); th = new Theme(cr, { art: realArt, timers: false }).build();
    cr.targets = 'map:1280x720'; cr.emit('ready');
    o = cr.hosts.get('map').opts;
    assert.ok(o.src_w === 1280 && o.src_h <= 720 && o.src_y + o.src_h <= 720, JSON.stringify(o));
    th.stop();
});

test('0.25.0: circles: the rpm arc, the oil line, Map brightness and Darken (test)', () => {
    const { CirclesTheme } = require('../apps/threeads_cluster/circles');
    let cr = new FakeCR(), th = new CirclesTheme(cr, { art: realArt, timers: false, mapBright: '60' }).build();
    th.setTemps(5, 92);
    const oil = cr.layers.get(th.refs.oilLine);
    assert.ok(oil.opts.visible !== false && oil.uniforms.u_color[1] > 0.8, 'green at 92 C');
    th.setTemps(5, 50);
    assert.ok(oil.uniforms.u_color[2] > 0.9, 'blue when cold');
    assert.strictEqual(th.refs.sub, undefined);
    th.stop();
    cr = new FakeCR(); th = new CirclesTheme(cr, { art: realArt, timers: false, mapBright: 'sub' }).build();
    const sub = cr.layers.get(th.refs.sub);
    assert.strictEqual(sub.opts.blend, 'subtract');
    assert.strictEqual(sub.opts.visible, false, 'hidden until the hello says render_state');
    cr.renderState = true; cr.emit('ready');
    assert.strictEqual(sub.opts.visible, true);
    th.stop();
});

test('0.25.0: the two circles fit cluster-render\'s pixel memory and layer limit (music, cover, BC)', () => {
    const { CirclesTheme } = require('../apps/threeads_cluster/circles');
    const cr = new FakeCR(), th = new CirclesTheme(cr, { art: realArt, timers: false, mapBright: 'sub' }).build();
    th.setMedia({ show: true, title: 'Drive', song: 'Drive', artist: 'Incubus', radio: false });
    th.setCover({ width: 512, height: 512, data: Buffer.alloc(512 * 512 * 4, 128) });
    th.setBc(1); th.setBc(2);
    let px = 0, layers = 0;
    cr.layers.forEach((l) => {
        if (l.kind === 'image' || l.kind === 'asset') px += (l.opts.iw || l.opts.w) * (l.opts.ih || l.opts.h) * (l.opts.format === 'r8' ? 1 : 4);
        if (l.kind !== 'asset' && l.kind !== 'font') layers++;
    });
    assert.ok(px < 2.5 * 1024 * 1024, 'pixel memory ' + px);   // 1.58 MiB on 26.12.2026
    assert.ok(layers <= 56, 'layers ' + layers);                // of 64 per client
    th.stop();
});

test('0.26.0: Map style BMW: the host carries cluster-render\'s look_*; Original sends none', () => {
    const { CirclesTheme } = require('../apps/threeads_cluster/circles');
    let cr = new FakeCR(), th = new CirclesTheme(cr, { art: realArt, timers: false, mapStyle: 'bmw' }).build();
    let o = cr.hosts.get('map').opts;
    assert.deepStrictEqual([o.look_sat, o.look_gain, o.look_lift, o.look_keep, o.look_r, o.look_g, o.look_b, o.look_vivid], [12, 42, 5, 72, 85, 95, 120, 40]);
    assert.ok(o.src_w > 0 && o.w === 1920, 'the crop and the rect as before');
    th.stop();
    cr = new FakeCR(); th = new Theme(cr, { art: realArt, timers: false, mapStyle: 'original' }).build();
    o = cr.hosts.get('map').opts;
    assert.ok(!('look_sat' in o) && !('look_keep' in o), 'Original: no look fields');
    th.stop();
    const real = new (require('../apps/threeads_cluster/cluster_render_client').ClusterRender)({ path: '/nonexistent' });
    const m = real._hostMsg ? real._hostMsg({ op: 'host', into: 'panel' }, Object.assign({ target: 'map', x: 0, y: 0, w: 10, h: 10 }, L.MAP_LOOKS.bmw)) : null;
    if (m) assert.strictEqual(m.look_keep, 72, 'the client sends look_*');
});

test('0.26.2: Darken light / medium / strong: the subtract layer takes 40 / 60 / 85, "sub" 110', () => {
    const { CirclesTheme } = require('../apps/threeads_cluster/circles');
    [['sub40', 40], ['sub60', 60], ['sub85', 85], ['sub', 110]].forEach(([v, k]) => {
        const cr = new FakeCR(), th = new CirclesTheme(cr, { art: realArt, timers: false, mapBright: v }).build();
        assert.strictEqual(th.subAmount, k, v);
        assert.ok(th.refs.sub, v + ': the layer');
        th.stop();
    });
    const cr = new FakeCR(), th = new CirclesTheme(cr, { art: realArt, timers: false, mapBright: '80' }).build();
    assert.ok(!th.refs.sub && th.subAmount === 0, '80 %: no subtract layer');
    th.stop();
});

test('0.26.4: Map style Custom: the Custom map settings in the host, clamped; defaults when unset', () => {
    const { CirclesTheme } = require('../apps/threeads_cluster/circles');
    let cr = new FakeCR(), th = new CirclesTheme(cr, { art: realArt, timers: false, mapStyle: 'custom',
        look: { lookSat: 50, lookGain: 100, lookLift: 30, lookR: 100, lookG: 100, lookB: 100, lookKeep: 0, lookVivid: 0 } }).build();
    let o = cr.hosts.get('map').opts;
    assert.deepStrictEqual([o.look_sat, o.look_gain, o.look_lift, o.look_keep, o.look_r, o.look_g, o.look_b, o.look_vivid], [50, 100, 20, 0, 100, 100, 100, 0]);
    th.stop();
    cr = new FakeCR(); th = new CirclesTheme(cr, { art: realArt, timers: false, mapStyle: 'custom' }).build();
    o = cr.hosts.get('map').opts;
    assert.deepStrictEqual([o.look_sat, o.look_gain, o.look_vivid], [30, 60, 40]);
    th.stop();
    // 0.31.3: the Custom map settings are gone (the theme's code for them stays); a stored 'custom' is the original
    const app = require('../apps/threeads_cluster/app.json');
    assert.ok(!app.settings.some((x) => /^look/.test(x.key)), 'no Custom map settings');
    assert.ok(!app.settings.find((x) => x.key === 'mapStyle').options.some((o) => o[0] === 'custom'), 'no Custom map style');
});

test('0.26.5: Map style keeps Google\'s turn card and arrival bar (look_free*), off with the setting; Original sends none', () => {
    const { CirclesTheme } = require('../apps/threeads_cluster/circles');
    let cr = new FakeCR(), th = new Theme(cr, { art: realArt, timers: false, mapStyle: 'bmw', lookFree: 'on' }).build();
    let o = cr.hosts.get('map').opts;
    assert.deepStrictEqual([o.look_free1_x, o.look_free1_y, o.look_free1_w, o.look_free1_h, o.look_free2_y], [330, 130, 340, 210, 780]);
    th.stop();
    cr = new FakeCR(); th = new CirclesTheme(cr, { art: realArt, timers: false, mapStyle: 'bmw' }).build();
    o = cr.hosts.get('map').opts;
    assert.ok(o.look_sat === 12 && !('look_free1_w' in o), '0.26.6: by default the look without the free parts');
    th.stop();
    cr = new FakeCR(); th = new Theme(cr, { art: realArt, timers: false, mapStyle: 'original' }).build();
    assert.ok(!('look_free1_w' in cr.hosts.get('map').opts), 'Original: none');
    th.stop();
    const real = new (require('../apps/threeads_cluster/cluster_render_client').ClusterRender)({ path: '/nonexistent' });
    const m = real._hostMsg({ op: 'host', into: 'panel' }, Object.assign({ target: 'map', x: 0, y: 0, w: 10, h: 10 }, L.withFree(L.MAP_LOOKS.bmw)));
    assert.strictEqual(m.look_free2_h, 135, 'the client sends look_free*');
});

test('0.27.0: the round card (default): one disc with the turn on top and the song below, hidden under the BC cards', () => {
    const J = require('../apps/threeads_cluster/jpeg');
    let t = 0;
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => t }).build(), RD = L.B8.round;
    const lay = (ref) => cr.layers.get(ref), vis = (ref) => !!lay(ref).opts.visible;
    const tr = th.refs.turn;
    assert.ok(tr.disc && !vis(tr.disc), 'the disc, hidden at startup');
    assert.strictEqual(lay(tr.disc).opts.x, RD.cx - RD.d / 2); assert.strictEqual(lay(tr.disc).opts.w, RD.d);
    assert.ok(lay(tr.disc).opts.iw < RD.d, 'drawn smaller, stretched');
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei' }, { travelS: 1560, distM: 18200 });
    assert.ok(vis(tr.disc) && vis(tr.arrow) && vis(tr.texts.dist));
    assert.strictEqual(lay(tr.texts.dist).opts.align, 'center');
    assert.strictEqual(lay(tr.texts.dist).opts.x + lay(tr.texts.dist).opts.w / 2, RD.cx, 'the distance centred on the disc');
    assert.strictEqual(lay(tr.arrow).opts.x + lay(tr.arrow).opts.w / 2, RD.cx, 'the arrow centred');
    assert.ok(!th.refs.shade, 'no shade');
    th.setMedia({ show: true, title: 'Keane - Somewhere Only We Know', song: 'Somewhere Only We Know', artist: 'Keane', radio: false });
    const r = th.refs.media;
    assert.ok(!r.card && !r.cover && r.bg && r.phBg, '0.27.1: no square card, no cover in the disc; the background on the right stays');
    assert.ok(vis(r.title[0]) && vis(r.artist));
    assert.ok(lay(r.title[0]).opts.y > lay(tr.texts.road).opts.y + 20, 'under the turn');
    th.setCover(J.decode(Buffer.from(TINY_JPG, 'base64')));
    assert.ok(vis(r.bg) && lay(r.bg).pixels, 'the blurred cover on the black panel');
    assert.deepStrictEqual(RD.disc.slice(0, 3), [0, 0, 0], 'the disc plain black'); assert.ok(RD.disc[3] >= 200 && RD.disc[3] < 255, 'a little transparent');
    th.setTurn(null, null);
    assert.ok(vis(tr.disc), 'the song alone keeps the disc');
    const ty = lay(r.title[0]).opts.y, tb = lay(r.time).opts.y + lay(r.time).opts.h;
    assert.ok(Math.abs((ty + tb) / 2 - RD.cy) <= 2, '0.27.2: the song alone centred on the disc: ' + ty + '-' + tb);
    th.setMedia({ show: false, title: '' });
    th.setTurn({ kind: 'roundabout', exit: 2, side: 'left', dist: '14', unit: 'km', road: 'Centura Bucuresti Nord si Sud' }, null);
    assert.ok(vis(tr.road2), '0.27.2: the turn alone: the street on two lines');
    assert.strictEqual(lay(tr.texts.road).text + ' ' + lay(tr.road2).text, 'Exit 2 - Centura Bucuresti Nord si Sud');
    const at = lay(tr.arrow).opts.y, rb = lay(tr.road2).opts.y + lay(tr.road2).opts.h;
    assert.ok(Math.abs((at + rb) / 2 - RD.cy) <= 3, 'centred on the disc: ' + at + '-' + rb);
    th.setMedia({ show: true, title: 'Keane - Somewhere Only We Know', song: 'Somewhere Only We Know', artist: 'Keane', radio: false });
    assert.ok(!vis(tr.road2), 'with the song: one line');
    th.setTurn(null, null);
    th.setTurn({ kind: 'turn', dir: 'LEFT', dist: '150', unit: 'm', road: 'Main Street' }, null);
    th.setBc(1);
    assert.ok(!vis(tr.disc) && !vis(tr.arrow) && !vis(r.title[0]), 'under the pressure card: nothing of the round card');
    assert.strictEqual(lay(th.refs.bc.card).opts.w, RD.d, '0.27.2: the pressure card round too'); assert.strictEqual(lay(th.refs.bc.card).opts.x, RD.cx - RD.d / 2);
    th.setBc(3);
    assert.ok(vis(tr.disc) && vis(tr.arrow) && !vis(r.title[0]), 'step 3 (nothing): the turn only');
    th.setBc(0);
    assert.ok(vis(tr.disc) && vis(tr.arrow) && vis(r.title[0]));
    th.setMedia({ show: false, title: '' }); th.setTurn(null, null);
    assert.ok(!vis(tr.disc), 'nothing: no disc');
    const cl = new Theme(new FakeCR(), { now: () => 0 }).build();
    assert.ok(!cl.refs.turn.disc, 'classic: no disc');
    const st = require('../apps/threeads_cluster/app.json').settings.filter((x) => x.key === 'cardStyle')[0];
    assert.strictEqual(st.default, 'card'); assert.deepStrictEqual(st.options.map((o) => o[0]), ['card', 'none']);   // 0.42.0: the full map's card or nothing
    assert.deepStrictEqual(st.aliases, { round: 'card', classic: 'card' }, 'a saved round / classic becomes the card');
    assert.ok(st.hidden && !st.when, '0.49.2: hidden (one Part: the circle with CarPlay, Android Auto\'s own card)');
    const pc = new RoundTheme(new FakeCR(), { now: () => 0, timers: false, cardStyle: 'card' }).build();
    assert.ok(pc.noCard && !pc.g && pc.partCard && pc.C.codes && pc.C.next, 'Part + card: B8 None with G\'s turn card');
    pc.setAaGuiding(false); assert.ok(!pc.cardOff, 'shown with CarPlay'); pc.stop();
    // 0.49.2: Part's map by the phone: CarPlay the circle's (b8pc2), Android Auto b8wl (its own card whole)
    const pa = new RoundTheme(new FakeCR(), { now: () => 0, timers: false, cardStyle: 'card', gPhone: 'aa' }).build();
    assert.strictEqual(pa.v.map.layout.name, 'b8wl');
    assert.ok(pa.setGPhone('carplay') && pa.v.map.layout.name === 'b8pc3', 'CarPlay seen: the circle\'s map'); pa.stop();
    const all = require('../apps/threeads_cluster/app.json').settings, shown = all.filter((x) => !x.hidden).map((x) => x.key);
    assert.deepStrictEqual(shown, ['mapType', 'cardDay', 'speedLimit', 'units', 'cons', 'lang', 'telemetry'], '0.39.0: 8 settings shown; 0.49.2: 7 (one Part, no "Card")');
    assert.ok(/cardStyleOf\(\)/.test(require('fs').readFileSync(require.resolve('../apps/threeads_cluster/main.js'), 'utf8')), 'main.js passes it');
});

test('0.28.0: the sharp map: B8 asks Maps on cluster for its map layout at the map size, the crop kept for the usual map', () => {
    const ls = L.mapLayouts();
    assert.deepStrictEqual(ls.map((l) => l.name), ['b8', 'b8wl', 'b8wm', 'b8wc', 'fulll', 'full', 'fullc', 'gfull6', 'gcp5', 'b8pc3']);
    ls.forEach((l) => {
        assert.ok(/^[a-z0-9][a-z0-9_-]{0,31}$/.test(l.name));
        assert.ok(l.w >= 64 && l.w <= 1920 && l.w % 4 === 0, 'w: 64-1920, a multiple of 4');
        assert.ok(l.h >= 32 && l.h <= 720 && l.h % 2 === 0, 'h: an even 32-720');
        const sf = l.safe;
        assert.ok(sf.w >= 8 && sf.h >= 16 && sf.x >= 0 && sf.y >= 0 && sf.x + sf.w <= l.w && sf.y + sf.h <= l.h, 'safe inside');
        if (/^b8w/.test(l.name)) assert.ok(sf.x + sf.w <= L.slantX(L.B8, 720), 'b8w: left of the stripes');
        else if (l.name === 'b8') assert.ok(sf.x + sf.w <= L.slantX(L.B8, 720) - 100, 'safe left of the M stripes and the round card');
        else if (/^gfull/.test(l.name)) assert.ok(sf.y + sf.h <= 720, 'G: inside the panel (no band left of the tower since 0.34.2)');
        else if (l.name === 'b8pc3') assert.ok(sf.x + sf.w <= L.GC.part.cx - L.GC.part.d / 2 && sf.w < 760 && Math.abs(sf.x + sf.w / 2 - (40 + L.GC.part.cx - L.GC.part.d / 2) / 2) <= 4, '0.49.2 Part: narrow (centred by CarPlay), its middle midway between the map\'s edge and the circle');
        else assert.ok(sf.x + sf.w <= L.ONE.circles.L.cx - L.ONE.circles.L.r - 40, 'safe left of the circle');
    });
    assert.strictEqual(ls[0].w, L.B8.map.w); assert.strictEqual(ls[0].h, L.B8.map.h);
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0 }).build();
    const o = cr.hosts.get('map').opts;
    assert.strictEqual(o.layout, 'threeads_cluster/b8');
    assert.ok(o.src_w > 0 && o.src_h > 0, 'the crop stays (the usual map when the phone has not the layout)');
    const off = new FakeCR(); new RoundTheme(off, { now: () => 0, sharpMap: 'off' }).build();
    assert.strictEqual(off.hosts.get('map').opts.layout, undefined, 'setting off: no layout');
    const { CirclesTheme } = require('../apps/threeads_cluster/circles');
    const cc = new FakeCR(); new CirclesTheme(cc, { now: () => 0, timers: false }).build();
    assert.strictEqual(cc.hosts.get('map').opts.layout, undefined, 'the circles layout: none');
    th.stop();
    const real = new (require('../apps/threeads_cluster/cluster_render_client').ClusterRender)({ path: '/nonexistent' });
    assert.strictEqual(real._hostMsg({ op: 'host', into: 'panel' }, o).layout, 'threeads_cluster/b8', 'the client sends it');
    const st = require('../apps/threeads_cluster/app.json').settings.filter((x) => x.key === 'sharpMap')[0];
    assert.strictEqual(st.default, 'on');
    const mj = require('fs').readFileSync(require.resolve('../apps/threeads_cluster/main.js'), 'utf8');
    assert.ok(/MapLayouts\.register\(L\.APP_ID, L\.mapLayouts\(\)/.test(mj) && /sharpMap: settings\.get\('sharpMap'\)/.test(mj), 'main.js registers and passes the setting');
    assert.strictEqual(require('../apps/threeads_cluster/app.json').id, L.APP_ID);
});

test('0.29.0: full map, one circle: the sharp map 1920 x 720 (layout full), the speed, range, trip and song in the circle', () => {
    const { OneTheme } = require('../apps/threeads_cluster/one');
    const cr = new FakeCR(); let t = 0;
    const th = new OneTheme(cr, { now: () => t, timers: false }).build();
    const o = cr.hosts.get('map').opts;
    assert.strictEqual(o.layout, 'threeads_cluster/full');
    assert.deepStrictEqual([o.x, o.y, o.w, o.h], [0, 0, 1920, 720]);
    th.setValues(87, 2300); th.setRange(512); th.setTank(60);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei' }, { travelS: 1860, distM: 19000 });
    th.setMedia({ show: true, song: 'Song', artist: 'Artist', title: 'Artist - Song' });
    const texts = th.slots.map((r) => cr.layers.get(r)).filter((l) => l.opts.visible !== false && l.text).map((l) => l.text);
    assert.ok(texts.some((x) => /31 min/.test(x) && /19 km/.test(x)), 'the trip: ' + texts);
    assert.ok(texts.indexOf('Song') >= 0 && texts.indexOf('Artist') >= 0, 'the song: ' + texts);
    const c = L.ONE.circles.L;
    th.slots.forEach((r) => { const l = cr.layers.get(r); if (l.opts.visible === false) return;
        assert.ok(l.opts.x >= c.cx - c.r && l.opts.x + l.opts.w <= c.cx + c.r, 'inside the circle'); });
    // the sharp map: the phone's card, ours hidden; without it, ours at the top left
    const shown = (c0) => [...c0.layers.values()].filter((l) => l.kind === 'text' && l.opts.visible !== false && l.text).map((l) => l.text);
    assert.ok(shown(cr).indexOf('300 m') < 0, 'no turn card of ours over the sharp map');
    const cr2 = new FakeCR();
    const th2 = new OneTheme(cr2, { now: () => 0, timers: false, sharpMap: 'off' }).build();
    assert.strictEqual(cr2.hosts.get('map').opts.layout, undefined);
    th2.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei' }, null);
    assert.ok(shown(cr2).some((x) => /300/.test(x)), 'our card without the sharp map: ' + shown(cr2));
    th.stop(); th2.stop();
    const mj = require('fs').readFileSync(require.resolve('../apps/threeads_cluster/main.js'), 'utf8');
    // 0.31.3: B8 only: no setting "Layout", main.js always builds Theme (one.js stays, unused)
    assert.ok(/const Cls = Theme;/.test(mj));
    assert.ok(!require('../apps/threeads_cluster/app.json').settings.some((x) => x.key === 'layout'));
});

test('0.29.0: B8 card "None": no card or arrival row of ours, the map layout b8w (safe further right), the song card and the cover on the right', () => {
    const cr = new FakeCR();
    const th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'none' }).build();
    assert.strictEqual(cr.hosts.get('map').opts.layout, 'threeads_cluster/b8wl');
    assert.ok(L.B8_WIDE.layout.safe.x + L.B8_WIDE.layout.safe.w > L.B8.map.layout.safe.x + L.B8.map.layout.safe.w && L.B8_WIDE.layout.safe.x + L.B8_WIDE.layout.safe.w <= L.slantX(L.B8, 720));
    th.setCardOff(false); th.setEtaOff(false);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei' }, { travelS: 1860, distM: 19000 });
    const shown = [...cr.layers.values()].filter((l) => l.kind === 'text' && l.opts.visible !== false && l.text).map((l) => l.text);
    assert.ok(!shown.some((x) => /300|35 min|31 min/.test(x)), 'nothing of ours: ' + shown);
    assert.strictEqual(th.round, null);
    // 0.30.1: CarPlay draws no card on the cluster: without Android Auto guiding ours shows, with it again not
    th.setAaGuiding(false);
    const txt = () => [...cr.layers.values()].filter((l) => l.kind === 'text' && l.opts.visible !== false && l.text).map((l) => l.text);
    assert.ok(!txt().some((x) => /300/.test(x)), '0.42.0: nothing with CarPlay either: ' + txt());
    th.setCardOff(true);
    assert.ok(!txt().some((x) => /300/.test(x)), 'the setting "Turn card: off" still wins');
    th.setCardOff(false); th.setAaGuiding(true);
    assert.ok(!txt().some((x) => /300/.test(x)), 'Android Auto guiding: the phone\'s card again: ' + txt());
    th.setMedia({ show: true, song: 'Song', artist: 'Artist', title: 'Artist - Song' }); th.setBc(1);
    // 0.30.0 (Figma 255:2 / 255:41): the BC card again, under the map; the song under the speed, right-aligned
    const vis = (l) => l.kind === 'text' && l.opts.visible !== false && l.text;
    const shown2 = [...cr.layers.values()].filter(vis);
    const song = shown2.filter((l) => l.text === 'Song');
    assert.strictEqual(song.length, 1, 'the song once, under the speed: ' + shown2.map((l) => l.text));
    assert.strictEqual(song[0].opts.align, 'right');
    assert.strictEqual(song[0].opts.x + song[0].opts.w, L.NONE.song.right);
    assert.ok(shown2.some((l) => l.text === 'PRESSURE'), 'the BC card: ' + shown2.map((l) => l.text));
    const p = shown2.filter((l) => l.text === 'PRESSURE')[0];
    assert.ok(p.opts.x >= L.slantX(L.B8, p.opts.y), 'the BC texts right of the map edge');
    assert.ok(!shown2.some((l) => /, \d{2}\.\d{2}\.\d{4}/.test(l.text)), 'the date makes room for the song');
    th.stop();
    const off = new FakeCR(); new RoundTheme(off, { now: () => 0, timers: false, cardStyle: 'none', noneBare: false, sharpMap: 'off' }).build();
    assert.strictEqual(off.hosts.get('map').opts.layout, undefined, 'without the sharp map our card stays (classic)');
});

test('0.29.3: setting "Phone card position": the safe area (and so the layout) per position, default left for B8 None, middle for the full map', () => {
    const { OneTheme } = require('../apps/threeads_cluster/one');
    const lay = (Cls, o) => { const cr = new FakeCR(); new Cls(cr, Object.assign({ now: () => 0, timers: false }, o)).build(); return cr.hosts.get('map').opts.layout; };
    assert.strictEqual(lay(RoundTheme, { cardStyle: 'none' }), 'threeads_cluster/b8wl');
    assert.strictEqual(lay(RoundTheme, { cardStyle: 'none', cardPos: 'middle' }), 'threeads_cluster/b8wm');
    assert.strictEqual(lay(RoundTheme, { cardStyle: 'none', cardPos: 'right' }), 'threeads_cluster/b8wl', 'the removed right: the default');
    assert.strictEqual(lay(RoundTheme, { cardStyle: 'none', cardPos: 'whole' }), 'threeads_cluster/b8wc');
    assert.strictEqual(lay(OneTheme, {}), 'threeads_cluster/full');
    assert.strictEqual(lay(OneTheme, { cardPos: 'left' }), 'threeads_cluster/fulll');
    assert.strictEqual(lay(OneTheme, { cardPos: 'right' }), 'threeads_cluster/full');
    assert.strictEqual(lay(OneTheme, { cardPos: 'whole' }), 'threeads_cluster/fullc');
    assert.strictEqual(lay(RoundTheme, { cardPos: 'right' }), 'threeads_cluster/b8', 'the round card keeps b8');
    const names = L.mapLayouts().map((l) => l.name);
    ['b8wl', 'b8wm', 'b8wc', 'fulll', 'full', 'fullc'].forEach((n) => assert.ok(names.indexOf(n) >= 0, n + ' registered'));
    // 0.31.3: no setting "Phone card position": always auto
    assert.ok(!require('../apps/threeads_cluster/app.json').settings.some((x) => x.key === 'cardPos'));
    assert.ok(!/settings\.get\('cardPos'\)/.test(require('fs').readFileSync(require.resolve('../apps/threeads_cluster/main.js'), 'utf8')));
});

test('0.30.4: B8 "None" with CarPlay, a route, the song and both BC cards stays under 64 layers (70 in 0.30.3: refused in the car)', () => {
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'none', noneBare: false }).build();
    th.setAaGuiding(false);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei', then: { kind: 'turn', dir: 'LEFT', gap: 120 } });
    th.setMedia({ show: true, title: 'Drive', song: 'Drive', artist: 'Incubus', radio: false });
    th.setCover({ width: 512, height: 512, data: Buffer.alloc(512 * 512 * 4, 128) });
    th.setBc(1); th.setBc(2); th.setVolume(12);
    const layers = Array.from(cr.layers.values()).filter((l) => l.kind !== 'asset' && l.kind !== 'font').length;
    assert.ok(layers <= 60, 'layers ' + layers);
    th.stop();
});

test('0.30.7: the centred CarPlay card keeps the arrival time right of "Arrive at" when the time changes (0.30.6 in the car: over it)', () => {
    let now = Date.UTC(2026, 11, 28, 11, 0);
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => now, timers: false, cardStyle: 'none', noneBare: false }).build();
    th.setAaGuiding(false);
    const turn = { kind: 'turn', dir: 'LEFT', dist: '10', unit: 'm', road: 'Exit the parking lot' };
    const check = (what) => {
        const r = th.refs.turn, L = cr.layers.get(r.etaLabel).opts, T = cr.layers.get(r.etaTime).opts;
        const lw = th.fonts.small.width(L.text || th.tr('Arrive at '), th.C.eta.label.em);
        assert.ok(T.x >= L.x + lw - 1, what + ': time x ' + T.x + ' < label x ' + L.x + ' + ' + Math.round(lw));
    };
    th.setTurn(turn, { travelS: 660, distM: 7400 }); check('first');
    now += 61000; th.setTurn(turn, { travelS: 600, distM: 7300 }); check('a minute later');
    now += 3600000; th.setTurn(turn, { travelS: 600, distM: 7300 }); check('an hour later');
    th.stop();
});

test('0.31.0: the new turn arrows draw every kind (pixels, never empty but NONE) and the card grows with a two-line street', () => {
    const TI = require('../apps/threeads_cluster/turn_icons'), { Canvas } = require('../apps/threeads_cluster/art');
    const lit = (a) => { const d = TI.draw(Canvas, a, 96); let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) k++; return k; };
    [[1, 0, 0], [1, -45, 0], [1, 90, 0], [1, -135, 0], [1, 25, 0], [3, 0, -1], [3, 0, 1], [2, 90, 1], [2, 999, 1], [2, -90, -1], [4, 0, 0], [5, 0, 0]]
        .forEach((e) => assert.ok(lit({ mode: e[0], angle: e[1], side: e[2] }) > 150, 'arrow ' + e.join(',')));
    assert.strictEqual(lit({ mode: 0, angle: 0, side: 0 }), 0);
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => Date.UTC(2026, 11, 28, 11, 0), timers: false, cardStyle: 'none', noneBare: false }).build();
    th.setAaGuiding(false);
    const etaY = () => cr.layers.get(th.refs.turn.etaLabel).opts.y;
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura' }, { travelS: 2100, distM: 30000 });
    const y1 = etaY();
    assert.ok(cr.layers.get(th.refs.turn.bg).opts.visible && !(th.refs.turn.bg2 && cr.layers.get(th.refs.turn.bg2).opts.visible), 'one line: the short card (0.36.6: the tall one not made yet)');
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Avram Iancu Centura Bucuresti' }, { travelS: 2100, distM: 30000 });
    assert.strictEqual(etaY(), y1 + th.C.bg.two, 'two lines: the arrival block lower');
    assert.ok(!cr.layers.get(th.refs.turn.bg).opts.visible && cr.layers.get(th.refs.turn.bg2).opts.visible, 'two lines: the tall card');
    th.stop();
});

test('0.31.2: the camera speed limit: shown with a limit, hidden at its end and under an open BC card, B8 None + CarPlay under 61 layers', () => {
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'none', noneBare: false }).build();
    th.setAaGuiding(false);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei' });
    th.setMedia({ show: true, title: 'Drive', song: 'Drive', artist: 'Incubus', radio: false });
    const vis = () => cr.layers.get(th.refs.limit).opts.visible;
    th.setLimit(130); assert.ok(vis(), 'a limit: shown');
    th.setBc(1); assert.ok(!vis(), 'the BC card open: hidden');
    th.setBc(0); assert.ok(vis(), 'the BC card closed: back');
    th.setLimit(0); assert.ok(!vis(), 'the end of the limit: hidden');
    // 0.35.8: a new sign no longer blinks; 0.48.0: over it, its red face flashes (the sign itself stays on); on to 10 s
    th.setLimit(90); const t0 = th.limitT0, redVis = () => cr.layers.get(th.refs.limitRed).opts.visible;
    th.limitStep(t0 + 700); assert.ok(vis() && !redVis(), 'a new sign: on, no flash');
    th.setValues(85, 1500); th.limitStep(t0 + 700); assert.ok(vis() && !redVis(), 'under the limit: no flash');
    th.setValues(97, 1500);
    th.limitStep(t0 + 200); assert.ok(vis() && redVis(), 'over the limit: red');
    th.limitStep(t0 + 300); assert.ok(vis() && !redVis(), 'flash off, the sign on');
    th.limitStep(t0 + 5500); assert.ok(vis() && !redVis(), 'after 5 s: on');
    th.setValues(97, 1500); th.limitStep(t0 + 4700); assert.ok(vis(), 'still over: no new blink');
    th.limitStep(t0 + 10000); assert.ok(!vis(), 'after 10 s: gone');
    th.limitStep(t0 + 12000); assert.ok(!vis(), 'stays gone');
    const sign = (ts, n, type) => ({ trafficSign: [{ type: type || 'SPEED_LIMIT', value: n, timestampSec: ts, timestamp: ts * 1000 }] });
    const a1 = L.limitSeen(sign(100, 50)), a2 = L.limitSeen(sign(100, 50)), a3 = L.limitSeen(sign(130, 50));
    assert.ok(a1.n === 50 && a1.id === a2.id, 'the same sign repeated: the same id');
    assert.ok(a3.id !== a1.id, 'a new sign of the same value: a new id');
    assert.strictEqual(L.limitOf(sign(100, 50)), 50, 'limitOf unchanged');
    th.setBc(2); th.setVolume(12); th.setLimit(50);
    const layers = Array.from(cr.layers.values()).filter((l) => l.kind !== 'asset' && l.kind !== 'font').length;
    assert.ok(layers <= 61, 'layers ' + layers);
    th.stop();
});

test('0.32.0: the speed limit from the map + camera is steady: it stays until the next value (0.35.8: no blink when new)', () => {
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'none', noneBare: false }).build();
    const vis = () => cr.layers.get(th.refs.limit).opts.visible;
    th.setLimit(50, true); const t0 = th.limitT0;
    th.limitStep(t0 + 700); assert.ok(vis(), 'on at once, no blink');
    th.limitStep(t0 + 6000); assert.ok(vis(), 'on');
    th.limitStep(t0 + 60000); assert.ok(vis(), 'still on after a minute');
    th.setLimit(0, true); assert.ok(!vis(), 'no limit: hidden');
    th.setLimit(90); th.limitStep(th.limitT0 + 10000); assert.ok(!vis(), 'not steady (camera only): gone after 10 s');
    th.stop();
});

test('0.31.3: Thai street and song names in Inter (theme in English): the Thai letters come from Noto (0.26.6-0.31.2 dropped them)', () => {
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'none', noneBare: false, lang: 'en' }).build();
    th.setAaGuiding(false);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: '\u0e16\u0e19\u0e19\u0e2a\u0e38\u0e02\u0e38\u0e21\u0e27\u0e34\u0e17' });
    const road = cr.layers.get(th.refs.turn.texts.road).text || '';
    assert.ok(/[\u0e00-\u0e7f]/.test(road), 'the street kept its Thai letters: "' + road + '"');
    // the text layer's atlas has the Thai glyphs (without them cluster-render draws nothing for those letters)
    assert.ok((' ' + th.fonts.small.glyphs).indexOf(' ' + 0x0e16 + ':') >= 0, 'the small font has U+0E16');
    th.stop();
});

test('0.35.9: the cover fills G\'s square: its own black bars cut, then cropped centred (no black margins)', () => {
    const M = require('../apps/threeads_cluster/media'), J = require('../apps/threeads_cluster/jpeg');
    const W = 100, H = 60, d = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4, ins = y >= 10 && y < 50; d[k] = ins ? 200 : 0; d[k + 1] = ins ? 120 : 0; d[k + 2] = ins ? 60 : 0; d[k + 3] = 255; }
    const t = M.trimBlack({ width: W, height: H, data: d });
    assert.ok(t.width === 100 && t.height === 40, 'the bars cut: ' + t.width + 'x' + t.height);
    const px = M.coverPixels(t, 132, 132, 10, J.scaleCrop, null);
    [[20, 2], [66, 66], [20, 129], [110, 120]].forEach((p) => assert.ok(px[(p[1] * 132 + p[0]) * 4] > 150, 'not black at ' + p));
    const dark = { width: 10, height: 10, data: Buffer.alloc(400) };
    assert.strictEqual(M.trimBlack(dark), dark, 'an all-dark picture stays as it is');
});

test('0.35.5: G with the right strip (gSide, the user\'s Figma 326:60): centred rows, labels, oil and fuel coloured, under 64 layers', () => {
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'g', gSide: true }).build();
    const S = th.refs.info.side;
    assert.ok(S && S.oil && S.tank && S.range && S.rpm && S.cons && S.ext, 'the rows');
    th.setRange(611); th.setTank(52); th.setCons(7.4, null); th.setTemps(4, 52);
    const shown = (R) => R.v.map((x) => { const l = cr.layers.get(x); return l.opts.visible ? l.text : ''; });
    assert.deepStrictEqual(shown(S.oil), ['', '52°', ''], 'cold oil: blue');
    assert.deepStrictEqual(shown(S.tank), ['52%', '', ''], 'fuel 52 %: white');
    assert.deepStrictEqual(shown(S.range), ['611', '', ''], 'the range without its unit');
    th.setTank(8); th.setTemps(4, 140);
    assert.deepStrictEqual(shown(S.tank), ['8%', '', ''], '0.35.7: fuel in the range\'s colour (611 km: white)');
    th.setRange(40); assert.deepStrictEqual(shown(S.tank), ['', '', '8%'], 'the range red: the fuel too');
    assert.ok(th.refs.bc && !Object.keys(th.refs.bc.t[2]).length, '0.36.0: only the tyre card in G');
    // 0.35.11: a hybrid's battery in the consumption's row: "100%" (the label "E" in the strip's picture)
    th.setSoc(100); assert.deepStrictEqual(shown(S.cons), ['100%'], 'the battery without "E "'); assert.strictEqual(th.gStripBatt, 'batt', 'the strip redrawn with "E"');
    th.setSoc(null); assert.strictEqual(th.gStripBatt, '', 'back to "avg"');
    // 0.44.0: BC step 2 in G: the instant consumption in the row, "inst" under it; back to the average
    th.setInstCons({ n: 12.4, u: 'l/100' }); th.setConsInst(true);
    assert.deepStrictEqual(shown(S.cons), ['12.4 l'], 'instant'); assert.strictEqual(th.gStripBatt, 'inst');
    th.setInstCons({ n: 1.3, u: 'l/h' }); assert.deepStrictEqual(shown(S.cons), ['1.3 l/h'], 'standing: l/h');
    th.setConsInst(false); assert.deepStrictEqual(shown(S.cons), ['7.4 l'], 'the average again'); assert.strictEqual(th.gStripBatt, '');
    assert.deepStrictEqual(shown(S.oil), ['', '', '140°'], 'hot oil: red');
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, { travelS: 600, distM: 5000 });
    th.setMedia({ show: true, title: 'Drive', song: 'Drive', artist: 'Incubus', radio: false });
    th.setCover({ width: 64, height: 64, data: Buffer.alloc(64 * 64 * 4, 128) });
    th.setBc(1); th.setVolume(12); th.setLimit(90);
    const layers = Array.from(cr.layers.values()).filter((l) => l.kind !== 'asset' && l.kind !== 'font').length;
    assert.ok(layers <= 61, 'layers ' + layers + ' (0.36.0: with the tyre card, 14; 0.37.0: the road badge and the next-turn row, 3)');
});

test('0.36.0: G\'s tyre card at a BC press (Figma 334:60): left, pressures and temperatures, the dots by state, the song and the limit kept', () => {
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'g' }).build();
    const r = th.refs.bc, vis = (ref) => !!ref && cr.layers.get(ref).opts.visible !== false;
    assert.ok(r && !r.card, 'built, its picture not sent yet');
    th.setMedia({ show: true, title: 'Drive', song: 'Drive', artist: 'Incubus', radio: false });
    th.setTyres([2.4, 2.4, 2.6, 2.1], [2.4, 2.4, 2.6, 2.6], [27, 27, 28, null]);
    th.setLimit(90);
    th.setBc(1);
    assert.ok(r.card && vis(r.card), 'the card on the first press');
    const C = cr.layers.get(r.card).opts;
    assert.ok(C.x < 200 && C.y + C.h <= L.G.song.cover.y, 'left, above the song: ' + C.x + ',' + C.y);
    const txt = (k) => cr.layers.get(r.t[1][k]).text;
    assert.deepStrictEqual(['fl', 'fr', 'rl', 'rr'].map(txt), ['2.4', '2.4', '2.6', '2.1']);
    assert.deepStrictEqual(['flTemp', 'frTemp', 'rlTemp', 'rrTemp'].map(txt), ['27 °C', '27 °C', '28 °C', ''], 'temperatures without the setting');
    assert.ok(vis(r.t[1].fl) && vis(r.dots[0]), 'the contents shown');
    assert.ok(th.limitOn !== false, 'the limit not hidden by the card');
    th.setBc(0);
    assert.ok(!vis(r.card) && !vis(r.t[1].fl) && !vis(r.dots[3]), 'hidden again');
    const layers = Array.from(cr.layers.values()).filter((l) => l.kind !== 'asset' && l.kind !== 'font').length;
    assert.ok(layers <= 61, 'layers ' + layers);
    th.stop();
});

test('0.38.0: G\'s day card (setting "Turn card colours"): white, black texts and signs, the arrival on the black strip', () => {
    const night = new RoundTheme(new FakeCR(), { now: () => 0, timers: false, cardStyle: 'g' }).build();
    const day = new RoundTheme(new FakeCR(), { now: () => 0, timers: false, cardStyle: 'g', cardDay: 'day' }).build();
    assert.deepStrictEqual(night.C.bg.colors.top.slice(0, 3), [5, 7, 12], 'night: black as before');
    assert.ok(!night.C.day && !night.C.arrow.color, 'night: white signs');
    assert.deepStrictEqual(day.C.bg.colors.top.slice(0, 3), [255, 255, 255], 'day: white');
    assert.deepStrictEqual(day.C.bg.colors.eta.slice(0, 3), [17, 150, 110], '0.39.2: the arrival strip Google green');
    assert.deepStrictEqual([day.C.texts.dist.color, day.C.texts.road.color], [[0, 0, 0, 1], [0, 0, 0, 1]]);
    assert.deepStrictEqual(day.C.arrow.color, [0, 0, 0, 255], 'the signs black (0.39.2: not green)');
    assert.deepStrictEqual(day.C.eta.sub.color, [1, 1, 1, 1], 'the km and the arrival time white on it');
    assert.deepStrictEqual(night.C.bg.colors.eta.slice(0, 3), [5, 7, 12], 'night: the strip black');
    night.stop(); day.stop();
});

test('0.39.4: G with no distance: "toward" on one line, the street on the next, both centred in the turn part', () => {
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'g', art: realArt }).build();
    th.setAaGuiding(false);
    const r = th.refs.turn, O = (ref) => cr.layers.get(ref).opts, C = th.C;
    th.setTurn({ kind: 'turn', dir: 'STRAIGHT_ON', dist: '', unit: 'm', road: 'toward Strada Mecanizarii' }, { travelS: 2940, distM: 57000 });
    assert.strictEqual(cr.layers.get(r.texts.road).text, 'toward');
    assert.strictEqual(cr.layers.get(r.road2).text, 'Strada Mecanizarii');
    const top = O(r.texts.road).y - th.v.turn.y, bottom = O(r.road2).y - th.v.turn.y + O(r.road2).h, part = C.bg.top + C.bg.two;
    assert.ok(Math.abs(top - (part - bottom)) <= 1, 'centred: ' + top + ' above, ' + (part - bottom) + ' below');
    th.setTurn({ kind: 'turn', dir: 'STRAIGHT_ON', dist: '300', unit: 'm', road: 'toward Strada Mecanizarii' }, { travelS: 2940, distM: 57000 });
    assert.strictEqual(cr.layers.get(r.texts.road).text, 'toward Strada Mecanizarii', 'with a distance: one line as before');
    assert.strictEqual(O(r.texts.road).y, th.v.turn.y + C.texts.road.y, 'in its place');
    th.stop();
});

test('0.48.0: over the limit the sign flashes red twice a second for 5 s, the card stays black; under the limit it stops', () => {
    let T = 0;
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => T, timers: false, cardStyle: 'g' }).build();
    assert.ok(!th.refs.g.towerRed, 'no red card any more');
    th.setLimit(50);
    const red = th.refs.limitRed, sign = th.refs.limit, vis = (ref) => cr.layers.get(ref).opts.visible !== false;
    th.setValues(45, 1500); th.limitStep(200); assert.ok(vis(sign) && !vis(red), 'under the limit: the sign as always');
    T = 1000; th.setValues(60, 1500);
    th.limitStep(1100); assert.ok(vis(sign) && vis(red), 'over: red');
    th.limitStep(1300); assert.ok(vis(sign) && !vis(red), 'back to white a quarter second later');
    th.limitStep(1550); assert.ok(vis(red), 'red again');
    th.limitStep(5700); assert.ok(vis(red), 'still flashing near 5 s');
    th.limitStep(6100); assert.ok(vis(sign) && !vis(red), 'after 5 s: as always, though still over');
    T = 7000; th.setValues(45, 1500); T = 8000; th.setValues(70, 1500); th.limitStep(8100); assert.ok(vis(red), 'a new crossing: it flashes again');
    T = 9000; th.setValues(48, 1500); assert.ok(vis(sign) && !vis(red), 'under the limit in the middle of it: stops at once');
    th.limitStep(9100); assert.ok(!vis(red), 'and stays stopped');
    th.setLimit(0); assert.ok(!vis(sign) && !vis(red), 'no limit: hidden');
    th.stop();
});

test('0.43.0 / 0.43.1: the range at arrival in G\'s arrival row: "· 581" after the time, white / yellow under 100 / red under 50', () => {
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'g', art: realArt }).build();
    th.setAaGuiding(false);
    const r = th.refs.turn, vis = () => cr.layers.get(r.arrival).opts.visible !== false;
    const turn = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei' };
    th.setTurn(turn, { travelS: 600, distM: 30000 }); assert.ok(!vis(), 'no range yet: hidden');
    th.setRange(611); th.setTurn(turn, { travelS: 600, distM: 30000 });
    assert.ok(vis() && th.turnShown.arrival.indexOf('581|ok') === 0, '611 - 30 = 581, white: ' + th.turnShown.arrival);
    th.setRange(110); th.setTurn(turn, { travelS: 600, distM: 30000 }); assert.ok(th.turnShown.arrival.indexOf('80|low') === 0, 'under 100: yellow');
    th.setRange(60); th.setTurn(turn, { travelS: 600, distM: 30000 }); assert.ok(th.turnShown.arrival.indexOf('30|out') === 0, 'under 50: red');
    th.setRange(12); th.setTurn(turn, { travelS: 600, distM: 30000 }); assert.ok(th.turnShown.arrival.indexOf('-18|out') === 0, 'not enough: -18');
    const O = cr.layers.get(r.arrival).opts, C = th.C;
    assert.ok(O.x > cr.layers.get(r.etaSub).opts.x, '0.43.1: an item of the row, after the arrival time');
    // 0.43.2: the photo's row ("46 min · 29 km · 23:49") with a next turn: still shown (it was 12 px short)
    th.setRange(324);
    th.setTurn({ kind: 'turn', dir: 'STRAIGHT_ON', dist: '0', unit: 'm', road: 'toward Strada Mecanizarii', next: { kind: 'turn', dir: 'RIGHT', road: 'Str. Plopilor' } }, { travelS: 2760, distM: 29000 });
    assert.ok(vis() && th.turnShown.arrival.indexOf('295|ok') === 0, 'the photo\'s case: ' + th.turnShown.arrival);
    th.setTurn({ kind: 'turn', dir: 'STRAIGHT_ON', dist: '0', unit: 'm', road: 'x' }, { travelS: 3540, distM: 217000 });
    assert.ok(vis(), 'a long row (59 min · 217 km): shown, ' + th.turnShown.arrival);
    th.setTurn(turn, null); assert.ok(!vis(), 'no destination: hidden');
    th.stop();
});

test('0.37.1: the km left never under the way to the turn (destination info 0 with a minute left: "300 m Home", "0 m")', () => {
    const km = (m, d) => T.cardView(m, d, 0).km;
    assert.strictEqual(km({ kind: 'destination', dist: '300', unit: 'm', road: 'Home', dtd: 0 }, { travelS: 60, distM: 0 }), '300 m');
    assert.strictEqual(km({ kind: 'turn', dir: 'RIGHT', dist: '1.2', unit: 'km', road: 'x' }, { travelS: 480, distM: 800 }), '1.2 km');
    assert.strictEqual(km({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'x' }, { travelS: 480, distM: 2900 }), '2.9 km', 'a sound one kept');
});

test('0.37.0: road numbers (L.roadCode): the code, its colour, the words before and after; none in a plain street', () => {
    const c = L.roadCode('toward DJ401 Bulevardul 1 Mai');
    assert.deepStrictEqual([c.code, c.kind, c.before, c.after], ['DJ401', 'DJ', 'toward', 'Bulevardul 1 Mai']);
    assert.deepStrictEqual(c.color.slice(0, 3), [0, 87, 184], 'DJ blue');
    assert.deepStrictEqual(L.roadCode('A1 spre Pitesti').color.slice(0, 3), [0, 132, 61], 'A green');
    assert.deepStrictEqual(L.roadCode('DN 1 Soseaua').code, 'DN1', 'DN with a space');
    assert.deepStrictEqual(L.roadCode('DN7 Gaesti').color.slice(0, 3), [200, 16, 46], 'DN red');
    assert.strictEqual(L.roadCode('Ieșirea 12 · DN7 Găești').before, 'Ieșirea 12', 'the dot before it dropped');
    ['Calea Victoriei', 'Strada A 2', 'Iesirea 2 - Soseaua Berceni', 'Exit 3', ''].forEach((s) => assert.strictEqual(L.roadCode(s), null, s));
});

test('0.37.0: G\'s turn card: the road badge in the street, the next turn on its own row, one background picture', () => {
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'g', art: realArt }).build();
    th.setAaGuiding(false);
    const r = th.refs.turn, vis = (ref) => !!ref && cr.layers.get(ref).opts.visible !== false, O = (ref) => cr.layers.get(ref).opts;
    th.setTurn({ kind: 'turn', dir: 'STRAIGHT_ON', dist: '800', unit: 'm', road: 'toward DJ401 Bulevardul 1 Mai',
        next: { kind: 'turn', dir: 'RIGHT', road: 'DJ401 Bulevardul 1 Mai', gap: 0 } }, { travelS: 480, distM: 2900 });
    assert.strictEqual(cr.layers.get(r.texts.road).text, 'toward', 'the words before the code on the first line');
    assert.strictEqual(cr.layers.get(r.road2).text, 'Bulevardul 1 Mai', 'the rest on the second');
    assert.ok(vis(r.code) && O(r.code).x > O(r.texts.road).x, 'the badge after "toward"');
    assert.ok(vis(r.next) && vis(r.nextRoad) && cr.layers.get(r.nextRoad).text === 'Bulevardul 1 Mai', 'the next turn, its street without the code (in its badge)');
    const bgH = r.bgH;
    assert.ok(vis(r.bg) && O(r.bg).h === bgH && !r.bg2 && !r.bgL, 'one picture for every shape');
    const eta2 = O(r.etaLabel).y;
    th.setTurn({ kind: 'turn', dir: 'LEFT', dist: '150', unit: 'm', road: 'Strada Toporasi' }, { travelS: 60, distM: 200 });
    assert.ok(!vis(r.code) && !vis(r.next) && !vis(r.nextRoad), 'no code, no next turn: none of them');
    assert.strictEqual(cr.layers.get(r.texts.road).text, 'Strada Toporasi');
    assert.strictEqual(O(r.texts.road).x, th.v.turn.x + th.C.texts.road.x, 'the street back in its place');
    assert.strictEqual(O(r.etaLabel).y, eta2 - th.C.bg.two - th.C.bg.lanes, 'the arrival up by the second line and the row');
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '2.5', unit: 'km', road: 'A1 spre Pitesti' }, { travelS: 60, distM: 200 });
    assert.ok(vis(r.code) && O(r.code).x === th.v.turn.x + th.C.texts.road.x, 'nothing before the code: the badge first');
    assert.ok(O(r.texts.road).x > O(r.code).x, 'the street after it');
    th.stop();
});

test('0.33.0: layout G (2027 test): the full map, no M edge, the band / fade / tower, the turn module, under 61 layers', () => {
    // 0.35.5: the strip is G's default (its own test); this one keeps the band of 0.33-0.35.4 (gSide false)
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'g', gSide: false }).build();
    assert.ok(th.g && th.noCard, 'G is built on card None');
    assert.strictEqual(cr.hosts.get('map') ? cr.hosts.get('map').opts.w : 1920, 1920, 'the map on the whole panel');
    ['fade', 'band', 'tower'].forEach((k) => assert.ok(th.refs.g[k] && cr.layers.get(th.refs.g[k]).opts.visible, k));
    th.setAaGuiding(false);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Centura Bucuresti' }, { travelS: 600, distM: 5000 });
    const bg = cr.layers.get(th.refs.turn.bg).opts;
    assert.ok(bg.visible && bg.x === L.G.tower.x && bg.y === 195 && bg.w === 455, '0.36.6: the turn card from the tower\'s left edge, the same height; 0.43.2: 455 wide');
    assert.deepStrictEqual(th.C.bg.colors.top.slice(0, 3), [5, 7, 12], '0.36.6: black like the tower');
    assert.ok(th.C.texts.dist.w === 225 + 108 && th.C.texts.road.w === 225 + 108, 'the texts wider by as much');
    assert.ok(th.C.eta.row && !th.C.etaCenter, 'the arrival on one row, left-aligned');
    const thM = new RoundTheme(new FakeCR(), { now: () => 0, timers: false, cardStyle: 'g', gCard: 'module' }).build();
    // 0.33.2: one inner margin: the sign's column, the fine line and the arrival start 22 px in
    const C = thM.C;
    // 0.33.6: CarPlay's own layout (the car ~125 px left), named from the phone kind seen; Android Auto keeps gfull2
    assert.strictEqual(L.gMap('carplay').layout.name, 'gcp5');
    assert.strictEqual(L.gMap('aa').layout.name, 'gfull6');
    const hosts0 = cr.msgs ? cr.msgs.length : 0;
    assert.ok(th.setGPhone('carplay') && th.v.map.layout.name === 'gcp5' && !th.setGPhone('carplay'), 'setGPhone: once per change');
    assert.ok(th.setGPhone('aa') && th.v.map.layout.name === 'gfull6', 'back to Android Auto');
    assert.ok(new RoundTheme(new FakeCR(), { now: () => 0, timers: false, cardStyle: 'g', gPhone: 'carplay' }).build().v.map.layout.name === 'gcp5', 'the last phone at build');
    // 0.33.4: G's map layout keeps the car above the turn module and the tower
    const gm = th.v.map.layout;
    assert.ok(gm.name === 'gfull6' && gm.safe.y + gm.safe.h <= 720 && gm.safe.x + gm.safe.w === 1651, '0.34.1: the safe area 200 px right of the tower (Android Auto\'s card right, the car ~100 px right), ending above the band');
    const tw = cr.layers.get(th.refs.g.tower).opts;
    assert.ok(tw.x === 1189 && tw.w === 292, '0.35.0: no M stripes (the tower alone)');
    assert.strictEqual(C.arrow.x + C.arrow.left, 22, 'the sign 22 px in');
    assert.strictEqual(C.bg.sepX, 22, 'the line 22 px in');
    assert.ok(C.eta.label.x === 22 && C.eta.sub.right === C.bg.w - 22, 'the arrival 22 px in on both sides');
    th.setMedia({ show: true, title: 'Drive', song: 'Drive', artist: 'Incubus', radio: false });
    th.setCover({ width: 64, height: 64, data: Buffer.alloc(64 * 64 * 4, 128) });
    assert.ok(!th.refs.media.bg && !th.refs.media.phBg, 'no blurred cover in G');
    th.setBc(1); th.setBc(2); th.setVolume(12); th.setLimit(90);
    // 0.34.3: the cover square left of the song's rows (the rows at x 168; without a cover at 56)
    const gc = cr.layers.get(th.refs.media.gCover).opts;
    assert.ok(gc.visible && gc.x === 56 && gc.w === 132, 'the cover left of the song (132 px)');
    assert.strictEqual(cr.layers.get(th.refs.media.nc.title).opts.x, 220, 'the title right of the cover');
    assert.ok(cr.layers.get(th.refs.media.nc.time).opts.y > cr.layers.get(th.refs.media.nc.title).opts.y, 'the time under the title');
    // 0.35.0: the oil temperature in the tank's place, coloured: 52 cold (blue), 95 normal (white), 140 hot (red)
    th.setRange(611); th.setTank(52); th.setCons(7.4, null);
    const oilShown = () => th.refs.info.oil.map((x) => { const l = cr.layers.get(x); return l.opts.visible ? l.text : ''; });
    th.setTemps(4, 52); assert.deepStrictEqual(oilShown(), ['', '52°', ''], 'cold: blue');
    th.setTemps(4, 95); assert.deepStrictEqual(oilShown(), ['95°', '', ''], 'normal: white');
    th.setTemps(4, 140); assert.deepStrictEqual(oilShown(), ['', '', '140°'], 'hot: red');
    assert.ok(!th.refs.temps.oil && !th.refs.rpmBar, 'no oil line, no rpm line in G');
    const layers = Array.from(cr.layers.values()).filter((l) => l.kind !== 'asset' && l.kind !== 'font').length;
    assert.ok(layers <= 61, 'layers ' + layers);
    const app = require('../apps/threeads_cluster/app.json');
    assert.ok(app.settings.find((x) => x.key === 'mapType').options.some((o) => o[0] === 'full'), 'the setting offers it (0.39.0: Map Full)');
    th.stop();
});

test('0.49.0: Part + turn card: the circle centred on the M stripes halfway down, the car\'s map further left; day white', () => {
    const realArt = require('../apps/threeads_cluster/art');
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'card', cardDay: 'day', art: realArt }).build();
    assert.ok(th.circle && !th.gCircle && th.partCard);
    assert.strictEqual(th.v.map.layout.name, 'b8pc3');
    th.setAaGuiding(false);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei' });
    const r = th.refs.turn, bg = cr.layers.get(r.bg).opts, cx = bg.x + bg.w / 2, cy = bg.y + bg.h / 2;
    assert.ok(Math.abs(cx - L.slantX(L.B8, cy)) <= 60 && Math.abs(cy - (L.NONE.limit.y + L.NONE.limit.w / 2)) <= 1, 'on the stripes, on the speed\'s line: ' + cx + ',' + cy);
    // 0.49.1: the limit left of the speed as before, the circle (280) ends before it; no next-turn row
    th.setLimit(50);
    const lo = cr.layers.get(th.refs.limit).opts;
    assert.ok(lo.x === L.GC.limit.x && lo.x - (cx + L.GC.part.d / 2) === 75 && L.GC.speed.firstX - (lo.x + lo.w) === 35, 'the limit 75 px from the circle (0.49.2: 40 px left), 35 from the speed: ' + lo.x + ' vs ' + (cx + L.GC.part.d / 2));
    assert.ok(!r.next, 'no next-turn row');
    const px = cr.layers.get(r.bg).pixels, w = bg.iw, mid = ((bg.ih >> 1) * w + (w >> 1)) * 4;
    assert.ok(px && px[mid] > 240 && px[mid + 1] > 240, 'day: white');
    th.stop();
});

test('0.49.2: Part: the BC pressure in the turn\'s circle, the instant consumption bottom right, the turn again; with no route too; the limit stays', () => {
    const realArt = require('../apps/threeads_cluster/art');
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'card', art: realArt }).build();
    th.setAaGuiding(false);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Calea Victoriei' });
    th.setLimit(50);
    const vis = (ref) => !!(ref && cr.layers.get(ref).opts.visible);
    const r = th.refs.turn, b = th.refs.bc, A = th.circleAt, cx = A.x + A.d / 2, cy = A.y + A.d / 2;
    assert.ok(vis(r.bg), 'the turn first');
    th.setTyres([2.4, 2.4, 2.5, 2.2], [2.4, 2.4, 2.5, 2.5], [27, 27, 28, 26]);
    th.setBc(1);
    const disc = cr.layers.get(b.card).opts;
    assert.ok(vis(b.card) && !vis(r.bg) && !vis(r.arrow), 'pressure: the BC disc, the turn hidden');
    assert.ok(Math.abs(disc.x + disc.w / 2 - cx) <= 1 && Math.abs(disc.y + disc.h / 2 - cy) <= 1, 'the same circle');
    assert.ok(vis(b.car) && b.dots.every(vis) && vis(b.t[1].fl) && cr.layers.get(b.t[1].flTemp).text === '27 \u00b0C', 'the car, the dots, the pressures and temperatures');
    [b.car].concat(b.dots, Object.keys(b.t[1]).map((k) => b.t[1][k]), Object.keys(b.t[2]).map((k) => b.t[2][k])).forEach((ref) => {
        const l = cr.layers.get(ref), o = l.opts, c = [[o.x, o.y], [o.x + o.w, o.y], [o.x, o.y + o.h], [o.x + o.w, o.y + o.h]];
        // texts are centred in their boxes: their middle inside the circle, the car and the dots wholly
        const mid = Math.hypot(o.x + o.w / 2 - cx, o.y + o.h / 2 - cy);
        assert.ok(mid < A.d / 2 - 20, 'inside the circle: ' + JSON.stringify([o.x, o.y, o.w, o.h]));
        if (l.kind !== 'text') c.forEach((p) => assert.ok(Math.hypot(p[0] - cx, p[1] - cy) < A.d / 2, 'wholly inside'));
    });
    assert.ok(vis(th.refs.limit), 'the limit beside the speed stays');
    // step 2 (main.js bcApply): the circle gives back the turn, the bottom row's consumption is the instant one
    assert.deepStrictEqual(Object.keys(b.t[2]), [], 'no consumption in the circle ("Ala de consum nu imi place")');
    th.setRange(611); th.setTank(52); th.setCons(7.4);
    const row = () => JSON.stringify(th.bot.text);
    const avg = row();
    th.setInstCons({ n: 6.8, u: 'l/100' }); th.setBc(0); th.setConsInst(true);
    assert.ok(!vis(b.card) && vis(r.bg) && vis(r.arrow), 'the turn again');
    assert.ok(row().indexOf('6.8 l') >= 0 && row() !== avg, 'the instant one bottom right: ' + row() + ' (was ' + avg + ')');
    th.setConsInst(false);
    assert.strictEqual(row(), avg, 'the average again'); assert.ok(avg.indexOf('7.4 l') >= 0, avg);
    th.setTurn(null);
    th.setBc(1);
    assert.ok(vis(b.card) && vis(b.car), 'with no route too');
    th.setBc(0);
    assert.ok(!vis(b.card) && !vis(r.bg), 'then nothing');
    th.stop();
});

test('0.49.2: Part: the range at arrival on its own row under the arrival, centred on the circle; none without a range', () => {
    const realArt = require('../apps/threeads_cluster/art');
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'card', art: realArt }).build();
    th.setAaGuiding(false);
    const vis = (ref) => !!(ref && cr.layers.get(ref).opts.visible);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '2.4', unit: 'km', road: 'A1 spre Pitesti' }, { travelS: 4200, distM: 96000 });
    const r = th.refs.turn;
    assert.ok(r.arrival && !vis(r.arrival), 'no range: no row');
    th.setRange(611);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '2.4', unit: 'km', road: 'A1 spre Pitesti' }, { travelS: 4200, distM: 96000 });
    const a = cr.layers.get(r.arrival).opts, e = cr.layers.get(r.eta).opts;
    assert.ok(vis(r.arrival) && a.y >= e.y + e.h - 4, 'under the arrival: ' + a.y + ' vs ' + (e.y + e.h));
    const A = th.circleAt, cx = A.x + A.d / 2, cy = A.y + A.d / 2;
    assert.ok(Math.hypot(0, a.y + a.h - cy) < A.d / 2 - 30, 'inside, 30 px from the rim');
    assert.ok(a.x < cx && a.x + 40 > cx - 60, 'about centred');
    th.stop();
});

test('0.49.4: finalDestinationInfo\'s formattedDistance (as Road 0.6.4 reads it) comes first', () => {
    const d = T.destinationOf({ travelTime: 2338, formattedDistance: { distance: '54', unit: 'KM' } });
    assert.deepStrictEqual(d, { travelS: 2338, distM: 54000 });
    assert.strictEqual(T.destinationOf({ travelTime: 60, formattedDistance: { distance: '850', unit: 4 } }).distM, 850, 'the unit as a number (METER)');
    assert.strictEqual(T.destinationOf({ travelTime: 60, formattedDistance: { distance: '1,5', unit: 'KM' } }).distM, 1500, 'a decimal comma');
    assert.strictEqual(T.destinationOf({ travelTime: 60, formattedDistance: { distance: ' ', unit: 'NONE' } }).distM, null, 'none');
    // over the manoeuvre's sum: the destination info is the car's own way left
    assert.strictEqual(T.cardView({ kind: 'turn', dir: 'RIGHT', dist: '5.1', unit: 'km', dtd: 3505 }, d, 0).km, '54 km');
});

test('0.49.4: the km left = the way to the turn + the turn\'s distanceToDestination (the CarPlay fixture of 09.11.2026)', () => {
    const km = (m, d) => T.cardView(m, d, 0), dest = { travelS: 900, distM: null };
    // the turn's distanceToDestination stays while the car comes to it: 8985 at 1 km, 8984 at 900 m, 8985 at 700 m
    assert.strictEqual(km({ kind: 'turn', dir: 'LEFT', dist: '1', unit: 'km', dtd: 8985 }, dest).distM, 9985);
    assert.strictEqual(km({ kind: 'turn', dir: 'LEFT', dist: '700', unit: 'm', dtd: 8985 }, dest).distM, 9685);
    // a turn further away than what is left after it: 5.1 km to it, 3505 m after it (0.49.3 showed "5.1 km")
    const b = km({ kind: 'turn', dir: 'RIGHT', dist: '5.1', unit: 'km', dtd: 3505 }, dest);
    assert.strictEqual(b.km, '8.6 km'); assert.strictEqual(b.distM, 8605);
    // the destination itself: its distanceToDestination is 0, the way left is the way to it
    assert.strictEqual(km({ kind: 'destination', dist: '250', unit: 'm', dtd: 0 }, { travelS: 60, distM: null }).km, '250 m');
    // the range at arrival follows: 611 km less 8.6
    const cr = new FakeCR(), th = new RoundTheme(cr, { now: () => 0, timers: false, cardStyle: 'card', art: require('../apps/threeads_cluster/art') }).build();
    th.setAaGuiding(false); th.setRange(611);
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '5.1', unit: 'km', road: 'A1', dtd: 3505 }, dest);
    assert.strictEqual(th.turnShown.arrival.split('|')[0], '602', 'ajungi cu 602 (611 - 8.6)');
    th.stop();
});

console.log('\n' + n + ' tests OK');

