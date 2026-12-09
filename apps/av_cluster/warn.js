'use strict';
/**
 * warn.js (0.9.0) - avertizarile masinii (Check Control) au intaietate fata de tema.
 *
 * Cat e tema pornita, panoul nostru acopera mesajul Check Control si triunghiul de pe cluster (vazut in masina, 0.6.2).
 * De aceea tema se da la o parte (clusterul BMW intreg) cand masina arata un avertisment:
 *   - un mesaj NOU (aparut acum sau anuntat de newCCMessage): HOLD_MS, cat il tine clusterul in fata;
 *   - un mesaj ROSU activ: cat timp e activ (rosu = opreste / nu continua drumul).
 * Mesajele galbene vechi (de ex. service) nu tin tema ascunsa: au fost vazute, raman in lista Check Control a masinii.
 *
 * Semnalele, ca in aplicatia DTC scanner din idrive7-apps (22f120e, MIT):
 *   CheckControlMaster.basicList: lista mesajelor, { ccmId, activeState ('AKTIV' / 0 = activ), requestorDiagAddr, reason }
 *   KombiInterface_2.ccList / newCCMessage: numele si culoarea: { cCIdentifer|cCIdentifier, cCShortName|cCName, cCColor }
 * Forma exacta pe unitate nu e verificata la noi: totul trece prin walk() (orice imbricare) si logul arata primul brut.
 *
 *   const w = new Warn({ now: Date.now });
 *   w.basicList(v); w.ccList(v); w.newMessage(v);
 *   w.hide()      // true = tema trebuie ascunsa acum
 *   w.reason()    // text pentru log / ecran
 */
const HOLD_MS = 15000;

function walk(o, fn) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach((x) => walk(x, fn)); return; }
    fn(o);
    Object.keys(o).forEach((k) => { if (o[k] && typeof o[k] === 'object') walk(o[k], fn); });
}

const isRed = (c) => c === 'RED' || c === 1;
const idOf = (o) => (o.cCIdentifer !== undefined ? o.cCIdentifer : o.cCIdentifier);

class Warn {
    constructor(opts) {
        opts = opts || {};
        this.now = opts.now || (() => Date.now());
        this.hold = opts.holdMs || HOLD_MS;
        this.active = new Map();    // ccmId -> { since, ecu }
        this.names = new Map();     // cc id -> { name, color }
        this.until = 0;             // tema ascunsa pana atunci (mesaj nou)
        this.last = null;           // ultimul mesaj nou: { id, at }
        this.primed = false;        // prima lista = ce era deja activ la pornire (nu e "nou")
    }

    /** CheckControlMaster.basicList: mesajele; unul care devine activ (dupa prima lista) e nou. */
    basicList(v) {
        const seen = new Set();
        walk(v, (o) => {
            if (o.ccmId === undefined) return;
            const act = o.activeState === 'AKTIV' || o.activeState === 0;
            seen.add(o.ccmId);
            if (act && !this.active.has(o.ccmId)) {
                this.active.set(o.ccmId, { since: this.now(), ecu: o.requestorDiagAddr });
                if (this.primed) this._fresh(o.ccmId);
            } else if (!act) this.active.delete(o.ccmId);
        });
        this.primed = true;
        return seen.size;
    }

    /** KombiInterface_2.ccList: numele si culorile. */
    ccList(v) {
        walk(v, (o) => {
            const id = idOf(o), nm = o.cCShortName || o.cCName;
            if (id !== undefined && (nm || o.cCColor !== undefined)) this.names.set(id, { name: nm ? String(nm) : '', color: o.cCColor });
        });
    }

    /** KombiInterface_2.newCCMessage: clusterul anunta un mesaj nou (oricand, si la pornire). */
    newMessage(v) {
        let id;
        walk(v, (o) => { if (id === undefined && idOf(o) !== undefined) id = idOf(o); });
        this.ccList(v);
        this._fresh(id);
    }

    _fresh(id) {
        this.until = this.now() + this.hold;
        this.last = { id: id, at: this.now() };
    }

    /** Mesajele rosii active (dupa nume / culoare din ccList). */
    reds() {
        const out = [];
        this.active.forEach((a, id) => { const n = this.names.get(id); if (n && isRed(n.color)) out.push(id); });
        return out;
    }

    hide() { return this.now() < this.until || this.reds().length > 0; }

    reason() {
        const r = this.reds();
        if (r.length) return 'avertizare rosie activa: ' + r.map((id) => this._name(id)).join(', ');
        if (this.now() < this.until) return 'mesaj nou: ' + this._name(this.last && this.last.id);
        return '';
    }

    _name(id) {
        if (id === undefined || id === null) return '?';
        const n = this.names.get(id);
        return (n && n.name ? n.name : 'id ' + id).slice(0, 40);
    }
}

module.exports = { Warn, HOLD_MS, walk };
