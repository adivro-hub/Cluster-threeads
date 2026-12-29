'use strict';
/**
 * 0.32.0: the speed limit from the offline map (apps/threeads_cluster/map_limits.js) on a small map made with
 * scripts/map_limits.py from a test OSM file (a national road without maxspeed through a village, a county road with 70,
 * a motorway, a street with RO:urban), the fusion with the camera's signs, and Romania's map (map_limits_data.js).
 */
const assert = require('assert');
const { MapLimits, Fusion, degrees } = require('../apps/threeads_cluster/map_limits');
const DATA = {
    v: 1, q: 1e-05, tile: 0.05, made: '2026-12-28',
    places: [[4440000,2601500,700]],
    tiles: {
        '885_522': '/AECkE4AkE4A',
        '887_520': '+gECkE4AAKAf',
        '887_522': '/AECj04AkE4A',
        '888_520': 'RgLQDwAA8C4yAvAuAADQDw==',
    },
};

let failed = 0;
const test = (name, fn) => { try { fn(); console.log('ok  ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n' + (e.stack || e)); } };

test('map: the road, its limit and the town', () => {
    const h = new MapLimits(DATA);
    assert.deepStrictEqual(pick(h.lookup(44.40002, 26.005)), [90, 'legal']);
    assert.deepStrictEqual(pick(h.lookup(44.40002, 26.0155)), [50, 'legal']);
    assert.deepStrictEqual(pick(h.lookup(44.4101, 26.02)), [70, 'map']);
    assert.deepStrictEqual(pick(h.lookup(44.32, 26.10005)), [130, 'legal']);
    assert.deepStrictEqual(pick(h.lookup(44.43, 26.005)), [50, 'map']);
    assert.strictEqual(h.lookup(44.5, 26.5), null);
    assert.strictEqual(new MapLimits(null).lookup(44.4, 26), null);
});

test('fusion: the camera sign holds until a junction, one to the side does not', () => {
    const h = new MapLimits(DATA), f = new Fusion();
    let t = 0;
    f.onMap(h.lookup(44.40002, 26.005), t, 0);
    assert.deepStrictEqual(f.value(), { limit: 90, src: 'legal' });
    t += 10000; f.onMap(h.lookup(44.40002, 26.006), t, 80);
    assert.strictEqual(f.onSign({ n: 70, side: 3 }, t), 'taken');
    assert.deepStrictEqual(f.value(), { limit: 70, src: 'camera' });
    assert.strictEqual(f.onSign({ n: 30, side: 25 }, t + 500), 'to the side');
    assert.strictEqual(f.value().limit, 70);
    t += 5000; f.onMap(h.lookup(44.4101, 26.02), t, 200);
    assert.deepStrictEqual(f.value(), { limit: 70, src: 'map' });
    assert.strictEqual(f.onSign({ n: 40 }, t + 1000), 'at a junction');
    assert.strictEqual(f.onSign({ end: true }, t + 9000), 'end');
});

test('fusion: on a motorway a low sign needs a second one', () => {
    const h = new MapLimits(DATA), f = new Fusion();
    f.onMap(h.lookup(44.32, 26.10005), 0, 0);
    f.onMap(h.lookup(44.321, 26.10005), 10000, 100);
    assert.strictEqual(f.onSign({ n: 40 }, 10000), 'waiting for a second sign');
    assert.strictEqual(f.value().limit, 130);
    assert.strictEqual(f.onSign({ n: 40 }, 15000), 'taken');
    assert.strictEqual(f.value().limit, 40);
});

test('fusion: a sign holds until the first junction after it, or 500 m in a town', () => {
    const f = new Fusion(), road = { limit: 50, kind: 'map', road: 'a', urban: true };
    f.onMap(road, 0, 0);
    f.onMap(road, 10000, 50);
    assert.strictEqual(f.onSign({ n: 30 }, 10000), 'taken');
    f.onMap(Object.assign({}, road, { junction: true }), 11000, 10);
    assert.strictEqual(f.value().limit, 30);
    f.onMap(road, 14000, 60);
    f.onMap(Object.assign({}, road, { junction: true }), 16000, 40);
    assert.deepStrictEqual(f.value(), { limit: 50, src: 'map' });

    f.onSign({ n: 30 }, 30000);
    for (let i = 0; i < 6; i++) f.onMap(road, 31000 + i * 1000, 90);
    assert.strictEqual(f.value().limit, 50);
});

test('fusion 0.33.6: a sign holds over OSM way splits, a new OSM limit replaces it', () => {
    const f = new Fusion(), way = (id, limit, more) => Object.assign({ limit, kind: 'map', road: id, urban: false }, more || {});
    let t = 0;
    f.onMap(way('a', 50), t, 0);
    t += 10000; f.onMap(way('b', 50), t, 40);
    // a sign right after a split mid-road (no junction) is not a side road's sign
    assert.strictEqual(f.onSign({ n: 70 }, t + 1000), 'taken');
    for (let i = 0; i < 8; i++) f.onMap(way('w' + i, 50), t + 2000 + i * 1000, 60);
    assert.deepStrictEqual(f.value(), { limit: 70, src: 'camera' });
    // OSM changes to 90 further on: the camera's 70 gives way
    f.onMap(way('x', 90), t + 12000, 60);
    assert.deepStrictEqual(f.value(), { limit: 90, src: 'map' });
    // a new road reached at a junction still guards against the side road's signs
    f.onMap(way('y', 90, { junction: true }), t + 13000, 20);
    f.onMap(way('z', 50), t + 14000, 20);
    assert.strictEqual(f.onSign({ n: 30 }, t + 15000), 'at a junction');
});

test('position: degrees or scaled integers', () => {
    assert.strictEqual(degrees(44.43, 26.1).scale, 1);
    assert.ok(Math.abs(degrees(444300000, 261000000).lat - 44.43) < 1e-6);
    const s = 2147483648 / 180;
    assert.ok(Math.abs(degrees(Math.round(44.43 * s), Math.round(26.1 * s)).lon - 26.1) < 1e-6);
    assert.strictEqual(degrees(10, 10), null);
});

test('the Romania map (map_limits_data.js): points on roads give their limit', () => {
    let D = null;
    try { D = require('../apps/threeads_cluster/map_limits_data'); } catch (e) { console.log('    (map_limits_data.js missing: skipped)'); return; }
    const h = new MapLimits(D), keys = Object.keys(D.tiles);
    let n = 0;
    for (let j = 0; j < keys.length && n < 300; j += 37) {
        h.tile(keys[j]).forEach((l) => {
            if (n >= 300 || l.pts.length < 2 || !(l.code >= 5 && l.code <= 150)) return;
            const a = l.pts[0], b = l.pts[1], r = h.lookup((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
            h.last = null; n++;
            assert.strictEqual(r && r.limit, l.code);
        });
    }
    assert.ok(n > 100, 'points: ' + n);
});

function pick(r) { return r ? [r.limit, r.kind] : null; }
console.log(failed ? failed + ' FAILED' : '6 tests OK');
process.exit(failed ? 1 : 0);
