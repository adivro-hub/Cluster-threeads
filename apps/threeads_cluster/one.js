'use strict';
/*
 * 0.29.0: the layout "Full map, one circle" (Figma 243:18 / 243:43, 28.12.2026; layout.js ONE): the map on the whole
 * panel, sharp over 5 GHz (Maps on cluster's map layout `full`, the phone's own turn card in it), and one circle on the
 * right. The circle is circles.js' left one, moved and bigger (the speed, the rpm arc, the oil line, the range and the
 * tank); under the tank, in text layers of its own: the trip (time, km, arrival) and, while music plays, the song.
 * No right circle: the BC button changes nothing here. Our small turn card only when the map is not the sharp one.
 */
const { Theme } = require('./theme');
const { CirclesTheme } = require('./circles');
const L = require('./layout');
const T = require('./turn');
const U = require('./units');

const DOT = '  \u00b7  ';
const PAD = 14;   // inside the rpm arc

class OneTheme extends CirclesTheme {
    constructor(cr, opts) {
        super(cr, opts);
        this.v = Object.assign({}, U.labels(L.ONE, this.u), { map: L.cardPosMap('full', opts && opts.cardPos) });
        this.C = L.turnCard(this.v);
        this.K = this.v.circles;
        this.mapSub = !!this.subAmount;
    }

    /** No right circle: the text layers for the trip and the song, and the volume pill (as circles.js). */
    _buildBc() {
        const fr = this._fonts();
        this.bcState = { mode: 0, tyreTemps: [], tyres: [null, null, null, null], target: [null, null, null, null], cons: null, range: null, inst: null, speed: null, shown: {}, ty: '' };
        if (!fr) return;
        const cr = this.cr, W = [1, 1, 1, 1];
        this.slots = [];
        for (let i = 0; i < 3; i++) this.slots.push(this._textLayer(3, 64));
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
    }

    setTurn(m, dest) {
        this.lastTurn = [m, dest];
        const off = this.carSt;
        this.navCard = off ? null : T.cardView(m, dest, this.now(), null, null, this.timeFormat);
        this._right();
        return this.navCard;
    }

    setCover() { /* no cover in the circle */ }

    _right() {
        if (!this.slots) return;
        const c = this.K.L, K = this.K, s = this.mus, card = this.navCard, music = s.show && !!(s.song || s.title);
        const soft = [0.79, 0.82, 0.86, 1], grey = [0.66, 0.69, 0.74, 1], tx = [];
        const trip = card ? [card.left, card.km, card.eta].filter(Boolean).join(DOT) : '';
        if (trip) tx.push(music ? { text: trip, y: K.trip.y, em: K.trip.em, color: [1, 1, 1, 1] }
            : { text: trip, y: K.trip.yAlone, em: K.trip.emAlone, color: [1, 1, 1, 1] });
        if (music) {
            tx.push({ text: s.song || s.title, y: K.song.y, em: K.song.em, color: [1, 1, 1, 1] });
            const sub = s.artist || s.label;
            if (sub) tx.push({ text: sub, y: K.artist.y, em: K.artist.em, color: grey });
        }
        // centred, no wider than the rpm arc's inner chord at the row less PAD a side
        const ri = K.ring.r - K.ring.w / 2;
        this.slots.forEach((ref, i) => {
            const t = tx[i];
            if (!t || !t.text) { this._show(ref, false); return; }
            const h = this.fonts.small.px(t.em), dy = Math.max(Math.abs(t.y - c.cy), Math.abs(t.y + h - c.cy));
            const w = Math.max(40, Math.floor(2 * (Math.sqrt(Math.max(0, ri * ri - dy * dy)) - PAD)));
            this._place(ref, { text: this._fit(t.text, w, t.em), cx: c.cx, y: t.y, w: w, em: t.em, color: t.color || soft });
        });
        // our small card at the top left only without the sharp map (the phone's card is cut off from the usual map)
        const keep = this.lastTurn, top = !this.sharp && !!card && !this.cardOff;
        Theme.prototype.setTurn.call(this, top && keep ? keep[0] : null, keep ? keep[1] : null);
        this.lastTurn = keep;
    }
}

module.exports = { OneTheme };
