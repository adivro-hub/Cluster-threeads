#!/usr/bin/env node
'use strict';
/**
 * check-node8.js - cauta in codul care ruleaza pe unitate (apps/*) sintaxa si API-urile pe care Node.js 8
 * nu le are. Nu e un parser complet: prinde greselile obisnuite. Iese cu cod 1 daca gaseste ceva.
 *
 *   node scripts/check-node8.js [folder ...]     (implicit toate folderele din apps/)
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const APPS = path.join(ROOT, 'apps');
const DIRS = process.argv.length > 2 ? process.argv.slice(2).map((d) => path.resolve(d))
    : fs.readdirSync(APPS).map((d) => path.join(APPS, d)).filter((d) => fs.statSync(d).isDirectory());
const RULES = [
    [/\?\./, 'optional chaining (?.) - ES2020'],
    [/\?\?/, 'nullish coalescing (??) - ES2020'],
    [/catch\s*\{/, 'catch fara parametru - ES2019'],
    [/\.flat\(|\.flatMap\(/, 'Array.prototype.flat/flatMap - Node 11'],
    [/Object\.fromEntries/, 'Object.fromEntries - Node 12'],
    [/\.matchAll\(/, 'String.prototype.matchAll - Node 12'],
    [/\.replaceAll\(/, 'String.prototype.replaceAll - Node 15'],
    [/\.at\(-?\d/, 'Array.prototype.at - Node 16.6'],
    [/\.trimStart\(|\.trimEnd\(/, 'trimStart/trimEnd - Node 10'],
    [/\bglobalThis\b/, 'globalThis - Node 12'],
    [/\b\d+n\b/, 'BigInt - Node 10.4'],
    [/(^|[^.])\b\d{1,3}(_\d{3})+\b/, 'separatori numerici (1_000) - Node 12.5'],
    [/#[a-zA-Z_]\w*\s*[=;(]/, 'campuri private de clasa (#x) - Node 12'],
    [/\{\s*\.\.\.|,\s*\.\.\.\w+\s*\}/, 'object spread/rest - evita (Node 8.3+ partial)'],
    [/recursive:\s*true/, 'fs.mkdirSync/rmSync recursive - Node 10.12 / 14.14'],
    [/\bfs\.promises\b|require\(['"]fs\/promises['"]\)/, 'fs.promises - Node 10'],
    [/\bfor\s+await\b/, 'for await - Node 10'],
    [/\.finally\(/, 'Promise.prototype.finally - Node 10'],
    [/\bIntl\b/, 'Intl - ICU-ul de pe unitate poate fi redus; nu te baza pe el'],
];

let bad = 0;
DIRS.forEach((DIR) => fs.readdirSync(DIR).filter((f) => f.endsWith('.js')).forEach((f) => {
    const src = fs.readFileSync(path.join(DIR, f), 'utf8');
    // sintaxa completa (o acolada lipsa = aplicatia cade la pornire): parsata ca modul, fara sa ruleze
    try { new vm.Script('(function (exports, require, module, __filename, __dirname) {' + src.replace(/^#!.*/, '') + '\n})', { filename: f }); }
    catch (e) { bad++; console.log(path.relative(ROOT, path.join(DIR, f)) + '  eroare de sintaxa: ' + e.message); }
    const lines = src.split('\n');
    lines.forEach((line, i) => {
        if (/^\s*(\*|\/\*|\/\/)/.test(line)) return;     // comentariu (bloc sau rand intreg)
        // intai sirurile (un "//" intr-un sir, ca in base64-ul imaginilor, nu e comentariu), apoi comentariul de la final
        const code = line.replace(/'(?:[^'\\]|\\.)*'/g, "''").replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, '');
        RULES.forEach((r) => {
            if (r[0].test(code)) { bad++; console.log(path.relative(ROOT, path.join(DIR, f)) + ':' + (i + 1) + '  ' + r[1] + '\n    ' + line.trim()); }
        });
    });
}));
if (bad) { console.log('\n' + bad + ' probleme pentru Node 8'); process.exit(1); }
console.log('check-node8: OK (' + DIRS.map((d) => path.relative(ROOT, d)).join(', ') + ')');
