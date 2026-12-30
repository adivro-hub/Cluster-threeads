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

/** Full: the map on the whole screen, the speed on the left, the turn card on the right */
function full(r, t, bx, by, bw, bh) {
    const [x, y, w, h] = frame(bx, by, bw, bh);
    r.roundRect(x, y, w, h, 10, '#000000');
    map(r, x + 2, y + 2, w - 4, h - 4);
    // speed card and turn card
    r.roundRect(x + w * 0.06, y + h * 0.3, w * 0.16, h * 0.4, 5, '#0a0c10');
    r.text('50', x + w * 0.14, y + h * 0.56, Math.round(h * 0.16), '#ffffff', { align: 'center', font: 'bold' });
    r.roundRect(x + w * 0.62, y + h * 0.27, w * 0.24, h * 0.22, 5, '#0a0c10');
    r.roundRect(x + w * 0.62, y + h * 0.49, w * 0.24, h * 0.08, 0, '#11966e');
}

/** Part: the two gauges, the map between them */
function part(r, t, bx, by, bw, bh) {
    const [x, y, w, h] = frame(bx, by, bw, bh);
    r.roundRect(x, y, w, h, 10, '#000000');
    map(r, x + w * 0.27, y + h * 0.1, w * 0.46, h * 0.8);
    const rr = h * 0.36;
    [x + w * 0.13, x + w * 0.87].forEach((cx) => {
        r.arc(cx, y + h * 0.5, rr - 4, rr, 0, 360, '#5a6270');
        r.arc(cx, y + h * 0.5, rr - 5, rr + 1, 210, 300, '#ffffff');
    });
    r.text('50', x + w * 0.13, y + h * 0.56, Math.round(h * 0.16), '#ffffff', { align: 'center', font: 'bold' });
}

/** ctx.settingsTiles: the tiles and the app's own button (start / stop the theme) */
function tiles(o) {
    return {
        actions: () => [{ label: o.running() ? 'Stop theme' : 'Start theme', color: o.running() ? '#e1453a' : null, run: () => { o.toggle(); return null; } }],
        tiles: [
            { key: 'mapType', short: { full: 'Full', part: 'Part' }, pic: { full, part } },
            { key: 'cardDay', short: { night: 'Night', day: 'Day' } },
            { key: 'cardStyle', short: { card: 'Turn card', none: 'None' }, off: 'Only with Map: Part' },
            { key: 'speedLimit', short: { map: 'Camera + map', camera: 'Camera', off: 'Off' } },
            { key: 'units', short: { metric: 'Metric', uk: 'UK', us: 'US' } },
            { key: 'lang', short: { en: 'English', ro: 'Romana', th: 'Thai' } },
            { key: 'telemetry', short: { ask: 'Ask me', on: 'On', off: 'Off' } },
        ],
    };
}

module.exports = { tiles, full, part };
