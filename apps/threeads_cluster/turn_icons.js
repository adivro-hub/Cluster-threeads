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
// 0.31.2: the pin's hole in the card's colour (the turn part, layout.js GCARD.bg.colors.top), not near black
const HOLE = [36, 82, 134, 255];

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
        s.uturn = true;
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

/**
 * The sign's final shapes in 96 units. fit (optional, 0.31.1): { left, box }: the white part's shape scaled to fill
 * box x box (aspect kept), centred in the column left .. left + box (0.31.2) and up / down; the line width and the head stay the same for
 * every sign (the user: "sagetile, partea alba cel putin, sa aibe aceasi latime si inaltime", "acelasi spatiu stanga").
 * -> { ghost: [[pts]], line: [[pts]], ring: null | { c, r }, head: null | [3 pts], pin: null | { pts, c, r, hole }, dot: null | { c, r } }
 */
function geometry(a, fit) {
    const s = shapes(a);
    const mir = (p) => [s.mirror ? 96 - p[0] : p[0], p[1]];
    let T = (p) => p, g = 1;
    if (fit) {
        const pts = [];
        s.line.forEach((l) => l.forEach((p) => pts.push(mir(p))));
        if (s.head) pts.push(mir(s.head[0]));
        if (s.pin) pts.push([20, 12], [76, 12], [48, 90]);
        if (s.dot) pts.push([35, 35], [61, 61]);
        // the roundabout's ring is part of the sign; the road not taken counts left / right only (never cut on the left)
        if (s.ring) { const c = mir([s.ring[0], s.ring[1]]), R = s.ring[2]; pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]); }
        if (pts.length) {
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            pts.forEach((p) => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
            s.ghost.forEach((l) => l.forEach((p) => { const q = mir(p); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); }));
            const filled = s.pin || s.dot, pad = filled ? 0 : W;   // a stroked shape is W wider than its points
            g = Math.min((fit.box - pad) / Math.max(1, x1 - x0), (fit.box - pad) / Math.max(1, y1 - y0));
            if (s.dot) g = Math.min(g, 1);
            // the head and the line keep their size: a shape shrunk much (straight, keep, U-turn: tall) would be all head,
            // a U-turn's two legs would meet under it
            if (!filled) g = Math.max(g, s.uturn ? 1 : 0.8);
            // 0.31.2: centred left / right in the column left .. left + box too (the user: "la inainte ... sageata sa stea
            // centrata": a narrow sign left-aligned left a wide gap before the text)
            const ox = fit.left + (fit.box - ((x1 - x0) * g + pad)) / 2 + pad / 2, oy = (96 - (y1 - y0) * g) / 2;
            T = (p) => [(p[0] - x0) * g + ox, (p[1] - y0) * g + oy];
        }
    }
    const M = (p) => T(mir(p));
    const o = { ghost: [], line: [], ring: null, head: null, pin: null, dot: null };
    if (s.head) {
        // the head: the same size whatever the scale; the line then ends at its base
        const tip = M(s.head[0]), ang = s.mirror ? -s.head[1] : s.head[1], v = u(ang), px = -v[1], py = v[0], half = 15;
        const b = [tip[0] - v[0] * HL, tip[1] - v[1] * HL];
        o.head = [tip, [b[0] + px * half, b[1] + py * half], [b[0] - px * half, b[1] - py * half]];
        const end = [tip[0] - v[0] * (HL - 2), tip[1] - v[1] * (HL - 2)];
        o.line = s.line.map((l) => l.slice(0, -1).map(M).concat([end]));
    } else o.line = s.line.map((l) => l.map(M));
    if (s.ring) o.ring = { c: M([s.ring[0], s.ring[1]]), r: s.ring[2] * g };
    // the road not taken stays inside the picture (it goes on beyond: a flat cut at the edge looked broken)
    const inY = (q) => [q[0], Math.max(W / 2 + 2, Math.min(96 - W / 2 - 2, q[1]))];
    o.ghost = s.ghost.map((l) => l.map((q) => inY(M(q))));
    if (s.pin) {
        const pts = [];
        for (let i = 0; i <= 24; i++) { const t = (-120 + 240 * i / 24) * Math.PI / 180; pts.push(M([48 + Math.sin(t) * 28, 40 - Math.cos(t) * 28])); }
        pts.push(M([48, 90]));
        o.pin = { pts: pts, c: M([48, 40]), r: 28 * g, hole: 13 * g };   // 0.31.2: the hole bigger (was 10)
    }
    if (s.dot) o.dot = { c: M([48, 48]), r: 13 * g };
    return o;
}

