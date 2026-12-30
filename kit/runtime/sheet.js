'use strict';
/**
 * sheet.js - pages the kit draws over an app's own page with the GPU renderer (full-screen
 * layout, mgu-render/1): the settings and cards such as the Service app's item details.
 *
 * A sheet is driven by the display (display.js openSheet):
 *   draw(r, t)  draw on r (a 1600 x 520 Recorder, the app's page coordinates); returns the touch
 *               targets [{ x, y, w, h, act }] (act(): what a tap does; 'close' closes the sheet)
 *   move(d)     controller knob: d clicks (+ = clockwise)
 *   press()     controller press; back(): tilt left. Both return 'close' to close the sheet.
 *   top()       (optional) the controller is at the sheet's top: pushed up, it goes to the header's tabs
 *   title       the header's text
 *
 *   listSheet(settings)     the app's settings: a row per setting, a list of values to pick from; opts.extra: the
 *                           app's own rows at the very bottom ({ label, value, open() -> a sheet shown in its place,
 *                           its Back / 'close' back to the settings })
 *   tileSheet(settings, o)  the settings on one page: a tile per setting, its values as buttons (an app's choice,
 *                           ctx.settingsTiles; the full list one press away)
 *   cardSheet(spec)         a card: title, rows of label and value, action buttons
 *   list(), pill()          the settings' scrolling rows and round buttons, for an app's own sheets
 */
const { withAlpha } = require('./canvas');
const G = require('./gauges');
const { t: translate } = require('./i18n');

const W = 1600, TOP = 46, BOTTOM = 512;
const ROW_H = 66, GAP = 8;

/* ---------------- drawing helpers ---------------- */
function pill(r, t, x, y, w, h, label, on, opts) {
    const o = opts || {}, S = t.sel || t.accent;
    const c = o.color || S;
    r.roundRect(x, y, w, h, h / 2, on ? withAlpha(c, 0.9) : withAlpha('#ffffff', 0.08));
    if (!on) r.strokeRoundRect(x, y, w, h, h / 2, 1.5, withAlpha(o.color || '#ffffff', o.color ? 0.7 : 0.22));
    r.text(label, x + w / 2, y + h / 2 + 9, 24, on ? '#ffffff' : o.color || t.text, { align: 'center', font: 'bold', spacing: 1 });
}
function toggle(r, t, x, y, on) {
    const S = t.sel || t.accent, w = 76, h = 38;
    r.roundRect(x, y, w, h, h / 2, on ? S : withAlpha('#ffffff', 0.16));
    r.circle(on ? x + w - h / 2 : x + h / 2, y + h / 2, h / 2 - 5, '#ffffff');
}
function chevron(r, t, x, y, c) {
    r.line(x, y - 9, x + 9, y, 3, c);
    r.line(x + 9, y, x, y + 9, 3, c);
}
function fit(r, s, size, w, font) {
    s = translate(String(s));
    if (r.textWidth(s, size, { font }) <= w) return s;
    while (s.length > 1 && r.textWidth(s + '...', size, { font }) > w) s = s.slice(0, -1);
    return s + '...';
}

/**
 * A scrolling list of rows: rows = [{ label, value, kind: 'toggle'|'more'|'radio', on }].
 * Draws them from y0, keeps row `focus` in view (smooth), returns the rows' rects.
 */
