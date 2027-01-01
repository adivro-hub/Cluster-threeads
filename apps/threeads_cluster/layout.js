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
function srcCrop(w, h, biasY, biasX, src) {
    const S = src || MAP_SRC;   // 0.24.5: the map's real size (the service's hello), else 1088 x 480
    const by = biasY == null ? 0.5 : biasY, bx = biasX == null ? 0.5 : biasX;
    const want = w / h, have = S.w / S.h;
    let sw = S.w, sh = S.h;
    if (want > have) sh = Math.min(S.h, even(S.w / want));
    else sw = Math.min(S.w, even(S.h * want));
    return { src_x: even((S.w - sw) * bx), src_y: even((S.h - sh) * by), src_w: sw, src_h: sh };
}

/*
 * The layout (B8, the last of the variants tried in the car: A...B7 are in x5-termene's history and docs/journal.md).
 * Map on the left, cut by a slanted edge with the M stripes; on the right, on black: outside and oil temperature,
 * the speed with the rpm line under it, date and time, the car's warning, the bottom row (rpm, range, tank,
 * consumption). The BMW strip at the bottom is covered except the `free` zone (mode and P): covering it there makes the
 * cluster draw a black square over the speed (in-car tests 0.5.2-0.7.4).
 */
const B8 = {
    name: 'B8',
    // the map: 1420 wide, cropped towards the right (biasX), so the car (the stream's centre) lands left of the camera
    map: { x: 0, y: 0, w: 1420, h: 720, r: 0, vig: 110, biasY: 0.5, biasX: 0.85,
        // 0.28.0: the sharp map (setting "Sharp map"): Maps on cluster's map layout at the map's own size, drawn by the
        // phone at 1420 x 720 (no 1.3-1.5x stretch of the 1088 x 480 map). Over 5 GHz only (2.4 GHz: at most 1280 x
        // 720, Maps on cluster then serves the usual map, cropped as before). safe: where the phone keeps the car
        // and the route, left of the round card and the M stripes
        layout: { name: 'b8', safe: { x: 80, y: 60, w: 880, h: 600 } } },
    stripY: 720,                                    // no transparent bottom BMW area (only the `free` zone)
    // the M edge: x at y 0, angle from vertical ("/"), stripe width; at y 672 it reaches x ~1160 (0.6.5)
    slant: { x: 1378, deg: 18, band: 11 },
    // the turn card (TURN_CARD), top left of the map; the arrival-time row aligned with the arrow (trip.x, Figma 30:2)
    turn: { x: 28, y: 270, w: 460, h: 112 },
    trip: { x: 78 },
    // 0.8.15: a shade under the turn card, only while the card is shown
    shade: { x: 0, y: 145, w: 660, h: 460, a: 0.7, withCard: true },
    // the BMW strip left free (mode and P); 0.7.4: x 1190-1450, y 660-720 (a smaller one brings the square back)
    free: { x: 1190, y: 660, w: 260, h: 60 },
    // 0.23.0 (Figma "Camera laterala · B"): the side camera window on a turn signal, from x 560 to `gap` px before the
    // M edge, full height; the turn card stays. No arrow, no text (the car shows the signal)
    // 0.23.1: the left edge fades in over `fade` px (transparent at x 560, opaque from x 720), no hard edge
    side: { x: 560, gap: 36, fade: 160 },
    // bottom row on the right: "2.2   611 km   52%   7.4 l", right-aligned with the speed; range yellow below 100 km,
    // red below 50 (0.8.14); 34 px so the tank fits too without entering the free zone (0.8.6)
    info: { right: 1823, y: 673, em: 28, color: [1, 1, 1, 1],   // 0.30.0: y 673 (was 662: sat a little high with Inter, centred on the BMW strip 660..720 as in Figma 251:47); 0.26.6: 28 with Inter (wider than Noto; the longest row stays right of P)
        rangeWarn: { yellow: [1, 0.80, 0.10, 1], red: [0.93, 0.18, 0.15, 1] } },
    gauges: {
        // 0.8.2: digits 128 px tall, right-aligned; "km/h" under them (0.8.3); "Let's Go" with no speed (0.8.31, Figma 115:2)
        speed: { box: { x: 1443, y: 301, w: 380, h: 128 }, num: { x: 1443, y: 301, w: 380, h: 128, align: 1 }, max: 260, red: null,
            color: [0.31, 0.64, 1, 1],
            label: { x: 1623, y: 427, w: 200, h: 26, text: 'km/h', align: 'right', color: '#808080' },
            idle: { x: 1443, y: 320, w: 380, em: 64, text: "Let's Go", color: [1, 1, 1, 1] } },
        // rpm: no digits of its own, the line under the speed (rpmBar), red from `red`
        rpm: { box: { x: 1525, y: 473, w: 8, h: 8 }, num: null, max: 5000, red: 4400, color: [1, 1, 1, 1] },
    },
    rpmBar: { x: 1525, y: 473, w: 298, h: 12, fromRight: true },   // fills from the right
    // above the speed: the outside temperature, right-aligned, and the oil line (green = normal, blue cold, red hot;
    // fills from the right, 0.8.4). The dash is curved: x 1775+, y < 125 is not visible
    temps: { ext: { right: 1823, y: 209, w: 200, em: 40, unit: ' °C', color: [1, 1, 1, 1] },
        oil: { x: 1643, y: 263, w: 180, h: 12, min: 40, max: 150, cold: 70, hot: 130, normal: [0.53, 0.84, 0.52, 1], fromRight: true } },
    clock: { right: 1824, y: 502, w: 420, em: 30, color: [1, 1, 1, 1] },
    // 0.9.0 (Figma 119:2): the car's warnings (Check Control): triangle + message between the date and the bottom row,
    // right-aligned; white = new / red active, grey = old yellow still active; "+N" = other active messages
    warn: { right: 1824, cy: 584, em: 22, moreEm: 20,   // 0.26.6: 22 with Inter (wider than Noto)
        tri: { w: 32, h: 28 }, gap: 10, maxW: 365,
        white: [1, 1, 1, 1], dim: [0.62, 0.64, 0.68, 1], red: '#dc211c', yellow: '#fab81a' },
    // 0.8.19: the BC button screens (Figma 82:687 pressure, 82:797 consumption): a card like the media one, same place
    bc: { card: { x: 1051, y: 224, w: 324, h: 318, r: 20, color: [10, 13, 18, 255] },
        dots: [[1128, 367], [1288, 367], [1128, 478], [1288, 478]], car: { x: 1138, y: 310, w: 150, h: 200 } },
    // 0.8.17: without CarPlay, the map window stays closed (black) and says so (Figma 77:2)
    noPhone: { x: 100, y: 312, w: 1000, em: 34, color: [0.56, 0.59, 0.63, 1], text: 'Connect your phone (CarPlay / Android Auto)' },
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
        // 0.22.16: the picture at half size (388 x 328), stretched by the cluster: it is blurred anyway, and the two of them
        // (cover, placeholder) took 4 MB of cluster-render's pixel memory; with 0.22.15's bigger font the BC card's
        // background was then refused (the user's photos 12.12.2026: pressure and consumption with no card)
        bg: { x: 1144, y: 0, w: 776, h: 656, iw: 388, ih: 328, fadeFrom: 1400, fadeTo: 1700, floor: 0.45, bottom: 540, dim: 0.75, alpha: 0.9,
            grid: [100, 85], soft: 1 },   // 0.8.24: cover scaled down to 100x85: slightly blurred, you can still see what is on it
        // 0.8.21: radio (coordinates relative to the card). With a logo (Figma 92:1149): square logo, title lower, "90.8 MHz";
        // with a wide picture (0.8.25): like music, "90.8 MHz" on the time row
        radio: { logo: { x: 90, y: 47, w: 144, h: 144, r: 10 }, titleY: 205, wideLabelY: 262, label: { y: 245, em: 20 }, grey: [0.6, 0.6, 0.6, 1] },
        // 0.8.26: anything without an image (radio without a logo, shows, tracks without cover art) = the artist image from
        // Figma 82:376 (orange -> brown -> purple, diagonal) in place of the cover and faded on the right. Music and shows:
        // only after `wait` ms without a cover (a track's arrives in ~2 s); radio: immediately
        placeholder: { wait: 4000, w: 256, h: 144, kx: 1, ky: 0.4, stops: [[0, [217, 115, 51]], [0.55, [140, 77, 64]], [1, [51, 41, 77]]] },
        vol: { x: 858, y: 360, w: 196, h: 56, em: 30, textX: 66, textY: 10, color: [10, 13, 18, 224], ms: 5000 },
    },
    /* 0.27.0: the round card (Figma 240:21, "Fa varianta cu un singur cerc", 28.12.2026), setting "Turn and music card":
     * one black disc with the turn on top, the song below (0.27.1: no cover inside; the blurred cover stays on the
     * black panel, as with the classic card); the rows centred as one block (0.27.2, theme._roundRows). Images and texts only (no
     * new shader). The disc at `k` of its size, stretched by the service. Coordinates are panel ones. */
    // centred where the square card was (1213,383): on the M stripes ("cercul de ce nu este pe mijlocul dungilor?")
    round: { cx: 1213, cy: 383, d: 420, k: 0.7, disc: [0, 0, 0, 225],   // 0.27.1: plain black; 0.27.2: a little transparent ("lasa-l un pic transparent")
        turn: { x: 1013, y: 234, w: 400 },
        title: { y: 468, w: 280, em: 22, lh: 26 }, artist: { y: 496, em: 18 }, bar: { y: 526, w: 170, h: 5 }, time: { y: 535, em: 16 },
        label: { em: 18 }, gap: 16,
        vol: { y: 600, w: 196, h: 52, em: 28, textX: 60, textY: 9 } },
};

