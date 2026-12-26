'use strict';
/**
 * circles.js (0.24.0) - the second layout, "Two circles" (setting "Layout"; Figma "Doua cercuri", 26.12.2026): the map
 * over the whole panel and two circles over it.
 *
 *   left : the speed, the rpm as a ring of dots, the tank and the range at the bottom of the ring (always);
 *   right: what the BC button picks. Step 0 = automatic: with a route the next turn (arrow, distance, street) and the
 *          destination (km, time left, arrival), with the song's title and artist under it when music plays; without a
 *          route the music, else the on-board computer. Step 1 = tyre pressure, 2 = the on-board computer, 3 = the
 *          music (else the computer). While music plays, its cover is the circle's background in the turn and music views.
 *
 * Built on theme.js (Theme): the background, the map host, the free BMW zone, the warnings, the car picture, the side
 * camera window, the fades and the turn card (shown small at the top when the right circle shows something else) are
 * Theme's; this file draws the circles. No new shader (theme.js 0.8.1, x5-termene's journal 08.12.2026): the circles
 * and the ring's dots are BAR_FS discs, the soft shadows SHADE_FS, the numbers DIGITS_FS, the rest text layers and
 * small images. The cover is one 250 x 250 image scaled to the circle by the cluster (pixel memory: theme.js 0.22.16).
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

/** "0:42" from minutes. */
function hm(min) { const m = Math.max(0, Math.round(min)); return Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60); }

