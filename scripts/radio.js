#!/usr/bin/env node
'use strict';
/**
 * radio.js - imaginile predefinite ale posturilor de radio pentru Cluster harta (av_cluster, 0.8.25).
 *
 *   node scripts/radio.js           # dupa orice schimbare in data/radio/; scrie apps/av_cluster/radio_img.js (SE COMITE)
 *   node scripts/radio.js --check   # doar verifica (testul il foloseste): radio_img.js corespunde cu data/radio/
 *
 * In data/radio/ pui imagini JPEG sau PNG, numite dupa post: "GUERILLA.jpg", "KISS FM.png" (numele de pe iDrive trebuie
 * sa-l contina; fara diacritice/spatii/litere mari conteaza), sau dupa frecventa: "94.8.jpg" (doar in orasul acela).
 * Lata (latime/inaltime > 1.3, o poza) -> ca la muzica, 256x144; altfel -> logo patrat, 144x144 (taiate pe mijloc).
 * 0.8.27: si coperta si logo pentru acelasi post: "GUERILLA.jpg" (coperta) + "GUERILLA logo.png" (logo-ul) -> logo-ul pe
 * card, coperta estompata in dreapta.
 * Build-ul din Store ia doar fisierele .js, de aceea pixelii ajung in radio_img.js (RGBA, zlib, base64).
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const J = require('../apps/av_cluster/jpeg');
const R = require('../apps/av_cluster/radio_find');

const ROOT = path.join(__dirname, '..');
const DIR = process.env.RADIO_DIR || path.join(ROOT, 'data', 'radio');                     // (testul: alt folder)
const OUT = process.env.RADIO_OUT || path.join(ROOT, 'apps', 'av_cluster', 'radio_img.js');

function fail(msg) { console.error('radio: ' + msg); process.exit(1); }

// "GUERILLA logo.png" / "GUERILLA_logo.png" / "GUERILLA-logo.png" -> logo-ul postului GUERILLA (0.8.27)
const LOGO_RE = /[\s_.-]+logo$/i;

function pack(img, w, h) {
    return { w: w, h: h, d: zlib.deflateSync(Buffer.from(J.scaleCrop(img, w, h)), { level: 9 }).toString('base64') };
}

function build() {
    let names = [];
    try { names = fs.readdirSync(DIR).filter((n) => /\.(jpe?g|png)$/i.test(n)).sort(); } catch (e) { /* fara folder: lista goala */ }
    const byId = {}, order = [];
    names.forEach((n) => {
        let base = n.replace(/\.[^.]+$/, '');
        const isLogo = LOGO_RE.test(base);
        if (isLogo) base = base.replace(LOGO_RE, '');
        const k = R.keyOf(base);
        if (!k) fail(n + ': numele fisierului nu are litere sau cifre');
        const id = k.name || 'f' + k.freq;
        const it = byId[id] || (byId[id] = { name: k.name, freq: k.freq, files: [] });
        if (!it.files.length) order.push(id);
        const slot = isLogo ? 'logo' : 'cover';
        if (it[slot]) fail(n + ': al doilea ' + (isLogo ? 'logo' : 'fisier (coperta)') + ' pentru acelasi post (' + it[slot + 'File'] + ')');
        let img;
        try { img = J.decode(fs.readFileSync(path.join(DIR, n))); } catch (e) { fail(n + ': ' + e.message); }
        // coperta lata -> 256x144 (ca la muzica); patrata -> 144x144; logo-ul -> mereu 144x144
        const wide = !isLogo && img.width / img.height > 1.3;
        it[slot] = wide ? pack(img, 256, 144) : pack(img, 144, 144);
        it[slot + 'File'] = n;
        it.files.push(n);
    });
    const lit = (o) => o ? '{ w: ' + o.w + ', h: ' + o.h + ',\n        d: ' + JSON.stringify(o.d) + ' }' : 'null';
    const lines = order.map((id) => { const it = byId[id];
        return '    { file: ' + JSON.stringify(it.files.join(' + ')) + ', ' + (it.name ? 'name: ' + JSON.stringify(it.name) : 'freq: ' + JSON.stringify(it.freq)) +
            ',\n      cover: ' + lit(it.cover) + ',\n      logo: ' + lit(it.logo) + ' },'; });
    return "'use strict';\n// GENERAT de scripts/radio.js din data/radio/ - nu edita de mana. Imaginile predefinite ale posturilor de radio:\n" +
        '// cover = coperta (lata 256x144 sau patrata 144x144), logo = logo-ul (144x144); oricare poate lipsi.\n' +
        'module.exports = [\n' + lines.join('\n') + (lines.length ? '\n' : '') + '];\n';
}

const text = build();
if (process.argv.indexOf('--check') >= 0) {
    let cur = '';
    try { cur = fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n'); } catch (e) { /* lipseste */ }
    if (cur !== text) fail('apps/av_cluster/radio_img.js nu corespunde cu data/radio/: ruleaza node scripts/radio.js');
    console.log('radio: OK (' + (text.match(/file: /g) || []).length + ' posturi)');
} else {
    fs.writeFileSync(OUT, text);
    console.log('radio: ' + (text.match(/file: /g) || []).length + ' posturi in apps/av_cluster/radio_img.js');
}
