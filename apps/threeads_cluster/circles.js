'use strict';
/**
 * circles.js (0.24.0) - the second layout, "Two circles" (setting "Layout"; Figma "Doua cercuri", 26.12.2026): the map
 * over the panel and two circles over it.
 *
 *   left : the speed, the rpm as a ring of dots, the tank and the range at the bottom of the ring (always);
 *   right: what the BC button picks. Step 0 = automatic: with a route the next turn (arrow, distance, street) and the
 *          destination (km, time left, arrival), with the song's title and artist under it when music plays; without a
 *          route the music, else the on-board computer. Step 1 = tyre pressure, 2 = the on-board computer, 3 = the
 *          music (else the computer). While music plays, its cover is the circle's background in the turn and music views.
 *
 * Built on theme.js (Theme): the background, the map host, the free BMW zone, the warnings, the car picture, the side
 * camera window, the fades and the turn card (shown small at the top when the right circle shows something else) are
 * Theme's; this file draws the circles. No new shader (theme.js 0.8.1, x5-termene's journal 08.12.2026).
 *
 * 0.24.1: cluster-render takes at most 64 layers from an app (PROTOCOL.md; past it "too many layers"). 0.24.0 made
 * 119 and in the car every text of the circles was missing. Now: the left circle (disc, edge, numbers, pump, the
 * ring's dots) is one image, a dot that changes is sent as its 14 x 14 square; the right circle's texts are a pool
 * of 11 text layers that each view places and styles (set x/y/w/h, textStyle). ~50 layers in all.
 *
 * Node 8.
 */
const { Theme } = require('./theme');
const L = require('./layout');
const S = require('./shaders');
const T = require('./turn');
const M = require('./media');
const J = require('./jpeg');
const U = require('./units');

const DOT = '  \u00b7  ';
const SLOTS = 11;
// 0.24.6: how much the cover is darkened under the texts, centre -> edge (0.24.0: 0.35 -> 0.6; in the car the texts
// did not read over a bright cover, photos 26.12.2026)
const COVER_DIM = [0.62, 0.8];   // 0.25.0: darker still, and the cover blurred (COVER_BLUR px): "se citeste greu"
const COVER_BLUR = 6;
const TEXT_K = 1.3;
// 0.24.8: the circles' light ring (under the disc) and the halo around them
const RING = { w: 5, color: [0.88, 0.9, 0.94] };
const HALO = { w: 110, a: 3 };
// the bottom band: the map darkens towards the panel's bottom edge (BG_FS's bottom vignette, ~BAND px)
const BAND = 110;
// 0.25.0: how much light "Darken (test)" takes from the map (of 255)
const SUB = 110;
// the right circle's inner padding (px at the 250 px circle, each side)
const PAD = 40;
const PATCH = 14;
/** 0.25.0: the box (whole px, inside the D x D image) of an arc segment: its corners and any 90-degree point inside. */
function segBox(cx, cy, r0, r1, a0, a1, D) {
    const pts = [];
    [a0, a1].forEach((a) => { const t = a * Math.PI / 180; [r0, r1].forEach((r) => pts.push([cx + Math.sin(t) * r, cy - Math.cos(t) * r])); });
    for (let k = Math.ceil(a0 / 90) * 90; k <= a1; k += 90) { const t = k * Math.PI / 180; pts.push([cx + Math.sin(t) * r1, cy - Math.cos(t) * r1]); }
    const x0 = Math.max(0, Math.floor(Math.min.apply(null, pts.map((p) => p[0])) - 1)), y0 = Math.max(0, Math.floor(Math.min.apply(null, pts.map((p) => p[1])) - 1));
    const x1 = Math.min(D, Math.ceil(Math.max.apply(null, pts.map((p) => p[0])) + 1)), y1 = Math.min(D, Math.ceil(Math.max.apply(null, pts.map((p) => p[1])) + 1));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** "0:42" from minutes. */
function hm(min) { const m = Math.max(0, Math.round(min)); return Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60); }

/** The cover as the circle's background: scaled and cropped to d x d, darkened (the texts read first), round, RGBA. */
/** 0.25.0: a box blur of radius rad on the RGB of a d x d RGBA image, `passes` times (2 ~ a gaussian), in place. */
function blurRGB(px, d, rad, passes) {
    const tmp = Buffer.alloc(px.length), n = 2 * rad + 1;
    const run = (src, dst, horiz) => {
        for (let a = 0; a < d; a++) {
            for (let c = 0; c < 3; c++) {
                let sum = 0;
                const at = (b) => { b = b < 0 ? 0 : b >= d ? d - 1 : b; return (horiz ? a * d + b : b * d + a) * 4 + c; };
                for (let b = -rad; b <= rad; b++) sum += src[at(b)];
                for (let b = 0; b < d; b++) {
                    dst[at(b)] = Math.round(sum / n);
                    sum += src[at(b + rad + 1)] - src[at(b - rad)];
                }
            }
        }
    };
    for (let i = 0; i < passes; i++) { run(px, tmp, true); run(tmp, px, false); }
    return px;
}

