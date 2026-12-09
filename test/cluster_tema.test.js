'use strict';
// Testele prototipului de tema de cluster (fara unitate, fara SDK):  node test/cluster_tema.test.js
const assert = require('assert');
const L = require('../apps/av_cluster/layout');
const S = require('../apps/av_cluster/shaders');
const { Theme, GRACE_MS } = require('../apps/av_cluster/theme');
const { FakeCR } = require('../apps/av_cluster/fake_cr');
const T = require('../apps/av_cluster/turn');
const nav = require('../apps/av_cluster/nav');
const realArt = require('../apps/av_cluster/art');

let n = 0;
function test(name, fn) { fn(); n++; console.log('ok  ' + name); }

/* art fals: aceleasi forme, fara fonturi (testele de protocol nu au nevoie de glife) */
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

test('srcCrop: acelasi raport ca fereastra, in harta, numere pare', () => {
    Object.keys(L.VARIANTS).forEach((k) => {
        const m = L.VARIANTS[k].map, c = L.srcCrop(m.w, m.h, m.biasY);
        assert.ok(Math.abs(c.src_w / c.src_h - m.w / m.h) / (m.w / m.h) < 0.01, k + ': raport');
        assert.ok(c.src_x >= 0 && c.src_y >= 0 && c.src_x + c.src_w <= L.MAP_SRC.w && c.src_y + c.src_h <= L.MAP_SRC.h, k + ': in harta');
        [c.src_x, c.src_y, c.src_w, c.src_h].forEach((v) => assert.strictEqual(v % 2, 0));
        assert.ok(c.src_w >= L.MIN_HOST.w && c.src_h >= L.MIN_HOST.h && m.w >= L.MIN_HOST.w && m.h >= L.MIN_HOST.h);
    });
    assert.deepStrictEqual(L.srcCrop(1088, 480), { src_x: 0, src_y: 0, src_w: 1088, src_h: 480 });
});

test('layout: harta si indicatoarele in panel, deasupra benzii BMW (litera treptei, martorul de centura)', () => {
    Object.keys(L.VARIANTS).forEach((k) => {
        const v = L.VARIANTS[k], boxes = [v.map];
        Object.keys(v.gauges).forEach((g) => { const G = v.gauges[g]; [G.box, G.num, G.num2].concat(G.labels || [G.label]).forEach((b) => { if (b) boxes.push(b); }); });
        boxes.forEach((b) => {
            assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= L.PANEL.w, k + ': in panel');
            assert.ok(b.y + b.h <= L.stripY(v), k + ': deasupra zonei BMW de jos');
        });
    });
});

test('varianta A: colturile hartii si dialurile nu stau sub cozoroc; dialurile nu acopera harta', () => {
    const v = L.VARIANTS.a, m = v.map;
    // colturile rotunjite: punctul de pe diagonala la raza r de colt
    const k = m.r * (1 - Math.SQRT1_2);
    [[m.x + k, m.y + k], [m.x + m.w - k, m.y + k]].forEach((p) => assert.ok(L.hoodY(p[0]) <= p[1], 'colt la x=' + p[0]));
    ['speed', 'rpm'].forEach((g) => {
        const b = v.gauges[g].box, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        // varful cercului (raza 114) si cele doua puncte de la 45 de grade
        [[cx, cy - 114], [cx - 80, cy - 80], [cx + 80, cy - 80]].forEach((p) => assert.ok(L.hoodY(p[0]) <= p[1], g + ' la x=' + p[0]));
        assert.ok(!overlap(b, m), g + ' peste harta');
    });
});

test('formatare: viteza intreaga, turatia in mii cu o zecimala, necunoscut', () => {
    assert.strictEqual(L.fmtSpeed(87.4), '87');
    assert.strictEqual(L.fmtSpeed(null), '--');
    assert.strictEqual(L.fmtRpm(1849), '1.8');
    assert.strictEqual(L.fmtRpm(1850), '1.9');
    assert.strictEqual(L.fmtRpm(undefined), '-.-');
    assert.deepStrictEqual(S.encode('1.8'), { text: [1, 10, 8, 99], len: 3 });
    assert.deepStrictEqual(S.encode('--'), { text: [11, 11, 99, 99], len: 2 });
});

test('build: host al hartii in panel, cu decupajul variantei; fereastra inchisa pana vine harta', () => {
    const t = make('a');
    const h = t.cr.hosts.get('map');
    assert.ok(h && h.into === 'panel');
    assert.deepStrictEqual(h.opts, L.hostOpts(L.VARIANTS.a));
    assert.strictEqual(h.opts.shown, true);
    const bg = t.cr.layers.get(t.th.refs.bg);
    assert.strictEqual(bg.opts.fs, S.BG_FS);
    assert.strictEqual(bg.opts.klass, 'content');
    assert.strictEqual(bg.uniforms.u_shape[3], 0, 'inchisa');
    // fundalul acopera dreptunghiul hartii -> e ancora (harta desenata chiar sub el)
    assert.ok(overlap(bg.opts, h.opts));
    // indicatoarele sunt peste fundal (overlay)
    t.cr.layers.forEach((l, ref) => { if (ref !== t.th.refs.bg && l.kind !== 'asset') assert.strictEqual(l.opts.klass, 'overlay'); });
});

test('fereastra: se deschide cand harta e in panel, se inchide la GRACE_MS dupa ce pleaca', () => {
    const t = make('a'), bg = () => t.cr.layers.get(t.th.refs.bg).uniforms.u_shape[3];
    t.cr.serviceHost('panel');
    assert.strictEqual(bg(), 1);
    t.clock.t = 1000;
    t.cr.serviceHost('');                         // harta s-a intors in slotul ei
    t.clock.t = 1000 + GRACE_MS - 1; t.th.tick();
    assert.strictEqual(bg(), 1, 'inca deschisa (o reconstruire scurta)');
    t.clock.t = 1000 + GRACE_MS; t.th.tick();
    assert.strictEqual(bg(), 0, 'inchisa');
    t.cr.serviceHost('panel');
    assert.strictEqual(bg(), 1);
});

test('host in alta parte (de ex. HUD) sau shown 0 nu deschide fereastra', () => {
    const t = make('a'), bg = () => t.cr.layers.get(t.th.refs.bg).uniforms.u_shape[3];
    t.cr.emit('host', 'map', { into: 'hud', shown: 1 });
    assert.strictEqual(bg(), 0);
    t.cr.emit('host', 'map', { into: 'panel', shown: 0 });
    assert.strictEqual(bg(), 0);
    t.cr.emit('host', 'hud', { into: 'panel', shown: 1 });
    assert.strictEqual(bg(), 0);
});

test('buget: pornirea trimite putin, o schimbare de viteza ~ cateva sute de octeti, aceeasi valoare nimic', () => {
    ['a', 'b'].forEach((v) => {
        const t = make(v);
        assert.ok(t.cr.bytes < 200 * 1024, v + ': pornire ' + t.cr.bytes + ' B');
        t.clock.t = 1000; t.th.setValues(87, 1800);
        const b0 = t.cr.bytes, i0 = t.cr.msgs.length;
        t.clock.t = 2000; t.th.setValues(88, 1800);
        const sent = sentSince(t.cr, i0);
        assert.ok(sent.every((m) => m.op === 'uniform'), 'doar uniform-uri');
        assert.ok(sent.length === 3 && t.cr.bytes - b0 < 400, v + ': ' + sent.length + ' mesaje, ' + (t.cr.bytes - b0) + ' B');
        const b1 = t.cr.bytes;
        t.clock.t = 3000; t.th.setValues(88.2, 1820);  // aceeasi afisare: 88 / 1.8
        assert.strictEqual(t.cr.bytes, b1);
    });
});

test('cel mult MAX_HZ actualizari pe secunda; ultima valoare ajunge la tick', () => {
    const t = make('a'), num = () => t.cr.layers.get(t.th.refs.speed.num).uniforms.u_text;
    t.clock.t = 1000; t.th.setValues(50, 1500);
    const i0 = t.cr.msgs.length;
    for (let k = 1; k <= 20; k++) { t.clock.t = 1000 + k * 4; t.th.setValues(50 + k, 1500); }
    assert.strictEqual(sentSince(t.cr, i0).length, 0, 'retinute');
    t.clock.t = 1200; t.th.tick();
    assert.deepStrictEqual(num(), S.encode('70').text);
});

test('valori necunoscute: liniute, arcul gol', () => {
    const t = make('a');
    t.clock.t = 1000; t.th.setValues(null, null);
    const sp = t.cr.layers.get(t.th.refs.speed.box).uniforms.u_val;
    assert.strictEqual(sp[2], 0);
    assert.deepStrictEqual(t.cr.layers.get(t.th.refs.rpm.num).uniforms.u_text, S.encode('-.-').text);
});

test('zona rosie: doar la turatie, de la 4400 din 5000', () => {
    const t = make('a');
    assert.strictEqual(t.cr.layers.get(t.th.refs.speed.box).uniforms.u_val[1], 2);
    assert.ok(Math.abs(t.cr.layers.get(t.th.refs.rpm.box).uniforms.u_val[1] - 0.88) < 1e-9);
});

test('fundal (geamanul JS): banda BMW transparenta, negru opac in rest, fereastra deschisa / inchisa', () => {
    const m = L.VARIANTS.a.map;
    const u = (open) => ({ u_size: [1920, 720], u_rect: [m.x, m.y, m.w, m.h], u_shape: [m.r, m.vig, L.STRIP_Y, open] });
    const o = S.js.bg(u(1)), c = S.js.bg(u(0));
    assert.strictEqual(o(1810, 690)[3], 0, 'litera treptei libera');
    assert.strictEqual(o(606, 680)[3], 0, 'martorul de centura liber');
    assert.strictEqual(o(100, 600)[3], 1, 'ceasurile BMW acoperite');
    assert.strictEqual(o(960, 20)[3], 1);
    assert.ok(o(960, 300)[3] < 0.01, 'harta se vede in centru');
    assert.ok(o(m.x + 3, 300)[3] > 0.7, 'vigneta pe margine');
    assert.strictEqual(c(960, 300)[3], 1, 'inchisa: nu se vede nimic de sub panel');
    assert.strictEqual(o(m.x + 2, m.y + 2)[3], 1, 'coltul rotunjit e opac');
});

