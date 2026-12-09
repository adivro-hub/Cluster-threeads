'use strict';
/**
 * turn.js - ce arata cardul de viraj + ETA, din ce spune masina. Doar calcule, fara I/O (le testam pe PC).
 *
 * De unde vin datele (pe unitate, main.js):
 *   - virajul urmator (tipul, directia, distanta "300 m", strada, distanta pana la destinatie): nav.js, copiat
 *     neschimbat din bimmer-lab/apps shared/nav.js (MIT), portat din Redline (idrive7-apps, MIT). Citeste
 *     GuidanceEventList.queryContent o data pe secunda cat merge o ruta. Apple Maps / Google Maps prin CarPlay
 *     trimit virajele; Waze prin CarPlay NU (cardul nu apare).
 *   - timpul ramas: Guidance.finalDestinationInfo.travelTime (secunde; 0xffffffff = fara ruta), aceeasi sursa ca
 *     cardul lui waze-on-cluster (src/arrival.h). Ora sosirii o calculam NOI: ora Romaniei + timpul ramas, ca sa nu
 *     depindem de fusul orar al telefonului (CarPlay trimite uneori ora in UTC, vezi arrival.h).
 *   - km ramasi: distanta din finalDestinationInfo daca vine (numele campului nu e confirmat pe X5), altfel
 *     distanceToDestination de la virajul urmator (aproximativ). De confirmat in masina.
 *
 * Fonturile kitului nu au diacritice: strada trece prin ascii() si e scurtata cu "..." la latimea cardului.
 *
 * Node 8.
 */

/* Modurile sagetii (u_arrow.x in ARROW_FS). */
const MODE = { NONE: 0, ARROW: 1, ROUNDABOUT: 2, UTURN: 3, DESTINATION: 4, DOT: 5 };

/* Unghiul sagetii (grade, in sensul acelor de ceas de la "inainte") dupa directia data de masina. */
const TURN_DEG = { STRAIGHT_ON: 0, SLIGHT_LEFT: -45, LEFT: -90, HARD_LEFT: -135, SLIGHT_RIGHT: 45, RIGHT: 90, HARD_RIGHT: 135 };
function branchDeg(dir) {
    if (!dir) return null;
    if (/STRAIGHT|OVERPASS|UNDERPASS/.test(dir)) return 0;
    if (/LEFT/.test(dir)) return -40;
    if (/RIGHT/.test(dir)) return 40;
    return null;
}

/** Sageata pentru manevra m (obiectul lui nav.js): { mode, angle, side }. side: -1 stanga / +1 dreapta (U-turn). */
function arrowOf(m) {
    if (!m) return { mode: MODE.NONE, angle: 0, side: 0 };
    switch (m.kind) {
    case 'turn':
        if (m.dir === 'UTURN_LEFT') return { mode: MODE.UTURN, angle: 0, side: -1 };
        if (m.dir === 'UTURN_RIGHT') return { mode: MODE.UTURN, angle: 0, side: 1 };
        if (TURN_DEG[m.dir] !== undefined) return { mode: MODE.ARROW, angle: TURN_DEG[m.dir], side: 0 };
        break;
    case 'branch': {
        const a = branchDeg(m.dir);
        if (a !== null) return { mode: MODE.ARROW, angle: a, side: 0 };
        break;
    }
    case 'keep':
    case 'lanechange':
        if (m.dir === 'LEFT') return { mode: MODE.ARROW, angle: -25, side: 0 };
        if (m.dir === 'RIGHT') return { mode: MODE.ARROW, angle: 25, side: 0 };
        break;
    case 'roundabout':
        // fara unghiul iesirii: doar sensul giratoriu (numarul iesirii apare in text)
        return { mode: MODE.ROUNDABOUT, angle: typeof m.exitAngle === 'number' ? (m.exitAngle > 180 ? m.exitAngle - 360 : m.exitAngle) : 999,
            side: m.side === 'left' ? -1 : 1 };
    case 'destination':
        return { mode: MODE.DESTINATION, angle: 0, side: 0 };
    default:
    }
    // o directie pe care catalogul n-o numeste: punctul "urmeaza ruta", niciodata o sageata ghicita (ca Redline)
    return { mode: MODE.DOT, angle: 0, side: 0 };
}

/* ---------- benzile (rindul de sub card) ---------- */
/* Codul directiei unei benzi (LANES_FS): indexul de aici; +10 = banda de urmat (alb), altfel gri. 9 = fara sageata. */
const LANE_DIRS = ['STRAIGHT_ON', 'SLIGHT_LEFT', 'LEFT', 'HARD_LEFT', 'UTURN_LEFT', 'SLIGHT_RIGHT', 'RIGHT', 'HARD_RIGHT', 'UTURN_RIGHT'];
const LANES_MAX = 8;
/**
 * Cel mult LANES_MAX benzi din L (nav.js decodeLanes): benzile de urmat daca incap, altfel in jurul celei
 * recomandate (dupa laneWindow din bimmer-lab shared/hud_nav.js, MIT). cutL / cutR: mai sunt benzi pe acea parte.
 */
