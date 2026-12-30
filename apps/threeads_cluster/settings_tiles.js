'use strict';
/**
 * 0.45.0: the settings as tiles (the kit's sheet.js tileSheet, ctx.settingsTiles): a tile per setting with its values
 * as buttons, the map's two layouts as small pictures to press. The settings left out are under More settings.
 */

/** a drawing in the cluster's pixels (1920 x 720) scaled into the box: P.x(px), P.y(px), P.s(size) */
function scaler(x, y, w, h) {
    const k = Math.min(w / 1920, h / 720), ox = x + (w - 1920 * k) / 2, oy = y + (h - 720 * k) / 2;
    return { k, x: (v) => ox + v * k, y: (v) => oy + v * k, s: (v) => v * k };
}

/** the phone's map at night: dark ground, blocks, streets, the route and the car */
function map(r, P, x0, x1) {
    r.fillRect(P.x(x0), P.y(0), P.s(x1 - x0), P.s(720), '#1f2833');
    [[120, 80, 260, 150], [520, 40, 220, 170], [900, 300, 240, 190], [260, 420, 300, 200], [1300, 60, 260, 120], [1560, 380, 260, 220]]
        .forEach((b) => { if (b[0] < x1) r.fillRect(P.x(b[0]), P.y(b[1]), P.s(Math.min(b[2], x1 - b[0])), P.s(b[3]), '#2a3441'); });
    const st = '#4a5566';
    [[x0, 260, x1, 170], [x0, 640, x1, 520]].forEach((l) => r.line(P.x(l[0]), P.y(l[1]), P.x(l[2]), P.y(l[3]), Math.max(1.5, P.s(14)), st));
    [420, 820, 1240, 1660].forEach((v) => { if (v < x1) r.line(P.x(v), P.y(0), P.x(v + 60), P.y(720), Math.max(1.5, P.s(12)), st); });
    const cx = x0 + (x1 - x0) * 0.5;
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

/** Part (B8 card): the map on the left with the turn card, the M stripes, the speed and the song on the right */
function part(r, bx, by, bw, bh) {
    const P = scaler(bx, by, bw, bh);
    map(r, P, 0, 1400);
    turnCard(r, P, 70, 230, 455, 230);
    // the right panel behind the stripes
    r.quad([[P.x(1370), P.y(0)], [P.x(1920), P.y(0)], [P.x(1920), P.y(720)], [P.x(1180), P.y(720)]], '#2a1838');
    r.quad([[P.x(1338), P.y(0)], [P.x(1360), P.y(0)], [P.x(1172), P.y(720)], [P.x(1150), P.y(720)]], '#1c69d4');
    r.quad([[P.x(1362), P.y(0)], [P.x(1384), P.y(0)], [P.x(1196), P.y(720)], [P.x(1174), P.y(720)]], '#e1001a');
    r.text('49', P.x(1730), P.y(400), Math.round(P.s(190)), '#ffffff', { literal: true, font: 'inter', align: 'center' });
    r.roundRect(P.x(1640), P.y(180), P.s(180), Math.max(2, P.s(12)), P.s(6), '#7bd389');
    r.roundRect(P.x(1640), P.y(440), P.s(180), Math.max(2, P.s(12)), P.s(6), '#ffffff');
    bars(r, P, 1560, 500, [[200, '#c8ccd2'], [260, '#ffffff']]);
    r.fillRect(P.x(1190), P.y(660), P.s(730), P.s(60), '#000000');
}

// the texts in Romanian (Inter has the diacritics; Thai: English)
const RO = {
    'Settings': 'Setări', 'More settings': 'Mai multe setări', 'Stop all': 'Stop tot', 'Stop theme': 'Oprește tema', 'Start theme': 'Pornește tema',
    'Stops every app\'s work on the car': 'Oprește lucrul tuturor aplicațiilor', 'Press again to stop every app': 'Apasă din nou ca să oprești tot',
    'Map': 'Hartă', 'On the whole screen or between the gauges': 'Pe tot ecranul sau între ceasuri', 'Full': 'Full', 'Part': 'Part',
    'Card colours': 'Culori card', 'Google Maps in CarPlay (the only map with two modes now)': 'Google Maps în CarPlay (singura hartă cu 2 moduri acum)',
    'Set the mode in Google Maps first, then the same here': 'Alege întâi modul în Google Maps, apoi la fel aici', 'Night': 'Noapte', 'Day': 'Zi',
    'Card': 'Card', 'The right side of the map': 'Partea dreaptă a hărții', 'Only with Map: Part': 'Doar cu Hartă: Part', 'Turn card': 'Card viraj', 'Song': 'Melodie',
    'Speed limit': 'Limită de viteză', 'Signs and map': 'Semne și hartă', 'Camera + map': 'Cameră + hartă', 'Camera': 'Cameră', 'Off': 'Oprit',
    'Units': 'Unități', 'Metric': 'Metric', 'UK': 'UK', 'US': 'US',
    'Language': 'Limba', 'The cluster\'s texts': 'Textele de pe bord',
    'Data sharing': 'Partajare date', 'VIN, signs, theme problems': 'VIN, semne, probleme', 'Ask me': 'Întreabă', 'On': 'Pornit',
};

/** ctx.settingsTiles: o = { running(), toggle(), lang() } */
function tiles(o) {
    const units = { metric: 'km/h · km · °C', uk: 'mph · miles · °C', us: 'mph · miles · °F' };
    let font = null;
    try { font = { name: 'inter', data: require('./inter') }; } catch (e) { font = null; }
    return {
        font,
        text: (s) => (o.lang() === 'ro' && Object.prototype.hasOwnProperty.call(RO, s) ? RO[s] : s),
        actions: () => [{ label: o.running() ? 'Stop theme' : 'Start theme', run: () => { o.toggle(); return null; } }],
        pics: { key: 'mapType', label: 'Map', sub: 'On the whole screen or between the gauges', short: { full: 'Full', part: 'Part' }, pic: { full, part } },
        tiles: [
            { key: 'cardDay', label: 'Card colours', sub: ['Google Maps in CarPlay (the only map with two modes now)', 'Set the mode in Google Maps first, then the same here'], short: { night: 'Night', day: 'Day' } },
            { key: 'cardStyle', label: 'Card', sub: 'The right side of the map', short: { card: 'Turn card', none: 'Song' }, off: 'Only with Map: Part' },
            { key: 'speedLimit', label: 'Speed limit', sub: 'Signs and map', short: { map: 'Camera + map', camera: 'Camera', off: 'Off' } },
            { key: 'units', label: 'Units', sub: () => units[o.units()] || '', short: { metric: 'Metric', uk: 'UK', us: 'US' } },
            { key: 'lang', label: 'Language', sub: 'The cluster\'s texts', short: { en: 'EN', ro: 'RO', th: 'TH' } },
            { key: 'telemetry', label: 'Data sharing', sub: 'VIN, signs, theme problems', short: { ask: 'Ask me', on: 'On', off: 'Off' } },
        ],
    };
}

module.exports = { tiles, full, part, RO };