/** The sign as RGBA pixels, size x size (the theme's Canvas). */
function draw(Canvas, a, size, fit) {
    const k = size / 96, cv = new Canvas(size, size), G = geometry(a, fit), K = (p) => [p[0] * k, p[1] * k];
    // 0.38.0: fit.color: the sign in another colour (black on G's day card), the ghost of it at 30 %
    const WH = fit && fit.color ? fit.color : WHITE, GH = fit && fit.color ? [WH[0], WH[1], WH[2], 77] : GHOST;
    cv.clear([0, 0, 0, 0]);
    if (G.ring) cv.arc(G.ring.c[0] * k, G.ring.c[1] * k, (G.ring.r - W / 2) * k, (G.ring.r + W / 2) * k, 0, 360, GH);
    G.ghost.forEach((p) => cv.stroke(p.map(K), W * k, GH));
    G.line.forEach((p) => cv.stroke(p.map(K), W * k, WH));
    if (G.head) { const t = G.head.map(K); cv.convex(t, WH); cv.stroke(t.concat([t[0]]), 5 * k, WH); }
    if (G.pin) {
        // a map pin: a disc and a point under it, a dark hole
        cv.fill(G.pin.pts.map(K), WH);
        cv.circle(G.pin.c[0] * k, G.pin.c[1] * k, G.pin.r * k, WH);
        cv.circle(G.pin.c[0] * k, G.pin.c[1] * k, G.pin.hole * k, fit && fit.hole ? fit.hole : HOLE);   // 0.37.1: the card's own colour
    }
    if (G.dot) cv.circle(G.dot.c[0] * k, G.dot.c[1] * k, G.dot.r * k, WH);
    return cv.d;
}

/** The same sign as SVG (96 x 96), for the Figma board: the shapes the theme draws. */
function svg(a, fit) {
    const G = geometry(a, fit), f = (n) => Math.round(n * 10) / 10, P = (pts) => 'M ' + pts.map((p) => f(p[0]) + ' ' + f(p[1])).join(' L ');
    const st = (d, op) => '<path d="' + d + '" stroke="#FFFFFF" stroke-opacity="' + op + '" stroke-width="' + W + '" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
    let b = '';
    if (G.ring) b += '<circle cx="' + f(G.ring.c[0]) + '" cy="' + f(G.ring.c[1]) + '" r="' + f(G.ring.r) + '" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="' + W + '"/>';
    G.ghost.forEach((p) => { b += st(P(p), 0.3); });
    G.line.forEach((p) => { b += st(P(p), 1); });
    if (G.head) b += '<path d="' + P(G.head) + ' Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round"/>';
    if (G.pin) b += '<path d="' + P(G.pin.pts) + ' Z" fill="#FFFFFF"/><circle cx="' + f(G.pin.c[0]) + '" cy="' + f(G.pin.c[1]) + '" r="' + f(G.pin.r) + '" fill="#FFFFFF"/><circle cx="' + f(G.pin.c[0]) + '" cy="' + f(G.pin.c[1]) + '" r="' + f(G.pin.hole) + '" fill="#245286"/>';
    if (G.dot) b += '<circle cx="' + f(G.dot.c[0]) + '" cy="' + f(G.dot.c[1]) + '" r="' + f(G.dot.r) + '" fill="#FFFFFF"/>';
    return '<svg width="96" height="96" viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg">' + b + '</svg>';
}

module.exports = { draw, svg, geometry, shapes, MODE };