function circlePixels(img, d, dim, blur) {
    const px = J.scaleCrop(img, d, d), r = d / 2;
    if (blur) blurRGB(px, d, blur, 2);
    for (let y = 0; y < d; y++) {
        for (let x = 0; x < d; x++) {
            const o = (y * d + x) * 4, dx = x + 0.5 - r, dy = y + 0.5 - r, q = Math.sqrt(dx * dx + dy * dy) / r;
            // darker towards the edge (Figma: radial shade 0.35 -> 0.6)
            const k = 1 - (dim[0] + (dim[1] - dim[0]) * Math.min(1, q));
            px[o] = Math.round(px[o] * k); px[o + 1] = Math.round(px[o + 1] * k); px[o + 2] = Math.round(px[o + 2] * k);
            px[o + 3] = Math.round(255 * Math.max(0, Math.min(1, r - q * r + 0.5)));
        }
    }
    return px;
}

const c255 = (c) => [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255), 255];
const hex = (c) => '#' + c.slice(0, 3).map((v) => ('0' + Math.round(v * 255).toString(16)).slice(-2)).join('');

class CirclesTheme extends Theme {
    constructor(cr, opts) {
        super(cr, Object.assign({ font: 'inter' }, opts));   // 0.24.9: Inter (the user's choice, Figma 233:2)
        this.v = U.labels(L.CIRCLES, this.u);
        this.C = L.turnCard(this.v);
        this.K = this.v.circles;
        // 0.24.4: the settings "Map zoom (circles)" and "Map position (circles)", to try in the car (the phone's own DPI
        // setting changes how much the stream holds too)
        const z = Number(opts && opts.mapZoom) || 176, pos = { lowest: 0, low: 0.25, mid: 0.5, high: 0.75, highest: 1 }[opts && opts.mapPos];
        const by = pos == null ? 0.5 : pos;
        const map = z <= 150 ? { x: 144, y: 0, w: 1632, h: 720, r: 0, vig: 110 }
            : z <= 176 ? { x: 0, y: 0, w: 1920, h: 720, r: 0, vig: 1, biasY: by }   // the whole width (srcCrop)
                : { x: 0, y: 0, w: 1920, h: 720, r: 0, vig: 1, zoom: z / 100, biasY: by };
        this.v = Object.assign({}, this.v, { map: map });
        const br = Number(opts && opts.mapBright);
        this.mapBright = br >= 20 && br <= 100 ? br / 100 : 1;
        // drive-mode accent (simulation for now: opts.accent = [r, g, b]): the lit arc and both rings in it
        this.ringCol = RING.color;
        const ac = opts && opts.accent;
        if (ac && ac.length === 3) {
            this.K = Object.assign({}, this.K, { ring: Object.assign({}, this.K.ring, { on0: ac.map((x) => x * 0.8).concat(1), on1: ac.concat(1) }) });
            this.ringCol = ac;
        }
        // "Darken": sub = 110 (0.25.0, "prea intunecat" in the car 26.12.2026), sub40 / sub60 / sub85 the lighter ones (0.26.2)
        const sb = opts && typeof opts.mapBright === 'string' && /^sub(\d*)$/.exec(opts.mapBright);
        this.subAmount = sb ? (sb[1] ? Math.max(20, Math.min(110, Number(sb[1]))) : SUB) : 0;
        this.mapSub = !!sb && this.v.map.x === 0;   // "Darken (test)
        // the arrival row of Theme's card stays off: the destination is in the right circle (setEtaOff is the circle's)
        this.etaOff = true;
        this.etaOff2 = false;
        this.navCard = null;
        this.drive = null;
        this.ext = null;
        this.consKnown = false;
        this.mus = { show: false, radio: false, title: '', song: '', artist: '', time: '', label: '', hasCover: false, titleAt: 0 };
        this.st = {};
        this.view = '';
    }

    build() {
        super.build();
        // the map's outline black (B7's u_opt.x), no vignette on the left edge (the map from x 0, u_opt.y)
        this.cr.uniform(this.refs.bg, 'u_opt', [1, this.v.map.x === 0 ? 1 : 0, 0, 0]);
        if (this.mapSub) this._buildSub();
        this._right();
        return this;
    }

    /**
     * 0.24.8: the bottom band with BG_FS as tried in the car: its bottom vignette shows when the map's rectangle ends
     * above the panel's edge, so the background's rectangle is 1 px shorter (the map is hosted on the whole panel) and
     * wider than the panel (no vignette on the right); the vignette = BAND px. Only with the map on the whole width.
     */
    _shape() {
        const m = this.v.map;
        if (m.x !== 0 || m.w !== 1920) return Theme.prototype._shape.call(this);
        this.cr.uniform(this.refs.bg, 'u_rect', [0, 0, 1920 + 2 * BAND, 719]);
        // 0.25.0: "Map brightness": BG_FS's open (u_shape.w) below 1 lays its black over the map (1 - w)
        this.cr.uniform(this.refs.bg, 'u_shape', [0, Math.round(BAND / 0.8), 720, this.open ? this.mapBright : 0]);
    }

