'use strict';
/**
 * 0.46.0: the settings page (a sheet the kit opens from the Settings button, ctx.settingsSheet; kit/runtime/sheet.js
 * has the sheet API). Laid out by what the settings do, not one tile each:
 *   left, "On the cluster": the three layouts as pictures (Map and Card are one choice: Full, Part with the turn
 *         card, Part with the song), the card's colours as two small cards (night / day), greyed without a card;
 *   right: on the road (speed limit, units), the app (language, data sharing), then the buttons.
 * The knob goes through every value in that order, a press picks it. The rest is under More settings.
 */

function scaler(x, y, w, h) {
    const k = Math.min(w / 1920, h / 720), ox = x + (w - 1920 * k) / 2, oy = y + (h - 720 * k) / 2;
    return { k, x: (v) => ox + v * k, y: (v) => oy + v * k, s: (v) => v * k };
}

/** the phone's map at night: dark ground, blocks, streets, the route and the car */
function map(r, P, x0, x1, carX) {
    r.fillRect(P.x(x0), P.y(0), P.s(x1 - x0), P.s(720), '#1f2833');
    [[120, 80, 260, 150], [520, 40, 220, 170], [900, 300, 240, 190], [260, 420, 300, 200], [1300, 60, 260, 120], [1560, 380, 260, 220]]
        .forEach((b) => { if (b[0] < x1) r.fillRect(P.x(b[0]), P.y(b[1]), P.s(Math.min(b[2], x1 - b[0])), P.s(b[3]), '#2a3441'); });
    const st = '#4a5566';
    [[x0, 260, x1, 170], [x0, 640, x1, 520]].forEach((l) => r.line(P.x(l[0]), P.y(l[1]), P.x(l[2]), P.y(l[3]), Math.max(1.5, P.s(14)), st));
    [420, 820, 1240, 1660].forEach((v) => { if (v < x1) r.line(P.x(v), P.y(0), P.x(v + 60), P.y(720), Math.max(1.5, P.s(12)), st); });
    const cx = carX || x0 + (x1 - x0) * 0.5;
    r.polyline([[P.x(cx), P.y(720)], [P.x(cx - 10), P.y(520)], [P.x(cx + 180), P.y(470)], [P.x(cx + 200), P.y(0)]], Math.max(3, P.s(30)), '#3f8cff');
    r.circle(P.x(cx - 8), P.y(570), Math.max(3, P.s(26)), '#ffffff');
}

/** text lines as bars (too small to read in a picture) */
function bars(r, P, x, y, list) {
    list.forEach((b, i) => r.roundRect(P.x(x), P.y(y + i * 46), P.s(b[0]), Math.max(2, P.s(18)), Math.max(1, P.s(9)), b[1]));
}

/** a turn card: arrow, distance, road, the ETA row */
function turnCard(r, P, x, y, w, h) {
    r.roundRect(P.x(x), P.y(y), P.s(w), P.s(h), P.s(18), '#05070c');
    const ax = x + 50, ay = y + 40;
    r.line(P.x(ax), P.y(ay + 90), P.x(ax), P.y(ay + 20), Math.max(2, P.s(16)), '#ffffff');
    r.quad([[P.x(ax - 26), P.y(ay + 30)], [P.x(ax), P.y(ay)], [P.x(ax + 26), P.y(ay + 30)], [P.x(ax), P.y(ay + 22)]], '#ffffff');
    bars(r, P, x + 110, y + 40, [[190, '#ffffff'], [100, '#1c69d4'], [260, '#c8ccd2']]);
    r.fillRect(P.x(x + 20), P.y(y + h - 60), P.s(w - 40), Math.max(1, P.s(2)), '#2a2f38');
    bars(r, P, x + 30, y + h - 40, [[w - 120, '#6b7078']]);
}

