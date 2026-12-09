'use strict';
/**
 * Ce ruleaza acum (0.8.18): cardul cu coperta, titlul, timpul si progresul (Figma 82:376), plus volumul.
 *
 * Din masina (av_semnale 0.6-0.7.2, 09.12.2026):
 *   de.bmw.infotainment.hmi.hmimediastate.HmiMediaState, instanta HMI_CID (ecranul central):
 *     mainMenuMetadata { firstLineText, secondLineText, thirdLineText }: muzica "Artist - Piesa" / "Piesa" + artistul,
 *       radio "90.8 MHz" + "MAGIC FM BUCUREST"; fara sursa "Media/Radio" + "Niciun dispozitiv"
 *     playerMetadata { uiType: TWO_LINES (muzica) / THREE_ROWS_TEXT (radio) / UNDEFINED (nimic), ... }
 *     trackProgress { elapsed, total (secunde), hasProgress }
 *     coverArt: vine gol; coperta e fisierul /var/cache/mediaramdisk/covers/cover_<sursa>_<n>.jpg (doar ultima)
 *   org.genivi.am.commandinterface.CommandControl instanta 1, evenimentul volumeChanged { sinkID, volume }
 */
const COVERS = '/var/cache/mediaramdisk/covers';
const T = require('./turn');

const str = (o, k) => (o && typeof o === 'object' && o[k] !== undefined && o[k] !== null ? String(o[k]) : '');

/**
 * Ce arata cardul, din mainMenuMetadata si playerMetadata: { show, title, radio }.
 * show = false cand nu ruleaza nimic (uiType UNDEFINED, "Niciun dispozitiv", fara text).
 */
function metaOf(menu, player) {
    const first = T.ascii(str(menu, 'firstLineText')), second = T.ascii(str(menu, 'secondLineText'));
    const ui = str(player, 'uiType');
    const radio = ui === 'THREE_ROWS_TEXT' || /\b\d+([.,]\d+)?\s*(MHz|kHz)\b/i.test(first);
    // 0.8.25: la radio numele postului e primul rand care nu e doar frecventa (Guerilla: "94.8 MHz" pe al doilea, numele
    // pe al treilea); fara nume, frecventa
    const third = T.ascii(str(menu, 'thirdLineText')), FQ = /^\D{0,20}\d+([.,]\d+)?\s*(MHz|kHz)\s*$/i;
    const station = [second, third].filter((x) => x && !FQ.test(x))[0];
    const title = radio ? (station || second || first) : first;
    const none = !title || ui === 'UNDEFINED' || /niciun dispozitiv|no device/i.test(second);
    // 0.8.21: frecventa ("90.8" + "MHz"), pentru cardul radio fara logo
    const fm = radio ? /(\d+(?:[.,]\d+)?)\s*(MHz|kHz)/i.exec(first) : null;
    // 0.8.30: piesa si artistul separat (Figma 112:2): "Artist - Piesa" + artistul pe al doilea rand, piesa + artistul,
    // sau doar "Artist - Piesa" (desparte la primul " - "); altfel doar titlul (emisiuni: "S18 E11 | ...")
    let song = title, artist = '';
    if (!radio && !none) {
        const dash = first.indexOf(' - ');
        if (second && first.indexOf(second + ' - ') === 0) { artist = second; song = first.slice(second.length + 3); }
        else if (second && second !== first) { artist = second; song = first; }
        else if (dash > 0) { artist = first.slice(0, dash); song = first.slice(dash + 3); }
    }
    return { song: none ? '' : song.trim(), artist: artist.trim(), show: !none, title: none ? '' : title, radio: radio, freq: fm ? fm[1].replace(',', '.') : '', unit: fm ? (fm[2].toLowerCase() === 'khz' ? 'kHz' : 'MHz') : '' };
}

/** trackProgress -> { elapsed, total } in secunde (null daca nu are progres). */
function progressOf(v) {
    if (!v || typeof v !== 'object' || v.hasProgress === false) return null;
    const e = Number(v.elapsed), t = Number(v.total);
    if (!isFinite(e) || !isFinite(t) || t <= 0) return null;
    return { elapsed: Math.max(0, Math.min(e, t)), total: t };
}

/** 125 -> "2:05", 3725 -> "1:02:05". */
function fmtTime(s) {
    s = Math.max(0, Math.floor(Number(s) || 0));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
    const pad = (n) => (n < 10 ? '0' : '') + n;
    return h ? h + ':' + pad(m) + ':' + pad(x) : m + ':' + pad(x);
}

/**
 * Titlul pe cel mult doua randuri de latime maxW (width(str) = latimea in pixeli): rupt intre cuvinte; ce nu
 * incape pe al doilea rand se termina cu "...". Un cuvant prea lung pentru un rand e taiat si el.
 */
