'use strict';
// 0.9.0: avertizarile masinii (Check Control) ascund tema. Fara SDK si fara masina; Node 8:
//   node test/warn.test.js
const assert = require('assert');
const path = require('path');
const Module = require('module');
const { Warn, HOLD_MS } = require('../apps/av_cluster/warn');

let n = 0;
const tests = [];
function test(name, fn) { tests.push([name, fn]); }

// forma din aplicatia DTC scanner (idrive7-apps): basicList cu ccmId / activeState, ccList cu cCIdentifer / cCColor
const basic = (...ms) => ({ basicList: ms.map(([id, act]) => ({ ccmId: id, activeState: act ? 'AKTIV' : 'PASSIV', requestorDiagAddr: 0x60, reason: 1 })) });
const names = { ccList: [{ cCIdentifer: 34, cCShortName: 'Usa deschisa', cCColor: 'YELLOW' }, { cCIdentifer: 220, cCShortName: 'Frana', cCColor: 'RED' }] };

test('ce era activ la pornire nu ascunde tema (nu e nou), un mesaj aparut dupa da, 15 s', () => {
    let t = 0;
    const w = new Warn({ now: () => t });
    w.ccList(names);
    w.basicList(basic([34, true]));
    assert.strictEqual(w.hide(), false, 'usa deschisa deja la pornire');
    w.basicList(basic([34, true], [35, true]));
    assert.strictEqual(w.hide(), true, 'mesaj nou');
    assert.ok(/mesaj nou: id 35/.test(w.reason()), w.reason());
    t = HOLD_MS - 1; assert.strictEqual(w.hide(), true);
    t = HOLD_MS + 1; assert.strictEqual(w.hide(), false, 'dupa 15 s tema revine');
});
test('rosu activ: ascunsa cat timp e activ, si daca era activ de la pornire', () => {
    let t = 0;
    const w = new Warn({ now: () => t });
    w.ccList(names);
    w.basicList(basic([220, true]));
    t = 60000;
    assert.strictEqual(w.hide(), true);
    assert.ok(/rosie activa: Frana/.test(w.reason()), w.reason());
    w.basicList(basic([220, false]));
    assert.strictEqual(w.hide(), false, 'stins: tema revine');
});
test('culoarea ca numar (1 = rosu) si numele venite dupa lista', () => {
    const w = new Warn({ now: () => 100000 });
    w.basicList(basic([7, true]));
    assert.strictEqual(w.hide(), false, 'fara nume / culoare inca');
    w.ccList({ list: { items: [{ cCIdentifier: 7, cCName: 'Presiune ulei', cCColor: 1 }] } });
    assert.strictEqual(w.hide(), true, 'imbricat oricum, cCIdentifier scris corect');
});
test('newCCMessage: ascunde 15 s, cu numele mesajului', () => {
    let t = 0;
    const w = new Warn({ now: () => t });
    w.newMessage({ cCIdentifer: 34, cCShortName: 'Usa deschisa', cCColor: 'YELLOW' });
    assert.ok(w.hide() && /Usa deschisa/.test(w.reason()), w.reason());
    t = HOLD_MS + 1; assert.strictEqual(w.hide(), false);
});
test('valori ciudate nu arunca', () => {
    const w = new Warn();
    [null, undefined, 3, 'x', [], {}, { basicList: null }, [[{ ccmId: 1 }]]].forEach((v) => { w.basicList(v); w.ccList(v); w.newMessage(v); });
    assert.strictEqual(typeof w.hide(), 'boolean');
});

