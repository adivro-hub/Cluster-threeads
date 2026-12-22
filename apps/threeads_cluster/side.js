'use strict';
/**
 * side.js - the side camera window on a turn signal (0.23.0, Figma "Camera laterala · B", 22.12.2026): while the left
 * or right signal is on, a large window between the map and the M stripes; it goes HOLD_MS after the signal.
 * Hazards (and anything "both sides") never open it and close it at once. The camera picture itself is not there yet.
 *
 * The signal tables come from the kit's "Ambient config" app (idrive7-apps, MIT).
 *
 * Node 8.
 */

/* de.bmw.body.Light StatusFunctionsIndicators.activeFunctionIndicateDirection -> 'left' / 'right' / 'both' / null. */
const TURN = { DAUERBLINKEN_LINKS: 'left', TIPPBLINKEN_LINKS: 'left', DAUERBLINKEN_RECHTS: 'right', TIPPBLINKEN_RECHTS: 'right',
    WARNBLINKEN_MANUELL: 'both', CRASH_BLINKEN: 'both', AUFFAHRWARNBLINKEN: 'both', WARNBLINKEN_NACH_GEFAHRENBREMSUNG: 'both',
    FAS_WARNBLINKEN_AUSPRAEGUNG_1: 'both', FAS_WARNBLINKEN_AUSPRAEGUNG_2: 'both', FAS_WARNBLINKEN_AUSPRAEGUNG_3: 'both',
    FAS_RICHTUNGSBLINKEN_LOWPRIO_LINKS: 'left', FAS_RICHTUNGSBLINKEN_MIDPRIO_LINKS: 'left', FAS_RICHTUNGSBLINKEN_HIGHPRIO_LINKS: 'left',
    FAS_RICHTUNGSBLINKEN_LOWPRIO_RECHTS: 'right', FAS_RICHTUNGSBLINKEN_MIDPRIO_RECHTS: 'right', FAS_RICHTUNGSBLINKEN_HIGHPRIO_RECHTS: 'right' };
const TURN_NO = { 1: 'both', 6: 'both', 7: 'left', 8: 'right', 9: 'left', 10: 'right', 12: 'both', 13: 'both', 16: 'both', 18: 'left', 19: 'right',
    20: 'left', 21: 'right', 22: 'left', 23: 'right', 24: 'both', 25: 'both' };
function turnOf(v) {
    const x = v && typeof v === 'object' ? v.activeFunctionIndicateDirection : v;
    return (typeof x === 'number' ? TURN_NO[x] : TURN[x]) || null;
}

const HOLD_MS = 500;    // 0.23.1: 0.5 s (1.5 s felt too long in the car)

/** Which side the window shows: input() on every signal value, view() a few times a second. */
class Side {
    constructor() { this.dir = null; this.shown = null; this.until = 0; }
    /** dir = 'left' / 'right' / 'both' / null (turnOf). */
    input(dir, now) {
        if (dir === 'left' || dir === 'right') { this.dir = dir; this.shown = dir; this.until = 0; return; }
        if (dir === 'both') { this.dir = null; this.shown = null; this.until = 0; return; }
        if (this.dir) this.until = now + HOLD_MS;
        this.dir = null;
    }
    /** 'left' / 'right' / null. */
    view(now) {
        if (!this.dir && this.shown && now >= this.until) this.shown = null;
        return this.shown;
    }
}

module.exports = { turnOf, Side, HOLD_MS };