/*
 * 0.24.0 (Figma "Doua cercuri", 26.12.2026): the map over the whole panel and two circles over it. Left: the speed,
 * the rpm as a ring of dots (no new shader: BAR_FS discs, see theme.js 0.8.1) and, at the bottom of the ring, the
 * tank and the range. Right: what the BC button picks (circles.js): the next turn and the destination (over the
 * song's cover when music plays), the music, the tyre pressure or the on-board computer. The car on the map sits
 * between the circles (0.24.2: the stream's whole width, 1.76x, the car where the phone draws it). The free BMW zone a bit
 * bigger than B8's.
 */
const CIRCLES = {
    name: 'circles',
    // 0.24.2: the map over the whole panel at 1.76x (the stream's whole width; 0.24.0's 2.45x was "too big", 0.24.1's
    // 1.5x left black sides). 408 of the stream's 480 rows, from row 36: the phone draws the car at ~3/4 of the height
    // (row ~355), so it sits at y ~563 between the circles
    map: { x: 0, y: 0, w: 1920, h: 720, r: 0, vig: 1, biasY: 0.5 },
    stripY: 720,
    slant: null,
    // the turn card when the right circle shows something else (pressure, computer): small, top centre, under the camera
    turn: { x: 730, y: 128, w: 460, h: 112 },
    trip: { x: 730 },
    shade: { x: 560, y: 40, w: 800, h: 360, a: 0.6, withCard: true },
    // 0.24.1: a bigger frame round the mode and the gear ("mai mare"; smaller than B8's brings the black square back)
    free: { x: 1172, y: 648, w: 296, h: 72 },
    // the side camera window between the circles
    side: { x: 610, gap: 610, fade: 120 },
    gauges: {
        // 0.24.2: the circles 20% smaller (r 250 -> 200)
        // 0.25.0: the speed alone, centred in the circle ("doar 87, fara km/h")
        speed: { box: { x: 178, y: 312, w: 304, h: 116 }, num: { x: 178, y: 312, w: 304, h: 116, align: 0.5 }, max: 260, red: null,
            color: [1, 1, 1, 1],
            idle: { x: 178, y: 322, w: 304, em: 46, text: "Let's Go", color: [1, 1, 1, 1], align: 'center' } },
        rpm: { box: { x: 0, y: 0, w: 8, h: 8 }, num: null, max: 5000, red: 4400, color: [1, 1, 1, 1] },
    },
    circles: {
        L: { cx: 330, cy: 370, r: 200 }, R: { cx: 1590, cy: 370, r: 200 },
        bg: [10, 13, 18], edge: [52, 58, 70],
        // the rpm ring: `n` dots on `r` from a0 to a1 (degrees, clockwise from 12 o'clock); numbers on `numR`
        // 0.25.0: a continuous arc (Figma 237:2 "A") of `n` segments, `w` px wide
        ring: { r: 178, w: 12, a0: 225, a1: 495, n: 54, numR: 145, numEm: 24,
            off: [0.20, 0.22, 0.27, 1], offRed: [0.36, 0.11, 0.11, 1], on0: [0.80, 0.83, 0.88, 1], on1: [1, 1, 1, 1],   // 0.25.0: white ("bara sa fie alba")
            onRed: [0.90, 0.21, 0.17, 1], num: [0.80, 0.83, 0.88, 1], numRed: [0.90, 0.21, 0.17, 1] },
        // tank and range, on two lines, centred at the bottom of the ring
        // 0.25.0: the oil line above the speed: grey track, filled 40..150 C, blue cold (< 70), green, red hot (>= 130)
        oil: { y: 294, w: 80, h: 6, min: 40, max: 150, cold: 70, hot: 130, normal: [0.53, 0.84, 0.52, 1] },
        fuel: { y: 466, barY: 512, bar: { w: 68, h: 6 }, em: 28, color: [0.79, 0.82, 0.86, 1] },
        cover: 250,   // the cover picture for the right circle: 250 x 250, scaled to the circle by the cluster
    },
    warn: { right: 1180, cy: 684, em: 24, moreEm: 20, tri: { w: 32, h: 28 }, gap: 10, maxW: 560,
        white: [1, 1, 1, 1], dim: [0.62, 0.64, 0.68, 1], red: '#dc211c', yellow: '#fab81a' },
    noPhone: { x: 560, y: 330, w: 800, em: 30, color: [0.56, 0.59, 0.63, 1], text: 'Connect your phone (CarPlay / Android Auto)', align: 'center' },
    // the car picture (engine off) between the circles
    carWin: { x: 600, y: 0, w: 720, h: 720 },
    // only so the parent's media code has its numbers (the volume pill); circles.js draws the music itself
    media: { vol: { x: 1490, y: 600, w: 200, h: 52, em: 28, textX: 60, textY: 9, color: [10, 13, 18, 230], ms: 5000 } },
};


/*
 * 0.29.0 (Figma 243:18 / 243:43, 28.12.2026): the map on the whole panel, sharp (its map layout `full`, 1920 x 720, the
 * phone's turn card in it) and one circle on the right: the oil line, the speed, the rpm arc, the range with the tank,
 * the trip (time, km, arrival) and, while music plays, the song. The circles' left circle moved and 1.2x; no right
 * circle. BMW's mode and gear stay in the free zone at the bottom.
 */
const ONE = Object.assign({}, CIRCLES, {
    name: 'one',
    map: { x: 0, y: 0, w: 1920, h: 720, r: 0, vig: 1, biasY: 0.5, layout: { name: 'full', safe: { x: 80, y: 60, w: 1160, h: 600 } } },
    // our small turn card only when the map is not the sharp one (the phone's card is then cut off): top left
    turn: { x: 60, y: 40, w: 460, h: 112 },
    trip: { x: 60 },
    shade: { x: 0, y: 0, w: 640, h: 300, a: 0.6, withCard: true },
    side: { x: 360, gap: 0, fade: 120 },
    gauges: {
        speed: { box: { x: 1430, y: 232, w: 340, h: 130 }, num: { x: 1430, y: 232, w: 340, h: 130, align: 0.5 }, max: 260, red: null,
            color: [1, 1, 1, 1],
            idle: { x: 1430, y: 262, w: 340, em: 50, text: "Let's Go", color: [1, 1, 1, 1], align: 'center' } },
        rpm: CIRCLES.gauges.rpm,
    },
    circles: Object.assign({}, CIRCLES.circles, {
        L: { cx: 1600, cy: 360, r: 240 }, R: null,
        ring: Object.assign({}, CIRCLES.circles.ring, { r: 214, w: 14, numR: 174, numEm: 28, ends: false }),
        oil: Object.assign({}, CIRCLES.circles.oil, { y: 214, w: 90 }),
        fuel: { y: 384, barY: 424, bar: { w: 80, h: 6 }, em: 32, color: [0.79, 0.82, 0.86, 1] },
        // the texts under the tank: the trip, then the song (two rows); without music the trip a bit lower and bigger
        trip: { y: 446, em: 24, yAlone: 452, emAlone: 26 }, song: { y: 484, em: 22 }, artist: { y: 512, em: 18 },
    }),
    carWin: { x: 360, y: 0, w: 720, h: 720 },
    media: { vol: { x: 1490, y: 612, w: 220, h: 52, em: 28, textX: 60, textY: 9, color: [10, 13, 18, 230], ms: 5000 } },
});

/*
 * The turn card (top left of the map), as in Figma: arrow (ARROW_FS), distance and street (text layers, PROTOCOL.md
 * "Text", font `big` or `small` (art.js) at size `em` px), coordinates relative to `turn`. The rows are centred on each
 * other (theme.js _center), the block starts at turn.x. Lanes (and "then") under it, centred.
 */
const TURN_CARD = {
    arrow: { x: 0, y: 0, w: 112, h: 112 },
    texts: {
        dist: { x: 138, y: 2, w: 300, em: 60, font: 'big', color: [1, 1, 1, 1] },
        road: { x: 140, y: 76, w: 320, em: 32, font: 'small', color: [0.79, 0.82, 0.86, 1] },
    },
    // arrival time, remaining time and km: one row at the bottom, same font and color (panel coordinates)
    trip: { x: 105, y: 657, w: 600, em: 40, font: 'small', color: [1, 1, 1, 1] },
    /* The row under the card (only with lanes or a "then"): y relative to the card, height; lanes in `cell` px cells;
     * the "then" group: the text, the small arrow and the distance to the second turn. The row width shrinks to the
     * number of lanes (theme.js _strip). */
    strip: { y: 132, h: 66, pad: 18, cell: 50, maxW: 460,
        then: { text: { em: 27, w: 56, y: 18 }, arrow: { dx: 58, y: 10, w: 46, h: 46 }, gap: { dx: 110, em: 27, w: 84, y: 18 } } },
};

/** The turn card, with the layout's arrival-time row position (trip.x). */
function turnCard(v) {
    return Object.assign({}, TURN_CARD, { trip: Object.assign({}, TURN_CARD.trip, v.trip) });
}

/* 0.27.0: the turn inside the round card (B8.round): everything centred in round.turn (w 400), one under the other: the
 * arrow, the distance, the street, the lanes (no strip background). */
const ROUND_TURN = {
    arrow: { x: 158, y: 0, w: 84, h: 84 },
    texts: {
        dist: { x: 0, y: 88, w: 400, em: 52, font: 'big', color: [1, 1, 1, 1], align: 'center' },
        road: { x: 40, y: 150, w: 320, em: 24, font: 'small', color: [0.85, 0.87, 0.90, 1], align: 'center' },
    },
    strip: { y: 184, h: 48, pad: 12, cell: 40, maxW: 300, noBg: true,
        then: { text: { em: 22, w: 46, y: 13 }, arrow: { dx: 46, y: 6, w: 36, h: 36 }, gap: { dx: 86, em: 22, w: 70, y: 13 } } },
};
/* 0.30.2: "None" with CarPlay (it draws no card on the cluster): a card like Google Maps' own on Android Auto, top left
 * of the map: green with the arrow, the distance and the street, a dark row under it with the arrival (the user: "ceva
 * similar ca la google", "cardul in stanga"). Panel coordinates in turn / bg; the rest relative to turn. */