function laneWindow(L) {
    const n = L.lanes.length;
    if (n <= LANES_MAX) return { lanes: L.lanes, markers: L.markers || [], cutL: false, cutR: false };
    const hi = [];
    L.lanes.forEach((l, i) => { if (l.hi) hi.push(i); });
    const isNum = (v) => typeof v === 'number' && isFinite(v);
    let mid;
    if (hi.length && hi[hi.length - 1] - hi[0] < LANES_MAX) mid = (hi[0] + hi[hi.length - 1]) / 2;
    else if (isNum(L.rec)) mid = hi.length ? hi.reduce((b, i) => (Math.abs(i - L.rec) < Math.abs(b - L.rec) ? i : b), hi[0]) : L.rec;
    else mid = hi.length ? hi[0] : (n - 1) / 2;
    const from = Math.max(0, Math.min(n - LANES_MAX, Math.round(mid - (LANES_MAX - 1) / 2)));
    return { lanes: L.lanes.slice(from, from + LANES_MAX), markers: (L.markers || []).slice(from, from + LANES_MAX + 1),
        cutL: from > 0, cutR: from + LANES_MAX < n };
}
/**
 * Benzile pentru LANES_FS: { codes: [8 numere], n, solid (masca de biti: liniile pline dintre benzi, n + 1),
 * cutL, cutR } sau null. Banda de urmat: sageata ei (alba daca e evidentiata; fara evidentiere, orice banda pentru
 * ruta); celelalte: prima lor sageata, gri.
 */
function lanesOf(L) {
    if (!L || !Array.isArray(L.lanes) || !L.lanes.length) return null;
    const W = laneWindow(L), anyHi = W.lanes.some((l) => l.hi);
    const codes = [9, 9, 9, 9, 9, 9, 9, 9];
    W.lanes.forEach((l, i) => {
        const route = l.follow && l.follow !== 'NONE';
        const dir = route ? l.follow : (l.others && l.others[0]) || null;
        const k = LANE_DIRS.indexOf(dir);
        codes[i] = (k < 0 ? 9 : k) + (route && (l.hi || !anyHi) ? 10 : 0);
    });
    let solid = 0;
    for (let i = 0; i <= W.lanes.length; i++) if (W.markers[i] === 'SOLID') solid += Math.pow(2, i);
    return { codes: codes, n: W.lanes.length, solid: solid, cutL: W.cutL, cutR: W.cutR };
}

/* ---------- ora Romaniei, fara Intl (aceeasi regula ca apps/av_termene/termene.js) ---------- */
function lastSunday(y, m) {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return last - new Date(Date.UTC(y, m - 1, last)).getUTCDay();
}
function bucharestOffset(ms) {
    const y = new Date(ms).getUTCFullYear();
    const start = Date.UTC(y, 2, lastSunday(y, 3), 1), end = Date.UTC(y, 9, lastSunday(y, 10), 1);
    return ms >= start && ms < end ? 3 : 2;
}
const pad2 = (n) => (n < 10 ? '0' : '') + n;
/** "HH:MM" in Romania la momentul ms. */
function clockRO(ms) {
    const d = new Date(ms + bucharestOffset(ms) * 3600000);
    return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
}