function list(r, t, key, rows, focus, y0, controller) {
    // (r.extra: the page reaches lower on screen, display.js)
    const S = t.sel || t.accent, bottom = BOTTOM + (r.extra || 0), H = bottom - y0;
    const total = rows.length * (ROW_H + GAP) - GAP;
    const fy = focus * (ROW_H + GAP);
    // st.y: where the list should be; st.show: where it is drawn (glides there, follows a finger at once).
    // The focused row is brought into view when the focus moves, so a finger can scroll it away.
    const st = list.scroll[key] || (list.scroll[key] = { y: 0, show: 0, focus: -1, drag: false });
    if (st.focus !== focus) {
        st.focus = focus;
        if (fy < st.y) st.y = fy;
        if (fy + ROW_H > st.y + H) st.y = fy + ROW_H - H;
    }
    st.y = Math.max(0, Math.min(st.y, Math.max(0, total - H)));
    st.show = st.drag || Math.abs(st.y - st.show) < 0.5 ? st.y : st.show + (st.y - st.show) * 0.35;
    const sy = st.show;
    const rects = [];
    r.clip(0, y0, W, H);
    rows.forEach((row, i) => {
        const y = y0 + i * (ROW_H + GAP) - sy;
        if (y + ROW_H < y0 || y > bottom) return;
        const x = 40, w = W - 80, on = i === focus && controller;
        r.roundRect(x, y, w, ROW_H, 14, on ? withAlpha(S, 0.22) : withAlpha('#ffffff', 0.05));
        if (on) r.strokeRoundRect(x, y, w, ROW_H, 14, 2, S);
        const cy = y + ROW_H / 2;
        let right = x + w - 28;
        if (row.kind === 'toggle') { toggle(r, t, right - 76, cy - 19, row.on); right -= 100; } else if (row.kind === 'more') { chevron(r, t, right - 9, cy, t.dim); right -= 34; } else if (row.kind === 'radio') {
            r.circle(right - 15, cy, 15, row.on ? S : withAlpha('#ffffff', 0.25));
            r.circle(right - 15, cy, row.on ? 6 : 12, row.on ? '#ffffff' : t.bg);
            right -= 44;
        }
        const vw = row.value != null ? Math.min(560, r.textWidth(String(row.value), 26)) : 0;
        // (row.color: a row of the kit's own that must stand out, e.g. Stop all in red)
        if (row.color) r.roundRect(x, y, 8, ROW_H, 4, row.color);
        if (row.value != null) r.text(fit(r, row.value, 26, 560), right, cy + 9, 26, row.color || (row.on && row.kind === 'radio' ? t.text : t.dim), { align: 'right' });
        r.text(fit(r, row.label, 28, right - vw - 40 - (x + 28)), x + 28, cy + 10, 28, row.color || t.text, row.color ? { font: 'bold' } : undefined);
        rects.push({ i, x, y: Math.max(y, y0), w, h: Math.min(y + ROW_H, bottom) - Math.max(y, y0) });
    });
    r.noclip();
    if (total > H) {
        // scroll position
        const bh = Math.max(40, H * H / total), by = y0 + (H - bh) * (sy / (total - H));
        r.roundRect(W - 22, by, 6, bh, 3, withAlpha('#ffffff', 0.3));
    }
    return rects;
}
list.scroll = {};

/* ---------------- settings ---------------- */
function values(s, settings) {
    if (s.type === 'choice') return (s.options || []).map((o) => [o[0], o[1]]);
    if (s.type === 'number') {
        // a value's text in the unit chosen (mgu.js Settings.numberText: "labels", "unitBy")
        const text = (v) => (settings && settings.numberText ? settings.numberText(s, v)
            : s.labels && s.labels[String(v)] !== undefined ? s.labels[String(v)] : String(v) + (s.unit ? ' ' + s.unit : ''));
        return (s.steps || []).map((v) => [v, text(v) + (s.markDefault && v === s.default ? ' (default)' : '')]);
    }
    return null;
}

/**
 * opts: { version (the app's, shown at the settings' top), extra (() => the app's own rows at the bottom),
 *         first (() => the kit's own rows at the very top, e.g. Stop all) }
 */