const GCARD = {
    // 0.30.3: the user's Figma frame 272:40 (330 wide, blue): the turn (arrow + distance, the street on up to two lines),
    // the lanes row (only with lanes or a "then"), the arrival ("Ajungi la 15:07", time and km left)
    left: true,
    // 0.30.6: no lanes row and no "then" (the user: "Then si benzile le putem elimina?")
    noStrip: true,
    // 0.31.0: the user's Figma 290:420 / 290:513: the turn part blue again, the new arrows (turn_icons.js, a picture),
    // the distance and the street right of the arrow (left-aligned), the arrival centred; the street on two lines makes
    // the turn part bg.two taller (the arrival block lower: a second card picture). No shadow (0.30.4).
    arrowImg: true,
    etaCenter: true,
    turn: { x: 70, y: 229, w: 347, h: 291 },
    bg: { x: 70, y: 229, w: 347, r: 18, top: 168, two: 18, lanes: 64, eta: 105,
        colors: { top: [36, 82, 134, 255], lanes: [9, 46, 87, 255], eta: [0, 26, 55, 255] } },
    // 0.31.1: every sign's white part fitted in fit x fit (aspect kept), in the column 16 .. 82 of the picture (24 px from
    // the card's edge), centred in it left / right (0.31.2) and up / down: the same size and place for all (turn_icons)
    arrow: { x: 8, y: 38, w: 96, h: 96, left: 16, fit: 66 },
    texts: {
        // 0.31.1: 8 px further right: the widest signs (keep, roundabout) ~18 px from the text
        dist: { x: 112, y: 40, w: 228, em: 54, font: 'big', color: [1, 1, 1, 1] },
        road: { x: 112, y: 101, w: 220, em: 25, font: 'small', color: [1, 1, 1, 1], two: true, lh: 33 },
    },
    trip: { x: 20, y: 0, w: 290, em: 20, font: 'small', color: [1, 1, 1, 1] },
    // the arrival block's rows, from the top of its part of the card
    // "Ajungi la" and the row under it light grey-blue, the time white (Figma 272:40)
    // 0.31.0: "in 35 min si 30 km" (words), 25, one text layer (Figma 290:420, no bold: no extra layers)
    eta: { words: true, label: { x: 20, dy: 16, em: 30, color: [0.82, 0.87, 0.92, 1] }, sub: { x: 20, dy: 54, em: 25, color: [0.82, 0.87, 0.92, 1] } },
    // the lanes from x 21; "then" (arrow 215, distance 249, the word under the arrow) right of 4 lanes
    // 0.30.6: y = bg.top (was 196 since 0.30.5 made the turn part 214 high: the lanes sat 18 px high in their row)
    strip: { y: 214, h: 64, pad: 21, cell: 46, maxW: 330, noBg: true,
        // 0.30.6: "then", the arrow and the distance on one line (the car's photo: the arrow and the word stacked in the corner)
        then: { inline: true, text: { em: 20, w: 70, y: 21 }, arrow: { dx: 0, y: 17, w: 30, h: 30 }, gap: { dx: 0, em: 20, w: 90, y: 21 } } },
};
/** Preview: GCARD with every row centred on the card's axis (the user: "nimic nu e centrat"). */
function gCardCentered() { return Object.assign({}, GCARD, { center: true, etaCenter: false }); }
function gTurnCard() { return GCARD; }
/** Preview: the CarPlay card on the right, stacked (the user: "sageata pe un rand, distanta mai jos, strada si mai jos"):
 *  the arrow, under it the distance, under it the street, then the arrival block; narrower (270). */
function gCardStack(x, y) {
    const C = JSON.parse(JSON.stringify(GCARD)), w = 270;
    C.turn = { x: x, y: y, w: w, h: 0 };
    C.arrow = { x: 6, y: 0, w: 76, h: 76 };
    C.texts.dist = Object.assign(C.texts.dist, { x: 18, y: 84, w: w - 18, em: 58 });
    C.texts.road = Object.assign(C.texts.road, { x: 18, y: 160, w: w - 26, em: 26, lh: 33 });
    C.bg = Object.assign(C.bg, { x: x, y: y, w: w, top: 238, eta: 94 });
    C.eta = { label: Object.assign(C.eta.label, { x: 18, dy: 17, em: 27 }), sub: Object.assign(C.eta.sub, { x: 18, dy: 52, em: 18 }) };
    C.strip = Object.assign(C.strip, { y: 238, h: 58, pad: 12, cell: 38, maxW: w });
    C.strip.then.gap = Object.assign(C.strip.then.gap, { w: 66, em: 18 });
    C.bg.lanes = 58;
    C.turn.h = C.bg.top + C.bg.lanes + C.bg.eta;
    return C;
}
/** Preview: "clean" (the user: "Sa arate clean"): stacked, no background at all, smaller, more air between the rows;
 *  the arrival as plain text, grey with the time white. */
function gCardClean(x, y) {
    const C = gCardStack(x, y), w = 270;
    C.arrow = { x: 0, y: 0, w: 60, h: 60 };
    C.texts.dist = Object.assign(C.texts.dist, { x: 4, y: 70, w: w - 4, em: 52 });
    C.texts.road = Object.assign(C.texts.road, { x: 4, y: 140, w: w - 4, em: 24, lh: 30, color: [0.85, 0.87, 0.9, 1] });
    C.bg = Object.assign(C.bg, { top: 206, lanes: 50, eta: 70, none: true });
    C.eta = { label: Object.assign(C.eta.label, { x: 4, dy: 8, em: 24, color: [0.67, 0.67, 0.67, 1] }), sub: Object.assign(C.eta.sub, { x: 4, dy: 40, em: 18, color: [0.67, 0.67, 0.67, 1] }) };
    C.strip = Object.assign(C.strip, { y: 206, h: 50, pad: 0 });
    C.turn.h = C.bg.top + C.bg.lanes + C.bg.eta;
    return C;
}
/** Preview: GCARD scaled by k (sizes, positions, text sizes; not the colours) and placed at x / y. */
function gCardAt(k, x, y) {
    const sc = (o, key) => {
        if (typeof o === 'number') return key === 'r' ? o : Math.round(o * k);
        if (Array.isArray(o) || !o || typeof o !== 'object') return o;
        const r = {};
        Object.keys(o).forEach((q) => { r[q] = q === 'colors' || q === 'color' ? o[q] : sc(o[q], q); });
        return r;
    };
    const C = sc(GCARD);
    C.turn = Object.assign(C.turn, { x: x, y: y }); C.bg = Object.assign(C.bg, { x: x, y: y });
    return C;
}
/*
 * 0.35.0: G's CarPlay card in the style of Android Auto's own card (the user: "fa-l in stilul ala, cu albastru BMW"):
 * a BMW blue block (arrow, the distance large, the street under it, all left-aligned), a near-black strip under it with
 * one row: the time left in light blue, then "· 30 km · 15:07"; flat, round corners, no centred text.
 */
