'use strict';
/**
 * layout.js - unde sta fiecare lucru pe tinta `panel` a lui cluster-render (1920x720, tot clusterul, peste
 * ceasurile BMW, sub martorii de avarie). Doar numere si calcule, fara I/O: le folosesc theme.js (pe unitate),
 * preview.js (PNG pe PC) si testele.
 *
 * Masuratori preluate (MIT) din bimmer-lab/apps shared/visible.js, facute pe un X3 G01 cu acelasi cluster
 * de 12.3" (fotografii 05.11.2026): HOOD = cozorocul ascunde colturile de sus; BELT = martorul de centura,
 * desenat de BMW peste tema, in banda de jos. De verificat pe X5 (pasii de test din README).
 *
 * Node 8: fara ?. / ?? / spread de obiecte.
 */

const PANEL = { w: 1920, h: 720 };
/** Harta lui Maps on cluster (tinta `map`, 1088x480): sursa pe care o decupam (src_*). */
const MAP_SRC = { w: 1088, h: 480 };
/** De aici in jos e banda BMW (ceas, autonomie, temperatura, litera treptei): o lasam TRANSPARENTA. */
const STRIP_Y = 652;
/** Martorul de centura (G01): BMW il deseneaza peste noi, in banda. [x0, y0, x1, y1] */
const BELT = [587, 663, 626, 700];
/** Primul y vizibil pe verticala x (cozorocul ascunde ce e deasupra). */
const HOOD = [
    [0, 273], [100, 138], [200, 85], [300, 57], [400, 36], [500, 21], [600, 18], [700, 12], [800, 3], [900, 2],
    [1000, 1], [1100, 2], [1200, 5], [1300, 10], [1400, 19], [1500, 37], [1600, 67], [1700, 84], [1800, 128],
    [1900, 196], [1920, 240],
];
/** Camera de atentie a soferului (X5 G05, pozele cu tema oprita din 07.12.2026): carcasa sus la mijloc ascunde
 *  ce e sub ea. Pornim de la bimmer-lab shared/visible.js (MIT, [760, 0, 1160, 110]), largit dupa poze. BMW isi pune
 *  propriul card de navigatie imediat sub ea (y ~130). [x0, y0, x1, y1] */
const CAMERA = [740, 0, 1180, 112];
/** Cea mai mica parte de harta pe care o deseneaza producatorul (PROTOCOL.md "Hosting from layers"). */
const MIN_HOST = { w: 64, h: 32 };

function hoodY(x) {
    if (x <= HOOD[0][0]) return HOOD[0][1];
    for (let i = 1; i < HOOD.length; i++) {
        const a = HOOD[i - 1], b = HOOD[i];
        if (x <= b[0]) return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
    }
    return HOOD[HOOD.length - 1][1];
}

const even = (v) => 2 * Math.round(v / 2);

/**
 * Partea din harta (src_x, src_y, src_w, src_h) cu acelasi raport ca dreptunghiul (w x h), cat mai mare,
 * asezata pe verticala la `biasY` (0 = sus, 0.5 = centru, 1 = jos) si pe orizontala la `biasX` (implicit 0.5).
 * Numere pare.
 */
function srcCrop(w, h, biasY, biasX) {
    const by = biasY == null ? 0.5 : biasY, bx = biasX == null ? 0.5 : biasX;
    const want = w / h, have = MAP_SRC.w / MAP_SRC.h;
    let sw = MAP_SRC.w, sh = MAP_SRC.h;
    if (want > have) sh = Math.min(MAP_SRC.h, even(MAP_SRC.w / want));
    else sw = Math.min(MAP_SRC.w, even(MAP_SRC.h * want));
    return { src_x: even((MAP_SRC.w - sw) * bx), src_y: even((MAP_SRC.h - sh) * by), src_w: sw, src_h: sh };
}

/*
 * Variantele (aceleasi ca in Figma). Fiecare: map = fereastra hartii (r = raza colturilor, `vig` = cat de lata e
 * vigneta pe margini, in px), gauges = cele doua indicatoare. kind 'ring' = dial mic cu arc (A), 'chip' = eticheta
 * cu bara (B). num = unde sta numarul, label = textul mic de sub el.
 */
/*
 * Masurate din pozele cu tema oprita (X5, 07.12.2026). Computerul de bord BMW (muzica, Nm/kW, km totali / trip)
 * il deseneaza masina in mijlocul turometrului, la ~x 1150-1460, y 200-500, NU jos in dreapta (acolo, in 0.1.0,
 * fereastra arata turometrul). Cardul de viraj sta sub camera, ca al BMW, putin spre stanga, langa fereastra.
 */
const BMW_TRIP = { x: 1150, y: 190, w: 320, h: 320, r: 22 };
const TURN_RECT = { x: 620, y: 120, w: 520, h: 150 };