test('shadere: GLSL ES 1.00, mici, uniformele trimise exista in shader', () => {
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
        assert.ok(!/\b(for|while)\s*\(/.test(fs), 'fara bucle (watchdog-ul KOMBI)');
        // mediump: cel putin +-2^14 garantat; un literal mai mare poate deveni infinit pe GPU-ul clusterului
        (fs.match(/\b\d+(\.\d*)?(e\d+)?\b/g) || []).forEach((x) => assert.ok(Number(x) < 16384, 'literal ' + x));
        assert.ok(/void main\(\)/.test(fs));
        assert.ok(Buffer.byteLength(fs) < 4096, 'shader mic');
        assert.ok(!/\bin\b|\bout\b|texture\(/.test(fs.replace(/\/\*[\s\S]*?\*\//g, '')), 'fara sintaxa GLSL 3');
    });
    used.forEach((names, fs) => names.forEach((nm) => assert.ok(new RegExp('uniform \\w+ ' + nm + '\\b').test(fs), nm)));
});

test('stop: unhost + inchide conexiunea (harta se intoarce in slotul ei)', () => {
    const t = make('b');
    t.th.stop();
    assert.ok(!t.cr.hosts.has('map'));
    assert.ok(t.cr.closed);
});

test('B2: cutout pentru computerul de bord BMW, in harta, deasupra benzii; reglabil din setari; inchis la stop', () => {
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
    new Theme(cr3, { variant: 'b2', art: ART, bmwRect: { x: 1400, y: 600, w: 480, h: 220 } }).build();   // in banda BMW: refuzat
    assert.strictEqual(cr3.cutouts.get('panel 1').y, b.y);
    assert.strictEqual(make('a').cr.cutouts.size, 0);
    const tc = L.VARIANTS.b2.turn;   // cardul de viraj rezervat: vizibil (sub cozoroc) si departe de restul
    [tc.x, tc.x + tc.w].forEach((x) => assert.ok(L.hoodY(x) <= tc.y, 'card la x=' + x));
    assert.ok(!overlap(tc, b));
    t.th.stop();
    assert.strictEqual(t.cr.cutouts.size, 0);
});

test('B3: viteza si turatia intr-o eticheta, fara combustibil; fereastra BMW unde e computerul de bord', () => {
    const v = L.VARIANTS.b3, t = make('b3');
    assert.ok(!v.gauges.fuel && !t.th.refs.fuel);
    const sp = v.gauges.speed, rp = v.gauges.rpm;
    assert.ok(sp.num.x + 3 * sp.num.h * 0.56 <= rp.num.x, 'viteza "142" pana la turatie');
    assert.ok(3 * rp.num.h * 0.56 <= rp.num.w, 'turatia "4.6" in rectul ei');
    const in_ = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
    assert.ok(in_(rp.box, sp.box), 'turatia (cifra + bara) in eticheta vitezei');
    assert.deepStrictEqual([rp.box.x + rp.bar.x, rp.box.y + rp.bar.y], [291, 554]);   // ca in Figma
    // masurat din pozele cu tema oprita (07.12.2026): computerul de bord e in mijlocul turometrului
    assert.deepStrictEqual(L.bmwWindow(v), { x: 1150, y: 190, w: 320, h: 320, r: 22 });
    assert.strictEqual(t.cr.cutouts.get('panel 1').h, 320);
    assert.ok(!overlap(v.turn, v.bmw), 'cardul langa fereastra, nu peste ea');
    t.clock.t = 1000; t.th.setValues(142, 4600);
    const u = t.cr.layers.get(t.th.refs.rpm.box).uniforms.u_val;
    assert.ok(u[0] >= u[1], 'turatia in zona rosie');
});

test('eticheta: peste zona rosie bara plina devine rosie (geamanul JS)', () => {
    const f = S.js.chip({ u_size: [112, 106], u_bar: [4, 96, 104, 10], u_bg: [0], u_val: [0.95, 0.88, 1, 0], u_color: [0.95, 0.96, 0.97, 1] });
    assert.ok(f(10, 101)[0] > 0.8 && f(10, 101)[1] < 0.3, 'rosu peste 4400');
    const g = S.js.chip({ u_size: [112, 106], u_bar: [4, 96, 104, 10], u_bg: [0], u_val: [0.4, 0.88, 1, 0], u_color: [0.95, 0.96, 0.97, 1] });
    assert.ok(g(10, 101)[1] > 0.8, 'alb normal');
});

test('viraj: sageata dupa directia masinii; necunoscut = punct, niciodata o sageata ghicita', () => {
    const A = (m) => { const a = T.arrowOf(m); return [a.mode, a.angle, a.side]; };
    assert.deepStrictEqual(A({ kind: 'turn', dir: 'RIGHT' }), [T.MODE.ARROW, 90, 0]);
    assert.deepStrictEqual(A({ kind: 'turn', dir: 'SLIGHT_LEFT' }), [T.MODE.ARROW, -45, 0]);
    assert.deepStrictEqual(A({ kind: 'turn', dir: 'UTURN_LEFT' }), [T.MODE.UTURN, 0, -1]);
    assert.deepStrictEqual(A({ kind: 'branch', dir: 'HIGHWAY_OUT_RIGHT' }), [T.MODE.ARROW, 40, 0]);
    assert.deepStrictEqual(A({ kind: 'roundabout', exitAngle: 270, side: 'right' }), [T.MODE.ROUNDABOUT, -90, 1]);
    assert.strictEqual(T.arrowOf({ kind: 'roundabout', exitAngle: null }).angle, 999, 'iesire necunoscuta: fara brat');
    assert.strictEqual(T.arrowOf({ kind: 'destination', dir: 'LEFT' }).mode, T.MODE.DESTINATION);
    assert.strictEqual(T.arrowOf({ kind: 'turn', dir: 'NONE' }).mode, T.MODE.DOT);
    assert.strictEqual(T.arrowOf({ kind: 'follow', dir: 'tunnelX' }).mode, T.MODE.DOT);
    assert.strictEqual(T.arrowOf(null).mode, T.MODE.NONE);
});

test('ETA: ora Romaniei (iarna +2, vara +3) + timpul ramas; finalDestinationInfo fara ruta = nimic', () => {
    assert.strictEqual(T.clockRO(Date.UTC(2026, 11, 7, 12, 32)), '14:32');
    assert.strictEqual(T.clockRO(Date.UTC(2026, 6, 1, 12, 0)), '15:00');
    assert.strictEqual(T.clockRO(Date.UTC(2026, 2, 29, 0, 59)), '02:59');   // inainte de trecerea la ora de vara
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

test('card: textele (strada fara diacritice, scurtata), giratoriul cu iesirea, fara ETA cand nu vine', () => {
    const now = Date.UTC(2026, 11, 7, 12, 32), w = (s) => s.length * 10;
    const c = T.cardView({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Șoseaua Ștefan cel Mare', dtd: 18000 }, { travelS: 1560, distM: null }, now, w, 150);
    assert.deepStrictEqual([c.dist, c.eta, c.left, c.km], ['300 m', '14:58', '26 min', '18 km']);
    assert.ok(c.road.length * 10 <= 150 && /^Soseaua Stef.*\.\.\.$/.test(c.road), c.road);
    const r = T.cardView({ kind: 'roundabout', exit: 2, exitAngle: 60, side: 'right', dist: '1,2', unit: 'km', road: 'Pipera' }, null, now);
    assert.deepStrictEqual([r.dist, r.road, r.eta, r.left, r.km], ['1,2 km', 'Exit 2 - Pipera', '', '', '']);
    assert.strictEqual(T.cardView(null, { travelS: 60 }, now), null, 'fara manevra: ascuns');
    assert.strictEqual(T.ascii('Câmpineanu – nr. 11 ✓'), 'Campineanu nr. 11');
});

test('card in tema: ascuns pana vine o manevra, apoi doar ce se schimba; null il ascunde; A nu are card', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { variant: 'b3', now: () => clock.t }).build();
    const r = th.refs.turn, all = [r.bg, r.arrow].concat(Object.keys(r.texts).map((k) => r.texts[k]));
    assert.ok(cr.bytes < 200 * 1024, 'pornire cu fonturi: ' + cr.bytes + ' B');
    all.forEach((ref) => assert.strictEqual(cr.layers.get(ref).opts.visible, false));
    const m = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', dtd: 18000 };
    th.setTurn(m, { travelS: 1560, distM: null });
    all.forEach((ref) => assert.strictEqual(cr.layers.get(ref).opts.visible, true));
    assert.strictEqual(cr.layers.get(r.texts.dist).text, '300 m');
    assert.deepStrictEqual(cr.layers.get(r.arrow).uniforms.u_arrow, [1, 90, 0, 0]);
    let i = cr.msgs.length;
    th.setTurn(m, { travelS: 1560, distM: null });
    assert.strictEqual(cr.msgs.length, i, 'aceeasi manevra: nimic trimis');
    const b0 = cr.bytes;
    th.setTurn(Object.assign({}, m, { dist: '250' }), { travelS: 1560, distM: null });
    assert.deepStrictEqual(cr.msgs.slice(i).map((x) => x.op), ['text']);
    assert.ok(cr.bytes - b0 < 100, 'distanta noua: un mesaj mic');
    i = cr.msgs.length;
    th.setTurn(null, null);
    assert.ok(cr.msgs.slice(i).every((x) => x.op === 'set' && x.visible === false) && cr.msgs.length - i === all.length);
    assert.ok(!new Theme(new FakeCR(), { variant: 'a', now: () => 0 }).build().refs.turn);
    // in card si vizibil (sub cozoroc); textele in dreptunghiul cardului
    const R = L.VARIANTS.b3.turn;
    Object.keys(r.texts).forEach((k) => {
        const o = cr.layers.get(r.texts[k]).opts;
        assert.ok(o.x >= R.x && o.y >= R.y && o.x + o.w <= R.x + R.w && o.y + o.h <= R.y + R.h, k + ' in card');
        assert.ok(L.hoodY(o.x) <= o.y && L.hoodY(o.x + o.w) <= o.y, k + ' sub cozoroc');
    });
});

test('fonturile cardului: din atlasele kitului, mici, cu caracterele de care e nevoie', () => {
    const f = realArt.turnFonts();
    assert.ok(f.big.w * f.big.h < 64 * 1024 && f.small.w * f.small.h < 64 * 1024);
    const has = (font, ch) => new RegExp('(^| )' + ch.charCodeAt(0) + ':').test(font.glyphs);
    '0123456789.,: km'.split('').forEach((ch) => assert.ok(has(f.big, ch), 'big ' + ch));
    realArt.ASCII_CHARS.split('').forEach((ch) => assert.ok(has(f.small, ch), 'small ' + ch));
    assert.ok(f.small.width('Bd. Aviatorilor', 26) > 100 && f.small.width('Bd. Aviatorilor', 26) < 250);
});

test('sageata (geamanul JS): la dreapta are cerneala in dreapta, nu in stanga; nimic = transparent', () => {
    const at = (mode, angle, side, x, y) => S.js.arrow({ u_size: [90, 90], u_arrow: [mode, angle, side, 0], u_color: [1, 1, 1, 1] })(x, y)[3];
    assert.ok(at(1, 90, 0, 72, 50) > 0.9 && at(1, 90, 0, 18, 50) < 0.01, 'dreapta');
    assert.ok(at(1, -90, 0, 18, 50) > 0.9 && at(1, -90, 0, 72, 50) < 0.01, 'stanga');
    assert.ok(at(1, 0, 0, 45, 20) > 0.9, 'inainte');
    assert.ok(at(3, 0, -1, 32, 50) > 0.9 && at(3, 0, -1, 58, 70) > 0.9, 'intoarcere: urca pe dreapta, coboara pe stanga');
    assert.ok(at(0, 0, 0, 45, 45) === 0);
});

test('nav.js -> card: o ruta CarPlay cu un viraj la dreapta ajunge pe card; fara ruta, nimic', () => {
    const tr = nav.Tracker(), now = 10000;
    tr.field('carplay', 'projectedGuidanceActive', true, now);
    tr.events({ viewContent: [{ eventsInView: [{ intersection: { uid: 3, direction: 'RIGHT', formattedDistance: { distance: '300', unit: 'METER' },
        distanceToDestination: 17700, description: { elements: [{ text: 'Bd. Aviatorilor' }] } } }] }] }, now, now);
    const m = tr.view('route', now + 500).show;
    const c = T.cardView(m, null, Date.UTC(2026, 11, 7, 12, 32));
    assert.deepStrictEqual([c.arrow.angle, c.dist, c.road, c.km], [90, '300 m', 'Bd. Aviatorilor', '18 km']);
    assert.strictEqual(tr.view('route', now + 500 + nav.STALE_MS).show, null, 'virajul vechi nu mai apare');
    const tr2 = nav.Tracker();
    assert.strictEqual(tr2.view('route', now).show, null);
});

const lane = (f, hi, o) => ({ follow: f, follows: f === 'NONE' ? [] : [f], others: o || [], hi: !!hi, info: 'NONE' });

test('benzi: codurile (de urmat alb, restul gri), liniile pline, cel mult 8 in jurul celor de urmat', () => {
    const r = T.lanesOf({ lanes: [lane('NONE', 0, ['LEFT']), lane('STRAIGHT_ON', 1), lane('RIGHT', 1, ['STRAIGHT_ON']), lane('NONE', 0, [])],
        markers: ['SOLID', 'DASHED', 'DASHED', 'DASHED', 'SOLID'] });
    assert.deepStrictEqual(r.codes, [2, 10, 16, 9, 9, 9, 9, 9]);
    assert.deepStrictEqual([r.n, r.solid, r.cutL, r.cutR], [4, 1 + 16, false, false]);
    // fara nicio banda evidentiata: orice banda pentru ruta e alba
    assert.deepStrictEqual(T.lanesOf({ lanes: [lane('LEFT', 0), lane('NONE', 0, ['RIGHT'])] }).codes.slice(0, 2), [12, 6]);
    const many = [];
    for (let i = 0; i < 12; i++) many.push(i === 9 || i === 10 ? lane('RIGHT', 1) : lane('NONE', 0, ['STRAIGHT_ON']));
    const w = T.lanesOf({ lanes: many, rec: 9 });
    assert.strictEqual(w.n, 8);
    assert.ok(w.cutL && !w.cutR, 'mai sunt benzi doar in stanga');
    assert.strictEqual(w.codes.filter((c) => c === 16).length, 2, 'benzile de urmat in fereastra');
    assert.strictEqual(T.lanesOf(null), null);
    assert.strictEqual(T.lanesOf({ lanes: [] }), null);
});

test('apoi: sageata virajului de dupa si distanta pana la el (doar cand se stie)', () => {
    const now = Date.UTC(2026, 11, 7, 12, 32);
    const c = T.cardView({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', then: { kind: 'turn', dir: 'LEFT', gap: 120 } }, null, now);
    assert.deepStrictEqual([c.then.arrow.angle, c.then.gap], [-90, '120 m']);
    const d = T.cardView({ kind: 'roundabout', exit: 1, then: { kind: 'destination', flag: true, gap: null } }, null, now);
    assert.deepStrictEqual([d.then.arrow.mode, d.then.gap], [T.MODE.DESTINATION, '']);
    assert.strictEqual(T.cardView({ kind: 'turn', dir: 'LEFT' }, null, now).then, null);
});

test('randul de sub card: apare doar cu benzi sau "apoi", se strange dupa benzi, trimite doar ce se schimba', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { variant: 'b3', now: () => clock.t }).build(), r = th.refs.turn, St = L.TURN_CARD.strip;
    const vis = (ref) => cr.layers.get(ref).opts.visible;
    const base = { kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'X' };
    th.setTurn(base, null);
    assert.ok(vis(r.bg) && !vis(r.strip) && !vis(r.lanes) && !vis(r.thenText), 'fara benzi si fara apoi: doar cardul');
    const lanes = { lanes: [lane('NONE', 0, ['STRAIGHT_ON']), lane('RIGHT', 1), lane('RIGHT', 1)], markers: [] };
    th.setTurn(Object.assign({}, base, { lanes: lanes }), null);
    assert.ok(vis(r.strip) && vis(r.lanes) && !vis(r.thenArrow));
    assert.strictEqual(cr.layers.get(r.strip).opts.w, St.pad * 2 + 3 * St.cell, 'randul strans pe 3 benzi');
    assert.deepStrictEqual(cr.layers.get(r.lanes).uniforms.u_l0, [0, 16, 16, 9]);
    let i = cr.msgs.length;
    th.setTurn(Object.assign({}, base, { lanes: lanes, dist: '250' }), null);
    assert.deepStrictEqual(cr.msgs.slice(i).map((x) => x.op), ['text'], 'aceleasi benzi: doar distanta noua');
    th.setTurn(Object.assign({}, base, { lanes: lanes, then: { kind: 'turn', dir: 'LEFT', gap: 120 } }), null);
    assert.ok(vis(r.thenText) && vis(r.thenArrow) && vis(r.thenGap));
    assert.strictEqual(cr.layers.get(r.thenGap).text, '120 m');
    const so = cr.layers.get(r.strip).opts, R = L.VARIANTS.b3.turn;
    assert.ok(so.w <= R.w && so.y + so.h <= L.STRIP_Y && so.y >= R.y + R.h, 'sub card, in latimea lui');
    [r.thenText, r.thenArrow, r.thenGap].forEach((ref) => { const o = cr.layers.get(ref).opts; assert.ok(o.x + o.w <= so.x + so.w + 1, 'apoi in rand'); });
    th.setTurn(null, null);
    [r.strip, r.lanes, r.thenText, r.thenArrow, r.thenGap].forEach((ref) => assert.strictEqual(vis(ref), false));
});

test('benzile (geamanul JS): banda de urmat alba, celelalte gri, linia plina intre benzi', () => {
    const f = S.js.lanes({ u_size: [146, 56], u_l0: [0, 10, 9, 9], u_l1: [9, 9, 9, 9], u_meta: [2, 1, 0, 0], u_cell: [42, 0.5] });
    const x0 = (146 - 84) / 2;
    const stem = (c) => f(x0 + c * 42 + 21, 0.7 * 56);
    assert.ok(stem(1)[3] > 0.9 && stem(1)[0] > 0.99, 'a doua banda: alba');
    assert.ok(stem(0)[3] > 0.4 && stem(0)[3] < 0.6 && stem(0)[0] < 0.6, 'prima: gri');
    assert.ok(f(x0, 0.5 * 56)[3] > 0.4, 'linia plina din stanga');
    assert.ok(f(x0 + 42, 0.62 * 56)[3] === 0, 'linia intrerupta: are goluri');
    assert.strictEqual(f(x0 + 84 + 8, 28)[3], 0, 'fara puncte cand nu mai sunt benzi');
});

const CAM = { x: L.CAMERA[0], y: L.CAMERA[1], w: L.CAMERA[2] - L.CAMERA[0], h: L.CAMERA[3] - L.CAMERA[1] };

test('camera soferului: niciun card, rand de benzi sau fereastra BMW sub ea (B2, B3, B4, B5)', () => {
    ['b2', 'b3', 'b4', 'b5'].forEach((k) => {
        const v = L.VARIANTS[k], C = L.turnCard(v), R = v.turn, St = C.strip;
        assert.ok(!overlap(R, CAM), k + ': cardul');
        assert.ok(!overlap({ x: R.x, y: R.y, w: C.texts.road.x + C.texts.road.w, h: R.h }, CAM), k + ': textele cardului');
        const sw = St.maxW || R.w, sx = St.center ? R.x + (R.w - sw) / 2 : R.x;
        assert.ok(!overlap({ x: sx, y: R.y + St.y, w: sw, h: St.h }, CAM), k + ': randul de benzi');
        if (v.bmw) assert.ok(!overlap(v.bmw, CAM), k + ': fereastra BMW');
    });
});

test('B4: harta se opreste la 568, zona BMW de jos (limita de viteza, mesaje) transparenta, nimic de-al nostru acolo', () => {
    const v = L.VARIANTS.b4, t = make('b4');
    assert.strictEqual(L.stripY(v), 568);
    assert.strictEqual(t.cr.cutouts.size, 0, 'fara fereastra BMW');
    assert.strictEqual(t.cr.layers.get(t.th.refs.bg).uniforms.u_shape[2], 568);
    const m = v.map, bg = S.js.bg({ u_size: [1920, 720], u_rect: [m.x, m.y, m.w, m.h], u_shape: [m.r, m.vig, 568, 1] });
    [[495, 613], [920, 620], [1180, 600], [340, 600]].forEach((p) => assert.strictEqual(bg(p[0], p[1])[3], 0, 'liber la ' + p));
    t.cr.layers.forEach((l, ref) => {
        if (l.kind === 'asset' || l.kind === 'font' || !l.opts.h || ref === t.th.refs.bg) return;
        assert.ok(l.opts.y + l.opts.h <= 568, 'layer ' + l.kind + ' la y ' + l.opts.y + ' pana la ' + (l.opts.y + l.opts.h));
    });
});

test('B4: cardul in dreapta, fara fundal, benzile deasupra si centrate; totul sub cozoroc', () => {
    const clock = { t: Date.UTC(2026, 11, 7, 12, 32) }, cr = new FakeCR();
    const th = new Theme(cr, { variant: 'b4', now: () => clock.t }).build();
    const r = th.refs.turn, R = L.VARIANTS.b4.turn;
    assert.strictEqual(r.bg, null, 'fara fundal');
    const lanes = { lanes: [{ follow: 'NONE', follows: [], others: ['LEFT'], hi: false, info: 'NONE' },
        { follow: 'RIGHT', follows: ['RIGHT'], others: [], hi: true, info: 'NONE' }], rec: 1, markers: [] };
    const card = th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor', lanes: lanes },
        { travelS: 1560, distM: 18200 });
    assert.ok(card && card.lanes.n === 2);
    const so = cr.layers.get(r.strip).opts, lo = cr.layers.get(r.lanes).opts;
    assert.strictEqual(so.visible, true);
    assert.ok(so.y + so.h <= R.y, 'benzile deasupra cardului');
    assert.ok(Math.abs(so.x + so.w / 2 - (R.x + R.w / 2)) <= 1, 'centrate pe card');
    assert.ok(lo.x >= so.x - 10 && lo.x + lo.w <= so.x + so.w + 10);
    [so].concat(Object.keys(r.texts).map((k) => cr.layers.get(r.texts[k]).opts), [cr.layers.get(r.arrow).opts]).forEach((o) => {
        assert.ok(L.hoodY(o.x) <= o.y && L.hoodY(o.x + o.w) <= o.y, 'sub cozoroc la x ' + o.x);
        assert.ok(o.x + o.w <= L.PANEL.w);
    });
    assert.strictEqual(cr.layers.get(r.texts.eta).text, '14:58');
    th.setTurn(null, null);
    assert.strictEqual(cr.layers.get(r.strip).opts.visible, false);
});

test('B4: consumul "mediu / instant": ascuns fara valori, doar schimbarile; citirea defensiva a semnalului', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b4', now: () => 0 }).build();
    const c = th.refs.cons;
    assert.ok(c && cr.layers.get(c.value).opts.visible === false && cr.layers.get(c.unit).opts.visible === false);
    assert.strictEqual(th.setCons(7.2, 27.44), '7.2 / 27.4');
    assert.strictEqual(cr.layers.get(c.value).text, '7.2 / 27.4');
    assert.strictEqual(cr.layers.get(c.value).opts.align, 'right');
    assert.strictEqual(cr.layers.get(c.unit).opts.visible, true);
    const i = cr.msgs.length;
    th.setCons(7.2, 27.4);
    assert.strictEqual(cr.msgs.length, i, 'aceeasi valoare: nimic');
    assert.strictEqual(th.setCons(null, 9), '-- / 9.0');
    th.setCons(null, null);
    assert.strictEqual(cr.layers.get(c.value).opts.visible, false);
    assert.strictEqual(th.setCons(7.24, null), '7.2', 'doar mediu');
    assert.strictEqual(L.bcAvgOf({ consumptionAverage1BC1: 98, statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_L_S_100KM' }), 9.8);
    assert.strictEqual(L.bcAvgOf({ consumptionAverage1BC1: '72' }), 7.2);
    assert.strictEqual(L.bcAvgOf({ consumptionAverage1BC1: 98, statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_MPG_UK' }), null, 'alta unitate');
    [{ consumptionAverage1BC1: 65535 }, { consumptionAverage1BC1: 0 }, { consumptionAverage1BC1: -3 }, {}, null, 0, 74, 'x']
        .forEach((x) => assert.strictEqual(L.bcAvgOf(x), null, JSON.stringify(x)));
    assert.strictEqual(L.fmtCons(null, null), '');
    // fontul mare are tot ce trebuie pentru consum
    const f = realArt.turnFonts(), has = (ch) => new RegExp('(^| )' + ch.charCodeAt(0) + ':').test(f.big.glyphs);
    '0123456789./- '.split('').forEach((ch) => assert.ok(has(ch), 'big ' + ch));
    assert.ok(!new Theme(new FakeCR(), { variant: 'b3', art: ART, now: () => 0 }).build().refs.cons, 'B3 fara consum');
});

test('setarea "Harta": toata harta = tot ce trimite telefonul, centrata, mai putin intinsa; implicit pe toata latimea', () => {
    ['b', 'b2', 'b3', 'b4'].forEach((k) => {
        const v0 = L.VARIANTS[k], v = L.withFit(v0, 'full'), m = v.map, c = L.srcCrop(m.w, m.h, m.biasY);
        assert.deepStrictEqual([c.src_x, c.src_y, c.src_w, c.src_h], [0, 0, L.MAP_SRC.w, L.MAP_SRC.h], k + ': toata harta');
        assert.strictEqual(m.h, v0.map.h);
        assert.ok(Math.abs(m.x + m.w / 2 - L.PANEL.w / 2) <= 2, k + ': centrata');
        assert.ok(m.w / L.MAP_SRC.w < L.PANEL.w / L.MAP_SRC.w, k + ': mai putin intinsa');
        assert.ok(m.x >= 0 && m.x + m.w <= L.PANEL.w && m.w % 2 === 0 && m.x % 2 === 0);
        assert.strictEqual(L.VARIANTS[k].map.w, 1920, k + ': varianta neschimbata');
        assert.strictEqual(L.withFit(v0, 'fill'), v0);
        assert.strictEqual(L.withFit(v0, undefined), v0);
        if (v.bmw) assert.ok(v.bmw.x >= m.x && v.bmw.x + v.bmw.w <= m.x + m.w, k + ': fereastra BMW in harta');
    });
    assert.strictEqual(L.withFit(L.VARIANTS.a, 'full'), L.VARIANTS.a, 'A are harta ei');
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b4', art: ART, now: () => 0, mapFit: 'full' }).build();
    const h = cr.hosts.get('map').opts, m = L.withFit(L.VARIANTS.b4, 'full').map;
    assert.deepStrictEqual([h.x, h.w, h.src_w, h.src_h], [m.x, m.w, 1088, 480]);
    assert.deepStrictEqual(cr.layers.get(th.refs.bg).uniforms.u_rect, [m.x, m.y, m.w, m.h]);
    const bg = S.js.bg({ u_size: [1920, 720], u_rect: [m.x, m.y, m.w, m.h], u_shape: [m.r, m.vig, 568, 1] });
    assert.strictEqual(bg(100, 300)[3], 1, 'marginile din afara hartii: negre');
    assert.ok(bg(960, 300)[3] < 0.01, 'harta se vede in centru');
    assert.ok(bg(m.x + 10, 300)[3] > 0.8, 'marginea hartii se topeste in negru');
});

test('B5: harta pe 2/3 in stanga pe tot ecranul, margine inclinata 25 grade cu dungi M pe harta, dreapta neagra cu viteza, randul de jos', () => {
    const v = L.VARIANTS.b5, t = make('b5'), m = v.map;
    assert.strictEqual(L.stripY(v), 720, 'fara zona BMW de jos');
    // niciun chip invizibil (fara fundal si fara bara): in masina un dreptunghi negru taia viteza
    t.cr.layers.forEach((l) => assert.ok(l.opts.fs !== S.CHIP_FS, 'chip ' + l.opts.x + ',' + l.opts.y));
    assert.strictEqual(t.th.refs.speed.box, 0);
    // masina (mijlocul fluxului) ajunge la stanga camerei
    const c = L.srcCrop(m.w, m.h, m.biasY, m.biasX), carX = m.x + (L.MAP_SRC.w / 2 - c.src_x) * m.w / c.src_w;
    assert.ok(carX < L.CAMERA[0] - 60, 'masina la x ' + carX);
    assert.strictEqual(L.withFit(v, 'full'), v, 'setarea Harta nu schimba B5');
    // marginea: 25 de grade fata de verticala, ca "/", in harta, in medie la ~2/3
    const x0 = L.slantX(v, 0), x1 = L.slantX(v, 720);
    assert.ok(Math.abs(Math.atan((x0 - x1) / 720) * 180 / Math.PI - 25) < 0.01);
    assert.ok(x0 <= m.x + m.w && x1 > 0 && Math.abs((x0 + x1) / 2 - 1280) < 20, 'media ' + (x0 + x1) / 2);
    const u = t.cr.layers.get(t.th.refs.bg).uniforms;
    assert.deepStrictEqual(u.u_slant, L.slantU(v));
    const bg = S.js.bg(Object.assign({}, u, { u_shape: [m.r, m.vig, 720, 1] }));   // harta venita in panel
    assert.ok(bg(600, 300)[3] < 0.01, 'harta in stanga');
    [[600, 717], [600, 719], [1, 400], [1, 700], [300, 719]].forEach((p) => assert.ok(bg(p[0], p[1])[3] < 0.01, 'fara margine (jos, stanga) la ' + p));
    [[1700, 300], [1300, 690], [1200, 700]].forEach((p) => assert.strictEqual(bg(p[0], p[1])[3], 1, 'negru la ' + p));
    // dungile M pe harta, lipite de margine: de la stanga albastru deschis, albastru inchis, rosu, apoi negru
    const y = 360, xs = L.slantX(v, y), cs = Math.cos(25 * Math.PI / 180), b = v.slant.band / cs;
    const at = (k) => bg(Math.round(xs - b * k), y);
    assert.ok(at(2.5)[2] > 0.8 && at(2.5)[0] < 0.3, 'albastru deschis');
    assert.ok(at(1.5)[2] > 0.5 && at(1.5)[1] < 0.3, 'albastru inchis');
    assert.ok(at(0.5)[0] > 0.8 && at(0.5)[2] < 0.2, 'rosu');
    assert.deepStrictEqual(at(-1).slice(0, 3), [0, 0, 0], 'apoi negru');
    assert.strictEqual(S.js.bg({ u_size: [1920, 720], u_rect: [0, 0, 1920, 568], u_shape: [0, 120, 568, 1] })(1700, 300)[3] < 0.01, true, 'fara u_slant: ca inainte');
    // ce e in dreapta sta in dreapta marginii (cu dungi) si sub cozoroc
    t.cr.layers.forEach((l, ref) => {
        if (l.kind === 'asset' || l.kind === 'font' || !l.opts.h || ref === t.th.refs.bg || ref === t.th.refs.shade) return;
        const o = l.opts;
        assert.ok(o.y + o.h <= 720 && L.hoodY(o.x) <= o.y + 2, 'sub cozoroc: ' + l.kind + ' la ' + o.x + ',' + o.y);
        if (o.x > 1000 && o.align !== 'right') assert.ok(o.x >= L.slantX(v, o.y) + 20, l.kind + ' la ' + o.x + ',' + o.y + ' peste margine');
    });
    // turatia: linia alba de pe margine, pe partea hartii, plina de jos in sus (rosie peste 4400)
    const rv = { cr: new FakeCR(), t: 1000 };
    rv.th = new Theme(rv.cr, { variant: 'b5', art: ART, now: () => rv.t }).build();
    rv.th.setValues(50, 1800);
    const ru = rv.cr.layers.get(rv.th.refs.bg).uniforms;
    assert.ok(Math.abs(ru.u_rev[0] - 0.36) < 1e-9 && ru.u_rev[2] === 1 && ru.u_rev[3] === v.gauges.rpm.slant);
    const lb = S.js.bg(Object.assign({}, ru, { u_shape: [m.r, m.vig, 720, 1] }));
    const lineD = (3 * v.slant.band + 4 + v.gauges.rpm.slant / 2) / Math.cos(25 * Math.PI / 180);   // in stanga dungilor
    const onLine = (yy) => lb(Math.round(L.slantX(v, yy) - lineD), yy);
    assert.deepStrictEqual(onLine(650).slice(0, 4), [1, 1, 1, 1], 'jos: alb (plina)');
    assert.ok(onLine(200)[0] < 0.5 && onLine(200)[3] === 1, 'sus: goala');
    assert.ok(onLine(30)[0] > 0.4 && onLine(30)[2] < 0.2, 'zona rosie sus');
    rv.t += 1000;
    rv.th.setValues(50, 4700);
    const lr = S.js.bg(Object.assign({}, rv.cr.layers.get(rv.th.refs.bg).uniforms, { u_shape: [m.r, m.vig, 720, 1] }));
    const red = lr(Math.round(L.slantX(v, 650) - lineD), 650);
    assert.ok(red[0] > 0.8 && red[1] < 0.3, 'peste 4400: rosie');
    assert.strictEqual(v.gauges.rpm.bar, null, 'fara bara orizontala');
    // randul de jos din dreapta: autonomia, turatia in mii, consumul mediu; aliniat la dreapta, ca randul din stanga
    const rg = { cr: new FakeCR(), t: 1000 };
    rg.th = new Theme(rg.cr, { variant: 'b5', now: () => rg.t }).build();
    assert.ok(!rg.th.refs.cons && !rg.th.refs.range && rg.th.refs.info, 'B5: un singur rand jos');
    const it = rg.cr.layers.get(rg.th.refs.info.text);
    assert.ok(it.opts.visible === false && it.opts.align === 'right' && it.opts.x + it.opts.w === v.info.right);
    assert.strictEqual(it.opts.y, L.turnCard(v).trip.y, 'pe aceeasi linie cu ora sosirii');
    rg.th.setRange(611.4);
    assert.ok(it.opts.visible && it.text === '611 km');
    rg.th.setValues(50, 2180);
    rg.th.setCons(7.43, null);
    assert.strictEqual(it.text, '611 km     2.2     7.4 l');
    const k0 = rg.cr.msgs.length;
    rg.th.setCons(7.41, null);
    assert.strictEqual(rg.cr.msgs.length, k0, 'doar la schimbare');
    rg.th.setRange(null); rg.th.setCons(null, null); rg.t += 1000; rg.th.setValues(50, null);
    assert.strictEqual(it.opts.visible, false, 'ascuns fara date');
    assert.strictEqual(L.bottomText(null, 3950, null), '4.0');
    assert.strictEqual(L.bottomText(452, null, 12.06), '452 km     12.1 l');
    assert.strictEqual(L.bottomText(452, null, null, 'SPORT'), 'SPORT     452 km');
    assert.strictEqual(L.rangeOf({ range: 452, mileageKilometre: 23817 }), 452);
    assert.strictEqual(L.rangeOf({ range: '85' }), 85);
    [{ range: 4095 }, { range: -1 }, {}, null, 452].forEach((x) => assert.strictEqual(L.rangeOf(x), null, JSON.stringify(x)));
    // fara treapta si fara mod (BMW deseneaza P jos, peste tema): setDrive nu schimba nimic
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b5', now: () => Date.UTC(2026, 11, 7, 12, 32) }).build();
    assert.ok(!th.refs.drive, 'fara rand pentru treapta / mod');
    const bt = cr.layers.get(th.refs.info.text);
    th.setRange(341);
    const i = cr.msgs.length;
    th.setReady('D4', 'COMFORT');
    assert.strictEqual(cr.msgs.length, i, 'treapta si modul nu schimba nimic');
    assert.strictEqual(bt.text, '341 km');
    // viteza: caseta in afara ferestrei hartii (x >= 1440), centrata unde era (1630)
    const sp = v.gauges.speed.num;
    assert.ok(sp.x >= m.x + m.w && sp.x + sp.w / 2 === 1630, 'viteza la ' + sp.x);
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
    // cardul (mai mare): in harta, la stanga camerei; benzile sub el
    const r = th.refs.turn, R = v.turn;
    assert.strictEqual(r.bg, null);
    assert.ok(L.turnCard(v).texts.dist.em > L.TURN_CARD_RIGHT.texts.dist.em, 'font mai mare decat in B4');
    const card = th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor',
        lanes: { lanes: [{ follow: 'NONE', follows: [], others: ['LEFT'], hi: false, info: 'NONE' },
            { follow: 'RIGHT', follows: ['RIGHT'], others: [], hi: true, info: 'NONE' }], rec: 1, markers: [] } }, { travelS: 1560, distM: 18200 });
    const so = cr.layers.get(r.strip).opts;
    assert.ok(so.visible && so.y >= R.y + R.h - 10 && so.x >= R.x, 'benzile sub card');
    assert.ok(Math.abs(so.x + so.w / 2 - th._turnCx(card)) <= 1, 'benzile centrate sub sageata + distanta / strada');
    // ora sosirii, timpul si km ramasi: un rand jos, la aceeasi distanta de margine ca randul din dreapta
    const tr = cr.layers.get(r.trip);
    assert.ok(tr.opts.visible && /^\d\d:\d\d   26 min   18 km$/.test(tr.text), tr.text);
    assert.strictEqual(tr.opts.y, v.info.y);
    // alta strada, alta latime: benzile se recentreaza
    const card2 = th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Str. X',
        lanes: { lanes: [{ follow: 'NONE', follows: [], others: ['LEFT'], hi: false, info: 'NONE' },
            { follow: 'RIGHT', follows: ['RIGHT'], others: [], hi: true, info: 'NONE' }], rec: 1, markers: [] } }, { travelS: 1560, distM: 18200 });
    assert.ok(Math.abs(cr.layers.get(r.strip).opts.x + so.w / 2 - th._turnCx(card2)) <= 1 && th._turnCx(card2) < th._turnCx(card));
    [so, tr.opts].concat(Object.keys(r.texts).map((k) => cr.layers.get(r.texts[k]).opts)).forEach((o) => {
        assert.ok(o.x + o.w <= L.CAMERA[0], 'la stanga camerei: ' + (o.x + o.w));
        assert.ok(L.hoodY(o.x) <= o.y, 'sub cozoroc');
    });
});

test('B6: viteza jos aliniata la dreapta, sub zona patratului; temperatura exterioara si linia uleiului deasupra', () => {
    const v = L.VARIANTS.b6, sp = v.gauges.speed.num, T = v.temps;
    assert.strictEqual(sp.align, 1);
    assert.ok(sp.y + 17 > 445, 'cifrele vitezei sub zona patratului (y 270-445)');
    assert.ok(T.cy + T.oil.h / 2 < sp.y + 17, 'randul temperaturilor deasupra vitezei');
    assert.ok(T.oil.x + T.oil.w <= sp.x + sp.w, 'linia in dreptul vitezei');
    // valorile, ca Live Data / kit/car.js
    assert.strictEqual(L.outsideOf({ temperatureExterior: 103 }), 11.5);
    assert.strictEqual(L.outsideOf({ temperatureExterior: 255 }), null);
    assert.strictEqual(L.oilOf({ temperatureEngineOilDrive: 150 }), 102);
    assert.strictEqual(L.oilOf({ temperatureEngineOilDrive: 255 }), null);
    assert.strictEqual(L.fmtTemp(4.4), '4\u00b0');
    assert.strictEqual(L.fmtTemp(-3.4), '-3\u00b0');
    assert.strictEqual(L.fmtTemp(null), '');
    assert.deepStrictEqual(L.oilBar(55, T.oil).color, [0.31, 0.64, 1, 1], 'rece: albastru');
    assert.deepStrictEqual(L.oilBar(105, T.oil).color, [0.95, 0.96, 0.97, 1], 'cald: alb');
    assert.deepStrictEqual(L.oilBar(135, T.oil).color, [0.86, 0.20, 0.17, 1], 'prea cald: rosu');
    assert.strictEqual(L.oilBar(20, T.oil).frac, 0);
    assert.strictEqual(L.oilBar(200, T.oil).frac, 1);
    assert.strictEqual(L.oilBar(null, T.oil).known, false);
    // tema: ascunse pana vin valori, apoi doar la schimbare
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
    assert.strictEqual(cr.layers.get(r.oil).uniforms.u_val[2], 0, 'B6: uleiul de la stanga');
    const k = cr.msgs.length;
    th.setTemps(4.2, 55);
    assert.strictEqual(cr.msgs.length, k, 'nimic nou de trimis');
    th.setTemps(null, null);
    assert.strictEqual(cr.layers.get(r.ext).opts.visible, false);
    assert.strictEqual(cr.layers.get(r.oil).opts.visible, false);
    // fontul are gradul; variantele fara temperaturi nu au randul
    assert.ok(require('../apps/av_cluster/barlow').sizes[0].glyphs[176]);
    assert.ok(!new Theme(new FakeCR(), { variant: 'b5', now: () => 0 }).build().refs.temps);
    // linia: plina albastra in stanga, gri in dreapta, transparenta in afara
    const bar = S.js.bar({ u_size: [180, 12], u_val: [0.5, 1, 0, 0], u_color: [0.31, 0.64, 1, 1] });
    assert.deepStrictEqual(bar(40, 6).slice(0, 3), [0.31, 0.64, 1]);
    assert.ok(bar(150, 6)[0] > 0.2 && bar(150, 6)[2] < 0.4);
    assert.ok(bar(0.2, 0.2)[3] < 0.1, 'colt rotunjit');
});

test('B7: harta in stanga pe tot ecranul (masina in stanga camerei), contur negru, viteza si consumul in dreapta', () => {
    const v = L.VARIANTS.b7, m = v.map;
    assert.strictEqual(L.stripY(v), 720);
    assert.deepStrictEqual([m.x, m.w, m.h], [0, 1288, 720]);
    const c = L.srcCrop(m.w, m.h, m.biasY, m.biasX), carX = m.x + (L.MAP_SRC.w / 2 - c.src_x) * m.w / c.src_w;
    assert.ok(carX < L.CAMERA[0] - 60, 'masina la x ' + carX);
    Object.keys(v.gauges).forEach((k) => assert.ok(v.gauges[k].box.x >= m.x + m.w, k + ' pe negru'));
    assert.ok(v.cons.value.x >= m.x + m.w);
    assert.strictEqual(v.card, 'left');
    const t = make('b7'), u = t.cr.layers.get(t.th.refs.bg).uniforms;
    assert.deepStrictEqual(u.u_opt, [1, 1, 0, 0]);
    const bg = S.js.bg(Object.assign({}, u, { u_shape: [m.r, m.vig, 720, 1] }));   // harta venita
    assert.strictEqual(bg(1288, 300)[0], 0, 'conturul hartii negru');
    assert.ok(bg(640, 300)[3] < 0.01, 'harta se vede');
    assert.ok(bg(2, 300)[3] < 0.5, 'fara vigneta pe marginea panelului');
    assert.strictEqual(bg(1600, 300)[3], 1, 'dreapta neagra');
    const t5 = make('b5');
    assert.deepStrictEqual(t5.cr.layers.get(t5.th.refs.bg).uniforms.u_opt, [0, 0, 0, 0]);
});

test('B8: linia COMFORT / P libera (gaura + cutout), marginea M la coltul ei, viteza centrata', () => {
    const v = L.VARIANTS.b8, f = v.free;
    assert.deepStrictEqual([f.x, f.y, f.w, f.h], [1190, 660, 260, 60]);
    assert.ok(L.slantX(v, 660) < f.x && L.slantX(v, 720) < f.x, 'marginea M in stanga zonei libere');
    assert.ok(Math.abs(L.slantX(v, 672) - 1160) < 3, 'marginea la y 672: ' + L.slantX(v, 672));
    const m = v.map, c0 = L.srcCrop(m.w, m.h, m.biasY, m.biasX), carX = m.x + (L.MAP_SRC.w / 2 - c0.src_x) * m.w / c0.src_w;
    assert.ok(Math.abs(carX - L.slantX(v, 360) / 2) < 40, 'ruta la mijlocul hartii vizibile: ' + carX);
    assert.ok(L.slantX(v, 0) <= m.x + m.w, 'harta pana la margine');
    const sp = v.gauges.speed.num;
    assert.strictEqual(sp.align, 1);
    assert.deepStrictEqual([sp.y, sp.h], [301, 128], 'viteza (0.8.2: cu 20% mai mica, acelasi centru ca in Figma 45:2)');
    assert.ok(v.temps.ext.y < v.temps.oil.y && v.temps.oil.y < sp.y, 'temperatura, apoi uleiul, deasupra vitezei');
    const t = make('b8'), u = t.cr.layers.get(t.th.refs.bg).uniforms;
    assert.deepStrictEqual(u.u_hole2, [1190, 660, 260, 60]);
    const c = t.cr.cutouts.get('panel 2');
    assert.ok(c && c.x === 1190 && c.y === 660 && c.w === 260 && c.h === 60, 'cutout peste harta');
    const bg = S.js.bg(Object.assign({}, u, { u_shape: [v.map.r, v.map.vig, 720, 1] }));
    assert.ok(bg(1300, 700)[3] < 0.01, 'zona libera');
    assert.strictEqual(bg(1600, 650)[3], 1, 'restul benzii acoperit');
    assert.strictEqual(bg(1300, 650)[3], 1, 'deasupra zonei negru');
    t.th.stop();
    assert.ok(!t.cr.cutouts.get('panel 2'), 'cutout scos la oprire');
});
test('B8 0.7.5: temperaturile si linia turatiei la 40 px de viteza, nimic in coltul curbat al bordului (x 1775+, y < 125)', () => {
    const v = L.VARIANTS.b8, E = v.temps.ext, O = v.temps.oil;
    // cifrele vitezei: num.y + 0.1125 h ... num.y + 0.92 h (randarea reala: 303-432 la y 285, h 160)
    const sp = v.gauges.speed.num, top = Math.round(sp.y + 0.1125 * sp.h), bot = Math.round(sp.y + 0.92 * sp.h);
    assert.strictEqual(top - (O.y + O.h), 40, 'uleiul -> viteza');
    const kmh = v.gauges.speed.label;
    assert.ok(kmh.text === 'km/h' && kmh.align === 'right' && kmh.x + kmh.w === 1823, 'km/h sub viteza, aliniat la dreapta (0.8.3)');
    assert.strictEqual(kmh.y - bot, 8, 'viteza -> km/h');
    assert.strictEqual(v.rpmBar.y - (kmh.y + kmh.h), 20, 'km/h -> linia turatiei');
    assert.strictEqual(v.gauges.rpm.box.y, v.rpmBar.y, 'cipul turatiei pe linie');
    assert.ok(v.clock.y > v.rpmBar.y + v.rpmBar.h, 'data sub linie');
    assert.ok(E.y >= 125 && O.y >= 125, 'temperatura iese din coltul curbat');
});

test('B8 0.7.0 (Figma): turatia ca linie sub viteza, data si ora, "-2 °C", uleiul verde, randul de jos cu turatia prima', () => {
    const T = require('../apps/av_cluster/turn');
    assert.strictEqual(T.dateRO(Date.UTC(2026, 11, 8, 11, 30)), 'Tuesday, 08.12.2026 13:30');
    assert.strictEqual(T.dateRO(Date.UTC(2026, 6, 4, 21, 5)), 'Sunday, 05.07.2026 00:05', 'ora de vara, dupa miezul noptii');
    assert.strictEqual(L.bottomText(611, 2200, 7.4, null, 'rpm'), '2.2   611 km   7.4 l');
    assert.strictEqual(L.bottomText(611, 2200, 7.4, null), '611 km     2.2     7.4 l', 'B5/B6 la fel ca inainte');
    assert.strictEqual(L.bottomText(611, 2200, 7.4, null, 'rpm', 51.6), '2.2   611 km  52%   7.4 l', '0.8.6: rezervorul langa autonomie');
    assert.strictEqual(L.bottomText(null, null, null, null, 'rpm', 40), '40%');
    const fw = realArt.turnFonts().small, vb8 = L.VARIANTS.b8;
    assert.ok(fw.width(L.bottomText(1050, 2200, 12.4, null, 'rpm', 100), vb8.info.em) <= vb8.info.right - (vb8.free.x + vb8.free.w), 'cel mai lung rand de jos nu intra in zona BMW libera');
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
    assert.strictEqual(L.VARIANTS.b8.gauges.rpm.slant, undefined, 'fara linia turatiei pe margine');
    assert.strictEqual(cr.layers.get(th.refs.clock).text, 'Tuesday, 08.12.2026 13:30');
    now += 60000; th.tick();
    assert.strictEqual(cr.layers.get(th.refs.clock).text, 'Tuesday, 08.12.2026 13:31');
    const bar = cr.layers.get(th.refs.rpmBar);
    assert.strictEqual(bar.opts.visible, false);
    now += 1000; th.setValues(50, 2200);
    assert.ok(bar.opts.visible !== false && Math.abs(bar.uniforms.u_val[0] - 0.44) < 0.01);
    assert.strictEqual(bar.uniforms.u_val[2], 1, 'de la dreapta');
    const fb = S.js.bar(Object.assign({}, bar.uniforms, { u_size: [298, 12] }));
    assert.deepStrictEqual(fb(290, 6).slice(0, 3), [1, 1, 1], 'plina in dreapta');
    assert.ok(fb(10, 6)[0] < 0.3, 'goala in stanga');
    th.setTemps(-2, 92);
    assert.strictEqual(cr.layers.get(th.refs.temps.oil).uniforms.u_val[2], 1, 'uleiul tot de la dreapta (0.8.4)');
    assert.deepStrictEqual(bar.uniforms.u_color, [1, 1, 1, 1]);
    now += 1000; th.setValues(50, 4600);
    assert.deepStrictEqual(bar.uniforms.u_color, [0.86, 0.20, 0.17, 1], 'rosie de la 4400');
    th.setTemps(-2, 90);
    assert.strictEqual(cr.layers.get(th.refs.temps.ext).text, '-2 °C');
    assert.deepStrictEqual(u.u_rev, [0, 0, 0, 0]);
});

test('B8 0.8.19: butonul BC - cardul presiunii, al consumului, nimic (doar BAR_FS + imagini)', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build(), r = th.refs.bc;
    assert.ok(r && r.card);
    const L_ = (ref) => cr.layers.get(ref), vis = (m) => Object.keys(r.t[m]).every((k) => L_(r.t[m][k]).opts.visible === true);
    // niciun shader nou: tot ce deseneaza cercul e BAR_FS (merge in masina) sau imagine
    r.dots.forEach((ref) => assert.strictEqual(L_(ref).opts.fs, S.BAR_FS));
    assert.strictEqual(L_(r.car).kind, 'image'); assert.strictEqual(L_(r.card).kind, 'image');
    assert.strictEqual(L_(r.card).opts.visible, false);
    th.setCons(7.4, null); th.setRange(611); th.setAvgSpeed(58.3);
    th.setTyres([2.4, 2.4, 2.5, 2.1], [2.5, 2.5, 2.7, 2.7]);
    th.setBc(1);
    assert.deepStrictEqual([L_(r.card).opts.x, L_(r.card).opts.y, L_(r.card).opts.w, L_(r.card).opts.h, L_(r.card).opts.visible], [1051, 224, 324, 318, true], 'acelasi loc ca cardul media');
    assert.ok(L_(r.car).opts.visible && L_(r.dots[0]).opts.visible);
    assert.strictEqual(L_(r.car).pixels.length, 64 * 130 * 4, 'conturul desenat de noi (repo public)');
    assert.deepStrictEqual(r.dots.map((d) => L_(d).uniforms.u_color[0]), [0.53, 0.53, 1, 0.9], 'verde, verde, galben (0.2 sub), rosu (0.6 sub)');
    assert.ok(vis(1));
    assert.strictEqual(L_(r.t[1].rr).text, '2.1');
    th.setBc(2);
    assert.ok(vis(2) && !Object.keys(r.t[1]).some((k) => L_(r.t[1][k]).opts.visible));
    assert.ok(!L_(r.car).opts.visible && L_(r.card).opts.visible);
    assert.strictEqual(L_(r.t[2].cons).text, '7.4');
    assert.strictEqual(L_(r.t[2].inst).text, '--', '0.8.5: consumul instantaneu in locul autonomiei');
    th.setInstCons(L.instCons(3.6, 60));
    assert.strictEqual(L_(r.t[2].inst).text, '6.0');
    th.setInstCons(L.instCons(0.9, 0));
    assert.strictEqual(L_(r.t[2].inst).text, '0.9 l/h', 'pe loc: l/h');
    assert.strictEqual(L_(r.t[2].speed).text, '58 km/h');
    // contorul de injectie: 16 biti, ritmul pe cel putin o secunda, 0 cand nu se mai schimba
    const fl = new L.FuelFlow();
    fl.feed(65000, 0); fl.feed(65250, 500); fl.feed(36, 1000);
    assert.strictEqual(fl.rate, 572, 'trece peste 65535');
    assert.ok(Math.abs(fl.lph(1000) - 572 * 0.0036) < 1e-9);
    assert.strictEqual(fl.lph(5000), 0, 'motorul oprit');
    fl.feed(100, 9000);
    assert.strictEqual(fl.total, 572, 'dupa o pauza nu numara saltul');
    assert.strictEqual(L.instCons(null, 50), null);
    th.setBc(3);
    assert.ok(![r.card, r.car].some((ref) => L_(ref).opts.visible), 'al patrulea pas: nimic');
    assert.ok(!Object.keys(r.t[2]).some((k) => L_(r.t[2][k]).opts.visible));
    // datele masinii
    assert.deepStrictEqual(L.tyresOf({ actualValuePressureTyreFLH: 24, actualValuePressureTyreFRH: 65535, actualValuePressureTyreRLH: '25' }, 'actualValuePressureTyre'), [2.4, null, 2.5, null]);
    assert.strictEqual(L.avgSpeedOf({ speedAverage1BC1: 583 }), 58.3);
    assert.strictEqual(L.avgSpeedOf({ speedAverage1BC1: 65535 }), null);
    assert.strictEqual(L.tyreState(null, 2.5), 0);
    // 0.8.20: galben = alta decat recomandata (si peste), rosu = alarma (0.4 sub) sau scade fata de perechea de pe axa
    assert.deepStrictEqual([2.5, 2.6, 2.7, 2.3, 2.1, 2.4].map((p) => L.tyreState(p, 2.5)), [1, 1, 2, 2, 3, 1]);
    assert.strictEqual(L.tyreState(2.4, null), 1);
    assert.deepStrictEqual(L.tyreStates([2.4, 2.4, 1.7, 2.9], [2.5, 2.5, 2.5, 2.5]), [1, 1, 3, 2]);
    assert.deepStrictEqual(L.tyreStates([2.8, 2.8, 2.8, 2.8], [2.5, 2.5, 2.5, 2.5]), [2, 2, 2, 2], 'calde: peste, galben, nu alarma');
    assert.deepStrictEqual(L.tyreStates([2.3, 2.6, 2.5, 2.5], [2.5, 2.5, 2.5, 2.5]), [3, 1, 1, 1], 'FS scade fata de FD');
    assert.deepStrictEqual(L.tyreStates([2.6, 2.9, 2.5, 2.5], [2.5, 2.5, 2.5, 2.5]), [1, 2, 1, 1], 'mai jos decat perechea dar peste recomandata: nu');
    assert.deepStrictEqual(L.tyreStates([null, 2.4, 2.5, 2.5], [2.5, 2.5, 2.5, 2.5]), [0, 1, 1, 1]);
    // discul BAR_FS cu w = h e un cerc plin
    const f = S.js.bar({ u_size: [346, 346], u_val: [1, 1, 0, 0], u_color: [1, 1, 1, 1] });
    assert.deepStrictEqual(f(173, 173), [1, 1, 1, 1]);
    assert.ok(f(5, 5)[3] === 0 && f(173, 1)[3] > 0.4);
    assert.ok(!new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build().refs.bc, 'doar B8');
});

test('B8 0.8.7: limita de viteza de la camera (TrafficSignRecognitionFrontCamera), semnul langa viteza', () => {
    const ev = (signs, unit) => ({ extendedQualifier: 'NORMAL_OPERATION_MODE', trafficSignRecognition: { version: 98, numberSigns: signs.length, speedLimitUnit: unit || 'KM_H' }, trafficSign: signs });
    assert.strictEqual(L.limitOf(ev([{ timestamp: 1, value: 50, type: 'SPEED_LIMIT' }])), 50, 'ca in masina, 09.12.2026');
    assert.strictEqual(L.limitOf(ev([{ value: 0, type: 'NO_PASSING' }, { value: 30, type: 'SPEED_LIMIT' }])), 30);
    assert.strictEqual(L.limitOf(ev([{ value: 50, type: 'SPEED_LIMIT_END' }])), 0, 'sfarsitul limitei');
    assert.strictEqual(L.limitOf(ev([{ value: 50, type: 'SPEED_LIMIT' }], 'MPH')), undefined);
    assert.strictEqual(L.limitOf(ev([{ value: 0, type: 'SPEED_LIMIT' }])), undefined);
    // 0.8.8 (logul din masina): toate semnele, locuri goale, placute, cea mai recenta / apropiata
    const U = { timestamp: 4294967295, value: 255, type: 'SIGNAL_UNFILLED', firstSupplementalType: 'SIGNAL_UNFILLED', timestampSec: 4294967295, location: { x: 0 } };
    const S = (type, value, t, x, sup) => ({ type, value, timestampSec: t, firstSupplementalType: sup || 'SIGNAL_UNFILLED', location: { x } });
    assert.strictEqual(L.limitOf(ev([S('GIVE_WAY', 0, 2470, 3.8), S('ROUNDABOUT_SIGN', 0, 2470, 3.3, 'GENERIC_SUPPLEMENTAL'), U, U])), undefined, 'fara limita: ramane cea veche');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 30, 2470, 5), S('SPEED_LIMIT', 50, 2474, 9), U])), 50, 'cea mai recenta');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 70, 2474, 30), S('SPEED_LIMIT', 50, 2474, 9)])), 50, 'cea mai apropiata');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 40, 2474, 5, 'GENERIC_SUPPLEMENTAL'), S('SPEED_LIMIT', 60, 2470, 8)])), 60, 'fara placuta');
    assert.strictEqual(L.limitOf(ev([S('END_OF_ALL_RESTRICTIONS', 0, 2480, 5), S('SPEED_LIMIT', 60, 2470, 8)])), 0);
    assert.strictEqual(L.limitOf(ev([S('WITHDRAWAL_SPEED_LIMIT_3_DIGITS', 0, 2480, 5)])), 0, '0.8.10: asa vine in masina');
    assert.strictEqual(L.limitOf(ev([S('GENERAL_WITHDRAWAL', 0, 2480, 5)])), 0, '0.8.11: sfarsitul tuturor restrictiilor');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 5, 2480, 5)])), undefined, '0.8.12: 5 km/h (curte) ignorat');
    assert.strictEqual(L.limitOf(ev([S('SPEED_LIMIT', 20, 2480, 5)])), 20);
    assert.strictEqual(L.limitOf(ev([S('NO_PASSING_SIGN_END', 0, 2480, 5)])), undefined, 'sfarsitul interzicerii depasirii nu e limita');
    assert.strictEqual(L.limitOf(ev([S('DS_SLIPPERY_ROAD', 0, 2480, 5), S('MOTORWAY_START_OF', 0, 2480, 6)])), undefined);
    const b = L.signsBrief(ev([Object.assign(S('SPEED_LIMIT', 40, 2470, 12.34), { position: { right: true }, location: { x: 12.34, y: -8.06 } }), U]));
    assert.strictEqual(b, 'SPEED_LIMIT 40 [D x12.3 y-8.1 t2470]');
    assert.strictEqual(L.limitOf(null), undefined);
    assert.deepStrictEqual(L.signTypesOf(ev([{ type: 'SPEED_LIMIT' }, {}])), ['SPEED_LIMIT', '?']);
    // 0.8.33: limita e scoasa de pe ecran (off); fara semn, nici cifre colorate. Restul testului, cu ea pornita
    const c0 = new FakeCR(), t0 = new Theme(c0, { variant: 'b8', now: () => 0 }).build();
    assert.ok(L.VARIANTS.b8.limit.off && !t0.refs.limit, 'fara semn pe ecran');
    t0.setValues(130, 2000); t0.setLimit(50);
    assert.deepStrictEqual(c0.layers.get(t0.refs.speed.nums.num).uniforms.u_color, L.VARIANTS.b8.gauges.speed.num.color || [1, 1, 1, 1], 'nici rosu');
    L.VARIANTS.b8.limit.off = false;
    let now = 0;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => now }).build(), r = th.refs.limit;
    assert.ok(r && r.sign && r.num);
    assert.strictEqual(cr.layers.get(r.sign).kind, 'image', 'fara shader nou');
    assert.strictEqual(cr.layers.get(r.sign).opts.visible, false);
    th.setLimit(50);
    assert.ok(cr.layers.get(r.sign).opts.visible && cr.layers.get(r.num).opts.visible);
    assert.strictEqual(cr.layers.get(r.num).text, '50');
    const k = cr.msgs.length; th.setLimit(50); assert.strictEqual(cr.msgs.length, k, 'nimic nou');
    // 0.8.9: cifrele vitezei galbene pana la 10 peste, rosii de la 11 peste
    assert.deepStrictEqual([49, 50, 51, 60, 60.4, 61, null].map((v) => L.overLimit(v, 50)), [0, 0, 1, 1, 1, 2, 0]);
    assert.strictEqual(L.overLimit(90, null), 0, 'fara limita: normal');
    const num = () => cr.layers.get(th.refs.speed.nums.num).uniforms.u_color, K8 = L.VARIANTS.b8.limit;
    now += 1000; th.setValues(55, 1500); assert.deepStrictEqual(num(), K8.yellow);
    now += 1000; th.setValues(62, 1500); assert.deepStrictEqual(num(), K8.red);
    th.setLimit(70); assert.deepStrictEqual(num(), [1, 1, 1, 1], 'sub noua limita: alb');
    th.setLimit(50);
    th.setLimit(null);
    assert.deepStrictEqual(num(), [1, 1, 1, 1], 'fara limita: alb');
    assert.strictEqual(cr.layers.get(r.sign).opts.visible, false);
    const K = L.VARIANTS.b8.limit, sp = L.VARIANTS.b8.gauges.speed.num;
    assert.ok(K.x > L.VARIANTS.b8.bc.card.x + L.VARIANTS.b8.bc.card.w && K.x + K.d < 1585, 'intre cardul BC si cifrele vitezei (3 cifre de la x ~1590)');
    assert.ok(Math.abs((K.y + K.d / 2) - (sp.y + sp.h * 0.52)) < 6, 'centrat pe cifre');
    assert.ok(!new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build().refs.limit, 'doar B8');
    L.VARIANTS.b8.limit.off = true;
});
test('B8 0.8.14: autonomia galbena sub 100 km, rosie sub 50, restul randului alb, aceeasi pozitie', () => {
    assert.deepStrictEqual([null, 100, 99.4, 50, 49.6, 49.4, 0].map(L.rangeWarn), [0, 0, 1, 1, 1, 2, 2]);
    [[611, 2200, 7.4, null, 'rpm', 51.6], [86, null, 7.4, null, 'rpm', 20], [42, 2200, null, null, 'rpm', null],
        [null, 2200, 7.4, null, 'rpm', 40], [611, 2200, 7.4, 'SPORT'], [86, null, null, null, 'rpm', null]].forEach((a) => {
        const p = L.bottomParts.apply(null, a);
        assert.strictEqual(p.pre + p.preSep + p.mid + p.postSep + p.post, L.bottomText.apply(null, a), JSON.stringify(a));
        [p.pre, p.mid, p.post].forEach((x) => assert.strictEqual(x, x.trim(), 'fara spatii la capete'));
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
    assert.ok(!(b6.refs.info && b6.refs.info.mid), 'doar B8');
});
test('B8 0.8.15: umbra centrata pe cardul de viraj, doar cand e cardul', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build(), sd = L.VARIANTS.b8.shade;
    const o = () => cr.layers.get(th.refs.shade).opts;
    assert.strictEqual(o().visible, false, 'fara card (Waze): fara umbra');
    th.setTurn({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm', road: 'Bulevardul Aviatorilor' }, { travelS: 1560, distM: 18200 });
    assert.strictEqual(o().visible, true);
    th.setTurn(null, null);
    assert.strictEqual(o().visible, false);
    const R = L.VARIANTS.b8.turn, cx = sd.x + sd.w / 2, cy = sd.y + sd.h / 2;
    assert.ok(Math.abs(cx - 274) < 70 && cx < R.x + R.w, 'centrul umbrei pe card (continut x ~78-470), nu la dreapta lui');
    assert.ok(Math.abs(cy - 375) < 20, 'sus-jos pe card (y ~285-465)');
    assert.ok(new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build().refs.shade, 'B6 ramane ca inainte');
});
test('B8 0.8.16: depasirea interzisa de la camera, in stanga limitei (fara limita, pe locul ei)', () => {
    const ev = (signs) => ({ trafficSignRecognition: { speedLimitUnit: 'KM_H' }, trafficSign: signs });
    const S = (type, t, x, sup) => ({ type, value: 0, timestampSec: t, firstSupplementalType: sup || 'SIGNAL_UNFILLED', location: { x } });
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_SIGN', 10, 8)])), true);
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING', 10, 8)])), true);
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_SIGN_END', 10, 8)])), false, 'vazut in masina');
    assert.strictEqual(L.noPassOf(ev([S('GENERAL_WITHDRAWAL', 10, 8)])), false);
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_TRUCKS', 10, 8)])), undefined, 'doar pentru camioane: nu');
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_SIGN', 10, 8, 'GENERIC_SUPPLEMENTAL')])), undefined, 'cu placuta: nu');
    assert.strictEqual(L.noPassOf(ev([S('NO_PASSING_SIGN_END', 9, 8), S('NO_PASSING_SIGN', 12, 30)])), true, 'cel mai recent');
    assert.strictEqual(L.noPassOf(ev([S('SPEED_LIMIT', 10, 8), S('GIVE_WAY', 10, 4)])), undefined);
    assert.strictEqual(L.noPassOf(null), undefined);
    assert.strictEqual(L.limitOf(ev([Object.assign(S('SPEED_LIMIT', 10, 8), { value: 50 }), S('NO_PASSING_SIGN', 11, 8)])), 50, 'limita ramane');
    // 0.8.32: scos de pe ecran (cerut); semnalul ramane doar citit, in log
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build();
    assert.ok(!L.VARIANTS.b8.noPass && !th.refs.noPass, 'fara semn pe ecran');
    const k = cr.msgs.length; th.setNoPass(true); assert.strictEqual(cr.msgs.length, k, 'nimic trimis');
});
test('B8 0.8.17: fara CarPlay fereastra ramane inchisa si apare textul', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build();
    const bg = () => cr.layers.get(th.refs.bg).uniforms.u_shape[3], txt = () => cr.layers.get(th.refs.noPhone).opts;
    assert.strictEqual(txt().visible, false);
    assert.strictEqual(cr.layers.get(th.refs.noPhone).text, 'Connect your phone to CarPlay');
    cr.emit('host', 'map', { into: 'panel', shown: 1 });
    assert.strictEqual(bg(), 1, 'nu se stie: ca inainte');
    th.setPhone(false);
    assert.strictEqual(bg(), 0, 'fara telefon: inchisa');
    assert.strictEqual(txt().visible, true);
    const k = cr.msgs.length; th.setPhone(false); assert.strictEqual(cr.msgs.length, k, 'nimic nou');
    th.cardVis = true; th._noPhoneVis(); assert.strictEqual(txt().visible, false, 'nu sub cardul de viraj (navigatia BMW)');
    th.cardVis = false; th._noPhoneVis(); assert.strictEqual(txt().visible, true);
    th.setPhone(true);
    assert.strictEqual(bg(), 1); assert.strictEqual(txt().visible, false);
    const P = L.VARIANTS.b8.noPhone;
    assert.ok(P.x + P.w <= L.slantX(L.VARIANTS.b8, P.y), 'in stanga marginii M');
    const t6 = new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build();
    t6.setPhone(false); assert.ok(!t6.refs.noPhone, 'doar B8');
});
const TINY_JPG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD9IK+Z/wDgop/zJ/8A3EP/AG2r4jr5l/4KL/8AMnf9xD/22r+WOCPB/wD4yjD/AO3fz/8ALr+5L/p4f1F9KTwG/wCNE5v/AMKP/QP/AMuf+oqh/wBPT7eor8h6K/oH/iD/AP1Hf+Uv/uh/j/8A8QG/6mP/AJR/+6n/2Q==';
test('0.8.18: media - textele, timpul, titlul pe doua randuri, volumul', () => {
    const M = require('../apps/av_cluster/media');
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
    assert.strictEqual(M.newestCover({ readdirSync: () => { throw new Error('nu'); } }, '/c'), null);
});

test('0.8.18: jpeg - decodeaza baseline 4:2:0, reduce si taie', () => {
    const J = require('../apps/av_cluster/jpeg');
    // 24 x 16: stanga rosu-galben, dreapta albastru inchis; sus mai luminos (PIL, calitate 95, 4:2:0)
    const img = J.decode(Buffer.from(TINY_JPG, 'base64'));
    assert.strictEqual(img.width, 24); assert.strictEqual(img.height, 16); assert.strictEqual(img.data.length, 24 * 16 * 4);
    const px = (x, y) => Array.from(img.data.slice((y * 24 + x) * 4, (y * 24 + x) * 4 + 4));
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 12);
    assert.ok(near(px(2, 2), [255, 200, 60, 255]), 'stanga sus ' + px(2, 2));
    assert.ok(near(px(21, 13), [0, 40, 60, 255]), 'dreapta jos ' + px(21, 13));
    const s = J.scaleCrop(img, 4, 4);   // taiat la centru: 16 x 16
    assert.strictEqual(s.length, 64);
    assert.ok(s[0] > 200 && s[12] < 40, 'stanga rosie, dreapta fara rosu');
    assert.throws(() => J.decode(Buffer.from('nu e jpeg')), /nu e JPEG/);
    const M = require('../apps/av_cluster/media');
    const c = M.coverPixels(img, 32, 18, 6, J.scaleCrop);
    // 0.8.21: logo patrat -> incadrat intreg pe culoarea cardului, nu taiat
    const sq = { width: 10, height: 10, data: Buffer.alloc(400, 255) };
    const f = M.coverPixels(sq, 32, 18, 0, J.scaleCrop, [10, 13, 18, 255]);
    assert.deepStrictEqual(Array.from(f.slice((9 * 32 + 2) * 4, (9 * 32 + 2) * 4 + 4)), [10, 13, 18, 255], 'margine: culoarea cardului');
    assert.deepStrictEqual(Array.from(f.slice((9 * 32 + 16) * 4, (9 * 32 + 16) * 4 + 4)), [255, 255, 255, 255], 'mijloc: logo-ul');
    assert.strictEqual(M.newestCover({ readdirSync: () => ['a.jpg', 'b.png'], statSync: (p) => ({ mtime: new Date(p.endsWith('png') ? 9 : 1), size: 1 }) }, '/c', true).path, '/c/b.png');
    assert.strictEqual(c[3], 0, 'coltul rotunjit e transparent'); assert.strictEqual(c[(9 * 32 + 16) * 4 + 3], 255);
});

test('0.8.25: radio - numele postului de pe orice rand (nu frecventa); fisierele noi din mediaramdisk (fara covers/)', () => {
    const M = require('../apps/av_cluster/media');
    const g = M.metaOf({ firstLineText: '94.8 MHz', secondLineText: '94.8 MHz', thirdLineText: 'GUERILLA' }, { uiType: 'THREE_ROWS_TEXT' });
    assert.ok(g.radio && g.title === 'GUERILLA' && g.freq === '94.8', JSON.stringify(g));
    assert.strictEqual(M.metaOf({ firstLineText: '94.8 MHz', secondLineText: 'Ascultati 94.8 MHz', thirdLineText: 'GUERILLA' }, { uiType: 'THREE_ROWS_TEXT' }).title, 'GUERILLA');
    assert.strictEqual(M.metaOf({ firstLineText: '90.8 MHz', secondLineText: 'MAGIC FM BUCUREST', thirdLineText: 'Hit-uri' }, { uiType: 'THREE_ROWS_TEXT' }).title, 'MAGIC FM BUCUREST');
    assert.strictEqual(M.metaOf({ firstLineText: '94.8 MHz', secondLineText: '' }, { uiType: 'THREE_ROWS_TEXT' }).title, '94.8 MHz', 'fara nume: frecventa');
    const R = '/var/cache/mediaramdisk', tree = { [R]: ['covers', 'radio', 'x.txt'], [R + '/covers']: ['c.jpg'], [R + '/radio']: ['slides'], [R + '/radio/slides']: ['s1.jpg', 'old.jpg'] };
    const times = { [R + '/x.txt']: 50, [R + '/covers/c.jpg']: 500, [R + '/radio/slides/s1.jpg']: 300, [R + '/radio/slides/old.jpg']: 10 };
    const fsF = { readdirSync: (d) => { if (!tree[d]) throw new Error('ENOENT'); return tree[d]; },
        statSync: (p) => ({ isDirectory: () => !!tree[p], mtime: new Date(times[p] || 0), size: 1234 }) };
    assert.deepStrictEqual(M.newFiles(fsF, R, 40, 2).map((f) => f.path), [R + '/radio/slides/s1.jpg', R + '/x.txt']);
    assert.deepStrictEqual(M.newFiles(fsF, R, 40, 1).map((f) => f.path), [R + '/x.txt'], 'adancimea');
});

test('0.8.25: imaginile predefinite ale posturilor (data/radio/): dupa nume (continut), apoi frecventa; radio_img.js e la zi', () => {
    const R = require('../apps/av_cluster/radio_find');
    assert.deepStrictEqual(R.keyOf('Kiss FM'), { name: 'KISSFM' });
    assert.deepStrictEqual(R.keyOf('94.8'), { freq: '94.8' });
    assert.deepStrictEqual(R.keyOf('104,20'), { freq: '104.2' });
    const list = [{ file: 'GUERILLA.jpg', name: 'GUERILLA' }, { file: 'Radio.png', name: 'RADIO' }, { file: '90.8.jpg', freq: '90.8' }, { file: 'Kiss FM.png', name: 'KISSFM' }];
    assert.strictEqual(R.find(list, 'RADIO GUERILLA', '94.8').file, 'GUERILLA.jpg', 'cel mai lung nume care se potriveste');
    assert.strictEqual(R.find(list, 'Kiss-FM', '96.1').file, 'Kiss FM.png', 'fara spatii, semne, litere mari');
    assert.strictEqual(R.find(list, 'MAGIC FM BUCUREST', '90.8').file, '90.8.jpg', 'dupa frecventa');
    assert.strictEqual(R.find(list, 'EUROPA FM', '106.7'), null);
    // 0.8.28: numele scurte doar ca un cuvant; "FM" poate lipsi pe iDrive
    const l2 = [{ file: 'ZU', name: 'ZU' }, { file: 'DIGI FM', name: 'DIGIFM' }, { file: 'DIGI24 FM', name: 'DIGI24FM' }, { file: 'ROMANTIC FM', name: 'ROMANTICFM' }, { file: 'PRO FM', name: 'PROFM' }];
    assert.strictEqual(R.find(l2, 'RADIO ZU', '89.0').file, 'ZU');
    assert.strictEqual(R.find(l2, 'BUZAU FM', '1'), null, 'ZU nu in BUZAU');
    assert.strictEqual(R.find(l2, 'DIGI 24', '1').file, 'DIGI24 FM');
    assert.strictEqual(R.find(l2, 'DIGI FM', '1').file, 'DIGI FM');
    assert.strictEqual(R.find(l2, 'DIGI24 FM', '1').file, 'DIGI24 FM', 'nu DIGI FM');
    assert.strictEqual(R.find(l2, 'ROMANTIC', '1').file, 'ROMANTIC FM');
    assert.strictEqual(R.find(l2, 'PRO', '1'), null, 'PRO (3 litere) nu se potriveste fara FM');
    assert.strictEqual(R.find(l2, 'PRO FM', '1').file, 'PRO FM');
    const r = require('child_process').spawnSync(process.execPath, [require('path').join(__dirname, '..', 'scripts', 'radio.js'), '--check'], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, (r.stderr || '') + (r.stdout || ''));
    assert.ok(Array.isArray(require('../apps/av_cluster/radio_img')));
});

test('0.8.27: radio cu logo si coperta: logo-ul pe card, fundalul din coperta; scriptul le grupeaza pe post', () => {
    let t = 1000;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => t }).build();
    th.setMedia({ show: true, title: 'GUERILLA', radio: true, freq: '94.8', unit: 'MHz' });
    const r = th.refs.media, vis = (ref) => cr.layers.get(ref).opts.visible;
    const cover = { width: 32, height: 18, data: Buffer.alloc(32 * 18 * 4) }, logo = { width: 20, height: 20, data: Buffer.alloc(20 * 20 * 4) };
    for (let k = 0; k < 32 * 18; k++) { cover.data[k * 4] = 250; cover.data[k * 4 + 3] = 255; }       // rosu
    for (let k = 0; k < 20 * 20; k++) { logo.data[k * 4 + 2] = 250; logo.data[k * 4 + 3] = 255; }     // albastru
    th.setCover(cover, logo);
    assert.ok(vis(r.logo) && vis(r.bg) && !vis(r.cover) && !vis(r.phCover) && vis(r.label));
    const lp = cr.layers.get(r.logo).pixels, bp = cr.layers.get(r.bg).pixels, Bg = L.VARIANTS.b8.media.bg;
    const o = (72 * 144 + 72) * 4, ob = ((300 - Bg.y) * Bg.w + 200) * 4;
    assert.ok(lp[o + 2] > 200 && lp[o] < 50, 'logo-ul pe card');
    assert.ok(bp[ob] > 100 && bp[ob + 2] < 30, 'fundalul din coperta');
    th.setCover(null, logo); assert.ok(vis(r.logo) && vis(r.bg), 'doar logo: si fundalul din logo');
    // un nume lung (doua randuri) sub logo coboara frecventa, ca sa nu se suprapuna
    const y1 = cr.layers.get(r.label).opts.y;
    th.setMedia({ show: true, title: 'RADIO ROMANIA ACTUALITATI', radio: true, freq: '91.8', unit: 'MHz' });
    assert.ok(cr.layers.get(r.title[1]).text !== '' && cr.layers.get(r.label).opts.y === y1 + L.VARIANTS.b8.media.title.lh, 'frecventa sub al doilea rand');
    assert.ok(cr.layers.get(r.label).opts.y + 24 <= 224 + 318, 'inca in card');
    // scriptul: "X.png" = coperta, "X logo.png" = logo-ul lui X, intr-o singura intrare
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
    assert.ok(list.filter((e) => e.freq === '94.8')[0].logo === null, 'doar coperta (patrata)');
    const R = require('../apps/av_cluster/radio_find');
    assert.strictEqual(R.find(list, 'RADIO GUERILLA', '94.8'), g, 'numele bate frecventa');
    fs.writeFileSync(path.join(d, 'GUERILLA_logo.png'), png(30, 30, [9, 9, 9]));
    const dup = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'radio.js')],
        { encoding: 'utf8', env: Object.assign({}, process.env, { RADIO_DIR: d, RADIO_OUT: out }) });
    assert.ok(dup.status !== 0 && /al doilea logo/.test(dup.stderr), dup.stderr);
});