    /**
     * 0.25.0: "Darken (test)": the same amount of light (SUB) taken away from the whole map (blend `subtract`, PROTOCOL.md
     * "Render state"), so its dark and middle parts go to black and its bright lines (the route, the streets) stay.
     * CHIP_FS with only its bar, the bar wider and taller than the panel (its round ends outside): a plain rectangle.
     * Over the map, under the halos and the circles (content z 0, after the background). Shown only once the
     * service's hello says it takes render state: an older one would draw the grey over the map.
     */
    _buildSub() {
        const cr = this.cr, W = L.PANEL.w, H = L.PANEL.h, k = this.subAmount / 255;
        const ref = cr.effect({ target: 'panel', klass: 'content', z: 0, x: 0, y: 0, w: W, h: H, fs: S.CHIP_FS, blend: 'subtract', visible: false });
        cr.uniform(ref, 'u_size', [W, H]);
        cr.uniform(ref, 'u_bg', [0]);
        cr.uniform(ref, 'u_bar', [-400, -40, W + 800, H + 80]);
        cr.uniform(ref, 'u_val', [1, 2, 1, -1]);
        cr.uniform(ref, 'u_color', [k, k, k, 1]);
        this.refs.sub = ref;
        const on = () => {
            const ok = !!cr.renderState;
            this.log.info('map darken (test): ' + (ok ? 'on, ' + this.subAmount : 'off (no render_state in the hello)'));
            cr.set(ref, { visible: ok });
        };
        cr.on('ready', on);
        if (cr.ready) on();
    }

    /** 0.24.8: no warning row ("Scoate avertizarea", 26.12.2026): kept, never shown. */
    setWarn(w) {
        Theme.prototype.setWarn.call(this, null);
        this.warnIn = w || null;
    }

    /* ---------- helpers ---------- */

    /** A BAR_FS disc / bar (visible), in `klass`. */
    _disc(x, y, w, h, klass, z, color) {
        const ref = this.cr.effect({ target: 'panel', klass: klass, z: z, x: Math.round(x), y: Math.round(y), w: w, h: h, fs: S.BAR_FS });
        this.cr.uniform(ref, 'u_size', [w, h]);
        this.cr.uniform(ref, 'u_val', [1, 1, 0, 0]);
        this.cr.uniform(ref, 'u_color', color);
        return ref;
    }

    /** A circle's soft shadow (SHADE_FS, under the circle). */
    _shadow(c) {
        // 0.24.8: a halo (the Figma's "inel + halou", 26.12.2026): centred, ~110 px wide; SHADE_FS's alpha is clamped,
        // so 3x gives ~0.7 at the circle's edge, fading to 0 (the same shader, only bigger numbers)
        const cr = this.cr, P = HALO.w, w = 2 * (c.r + P);
        const sh = cr.effect({ target: 'panel', klass: 'content', z: 1, x: c.cx - c.r - P, y: c.cy - c.r - P, w: w, h: w, fs: S.SHADE_FS });
        cr.uniform(sh, 'u_size', [w, w]);
        cr.uniform(sh, 'u_alpha', [HALO.a]);
        return sh;
    }

    _show(ref, on) {
        if (!ref) return;
        const k = 'v' + ref;
        if (this.st[k] === !!on) return;
        this.st[k] = !!on;
        this.cr.set(ref, { visible: !!on });
    }

    _setText(ref, text) {
        const k = 't' + ref;
        if (this.st[k] === text) return;
        this.st[k] = text;
        this.cr.setText(ref, text);
    }

    _fit(s, w, em) { const f = this.fonts.small; return T.fit(s || '', w, (x) => f.width(x, em)); }

    _wrap(s, w, em) { const f = this.fonts.small; return M.wrap2(s || '', w, (x) => f.width(x, em)); }

    /** A text layer of the small font, hidden. */
    _textLayer(z, max) {
        const h = this.fonts.small.px(24);
        return this.cr.text({ target: 'panel', klass: 'overlay', z: z || 3, x: 0, y: 0, w: 100, h: h, font: this.fontRefs.small,
            size: h, color: [1, 1, 1, 1], align: 'center', max: max || 48, text: '', visible: false });
    }

    /** Places and styles a text layer: { text, cx, y, w, em, color }, centred on cx. */
    _place(ref, s) {
        const h = this.fonts.small.px(s.em), x = Math.round(s.cx - s.w / 2), y = Math.round(s.y);
        const g = [x, y, s.w, h].join(), k = 'g' + ref;
        if (this.st[k] !== g) { this.st[k] = g; this.cr.set(ref, { x: x, y: y, w: s.w, h: h }); }
        const st = [h, s.color.join()].join('|'), ks = 's' + ref;
        if (this.st[ks] !== st) {
            this.st[ks] = st;
            if (this.cr.textStyle) this.cr.textStyle(ref, { size: h, color: s.color, align: 'center' });
        }
        this._setText(ref, s.text);
        this._show(ref, true);
    }

    /* ---------- left circle: one image with the disc, the numbers, the pump and the ring's dots ---------- */

