'use strict';
/**
 * 0.45.0: the settings as tiles (the kit's sheet.js tileSheet, ctx.settingsTiles): a tile per setting with its values
 * as buttons, the map's two layouts as small pictures to press. The settings left out are under More settings.
 */

/** the cluster's shape (1920 x 720) in the picture's box: [x, y, w, h] */
function frame(x, y, w, h) {
    const k = Math.min(w / 1920, h / 720), fw = 1920 * k, fh = 720 * k;
    return [x + (w - fw) / 2, y + (h - fh) / 2, fw, fh];
}

/** a piece of map: dark ground, a few streets, the route in blue */
function map(r, x, y, w, h) {
    r.roundRect(x, y, w, h, 6, '#26303c');
    const st = '#3b4757';
    r.line(x, y + h * 0.3, x + w, y + h * 0.18, 3, st);
    r.line(x, y + h * 0.78, x + w, y + h * 0.62, 3, st);
    r.line(x + w * 0.25, y, x + w * 0.35, y + h, 3, st);
    r.line(x + w * 0.72, y, x + w * 0.62, y + h, 3, st);
    r.polyline([[x + w * 0.5, y + h], [x + w * 0.48, y + h * 0.7], [x + w * 0.66, y + h * 0.66], [x + w * 0.69, y + h * 0.4]], 5, '#1c69d4');
    r.circle(x + w * 0.5, y + h * 0.86, 5, '#ffffff');
}

/** Full: the map on the whole screen, the speed card on the left, the turn card on the right */
function full(r, bx, by, bw, bh) {
    const [x, y, w, h] = frame(bx, by, bw, bh);
    r.roundRect(x, y, w, h, 10, '#000000');
    map(r, x + 2, y + 2, w - 4, h - 4);
    r.roundRect(x + w * 0.05, y + h * 0.28, w * 0.15, h * 0.44, 6, '#05070c');
    r.text('50', x + w * 0.125, y + h * 0.58, Math.round(h * 0.2), '#ffffff', { literal: true, font: 'inter', align: 'center' });
    r.roundRect(x + w * 0.62, y + h * 0.26, w * 0.24, h * 0.3, 6, '#05070c');
    r.line(x + w * 0.655, y + h * 0.44, x + w * 0.655, y + h * 0.34, 3, '#ffffff');
    r.line(x + w * 0.655, y + h * 0.34, x + w * 0.675, y + h * 0.34, 3, '#ffffff');
    r.roundRect(x + w * 0.69, y + h * 0.33, w * 0.13, h * 0.05, 2, '#c8ccd2');
    r.roundRect(x + w * 0.69, y + h * 0.42, w * 0.09, h * 0.04, 2, '#6b7078');
}

/** Part: the two gauges, the map between them */
function part(r, bx, by, bw, bh) {
    const [x, y, w, h] = frame(bx, by, bw, bh);
    r.roundRect(x, y, w, h, 10, '#000000');
    map(r, x + w * 0.27, y + h * 0.1, w * 0.46, h * 0.8);
    const rr = h * 0.36, cy = y + h * 0.5;
    [x + w * 0.135, x + w * 0.865].forEach((cx) => {
        r.arc(cx, cy, rr - 3, rr, 0, 360, '#3a414d');
        r.arc(cx, cy, rr - 4, rr + 1, 225, 315, '#1c69d4');
    });
    r.text('50', x + w * 0.135, cy + h * 0.07, Math.round(h * 0.2), '#ffffff', { literal: true, font: 'inter', align: 'center' });
}

// the texts in Romanian (Inter has the diacritics; Thai: English)
const RO = {
    'Settings': 'Setări', 'More settings': 'Mai multe setări', 'Stop all': 'Stop tot', 'Stop theme': 'Oprește tema', 'Start theme': 'Pornește tema',
    'Stops every app\'s work on the car': 'Oprește lucrul tuturor aplicațiilor', 'Press again to stop every app': 'Apasă din nou ca să oprești tot',
    'Map': 'Hartă', 'On the whole screen or between the gauges': 'Pe tot ecranul sau între ceasuri', 'Full': 'Full', 'Part': 'Part',
    'Card colours': 'Culori card', 'As the phone\'s map': 'Ca harta din telefon', 'Night': 'Noapte', 'Day': 'Zi',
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
            { key: 'cardDay', label: 'Card colours', sub: 'As the phone\'s map', short: { night: 'Night', day: 'Day' } },
            { key: 'cardStyle', label: 'Card', sub: 'The right side of the map', short: { card: 'Turn card', none: 'Song' }, off: 'Only with Map: Part' },
            { key: 'speedLimit', label: 'Speed limit', sub: 'Signs and map', short: { map: 'Camera + map', camera: 'Camera', off: 'Off' } },
            { key: 'units', label: 'Units', sub: () => units[o.units()] || '', short: { metric: 'Metric', uk: 'UK', us: 'US' } },
            { key: 'lang', label: 'Language', sub: 'The cluster\'s texts', short: { en: 'EN', ro: 'RO', th: 'TH' } },
            { key: 'telemetry', label: 'Data sharing', sub: 'VIN, signs, theme problems', short: { ask: 'Ask me', on: 'On', off: 'Off' } },
        ],
    };
}

module.exports = { tiles, full, part, RO };
