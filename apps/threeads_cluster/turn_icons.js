'use strict';
/**
 * 0.31.0: the turn arrows as pictures (the user's Figma board "Iconuri viraje · propunere", docs/icons/turn_icons.py):
 * a white line 11 (of 96) with round ends, a filled head, the road not taken at 30 %. Drawn here with the theme's
 * Canvas (no SVG renderer on the unit), into one image layer whose pixels change with the turn: no shader.
 *
 *   draw(Canvas, a, size) -> Uint8Array RGBA (size x size); a = turn.js arrowOf(): { mode, angle, side }
 *
 * Node 8.
 */
const MODE = { NONE: 0, ARROW: 1, ROUNDABOUT: 2, UTURN: 3, DESTINATION: 4, DOT: 5 };
const W = 11, HL = 20, WHITE = [255, 255, 255, 255], GHOST = [255, 255, 255, 77];

function u(a) { const t = a * Math.PI / 180; return [Math.sin(t), -Math.cos(t)]; }
function quad(p0, p1, p2, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n, m = 1 - t;
        out.push([m * m * p0[0] + 2 * m * t * p1[0] + t * t * p2[0], m * m * p0[1] + 2 * m * t * p1[1] + t * t * p2[1]]);
    }
    return out;
}
function cubic(p0, p1, p2, p3, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n, m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
        out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
    }
    return out;
}
/** Points on a circle (cx, cy, r) from angle a0 to a1 (degrees clockwise from up). */
function arcPts(cx, cy, r, a0, a1, n) {
    const out = [];
    for (let i = 0; i <= n; i++) { const v = u(a0 + (a1 - a0) * i / n); out.push([cx + v[0] * r, cy + v[1] * r]); }
    return out;
}

/** The shapes in 96 units: { ghost: [paths], line: [paths], ring: null | [cx, cy, r], head: null | [tip, angle], fill: [...] }. */
function shapes(a) {
    const s = { ghost: [], line: [], ring: null, head: null, pin: false, dot: false };
    const mode = a ? a.mode : MODE.NONE;
    if (mode === MODE.ARROW) {
        const ang = a.angle || 0;
        if (ang === 0) { s.line.push([[48, 88], [48, 8 + HL]]); s.head = [[48, 8], 0]; return s; }
        if (Math.abs(ang) <= 30) {   // keep left / right: a fork, the main road on (ghost)
            const k = ang < 0 ? -1 : 1;
            s.ghost.push(cubic([48, 60], [48, 44], [48 - k * 20, 40], [48 - k * 20, 14], 16));
            s.line.push([[48, 88]].concat(cubic([48, 60], [48, 46], [48 + k * 20, 44], [48 + k * 20, 8 + HL], 16)));
            s.head = [[48 + k * 20, 8], 0];
            return s;
        }
        const d = u(ang), sharp = Math.abs(ang) > 100;
        const L = Math.abs(ang) < 60 ? 40 : (sharp ? 54 : 42);
        const jy = Math.abs(ang) < 60 ? 54 : (sharp ? 26 : 50), jx = 48 - d[0] * L / 2, r = sharp ? 16 : 14;
        const tip = [jx + d[0] * L, jy + d[1] * L], base = [tip[0] - d[0] * (HL - 2), tip[1] - d[1] * (HL - 2)];
        s.ghost.push([[jx, jy], [jx, sharp ? 8 : 10]]);
        s.line.push([[jx, 88]].concat(quad([jx, jy + r], [jx, jy], [jx + d[0] * r, jy + d[1] * r], 12), [base]));
        s.head = [tip, ang];
        return s;
    }
    if (mode === MODE.UTURN) {
        // a left U-turn: up on the right, over the top to the left, down on the left (a right one mirrored)
        const k = a.side < 0 ? -1 : 1, x2 = 48 - k * 14, x1 = 48 + k * 14;
        const top = arcPts(48, 34, 14, k < 0 ? 90 : -90, k < 0 ? -90 : 90, 16);
        s.line.push([[x2, 88]].concat(top, [[x1, 88 - HL - 2]]));
        s.head = [[x1, 88], 180];
        return s;
    }
    if (mode === MODE.ROUNDABOUT) {
        // right-hand traffic: anticlockwise on the map from the entry (bottom); side -1 (left-hand traffic): mirrored
        const cx = 48, cy = 50, R = 15, k = a.side < 0 ? -1 : 1;
        let e = a.angle === 999 || typeof a.angle !== 'number' ? 0 : a.angle;
        if (k < 0) e = -e;
        const end = e < 180 ? e : e - 360;
        const on = (ang, rr) => { const v = u(ang); return [cx + v[0] * rr, cy + v[1] * rr]; };
        const pts = [[48, 90]].concat(arcPts(cx, cy, R, 180, end, Math.max(4, Math.round((180 - end) / 8))), [on(end, R + 27 - HL + 2)]);
        s.ring = [cx, cy, R];
        s.line.push(pts);
        s.head = [on(end, R + 27), end];
        if (k < 0) s.mirror = true;
        return s;
    }
    if (mode === MODE.DESTINATION) { s.pin = true; return s; }
    if (mode === MODE.DOT) { s.dot = true; return s; }
    return s;
}

function draw(Canvas, a, size) {
    const k = size / 96, cv = new Canvas(size, size);
    cv.clear([0, 0, 0, 0]);
    const s = shapes(a);
    const mx = (p) => [(s.mirror ? 96 - p[0] : p[0]) * k, p[1] * k];
    if (s.ring) cv.arc(mx([s.ring[0], 0])[0], s.ring[1] * k, (s.ring[2] - W / 2) * k, (s.ring[2] + W / 2) * k, 0, 360, GHOST);
    s.ghost.forEach((p) => cv.stroke(p.map(mx), W * k, GHOST));
    s.line.forEach((p) => cv.stroke(p.map(mx), W * k, WHITE));
    if (s.head) {
        const tip = s.head[0], v = u(s.head[1]), px = -v[1], py = v[0], half = 15;
        const b = [tip[0] - v[0] * HL, tip[1] - v[1] * HL];
        // the head's corners rounded: the triangle filled, its outline stroked 5 wide
        const tri = [tip, [b[0] + px * half, b[1] + py * half], [b[0] - px * half, b[1] - py * half]].map(mx);
        cv.convex(tri, WHITE);
        cv.stroke(tri.concat([tri[0]]), 5 * k, WHITE);
    }
    if (s.pin) {
        // a map pin: a disc and a point under it, a dark hole
        const pts = [];
        for (let i = 0; i <= 24; i++) { const t = (-120 + 240 * i / 24) * Math.PI / 180; pts.push([48 + Math.sin(t) * 28, 40 - Math.cos(t) * 28]); }
        pts.push([48, 90]);
        cv.fill(pts.map(mx), WHITE);
        cv.circle(48 * k, 40 * k, 28 * k, WHITE);
        cv.circle(48 * k, 40 * k, 10 * k, [0, 26, 55, 255]);
    }
    if (s.dot) cv.circle(48 * k, 48 * k, 13 * k, WHITE);
    return cv.d;
}

module.exports = { draw, shapes, MODE };
