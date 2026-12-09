'use strict';
/**
 * 0.8.25: imaginile predefinite pentru posturile de radio (data/radio/, puse in radio_img.js de scripts/radio.js).
 * Postul se recunoaste intai dupa nume (numele de pe iDrive contine numele fisierului: "GUERILLA" -> "RADIO GUERILLA";
 * fara diacritice, spatii, semne, litere mari/mici), apoi dupa frecventa (fisierul "94.8"; doar in orasul acela).
 */
const T = require('./turn');

const norm = (s) => T.ascii(String(s || '')).toUpperCase().replace(/[^A-Z0-9]/g, '');
const normFreq = (s) => { const m = /(\d+)(?:[.,](\d+))?/.exec(String(s || '')); return m ? String(Number(m[1] + '.' + (m[2] || '0'))) : ''; };

/** Numele fisierului (fara extensie) -> { name } sau { freq }. */
function keyOf(base) {
    if (/^\d+([.,]\d+)?$/.test(base.trim())) return { freq: normFreq(base) };
    const n = norm(base);
    return n ? { name: n } : null;
}

/**
 * Cat de bine se potriveste numele fisierului (normalizat) cu titlul: lungimea potrivirii, 0 = deloc. Numele de sub 4
 * caractere ("ZU") doar ca un cuvant intreg (nu in "BUZAU"); "...FM" se potriveste si fara FM ("DIGI24FM" -> "DIGI 24",
 * "ROMANTICFM" -> "ROMANTIC"), daca raman macar 4 caractere.
 */
function score(name, title) {
    const t = norm(title), words = ' ' + T.ascii(String(title || '')).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim() + ' ';
    const has = (k) => (k.length >= 4 ? t.indexOf(k) >= 0 : words.indexOf(' ' + k + ' ') >= 0);
    if (has(name)) return name.length + 1;
    const bare = name.replace(/FM$/, '');
    return bare !== name && bare.length >= 4 && has(bare) ? bare.length : 0;
}

/** list = [{ name | freq, ... }]; titlul postului (de pe iDrive) si frecventa ("94.8"). Cea mai lunga potrivire castiga. */
function find(list, title, freq) {
    let best = null, bs = 0;
    (list || []).forEach((e) => { const sc = e.name ? score(e.name, title) : 0; if (sc > bs) { bs = sc; best = e; } });
    if (best) return best;
    const f = normFreq(freq);
    return (f && (list || []).filter((e) => e.freq === f)[0]) || null;
}

module.exports = { find, keyOf, norm, normFreq, score };