function gBlueCard(x, y, w, day) {
    const C = gCardAt(1, x, y);
    C.etaCenter = false; C.center = false; C.left = true;
    C.bg = Object.assign(C.bg, { top: 128, two: 28, eta: 52, r: 16,
        // 0.35.9: Google's green ("hai sa pastram culorile Google, e acel verde"), the hue of Android Auto's own card
        // 0.36.5: navy (Figma 336:60, variant 5: "nu imi place verdele ... variante de albastru din harta Apple", "5"),
        // apart from the light blue night map
        // 0.36.6: black like the speed tower (Figma 337:60 C: "Cu negru sa incercam"), a fine line above the arrival and
        // round it, as the tower's
        colors: { top: [5, 7, 12, 245], lanes: [5, 7, 12, 245], eta: [5, 7, 12, 245] }, sep: [255, 255, 255, 30], sepX: 22, outline: [255, 255, 255, 40],
        lanes: 52 });   // 0.37.0: the next-turn row's height (C.next)
    // 0.37.0 (Figma 340:60): the road number as a badge in the street (codes), the turn after on a row of its own (next):
    // a small arrow, the distance to it, its street (with its badge); 24 px in, all centred on the row
    // mid / mid2: the texts' middle in the card (the distance and one street line; a second line: that much lower), for the arrow
    C.codes = { h: 28, em: 20, padX: 7, gap: 8, r: 5, w: 130, mid: 68.5, mid2: 11.5 };
    C.next = { x: 22, arrow: 30, em: 20, gap: 12, gapColor: '#9aa6b8', color: [0.85, 0.87, 0.91, 1] };
    // 0.43.0: the range at arrival, right in the arrival row ("Pare ca este loc pentru o sageata si niste cifre"): a fuel
    // pump and the km left at the destination (the car's range less the way still to go), green from 50 km, yellow
    // under, red when it won't do; one picture redrawn on change. "Doar km. Poti pune galben la sub 100. Rosu la sub 50. Alb
    // normal", "Doar cifra": the number alone ("581"), no pump, no unit; white, yellow under 100, red under 50 (and below 0)
    // 0.43.1: an item of the row ("  ·  581"), its font, the number coloured
    C.arrival = { w: 130, h: 32, right: 22, low: 100, out: 50, pump: 16,
        colors: { ok: [255, 255, 255, 255], low: [255, 204, 26, 255], out: [255, 90, 78, 255] }, chip: null };
    C.turn = Object.assign(C.turn, { h: 180 });
    // 0.37.1: the pin's hole in the card's black ("Punctul ala transparent. Sau negru. A ramas albastru")
    C.arrow = { x: 6, y: 16, w: 96, h: 96, left: 16, fit: 60, hole: [5, 7, 12, 255] };
    C.texts.dist = Object.assign(C.texts.dist, { x: 104, y: 20, w: 225, em: 50 });
    C.texts.road = Object.assign(C.texts.road, { x: 105, y: 78, w: 225, em: 24, two: true, lh: 28 });
    if (w && w > C.bg.w) {   // 0.36.6: wider: the turn part and the texts by as much
        const d = w - C.bg.w;
        C.bg.w = w; C.turn = Object.assign(C.turn, { w: w });
        C.texts.dist.w += d; C.texts.road.w += d;
    }
    C.eta = { row: true, words: false, gap: 13, label: { x: 22, dy: 13, em: 24, color: [0.56, 0.64, 0.75, 1] }, sub: { x: 22, dy: 13, em: 24, color: [0.86, 0.88, 0.92, 1] } };
    if (day) {
        // 0.38.0 (Figma 341:60 D, "Hai sa incercam cu alb si text negru. Dunga cu arrival time etc, pe negru", "Pe tot
        // randul"): for the phone's day map (setting "Turn card colours"): white, the texts and the signs black, the
        // next turn's distance a lighter black; the arrival row stays the night card's black strip, the whole width
        // 0.39.2: the arrival strip in Google's green, as 0.35.9's card ("Bara cu 49 min, 57 16:51 pune pe verde google"),
        // all its text white ("In light. Text alb")
        C.bg.colors = { top: [255, 255, 255, 250], lanes: [255, 255, 255, 250], eta: [17, 150, 110, 255] };
        C.eta = Object.assign({}, C.eta, { label: Object.assign({}, C.eta.label, { color: [1, 1, 1, 1] }), sub: Object.assign({}, C.eta.sub, { color: [1, 1, 1, 1] }) });
        C.bg.sep = [0, 0, 0, 30]; C.bg.outline = [0, 0, 0, 40]; C.bg.etaSep = false;
        C.texts.dist = Object.assign({}, C.texts.dist, { color: [0, 0, 0, 1] });
        C.texts.road = Object.assign({}, C.texts.road, { color: [0, 0, 0, 1] });
        // (0.39.2: green tried, "Nu, pe negru sageata": black)
        C.arrow = Object.assign({}, C.arrow, { color: [0, 0, 0, 255], hole: [255, 255, 255, 255] });
        C.next = Object.assign({}, C.next, { gapColor: '#6b7078', color: [0, 0, 0, 0.85] });
        // ("Pe light.. la fel, fara bg": as at night, the colour on the number, no chip)
        C.day = true;
    }
    return C;
}
/*
 * 0.37.0: a Romanian road number in a street's text (CarPlay puts it there: "toward DJ401 Bulevardul 1 Mai"): the
 * motorways (A) and European roads (E) green, the national roads (DN) red, the county / local ones (DJ, DC) blue, as
 * on the road's own signs (the user's choice of Figma 338:60 / 340:60). { code, kind, before, after, color } or null.
 */
// (a space allowed only after the two-letter ones: "DN 1", not "Strada A 2")
const ROAD_CODE = /(^|[\s(\/,])((DN|DJ|DC) ?(\d{1,4}[A-Z]?)|(A|E)(\d{1,4}[A-Z]?))(?=$|[\s),.\/;:-])/;
const ROAD_CODE_COLORS = { A: [0, 132, 61, 255], E: [0, 132, 61, 255], DN: [200, 16, 46, 255], DJ: [0, 87, 184, 255], DC: [0, 87, 184, 255] };
function roadCode(s) {
    s = String(s || '');
    const m = ROAD_CODE.exec(s);
    if (!m) return null;
    const at = m.index + m[1].length;
    const kind = m[3] || m[5], code = kind + (m[4] || m[6]);
    return { code: code, kind: kind, color: ROAD_CODE_COLORS[kind],
        before: s.slice(0, at).replace(/[\s,\/(\u00b7-]+$/, '').trim(), after: s.slice(at + m[2].length).replace(/^[\s,.\/:;)-]+/, '').trim() };
}
function roundTurnCard(v) {
    return Object.assign({}, ROUND_TURN, { trip: Object.assign({}, TURN_CARD.trip, v.trip) });
}

/** Where the bottom BMW area (transparent) starts. */
function stripY(v) { return v && v.stripY ? v.stripY : STRIP_Y; }

/*
 * Average consumption: the car's on-board computer (KombiIF . statusBordcomputerAverage . consumptionAverage1BC1, in
 * tenths, 65535 = no data), same as the kit's Live Data app; it is the "since start" average shown on the cluster.
 * In 0.2.x we read ResetLogic averageConsumption / currentConsumption: in the car it came as 0 (07.12.2026).
 * Returns l/100 km or null (no data, 0, an unknown unit).
 * 0.22.17: the on-board computer sends the average in the unit set in the car. A 330e G20 from Thailand sent 304, 248,
 * 205 (km/l at 30-38 km/h average speed) and nothing was shown, because only l/100 km was accepted; 4093 (0xFFD) is
 * its "no data". Now km/l and mpg are converted to l/100 km (bcUnitOf); a unit not recognised stays null.
 */
const BC_NONE = 4093;
/** The car's consumption unit: 'l100', 'kml', 'mpguk', 'mpgus', null (no field) or '?' (not recognised). */
function bcUnitOf(v) {
    const u = v && typeof v === 'object' ? v.statusUnitOfMeasurementConsumptionBC : null;
    if (u == null) return null;
    if (u === 1) return 'l100';
    const s = String(u).toUpperCase();
    if (/100/.test(s)) return 'l100';
    if (/MPG|MEILE|MILE/.test(s)) return /US/.test(s) ? 'mpgus' : 'mpguk';
    if (/KM.*_S_L|KM_PRO_L|KML|KM_L|KILOMETER.*LIT/.test(s)) return 'kml';
    return '?';
}
function bcAvgOf(v) {
    if (!v || typeof v !== 'object') return null;
    const u = bcUnitOf(v);
    if (u === '?') return null;
    const n = typeof v.consumptionAverage1BC1 === 'string' ? Number(v.consumptionAverage1BC1) : v.consumptionAverage1BC1;
    if (typeof n !== 'number' || !isFinite(n) || n <= 0 || n >= BC_NONE) return null;
    const x = n / 10;
    const l = u === 'kml' ? 100 / x : u === 'mpguk' ? 282.481 / x : u === 'mpgus' ? 235.215 / x : x;
    return l < 100 ? Math.round(l * 100) / 100 : null;
}

/** Range (KombiIF . statusRangeTankStatus . range, km, like Live Data; 4095 = no data): km or null. */
function rangeOf(v) {
    const x = v && typeof v === 'object' ? v.range : null;
    const n = typeof x === 'string' ? Number(x) : x;
    return typeof n === 'number' && isFinite(n) && n >= 0 && n < 4095 ? n : null;
}

/** Fuel tank (KombiIF . statusRangeTankStatus . fluidLevelFuelTank, litres, like Live Data; 255 = no data) as a percentage
 *  of the tank's size (setting "Fuel tank size", 0.22.6; TANK_L = X5 G05 30d: 80 l, the default): 0-100 or null.
 *  0.22.6: a G20 330e (40 l) showed 33 % with 26 l in its tank (GitHub issue #1). */
const TANK_L = 80;
/**
 * 0.22.7: the tank by the BMW type code (VIN characters 4-7, read locally; setting "Fuel tank size" on Automatic): only
 * the codes whose tank is known for sure. Another code: TANK_L, until the setting says otherwise.
 */
const TANKS = {
    JU81: 80,    // X5 G05 xDrive30d (the user's car)
    '54EB': 40,  // 330e G20, assembled in Thailand (GitHub issue #1: its owner, the shared data)
};
/** The tank size in litres: the setting's litres, else (Automatic) the type code's, else TANK_L. */
function tankSize(setting, code) {
    const n = Number(setting);
    if (n >= 20 && n <= 150) return n;
    return TANKS[String(code || '').toUpperCase()] || TANK_L;
}
function tankOf(v, size) {
    const x = v && typeof v === 'object' ? v.fluidLevelFuelTank : null;
    const n = typeof x === 'string' ? Number(x) : x;
    const cap = Number(size) >= 20 && Number(size) <= 150 ? Number(size) : TANK_L;
    return typeof n === 'number' && isFinite(n) && n >= 0 && n < 255 ? Math.min(100, n / cap * 100) : null;
}

/** Average speed (KombiIF . statusBordcomputerAverage . speedAverage1BC1, x0.1 km/h, 65535 = no data): km/h or null. */
function avgSpeedOf(v) {
    const x = v && typeof v === 'object' ? v.speedAverage1BC1 : null;
    const n = typeof x === 'string' ? Number(x) : x;
    return typeof n === 'number' && isFinite(n) && n > 0 && n < 65535 ? n / 10 : null;
}

/** Tyre pressure (TPMS . statusTyrePressure / statusTargetTyrePressure, x0.1 bar, 65535 = no data):
 *  [FL, FR, RL, RR] in bar (null = unknown). pre = 'actualValuePressureTyre' or 'targetPressureTyre'.
 *  0.22.0: in the unit iDrive shows: a car set to psi sends x0.1 psi (a G20 330e's QR log, issue #1: 380 / 400, target
 *  350 / 400, its screen 38-42 psi). x0.1 bar never reaches 100 (10 bar), so 100-999 = x0.1 psi. */