function wrap2(s, maxW, width) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    if (!s) return ['', ''];
    if (width(s) <= maxW) return [s, ''];
    const words = s.split(' ');
    let line = '';
    let i = 0;
    for (; i < words.length; i++) {
        const t = line ? line + ' ' + words[i] : words[i];
        if (width(t) > maxW) break;
        line = t;
    }
    if (!line) return [T.fit(words[0], maxW, width), T.fit(words.slice(1).join(' '), maxW, width)];
    return [line, T.fit(words.slice(i).join(' '), maxW, width)];
}

/** Volumul din volumeChanged: numarul (doar sinkID 1, difuzoarele din fata) sau null. */
function volumeOf(v) {
    if (!v || typeof v !== 'object') return null;
    if (v.sinkID !== undefined && Number(v.sinkID) !== 1) return null;
    const n = Number(v.volume);
    return isFinite(n) ? Math.round(n) : null;
}

/** Cel mai nou jpg (any: orice fisier) din dosarul copertilor: { path, mtime, size } sau null. fsMod = require('fs') (sau unul fals). */
/**
 * 0.8.25: fisierele din /var/cache/mediaramdisk (pana la 2 niveluri, fara covers/) mai noi decat since: cautam unde pune
 * iDrive imaginea postului de radio (pe CID se vede, in covers/ nu vine). [{ path, mtime, size }], cele mai noi primele.
 */
function newFiles(fsMod, root, since, depth) {
    const out = [];
    (function walk(dir, d) {
        let names;
        try { names = fsMod.readdirSync(dir); } catch (e) { return; }
        names.forEach((n) => {
            const p = dir + '/' + n;
            if (p === COVERS) return;
            try {
                const st = fsMod.statSync(p), t = st.mtime instanceof Date ? st.mtime.getTime() : Number(st.mtimeMs || st.mtime);
                if (st.isDirectory()) { if (d > 0) walk(p, d - 1); } else if (t >= since) out.push({ path: p, mtime: t, size: st.size });
            } catch (e) { /* sters intre timp */ }
        });
    })(root, depth == null ? 2 : depth);
    return out.sort((a, b) => b.mtime - a.mtime);
}

function newestCover(fsMod, dir, any) {
    dir = dir || COVERS;
    let names;
    try { names = fsMod.readdirSync(dir); } catch (e) { return null; }
    let best = null;
    names.forEach((n) => {
        if (!any && !/\.(jpe?g|png)$/i.test(n)) return;
        try {
            const st = fsMod.statSync(dir + '/' + n);
            const t = st.mtime instanceof Date ? st.mtime.getTime() : Number(st.mtimeMs || st.mtime);
            if (!best || t > best.mtime) best = { path: dir + '/' + n, mtime: t, size: st.size };
        } catch (e) { /* sters intre timp */ }
    });
    return best;
}

/**
 * Coperta pentru card: w x h, colturile rotunjite (raza r) transparente. img = jpeg.decode(...).
 */
function coverPixels(img, w, h, r, scaleCrop, bg) {
    let px;
    const a = img.width / img.height, t = w / h;
    if (!bg || Math.abs(a / t - 1) < 0.15) px = scaleCrop(img, w, h);
    else {
        // 0.8.21: alte proportii (logo-ul unui post, de obicei patrat): incadrat intreg, centrat, pe culoarea bg
        const fw = a > t ? w : Math.max(1, Math.round(h * a)), fh = a > t ? Math.max(1, Math.round(w / a)) : h;
        const inner = scaleCrop(img, fw, fh), ox = Math.floor((w - fw) / 2), oy = Math.floor((h - fh) / 2);
        px = Buffer.alloc(w * h * 4);
        for (let i = 0; i < w * h; i++) { px[i * 4] = bg[0]; px[i * 4 + 1] = bg[1]; px[i * 4 + 2] = bg[2]; px[i * 4 + 3] = 255; }
        for (let y = 0; y < fh; y++) inner.copy(px, ((oy + y) * w + ox) * 4, y * fw * 4, (y + 1) * fw * 4);
    }
    roundCorners(px, w, h, r);
    return px;
}

function roundCorners(px, w, h, r) {
    if (!r) return px;
    for (let y = 0; y < r; y++) {
        for (let x = 0; x < r; x++) {
            const dx = r - x - 0.5, dy = r - y - 0.5, d = Math.sqrt(dx * dx + dy * dy);
            const a = Math.max(0, Math.min(1, r - d + 0.5));
            if (a >= 1) continue;
            [[x, y], [w - 1 - x, y], [x, h - 1 - y], [w - 1 - x, h - 1 - y]].forEach((p) => {
                const o = (p[1] * w + p[0]) * 4 + 3;
                px[o] = Math.round(px[o] * a);
            });
        }
    }
    return px;
}

/**
 * Fundalul din dreapta: coperta foarte estompata pe panoul negru, de la dungile M spre viteza, unde devine negru
 * (transparenta: dedesubt e panoul negru). Imagine mica (iw x ih) intinsa pe B.w x B.h la B.x, B.y.
 * B = { x, y, w, h, iw, ih, fadeFrom (x de unde incepe sa se stinga; implicit dupa dungi), fadeTo (x de unde ramane doar
 * floor), floor (0 = negru), bottom (de unde se stinge in jos), dim, alpha, grid ([w, h] la care se reduce coperta;
 * implicit [6, 5] = foarte estompat), soft (de cate ori se netezeste 3x3 la rezolutia redusa) }.
 * edgeX(y) = marginea dreapta a dungilor la inaltimea y (layout.slantX).
 */