/** 0.49.0: the turn in a circle (the disc, the arrow, the distance, the street) at cx, cy (panel px), d wide */
function turnCircle(r, P, cx, cy, d) {
    r.circle(P.x(cx), P.y(cy), P.s(d / 2), '#0c1018');
    r.arc(P.x(cx), P.y(cy), P.s(d / 2) - Math.max(1, P.s(3)), P.s(d / 2), 0, 360, '#3a414d');
    const ax = cx - 10, ay = cy - 120;
    r.line(P.x(ax), P.y(ay + 80), P.x(ax), P.y(ay + 18), Math.max(2, P.s(16)), '#ffffff');
    r.quad([[P.x(ax - 24), P.y(ay + 28)], [P.x(ax), P.y(ay)], [P.x(ax + 24), P.y(ay + 28)], [P.x(ax), P.y(ay + 20)]], '#ffffff');
    bars(r, P, cx - 110, cy - 10, [[220, '#ffffff']]);
    bars(r, P, cx - 120, cy + 40, [[60, '#1c69d4']]);
    bars(r, P, cx - 50, cy + 40, [[170, '#c8ccd2']]);
    bars(r, P, cx - 80, cy + 100, [[160, '#6b7078']]);
}

/** 0.49.0: Circle: the map on the whole screen, the circle on the left, one band at the bottom */
function circle(r, bx, by, bw, bh) {
    const P = scaler(bx, by, bw, bh);
    map(r, P, 0, 1920, 1350);   // the car right of the camera
    turnCircle(r, P, 370, 324, 410);
    r.fillRect(P.x(0), P.y(659), P.s(1920), P.s(61), '#05070b');
    r.roundRect(P.x(60), P.y(670), P.s(40), P.s(40), P.s(6), '#8a3fd1');
    bars(r, P, 120, 680, [[260, '#ffffff']]);
    r.text('74', P.x(1150), P.y(708), Math.round(P.s(60)), '#ffffff', { literal: true, font: 'inter', align: 'right' });
    r.fillRect(P.x(1172), P.y(659), P.s(296), P.s(61), '#11141a');
    bars(r, P, 1520, 680, [[300, '#c8ccd2']]);
}

/** Full ("2027"): the map on the whole screen, the turn card and the speed on the right, the song bottom left */
function full(r, bx, by, bw, bh) {
    const P = scaler(bx, by, bw, bh);
    map(r, P, 0, 1830);
    r.fillRect(P.x(1830), P.y(0), P.s(90), P.s(720), '#000000');
    bars(r, P, 1845, 280, [[60, '#c8ccd2'], [50, '#6b7078'], [60, '#c8ccd2'], [50, '#6b7078'], [60, '#c8ccd2']]);
    turnCard(r, P, 1190, 194, 455, 258);
    // the speed card: the sign, the speed, COMFORT
    r.roundRect(P.x(1190), P.y(500), P.s(290), P.s(240), P.s(18), '#05070c');
    r.circle(P.x(1255), P.y(570), P.s(34), '#e1001a');
    r.circle(P.x(1255), P.y(570), P.s(24), '#ffffff');
    r.text('74', P.x(1440), P.y(610), Math.round(P.s(110)), '#ffffff', { literal: true, font: 'inter', align: 'right' });
    r.fillRect(P.x(1190), P.y(660), P.s(290), P.s(60), '#11141a');
    // the song
    r.roundRect(P.x(56), P.y(546), P.s(134), P.s(134), P.s(10), '#8a3fd1');
    bars(r, P, 220, 570, [[120, '#c8ccd2'], [300, '#ffffff'], [90, '#6b7078']]);
}

/** Part (B8): the map on the left (with the turn card or nothing), the M stripes, the speed and the song on the right */
function part(r, bx, by, bw, bh, card) {
    const P = scaler(bx, by, bw, bh);
    map(r, P, 0, 1400);
    // the right panel behind the stripes
    r.quad([[P.x(1370), P.y(0)], [P.x(1920), P.y(0)], [P.x(1920), P.y(720)], [P.x(1180), P.y(720)]], '#2a1838');
    r.quad([[P.x(1338), P.y(0)], [P.x(1360), P.y(0)], [P.x(1172), P.y(720)], [P.x(1150), P.y(720)]], '#1c69d4');
    r.quad([[P.x(1362), P.y(0)], [P.x(1384), P.y(0)], [P.x(1196), P.y(720)], [P.x(1174), P.y(720)]], '#e1001a');
    r.text('49', P.x(1730), P.y(400), Math.round(P.s(190)), '#ffffff', { literal: true, font: 'inter', align: 'center' });
    r.roundRect(P.x(1640), P.y(180), P.s(180), Math.max(2, P.s(12)), P.s(6), '#7bd389');
    r.roundRect(P.x(1640), P.y(440), P.s(180), Math.max(2, P.s(12)), P.s(6), '#ffffff');
    bars(r, P, 1560, 500, [[200, '#c8ccd2'], [260, '#ffffff']]);
    r.fillRect(P.x(1190), P.y(660), P.s(730), P.s(60), '#000000');
    if (card) turnCircle(r, P, 1266, 360, 400);   // 0.49.0: on the M stripes
}