    _buildRpmBar() {
        const c = this.K.L, R = this.K.ring, F = this.K.fuel, g = this.v.gauges.rpm, cr = this.cr;
        this.refs.leftShadow = this._shadow(c);
        const D = 2 * c.r + 2 * RING.w + 4, ox = c.cx - D / 2, oy = c.cy - D / 2, m = D / 2;
        const Canvas = this.art.Canvas, cv = new Canvas(D, D), bg = this.K.bg.concat(255), edge = this.K.edge.concat(255);
        cv.clear([0, 0, 0, 0]);
        cv.circle(m, m, c.r + RING.w, this.ringCol.map((x) => Math.round(x * 255)).concat(255));
        cv.circle(m, m, c.r, bg);
        // the numbers 0..5 (red from the red line)
        const n = Math.floor(g.max / 1000), nh = 28;
        for (let k = 0; k <= n; k++) {
            if (R.ends === false && (k === 0 || k === n)) continue;   // 0.29.0 (one.js): the texts under the tank are there
            const f = k * 1000 / g.max, a = (R.a0 + (R.a1 - R.a0) * f) * Math.PI / 180;
            const px = this.art.label(String(k), 40, nh, hex(k * 1000 >= g.red ? R.numRed : R.num));
            cv.blit({ w: 40, h: nh, d: px }, m + Math.sin(a) * R.numR - 20, m - Math.cos(a) * R.numR - nh / 2);
        }
        // 0.25.0: the rpm as a continuous arc (Figma 237:2 "A", chosen 26.12.2026): `n` segments on R.r +- R.w / 2,
        // dark (the red zone dark red), lit up to the rpm: blue -> light blue, red past the red line
        const red = g.red / g.max, segs = [];
        for (let i = 0; i < R.n; i++) {
            const f0 = i / R.n, f1 = (i + 1) / R.n, a0 = R.a0 + (R.a1 - R.a0) * f0, a1 = R.a0 + (R.a1 - R.a0) * f1;
            const d = { a0: a0, a1: a1, f: f0, hot: f0 >= red - 1e-9, col: '', box: segBox(m, m, R.r - R.w / 2 - 1, R.r + R.w / 2 + 1, a0, a1, D) };
            segs.push(d);
        }
        this.ring = { cv: cv, segs: segs, red: red, D: D, bg: bg, m: m };
        segs.forEach((d) => this._seg(d, d.hot ? R.offRed : R.off));
        const ref = cr.image({ target: 'panel', klass: 'content', z: 2, x: ox, y: oy, w: D, h: D, iw: D, ih: D, fps: 8 });
        cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        this.refs.ring = ref;
    }

    /** Draws a segment of the arc in `col` (its own colour kept for redraws). */
    _seg(d, col) {
        const R = this.K.ring, ring = this.ring, m = ring.m;
        d.col = col.map((v) => Math.round(v * 100)).join();
        d.c = col;
        // a hair wider than its share, so the segments meet without a seam
        ring.cv.arc(m, m, R.r - R.w / 2, R.r + R.w / 2, d.a0 - 0.15, d.a1 + 0.15, c255(col));
    }

    _rpmBar(w) {
        const R = this.K.ring, ring = this.ring;
        if (!ring) return;
        const lit = w.known ? Math.round(w.frac * R.n) : 0, mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
        const want = ring.segs.map((d, i) => (i < lit ? (d.hot ? R.onRed : mix(R.on0, R.on1, Math.min(1, d.f / ring.red))) : d.hot ? R.offRed : R.off));
        const changed = [];
        ring.segs.forEach((d, i) => { if (d.col !== want[i].map((v) => Math.round(v * 100)).join()) changed.push(i); });
        if (!changed.length) return;
        // each changed segment's box cleared to the disc, then it and its neighbours drawn again (they reach into it)
        const cv = ring.cv, rects = changed.map((i) => ring.segs[i].box);
        rects.forEach((r) => cv.fillRect(r.x, r.y, r.w, r.h, ring.bg));
        const redo = {};
        changed.forEach((i) => { [i - 1, i, i + 1].forEach((j) => { if (j >= 0 && j < R.n) redo[j] = true; }); });
        Object.keys(redo).forEach((j) => { const d = ring.segs[j]; this._seg(d, changed.indexOf(Number(j)) >= 0 ? want[j] : d.c); });
        let n = 0;
        rects.forEach((r) => { n += r.w * r.h * 4; });
        const out = Buffer.alloc(n);
        let off = 0;
        rects.forEach((r) => {
            for (let y = 0; y < r.h; y++, off += r.w * 4) {
                const s = ((r.y + y) * cv.w + r.x) * 4;
                Buffer.from(cv.d.buffer, cv.d.byteOffset + s, r.w * 4).copy(out, off);
            }
        });
        this.cr.pixels(this.refs.ring, rects, out);
    }

    /* ---------- left circle: the tank and the range ---------- */

    _buildBottom() {
        const fr = this._fonts();
        if (!fr) return;
        const c = this.K.L, F = this.K.fuel;
        // 0.25.0: the range above, the tank's line under it (no pump)
        const bar = this._bar(Math.round(c.cx - F.bar.w / 2), F.barY, F.bar.w, F.bar.h, 3, F.color);
        const txt = this._textLayer(3, 16);
        this.refs.fuel = { bar: bar, txt: txt };
        this.bot = { range: null, rpm: null, cons: null, tank: null, soc: null };
        this.fuelShown = { txt: null, tank: '' };
    }