// 0.8.23: coperta AntenaPlay poate fi JPEG progresiv sau PNG (aici 40x24, gradientul r = 6x, g = 10y, b = 200 - 4x)
const PROG_JPG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wgARCAAYACgDASIAAhEBAxEB/8QAGAABAQEBAQAAAAAAAAAAAAAAAAUHBAj/xAAWAQEBAQAAAAAAAAAAAAAAAAAHBgn/2gAMAwEAAhADEAAAAfL9XSarTI5vV0mqPNebNeFq301RazIq1gea6oLFv//EABYQAAMAAAAAAAAAAAAAAAAAAAADBf/aAAgBAQABBQJMUTFExRMUTFExRMUTFExRMUTFExRMUTFExT//xAAcEQACAgMBAQAAAAAAAAAAAAAEIQAFAQYxEyP/2gAIAQMBAT8Bodm45Q7NxwLZvhhyhPJTlCeSnAjyfDDn/8QAGxEAAgMBAQEAAAAAAAAAAAAAAAUEITEDEyP/2gAIAQIBAT8BdvtsdvtsmPvvo7md7sdzO92TJnf20//EABUQAQEAAAAAAAAAAAAAAAAAAAAy/9oACAEBAAY/AoSlKUISlKUISl//xAAXEAADAQAAAAAAAAAAAAAAAAAAAfAQ/9oACAEBAAE/IZImiaJrHJEkTRNE0TRJEkTRNH//2gAMAwEAAgADAAAAEFQvXYvv/8QAFBEBAAAAAAAAAAAAAAAAAAAAIP/aAAgBAwEBPxBXde/9/8QAFxEBAAMAAAAAAAAAAAAAAAAAEAARIf/aAAgBAgEBPxA2dzpSzj//xAAYEAEBAAMAAAAAAAAAAAAAAAAAMQEhwf/aAAgBAQABPxCYy6UVFT5RERFTUVFRExFTX//Z';
const PAL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAACgAAAAYBAMAAAB6qqLzAAAAMFBMVEXMyECNyGrMh0CNh2o216Q2tKRRh5IYh7jMS0CNS2rMFECNFGpRS5IYS7hRFJIYFLi2SxnyAAAAXUlEQVR4nGP8z8DA8P8DAwPD3wswFgMTAxbARJkgyz24RXAWTSxiwmr7LBp58z4WwX8M79FsZ2D494CB4b0gwz9kv4PEGBje/96ApB0ixsAAVgLTfh7K+Eu+O9EBAMcfJkVawApsAAAAAElFTkSuQmCC';
test('0.8.23: copertile JPEG progresive (jpeg-js) si PNG (si cu paleta) se decodeaza; baseline-ul refuza progresivul', () => {
    const J = require('../apps/av_cluster/jpeg');
    const err = (img) => { let e = 0; for (let y = 0; y < 24; y++) for (let x = 0; x < 40; x++) { const o = (y * 40 + x) * 4; e += Math.abs(img.data[o] - x * 6) + Math.abs(img.data[o + 1] - y * 10) + Math.abs(img.data[o + 2] - (200 - x * 4)); } return e / 960 / 3; };
    const pj = J.decode(Buffer.from(PROG_JPG, 'base64'));
    assert.ok(pj.width === 40 && pj.height === 24 && pj.data.length === 40 * 24 * 4 && err(pj) < 5, 'progresiv: ' + err(pj));
    assert.throws(() => J.decodeBaseline(Buffer.from(PROG_JPG, 'base64')), /nesuportat \(SOF2\)/);
    const pp = J.decode(Buffer.from(PAL_PNG, 'base64'));
    assert.ok(pp.width === 40 && pp.height === 24 && err(pp) < 20 && pp.data[3] === 255, 'png cu paleta (16 culori, ca PIL): ' + err(pp));
    assert.throws(() => J.decode(Buffer.from('nimic de vazut aici')), /nu e JPEG/);
});

