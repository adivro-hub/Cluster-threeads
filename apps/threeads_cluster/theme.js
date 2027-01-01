'use strict';
/**
 * theme.js - theme on cluster-render's `panel` target, on top of a ClusterRender client (cluster_render_client.js,
 * MPL-2.0, copied unchanged) or a fake one in tests / preview.
 *
 * What it sends:
 *   - the background: an `effect` layer (BG_FS) over the whole panel: black, with the map window and the bottom BMW strip transparent;
 *   - the speed digits (an `effect`, r8 atlas sent once), its unit image and the rpm line under it;
 *   - the map on the left (slanted M edge), the turn card with a subtle shade (SHADE_FS), the right column (temperatures,
 *     date and time, warnings, bottom row), the BC / media card;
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
const TI = require('./turn_icons');   // 0.31.0: the new turn arrows, drawn as pictures
const M = require('./media');
const J = require('./jpeg');
const U = require('./units');
const I = require('./i18n');
const Car = require('./car');
const Sg = require('./signs');
// 0.22.0: the traffic sign's place (Figma 150:56, where the camera's speed limit was up to 0.8.33): left of the speed
const SIGN = { x: 1468, y: 317, w: 100, h: 100 };
// 0.31.2: the camera's speed limit left of the speed (other layouts; card "None": L.NONE.limit)
const LIMIT = { x: 1468, y: 317, w: 100, ring: 10, em: 36, em3: 30 };
// 0.31.4: a camera sign stays on to LIMIT_MS, then goes away by itself (a map limit stays: steady)
// 0.35.8: it blinks (1 s period) only when the speed goes over it, for LIMIT_OVER_MS ("blincane doar daca am viteza mai
// mare ca limita. Doar 3 secunde"); a new sign no longer blinks
const LIMIT_MS = 10000;
// 0.48.0: over the limit the sign flashes red (a red disc, the number in white, and back) twice a second for ALERT_MS,
// in every layout; the card stays black (0.41-0.47's red card is gone); it stops at once when the speed is under the
// limit again ("bg ramane negru, cercul cu limita devine rosu si palpaie 5 secunde ... daca ... viteza scade sub
// limita, atunci se opreste")
const ALERT_MS = 5000, ALERT_BLINK_MS = 500;

const GRACE_MS = 8000;
/** At most this many value updates per second (the rest are folded into the last one). */
const MAX_HZ = 10;

// 0.20.0: the cards' shadow (Figma 137:4), drawn once into the card image
const CARD_PAD = 36, SHADOW_DY = 10, SHADOW_A = 0.7;
// 0.20.4: from one BC card to the other the old contents go out completely first, then the new come in (the user:
// they overlapped and were slow, 10.12.2026)
const BC_OUT_MS = 120, BC_IN_MS = 150;
const BC_RETRY_MS = 15000;   // 0.23.4: the BC card's image refused: sent again after this
function rrDist(px, py, hw, hh, r) {
    const qx = Math.abs(px) - hw + r, qy = Math.abs(py) - hh + r;
    return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}
function cardShadow(d, W, H, P, C) {
    const cx = P + C.w / 2, cy = P + SHADOW_DY + C.h / 2;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const t = (rrDist(x + 0.5 - cx, y + 0.5 - cy, C.w / 2, C.h / 2, C.r) + 8) / 36;
            if (t >= 1) continue;
            const u = t <= 0 ? 0 : t * t * (3 - 2 * t);
            d[(y * W + x) * 4 + 3] = Math.round(255 * SHADOW_A * (1 - u));
        }
    }
}

/** 0.30.0: B8's BC card (bc) for card "None": L.NONE.bc's card, the wheel dots and the car scaled and moved. */
function noneBc(bc) {
    const N = L.NONE.bc, k = N.k, px = (x) => N.cx + (x - N.src.cx) * k, py = (y) => N.cy + (y - N.src.cy) * k;
    return {
        card: N.card,
        dots: bc.dots.map((d) => [Math.round(px(d[0] + 5) - 5 * k), Math.round(py(d[1] + 5) - 5 * k)]),
        car: { x: px(bc.car.x), y: py(bc.car.y), w: bc.car.w * k, h: bc.car.h * k },
    };
}

/** 0.30.0: the car from above (car_top.js), decoded once; null if it cannot be read. */
let CAR_TOP;
function carTop() {
    if (CAR_TOP === undefined) { try { const t = require('./car_top'); CAR_TOP = J.decode(Buffer.from(t.jpg, 'base64')); } catch (e) { CAR_TOP = null; } }
    return CAR_TOP;
}
/** Its pixels at w x h: the black around it (and in its dark paint) lets the card show through. */
function carTopPixels(img, w, h) {
    const d = J.scaleCrop(img, w, h);
    for (let i = 0; i < d.length; i += 4) d[i + 3] = Math.min(255, Math.max(d[i], d[i + 1], d[i + 2]) * 10);
    return d;
}

/**
 * 0.36.0: G's tyre card (L.G.tyre) as one picture: the black card (top to bottom gradient, round corners, a hairline),
 * a soft light in the middle and the car seen from above on it, lighter where the car is (screen), so its black paint
 * and the black around it disappear into the card.
 */
function gTyrePixels(T, top) {
    const C = T.card, W = C.w, H = C.h, d = Buffer.alloc(W * H * 4), Gl = T.glow, K = T.car, A = T.top, B = T.bottom;
    const ch = K.h, cw = top ? Math.round(ch * top.width / top.height) : 0, cx0 = Math.round(K.cx - cw / 2), cy0 = Math.round(K.cy - ch / 2);
    const car = top ? J.scaleCrop(top, cw, ch) : null;
    for (let y = 0; y < H; y++) {
        const t = y / (H - 1);
        for (let x = 0; x < W; x++) {
            const qx = Math.max(Math.abs(x + 0.5 - W / 2) - (W / 2 - C.r), 0), qy = Math.max(Math.abs(y + 0.5 - H / 2) - (H / 2 - C.r), 0);
            const dist = Math.sqrt(qx * qx + qy * qy) - C.r, cov = Math.min(1, Math.max(0, 0.5 - dist));
            if (cov <= 0) continue;
            const line = Math.min(1, Math.max(0, 1 - Math.abs(dist + 1))) * T.line[3] / 255;
            const ex = (x + 0.5 - Gl.cx) / Gl.rx, ey = (y + 0.5 - Gl.cy) / Gl.ry, e = ex * ex + ey * ey;
            const gl = e < 1 ? (1 - e) * (1 - e) * Gl.a : 0;
            const i = (y * W + x) * 4;
            for (let c = 0; c < 3; c++) {
                let v = (A[c] + (B[c] - A[c]) * t) / 255;
                v = v + (1 - v) * gl * Gl.color[c] / 255;
                if (car && x >= cx0 && x < cx0 + cw && y >= cy0 && y < cy0 + ch) v = 1 - (1 - v) * (1 - car[((y - cy0) * cw + x - cx0) * 4 + c] / 255);
                v = v + (T.line[c] / 255 - v) * line;
                d[i + c] = Math.round(Math.min(1, v) * 255);
            }
            d[i + 3] = Math.round((A[3] + (B[3] - A[3]) * t) * cov);
        }
    }
    return d;
}

/** Alpha 0 left of edge(panel y) (panel x), with a 1 px soft step; ox, oy = the image's place on the panel. */
function cutLeftOf(d, W, H, ox, oy, edge) {
    for (let y = 0; y < H; y++) {
        const e = edge(oy + y + 0.5) - ox;
        for (let x = 0; x < W && x < e + 1; x++) {
            const f = Math.min(1, Math.max(0, x + 0.5 - e));
            const i = (y * W + x) * 4 + 3;
            d[i] = Math.round(d[i] * f);
        }
    }
}