    _bottom(o) {
        const r = this.refs.fuel, b = this.bot;
        if (!r) return;
        Object.keys(o).forEach((k) => { b[k] = o[k]; });
        const u = this.u, d = U.dist(b.range, u), sh = this.fuelShown, c = this.K.L, F = this.K.fuel;
        const txt = d == null ? '' : Math.round(d) + ' ' + u.dist, warn = txt ? L.rangeWarn(b.range) : -1;
        const key = txt + '|' + warn;
        if (key !== sh.txt) {
            sh.txt = key;
            if (txt) {
                const col = [F.color, [1, 0.80, 0.10, 1], [0.93, 0.18, 0.15, 1]][Math.max(0, warn)];
                this._place(r.txt, { text: txt, cx: c.cx, y: F.y, w: 200, em: F.em, color: col });
            } else this._show(r.txt, false);
        }
        const tk = b.tank == null ? '' : String(Math.round(b.tank));
        if (tk !== sh.tank) {
            if (tk) this.cr.uniform(r.bar, 'u_val', [Math.max(0, Math.min(1, b.tank / 100)), 1, 0, 0]);
            this._show(r.bar, !!tk);
            sh.tank = tk;
        }
    }

    /* ---------- the outside temperature and the clock: in the on-board computer view ---------- */

    /** 0.25.0: the oil temperature as a line above the speed ("deasupra la 87, linia cu temperatura uleiului"). */
    _buildTemps() {
        const c = this.K.L, O = this.K.oil;
        this.refs.temps = null;
        this.refs.oilLine = this._bar(Math.round(c.cx - O.w / 2), O.y, O.w, O.h, 3, O.normal);
        this.oilShown = '';
    }

    setTemps(ext, oil) {
        this.ext = ext == null ? null : ext;
        this._clock();
        const ref = this.refs.oilLine;
        if (!ref) return;
        const b = L.oilBar(oil, this.K.oil), k = b.known ? Math.round(b.frac * 200) + ':' + b.color.join(',') : '';
        if (k === this.oilShown) return;
        if ((k !== '') !== (this.oilShown !== '')) this.cr.set(ref, { visible: k !== '' });
        if (k) { this.cr.uniform(ref, 'u_val', [b.frac, 1, 0, 0]); this.cr.uniform(ref, 'u_color', b.color); }
        this.oilShown = k;
    }

    _buildClock() { this.refs.clock = null; }

    _clock() {
        if (!this.slots) return;
        const t = U.temp(this.ext, this.u), tt = L.fmtTemp(t, '°');
        const s = T.clockRO(this.now(), this.timeFormat) + (tt ? DOT + tt : '');
        if (s === this.clockText) return;
        this.clockText = s;
        if (this.view === 'comp') this._right();
    }

    /** The drive so far: { km, min } (main.js, from trip.js) or null. */
    setDrive(d) {
        const k = d ? Math.round(d.km * 10) + '|' + Math.round(d.min) : '';
        this.drive = d || null;
        if (k === this.driveKey) return;
        this.driveKey = k;
        if (this.view === 'comp') this._right();
    }

    /* ---------- right circle ---------- */