test('B8 0.8.26: emisiuni / piese fara coperta: dupa 4 s imaginea de artist (portocaliu), ca la muzica', () => {
    let t = 1000;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => t }).build();
    th.setMedia({ show: true, title: 'S18 E11 | Chefi la cutite', radio: false });
    th.setProgress({ elapsed: 16, total: 3600 });
    const r = th.refs.media, vis = (ref) => cr.layers.get(ref).opts.visible;
    th.tick();
    assert.ok(vis(r.title[0]) && !vis(r.phCover) && !vis(r.phBg), 'primele secunde: fara imagine (coperta poate veni)');
    t += 4000; th.tick();
    assert.ok(vis(r.card) && vis(r.phCover) && vis(r.phBg) && vis(r.title[0]) && vis(r.time) && vis(r.bar) && !vis(r.cover) && !vis(r.bg));
    const pc = cr.layers.get(r.phCover).pixels, o = (72 * 256 + 20) * 4;
    assert.ok(pc[o] > 150 && pc[o] > pc[o + 2] + 60, 'portocaliu in stanga imaginii');
    // vine o coperta: coperta
    th.setCover(require('../apps/av_cluster/jpeg').decode(Buffer.from(TINY_JPG, 'base64')));
    assert.ok(vis(r.cover) && vis(r.bg) && !vis(r.phCover) && !vis(r.phBg));
    th.setCover(null); th.setBc(1); assert.ok(!vis(r.phCover) && !vis(r.phBg));
});