/** a turn card alone, night (black) or day (white, the green ETA row) */
function cardPic(r, x, y, w, h, day) {
    // 0.49.0: the turn's circle in its night / day colours
    const bg = day ? '#ffffff' : '#0c1018', fg = day ? '#0a0c10' : '#ffffff', mid = day ? '#5b6270' : '#9aa1ad';
    const d = Math.min(w, h), cx = x + w / 2, cy = y + h / 2, k = d / 100;
    r.circle(cx, cy, d / 2, bg);
    if (!day) r.arc(cx, cy, d / 2 - 1.5, d / 2, 0, 360, '#3a414d');
    const ax = cx - 2 * k, ay = cy - 36 * k;
    r.line(ax, ay + 26 * k, ax, ay + 7 * k, Math.max(2, 5 * k), fg);
    r.quad([[ax - 8 * k, ay + 9 * k], [ax, ay], [ax + 8 * k, ay + 9 * k], [ax, ay + 7 * k]], fg);
    r.roundRect(cx - 26 * k, cy - 2 * k, 52 * k, 11 * k, 4 * k, fg);
    r.roundRect(cx - 30 * k, cy + 15 * k, 18 * k, 8 * k, 3 * k, '#1c69d4');
    r.roundRect(cx - 9 * k, cy + 15 * k, 39 * k, 8 * k, 3 * k, mid);
    r.roundRect(cx - 18 * k, cy + 30 * k, 36 * k, 6 * k, 3 * k, mid);
}

// the texts in Romanian (Inter has the diacritics; Thai: English)
const RO = {
    'Settings': 'Setări', 'More settings': 'Mai multe setări', 'Stop all': 'Stop tot', 'Stop theme': 'Oprește tema', 'Start theme': 'Pornește tema',
    'Stops every app\'s work on the car': 'Oprește lucrul tuturor aplicațiilor', 'Press again to stop every app': 'Apasă din nou ca să oprești tot',
    'On the cluster': 'Pe bord', 'Full map': 'Hartă full', 'Circle': 'Cerc', 'Part + circle': 'Part + cerc', 'Part + song': 'Part + melodie',
    'Card colours': 'Culori card', 'Night': 'Noapte', 'Day': 'Zi',
    'Google Maps in CarPlay (the only map with two modes now)': 'Google Maps în CarPlay (singura hartă cu 2 moduri acum)',
    'Set the mode in Google Maps first, then the same here': 'Alege întâi modul în Google Maps, apoi la fel aici',
    'No card with Part + song': 'Fără card la Part + melodie',
    'On the road': 'Pe drum', 'Speed limit': 'Limită de viteză', 'Camera + map': 'Cameră + hartă', 'Camera': 'Cameră', 'Off': 'Oprit',
    'Units': 'Unități', 'Metric': 'Metric',
    'App': 'Aplicație', 'Language': 'Limba', 'Data sharing': 'Partajare date', 'Ask me': 'Întreabă', 'On': 'Pornit',
};

const ST = { bg: '#0a0d12', panel: '#131820', track: '#0b0f15', accent: '#1c69d4', text: '#ffffff', dim: '#8b94a3', faint: '#4a525e', line: '#222935' };
const LAYOUTS = [
    { id: 'full', label: 'Full map', map: 'full', card: null },
    { id: 'circle', label: 'Circle', map: 'circle', card: null },   // 0.49.0
    { id: 'pcard', label: 'Part + circle', map: 'part', card: 'card' },
    { id: 'psong', label: 'Part + song', map: 'part', card: 'none' },
];
const UNITS_SUB = { metric: 'km/h · km · °C', uk: 'mph · miles · °C', us: 'mph · miles · °F' };

