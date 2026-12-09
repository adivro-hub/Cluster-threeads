'use strict';
/**
 * layout.js - where everything sits on cluster-render's `panel` target (1920x720, the whole cluster, over
 * the BMW gauges, under the warning lights). Only numbers and maths, no I/O: used by theme.js (on the unit),
 * preview.js (PNGs on the PC) and the tests.
 *
 * Measurements taken (MIT) from bimmer-lab/apps shared/visible.js, made on an X3 G01 with the same
 * 12.3" cluster (photos 05.11.2026): HOOD = the cowl hides the top corners; BELT = the seatbelt warning light,
 * drawn by BMW over the theme, in the bottom strip. To be checked on the X5 (test steps in the README).
 *
 * Node 8: no ?. / ?? / object spread.
 */

const PANEL = { w: 1920, h: 720 };
/** The Maps on cluster map (target `map`, 1088x480): the source we crop (src_*). */
const MAP_SRC = { w: 1088, h: 480 };
/** From here down is the BMW strip (clock, range, temperature, gear letter): we leave it TRANSPARENT. */
const STRIP_Y = 652;
/** Seatbelt warning light (G01): BMW draws it over us, in the strip. [x0, y0, x1, y1] */
const BELT = [587, 663, 626, 700];
/** First visible y on vertical x (the cowl hides what is above). */
const HOOD = [
    [0, 273], [100, 138], [200, 85], [300, 57], [400, 36], [500, 21], [600, 18], [700, 12], [800, 3], [900, 2],
    [1000, 1], [1100, 2], [1200, 5], [1300, 10], [1400, 19], [1500, 37], [1600, 67], [1700, 84], [1800, 128],
    [1900, 196], [1920, 240],
];
/** Driver attention camera (X5 G05, photos with the theme off from 07.12.2026): its housing at the top centre hides
 *  what is under it. Based on bimmer-lab shared/visible.js (MIT, [760, 0, 1160, 110]), widened from the photos. BMW puts
 *  its own navigation card right below it (y ~130). [x0, y0, x1, y1] */
const CAMERA = [740, 0, 1180, 112];
/** The smallest map area the producer draws (PROTOCOL.md "Hosting from layers"). */
const MIN_HOST = { w: 64, h: 32 };

function hoodY(x) {
    if (x <= HOOD[0][0]) return HOOD[0][1];
    for (let i = 1; i < HOOD.length; i++) {
        const a = HOOD[i - 1], b = HOOD[i];
        if (x <= b[0]) return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
    }
    return HOOD[HOOD.length - 1][1];
}

const even = (v) => 2 * Math.round(v / 2);

/**
 * The largest part of the map (src_x, src_y, src_w, src_h) with the same aspect as the rectangle (w x h),
 * placed vertically at `biasY` (0 = top, 0.5 = centre, 1 = bottom) and horizontally at `biasX` (default 0.5).
 * Even numbers.
 */
function srcCrop(w, h, biasY, biasX) {
    const by = biasY == null ? 0.5 : biasY, bx = biasX == null ? 0.5 : biasX;
    const want = w / h, have = MAP_SRC.w / MAP_SRC.h;
    let sw = MAP_SRC.w, sh = MAP_SRC.h;
    if (want > have) sh = Math.min(MAP_SRC.h, even(MAP_SRC.w / want));
    else sw = Math.min(MAP_SRC.w, even(MAP_SRC.h * want));
    return { src_x: even((MAP_SRC.w - sw) * bx), src_y: even((MAP_SRC.h - sh) * by), src_w: sw, src_h: sh };
}

/*
 * The variants (same as in Figma). Each: map = the map window (r = corner radius, `vig` = how wide the
 * edge vignette is, in px), gauges = the two gauges. kind 'ring' = small dial with an arc (A), 'chip' = label
 * with a bar (B). num = where the number sits, label = the small text under it.
 */
/*
 * Measured from the photos with the theme off (X5, 07.12.2026). The car draws the BMW on-board computer (music, Nm/kW,
 * total km / trip) in the middle of the rev counter, at ~x 1150-1460, y 200-500, NOT bottom right (there, in 0.1.0,
 * the window showed the rev counter). The turn card sits under the camera, like BMW's, slightly left, next to the window.
 */
const BMW_TRIP = { x: 1150, y: 190, w: 320, h: 320, r: 22 };
const TURN_RECT = { x: 620, y: 120, w: 520, h: 150 };