function tyresOf(v, pre) {
    return ['FLH', 'FRH', 'RLH', 'RRH'].map((k) => {
        const x = v && typeof v === 'object' ? v[pre + k] : null;
        const n = typeof x === 'string' ? Number(x) : x;
        if (!(typeof n === 'number' && isFinite(n) && n > 0)) return null;
        if (n < 100) return n / 10;
        return n < 1000 ? Math.round(n / 10 / 14.5038 * 100) / 100 : null;
    });
}

/** TPMS sends whole degrees + 40 in the vehicle's temperature unit. */
function tyreTemperaturesOf(v) {
    return ['FLH', 'FRH', 'RLH', 'RRH'].map((k) => {
        const raw = v && typeof v === 'object' ? v['actualValueTemperatureTyre' + k] : null;
        const n = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
        return Number.isInteger(n) && n >= 0 && n < 65532 ? n - 40 : null;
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

/** The bottom row on the right: "2.2   611 km  52%   7.4 l" (rpm in thousands with one decimal, range, tank, average
 *  consumption); what is missing is skipped, '' if all are missing. No gear or mode: the car shows them right there. */
function bottomText(range, rpm, cons, tank, units, soc, inst) {
    const p = bottomParts(range, rpm, cons, tank, units, soc, inst);
    return p.mid ? p.pre + p.preSep + p.mid + p.postSep + p.post : p.pre;
}

/**
 * 0.8.14: the bottom row in three pieces, so the range ("126 km") can have its own color: { pre, preSep, mid, postSep, post }.
 * No range: all the text in `pre`, the rest ''. Separators are kept apart (no spaces at the ends of the texts).
 */
function bottomParts(range, rpm, cons, tank, units, soc, inst) {
    const un = units || { dist: 'km', cons: 'l' };   // 0.12.0: already converted (units.js); these are the labels
    const before = [], after = [], r = rpm != null ? (Math.round(rpm / 100) / 10).toFixed(1) : null;
    // 0.12.0: mpg is longer than "l": whole mpg and tighter spaces, so the row still ends right of x 1450 (the free zone)
    const mpg = un.cons === 'mpg';
    const sep = un.cons !== 'l' ? '  ' : '   ';   // 0.22.17: km/l too
    if (r != null) before.push(r);
    // 0.8.6: tank percentage next to the range ("611 km  52%"); without range, on its own
    const tk = tank != null ? Math.round(tank) + '%' : null;
    const mid = range != null ? Math.round(range) + ' ' + un.dist : '';
    if (range != null) { if (tk) after.push(tk); } else if (tk) before.push(tk);
    const rest = [];
    // 0.22.17: km/l whole as well ("30 km/l", at most 99), so the row still ends right of x 1450
    // 0.23.2: a plug-in hybrid's battery ("E 62%", from the kit's eDrive app) in the consumption's place: the row stays as long
    if (soc != null && isFinite(soc)) rest.push('E ' + Math.round(Math.max(0, Math.min(100, soc))) + '%');
    else if (inst) rest.push(inst);   // 0.49.2 (Part, BC step 2): the instant consumption in the average's place
    else if (cons != null) rest.push((un.cons !== 'l' ? String(Math.round(Math.min(cons, mpg ? 999 : 99))) : fmtCons(cons, null)) + ' ' + un.cons);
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

/**
 * 0.30.0 (Figma 255:2 / 255:41, variant A, 28.12.2026): card "None" with the sharp map: the BC card comes out from under
 * the map (its left part cut along the slanted edge), between the stripes and the speed, centred on the block oil line -
 * speed - rpm line (y 263..485). Its contents are B8's (bc) scaled by k around src, moved to (cx, cy). The song stays
 * under the speed (artist, title, time / length), right-aligned like the speed; the date then makes room.
 */
const NONE = {
    // the block (temperature, oil line, speed, rpm line) 34 px higher (Figma 251:47): oil 229 .. rpm 451, centre 340
    up: 34,
    bc: { card: { x: 1060, y: 215, w: 510, h: 250, r: 26, color: [10, 13, 18, 255] }, cx: 1432, cy: 340, k: 0.85, src: { cx: 1213, cy: 383 } },
    song: { right: 1823, w: 465, artist: { y: 505, em: 28, color: [0.67, 0.67, 0.67, 1] }, title: { y: 539, em: 28, color: [1, 1, 1, 1] },
        time: { y: 577, em: 20, color: [0.67, 0.67, 0.67, 1] } },
    // 0.31.2: the camera's speed limit left of the speed (the user's Figma 290:581: 100 x 100 at 1450, 286)
    // x 1420 (Figma 1450): the theme's speed digits are wider, "188" reaches ~1545
    // the number Inter Bold 30 (the user's frame, three digits); two digits 36
    limit: { x: 1420, y: 284, w: 100, ring: 10, em: 36, em3: 30 },
    // 0.30.5: the volume left of the song's title, on its row (only the speaker and the number, as big as the title)
    vol: { icon: 32, iconW: 34, iconDy: 0, iconGap: 8, gap: 24, textW: 70, color: [1, 1, 1, 1] },
};
/*
 * 0.33.0: layout G ("2027 (test)", the user's Figma 311:58): the map on the whole panel (the sharp map's "full"
 * layout), no M edge; a hairline across the panel at the car's zone's top (y 659) with a near-black band under it;
 * a tower exactly as wide as the car's COMFORT / P zone above it (the speed, the limit, the temperature, the rpm line)
 * whose outline goes on down beside the zone; the turn as a module rising from the same line left of the tower; the
 * song on the band (left), the BC values on it (right). Built on card "None" (noneView), its pieces moved here.
 */
// 0.33.2: the M colours (light blue, dark blue, red) for G's M accent (preview option gM: 'top' / 'band')
const M_COLORS = [[129, 196, 255, 255], [22, 88, 142, 255], [231, 34, 46, 255]];
const G = {
    m: { colors: M_COLORS, h: 2, left: { w: 5, gap: 0, shift: 16, slant: 1 } },
    // 0.34.0: the CarPlay turn card at the top right, over the car's parking brake slot ("Pune cardul de viraj unde
    // este ... dreptunghiul ala negru"), as B8's card (its blue; GCARD scaled k)
    // 0.35.0 (the user's Figma 315:60): 180 px further left, 5 px lower
    // 0.36.6: from the tower's left edge (x 1189) to 40 px before the strip (x 1790), the same height ("sa inceapa de
    // unde incepe cardul de viteza ... il depaseste in dreapta, la aceeasi inaltime"); black like the tower ("Cu negru");
    // 427 wide ("Dar nu atat de lat": 601 was to x 1790), Figma 337:60's width: x 1189..1616, 135 px past the tower
    // 0.43.2: 455 (was 427): room for the range at arrival after "46 min · 29 km · 23:49" (it came and went: 12 px short)
    cardTR: { k: 1, x: 1189, y: 195, w: 455 },
    // 0.35.3: a dark corner behind the song (bottom left), over Android Auto's own labels there ("griul ala nu prea se
    // vede"): darkest in the corner, fading out to the right (fadeX px) and up (fadeY px); a small picture stretched (k)
    // 0.38.1: off ("Eliminam umbra aceea din colt stanga jos, am uitat"); kept for the layout's previews
    corner: { off: true, x: 0, y: 550, w: 320, h: 170, k: 4, a: 0.5, fadeX: 120, fadeY: 50, color: [3, 4, 8] },   // smaller ("parca e prea mare")
    // 0.35.0 (test, preview gSide): no band (only the tower); a dark strip down the panel's right edge, as wide as the
    // car's parking brake slot round it (x ~1850..1890, y ~235..262; "o margine lata in partea dreapta ... lata cat este
    // ala ... cifrele unele sub altele"): the temperature and the BC values one per row under the slot; the warning
    // bottom right, left of the strip
    side: { x: 1830, w: 90, color: [0, 0, 0, 255], line: [255, 255, 255, 40],
        ext: { right: 1906, y: 296, em: 20 }, info: { right: 1906, y: 340, em: 20, lh: 38 }, warn: { right: 1812, cy: 676, center: 1656, maxW: 310 },   // 0.39.3: centred between the tower (1481) and the strip (1830)
        // 0.35.5 (the user's Figma 326:60): one value per row, centred on the strip, white 20 px, a grey 16 px label under
        // it (24 px lower); the oil and the fuel coloured (oilBar's limits; fuel yellow < 20 %, red < 10 %)
        // (the second pass of 326:60: the time on top, the temperature above the brake light, the rest lower)
        // 0.35.6: under the brake light: the cluster's frame cuts the panel's top right corner (the photo: "intra sub zona aia")
        clock: { y: 278, em: 25 },   // 25 px ("am facut ora putin mai mare")
        rows: [{ k: 'ext', y: 318 }, { k: 'rpm', y: 374, label: 'rpm' }, { k: 'oil', y: 443, label: 'oil' },
            { k: 'cons', y: 512, label: 'avg' }, { k: 'range', y: 581, label: 'km' }, { k: 'tank', y: 650, label: 'fuel' }],
        rowEm: 20, labelEm: 16, labelDy: 24, label: [0.6, 0.64, 0.7, 1] },
    // the band (with the hairline on its first row) and the map's fade into it: tiny pictures stretched by the cluster
    band: { y: 659, h: 61, color: [3, 4, 8, 235], line: [255, 255, 255, 40] },
    fade: { y: 520, h: 139, a: 0.9, offWithSide: true },   // 0.39.1: not with the strip ("Jos este o umbra ... Nu o vreau")
    // the tower: x 1190..1450 (the free zone's width), y 400..660; its outline to the panel's bottom beside the zone
    // 0.34.4: 6 px taller (y 463: the bigger speed, "viteza si limita un pic mai mare")
    // 0.34.3: 30 px wider to the right ("pune negru acolo"): the speed away from the limit
    // 0.35.0 (the user's Figma 314:727): no oil / rpm lines, so 35 px lower (y 498)
    // 0.41.0: red: the card blinking over the speed limit
    // 0.41.1: pure black, opaque (was [5, 7, 12, 240])
    tower: { x: 1189, y: 498, w: 292, h: 223, top: 162, r: 18, color: [0, 0, 0, 255], line: [255, 255, 255, 40] },
    // 0.34.3: no band on the left: the time under the title; the cover square left of the three rows ("in stanga lor,
    // cover-ul"); without a cover the rows start at noCoverX
    // 0.35.0 (the user's Figma 315:60): the cover 132 px, the rows at x 220
    song: { left: 56, x: 220, noCoverX: 56, right: 56 + 560, w: 500, align: 'left', cover: { x: 56, y: 548, w: 132, r: 10 },
        // 0.35.3: all white ("pune culorile alb acolo")
        artist: { y: 572, em: 20, color: [1, 1, 1, 1] },
        title: { y: 601, em: 24, color: [1, 1, 1, 1] }, time: { y: 636, em: 18, color: [1, 1, 1, 1] } },
    vol: { icon: 26, iconW: 28, iconDy: 0, iconGap: 6, gap: 20, textW: 60, color: [1, 1, 1, 1] },
    limit: { x: 1218, y: 541, w: 64, ring: 7, em: 25, em3: 22 },
    // the turn module: left of the tower (14 px), rising from the line (y 500..660), dark, square at the bottom
    card: { x: 830, y: 500, w: 346 },
    // 0.36.0: the tyre card at a BC press (the user's choice, Figma 334:60: "Masina reala, card negru, valori si
    // temperaturi", "In stanga"): black, left above the song; the car seen from above on a soft light, the pressure and
    // the tyre temperature at each corner, a dot by each wheel in its state's color. Positions inside the card.
    // 0.36.1 ("Te rog sa ai grija la padding", "Cardul ala nu are nimic centrat"): everything on the card's axis (x 170):
    // the title centred, the car in the middle, the two columns mirrored round it (each centred, 100 px wide, 24 px from
    // the edge), each pressure + temperature pair centred on its wheel's height, the dots on the wheels; 24 px from
    // every edge and 24 px above the song's cover; opaque (the map no longer shows through); 0.36.2: no light under the car
    // ("Scoate lumina din spatele masinii")
    // 0.36.2: "Padding cat e stanga dreapta atat si sus si jos", "Mai mult padding": 32 px on every side; "Fara bar"
    tyre: { card: { x: 56, y: 214, w: 308, h: 310, r: 28 }, top: [12, 14, 19, 255], bottom: [4, 5, 8, 255], line: [255, 255, 255, 30],
        glow: { cx: 154, cy: 178, rx: 95, ry: 135, a: 0, color: [107, 128, 158] }, car: { cx: 154, cy: 178, h: 200 },
        title: { x: 32, y: 28, w: 244, em: 20, align: 'center' }, cellW: 100, pEm: 30, tEm: 20, tDy: 38,   // 0.36.2: the pressure 30 px ("Presiunea 30px"), the temperature 20 px and the title ("Temperatura 20px", "Si titlu"): all 6 px lower, the card 6 px taller
        cells: [[8, 91, 'center'], [200, 91, 'center'], [8, 207, 'center'], [200, 207, 'center']],
        dots: [[108, 122], [200, 122], [108, 238], [200, 238]], dot: 12, grey: [0.6, 0.64, 0.7, 1] },
};
/** 0.33.0: B8 "None" (noneView, with units) moved into G's places. */
function gView(v, temp, phone) {
    // 0.33.1: the user chose the temperature on the band ("A doua, cu 4 mutat jos"); 'row' / 'stack' stay for previews
    if (!temp) temp = 'band';
    // 0.33.2: the tower 69 px lower (23 px inside on every side, "Padding si la cardul cu viteza"): its content DY lower
    const DY = 33;
    const sp = v.gauges.speed;
    return Object.assign({}, v, {
        slant: null,
        map: gMap(phone),
        gauges: Object.assign({}, v.gauges, {
            // 0.34.3: the speed 76 px (was 64); 23 px inside the 292 px tower on both sides ("sa ramana un padding"): x 1212..1458
            speed: Object.assign({}, sp, { box: { x: 1294, y: 531, w: 164, h: 76 }, num: { x: 1294, y: 531, w: 164, h: 76, align: 1 }, color: [1, 1, 1, 1],
                label: Object.assign({}, sp.label, { x: 1352, y: 612, w: 100, h: 18 }),
                idle: Object.assign({}, sp.idle, { x: 1212, y: 545, w: 246, em: 30 }) }),
            rpm: Object.assign({}, v.gauges.rpm, { box: { x: 1212, y: 636, w: 4, h: 4 } }),
        }),
        rpmBar: Object.assign({}, v.rpmBar, { x: 1212, y: 636, w: 246, h: 4, fromRight: false, off: true }),   // 0.35.0: no rpm line
        // as in B8: the outside temperature and the oil line above the speed, the rpm line under it ("una peste viteza, una sub")
        // 0.33.1 (temp): 'row' the temperature small at the left of the oil line's row; 'band' on the band right of the tower
        temps: temp === 'row' ? { ext: Object.assign({}, v.temps.ext, { right: 1212 + 64, y: 449 + DY, em: 20, color: [0.6, 0.64, 0.7, 1] }), oil: Object.assign({}, v.temps.oil, { x: 1292, y: 459 + DY, w: 136, h: 6 }) }
            // 0.34.4: the band's values 26 (was 22: "si fonturile ... un pic mai mari")
            : temp === 'band' ? { ext: Object.assign({}, v.temps.ext, { right: 1570, y: 673, em: 26, color: [0.6, 0.64, 0.7, 1] }), oil: Object.assign({}, v.temps.oil, { x: 1212, y: 483, w: 246, h: 6, off: true }) }   /* 0.35.0: the oil on the band (tank's place) */
            : /* 'stack' (0.33.0) */ { ext: Object.assign({}, v.temps.ext, { right: 1428, y: 426 + DY, em: 26 }), oil: Object.assign({}, v.temps.oil, { x: 1212, y: 470 + DY, w: 216, h: 6 }) },
        clock: Object.assign({}, v.clock, { right: -10 }),
        warn: Object.assign({}, v.warn, { right: 1864, cy: 630 }),
        info: Object.assign({}, v.info, { right: 1880, y: 673, em: 26, oilTank: true }),
    });
}
/** 0.33.0: the CarPlay turn card as G's module: dark, one-line street, a fine line above the arrival, square bottom. */
function gModuleCard(dx) {
    // 0.33.2: dx moves the module (left, to make room for the M stripes beside the tower)
    const C = JSON.parse(JSON.stringify(GCARD)), K = Object.assign({}, G.card, { x: G.card.x + (dx || 0) });
    // 0.33.2: the arrival on one row ("Ajungi la 15:07" left, "35 min · 30 km" right): the user: too much empty space
    const ey = K.y + 12;
    C.turn = { x: K.x, y: ey, w: K.w, h: 148 };
    C.bg = Object.assign(C.bg, { x: K.x, y: ey, w: K.w, r: 18, top: 110, two: 0, eta: 38, flatBottom: true, sep: [255, 255, 255, 40], outline: [255, 255, 255, 40],
        colors: { top: [5, 7, 12, 240], lanes: [5, 7, 12, 240], eta: [5, 7, 12, 240] } });
    // 0.33.2: one inner margin (GP) on every side; the sign drawn at 1:1 (96 px picture, 52 px sign) centred in the top part
    const GP = 22, SG = 52;
    C.bg.sepX = GP;
    C.arrow = { x: GP - 8, y: 19, w: 96, h: 96, left: 8, fit: SG };
    C.texts.dist = Object.assign(C.texts.dist, { x: GP + SG + 20, y: 16, w: K.w - GP * 2 - SG - 20, em: 42 });
    C.texts.road = Object.assign(C.texts.road, { x: GP + SG + 21, y: 66, w: K.w - GP * 2 - SG - 21, em: 22, two: false, lh: 26 });
    C.etaCenter = false; C.center = false;
    C.eta = { words: false, label: { x: GP, dy: 9, em: 19, color: [0.6, 0.64, 0.7, 1] }, sub: { x: GP, right: K.w - GP, dy: 9, em: 19, color: [0.6, 0.64, 0.7, 1] } };
    return C;
}

/** 0.30.0: B8 (with units) for card "None": the speed block NONE.up px higher. */
function noneView(v) {
    const d = NONE.up, up = (o) => Object.assign({}, o, { y: o.y - d });
    const sp = v.gauges.speed, rp = v.gauges.rpm;
    return Object.assign({}, v, {
        temps: { ext: up(v.temps.ext), oil: up(v.temps.oil) },
        // the rpm line starts right of the BC card (Figma 255:2: x 1595)
        rpmBar: Object.assign(up(v.rpmBar), { x: NONE.bc.card.x + NONE.bc.card.w + 25, w: v.rpmBar.x + v.rpmBar.w - (NONE.bc.card.x + NONE.bc.card.w + 25) }),
        gauges: Object.assign({}, v.gauges, {
            speed: Object.assign({}, sp, { box: up(sp.box), num: up(sp.num), label: up(sp.label), idle: up(sp.idle) }),
            rpm: Object.assign({}, rp, { box: up(rp.box) }),
        }),
    });
}

/** The layout's slanted edge as u_slant [x at y 0, dx/dy, stripe width, 1] or zero. "/": x decreases downwards. */
function slantU(v) {
    const k = v.slant;
    if (!k) return [0, 0, 0, 0];
    return [k.x, -Math.tan(k.deg * Math.PI / 180), k.band || 0, 1];
}
/** x of the slanted edge at y (or the panel width without an edge). */
function slantX(v, y) { const u = slantU(v); return u[3] ? u[0] + u[1] * y : PANEL.w; }

/** 0.24.4: a fixed zoom (m.zoom, panel px per stream px) placed at biasX / biasY (0..1) in the stream, as large as fits. */
function zoomCrop(m, src) {
    const S = src || MAP_SRC;
    // the zoom is for a 1088 x 480 map: a bigger map is the same picture with more pixels (scaled with it)
    const z = m.zoom / Math.min(S.w / MAP_SRC.w, S.h / MAP_SRC.h);
    const sw = Math.min(S.w, even(m.w / z)), sh = Math.min(S.h, even(m.h / z));
    const bx = m.biasX == null ? 0.5 : m.biasX, by = m.biasY == null ? 0.5 : m.biasY;
    return { src_x: even((S.w - sw) * bx), src_y: even((S.h - sh) * by), src_w: sw, src_h: sh };
}

/** 0.24.5: the map target's size from the service's hello (targets "map:1088x480,panel:1920x720,..."), or null. */
function mapSize(targets) {
    const m = /(?:^|,)map:(\d+)x(\d+)/.exec(String(targets || ''));
    if (!m) return null;
    const w = Number(m[1]), h = Number(m[2]);
    return w >= 64 && h >= 64 && w <= 4096 && h <= 4096 ? { w: w, h: h } : null;
}

/* 0.28.0: Maps on cluster's map layouts (its README "Map layouts"): the owner is this app's id */
const APP_ID = 'threeads_cluster';
/** The map layouts to register (cluster_map_layouts.register): B8's at its map size. */
/*
 * 0.29.0: B8 without our card (setting "Turn and music card": "None"; Figma 243:2): the phone's own turn card on the
 * sharp map, its safe area further right (up to the M stripes at the bottom), so the card sits by the stripes.
 */
const B8_WIDE = Object.assign({}, B8.map, { layout: { name: 'b8w', safe: { x: 80, y: 120, w: 1060, h: 560 } } });

/*
 * 0.29.3: setting "Phone card position (sharp map)": the safe area moved, for B8 "None" and the full map. The phone puts
 * its card at the safe area's top left (B8, photos 28.12.2026) and the car in its middle, so both move with it. Each
 * variant is a layout of its own, all registered (the phone takes one at its connection).
 */
const CARD_POS = {
    b8: { left: { name: 'b8wl', safe: { x: 200, y: 120, w: 840, h: 560 } },
        middle: { name: 'b8wm', safe: { x: 360, y: 120, w: 780, h: 560 } },
        // 0.29.5 (test): the whole card at the left: a safe area just wide enough for it (900 kept it whole), ending at 940
        whole: { name: 'b8wc', safe: { x: 40, y: 120, w: 900, h: 560 } } },
    full: { left: { name: 'fulll', safe: { x: 80, y: 60, w: 820, h: 600 } },
        middle: { name: 'full', safe: { x: 80, y: 60, w: 1160, h: 600 } },
        whole: { name: 'fullc', safe: { x: 40, y: 60, w: 900, h: 600 } } },
};
const CARD_POS_DEFAULT = { b8: 'left', full: 'middle' };
/*
 * 0.33.4: G's own map layout: in the car (28.12.2026) the phone put the car under G's turn module ("Masina este astupata
 * de cardul directie"); the safe area now ends above the module and the tower (G.card / G.tower: y 469..512), so the
 * car, the route's end and the phone's own card (Android Auto) stay on the open map.
 */
// 0.33.5 (Android Auto in the car: its card at the safe area's right edge, the car centred in what is left of it, at
// x ~450 y ~350): the safe area to the tower's right edge and lower, so the card sits above the speed and the car
// ~140 px further right and ~90 px lower ("masina mai jos ... mai in dreapta, aproape de centru")
// 0.34.1: 200 px wider to the right ("La Android ... cardul mai in dreapta ... masina inca un pic mai centrata, 100 px"):
// the card 200 px right, the car ~100 px right; a new name, so the phone takes it as new
// 0.34.3: both 40 px lower, the band left of the tower gone ("Coboara-o 40 px la amandoua")
// 0.34.4: Android Auto's card follows the safe area's top (too low with it at 100: "ala de indicatii de la android
// ... prea jos"), the car its middle: the top 50 px up, the bottom 50 px down, the middle (the car) where it was
// 0.35.1: the card 40 px higher again ("Sus cardul de Android. Mai sus"), the car's middle kept: y 10..690
// (the band is only right of the tower, where the phone puts its card at the top)
const G_MAP = { name: 'gfull6', safe: { x: 80, y: 10, w: 1571, h: 680 } };
/*
 * 0.33.6: CarPlay keeps the left of the safe area for its card (ours is drawn instead) and centres the car in the rest:
 * with gfull2 the car at x ~965 (x + w / 2 + ~200). The user: "In CarPlay ... 100, 150 px mai in stanga ... doar in
 * CarPlay": its own layout 250 px narrower (the car ~125 px left). The phone takes a layout at its connection, so the
 * app names the one of the phone it saw last (main.js phone.json).
 */
// 0.36.3 (the user's photo 29.12.2026, Google Maps over CarPlay: the car at x ~870, its route straight up under the
// cluster's sensor at the top middle, x ~740..1180: "Ruta mai in stanga, sa nu fie in senzorul din mijloc sus",
// "Carplay doar"): 40 px further left and 361 px narrower, the car ~220 px left (x ~650); a new name for the phone
// 0.36.4 ("Prea mult", the next photo: the car at x ~420 = the middle of gcp4, so this narrow CarPlay keeps no room for
// its card on the left and centres the car): the same width, 190 px further right, the car at x ~610, left of the sensor
const G_MAP_CP = { name: 'gcp5', safe: { x: 230, y: 100, w: 760, h: 500 } };
/** 0.35.0: G with the side column (gSide): the right-hand items moved into it. */
function gSideView(v) {
    const S = G.side;
    return Object.assign({}, v, {
        temps: Object.assign({}, v.temps, { ext: Object.assign({}, v.temps.ext, { right: S.ext.right, y: S.ext.y, em: S.ext.em, off: true }) }),   // on the strip's rows
        info: Object.assign({}, v.info, { right: S.info.right, y: S.info.y, em: S.info.em, side2: true, oilTank: false }),
        warn: Object.assign({}, v.warn, { right: S.warn.right, cy: S.warn.cy, center: S.warn.center, maxW: S.warn.maxW }),
        // 0.35.5: the time alone, centred on the strip's top, white like the rows
        clock: Object.assign({}, v.clock, { center: true, x: S.x, w: S.w, y: S.clock.y, em: S.clock.em || S.rowEm, color: [1, 1, 1, 1], timeOnly: true }),
    });
}
/*
 * 0.49.0: Part + turn card: the turn in a circle centred on the M stripes halfway down ("Indicatiile le vreau ca cerc pe
 * jumatatea liniilor M"), black at night, white by day (setting "Card colours"); everything centred on its axis, each
 * row narrower towards the circle's bottom. (The map "Circle" of 0.49.0, with this circle on the left, is gone in 0.49.1:
 * "Nu imi place, nu o vreau".)
 */
// 0.49.1: 280 wide ("cercul mai mic"): it ends 14 px before the speed limit left of the speed (NONE.limit, x 1420),
// where the limit stays ("Nu, langa viteza"); no next-turn row ("fara urmatoarele viraje")
// 0.49.1: on the speed's line ("Cercul pe aceeasi linie cu viteza"): centred at the limit's middle (y 334), on the
// stripes there; 268 wide so it still ends before the limit
const GC_PART_Y = 284 + 50;   // NONE.limit: y 284, 100 high
// 0.49.1: 30 px bigger towards the left ("Poti mari putin cercul spre stanga. Cu vreo 30px"): the right edge where it
// was (clear of the limit), the centre 15 px left, the texts as they were, centred in it; the arrow smaller (54)
// 0.49.1: 35 px between the circle and the limit and between the limit and the speed's first digit (three digits;
// "35px la fiecare, cercul mai in stanga"). 0.49.2: the speed's digits 104 px (were 128: "viteza font mai mic si cercul
// mai mare"): "149" from x ~1609, so the limit at 1474 and the circle, its left edge kept (1092), 347 wide to 1439
const GC_SPEED = { h: 104, firstX: 1609 };
const GC_LIMIT_X = GC_SPEED.firstX - 35 - 100;
const GC_PART_D = GC_LIMIT_X - 35 - 1092;
// 0.49.2: 40 px further left ("40 px mai in stanga", of three renders): the stripes through its right half, 75 px to the limit
const GC_PART = { cx: 1092 + GC_PART_D / 2 - 40, cy: GC_PART_Y, d: GC_PART_D };
const GC = {
    part: GC_PART,
    speed: GC_SPEED,
    circle: {
        night: { fill: [12, 16, 24, 240], ring: [255, 255, 255, 46], text: [1, 1, 1, 1], dim: [0.62, 0.66, 0.72, 1], line: [255, 255, 255, 36] },
        day: { fill: [255, 255, 255, 250], ring: [0, 0, 0, 40], text: [0.04, 0.05, 0.06, 1], dim: [0.29, 0.32, 0.36, 1], line: [0, 0, 0, 40] } },
    // positions inside the circle (y: the top of each text layer); the sign's top (its drawn part) at arrow.y + arrow.top
    // whatever its shape (0.49.1: "Verifica paddingul si la alte indicatoare de viraj")
    arrow: { y: 61, w: 54, top: 0 },
    dist: { y: 119, em: 48 },
    // 0.49.1: the street bigger ("Strada Plopilor poate fi putin mai mare")
    road: { y: 181, em: 25, w: 290 },
    line: null,
    next: null,
    // 0.49.1: the rows 12 px higher: more room under the arrival ("Spatiul ... pare prea mic")
    // 0.49.2: 10 px more between the street and the arrival ("Mai pune 10px intre strada si rezumat"), the block centred
    eta: { y: 233, em: 23, w: 240, range: 32 },   // 0.49.2 range: the range at arrival's row, under the arrival
    // 0.49.1: a street on two lines: the sign smaller so both fit ("Daca sunt doua randuri, sa se faca si sageata mai mica")
    two: { arrow: { y: 58, w: 46, top: 0 }, dist: 106, road: 168, road2: 198, eta: 248, w2: 272 },
    // the speed limit beside the speed, 5 px right of NONE's
    limit: { x: GC_LIMIT_X, y: 284, w: 100, ring: 10, em: 36, em3: 30 },
    // 0.49.2: the BC button's tyre pressure in the same circle (always dark, as Full's tyre card), y / dx from the
    // circle's centre: Full's card (L.G.tyre) redrawn round, the car seen from above, the pressures and temperatures
    bc: { grey: [0.6, 0.64, 0.7, 1],
        // (the content at least GC.bc.pad from the rim, as the turn's: "nu vreau padding interior mai mic de 20")
        pad: 30,
        tyre: { title: { y: -124, w: 200, em: 20 }, car: { dy: 10, h: 170 }, cellDx: 84, cellW: 96, rows: [-62, 22], pEm: 30, tEm: 20, tDy: 36,
            dotDx: 41, dotDy: 31, dot: 12 } },
};
/** 0.49.0: Part + turn card's map: the car and its route further left. 0.49.1: CarPlay keeps the safe area's left for its
 *  card and puts the car in the rest, so b8pc1 (wider to the left) moved the car right ("ai dat-o mai in dreapta"):
 *  narrower from the right instead, a new name for the phone. */
// 0.49.2: a safe area under ~760 px wide is centred as it is (gcp4: the car in its middle), so b8pc2 (600) put the car at
// ~500; the car midway between the map's left edge (~40) and the circle (x 1052): ~546 ("Rosu cu galben ar cam trebui sa
// fie egale"): x 200..892, 692 wide, a new name
const PART_CIRCLE_MAP = { name: 'b8pc3', safe: { x: 200, y: 120, w: 692, h: 560 } };
/** G's map layout for the phone kind ('carplay' / other). */
function gMap(phone) { return Object.assign({}, ONE.map, { layout: phone === 'carplay' ? G_MAP_CP : G_MAP }); }
/** The map with the layout of `pos` (left / middle / whole; another, e.g. 0.29.3's right: the default) for `which` (b8 / full). */
function cardPosMap(which, pos) {
    const P = CARD_POS[which], l = P[pos] || P[CARD_POS_DEFAULT[which]];
    return Object.assign({}, which === 'b8' ? B8.map : ONE.map, { layout: l });
}

function mapLayouts() {
    const out = [{ name: B8.map.layout.name, w: B8.map.w, h: B8.map.h, safe: B8.map.layout.safe }];
    ['b8', 'full'].forEach((k) => ['left', 'middle', 'whole'].forEach((p) => {
        const m = cardPosMap(k, p);
        out.push({ name: m.layout.name, w: m.w, h: m.h, safe: m.layout.safe });
    }));
    out.push({ name: G_MAP.name, w: ONE.map.w, h: ONE.map.h, safe: G_MAP.safe });
    out.push({ name: G_MAP_CP.name, w: ONE.map.w, h: ONE.map.h, safe: G_MAP_CP.safe });
    out.push({ name: PART_CIRCLE_MAP.name, w: B8.map.w, h: B8.map.h, safe: PART_CIRCLE_MAP.safe });
    return out;
}

/** The `host` message for the layout (cr.host('panel', ...)): where the map goes and which part of it. */
function hostOpts(v, shown, src, look, sharp) {
    const m = v.map, c = m.zoom ? zoomCrop(m, src) : srcCrop(m.w, m.h, m.biasY, m.biasX, src);
    const o = { target: 'map', x: m.x, y: m.y, w: m.w, h: m.h, src_x: c.src_x, src_y: c.src_y, src_w: c.src_w, src_h: c.src_h,
        shown: shown !== false };
    // 0.28.0: the map layout (the crop above stays for the usual map, served when the phone has not the layout)
    if (sharp && m.layout) o.layout = APP_ID + '/' + m.layout.name;
    if (look) Object.keys(look).forEach((k) => { o[k] = look[k]; });
    return o;
}

/*
 * 0.26.0: the map's look (setting "Map style"): cluster-render's host look_* (adivro-hub/idrive-apps, branch map-look;
 * PROTOCOL.md "host"), in percent. "bmw": the colours almost grey, dark, a navy tint, the route (bright) and the traffic
 * (red) as they are (the user's choice from the simulation on their photo, 26.12.2026). A service without host_look
 * ignores the fields: the map as it is.
 */
/*
 * 0.26.5: the parts of the map (permille of Maps on cluster's picture, 1088 x 480, from its top left) left in their own
 * colours by cluster-render's look_free (host_look 3): Google Maps' turn card at the top and its arrival bar at the
 * bottom, measured on the user's photo of B8 (27.12.2026; 1.5x of src 120,0,946,480), with a margin. They are in the
 * picture, so the same for both layouts; another dpi in Maps on cluster moves them.
 */
const LOOK_FREE = { look_free1_x: 330, look_free1_y: 130, look_free1_w: 340, look_free1_h: 210,
    look_free2_x: 355, look_free2_y: 780, look_free2_w: 285, look_free2_h: 135 };
/** A look with the Google card and bar kept (free !== false), or as it is. */
function withFree(look, free) {
    if (!look || free === false) return look;
    return Object.assign({}, look, LOOK_FREE);
}
/** 0.26.4: Map style "custom": the look from the Custom map settings (lookSat ... lookVivid, percent), clamped as
 *  cluster-render takes them; null for none. */
function customLook(o) {
    const n = (v, d, lo, hi) => { const x = Number(v); return isFinite(x) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, Math.round(x))) : d; };
    o = o || {};
    return { look_sat: n(o.lookSat, 30, 0, 100), look_gain: n(o.lookGain, 60, 0, 100), look_lift: n(o.lookLift, 5, 0, 20),
        look_keep: n(o.lookKeep, 72, 0, 100), look_r: n(o.lookR, 85, 0, 200), look_g: n(o.lookG, 95, 0, 200),
        look_b: n(o.lookB, 120, 0, 200), look_vivid: n(o.lookVivid, 40, 0, 100) };
}
const MAP_LOOKS = {
    // 0.26.1: keep 60 (the route's cyan was below 72 and went grey, in the car 26.12.2026); a little darker
    // look_vivid 40 (cluster-render 0.11.5, host_look 2): the route and traffic kept by their colour, whatever their brightness
    bmw: { look_sat: 12, look_gain: 42, look_lift: 5, look_keep: 72, look_r: 85, look_g: 95, look_b: 120, look_vivid: 40 },
    // 0.26.1: "e alb-negru": more of the map's own colour kept, the same navy
    bmwColor: { look_sat: 35, look_gain: 42, look_lift: 5, look_keep: 72, look_r: 85, look_g: 95, look_b: 120, look_vivid: 40 },
    // 0.26.3: the user's own: brightness 100, colour 30 (the same tint and kept parts)
    bmwLight: { look_sat: 30, look_gain: 100, look_lift: 5, look_keep: 72, look_r: 85, look_g: 95, look_b: 120, look_vivid: 40 },
};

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
/** The oil line: { frac (0..1), color } for `oil` (the layout's temps.oil); frac 0 / null when unknown. */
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
function limitOf(v, detail) {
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
        if (!best || at > best.at || (at === best.at && x < best.x)) best = { n: end ? 0 : n, at, x, id: t + '|' + s.timestampSec + '|' + s.timestamp };
    });
    return detail ? best || undefined : best ? best.n : undefined;
}
/** 0.31.4: the limit and which sign it came from ({ n, id }; id = type|timestampSec|timestamp: the camera repeats a sign
 *  in the next events with the same id, so a new id = a sign seen now), or undefined. */
