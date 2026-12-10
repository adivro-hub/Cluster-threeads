'use strict';
/* node test/car.test.js - 0.19.0: the car picture (car.js, theme.js), with the fake cluster-render client. */
const assert = require('assert');
const Car = require('../apps/threeads_cluster/car');
const { Theme } = require('../apps/threeads_cluster/theme');
const { FakeCR } = require('../apps/threeads_cluster/fake_cr');
const L = require('../apps/threeads_cluster/layout');
const app = require('../apps/threeads_cluster/app.json');

let n = 0;
function test(name, fn) { fn(); n++; console.log('ok ' + name); }
const quiet = { info() {}, warn() {} };

test('type code from the VIN, the picture only for a known code', () => {
    assert.strictEqual(Car.codeOf('WBAJU8100X0A12345'), 'JU81');
    assert.strictEqual(Car.codeOf('wbaju8100x0a12345'), 'JU81');
    assert.strictEqual(Car.codeOf('short'), '');
    assert.strictEqual(Car.codeOf('WBAJU81O0X0A12345'), '', 'O is not in a VIN');
    const p = Car.pick('JU81');
    assert.ok(p && p.w === 1100 && p.h > 400 && p.jpg.length > 10000);
    assert.strictEqual(Car.pick('ZZ99'), null);
    assert.strictEqual(Car.pick(''), null);
});

test('entry: from under the M edge to its place, opaque; 75 %, centred in the visible map', () => {
    const a = Car.entryAt(0), b = Car.entryAt(1300), c = Car.entryAt(5000);
    assert.ok(a.dx >= 1000 && a.op === 0);
    assert.ok(b.dx < 0, 'brakes a little past its place');
    assert.deepStrictEqual(c, { dx: 0, op: 1 });
    const win = L.B8.map, right = L.slantX(L.B8, 360), p = Car.placeIn(win, { w: 1100, h: 534 }, right);
    assert.strictEqual(p.w, 825);
    assert.ok(Math.abs(p.x + p.w / 2 - right / 2) <= 1, 'centred');
    assert.ok(Math.abs(p.y + p.h / 2 - 360) <= 1);
});

function rig(pic) {
    let t = 0;
    const cr = new FakeCR(), th = new Theme(cr, { now: () => t, car: pic, timers: false, log: quiet }).build();
    return { cr, th, at: (ms) => { t = ms; th.carStep(); th.tick(); } };
}

test('engine off: backdrop + car under the background, window open; stays; engine on: fades out, dropped', () => {
    const r = rig(Car.pick('JU81'));
    r.th.setReady(false);
    const s = r.th.carSt;
    assert.ok(s && s.mode === 'stopped');
    const car = r.cr.layers.get(s.refs.car), back = r.cr.layers.get(s.refs.back);
    assert.strictEqual(car.opts.klass, 'ambient'); assert.strictEqual(back.opts.klass, 'ambient');
    assert.ok(r.th.open, 'the window shows it');
    r.at(1000); r.at(2500); r.at(60000);
    assert.ok(r.th.carSt, 'stays while the engine is off');
    assert.strictEqual(car.opts.opacity, 1);
    r.th.setReady(true);
    r.at(60000 + 200);
    assert.ok(r.th.carSt && car.opts.opacity < 1, 'fading');
    r.at(60000 + 500);
    assert.strictEqual(r.th.carSt, null);
    assert.ok(!r.cr.layers.has(s.refs.car) && !r.cr.layers.has(s.refs.back), 'layers dropped');
});

test('engine start: the entry once, then it goes and the window is the map\'s again', () => {
    const r = rig(Car.pick('JU81'));
    r.th.setReady(true);
    assert.ok(r.th.carSt && r.th.carSt.mode === 'intro');
    r.at(1000); assert.ok(r.th.carSt);
    r.at(Car.INTRO_HOLD_MS + Car.FADE_MS + 50);
    assert.strictEqual(r.th.carSt, null);
    assert.strictEqual(r.th.open, false, 'no map yet: closed');
    r.th.setReady(undefined); r.th.setReady(true);
    assert.strictEqual(r.th.carSt, null, 'once per start of the theme');
});

test('no picture (other car or setting off): nothing changes', () => {
    const r = rig(null);
    r.th.setReady(false); r.th.setReady(true);
    assert.strictEqual(r.th.carSt, null);
    r.th.setReady(false);
    r.th.setCar(Car.pick('JU81'));
    assert.ok(r.th.carSt, 'the code came later, engine off: shown');
    r.th.setCar(null);
    assert.strictEqual(r.th.carSt, null);
    const set = app.settings.filter((x) => x.key === 'carPic')[0];
    assert.ok(set && set.default === 'auto');
});

console.log('\n' + n + ' tests OK');