const VARIANTS = {
    a: {
        name: 'A - big map, small dials',
        map: { x: 280, y: 76, w: 1360, h: 560, r: 28, vig: 110, biasY: 0.5 },   // y 76: below the cowl, also in the corners
        gauges: {
            speed: { kind: 'ring', box: { x: 30, y: 200, w: 240, h: 240 }, num: { x: 50, y: 276, w: 200, h: 68 },
                label: { x: 50, y: 350, w: 200, h: 26, text: 'km/h' }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'ring', box: { x: 1650, y: 200, w: 240, h: 240 }, num: { x: 1670, y: 276, w: 200, h: 68 },
                label: { x: 1670, y: 350, w: 200, h: 26, text: 'x1000 rpm' }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    b: {
        name: 'B - full-width map, labels',
        map: { x: 0, y: 0, w: 1920, h: 640, r: 0, vig: 160, biasY: 0.6 },
        gauges: {
            speed: { kind: 'chip', box: { x: 40, y: 470, w: 300, h: 140 }, num: { x: 60, y: 484, w: 170, h: 84 },
                label: { x: 230, y: 534, w: 100, h: 26, text: 'km/h' }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'chip', box: { x: 1580, y: 470, w: 300, h: 140 }, num: { x: 1600, y: 484, w: 140, h: 64 },
                label: { x: 1750, y: 498, w: 110, h: 26, text: 'x1000' }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    /* B2 (the user liked it, 07.12.2026): like B, speed and rpm on the left, and on the right a window
     * (`bmw`) showing the BMW on-board computer exactly as the car draws it when you cycle through it: a `cutout`
     * through all panel layers, map included. Range stays in the bottom BMW strip (transparent).
     * Window POSITION: BMW_TRIP (measured from photos), adjustable in the settings. */
    b2: {
        name: 'B2 - full-width map + BMW on-board computer',
        map: { x: 0, y: 0, w: 1920, h: 640, r: 0, vig: 160, biasY: 0.6 },
        bmw: BMW_TRIP,
        turn: TURN_RECT,
        gauges: {
            speed: { kind: 'chip', box: { x: 40, y: 470, w: 300, h: 140 }, num: { x: 60, y: 484, w: 170, h: 84 },
                label: { x: 230, y: 534, w: 100, h: 26, text: 'km/h' }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'chip', box: { x: 360, y: 470, w: 260, h: 140 }, num: { x: 376, y: 484, w: 130, h: 64 },
                label: { x: 510, y: 498, w: 100, h: 26, text: 'x1000' }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    /* B3 (07.12.2026): B2 with the user's Figma changes - big speed and rpm (number + bar) in a
     * single label, no "km/h". No fuel: range is already in the BMW strip. */
    b3: {
        name: 'B3 - speed + rpm in one label, BMW on-board computer',
        map: { x: 0, y: 0, w: 1920, h: 640, r: 0, vig: 160, biasY: 0.6 },
        bmw: BMW_TRIP,
        turn: TURN_RECT,
        gauges: {
            speed: { kind: 'chip', box: { x: 40, y: 427, w: 394, h: 183 }, bar: null,
                num: { x: 68, y: 466, w: 210, h: 96, align: 0 }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'chip', bg: 0, box: { x: 287, y: 458, w: 112, h: 106 }, bar: { x: 4, y: 96, w: 104, h: 10 },
                num: { x: 290, y: 466, w: 110, h: 60, align: 0 }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    /* B4 (07.12.2026, drawn by the user in Figma after the first in-car test): no labels and no BMW
     * window. Left: speed (right-aligned, next to rpm), rpm with bar and below them the "average / instant" consumption
     * (on-board computer). Right: the turn card without background, lanes above. The map stops at y 568: from there down
     * belongs to the car (speed limit, Check Control messages, warnings, the strip). Nothing under the driver camera. */
    b4: {
        name: 'B4 - speed and consumption left, navigation right, BMW bottom area free',
        map: { x: 0, y: 0, w: 1920, h: 568, r: 0, vig: 120, biasY: 0.6 },
        stripY: 568,
        bmw: null,
        turn: { x: 1516, y: 270, w: 288, h: 150 },
        card: 'right',
        // subtle shade under the navigation (as in Figma), only for readability over the map
        shade: { x: 1300, y: 120, w: 620, h: 448, a: 0.75 },
        cons: {
            value: { x: 23, y: 397, w: 250, em: 25, align: 'right', color: [1, 1, 1, 1] },
            unit: { x: 282, y: 400, w: 120, em: 20, color: [0.63, 0.67, 0.72, 1], text: 'l/100 km' },
        },
        gauges: {
            speed: { kind: 'chip', bg: 0, box: { x: 29, y: 258, w: 216, h: 110 }, bar: null,
                num: { x: 29, y: 264, w: 210, h: 96, align: 1 }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'chip', bg: 0, box: { x: 273, y: 256, w: 112, h: 106 }, bar: { x: 4, y: 96, w: 104, h: 10 },
                num: { x: 276, y: 264, w: 104, h: 60, align: 0.5 }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    /* B5 (07.12.2026, after the second in-car test): in B4 the road (map centre) fell under the driver camera and
     * looked narrow. Map on the left ~2/3, on the WHOLE screen (no bottom BMW area, requested by the user), cut on the
     * right by an edge slanted at 25 degrees (like "/") with the M stripes. The stream is cropped to the right (biasX 1),
     * so the car (stream centre) lands at x ~620, left of the camera. Turn card top left of the map,
     * lanes under it. On the right, on black: speed, rpm with bar, gear and driving mode, range. No
     * vignette or outline on the panel edges (left, bottom). */
    b5: {
        name: 'B5 - map on the left 2/3 with navigation, slanted M edge, speed and rpm right',
        map: { x: 0, y: 0, w: 1440, h: 720, r: 0, vig: 110, biasY: 0.5, biasX: 1 },
        stripY: 720,
        slant: { x: 1440, deg: 25, band: 11 },
        bmw: null,
        turn: { x: 58, y: 304, w: 460, h: 112 },           // vertically centred; arrow ~100 px from the edge, like the speed on the right
        card: 'left',
        shade: { x: 0, y: 100, w: 820, h: 560, a: 0.7 },
        // no gear and no mode: BMW draws P / D (and the mode) at the bottom, over the theme
        // remaining range (requested instead of average consumption): the bottom BMW strip, where the car shows it, is covered
        // bottom row on the right, like the arrival-time row on the left: pump + range, rpm, average consumption;
        // right-aligned at `right` (same edge as the speed)
        info: { right: 1815, y: 657, em: 40, color: [1, 1, 1, 1] },
        gauges: {
            speed: { kind: 'chip', bg: 0, box: { x: 1440, y: 280, w: 380, h: 160 }, bar: null,
                num: { x: 1440, y: 280, w: 380, h: 160, align: 0.5 }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            // rpm: number and the white line on the map edge (slant = its thickness, px), filling bottom to top
            rpm: { kind: 'chip', bg: 0, box: { x: 1470, y: 400, w: 8, h: 8 }, bar: null, slant: 10, num: null,
                max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
};

/* B6 (08.12.2026, approved mockup): B5 with the speed lowered, right-aligned on the bottom row's edge (x 1810),
 * the digits 40 px above it (y ~498-628): no longer where the black square appears (y 270-445). Above the speed,
 * on one row: outside temperature (number and degree sign only) and the oil temperature line (12 px, filling from the
 * left between `min` and `max` degrees: blue below `cold`, white, red from `hot`). */
VARIANTS.b6 = Object.assign({}, VARIANTS.b5, {
    name: 'B6 - like B5, speed bottom right, outside and oil temperature above',
    gauges: {
        speed: Object.assign({}, VARIANTS.b5.gauges.speed, { box: { x: 1443, y: 481, w: 380, h: 160 },
            num: { x: 1443, y: 481, w: 380, h: 160, align: 1 } }),
        rpm: VARIANTS.b5.gauges.rpm,
    },
    temps: { cy: 455, ext: { x: 1536, w: 90, em: 40, color: [1, 1, 1, 1] },
        oil: { x: 1630, w: 180, h: 12, min: 40, max: 150, cold: 70, hot: 130 } },
});

/* B7 (08.12.2026, approved mockup): B4 with the map on the left (x 0-1288, stream at full height, car at x ~644, left
 * of the camera), full screen like B5 (no bottom BMW area), black map outline, no vignette on the panel edge.
 * On the map: the turn card, lanes and the arrival-time row from B5. On the right, on black: speed, rpm with bar
 * and consumption from B4, shifted by 1397 px. */
/* B8 (08.12.2026, approved mockup): the black square fix. In-car tests (0.5.2-0.5.3): the cluster draws
 * the square (x ~1420-1630, y 270-445) when the panel covers the bottom BMW strip in the area x 960-1440; with the area free, it doesn't.
 * B8 = B6 with the `free` zone left free (hole in the background + cutout over the map: the BMW strip shows, COMFORT / P),
 * the M edge moved left (0.6.0: x 1225 at y 0, 25 degrees; 0.6.1: x 1145, 18 degrees) so at y 568 it lands exactly at x 960 (the zone sits in the black on the
 * right, doesn't look cut out), speed right-aligned and vertically centred, temperatures above it. */
VARIANTS.b8 = Object.assign({}, VARIANTS.b6, {
    name: 'B8 - like B6, centred speed, BMW strip free at COMFORT / P (no square)',
    // 0.6.1 (after the in-car test): edge more upright (18 degrees); turn card further left.
    // 0.6.3: in the car (0.6.2) it is enough to keep only the COMFORT / P line free (x 1080-1440, y 660-720), as in
    // the friend's app: no square. The M edge reaches x 1080 at y 660 (more map), the map wide enough to
    // reach the edge, the car (route) in the middle of the visible map (x ~570)
    // 0.6.4: in the car (0.6.3) the smaller area works too, x 1200-1440, y 672-720 (mode and P, without the grey rectangle);
    // the M edge reaches x 1200 at y 672, map 1420 wide, route at x ~635
    // 0.6.5: edge 40 px further left (requested after the in-car photo): x 1160 at y 672
    slant: Object.assign({}, VARIANTS.b6.slant, { x: 1378, deg: 18 }),
    map: Object.assign({}, VARIANTS.b6.map, { w: 1420, biasX: 0.85 }),
    turn: Object.assign({}, VARIANTS.b6.turn, { x: 28, y: 270 }),
    // 0.7.0 (Figma mockup, node 30:2): the arrival-time row aligned with the arrow (x 78)
    trip: { x: 78 },
    // 0.8.15: shade centred on the turn card (content x ~78-470, y ~285-465), only when the card is shown (with Waze it isn't:
    // the shade stayed on the map with nothing over it); was x 0-820, y 100-660, centred right of the card
    shade: { x: 0, y: 145, w: 660, h: 460, a: 0.7, withCard: true },
    // 0.7.4: larger free zone (x 1190-1450, y 660-720): a test of whether the square came back because mode / P
    // were slightly covered
    free: { x: 1190, y: 660, w: 260, h: 60 },
    // 0.7.5 (Figma 45:2): the whole right column 40 px lower (speed digits 303-432, same spacing).
    // 0.7.4: rpm line back at y 432 (in 0.7.2 the BMW black square, ~x 1440-1630, y 270-446, cut off its
    // left part; the test: with the larger free zone it no longer appears). 0.7.2: temperatures 40 px from the speed digits (263-392); the dash is curved at the top, left and
    // right: the corner x 1775+, y < 125 is not visible (it cut "-1 °C"). 0.7.0 (Figma): speed higher; rpm no longer on the M edge but a line under the speed (rpmBar, white, red
    // from `red`); above the speed the outside temperature ("-2 °C") and under it the oil line (green = normal),
    // right-aligned; under the rpm the date and time; bottom row: rpm, range, consumption
    gauges: {
        // 0.8.2: digits 20% smaller (requested after a drive): box 128 instead of 160, same centre (y ~365)
        speed: Object.assign({}, VARIANTS.b6.gauges.speed, { box: { x: 1443, y: 301, w: 380, h: 128 },
            num: { x: 1443, y: 301, w: 380, h: 128, align: 1 },
            // 0.8.3: "km/h" under the digits (~419), small and grey, right-aligned with them
            label: { x: 1623, y: 427, w: 200, h: 26, text: 'km/h', align: 'right', color: '#808080' },
            // 0.8.31 (Figma 115:2): with no speed (car stopped) "Let's Go" instead of the digits and "km/h"; the digits
            // ("--") looked odd on the cluster
            idle: { x: 1443, y: 320, w: 380, em: 64, text: "Let's Go", color: [1, 1, 1, 1] } }),
        rpm: { kind: 'chip', bg: 0, box: { x: 1525, y: 473, w: 8, h: 8 }, bar: null, num: null, max: 5000, red: 4400,
            color: [1, 1, 1, 1] },
    },
    rpmBar: { x: 1525, y: 473, w: 298, h: 12, fromRight: true },   // fills from the right (under the speed digits)
    temps: { ext: { right: 1823, y: 209, w: 200, em: 40, unit: ' \u00b0C', color: [1, 1, 1, 1] },
        oil: { x: 1643, y: 263, w: 180, h: 12, min: 40, max: 150, cold: 70, hot: 130, normal: [0.53, 0.84, 0.52, 1],
            fromRight: true } },   // 0.8.4: fills from the right, like the rpm line
    clock: { right: 1824, y: 502, w: 420, em: 30, color: [1, 1, 1, 1] },
    // 0.9.0 (Figma 119:2): the car's warnings (Check Control), subtle: triangle + message between the date and the bottom row,
    // right-aligned; white = new / red active, grey = old yellow still active; "+N" = other active messages
    warn: { right: 1824, cy: 584, em: 24, moreEm: 20, tri: { w: 32, h: 28 }, gap: 10, maxW: 365,
        white: [1, 1, 1, 1], dim: [0.62, 0.64, 0.68, 1], red: '#dc211c', yellow: '#fab81a' },
    // 0.8.6: 34 px (was 40), so the tank fits too without entering the free BMW zone (x < 1450)
    // 0.8.14: range yellow below 100 km, red below 50 (rangeWarn: the colors)
    info: Object.assign({}, VARIANTS.b6.info, { right: 1823, order: 'rpm', em: 34, y: 662,
        rangeWarn: { yellow: [1, 0.80, 0.10, 1], red: [0.93, 0.18, 0.15, 1] } }),
    // 0.8.0 (Figma 37:2 / 37:73, approved): the circle from the BC button on the stalk, over the M edge; corner of the
    // 346 px circle from Figma (the layer is 358, with 6 px around for the consumption circle)
    // 0.8.19: the BC button screens = a card like the media one, in the same place (Figma 82:687 pressure, 82:797 consumption)
    bc: { card: { x: 1051, y: 224, w: 324, h: 318, r: 20, color: [10, 13, 18, 255] },
        dots: [[1128, 367], [1288, 367], [1128, 478], [1288, 478]], car: { x: 1138, y: 310, w: 150, h: 200 } },
    // 0.8.7: speed limit read by the camera (round sign), left of the speed digits, centred on them (y ~365)
    limit: { x: 1462, y: 317, d: 100, em: 40,
        // 0.8.13: number 4 px lower (in the car, 0.8.12, it sat ~4 px above the circle centre)
        dy: 4,
        // 0.8.9: speed digit color above the limit (L.overLimit)
        yellow: [1, 0.80, 0.10, 1], red: [0.93, 0.18, 0.15, 1],
        // 0.8.33: removed from the screen (requested: the camera doesn't read well); no sign, no colored digits either. off: false brings it back
        off: true },
    // 0.8.16 (Figma 68:2): no overtaking left of the limit, `noPass: { x: 1343, y: 317, d: 100 }`;
    // 0.8.32: removed (requested). Without `noPass` the theme no longer draws it; the camera signal stays only in the log
        // 0.8.17: without CarPlay, the map window stays closed (black) and says so (Figma 77:2)
        noPhone: { x: 100, y: 312, w: 1000, em: 34, color: [0.56, 0.59, 0.63, 1], text: 'Connect your phone to CarPlay' },
        // 0.8.18: now playing (Figma 82:376): the card at step 0 of the BC button, blurred cover art on the black panel;
        // 0.8.19: volume attached to the left of the card, 5 s
        media: {
            card: { x: 1051, y: 224, w: 324, h: 318, r: 20, color: [10, 13, 18, 255] },
            cover: { x: 34, y: 28, w: 256, h: 144, r: 6 },
            title: { x: 34, y: 186, w: 256, em: 25, lh: 30, color: [1, 1, 1, 1] },
            // 0.8.30 (Figma 112:2): for music the track on one line (title), the artist below, grey
            artist: { y: 218, em: 20, color: [0.6, 0.6, 0.6, 1] },
            time: { right: 290, y: 255, em: 20, color: [0.85, 0.87, 0.90, 1] },
            bar: { x: 34, y: 284, w: 256, h: 6, color: [0.95, 0.33, 0.12, 1] },
            // down to y 656: the free BMW zone (mode and P, y 660-720) stays untouched
            // 0.8.22 (Figma 82:376): across the whole panel; full up to x 1400, then fades to 45% by x 1700 (also behind the speed)
            bg: { x: 1144, y: 0, w: 776, h: 656, iw: 776, ih: 656, fadeFrom: 1400, fadeTo: 1700, floor: 0.45, bottom: 540, dim: 0.75, alpha: 0.9,
                grid: [100, 85], soft: 1 },   // 0.8.24: cover scaled down to 100x85 (not 6x5): slightly blurred, you can still see what is on it
            // 0.8.21: radio (coordinates relative to the card). With a logo (Figma 92:1149): square logo, title lower, "90.8 MHz";
            // with a wide picture (0.8.25): like music, "90.8 MHz" on the time row
            radio: { logo: { x: 90, y: 47, w: 144, h: 144, r: 10 }, titleY: 205, wideLabelY: 262, label: { y: 245, em: 20 }, grey: [0.6, 0.6, 0.6, 1] },
            // 0.8.26: anything without an image (radio without a logo, shows, tracks without cover art) = the artist image from Figma 82:376
            // (orange -> brown -> purple, diagonal) in place of the cover and faded on the right. Music and shows: only
            // after wait ms without a cover (a track's arrives in ~2 s); radio: immediately
            placeholder: { wait: 4000, w: 256, h: 144, kx: 1, ky: 0.4, stops: [[0, [217, 115, 51]], [0.55, [140, 77, 64]], [1, [51, 41, 77]]] },
            vol: { x: 858, y: 360, w: 196, h: 56, em: 30, textX: 66, textY: 10, color: [10, 13, 18, 224], ms: 5000 },
        },
});

VARIANTS.b7 = (function () {
    const b = VARIANTS.b4, dx = 1397, mv = (r) => Object.assign({}, r, { x: r.x + dx });
    const g = {};
    Object.keys(b.gauges).forEach((k) => {
        const q = b.gauges[k];
        g[k] = Object.assign({}, q, { box: mv(q.box), num: q.num ? mv(q.num) : q.num });
    });
    return Object.assign({}, b, {
        name: 'B7 - map left with navigation, speed and consumption right, full screen',
        map: { x: 0, y: 0, w: 1288, h: 720, r: 0, vig: 200, biasY: 0.5 },
        stripY: 720,
        edge: 'black',
        turn: VARIANTS.b5.turn,
        card: 'left',
        shade: VARIANTS.b5.shade,
        gauges: g,
        cons: { value: mv(b.cons.value), unit: mv(b.cons.unit) },
    });
})();

/*
 * The turn + ETA card (B2, B3: in the `turn` rectangle, 520x150), as in Figma. Coordinates relative to the card corner.
 * arrow: the arrow (ARROW_FS); the rest: text layers (PROTOCOL.md "Text") with font `big` or `small` (art.js) at
 * size `em` (px, as in Figma) and their color.
 */
const TURN_CARD = {
    arrow: { x: 24, y: 30, w: 90, h: 90 },
    texts: {
        dist: { x: 136, y: 22, w: 250, em: 48, font: 'big', color: [1, 1, 1, 1] },
        road: { x: 138, y: 80, w: 250, em: 26, font: 'small', color: [0.79, 0.82, 0.86, 1] },
        eta: { x: 400, y: 22, w: 104, em: 30, font: 'big', color: [0.31, 0.64, 1, 1] },
        left: { x: 400, y: 64, w: 104, em: 22, font: 'small', color: [0.54, 0.59, 0.66, 1] },
        km: { x: 400, y: 96, w: 104, em: 22, font: 'small', color: [0.54, 0.59, 0.66, 1] },
    },
    /* The row under the card (only when there are lanes or a "then"): y relative to the card, height; lanes in
     * `cell` px cells; the "then" group: the text, the small arrow and the distance to the second turn. The row width
     * shrinks to the number of lanes (theme.js _strip). */
    strip: { y: 156, h: 56, pad: 16, cell: 42,
        then: { text: { em: 22, w: 46, y: 15 }, arrow: { dx: 48, y: 8, w: 40, h: 40 }, gap: { dx: 94, em: 22, w: 70, y: 15 } } },
};

/* The B4 turn card (right, no background, as in Figma): arrow, distance and street; below, on one row, arrival
 * time, remaining time and km, all white. Lanes (and "then") above the card, centred on it. */
const TURN_CARD_RIGHT = {
    bg: false,
    arrow: { x: 0, y: 0, w: 90, h: 90 },
    texts: {
        dist: { x: 111, y: 3, w: 250, em: 48, font: 'big', color: [1, 1, 1, 1] },
        road: { x: 113, y: 61, w: 260, em: 26, font: 'small', color: [0.79, 0.82, 0.86, 1] },
        eta: { x: 16, y: 111, w: 100, em: 30, font: 'big', color: [1, 1, 1, 1] },
        left: { x: 121, y: 116, w: 92, em: 25, font: 'small', color: [1, 1, 1, 1] },
        km: { x: 217, y: 116, w: 100, em: 25, font: 'small', color: [1, 1, 1, 1] },
    },
    strip: { y: -79, h: 56, pad: 16, cell: 42, center: true, maxW: 400,
        then: { text: { em: 22, w: 46, y: 15 }, arrow: { dx: 48, y: 8, w: 40, h: 40 }, gap: { dx: 94, em: 22, w: 70, y: 15 } } },
};

/* The B5 card (top left of the map): like the B4 one, ~25% larger (requested after the test), lanes under it,
 * left-aligned (the cowl is above). */
const TURN_CARD_LEFT = {
    bg: false,
    center: true,     // rows centred on each other (theme.js _center), lanes centred under them
    anchor: 'left',   // the block starts at turn.x
    arrow: { x: 0, y: 0, w: 112, h: 112 },
    texts: {
        dist: { x: 138, y: 2, w: 300, em: 60, font: 'big', color: [1, 1, 1, 1] },
        road: { x: 140, y: 76, w: 320, em: 32, font: 'small', color: [0.79, 0.82, 0.86, 1] },
    },
    // arrival time, remaining time and km: one row at the bottom, same font and color (panel coordinates)
    trip: { x: 105, y: 657, w: 600, em: 40, font: 'small', color: [1, 1, 1, 1] },
    strip: { y: 132, h: 66, pad: 18, cell: 50, maxW: 460, center: true,
        then: { text: { em: 27, w: 56, y: 18 }, arrow: { dx: 58, y: 10, w: 46, h: 46 }, gap: { dx: 110, em: 27, w: 84, y: 18 } } },
};

/** The variant's turn card. */
function turnCard(v) {
    const c = v.card === 'right' ? TURN_CARD_RIGHT : v.card === 'left' ? TURN_CARD_LEFT : TURN_CARD;
    // the variant can move the arrival-time row (B8: trip.x)
    return v.trip && c.trip ? Object.assign({}, c, { trip: Object.assign({}, c.trip, v.trip) }) : c;
}

/** Where the bottom BMW area (transparent) starts in the variant. */
function stripY(v) { return v && v.stripY ? v.stripY : STRIP_Y; }

/*
 * Average consumption: the car's on-board computer (KombiIF . statusBordcomputerAverage . consumptionAverage1BC1, in
 * tenths, 65535 = no data), same as the kit's Live Data app; it is the "since start" average shown on the cluster.
 * In 0.2.x we read ResetLogic averageConsumption / currentConsumption: in the car it came as 0 (07.12.2026).
 * Returns l/100 km or null (no data, 0, a unit other than l/100 km).
 */
function bcAvgOf(v) {
    if (!v || typeof v !== 'object') return null;
    const u = v.statusUnitOfMeasurementConsumptionBC;
    if (u != null && u !== 'VERBRAUCH_IN_L_S_100KM' && u !== 1) return null;
    const n = typeof v.consumptionAverage1BC1 === 'string' ? Number(v.consumptionAverage1BC1) : v.consumptionAverage1BC1;
    if (typeof n !== 'number' || !isFinite(n) || n <= 0 || n >= 65535) return null;
    const l = n / 10;
    return l < 100 ? l : null;
}

/** Range (KombiIF . statusRangeTankStatus . range, km, like Live Data; 4095 = no data): km or null. */
function rangeOf(v) {
    const x = v && typeof v === 'object' ? v.range : null;
    const n = typeof x === 'string' ? Number(x) : x;
    return typeof n === 'number' && isFinite(n) && n >= 0 && n < 4095 ? n : null;
}

/** Fuel tank (KombiIF . statusRangeTankStatus . fluidLevelFuelTank, litres, like Live Data; 255 = no data) as a percentage
 *  of TANK_L (X5 G05 30d: 80 l): 0-100 or null. */
const TANK_L = 80;
function tankOf(v) {
    const x = v && typeof v === 'object' ? v.fluidLevelFuelTank : null;
    const n = typeof x === 'string' ? Number(x) : x;
    return typeof n === 'number' && isFinite(n) && n >= 0 && n < 255 ? Math.min(100, n / TANK_L * 100) : null;
}

/** Average speed (KombiIF . statusBordcomputerAverage . speedAverage1BC1, x0.1 km/h, 65535 = no data): km/h or null. */
function avgSpeedOf(v) {
    const x = v && typeof v === 'object' ? v.speedAverage1BC1 : null;
    const n = typeof x === 'string' ? Number(x) : x;
    return typeof n === 'number' && isFinite(n) && n > 0 && n < 65535 ? n / 10 : null;
}

/** Tyre pressure (TPMS . statusTyrePressure / statusTargetTyrePressure, x0.1 bar, 65535 = no data):
 *  [FL, FR, RL, RR] in bar (null = unknown). pre = 'actualValuePressureTyre' or 'targetPressureTyre'. */
function tyresOf(v, pre) {
    return ['FLH', 'FRH', 'RLH', 'RRH'].map((k) => {
        const x = v && typeof v === 'object' ? v[pre + k] : null;
        const n = typeof x === 'string' ? Number(x) : x;
        return typeof n === 'number' && isFinite(n) && n > 0 && n < 255 ? n / 10 : null;
    });
}

/**
 * Color of a wheel's dot (0.8.20): 0 grey (unknown), 1 green, 2 yellow = different from the recommended one (by 0.2 bar
 * or more, below or above; 0.1 is just sensor noise), 3 red = alarm: 0.4 bar or more below the
 * recommended one (BMW warns at about 20% loss, ~0.5 bar; here a bit earlier). No target: green.
 */
function tyreState(p, target) {
    if (p == null) return 0;
    if (target == null) return 1;
    const d = p - target, e = 1e-9;
    return -d >= 0.4 - e ? 3 : Math.abs(d) >= 0.2 - e ? 2 : 1;
}

/**
 * State of the four wheels [FL, FR, RL, RR]. Besides tyreState: "dropping" = a wheel 0.3 bar or more below the other one
 * on the same axle and below the recommended one -> red. Temperature (driving, sun, cold) changes the pressure of all wheels
 * at once; a wheel losing air falls behind its pair.
 */
function tyreStates(ps, targets) {
    ps = ps || []; targets = targets || [];
    return [0, 1, 2, 3].map((i) => {
        const p = ps[i], t = targets[i], s = tyreState(p, t), q = ps[i ^ 1];
        if (s === 0 || s === 3) return s;
        if (q != null && q - p >= 0.3 - 1e-9 && (t == null || p < t)) return 3;
        return s;
    });
}

/** "7.2" (average only) or "7.2 / 27.4" (average / instant); "--" for what is missing; '' if both are missing. */
function fmtCons(avg, cur) {
    if (avg == null && cur == null) return '';
    const f = (x) => (x == null ? '--' : (Math.round(Math.min(99.9, x) * 10) / 10).toFixed(1));
    return cur == null ? f(avg) : f(avg) + ' / ' + f(cur);
}

/** B5, bottom row on the right: "COMFORT     611 km     2.2     7.4 l" (mode, range, rpm in thousands with one
 *  decimal, average consumption); what is missing is skipped, '' if all are missing. Not the gear: the car shows it right there, over the theme. */
function bottomText(range, rpm, cons, mode, order, tank, units) {
    const p = bottomParts(range, rpm, cons, mode, order, tank, units);
    return p.mid ? p.pre + p.preSep + p.mid + p.postSep + p.post : p.pre;
}

/**
 * 0.8.14: the bottom row in three pieces, so the range ("126 km") can have its own color: { pre, preSep, mid, postSep, post }.
 * No range: all the text in `pre`, the rest ''. Separators are kept apart (no spaces at the ends of the texts).
 */
function bottomParts(range, rpm, cons, mode, order, tank, units) {
    const un = units || { dist: 'km', cons: 'l' };   // 0.12.0: already converted (units.js); these are the labels
    const before = [], after = [], r = rpm != null ? (Math.round(rpm / 100) / 10).toFixed(1) : null;
    // 0.12.0: mpg is longer than "l": whole mpg and tighter spaces, so the row still ends right of x 1450
    const mpg = un.cons === 'mpg';
    const sep = order === 'rpm' ? (mpg ? '  ' : '   ') : '     ';   // B8 (with the tank): tighter, so it stays out of the free BMW zone (x < 1450)
    if (mode) before.push(String(mode).slice(0, 16));
    // order 'rpm' (B8): rpm first
    if (r != null && order === 'rpm') before.push(r);
    // 0.8.6: tank percentage next to the range ("611 km  52%"); without range, on its own
    const tk = tank != null ? Math.round(tank) + '%' : null;
    const mid = range != null ? Math.round(range) + ' ' + un.dist : '';
    if (range != null) { if (tk) after.push(tk); } else if (tk) before.push(tk);
    const rest = [];
    if (r != null && order !== 'rpm') rest.push(r);
    if (cons != null) rest.push((mpg ? String(Math.round(Math.min(cons, 999))) : fmtCons(cons, null)) + ' ' + un.cons);
    if (!mid) return { pre: before.concat(rest).join(sep), preSep: '', mid: '', postSep: '', post: '' };
    const post = (tk ? tk + (rest.length ? sep : '') : '') + rest.join(sep);
    return { pre: before.join(sep), preSep: before.length ? sep : '', mid: mid,
        postSep: post ? (tk ? '  ' : sep) : '', post: post };
}

/** 0.8.14: range: 0 = normal, 1 = yellow (below 100 km), 2 = red (below 50 km). */
function rangeWarn(km) {
    if (km == null || !isFinite(km)) return 0;
    const n = Math.round(km);
    return n < 50 ? 2 : n < 100 ? 1 : 0;
}

/** The variant's slanted edge as u_slant [x at y 0, dx/dy, stripe width, 1] or zero. "/": x decreases downwards. */
function slantU(v) {
    const k = v.slant;
    if (!k) return [0, 0, 0, 0];
    return [k.x, -Math.tan(k.deg * Math.PI / 180), k.band || 0, 1];
}
/** x of the slanted edge at y (or the panel width without an edge). */
function slantX(v, y) { const u = slantU(v); return u[3] ? u[0] + u[1] * y : PANEL.w; }

/*
 * Gear (VehicleInformation, as in the kit's Live Data app): statusGearboxDrive (stage P=1 R=2 N=3 D=4, gear
 * G1=3 ... G10=12) or DataPowerTrain2.statusGearSelectionDrive (N=1 R=2 P=3 NP=4, _1=5 ... _9=13). "D4", "P", null.
 */
function gearOf(gbx, dpt2) {
    if (gbx && typeof gbx === 'object') {
        const st = gbx.statusActualStageDrive, g = gbx.statusActualGearDrive;
        const stage = { P: 'P', R: 'R', N: 'N', D: 'D', S: 'S', M: 'M', 1: 'P', 2: 'R', 3: 'N', 4: 'D' }[st];
        const gear = typeof g === 'number' ? (g >= 3 && g <= 12 ? g - 2 : null) : /^G\d+$/.test(String(g)) ? Number(String(g).slice(1)) : null;
        if (stage) return stage + ((stage === 'D' || stage === 'S' || stage === 'M') && gear ? gear : '');
    }
    if (dpt2 && typeof dpt2 === 'object') {
        const x = dpt2.statusGearSelectionDrive;
        const n = typeof x === 'number' ? x : { N: 1, R: 2, P: 3, NP: 4 }[x] || (/^_\d$/.test(String(x)) ? 4 + Number(String(x).slice(1)) : 0);
        if (n === 1) return 'N';
        if (n === 2) return 'R';
        if (n === 3) return 'P';
        if (n >= 5 && n <= 13) return 'D' + (n - 4);
    }
    return null;
}

/* Driving mode (FES . statusFESVehicleDynamicSwitchHMI . actualValueModeDrivingExperience, like Live Data). */
const MODES = { SPORT_DYNAMIC: 'SPORT', SPORT_EXPERT: 'SPORT+', ECO_PRO_EFFICIENT: 'ECO PRO', 1: 'SPORT', 2: 'SPORT+',
    3: 'SPORT IND.', 4: 'COMFORT', 5: 'COMFORT+', 6: 'COMFORT IND.', 7: 'ECO PRO', 8: 'ECO PRO+', 9: 'ECO PRO IND.', 10: 'ADAPTIVE' };
function modeOf(v) {
    const x = v && typeof v === 'object' ? v.actualValueModeDrivingExperience : v;
    if (x == null || x === '') return null;
    if (MODES[x]) return MODES[x];
    if (typeof x === 'number' || /UNGUELTIG|UNBEFUELLT|INITIALISIERUNG|NICHT_VERFUEGBAR|RESERVIERT|FEHLER/.test(String(x))) return null;
    return String(x).replace(/_+/g, ' ').trim().toUpperCase().slice(0, 14) || null;
}

function variant(id) {
    const v = VARIANTS[id || 'a'];
    if (!v) throw new Error('unknown variant: ' + id);
    return v;
}

/*
 * How the map fits (the "Map" setting): 'fill' = across the full width of the variant's rectangle, cropped top and bottom and
 * stretched (the map's 1088 px width over 1920); 'full' = the whole map sent by the phone (1088x480), at the rectangle's
 * height, centred, with dark margins on the sides: you see more and it is less stretched.
 * The zoom itself is chosen by the phone (with CarPlay, iOS). Only for the variants with a full-width map.
 */
const MAP_FITS = ['fill', 'full'];
function withFit(v, fit) {
    const m = v.map;
    if (fit !== 'full' || m.w < PANEL.w) return v;
    const w = Math.min(m.w, even(MAP_SRC.w * m.h / MAP_SRC.h));
    // wider vignette: the map edges fade into black
    const map = Object.assign({}, m, { x: m.x + even((m.w - w) / 2), w: w, vig: Math.max(m.vig, 200) });
    return Object.assign({}, v, { map: map, fit: 'full' });
}

/** The `host` message for the variant (cr.host('panel', ...)): where the map goes and which part of it. */
function hostOpts(v, shown) {
    const m = v.map, c = srcCrop(m.w, m.h, m.biasY, m.biasX);
    return { target: 'map', x: m.x, y: m.y, w: m.w, h: m.h, src_x: c.src_x, src_y: c.src_y, src_w: c.src_w, src_h: c.src_h,
        shown: shown !== false };
}

/** The variant's BMW window, with the settings adjustment (bmwRect {x,y,w,h}) if given and it fits the map; otherwise null. */
function bmwWindow(v, override) {
    if (!v.bmw) return null;
    const r = { x: v.bmw.x, y: v.bmw.y, w: v.bmw.w, h: v.bmw.h, r: v.bmw.r };
    const o = override;
    if (o && o.w >= 40 && o.h >= 40 && o.x >= 0 && o.y >= 0 && o.x + o.w <= PANEL.w && o.y + o.h <= STRIP_Y) {
        r.x = Math.round(o.x); r.y = Math.round(o.y); r.w = Math.round(o.w); r.h = Math.round(o.h);
    }
    return r;
}

/** Outside temperature (EnvironmentalInformation . ExteriorTemperature . temperatureExterior: raw / 2 - 40,
 *  like the kit's Live Data; 255 = no data): degrees C or null. */
function outsideOf(v) {
    const x = v && typeof v === 'object' ? v.temperatureExterior : v;
    const n = typeof x === 'string' ? Number(x) : x;
    if (typeof n !== 'number' || !isFinite(n) || n < 0 || n >= 255) return null;
    return n / 2 - 40;
}
/** Oil temperature (CDS . statusEngineTemperature . temperatureEngineOilDrive: raw - 48, like kit/car.js; 255 = no
 *  data): degrees C or null. */
function oilOf(v) {
    const x = v && typeof v === 'object' ? v.temperatureEngineOilDrive : v;
    const n = typeof x === 'string' ? Number(x) : x;
    if (typeof n !== 'number' || !isFinite(n) || n < 0 || n >= 255) return null;
    return n - 48;
}
/** "4°", "-3°" or '' (unknown). */
function fmtTemp(c, unit) { return c == null || !isFinite(c) ? '' : Math.round(c) + (unit || '°'); }
/** The oil line: { frac (0..1), color } for `oil` (the variant's T.oil); frac 0 / null when unknown. */
function oilBar(c, O) {
    if (c == null || !isFinite(c)) return { frac: 0, known: false, color: [0.31, 0.64, 1, 1] };
    const f = Math.max(0, Math.min(1, (c - O.min) / (O.max - O.min)));
    const color = c < O.cold ? [0.31, 0.64, 1, 1] : c >= O.hot ? [0.86, 0.20, 0.17, 1] : O.normal || [0.95, 0.96, 0.97, 1];
    return { frac: f, known: true, color: color };
}

/** Displayed speed / rpm: whole number km/h; rpm in thousands with one decimal ("1.8"). */
function fmtSpeed(kmh) { return kmh == null || !(kmh >= 0) ? '--' : String(Math.min(399, Math.round(kmh))); }
function fmtRpm(rpm) { return rpm == null || !(rpm >= 0) ? '-.-' : (Math.round(Math.min(9900, rpm) / 100) / 10).toFixed(1); }

/*
 * Instant consumption (0.8.5), as in the kit's Live Data app: CDS2 . statusInjectionVolume .
 * injectionVolumeFuelEngine is a 16-bit counter of injected diesel (wraps to 0). Its rate (steps / s,
 * over at least one second) x FUEL_K = l/h. The kit learns FUEL_K from engine diagnostics; here it is the scale from the
 * kit's demo (1 step = 1 microlitre), to be checked against the BC average consumption (the log: "instant consumption").
 */
const FUEL_K = 0.0036;
class FuelFlow {
    constructor(k) { this.k = k || FUEL_K; this.last = null; this.acc = 0; this.accT = 0; this.rate = null; this.total = 0; }
    feed(raw, t) {
        const n = typeof raw === 'string' ? Number(raw) : raw;
        if (typeof n !== 'number' || !isFinite(n)) return;
        if (this.last && t > this.last.t) {
            const d = (n - this.last.raw + 65536) % 65536, dt = t - this.last.t;
            if (dt > 5000 || d > 40000) { this.acc = 0; this.accT = 0; }          // a pause or a reset: start over
            else {
                this.acc += d; this.accT += dt; this.total += d;
                if (this.accT >= 1000) { this.rate = this.acc / this.accT * 1000; this.acc = 0; this.accT = 0; }
            }
        }
        this.last = { raw: n, t: t };
    }
    /** steps / s now (0 if the signal hasn't changed for 3 s: engine off) */
    rateAt(now) { return !this.last ? null : now - this.last.t > 3000 ? 0 : this.rate; }
    lph(now) { const r = this.rateAt(now); return r == null ? null : r * this.k; }
}
/** What the circle shows: { n, u: 'l/100' } when moving, { n, u: 'l/h' } below 5 km/h; null = no data. */
function instCons(lph, speed) {
    if (lph == null || !isFinite(lph) || lph < 0) return null;
    if (speed == null || speed < 5) return { n: Math.min(lph, 99.9), u: 'l/h' };
    return { n: Math.min(lph / speed * 100, 99.9), u: 'l/100' };
}
/** "8.4" (l/100 km) or "0.9 l/h"; "--" with no data. */
function fmtInst(c) { return !c ? '--' : (Math.round(c.n * 10) / 10).toFixed(1) + (c.u === 'l/h' || c.u === 'gal/h' ? ' ' + c.u : ''); }

/*
 * Speed limit read by the camera (0.8.7, found in the car 09.12.2026 with av_semnale 0.2.0):
 * de.bmw.environmentalmodel.SignRecognitionFrontCamera, event TrafficSignRecognitionFrontCamera, arrives only when
 * the camera sees a sign: { extendedQualifier, trafficSignRecognition: { speedLimitUnit: 'KM_H', numberSigns, ... },
 * trafficSign: [{ timestamp, timestampSec, value: 50, type: 'SPEED_LIMIT', firstSupplementalType, location: { x }, ... }] }.
 * The list has ALL signs seen (GIVE_WAY, ROUNDABOUT_SIGN, MANDATORY_PASSING_RIGHT...), 20 slots, the empty ones
 * 'SIGNAL_UNFILLED' with value 255. firstSupplementalType != SIGNAL_UNFILLED = a plate under the sign (trucks only, when wet...):
 * that limit is not used. Among limits: the most recent (timestampSec), then the closest (location.x).
 * Returns km/h (5-150), 0 if the sign cancels the limit (type with END / CANCEL / ENDE, e.g. end of all
 * restrictions), undefined if there is nothing usable (the previous limit stays).
 */
const FREE = (x) => x == null || x === 'SIGNAL_UNFILLED' || x === 'NONE';
function limitOf(v) {
    const list = v && typeof v === 'object' && Array.isArray(v.trafficSign) ? v.trafficSign : [];
    const rec = v && v.trafficSignRecognition, unit = rec && rec.speedLimitUnit;
    if (unit && unit !== 'KM_H') return undefined;
    let best = null;
    list.forEach((s) => {
        s = s || {};
        const t = String(s.type || ''), n = Number(s.value);
        // 0.8.10: the end of a limit arrives as WITHDRAWAL_SPEED_LIMIT_3_DIGITS (seen in the car)
        if (!/SPEED_LIMIT|END|CANCEL|ENDE|WITHDRAWAL/.test(t) || t === 'SIGNAL_UNFILLED' || !FREE(s.firstSupplementalType)) return;
        const end = /END|CANCEL|ENDE|WITHDRAWAL/.test(t);
        // 0.8.12: from 20 up (5 / 10 km/h = yards, car parks; once a 5 stuck on a 70 road)
        if (!end && !(t === 'SPEED_LIMIT' && n >= 20 && n <= 150)) return;
        // 0.8.11: GENERAL_WITHDRAWAL (end of all restrictions, seen in the car after a roadworks limit)
        if (end && !/SPEED|LIMIT|RESTRICTION|ALL|GENERAL/.test(t)) return;
        const at = Number(s.timestampSec) || 0, x = s.location && isFinite(s.location.x) ? s.location.x : 1e9;
        if (!best || at > best.at || (at === best.at && x < best.x)) best = { n: end ? 0 : n, at, x };
    });
    return best ? best.n : undefined;
}
/**
 * 0.8.16: no overtaking, from the same camera event: true = start (NO_PASSING..., no plate, not for
 * trucks), false = end (NO_PASSING..._END, GENERAL_WITHDRAWAL, END_OF_ALL_RESTRICTIONS), undefined = nothing about it.
 * As for the limit: the most recent sign, then the closest. The start name is a guess (only
 * NO_PASSING_SIGN_END was seen in the car); the log records the events with PASSING.
 */
function noPassOf(v) {
    const list = v && typeof v === 'object' && Array.isArray(v.trafficSign) ? v.trafficSign : [];
    let best = null;
    list.forEach((s) => {
        s = s || {};
        const t = String(s.type || '');
        if (!FREE(s.firstSupplementalType)) return;
        const np = /^NO_PASSING/.test(t) && !/TRUCK|LORRY|HGV|HEAVY/.test(t);
        const end = np ? /END|CANCEL|WITHDRAWAL/.test(t) : /^(GENERAL_WITHDRAWAL|END_OF_ALL_RESTRICTIONS)$/.test(t);
        if (!np && !end) return;
        const at = Number(s.timestampSec) || 0, x = s.location && isFinite(s.location.x) ? s.location.x : 1e9;
        if (!best || at > best.at || (at === best.at && x < best.x)) best = { on: !end, at, x };
    });
    return best ? best.on : undefined;
}
/** Speed vs the limit, on the displayed number: 0 = up to the limit (or unknown), 1 = 1-10 km/h over, 2 = 11+ over. */
function overLimit(speed, limit) {
    if (speed == null || !(limit > 0)) return 0;
    const d = Math.round(speed) - limit;
    return d > 10 ? 2 : d > 0 ? 1 : 0;
}
/** For the log: the real signs in the event, short (type, value, side (L = left, R = right, up = overhead), x ahead / y lateral (+ left) in m, plate). */
function signsBrief(v) {
    const list = v && typeof v === 'object' && Array.isArray(v.trafficSign) ? v.trafficSign : [];
    const r1 = (n) => (typeof n === 'number' && isFinite(n) ? Math.round(n * 10) / 10 : '-');
    return list.filter((s) => s && s.type && s.type !== 'SIGNAL_UNFILLED').map((s) => {
        const p = s.position || {}, side = (p.left ? 'L' : '') + (p.right ? 'R' : '') + (p.overhead ? 'up' : '');
        const l = s.location || {};
        return s.type + (s.value ? ' ' + s.value : '') + ' [' + side + ' x' + r1(l.x) + ' y' + r1(l.y) + ' t' + s.timestampSec +
            (FREE(s.firstSupplementalType) ? '' : ' +' + s.firstSupplementalType) + (s.additionalInfo && s.additionalInfo !== 'NO_ADDITIONAL_RESTRICTION' ? ' ' + s.additionalInfo : '') + ']';
    }).join('; ');
}
/** The sign types in the event (for the log: new ones once). */
function signTypesOf(v) {
    const list = v && typeof v === 'object' && Array.isArray(v.trafficSign) ? v.trafficSign : [];
    return list.map((s) => String((s && s.type) || '?'));
}

module.exports = { signsBrief, overLimit, limitOf, noPassOf, signTypesOf, TANK_L, tankOf, FUEL_K, FuelFlow, instCons, fmtInst, avgSpeedOf, tyresOf, tyreState, tyreStates, outsideOf, oilOf, fmtTemp, oilBar, rangeOf, slantU, slantX, gearOf, modeOf, MAP_FITS, withFit, CAMERA, TURN_CARD, TURN_CARD_RIGHT, TURN_CARD_LEFT, turnCard, stripY, bcAvgOf, fmtCons, bottomText, bottomParts, rangeWarn, PANEL, MAP_SRC, STRIP_Y, BELT, HOOD, MIN_HOST, hoodY, srcCrop, VARIANTS, variant, hostOpts, bmwWindow, fmtSpeed, fmtRpm };