function listSheet(settings, title, opts) {
    const version = opts && opts.version;
    // the app's own rows after its settings (top level only): [{ label, value (text or () => text), open(), color }]
    const extra = () => { try { return (opts && opts.extra && opts.extra()) || []; } catch (e) { return []; } };
    const first = () => { try { return (opts && opts.first && opts.first()) || []; } catch (e) { return []; } };
    const valueOf = (x) => (typeof x.value === 'function' ? x.value() : x.value);
    // the settings offered now (settings.shown: "hidden", "when"); those with one "group" are one row that
    // opens their own list ({ group, items })
    const offered = () => (settings.shown ? settings.schema.filter((s) => settings.shown(s)) : settings.schema.filter((s) => !s.hidden));
    const entries = (group) => {
        const out = group ? [] : first().map((x) => ({ extra: x }));
        offered().forEach((s) => {
            if (group) { if (s.group === group) out.push(s); return; }
            if (!s.group) { out.push(s); return; }
            if (!out.some((e) => e.group === s.group)) out.push({ group: s.group, items: [] });
        });
        if (!group) extra().forEach((x) => out.push({ extra: x }));
        return out;
    };
    const sh = {
        title: title || 'Settings',
        focus: 0, open: null, sub: 0,        // open: the setting whose values are listed
        group: null, gfocus: 0,              // group: the group whose settings are listed (focus kept in gfocus)
        controller: false,                  // the controller was used: show where it is
        child: null,                         // an extra row's own sheet, shown in the settings' place
        rows() {
            if (this.open) {
                const cur = settings.get(this.open.key);
                return values(this.open, settings).map((v) => ({ label: v[1], kind: 'radio', on: v[0] === cur }));
            }
            return entries(this.group).map((s) => (s.extra ? { label: s.extra.label, value: valueOf(s.extra), kind: s.extra.color ? null : 'more', color: s.extra.color }
                : s.group && !s.key ? { label: s.group, kind: 'more' }
                : s.type === 'bool' ? { label: s.label, kind: 'toggle', on: !!settings.get(s.key) }
                    : { label: s.label, value: settings.display(s.key), kind: values(s) ? 'more' : null }));
        },
        draw(r, t) {
            // (its taps through fromChild too, so its Back / 'close' comes back here)
            // (a child that fails to draw is dropped, and the error goes to display.js's log: the settings come
            // back on the next frame rather than a blank sheet)
            if (this.child) {
                try { return (this.child.draw(r, t) || []).map((q) => Object.assign({}, q, { act: () => this.fromChild(q.act && q.act()) })); } catch (e) { this.child = null; throw e; }
            }
            r.clear(t.bg);
            const rows = this.rows();
            // a switch that hid settings below the focus ("when"): the focus stays on the list
            if (!this.open) this.focus = Math.min(this.focus, rows.length - 1);
            // the header's tab names the sheet; a value list names its setting here
            if (this.open || this.group) r.text(this.open ? this.open.label : this.group, 44, TOP + 40, 32, t.text, { font: 'bold' });
            else if (version) r.text('Version ' + version, 44, TOP + 38, 24, t.dim);
            const targets = [];
            // Back (a value list) / Done (the settings): top right
            const bw = 150, bx = W - 40 - bw, by = TOP + 8;
            // (the controller reaches it turning up from the first row: place -1)
            pill(r, t, bx, by, bw, 46, this.open || this.group ? 'Back' : 'Done', this.controller && (this.open ? this.sub : this.focus) === -1);
            targets.push({ x: bx - 10, y: by - 6, w: bw + 20, h: 58, act: () => this.back() });
            const rects = list(r, t, this.key(), rows, this.open ? this.sub : this.focus, TOP + 74, this.controller);
            rects.forEach((q) => targets.push(Object.assign(q, { act: () => { if (this.open) this.sub = q.i; else this.focus = q.i; return this.choose(); } })));
            return targets;
        },
        key() { return this.open ? 'v_' + this.open.key : this.group ? 'g_' + this.group : 'settings'; },
        /** the controller is on Done / Back: pushed up from here it goes to the header's tabs */
        top() { if (this.child) return this.child.top ? this.child.top() : false; return (this.open ? this.sub : this.focus) === -1; },
        /** touch: the list moved by dy (px, + = further down the list) while the finger is on it */
        scroll(dy) {
            if (this.child) { if (this.child.scroll) this.child.scroll(dy); return; }
            const st = list.scroll[this.key()];
            if (st) { st.y += dy; st.drag = true; }
        },
        release() { if (this.child) { if (this.child.release) this.child.release(); return; } const st = list.scroll[this.key()]; if (st) st.drag = false; },
        /** what the child sheet's press / back / tap returned: its 'close' brings the settings back */
        fromChild(res) { return Promise.resolve(res).then((v) => { if (v === 'close') this.child = null; return null; }); },
        move(d) {
            if (this.child) { this.child.move(d); return; }
            this.controller = true;
            const n = this.rows().length;
            if (this.open) this.sub = Math.max(-1, Math.min(n - 1, this.sub + d));
            else this.focus = Math.max(-1, Math.min(n - 1, this.focus + d));
        },
        press() {
            if (this.child) return this.fromChild(this.child.press());
            this.controller = true;
            if ((this.open ? this.sub : this.focus) === -1) { const r = this.back(); if (this.open === null) this.focus = Math.max(0, this.focus); return r; }
            return this.choose();
        },
        choose() {
            if (this.open) {
                const v = values(this.open, settings)[this.sub];
                if (v && v[0] !== settings.get(this.open.key)) settings.set(this.open.key, v[0], 'user');
                this.open = null;
                return null;
            }
            const s = entries(this.group)[this.focus];
            if (!s) return null;
            // (an open() that throws leaves the settings as they are; display.js logs it)
            if (s.extra) { const c = s.extra.open && s.extra.open(); if (c) this.child = c; return null; }
            if (s.group && !s.key) { this.group = s.group; this.gfocus = this.focus; this.focus = 0; return null; }
            if (s.type === 'bool') settings.set(s.key, !settings.get(s.key), 'user');
            else if (values(s)) {
                this.open = s;
                this.sub = Math.max(0, values(s).findIndex((v) => v[0] === settings.get(s.key)));
            } else settings.cycle(s.key, 'user');
            return null;
        },
        back() {
            if (this.child) return this.fromChild(this.child.back());
            if (this.open) { this.open = null; return null; }
            if (this.group) { this.group = null; this.focus = this.gfocus; return null; }
            return 'close';
        },
    };
    return sh;
}