    _buildBc() {
        const fr = this._fonts();
        const cr = this.cr, c = this.K.R, cx = c.cx, cy = c.cy, f = (a) => [a[0] / 255, a[1] / 255, a[2] / 255, 1];
        this.refs.rightShadow = this._shadow(c);
        const rw = RING.w;
        this._disc(cx - c.r - rw, cy - c.r - rw, 2 * (c.r + rw), 2 * (c.r + rw), 'content', 2, this.ringCol.concat(1));
        this._disc(cx - c.r, cy - c.r, 2 * c.r, 2 * c.r, 'content', 3, f(this.K.bg));
        // the cover (or the placeholder), the circle's background while music plays: one image
        const D = this.K.cover;
        this.refs.cover = cr.image({ target: 'panel', klass: 'content', z: 4, x: cx - c.r, y: cy - c.r, w: 2 * c.r, h: 2 * c.r,
            iw: D, ih: D, fps: 1, sampling: 'bilinear', visible: false });
        this.coverIn = '';
        this.bcState = { mode: 0, tyreTemps: [], tyres: [null, null, null, null], target: [null, null, null, null], cons: null, range: null, inst: null, speed: null, shown: {}, ty: '' };
        if (!fr) return;
        const W = [1, 1, 1, 1];
        const k = c.r / 250, A = Math.round(76 * k), nav = {};
        nav.arrow = cr.effect({ target: 'panel', klass: 'overlay', z: 3, x: cx - A / 2, y: cy - 140, w: A, h: A, fs: S.ARROW_FS, visible: false });
        cr.uniform(nav.arrow, 'u_size', [A, A]);
        cr.uniform(nav.arrow, 'u_color', W);
        const dh = this.fonts.big.px(Math.round(56 * k));
        nav.dist = cr.text({ target: 'panel', klass: 'overlay', z: 3, x: cx - 180, y: 0, w: 360, h: dh, font: fr.big, size: dh,
            color: W, align: 'center', max: 16, text: '', visible: false });
        nav.distH = dh;
        nav.arrowH = A;
        nav.sep = this._bar(cx - 100, 0, 200, 2, 3, [0.35, 0.38, 0.44, 1]);
        this.refs.nav = nav;
        // the consumption in the digits of the speed
        const cw = Math.round(320 * k), ch = Math.round(104 * k);
        const co = cr.effect({ target: 'panel', klass: 'overlay', z: 3, x: cx - cw / 2, y: cy - Math.round((112 - 21) * k), w: cw, h: ch, fs: S.DIGITS_FS, visible: false });
        cr.bind(co, 'u_font', this.refs.font);
        cr.uniform(co, 'u_size', [cw, ch]);
        cr.uniform(co, 'u_color', W);
        this.refs.cons = co;
        // the car in the pressure view
        const ow = Math.round(64 * k / 2) * 2, oh = Math.round(130 * k / 2) * 2;
        const car = cr.image({ target: 'panel', klass: 'overlay', z: 3, x: cx - ow / 2, y: cy - Math.round((90 - 28) * k), w: ow, h: oh, iw: ow, ih: oh, fps: 1, visible: false });
        cr.pixels(car, null, this.art.carOutline(ow, oh));
        this.refs.carOutline = car;
        // the texts: a pool the views share
        this.slots = [];
        for (let i = 0; i < SLOTS; i++) this.slots.push(this._textLayer(3, 48));
        // the volume: a pill under the right circle, 5 s after a change
        const V = this.v.media.vol, vc = new this.art.Canvas(V.w, V.h);
        vc.clear([0, 0, 0, 0]);
        vc.roundRect(0, 0, V.w, V.h, V.h / 2, V.color);
        vc.fillRect(22, V.h / 2 - 5, 7, 10, '#ffffff');
        vc.convex([[28, V.h / 2 - 5], [38, V.h / 2 - 13], [38, V.h / 2 + 13], [28, V.h / 2 + 5]], '#ffffff');
        vc.arc(40, V.h / 2, 7, 9.5, -50, 50, '#ffffff');
        const vol = cr.image({ target: 'panel', klass: 'overlay', z: 3, x: V.x, y: V.y, w: V.w, h: V.h, iw: V.w, ih: V.h, fps: 1, visible: false });
        cr.pixels(vol, null, Buffer.from(vc.d.buffer, vc.d.byteOffset, vc.d.length));
        const vh = this.fonts.small.px(V.em);
        const vt = cr.text({ target: 'panel', klass: 'overlay', z: 4, x: V.x + V.textX, y: V.y + V.textY, w: V.w - V.textX - 12, h: vh,
            font: fr.small, size: vh, color: W, align: 'left', max: 16, text: '', visible: false });
        this.refs.vol = { pill: vol, text: vt };
        this.volOn = false;
        this._clock();
    }

    _applyBc() {
        const b = this.bcState;
        if (!b) return;
        // the side camera window sits between the circles: the right circle keeps its step
        const m = this.bcWant;
        b.mode = m === 1 || m === 2 || m === 3 ? m : 0;
        this._right();
    }

    _bcTexts() {
        const b = this.bcState;
        if (!b) return;
        const st = L.tyreStates(b.tyres, b.target);
        b.state = st.some((k) => k === 3) ? 2 : st.some((k) => k === 2) ? 1 : st.every((k) => k === 1) ? 0 : -1;
        const cu = U.cons(b.cons, this.u);
        this.consKnown = cu != null;
        if (cu != null && this.refs.cons) this._text(this.refs.cons, this.u.cons !== 'l' ? String(Math.round(Math.min(cu, 999))) : L.fmtCons(cu, null), 0.5);
        if (this.view === 'press' || this.view === 'comp') this._right();
    }

    /* ---------- the turn: in the right circle at step 0, else Theme's small card at the top ---------- */

    setEtaOff(off) { this.etaOff2 = !!off; this._turnAgain(); }

    setTurn(m, dest) {
        if (!this.refs.nav) return Theme.prototype.setTurn.call(this, m, dest);
        this.lastTurn = [m, dest];
        const off = this.carSt || (this.cardOff && this.etaOff2);
        const full = off ? null : T.cardView(m, dest, this.now(), null, null, this.timeFormat);
        this.navCard = full;
        this.navDest = !!full && !this.etaOff2;
        if (full) {
            const a = full.arrow, ak = [a.mode, a.angle, a.side].join(',');
            if (this.st.arrow !== ak) { this.st.arrow = ak; this.cr.uniform(this.refs.nav.arrow, 'u_arrow', [a.mode, a.angle, a.side, 0]); }
            this._setText(this.refs.nav.dist, full.dist || '');
        }
        this._right();
        return full;
    }

    /* ---------- the music ---------- */

    _buildMedia() { return null; }

    setMedia(m) {
        const s = this.mus, show = !!(m && m.show);
        s.show = show;
        if (show) {
            const radio = !!m.radio, song = m.song || m.title || '', artist = radio ? '' : (m.artist || '');
            if (song !== s.song || artist !== s.artist || m.title !== s.title || radio !== s.radio) {
                s.song = song; s.artist = artist; s.title = m.title; s.radio = radio; s.titleAt = this.now();
            }
            s.label = radio && m.freq ? m.freq + ' ' + m.unit : '';
        }
        this._right();
    }