function limitSeen(v) { return limitOf(v, true); }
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

module.exports = { roadCode, ROAD_CODE_COLORS, B8, NONE, noneView, G, GC, PART_CIRCLE_MAP, gView, gMap, gSideView, gModuleCard, GCARD, gTurnCard, gCardAt, gBlueCard, gCardStack, gCardClean, gCardCentered, B8_WIDE, CIRCLES, ONE, CARD_POS, cardPosMap, zoomCrop, mapSize, TURN_CARD, signsBrief, limitOf, limitSeen, signTypesOf, TANK_L, TANKS, tankSize, tankOf, FUEL_K, FuelFlow, instCons, fmtInst, avgSpeedOf, tyresOf, tyreTemperaturesOf, tyreState, tyreStates, outsideOf, oilOf, fmtTemp, oilBar, rangeOf, slantU, slantX, CAMERA, turnCard, roundTurnCard, stripY, bcAvgOf, bcUnitOf, fmtCons, bottomText, bottomParts, rangeWarn, PANEL, MAP_SRC, STRIP_Y, BELT, HOOD, MIN_HOST, hoodY, srcCrop, hostOpts, mapLayouts, APP_ID, MAP_LOOKS, customLook, LOOK_FREE, withFree, fmtSpeed, fmtRpm };