class Theme extends EventEmitter {
    /**
     * cr   : ClusterRender (or fake) - not yet connected
     * opts : { art: { digitAtlas, label } (art.js), log, now: () => ms, units: 'metric' | 'uk' | 'us', lang: 'en' | 'ro',
     *          car: car.js pick() or null (0.19.0, the car picture), timers: false = no animation timer (tests call carStep) }
     */
    constructor(cr, opts) {
        super();
        const o = opts || {};
        this.cr = cr;
        // 0.12.0: the units shown (setting "Units"): the car's metric values converted for display only
        this.u = U.of(o.units, o.pressure, o.cons);
        this.tyreTemperature = o.tyreTemperature === 'C' || o.tyreTemperature === 'F' ? o.tyreTemperature : null;
        T.setUnits(this.u.id);
        // 0.17.0: the language of the texts (setting "Language", i18n.js)
        this.lang = I.of(o.lang);
        T.setLang(this.lang);
        this.tr = (s) => T.thai(I.tr(this.lang, s));   // 0.21.0: Thai marks placed (turn.thai)
        this.v = U.labels(L.B8, this.u);
        this.C = L.turnCard(this.v);
        // 0.27.0: the round card (setting "Turn and music card", B8 only): the turn and the song in one disc
        this.cardStyle = o.cardStyle === 'classic' || o.cardStyle === 'none' || o.cardStyle === 'g' || o.cardStyle === 'card' ? 'classic' : 'round';
        // 0.29.0: "None": no turn card of ours (the phone's own on the sharp map, further right); the song on the right
        // 0.42.0: 'card' (Map Part): B8 "None" with G's turn card on the map ("Foloseste indicatiile asa cum sunt in harta full")
        this.noCard = (o.cardStyle === 'none' || o.cardStyle === 'g' || o.cardStyle === 'card') && o.sharpMap !== 'off';
        this.partCard = this.noCard && o.cardStyle === 'card';
        // 0.33.0: layout G ("2027 (test)"): card "None" with its pieces moved (layout.js G, gView), the map on the whole panel
        this.g = this.noCard && o.cardStyle === 'g';
        // 0.49.0: layout "Circle" (layout.js GC): G's map and band, the turn in a round badge on the left
        // 0.49.0: Part + turn card: the turn in a circle on the M stripes (layout.js GC.part)
        this.circle = this.noCard && o.cardStyle === 'card';
        const GP = L.GC.part;
        this.circleAt = { x: GP.cx - GP.d / 2, y: GP.cy - GP.d / 2, d: GP.d };
        this.noneBare = this.partCard ? false : o.noneBare;
        this.NS = this.g ? L.G : L.NONE;
        if (this.circle) this.NS = Object.assign({}, L.NONE, { limit: L.GC.limit });   // 0.49.1: 35 px from the circle and from the speed
        this.dayLook = o.cardDay === 'day';
        if (this.g && o.cardDay === 'day') {
            // 0.39.0: the day look: the song (artist, title, time) and the volume black on the phone's light map
            // ("Textul la melodie, nu e negru")
            const SG = L.G.song, B = [0, 0, 0, 1];
            this.NS = Object.assign({}, L.G, { song: Object.assign({}, SG, { artist: Object.assign({}, SG.artist, { color: B }),
                title: Object.assign({}, SG.title, { color: B }), time: Object.assign({}, SG.time, { color: B }) }),
                vol: Object.assign({}, L.G.vol, { color: B }) });
        }
        if (this.noCard) { this.v = Object.assign({}, L.noneView(this.v), { map: L.cardPosMap('b8', o.cardPos) }); this.aaGuides = true; this.cardOff = true; this.etaOff = true;
            this.C = L.gTurnCard(); this.v = Object.assign({}, this.v, { turn: L.GCARD.turn });   // 0.30.2: shown with CarPlay
            if (this.partCard) { const T = L.GCARD.turn; this.C = L.gBlueCard(T.x, T.y, L.G.cardTR.w, o.cardDay === 'day'); this.v = Object.assign({}, this.v, { turn: this.C.turn }); }
            // 0.49.0: Part + turn card: the circle on the stripes, the car further left (CarPlay); 0.49.2: Android Auto (its
            // own card, ours off) keeps Part + song's map, b8wl: its card whole by the stripes
            if (this.partCard) { this.gPhone = o.gPhone || null; this.v = Object.assign({}, this.v, { map: this._partMap(this.gPhone) }); }
            // 0.49.2: the speed's digits smaller beside the circle (GC.speed: right edge and middle kept), "km/h" under them
            if (this.partCard) {
                const sp = this.v.gauges.speed, H = L.GC.speed.h, ny = Math.round(sp.num.y + (sp.num.h - H) / 2), dy = ny + H - (sp.num.y + sp.num.h);
                this.v = Object.assign({}, this.v, { gauges: Object.assign({}, this.v.gauges, { speed: Object.assign({}, sp, {
                    box: Object.assign({}, sp.box, { y: ny, h: H }), num: Object.assign({}, sp.num, { y: ny, h: H }),
                    label: sp.label ? Object.assign({}, sp.label, { y: sp.label.y + dy + 6 }) : sp.label }) }) });
            }
            // 0.49.2: by day the map's vignette (110 px to black at the stripes and at the bottom) a dark grey band on the
            // light map ("pe alb, umbra aceea ... este prea inchisa si vizibila"): a short one
            if (this.noCard && !this.g && this.dayLook) this.v = Object.assign({}, this.v, { map: Object.assign({}, this.v.map, { vig: 12 }) });
            // preview only (o.slantX): the slanted edge further left, a bigger right part
            if (o.slantX) {
                const d = this.v.slant.x - o.slantX, M0 = this.v.media, B0 = M0.bg;   // the map narrower, the cover wider by d
                this.v = Object.assign({}, this.v, { slant: Object.assign({}, this.v.slant, { x: o.slantX }), map: Object.assign({}, this.v.map, { w: this.v.map.w - d }),
                    media: Object.assign({}, M0, { bg: Object.assign({}, B0, { x: B0.x - d, w: B0.w + d, iw: Math.round((B0.w + d) / 2) }) }) });
            }
            if (o.gCenter) this.C = L.gCardCentered();   // preview only: every row centred on the card's axis
            if (this.g) { this.gM = o.gM || 'off';   /* 0.35.0: no M stripes (removed in the user's Figma 315:60) */ this.gPhone = o.gPhone || null; this.v = L.gView(this.v, o.gTemp, this.gPhone); this.C = L.gModuleCard(this.gM === 'left' ? -L.G.m.left.shift : 0);   // 0.33.2: the M stripes left of the tower by default ('top' / 'band' / 'off' for previews)

                // 0.34.0: the turn card top right, B8's colours (o.gCard 'module': the 0.33 module left of the tower)
                this.gSide = o.gSide !== false;   // 0.35.5: the right strip by default (o.gSide false: the band of 0.35.4, previews)
                if (this.gSide) this.v = L.gSideView(this.v);   // 0.35.5: the right strip; the card as below
                if ((o.gCard || 'tr') === 'tr') { const T = Object.assign({}, L.G.cardTR, o.gCardTR || {}); this.C = o.gCardBlue === false ? L.gCardAt(T.k, T.x, T.y) : L.gBlueCard(T.x, T.y, T.w, o.cardDay === 'day'); }   // 0.35.0: the Android Auto-like blue card
                this.v = Object.assign({}, this.v, { turn: this.C.turn });
 }
            // preview only (o.gPos { x, y }): the CarPlay card elsewhere, e.g. on the right left of the speed
            if (o.gPos) { const P = o.gPos; this.C = P.clean ? L.gCardClean(P.x, P.y) : P.stack ? L.gCardStack(P.x, P.y) : L.gCardAt(P.k || 1, P.x, P.y); this.v = Object.assign({}, this.v, { turn: this.C.turn });
                const re = P.rpmX || P.x + this.C.bg.w + 25, rb = this.v.rpmBar;   // the rpm line starts right of the card
                if (re > rb.x) this.v = Object.assign({}, this.v, { rpmBar: Object.assign({}, rb, { x: re, w: rb.x + rb.w - re }) }); }
}
        this.sharp = o.sharpMap !== 'off';   // 0.28.0: setting "Sharp map (5 GHz)": the map layout at the map's size
        if (this.round) {
            this.v = Object.assign({}, this.v, { turn: Object.assign({}, this.v.turn, this.v.round.turn) });
            this.C = L.roundTurnCard(this.v);
        }
        this.art = o.art || require('./art');
        this.mapLook = L.withFree(o.mapStyle === 'custom' ? L.customLook(o.look) : L.MAP_LOOKS[o.mapStyle] || null, o.lookFree === 'on');   // 0.26.6: off ("Nu e bine, scoate", 27.12.2026): no setting, never sent   // 0.26.0: setting "Map style"
        // 0.24.9: the font (art.useFont): Noto by default; the circles ask Inter, Thai stays on Noto (Inter has no Thai)
        if (this.art.useFont) this.font = this.art.useFont(I.of(o.lang) !== 'th' ? o.font || 'inter' : 'noto');   // 0.26.6: Inter in every layout
        this.log = o.log || { info() {}, warn() {} };
        this.now = o.now || Date.now;
        this.refs = {};
        this.open = false;
        this.mapIn = false;
        // 0.19.0: the car picture (car.js): what to show, what is shown, whether the start entry played
        this.car = o.car || null;
        this.carSt = null;
        this.carDone = false;
        this.timers = o.timers !== false;
        this.fades = {}; this.ops = {}; this.fadeTick = null;   // 0.20.0: opacity fades (_fade)
        this.leftAt = 0;
        this.hosting = null;
        this.quarantine = '';
        this.shown = {};
        this.pending = null;
        this.lastSend = 0;
        this.sideShown = false;
        this.bcWant = 0;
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
        // the shader's options for the earlier layouts stay off (BG_FS is the one tried in the car: unchanged):
        // u_hole / u_holer = a round window onto the BMW trip computer, u_rev = rpm on the M edge, u_opt = black outline
        cr.uniform(bg, 'u_hole', [0, 0, 0, 0]);
        cr.uniform(bg, 'u_holer', [0]);
        // slanted map edge with the M stripes; black to its right
        cr.uniform(bg, 'u_slant', L.slantU(v));
        cr.uniform(bg, 'u_rev', [0, 0, 0, 0]);
        // the `free` zone of the BMW strip stays clear (transparent background; the cutout below removes the map)
        const f = v.free;
        cr.uniform(bg, 'u_hole2', [f.x, f.y, f.w, f.h]);
        cr.uniform(bg, 'u_opt', [0, 0, 0, 0]);
        // the BMW strip (mode, P) shows through all panel layers (hosted map included): PROTOCOL.md "Cut-outs"
        cr.cutout('panel', { x: f.x, y: f.y, w: f.w, h: f.h }, 2);
        this.refs.bg = bg;
        if (this.g) this._buildG();
        this._shape();

        Object.keys(v.gauges).forEach((k) => {
            // speed: digits, "km/h", "Let's Go" with no value; rpm: no layer of its own (the line under the speed, rpmBar)
            const g = v.gauges[k], r = { num: null };
            const n = g.num;
            if (n) {
                r.num = cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: n.x, y: n.y, w: n.w, h: n.h, fs: S.DIGITS_FS });
                cr.bind(r.num, 'u_font', font);
                cr.uniform(r.num, 'u_size', [n.w, n.h]);
                cr.uniform(r.num, 'u_color', n.color || [1, 1, 1, 1]);
            }
            // the unit ("km/h"): a small image sent once
            r.labels = (g.label ? [g.label] : []).map((lb) => {
                const ref = cr.image({ target: 'panel', klass: 'overlay', z: 2, x: lb.x, y: lb.y, w: lb.w, h: lb.h, iw: lb.w, ih: lb.h, fps: 1 });
                cr.pixels(ref, null, this.art.label(lb.text, lb.w, lb.h, lb.color, lb.align));
                return ref;
            });
            if (g.idle && this._fonts()) {
                const I = g.idle, h = this.fonts.small.px(I.em);
                r.idle = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: I.x, y: I.y, w: I.w, h: h, font: this._fonts().small,
                    size: h, color: I.color, align: I.align || 'right', max: 16, text: I.text, visible: false });
            }
            this.refs[k] = r;
            this._gauge(k, null);
        });

        // 0.26.6: no shade under the turn card ("Nu mai vreau umbra de la indicatie", 28.12.2026); layouts can ask for
        // it again with shade.on
        if (v.shade && v.shade.on) {
            const sd = v.shade;
            this.refs.shade = cr.effect({ target: 'panel', klass: 'overlay', z: 0, x: sd.x, y: sd.y, w: sd.w, h: sd.h, fs: S.SHADE_FS,
                visible: !sd.withCard });
            cr.uniform(this.refs.shade, 'u_size', [sd.w, sd.h]);
            cr.uniform(this.refs.shade, 'u_alpha', [sd.a]);
        }
        this._buildTurn();
        this._buildBottom();
        this._buildTemps();
        this._buildRpmBar();
        this._buildClock(); this._clock();
        // 0.35.5: G has no BC cards ("scoatem cardurile BC ... le vom gandi in alta parte"); 0.36.0: only the tyre card
        if (this.g) this._buildGTyre(); else if (this.circle) this._buildCircleBc(); else this._buildBc();
        this._buildNoPhone();
        this._buildWarn();
        // (0.23.2: the side camera window is built on the first signal, not here: see setSide)

        cr.host('panel', L.hostOpts(v, true, null, this.mapLook, this.sharp));
        // 0.24.5: the map's real size from the service's hello (Maps on cluster may give another than 1088 x 480): the
        // crop again for it, at each (re)connect
        this.mapSrc = null;
        cr.on('ready', () => {
            this._mapSize(cr.targets);
            if (this.mapLook) this.log.info('map style: ' + (cr.hostLook ? 'sent (the service has host_look)' : 'this cluster-render has no host_look: the map as it is'));
        });
        cr.on('host', (target, ev) => this._onHost(target, ev));
        cr.on('hosting', (target, ev) => {
            if (target !== 'map') return;
            this.hosting = { state: ev.state, reason: ev.reason || '' };
            this.log.info(ev.state === 'live' ? 'map: our host is live' : 'map: our host is waiting: ' + (ev.reason || '?'));
            this.emit('hosting', this.hosting);
        });
        // 0.23.4: the BC card's image refused (cluster-render's pixel memory full at the first BC press): sent again later,
        // instead of the pressure / consumption texts over the map until a restart (a user's photo, 25.12.2026)
        cr.on('refused', (op, ref, reason) => {
            const b = this.refs.bc;
            if (!b || !b.card || ref !== b.card) return;
            this.log.warn('BC card refused (' + op + ': ' + (reason || '?') + '): sent again in ' + BC_RETRY_MS / 1000 + ' s');
            this.bcCardBad = true;
            this._bcRetry();
        });
        cr.on('quarantine', (reason) => {
            this.quarantine = reason || '';
            if (reason) this.log.warn('cluster-render is keeping us aside (loss guard): ' + reason);
            this.emit('quarantine', this.quarantine);
        });
        return this;
    }

    /**
     * 0.33.6: G: the phone kind seen ('carplay' / 'aa'): its map layout named in the host (the phone takes it at its next
     * connection). Returns true when it changed.
     */
    /** 0.49.2: Part's map for the phone kind: CarPlay the circle's (the car further left), Android Auto b8wl (its card). */
    _partMap(kind) { return Object.assign({}, this.v.map, { layout: kind === 'aa' ? L.cardPosMap('b8', 'left').layout : L.PART_CIRCLE_MAP }); }

    setGPhone(kind) {
        if (!(this.g || this.partCard) || !kind || kind === this.gPhone) return false;
        this.gPhone = kind;
        this.v = Object.assign({}, this.v, { map: this.g ? L.gMap(kind) : this._partMap(kind) });
        this.cr.host('panel', L.hostOpts(this.v, true, this.mapSrc || null, this.mapLook, this.sharp));
        this.log.info((this.g ? 'G' : 'Part') + ': map layout ' + this.v.map.layout.name + ' for ' + kind + ' (from its next connection)');
        return true;
    }

    /** 0.24.5: the hello's targets: the map's size; a new one re-sends our host with the crop for it. */
    _mapSize(targets) {
        const sz = L.mapSize(targets), k = sz ? sz.w + 'x' + sz.h : '';
        if (k === (this.mapSrc ? this.mapSrc.w + 'x' + this.mapSrc.h : '')) return;
        this.log.info('map: ' + (k || 'no size in the hello (' + String(targets || '').slice(0, 80) + ')') + ', crop ' +
            JSON.stringify(L.hostOpts(this.v, true, sz, this.mapLook, this.sharp)).replace(/"/g, ''));
        if (!sz) return;
        this.mapSrc = sz;
        if (sz.w === L.MAP_SRC.w && sz.h === L.MAP_SRC.h) return;   // as sent at build
        this.cr.host('panel', L.hostOpts(this.v, true, sz, this.mapLook, this.sharp));
    }

    /*
     * Turn card + ETA: arrow (ARROW_FS), distance and street text layers and the arrival-time row (PROTOCOL.md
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
            if (f.slots) this._cjkSlots(a, f.slots);
        });
        this.fontRefs = refs;
        return refs;
    }

    /**
     * 0.22.15: Chinese / Japanese in any text of the small font (song, artist, street, warnings): each setText goes
     * through cjk.Slots, which draws the characters into the font's empty cells (one pixels update) and swaps them for
     * the cells' code points. A theme started again takes cr.setText over with its own atlas.
     */
    _cjkSlots(asset, slots) {
        const cr = this.cr, CJK = require('./cjk'), sl = new CJK.Slots(slots.cells);
        const set0 = cr._setText0 || cr.setText;
        cr._setText0 = set0;
        cr.setText = (ref, text) => {
            const m = sl.map(ref, text);
            if (m.rects) cr.pixels(asset, m.rects, m.px);
            return set0.call(cr, ref, m.text);
        };
        this.cjk = sl;
    }

    /** Average consumption (l/100 km, null = unknown): bottom row and the BC consumption card. Sends only on change. */
    setCons(avg) {
        this._bottom({ cons: avg });
        if (this.bcState) { this.bcState.cons = avg; this._bcTexts(); }
    }

    /** The bottom-right row (rpm in thousands, range, tank, average consumption), right-aligned, in the font and color
     *  of the left row (ETA, time and km remaining). */
    _buildBottom() {
        const fr = this._fonts();
        if (!fr) return;
        const K = this.v.info, h = this.fonts.small.px(K.em);
        if (K.side2) {
            // 0.35.5 (G's strip): one value per row, centred, a grey label under each; colour layers where it changes
            const S = L.G.side, hv = this.fonts.small.px(S.rowEm), hl = this.fonts.small.px(S.labelEm);
            const T = (y, size, color, text) => this.cr.text({ target: 'panel', klass: 'overlay', z: 2, x: S.x, y: y, w: S.w, h: size,
                font: fr.small, size: size, color: color, align: 'center', max: 16, text: text || '', visible: false });
            const W = [1, 1, 1, 1], BL = [0.31, 0.64, 1, 1], YE = [1, 0.80, 0.10, 1], RE = [0.93, 0.18, 0.15, 1];
            const rows = {};
            S.rows.forEach((R) => {
                // the oil white / blue / red; the range and the fuel white / red (layers: the car takes 64); labels: in the strip
                const cols = R.k === 'oil' ? [W, BL, RE] : R.k === 'range' || R.k === 'tank' ? [W, YE, RE] : [W];   // (no BC cards in G: layers to spare)
                rows[R.k] = { v: cols.map((c) => T(R.y, hv, c)), label: null, shown: '', lvl: 0 };
            });
            this.refs.info = { side: rows };
            this.bot = { range: null, rpm: null, cons: null, tank: null, soc: null, text: '', parts: null, warn: null };
            return;
        }
        const mk = (color) => this.cr.text({ target: 'panel', klass: 'overlay', z: 2, x: K.right - 700, y: K.y, w: 700, h: h,
            font: fr.small, size: h, color: color || K.color, align: 'right', max: 48, text: '', visible: false });
        // 0.8.14: what comes before the range, the range and what follows it in their own layers (right-aligned, side by
        // side); the range in three layers (white, yellow, red), only the matching one is visible (no color change on a layer)
        this.refs.info = { text: mk(), mid: [mk(), mk(K.rangeWarn.yellow), mk(K.rangeWarn.red)], post: mk() };
        if (K.stack) this.refs.info.post2 = mk();   // 0.35.0: one value per row: the tank and the consumption apart
        // 0.35.0 (G): the oil temperature in the tank's place, in three layers: white (normal), blue (cold), red (too hot)
        if (K.oilTank) this.refs.info.oil = [mk(), mk([0.31, 0.64, 1, 1]), mk([0.93, 0.18, 0.15, 1])];
        this.bot = { range: null, rpm: null, cons: null, tank: null, soc: null, text: '', parts: null, warn: null };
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
        if (K.oilTank && r.oil && !K.stack) {
            // 0.35.0 (G): rpm, range, the oil temperature (its colour layer), the consumption; right-aligned at K.right
            const ot = b.oilText || '', lv = b.oilLvl || 0, oT = old.oilT || '', oL = old.oilL || 0, sepW = wd('   '), gapW = wd('  ');
            let oilR, midR2, preR2;
            if (p.mid) { oilR = K.right - (p.post ? wd(p.post) + sepW : 0); midR2 = oilR - (ot ? wd(ot) + gapW : 0); preR2 = midR2 - wd(p.mid) - wd(p.preSep); }
            else { preR2 = K.right; oilR = K.right - (p.pre ? wd(p.pre) + gapW : 0); midR2 = oilR; }
            set(r.text, p.pre, old.pre, preR2, 'xPre');
            r.mid.forEach((ref, i) => set(ref, i === warn ? p.mid : '', i === old.warn ? old.mid : '', midR2, 'xMid' + i));
            set(r.post, p.post, old.post, K.right, 'xPost');
            r.oil.forEach((ref, i) => set(ref, i === lv ? ot : '', i === oL ? oT : '', oilR, 'xOil' + i));
            b.parts = { pre: p.pre, mid: p.mid, post: p.post, warn: warn, oilT: ot, oilL: lv };
            return;
        }
        if (K.stack) {
            // 0.35.0 (G's strip): one value per row, right-aligned at K.right, from K.y down by K.stack px; empty rows skipped
            const ps = String(p.post || '').split(/\s{2,}/), rows = [['pre', p.pre], ['mid', p.mid], ['post', ps[0] || ''], ['post2', ps.slice(1).join(' ')]];
            // 0.35.5: with the oil in the tank's place (G), its coloured row before the consumption
            if (K.oilTank && r.oil) rows.splice(2, 0, ['oil', b.oilText || '']);
            const oldPs = String(old.post || '').split(/\s{2,}/), olds = { pre: old.pre, mid: old.mid, post: oldPs[0] || '', post2: oldPs.slice(1).join(' ') };
            let row = 0;
            rows.forEach((e) => {
                const k = e[0], t = e[1], y = K.y + row * K.stack;
                if (t) row++;
                const refs = k === 'mid' ? r.mid.map((ref, i) => [ref, i === warn ? t : '', i === old.warn ? olds.mid : '', 'yMid' + i])
                    : k === 'oil' ? r.oil.map((ref, i) => [ref, i === (b.oilLvl || 0) ? t : '', i === (old.oilL || 0) ? old.oilT || '' : '', 'yOil' + i])
                    : [[k === 'pre' ? r.text : r[k], t, olds[k], 'y' + k]];
                refs.forEach((q) => {
                    if (q[1] && b[q[3]] !== y) { b[q[3]] = y; this.cr.set(q[0], { y: y }); }
                    set(q[0], q[1], q[2], K.right, 'x' + q[3]);
                });
            });
            b.parts = { pre: p.pre, mid: p.mid, post: p.post, warn: warn, oilT: b.oilText || '', oilL: b.oilLvl || 0 };
            return;
        }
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
        if (r.side) { this._side(b); return; }   // 0.35.5
        const u = this.u, ru = U.dist(b.range, u), cu = U.cons(b.cons, u), un = { dist: u.dist, cons: u.cons };
        // 0.35.0 (G): the oil temperature ("52°") in the tank's place
        // 0.35.0 (G): the oil temperature ("52°") in the tank's place, coloured by oilBar's limits (cold < 70, hot >= 130)
        const OK = this.v.info.oilTank || this.v.info.gauges, OT = this.v.temps.oil, hasO = this.v.info.oilTank && !this.v.info.gauges && b.oil != null && isFinite(b.oil);
        if (this.v.info.gauges) this._gGauges(b);   // 0.35.5: the tank and the oil upright
        b.oilText = hasO ? Math.round(U.temp(b.oil, u)) + '°' : ''; b.oilLvl = hasO ? (b.oil < OT.cold ? 1 : b.oil >= OT.hot ? 2 : 0) : 0;
        // 0.49.2 (Part, BC step 2: "sa se schimbe cifrele din dreapta jos"): the instant consumption in the average's
        // place, as G's strip writes it ("6.8 l", standing "0.9 l/h"); a longer unit reached BMW's COMFORT / P hole
        const ci = this.consInst ? U.inst(this.instCons, u) : null;
        const inst = this.consInst ? (ci ? L.fmtInst(ci) + (ci.u === 'l/h' || ci.u === 'gal/h' ? '' : ' ' + u.cons) : '--') : null;
        const t = L.bottomText(ru, b.rpm, cu, OK ? null : b.tank, un, b.soc, inst) + (OK ? '|' + b.oilText + b.oilLvl : '');
        const w = L.rangeWarn(b.range);
        if (t === b.text && w === b.warn) return;
        b.text = t; b.warn = w;
        const parts = L.bottomParts(ru, b.rpm, cu, OK ? null : b.tank, un, b.soc, inst);
        if (this.v.info.noUnit && parts.mid) parts.mid = parts.mid.replace(/\s*\S+$/, '');   // "611" (0.35.5)
        this._bottomSplit(parts, w);
    }

    /**
     * 0.35.5: the strip's picture: black, a hairline on its left, the rows' grey labels (drawn in it: 5 layers fewer).
     * 0.35.11: batt (a hybrid's battery in the consumption's row): "E" under it in place of "avg" (the Thai 330e).
     */
    _gStrip(batt) {   // batt: '' (avg), 'batt' (a hybrid's E, also true), 'inst' (0.44.0)
        const G = L.G, S = G.side, Canvas = this.art.Canvas || require('./art').Canvas, full = !!S.rows, sh = full ? 720 : 4;
        if (!this.gStripRef || this.gStripBatt === batt) return;
        this.gStripBatt = batt;
        const sc = new Canvas(S.w, sh);
        sc.fillRect(0, 0, S.w, sh, S.color); sc.fillRect(0, 0, 1, sh, S.line);
        if (full && this.art.drawTextIn) {
            const lc = '#' + S.label.slice(0, 3).map((c) => ('0' + Math.round(c * 255).toString(16)).slice(-2)).join('');
            S.rows.forEach((R) => {
                if (!R.label) return;
                const t = R.k === 'range' ? (this.u && this.u.dist) || R.label : R.k === 'cons' && batt === 'inst' ? 'inst' : R.k === 'cons' && batt ? 'E' : R.label;
                this.art.drawTextIn('inter', sc, t, S.w / 2, R.y + S.labelDy + Math.round(S.labelEm * 0.95), S.labelEm, lc, 'center');
            });
        }
        this.cr.pixels(this.gStripRef, null, Buffer.from(sc.d.buffer, sc.d.byteOffset, sc.d.length));
    }

    /** 0.35.5 (G's strip, the user's Figma 326:60): the rows' values and their colour layers; labels with their values. */
    _side(b) {
        const rows = this.refs.info.side, u = this.u, O = this.v.temps.oil;
        const ok = (x) => x != null && isFinite(x);
        const inst = !!this.consInst && !ok(b.soc);   // 0.44.0: the instant one, "inst" under it
        this._gStrip(ok(b.soc) ? 'batt' : inst ? 'inst' : '');
        const cu = U.cons(b.cons, u), ru = U.dist(b.range, u), ci = inst ? U.inst(this.instCons, u) : null;
        const val = {
            ext: L.fmtTemp(U.temp(b.ext, u), this.v.temps.ext.unit),
            rpm: ok(b.rpm) ? (Math.round(b.rpm / 100) / 10).toFixed(1) : '',
            oil: ok(b.oil) ? Math.round(U.temp(b.oil, u)) + '°' : '',
            cons: ok(b.soc) ? Math.round(b.soc) + '%' :   /* 0.35.11: "100%", "E" under it */ inst ? (ci ? L.fmtInst(ci) + (ci.u === 'l/h' || ci.u === 'gal/h' ? '' : ' ' + u.cons) : '--') : ok(cu) ? (u.cons !== 'l' ? String(Math.round(Math.min(cu, 999))) : L.fmtCons(cu, null)) + ' ' + u.cons : '',
            range: ok(ru) ? String(Math.round(ru)) : '',
            tank: ok(b.tank) ? Math.round(b.tank) + '%' : '',
        };
        const lvl = {
            oil: ok(b.oil) ? (b.oil < O.cold ? 1 : b.oil >= O.hot ? 2 : 0) : 0,
            range: L.rangeWarn(b.range),   // yellow under 100 km, red under 50
            tank: L.rangeWarn(b.range),   // 0.35.7: the range's colour ("fuel ... aceeasi culoare cu km")
        };
        Object.keys(rows).forEach((k) => {
            const R = rows[k], t = val[k] || '', l = lvl[k] || 0;
            if (t === R.shown && l === R.lvl) return;
            R.v.forEach((ref, i) => {
                const on = !!t && i === Math.min(l, R.v.length - 1), was = !!R.shown && i === Math.min(R.lvl, R.v.length - 1);
                if (on !== was) this.cr.set(ref, { visible: on });
                if (on && t !== R.shown) this.cr.setText(ref, t);
                else if (on && !was) this.cr.setText(ref, t);
            });
            if (R.label && (!!t) !== (!!R.shown)) this.cr.set(R.label, { visible: !!t });
            R.shown = t; R.lvl = l;
        });
    }

    /** 0.35.5 (G's strip): the tank (white; yellow under 20 %, red under 10 %) and the oil (oilBar's colours) upright. */
    _gGauges(b) {
        const R = this.refs.g, GG = L.G.side.gauges;
        if (!R || !R.tank) return;
        const Canvas = this.art.Canvas || require('./art').Canvas, sh = this.gGaugeShown || (this.gGaugeShown = {});
        const draw = (ref, key, frac, col) => {
            const k = frac == null ? '' : Math.round(frac * GG.h) + ':' + col.join(',');
            if (k === sh[key]) return;
            if ((k !== '') !== ((sh[key] || '') !== '')) this.cr.set(ref, { visible: k !== '' });
            sh[key] = k;
            if (!k) return;
            const cv = new Canvas(GG.w, GG.h), fh = Math.round(frac * GG.h);
            cv.clear([0, 0, 0, 0]); cv.roundRect(0, 0, GG.w, GG.h, GG.r, GG.back);
            if (fh > 0) cv.roundRect(0, GG.h - fh, GG.w, fh, Math.min(GG.r, fh / 2), col);
            this.cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        };
        const t = b.tank != null && isFinite(b.tank) ? Math.max(0, Math.min(100, b.tank)) : null;
        draw(R.tank, 'tank', t == null ? null : t / 100, t == null ? [255, 255, 255, 255] : t < 10 ? [237, 46, 38, 255] : t < 20 ? [255, 204, 26, 255] : [255, 255, 255, 255]);
        const O = this.v.temps.oil, ob = L.oilBar(b.oil, O);
        draw(R.oil, 'oil', ob.known ? Math.max(0.04, ob.frac) : null, b.oil < O.cold ? [79, 163, 255, 255] : b.oil >= O.hot ? [219, 51, 43, 255] : [255, 255, 255, 255]);
    }

    /** 0.23.2: the high-voltage battery's charge (percent, null = none): on the bottom row in the consumption's place. */
    setSoc(pct) { this._bottom({ soc: pct == null || !isFinite(pct) ? null : pct }); }

    /** Fuel tank (percent, null = unknown): next to the range, on the bottom row. */
    setTank(pct) { this._bottom({ tank: pct == null ? null : pct }); }

    /** Remaining range (km, null = unknown). Sends only on change. */
    setRange(km) {
        this.rangeKm = km == null || !isFinite(km) ? null : km;   // 0.43.0: for the range at arrival
        this._bottom({ range: km == null ? null : km });
        if (this.bcState) { this.bcState.range = km == null ? null : km; this._bcTexts(); }
    }

    /** Outside temperature (text, bottom row font, right-aligned) and the oil line (BAR_FS) under it; hidden until a
     *  value arrives. */
    _buildTemps() {
        const fr = this._fonts();
        const cr = this.cr, T = this.v.temps, O = T.oil, refs = {};
        if (fr && !T.ext.off) {   // 0.35.5: G's strip shows it on its rows
            const E = T.ext, h = this.fonts.small.px(E.em);
            refs.ext = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: E.right - E.w, y: E.y, w: E.w, h: h,
                font: fr.small, size: h, color: E.color, align: 'right', max: 8, text: '', visible: false });
        }
        if (!O.off) {   // 0.35.0: G has no oil line (the oil temperature on the band)
            refs.oil = cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: O.x, y: O.y, w: O.w, h: O.h,
                fs: S.BAR_FS, visible: false });
            cr.uniform(refs.oil, 'u_size', [O.w, O.h]);
            cr.uniform(refs.oil, 'u_val', [0, 0, 0, 0]);
            cr.uniform(refs.oil, 'u_color', [0.31, 0.64, 1, 1]);
        }
        this.refs.temps = refs;
        this.tempShown = { ext: '', oil: '' };
    }

    /** Temperatures (degrees C, null = unknown): outside and oil. Sends only what changes. */
    setTemps(ext, oil) {
        const r = this.refs.temps;
        if (!r) return;
        const sh = this.tempShown, t = L.fmtTemp(U.temp(ext, this.u), this.v.temps.ext.unit);
        if (r.ext && t !== sh.ext) {
            if ((t !== '') !== (sh.ext !== '')) this.cr.set(r.ext, { visible: t !== '' });
            if (t) this.cr.setText(r.ext, t);
            sh.ext = t;
        }
        // 0.35.0 (G): the oil temperature in the bottom row, in the tank's place
        if (this.v.info && this.v.info.side2) this._bottom({ ext: ext, oil: oil });   // 0.35.5: on the strip's rows
        else if (this.v.info && (this.v.info.oilTank || this.v.info.gauges)) this._bottom({ oil: oil });
        if (!r.oil) return;
        const b = L.oilBar(oil, this.v.temps.oil), k = b.known ? Math.round(b.frac * 200) + ':' + b.color.join(',') : '';
        if (k !== sh.oil) {
            if ((k !== '') !== (sh.oil !== '')) this.cr.set(r.oil, { visible: k !== '' });
            if (k) { this.cr.uniform(r.oil, 'u_val', [b.frac, 1, 1, 0]); this.cr.uniform(r.oil, 'u_color', b.color); }   // fills from the right
            sh.oil = k;
        }
    }

    /** rpm as a horizontal line under the speed (BAR_FS): white, red from `red`; hidden while unknown. */
    _buildRpmBar() {
        if (this.v.rpmBar.off) return;   // 0.35.0: G has none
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
        if (k) { this.cr.uniform(ref, 'u_val', [w.frac, 1, 1, 0]); this.cr.uniform(ref, 'u_color', hot ? [0.86, 0.20, 0.17, 1] : [1, 1, 1, 1]); }
        this.rpmBarShown = k;
    }

    /** Date and time (the car's time, "Tuesday, 08.12.2026 13:30"), right-aligned text; tick() keeps it current. */
    _buildClock() {
        const fr = this._fonts();
        if (!fr) return;
        const K = this.v.clock, h = this.fonts.small.px(K.em);
        // 0.35.5 (G's strip): the time alone, centred (K.center)
        this.refs.clock = this.cr.text({ target: 'panel', klass: 'overlay', z: 2, x: K.center ? K.x : K.right - K.w, y: K.y, w: K.w, h: h,
            font: fr.small, size: h, color: K.color, align: K.center ? 'center' : 'right', max: 32, text: '', visible: true });
        this.clockShown = '';
    }

    _clock() {
        if (!this.refs.clock) return;
        let t = T.dateRO(this.now(), this.timeFormat);
        if (this.v.clock.timeOnly) { const m = /\d{1,2}:\d{2}(?:\s?[AP]M)?\s*$/i.exec(t); t = m ? m[0].trim() : t; }   // "11:10"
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
        // 0.39.3: grey on G's day look ("Avertizarea gri"): the white of the night reads badly on the light map
        const grey = [0.36, 0.39, 0.44, 1], day = this.g && this.dayLook;
        r.white = txt(day ? grey : K.white, h); r.dim = txt(day ? grey : K.dim, h); r.more = txt(day ? grey : K.dim, hm);
        this.refs.warn = r;
        this.warnShown = { key: '' };
    }

    /** 0.9.0: which warning is shown (warn.js view(): null or { level, text, fresh, more }). */
    setWarn(w) {
        this.warnIn = w || null;
        // 0.20.1: an open door is written under the car while the engine is off, not here too
        if (w && w.door && this.carSt && this.carSt.mode === 'stopped') w = w.more ? w.cc || null : null;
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
            const text = T.fit(T.clean(this.tr(w.text)), room, (x) => f.width(x, K.em));
            const wt = f.width(text, K.em);
            // 0.39.3: K.center: the triangle, the text and "+N" centred on it ("la mijloc intre viteza si dreapta")
            const all = K.tri.w + K.gap + wt + (more ? K.gap + wm : 0);
            const right = K.center ? Math.round(K.center + all / 2) : K.right;
            const tx = right - (more ? wm + K.gap : 0) - wt;
            const tone = w.level === 'red' || w.fresh ? 'white' : 'dim', tri = w.level === 'red' ? 'red' : 'yellow';
            this.cr.setText(r[tone], text); this.cr.set(r[tone], { x: Math.round(tx) });
            this.cr.set(r[tri], { x: Math.round(tx - K.gap - K.tri.w) });
            if (more) { this.cr.setText(r.more, more); this.cr.set(r.more, { x: Math.round(right - wm) }); }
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
            font: fr.small, size: h, color: P.color, align: P.align || 'center', max: 48, text: this.tr(P.text), visible: false });
    }

    /**
     * 0.8.17: phone connected to CarPlay (true / false; undefined = unknown, as before). Without it the map window
     * stays closed (Maps on cluster puts the map in the panel even without a phone: the BMW theme showed) and the text appears.
     */
    setPhone(on) {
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
        this._carReady();
        if (!this.car) this._tripText();
        this.tick();
    }

    /** 0.19.0: the car picture to show (car.js pick(), or null: none). */
    setCar(pic) {
        if (pic === this.car || (pic && this.car && pic.code === this.car.code)) return;
        if (this.carSt) this._carDrop();
        this.car = pic || null;
        this.carImg = null; this.carVar = {};
        if (this.car && this.ready === false) this._carIn('stopped');
    }

    /** 0.20.0: the picture decoded, with its transparency (0.19.2: grey JPEG -> alpha byte). */
    _carDecode(key) {
        this.carVar = this.carVar || {};
        if (this.carVar[key]) return this.carVar[key];
        const src = this.car;
        const im = J.decode(Buffer.from(src.jpg, 'base64'));
        if (src.alpha) {
            const a = J.decode(Buffer.from(src.alpha, 'base64')).data, d = im.data;
            for (let i = 3; i < d.length; i += 4) d[i] = a[i - 3];
        }
        this.carVar[key] = im;
        return im;
    }

    /** 0.20.0: the last drive ({ km, min, cons } or null), written under the car when the engine is off (Figma 137:585). */
    setTrip(t) {
        const key = t ? [t.km.toFixed(1), t.min, t.cons == null ? '' : Number(t.cons).toFixed(1)].join('|') : '';
        if (key === this.tripKey) return;
        this.tripKey = key;
        this.trip = t || null;
        this._tripText();
    }

    _tripLine(t) {
        const u = this.u, d = U.dist(t.km, u), c = t.cons == null ? null : U.cons(t.cons, u);
        const parts = [(d < 10 ? d.toFixed(1) : String(Math.round(d))) + ' ' + u.dist, t.min + ' min'];
        if (c != null) parts.push(u.cons === 'mpg' ? Math.round(Math.min(c, 999)) + ' mpg' : L.fmtCons(c, null) + (u.kml ? ' km/l' : ' l/100 km'));
        return T.clean(this.tr('Last drive')) + '   ' + parts.join('   ');
    }

    _warnAgain() { if (this.warnIn !== undefined) this.setWarn(this.warnIn); }

    /**
     * 0.20.1: an open door while the engine is off: written centered under the car, yellow (Figma 141:90), in place of the
     * last drive; the discreet warning row leaves it out meanwhile. Text only (the user's choice, 10.12.2026).
     */
    setDoorText(txt) {
        txt = txt ? T.clean(txt) : '';
        if (txt === (this.doorTxt || '')) return;
        this.doorTxt = txt;
        this._tripText();
        this._warnAgain();
    }

    /** Under the car (engine off): the open door if any (yellow, bigger), else the last drive (grey). */
    _tripText() {
        if (!this.car) { this._tripAlone(); return; }
        const s = this.carSt, stopped = !!(s && s.mode === 'stopped');
        const door = stopped && this.doorTxt ? this.doorTxt : '', trip = stopped && !door && this.trip ? this._tripLine(this.trip) : '';
        const fr = this._fonts();
        if (!fr || !s) return;
        const op = s.last.op !== undefined ? s.last.op : 0, p = s.p;
        const put = (k, txt, em, color) => {
            if (!txt) { if (s.refs[k]) this.cr.set(s.refs[k], { visible: false }); return; }
            if (!s.refs[k]) {
                const h = this.fonts.small.px(em);
                s.refs[k] = this.cr.text({ target: 'panel', klass: 'overlay', z: 1, x: p.x - 150, y: p.y + p.h + 14, w: p.w + 300, h: h,
                    font: fr.small, size: h, color: color, align: 'center', max: 64, text: txt, opacity: op });
            } else {
                this.cr.setText(s.refs[k], txt);
                this.cr.set(s.refs[k], { visible: true, opacity: op });
            }
        };
        put('trip', trip, 30, [0.62, 0.65, 0.7, 1]);
        put('door', door, 38, [1, 0.75, 0.1, 1]);
    }

    /**
     * 0.22.1: with no car picture (it is off), the last drive alone, engine off: centered in the closed map window, grey
     * (the user: "asta sa ramana", 11.12.2026). An open door stays on the warning row.
     */
    _tripAlone() {
        const txt = this.ready === false && this.trip ? this._tripLine(this.trip) : '';
        const fr = this._fonts();
        if (!fr) return;
        if (!txt) { if (this.tripRef) this.cr.set(this.tripRef, { visible: false }); return; }
        if (!this.tripRef) {
            const win = this.v.carWin || this.v.map, h = this.fonts.small.px(30), y = Math.round(win.y + (win.h - h) / 2);
            const r = Math.min(L.slantX(this.v, win.y + win.h / 2), win.x + win.w);
            this.tripRef = this.cr.text({ target: 'panel', klass: 'overlay', z: 1, x: win.x + 40, y: y, w: r - win.x - 80, h: h,
                font: fr.small, size: h, color: [0.62, 0.65, 0.7, 1], align: 'center', max: 64, text: txt });
        } else {
            this.cr.setText(this.tripRef, txt);
            this.cr.set(this.tripRef, { visible: true });
        }
    }

    /** Engine start: the entry once per start (then it fades, the map opens); engine off: the entry, then it stays. */
    _carReady() {
        if (!this.car) return;
        if (this.ready === true) {
            if (this.carSt && this.carSt.mode === 'stopped') this._carOut();
            else if (!this.carDone) this._carIn('intro');
            this.carDone = true;
        } else if (this.ready === false) {
            this._carIn('stopped');
        }
    }

    _carIn(mode) {
        const s = this.carSt;
        if (s) {
            if (mode === 'stopped') { s.mode = 'stopped'; s.out = null; this._carTimer(true); this._tripText(); this._warnAgain(); }
            return;
        }
        const pic = this.car, cr = this.cr, win = this.v.carWin || this.v.map;   // 0.24.0: carWin (circles)
        try {
            if (!this.carImg) this.carImg = this._carDecode('');
        } catch (e) {
            this.log.warn('car picture: ' + (e && e.message || e)); this.car = null; return;
        }
        const img = this.carImg, p = Car.placeIn(win, { w: img.width, h: img.height }, Math.min(L.slantX(this.v, win.y + win.h / 2), win.x + win.w));
        const r = {};
        // 0.19.2: over the background (in the car the map showed above an 'ambient' backdrop); the window stays closed
        // while it shows, so the black panel is behind it and the entry stays left of the M edge
        const e0 = Car.entryAt(0);
        r.car = cr.image({ target: 'panel', klass: 'overlay', z: 1, x: p.x + e0.dx, y: p.y, w: p.w, h: p.h, iw: img.width, ih: img.height,
            fps: 1, sampling: 'bilinear', opacity: e0.op });
        cr.pixels(r.car, null, img.data);
        this.carSt = { mode: mode, t0: this.now(), out: null, refs: r, p: p, last: {} };
        this._turnAgain();
        this._tripText();
        this._warnAgain();
        this.log.info('car picture: ' + pic.code + ' ' + (mode === 'intro' ? 'entry at start' : 'engine off'));
        this._carTimer(true);
        this.tick();
    }

    _carOut() { if (this.carSt && this.carSt.out == null) { this.carSt.out = this.now(); this._carTimer(true); } }

    _carTimer(on) {
        if (on && !this.carTick && this.timers) {
            this.carTick = setInterval(() => { try { this.carStep(); } catch (e) { this.log.warn('car picture: ' + e); this._carDrop(); } }, Car.STEP_MS);
            if (this.carTick.unref) this.carTick.unref();
        } else if (!on && this.carTick) { clearInterval(this.carTick); this.carTick = null; }
    }

    /** One animation step (the timer, every STEP_MS; tests call it). */
    carStep() {
        const s = this.carSt;
        if (!s) return;
        const now = this.now(), t = now - s.t0, e = Car.entryAt(t);
        let op = e.op;
        if (s.mode === 'intro' && s.out == null && t >= Car.INTRO_HOLD_MS) s.out = s.t0 + Car.INTRO_HOLD_MS;
        if (s.out != null) {
            const f = 1 - (now - s.out) / Car.FADE_MS;
            if (f <= 0) { this._carDrop(); return; }
            op *= f;
        }
        const x = s.p.x + e.dx, L0 = s.last;
        op = Math.round(op * 100) / 100;
        if (L0.x !== x || L0.op !== op) {
            this.cr.set(s.refs.car, { x: x, opacity: op });
            if (L0.op !== op) ['trip', 'door'].forEach((k) => { if (s.refs[k]) this.cr.set(s.refs[k], { opacity: op }); });
            L0.x = x; L0.op = op;
        }
        // engine off: still once in place, until the car is ready again
        if (s.mode === 'stopped' && s.out == null && t > Car.ENTRY_MS) this._carTimer(false);
    }

    _carDrop() {
        const s = this.carSt;
        this._carTimer(false);
        if (!s) return;
        this.carSt = null;
        if (!this.mapIn) this.leftAt = -Infinity;   // the window was the car's: no grace for a map that never came
        ['car', 'trip', 'door'].forEach((k) => { if (s.refs[k]) { try { this.cr.drop(s.refs[k]); } catch (e) { /* gone */ } } });
        this._turnAgain();
        this._warnAgain();
        this.tick();
    }

    /** 0.19.2: the guidance (card, lanes, ETA row) is hidden while the car picture shows; re-applied when it goes. */
    _turnAgain() { if (this.lastTurn) this.setTurn(this.lastTurn[0], this.lastTurn[1]); }

    /** 0.27.0: the round card's numbers (B8.round), or null (the classic card; the circles layout has none). */
    get round() { return this.cardStyle === 'round' && this.v && this.v.round ? this.v.round : null; }

    /** 0.27.0: the round card's disc (drawn at k of its size, stretched); 0.27.2: also the BC cards' (z 5). */
    _discImage(z) {
        const RD = this.round, n = Math.round(RD.d * RD.k), Canvas = this.art.Canvas || require('./art').Canvas, cv = new Canvas(n, n);
        cv.clear([0, 0, 0, 0]);
        cv.roundRect(0, 0, n, n, n / 2, RD.disc);
        const ref = this.cr.image({ target: 'panel', klass: 'overlay', z: z, x: RD.cx - RD.d / 2, y: RD.cy - RD.d / 2, w: RD.d, h: RD.d, iw: n, ih: n, fps: 1, visible: false });
        this.cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        return ref;
    }

    /*
     * 0.27.2: the round card's rows centred up and down ("centreaza totul"): the turn alone, the song alone or both, as
     * one block on the disc's centre. The turn alone has its street on two lines. Returns the shifts: the turn's (all
     * its layers), the lanes' extra (under a second street line) and the song's; lh = the street's line height.
     */
    _roundRows(card, music) {
        const RD = this.round, C = this.C, R = this.v.turn, T0 = C.texts, St = C.strip;
        const roadH = this.fonts.small.px(T0.road.em), lh = Math.round(roadH * 1.1);
        const two = !!(card && card.road2), strip = !!(card && ((card.lanes && card.lanes.n) || card.then));
        const turnH = !card ? 0 : (strip ? St.y + (two ? lh : 0) + St.h : T0.road.y + (two ? lh : 0) + roadH);
        const tk = RD.title, songH = RD.time.y + this.fonts.small.px(RD.time.em) - tk.y, GAP = RD.gap;
        const H = turnH + (card && music ? GAP : 0) + (music ? songH : 0);
        const top = Math.round(RD.cy - H / 2);
        return { turn: card ? top - R.y : 0, lanes: two ? lh : 0, song: music ? (card ? top + turnH + GAP : top) - tk.y : 0, lh: lh };
    }

    /** 0.27.2: moves the round card's turn layers (rows.turn; the lanes also by rows.lanes), only on change. */
    _roundTurnY(rows) {
        const r = this.refs.turn, R = this.v.turn, C = this.C, St = C.strip, Th = St.then, sh = this.turnShown;
        const key = rows.turn + '|' + rows.lanes;
        if (sh.roundY === key) return;
        sh.roundY = key;
        const y = R.y + rows.turn, ys = y + St.y + rows.lanes;
        this.cr.set(r.arrow, { y: y + C.arrow.y });
        Object.keys(r.texts).forEach((k) => this.cr.set(r.texts[k], { y: y + C.texts[k].y }));
        this.cr.set(r.road2, { y: y + C.texts.road.y + rows.lh });
        [[r.strip, 0], [r.lanes, 0], [r.thenText, Th.text.y], [r.thenArrow, Th.arrow.y], [r.thenGap, Th.gap.y]].forEach((e) => this.cr.set(e[0], { y: ys + e[1] }));
    }

    /** 0.27.0: the round card's dark disc: shown with a turn or a song. */
    _discVis() {
        const t = this.refs.turn, RD = this.round;
        if (!RD || !t || !t.disc) return;
        const on = !!(this.turnShown && this.turnShown.visible) || !!(this.media && this.media.on);
        if (on === t.discOn) return;
        t.discOn = on;
        this.cr.set(t.disc, { visible: on });
    }

    /** 0.27.0: the round card stays under the BC cards (pressure, consumption) and the side camera window. */
    _roundBlocked() {
        const m = this.bcState && this.bcState.mode;
        return !!this.round && (m === 1 || m === 2 || !!this.sideShown);
    }

    /** 0.22.9: the turn card and the arrival row off (setting "Turn card / ETA"; a user: Google Maps over Android Auto
     *  draws its own). The HUD's turn is not touched. */
    setCardOff(off) {
        this.userCardOff = !!off;
        this._cardSync();
    }

    /** 0.30.1: with "None" only Android Auto's Google Maps draws a turn card on the cluster map; CarPlay draws none
     *  (the user's photo, 28.12.2026): our card and arrival show unless Android Auto guides. */
    setAaGuiding(on) {
        this.aaGuides = !!on;
        this._cardSync();
    }

    _cardSync() {
        // 0.42.0: B8 "None" with nothing on the map, CarPlay too (the user: "Unul din ele sa fie fara nimic, doar cu
        // cover-ul in dreapta si muzica acolo"): no turn card, no arrival; G keeps its card
        const phone = !!this.noCard && (!!this.aaGuides || (!this.g && this.noneBare !== false));   // (noneBare false: the card of 0.30-0.41, tests)
        const c = !!this.userCardOff || phone, e = !!this.userEtaOff || phone;
        if (c === !!this.cardOff && e === !!this.etaOff) return;
        this.cardOff = c; this.etaOff = e;
        this._turnAgain();
    }

    setTimeFormat(format) {
        if (this.timeFormat === format) return;
        this.timeFormat = format;
        this._clock();
        this._turnAgain();
    }

    /** 0.22.17: the arrival row (ETA, time and km left) off on its own (setting "Arrival time (ETA)"). */
    setEtaOff(off) {
        this.userEtaOff = !!off;
        this._cardSync();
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
        if (this.round) return this._buildMediaRound(img);
        // 0.33.0: G has no blurred cover on the right (the map is there): its two layers are not made
        r.bg = this.g ? null : img(Bg.x, Bg.y, Bg.w, Bg.h, Bg.iw, Bg.ih, 1, 'content');
        // 0.30.4: card "None" never shows the song card (square, cover, its texts, the bar, the logo): those layers are
        // not made (cluster-render takes 64 layers from an app; with the CarPlay card None came to 70, and the song
        // under the speed and the BC card were refused in the car, 28.12.2026). Their texts share one hidden layer
        const NC = this.noCard;
        r.card = NC ? null : this._cardImage(C, 2);
        r.cover = NC ? null : img(C.x + CV.x, C.y + CV.y, CV.w, CV.h, CV.w, CV.h, 3);
        const tk = K.title, ht = this.fonts.small.px(tk.em);
        if (NC) {
            const D = cr.text({ target: 'panel', klass: 'overlay', z: 3, x: C.x, y: C.y, w: tk.w, h: ht, font: fr.small, size: ht, color: tk.color, align: 'left', max: 64, text: '', visible: false });
            r.title = [D, D]; r.artist = D; r.time = D; r.label = D; r.bar = null; r.logo = null; r.phCover = null;
        } else {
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
        }
        // 0.30.0: card "None": the song under the speed, right-aligned (Figma 251:47): artist, title, time / length
        if (this.noCard) {
            const SG = this.NS.song, t = (k, max) => {
                const e = SG[k], h = this.fonts.small.px(e.em);
                // 0.33.0: G's song is left-aligned (SG.align), None's right-aligned under the speed
                return cr.text({ target: 'panel', klass: 'overlay', z: 3, x: SG.align === 'left' ? SG.x : SG.right - SG.w, y: e.y, w: SG.w, h: h,
                    font: fr.small, size: h, color: e.color, align: SG.align || 'right', max: max, text: '', visible: false });
            };
            r.nc = { artist: t('artist', 64), title: t('title', 64), time: t('time', 16) };
            // 0.34.3: G: the cover square left of the song's rows
            if (this.g && SG.cover) { const CC = SG.cover; r.gCover = img(CC.x, CC.y, CC.w, CC.w, CC.w, CC.w, 3); }
        }
        // 0.8.21: radio with logo (Figma 92:1149): square logo on top, the station, "90.8 MHz", the blurred background
        const RK = K.radio, LG = RK.logo;
        const PH = M.gradientImg(K.placeholder);
        if (!NC) {
        r.logo = img(C.x + LG.x, C.y + LG.y, LG.w, LG.h, LG.w, LG.h, 3);
        r.label = cr.text({ target: 'panel', klass: 'overlay', z: 3, x: C.x, y: C.y + RK.label.y, w: C.w, h: this.fonts.small.px(RK.label.em),
            font: fr.small, size: this.fonts.small.px(RK.label.em), color: RK.grey, align: 'center', max: 24, text: '', visible: false });
        // 0.8.26: no image: the artist placeholder from Figma (orange), in the cover's place and blurred on the right
        r.phCover = img(C.x + CV.x, C.y + CV.y, CV.w, CV.h, CV.w, CV.h, 3);
        cr.pixels(r.phCover, null, M.coverPixels(PH, CV.w, CV.h, CV.r, J.scaleCrop));
        }
        r.phBg = this.g ? null : img(Bg.x, Bg.y, Bg.w, Bg.h, Bg.iw, Bg.ih, 1, 'content');
        if (r.phBg) cr.pixels(r.phBg, null, M.blurBg(PH, Bg, (y) => L.slantX(this.v, y), J.scaleCrop));
        // 0.30.5: card "None": the volume left of the song under the speed, only the speaker and the number (no pill)
        if (NC) {
            // 0.30.5: on the title's row (the user: "in linie cu titlul"): the number as big as the title, the icon centred on it
            const VN = this.NS.vol, IW = VN.iconW, vc = new Canvas(IW, VN.icon), TT = this.NS.song.title, htt = this.fonts.small.px(TT.em);
            vc.clear([0, 0, 0, 0]);
            // the speaker in a 28-unit box: the body, the cone and two waves on its right (arc angles from 12 o'clock)
            const k = VN.icon / 28;
            vc.fillRect(Math.round(1 * k), Math.round(9 * k), Math.round(6 * k), Math.round(10 * k), '#ffffff');
            vc.convex([[6 * k, 9 * k], [15 * k, 2 * k], [15 * k, 26 * k], [6 * k, 19 * k]], '#ffffff');
            vc.arc(15 * k, 14 * k, 5 * k, 7.5 * k, 50, 130, '#ffffff', { round: true });
            vc.arc(15 * k, 14 * k, 10 * k, 12.5 * k, 45, 135, '#ffffff', { round: true });
            r.vol = img(0, Math.round(TT.y + (htt - VN.icon) / 2) + VN.iconDy, IW, VN.icon, IW, VN.icon, 3);
            cr.pixels(r.vol, null, Buffer.from(vc.d.buffer, vc.d.byteOffset, vc.d.length));
            const hv = htt;
            r.volText = cr.text({ target: 'panel', klass: 'overlay', z: 3, x: 0, y: TT.y, w: VN.textW, h: hv,
                font: fr.small, size: hv, color: VN.color, align: 'left', max: 4, text: '', visible: false });
            this.refs.media = r;
            this.media = { titleAt: 0, song: '', artist: '', show: false, title: '', lines: ['', ''], time: '', frac: -1, hasCover: false, hasBg: false, vis: null, label: '' };
            return r;
        }
        // the volume
        // 0.22.10: as wide as "Volume 88" in the theme's language (the bigger font cut "Volume 12" under the card, a
        // user's photo 11.12.2026): it grows to the left, its right side stays under the card
        const V0 = K.vol, vtw = Math.ceil(this.fonts.small.width(this.tr('Volume ') + '88', V0.em));
        const vw = Math.max(V0.w, V0.textX + vtw + 24 + (V0.x + V0.w - this.v.media.card.x));
        const V = Object.assign({}, V0, { x: V0.x + V0.w - vw, w: vw });
        // 0.8.19: attached to the card's left side (Figma 82:981), rounded only on the left, under the card
        r.vol = img(V.x, V.y, V.w, V.h, V.w, V.h, 1);
        const vc = new Canvas(V.w, V.h);
        vc.clear([0, 0, 0, 0]);
        vc.roundRect(0, 0, V.w, V.h, V.h / 2, V.color);
        vc.fillRect(V.w - V.h, 0, V.h, V.h, V.color);
        this._volPill(r, V, vc);
        this.refs.media = r;
        this.media = { titleAt: 0, song: '', artist: '', show: false, title: '', lines: ['', ''], time: '', frac: -1, hasCover: false, hasBg: false, vis: null, label: '' };
        return r;
    }

    _volPill(r, V, vc) {
        const fr = this._fonts(), cr = this.cr;
        // the speaker: a rectangle, the cone and a wave (Figma: x 24, y 14, 16 x 26)
        vc.fillRect(24, 23, 7, 10, '#ffffff');
        vc.convex([[30, 23], [40, 15], [40, 41], [30, 33]], '#ffffff');
        vc.arc(40, 28, 6, 8.5, 50, 130, '#ffffff', { round: true });   // 0.30.5: the wave right of the cone (was above it)
        cr.pixels(r.vol, null, Buffer.from(vc.d.buffer, vc.d.byteOffset, vc.d.length));
        const hv = this.fonts.small.px(V.em);
        r.volText = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: V.x + V.textX, y: V.y + V.textY, w: V.w - V.textX - 12, h: hv,
            font: fr.small, size: hv, color: [1, 1, 1, 1], align: 'left', max: 16, text: '', visible: false });
    }

    /* 0.27.0: the song in the round card (B8.round): the cover cut to the disc and darkened, the title, the artist,
     * the progress and the time centred under the turn; no background on the right; the volume pill under the disc. */
    _buildMediaRound(img) {
        const fr = this._fonts(), K = this.v.media, RD = this.round, cr = this.cr, Canvas = this.art.Canvas;
        // 0.27.1: the disc plain black inside; the blurred cover stays on the black panel on the right, as with the classic
        // card ("in dreapta pastreaza cover-ul")
        const r = { card: null, logo: null, cover: null, phCover: null }, Bg = K.bg;
        r.bg = img(Bg.x, Bg.y, Bg.w, Bg.h, Bg.iw, Bg.ih, 1, 'content');
        const PH = M.gradientImg(K.placeholder);
        r.phBg = img(Bg.x, Bg.y, Bg.w, Bg.h, Bg.iw, Bg.ih, 1, 'content');
        cr.pixels(r.phBg, null, M.blurBg(PH, Bg, (y) => L.slantX(this.v, y), J.scaleCrop));
        const txt = (y, w, em, color, align, max) => {
            const h = this.fonts.small.px(em);
            return cr.text({ target: 'panel', klass: 'overlay', z: 3, x: Math.round(RD.cx - w / 2), y: y, w: w, h: h,
                font: fr.small, size: h, color: color, align: align || 'center', max: max || 64, text: '', visible: false });
        };
        const tk = RD.title;
        r.title = [0, 1].map((i) => txt(tk.y + i * tk.lh, tk.w, tk.em, K.title.color));
        r.artist = txt(RD.artist.y, tk.w, RD.artist.em, K.artist.color);
        r.time = txt(RD.time.y, 120, RD.time.em, K.time.color, 'center', 12);
        r.label = txt(tk.y + tk.lh, tk.w, RD.label.em, K.radio.grey, 'center', 24);
        r.bar = this._bar(Math.round(RD.cx - RD.bar.w / 2), RD.bar.y, RD.bar.w, RD.bar.h, 3, K.bar.color);
        // the volume: a whole pill, centred under the disc
        const V0 = Object.assign({}, K.vol, RD.vol), vtw = Math.ceil(this.fonts.small.width(this.tr('Volume ') + '88', V0.em));
        const vw = Math.max(V0.w, V0.textX + vtw + 24), V = Object.assign({}, V0, { x: Math.round(RD.cx - vw / 2), w: vw });
        r.vol = img(V.x, V.y, V.w, V.h, V.w, V.h, 1);
        const vc = new Canvas(V.w, V.h);
        vc.clear([0, 0, 0, 0]);
        vc.roundRect(0, 0, V.w, V.h, V.h / 2, V.color);
        this._volPill(r, V, vc);
        this.refs.media = r;
        this.media = { titleAt: 0, song: '', artist: '', show: false, title: '', lines: ['', ''], time: '', frac: -1, hasCover: false, hasBg: false, vis: null, label: '', on: false };
        return r;
    }

    /** What is playing: { show, title, radio } (media.metaOf); null = nothing. */
    setMedia(m) {
        if (!this.v.media) return;
        const show = !!(m && m.show);   // 0.22.15: also with no title we can draw (the cover stays)
        if (!show && !this.refs.media) return;
        const r = this._buildMedia();
        if (!r) return;
        const s = this.media;
        s.show = show;
        const radio = !!(m && m.radio), song = (m && m.song) || (m && m.title) || '', artist = radio ? '' : ((m && m.artist) || '');
        if (show && (m.title !== s.title || song !== s.song || artist !== s.artist || radio !== s.radio)) {
            s.title = m.title; s.song = song;
            const tk = this.round ? this.round.title : this.v.media.title, small = this.fonts.small, wf = (x) => small.width(x, tk.em);
            // 0.8.30: with artist: the track on one line + the artist; without (radio, shows): the title on two lines
            const lines = artist ? [T.fit(song, tk.w, wf), ''] : M.wrap2(m.title, tk.w, wf);
            if (artist !== s.artist) {
                s.artist = artist;
                this.cr.setText(r.artist, T.fit(artist, tk.w, (x) => small.width(x, (this.round || this.v.media).artist.em)));
            }
            [0, 1].forEach((i) => { if (lines[i] !== s.lines[i]) { s.lines[i] = lines[i]; this.cr.setText(r.title[i], lines[i]); } });
            if (r.nc) {
                const SG = this.NS.song, fit = (x, em) => T.fit(x, SG.w, (y) => small.width(y, em));
                s.ncArtistT = fit(artist, SG.artist.em); s.ncTitleT = fit(artist ? song : (m.title || ''), SG.title.em);
                this.cr.setText(r.nc.artist, s.ncArtistT);
                this.cr.setText(r.nc.title, s.ncTitleT);
                if (s.volOn) this._ncVolPos();
                s.ncArtist = artist;
            }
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
        if (r.nc) {
            const t2 = p && p.total > 0 ? time + ' / ' + M.fmtTime(p.total) : time;
            if (t2 !== s.ncTime) { s.ncTime = t2; this.cr.setText(r.nc.time, t2); }
        }
        if (frac !== s.frac) {
            const had = s.frac >= 0;
            s.frac = frac;
            if (r.bar) this.cr.uniform(r.bar, 'u_val', [Math.max(0, frac), frac >= 0 ? 1 : 0, 0, 0]);
            if (had !== (frac >= 0)) this._mediaVis(true);
        }
    }

    /** Decoded cover (jpeg.decode) or null: in the card and, blurred, on the black panel. */
    setCover(img, logo) {
        // 0.8.27: logo (radio, predefined images): the logo on the card, the right-hand background from the cover (img), if any
        const r = this.refs.media || (img || logo ? this._buildMedia() : null);
        if (!r) return;
        const K = this.v.media, s = this.media;
        if (this.round) {
            // 0.27.1: the round card: the cover (or the station logo) only blurred on the black panel
            if (img || logo) this.cr.pixels(r.bg, null, M.blurBg(img || logo, K.bg, (y) => L.slantX(this.v, y), J.scaleCrop));
            s.hasCover = !!(img || logo); s.wide = true;
            this._mediaVis(true);
            return;
        }
        if (img && r.cover) this.cr.pixels(r.cover, null, M.coverPixels(img, K.cover.w, K.cover.h, K.cover.r, J.scaleCrop, K.card.color));
        // 0.35.9: the cover fills the square (cropped centred, its own black bars cut first; "fara margini negre")
        if ((img || logo) && r.gCover) { const CC = this.NS.song.cover; this.cr.pixels(r.gCover, null, M.coverPixels(M.trimBlack(img || logo), CC.w, CC.w, CC.r, J.scaleCrop, null)); }
        if (img || logo) {
            const LG = K.radio.logo;
            if (r.logo) this.cr.pixels(r.logo, null, M.coverPixels(logo || img, LG.w, LG.h, LG.r, J.scaleCrop));
            if (r.bg) this.cr.pixels(r.bg, null, M.blurBg(img || logo, K.bg, (y) => L.slantX(this.v, y), J.scaleCrop));
        }
        s.hasCover = !!(img || logo);
        // 0.8.25: a station's wide image (Guerilla: a photo, not a logo) = like music; square (or a logo) = the logo
        s.wide = !logo && !!img && img.width / img.height > 1.3;
        this._mediaVis(true);
    }

    _mediaVis(force) {
        if (this.round) {
            // 0.27.0: the BC cards / the side camera hide the round card's turn too
            const b = this._roundBlocked();
            if (b !== !!this.roundWasBlocked) { this.roundWasBlocked = b; this._turnAgain(); }
        }
        const r = this.refs.media, s = this.media, K = this.v.media;
        if (!r) return;
        // only at step 0 of the BC button; 0.30.0: card "None" keeps the song (cover, texts) with the BC card open
        const on = s.show && !(this.bcState && this.bcState.mode && !this.noCard) && !this.sideShown;
        const radio = on && s.radio, music = on && !s.radio;
        // radio: square logo / wide photo (like music); music and shows: the cover
        const logo = radio && s.hasCover && !s.wide, cover = on && s.hasCover && !logo;
        // 0.8.26: no image = the artist placeholder (orange); for music / shows only after a few seconds
        const ph = on && !s.hasCover && (radio || this.now() - s.titleAt >= K.placeholder.wait);
        const RD = this.round;
        if (RD && (on !== !!s.on)) { s.on = on; this._turnAgain(); }   // 0.27.2: the turn re-centres with / without the song
        if (RD && !(this.turnShown && this.turnShown.visible)) this.roundSongDy = this._roundRows(null, on).song;
        const dy = RD ? this.roundSongDy || 0 : 0;
        const key = [on, cover, logo, ph, radio, s.time !== '', s.frac >= 0, dy, s.lines[1] !== ''].join(',');
        if (key === s.vis && !force) return;
        s.vis = key;
        s.on = on;
        const set = (ref, v) => { if (ref) this.cr.set(ref, { visible: !!v }); };
        if (RD) {
            const tk = RD.title, lines = s.lines[1] ? 2 : 1;
            [0, 1].forEach((i) => this.cr.set(r.title[i], { y: tk.y + dy + i * tk.lh, visible: on }));
            this.cr.set(r.artist, { y: RD.artist.y + dy, visible: music && s.artist !== '' });
            set(r.bg, cover); set(r.phBg, ph);
            this.cr.set(r.label, { y: tk.y + dy + lines * tk.lh + 2, visible: radio && s.label !== '' });
            this.cr.set(r.time, { y: RD.time.y + dy, visible: music && s.time !== '' });
            this.cr.set(r.bar, { y: RD.bar.y + dy, visible: music && s.frac >= 0 });
            this._discVis();
            return;
        }
        if (this.noCard) {
            // 0.29.0: card "None": no square ("fara cerc, fara patrat"), only the cover behind the speed on the right
            [r.title[0], r.title[1], r.artist, r.card, r.cover, r.logo, r.phCover, r.label, r.time, r.bar].forEach((x) => set(x, false));
            set(r.bg, cover || logo); set(r.phBg, ph);
            // 0.30.0: the song under the speed stays with the BC card open (only the side camera hides it); the date
            // makes room for it
            const song = s.show && !this.sideShown;
            if (r.nc) {
                set(r.nc.title, song); set(r.nc.artist, song && !s.radio && !!s.ncArtist); set(r.nc.time, song && !s.radio && !!s.ncTime);
                if (r.gCover) {
                    // 0.34.3: G: the cover left of the rows; without one the rows move to the left edge
                    const SG = this.NS.song, has = song && (cover || logo), tx = has ? SG.x : SG.noCoverX;
                    set(r.gCover, has);
                    if (s.gTx !== tx) { s.gTx = tx; [r.nc.title, r.nc.artist, r.nc.time].forEach((x) => this.cr.set(x, { x: tx })); s.ncVolX = null; this._ncVolPos(); }
                }
            }
            if (this.refs.clock && !this.v.clock.timeOnly && song !== !!this.clockHidden) { this.clockHidden = song; this.cr.set(this.refs.clock, { visible: !song }); }
            if (this.refs.g && this.refs.g.corner && song !== !!this.gCornerOn) { this.gCornerOn = song; this.cr.set(this.refs.g.corner, { visible: song }); }   // 0.35.3
            return;
        }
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
        const t = this.noCard ? String(n) : this.tr('Volume ') + n;
        if (t !== this.media.volText) { this.media.volText = t; this.cr.setText(r.volText, t); }
        if (this.noCard) this._ncVolPos();
        this.media.volUntil = this.now() + (this.v.media.vol.ms || 5000);
        if (!this.media.volOn) { this.media.volOn = true; this.cr.set(r.vol, { visible: true }); this.cr.set(r.volText, { visible: true }); }
    }

    /** 0.30.5: card "None": the speaker and the number just left of the song's widest line (right-aligned at NONE.song.right). */
    _ncVolPos() {
        const r = this.refs.media, s = this.media, SG = this.NS.song, VN = this.NS.vol, small = this.fonts.small;
        if (!r || !r.nc) return;
        const w = small.width(s.ncTitleT || '', SG.title.em);   // left of the title, on its row
        const nw = Math.ceil(small.width(s.volText || '', SG.title.em));
        // left-aligned song (G): the volume right of the title; right-aligned (None): left of it
        const x = Math.round(SG.align === 'left' ? (s.gTx != null ? s.gTx : SG.x) + w + VN.gap : SG.right - w - VN.gap - nw - VN.iconGap - VN.iconW);
        if (x === s.ncVolX) return;
        s.ncVolX = x;
        this.cr.set(r.vol, { x: x }); this.cr.set(r.volText, { x: x + VN.iconW + VN.iconGap });
    }

    _volTick() {
        const s = this.media, r = this.refs.media;
        if (!r || !s.volOn || this.now() < s.volUntil) return;
        s.volOn = false;
        this.cr.set(r.vol, { visible: false }); this.cr.set(r.volText, { visible: false });
    }

    _buildBc() {
        const fr = this._fonts();
        const cr = this.cr, B = this.noCard ? noneBc(this.v.bc) : this.v.bc, C = B.card;
        const r = { t: { 1: {}, 2: {} } };
        // 0.30.0: card "None": B8's contents scaled (k) and moved (Figma 255:2); px / py / pk map a B8 x / y / size
        const N = this.noCard ? L.NONE.bc : null, k = N ? N.k : 1;
        const px = (x) => (N ? N.cx + (x - N.src.cx) * k : x), py = (y) => (N ? N.cy + (y - N.src.cy) * k : y), pk = (n) => n * k;
        // 0.8.19 (Figma 82:687 pressure, 82:797 consumption): a card like the media one, replacing the circle, same place.
        // 0.15.0: its image (~400 KB of pixels) is sent on the first press (setBc), not at startup
        r.card = null;
        // wheel dots (FS, FD, SS, SD): BAR_FS discs; the car seen from above = an image sent once
        r.dots = B.dots.map((d) => this._bar(Math.round(d[0]), Math.round(d[1]), Math.round(pk(10)), Math.round(pk(10)), 6, [0.6, 0.6, 0.6, 1]));
        // 0.9.1 (public repo): the car outline drawn by us (art.carOutline, as in 0.8.1), not a photo; centered in its place
        // 0.30.0: card "None": the car seen from above as a picture (car_top.js, generated, no brand), as tall as its place
        const top = N ? carTop() : null;
        const K = B.car, CH = top ? Math.round(K.h) : Math.round(130 * k), CW = top ? Math.round(CH * top.width / top.height) : Math.round(64 * k);
        r.car = cr.image({ target: 'panel', klass: 'overlay', z: 6, x: Math.round(K.x + (K.w - CW) / 2), y: Math.round(K.y + (K.h - CH) / 2), w: CW, h: CH, iw: CW, ih: CH, fps: 1, visible: false });
        cr.pixels(r.car, null, top ? carTopPixels(top, CW, CH) : this.art.carOutline ? this.art.carOutline(CW, CH) : Buffer.alloc(CW * CH * 4));
        r.parts = { 1: r.dots.concat([r.car]), 2: [] };
        const grey = [0.6, 0.6, 0.6, 1], white = [1, 1, 1, 1];
        // [screen, key, center x, top y, width, size, color, font, text] - absolute, from Figma
        const TX = [
            [1, 'title', 1213, 275, 220, 22, grey, 'small', this.tr('PRESSURE')],
            [1, 'fl', 1133, 327, 80, 30, white, 'small', ''], [1, 'fr', 1293, 327, 80, 30, white, 'small', ''],
            [1, 'rl', 1133, 438, 80, 30, white, 'small', ''], [1, 'rr', 1293, 438, 80, 30, white, 'small', ''],
            [2, 'title', 1213, 275, 300, 22, grey, 'small', this.tr('CONSUMPTION')],
            [2, 'cons', 1213, 303, 300, 80, white, 'big', ''],
            [2, 'consU', 1213, 388, 300, 24, grey, 'small', this.tr(this.u.consLabel)],
            [2, 'inst', 1145, 445, 130, 30, white, 'small', ''], [2, 'speed', 1281, 445, 130, 30, white, 'small', ''],
            [2, 'instU', 1145, 479, 130, 18, grey, 'small', this.tr('instant')], [2, 'speedU', 1281, 479, 130, 18, grey, 'small', this.tr('avg speed')],
        ];
        if (this.tyreTemperature) {
            ['fl', 'fr', 'rl', 'rr'].forEach((wheel, i) => {
                const dot = this.v.bc.dots[i];   // B8's: TX is mapped below
                TX.push([1, wheel + 'Temp', dot[0] + 5, dot[1] + 14, 100, 20, grey, 'small', '']);
            });
        }
        if (fr) {
            TX.forEach((e) => {
                // integers: cluster-render's layer rectangles (a fraction misplaced the text in the preview)
                const h = this.fonts[e[7]].px(Math.round(pk(e[5]))), w = Math.round(pk(e[4]));
                r.t[e[0]][e[1]] = cr.text({ target: 'panel', klass: 'overlay', z: 7, x: Math.round(px(e[2]) - w / 2), y: Math.round(py(e[3])), w: w, h: h,
                    font: fr[e[7]], size: h, color: e[6], align: 'center', max: 16, text: e[8], visible: false });
            });
        }
        this.refs.bc = r;
        this.bcState = { mode: 0, tyreTemps: [], tyres: [null, null, null, null], target: [null, null, null, null], cons: null, range: null, inst: null, speed: null, shown: {}, ty: '' };
    }

    /**
     * 0.36.0: G's tyre card (L.G.tyre), in refs.bc as B8's (screen 1 only, so _applyBc / _bcTexts drive it): the texts and
     * the wheel dots built here, hidden; the card's picture (~460 KB) on the first press.
     */
    _buildGTyre() {
        const cr = this.cr, fr = this._fonts(), T = L.G.tyre, C = T.card;
        const r = { t: { 1: {}, 2: {} }, card: null };
        r.dots = T.dots.map((d) => this._bar(C.x + d[0] - T.dot / 2, C.y + d[1] - T.dot / 2, T.dot, T.dot, 6, [0.6, 0.6, 0.6, 1]));
        r.parts = { 1: r.dots.slice(), 2: [] };
        if (fr) {
            const add = (k, x, y, w, em, font, color, align, text) => {
                const h = this.fonts[font].px(em);
                r.t[1][k] = cr.text({ target: 'panel', klass: 'overlay', z: 7, x: C.x + x, y: C.y + y, w: w, h: h, font: fr[font], size: h,
                    color: color, align: align, max: 32, text: text, visible: false });
            };
            add('title', T.title.x, T.title.y, T.title.w, T.title.em, 'small', T.grey, T.title.align || 'left',
                this.tr('PRESSURE'));   // 0.36.2: no unit ("Fara bar")
            ['fl', 'fr', 'rl', 'rr'].forEach((k, i) => {
                const c = T.cells[i];
                add(k, c[0], c[1], T.cellW, T.pEm, 'big', [1, 1, 1, 1], c[2], '');
                add(k + 'Temp', c[0], c[1] + T.tDy, T.cellW, T.tEm, 'small', T.grey, c[2], '');
            });
        }
        this.refs.bc = r;
        this.bcState = { mode: 0, tyreTemps: [], tyres: [null, null, null, null], target: [null, null, null, null], cons: null, range: null, inst: null, speed: null, shown: {}, ty: '' };
    }

    _gTyreCard() {
        const C = L.G.tyre.card;
        const ref = this.cr.image({ target: 'panel', klass: 'overlay', z: 5, x: C.x, y: C.y, w: C.w, h: C.h, iw: C.w, ih: C.h, fps: 1, visible: false });
        this.cr.pixels(ref, null, gTyrePixels(L.G.tyre, carTop()));
        return ref;
    }

    /**
     * A card's background (rounded rectangle, solid color): an image sent once. C = { x, y, w, h, r, color }.
     * 0.20.0 (Figma 137:4): with a soft shadow (black 70 %, ~30 px, 10 px down) and a 1.5 px dark grey outline, in the
     * same image (no shader): the layer is CARD_PAD larger on each side.
     */
    /** 0.23.4: the BC card's image again (dropped, made and sent anew), BC_RETRY_MS after a refusal, while a card shows */
    _bcRetry() {
        if (this.bcRetryT) return;
        this.bcRetryT = setTimeout(() => {
            this.bcRetryT = null;
            try { const m = this.bcState && this.bcState.mode; if (this.bcCardBad && (m === 1 || m === 2)) this._bcCardAgain(); } catch (e) { this.log.warn('BC card: ' + e); }
        }, BC_RETRY_MS);
        if (this.bcRetryT.unref) this.bcRetryT.unref();
    }
    _bcCardAgain() {
        const r = this.refs.bc;
        if (!r || !r.card) return;
        this.bcCardBad = false;
        try { this.cr.drop(r.card); } catch (e) { /* gone */ }
        r.card = this.g ? this._gTyreCard() : this.circle ? this._circleBcDisc() : this.round ? this._discImage(5) : this._cardImage(this.v.bc.card, 5);
        this.cr.set(r.card, { visible: true, opacity: 1 });
        this.log.info('BC card: sent again');
    }

    /** 0.30.3: the CarPlay card's background (Figma 272:40): the turn part, the lanes row (with lanes) and the arrival part,
     *  round corners; 0.30.4: no shadow under it (the user, 28.12.2026), so no margin around it either. */
    /**
     * 0.33.0: G's fixed pieces, three pictures sent once: the map's fade into the band (4 x 139, stretched), the band with
     * the hairline on its first row (4 x 61, stretched across), the tower with its outline going on down beside the
     * car's zone (262 x 321; transparent over the zone, which is a cutout anyway).
     */
    _buildG() {
        const cr = this.cr, G = L.G, Canvas = this.art.Canvas || require('./art').Canvas, PANEL_W = 1920;
        const send = (ref, cv) => cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        // 0.34.2: the fade down to the panel's bottom: left of the tower there is no band ("in stanga vitezei nu mai vreau
        // linia de jos"); right of it the band covers it
        const F = Object.assign({}, G.fade, { h: 720 - G.fade.y }), fc = new Canvas(4, F.h);   // 0.35.0 (gSide): no band: the fade to the bottom
        for (let y = 0; y < F.h; y++) { const a = Math.round(255 * F.a * (y / (F.h - 1)) * (y / (F.h - 1))); fc.fillRect(0, y, 4, 1, [3, 4, 8, a]); }
        // 0.39.1: none with the strip ("Jos este o umbra ... Nu o vreau"): the band's own fade only (gSide false)
        let fade = null;
        if (!(this.gSide && G.fade.offWithSide)) {
            fade = cr.image({ target: 'panel', klass: 'overlay', z: 1, x: 0, y: F.y, w: PANEL_W, h: F.h, iw: 4, ih: F.h, fps: 1, visible: true });
            send(fade, fc);
        }
        const Bd = G.band, bc = new Canvas(4, Bd.h);
        bc.fillRect(0, 0, 4, Bd.h, Bd.color); bc.fillRect(0, 0, 4, 1, Bd.line);
        const Mm = G.m, gm = this.gM;
        // 0.33.2 (gM 'band'): the band's hairline as the three M lines
        if (gm === 'band') Mm.colors.forEach((c, i) => bc.fillRect(0, i * Mm.h, 4, Mm.h, c));
        let band = null;
        if (!this.gSide) {
            // 0.34.2: the band only from the tower (its M stripes included) to the panel's right edge
            const bx = L.G.tower.x - (this.gM === 'left' ? L.G.m.left.w * 3 : 0);
            band = cr.image({ target: 'panel', klass: 'overlay', z: 1, x: bx, y: Bd.y, w: PANEL_W - bx, h: Bd.h, iw: 4, ih: Bd.h, fps: 1, visible: true }); send(band, bc);
        }
        else {
            // 0.35.0: the strip: dark down the panel's right edge, a hairline on its left side (stretched down)
            const S = G.side, sh = S.rows ? 720 : 4;
            band = cr.image({ target: 'panel', klass: 'overlay', z: 1, x: S.x, y: 0, w: S.w, h: 720, iw: S.w, ih: sh, fps: 1, visible: true });
            this.gStripRef = band; this._gStrip(false);
        }
        const Tw = G.tower, tc = new Canvas(Tw.w, Tw.h);
        tc.clear([0, 0, 0, 0]);
        tc.roundRect(1, 1, Tw.w - 2, Tw.top + Tw.r, Tw.r, Tw.color);
        tc.fillRect(1, Tw.top - 1, Tw.w - 2, Tw.h - Tw.top + 1, [0, 0, 0, 0]);   // clear what is under the tower's foot
        if (tc.strokeRoundRect) tc.strokeRoundRect(0.5, 0.5, Tw.w - 1, Tw.h + Tw.r, Tw.r, 1, Tw.line);
        // 0.33.2 (gM 'left'): the top left corner square, so the stripes touch the tower all along ("Dar lipite")
        if (gm === 'left') {
            // each pixel of the corner copied from the same column under it (side outline + fill), its top row from the top outline
            const R0 = Tw.r + 2, cp = (dx, dy, sx, sy) => { const d = (dy * Tw.w + dx) * 4, o = (sy * Tw.w + sx) * 4; for (let k = 0; k < 4; k++) tc.d[d + k] = tc.d[o + k]; };
            for (let y = 0; y < R0; y++) for (let x = 0; x < R0; x++) cp(x, y, x, y === 0 ? 0 : R0 + 1);
            for (let x = 0; x < R0; x++) cp(x, 0, R0 + 4, 0);
            for (let y = 0; y < R0; y++) cp(0, y, 0, R0 + 1);
        }
        // the tower ends at the line: below it only the two side lines (the zone between them is the car's)
        // 0.35.5 (gSide): black down to the panel's bottom beside the car's zone ("la viteza coboara pana jos cu negru");
        // the zone itself is a cutout, the car's
        // 0.41.1: fully black, opaque, as the strip ("E negru complet acolo?": it was #05070C at 94 %)
        if (this.gSide) { const K = Tw.color; for (let y = Tw.top - 1; y < Tw.h; y++) for (let x = 0; x < Tw.w; x++) { const i = (y * Tw.w + x) * 4; tc.d[i] = K[0]; tc.d[i + 1] = K[1]; tc.d[i + 2] = K[2]; tc.d[i + 3] = K[3]; } }
        else for (let y = Tw.top; y < Tw.h; y++) for (let x = 1; x < Tw.w - 1; x++) { const i = (y * Tw.w + x) * 4; tc.d[i] = tc.d[i + 1] = tc.d[i + 2] = tc.d[i + 3] = 0; }
        // 0.33.2 (gM 'top'): the three M colours along the tower's top, inside its round corners
        if (gm === 'top') {
            const third = Math.floor((Tw.w - 2) / 3);
            for (let y = 1; y < 1 + Mm.h * 2; y++) for (let x = 1; x < Tw.w - 1; x++) {
                const i = (y * Tw.w + x) * 4; if (tc.d[i + 3] < 128) continue;
                const c = Mm.colors[Math.min(2, Math.floor((x - 1) / third))]; tc.d[i] = c[0]; tc.d[i + 1] = c[1]; tc.d[i + 2] = c[2]; tc.d[i + 3] = 255;
            }
        }
        // 0.33.2 (gM 'left'): the three M stripes upright left of the tower, from its top to the panel's bottom (beside the
        // car's zone): the picture ML px wider to the left
        let pic = tc, px = Tw.x, pw = Tw.w;
        if (gm === 'left') {
            const ML = Mm.left.w * 3 + Mm.left.gap, wc = new Canvas(Tw.w + ML, Tw.h);
            wc.clear([0, 0, 0, 0]);
            for (let y = 0; y < Tw.h; y++) wc.d.set(tc.d.subarray(y * Tw.w * 4, (y + 1) * Tw.w * 4), (y * (Tw.w + ML) + ML) * 4);
            // the tops cut on a slant ("/", as in the M logo): each column starts Mm.left.slant px lower than the one right of it
            const SW = Mm.left.w * 3;
            Mm.colors.forEach((c, i) => { for (let x = i * Mm.left.w; x < (i + 1) * Mm.left.w; x++) wc.fillRect(x, Math.round((SW - 1 - x) * Mm.left.slant), 1, Tw.h, c); });
            pic = wc; px = Tw.x - ML; pw = Tw.w + ML;
        }
        const tower = cr.image({ target: 'panel', klass: 'overlay', z: 1, x: px, y: Tw.y, w: pw, h: Tw.h, iw: pw, ih: Tw.h, fps: 1, visible: true });
        send(tower, pic);
        // 0.35.3: the song's dark corner (shown with the song); 0.38.1: none when the layout has none (G.corner.off)
        let corner = null;
        if (!G.corner.off) {
        const CO = G.corner, cw = Math.round(CO.w / CO.k), ch = Math.round(CO.h / CO.k), cc = new Canvas(cw, ch);
        const sm = (t) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
            const px = x * CO.k, py = y * CO.k;
            const ax = 1 - sm((px - (CO.w - CO.fadeX)) / CO.fadeX), ay = sm(py / CO.fadeY);
            cc.fillRect(x, y, 1, 1, [CO.color[0], CO.color[1], CO.color[2], Math.round(255 * CO.a * ax * ay)]);
        }
        corner = cr.image({ target: 'panel', klass: 'overlay', z: 1, x: CO.x, y: CO.y, w: CO.w, h: CO.h, iw: cw, ih: ch, fps: 1, visible: false });
        send(corner, cc);
        }
        this.refs.g = { fade: fade, band: band, tower: tower, corner: corner };
        if (this.gSide && G.side.gauges) {
            // 0.35.5: two upright gauges (tank, oil) on the strip, each a picture sent on change; their icons once
            const GG = G.side.gauges, mk = (x) => cr.image({ target: 'panel', klass: 'overlay', z: 2, x: x, y: GG.y, w: GG.w, h: GG.h, iw: GG.w, ih: GG.h, fps: 1, visible: false });
            this.refs.g.tank = mk(GG.x[0]); this.refs.g.oil = mk(GG.x[1]);
            const IW = GG.icon, dx = GG.x[1] - GG.x[0], iw = dx + IW, ic = new Canvas(iw, IW), gr = [153, 163, 179, 255];
            ic.clear([0, 0, 0, 0]);
            // under each gauge: a fuel pump (body, window, hose) and an oil can (body, cap, spout, drop)
            const o1 = 0, o2 = dx;
            ic.roundRect(o1 + 3, 3, 10, 17, 2, gr); ic.fillRect(o1 + 5, 5, 6, 5, [5, 7, 12, 255]); ic.fillRect(o1 + 1, 19, 14, 2, gr);
            ic.fillRect(o1 + 14, 6, 2, 9, gr); ic.fillRect(o1 + 16, 6, 3, 2, gr); ic.fillRect(o1 + 17, 8, 2, 8, gr);
            ic.roundRect(o2 + 1, 9, 12, 8, 2, gr); ic.fillRect(o2 + 4, 6, 5, 3, gr); ic.convex([[o2 + 13, 11], [o2 + 19, 7], [o2 + 19, 9], [o2 + 13, 14]], gr);
            ic.circle(o2 + 18, 15, 1.6, gr);
            const ix = GG.x[0] + Math.round(GG.w / 2) - 9;
            const icons = cr.image({ target: 'panel', klass: 'overlay', z: 2, x: ix, y: GG.iconY, w: iw, h: IW, iw: iw, ih: IW, fps: 1, visible: true });
            send(icons, ic); this.refs.g.icons = icons;
            this.gGaugeShown = {};
        }
    }

    _gcardImage(B, lanes, two, into) {
        // 0.31.0: two = the street on two lines: the turn part B.two taller (the arrival block lower)
        // 0.37.0: into = { ref, h }: drawn into that layer (h tall, transparent under the card), not a new one
        if (two) B = Object.assign({}, B, { top: B.top + B.two });
        const P = 0, h = B.top + (lanes ? B.lanes : 0) + B.eta, W = B.w + 2 * P, H = into ? into.h : h + 2 * P;
        const ref = into ? into.ref : this.cr.image({ target: 'panel', klass: 'overlay', z: 1, x: B.x - P, y: B.y - P, w: W, h: H, iw: W, ih: H, fps: 1, visible: false });
        const Canvas = this.art.Canvas || require('./art').Canvas, cv = new Canvas(W, H), K = B.colors;
        cv.clear([0, 0, 0, 0]);
        if (B.none) { this.cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length)); return ref; }   // preview: no background
        if (B.noTop) {   // 0.30.5: only the lanes row (if any) and the arrival, all corners round
            cv.roundRect(P, P + B.top, B.w, h - B.top, B.r, K.eta);
            if (lanes) { cv.roundRect(P, P + B.top, B.w, B.lanes, B.r, K.lanes); cv.roundRect(P, P + B.top + B.lanes - B.r, B.w, B.r, 0, K.lanes); }
            this.cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
            return ref;
        }
        if (B.flatBottom) {
            // 0.33.0: G's module: round only at the top (it rises from the line), a fine line above the arrival, an outline
            cv.roundRect(P, P, B.w, h, B.r, K.eta); cv.fillRect(P, P + h - B.r, B.w, B.r, K.eta);
            if (B.sep) { const sx = B.sepX != null ? B.sepX : 24; cv.fillRect(P + sx, P + B.top, B.w - sx * 2, 1, B.sep); }
            if (B.outline && cv.strokeRoundRect) { cv.strokeRoundRect(P + 0.5, P + 0.5, B.w - 1, h + B.r, B.r, 1, B.outline); }
            this.cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
            return ref;
        }
        cv.roundRect(P, P, B.w, h, B.r, K.eta);
        const mid = B.top + (lanes ? B.lanes : 0);
        cv.roundRect(P, P, B.w, mid, B.r, lanes ? K.lanes : K.top);
        cv.roundRect(P, P + mid - B.r, B.w, B.r, 0, lanes ? K.lanes : K.top);
        if (lanes) { cv.roundRect(P, P, B.w, B.top, B.r, K.top); cv.roundRect(P, P + B.top - B.r, B.w, B.r, 0, K.top); }
        // 0.36.6: the black card: a fine line above the arrival and an outline, like the tower's; 0.37.0: and above the
        // next-turn row
        if (B.sep) { const sx = B.sepX != null ? B.sepX : 24; if (B.etaSep !== false) cv.fillRect(P + sx, P + mid, B.w - sx * 2, 1, B.sep); if (lanes) cv.fillRect(P + sx, P + B.top, B.w - sx * 2, 1, B.sep); }
        if (B.outline && cv.strokeRoundRect) cv.strokeRoundRect(P + 0.5, P + 0.5, B.w - 1, h - 1, B.r, 1, B.outline);
        this.cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        return ref;
    }

    _cardImage(C, z, under) {
        const P = CARD_PAD, W = C.w + 2 * P, H = C.h + 2 * P;
        const ref = this.cr.image({ target: 'panel', klass: 'overlay', z: z, x: C.x - P, y: C.y - P, w: W, h: H, iw: W, ih: H, fps: 1, visible: false });
        const Canvas = this.art.Canvas || require('./art').Canvas, cv = new Canvas(W, H);
        cv.clear([0, 0, 0, 0]);
        cardShadow(cv.d, W, H, P, C);
        cv.roundRect(P, P, C.w, C.h, C.r, C.color);
        if (cv.strokeRoundRect) cv.strokeRoundRect(P + 0.75, P + 0.75, C.w - 1.5, C.h - 1.5, C.r, 1.5, [52, 58, 70, 255]);
        // 0.30.0: "under the map": nothing left of the slanted edge (the map and the stripes are there), 1 px soft
        if (under) cutLeftOf(cv.d, W, H, C.x - P, C.y - P, (y) => L.slantX(this.v, y));
        this.cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        return ref;
    }

    /**
     * The side camera window (side.js, 0.23.0): only its background for now, the place of the camera picture. One
     * image sent once, at half resolution (a plain shape) and scaled up by the service; z 6, like the BC cards it hides.
     */
    _buildSide() {
        const cr = this.cr, v = this.v, K = v.side;
        if (!K) return;
        const edge = (y) => L.slantX(v, y) - K.gap - K.x;
        const h = L.PANEL.h, k = 2, iw = Math.ceil(edge(0) / k), ih = h / k;
        const Canvas = this.art.Canvas || require('./art').Canvas, cv = new Canvas(iw, ih);
        cv.clear([0, 0, 0, 0]);
        cv.fill([[0, 0], [edge(0) / k, 0], [edge(h) / k, ih], [0, ih]], '#0d1117');
        // 0.23.1: the left edge fades from transparent to opaque over K.fade px (smoothstep), so it does not end abruptly
        const fw = Math.round((K.fade || 0) / k), d = cv.d;
        for (let x = 0; x < fw && x < iw; x++) {
            const t = (x + 0.5) / fw, f = t * t * (3 - 2 * t);
            for (let y = 0; y < ih; y++) { const i = (y * iw + x) * 4 + 3; d[i] = Math.round(d[i] * f); }
        }
        const r = { shown: null };
        r.bg = cr.image({ target: 'panel', klass: 'overlay', z: 6, x: K.x, y: 0, w: iw * k, h: h, iw: iw, ih: ih, fps: 1, visible: false });
        cr.pixels(r.bg, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        this.refs.side = r;
    }

    /** The side camera window: 'left' / 'right' (open) or null (hidden). */
    setSide(dir) {
        dir = dir === 'left' || dir === 'right' ? dir : null;
        // 0.23.2: its picture (~0.55 MB) only once it is first wanted: built always (0.23.0), it filled cluster-render's
        // pixel memory and the turn card's background was refused, with the setting off too (a 330e in Thailand)
        if (!this.refs.side && dir) this._buildSide();
        const r = this.refs.side;
        if (!r) return;
        if (dir === r.shown) return;
        const on = !!dir;
        if (!!r.shown !== on) this.cr.set(r.bg, { visible: on });
        r.shown = dir;
        if (this.sideShown !== on) {
            this.sideShown = on;
            this._applyBc(on ? 0 : this.bcWant);
            this._mediaVis();
        }
    }

    /**
     * The BC button (0.8.19, 4 presses): 0 the media card (if something is playing), 1 tyre pressure, 2 consumption, 3 nothing.
     */
    setBc(mode) {
        this.bcWant = mode;
        // 0.23.0: while the side camera window is open the cards (BC, media) stay hidden; they come back after it
        // 0.30.0: card "None" has the BC card again (Figma 255:2, under the map), in 3 steps (main.js)
        this._applyBc(this.sideShown ? 0 : mode);
    }

    _applyBc(mode) {
        const r = this.refs.bc, b = this.bcState;
        if (!r) return;
        mode = mode === 1 || mode === 2 || mode === 3 ? mode : 0;
        if (mode === b.mode) return;
        const old = b.mode;
        b.mode = mode;
        this._limitVis();   // 0.31.2: the speed limit sign hides under an open BC card
        this._mediaVis();
        if (this.circle) this._turnAgain();   // 0.49.2: Part: the BC views in the turn's circle, the turn again after them
        const card = mode === 1 || mode === 2, was = old === 1 || old === 2;
        const items = (m) => Object.keys(r.t[m]).map((k) => r.t[m][k]).concat(r.parts[m]);
        // 0.20.0 (Figma 137:244-137:420): the card fades in when it appears; going away it is hidden at once.
        // 0.20.4: from one card to the other, on the same background, the old contents fade out (BC_OUT_MS) and only
        // then the new ones fade in (BC_IN_MS): no overlap
        if (was) {
            if (card) this._fade(items(old), 0, BC_OUT_MS);
            else items(old).forEach((ref) => this._fadeOff(ref));
        }
        if (card && r.card && this.bcCardBad && !this.bcRetryT) this._bcCardAgain();
        if (card && !r.card) r.card = this.g ? this._gTyreCard() : this.circle ? this._circleBcDisc() : (this.round ? this._discImage(5) : this.noCard ? this._cardImage(L.NONE.bc.card, 5, true) : this._cardImage(this.v.bc.card, 5));
        if (r.card) {
            if (card && !was) this._fade([r.card], 1, BC_IN_MS, 0);
            else if (!card) this._fadeOff(r.card);
        }
        b.shown = {}; b.ty = '';
        this._bcTexts();
        // 0.20.7: when the card itself appears, its contents only after it (the texts came before the background, the
        // user 11.12.2026)
        if (card) this._fade(items(mode), 1, BC_IN_MS, 0, was ? BC_OUT_MS : BC_IN_MS);
    }

    /**
     * 0.20.0: opacity from where it is (or `from`) to `to` in ms, with set() at ~30 Hz (no shader, no animate). To 0:
     * hidden at the end. Without timers (tests) the end value at once. 0.20.4: `delay` ms at `from` first.
     */
    _fade(refs, to, ms, from, delay) {
        const now = this.now();
        refs.forEach((ref) => {
            if (!ref) return;
            const cur = from !== undefined ? from : (this.ops[ref] !== undefined ? this.ops[ref] : (to ? 0 : 1));
            // 0.20.5: with a delay, visible only when its turn comes (on the cluster the opacity may not apply to every
            // layer: the new contents showed over the old ones at once, the user 10.12.2026)
            const wait = to > 0 && delay > 0;
            if (to > 0) this.cr.set(ref, wait ? { visible: false, opacity: cur } : { visible: true, opacity: cur });
            this.ops[ref] = cur;
            this.fades[ref] = { from: cur, to: to, t0: now + (delay || 0), ms: ms, show: wait };
        });
        if (!this.timers) { this.fadeStep(Infinity); return; }
        if (!this.fadeTick) {
            this.fadeTick = setInterval(() => { try { this.fadeStep(); } catch (e) { this.log.warn('fade: ' + e); } }, Car.STEP_MS);
            if (this.fadeTick.unref) this.fadeTick.unref();
        }
    }

    _fadeOff(ref) {
        if (!ref) return;
        delete this.fades[ref];
        this.ops[ref] = 0;
        this.cr.set(ref, { visible: false });
    }

    /** One fade step (the timer; tests call it, Infinity = the end). */
    fadeStep(at) {
        const now = at === undefined ? this.now() : at;
        Object.keys(this.fades).forEach((k) => {
            const f = this.fades[k], ref = Number(k);
            if (now < f.t0) return;
            if (f.show) { f.show = false; this.cr.set(ref, { visible: true }); }
            const u = f.ms > 0 ? Math.min(1, Math.max(0, (now - f.t0) / f.ms)) : 1;
            const op = Math.round((f.from + (f.to - f.from) * u) * 100) / 100;
            if (op !== this.ops[ref]) { this.ops[ref] = op; this.cr.set(ref, { opacity: op }); }
            if (u >= 1) {
                delete this.fades[ref];
                if (f.to <= 0) this.cr.set(ref, { visible: false });
            }
        });
        if (!Object.keys(this.fades).length && this.fadeTick) { clearInterval(this.fadeTick); this.fadeTick = null; }
    }

    /** Pressure (bar) and target, [FS, FD, SS, SD], null = unknown. */
    setTyres(p, target, temps) {
        const b = this.bcState;
        if (!b) return;
        if (temps) b.tyreTemps = temps.slice(0, 4);
        if (p) b.tyres = p.slice(0, 4);
        if (target) b.target = target.slice(0, 4);
        this._bcTexts();
    }

    /** Instant consumption (L.instCons: { n, u } or null), replacing the range in the circle (0.8.5). */
    setInstCons(c) {
        this.instCons = c || null;
        if (this.bcState) { this.bcState.inst = c; this._bcTexts(); }
        if (this.consInst) this._bottom({});   // 0.44.0: G's strip shows it (0.49.2: Part's bottom row)
    }

    /** 0.44.0: G's strip (0.49.2: and Part's bottom row): the instant consumption in place of the average (BC step 2) or not. */
    setConsInst(on) {
        on = !!on;
        if (on === !!this.consInst) return;
        this.consInst = on;
        this._bottom({});
    }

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
        // 0.36.0: G's card always has the temperatures (the car's °C unless the setting says °F); empty while unknown
        const tu = this.g || this.circle ? this.tyreTemperature || 'C' : this.tyreTemperature;   // 0.49.2: Part's circle as G
        if (b.mode === 1 && tu) {
            ['fl', 'fr', 'rl', 'rr'].forEach((wheel, i) => {
                const t = b.tyreTemps[i];
                const c = tu === 'F' ? (t - 32) * 5 / 9 : t;
                vals[wheel + 'Temp'] = t == null ? '' : Math.round(U.temp(c, u)) + ' °' + u.temp;
            });
        }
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

    _buildTurn() {
        if (this.circle) { this._buildCircle(); return; }   // 0.49.0
        const cr = this.cr, R = this.v.turn, C = this.C;
        const fr = this._fonts();
        if (!fr) return;
        const fonts = this.fonts, refs = {};
        refs.font_big = fr.big; refs.font_small = fr.small;
        const RD = this.round;
        if (RD) { refs.disc = this._discImage(0); refs.discOn = false; }
        if (C.bg && C.next) {
            // 0.37.0: G: one picture, as tall as the tallest card (two street lines and the next-turn row), redrawn when
            // the card's shape changes (_gBg): 2 layers fewer than one picture per shape
            const B = C.bg, H = B.top + B.two + B.lanes + B.eta;
            refs.bg = cr.image({ target: 'panel', klass: 'overlay', z: 1, x: B.x, y: B.y, w: B.w, h: H, iw: B.w, ih: H, fps: 1, visible: false });
            refs.bgH = H; refs.bgL = null; refs.bg2 = null;
        } else if (C.bg) {
            refs.bg = this._gcardImage(C.bg, false); refs.bgL = C.noStrip ? null : this._gcardImage(C.bg, true);
            refs.bg2 = null;   // 0.31.0: the street on two lines; 0.36.6: made the first time it is wanted (pixel memory)
        }
        const A = C.arrow;
        if (C.arrowImg) {
            // 0.31.0: the new arrows (turn_icons.js) as a picture, redrawn on each new turn: no shader
            refs.arrow = cr.image({ target: 'panel', klass: 'overlay', z: 2, x: R.x + A.x, y: R.y + A.y, w: A.w, h: A.h, iw: A.w, ih: A.h, fps: 1, visible: false });
        } else {
        refs.arrow = cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: R.x + A.x, y: R.y + A.y, w: A.w, h: A.h, fs: S.ARROW_FS, visible: false });
        cr.uniform(refs.arrow, 'u_size', [A.w, A.h]);
        cr.uniform(refs.arrow, 'u_color', [1, 1, 1, 1]);
        }
        refs.texts = {};
        Object.keys(C.texts).forEach((k) => {
            const t = C.texts[k], f = fonts[t.font], h = f.px(t.em);
            refs.texts[k] = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x + t.x, y: R.y + t.y, w: t.w, h: h,
                font: refs['font_' + t.font], size: h, color: t.color, align: t.align || 'left', max: 48, text: '', visible: false });
        });
        if (C.texts.road.two) {
            // 0.30.3: the CarPlay card's street on up to two lines
            const t = C.texts.road, h = fonts.small.px(t.em);
            refs.road2 = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x + t.x, y: R.y + t.y + t.lh, w: t.w, h: h,
                font: refs.font_small, size: h, color: t.color, align: 'left', max: 48, text: '', visible: false });
        }
        if (C.eta) {
            // 0.30.3: "Ajungi la" (regular) + the arrival time (bold), then the time and km left
            const E = C.eta, hl = fonts.small.px(E.label.em), hb = fonts.big.px(E.label.em), hs = fonts.small.px(E.sub.em);
            refs.etaLabel = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x + E.label.x, y: R.y, w: 160, h: hl,
                font: refs.font_small, size: hl, color: E.label.color, align: 'left', max: 24, text: '', visible: false });
            // the time "bold": the theme has one typeface (art.js bfont), so drawn twice, the second 1 px to the right
            refs.etaTime = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x + E.label.x, y: R.y, w: 150, h: hl,
                font: refs.font_small, size: hl, color: [1, 1, 1, 1], align: 'left', max: 12, text: '', visible: false });
            refs.etaTimeS = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x + E.label.x + 1, y: R.y, w: 150, h: hl,
                font: refs.font_small, size: hl, color: [1, 1, 1, 1], align: 'left', max: 12, text: '', visible: false });
            refs.etaSub = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x + E.sub.x, y: R.y, w: 290, h: hs,
                font: refs.font_small, size: hs, color: E.sub.color, align: 'left', max: 32, text: '', visible: false });
        }
        if (RD) {
            // 0.27.2: the street's second line (the turn alone: "Exit 2 - Centura Bucuresti" was cut)
            const t = C.texts.road, h = fonts.small.px(t.em);
            refs.road2 = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x + t.x, y: R.y + t.y + h, w: t.w, h: h,
                font: refs.font_small, size: h, color: t.color, align: 'center', max: 48, text: '', visible: false });
        }
        // arrival time, time and km remaining on a single row at the bottom (C.trip, panel coordinates)
        if (!C.eta) {   // (0.30.4: the CarPlay card has its own arrival rows: no trip row, one layer less)
            const P = C.trip, h = fonts[P.font].px(P.em);
            refs.trip = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: P.x, y: P.y, w: P.w, h: h,
                font: refs['font_' + P.font], size: h, color: P.color, align: 'left', max: 48, text: '', visible: false });
        }
        // 0.37.0: G: the road number's badge (a picture redrawn when the code changes) and the next-turn row (a picture:
        // the small arrow, the distance and the next street's badge; the street a text after it)
        if (C.arrival) refs.arrival = cr.image({ target: 'panel', klass: 'overlay', z: 3, x: R.x, y: R.y, w: C.arrival.w, h: C.arrival.h, iw: C.arrival.w, ih: C.arrival.h, fps: 1, visible: false });   // 0.43.0
        if (C.codes) refs.code = cr.image({ target: 'panel', klass: 'overlay', z: 3, x: R.x, y: R.y, w: C.codes.w, h: C.codes.h, iw: C.codes.w, ih: C.codes.h, fps: 1, visible: false });
        if (C.next) {
            const N = C.next, nw = C.bg.w - 2 * N.x, nh = C.bg.lanes, hr = fonts.small.px(N.em);
            refs.next = cr.image({ target: 'panel', klass: 'overlay', z: 2, x: R.x + N.x, y: R.y, w: nw, h: nh, iw: nw, ih: nh, fps: 1, visible: false });
            refs.nextRoad = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x + N.x, y: R.y, w: nw, h: hr,
                font: refs.font_small, size: hr, color: N.color, align: 'left', max: 48, text: '', visible: false });
        }
        // the row below the card: background, lanes, "then" + small arrow + distance
        // 0.30.6: C.noStrip (the CarPlay card, the user: "Then si benzile le putem elimina?"): none of it, 6 layers less
        const St = C.strip, Th = St.then, y = R.y + St.y, small = fonts.small;
        if (!C.noStrip) {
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
            font: refs.font_small, size: small.px(Th.text.em), color: [0.54, 0.59, 0.66, 1], align: 'left', max: 8, text: this.tr('then'), visible: false });
        refs.thenArrow = cr.effect({ target: 'panel', klass: 'overlay', z: 2, x: R.x, y: y + Th.arrow.y, w: Th.arrow.w, h: Th.arrow.h, fs: S.ARROW_FS, visible: false });
        cr.uniform(refs.thenArrow, 'u_size', [Th.arrow.w, Th.arrow.h]);
        cr.uniform(refs.thenArrow, 'u_color', [1, 1, 1, 1]);
        refs.thenGap = cr.text({ target: 'panel', klass: 'overlay', z: 2, x: R.x, y: y + Th.gap.y, w: Th.gap.w, h: small.px(Th.gap.em),
            font: refs.font_small, size: small.px(Th.gap.em), color: [0.54, 0.59, 0.66, 1], align: 'left', max: 16, text: '', visible: false });
        }
        this.refs.turn = refs;
        this.turnShown = { visible: false, arrow: '', texts: {}, strip: '', lanes: '', thenArrow: '', gap: '', vis: {} };
        // all start hidden
        [refs.arrow, refs.strip, refs.lanes, refs.thenText, refs.thenArrow, refs.thenGap, refs.road2, refs.code, refs.next, refs.nextRoad, refs.arrival]
            .concat(Object.keys(refs.texts).map((k) => refs.texts[k])).filter((ref) => ref).forEach((ref) => { this.turnShown.vis[ref] = false; });
    }

    /** 0.49.2: the circle's picture (D + 24 square): a soft shadow round it, the fill, a fine ring; col = GC.circle.night / day. */
    _circlePixels(col, line) {
        const Canvas = this.art.Canvas || require('./art').Canvas, D = this.circleAt.d, P = D + 24, cv = new Canvas(P, P), c0 = P / 2, rr = D / 2;
        cv.clear([0, 0, 0, 0]);
        for (let i = 12; i >= 1; i--) cv.circle(c0, c0 + 3, rr + i, [0, 0, 0, Math.round(10 * (13 - i) / 12)]);
        cv.circle(c0, c0, rr, col.fill);
        cv.arc(c0, c0, rr - 2, rr, 0, 360, col.ring);
        if (line) cv.fillRect(Math.round(c0 - line.w / 2), 12 + line.y, line.w, 1, col.line);
        return Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length);
    }

    /**
     * 0.49.2 (Part): the BC button's tyre pressure in the turn's circle ("Vreau sa apara in acelasi cerc"), in refs.bc as
     * B8's so _applyBc / _bcTexts drive it: Full's card (the car seen from above, the pressures, the temperatures, the
     * wheel dots). Always dark (the car picture is made for a dark ground); the disc itself on the first press. Step 2
     * is the instant consumption in the bottom row (setConsInst), as G's strip ("Ala de consum nu imi place").
     */
    _buildCircleBc() {
        const cr = this.cr, fr = this._fonts(), K = L.GC.bc, A0 = this.circleAt, cx = A0.x + A0.d / 2, cy = A0.y + A0.d / 2;
        const r = { t: { 1: {}, 2: {} }, card: null }, TY = K.tyre, white = [1, 1, 1, 1];
        r.dots = [];
        [-1, 1].forEach((sy, j) => [-1, 1].forEach((sx) => {
            r.dots.push(this._bar(Math.round(cx + sx * TY.dotDx - TY.dot / 2), Math.round(cy + TY.rows[j] + TY.dotDy - TY.dot / 2), TY.dot, TY.dot, 6, [0.6, 0.6, 0.6, 1]));
        }));
        const top = carTop(), CH = TY.car.h, CW = Math.round(CH * top.width / top.height);
        r.car = cr.image({ target: 'panel', klass: 'overlay', z: 6, x: Math.round(cx - CW / 2), y: Math.round(cy + TY.car.dy - CH / 2), w: CW, h: CH, iw: CW, ih: CH, fps: 1, visible: false });
        cr.pixels(r.car, null, carTopPixels(top, CW, CH));
        r.parts = { 1: r.dots.concat([r.car]), 2: [] };
        if (fr) {
            const add = (m, k, dx, y, w, em, font, color, text) => {
                const h = this.fonts[font].px(em);
                r.t[m][k] = cr.text({ target: 'panel', klass: 'overlay', z: 7, x: Math.round(cx + dx - w / 2), y: Math.round(cy + y), w: w, h: h, font: fr[font], size: h,
                    color: color, align: 'center', max: 32, text: text, visible: false });
            };
            add(1, 'title', 0, TY.title.y, TY.title.w, TY.title.em, 'small', K.grey, this.tr('PRESSURE'));
            ['fl', 'fr', 'rl', 'rr'].forEach((k, i) => {
                const dx = (i % 2 ? 1 : -1) * TY.cellDx, y = TY.rows[i >> 1];
                add(1, k, dx, y, TY.cellW, TY.pEm, 'big', white, '');
                add(1, k + 'Temp', dx, y + TY.tDy, TY.cellW, TY.tEm, 'small', K.grey, '');
            });
        }
        this.refs.bc = r;
        this.bcState = { mode: 0, tyreTemps: [], tyres: [null, null, null, null], target: [null, null, null, null], cons: null, range: null, inst: null, speed: null, shown: {}, ty: '' };
    }

    _circleBcDisc() {
        const A0 = this.circleAt, P = A0.d + 24, X = Math.round(A0.x), Y = Math.round(A0.y);
        const ref = this.cr.image({ target: 'panel', klass: 'overlay', z: 5, x: X - 12, y: Y - 12, w: P, h: P, iw: P, ih: P, fps: 1, visible: false });
        this.cr.pixels(ref, null, this._circlePixels(L.GC.circle.night));
        return ref;
    }

    /**
     * 0.49.0: Part + turn card (layout.js GC): the turn in a round badge on the M stripes: its picture (the disc, its
     * ring and the fine line, black or white by "Card colours"), the arrow (a picture), the distance (bold: drawn twice,
     * 1 px apart), the road number's badge and the street, the arrival (GC.next: the next turn, off since 0.49.1).
     */
    _buildCircle() {
        const cr = this.cr, fr = this._fonts();
        if (!fr) return;
        const K = L.GC, A0 = this.circleAt, D = A0.d, X = Math.round(A0.x), Y = Math.round(A0.y), col = this.dayLook ? K.circle.day : K.circle.night;
        const Canvas = this.art.Canvas || require('./art').Canvas, f = this.fonts, refs = { font_big: fr.big, font_small: fr.small };
        const img = (x, y, w, h, z) => cr.image({ target: 'panel', klass: 'overlay', z: z, x: x, y: y, w: w, h: h, iw: w, ih: h, fps: 1, visible: false });
        const txt = (font, em, x, y, w, color, align, max) => {
            const h = f[font].px(em);
            return cr.text({ target: 'panel', klass: 'overlay', z: 3, x: x, y: y, w: w, h: h, font: refs['font_' + font], size: h, color: color, align: align, max: max || 48, text: '', visible: false });
        };
        // the disc: a soft shadow round it, the fill, a fine ring, the line above the next turn
        const P = D + 24;
        refs.bg = img(X - 12, Y - 12, P, P, 2);
        cr.pixels(refs.bg, null, this._circlePixels(col, K.line));
        refs.arrow = img(Math.round(X + D / 2 - K.arrow.w / 2), Y + K.arrow.y, K.arrow.w, K.arrow.w, 3);
        const side = 40;
        refs.dist = [0, 1].map((i) => txt('big', K.dist.em, X + side + i, Y + K.dist.y, D - 2 * side, col.text, 'center', 16));
        refs.road = txt('small', K.road.em, X, Y + K.road.y, K.road.w, col.text, 'left');
        refs.road2 = K.two ? txt('small', K.road.em, Math.round(X + D / 2 - K.two.w2 / 2), Y + K.two.road2, K.two.w2, col.text, 'center') : null;
        refs.code = this.C.codes ? img(X, Y, this.C.codes.w, this.C.codes.h, 3) : null;
        const N = K.next;
        refs.next = N ? img(Math.round(X + D / 2 - N.w / 2), Y + N.y, N.w, N.h, 3) : null;
        refs.eta = txt('small', K.eta.em, Math.round(X + D / 2 - K.eta.w / 2), Y + K.eta.y, K.eta.w, col.dim, 'center', 32);
        // 0.49.2: the range at arrival on a row under it, as Full's ("Pune autonomia la destinatie si in cercul din Part",
        // "dedesubt, rand nou")
        const AR = this.C.arrival;
        refs.arrival = AR ? img(X, Y, AR.w, AR.h, 3) : null;
        this.refs.turn = refs;
        this.turnShown = { visible: false, vis: {}, texts: {} };
        [refs.bg, refs.arrow, refs.dist[0], refs.dist[1], refs.road, refs.road2, refs.code, refs.next, refs.eta, refs.arrival].filter((x) => x).forEach((x) => { this.turnShown.vis[x] = false; });
    }

    _circleTurn(m, dest) {
        const r = this.refs.turn;
        if (!r || !r.bg) return null;
        this.lastTurn = [m, dest];
        const K = L.GC, A0 = this.circleAt, D = A0.d, X = Math.round(A0.x), Y = Math.round(A0.y), cx = X + D / 2, col = this.dayLook ? K.circle.day : K.circle.night;
        const small = this.fonts.small, sh = this.turnShown, C = this.C;
        const off = this.carSt || (this.cardOff && this.etaOff);
        const full = off ? null : T.cardView(m, dest, this.now(), null, 0, this.timeFormat);
        // (0.49.2: the turn gives the circle to the BC button while it shows the pressure / the consumption)
        const bcOpen = !!(this.bcState && (this.bcState.mode === 1 || this.bcState.mode === 2));
        const card = full && !this.cardOff && !bcOpen ? full : null, tripVis = !!full && !this.etaOff;
        const vis = !!card;
        sh.visible = vis;
        [r.bg, r.arrow, r.dist[0], r.dist[1]].forEach((x) => this._vis(x, vis));
        this.cardVis = vis; this._noPhoneVis();
        if (!card) {
            [r.road, r.road2, r.code, r.next, r.eta, r.arrival].forEach((x) => this._vis(x, false));
            return full && tripVis ? full : null;
        }
        const Canvas = this.art.Canvas || require('./art').Canvas, A = this.art.drawTextIn ? this.art : require('./art');
        const hex = (c) => '#' + c.slice(0, 3).map((v) => ('0' + Math.round(v * 255).toString(16)).slice(-2)).join('');
        const arrowFit = { left: 8, box: 80, hole: this.dayLook ? [255, 255, 255, 255] : null, color: this.dayLook ? [10, 12, 16, 255] : null };
        // the street with its road number, centred on the circle's axis; on two lines when it needs them
        const code = this._codeOf(card.road), Kc = C.codes, em = K.road.em, wf = (s) => small.width(s, em);
        const bw = code && Kc ? this._codeW(code.code) : 0, gap = bw ? Kc.gap : 0;
        const full0 = code ? [code.before, code.after].filter(Boolean).join(' ') : card.road || '', W1 = K.road.w - bw - gap;
        let road = full0, road2 = '';
        if (K.two && wf(full0) > W1) {
            // two lines split where they are most even (no word left alone on the second): the first beside the badge,
            // the second cut with "..." when it is still too long
            const words = full0.split(/\s+/);
            let best = -Infinity, bestK = 0;
            for (let k = 1; k < words.length; k++) {
                const a1 = wf(words.slice(0, k).join(' ')), a2 = wf(words.slice(k).join(' '));
                if (a1 > W1) break;
                const score = Math.min(a1 + bw + gap, a2) - (a2 > K.two.w2 ? a2 - K.two.w2 : 0);
                if (score > best) { best = score; bestK = k; }
            }
            if (!bestK) { road = T.fit(full0, W1, wf); road2 = ''; }
            else { road = words.slice(0, bestK).join(' '); road2 = T.fit(words.slice(bestK).join(' '), K.two.w2, wf); }
        } else road = T.fit(full0, W1, wf);
        const two = !!road2, RW = two ? K.two : null;
        const rows = { arrow: two ? RW.arrow : K.arrow, dist: two ? RW.dist : K.dist.y, road: two ? RW.road : K.road.y, eta: two ? RW.eta : K.eta.y };
        // the arrow, its drawn top at rows.arrow.y + top whatever its shape (the same room above every sign)
        const a = card.arrow, AW = rows.arrow.w, ak = [a.mode, a.angle, a.side, AW].join(',');
        if (ak !== sh.arrow) {
            sh.arrow = ak;
            const d = TI.draw(Canvas, a, AW, arrowFit), B = K.arrow.w, out = Buffer.alloc(B * B * 4);
            // its drawn part: the top (for the room above it) and the left / right (centred on the circle's axis)
            let y0 = -1, x0a = AW, x1a = -1;
            for (let yy = 0; yy < AW; yy++) for (let xx = 0; xx < AW; xx++) if (d[(yy * AW + xx) * 4 + 3] > 128) { if (y0 < 0) y0 = yy; if (xx < x0a) x0a = xx; if (xx > x1a) x1a = xx; }
            const ox = Math.max(0, Math.min(B - AW, Math.round(B / 2 - (x1a >= 0 ? (x0a + x1a + 1) / 2 : AW / 2))));
            for (let yy = 0; yy < AW; yy++) for (let xx = 0; xx < AW; xx++) { const i = (yy * AW + xx) * 4, o = (yy * B + ox + xx) * 4; out[o] = d[i]; out[o + 1] = d[i + 1]; out[o + 2] = d[i + 2]; out[o + 3] = d[i + 3]; }
            this.cr.pixels(r.arrow, null, out);
            sh.arrowY = Y + rows.arrow.y + rows.arrow.top - Math.max(0, y0);
        }
        if (sh.arrowAt !== sh.arrowY) { sh.arrowAt = sh.arrowY; this.cr.set(r.arrow, { y: sh.arrowY }); }
        // the rows' places (one street line or two)
        if (sh.rowsTwo !== two) {
            sh.rowsTwo = two;
            r.dist.forEach((x) => this.cr.set(x, { y: Y + rows.dist }));
            this.cr.set(r.eta, { y: Y + rows.eta });
            sh.road = null; sh.codeAt = null;
        }
        // the distance (bold); "toward X" with no distance: the street alone
        if (sh.dist !== card.dist) { sh.dist = card.dist; r.dist.forEach((x) => this.cr.setText(x, card.dist || '')); }
        const rw = Math.ceil(wf(road)), x0 = Math.round(cx - (bw + gap + rw) / 2), hr = small.px(em);
        this._vis(r.road, !!road);
        const rk = [road, x0 + bw + gap, rows.road].join('|');
        if (road && sh.road !== rk) { sh.road = rk; this.cr.setText(r.road, road); this.cr.set(r.road, { x: x0 + bw + gap, y: Y + rows.road }); }
        this._vis(r.road2, two);
        if (two && sh.road2 !== road2) { sh.road2 = road2; this.cr.setText(r.road2, road2); }
        this._vis(r.code, !!bw);
        if (bw) {
            if (sh.code !== code.code) {
                sh.code = code.code;
                const cv = new Canvas(Kc.w, Kc.h);
                cv.clear([0, 0, 0, 0]);
                this._codeDraw(cv, 0, 0, code, bw);
                this.cr.pixels(r.code, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
            }
            const cy0 = Y + rows.road + Math.round((hr - Kc.h) / 2), at = x0 + ',' + cy0;
            if (sh.codeAt !== at) { sh.codeAt = at; this.cr.set(r.code, { x: x0, y: cy0 }); }
        }
        // the next turn: its arrow, the distance to it and its street, centred in one picture
        const N = K.next, nx = N ? card.next : null;   // (0.49.1: no next-turn row)
        this._vis(r.next, !!nx);
        if (nx) {
            const nroad = this._codeOf(nx.road), ntxt = nroad ? [nroad.code, nroad.after || nroad.before].filter(Boolean).join(' ') : nx.road || '';
            const key = [nx.arrow.mode, nx.arrow.angle, nx.arrow.side, nx.gap, ntxt].join('|');
            if (sh.next !== key) {
                sh.next = key;
                const cv = new Canvas(N.w, N.h), nwf = (s) => small.width(s, N.em);
                cv.clear([0, 0, 0, 0]);
                const g1 = nx.gap || '', g1w = g1 ? Math.ceil(nwf(g1)) + 10 : 0;
                const t2 = T.fit(ntxt, N.w - N.arrow - 10 - g1w, nwf), tw = N.arrow + 10 + g1w + Math.ceil(nwf(t2));
                let x = Math.max(0, Math.round((N.w - tw) / 2));
                const ar = TI.draw(Canvas, nx.arrow, N.arrow, { left: 8, box: 80, color: this.dayLook ? [60, 66, 76, 255] : [158, 168, 184, 255] }), ay = Math.round((N.h - N.arrow) / 2);
                for (let yy = 0; yy < N.arrow; yy++) for (let xx = 0; xx < N.arrow; xx++) {
                    const i = (yy * N.arrow + xx) * 4, o = ((ay + yy) * N.w + x + xx) * 4;
                    if (ar[i + 3]) { cv.d[o] = ar[i]; cv.d[o + 1] = ar[i + 1]; cv.d[o + 2] = ar[i + 2]; cv.d[o + 3] = ar[i + 3]; }
                }
                x += N.arrow + 10;
                const base = Math.round(N.h / 2 + N.em * 0.36);
                if (g1) { A.drawTextIn('inter', cv, g1, x, base, N.em, hex(col.text), 'left'); x += g1w; }
                A.drawTextIn('inter', cv, t2, x, base, N.em, hex(col.dim), 'left');
                this.cr.pixels(r.next, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
            }
        }
        // the arrival: the time and the time left
        const eta = tripVis ? [full.eta, full.left].filter(Boolean).join('  \u00b7  ') : '';
        this._vis(r.eta, !!eta);
        if (eta && sh.eta !== eta) { sh.eta = eta; this.cr.setText(r.eta, eta); }
        // the range at arrival ("515" and the pump, coloured by its level) on its own row under it, centred
        if (r.arrival) {
            const AR = C.arrival, eem = K.eta.em, km = eta && full.distM != null && this.rangeKm != null ? this.rangeKm - full.distM / 1000 : null;
            let ak = null, aw = 0;
            if (km != null) {
                const n = String(Math.round(U.dist(km, this.u))), lvl = km < AR.out ? 'out' : km < AR.low ? 'low' : 'ok';
                const dimC = col.dim.map((v, k) => (k < 3 ? v * 255 : 255)), nw = Math.ceil(small.width(n, eem));
                const PW = AR.pump || 0, PG = PW ? Math.ceil(small.width(' ', eem)) + 3 : 0;
                aw = Math.min(AR.w, nw + PW + PG + 2);
                ak = { txt: n, dot: '', em: eem, dw: 0, nw: nw, pad: 0, PW: PW, PG: PG, col: lvl === 'ok' ? dimC : AR.colors[lvl], sc: dimC, chip: null };
            }
            this._vis(r.arrival, !!ak);
            if (ak) {
                const key = [ak.txt, ak.col.join()].join('|');
                if (sh.arrival !== key) { sh.arrival = key; this._arrivalDraw(r.arrival, ak); }
                const hl = small.px(eem), at = [Math.round(cx - aw / 2), Y + rows.eta + K.eta.range + Math.round((hl - AR.h) / 2)].join(',');
                if (sh.arrivalAt !== at) { sh.arrivalAt = at; const q = at.split(','); this.cr.set(r.arrival, { x: +q[0], y: +q[1] }); }
            }
        }
        return card;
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
        if (this.C.noStrip) return;
        const n = card && card.lanes ? card.lanes.n : 0, then = !!(card && card.then), on = !!card && (n > 0 || then);
        this._vis(r.strip, on && !St.noBg);   // 0.27.0: the round card's lanes have no strip of their own
        this._vis(r.lanes, on && n > 0);
        [r.thenText, r.thenArrow, r.thenGap].forEach((ref) => this._vis(ref, on && then));
        // 0.30.6: inline with lanes: no "then" word (the row is the card's width: 4 lanes, the arrow and "120 m" fit)
        if (Th.inline && n) this._vis(r.thenText, false);
        if (!on) return;
        const lw = n * St.cell, tx = St.pad + (n ? lw + St.pad : 0);
        // 0.30.6: Th.inline: "then", the small arrow and the distance on one line, centred up / down in the row
        const small = this.fonts.small, IG = 8;
        const itw = Th.inline && then && !n ? Math.ceil(small.width(this.tr('then'), Th.text.em)) : 0;
        const igw = Th.inline && then ? Math.ceil(small.width(card.then.gap || '', Th.gap.em)) : 0;
        const iw = (itw ? itw + IG : 0) + Th.arrow.w + (igw ? IG + igw : 0);
        let w = Math.min(St.maxW || R.w, then ? (Th.inline ? tx + iw + St.pad : tx + Th.gap.dx + Th.gap.w) : tx);
        if (this.C.bg && this.C.bg.noTop) w = this.C.bg.w;   // the CarPlay card: its lanes row is the card's width
        // centered under the card (the center moves with the text width), never left of the card's edge: many lanes
        // and a "then" are wider than the card, and centered they went off the panel on the left
        const x0 = this.C.left ? R.x : Math.max(R.x, Math.round(this._turnCx(card) - w / 2));   // 0.30.3: the CarPlay card: from its left edge
        // 0.30.6: C.center: the lanes and the "then" group centred in the row
        const cw = lw + (n && then ? St.pad : 0) + (then ? (Th.inline ? iw : Th.gap.dx + Th.gap.w) : 0);
        const gx = this.C.center ? Math.round((w - cw) / 2) - (n ? St.pad : 0) : 0;
        const key = n + '|' + then + '|' + x0 + '|' + itw + '|' + igw;
        if (key !== sh.strip) {
            sh.strip = key;
            this.cr.set(r.strip, { x: x0, w: w });
            this.cr.uniform(r.strip, 'u_size', [w, St.h]);
            if (n) {
                this.cr.set(r.lanes, { x: x0 + gx + St.pad - 10, w: lw + 20 });
                this.cr.uniform(r.lanes, 'u_size', [lw + 20, St.h]);
            }
            const tx2 = this.C.center ? gx + (n ? St.pad + lw + St.pad : 0) : tx;
            if (Th.inline) {
                const y = R.y + St.y, ht = small.px(Th.text.em), hg = small.px(Th.gap.em);
                this.cr.set(r.thenText, { x: x0 + tx2, y: y + Math.round((St.h - ht) / 2) });
                this.cr.set(r.thenArrow, { x: x0 + tx2 + (itw ? itw + IG : 0), y: y + Math.round((St.h - Th.arrow.h) / 2) });
                this.cr.set(r.thenGap, { x: x0 + tx2 + (itw ? itw + IG : 0) + Th.arrow.w + IG, y: y + Math.round((St.h - hg) / 2) });
            } else {
            this.cr.set(r.thenText, { x: x0 + tx + (Th.text.dx || 0) });
            this.cr.set(r.thenArrow, { x: x0 + tx + Th.arrow.dx });
            this.cr.set(r.thenGap, { x: x0 + tx + Th.gap.dx });
            }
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
        if (this.circle) return this._circleTurn(m, dest);   // 0.49.0
        const r = this.refs.turn;
        if (!r) return null;
        const C = this.C, small = this.fonts.small;
        this.lastTurn = [m, dest];
        // 0.22.17: the card (arrow, distance, street, lanes) and the arrival row (eta, time and km left) each on their own
        // (a user: the card on the map, no ETA row)
        const off = this.carSt || (this.cardOff && this.etaOff);
        const RD = this.round, music = !!(RD && this.media && this.media.on);
        const full = off ? null : T.cardView(m, dest, this.now(), (s) => small.width(s, C.texts.road.em), RD || C.texts.road.two ? 0 : C.texts.road.w, this.timeFormat);
        const card = full && !this.cardOff && !this._roundBlocked() ? full : null, tripVis = !!full && !this.etaOff;
        const code = card && C.codes && C.texts.road.two ? this._codeOf(card.road) : null;
        // 0.39.4: no distance, "toward Strada Mecanizarii": "toward" on the first line, the street on the second
        // ("pune toward pe un rand si strada pe alt rand, centrate sus jos")
        const pre = card && C.codes && !card.dist && !code ? /^(toward|towards|onto|spre|catre|către|pe)\s+(\S.*)$/i.exec(card.road || '') : null;
        if (code) this._codeRoad(card, code);
        else if (pre) { card.road = pre[1]; card.road2 = T.fit(pre[2], C.texts.road.w, (s) => small.width(s, C.texts.road.em)); }
        else if (card && C.texts.road.two) {
            const two = M.wrap2(card.road || '', C.texts.road.w, (s) => small.width(s, C.texts.road.em));
            card.road = two[0]; card.road2 = two[1];
        }
        if (card && RD) {
            // 0.27.2: the round card: the street on two lines when the turn is alone, else one (cut)
            const wf = (s) => small.width(s, C.texts.road.em), w = C.texts.road.w;
            const two = music ? [T.fit(card.road || '', w, wf), ''] : M.wrap2(card.road || '', w, wf);
            card.road = two[0]; card.road2 = two[1];
        }
        const sh = this.turnShown, vis = !!card, was = sh.visible;
        sh.visible = vis;
        [r.arrow].concat(Object.keys(r.texts).map((k) => r.texts[k])).forEach((ref) => this._vis(ref, vis));
        this._vis(r.trip, tripVis && !C.eta);
        const lanesOn = !C.noStrip && !!(card && ((card.lanes && card.lanes.n) || card.then));
        const two = !!(C.bg && C.bg.two && card && card.road2);   // 0.31.0: the street on two lines: the taller picture
        const nx = !!(C.next && card && card.next);   // 0.37.0: the next-turn row
        if (C.codes && card) {
            // 0.39.4: no distance: the street's line(s) centred up / down in the turn part (else in their place)
            const t = C.texts.road, hr = small.px(t.em), n2 = !!card.road2;
            card.roadTop = !card.dist ? Math.round((C.bg.top + (two ? C.bg.two : 0) - ((n2 ? t.lh : 0) + hr)) / 2) : null;
            card.roadMid = card.roadTop != null ? card.roadTop + ((n2 ? t.lh : 0) + hr) / 2 : null;
            const ry = card.roadTop != null ? card.roadTop : t.y + (sh.gDy || 0);
            if (sh.roadY !== ry) {
                sh.roadY = ry;
                this.cr.set(r.texts.road, { y: this.v.turn.y + ry });
                if (r.road2) this.cr.set(r.road2, { y: this.v.turn.y + ry + t.lh });
            }
        }
        if (r.bgH) {
            const k = (two ? 't' : '') + (nx ? 'n' : '');
            if (vis && sh.bgShape !== k) { sh.bgShape = k; this._gcardImage(C.bg, nx, two, { ref: r.bg, h: r.bgH }); }
            this._vis(r.bg, vis);
        } else {
        if (vis && two && !r.bg2) r.bg2 = this._gcardImage(C.bg, false, true);
        this._vis(r.bg, vis && !lanesOn && !two); this._vis(r.bgL, vis && lanesOn); this._vis(r.bg2, vis && two);
        }
        if (C.codes) this._codeShow(vis ? code : null, card);
        if (C.next) this._gNext(vis && nx ? card.next : null, two);   // 0.30.3: the CarPlay card, with / without lanes
        this._vis(this.refs.shade, vis);   // 0.8.15: shade only under the card
        this.cardVis = !!vis; this._noPhoneVis();   // 0.8.17: the no-CarPlay text does not sit under the card
        this._strip(card);
        if (RD) {
            this._vis(r.road2, vis && !!card.road2);
            if (card && card.road2 !== sh.road2) { sh.road2 = card.road2; if (card.road2) this.cr.setText(r.road2, card.road2); }
            const rows = this._roundRows(card, music);
            if (card) this._roundTurnY(rows);
            this.roundSongDy = rows.song;
        }
        if (this.round && was !== vis) this._mediaVis(true);   // 0.27.0: the song moves up / down, the disc
        this._discVis();
        if (C.eta) this._gEta(full, tripVis && vis, lanesOn || nx, two);
        if (C.texts.road.two && card) {
            // 0.30.3: the street on one line: the arrow, the distance and the street centred up / down in the turn part
            // 0.30.5: with no background behind it (bg.noTop) all of it goes a whole line down, to sit on the arrival block
            // 0.31.0: with bg.two the rows stay put and the card grows instead
            const dy = card.road2 || (C.bg && C.bg.two) ? 0 : Math.round(C.texts.road.lh / (C.bg && C.bg.noTop ? 1 : 2)), R = this.v.turn;
            if (sh.gDy !== dy) {
                sh.gDy = dy;
                this.cr.set(r.arrow, { y: R.y + C.arrow.y + dy });
                (C.codes ? ['dist'] : ['dist', 'road']).forEach((k) => this.cr.set(r.texts[k], { y: R.y + C.texts[k].y + dy }));   // (G: the street by sh.roadY)
            }
        }
        if (C.texts.road.two) {
            this._vis(r.road2, vis && !!card.road2);
            if (card && card.road2 !== sh.road2) { sh.road2 = card.road2; if (card.road2) this.cr.setText(r.road2, card.road2); }
        }
        if (tripVis && !C.eta) {
            const tl0 = ['eta', 'left', 'km'].map((k) => full[k]).filter(Boolean).join(C.left ? '  \u00b7  ' : '   ');
            if (sh.trip !== tl0) { sh.trip = tl0; this.cr.setText(r.trip, tl0); }
        }
        if (!card) return full && tripVis ? full : null;
        const a = card.arrow, ak = [a.mode, a.angle, a.side].join(',');
        if (ak !== sh.arrow) {
            sh.arrow = ak;
            if (C.arrowImg) {
                const d = TI.draw(this.art.Canvas || require('./art').Canvas, a, C.arrow.w, C.arrow.fit ? { left: C.arrow.left, box: C.arrow.fit, hole: C.arrow.hole, color: C.arrow.color } : null);
                this.cr.pixels(r.arrow, null, Buffer.from(d.buffer, d.byteOffset, d.length));
                if (C.codes) {   // 0.37.0: where the sign's white part is, up / down (its middle), to centre it on the texts
                    let y0 = -1, y1 = -1;
                    for (let y = 0; y < C.arrow.w; y++) for (let x = 0; x < C.arrow.w; x++) if (d[(y * C.arrow.w + x) * 4 + 3] > 128) { if (y0 < 0) y0 = y; y1 = y; break; }
                    sh.arrowMid = y0 < 0 ? C.arrow.w / 2 : (y0 + y1 + 1) / 2;
                }
            } else this.cr.uniform(r.arrow, 'u_arrow', [a.mode, a.angle, a.side, 0]);
        }
        Object.keys(r.texts).forEach((k) => {
            if (sh.texts[k] === card[k]) return;
            sh.texts[k] = card[k];
            this.cr.setText(r.texts[k], card[k]);
        });
        if (C.codes && C.codes.mid) {
            // 0.37.0: the sign's middle on the texts' middle (the distance and the street, one line or two: "centrarea
            // icon-urilor"), whatever the sign's shape
            const mid = card.roadMid != null ? card.roadMid : C.codes.mid + (card.road2 ? C.codes.mid2 : 0), ady = Math.round(mid - C.arrow.y - (sh.arrowMid || C.arrow.w / 2));
            if (sh.arrowDy !== ady) { sh.arrowDy = ady; this.cr.set(r.arrow, { y: this.v.turn.y + C.arrow.y + ady }); }
        }
        this._center(card);
        if (this.C.center || this.C.etaCenter) this._gCenter(card, lanesOn);
        return card;
    }

    /** 0.30.6 (C.center): the CarPlay card's rows centred on its axis: arrow + distance, the street's lines, the arrival. */
    _gCenter(card, lanes) {
        const r = this.refs.turn, C = this.C, T = C.texts, R = this.v.turn, f = this.fonts, cx = R.x + C.bg.w / 2;
        const wd = (k, s) => (s ? f[T[k].font].width(s, T[k].em) : 0);
        const gap = T.dist.x - C.arrow.x - C.arrow.w, ax = Math.round(cx - (C.arrow.w + gap + wd('dist', card.dist)) / 2);
        // 0.31.0: C.etaCenter: only the arrival rows centred (the arrow, the distance and the street stay left-aligned)
        const pos = C.center ? [[r.arrow, ax], [r.texts.dist, ax + C.arrow.w + gap], [r.texts.road, Math.round(cx - wd('road', card.road) / 2)]] : [];
        if (C.center && r.road2) pos.push([r.road2, Math.round(cx - wd('road', card.road2) / 2)]);
        const E = C.eta, s = this.turnShown, lab = this.tr('Arrive at ');
        if (E && r.etaLabel) {
            const lw = f.small.width(lab, E.label.em), tw = f.small.width(s.gEtaT || '', E.label.em), x = Math.round(cx - (lw + tw) / 2);
            pos.push([r.etaLabel, x], [r.etaTime, Math.round(x + lw)], [r.etaTimeS, Math.round(x + lw) + 1], [r.etaSub, Math.round(cx - f.small.width(s.gEtaS || '', E.sub.em) / 2)]);
        }
        const xs = s.gcx || (s.gcx = []);
        pos.forEach((p, i) => { if (xs[i] !== p[1]) { xs[i] = p[1]; this.cr.set(p[0], { x: p[1] }); } });
    }

    /** 0.30.3: the CarPlay card's arrival block: "Ajungi la" (regular) + the time (bold: drawn twice, 1 px apart),
     *  then the time and km left; under the lanes row when there is one. */
    /** 0.37.0: the road number in a street (L.roadCode) when its badge can be drawn, else null. */
    _codeOf(s) {
        const A = this.art.drawTextIn ? this.art : null;
        return A && this.art.Canvas ? L.roadCode(s) : null;
    }
    _codeW(code) { const K = this.C.codes; return Math.min(K.w, Math.ceil(this.fonts.small.width(code, K.em)) + 2 * K.padX + 2); }
    /** The badge (K.h high, bw wide) on cv at x, y: the code's colour, a white edge, the code in white (bold: drawn twice). */
    _codeDraw(cv, x, y, code, bw) {
        const K = this.C.codes;
        cv.roundRect(x, y, bw, K.h, K.r, code.color);
        if (cv.strokeRoundRect) cv.strokeRoundRect(x + 0.75, y + 0.75, bw - 1.5, K.h - 1.5, K.r, 1.5, [255, 255, 255, 230]);
        [0, 0.6].forEach((dx) => this.art.drawTextIn('inter', cv, code.code, x + bw / 2 + dx, Math.round(y + K.h / 2 + K.em * 0.36), K.em, '#ffffff', 'center'));
    }
    /**
     * 0.37.0: the street with its road number (Figma 340:60): the words before the code on the first line and the badge
     * after them, the rest on the second ("spre [DJ401] / Bulevardul 1 Mai"); with nothing before it the badge first and
     * the street after it on the same line (wrapping to the second).
     */
    _codeRoad(card, code) {
        const C = this.C, K = C.codes, wf = (s) => this.fonts.small.width(s, C.texts.road.em), W = C.texts.road.w, bw = this._codeW(code.code);
        if (code.before) {
            card.road = T.fit(code.before, W - bw - K.gap, wf); card.road2 = code.after ? T.fit(code.after, W, wf) : '';
            card.codeX = Math.ceil(wf(card.road)) + K.gap; card.roadDx = 0;
        } else {
            const two = M.wrap2(code.after, W - bw - K.gap, wf);
            card.road = two[0]; card.road2 = two[1]; card.codeX = 0; card.roadDx = bw + K.gap;
        }
        card.code = code; card.codeW = bw;
    }
    /** The badge layer: drawn when the code changes, placed on the first street line; the street moved right after it. */
    _codeShow(code, card) {
        const r = this.refs.turn, sh = this.turnShown, C = this.C, K = C.codes, R = this.v.turn;
        const dx = card && card.roadDx ? card.roadDx : 0;
        if (sh.roadDx !== dx) { sh.roadDx = dx; this.cr.set(r.texts.road, { x: R.x + C.texts.road.x + dx }); }
        this._vis(r.code, !!code);
        if (!code) return;
        if (sh.code !== code.code) {
            sh.code = code.code;
            const Canvas = this.art.Canvas, cv = new Canvas(K.w, K.h);
            cv.clear([0, 0, 0, 0]);
            this._codeDraw(cv, 0, 0, code, card.codeW);
            this.cr.pixels(r.code, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
        }
        const hr = this.fonts.small.px(C.texts.road.em), x = R.x + C.texts.road.x + card.codeX;
        const y = R.y + (card.roadTop != null ? card.roadTop : C.texts.road.y + (sh.gDy || 0)) + Math.round((hr - K.h) / 2);
        const at = x + ',' + y;
        if (sh.codeAt !== at) { sh.codeAt = at; this.cr.set(r.code, { x: x, y: y }); }
    }
    /** 0.37.0: the next-turn row: its small arrow, the distance and the street's badge in one picture, the street after it. */
    _gNext(nx, two) {
        const r = this.refs.turn, sh = this.turnShown, C = this.C, N = C.next, R = this.v.turn;
        this._vis(r.next, !!nx);
        if (!nx) { this._vis(r.nextRoad, false); return; }
        const code = this._codeOf(nx.road), y0 = R.y + C.bg.top + (two ? C.bg.two : 0), a = nx.arrow;
        const key = [a.mode, a.angle, a.side, nx.gap, code ? code.code : '', y0].join('|');
        const nw = C.bg.w - 2 * N.x, nh = C.bg.lanes, small = this.fonts.small;
        let x = N.arrow + N.gap;
        if (nx.gap) x += Math.ceil(small.width(nx.gap, N.em)) + N.gap;
        const bw = code ? this._codeW(code.code) : 0;
        if (sh.next !== key) {
            sh.next = key;
            const Canvas = this.art.Canvas || require('./art').Canvas, cv = new Canvas(nw, nh);
            cv.clear([0, 0, 0, 0]);
            const ar = TI.draw(Canvas, a, N.arrow, { left: 8, box: 80, hole: C.arrow.hole, color: C.arrow.color }), ay = Math.round((nh - N.arrow) / 2);
            for (let yy = 0; yy < N.arrow; yy++) for (let xx = 0; xx < N.arrow; xx++) {
                const i = (yy * N.arrow + xx) * 4, o = ((ay + yy) * nw + xx) * 4;
                cv.d[o] = ar[i]; cv.d[o + 1] = ar[i + 1]; cv.d[o + 2] = ar[i + 2]; cv.d[o + 3] = ar[i + 3];
            }
            const A = this.art.drawTextIn ? this.art : require('./art');
            if (nx.gap) A.drawTextIn('inter', cv, nx.gap, N.arrow + N.gap, Math.round(nh / 2 + N.em * 0.36), N.em, N.gapColor, 'left');
            if (code) this._codeDraw(cv, x, Math.round((nh - C.codes.h) / 2), code, bw);
            this.cr.pixels(r.next, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
            this.cr.set(r.next, { y: y0 });
        }
        const road = code ? [code.before, code.after].filter(Boolean).join(' ') : nx.road || '';
        const tx = x + (code ? bw + C.codes.gap : 0), hr = small.px(N.em), tw = nw - tx;
        const txt = T.fit(road, tw, (s) => small.width(s, N.em)), at = [tx, y0, txt].join('|');
        this._vis(r.nextRoad, !!txt);
        if (txt && sh.nextAt !== at) {
            sh.nextAt = at;
            this.cr.set(r.nextRoad, { x: R.x + N.x + tx, y: y0 + Math.round((nh - hr) / 2) });
            this.cr.setText(r.nextRoad, txt);
        }
    }

    /** 0.49.2: the range at arrival's picture (C.arrival's size): "·  515" and the pump, from _gArrival (G) and the circle. */
    _arrivalDraw(ref, o) {
        const A = this.C.arrival, txt = o.txt, dot = o.dot, em = o.em, dw = o.dw, nw = o.nw, pad = o.pad, PW = o.PW, PG = o.PG, col = o.col, sc = o.sc, chip = o.chip;
        const Canvas = this.art.Canvas || require('./art').Canvas, cv = new Canvas(A.w, A.h), A2 = this.art.drawTextIn ? this.art : require('./art');
        const hex = (c) => '#' + c.slice(0, 3).map((v) => ('0' + Math.round(v).toString(16)).slice(-2)).join('');
        cv.clear([0, 0, 0, 0]);
        const base = Math.round(A.h / 2 + em * 0.36);
        if (dot) A2.drawTextIn('inter', cv, dot, 0, base, em, hex(sc), 'left');
        if (chip) cv.roundRect(dw, 1, pad + PW + PG + nw + pad + 2, A.h - 2, 7, chip);
        if (PW) {
            // the pump: the body, its window cut out, the nozzle's hose; as tall as the digits; after the number ("Dupa")
            const px = dw + pad + nw + PG, ph = Math.round(em * 0.75), k = ph / 18, py = base - ph, c4 = col.length === 4 ? col : col.concat([255]);
            cv.roundRect(px, py, 10 * k, ph, 1.6 * k, c4);
            for (let yy = Math.round(py + 2.4 * k); yy < Math.round(py + 7.2 * k); yy++) for (let xx = Math.round(px + 2.2 * k); xx < Math.round(px + 7.8 * k); xx++) { const o = (yy * A.w + xx) * 4 + 3; cv.d[o] = 0; }
            if (cv.stroke) cv.stroke([[10, 5.6], [12.6, 8.2], [12.6, 13], [14.2, 14.6], [15.8, 13], [15.8, 5], [13.4, 2.6]].map((q) => [px + q[0] * k, py + q[1] * k]), 1.7 * k, c4);
        }
        A2.drawTextIn('inter', cv, txt, dw + pad, base, em, hex(col), 'left');
        this.cr.pixels(ref, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
    }

    /**
     * 0.43.0: the range at arrival (C.arrival): the car's range less the way still to go, right in the arrival row;
     * hidden without either, or when the row's texts (tw px from its left) would reach it.
     */
    _gArrival(full, top, tw) {
        const r = this.refs.turn, sh = this.turnShown, C = this.C, A = C.arrival, R = this.v.turn, E = C.eta, f = this.fonts.small;
        if (!r.arrival) return;
        const km = full && full.distM != null && this.rangeKm != null ? this.rangeKm - full.distM / 1000 : null;
        if (km == null) { this._vis(r.arrival, false); return; }
        // 0.43.1 ("fa ca restul, sa nu para altceva"): one more item of the row: "  ·  581" after the arrival time, its font
        // and size, not bold; only the number in its level's colour (on the day card's green strip, the yellow / red ones
        // on a chip of their colour)
        const n = Math.round(U.dist(km, this.u)), txt = String(n), dot = '\u00b7  ';
        // ("La normal, pune aceeasi culoare": normal, the row's own colour)
        const lvl = km < A.out ? 'out' : km < A.low ? 'low' : 'ok', chip = A.chip && A.chip[lvl];
        const col = lvl === 'ok' ? E.sub.color.map((v, k) => (k < 3 ? v * 255 : 255)) : A.colors[lvl];
        const em = E.sub.em, dw = Math.ceil(f.width(dot, em)), nw = Math.ceil(f.width(txt, em)), pad = chip ? 6 : 0;
        // ("Adauga icon simplu de pompa", "Pe ambele": a small fuel pump before the number, in its colour)
        const x = R.x + E.label.x + tw + Math.ceil(f.width('  ', em)), edge = R.x + C.bg.w - A.right;
        // 0.43.2: the pump only when it fits too (a long row: the number alone), the number only when it fits
        let PW = A.pump || 0, PG = PW ? Math.ceil(f.width(' ', em)) + 3 : 0;   // a space between the number and the pump ("pune un spatiu")
        if (x + dw + pad + PW + PG + nw + pad + 2 > edge) { PW = 0; PG = 0; }
        const w = Math.min(A.w, dw + pad + PW + PG + nw + pad + 2);
        const hl = f.px(E.label.em), y = Math.round(top + E.label.dy + (hl - A.h) / 2);
        const room = x + w <= edge;
        this._vis(r.arrival, room);
        if (!room) return;
        const key = [txt, lvl, w, PW].join('|');
        if (sh.arrival !== key) {
            sh.arrival = key;
            this._arrivalDraw(r.arrival, { txt: txt, dot: dot, em: em, dw: dw, nw: nw, pad: pad, PW: PW, PG: PG, col: col, sc: E.sub.color.map((v, k) => (k < 3 ? v * 255 : v)), chip: chip });
        }
        const at = x + ',' + y;
        if (sh.arrivalAt !== at) { sh.arrivalAt = at; this.cr.set(r.arrival, { x: x, y: y }); }
    }

    _gEta(full, on, lanes, two) {
        const r = this.refs.turn, C = this.C, E = C.eta, R = this.v.turn, sh = this.turnShown, f = this.fonts;
        const t = on && full ? full.eta || '' : '';
        this._vis(r.etaLabel, !!t); this._vis(r.etaTime, !!t); this._vis(r.etaTimeS, !!t);
        // 0.31.0: E.words: "in 35 min si 30 km" (the user's Figma 290:420), one text layer
        const sub = !(on && full) ? '' : E.words ? (full.left ? this.tr('in ') + full.left + (full.km ? this.tr(' and ') + full.km : '') : full.km || '')
            : ['left', 'km'].map((k) => full[k]).filter(Boolean).join('  \u00b7  ');
        this._vis(r.etaSub, !!sub);
        if (!t && !sub) { if (r.arrival) this._vis(r.arrival, false); return; }
        const label = this.tr('Arrive at '), top = R.y + C.bg.top + (lanes ? C.bg.lanes : 0) + (two ? C.bg.two : 0);
        if (E.row) {
            // 0.35.0: one row: the time left (light blue), then "· 30 km · 15:07"
            const lt = on && full ? full.left || '' : '', rest = on && full ? [full.km, full.eta].filter(Boolean).join('  \u00b7  ') : '';
            const sub2 = rest ? (lt ? '\u00b7  ' : '') + rest : '';
            if (C.arrival) this._gArrival(on && full ? full : null, top, (lt ? Math.round(f.small.width(lt, E.label.em)) + E.gap : 0) + Math.ceil(f.small.width(sub2, E.sub.em)));
            this._vis(r.etaTime, false); this._vis(r.etaTimeS, false);
            this._vis(r.etaLabel, !!lt); this._vis(r.etaSub, !!sub2);
            const k2 = ['row', lt, sub2, top].join('|');
            if (sh.gEta === k2) return;
            sh.gEta = k2;
            const lw2 = lt ? Math.round(f.small.width(lt, E.label.em)) + E.gap : 0;
            this.cr.setText(r.etaLabel, lt); this.cr.set(r.etaLabel, { x: R.x + E.label.x, y: top + E.label.dy });
            this.cr.setText(r.etaSub, sub2); this.cr.set(r.etaSub, { x: R.x + E.sub.x + lw2, y: top + E.sub.dy });
            return;
        }
        const key = [label, t, sub, top].join('|');
        if (sh.gEta === key) return;
        sh.gEta = key; sh.gEtaT = t; sh.gEtaS = sub;
        const lw = Math.round(f.small.width(label, E.label.em));
        this.cr.setText(r.etaLabel, label); this.cr.set(r.etaLabel, { y: top + E.label.dy });
        // 0.30.6 fix: with C.center _gCenter places them (it re-sends all: this one moved the time back to the left-aligned
        // place on every new arrival time while _gCenter's cache thought it centred: "Arrive at" under the time in the car)
        [[r.etaTime, 0], [r.etaTimeS, 1]].forEach((e) => { this.cr.setText(e[0], t); this.cr.set(e[0], C.center || C.etaCenter ? { y: top + E.label.dy } : { x: R.x + E.label.x + lw + e[1], y: top + E.label.dy }); });
        if (C.center || C.etaCenter) sh.gcx = null;
        this.cr.setText(r.etaSub, sub); this.cr.set(r.etaSub, E.sub.right ? { x: Math.round(R.x + E.sub.right - f.small.width(sub, E.sub.em)), y: top + E.sub.dy } : { y: top + E.sub.dy });   // 0.33.2: right-aligned on the label's row
    }

    /* The card's rows (arrow + distance / street; the lanes under them) centered on each other, by text width; the block
     * starts at R.x. Sends only the changed positions. */
    _turnCx(card) {
        const R = this.v.turn, C = this.C, T = C.texts;
        if (!card || this.round) return R.x + R.w / 2;
        const wd = (k) => (card[k] ? this.fonts[T[k].font].width(card[k], T[k].em) : 0);
        const w1 = T.dist.x + Math.max(wd('dist'), wd('road'));
        const row = ['eta', 'left', 'km'].filter((k) => card[k] && T[k]);
        const w2 = row.reduce((a, k) => a + wd(k), 0) + 28 * Math.max(0, row.length - 1);
        return R.x + Math.max(w1, w2) / 2;
    }

    _center(card) {
        if (this.round || this.C.left) return;   // 0.30.2: the Google-like card: everything left-aligned where built   // 0.27.0: the round card's rows stay centred where they are built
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
        // 0.19.2: closed while the car picture shows (it sits on the black panel)
        const want = !this.carSt && (this.phone !== false && this.ready !== false && (this.mapIn || (this.open && this.now() - this.leftAt < GRACE_MS)));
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
        this._limitOver(this.pending.speed);   // 0.35.8
        if (this.now() - this.lastSend >= 1000 / MAX_HZ) this._flush();
    }

    _flush() {
        const p = this.pending;
        this.pending = null;
        this.lastSend = this.now();
        this._gauge('speed', p.speed);
        this._gauge('rpm', p.rpm);
    }

    /** What gauge k shows for the value: { txt, frac, known }. */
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
        const w = this._view(k, value), key = w.txt;
        if (this.shown[k] === key) return false;
        this.shown[k] = key;
        const red = g.red == null ? 2 : g.red / g.max;
        if (k === 'rpm') this._rpmBar(w, red);
        // 0.8.31: with no value, "Let's Go" replaces the digits and the label
        const idle = !!r.idle && !w.known;
        if (r.idle && this.idleShown !== idle) {
            this.idleShown = idle;
            this.cr.set(r.idle, { visible: idle });
            r.labels.forEach((lb) => this.cr.set(lb, { visible: !idle }));
        }
        if (r.num) this._text(r.num, idle ? '' : w.txt, g.num.align);
        if (k === 'rpm') this._bottom({ rpm: w.known ? value : null });
        return true;
    }

    _text(ref, txt, align) {
        const e = S.encode(txt);
        this.cr.uniform(ref, 'u_text', e.text);
        this.cr.uniform(ref, 'u_fmt', [e.len, align == null ? 0.5 : align, this.atlas.aspect]);
    }

    /**
     * 0.22.0: a traffic sign (signs.js key) shown left of the speed: it blinks (Sg.BLINK_MS), stays on (Sg.HOLD_MS), then
     * goes away by itself. Its picture (sign_img.js) is sent the first time that sign shows. A new one replaces it.
     */
    showSign(key) {
        const imgs = this.signImgs || (this.signImgs = require('./sign_img'));
        const im = imgs[key];
        if (!im) return;
        if (!this.refs.signs) this.refs.signs = {};
        let ref = this.refs.signs[key];
        if (!ref) {
            ref = this.cr.image({ target: 'panel', klass: 'overlay', z: 6, x: SIGN.x, y: SIGN.y, w: SIGN.w, h: SIGN.h,
                iw: im.w, ih: im.h, fps: 1, visible: false });
            this.cr.pixels(ref, null, require('zlib').inflateSync(Buffer.from(im.d, 'base64')));
            this.refs.signs[key] = ref;
        }
        if (this.sign && this.sign.key !== key && this.sign.lit) this.cr.set(this.refs.signs[this.sign.key], { visible: false });
        this.sign = { key: key, t0: this.now(), lit: this.sign && this.sign.key === key ? this.sign.lit : false };
        this.signStep();
        if (this.timers && !this.signTick) {
            this.signTick = setInterval(() => { try { this.signStep(); } catch (e) { this.log.warn('sign: ' + e); } }, 100);
            if (this.signTick.unref) this.signTick.unref();
        }
    }

    /**
     * 0.31.2: the speed limit the front camera read (the user's Figma 290:581: a red ring, a white disc, the number;
     * left of the speed). 0.31.4 (the user: the last value stayed, "chiar si cand camera nu mai vede nimica"): each new
     * sign stays on to LIMIT_MS, then goes by itself; n 0 / null (the limit's end): hidden now.
     * One picture with the number drawn in (one layer), redrawn when the number changes. Hidden while a BC card is open.
     */
    setLimit(n, steady) {
        n = typeof n === 'number' && n >= 5 && n <= 200 ? Math.round(n) : 0;
        // 0.32.0: steady (the limit from the map + camera, map_limits.js): it blinks as a new sign, then stays on until the
        // next value (no LIMIT_MS)
        this.limitSteady = !!steady;
        if (!n) { this.limitN = 0; this.limitT0 = null; this._limitVis(); return; }
        if (n !== this.limitDrawn) {
            this.limitDrawn = n;
            const P = this.noCard ? this.NS.limit : LIMIT, Canvas = this.art.Canvas || require('./art').Canvas, cv = new Canvas(P.w, P.w);
            cv.clear([0, 0, 0, 0]);
            const r = P.w / 2;
            cv.circle(r, r, r, [219, 33, 28, 255]);
            cv.circle(r, r, r - P.ring, [255, 255, 255, 255]);
            const size = n >= 100 ? P.em3 : P.em;
            // Inter Bold 30 in the Figma frame: the theme has Inter Medium only, so drawn twice 1 px apart (as the arrival time)
            const A = this.art.drawTextIn ? this.art : require('./art');
            [0, 1].forEach((dx) => A.drawTextIn('inter', cv, String(n), r - 0.5 + dx, Math.round(r + size * 0.36), size, '#141414', 'center'));
            if (!this.refs.limit) this.refs.limit = this.cr.image({ target: 'panel', klass: 'overlay', z: 6, x: P.x, y: P.y, w: P.w, h: P.w, iw: P.w, ih: P.w, fps: 1, visible: false });
            this.cr.pixels(this.refs.limit, null, Buffer.from(cv.d.buffer, cv.d.byteOffset, cv.d.length));
            // 0.48.0: its red face over it, shown while it flashes: a red disc, the number in white
            const rv = new Canvas(P.w, P.w);
            rv.clear([0, 0, 0, 0]);
            rv.circle(r, r, r, [219, 33, 28, 255]);
            [0, 1].forEach((dx) => A.drawTextIn('inter', rv, String(n), r - 0.5 + dx, Math.round(r + size * 0.36), size, '#ffffff', 'center'));
            if (!this.refs.limitRed) { this.refs.limitRed = this.cr.image({ target: 'panel', klass: 'overlay', z: 7, x: P.x, y: P.y, w: P.w, h: P.w, iw: P.w, ih: P.w, fps: 1, visible: false }); this.limitRedOn = false; }
            this.cr.pixels(this.refs.limitRed, null, Buffer.from(rv.d.buffer, rv.d.byteOffset, rv.d.length));
        }
        if (n !== this.limitN) this.limitOver = false;   // a new limit: compared afresh
        this.limitN = n; this.limitT0 = this.now();
        this._limitOver(this.speedShown);
        this.limitStep();
        if (this.timers && !this.limitTick) {
            this.limitTick = setInterval(() => { try { this.limitStep(); } catch (e) { this.log.warn('limit: ' + e); } }, 100);
            if (this.limitTick.unref) this.limitTick.unref();
        }
    }

    /** One step of the limit's blink (the timer, every 100 ms; tests call it with at). */
    limitStep(at) {
        if (this.limitT0 == null) { this.limitRed = false; this._limitVis(); return; }
        const t = at === undefined ? this.now() : at, e = t - this.limitT0;
        const be = this.limitBlinkT0 == null ? null : t - this.limitBlinkT0, blinking = be != null && be >= 0 && be < ALERT_MS;
        this.limitRed = blinking && (be % ALERT_BLINK_MS) < ALERT_BLINK_MS / 2;
        this.limitLit = e >= 0 && (this.limitSteady || e < LIMIT_MS);
        if (e >= LIMIT_MS && !this.limitSteady) { this.limitN = 0; this.limitT0 = null; }
        this._limitVis();
        // steady: the timer is only needed while it blinks
        if ((this.limitT0 == null || (this.limitSteady && !blinking)) && this.limitTick) { clearInterval(this.limitTick); this.limitTick = null; }
    }

    /** 0.35.8: the speed (shown units) against the limit: going over it starts ALERT_MS of the red flashing, once per crossing. */
    _limitOver(speed) {
        if (speed == null || !isFinite(speed)) return;
        this.speedShown = speed;
        if (!this.limitN || this.limitT0 == null) { this.limitOver = false; return; }
        const over = Math.round(speed) > this.limitN;
        if (over === !!this.limitOver) return;
        this.limitOver = over;
        // under the limit again: the flashing stops at once
        if (!over) { if (this.limitBlinkT0 != null) { this.limitBlinkT0 = null; this.limitStep(); } return; }
        this.limitBlinkT0 = this.now();
        this.limitStep();
        if (this.timers && !this.limitTick) {
            this.limitTick = setInterval(() => { try { this.limitStep(); } catch (e) { this.log.warn('limit: ' + e); } }, 100);
            if (this.limitTick.unref) this.limitTick.unref();
        }
    }

    _limitVis() {
        if (!this.refs.limit) return;
        // 0.36.0: G's tyre card is on the left, the limit stays in the tower
        const on = !!this.limitN && this.limitT0 != null && !!this.limitLit && !(this.bcState && this.bcState.mode && !this.g && !this.circle);   // 0.49.2: Part: beside the speed, not under the circle
        if (on !== this.limitOn) { this.limitOn = on; this.cr.set(this.refs.limit, { visible: on }); }
        const red = on && !!this.limitRed;
        if (this.refs.limitRed && red !== !!this.limitRedOn) { this.limitRedOn = red; this.cr.set(this.refs.limitRed, { visible: red }); }
    }

    /** One step of the sign (the timer, every 100 ms; tests call it). */
    signStep(at) {
        const s = this.sign;
        if (!s) return;
        const lit = Sg.litAt(s.t0, at === undefined ? this.now() : at);
        if (!!lit !== s.lit) { s.lit = !!lit; this.cr.set(this.refs.signs[s.key], { visible: s.lit }); }
        if (lit === null) {
            this.sign = null;
            if (this.signTick) { clearInterval(this.signTick); this.signTick = null; }
        if (this.bcRetryT) { clearTimeout(this.bcRetryT); this.bcRetryT = null; }
        }
    }

    stop() {
        if (this.signTick) { clearInterval(this.signTick); this.signTick = null; }
        if (this.limitTick) { clearInterval(this.limitTick); this.limitTick = null; }
        this._carTimer(false);
        if (this.fadeTick) { clearInterval(this.fadeTick); this.fadeTick = null; }
        this.cr.cutout('panel', null, 2);
        this.cr.unhost('map');
        this.cr.close();
    }
}

module.exports = { Theme, GRACE_MS, MAX_HZ };