/**
 * The sheet. k = { settings, version, first (() => the kit's rows: Stop all), more (() => the full list, a sheet),
 * fonts (kit fonts.js) }; o = { running(), toggle() } (the theme's Start / Stop).
 */
function settingsSheet(k, o) {
    const settings = k.settings;
    try { if (k.fonts) k.fonts.add('inter', require('./inter')); } catch (e) { /* the kit's font then */ }
    const F = k.fonts && k.fonts.has && k.fonts.has('inter') ? 'inter' : 'label';
    const tx = (s) => (settings.get('lang') === 'ro' && Object.prototype.hasOwnProperty.call(RO, s) ? RO[s] : s);
    const T = (s) => ({ literal: true, font: F, align: s });
    const call = (f) => { try { return (f && f()) || []; } catch (e) { return []; } };
    const fit = (r, s, size, w) => {
        if (r.textWidth(s, size, T()) <= w) return s;
        while (s.length > 1 && r.textWidth(s + '...', size, T()) > w) s = s.slice(0, -1);
        return s + '...';
    };
    const opts = (key) => { const s = settings.schema.find((x) => x.key === key); return s ? (s.options || []).map((v) => v[0]) : []; };
    const layoutNow = () => (settings.get('mapType') === 'full' ? 'full' : settings.get('mapType') === 'circle' ? 'circle' : settings.get('cardStyle') === 'none' ? 'psong' : 'pcard');
    const hasCard = () => layoutNow() !== 'psong';
    const SEGS = [
        { key: 'speedLimit', label: 'Speed limit', names: { map: 'Camera + map', camera: 'Camera', off: 'Off' } },
        { key: 'units', label: 'Units', names: { metric: 'Metric', uk: 'UK', us: 'US' }, sub: () => UNITS_SUB[settings.get('units')] },
        { key: 'lang', label: 'Language', names: { en: 'English', ro: 'Română', th: 'Thai' } },
        { key: 'telemetry', label: 'Data sharing', names: { ask: 'Ask me', on: 'On', off: 'Off' } },
    ];
    const buttons = () => [{ id: 'theme', label: o.running() ? 'Stop theme' : 'Start theme', run: () => { o.toggle(); return null; } },
        { id: 'more', label: 'More settings', run: () => { const c = k.more && k.more(); if (c) sh.child = c; return null; } }]
        .concat(call(k.first).map((row, i) => ({ id: 'kit' + i, label: row.label, color: row.color, sub: row.value,
            run: () => { const c = row.open && row.open(); if (c) sh.child = c; return null; } })));
    /** the knob's places, in order: [id, what a press does] */
    const stops = () => {
        const out = LAYOUTS.map((l) => ['lay:' + l.id, () => setLayout(l)]);
        if (hasCard()) opts('cardDay').forEach((v) => out.push(['cardDay:' + v, () => set('cardDay', v)]));
        SEGS.forEach((g) => opts(g.key).forEach((v) => out.push([g.key + ':' + v, () => set(g.key, v)])));
        buttons().forEach((b) => out.push(['btn:' + b.id, b.run]));
        return out;
    };
    const set = (key, v) => { if (settings.get(key) !== v) settings.set(key, v, 'user'); return null; };
    const setLayout = (l) => { set('mapType', l.map); if (l.card) set('cardStyle', l.card); return null; };

    const sh = {
        title: 'Settings', settings: true, child: null, controller: false, at: null,
        draw(r, t) {
            if (this.child) {
                try { return (this.child.draw(r, t) || []).map((q) => Object.assign({}, q, { act: () => this.fromChild(q.act && q.act()) })); } catch (e) { this.child = null; throw e; }
            }
            r.clear(ST.bg);
            const targets = [], focus = this.controller ? this.at : null;
            const ring = (x, y, w, h, rad) => r.strokeRoundRect(x - 4, y - 4, w + 8, h + 8, rad + 4, 3, '#ffffff');
            const hit = (id, x, y, w, h, rad, act) => { if (focus === id) ring(x, y, w, h, rad); targets.push({ x, y, w, h, act: () => { this.at = id; return act(); } }); };
            const bottom = 512 + (r.extra || 0) - 8, top = 58;

            // ---- left: on the cluster ----
            const LX = 40, LW = 940;
            r.roundRect(LX, top, LW, bottom - top, 18, ST.panel);
            r.text(tx('On the cluster'), LX + 24, top + 40, 24, ST.text, T());
            r.text('Cluster Threeads ' + (k.version || ''), LX + LW - 24, top + 40, 17, ST.faint, T('right'));
            // the layouts
            const NL = LAYOUTS.length, pw = (LW - 48 - (NL - 1) * 16) / NL, ph = pw * 720 / 1920, py = top + 64, now = layoutNow();
            LAYOUTS.forEach((l, i) => {
                const x = LX + 24 + i * (pw + 16), sel = l.id === now;
                r.clip(x, py, pw, ph);
                try { if (l.id === 'full') full(r, x, py, pw, ph); else if (l.id === 'circle') circle(r, x, py, pw, ph); else part(r, x, py, pw, ph, l.id === 'pcard'); } catch (e) { /* the label stays */ }
                r.noclip();
                r.strokeRoundRect(x, py, pw, ph, 6, sel ? 3 : 1, sel ? ST.accent : ST.line);
                r.text(tx(l.label), x + pw / 2, py + ph + 32, 20, sel ? ST.text : ST.dim, T('center'));
                if (sel) r.roundRect(x + pw / 2 - 18, py + ph + 44, 36, 4, 2, ST.accent);
                hit('lay:' + l.id, x, py, pw, ph + 50, 6, () => setLayout(l));
            });
            // the card's colours: they belong to the card, so beside it and greyed without one
            const cy = py + ph + 76;
            r.fillRect(LX + 24, cy, LW - 48, 1, ST.line);
            const live = hasCard(), cw = 170, chh = 86, cx0 = LX + LW - 24 - 2 * cw - 24;
            r.text(tx('Card colours'), LX + 24, cy + 46, 22, live ? ST.text : ST.faint, T());
            if (live) {
                r.text(fit(r, tx('Google Maps in CarPlay (the only map with two modes now)'), 16, cx0 - LX - 48), LX + 24, cy + 74, 16, ST.dim, T());
                r.text(fit(r, tx('Set the mode in Google Maps first, then the same here'), 16, cx0 - LX - 48), LX + 24, cy + 96, 16, ST.dim, T());
            } else r.text(tx('No card with Part + song'), LX + 24, cy + 74, 16, ST.faint, T());
            const cyy = cy + 22, day = settings.get('cardDay');
            ['night', 'day'].forEach((v, i) => {
                const x = cx0 + i * (cw + 24), sel = live && day === v;
                r.text(tx(v === 'day' ? 'Day' : 'Night'), x + cw / 2, cyy + chh + 30, 18, sel ? ST.text : live ? ST.dim : ST.faint, T('center'));
                if (!live) { r.roundRect(x, cyy, cw, chh, 8, ST.track); return; }
                cardPic(r, x, cyy, cw, chh, v === 'day');
                if (sel) r.strokeRoundRect(x - 1, cyy - 1, cw + 2, chh + 2, 9, 3, ST.accent);
                hit('cardDay:' + v, x, cyy, cw, chh + 40, 8, () => set('cardDay', v));
            });

            // ---- right: on the road, the app ----
            const RX = 1000, RW = 1560 - RX, BH = 50;
            const groups = [['On the road', SEGS.slice(0, 2)], ['App', SEGS.slice(2)]];
            const gh = (bottom - BH - 12 - top - 12) / 2;
            groups.forEach((g, gi) => {
                const gy = top + gi * (gh + 12);
                r.roundRect(RX, gy, RW, gh, 18, ST.panel);
                r.text(tx(g[0]).toUpperCase(), RX + 20, gy + 28, 14, ST.faint, T());
                // a row per setting: its name on the left (and what it means now), its values on the right
                const rh = (gh - 44) / g[1].length;
                g[1].forEach((s, si) => {
                    const ry = gy + 40 + si * rh, vals = opts(s.key), cur = settings.get(s.key), sub = s.sub && s.sub();
                    if (si) r.fillRect(RX + 20, ry, RW - 40, 1, ST.line);
                    const sh2 = 42, sy = ry + (rh - sh2) / 2;
                    r.text(tx(s.label), RX + 20, sy + (sub ? 18 : 28), 19, ST.text, T());
                    if (sub) r.text(sub, RX + 20, sy + 40, 14, ST.dim, T());
                    const sx = RX + 190, sw = RW - 20 - 190;
                    r.roundRect(sx, sy, sw, sh2, 10, ST.track);
                    // each value as wide as its name needs, the room left shared out evenly
                    const names = vals.map((v) => { const n = s.names[v] != null ? s.names[v] : v; return s.key === 'lang' ? n : tx(n); });
                    const need = names.map((n) => r.textWidth(n, 16, T()) + 20), spare = Math.max(0, sw - 8 - need.reduce((a, b) => a + b, 0)) / vals.length;
                    let x = sx + 4;
                    vals.forEach((v, vi) => {
                        const w1 = need[vi] + spare, sel = v === cur, x0 = x;
                        if (sel) r.roundRect(x0, sy + 4, w1, sh2 - 8, 8, ST.accent);
                        r.text(fit(r, names[vi], 16, w1 - 8), x0 + w1 / 2, sy + 27, 16, sel ? '#ffffff' : ST.dim, T('center'));
                        hit(s.key + ':' + v, x0, sy + 4, w1, sh2 - 8, 8, () => set(s.key, v));
                        x += w1;
                    });
                });
            });
            // the buttons
            const bs = buttons(), bw = (RW - (bs.length - 1) * 10) / bs.length, by = bottom - BH;
            bs.forEach((b, i) => {
                const x = RX + i * (bw + 10);
                r.roundRect(x, by, bw, BH, 12, b.color ? '#2a1214' : ST.panel);
                r.text(fit(r, tx(b.label), 17, bw - 16), x + bw / 2, by + 32, 17, b.color || ST.text, T('center'));
                hit('btn:' + b.id, x, by, bw, BH, 12, b.run);
            });
            // the kit's Stop all says what a press does now (press again...): in the left panel's free corner
            const kb = bs.find((b) => b.sub && focus === 'btn:' + b.id);
            if (kb) { const v = typeof kb.sub === 'function' ? kb.sub() : kb.sub; r.text(fit(r, tx(String(v || '')), 16, LW - 48), LX + LW - 24, bottom - 22, 16, kb.color || ST.dim, T('right')); }
            return targets;
        },
        /** the place's index in the knob's order (the first value chosen if it is gone, e.g. the card's colours) */
        idx() { const s = stops(); const i = s.findIndex((q) => q[0] === this.at); return i; },
        move(d) {
            if (this.child) { this.child.move(d); return; }
            const s = stops();
            if (!this.controller || this.idx() < 0) {
                this.controller = true;
                this.at = 'lay:' + layoutNow();
                return;
            }
            this.at = s[Math.max(0, Math.min(s.length - 1, this.idx() + d))][0];
        },
        press() {
            if (this.child) return this.fromChild(this.child.press());
            if (!this.controller || this.idx() < 0) { this.move(0); return null; }
            return stops()[this.idx()][1]();
        },
        back() { if (this.child) return this.fromChild(this.child.back()); return 'close'; },
        /** on the first place: pushed up, the controller goes to the header's tabs */
        top() { if (this.child) return this.child.top ? this.child.top() : false; return this.idx() <= 0; },
        scroll(dy) { if (this.child && this.child.scroll) this.child.scroll(dy); },
        release() { if (this.child && this.child.release) this.child.release(); },
        fromChild(res) { return Promise.resolve(res).then((v) => { if (v === 'close') this.child = null; return null; }); },
    };
    return sh;
}

module.exports = { settingsSheet, full, circle, part, cardPic, RO, LAYOUTS };