test('B8 0.8.18/0.8.19: cardul media la pasul 0 al butonului BC, ascuns la presiune, consum si nimic', () => {
    const J = require('../apps/av_cluster/jpeg');
    let t = 0;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => t }).build();
    assert.ok(!th.refs.media, 'layerele doar la prima melodie');
    th.setMedia({ show: false, title: '' }); assert.ok(!th.refs.media);
    th.setMedia({ show: true, title: 'Mihail - Dorul - End Of Summer Session', radio: false });
    const r = th.refs.media, vis = (ref) => cr.layers.get(ref).opts.visible;
    assert.ok(vis(r.card) && vis(r.title[0]) && vis(r.title[1]));
    assert.strictEqual(cr.layers.get(r.title[0]).text + ' ' + cr.layers.get(r.title[1]).text, 'Mihail - Dorul - End Of Summer Session');
    assert.ok(!vis(r.cover) && !vis(r.bg) && !vis(r.time) && !vis(r.bar), 'fara coperta si progres inca');
    th.setProgress({ elapsed: 114, total: 342 });
    assert.strictEqual(cr.layers.get(r.time).text, '1:54'); assert.ok(vis(r.bar));
    assert.strictEqual(cr.layers.get(r.bar).uniforms.u_val[0], 0.335);
    th.setCover(J.decode(Buffer.from(TINY_JPG, 'base64')));
    assert.ok(vis(r.cover) && vis(r.bg));
    assert.ok(cr.layers.get(r.cover).pixels && cr.layers.get(r.bg).pixels);
    th.setBc(1);
    [r.card, r.cover, r.bg, r.title[0], r.time, r.bar].forEach((ref) => assert.strictEqual(vis(ref), false, 'ascuns sub cerc'));
    th.setBc(2); assert.strictEqual(vis(r.card), false);
    th.setBc(3); assert.strictEqual(vis(r.card), false, 'al patrulea pas: nimic');
    th.setBc(0); assert.ok(vis(r.card) && vis(r.cover));
    // 0.8.26: radio fara imagine: imaginea de artist (portocaliu) imediat, postul, "90.8 MHz" pe randul timpului
    th.setCover(null);
    th.setMedia({ show: true, title: 'MAGIC FM BUCUREST', radio: true, freq: '90.8', unit: 'MHz' });
    assert.ok(vis(r.card) && vis(r.phCover) && vis(r.phBg) && !vis(r.cover) && !vis(r.bg) && !vis(r.logo) && vis(r.title[0]) && vis(r.label));
    assert.ok(!vis(r.time) && !vis(r.bar));
    assert.strictEqual(cr.layers.get(r.label).text, '90.8 MHz');
    const k2 = cr.msgs.length; t += 1000; th.tick(); assert.ok(cr.msgs.slice(k2).every((m) => m.ref !== r.phBg), 'static');
    // cu logo (Figma 92:1149): logo-ul patrat, titlul mai jos, "90.8 MHz", fundalul estompat
    // 0.8.25: o imagine lata (poza postului, ca la Guerilla) = ca la muzica: coperta, titlul, "90.8 MHz" pe randul timpului
    const tj = J.decode(Buffer.from(TINY_JPG, 'base64'));
    th.setCover({ width: 32, height: 18, data: Buffer.alloc(32 * 18 * 4, 128) });
    assert.ok(vis(r.cover) && vis(r.bg) && !vis(r.logo) && vis(r.title[0]) && vis(r.label) && !vis(r.time) && !vis(r.phCover));
    assert.strictEqual(cr.layers.get(r.label).opts.y, 224 + 262);
    assert.strictEqual(cr.layers.get(r.title[0]).opts.y, 224 + 186);
    // patrata = logo
    th.setCover({ width: 24, height: 24, data: Buffer.alloc(24 * 24 * 4, 200) }); assert.ok(tj.width > 0);
    assert.ok(vis(r.logo) && vis(r.bg) && !vis(r.cover) && !vis(r.phCover) && vis(r.label) && vis(r.title[0]));
    assert.strictEqual(cr.layers.get(r.label).opts.y, 224 + 245);
    assert.strictEqual(cr.layers.get(r.label).text, '90.8 MHz');
    assert.strictEqual(cr.layers.get(r.title[0]).opts.y, 224 + 205);
    th.setBc(1); assert.ok(!vis(r.label) && !vis(r.logo)); th.setBc(0);
    assert.ok(!vis(r.phBg), 'cu logo: fundalul din logo, nu portocaliul');
    th.setMedia({ show: true, title: 'Piesa', radio: false });
    assert.ok(!vis(r.label) && !vis(r.logo) && vis(r.cover) && vis(r.time) && vis(r.bar), 'muzica: inapoi coperta, timpul si progresul');
    assert.strictEqual(cr.layers.get(r.title[0]).opts.y, 224 + 186);
    th.setMedia({ show: false, title: '' });
    assert.strictEqual(vis(r.card), false);
    // volumul: 5 s dupa ultimul clic, lipit de stanga cardului (0.8.19), sub el
    assert.strictEqual(L.VARIANTS.b8.media.vol.x + L.VARIANTS.b8.media.vol.w, 1054);
    th.setVolume(23);
    assert.strictEqual(cr.layers.get(r.volText).text, 'Volume 23'); assert.ok(vis(r.vol));
    t = 2000; th.setVolume(24); t = 6500; th.tick(); assert.ok(vis(r.vol), '5 s de la ultimul');
    t = 7100; th.tick(); assert.strictEqual(vis(r.vol), false);
    // cardul in locul cercului BC (Figma 82:376); fundalul deasupra zonei BMW libere (y 660+)
    const K = L.VARIANTS.b8.media, B = L.VARIANTS.b8.bc;
    assert.deepStrictEqual(K.card, B.card, 'acelasi loc ca ecranele BC');
    assert.ok(K.bg.y + K.bg.h <= 660);
    const t6 = new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build();
    t6.setMedia({ show: true, title: 'x' }); t6.setVolume(3); assert.ok(!t6.refs.media, 'doar B8');
});