    setProgress(p) {
        const s = this.mus, t = p ? M.fmtTime(p.elapsed) + ' / ' + M.fmtTime(p.total) : '';
        if (t === s.time) return;
        s.time = t;
        if (this.view === 'music') this._right();
    }

    setCover(img, logo) {
        const src = img || logo, s = this.mus;
        s.hasCover = false;
        if (src && this.refs.cover) {
            try {
                this.cr.pixels(this.refs.cover, null, circlePixels(src, this.K.cover, COVER_DIM, COVER_BLUR));
                this.coverIn = 'img'; s.hasCover = true;
            } catch (e) { this.log.warn('cover: ' + e); }
        } else if (this.coverIn === 'img') this.coverIn = '';
        this._right();
    }

    _mediaVis() { this._right(); }

    setVolume(n) {
        const r = this.refs.vol;
        if (!r || n === null || n === undefined) return;
        this._setText(r.text, this.tr('Volume ') + n);
        this.volUntil = this.now() + this.v.media.vol.ms;
        if (!this.volOn) { this.volOn = true; this._show(r.pill, true); this._show(r.text, true); }
    }

    _volTick() {
        const r = this.refs.vol;
        if (!r || !this.volOn || this.now() < this.volUntil) return;
        this.volOn = false;
        this._show(r.pill, false); this._show(r.text, false);
    }

    /* ---------- what the right circle shows ---------- */

