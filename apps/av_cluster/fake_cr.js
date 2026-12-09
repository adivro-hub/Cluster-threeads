'use strict';
/**
 * fake_cr.js - un ClusterRender fals pentru teste si preview: acelasi API ca cluster_render_client.js (cat
 * foloseste theme.js), tine minte layerele, uniformele, pixelii si host-urile, si numara octetii pe care
 * clientul adevarat i-ar trimite (JSON + cadre F), ca sa putem verifica bugetul.
 *
 * Node 8.
 */
const EventEmitter = require('events');

class FakeCR extends EventEmitter {
    constructor() {
        super();
        this.nextRef = 1;
        this.layers = new Map();
        this.hosts = new Map();
        this.cutouts = new Map();
        this.msgs = [];
        this.bytes = 0;
        this.closed = false;
    }
    _msg(m, extra) {
        const n = 5 + Buffer.byteLength(JSON.stringify(m)) + (extra || 0);
        this.msgs.push(m);
        this.bytes += n;
        return n;
    }
    _add(kind, o) {
        const ref = this.nextRef++;
        const l = { kind: kind, opts: o, uniforms: {}, binds: {}, pixels: null };
        this.layers.set(ref, l);
        const m = { op: kind === 'asset' ? 'asset' : 'layer', ref: ref, kind: kind };
        Object.keys(o).forEach((k) => { m[k === 'klass' ? 'class' : k] = o[k]; });
        this._msg(m);
        return ref;
    }
    effect(o) { return this._add('effect', o); }
    image(o) { return this._add('image', o); }
    asset(o) { return this._add('asset', o); }
    font(asset, o) {
        const a = this.layers.get(asset);
        if (!a || a.kind !== 'asset' || a.opts.format !== 'r8' || !(o.line > 0) || !o.glyphs) return 0;
        const ref = this.nextRef++, glyphs = {};
        o.glyphs.split(' ').forEach((e) => {
            const p = e.split(':'), v = p[1].split(',').map(Number);
            if (v[0] < 0 || v[1] < 0 || v[0] + v[2] > a.opts.w || v[1] + v[3] > a.opts.h) throw new Error('glifa ' + p[0] + ' in afara atlasului');
            glyphs[p[0]] = v;
        });
        this.layers.set(ref, { kind: 'font', opts: { asset: asset, line: o.line }, glyphs: glyphs });
        this._msg({ op: 'font', ref: ref, asset: asset, line: o.line, glyphs: o.glyphs });
        return ref;
    }
    text(o) {
        const f = this.layers.get(o.font);
        if (!f || f.kind !== 'font') return 0;
        const opts = Object.assign({ max: 64, align: 'left', spacing: 0, size: 0, color: [1, 1, 1, 1] }, o);
        const text = opts.text === undefined ? '' : String(opts.text);
        delete opts.text;
        const ref = this.nextRef++;
        this.layers.set(ref, { kind: 'text', opts: opts, text: text, uniforms: {} });
        const m = { op: 'layer', ref: ref, kind: 'text', text: text };
        Object.keys(opts).forEach((k) => { m[k === 'klass' ? 'class' : k] = opts[k]; });
        this._msg(m);
        return ref;
    }
    setText(ref, text) {
        const l = this.layers.get(ref);
        if (!l || l.kind !== 'text' || Buffer.byteLength(String(text)) > 1024) return false;
        if (l.text === String(text)) return true;
        l.text = String(text);
        this._msg({ op: 'text', ref: ref, text: l.text });
        return true;
    }
    set(ref, o) {
        const l = this.layers.get(ref);
        if (!l) throw new Error('set refuzat: ' + ref);
        Object.keys(o).forEach((k) => { l.opts[k] = o[k]; });
        const m = { op: 'set', ref: ref };
        Object.keys(o).forEach((k) => { m[k] = o[k]; });
        this._msg(m);
    }
    uniform(ref, name, v) {
        const l = this.layers.get(ref);
        if (!l || l.kind !== 'effect' || !v.length || v.length > 4) throw new Error('uniform refuzat: ' + ref + ' ' + name);
        l.uniforms[name] = v.slice();
        this._msg({ op: 'uniform', ref: ref, name: name, v: v.join(' ') });
    }
    bind(ref, sampler, asset) {
        const l = this.layers.get(ref), a = this.layers.get(asset);
        if (!l || !a || a.kind !== 'asset') throw new Error('bind refuzat');
        l.binds[sampler] = asset;
        this._msg({ op: 'bind', ref: ref, sampler: sampler, asset: asset });
    }
    pixels(ref, rects, px) {
        const l = this.layers.get(ref);
        const o = l.opts, bpp = o.format === 'r8' ? 1 : 4, w = o.iw || o.w, h = o.ih || o.h;
        if (rects || px.length !== w * h * bpp) throw new Error('pixeli gresiti pentru ' + ref);
        l.pixels = Buffer.from(px);
        this._msg({ op: 'F', ref: ref }, 16 + px.length);
        return true;
    }
    host(into, o) {
        this.hosts.set(o.target, { into: into, opts: o });
        const m = { op: 'host', into: into };
        Object.keys(o).forEach((k) => { m[k] = o[k]; });
        this._msg(m);
        return true;
    }
    cutout(target, r, id) {
        const k = target + ' ' + (id || 0);
        const m = { op: 'cutout', target: target, id: id || 0 };
        if (r && r.w > 0 && r.h > 0) { m.x = r.x; m.y = r.y; m.w = r.w; m.h = r.h; this.cutouts.set(k, m); } else this.cutouts.delete(k);
        this._msg(m);
    }
    unhost(target) { this.hosts.delete(target); this._msg({ op: 'unhost', target: target }); }
    close() { this.closed = true; }
    connect() {}
    /** Ce ar spune serviciul: harta e (sau nu mai e) in panel. */
    serviceHost(into) {
        const h = this.hosts.get('map');
        const o = h ? h.opts : {};
        this.emit('host', 'map', { target: 'map', into: into || '', shown: 1, x: o.x, y: o.y, w: o.w, h: o.h });
    }
}

module.exports = { FakeCR };