function blurBg(img, B, edgeX, scaleCrop) {
    // estompare: coperta redusa la cativa pixeli, apoi marita lin (biliniar) pe imaginea fundalului
    const g = B.grid || [6, 5], sw = g[0], sh = g[1], small = scaleCrop(img, sw, sh);
    // 0.8.24: netezire 3x3 la rezolutia redusa (fara treptele maririi biliniare)
    for (let n = 0; n < (B.soft || 0); n++) {
        const src = Buffer.from(small);
        for (let y = 0; y < sh; y++) {
            for (let x = 0; x < sw; x++) {
                for (let k = 0; k < 3; k++) {
                    let s = 0, c = 0;
                    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                        const yy = y + dy, xx = x + dx;
                        if (yy < 0 || yy >= sh || xx < 0 || xx >= sw) continue;
                        const wgt = (dx ? 1 : 2) * (dy ? 1 : 2); s += src[(yy * sw + xx) * 4 + k] * wgt; c += wgt;
                    }
                    small[(y * sw + x) * 4 + k] = Math.round(s / c);
                }
            }
        }
    }
    const out = Buffer.alloc(B.iw * B.ih * 4);
    const fx = B.w / B.iw, fy = B.h / B.ih;
    const smooth = (a, b, t) => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
    for (let j = 0; j < B.ih; j++) {
        const Y = B.y + (j + 0.5) * fy;
        const edge = edgeX(Y);
        const sy = Math.max(0, Math.min(sh - 1, (j + 0.5) / B.ih * sh - 0.5));
        const y0 = Math.floor(sy), y1 = Math.min(y0 + 1, sh - 1), ay = sy - y0;
        const down = 1 - smooth(B.bottom, B.y + B.h, Y);
        for (let i = 0; i < B.iw; i++) {
            const X = B.x + (i + 0.5) * fx;
            const sx = Math.max(0, Math.min(sw - 1, (i + 0.5) / B.iw * sw - 0.5));
            const x0 = Math.floor(sx), x1 = Math.min(x0 + 1, sw - 1), ax = sx - x0;
            const o = (j * B.iw + i) * 4;
            for (let k = 0; k < 3; k++) {
                const p = (yy, xx) => small[(yy * sw + xx) * 4 + k];
                const v = (p(y0, x0) * (1 - ax) + p(y0, x1) * ax) * (1 - ay) + (p(y1, x0) * (1 - ax) + p(y1, x1) * ax) * ay;
                out[o + k] = Math.round(v * B.dim);
            }
            // intra lin dupa dungi (fara margine dura peste rosu), se stinge spre viteza si in jos
            // 0.8.22: fadeFrom (absolut) si floor = cat ramane dupa fadeTo (coperta se vede si in spatele vitezei)
            const f0 = B.fadeFrom != null ? B.fadeFrom : edge + 10, fl = B.floor || 0;
            const a = smooth(edge - 4, edge + 26, X) * (1 - (1 - fl) * smooth(f0, B.fadeTo, X)) * down;
            out[o + 3] = Math.round(255 * B.alpha * a);
        }
    }
    return out;
}

/**
 * 0.8.21: o imagine mica (w x h) cu un gradient liniar, pentru fundalul radioului fara logo (Figma 94:2).
 * G = { w, h, kx, ky, stops: [[pozitie 0..1, [r, g, b]], ...], win: [x0, y0, x1, y1] }; pozitia = min(1, kx * x + ky * y),
 * x si y in 0..1 pe dreptunghiul gradientului din Figma; win = ce parte din el acopera imaginea (implicit tot).
 */
function gradientImg(G) {
    const data = Buffer.alloc(G.w * G.h * 4), st = G.stops, W = G.win || [0, 0, 1, 1];
    for (let j = 0; j < G.h; j++) {
        for (let i = 0; i < G.w; i++) {
            const x = W[0] + (W[2] - W[0]) * (i + 0.5) / G.w, y = W[1] + (W[3] - W[1]) * (j + 0.5) / G.h;
            const u = Math.max(0, Math.min(1, G.kx * x + G.ky * y));
            let k = 0;
            while (k < st.length - 2 && u > st[k + 1][0]) k++;
            const a = st[k], b = st[k + 1], t = Math.max(0, Math.min(1, (u - a[0]) / (b[0] - a[0] || 1))), o = (j * G.w + i) * 4;
            for (let c = 0; c < 3; c++) data[o + c] = Math.round(a[1][c] + (b[1][c] - a[1][c]) * t);
            data[o + 3] = 255;
        }
    }
    return { width: G.w, height: G.h, data: data };
}

module.exports = { newFiles, gradientImg, COVERS, metaOf, progressOf, fmtTime, wrap2, volumeOf, newestCover, coverPixels, roundCorners, blurBg };