const ZILE = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** "Luni, 08.12.2026 13:30" in Romania la momentul ms (fara diacritice: fonturile nu le au). */
function dateRO(ms) {
    const d = new Date(ms + bucharestOffset(ms) * 3600000);
    return ZILE[d.getUTCDay()] + ', ' + pad2(d.getUTCDate()) + '.' + pad2(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear() + ' ' +
        pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
}

/* ---------- Guidance.finalDestinationInfo ---------- */
const MAX_TRAVEL_S = 4 * 24 * 3600;    // ca arrival.h: peste cateva zile nu e o valoare de crezut
const NONE_U32 = 4294967295;
/**
 * { travelS, distM } din finalDestinationInfo (structura asa cum o da signals.watch); null-uri unde nu se stie.
 * travelTime in secunde (fara ruta: 0xffffffff). Distanta: primul camp numeric dintre cele cu nume de distanta
 * (metri), daca e de crezut. (Numele exact pe X5 il aflam din log: main.js scrie o data cheile, fara valori.)
 */
function destinationOf(v) {
    const out = { travelS: null, distM: null };
    if (!v || typeof v !== 'object') return out;
    const t = Number(v.travelTime);
    if (isFinite(t) && t > 0 && t <= MAX_TRAVEL_S && t !== NONE_U32) out.travelS = t;
    ['distance', 'remainingDistance', 'distanceToDestination'].some((k) => {
        let d = v[k];
        if (d && typeof d === 'object') d = d.value !== undefined ? d.value : d.distance;
        d = Number(d);
        if (isFinite(d) && d >= 0 && d < 5e6 && d !== NONE_U32) { out.distM = d; return true; }
        return false;
    });
    return out;
}

/** "26 min", "1 h 05" (ca waze-on-cluster). */
function fmtLeft(s) {
    if (s == null) return '';
    const min = Math.max(1, Math.round(s / 60));
    return min < 60 ? min + ' min' : Math.floor(min / 60) + ' h ' + pad2(min % 60);
}
/** "650 m", "8.4 km", "18 km". */
function fmtKm(m) {
    if (m == null || !(m >= 0)) return '';
    if (m < 1000) return Math.round(m / 10) * 10 + ' m';
    if (m < 10000) return (Math.round(m / 100) / 10).toFixed(1) + ' km';
    return Math.round(m / 1000) + ' km';
}

const ASCII = { 'ă': 'a', 'â': 'a', 'î': 'i', 'ș': 's', 'ş': 's', 'ț': 't', 'ţ': 't', 'Ă': 'A', 'Â': 'A', 'Î': 'I', 'Ș': 'S', 'Ş': 'S', 'Ț': 'T', 'Ţ': 'T' };
/** Text pe care fonturile kitului il au: diacriticele romanesti fara sedile, restul in afara ASCII scos. */
function ascii(s) {
    return String(s == null ? '' : s).replace(/[ăâîșşțţĂÂÎȘŞȚŢ]/g, (c) => ASCII[c]).replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();
}
/** s scurtat cu "..." pana incape in maxW, dupa width(str). */
function fit(s, maxW, width) {
    if (width(s) <= maxW) return s;
    let t = s;
    while (t.length > 1 && width(t + '...') > maxW) t = t.slice(0, -1);
    return t.replace(/\s+$/, '') + '...';
}

/**
 * Ce arata cardul: null = ascuns (nicio manevra de aratat: fara ruta, Waze, date vechi), altfel
 * { arrow, dist, road, eta, left, km } (texte gata de desenat; '' = gol).
 *   m       : manevra (nav.js view().show) sau null
 *   dest    : destinationOf(finalDestinationInfo) sau null
 *   now     : ms (ceasul unitatii, UTC)
 *   width   : (text) => latimea strazii in px, pentru "..."; roadW: latimea maxima
 */
function cardView(m, dest, now, width, roadW) {
    if (!m) return null;
    const d = dest || { travelS: null, distM: null };
    // distanta: doar cifre si unitati (fontul ei mare are doar atat, art.js DIST_CHARS)
    const dist = m.dist ? ascii(m.dist).replace(/[^0-9.,]/g, '') + ' ' + m.unit : '';
    let road = ascii(m.road || '');
    if (m.kind === 'roundabout' && m.exit) road = 'Exit ' + m.exit + (road ? ' - ' + road : '');
    if (m.kind === 'destination') road = road || (m.flag === false ? 'Stop' + (m.stop ? ' ' + m.stop : '') : 'Destination');
    // 0.8.35: in masina (09.12.2026) finalDestinationInfo a dat 0 m cu 9 min ramase (dupa o recalculare): 0 cu mai
    // mult de un minut de mers nu e de crezut. Atunci distanta manevrei pana la destinatie, apoi (cand manevra e chiar
    // destinatia) distanta ei; altfel nimic, nu "0 m"
    const sure = (x) => typeof x === 'number' && x >= 0 && !(x < 50 && d.travelS > 60);
    const own = m.kind === 'destination' && m.dist ? Number(String(m.dist).replace(',', '.')) * ({ km: 1000, m: 1 }[m.unit] || NaN) : null;
    const distM = [d.distM, m.dtd, own].filter(sure)[0];
    return {
        arrow: arrowOf(m),
        dist: dist,
        road: width && roadW ? fit(road, roadW, width) : road,
        eta: d.travelS !== null ? clockRO(now + d.travelS * 1000) : '',
        left: fmtLeft(d.travelS),
        km: fmtKm(distM),
        lanes: lanesOf(m.lanes),
        // virajul de dupa, cand vine aproape (nav.js thenOf); gap: metrii dintre ele, doar cand se stiu exact
        then: m.then ? { arrow: arrowOf(m.then), gap: m.then.gap != null ? fmtKm(m.then.gap) : '' } : null,
    };
}

module.exports = { MODE, LANE_DIRS, LANES_MAX, laneWindow, lanesOf, arrowOf, clockRO, dateRO, bucharestOffset, destinationOf, fmtLeft, fmtKm, ascii, fit, cardView };