/* ---------------- settings as tiles ---------------- */
/**
 * The settings on one page, no scrolling: a tile per setting with its values as buttons, a press picks one.
 * opts: { title, version, first (() => the kit's rows: Stop all), more (() => the full settings list, a child sheet),
 *         actions (() => [{ label, run, color }]: the app's own buttons on the left),
 *         tiles: [{ key, label, short: { value: text } (the values' short names), pic: { value: (r, t, x, y, w, h) },
 *                   off: text (shown when the setting is not offered now, "when") }] }
 * A tile with pictures takes a whole column; the knob goes through every value in order, then the buttons on the left.
 */
function tileSheet(settings, opts) {
    const o = opts || {};
    const call = (f) => { try { return (f && f()) || []; } catch (e) { return []; } };
    const txt = (x) => (typeof x === 'function' ? x() : x);
    const LX = 40, LW = 290, GX = 360, GW = W - 40 - GX, GAP2 = 16, COLS = 4;
    const CW = (GW - (COLS - 1) * GAP2) / COLS;
    const BH = 44, BG = 8;
    const schemaOf = (k) => settings.schema.find((s) => s.key === k);
    const offered = (s) => (settings.shown ? settings.shown(s) : !s.hidden);
    const sh = {
        title: o.title || 'Settings',
        focus: 0, controller: false, child: null, settings: true,
        tiles() { return (o.tiles || []).map((d) => ({ d, s: schemaOf(d.key) })).filter((x) => x.s); },
        /** every place the knob stops: the values of each tile offered, then the left buttons; -1 is Done */
        stops() {
            const out = [];
            this.tiles().forEach((x) => { if (offered(x.s)) values(x.s, settings).forEach((v) => out.push({ key: x.s.key, v: v[0] })); });
            call(o.actions).forEach((a, i) => out.push({ act: 'a' + i, a }));
            if (o.more) out.push({ act: 'more' });
            call(o.first).forEach((row, i) => out.push({ act: 'f' + i, row }));
            return out;
        },
        focusOn(f) {
            const i = this.stops().findIndex((q) => (f.act ? q.act === f.act : q.key === f.key && q.v === f.v));
            if (i >= 0) this.focus = i;
        },
        draw(r, t) {
            if (this.child) {
                try { return (this.child.draw(r, t) || []).map((q) => Object.assign({}, q, { act: () => this.fromChild(q.act && q.act()) })); } catch (e) { this.child = null; throw e; }
            }
            r.clear(t.bg);
            const S = t.sel || t.accent, targets = [];
            const stops = this.stops();
            this.focus = Math.max(-1, Math.min(this.focus, stops.length - 1));
            const cur = this.controller ? stops[this.focus] : null;
            const isFocus = (q) => !!cur && (q.act ? cur.act === q.act : cur.key === q.key && cur.v === q.v);
            const ring = (x, y, w, h, rad) => r.strokeRoundRect(x - 4, y - 4, w + 8, h + 8, rad + 4, 3, '#ffffff');
            // left: the app, its version, Done; its own buttons and the kit's at the bottom
            r.text(fit(r, o.heading || 'Settings', 34, LW, 'bold'), LX, TOP + 52, 34, t.text, { font: 'bold' });
            if (o.version) r.text('Version ' + o.version, LX, TOP + 88, 22, t.dim);
            const dw = 150, dy = TOP + 112;
            pill(r, t, LX, dy, dw, 46, 'Done', this.controller && this.focus === -1);
            targets.push({ x: LX - 10, y: dy - 6, w: dw + 20, h: 58, act: () => 'close' });
            const left = [];
            call(o.actions).forEach((a, i) => left.push({ q: { act: 'a' + i }, label: txt(a.label), color: a.color, run: () => a.run && a.run() }));
            if (o.more) left.push({ q: { act: 'more' }, label: 'More settings', run: () => { const c = o.more(); if (c) this.child = c; return null; } });
            call(o.first).forEach((row, i) => left.push({ q: { act: 'f' + i }, label: row.label, sub: txt(row.value), color: row.color,
                run: () => { const c = row.open && row.open(); if (c) this.child = c; return null; } }));
            let ly = BOTTOM + (r.extra || 0) - 8 - left.length * 64 + 8;
            left.forEach((b) => {
                const on = isFocus(b.q);
                pill(r, t, LX, ly, LW, 52, fit(r, b.label, 24, LW - 30, 'bold'), on, { color: b.color });
                if (on) ring(LX, ly, LW, 52, 26);
                targets.push({ x: LX, y: ly, w: LW, h: 52, act: () => { this.focusOn(b.q); return b.run(); } });
                ly += 64;
            });
            const sub = left.find((b) => b.sub && isFocus(b.q));
            if (sub) r.text(fit(r, sub.sub, 20, LW), LX, TOP + 200, 20, sub.color || t.dim);
            // right: the tiles, column by column (a tile with pictures fills its column)
            const y0 = TOP + 14, H = BOTTOM + (r.extra || 0) - 8 - y0, RH = (H - GAP2) / 2;
            let col = 0, row = 0;
            this.tiles().forEach((x) => {
                const tall = !!x.d.pic;
                if (tall && row) { col++; row = 0; }
                if (col >= COLS) return;
                const tx = GX + col * (CW + GAP2), ty = y0 + row * (RH + GAP2), th = tall ? H : RH;
                if (tall || row) { col++; row = 0; } else row = 1;
                const live = offered(x.s), now = settings.get(x.s.key);
                r.roundRect(tx, ty, CW, th, 16, withAlpha('#ffffff', 0.05));
                r.text(fit(r, x.d.label || x.s.label, 24, CW - 32, 'bold'), tx + 16, ty + 36, 24, live ? t.text : t.dim, { font: 'bold' });
                if (!live) { if (x.d.off) r.text(fit(r, txt(x.d.off), 20, CW - 32), tx + 16, ty + 72, 20, t.dim); return; }
                const vals = values(x.s, settings);
                const name = (v) => (x.d.short && x.d.short[v[0]] != null ? txt(x.d.short[v[0]]) : v[1]);
                if (tall) {
                    const top = ty + 56, each = (th - 56 - 16) / vals.length;
                    vals.forEach((v, i) => {
                        const by = top + i * each, bw = CW - 32, bh = each - 12, ph = bh - 46;
                        const sel = v[0] === now, q = { key: x.s.key, v: v[0] };
                        r.roundRect(tx + 16, by, bw, bh, 12, sel ? withAlpha(S, 0.25) : withAlpha('#ffffff', 0.04));
                        r.clip(tx + 24, by + 8, bw - 16, ph - 4);
                        try { if (x.d.pic[v[0]]) x.d.pic[v[0]](r, t, tx + 24, by + 8, bw - 16, ph - 4); } catch (e) { /* a picture that fails: its label stays */ }
                        r.noclip();
                        if (sel) r.strokeRoundRect(tx + 16, by, bw, bh, 12, 3, S);
                        r.text(fit(r, name(v), 22, bw - 20, 'bold'), tx + 16 + bw / 2, by + bh - 14, 22, sel ? t.text : t.dim, { align: 'center', font: 'bold' });
                        if (isFocus(q)) ring(tx + 16, by, bw, bh, 12);
                        targets.push({ x: tx + 16, y: by, w: bw, h: bh, act: () => this.pick(q) });
                    });
                    return;
                }
                // the value buttons, at the tile's bottom
                let by = ty + th - 16 - vals.length * (BH + BG) + BG;
                vals.forEach((v) => {
                    const sel = v[0] === now, q = { key: x.s.key, v: v[0] }, bw = CW - 32;
                    r.roundRect(tx + 16, by, bw, BH, 10, sel ? S : withAlpha('#ffffff', 0.07));
                    r.text(fit(r, name(v), 22, bw - 20, sel ? 'bold' : undefined), tx + 16 + bw / 2, by + BH / 2 + 8, 22, sel ? '#ffffff' : t.text,
                        { align: 'center', font: sel ? 'bold' : undefined });
                    if (isFocus(q)) ring(tx + 16, by, bw, BH, 10);
                    targets.push({ x: tx + 16, y: by, w: bw, h: BH, act: () => this.pick(q) });
                    by += BH + BG;
                });
            });
            return targets;
        },
        pick(q) {
            this.focusOn(q);
            if (settings.get(q.key) !== q.v) settings.set(q.key, q.v, 'user');
            // a switch that hides or shows tiles ("when"): the focus stays on this value
            this.focusOn(q);
            return null;
        },
        top() { if (this.child) return this.child.top ? this.child.top() : false; return this.focus === -1; },
        scroll(dy) { if (this.child && this.child.scroll) this.child.scroll(dy); },
        release() { if (this.child && this.child.release) this.child.release(); },
        fromChild(res) { return Promise.resolve(res).then((v) => { if (v === 'close') this.child = null; return null; }); },
        move(d) {
            if (this.child) { this.child.move(d); return; }
            if (!this.controller) {
                // the first turn: the controller shows up on the first tile's value now
                this.controller = true;
                const s0 = this.tiles().find((x) => offered(x.s));
                if (s0) { this.focusOn({ key: s0.s.key, v: settings.get(s0.s.key) }); return; }
            }
            this.focus = Math.max(-1, Math.min(this.stops().length - 1, this.focus + d));
        },
        press() {
            if (this.child) return this.fromChild(this.child.press());
            if (!this.controller) { this.move(0); return null; }
            if (this.focus === -1) return 'close';
            const q = this.stops()[this.focus];
            if (!q) return null;
            if (q.key) return this.pick(q);
            if (q.act === 'more') { const c = o.more(); if (c) this.child = c; return null; }
            if (q.a) return q.a.run ? q.a.run() : null;
            if (q.row) { const c = q.row.open && q.row.open(); if (c) this.child = c; return null; }
            return null;
        },
        back() {
            if (this.child) return this.fromChild(this.child.back());
            return 'close';
        },
    };
    return sh;
}

