'use strict';
/**
 * theme.js - theme on cluster-render's `panel` target, on top of a ClusterRender client (cluster_render_client.js,
 * MPL-2.0, copied unchanged) or a fake one in tests / preview.
 *
 * What it sends:
 *   - the background: an `effect` layer (BG_FS) over the whole panel: black, with the map window and the bottom BMW strip transparent;
 *   - for speed and rpm: an `effect` (dial or label with bar), an `effect` with the digits (r8 atlas sent
 *     once) and a small static image with the unit;
 *   - B4: a subtle shade (SHADE_FS) under the navigation and the average consumption as text (trip computer, setCons); B5: map on the left 2/3;
 *   - `host` of the `map` target in `panel` (PROTOCOL.md "Hosting from layers"): Maps on cluster draws the map
 *     (waze-on-cluster), we only tell it where. Our background sits over the rectangle, so it is the "anchor": the map is
 *     drawn right beneath it, and its vignette and frame stay on top of the map.
 *
 * The window opens (u_shape.w = 1) only when the `host` event says the map is in `panel`; until then it is
 * solid (dark grey), so the BMW gauges under the panel don't show through. After the map leaves, the window stays
 * open for GRACE_MS (a short rebuild by the producer), as in Cluster Themes.
 *
 * Cost while driving: a speed change = 2 `uniform` messages (~150 bytes). Pixels: only the atlas (~13 KB) and
 * the labels (~30 KB), once per scene. The map: its usual cost (max 1088x480 per frame), not the panel's.
 *
 * Node 8.
 */
const EventEmitter = require('events');
const L = require('./layout');
const S = require('./shaders');
const T = require('./turn');
const M = require('./media');
const J = require('./jpeg');
const U = require('./units');

const GRACE_MS = 8000;
/** At most this many value updates per second (the rest are folded into the last one). */
const MAX_HZ = 10;

class Theme extends EventEmitter {
    /**
     * cr   : ClusterRender (or fake) - not yet connected
     * opts : { variant: 'a'|'b'|'b2', art: { digitAtlas, label } (art.js), log, now: () => ms,
     *          bmwRect: {x,y,w,h} - trip computer window adjustment (B2), from settings,
     *          mapFit: 'fill' | 'full' - how the map fits (L.withFit), from settings }
     */
    constructor(cr, opts) {
        super();
        const o = opts || {};
        this.cr = cr;
        // 0.12.0: the units shown (setting "Units"): the car's metric values converted for display only
        this.u = U.of(o.units);
        T.setUnits(this.u.id);
        this.v = U.labels(L.withFit(L.variant(o.variant), o.mapFit), this.u);
        this.C = L.turnCard(this.v);
        this.bmw = L.bmwWindow(this.v, o.bmwRect);
        this.art = o.art || require('./art');
        this.log = o.log || { info() {}, warn() {} };
        this.now = o.now || Date.now;
        this.refs = {};
        this.open = false;
        this.mapIn = false;
        this.leftAt = 0;
        this.hosting = null;
        this.quarantine = '';
        this.shown = {};
        this.pending = null;
        this.lastSend = 0;
    }

