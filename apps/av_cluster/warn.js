'use strict';
/**
 * warn.js (0.9.0) - avertizarile masinii (Check Control) scrise pe tema.
 *
 * Cat e tema pornita, panoul nostru acopera mesajul Check Control si triunghiul de pe cluster (vazut in masina, 0.6.2).
 * De aceea il scriem noi, discret: un rand cu un triunghi colorat si numele mesajului, intre data si randul de jos
 * (Figma 119:2 / 119:81 / 119:167). view() alege ce se arata:
 *   - un mesaj ROSU activ: alb, cat timp e activ (cel mai nou daca sunt mai multe);
 *   - un mesaj NOU (aparut acum sau anuntat de newCCMessage): alb, HOLD_MS (sau pana se stinge);
 *   - altfel un mesaj galben / portocaliu inca activ (de ex. vazut deja): gri, cat e activ;
 *   - "more": cate alte mesaje rosii / galbene sunt active.
 * Mesajele albe / verzi (informatii) apar doar cat sunt noi.
 *
 * Semnalele, ca in aplicatia DTC scanner din idrive7-apps (22f120e, MIT):
 *   CheckControlMaster.basicList: lista mesajelor, { ccmId, activeState ('AKTIV' / 0 = activ), requestorDiagAddr, reason }
 *   KombiInterface_2.ccList / newCCMessage: numele si culoarea: { cCIdentifer|cCIdentifier, cCShortName|cCName, cCColor }
 * Forma exacta pe unitate nu e verificata la noi: totul trece prin walk() (orice imbricare) si logul arata primul brut.
 *
 *   const w = new Warn();
 *   w.basicList(v); w.ccList(v); w.newMessage(v);
 *   w.view()   // null sau { level: 'red' | 'yellow', text, fresh, more }
 */
const HOLD_MS = 15000;
const FALLBACK = 'Avertizare';

function walk(o, fn) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach((x) => walk(x, fn)); return; }
    fn(o);
    Object.keys(o).forEach((k) => { if (o[k] && typeof o[k] === 'object') walk(o[k], fn); });
}

/** Culoarea mesajului (cCColor: text sau numar, ca CBS: 1 rosu, 2 galben, 4 portocaliu) -> 'red' | 'yellow' | 'info'. */
function levelOf(c) {
    const s = String(c).toUpperCase();
    if (c === 1 || s === 'RED') return 'red';
    if (c === 2 || c === 4 || s === 'YELLOW' || s === 'ORANGE' || s === 'AMBER') return 'yellow';
    return 'info';
}
const idOf = (o) => (o.cCIdentifer !== undefined ? o.cCIdentifer : o.cCIdentifier);
const clean = (s) => String(s).replace(/\s+/g, ' ').trim();

class Warn {
    constructor(opts) {
        opts = opts || {};
        this.now = opts.now || (() => Date.now());
        this.hold = opts.holdMs || HOLD_MS;
        this.active = new Map();    // ccmId -> { since }
        this.names = new Map();     // cc id -> { name, color }
        this.fresh = null;          // ultimul mesaj nou: { id, at }
        this.primed = false;        // prima lista = ce era deja activ la pornire (nu e "nou")
    }

    /** CheckControlMaster.basicList: mesajele; unul care devine activ (dupa prima lista) e nou. Intoarce cate a vazut. */
    basicList(v) {
        let seen = 0;
        walk(v, (o) => {
            if (o.ccmId === undefined) return;
            seen++;
            const act = o.activeState === 'AKTIV' || o.activeState === 0;
            if (act && !this.active.has(o.ccmId)) {
                this.active.set(o.ccmId, { since: this.now() });
                if (this.primed) this.fresh = { id: o.ccmId, at: this.now() };
            } else if (!act && this.active.has(o.ccmId)) {
                this.active.delete(o.ccmId);
                if (this.fresh && this.fresh.id === o.ccmId) this.fresh = null;     // stins (usa inchisa): randul pleaca
            }
        });
        this.primed = true;
        return seen;
    }

    /** KombiInterface_2.ccList: numele si culorile. */
    ccList(v) {
        walk(v, (o) => {
            const id = idOf(o), nm = o.cCShortName || o.cCName;
            if (id === undefined || (!nm && o.cCColor === undefined)) return;
            const old = this.names.get(id) || {};
            this.names.set(id, { name: nm ? clean(nm) : old.name || '', color: o.cCColor !== undefined ? o.cCColor : old.color });
        });
    }

    /** KombiInterface_2.newCCMessage: clusterul anunta un mesaj nou (oricand, si la pornire). */
    newMessage(v) {
        let id;
        walk(v, (o) => { if (id === undefined && idOf(o) !== undefined) id = idOf(o); });
        this.ccList(v);
        this.fresh = { id: id, at: this.now() };
    }

    _level(id) { const n = this.names.get(id); return n ? levelOf(n.color) : 'info'; }
    _name(id) { const n = this.names.get(id); return n && n.name ? n.name : FALLBACK; }

    view() {
        const t = this.now();
        const reds = [], yellows = [];
        this.active.forEach((a, id) => { const l = this._level(id); if (l === 'red') reds.push([id, a.since]); else if (l === 'yellow') yellows.push([id, a.since]); });
        const newest = (l) => l.sort((a, b) => b[1] - a[1])[0][0];
        const freshOn = !!(this.fresh && t - this.fresh.at < this.hold);
        let id, fr = false;
        if (reds.length) { id = newest(reds); fr = true; }
        else if (freshOn) { id = this.fresh.id; fr = true; }
        else if (yellows.length) id = newest(yellows);
        else return null;
        const level = reds.length ? 'red' : this._level(id) === 'red' ? 'red' : 'yellow';
        const others = reds.length + yellows.length - (this.active.has(id) && this._level(id) !== 'info' ? 1 : 0);
        return { level: level, text: this._name(id), fresh: fr, more: Math.max(0, others) };
    }
}

module.exports = { Warn, HOLD_MS, walk, levelOf };