    _right() {
        const b = this.bcState;
        if (!b || !this.slots) return;
        const s = this.mus, music = s.show, card = this.navCard, nav = !!card;
        let v;
        if (b.mode === 1) v = 'press';
        else if (b.mode === 2) v = 'comp';
        else if (b.mode === 3) v = music ? 'music' : 'comp';
        else v = nav ? 'nav' : music ? 'music' : 'comp';
        this.view = v;
        const cx = this.K.R.cx, cy = this.K.R.cy, W = [1, 1, 1, 1], grey = [0.54, 0.58, 0.65, 1], soft = [0.79, 0.82, 0.86, 1];
        // the background: the cover (or the placeholder, after a few seconds without one; radio at once)
        const bgOn = music && (v === 'nav' || v === 'music');
        const ph = bgOn && !s.hasCover && (s.radio || this.now() - s.titleAt >= L.B8.media.placeholder.wait);
        if (ph && this.coverIn !== 'ph') {
            const G = Object.assign({}, L.B8.media.placeholder, { w: 64, h: 64, kx: 0.6, ky: 0.6 });
            this.cr.pixels(this.refs.cover, null, circlePixels(M.gradientImg(G), this.K.cover, COVER_DIM));
            this.coverIn = 'ph';
        }
        this._show(this.refs.cover, (bgOn && s.hasCover && this.coverIn === 'img') || ph);
        // the texts of the view: { text, cx, y, w, em, color }; rows of a stack get y below
        const tx = [], n = this.refs.nav;
        let arrowY = null, distY = null, sepY = null;
        const stack = (rows) => {   // [{ h, gap, t (a text) | key }] centred on cy
            const H = rows.reduce((a, r, i) => a + r.h + (i ? r.gap || 0 : 0), 0);
            let y = cy - H / 2;
            rows.forEach((r, i) => {
                if (i) y += r.gap || 0;
                if (r.t) { r.t.y = y; tx.push(r.t); } else if (r.key === 'arrow') arrowY = y; else if (r.key === 'dist') distY = y; else sepY = y;
                y += r.h;
            });
        };
        // 0.24.2: sizes from the 250 px circle of the Figma, scaled to the circle (q)
        // 0.24.7: the texts 1.3x bigger than the Figma's scaled down (in the car "scrisul este mic mic mic", 26.12.2026)
        const k = this.K.R.r / 250, q = (x) => Math.round(x * k), qe = (x) => Math.round(x * k * TEXT_K);
        const row = (text, w, em, color, gap) => ({ h: this.fonts.small.px(qe(em)), gap: q(gap || 0), t: { text: text, cx: cx, w: Math.min(q(w * 1.12), q(430)), em: qe(em), color: color } });
        if (v === 'nav') {
            const rows = [{ key: 'arrow', h: n.arrowH }];
            const song = music && !!(s.song || s.title), sub = s.artist || s.label, big = !song;
            if (card.dist) rows.push({ key: 'dist', h: n.distH, gap: q(big ? 6 : 2) });
            const roads = this._wrap(card.road, q(330), qe(26)).filter(Boolean);
            (song ? [this._fit(card.road, q(330), qe(26))] : roads).filter(Boolean).forEach((l) => rows.push(row(l, 340, 26, soft, 0)));
            const trip = [card.km, card.left, card.eta].filter(Boolean).join(DOT);
            if (this.navDest && trip) rows.push(row(trip, 400, 24, W, big ? 14 : 8));
            if (song) {
                rows.push({ key: 'sep', h: 2, gap: q(14) });
                rows.push(row(this._fit(s.song || s.title, q(358), qe(24)), 320, 24, W, 12));
                if (sub) rows.push(row(this._fit(sub, q(336), qe(20)), 300, 20, [0.72, 0.74, 0.78, 1], 0));
            }
            stack(rows);
        } else if (v === 'music') {
            const sub = s.artist || s.label, rows = [];
            this._wrap(s.artist ? s.song : (s.title || s.song), q(430), qe(34)).filter(Boolean).forEach((l, i) => rows.push(row(l, 390, 34, W, i ? -4 : 0)));
            if (sub) rows.push(row(this._fit(sub, q(400), qe(26)), 360, 26, [0.85, 0.86, 0.88, 1], 8));
            if (!s.radio && s.time) rows.push(row(s.time, 240, 22, [0.75, 0.77, 0.80, 1], 12));
            stack(rows);
        } else if (v === 'press') {
            const u = this.u;
            tx.push({ text: this.tr('PRESSURE'), cx: cx, y: cy - q(196 - 28), w: q(300), em: qe(22), color: grey });
            [[-112, -132], [112, -132], [-112, 14], [112, 14]].forEach((p, i) => {
                tx.push({ text: U.pressText(b.tyres[i], u), cx: cx + q(p[0]), y: cy + q(p[1] + 28), w: q(130), em: qe(34), color: W });
                const t = this.tyreTemperature ? b.tyreTemps[i] : null;
                if (t != null) {
                    const c = this.tyreTemperature === 'F' ? (t - 32) * 5 / 9 : t;
                    tx.push({ text: Math.round(U.temp(c, u)) + ' °' + u.temp, cx: cx + q(p[0]), y: cy + q(p[1] + 48 + 28), w: q(130), em: qe(18), color: grey });
                }
            });
            if (b.state >= 0) {
                tx.push({ text: this.tr(['All tyres OK', 'Pressure differs', 'Check the tyres'][b.state]), cx: cx, y: cy + q(112 + 28), w: q(380), em: qe(22),
                    color: [[0.53, 0.84, 0.52, 1], [1, 0.78, 0, 1], [0.9, 0.25, 0.2, 1]][b.state] });
            }
        } else {
            const u = this.u, d = this.drive, km = d ? U.dist(d.km, u) : null;
            tx.push({ text: this.clockText || '', cx: cx, y: cy - q(162 - 21), w: q(380), em: qe(30), color: W });
            if (!this.consKnown) tx.push({ text: '--', cx: cx, y: cy - q(92 - 21), w: q(200), em: qe(60), color: grey });
            tx.push({ text: this.tr(u.consLabel), cx: cx, y: cy + q(4 + 21), w: q(360), em: qe(22), color: grey });
            tx.push({ text: km == null ? '--' : (km < 10 ? km.toFixed(1) : String(Math.round(km))) + ' ' + u.dist, cx: cx - q(80), y: cy + q(58 + 21), w: q(150), em: qe(32), color: W });
            tx.push({ text: this.tr('drive'), cx: cx - q(80), y: cy + q(102 + 21), w: q(150), em: qe(18), color: grey });
            tx.push({ text: d ? hm(d.min) : '--', cx: cx + q(80), y: cy + q(58 + 21), w: q(150), em: qe(32), color: W });
            tx.push({ text: this.tr('time'), cx: cx + q(80), y: cy + q(102 + 21), w: q(150), em: qe(18), color: grey });
        }
        // 0.24.8: an inner padding ("in dreapta, vreau un padding interior", 26.12.2026): a centred text no wider than
        // the circle's chord at its row less PAD on each side (cut with "..." when it is longer)
        const pad = (t) => {
            if (t.cx !== cx || !t.text) return t;
            const h = this.fonts.small.px(t.em), dy = Math.max(Math.abs(t.y - cy), Math.abs(t.y + h - cy));
            const w = Math.floor(2 * (Math.sqrt(Math.max(0, this.K.R.r * this.K.R.r - dy * dy)) - q(PAD)));
            if (w >= t.w) return t;
            return Object.assign({}, t, { w: Math.max(w, 40), text: this._fit(t.text, Math.max(w, 40), t.em) });
        };
        this.slots.forEach((ref, i) => { if (i < tx.length && tx[i].text) this._place(ref, pad(tx[i])); else this._show(ref, false); });
        // the layers of their own
        this._show(n.arrow, arrowY !== null);
        if (arrowY !== null) this._ypos(n.arrow, arrowY);
        this._show(n.dist, distY !== null);
        if (distY !== null) this._ypos(n.dist, distY);
        this._show(n.sep, sepY !== null);
        if (sepY !== null) this._ypos(n.sep, sepY);
        this._show(this.refs.cons, v === 'comp' && this.consKnown);
        this._show(this.refs.carOutline, v === 'press');
        // Theme's small turn card at the top when the circle shows something else
        const top = v !== 'nav' && !!card && !this.cardOff;
        const keep = this.lastTurn;
        Theme.prototype.setTurn.call(this, top ? keep[0] : null, keep ? keep[1] : null);
        this.lastTurn = keep;
    }

    _ypos(ref, y) {
        y = Math.round(y);
        const k = 'y' + ref;
        if (this.st[k] === y) return;
        this.st[k] = y;
        this.cr.set(ref, { y: y });
    }
}

module.exports = { CirclesTheme, circlePixels };