test('0.8.30: muzica - piesa si artistul separat (Figma 112:2)', () => {
    const M = require('../apps/av_cluster/media'), T2 = { uiType: 'TWO_LINES' };
    const sa = (a, b) => { const m = M.metaOf({ firstLineText: a, secondLineText: b }, T2); return [m.song, m.artist]; };
    assert.deepStrictEqual(sa('Mihail - Dorul - End Of Summer Session', ''), ['Dorul - End Of Summer Session', 'Mihail'], 'un rand: la primul " - "');
    assert.deepStrictEqual(sa('Mihail - Dorul', 'Mihail'), ['Dorul', 'Mihail'], 'artistul repetat');
    assert.deepStrictEqual(sa('Dorul', 'Mihail'), ['Dorul', 'Mihail'], 'separat');
    assert.deepStrictEqual(sa('S18 E11 | Las Fierbinti', ''), ['S18 E11 | Las Fierbinti', ''], 'fara artist');
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build();
    th.setMedia({ show: true, title: 'Mihail - Dorul - End Of Summer Session', song: 'Dorul - End Of Summer Session', artist: 'Mihail', radio: false });
    const r = th.refs.media;
    const tx = (id) => cr.layers.get(id).text, vis = (id) => cr.layers.get(id).opts.visible !== false;
    assert.strictEqual(tx(r.artist), 'Mihail'); assert.ok(vis(r.artist), 'artistul se vede');
    assert.ok(tx(r.title[0]).indexOf('Dorul') === 0 && tx(r.title[1]) === '', 'piesa pe un rand');
    th.setMedia({ show: true, title: 'RADIO ZU', radio: true, freq: '89.0', unit: 'MHz' });
    assert.ok(!vis(r.artist), 'la radio fara artist');
    th.setMedia({ show: true, title: 'S18 E11 | Las Fierbinti - un episod foarte lung', song: '', artist: '', radio: false });
    assert.ok(!vis(r.artist) && tx(r.title[1]) !== '', 'emisiune: titlul pe doua randuri');
});
test("0.8.31: fara viteza (masina oprita) - Let's Go in locul cifrelor (Figma 115:2)", () => {
    let t = 0;
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => t }).build(), r = th.refs.speed;
    const vis = (id) => cr.layers.get(id).opts.visible !== false, digits = () => cr.layers.get(r.num).uniforms.u_text;
    th.setValues(null, null);
    assert.ok(vis(r.idle) && cr.layers.get(r.idle).text === "Let's Go", "se vede Let's Go");
    assert.deepStrictEqual(digits(), [99, 99, 99, 99], 'fara "--"');
    assert.ok(r.labels.every((lb) => !vis(lb)), 'fara km/h');
    t += 1000; th.setValues(0, 800);
    assert.ok(!vis(r.idle) && r.labels.every(vis) && digits()[0] === 0, 'la 0 km/h cifra 0');
    const t6 = new Theme(new FakeCR(), { variant: 'b6', now: () => 0 }).build();
    assert.ok(!t6.refs.speed.idle, 'doar B8');
});
test('0.8.34: texturile r8 (atlasul cifrelor, fonturile) au latimea multiplu de 4 (GL citeste randurile aliniate la 4)', () => {
    const A = require('../apps/av_cluster/art'), a = A.digitAtlas(), n = require('../apps/av_cluster/shaders').CHARS.length;
    assert.strictEqual(a.w % 4, 0, 'atlasul cifrelor: ' + a.w);
    assert.strictEqual(a.w % n, 0, 'celule egale');
    const f = A.turnFonts(); Object.keys(f).forEach((k) => assert.strictEqual(f[k].w % 4, 0, 'fontul ' + k));
});
test('0.8.35: distanta ramasa 0 m cu minute de mers nu se arata (vazut in masina dupa o recalculare)', () => {
    const now = Date.UTC(2026, 11, 9, 15, 24);
    const km = (m, d) => T.cardView(m, d, now).km;
    const dest = { kind: 'destination', dist: '1,3', unit: 'km', road: 'Kindergarten' };
    assert.strictEqual(km(dest, { travelS: 540, distM: 0 }), '1.3 km', 'poza: 9 min si 0 m -> distanta manevrei destinatie');
    assert.strictEqual(km(Object.assign({ dtd: 4200 }, dest), { travelS: 540, distM: 0 }), '4.2 km', 'distanceToDestination al manevrei');
    assert.strictEqual(km({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm' }, { travelS: 540, distM: 0 }), '', 'fara alta sursa: gol, nu 0 m');
    assert.strictEqual(km({ kind: 'turn', dir: 'RIGHT', dist: '300', unit: 'm' }, { travelS: 1560, distM: 8000 }), '8.0 km', 'normal');
    assert.strictEqual(km(dest, { travelS: 30, distM: 0 }), '0 m', 'la sosire 0 ramane');
});
test('0.8.36: fara READY (motor oprit) fereastra hartii se inchide pe loc', () => {
    const cr = new FakeCR(), th = new Theme(cr, { variant: 'b8', now: () => 0 }).build();
    const bg = () => cr.layers.get(th.refs.bg).uniforms.u_shape[3], txt = () => cr.layers.get(th.refs.noPhone).opts;
    cr.emit('host', 'map', { into: 'panel', shown: 1 });
    th.setPhone(true);
    assert.strictEqual(bg(), 1, 'nu se stie: deschisa, ca inainte');
    th.setReady(true); assert.strictEqual(bg(), 1, 'READY: deschisa');
    th.setReady(false); assert.strictEqual(bg(), 0, 'motor oprit: inchisa, desi Maps on cluster zice ca e in panel');
    th.setPhone(false); assert.strictEqual(txt().visible, false, 'fara textul despre telefon cu masina oprita');
    th.setPhone(true); th.setReady(true); assert.strictEqual(bg(), 1, 'din nou READY: deschisa');
    const C = require('../kit/runtime/car');
    assert.strictEqual(C.conditionOf('FAHREN'), 10); assert.strictEqual(C.conditionOf('WOHNEN'), 5); assert.strictEqual(C.conditionOf(15), undefined);
});
console.log('\n' + n + ' teste OK');