/* ---------------- card ---------------- */
/**
 * spec: { title, heading, subtitle, color, rows: [[label, value]], note, actions: [{ label, run, color, primary }] }
 * (rows / note / actions may be functions, read on each frame). An action's run() may return
 * 'close' (or a promise of it).
 */
function cardSheet(spec) {
    const get = (k) => (typeof spec[k] === 'function' ? spec[k]() : spec[k]);
    const sh = {
        title: spec.title || '',
        focus: 0, controller: false, onClose: null,
        draw(r, t) {
            r.clear(t.bg);
            const targets = [];
            const actions = get('actions') || [];
            this.focus = Math.max(-1, Math.min(this.focus, actions.length - 1));
            const x = 40, y = TOP + 6, w = W - 80, h = BOTTOM + (r.extra || 0) - y - 4;
            r.roundRect(x, y, w, h, 18, withAlpha('#ffffff', 0.05));
            const accent = get('color') || t.sel || t.accent;
            r.roundRect(x, y, 8, h, 4, accent);
            r.text(fit(r, get('heading') || '', 40, w - 260, 'bold'), x + 44, y + 64, 40, t.text, { font: 'bold' });
            const sub = get('subtitle');
            if (sub) r.text(fit(r, sub, 24, w - 90), x + 44, y + 102, 24, accent);
            // close: top right
            const cw = 150, cx = x + w - cw - 24, cy = y + 24;
            pill(r, t, cx, cy, cw, 46, 'Close', this.controller && this.focus === -1);
            targets.push({ x: cx - 10, y: cy - 6, w: cw + 20, h: 58, act: () => 'close' });
            // label / value tiles
            const rows = (get('rows') || []).filter(Boolean);
            const tw = (w - 88 - (rows.length - 1) * 20) / Math.max(1, rows.length), ty = y + 136, th = 132;
            rows.forEach((rw, i) => {
                const tx = x + 44 + i * (tw + 20);
                r.roundRect(tx, ty, tw, th, 14, withAlpha('#ffffff', 0.06));
                r.text(String(rw[0]).toUpperCase(), tx + 24, ty + 40, 20, t.dim, { font: 'bold', spacing: 1.5 });
                r.text(fit(r, rw[1] == null ? '--' : rw[1], 44, tw - 48, 'bold'), tx + 24, ty + 102, 44, rw[2] || t.text, { font: 'bold' });
            });
            const note = get('note');
            if (note) r.text(fit(r, note, 24, w - 88), x + 44, ty + th + 50, 24, t.dim);
            // actions: bottom right
            let ax = x + w - 24;
            const ay = y + h - 24 - 58;
            for (let i = actions.length - 1; i >= 0; i--) {
                const a = actions[i], aw = Math.max(200, r.textWidth(a.label, 24, { font: 'bold' }) + 80);
                ax -= aw;
                pill(r, t, ax, ay, aw, 58, a.label, this.controller ? i === this.focus : !!a.primary, { color: a.color });   // (-1: Close)
                targets.push({ x: ax, y: ay, w: aw, h: 58, act: () => a.run && a.run() });
                ax -= 20;
            }
            return targets;
        },
        move(d) {
            this.controller = true;
            const n = (get('actions') || []).length;
            this.focus = Math.max(-1, Math.min(n - 1, this.focus + d));     // -1: Close
        },
        press() {
            this.controller = true;
            if (this.focus === -1) return 'close';
            const a = (get('actions') || [])[this.focus];
            return a && a.run ? a.run() : null;
        },
        back() { return 'close'; },
        /** on Close: pushed up, the controller goes to the header's tabs */
        top() { return this.focus === -1; },
    };
    return sh;
}

module.exports = { listSheet, tileSheet, cardSheet, list, pill, TOP };