/** The cover as the circle's background: scaled and cropped to d x d, darkened (the texts read first), round, RGBA. */
function circlePixels(img, d, dim) {
    const px = J.scaleCrop(img, d, d), r = d / 2;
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

class CirclesTheme extends Theme {
    constructor(cr, opts) {
        super(cr, opts);
        this.v = U.labels(L.CIRCLES, this.u);
        this.C = L.turnCard(this.v);
        this.K = this.v.circles;
        // the arrival row of Theme's card stays off: the destination is in the right circle (setEtaOff is the circle's)
        this.etaOff = true;
        this.etaOff2 = false;
        this.navCard = null;
        this.drive = null;
        this.ext = null;
        this.mus = { show: false, radio: false, title: '', song: '', artist: '', time: '', label: '', hasCover: false, titleAt: 0 };
        this.stack = {};
        this.view = '';
    }

    build() {
        super.build();
        // no vignette on the left edge (the map reaches x 0, as B7's u_opt.y)
        this.cr.uniform(this.refs.bg, 'u_opt', [0, 1, 0, 0]);
        this._right();
        return this;
    }

    /* ---------- helpers ---------- */

    /** A BAR_FS disc / bar (visible), in `klass`. */
    _disc(x, y, w, h, klass, z, color, val) {
        const ref = this.cr.effect({ target: 'panel', klass: klass, z: z, x: Math.round(x), y: Math.round(y), w: w, h: h, fs: S.BAR_FS });
        this.cr.uniform(ref, 'u_size', [w, h]);
        this.cr.uniform(ref, 'u_val', val || [1, 1, 0, 0]);
        this.cr.uniform(ref, 'u_color', color);
        return ref;
    }

    /** A circle's background: a soft shadow, a 1.5 px dark grey edge, the dark disc (all under the overlay layers). */
    _circle(c) {
        const cr = this.cr, K = this.K, r = c.r, f = (a) => [a[0] / 255, a[1] / 255, a[2] / 255, 1];
        const P = 70, sh = cr.effect({ target: 'panel', klass: 'content', z: 1, x: c.cx - r - P, y: c.cy - r - P + 10, w: 2 * (r + P), h: 2 * (r + P), fs: S.SHADE_FS });
        cr.uniform(sh, 'u_size', [2 * (r + P), 2 * (r + P)]);
        cr.uniform(sh, 'u_alpha', [0.95]);
        const edge = this._disc(c.cx - r - 2, c.cy - r - 2, 2 * r + 4, 2 * r + 4, 'content', 2, f(K.edge));
        const disc = this._disc(c.cx - r, c.cy - r, 2 * r, 2 * r, 'content', 3, f(K.bg));
        return { sh: sh, edge: edge, disc: disc };
    }

    /** A text layer, centred on cx (or `align` in [x, x + w]), hidden; returns { ref, h }. */
    _txt(cx, y, w, em, color, font, z, max, text, align) {
        const fr = this.fontRefs, f = this.fonts[font || 'small'], h = f.px(em);
        const ref = this.cr.text({ target: 'panel', klass: 'overlay', z: z || 3, x: Math.round(align ? cx : cx - w / 2), y: Math.round(y), w: w, h: h,
            font: fr[font || 'small'], size: h, color: color, align: align || 'center', max: max || 48, text: text || '', visible: false });
        return { ref: ref, h: h, em: em, w: w, font: font || 'small' };
    }

    _set(ref, text) {
        const s = this.stack;
        if (s['t' + ref] === text) return;
        s['t' + ref] = text;
        this.cr.setText(ref, text);
    }

    _show(ref, on) {
        if (!ref) return;
        const s = this.stack;
        if (s['v' + ref] === !!on) return;
        s['v' + ref] = !!on;
        this.cr.set(ref, { visible: !!on });
    }

    _y(ref, y) {
        const s = this.stack;
        y = Math.round(y);
        if (s['y' + ref] === y) return;
        s['y' + ref] = y;
        this.cr.set(ref, { y: y });
    }

    /** Rows [{ ref, h, gap }] stacked and centred on cy (only the rows given are shown by the caller). */
    _stackAt(cy, rows) {
        const H = rows.reduce((a, r, i) => a + r.h + (i ? r.gap || 0 : 0), 0);
        let y = cy - H / 2;
        rows.forEach((r, i) => { if (i) y += r.gap || 0; this._y(r.ref, y); y += r.h; });
    }

    /* ---------- left circle: the rpm ring (Theme calls _buildRpmBar / _rpmBar) ---------- */

    _buildRpmBar() {
        const c = this.K.L, R = this.K.ring, g = this.v.gauges.rpm;
        this.refs.left = this._circle(c);
        const red = g.red / g.max;
        this.ring = { dots: [], cols: [], red: red };
        for (let i = 0; i < R.n; i++) {
            const f = i / (R.n - 1), a = (R.a0 + (R.a1 - R.a0) * f) * Math.PI / 180;
            const x = c.cx + Math.sin(a) * R.r - R.dot / 2, y = c.cy - Math.cos(a) * R.r - R.dot / 2;
            const col = f >= red - 1e-9 ? R.offRed : R.off;
            this.ring.dots.push(this._disc(x, y, R.dot, R.dot, 'overlay', 1, col));
            this.ring.cols.push(col.join());
        }
        const fr = this._fonts();
        if (!fr) return;
        const n = Math.floor(g.max / 1000);
        for (let k = 0; k <= n; k++) {
            const f = k * 1000 / g.max, a = (R.a0 + (R.a1 - R.a0) * f) * Math.PI / 180;
            const t = this._txt(c.cx + Math.sin(a) * R.numR, 0, 40, R.numEm, k * 1000 >= g.red ? R.numRed : R.num, 'small', 2, 2, String(k));
            this.cr.set(t.ref, { y: Math.round(c.cy - Math.cos(a) * R.numR - t.h / 2), visible: true });
        }
    }

    _rpmBar(w) {
        const R = this.K.ring, ring = this.ring;
        if (!ring) return;
        const lit = w.known ? Math.round(w.frac * R.n) : 0, mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
        ring.dots.forEach((ref, i) => {
            const f = i / (R.n - 1), hot = f >= ring.red - 1e-9;
            const col = i < lit ? (hot ? R.onRed : mix(R.on0, R.on1, Math.min(1, f / ring.red))) : hot ? R.offRed : R.off;
            const k = col.map((x) => Math.round(x * 100)).join();
            if (ring.cols[i] === k) return;
            ring.cols[i] = k;
            this.cr.uniform(ref, 'u_color', col);
        });
    }

    /* ---------- left circle: the tank and the range (Theme's bottom row) ---------- */

    _buildBottom() {
        const fr = this._fonts();
        if (!fr) return;
        const c = this.K.L, F = this.K.fuel, cr = this.cr;
        const x0 = c.cx - (16 + 8 + F.bar.w) / 2;
        const pump = cr.image({ target: 'panel', klass: 'overlay', z: 3, x: Math.round(x0), y: F.y, w: 16, h: 18, iw: 16, ih: 18, fps: 1, visible: false });
        const Canvas = this.art.Canvas || require('./art').Canvas, cv = new Canvas(16, 18), g = '#8a95a6';
        cv.clear([0, 0, 0, 0]);
        cv.strokeRoundRect(1.5, 1.5, 9, 15, 1.5, 1.8, g);
        cv.fillRect(4, 4, 4, 4, g);
        cv.line(10.5, 6, 13, 6, 1.7, g); cv.line(13, 6, 14, 7, 1.7, g); cv.line(14, 7, 14, 14, 1.7, g);
        cv.line(14, 14, 12.5, 15.5, 1.7, g); cv.line(12.5, 15.5, 11.5, 14, 1.7, g);
        cr.pixels(pump, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        const bar = this._bar(Math.round(x0 + 24), F.y + 6, F.bar.w, F.bar.h, 3, F.color);
        const yr = F.y + 22, col = [F.color, [1, 0.80, 0.10, 1], [0.93, 0.18, 0.15, 1]];
        this.refs.fuel = { pump: pump, bar: bar, txt: col.map((k) => this._txt(c.cx, yr, 200, F.em, k, 'small', 3, 16).ref) };
        this.bot = { range: null, rpm: null, cons: null, tank: null, soc: null };
        this.fuelShown = { txt: '', warn: -1, tank: '' };
    }

    _bottom(o) {
        const r = this.refs.fuel, b = this.bot;
        if (!r) return;
        Object.keys(o).forEach((k) => { b[k] = o[k]; });
        const u = this.u, d = U.dist(b.range, u), sh = this.fuelShown;
        const txt = d == null ? '' : Math.round(d) + ' ' + u.dist, warn = txt ? L.rangeWarn(b.range) : -1;
        if (txt !== sh.txt || warn !== sh.warn) {
            r.txt.forEach((ref, i) => { if (i === warn) this._set(ref, txt); this._show(ref, i === warn); });
            sh.txt = txt; sh.warn = warn;
        }
        const tk = b.tank == null ? '' : String(Math.round(b.tank));
        if (tk !== sh.tank) {
            if (tk) this.cr.uniform(r.bar, 'u_val', [Math.max(0, Math.min(1, b.tank / 100)), 1, 0, 0]);
            this._show(r.bar, !!tk);
            sh.tank = tk;
        }
        this._show(r.pump, !!tk || !!txt);
    }

    /* ---------- the outside temperature and the clock: in the on-board computer view ---------- */

    _buildTemps() { this.refs.temps = null; }

    setTemps(ext) {
        this.ext = ext == null ? null : ext;
        this._clock();
    }

    _buildClock() { this.refs.clock = null; }

    _clock() {
        const r = this.refs.comp;
        if (!r) return;
        const t = U.temp(this.ext, this.u), tt = L.fmtTemp(t, '°');
        this._set(r.clock.ref, T.clockRO(this.now(), this.timeFormat) + (tt ? DOT + tt : ''));
    }

    /** The drive so far: { km, min } (main.js, from trip.js) or null. */
    setDrive(d) {
        this.drive = d || null;
        this._compTexts();
    }

    /* ---------- right circle ---------- */

    _buildBc() {
        const fr = this._fonts();
        const cr = this.cr, c = this.K.R, cx = c.cx, cy = c.cy;
        this.refs.right = this._circle(c);
        // the cover (and the placeholder), the circle's background while music plays
        const D = this.K.cover, img = () => cr.image({ target: 'panel', klass: 'content', z: 4, x: cx - c.r, y: cy - c.r, w: 2 * c.r, h: 2 * c.r,
            iw: D, ih: D, fps: 1, sampling: 'bilinear', visible: false });
        this.refs.cover = img();
        this.refs.phCover = null;   // made the first time it is needed
        this.bcState = { mode: 0, tyreTemps: [], tyres: [null, null, null, null], target: [null, null, null, null], cons: null, range: null, inst: null, speed: null, shown: {}, ty: '' };
        if (!fr) return;
        const W = [1, 1, 1, 1], grey = [0.54, 0.58, 0.65, 1], soft = [0.79, 0.82, 0.86, 1];
        // the turn and the destination (+ the song)
        const A = 76, nav = {};
        nav.arrow = cr.effect({ target: 'panel', klass: 'overlay', z: 3, x: cx - A / 2, y: cy - 140, w: A, h: A, fs: S.ARROW_FS, visible: false });
        cr.uniform(nav.arrow, 'u_size', [A, A]);
        cr.uniform(nav.arrow, 'u_color', W);
        nav.dist = this._txt(cx, 0, 360, 56, W, 'big', 3, 16);
        nav.road = [0, 1].map(() => this._txt(cx, 0, 340, 26, soft, 'small', 3, 48));
        nav.trip = this._txt(cx, 0, 400, 24, W, 'small', 3, 48);
        nav.sep = this._bar(cx - 100, 0, 200, 2, 3, [0.35, 0.38, 0.44, 1]);
        nav.song = this._txt(cx, 0, 320, 24, W, 'small', 3, 48);
        nav.artist = this._txt(cx, 0, 300, 20, [0.72, 0.74, 0.78, 1], 'small', 3, 48);
        this.refs.nav = nav;
        // the music
        const mu = {};
        mu.title = [0, 1].map(() => this._txt(cx, 0, 390, 40, W, 'small', 3, 48));
        mu.artist = this._txt(cx, 0, 360, 26, [0.85, 0.86, 0.88, 1], 'small', 3, 48);
        mu.time = this._txt(cx, 0, 240, 22, [0.75, 0.77, 0.80, 1], 'small', 3, 24);
        this.refs.mus = mu;
        // the tyre pressure
        const pr = { val: [], temp: [] };
        pr.title = this._txt(cx, cy - 196, 300, 22, grey, 'small', 3, 24, this.tr('PRESSURE'));
        pr.car = cr.image({ target: 'panel', klass: 'overlay', z: 3, x: cx - 32, y: cy - 90, w: 64, h: 130, iw: 64, ih: 130, fps: 1, visible: false });
        cr.pixels(pr.car, null, this.art.carOutline ? this.art.carOutline(64, 130) : Buffer.alloc(64 * 130 * 4));
        [[-112, -132], [112, -132], [-112, 14], [112, 14]].forEach((p) => {
            pr.val.push(this._txt(cx + p[0], cy + p[1], 130, 34, W, 'small', 3, 12));
            pr.temp.push(this._txt(cx + p[0], cy + p[1] + 48, 130, 18, grey, 'small', 3, 12));
        });
        pr.state = [[0.53, 0.84, 0.52, 1], [1, 0.78, 0, 1], [0.9, 0.25, 0.2, 1]].map((k, i) =>
            this._txt(cx, cy + 112, 380, 22, k, 'small', 3, 32, this.tr(['All tyres OK', 'Pressure differs', 'Check the tyres'][i])));
        this.refs.press = pr;
        // the on-board computer
        const co = {};
        co.clock = this._txt(cx, cy - 162, 380, 30, W, 'small', 3, 24);
        co.cons = cr.effect({ target: 'panel', klass: 'overlay', z: 3, x: cx - 160, y: cy - 112, w: 320, h: 104, fs: S.DIGITS_FS, visible: false });
        cr.bind(co.cons, 'u_font', this.refs.font);
        cr.uniform(co.cons, 'u_size', [320, 104]);
        cr.uniform(co.cons, 'u_color', W);
        // no average yet: '--' as text (the digit atlas draws numbers)
        co.none = this._txt(cx, cy - 92, 200, 60, [0.54, 0.58, 0.65, 1], 'small', 3, 4, '--');
        co.label = this._txt(cx, cy + 4, 360, 22, grey, 'small', 3, 32, this.tr(this.u.consLabel));
        co.km = this._txt(cx - 80, cy + 58, 150, 32, W, 'small', 3, 12);
        co.kmL = this._txt(cx - 80, cy + 102, 150, 18, grey, 'small', 3, 16, this.tr('drive'));
        co.time = this._txt(cx + 80, cy + 58, 150, 32, W, 'small', 3, 12);
        co.timeL = this._txt(cx + 80, cy + 102, 150, 18, grey, 'small', 3, 16, this.tr('time'));
        this.refs.comp = co;
        // the volume: a pill under the right circle, 5 s after a change
        const V = this.v.media.vol, Canvas = this.art.Canvas || require('./art').Canvas, vc = new Canvas(V.w, V.h);
        vc.clear([0, 0, 0, 0]);
        vc.roundRect(0, 0, V.w, V.h, V.h / 2, V.color);
        vc.fillRect(22, V.h / 2 - 5, 7, 10, '#ffffff');
        vc.convex([[28, V.h / 2 - 5], [38, V.h / 2 - 13], [38, V.h / 2 + 13], [28, V.h / 2 + 5]], '#ffffff');
        vc.arc(40, V.h / 2, 7, 9.5, -50, 50, '#ffffff');
        const vol = cr.image({ target: 'panel', klass: 'overlay', z: 3, x: V.x, y: V.y, w: V.w, h: V.h, iw: V.w, ih: V.h, fps: 1, visible: false });
        cr.pixels(vol, null, Buffer.from(vc.d.buffer, vc.d.byteOffset, vc.d.length));
        this.refs.vol = { pill: vol, text: this._txt(V.x + V.textX, V.y + V.textY, V.w - V.textX - 12, V.em, W, 'small', 4, 16, '', 'left').ref };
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
        if (!this.refs.press) return;
        this._pressTexts();
        this._compTexts();
    }

    _pressTexts() {
        const r = this.refs.press, b = this.bcState, u = this.u;
        if (!r) return;
        b.tyres.forEach((p, i) => this._set(r.val[i].ref, U.pressText(p, u)));
        if (this.tyreTemperature) {
            b.tyreTemps.forEach((t, i) => {
                const c = t == null ? null : this.tyreTemperature === 'F' ? (t - 32) * 5 / 9 : t;
                this._set(r.temp[i].ref, c == null ? '' : Math.round(U.temp(c, u)) + ' °' + u.temp);
            });
        }
        const st = L.tyreStates(b.tyres, b.target);
        b.state = st.some((k) => k === 3) ? 2 : st.some((k) => k === 2) ? 1 : st.every((k) => k === 1) ? 0 : -1;
        if (this.view === 'press') this._right();
    }

    _compTexts() {
        const r = this.refs.comp, b = this.bcState, u = this.u;
        if (!r) return;
        const cu = U.cons(b.cons, u);
        this.consKnown = cu != null;
        if (cu != null) this._text(r.cons, u.cons !== 'l' ? String(Math.round(Math.min(cu, 999))) : L.fmtCons(cu, null), 0.5);
        if (this.view === 'comp') this._right();
        const d = this.drive, km = d ? U.dist(d.km, u) : null;
        this._set(r.km.ref, km == null ? '--' : (km < 10 ? km.toFixed(1) : String(Math.round(km))) + ' ' + u.dist);
        this._set(r.time.ref, d ? hm(d.min) : '--');
    }

    /* ---------- the turn: in the right circle at step 0, else Theme's small card at the top ---------- */

    setEtaOff(off) { this.etaOff2 = !!off; this._turnAgain(); }

    setTurn(m, dest) {
        if (!this.refs.nav) return Theme.prototype.setTurn.call(this, m, dest);
        this.lastTurn = [m, dest];
        const off = this.carSt || (this.cardOff && this.etaOff2);
        const full = off ? null : T.cardView(m, dest, this.now(), null, null, this.timeFormat);
        this.navCard = full;
        this.navDest = full && !this.etaOff2;
        this._navTexts(full);
        this._right();
        return full;
    }

    _navTexts(card) {
        const r = this.refs.nav;
        if (!card) return;
        const a = card.arrow, ak = [a.mode, a.angle, a.side].join(',');
        if (this.stack.arrow !== ak) { this.stack.arrow = ak; this.cr.uniform(r.arrow, 'u_arrow', [a.mode, a.angle, a.side, 0]); }
        this._set(r.dist.ref, card.dist);
        const f = this.fonts.small, lines = M.wrap2(card.road, r.road[0].w, (s) => f.width(s, r.road[0].em));
        r.road.forEach((t, i) => this._set(t.ref, lines[i]));
        this._set(r.trip.ref, [card.km, card.left, card.eta].filter(Boolean).join(DOT));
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
            this._musTexts();
        }
        this._right();
    }

    _musTexts() {
        const r = this.refs.mus, n = this.refs.nav, s = this.mus, f = this.fonts && this.fonts.small;
        if (!r || !f) return;
        const t0 = r.title[0], wf = (x) => f.width(x, t0.em);
        const lines = s.artist ? M.wrap2(s.song, t0.w, wf) : M.wrap2(s.title || s.song, t0.w, wf);
        r.title.forEach((t, i) => this._set(t.ref, lines[i]));
        const sub = s.artist || s.label;
        this._set(r.artist.ref, T.fit(sub, r.artist.w, (x) => f.width(x, r.artist.em)));
        this._set(n.song.ref, T.fit(s.song || s.title, n.song.w, (x) => f.width(x, n.song.em)));
        this._set(n.artist.ref, T.fit(sub, n.artist.w, (x) => f.width(x, n.artist.em)));
    }

    setProgress(p) {
        const s = this.mus;
        s.time = p ? M.fmtTime(p.elapsed) + ' / ' + M.fmtTime(p.total) : '';
        if (this.refs.mus) this._set(this.refs.mus.time.ref, s.time);
        this._right();
    }

    setCover(img, logo) {
        const src = img || logo, s = this.mus;
        if (src && this.refs.cover) {
            try { this.cr.pixels(this.refs.cover, null, circlePixels(src, this.K.cover, [0.35, 0.6])); } catch (e) { this.log.warn('cover: ' + e); }
        }
        s.hasCover = !!src;
        this._right();
    }

    _mediaVis() { this._right(); }

    setVolume(n) {
        const r = this.refs.vol;
        if (!r || n === null || n === undefined) return;
        this._set(r.text, this.tr('Volume ') + n);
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
        if (!b || !this.refs.nav) return;
        const s = this.mus, music = s.show, nav = !!this.navCard;
        let v;
        if (b.mode === 1) v = 'press';
        else if (b.mode === 2) v = 'comp';
        else if (b.mode === 3) v = music ? 'music' : 'comp';
        else v = nav ? 'nav' : music ? 'music' : 'comp';
        this.view = v;
        const cy = this.K.R.cy;
        // the background: the cover (or the placeholder, after a few seconds without one; radio at once) in the turn and
        // music views while something plays
        const bgOn = music && (v === 'nav' || v === 'music');
        const ph = bgOn && !s.hasCover && (s.radio || this.now() - s.titleAt >= L.B8.media.placeholder.wait);
        if (ph && !this.refs.phCover) {
            const c = this.K.R, D = this.K.cover;
            this.refs.phCover = this.cr.image({ target: 'panel', klass: 'content', z: 4, x: c.cx - c.r, y: c.cy - c.r, w: 2 * c.r, h: 2 * c.r,
                iw: D, ih: D, fps: 1, sampling: 'bilinear', visible: false });
            const G = Object.assign({}, L.B8.media.placeholder, { w: 64, h: 64, kx: 0.6, ky: 0.6 });
            this.cr.pixels(this.refs.phCover, null, circlePixels(M.gradientImg(G), D, [0.35, 0.6]));
        }
        this._show(this.refs.cover, bgOn && s.hasCover);
        this._show(this.refs.phCover, ph);
        // the turn
        const n = this.refs.nav, card = this.navCard, onN = v === 'nav';
        const road2 = onN && !!(card && card.road && this.stack['t' + n.road[1].ref]);
        const road1 = onN && !!(card && card.road);
        const dest = onN && this.navDest && !!this.stack['t' + n.trip.ref];
        const song = onN && music && !!(s.song || s.title), art = song && !!(s.artist || s.label);
        [[n.arrow, onN], [n.dist.ref, onN && !!(card && card.dist)], [n.road[0].ref, road1], [n.road[1].ref, road2], [n.trip.ref, dest],
            [n.sep, song], [n.song.ref, song], [n.artist.ref, art]].forEach((e) => this._show(e[0], e[1]));
        if (onN) {
            const big = !song;   // no song: the arrow a bit bigger room
            const rows = [{ ref: n.arrow, h: 76 }];
            if (card && card.dist) rows.push({ ref: n.dist.ref, h: n.dist.h, gap: big ? 6 : 2 });
            if (road1) rows.push({ ref: n.road[0].ref, h: n.road[0].h, gap: 0 });
            if (road2) rows.push({ ref: n.road[1].ref, h: n.road[1].h, gap: 0 });
            if (dest) rows.push({ ref: n.trip.ref, h: n.trip.h, gap: big ? 14 : 8 });
            if (song) {
                rows.push({ ref: n.sep, h: 2, gap: 14 });
                rows.push({ ref: n.song.ref, h: n.song.h, gap: 12 });
                if (art) rows.push({ ref: n.artist.ref, h: n.artist.h, gap: 0 });
            }
            this._stackAt(cy, rows);
        }
        // the music
        const mu = this.refs.mus, onM = v === 'music';
        const t2 = onM && !!this.stack['t' + mu.title[1].ref], ma = onM && !!(s.artist || s.label), mt = onM && !s.radio && !!s.time;
        [[mu.title[0].ref, onM], [mu.title[1].ref, t2], [mu.artist.ref, ma], [mu.time.ref, mt]].forEach((e) => this._show(e[0], e[1]));
        if (onM) {
            const rows = [{ ref: mu.title[0].ref, h: mu.title[0].h }];
            if (t2) rows.push({ ref: mu.title[1].ref, h: mu.title[1].h, gap: -4 });
            if (ma) rows.push({ ref: mu.artist.ref, h: mu.artist.h, gap: 8 });
            if (mt) rows.push({ ref: mu.time.ref, h: mu.time.h, gap: 12 });
            this._stackAt(cy, rows);
        }
        // the tyre pressure
        const pr = this.refs.press, onP = v === 'press';
        [pr.title.ref, pr.car].concat(pr.val.map((t) => t.ref)).forEach((ref) => this._show(ref, onP));
        pr.temp.forEach((t) => this._show(t.ref, onP && !!this.tyreTemperature));
        pr.state.forEach((t, i) => this._show(t.ref, onP && b.state === i));
        // the on-board computer
        const co = this.refs.comp, onC = v === 'comp';
        [co.clock.ref, co.label.ref, co.km.ref, co.kmL.ref, co.time.ref, co.timeL.ref].forEach((ref) => this._show(ref, onC));
        this._show(co.cons, onC && this.consKnown);
        this._show(co.none.ref, onC && !this.consKnown);
        // Theme's small turn card at the top when the circle shows something else
        const top = v !== 'nav' && !!card && !this.cardOff;
        const keep = this.lastTurn;
        Theme.prototype.setTurn.call(this, top ? keep[0] : null, keep ? keep[1] : null);
        this.lastTurn = keep;
    }
}

module.exports = { CirclesTheme, circlePixels };