    build() {
        const cr = this.cr, v = this.v, m = v.map;
        const atlas = this.art.digitAtlas();
        this.atlas = atlas;
        const font = cr.asset({ target: 'panel', format: 'r8', w: atlas.w, h: atlas.h, sampling: 'bilinear' });
        cr.pixels(font, null, Buffer.from(atlas.d.buffer, atlas.d.byteOffset, atlas.d.length));
        this.refs.font = font;

        const bg = cr.effect({ target: 'panel', klass: 'content', z: 0, x: 0, y: 0, w: L.PANEL.w, h: L.PANEL.h, fs: S.BG_FS });
        cr.uniform(bg, 'u_size', [L.PANEL.w, L.PANEL.h]);
        cr.uniform(bg, 'u_rect', [m.x, m.y, m.w, m.h]);
        const h = this.bmw;
        cr.uniform(bg, 'u_hole', h ? [h.x, h.y, h.w, h.h] : [0, 0, 0, 0]);
        cr.uniform(bg, 'u_holer', [h ? h.r : 0]);
        // B5: slanted map edge with the M stripes; black to its right
        cr.uniform(bg, 'u_slant', L.slantU(v));
        cr.uniform(bg, 'u_rev', [0, 0, 0, 0]);
        // B8: the `free` zone of the BMW strip stays clear (transparent background; the cutout below removes the map)
        const f = v.free;
        cr.uniform(bg, 'u_hole2', f ? [f.x, f.y, f.w, f.h] : [0, 0, 0, 0]);
        // B7: black map outline, no vignette on the panel's left edge
        cr.uniform(bg, 'u_opt', [v.edge === 'black' ? 1 : 0, v.edge === 'black' ? 1 : 0, 0, 0]);
        // the BMW trip computer shows through all panel layers (hosted map included): PROTOCOL.md "Cut-outs"
        if (h) cr.cutout('panel', { x: h.x, y: h.y, w: h.w, h: h.h }, 1);
        if (v.free) cr.cutout('panel', { x: v.free.x, y: v.free.y, w: v.free.w, h: v.free.h }, 2);
        this.refs.bg = bg;
        this._shape();

        Object.keys(v.gauges).forEach((k) => {
            const g = v.gauges[k], b = g.box, r = { nums: {} };
            if (g.kind === 'ring') {
                r.box = cr.effect({ target: 'panel', klass: 'overlay', z: 0, x: b.x, y: b.y, w: b.w, h: b.h, fs: S.RING_FS });
                cr.uniform(r.box, 'u_px', [b.w / 2]);
            } else if (g.bg === 0 && g.bar === null) {
                // with no background and no bar the chip draws nothing: no layer (B5; in the car, 07.12.2026, a black
                // rectangle stayed over the speed box cutting the digits, to check whether it was this)
                r.box = 0;
            } else {
                // a gauge without background (bg 0) sits over another's label: higher z
                r.box = cr.effect({ target: 'panel', klass: 'overlay', z: g.bg === 0 ? 1 : 0, x: b.x, y: b.y, w: b.w, h: b.h, fs: S.CHIP_FS });
                cr.uniform(r.box, 'u_size', [b.w, b.h]);
                const bar = g.bar === null ? [0, 0, 0, 0] : g.bar ? [g.bar.x, g.bar.y, g.bar.w, g.bar.h] : [22, b.h - 36, b.w - 44, 10];
                cr.uniform(r.box, 'u_bar', bar);
                cr.uniform(r.box, 'u_bg', [g.bg === 0 ? 0 : 1]);
            }
            if (r.box) cr.uniform(r.box, 'u_color', g.color);
            // the numbers: `num` (the value) and `num2` (a second small number, optional)
            ['num', 'num2'].forEach((nk) => {
                const n = g[nk];
                if (!n) return;
                const ref = cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: n.x, y: n.y, w: n.w, h: n.h, fs: S.DIGITS_FS });
                cr.bind(ref, 'u_font', font);
                cr.uniform(ref, 'u_size', [n.w, n.h]);
                cr.uniform(ref, 'u_color', n.color || [1, 1, 1, 1]);
                r.nums[nk] = ref;
            });
            r.num = r.nums.num;
            // static labels ("km/h", "COMB."): small images sent once
            r.labels = (g.labels || (g.label ? [g.label] : [])).map((lb) => {
                const ref = cr.image({ target: 'panel', klass: 'overlay', z: 2, x: lb.x, y: lb.y, w: lb.w, h: lb.h, iw: lb.w, ih: lb.h, fps: 1 });
                cr.pixels(ref, null, this.art.label(lb.text, lb.w, lb.h, lb.color, lb.align));
                return ref;
            });
            if (g.idle && this._fonts()) {
                const I = g.idle, h = this.fonts.small.px(I.em);
                r.idle = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: I.x, y: I.y, w: I.w, h: h, font: this._fonts().small,
                    size: h, color: I.color, align: 'right', max: 16, text: I.text, visible: false });
            }
            this.refs[k] = r;
            this._gauge(k, null);
        });

        if (v.shade) {
            const sd = v.shade;
            this.refs.shade = cr.effect({ target: 'panel', klass: 'overlay', z: 0, x: sd.x, y: sd.y, w: sd.w, h: sd.h, fs: S.SHADE_FS,
                visible: !sd.withCard });
            cr.uniform(this.refs.shade, 'u_size', [sd.w, sd.h]);
            cr.uniform(this.refs.shade, 'u_alpha', [sd.a]);
        }
        if (v.turn) this._buildTurn();
        if (v.cons) this._buildInfo('cons');
        if (v.range) this._buildInfo('range');
        if (v.info) this._buildBottom();
        if (v.drive) this._buildDrive();
        if (v.temps) this._buildTemps();
        if (v.rpmBar) this._buildRpmBar();
        if (v.clock) { this._buildClock(); this._clock(); }
        if (v.bc) this._buildBc();
        if (v.limit && !v.limit.off) this._buildLimit();
        if (v.noPass && v.limit) this._buildNoPass();
        if (v.noPhone) this._buildNoPhone();
        if (v.warn) this._buildWarn();

        cr.host('panel', L.hostOpts(v));
        cr.on('host', (target, ev) => this._onHost(target, ev));
        cr.on('hosting', (target, ev) => {
            if (target !== 'map') return;
            this.hosting = { state: ev.state, reason: ev.reason || '' };
            if (ev.state !== 'live') this.log.info('map: our host is waiting: ' + (ev.reason || '?'));
            this.emit('hosting', this.hosting);
        });
        cr.on('quarantine', (reason) => {
            this.quarantine = reason || '';
            if (reason) this.log.warn('cluster-render is keeping us aside (loss guard): ' + reason);
            this.emit('quarantine', this.quarantine);
        });
        return this;
    }

    /*
     * Turn card + ETA (B2, B3): background (CHIP_FS without bar), arrow (ARROW_FS) and 5 text layers (PROTOCOL.md
     * "Text", cluster-render >= 0.8.11): fonts are sent once (~85 KB), then a change = just the string (~60 B).
     * Hidden until a maneuver arrives. No fonts (art without turnFonts): no card.
     */
    /** Text fonts (art.turnFonts), sent once and used by the card and the consumption. null without fonts. */
    _fonts() {
        if (this.fontRefs !== undefined) return this.fontRefs;
        this.fontRefs = null;
        if (!this.art.turnFonts) return null;
        const cr = this.cr, fonts = this.art.turnFonts(), refs = {};
        this.fonts = fonts;
        Object.keys(fonts).forEach((k) => {
            const f = fonts[k];
            const a = cr.asset({ target: 'panel', format: 'r8', w: f.w, h: f.h, sampling: 'bilinear' });
            cr.pixels(a, null, f.pixels);
            refs[k] = cr.font(a, { line: f.line, glyphs: f.glyphs });
        });
        this.fontRefs = refs;
        return refs;
    }

    /** A value with unit (consumption in B4, range in B5): large aligned text and the small unit; hidden until
     *  a value arrives. key = 'cons' | 'range' (the variant field and refs[key]). */
    _buildInfo(key) {
        const fr = this._fonts();
        if (!fr) return;
        const cr = this.cr, K = this.v[key], big = this.fonts.big, small = this.fonts.small;
        const hv = big.px(K.value.em), hu = K.unit ? small.px(K.unit.em) : 0;
        this.refs[key] = {
            value: cr.text({ target: 'panel', klass: 'overlay', z: 2, x: K.value.x, y: K.value.y, w: K.value.w, h: hv,
                font: fr.big, size: hv, color: K.value.color, align: K.value.align || 'left', max: 16, text: '', visible: false }),
            unit: !K.unit ? null : cr.text({ target: 'panel', klass: 'overlay', z: 2, x: K.unit.x, y: K.unit.y, w: K.unit.w, h: hu,
                font: fr.small, size: hu, color: K.unit.color, align: 'left', max: 16, text: K.unit.text, visible: false }),
            icon: null,
        };
        if (K.icon && this.art.fuelIcon) {
            const I = K.icon, ref = cr.image({ target: 'panel', klass: 'overlay', z: 2, x: I.x, y: I.y, w: I.w, h: I.h, iw: I.w, ih: I.h, fps: 1, visible: false });
            cr.pixels(ref, null, this.art.fuelIcon(I.w, I.h, '#ffffff'));
            this.refs[key].icon = ref;
        }
        this.infoShown = this.infoShown || {};
        this.infoShown[key] = { text: '', visible: false };
    }

    _setInfo(key, t) {
        const r = this.refs[key];
        if (!r) return '';
        const sh = this.infoShown[key], vis = t !== '';
        if (vis !== sh.visible) { sh.visible = vis; [r.value, r.unit, r.icon].forEach((x) => { if (x) this.cr.set(x, { visible: vis }); }); }
        if (vis && t !== sh.text) { sh.text = t; this.cr.setText(r.value, t); }
        return t;
    }

    /** Average and instant consumption (l/100 km, null = unknown). Sends only on change. */
    setCons(avg, cur) {
        this._bottom({ cons: avg });
        if (this.bcState) { this.bcState.cons = avg; this._bcTexts(); }
        return this._setInfo('cons', L.fmtCons(U.cons(avg, this.u), U.cons(cur, this.u)));
    }

    /** B5: the bottom-right row (range, rpm in thousands, average consumption), one right-aligned text layer,
     *  in the font and color of the left row (ETA, time and km remaining). */
    _buildBottom() {
        const fr = this._fonts();
        if (!fr) return;
        const K = this.v.info, h = this.fonts.small.px(K.em);
        const mk = (color) => this.cr.text({ target: 'panel', klass: 'overlay', z: 2, x: K.right - 700, y: K.y, w: 700, h: h,
            font: fr.small, size: h, color: color || K.color, align: 'right', max: 48, text: '', visible: false });
        this.refs.info = { text: mk() };
        // 0.8.14: the range and what follows it in their own layers (right-aligned, side by side); the range in
        // three layers (white, yellow, red), only the matching one is visible (no color change on a layer)
        if (K.rangeWarn) {
            this.refs.info.mid = [mk(), mk(K.rangeWarn.yellow), mk(K.rangeWarn.red)];
            this.refs.info.post = mk();
        }
        this.bot = { mode: null, range: null, rpm: null, cons: null, tank: null, text: '', parts: null, warn: null };
    }

    /** 0.8.14: the bottom row in three pieces (pre, range, post), right-aligned at K.right. */
    _bottomSplit(p, warn) {
        const r = this.refs.info, b = this.bot, K = this.v.info, f = this.fonts.small;
        const old = b.parts || { pre: '', mid: '', post: '', warn: 0 }, wd = (s) => (s ? f.width(s, K.em) : 0);
        const midR = K.right - wd(p.post) - wd(p.postSep), preR = midR - wd(p.mid) - wd(p.preSep);
        const set = (ref, t, was, right, key) => {
            if ((t !== '') !== (was !== '')) this.cr.set(ref, { visible: t !== '' });
            if (t && t !== was) this.cr.setText(ref, t);
            const x = Math.round(right) - 700;
            if (t && b[key] !== x) { b[key] = x; this.cr.set(ref, { x: x }); }
        };
        set(r.text, p.pre, old.pre, p.mid ? preR : K.right, 'xPre');
        r.mid.forEach((ref, i) => set(ref, i === warn ? p.mid : '', i === old.warn ? old.mid : '', midR, 'xMid' + i));
        set(r.post, p.post, old.post, K.right, 'xPost');
        b.parts = { pre: p.pre, mid: p.mid, post: p.post, warn: warn };
    }

    /** The bottom row text from what was received (o = { range | rpm | cons }); sends only on change. */
    _bottom(o) {
        const r = this.refs.info, b = this.bot;
        if (!r) return;
        Object.keys(o).forEach((k) => { b[k] = o[k]; });
        const u = this.u, ru = U.dist(b.range, u), cu = U.cons(b.cons, u), un = { dist: u.dist, cons: u.cons };
        const t = L.bottomText(ru, b.rpm, cu, b.mode, this.v.info.order, b.tank, un);
        if (r.mid) {
            const w = L.rangeWarn(b.range);
            if (t === b.text && w === b.warn) return;
            b.text = t; b.warn = w;
            this._bottomSplit(L.bottomParts(ru, b.rpm, cu, b.mode, this.v.info.order, b.tank, un), w);
            return;
        }
        if (t === b.text) return;
        const was = b.text !== '';
        b.text = t;
        if ((t !== '') !== was) this.cr.set(r.text, { visible: t !== '' });
        if (t) this.cr.setText(r.text, t);
    }

    /** Fuel tank (percent, null = unknown): next to the range, on the bottom row. */
    setTank(pct) { this._bottom({ tank: pct == null ? null : pct }); }

    /** Remaining range (km, null = unknown). Sends only on change. */
    setRange(km) {
        this._bottom({ range: km == null ? null : km });
        if (this.bcState) { this.bcState.range = km == null ? null : km; this._bcTexts(); }
        const t = this._setInfo('range', km == null ? '' : String(Math.round(U.dist(km, this.u))));
        const r = this.refs.range, K = this.v.range;
        if (t && r && r.icon && K.value.cx) {
            // pump + number centered on cx (B5)
            const w = this.fonts.big.width(t, K.value.em), x0 = Math.round(K.value.cx - (K.icon.w + K.value.gap + w) / 2);
            if (this.rangeX !== x0) { this.rangeX = x0; this.cr.set(r.icon, { x: x0 }); this.cr.set(r.value, { x: x0 + K.icon.w + K.value.gap }); }
        }
        return t;
    }

    /** B6: outside temperature (text, bottom row font) and the oil line (BAR_FS), on a row centered on
     *  temps.cy; hidden until a value arrives. */
    _buildTemps() {
        const fr = this._fonts();
        const cr = this.cr, T = this.v.temps, O = T.oil, refs = {};
        if (fr) {
            const E = T.ext, h = this.fonts.small.px(E.em);
            // baseline 1 em below `top`, digits ~0.7 em tall: centered on cy at top + 0.65 em
            // B8: `y` (top) and `right` (right-aligned) given directly
            const top = E.y != null ? E.y : Math.round(T.cy - E.em * 0.65);
            refs.ext = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: E.right != null ? E.right - E.w : E.x, y: top, w: E.w, h: h,
                font: fr.small, size: h, color: E.color, align: E.right != null ? 'right' : 'left', max: 8, text: '', visible: false });
        }
        refs.oil = cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: O.x, y: O.y != null ? O.y : Math.round(T.cy - O.h / 2), w: O.w, h: O.h,
            fs: S.BAR_FS, visible: false });
        cr.uniform(refs.oil, 'u_size', [O.w, O.h]);
        cr.uniform(refs.oil, 'u_val', [0, 0, 0, 0]);
        cr.uniform(refs.oil, 'u_color', [0.31, 0.64, 1, 1]);
        this.refs.temps = refs;
        this.tempShown = { ext: '', oil: '' };
    }

    /** Temperatures (degrees C, null = unknown): outside and oil. Sends only what changes. */
    setTemps(ext, oil) {
        const r = this.refs.temps;
        if (!r) return;
        const sh = this.tempShown, t = L.fmtTemp(U.temp(ext, this.u), this.v.temps.ext && this.v.temps.ext.unit);
        if (r.ext && t !== sh.ext) {
            if ((t !== '') !== (sh.ext !== '')) this.cr.set(r.ext, { visible: t !== '' });
            if (t) this.cr.setText(r.ext, t);
            sh.ext = t;
        }
        const b = L.oilBar(oil, this.v.temps.oil), k = b.known ? Math.round(b.frac * 200) + ':' + b.color.join(',') : '';
        if (k !== sh.oil) {
            if ((k !== '') !== (sh.oil !== '')) this.cr.set(r.oil, { visible: k !== '' });
            if (k) { this.cr.uniform(r.oil, 'u_val', [b.frac, 1, this.v.temps.oil.fromRight ? 1 : 0, 0]); this.cr.uniform(r.oil, 'u_color', b.color); }
            sh.oil = k;
        }
    }

    /** B8: rpm as a horizontal line under the speed (BAR_FS): white, red from `red`; hidden while unknown. */
    _buildRpmBar() {
        const R = this.v.rpmBar, ref = this.cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: R.x, y: R.y, w: R.w, h: R.h,
            fs: S.BAR_FS, visible: false });
        this.cr.uniform(ref, 'u_size', [R.w, R.h]);
        this.cr.uniform(ref, 'u_val', [0, 0, 0, 0]);
        this.cr.uniform(ref, 'u_color', [1, 1, 1, 1]);
        this.refs.rpmBar = ref;
        this.rpmBarShown = '';
    }

    _rpmBar(w, red) {
        const ref = this.refs.rpmBar;
        if (!ref) return;
        const hot = w.known && w.frac >= red, k = w.known ? Math.round(w.frac * 300) + (hot ? 'r' : 'w') : '';
        if (k === this.rpmBarShown) return;
        if ((k !== '') !== (this.rpmBarShown !== '')) this.cr.set(ref, { visible: k !== '' });
        if (k) { this.cr.uniform(ref, 'u_val', [w.frac, 1, this.v.rpmBar.fromRight ? 1 : 0, 0]); this.cr.uniform(ref, 'u_color', hot ? [0.86, 0.20, 0.17, 1] : [1, 1, 1, 1]); }
        this.rpmBarShown = k;
    }

    /** B8: date and time (the car's time, "Tuesday, 08.12.2026 13:30"), right-aligned text; tick() keeps it current. */
    _buildClock() {
        const fr = this._fonts();
        if (!fr) return;
        const K = this.v.clock, h = this.fonts.small.px(K.em);
        this.refs.clock = this.cr.text({ target: 'panel', klass: 'overlay', z: 2, x: K.right - K.w, y: K.y, w: K.w, h: h,
            font: fr.small, size: h, color: K.color, align: 'right', max: 32, text: '', visible: true });
        this.clockShown = '';
    }

    _clock() {
        if (!this.refs.clock) return;
        const t = T.dateRO(this.now());
        if (t === this.clockShown) return;
        this.clockShown = t;
        this.cr.setText(this.refs.clock, t);
    }

    /*
     * B8: the BC button circle (Figma 37:2 pressure, 37:73 consumption) and each screen's texts; all hidden until
     * the first press. setBc(0|1|2).
     * 0.8.1: no new shader (in the car, 0.8.0: "effect did not compile" on the cluster GPU, although WebGL accepted it):
     * only the oil line shader (BAR_FS, works in the car) - the ring = a white disc with a black one on top, the wheel
     * dots = small discs, the separator = a line; the car outline = a small image (like the labels), sent once.
     */
    _bar(x, y, w, h, z, color) {
        const ref = this.cr.effect({ target: 'panel', klass: 'overlay', z: z, x: x, y: y, w: w, h: h, fs: S.BAR_FS, visible: false });
        this.cr.uniform(ref, 'u_size', [w, h]);
        this.cr.uniform(ref, 'u_val', [1, 1, 0, 0]);
        this.cr.uniform(ref, 'u_color', color);
        return ref;
    }

    /** 0.8.7: the limit sign (image sent once) and the number (black text); hidden until a limit arrives. */
    _buildLimit() {
        const cr = this.cr, K = this.v.limit, fr = this._fonts(), r = {};
        r.sign = cr.image({ target: 'panel', klass: 'overlay', z: 2, x: K.x, y: K.y, w: K.d, h: K.d, iw: K.d, ih: K.d, fps: 1, visible: false });
        cr.pixels(r.sign, null, this.art.limitSign ? this.art.limitSign(K.d) : Buffer.alloc(K.d * K.d * 4));
        if (fr) {
            const h = this.fonts.big.px(K.em);
            r.num = cr.text({ target: 'panel', klass: 'overlay', z: 3, x: K.x, y: Math.round(K.y + K.d / 2 - h * 0.62 + (K.dy || 0)), w: K.d, h: h,
                font: fr.big, size: h, color: [0.05, 0.05, 0.06, 1], align: 'center', max: 4, text: '', visible: false });
        }
        this.refs.limit = r;
        this.limitShown = null;
    }

    /** 0.8.16: the "no overtaking" sign (image), hidden until it arrives. */
    _buildNoPass() {
        const N = this.v.noPass;
        this.refs.noPass = this.cr.image({ target: 'panel', klass: 'overlay', z: 2, x: N.x, y: N.y, w: N.d, h: N.d, iw: N.d, ih: N.d, fps: 1, visible: false });
        this.cr.pixels(this.refs.noPass, null, this.art.noPassSign ? this.art.noPassSign(N.d) : Buffer.alloc(N.d * N.d * 4));
        this.noPassOn = false; this.noPassX = N.x; this.noPassVis = false;
    }

    /**
     * 0.9.0 (Figma 119:2): the car's warning (Check Control), a subtle right-aligned row: the triangle (red /
     * yellow, images sent once), the message (white or grey: two text layers, like the range) and "+N". No new shader.
     */
    _buildWarn() {
        const fr = this._fonts();
        if (!fr) return;
        const K = this.v.warn, cr = this.cr, r = {}, f = this.fonts.small;
        const h = f.px(K.em), hm = f.px(K.moreEm), y = Math.round(K.cy - h / 2), x0 = K.right - K.maxW;
        ['red', 'yellow'].forEach((c) => {
            r[c] = cr.image({ target: 'panel', klass: 'overlay', z: 2, x: x0, y: Math.round(K.cy - K.tri.h / 2), w: K.tri.w, h: K.tri.h,
                iw: K.tri.w, ih: K.tri.h, fps: 1, visible: false });
            cr.pixels(r[c], null, this.art.warnSign ? this.art.warnSign(K.tri.w, K.tri.h, K[c]) : Buffer.alloc(K.tri.w * K.tri.h * 4));
        });
        const txt = (color, hh, em) => cr.text({ target: 'panel', klass: 'overlay', z: 2, x: x0, y: Math.round(K.cy - hh / 2), w: K.maxW, h: hh,
            font: fr.small, size: hh, color: color, align: 'left', max: 48, text: '', visible: false });
        r.white = txt(K.white, h); r.dim = txt(K.dim, h); r.more = txt(K.dim, hm);
        this.refs.warn = r;
        this.warnShown = { key: '' };
    }

    /** 0.9.0: which warning is shown (warn.js view(): null or { level, text, fresh, more }). */
    setWarn(w) {
        const r = this.refs.warn;
        if (!r) return;
        const K = this.v.warn, f = this.fonts.small;
        const key = w ? [w.level, w.text, w.fresh ? 1 : 0, w.more].join('|') : '';
        if (key === this.warnShown.key) return;
        const old = this.warnShown;
        const vis = (ref, on) => { if (!!old[ref] !== on) this.cr.set(r[ref], { visible: on }); };
        const now = { key: key };
        if (w) {
            const more = w.more ? '+' + w.more : '', wm = more ? f.width(more, K.moreEm) : 0;
            const room = K.maxW - K.tri.w - K.gap - (more ? K.gap + wm : 0);
            const text = T.fit(T.ascii(w.text), room, (x) => f.width(x, K.em));
            const wt = f.width(text, K.em), tx = K.right - (more ? wm + K.gap : 0) - wt;
            const tone = w.level === 'red' || w.fresh ? 'white' : 'dim', tri = w.level === 'red' ? 'red' : 'yellow';
            this.cr.setText(r[tone], text); this.cr.set(r[tone], { x: Math.round(tx) });
            this.cr.set(r[tri], { x: Math.round(tx - K.gap - K.tri.w) });
            if (more) { this.cr.setText(r.more, more); this.cr.set(r.more, { x: Math.round(K.right - wm) }); }
            now[tone] = true; now[tri] = true; now.more = !!more;
        }
        ['red', 'yellow', 'white', 'dim', 'more'].forEach((k) => vis(k, !!now[k]));
        this.warnShown = now;
    }

    _buildNoPhone() {
        const fr = this._fonts();
        if (!fr) return;
        const P = this.v.noPhone, h = this.fonts.small.px(P.em);
        this.refs.noPhone = this.cr.text({ target: 'panel', klass: 'overlay', z: 2, x: P.x, y: P.y, w: P.w, h: h,
            font: fr.small, size: h, color: P.color, align: 'center', max: 48, text: P.text, visible: false });
    }

    /**
     * 0.8.17: phone connected to CarPlay (true / false; undefined = unknown, as before). Without it the map window
     * stays closed (Maps on cluster puts the map in the panel even without a phone: the BMW theme showed) and the text appears.
     */
    setPhone(on) {
        if (!this.v.noPhone) return;
        const was = this.phone;
        this.phone = on === undefined || on === null ? undefined : !!on;
        if (this.phone === was) return;
        this._noPhoneVis();
        this.tick();
    }

    _noPhoneVis() { if (this.refs.noPhone) this._vis(this.refs.noPhone, this.phone === false && this.ready !== false && !this.cardVis); }

    /**
     * 0.8.36: car ready to drive (VehicleCondition 8 / 10; true / false; undefined = unknown, as before). After the engine
     * stops, Maps on cluster may keep the map in the panel without drawing: the BMW cluster showed through the window.
     * When not ready, the window closes immediately (no GRACE_MS) and the phone text does not appear.
     */
    setReady(on) {
        const was = this.ready;
        this.ready = on === undefined || on === null ? undefined : !!on;
        if (this.ready === was) return;
        this._noPhoneVis();
        this.tick();
    }

    /*
     * 0.8.18: now playing (Figma 82:376). The card (cover, two-line title, time, progress) takes the place of the
     * BC circle, shown as long as something plays, hidden while the circle is up. Behind it, on the black panel, the blurred
     * cover fading out toward the speed. Volume: a pill on the left, ~3 s after the last change. No new shader: images
     * (Canvas / pixels), texts and BAR_FS (the progress bar). The layers are created on the first song (not at startup).
     */
    _buildMedia() {
        const fr = this._fonts();
        const K = this.v.media, cr = this.cr;
        if (!fr || !K || this.refs.media) return this.refs.media || null;
        const C = K.card, CV = K.cover, Bg = K.bg, Canvas = this.art.Canvas;
        const r = {};
        const img = (x, y, w, h, iw, ih, z, klass) => cr.image({ target: 'panel', klass: klass || 'overlay', z: z, x: x, y: y, w: w, h: h, iw: iw, ih: ih, fps: 1, visible: false });
        r.bg = img(Bg.x, Bg.y, Bg.w, Bg.h, Bg.iw, Bg.ih, 1, 'content');
        r.card = this._cardImage(C, 2);
        r.cover = img(C.x + CV.x, C.y + CV.y, CV.w, CV.h, CV.w, CV.h, 3);
        const tk = K.title, ht = this.fonts.small.px(tk.em);
        r.title = [0, 1].map((i) => cr.text({ target: 'panel', klass: 'overlay', z: 3, x: C.x + tk.x, y: C.y + tk.y + i * tk.lh, w: tk.w, h: ht,
            font: fr.small, size: ht, color: tk.color, align: 'center', max: 64, text: '', visible: false }));
        const AK = K.artist, ha = this.fonts.small.px(AK.em);
        r.artist = cr.text({ target: 'panel', klass: 'overlay', z: 3, x: C.x + tk.x, y: C.y + AK.y, w: tk.w, h: ha,
            font: fr.small, size: ha, color: AK.color, align: 'center', max: 64, text: '', visible: false });
        const tm = K.time, hm = this.fonts.small.px(tm.em);
        r.time = cr.text({ target: 'panel', klass: 'overlay', z: 3, x: C.x + tm.right - 120, y: C.y + tm.y, w: 120, h: hm,
            font: fr.small, size: hm, color: tm.color, align: 'right', max: 12, text: '', visible: false });
        const bk = K.bar;
        r.bar = this._bar(C.x + bk.x, C.y + bk.y, bk.w, bk.h, 3, bk.color);
        // 0.8.21: radio with logo (Figma 92:1149): square logo on top, the station, "90.8 MHz", the blurred background
        const RK = K.radio, LG = RK.logo;
        r.logo = img(C.x + LG.x, C.y + LG.y, LG.w, LG.h, LG.w, LG.h, 3);
        r.label = cr.text({ target: 'panel', klass: 'overlay', z: 3, x: C.x, y: C.y + RK.label.y, w: C.w, h: this.fonts.small.px(RK.label.em),
            font: fr.small, size: this.fonts.small.px(RK.label.em), color: RK.grey, align: 'center', max: 24, text: '', visible: false });
        // 0.8.26: no image: the artist placeholder from Figma (orange), in the cover's place and blurred on the right
        const PH = M.gradientImg(K.placeholder);
        r.phCover = img(C.x + CV.x, C.y + CV.y, CV.w, CV.h, CV.w, CV.h, 3);
        cr.pixels(r.phCover, null, M.coverPixels(PH, CV.w, CV.h, CV.r, J.scaleCrop));
        r.phBg = img(Bg.x, Bg.y, Bg.w, Bg.h, Bg.iw, Bg.ih, 1, 'content');
        cr.pixels(r.phBg, null, M.blurBg(PH, Bg, (y) => L.slantX(this.v, y), J.scaleCrop));
        // the volume
        const V = K.vol;
        // 0.8.19: attached to the card's left side (Figma 82:981), rounded only on the left, under the card
        r.vol = img(V.x, V.y, V.w, V.h, V.w, V.h, 1);
        const vc = new Canvas(V.w, V.h);
        vc.clear([0, 0, 0, 0]);
        vc.roundRect(0, 0, V.w, V.h, V.h / 2, V.color);
        vc.fillRect(V.w - V.h, 0, V.h, V.h, V.color);
        // the speaker: a rectangle, the cone and a wave (Figma: x 24, y 14, 16 x 26)
        vc.fillRect(24, 23, 7, 10, '#ffffff');
        vc.convex([[30, 23], [40, 15], [40, 41], [30, 33]], '#ffffff');
        vc.arc(42, 28, 7, 9.5, -50, 50, '#ffffff');
        cr.pixels(r.vol, null, Buffer.from(vc.d.buffer, vc.d.byteOffset, vc.d.length));
        const hv = this.fonts.small.px(V.em);
        r.volText = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: V.x + V.textX, y: V.y + V.textY, w: V.w - V.textX - 12, h: hv,
            font: fr.small, size: hv, color: [1, 1, 1, 1], align: 'left', max: 16, text: '', visible: false });
        this.refs.media = r;
        this.media = { titleAt: 0, song: '', artist: '', show: false, title: '', lines: ['', ''], time: '', frac: -1, hasCover: false, hasBg: false, vis: null, label: '' };
        return r;
    }

    /** What is playing: { show, title, radio } (media.metaOf); null = nothing. */
    setMedia(m) {
        if (!this.v.media) return;
        const show = !!(m && m.show && m.title);
        if (!show && !this.refs.media) return;
        const r = this._buildMedia();
        if (!r) return;
        const s = this.media;
        s.show = show;
        const radio = !!(m && m.radio), song = (m && m.song) || (m && m.title) || '', artist = radio ? '' : ((m && m.artist) || '');
        if (show && (m.title !== s.title || song !== s.song || artist !== s.artist || radio !== s.radio)) {
            s.title = m.title; s.song = song;
            const tk = this.v.media.title, small = this.fonts.small, wf = (x) => small.width(x, tk.em);
            // 0.8.30: with artist: the track on one line + the artist; without (radio, shows): the title on two lines
            const lines = artist ? [T.fit(song, tk.w, wf), ''] : M.wrap2(m.title, tk.w, wf);
            if (artist !== s.artist) {
                s.artist = artist;
                this.cr.setText(r.artist, T.fit(artist, tk.w, (x) => small.width(x, this.v.media.artist.em)));
            }
            [0, 1].forEach((i) => { if (lines[i] !== s.lines[i]) { s.lines[i] = lines[i]; this.cr.setText(r.title[i], lines[i]); } });
            s.titleAt = this.now();
        }
        s.radio = !!(m && m.radio);
        const label = s.radio && m.freq ? m.freq + ' ' + m.unit : '';
        if (label !== s.label) { s.label = label; this.cr.setText(r.label, label); }
        this._mediaVis(true);
    }

    /** Progress: { elapsed, total } (media.progressOf) or null. */
    setProgress(p) {
        const r = this.refs.media, s = this.media;
        if (!r) return;
        const time = p ? M.fmtTime(p.elapsed) : '';
        const frac = p ? Math.round(p.elapsed / p.total * 200) / 200 : -1;
        if (time !== s.time) { s.time = time; this.cr.setText(r.time, time); }
        if (frac !== s.frac) {
            const had = s.frac >= 0;
            s.frac = frac;
            this.cr.uniform(r.bar, 'u_val', [Math.max(0, frac), frac >= 0 ? 1 : 0, 0, 0]);
            if (had !== (frac >= 0)) this._mediaVis(true);
        }
    }

    /** Decoded cover (jpeg.decode) or null: in the card and, blurred, on the black panel. */
    setCover(img, logo) {
        // 0.8.27: logo (radio, predefined images): the logo on the card, the right-hand background from the cover (img), if any
        const r = this.refs.media || (img || logo ? this._buildMedia() : null);
        if (!r) return;
        const K = this.v.media, s = this.media;
        if (img) this.cr.pixels(r.cover, null, M.coverPixels(img, K.cover.w, K.cover.h, K.cover.r, J.scaleCrop, K.card.color));
        if (img || logo) {
            const LG = K.radio.logo;
            this.cr.pixels(r.logo, null, M.coverPixels(logo || img, LG.w, LG.h, LG.r, J.scaleCrop));
            this.cr.pixels(r.bg, null, M.blurBg(img || logo, K.bg, (y) => L.slantX(this.v, y), J.scaleCrop));
        }
        s.hasCover = !!(img || logo);
        // 0.8.25: a station's wide image (Guerilla: a photo, not a logo) = like music; square (or a logo) = the logo
        s.wide = !logo && !!img && img.width / img.height > 1.3;
        this._mediaVis(true);
    }

    _mediaVis(force) {
        const r = this.refs.media, s = this.media, K = this.v.media;
        if (!r) return;
        const on = s.show && !(this.bcState && this.bcState.mode);   // only at step 0 of the BC button
        const radio = on && s.radio, music = on && !s.radio;
        // radio: square logo / wide photo (like music); music and shows: the cover
        const logo = radio && s.hasCover && !s.wide, cover = on && s.hasCover && !logo;
        // 0.8.26: no image = the artist placeholder (orange); for music / shows only after a few seconds
        const ph = on && !s.hasCover && (radio || this.now() - s.titleAt >= K.placeholder.wait);
        const key = [on, cover, logo, ph, radio, s.time !== '', s.frac >= 0].join(',');
        if (key === s.vis && !force) return;
        s.vis = key;
        const set = (ref, v) => this.cr.set(ref, { visible: !!v });
        const ty = K.card.y + (logo ? K.radio.titleY : K.title.y);
        [0, 1].forEach((i) => this.cr.set(r.title[i], { y: ty + i * K.title.lh, visible: on }));
        set(r.artist, on && !s.radio && s.artist !== '');
        set(r.card, on);
        set(r.cover, cover); set(r.bg, cover || logo); set(r.logo, logo);
        set(r.phCover, ph); set(r.phBg, ph);
        // radio: "90.8 MHz" under the logo, or on the time row (radio has no progress)
        // 0.8.28: under the logo, a two-line name ("RADIO ROMANIA / ACTUALITATI") moves the frequency down a row
        const ly = logo ? K.radio.label.y + (s.lines[1] ? K.title.lh : 0) : K.radio.wideLabelY;
        this.cr.set(r.label, { y: K.card.y + ly, visible: radio && s.label !== '' });
        set(r.time, music && s.time !== ''); set(r.bar, music && s.frac >= 0);
    }

    /** Volume (number): the "Volume N" pill for 5 s after the last change. */
    setVolume(n) {
        if (!this.v.media || n === null || n === undefined) return;
        const r = this._buildMedia();
        if (!r) return;
        const t = 'Volume ' + n;
        if (t !== this.media.volText) { this.media.volText = t; this.cr.setText(r.volText, t); }
        this.media.volUntil = this.now() + (this.v.media.vol.ms || 5000);
        if (!this.media.volOn) { this.media.volOn = true; this.cr.set(r.vol, { visible: true }); this.cr.set(r.volText, { visible: true }); }
    }

    _volTick() {
        const s = this.media, r = this.refs.media;
        if (!r || !s.volOn || this.now() < s.volUntil) return;
        s.volOn = false;
        this.cr.set(r.vol, { visible: false }); this.cr.set(r.volText, { visible: false });
    }

    /** No overtaking (true / false). Left of the limit; with no limit, in its place (next to the speed). */
    setNoPass(on) {
        if (!this.refs.noPass) return;
        this.noPassOn = !!on;
        this._placeNoPass();
    }

    _placeNoPass() {
        const ref = this.refs.noPass;
        if (!ref) return;
        const x = this.limitShown != null ? this.v.noPass.x : this.v.limit.x;
        if (this.noPassOn && x !== this.noPassX) { this.noPassX = x; this.cr.set(ref, { x: x }); }
        if (this.noPassOn !== this.noPassVis) { this.noPassVis = this.noPassOn; this.cr.set(ref, { visible: this.noPassOn }); }
    }

    /** Speed limit (km/h; null / 0 = no limit: sign hidden). Sends only on change. */
    setLimit(kmh) {
        const r = this.refs.limit;
        if (!r) return;
        const n = kmh > 0 ? Math.round(kmh) : null;
        if (n === this.limitShown) return;
        const was = this.limitShown != null;
        this.limitShown = n;
        if (n != null && r.num) this.cr.setText(r.num, String(n));
        if ((n != null) !== was) {
            this.cr.set(r.sign, { visible: n != null });
            if (r.num) this.cr.set(r.num, { visible: n != null });
        }
        this._speedTint();
        this._placeNoPass();
    }

    /** 0.8.9: speed digits relative to the limit: normal up to the limit, yellow up to 10 km/h over, red from 11 over. */
    _speedTint() {
        const r = this.refs.speed, n = r && r.nums && r.nums.num, K = this.v.limit;
        if (!n || !K || !this.refs.limit) return;
        const over = L.overLimit(this.speedVal, this.limitShown);
        const c = over === 2 ? K.red : over === 1 ? K.yellow : (this.v.gauges.speed.num.color || [1, 1, 1, 1]);
        const key = c.join(',');
        if (key === this.speedTintShown) return;
        this.speedTintShown = key;
        this.cr.uniform(n, 'u_color', c);
    }

    _buildBc() {
        const fr = this._fonts();
        const cr = this.cr, B = this.v.bc, C = B.card;
        const r = { t: { 1: {}, 2: {} } };
        // 0.8.19 (Figma 82:687 pressure, 82:797 consumption): a card like the media one, replacing the circle, same place
        r.card = this._cardImage(C, 5);
        // wheel dots (FS, FD, SS, SD): BAR_FS discs; the car seen from above = an image sent once
        r.dots = B.dots.map((d) => this._bar(d[0], d[1], 10, 10, 6, [0.6, 0.6, 0.6, 1]));
        // 0.9.1 (public repo): the car outline drawn by us (art.carOutline, as in 0.8.1), not a photo; centered in its place
        const K = B.car, CW = 64, CH = 130;
        r.car = cr.image({ target: 'panel', klass: 'overlay', z: 6, x: K.x + (K.w - CW) / 2, y: K.y + (K.h - CH) / 2, w: CW, h: CH, iw: CW, ih: CH, fps: 1, visible: false });
        cr.pixels(r.car, null, this.art.carOutline ? this.art.carOutline(CW, CH) : Buffer.alloc(CW * CH * 4));
        r.parts = { 1: r.dots.concat([r.car]), 2: [] };
        const grey = [0.6, 0.6, 0.6, 1], white = [1, 1, 1, 1];
        // [screen, key, center x, top y, width, size, color, font, text] - absolute, from Figma
        const TX = [
            [1, 'title', 1213, 275, 220, 22, grey, 'small', 'PRESSURE'],
            [1, 'fl', 1133, 327, 80, 30, white, 'small', ''], [1, 'fr', 1293, 327, 80, 30, white, 'small', ''],
            [1, 'rl', 1133, 438, 80, 30, white, 'small', ''], [1, 'rr', 1293, 438, 80, 30, white, 'small', ''],
            [2, 'title', 1213, 275, 300, 22, grey, 'small', 'CONSUMPTION'],
            [2, 'cons', 1213, 303, 300, 80, white, 'big', ''],
            [2, 'consU', 1213, 388, 300, 24, grey, 'small', this.u.consLabel],
            [2, 'inst', 1145, 445, 130, 30, white, 'small', ''], [2, 'speed', 1281, 445, 130, 30, white, 'small', ''],
            [2, 'instU', 1145, 479, 130, 18, grey, 'small', 'instant'], [2, 'speedU', 1281, 479, 130, 18, grey, 'small', 'avg speed'],
        ];
        if (fr) {
            TX.forEach((e) => {
                const h = this.fonts[e[7]].px(e[5]);
                r.t[e[0]][e[1]] = cr.text({ target: 'panel', klass: 'overlay', z: 7, x: e[2] - e[4] / 2, y: e[3], w: e[4], h: h,
                    font: fr[e[7]], size: h, color: e[6], align: 'center', max: 16, text: e[8], visible: false });
            });
        }
        this.refs.bc = r;
        this.bcState = { mode: 0, tyres: [null, null, null, null], target: [null, null, null, null], cons: null, range: null, inst: null, speed: null, shown: {}, ty: '' };
    }

    /** A card's background (rounded rectangle, solid color): an image sent once. C = { x, y, w, h, r, color }. */
    _cardImage(C, z) {
        const ref = this.cr.image({ target: 'panel', klass: 'overlay', z: z, x: C.x, y: C.y, w: C.w, h: C.h, iw: C.w, ih: C.h, fps: 1, visible: false });
        const Canvas = this.art.Canvas || require('./art').Canvas, cv = new Canvas(C.w, C.h);
        cv.clear([0, 0, 0, 0]);
        cv.roundRect(0, 0, C.w, C.h, C.r, C.color);
        this.cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        return ref;
    }

    /**
     * The BC button (0.8.19, 4 presses): 0 the media card (if something is playing), 1 tyre pressure, 2 consumption, 3 nothing.
     */
    setBc(mode) {
        const r = this.refs.bc, b = this.bcState;
        if (!r) return;
        mode = mode === 1 || mode === 2 || mode === 3 ? mode : 0;
        if (mode === b.mode) return;
        const old = b.mode;
        b.mode = mode;
        this._mediaVis();
        if (old === 1 || old === 2) {
            Object.keys(r.t[old]).forEach((k) => this.cr.set(r.t[old][k], { visible: false }));
            r.parts[old].forEach((ref) => this.cr.set(ref, { visible: false }));
        }
        const card = mode === 1 || mode === 2;
        this.cr.set(r.card, { visible: card });
        b.shown = {}; b.ty = '';
        this._bcTexts();
        if (card) {
            Object.keys(r.t[mode]).forEach((k) => this.cr.set(r.t[mode][k], { visible: true }));
            r.parts[mode].forEach((ref) => this.cr.set(ref, { visible: true }));
        }
    }

    /** Pressure (bar) and target, [FS, FD, SS, SD], null = unknown. */
    setTyres(p, target) {
        const b = this.bcState;
        if (!b) return;
        if (p) b.tyres = p.slice(0, 4);
        if (target) b.target = target.slice(0, 4);
        this._bcTexts();
    }

    /** Instant consumption (L.instCons: { n, u } or null), replacing the range in the circle (0.8.5). */
    setInstCons(c) { if (this.bcState) { this.bcState.inst = c; this._bcTexts(); } }

    /** Average speed from the trip computer (km/h, null = unknown). */
    setAvgSpeed(kmh) { if (this.bcState) { this.bcState.speed = kmh; this._bcTexts(); } }

    /** Texts of the circle's current screen; sends only what changed. */
    _bcTexts() {
        const r = this.refs.bc, b = this.bcState;
        if (!r || !(b.mode === 1 || b.mode === 2)) return;
        const u = this.u, f1 = (x) => U.pressText(x, u), cu = U.cons(b.cons, u);
        const vals = b.mode === 1
            ? { fl: f1(b.tyres[0]), fr: f1(b.tyres[1]), rl: f1(b.tyres[2]), rr: f1(b.tyres[3]) }
            : { cons: cu == null ? '--' : L.fmtCons(cu, null), inst: L.fmtInst(U.inst(b.inst, u)),
                speed: (b.speed == null ? '--' : Math.round(U.speed(b.speed, u))) + ' ' + u.speed };
        Object.keys(vals).forEach((k) => {
            if (b.shown[k] === vals[k] || !r.t[b.mode][k]) return;
            b.shown[k] = vals[k];
            this.cr.setText(r.t[b.mode][k], vals[k]);
        });
        if (b.mode === 1) {
            const ty = L.tyreStates(b.tyres, b.target);
            if (ty.join() !== b.ty) {
                b.ty = ty.join();
                const C = [[0.6, 0.6, 0.6, 1], [0.53, 0.84, 0.52, 1], [1, 0.78, 0, 1], [0.9, 0.25, 0.2, 1]];
                ty.forEach((k, i) => this.cr.uniform(r.dots[i], 'u_color', C[k]));
            }
        }
    }

    /** Gear (large text, "D4") and drive mode ("COMFORT") - B5; hidden while unknown. */
    _buildDrive() {
        const fr = this._fonts();
        if (!fr) return;
        const cr = this.cr, K = this.v.drive, big = this.fonts.big, small = this.fonts.small;
        if (K.bottom) { this.refs.drive = { bottom: true }; return; }
        if (K.line) {
            const L1 = K.line, hl = small.px(L1.em);
            this.refs.drive = { line: cr.text({ target: 'panel', klass: 'overlay', z: 2, x: L1.x, y: L1.y, w: L1.w, h: hl,
                font: fr.small, size: hl, color: L1.color, align: L1.align || 'left', max: 32, text: '', visible: false }) };
            this.driveShown = { line: { text: '', visible: false } };
            return;
        }
        const hg = big.px(K.gear.em), hm = small.px(K.mode.em);
        this.refs.drive = {
            gear: cr.text({ target: 'panel', klass: 'overlay', z: 2, x: K.gear.x, y: K.gear.y, w: K.gear.w, h: hg,
                font: fr.big, size: hg, color: K.gear.color, align: K.gear.align || 'left', max: 4, text: '', visible: false }),
            mode: cr.text({ target: 'panel', klass: 'overlay', z: 2, x: K.mode.x, y: K.mode.y, w: K.mode.w, h: hm,
                font: fr.small, size: hm, color: K.mode.color, align: 'left', max: 16, text: '', visible: false }),
        };
        this.driveShown = { gear: { text: '', visible: false }, mode: { text: '', visible: false } };
    }

    /** Gear and mode (strings or null). Sends only what changes. */
    setDrive(gear, mode) {
        const r = this.refs.drive;
        if (!r) return;
        const one = (k, t) => {
            const sh = this.driveShown[k], vis = !!t;
            if (vis !== sh.visible) { sh.visible = vis; this.cr.set(r[k], { visible: vis }); }
            if (vis && t !== sh.text) { sh.text = t; this.cr.setText(r[k], t); }
        };
        // B5: the mode on the bottom row, before the range; the car shows the gear itself (P / D at the bottom, over the theme)
        if (r.bottom) { this._bottom({ mode: mode || null }); return; }
        if (r.line) { one('line', [gear, mode].filter(Boolean).map((x) => String(x).slice(0, 16)).join('   ')); return; }
        one('gear', gear ? String(gear).slice(0, 4) : '');
        one('mode', mode ? String(mode).slice(0, 16) : '');
    }

    _buildTurn() {
        const cr = this.cr, R = this.v.turn, C = this.C;
        const fr = this._fonts();
        if (!fr) return;
        const fonts = this.fonts, refs = {};
        refs.font_big = fr.big; refs.font_small = fr.small;
        refs.bg = C.bg === false ? null : cr.effect({ target: 'panel', klass: 'overlay', z: 0, x: R.x, y: R.y, w: R.w, h: R.h, fs: S.CHIP_FS, visible: false });
        if (refs.bg) {
            cr.uniform(refs.bg, 'u_size', [R.w, R.h]);
            cr.uniform(refs.bg, 'u_bar', [0, 0, 0, 0]);
            cr.uniform(refs.bg, 'u_bg', [1]);
            cr.uniform(refs.bg, 'u_val', [0, 2, 0, 0]);
            cr.uniform(refs.bg, 'u_color', [1, 1, 1, 1]);
        }
        const A = C.arrow;
        refs.arrow = cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: R.x + A.x, y: R.y + A.y, w: A.w, h: A.h, fs: S.ARROW_FS, visible: false });
        cr.uniform(refs.arrow, 'u_size', [A.w, A.h]);
        cr.uniform(refs.arrow, 'u_color', [1, 1, 1, 1]);
        refs.texts = {};
        Object.keys(C.texts).forEach((k) => {
            const t = C.texts[k], f = fonts[t.font], h = f.px(t.em);
            refs.texts[k] = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x + t.x, y: R.y + t.y, w: t.w, h: h,
                font: refs['font_' + t.font], size: h, color: t.color, align: 'left', max: 48, text: '', visible: false });
        });
        // B5: arrival time, time and km remaining on a single row at the bottom (C.trip, panel coordinates)
        if (C.trip) {
            const P = C.trip, h = fonts[P.font].px(P.em);
            refs.trip = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: P.x, y: P.y, w: P.w, h: h,
                font: refs['font_' + P.font], size: h, color: P.color, align: 'left', max: 48, text: '', visible: false });
        }
        // the row below (B4: above) the card: background, lanes, "then" + small arrow + distance
        const St = C.strip, Th = St.then, y = R.y + St.y, small = fonts.small;
        refs.strip = cr.effect({ target: 'panel', klass: 'overlay', z: 0, x: R.x, y: y, w: R.w, h: St.h, fs: S.CHIP_FS, visible: false });
        cr.uniform(refs.strip, 'u_size', [R.w, St.h]);
        cr.uniform(refs.strip, 'u_bar', [0, 0, 0, 0]);
        cr.uniform(refs.strip, 'u_bg', [1]);
        cr.uniform(refs.strip, 'u_val', [0, 2, 0, 0]);
        cr.uniform(refs.strip, 'u_color', [1, 1, 1, 1]);
        // with 10 px extra on each side, for the "more lanes" dots (lanes centered in the layer)
        refs.lanes = cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: R.x + St.pad - 10, y: y, w: St.cell + 20, h: St.h, fs: S.LANES_FS, visible: false });
        cr.uniform(refs.lanes, 'u_size', [St.cell + 20, St.h]);
        cr.uniform(refs.lanes, 'u_cell', [St.cell, 0.5]);
        refs.thenText = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x, y: y + Th.text.y, w: Th.text.w, h: small.px(Th.text.em),
            font: refs.font_small, size: small.px(Th.text.em), color: [0.54, 0.59, 0.66, 1], align: 'left', max: 8, text: 'then', visible: false });
        refs.thenArrow = cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: R.x, y: y + Th.arrow.y, w: Th.arrow.w, h: Th.arrow.h, fs: S.ARROW_FS, visible: false });
        cr.uniform(refs.thenArrow, 'u_size', [Th.arrow.w, Th.arrow.h]);
        cr.uniform(refs.thenArrow, 'u_color', [1, 1, 1, 1]);
        refs.thenGap = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x, y: y + Th.gap.y, w: Th.gap.w, h: small.px(Th.gap.em),
            font: refs.font_small, size: small.px(Th.gap.em), color: [0.54, 0.59, 0.66, 1], align: 'left', max: 16, text: '', visible: false });
        this.refs.turn = refs;
        this.turnShown = { visible: false, arrow: '', texts: {}, strip: '', lanes: '', thenArrow: '', gap: '', vis: {} };
        // all start hidden
        [refs.bg, refs.arrow, refs.strip, refs.lanes, refs.thenText, refs.thenArrow, refs.thenGap]
            .concat(Object.keys(refs.texts).map((k) => refs.texts[k])).filter((ref) => ref).forEach((ref) => { this.turnShown.vis[ref] = false; });
    }

    /** Shows / hides a card layer, only on change. */
    _vis(ref, on) {
        if (!ref) return;
        const v = this.turnShown.vis;
        if (v[ref] === on) return;
        v[ref] = on;
        this.cr.set(ref, { visible: on });
    }

    /**
     * The row under the card for n lanes (0: none) and "then" (yes / no): its width and where the lanes and the "then"
     * group go. Sent only when the shape changes (rarely: a different lane count, "then" appears / disappears).
     */
    _strip(card) {
        const r = this.refs.turn, sh = this.turnShown, R = this.v.turn, St = this.C.strip, Th = St.then;
        const n = card && card.lanes ? card.lanes.n : 0, then = !!(card && card.then), on = !!card && (n > 0 || then);
        this._vis(r.strip, on);
        this._vis(r.lanes, on && n > 0);
        [r.thenText, r.thenArrow, r.thenGap].forEach((ref) => this._vis(ref, on && then));
        if (!on) return;
        const lw = n * St.cell, tx = St.pad + (n ? lw + St.pad : 0);
        const w = Math.min(St.maxW || R.w, then ? tx + Th.gap.dx + Th.gap.w : tx);
        // centered on the card (B4, B5: the center moves with the text width) or stuck to its left edge
        const x0 = St.center ? Math.round(this._turnCx(card) - w / 2) : R.x;
        const key = n + '|' + then + '|' + x0;
        if (key !== sh.strip) {
            sh.strip = key;
            this.cr.set(r.strip, St.center ? { x: x0, w: w } : { w: w });
            this.cr.uniform(r.strip, 'u_size', [w, St.h]);
            if (n) {
                this.cr.set(r.lanes, St.center ? { x: x0 + St.pad - 10, w: lw + 20 } : { w: lw + 20 });
                this.cr.uniform(r.lanes, 'u_size', [lw + 20, St.h]);
            }
            this.cr.set(r.thenText, { x: x0 + tx });
            this.cr.set(r.thenArrow, { x: x0 + tx + Th.arrow.dx });
            this.cr.set(r.thenGap, { x: x0 + tx + Th.gap.dx });
        }
        if (n) {
            const Ls = card.lanes, lk = Ls.codes.join(',') + '|' + Ls.solid + '|' + Ls.cutL + Ls.cutR;
            if (lk !== sh.lanes) {
                sh.lanes = lk;
                this.cr.uniform(r.lanes, 'u_l0', Ls.codes.slice(0, 4));
                this.cr.uniform(r.lanes, 'u_l1', Ls.codes.slice(4, 8));
                this.cr.uniform(r.lanes, 'u_meta', [Ls.n, Ls.solid, Ls.cutL ? 1 : 0, Ls.cutR ? 1 : 0]);
            }
        }
        if (then) {
            const a = card.then.arrow, ak = [a.mode, a.angle, a.side].join(',');
            if (ak !== sh.thenArrow) { sh.thenArrow = ak; this.cr.uniform(r.thenArrow, 'u_arrow', [a.mode, a.angle, a.side, 0]); }
            if (card.then.gap !== sh.gap) { sh.gap = card.then.gap; this.cr.setText(r.thenGap, card.then.gap); }
        }
    }

    /**
     * The next maneuver (nav.js view().show, null = nothing to show) and the destination (turn.destinationOf), at ~1-2 Hz.
     * Sends only what changed: visibility, the arrow (one uniform), the strings.
     */
    setTurn(m, dest) {
        const r = this.refs.turn;
        if (!r) return null;
        const C = this.C, small = this.fonts.small;
        const card = T.cardView(m, dest, this.now(), (s) => small.width(s, C.texts.road.em), C.texts.road.w);
        const sh = this.turnShown, vis = !!card;
        sh.visible = vis;
        [r.bg, r.arrow, r.trip].concat(Object.keys(r.texts).map((k) => r.texts[k])).forEach((ref) => this._vis(ref, vis));
        if (this.refs.shade && this.v.shade.withCard) this._vis(this.refs.shade, vis);   // 0.8.15: shade only under the card
        this.cardVis = !!vis; this._noPhoneVis();   // 0.8.17: the no-CarPlay text does not sit under the card
        this._strip(card);
        if (!card) return null;
        const a = card.arrow, ak = [a.mode, a.angle, a.side].join(',');
        if (ak !== sh.arrow) { sh.arrow = ak; this.cr.uniform(r.arrow, 'u_arrow', [a.mode, a.angle, a.side, 0]); }
        Object.keys(r.texts).forEach((k) => {
            if (sh.texts[k] === card[k]) return;
            sh.texts[k] = card[k];
            this.cr.setText(r.texts[k], card[k]);
        });
        if (r.trip) {
            const tl = ['eta', 'left', 'km'].map((k) => card[k]).filter(Boolean).join('   ');
            if (sh.trip !== tl) { sh.trip = tl; this.cr.setText(r.trip, tl); }
        }
        if (C.center) this._center(card);
        return card;
    }

    /* Centered card (B5): the top row (arrow + distance / street) and the bottom row (arrival time, time, km)
     * each centered on the card's middle, by text width; sends only the changed positions. */
    /* Center of the block: with `anchor: 'left'` (B5) the block starts at R.x (same edge distance as the speed from
     * the other edge), rows centered relative to each other; otherwise the card's middle. */
    _turnCx(card) {
        const R = this.v.turn, C = this.C, T = C.texts;
        if (!card || C.anchor !== 'left') return R.x + R.w / 2;
        const wd = (k) => (card[k] ? this.fonts[T[k].font].width(card[k], T[k].em) : 0);
        const w1 = T.dist.x + Math.max(wd('dist'), wd('road'));
        const row = ['eta', 'left', 'km'].filter((k) => card[k] && T[k]);
        const w2 = row.reduce((a, k) => a + wd(k), 0) + 28 * Math.max(0, row.length - 1);
        return R.x + Math.max(w1, w2) / 2;
    }

    _center(card) {
        const r = this.refs.turn, C = this.C, T = C.texts;
        const wd = (k) => (card[k] ? this.fonts[T[k].font].width(card[k], T[k].em) : 0);
        const gap1 = T.dist.x - C.arrow.w, textW = Math.max(wd('dist'), wd('road'));
        const cx = this._turnCx(card);
        const x1 = Math.round(cx - (C.arrow.w + gap1 + textW) / 2);
        const pos = { arrow: x1, dist: x1 + C.arrow.w + gap1, road: x1 + C.arrow.w + gap1 + (T.road.x - T.dist.x) };
        const row = ['eta', 'left', 'km'].filter((k) => card[k] && T[k]), G = 28;
        const w2 = row.reduce((a, k) => a + wd(k), 0) + G * Math.max(0, row.length - 1);
        let x2 = Math.round(cx - w2 / 2);
        row.forEach((k) => { pos[k] = x2; x2 += Math.round(wd(k)) + G; });
        const sh = this.turnShown.xs || (this.turnShown.xs = {});
        Object.keys(pos).forEach((k) => {
            if (sh[k] === pos[k]) return;
            sh[k] = pos[k];
            this.cr.set(k === 'arrow' ? r.arrow : r.texts[k], { x: pos[k] });
        });
    }

    _onHost(target, ev) {
        if (target !== 'map') return;
        const inPanel = ev.into === 'panel' && ev.shown !== 0;
        if (this.mapIn && !inPanel) this.leftAt = this.now();
        this.mapIn = inPanel;
        this.tick();
    }

    /** Call every ~1 s (and on every event): closes the window after GRACE_MS without a map. */
    tick() {
        const want = this.phone !== false && this.ready !== false && (this.mapIn || (this.open && this.now() - this.leftAt < GRACE_MS));
        if (want !== this.open) {
            this.open = want;
            this._shape();
            this.emit('window', want);
        }
        if (this.pending && this.now() - this.lastSend >= 1000 / MAX_HZ) this._flush();
        this._clock();
        this._volTick();
        this._mediaVis();
    }


    _shape() {
        const m = this.v.map;
        this.cr.uniform(this.refs.bg, 'u_shape', [m.r, m.vig, L.stripY(this.v), this.open ? 1 : 0]);
    }

    /**
     * The car's values: km/h, rpm (null = unknown). Sends only visible changes, at most MAX_HZ/s.
     */
    setValues(speed, rpm) {
        this.pending = { speed: U.speed(speed, this.u), rpm: rpm };
        if (this.now() - this.lastSend >= 1000 / MAX_HZ) this._flush();
    }

    _flush() {
        const p = this.pending;
        this.pending = null;
        this.lastSend = this.now();
        this._gauge('speed', p.speed);
        this._gauge('rpm', p.rpm);
    }

    /** What gauge k shows for the value: { txt, txt2, frac, known }. */
    _view(k, value) {
        const g = this.v.gauges[k];
        const known = value != null && value >= 0;
        // the displayed step (whole km/h, 100 rpm), so the bar doesn't move without the number changing
        const q = !known ? 0 : k === 'speed' ? Math.round(value) : Math.round(value / 100) * 100;
        return { txt: k === 'speed' ? L.fmtSpeed(value) : L.fmtRpm(value), frac: Math.max(0, Math.min(1, q / g.max)), known: known };
    }

    _gauge(k, value) {
        const g = this.v.gauges[k], r = this.refs[k];
        if (!g) return false;
        const w = this._view(k, value), key = w.txt + '|' + (w.txt2 || '');
        if (this.shown[k] === key) return false;
        this.shown[k] = key;
        const red = g.red == null ? 2 : g.red / g.max;
        if (r.box) this.cr.uniform(r.box, 'u_val', [w.frac, red, w.known ? 1 : 0, g.redBelow || 0]);
        // B5: rpm is also the white line on the slanted map edge (u_rev in BG_FS)
        if (g.slant && this.v.slant) this.cr.uniform(this.refs.bg, 'u_rev', [w.frac, red, w.known ? 1 : 0, g.slant]);
        if (k === 'rpm') this._rpmBar(w, red);
        if (k === 'speed') { this.speedVal = w.known ? value : null; this._speedTint(); }
        // 0.8.31: with no value, "Let's Go" replaces the digits and the label
        const idle = !!r.idle && !w.known;
        if (r.idle && this.idleShown !== idle) {
            this.idleShown = idle;
            this.cr.set(r.idle, { visible: idle });
            r.labels.forEach((lb) => this.cr.set(lb, { visible: !idle }));
        }
        if (r.nums.num) this._text(r.nums.num, idle ? '' : w.txt, g.num.align);
        if (k === 'rpm' && this.refs.info) this._bottom({ rpm: w.known ? value : null });
        if (r.nums.num2) this._text(r.nums.num2, w.txt2, g.num2.align);
        return true;
    }

    _text(ref, txt, align) {
        const e = S.encode(txt);
        this.cr.uniform(ref, 'u_text', e.text);
        this.cr.uniform(ref, 'u_fmt', [e.len, align == null ? 0.5 : align, this.atlas.aspect]);
    }

    stop() {
        if (this.bmw) this.cr.cutout('panel', null, 1);
        if (this.v.free) this.cr.cutout('panel', null, 2);
        this.cr.unhost('map');
        this.cr.close();
    }
}

module.exports = { Theme, GRACE_MS, MAX_HZ };