// aplicatia intreaga (main.js) pe o masina falsa: semnalele, cluster-render fals, butonul
test('main.js: tema pornita, avertizarea o opreste (layerele inchise), apoi revine singura; oprita de om nu revine', async () => {
    const ROOT = path.join(__dirname, '..'), APP = path.join(ROOT, 'apps', 'av_cluster');
    const { FakeCR } = require(path.join(APP, 'fake_cr'));
    let impl = null;
    const crs = [];
    class CR extends FakeCR { constructor() { super(); crs.push(this); } }
    const load = Module._load;
    Module._load = function (req, parent, isMain) {
        if (req === './kit/mgu') return { run: (i) => { impl = i; } };
        if (req === './cluster_render_client.js') return { ClusterRender: CR };
        if (req.startsWith('./kit/')) return load.call(this, path.join(ROOT, 'kit', 'runtime', req.slice(6)), parent, isMain);
        return load.call(this, req, parent, isMain);
    };
    try { require(path.join(APP, 'main.js')); } finally { Module._load = load; }
    const handlers = {}, clicks = {}, texts = {}, timers = [];
    const realSI = global.setInterval, realCI = global.clearInterval;
    global.setInterval = (fn) => { timers.push(fn); return timers.length; };
    global.clearInterval = (id) => { if (id) timers[id - 1] = () => {}; };
    const S = { variant: 'b8', bc: 'off', limit: 'off', diag: 'off', mapFit: 'fill', demo: 'off' };
    const ctx = {
        spec: { id: 'av_cluster' },
        log: { info: () => {}, warn: () => {}, error: (e) => { throw new Error(String(e)); } },
        settings: { get: (k) => S[k], onChange: () => {} },
        signals: {
            watch: async (iface, inst, fields) => { handlers[iface] = Object.assign(handlers[iface] || {}, fields); return { shutdown: async () => {} }; },
            proxy: async () => null, call: async () => null,
        },
        ui: { text: (k, v) => { texts[k] = v; }, image: async () => {}, onClick: (k, f) => { clicks[k] = f; }, onVisible: () => {} },
        theme: () => ({ bg: '#000', text: '#fff', dim: '#888' }),
        canvas: () => { const c = { clear: () => c, text: () => c, fillRect: () => c, circle: () => c }; return c; },
        loop: () => ({ kick: () => {} }),
    };
    try {
        impl.start(ctx);
        await new Promise((r) => setImmediate(r));
        await new Promise((r) => setTimeout(r, 10));
        const cc = handlers['de.bmw.infotainment.checkcontrol.CheckControlMaster'];
        const k2 = handlers['de.bmw.infotainment.KombiInterface_2'];
        assert.ok(cc && cc.basicList && k2 && k2.ccList && k2.newCCMessage, 'abonat la Check Control');
        cc.basicList(basic([34, true]));            // usa deschisa de la pornire
        clicks.BTN_TOGGLE();
        assert.strictEqual(crs.length, 1, 'tema pornita');
        assert.strictEqual(crs[0].closed, false);
        k2.newCCMessage({ cCIdentifer: 220, cCShortName: 'Frana', cCColor: 'RED' });
        cc.basicList(basic([34, true], [220, true]));
        assert.strictEqual(crs[0].closed, true, 'avertizare: conexiunea inchisa = clusterul BMW intreg');
        assert.strictEqual(texts.BTN_TOGGLE, 'Opreste tema', 'butonul ramane pe "opreste" (tema vrea sa revina)');
        timers.forEach((f) => f());
        assert.strictEqual(crs.length, 1, 'rosu inca activ: nu revine');
        cc.basicList(basic([34, true], [220, false]));
        assert.strictEqual(crs.length, 1, 'stins, dar mesajul e nou inca (15 s)');
        // dupa 15 s: timpul trece doar in Warn (Date.now), asa ca il mutam
        const realNow = Date.now; Date.now = () => realNow() + HOLD_MS + 1000;
        try { timers.forEach((f) => f()); } finally { Date.now = realNow; }
        assert.strictEqual(crs.length, 2, 'tema a revenit singura');
        clicks.BTN_TOGGLE();
        assert.strictEqual(crs[1].closed, true, 'oprita de om');
        k2.newCCMessage({ cCIdentifer: 34 });
        Date.now = () => realNow() + 10 * HOLD_MS;
        try { timers.forEach((f) => f()); } finally { Date.now = realNow; }
        assert.strictEqual(crs.length, 2, 'oprita de om: nu porneste singura dupa avertizare');
        clicks.BTN_TOGGLE();
        k2.newCCMessage({ cCIdentifer: 99 });
        assert.strictEqual(crs.length, 2, 'pornita in timpul unei avertizari: asteapta');
        assert.strictEqual(texts.BTN_TOGGLE, 'Opreste tema');
    } finally { global.setInterval = realSI; global.clearInterval = realCI; }
});

(async () => {
    for (const [name, fn] of tests) { await fn(); n++; console.log('ok  ' + name); }
    console.log('\n' + n + ' teste OK');
    process.exit(0);
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