const VARIANTS = {
    a: {
        name: 'A - harta mare, dialuri mici',
        map: { x: 280, y: 76, w: 1360, h: 560, r: 28, vig: 110, biasY: 0.5 },   // y 76: sub cozoroc si in colturi
        gauges: {
            speed: { kind: 'ring', box: { x: 30, y: 200, w: 240, h: 240 }, num: { x: 50, y: 276, w: 200, h: 68 },
                label: { x: 50, y: 350, w: 200, h: 26, text: 'km/h' }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'ring', box: { x: 1650, y: 200, w: 240, h: 240 }, num: { x: 1670, y: 276, w: 200, h: 68 },
                label: { x: 1670, y: 350, w: 200, h: 26, text: 'x1000 rpm' }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    b: {
        name: 'B - harta pe toata latimea, etichete',
        map: { x: 0, y: 0, w: 1920, h: 640, r: 0, vig: 160, biasY: 0.6 },
        gauges: {
            speed: { kind: 'chip', box: { x: 40, y: 470, w: 300, h: 140 }, num: { x: 60, y: 484, w: 170, h: 84 },
                label: { x: 230, y: 534, w: 100, h: 26, text: 'km/h' }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'chip', box: { x: 1580, y: 470, w: 300, h: 140 }, num: { x: 1600, y: 484, w: 140, h: 64 },
                label: { x: 1750, y: 498, w: 110, h: 26, text: 'x1000' }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    /* B2 (a placut utilizatorului, 07.12.2026): ca B, viteza si turatia in stanga, iar in dreapta o fereastra
     * (`bmw`) prin care se vede computerul de bord BMW exact cum il deseneaza masina cand treci prin el: un `cutout`
     * prin toate layerele panelului, harta inclusiv. Autonomia ramane in banda BMW de jos (transparenta).
     * POZITIA ferestrei: BMW_TRIP (masurata din poze), reglabila din setari. */
    b2: {
        name: 'B2 - harta pe toata latimea + computerul de bord BMW',
        map: { x: 0, y: 0, w: 1920, h: 640, r: 0, vig: 160, biasY: 0.6 },
        bmw: BMW_TRIP,
        turn: TURN_RECT,
        gauges: {
            speed: { kind: 'chip', box: { x: 40, y: 470, w: 300, h: 140 }, num: { x: 60, y: 484, w: 170, h: 84 },
                label: { x: 230, y: 534, w: 100, h: 26, text: 'km/h' }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'chip', box: { x: 360, y: 470, w: 260, h: 140 }, num: { x: 376, y: 484, w: 130, h: 64 },
                label: { x: 510, y: 498, w: 100, h: 26, text: 'x1000' }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    /* B3 (07.12.2026): B2 cu modificarile utilizatorului din Figma - viteza mare si turatia (cifra + bara) intr-o
     * singura eticheta, fara "km/h". Fara combustibil: autonomia e deja in banda BMW. */
    b3: {
        name: 'B3 - viteza + turatia intr-o eticheta, computerul de bord BMW',
        map: { x: 0, y: 0, w: 1920, h: 640, r: 0, vig: 160, biasY: 0.6 },
        bmw: BMW_TRIP,
        turn: TURN_RECT,
        gauges: {
            speed: { kind: 'chip', box: { x: 40, y: 427, w: 394, h: 183 }, bar: null,
                num: { x: 68, y: 466, w: 210, h: 96, align: 0 }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'chip', bg: 0, box: { x: 287, y: 458, w: 112, h: 106 }, bar: { x: 4, y: 96, w: 104, h: 10 },
                num: { x: 290, y: 466, w: 110, h: 60, align: 0 }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    /* B4 (07.12.2026, desenata de utilizator in Figma dupa prima proba in masina): fara etichete si fara fereastra
     * BMW. Stanga: viteza (aliniata la dreapta, langa turatie), turatia cu bara si sub ele consumul "mediu / instant"
     * (computerul de bord). Dreapta: cardul de viraj fara fundal, benzile deasupra. Harta se opreste la y 568: de acolo in jos
     * e al masinii (limita de viteza, mesajele Check Control, avertizarile, banda). Nimic sub camera soferului. */
    b4: {
        name: 'B4 - viteza si consum in stanga, navigatia in dreapta, zona BMW de jos libera',
        map: { x: 0, y: 0, w: 1920, h: 568, r: 0, vig: 120, biasY: 0.6 },
        stripY: 568,
        bmw: null,
        turn: { x: 1516, y: 270, w: 288, h: 150 },
        card: 'right',
        // umbra discreta sub navigatie (ca in Figma), doar pentru lizibilitate peste harta
        shade: { x: 1300, y: 120, w: 620, h: 448, a: 0.75 },
        cons: {
            value: { x: 23, y: 397, w: 250, em: 25, align: 'right', color: [1, 1, 1, 1] },
            unit: { x: 282, y: 400, w: 120, em: 20, color: [0.63, 0.67, 0.72, 1], text: 'l/100 km' },
        },
        gauges: {
            speed: { kind: 'chip', bg: 0, box: { x: 29, y: 258, w: 216, h: 110 }, bar: null,
                num: { x: 29, y: 264, w: 210, h: 96, align: 1 }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            rpm: { kind: 'chip', bg: 0, box: { x: 273, y: 256, w: 112, h: 106 }, bar: { x: 4, y: 96, w: 104, h: 10 },
                num: { x: 276, y: 264, w: 104, h: 60, align: 0.5 }, max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
    /* B5 (07.12.2026, dupa a doua proba in masina): in B4 drumul (mijlocul hartii) cadea sub camera soferului si se
     * vedea ingust. Harta pe ~2/3 din stanga, pe TOT ecranul (fara zona BMW de jos, cerut de utilizator), taiata in
     * dreapta de o margine inclinata la 25 de grade (ca "/") cu dungile M. Fluxul e decupat spre dreapta (biasX 1),
     * ca masina (mijlocul fluxului) sa ajunga la x ~620, la stanga camerei. Cardul de viraj sus in stanga hartii,
     * benzile sub el. In dreapta, pe negru: viteza, turatia cu bara, treapta si modul de condus, autonomia. Fara
     * vigneta si contur pe marginile panelului (stanga, jos). */
    b5: {
        name: 'B5 - harta pe 2/3 in stanga cu navigatia, margine inclinata M, viteza si turatia in dreapta',
        map: { x: 0, y: 0, w: 1440, h: 720, r: 0, vig: 110, biasY: 0.5, biasX: 1 },
        stripY: 720,
        slant: { x: 1440, deg: 25, band: 11 },
        bmw: null,
        turn: { x: 58, y: 304, w: 460, h: 112 },           // centrat sus-jos; sageata la ~100 px de margine, ca viteza de dreapta
        card: 'left',
        shade: { x: 0, y: 100, w: 820, h: 560, a: 0.7 },
        // fara treapta si fara mod: BMW deseneaza P / D (si modul) jos, peste tema
        // autonomia ramasa (cerut in locul consumului mediu): banda BMW de jos, unde o arata masina, e acoperita
        // randul de jos din dreapta, ca cel cu ora sosirii din stanga: pompa + autonomia, turatia, consumul mediu;
        // aliniat la dreapta la `right` (aceeasi margine ca viteza)
        info: { right: 1815, y: 657, em: 40, color: [1, 1, 1, 1] },
        gauges: {
            speed: { kind: 'chip', bg: 0, box: { x: 1440, y: 280, w: 380, h: 160 }, bar: null,
                num: { x: 1440, y: 280, w: 380, h: 160, align: 0.5 }, max: 260, red: null, color: [0.31, 0.64, 1, 1] },
            // turatia: cifra si linia alba de pe marginea hartii (slant = grosimea ei, px), plina de jos in sus
            rpm: { kind: 'chip', bg: 0, box: { x: 1470, y: 400, w: 8, h: 8 }, bar: null, slant: 10, num: null,
                max: 5000, red: 4400, color: [0.95, 0.96, 0.97, 1] },
        },
    },
};

/* B6 (08.12.2026, macheta aprobata): B5 cu viteza coborata, aliniata la dreapta pe marginea randului de jos (x 1810),
 * cifrele la 40 px deasupra lui (y ~498-628): nu mai sta pe locul patratului negru (y 270-445). Deasupra vitezei,
 * pe un rand: temperatura exterioara (doar cifra si gradul) si linia temperaturii uleiului (12 px, plina din stanga
 * intre `min` si `max` grade: albastra sub `cold`, alba, rosie de la `hot`). */
VARIANTS.b6 = Object.assign({}, VARIANTS.b5, {
    name: 'B6 - ca B5, viteza jos in dreapta, deasupra temperatura exterioara si a uleiului',
    gauges: {
        speed: Object.assign({}, VARIANTS.b5.gauges.speed, { box: { x: 1443, y: 481, w: 380, h: 160 },
            num: { x: 1443, y: 481, w: 380, h: 160, align: 1 } }),
        rpm: VARIANTS.b5.gauges.rpm,
    },
    temps: { cy: 455, ext: { x: 1536, w: 90, em: 40, color: [1, 1, 1, 1] },
        oil: { x: 1630, w: 180, h: 12, min: 40, max: 150, cold: 70, hot: 130 } },
});

/* B7 (08.12.2026, macheta aprobata): B4 cu harta in stanga (x 0-1288, fluxul pe inaltime, masina la x ~644, in stanga
 * camerei), pe tot ecranul ca B5 (fara zona BMW de jos), conturul hartii negru, fara vigneta pe marginea panelului.
 * Pe harta: cardul de viraj, benzile si randul cu ora sosirii din B5. In dreapta, pe negru: viteza, turatia cu bara
 * si consumul din B4, mutate cu 1397 px. */
/* B8 (08.12.2026, macheta aprobata): fixul patratului negru. Testele din masina (0.5.2-0.5.3): clusterul deseneaza
 * patratul (x ~1420-1630, y 270-445) cand panelul acopera banda BMW de jos in zona x 960-1440; cu zona libera, nu.
 * B8 = B6 cu zona `free` lasata libera (gaura in fundal + cutout peste harta: se vede banda BMW, COMFORT / P),
 * marginea M mutata spre stanga (0.6.0: x 1225 la y 0, 25 grade; 0.6.1: x 1145, 18 grade) ca la y 568 sa cada exact la x 960 (zona sta in negrul din
 * dreapta, nu pare decupata), viteza aliniata la dreapta si centrata sus-jos, temperaturile deasupra ei. */
VARIANTS.b8 = Object.assign({}, VARIANTS.b6, {
    name: 'B8 - ca B6, viteza centrata, banda BMW libera la COMFORT / P (fara patrat)',
    // 0.6.1 (dupa proba din masina): marginea mai dreapta (18 grade); cardul de viraj mai spre stanga.
    // 0.6.3: in masina (0.6.2) e de ajuns sa ramana libera doar linia COMFORT / P (x 1080-1440, y 660-720), ca la
    // aplicatia amicului: fara patrat. Marginea M ajunge la x 1080 pe y 660 (mai multa harta), harta cat sa
    // ajunga la margine, masina (ruta) la mijlocul hartii vizibile (x ~570)
    // 0.6.4: in masina (0.6.3) merge si zona mai mica, x 1200-1440, y 672-720 (modul si P, fara dreptunghiul gri);
    // marginea M ajunge la x 1200 pe y 672, harta 1420 lata, ruta la x ~635
    // 0.6.5: marginea cu 40 px mai spre stanga (cerut dupa poza din masina): x 1160 la y 672
    slant: Object.assign({}, VARIANTS.b6.slant, { x: 1378, deg: 18 }),
    map: Object.assign({}, VARIANTS.b6.map, { w: 1420, biasX: 0.85 }),
    turn: Object.assign({}, VARIANTS.b6.turn, { x: 28, y: 270 }),
    // 0.7.0 (macheta din Figma, nodul 30:2): randul cu ora sosirii aliniat cu sageata (x 78)
    trip: { x: 78 },
    // 0.8.15: umbra centrata pe cardul de viraj (continutul x ~78-470, y ~285-465), doar cand e cardul (cu Waze nu e:
    // umbra ramanea pe harta fara nimic peste ea); era x 0-820, y 100-660, cu centrul la dreapta cardului
    shade: { x: 0, y: 145, w: 660, h: 460, a: 0.7, withCard: true },
    // 0.7.4: zona libera mai mare (x 1190-1450, y 660-720): pentru test, daca patratul a revenit pentru ca modul / P
    // erau acoperite putin
    free: { x: 1190, y: 660, w: 260, h: 60 },
    // 0.7.5 (Figma 45:2): toata coloana din dreapta cu 40 px mai jos (cifrele vitezei 303-432, aceleasi distante).
    // 0.7.4: linia turatiei inapoi la y 432 (in 0.7.2 patratul negru BMW, ~x 1440-1630, y 270-446, i-a taiat
    // stanga; testul: cu zona libera mai mare nu mai apare). 0.7.2: temperaturile la 40 px de cifrele vitezei (263-392); bordul e curbat sus, stanga si
    // dreapta: coltul x 1775+, y < 125 nu se vede (taia "-1 °C"). 0.7.0 (Figma): viteza mai sus; turatia nu mai e pe marginea M, ci o linie sub viteza (rpmBar, alba, rosie
    // de la `red`); deasupra vitezei temperatura exterioara ("-2 °C") si sub ea linia uleiului (verde = normal),
    // aliniate la dreapta; sub turatie data si ora; randul de jos: turatia, autonomia, consumul
    gauges: {
        // 0.8.2: cifrele cu 20% mai mici (cerut dupa drum): caseta 128 in loc de 160, acelasi centru (y ~365)
        speed: Object.assign({}, VARIANTS.b6.gauges.speed, { box: { x: 1443, y: 301, w: 380, h: 128 },
            num: { x: 1443, y: 301, w: 380, h: 128, align: 1 },
            // 0.8.3: "km/h" sub cifre (~419), mic si gri, aliniat la dreapta cu ele
            label: { x: 1623, y: 427, w: 200, h: 26, text: 'km/h', align: 'right', color: '#808080' },
            // 0.8.31 (Figma 115:2): fara viteza (masina oprita) "Let's Go" in locul cifrelor si al "km/h"; cifrele
            // ("--") ieseau ciudat pe cluster
            idle: { x: 1443, y: 320, w: 380, em: 64, text: "Let's Go", color: [1, 1, 1, 1] } }),
        rpm: { kind: 'chip', bg: 0, box: { x: 1525, y: 473, w: 8, h: 8 }, bar: null, num: null, max: 5000, red: 4400,
            color: [1, 1, 1, 1] },
    },
    rpmBar: { x: 1525, y: 473, w: 298, h: 12, fromRight: true },   // se umple de la dreapta (sub cifrele vitezei)
    temps: { ext: { right: 1823, y: 209, w: 200, em: 40, unit: ' \u00b0C', color: [1, 1, 1, 1] },
        oil: { x: 1643, y: 263, w: 180, h: 12, min: 40, max: 150, cold: 70, hot: 130, normal: [0.53, 0.84, 0.52, 1],
            fromRight: true } },   // 0.8.4: se umple de la dreapta, ca linia turatiei
    clock: { right: 1824, y: 502, w: 420, em: 30, color: [1, 1, 1, 1] },
    // 0.9.0 (Figma 119:2): avertizarile masinii (Check Control), discret: triunghi + mesaj intre data si randul de jos,
    // aliniat la dreapta; alb = nou / rosu activ, gri = galben vechi inca activ; "+N" = alte mesaje active
    warn: { right: 1824, cy: 584, em: 24, moreEm: 20, tri: { w: 32, h: 28 }, gap: 10, maxW: 365,
        white: [1, 1, 1, 1], dim: [0.62, 0.64, 0.68, 1], red: '#dc211c', yellow: '#fab81a' },
    // 0.8.6: 34 px (era 40), sa incapa si rezervorul fara sa intre in zona BMW libera (x < 1450)
    // 0.8.14: autonomia galbena sub 100 km, rosie sub 50 (rangeWarn: culorile)
    info: Object.assign({}, VARIANTS.b6.info, { right: 1823, order: 'rpm', em: 34, y: 662,
        rangeWarn: { yellow: [1, 0.80, 0.10, 1], red: [0.93, 0.18, 0.15, 1] } }),
    // 0.8.0 (Figma 37:2 / 37:73, aprobate): cercul de la butonul BC de pe maneta, peste marginea M; coltul cercului
    // de 346 px din Figma (layerul are 358, cu 6 px in jur pentru cercul consumului)
    // 0.8.19: ecranele butonului BC = un card ca cel media, in acelasi loc (Figma 82:687 presiunea, 82:797 consumul)
    bc: { card: { x: 1051, y: 224, w: 324, h: 318, r: 20, color: [10, 13, 18, 255] },
        dots: [[1128, 367], [1288, 367], [1128, 478], [1288, 478]], car: { x: 1138, y: 310, w: 150, h: 200 } },
    // 0.8.7: limita de viteza citita de camera (semn rotund), in stanga cifrelor vitezei, centrat pe ele (y ~365)
    limit: { x: 1462, y: 317, d: 100, em: 40,
        // 0.8.13: cifra cu 4 px mai jos (in masina, 0.8.12, statea ~4 px peste centrul cercului)
        dy: 4,
        // 0.8.9: culoarea cifrelor vitezei peste limita (L.overLimit)
        yellow: [1, 0.80, 0.10, 1], red: [0.93, 0.18, 0.15, 1],
        // 0.8.33: scoasa de pe ecran (cerut: camera nu citeste bine); fara semn nici cifrele colorate. off: false o aduce inapoi
        off: true },
    // 0.8.16 (Figma 68:2): depasirea interzisa in stanga limitei, `noPass: { x: 1343, y: 317, d: 100 }`;
    // 0.8.32: scoasa (cerut). Fara `noPass` tema nu o mai deseneaza; semnalul camerei ramane doar in log
        // 0.8.17: fara CarPlay, fereastra hartii ramane inchisa (negru) si scrie asta (Figma 77:2)
        noPhone: { x: 100, y: 312, w: 1000, em: 34, color: [0.56, 0.59, 0.63, 1], text: 'Conecteaza telefonul la CarPlay' },
        // 0.8.18: ce ruleaza acum (Figma 82:376): cardul la pasul 0 al butonului BC, coperta estompata pe panoul negru;
        // 0.8.19: volumul lipit de stanga cardului, 5 s
        media: {
            card: { x: 1051, y: 224, w: 324, h: 318, r: 20, color: [10, 13, 18, 255] },
            cover: { x: 34, y: 28, w: 256, h: 144, r: 6 },
            title: { x: 34, y: 186, w: 256, em: 25, lh: 30, color: [1, 1, 1, 1] },
            // 0.8.30 (Figma 112:2): la muzica piesa pe un rand (titlul), artistul dedesubt, gri
            artist: { y: 218, em: 20, color: [0.6, 0.6, 0.6, 1] },
            time: { right: 290, y: 255, em: 20, color: [0.85, 0.87, 0.90, 1] },
            bar: { x: 34, y: 284, w: 256, h: 6, color: [0.95, 0.33, 0.12, 1] },
            // pana la y 656: zona BMW libera (modul si P, y 660-720) ramane neatinsa
            // 0.8.22 (Figma 82:376): pe tot panoul; plina pana la x 1400, apoi scade la 45% pana la x 1700 (si in spatele vitezei)
            bg: { x: 1144, y: 0, w: 776, h: 656, iw: 776, ih: 656, fadeFrom: 1400, fadeTo: 1700, floor: 0.45, bottom: 540, dim: 0.75, alpha: 0.9,
                grid: [100, 85], soft: 1 },   // 0.8.24: coperta redusa la 100x85 (nu 6x5): usor estompata, se vede ce e pe ea
            // 0.8.21: radio (coordonate fata de card). Cu logo (Figma 92:1149): logo-ul patrat, titlul mai jos, "90.8 MHz";
            // cu o poza lata (0.8.25): ca la muzica, "90.8 MHz" pe randul timpului
            radio: { logo: { x: 90, y: 47, w: 144, h: 144, r: 10 }, titleY: 205, wideLabelY: 262, label: { y: 245, em: 20 }, grey: [0.6, 0.6, 0.6, 1] },
            // 0.8.26: orice fara imagine (radio fara logo, emisiuni, piese fara coperta) = imaginea de artist din Figma 82:376
            // (portocaliu -> maro -> mov, pe diagonala) pe locul copertei si estompata in dreapta. Muzica si emisiunile: abia
            // dupa wait ms fara coperta (a unei piese vine in ~2 s); radioul: imediat
            placeholder: { wait: 4000, w: 256, h: 144, kx: 1, ky: 0.4, stops: [[0, [217, 115, 51]], [0.55, [140, 77, 64]], [1, [51, 41, 77]]] },
            vol: { x: 858, y: 360, w: 196, h: 56, em: 30, textX: 66, textY: 10, color: [10, 13, 18, 224], ms: 5000 },
        },
});

VARIANTS.b7 = (function () {
    const b = VARIANTS.b4, dx = 1397, mv = (r) => Object.assign({}, r, { x: r.x + dx });
    const g = {};
    Object.keys(b.gauges).forEach((k) => {
        const q = b.gauges[k];
        g[k] = Object.assign({}, q, { box: mv(q.box), num: q.num ? mv(q.num) : q.num });
    });
    return Object.assign({}, b, {
        name: 'B7 - harta in stanga cu navigatia, viteza si consumul in dreapta, pe tot ecranul',
        map: { x: 0, y: 0, w: 1288, h: 720, r: 0, vig: 200, biasY: 0.5 },
        stripY: 720,
        edge: 'black',
        turn: VARIANTS.b5.turn,
        card: 'left',
        shade: VARIANTS.b5.shade,
        gauges: g,
        cons: { value: mv(b.cons.value), unit: mv(b.cons.unit) },
    });
})();

/*
 * Cardul de viraj + ETA (B2, B3: in dreptunghiul `turn`, 520x150), ca in Figma. Coordonate fata de coltul cardului.
 * arrow: sageata (ARROW_FS); restul: layere text (PROTOCOL.md "Text") cu font `big` sau `small` (art.js) la
 * marimea `em` (px, ca in Figma) si culoarea lor.
 */
const TURN_CARD = {
    arrow: { x: 24, y: 30, w: 90, h: 90 },
    texts: {
        dist: { x: 136, y: 22, w: 250, em: 48, font: 'big', color: [1, 1, 1, 1] },
        road: { x: 138, y: 80, w: 250, em: 26, font: 'small', color: [0.79, 0.82, 0.86, 1] },
        eta: { x: 400, y: 22, w: 104, em: 30, font: 'big', color: [0.31, 0.64, 1, 1] },
        left: { x: 400, y: 64, w: 104, em: 22, font: 'small', color: [0.54, 0.59, 0.66, 1] },
        km: { x: 400, y: 96, w: 104, em: 22, font: 'small', color: [0.54, 0.59, 0.66, 1] },
    },
    /* Randul de sub card (doar cand sunt benzi sau un "apoi"): y fata de card, inaltimea; benzile in celule de
     * `cell` px; grupul "apoi": textul, sageata mica si distanta pana la al doilea viraj. Latimea randului se
     * strange dupa cate benzi sunt (theme.js _strip). */
    strip: { y: 156, h: 56, pad: 16, cell: 42,
        then: { text: { em: 22, w: 46, y: 15 }, arrow: { dx: 48, y: 8, w: 40, h: 40 }, gap: { dx: 94, em: 22, w: 70, y: 15 } } },
};

/* Cardul de viraj din B4 (dreapta, fara fundal, ca in Figma): sageata, distanta si strada; dedesubt pe un rand ora
 * sosirii, timpul si km ramasi, toate albe. Benzile (si "apoi") deasupra cardului, centrate pe el. */
const TURN_CARD_RIGHT = {
    bg: false,
    arrow: { x: 0, y: 0, w: 90, h: 90 },
    texts: {
        dist: { x: 111, y: 3, w: 250, em: 48, font: 'big', color: [1, 1, 1, 1] },
        road: { x: 113, y: 61, w: 260, em: 26, font: 'small', color: [0.79, 0.82, 0.86, 1] },
        eta: { x: 16, y: 111, w: 100, em: 30, font: 'big', color: [1, 1, 1, 1] },
        left: { x: 121, y: 116, w: 92, em: 25, font: 'small', color: [1, 1, 1, 1] },
        km: { x: 217, y: 116, w: 100, em: 25, font: 'small', color: [1, 1, 1, 1] },
    },
    strip: { y: -79, h: 56, pad: 16, cell: 42, center: true, maxW: 400,
        then: { text: { em: 22, w: 46, y: 15 }, arrow: { dx: 48, y: 8, w: 40, h: 40 }, gap: { dx: 94, em: 22, w: 70, y: 15 } } },
};

/* Cardul din B5 (sus in stanga hartii): ca cel din B4, cu ~25% mai mare (cerut dupa proba), benzile sub el,
 * aliniate la stanga (deasupra e cozorocul). */
const TURN_CARD_LEFT = {
    bg: false,
    center: true,     // randurile centrate intre ele (theme.js _center), benzile centrate sub ele
    anchor: 'left',   // blocul incepe la turn.x
    arrow: { x: 0, y: 0, w: 112, h: 112 },
    texts: {
        dist: { x: 138, y: 2, w: 300, em: 60, font: 'big', color: [1, 1, 1, 1] },
        road: { x: 140, y: 76, w: 320, em: 32, font: 'small', color: [0.79, 0.82, 0.86, 1] },
    },
    // ora sosirii, timpul si km ramasi: un rand jos, acelasi font si aceeasi culoare (coordonate pe panel)
    trip: { x: 105, y: 657, w: 600, em: 40, font: 'small', color: [1, 1, 1, 1] },
    strip: { y: 132, h: 66, pad: 18, cell: 50, maxW: 460, center: true,
        then: { text: { em: 27, w: 56, y: 18 }, arrow: { dx: 58, y: 10, w: 46, h: 46 }, gap: { dx: 110, em: 27, w: 84, y: 18 } } },
};

/** Cardul de viraj al variantei. */
function turnCard(v) {
    const c = v.card === 'right' ? TURN_CARD_RIGHT : v.card === 'left' ? TURN_CARD_LEFT : TURN_CARD;
    // varianta poate muta randul cu ora sosirii (B8: trip.x)
    return v.trip && c.trip ? Object.assign({}, c, { trip: Object.assign({}, c.trip, v.trip) }) : c;
}

/** De unde incepe zona BMW de jos (transparenta) in varianta. */
function stripY(v) { return v && v.stripY ? v.stripY : STRIP_Y; }

/*
 * Consumul mediu: computerul de bord al masinii (KombiIF . statusBordcomputerAverage . consumptionAverage1BC1, in
 * zecimi, 65535 = fara date), la fel ca aplicatia Live Data a kitului; e media "de la plecare" de pe cluster.
 * In 0.2.x citeam ResetLogic averageConsumption / currentConsumption: in masina venea 0 (07.12.2026).
 * Intoarce l/100 km sau null (fara date, 0, alta unitate decat l/100 km).
 */
function bcAvgOf(v) {
    if (!v || typeof v !== 'object') return null;
    const u = v.statusUnitOfMeasurementConsumptionBC;
    if (u != null && u !== 'VERBRAUCH_IN_L_S_100KM' && u !== 1) return null;
    const n = typeof v.consumptionAverage1BC1 === 'string' ? Number(v.consumptionAverage1BC1) : v.consumptionAverage1BC1;
    if (typeof n !== 'number' || !isFinite(n) || n <= 0 || n >= 65535) return null;
    const l = n / 10;
    return l < 100 ? l : null;
}

/** Autonomia (KombiIF . statusRangeTankStatus . range, km, ca Live Data; 4095 = fara date): km sau null. */
function rangeOf(v) {
    const x = v && typeof v === 'object' ? v.range : null;
    const n = typeof x === 'string' ? Number(x) : x;
    return typeof n === 'number' && isFinite(n) && n >= 0 && n < 4095 ? n : null;
}

/** Rezervorul (KombiIF . statusRangeTankStatus . fluidLevelFuelTank, litri, ca Live Data; 255 = fara date) in procente
 *  din TANK_L (X5 G05 30d: 80 l): 0-100 sau null. */
const TANK_L = 80;
function tankOf(v) {
    const x = v && typeof v === 'object' ? v.fluidLevelFuelTank : null;
    const n = typeof x === 'string' ? Number(x) : x;
    return typeof n === 'number' && isFinite(n) && n >= 0 && n < 255 ? Math.min(100, n / TANK_L * 100) : null;
}

/** Viteza medie (KombiIF . statusBordcomputerAverage . speedAverage1BC1, x0.1 km/h, 65535 = fara date): km/h sau null. */
function avgSpeedOf(v) {
    const x = v && typeof v === 'object' ? v.speedAverage1BC1 : null;
    const n = typeof x === 'string' ? Number(x) : x;
    return typeof n === 'number' && isFinite(n) && n > 0 && n < 65535 ? n / 10 : null;
}

/** Presiunea in pneuri (TPMS . statusTyrePressure / statusTargetTyrePressure, x0.1 bar, 65535 = fara date):
 *  [FS, FD, SS, SD] in bar (null = necunoscuta). pre = 'actualValuePressureTyre' sau 'targetPressureTyre'. */
function tyresOf(v, pre) {
    return ['FLH', 'FRH', 'RLH', 'RRH'].map((k) => {
        const x = v && typeof v === 'object' ? v[pre + k] : null;
        const n = typeof x === 'string' ? Number(x) : x;
        return typeof n === 'number' && isFinite(n) && n > 0 && n < 255 ? n / 10 : null;
    });
}

/**
 * Culoarea punctului unei roti (0.8.20): 0 gri (nu se stie), 1 verde, 2 galben = alta decat cea recomandata (cu 0.2 bar
 * sau mai mult, sub sau peste; 0.1 e doar zgomotul senzorului), 3 rosu = alarma: cu 0.4 bar sau mai mult sub cea
 * recomandata (BMW avertizeaza pe la 20% pierdere, ~0.5 bar; aici putin mai devreme). Fara tinta: verde.
 */
function tyreState(p, target) {
    if (p == null) return 0;
    if (target == null) return 1;
    const d = p - target, e = 1e-9;
    return -d >= 0.4 - e ? 3 : Math.abs(d) >= 0.2 - e ? 2 : 1;
}

/**
 * Starea celor patru roti [FS, FD, SS, SD]. Pe langa tyreState: "scade" = o roata cu 0.3 bar sau mai mult sub cealalta
 * de pe aceeasi axa si sub cea recomandata -> rosu. Temperatura (drum, soare, frig) schimba presiunea la toate rotile
 * deodata; o roata care pierde aer ramane in urma perechii ei.
 */
function tyreStates(ps, targets) {
    ps = ps || []; targets = targets || [];
    return [0, 1, 2, 3].map((i) => {
        const p = ps[i], t = targets[i], s = tyreState(p, t), q = ps[i ^ 1];
        if (s === 0 || s === 3) return s;
        if (q != null && q - p >= 0.3 - 1e-9 && (t == null || p < t)) return 3;
        return s;
    });
}

/** "7.2" (doar mediu) sau "7.2 / 27.4" (mediu / instant); "--" pentru ce lipseste; '' daca lipsesc amandoua. */
function fmtCons(avg, cur) {
    if (avg == null && cur == null) return '';
    const f = (x) => (x == null ? '--' : (Math.round(Math.min(99.9, x) * 10) / 10).toFixed(1));
    return cur == null ? f(avg) : f(avg) + ' / ' + f(cur);
}

/** B5, randul de jos din dreapta: "COMFORT     611 km     2.2     7.4 l" (modul, autonomia, turatia in mii cu o
 *  zecimala, consumul mediu); ce lipseste e sarit, '' daca lipsesc toate. Treapta nu: o arata masina chiar acolo, peste tema. */
function bottomText(range, rpm, cons, mode, order, tank) {
    const p = bottomParts(range, rpm, cons, mode, order, tank);
    return p.mid ? p.pre + p.preSep + p.mid + p.postSep + p.post : p.pre;
}

/**
 * 0.8.14: randul de jos in trei bucati, ca autonomia ("126 km") sa aiba culoarea ei: { pre, preSep, mid, postSep, post }.
 * Fara autonomie: tot textul in `pre`, restul ''. Separatorii stau separat (fara spatii la capetele textelor).
 */
function bottomParts(range, rpm, cons, mode, order, tank) {
    const before = [], after = [], r = rpm != null ? (Math.round(rpm / 100) / 10).toFixed(1) : null;
    const sep = order === 'rpm' ? '   ' : '     ';   // B8 (cu rezervorul): mai strans, sa nu intre in zona BMW libera (x < 1450)
    if (mode) before.push(String(mode).slice(0, 16));
    // order 'rpm' (B8): turatia prima
    if (r != null && order === 'rpm') before.push(r);
    // 0.8.6: rezervorul in procente langa autonomie ("611 km  52%"); fara autonomie, singur
    const tk = tank != null ? Math.round(tank) + '%' : null;
    const mid = range != null ? Math.round(range) + ' km' : '';
    if (range != null) { if (tk) after.push(tk); } else if (tk) before.push(tk);
    const rest = [];
    if (r != null && order !== 'rpm') rest.push(r);
    if (cons != null) rest.push(fmtCons(cons, null) + ' l');
    if (!mid) return { pre: before.concat(rest).join(sep), preSep: '', mid: '', postSep: '', post: '' };
    const post = (tk ? tk + (rest.length ? sep : '') : '') + rest.join(sep);
    return { pre: before.join(sep), preSep: before.length ? sep : '', mid: mid,
        postSep: post ? (tk ? '  ' : sep) : '', post: post };
}

/** 0.8.14: autonomia: 0 = normala, 1 = galbena (sub 100 km), 2 = rosie (sub 50 km). */
function rangeWarn(km) {
    if (km == null || !isFinite(km)) return 0;
    const n = Math.round(km);
    return n < 50 ? 2 : n < 100 ? 1 : 0;
}

/** Marginea inclinata a variantei ca u_slant [x la y 0, dx/dy, latimea dungii, 1] sau zero. "/": x scade in jos. */
function slantU(v) {
    const k = v.slant;
    if (!k) return [0, 0, 0, 0];
    return [k.x, -Math.tan(k.deg * Math.PI / 180), k.band || 0, 1];
}
/** x-ul marginii inclinate la y (sau latimea panelului fara margine). */
function slantX(v, y) { const u = slantU(v); return u[3] ? u[0] + u[1] * y : PANEL.w; }

/*
 * Treapta (VehicleInformation, ca in aplicatia Live Data a kitului): statusGearboxDrive (stage P=1 R=2 N=3 D=4, gear
 * G1=3 ... G10=12) sau DataPowerTrain2.statusGearSelectionDrive (N=1 R=2 P=3 NP=4, _1=5 ... _9=13). "D4", "P", null.
 */
function gearOf(gbx, dpt2) {
    if (gbx && typeof gbx === 'object') {
        const st = gbx.statusActualStageDrive, g = gbx.statusActualGearDrive;
        const stage = { P: 'P', R: 'R', N: 'N', D: 'D', S: 'S', M: 'M', 1: 'P', 2: 'R', 3: 'N', 4: 'D' }[st];
        const gear = typeof g === 'number' ? (g >= 3 && g <= 12 ? g - 2 : null) : /^G\d+$/.test(String(g)) ? Number(String(g).slice(1)) : null;
        if (stage) return stage + ((stage === 'D' || stage === 'S' || stage === 'M') && gear ? gear : '');
    }
    if (dpt2 && typeof dpt2 === 'object') {
        const x = dpt2.statusGearSelectionDrive;
        const n = typeof x === 'number' ? x : { N: 1, R: 2, P: 3, NP: 4 }[x] || (/^_\d$/.test(String(x)) ? 4 + Number(String(x).slice(1)) : 0);
        if (n === 1) return 'N';
        if (n === 2) return 'R';
        if (n === 3) return 'P';
        if (n >= 5 && n <= 13) return 'D' + (n - 4);
    }
    return null;
}

/* Modul de condus (FES . statusFESVehicleDynamicSwitchHMI . actualValueModeDrivingExperience, ca Live Data). */
const MODES = { SPORT_DYNAMIC: 'SPORT', SPORT_EXPERT: 'SPORT+', ECO_PRO_EFFICIENT: 'ECO PRO', 1: 'SPORT', 2: 'SPORT+',
    3: 'SPORT IND.', 4: 'COMFORT', 5: 'COMFORT+', 6: 'COMFORT IND.', 7: 'ECO PRO', 8: 'ECO PRO+', 9: 'ECO PRO IND.', 10: 'ADAPTIVE' };
function modeOf(v) {
    const x = v && typeof v === 'object' ? v.actualValueModeDrivingExperience : v;
    if (x == null || x === '') return null;
    if (MODES[x]) return MODES[x];
    if (typeof x === 'number' || /UNGUELTIG|UNBEFUELLT|INITIALISIERUNG|NICHT_VERFUEGBAR|RESERVIERT|FEHLER/.test(String(x))) return null;
    return String(x).replace(/_+/g, ' ').trim().toUpperCase().slice(0, 14) || null;
}

function variant(id) {
    const v = VARIANTS[id || 'a'];
    if (!v) throw new Error('varianta necunoscuta: ' + id);
    return v;
}

/*
 * Cum incape harta (setarea "Harta"): 'fill' = pe toata latimea dreptunghiului variantei, decupata sus si jos si
 * intinsa (lățimea hărții, 1088 px, pe 1920); 'full' = toata harta trimisa de telefon (1088x480), la inaltimea
 * dreptunghiului, centrata, cu margini intunecate pe laterale: se vede mai mult si e mai putin intinsa.
 * Zoom-ul in sine il alege telefonul (cu CarPlay, iOS). Doar pentru variantele cu harta pe toata latimea.
 */
const MAP_FITS = ['fill', 'full'];
function withFit(v, fit) {
    const m = v.map;
    if (fit !== 'full' || m.w < PANEL.w) return v;
    const w = Math.min(m.w, even(MAP_SRC.w * m.h / MAP_SRC.h));
    // vigneta mai lata: marginile hartii se topesc in negru
    const map = Object.assign({}, m, { x: m.x + even((m.w - w) / 2), w: w, vig: Math.max(m.vig, 200) });
    return Object.assign({}, v, { map: map, fit: 'full' });
}

/** Mesajul `host` pentru varianta (cr.host('panel', ...)): unde intra harta si ce parte din ea. */
function hostOpts(v, shown) {
    const m = v.map, c = srcCrop(m.w, m.h, m.biasY, m.biasX);
    return { target: 'map', x: m.x, y: m.y, w: m.w, h: m.h, src_x: c.src_x, src_y: c.src_y, src_w: c.src_w, src_h: c.src_h,
        shown: shown !== false };
}

/** Fereastra BMW a variantei, cu reglajul din setari (bmwRect {x,y,w,h}) daca e dat si incape in harta; altfel null. */
function bmwWindow(v, override) {
    if (!v.bmw) return null;
    const r = { x: v.bmw.x, y: v.bmw.y, w: v.bmw.w, h: v.bmw.h, r: v.bmw.r };
    const o = override;
    if (o && o.w >= 40 && o.h >= 40 && o.x >= 0 && o.y >= 0 && o.x + o.w <= PANEL.w && o.y + o.h <= STRIP_Y) {
        r.x = Math.round(o.x); r.y = Math.round(o.y); r.w = Math.round(o.w); r.h = Math.round(o.h);
    }
    return r;
}

/** Temperatura exterioara (EnvironmentalInformation . ExteriorTemperature . temperatureExterior: brut / 2 - 40,
 *  ca Live Data din kit; 255 = fara date): grade C sau null. */
function outsideOf(v) {
    const x = v && typeof v === 'object' ? v.temperatureExterior : v;
    const n = typeof x === 'string' ? Number(x) : x;
    if (typeof n !== 'number' || !isFinite(n) || n < 0 || n >= 255) return null;
    return n / 2 - 40;
}
/** Temperatura uleiului (CDS . statusEngineTemperature . temperatureEngineOilDrive: brut - 48, ca kit/car.js; 255 = fara
 *  date): grade C sau null. */
function oilOf(v) {
    const x = v && typeof v === 'object' ? v.temperatureEngineOilDrive : v;
    const n = typeof x === 'string' ? Number(x) : x;
    if (typeof n !== 'number' || !isFinite(n) || n < 0 || n >= 255) return null;
    return n - 48;
}
/** "4°", "-3°" sau '' (necunoscuta). */
function fmtTemp(c, unit) { return c == null || !isFinite(c) ? '' : Math.round(c) + (unit || '°'); }
/** Linia uleiului: { frac (0..1), color } pentru `oil` (T.oil al variantei); frac 0 / null cand nu se stie. */
function oilBar(c, O) {
    if (c == null || !isFinite(c)) return { frac: 0, known: false, color: [0.31, 0.64, 1, 1] };
    const f = Math.max(0, Math.min(1, (c - O.min) / (O.max - O.min)));
    const color = c < O.cold ? [0.31, 0.64, 1, 1] : c >= O.hot ? [0.86, 0.20, 0.17, 1] : O.normal || [0.95, 0.96, 0.97, 1];
    return { frac: f, known: true, color: color };
}

/** Viteza / turatia afisate: numar intreg km/h; turatia in mii cu o zecimala ("1.8"). */
function fmtSpeed(kmh) { return kmh == null || !(kmh >= 0) ? '--' : String(Math.min(399, Math.round(kmh))); }
function fmtRpm(rpm) { return rpm == null || !(rpm >= 0) ? '-.-' : (Math.round(Math.min(9900, rpm) / 100) / 10).toFixed(1); }

/*
 * Consumul instantaneu (0.8.5), ca in aplicatia Live Data a kitului: CDS2 . statusInjectionVolume .
 * injectionVolumeFuelEngine e un contor de 16 biti al motorinei injectate (se intoarce la 0). Ritmul lui (pasi / s,
 * pe cel putin o secunda) x FUEL_K = l/h. Kitul invata FUEL_K din diagnoza motorului; aici e scara din demo-ul
 * kitului (1 pas = 1 microlitru), de verificat cu consumul mediu din BC (logul: "consum instant").
 */
const FUEL_K = 0.0036;
class FuelFlow {
    constructor(k) { this.k = k || FUEL_K; this.last = null; this.acc = 0; this.accT = 0; this.rate = null; this.total = 0; }
    feed(raw, t) {
        const n = typeof raw === 'string' ? Number(raw) : raw;
        if (typeof n !== 'number' || !isFinite(n)) return;
        if (this.last && t > this.last.t) {
            const d = (n - this.last.raw + 65536) % 65536, dt = t - this.last.t;
            if (dt > 5000 || d > 40000) { this.acc = 0; this.accT = 0; }          // o pauza sau un reset: de la capat
            else {
                this.acc += d; this.accT += dt; this.total += d;
                if (this.accT >= 1000) { this.rate = this.acc / this.accT * 1000; this.acc = 0; this.accT = 0; }
            }
        }
        this.last = { raw: n, t: t };
    }
    /** pasi / s acum (0 daca semnalul nu s-a mai schimbat de 3 s: motorul oprit) */
    rateAt(now) { return !this.last ? null : now - this.last.t > 3000 ? 0 : this.rate; }
    lph(now) { const r = this.rateAt(now); return r == null ? null : r * this.k; }
}
/** Ce arata cercul: { n, u: 'l/100' } in mers, { n, u: 'l/h' } sub 5 km/h; null = fara date. */
function instCons(lph, speed) {
    if (lph == null || !isFinite(lph) || lph < 0) return null;
    if (speed == null || speed < 5) return { n: Math.min(lph, 99.9), u: 'l/h' };
    return { n: Math.min(lph / speed * 100, 99.9), u: 'l/100' };
}
/** "8.4" (l/100 km) sau "0.9 l/h"; "--" fara date. */
function fmtInst(c) { return !c ? '--' : (Math.round(c.n * 10) / 10).toFixed(1) + (c.u === 'l/h' ? ' l/h' : ''); }

/*
 * Limita de viteza citita de camera (0.8.7, aflat in masina 09.12.2026 cu av_semnale 0.2.0):
 * de.bmw.environmentalmodel.SignRecognitionFrontCamera, evenimentul TrafficSignRecognitionFrontCamera, vine doar cand
 * camera vede un semn: { extendedQualifier, trafficSignRecognition: { speedLimitUnit: 'KM_H', numberSigns, ... },
 * trafficSign: [{ timestamp, timestampSec, value: 50, type: 'SPEED_LIMIT', firstSupplementalType, location: { x }, ... }] }.
 * Lista are TOATE semnele vazute (GIVE_WAY, ROUNDABOUT_SIGN, MANDATORY_PASSING_RIGHT...), 20 de locuri, cele goale
 * 'SIGNAL_UNFILLED' cu value 255. firstSupplementalType != SIGNAL_UNFILLED = placuta sub semn (doar camioane, pe ud...):
 * limita aceea nu e luata. Dintre limite: cea mai recenta (timestampSec), apoi cea mai apropiata (location.x).
 * Intoarce km/h (5-150), 0 daca semnul anuleaza limita (tip cu END / CANCEL / ENDE, de ex. sfarsitul tuturor
 * restrictiilor), undefined daca nu e nimic de folosit (ramane limita de dinainte).
 */
const FREE = (x) => x == null || x === 'SIGNAL_UNFILLED' || x === 'NONE';
function limitOf(v) {
    const list = v && typeof v === 'object' && Array.isArray(v.trafficSign) ? v.trafficSign : [];
    const rec = v && v.trafficSignRecognition, unit = rec && rec.speedLimitUnit;
    if (unit && unit !== 'KM_H') return undefined;
    let best = null;
    list.forEach((s) => {
        s = s || {};
        const t = String(s.type || ''), n = Number(s.value);
        // 0.8.10: sfarsitul limitei vine ca WITHDRAWAL_SPEED_LIMIT_3_DIGITS (vazut in masina)
        if (!/SPEED_LIMIT|END|CANCEL|ENDE|WITHDRAWAL/.test(t) || t === 'SIGNAL_UNFILLED' || !FREE(s.firstSupplementalType)) return;
        const end = /END|CANCEL|ENDE|WITHDRAWAL/.test(t);
        // 0.8.12: de la 20 in sus (5 / 10 km/h = curti, parcari; in Otopeni a ramas 5 pe un drum cu 70)
        if (!end && !(t === 'SPEED_LIMIT' && n >= 20 && n <= 150)) return;
        // 0.8.11: GENERAL_WITHDRAWAL (sfarsitul tuturor restrictiilor, vazut in masina dupa o limita de santier)
        if (end && !/SPEED|LIMIT|RESTRICTION|ALL|GENERAL/.test(t)) return;
        const at = Number(s.timestampSec) || 0, x = s.location && isFinite(s.location.x) ? s.location.x : 1e9;
        if (!best || at > best.at || (at === best.at && x < best.x)) best = { n: end ? 0 : n, at, x };
    });
    return best ? best.n : undefined;
}
/**
 * 0.8.16: depasirea interzisa din acelasi eveniment al camerei: true = inceput (NO_PASSING..., fara placuta, nu pentru
 * camioane), false = sfarsit (NO_PASSING..._END, GENERAL_WITHDRAWAL, END_OF_ALL_RESTRICTIONS), undefined = nimic despre ea.
 * Ca la limita: cel mai recent semn, apoi cel mai apropiat. Numele inceputului e ghicit (in masina s-a vazut doar
 * NO_PASSING_SIGN_END); logul scrie evenimentele cu PASSING.
 */
function noPassOf(v) {
    const list = v && typeof v === 'object' && Array.isArray(v.trafficSign) ? v.trafficSign : [];
    let best = null;
    list.forEach((s) => {
        s = s || {};
        const t = String(s.type || '');
        if (!FREE(s.firstSupplementalType)) return;
        const np = /^NO_PASSING/.test(t) && !/TRUCK|LORRY|HGV|HEAVY/.test(t);
        const end = np ? /END|CANCEL|WITHDRAWAL/.test(t) : /^(GENERAL_WITHDRAWAL|END_OF_ALL_RESTRICTIONS)$/.test(t);
        if (!np && !end) return;
        const at = Number(s.timestampSec) || 0, x = s.location && isFinite(s.location.x) ? s.location.x : 1e9;
        if (!best || at > best.at || (at === best.at && x < best.x)) best = { on: !end, at, x };
    });
    return best ? best.on : undefined;
}
/** Viteza fata de limita, pe cifra afisata: 0 = pana la limita (sau necunoscut), 1 = 1-10 km/h peste, 2 = 11+ peste. */
function overLimit(speed, limit) {
    if (speed == null || !(limit > 0)) return 0;
    const d = Math.round(speed) - limit;
    return d > 10 ? 2 : d > 0 ? 1 : 0;
}
/** Pentru log: semnele reale din eveniment, scurt (tip, valoare, partea, x in fata / y lateral (+ stanga) in m, placuta). */
function signsBrief(v) {
    const list = v && typeof v === 'object' && Array.isArray(v.trafficSign) ? v.trafficSign : [];
    const r1 = (n) => (typeof n === 'number' && isFinite(n) ? Math.round(n * 10) / 10 : '-');
    return list.filter((s) => s && s.type && s.type !== 'SIGNAL_UNFILLED').map((s) => {
        const p = s.position || {}, side = (p.left ? 'S' : '') + (p.right ? 'D' : '') + (p.overhead ? 'sus' : '');
        const l = s.location || {};
        return s.type + (s.value ? ' ' + s.value : '') + ' [' + side + ' x' + r1(l.x) + ' y' + r1(l.y) + ' t' + s.timestampSec +
            (FREE(s.firstSupplementalType) ? '' : ' +' + s.firstSupplementalType) + (s.additionalInfo && s.additionalInfo !== 'NO_ADDITIONAL_RESTRICTION' ? ' ' + s.additionalInfo : '') + ']';
    }).join('; ');
}
/** Tipurile semnelor din eveniment (pentru log: cele noi o data). */
function signTypesOf(v) {
    const list = v && typeof v === 'object' && Array.isArray(v.trafficSign) ? v.trafficSign : [];
    return list.map((s) => String((s && s.type) || '?'));
}

module.exports = { signsBrief, overLimit, limitOf, noPassOf, signTypesOf, TANK_L, tankOf, FUEL_K, FuelFlow, instCons, fmtInst, avgSpeedOf, tyresOf, tyreState, tyreStates, outsideOf, oilOf, fmtTemp, oilBar, rangeOf, slantU, slantX, gearOf, modeOf, MAP_FITS, withFit, CAMERA, TURN_CARD, TURN_CARD_RIGHT, TURN_CARD_LEFT, turnCard, stripY, bcAvgOf, fmtCons, bottomText, bottomParts, rangeWarn, PANEL, MAP_SRC, STRIP_Y, BELT, HOOD, MIN_HOST, hoodY, srcCrop, VARIANTS, variant, hostOpts, bmwWindow, fmtSpeed, fmtRpm };
