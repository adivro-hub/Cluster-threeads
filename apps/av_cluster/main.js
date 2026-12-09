'use strict';
/**
 * main.js - aplicatia "Cluster harta": tema de pe tinta `panel` a lui cluster-render (theme.js), pornita si
 * oprita de pe ecranul central.
 *
 * Prima versiune de test (0.1.0): FARA pornire cu masina (fara "autostart"). Tema porneste doar cand apesi
 * "Porneste tema" si ramane pornita cat aplicatia e in viata (si cu ecranul inchis), pana apesi "Opreste tema".
 * Daca ceva merge prost (clusterul se stinge si revine), dezinstalezi aplicatia din Store - NU o opri altfel
 * (kill = datele aplicatiei sterse de MainApp, la al doilea crash dezinstalata).
 *
 * Ecranul central arata starea, pentru testul din masina: serviciul cluster-render (conectat? stie text si
 * cutout?), harta (a venit in panel?), garda anti-bucla, viteza / turatia citite, ghidarea (fara strazi) si
 * cheile lui finalDestinationInfo (ca sa aflam campul de distanta pe X5).
 *
 * Datele: viteza / turatia din kit/car.js; consumul mediu si autonomia din computerul de bord (KombiIF, ca Live Data), treapta si modul de condus; virajul, benzile si "apoi" din nav.js (bimmer-lab shared/nav.js, MIT);
 * timpul ramas din Guidance.finalDestinationInfo. Doar citire, nicio scriere in masina.
 *
 * Node 8.
 */
const fs = require('fs');
const mgu = require('./kit/mgu');
const Car = require('./kit/car');
const { ClusterRender } = require('./cluster_render_client.js');
const { Theme } = require('./theme');
const nav = require('./nav');
const T = require('./turn');
const L = require('./layout');
const M = require('./media');
const J = require('./jpeg');
const RF = require('./radio_find');
const { Warn } = require('./warn');

const W = 1600, H = 560;
const SOCKET = '/dev/shm/cluster-render/render.sock';
const GUIDANCE = 'de.bmw.infotainment.navigation.guiding.Guidance';
const KOMBI = 'de.bmw.infotainment.KombiIF';
const CCM = 'de.bmw.infotainment.checkcontrol.CheckControlMaster';
const KOMBI2 = 'de.bmw.infotainment.KombiInterface_2';
const RESETLOGIC = 'de.bmw.infotainment.resetlogic.ResetLogic';
const LIGHT = 'de.bmw.body.Light';
const TPMS = 'de.bmw.infotainment.vehicle.TPMS';
const CDS2 = 'de.bmw.infotainment.vehicle.CDS2';
const CAMERA_SIGNS = 'de.bmw.environmentalmodel.SignRecognitionFrontCamera';
// 0.8.18: ce ruleaza acum si volumul (aflate cu Semnale manete 0.6-0.7.2, 09.12.2026)
const MEDIA = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState';
const AUDIO_CMD = 'org.genivi.am.commandinterface.CommandControl';
/** operationColumnStalks: bitul butonului BC (aflat cu Semnale manete, 08.12.2026) */
const BC_BIT = 64;
const BC_NAMES = ['muzica', 'presiune', 'consum', 'nimic'];
const DEFAULT_VARIANT = 'b5';

mgu.run({
    start(ctx) {
        const log = ctx.log, settings = ctx.settings, ui = ctx.ui;
        // starea afisata pe ecran
        const st = { on: false, ready: false, texts: false, cuts: false, map: '', quarantine: '', card: 'fara ruta',
            destKeys: '', speed: null, rpm: null, err: '', consAvg: null, consRaw: '', range: undefined, ext: null, oil: null,
            bc: 0, bcN: 0, inst: null, tank: null, limit: null, noPass: false, tyres: null, target: null, avgSpeed: null };
        let cr = null, theme = null, timer = null;

        // valorile masinii: mereu citite (si cu tema oprita), ca ecranul sa arate ca vin
        // temperaturile (B6): uleiul (CDS, cu viteza si turatia) si exterioara (EnvironmentalInformation, trimisa doar
        // la schimbare), doar citite; prima valoare bruta in log
        const firstRaw = {};
        const logFirst = (k, v) => { if (!firstRaw[k]) { firstRaw[k] = true; log.info(k + ': primul brut ' + String((() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })()).slice(0, 160)); } };
        const car = new Car(ctx, ['rpm', 'speed', 'condition'], {
            'de.bmw.infotainment.vehicle.CDS': { statusEngineTemperature: (v) => {
                logFirst('ulei', v); st.oil = L.oilOf(v); if (theme) theme.setTemps(st.ext, st.oil);
            } },
            'de.bmw.infrastructure.EnvironmentalInformation': { ExteriorTemperature: (v) => {
                logFirst('exterior', v); st.ext = L.outsideOf(v); if (theme) theme.setTemps(st.ext, st.oil);
            } },
        });
        car.onSample((d) => {
            st.speed = d.speed; st.rpm = d.rpm;
            if (theme) theme.setValues(d.speed, d.rpm);
        });

        // ghidarea: virajul (nav.js) si destinatia; strazile nu ajung in log
        // 0.8.17: telefonul conectat la CarPlay (CarPlayManager.entryButtonSetup: 15 conectat, 0 nu)
        const directions = nav.start(ctx, log, { wanted: () => st.on, onField: (src, name, v) => {
            if (src !== 'carplay' || name !== 'entryButtonSetup') return;
            const on = Number(v) > 0;
            if (on === st.phone) return;
            st.phone = on;
            log.info('telefon CarPlay: ' + (on ? 'conectat' : 'neconectat') + ' (entryButtonSetup ' + v + ')');
            if (theme) theme.setPhone(on);
        } });
        let dest = null;
        Promise.resolve().then(() => ctx.signals.watch(GUIDANCE, 'Main_Instance', {
            finalDestinationInfo: (v) => {
                dest = T.destinationOf(v);
                const keys = v && typeof v === 'object' ? Object.keys(v).join(',') : '';
                if (keys && keys !== st.destKeys) { st.destKeys = keys; log.info('finalDestinationInfo: chei ' + keys); }
            },
        }, log)).catch((e) => log.warn('finalDestinationInfo: ' + e));

        // consumul mediu (B4) si autonomia (B5): computerul de bord, doar citire; re-citit la 10 s (ca Live Data). Valoarea bruta pe ecran
        let rawCons = '';
        Promise.resolve().then(() => ctx.signals.watch(KOMBI, '1', {
            statusBordcomputerAverage: (v) => {
                const s = (() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })();
                if (!rawCons) log.info('consum mediu: primul brut ' + String(s).slice(0, 160));
                rawCons = s;
                const m = v && typeof v === 'object' ? v.consumptionAverage1BC1 : v;
                st.consRaw = 'brut ' + String(m == null ? '-' : m).slice(0, 12);
                st.consAvg = L.bcAvgOf(v);
                st.avgSpeed = L.avgSpeedOf(v);
                if (theme) { theme.setCons(st.consAvg, null); theme.setAvgSpeed(st.avgSpeed); }
            },
            // autonomia ramasa (B5), km
            statusRangeTankStatus: (v) => {
                if (st.range === undefined) {
                    const s = (() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })();
                    log.info('autonomie: primul brut ' + String(s).slice(0, 160));
                }
                st.range = L.rangeOf(v);
                st.tank = L.tankOf(v);
                if (theme) { theme.setRange(st.range); theme.setTank(st.tank); }
            },
        }, log, { pollMs: 10000 })).catch((e) => log.warn('consum: ' + e));

        // 0.8.18: ce ruleaza acum (textele de pe iDrive), progresul, volumul; coperta din fisier (coverTick)
        const media = { preset: null, seen: {}, seenN: 0, menu: null, player: null, title: null, trackAt: Date.now(), first: true, key: '', img: null, fails: 0 };
        function mediaMeta() {
            const m = M.metaOf(media.menu, media.player);
            if (m.title !== media.title) {
                const was = media.title;
                media.title = m.title;
                media.trackAt = Date.now();
                log.info('media: ' + (m.show ? (m.radio ? 'radio ' : '') + m.title.slice(0, 60) : 'nimic'));
                // 0.8.25: la radio si randurile brute (numele postului poate veni pe oricare)
                if (m.radio) log.info('media radio: ' + ['firstLineText', 'secondLineText', 'thirdLineText'].map((k) => k[0] + '=' + JSON.stringify(String((media.menu || {})[k] || '').slice(0, 40))).join(' '));
                media.seen = {}; media.seenN = 0;
                // piesa noua: coperta veche jos pana vine a ei (prima, la pornire, e luata oricum)
                if (was !== null && (media.img || media.logo)) { media.img = null; media.logo = null; if (theme) theme.setCover(null); }
                if (was !== null) media.first = false;
                media.fails = 0;   // 0.8.23: un fisier stricat nu mai opreste copertile pentru tot drumul
                // 0.8.25: imaginea predefinita a postului (data/radio/ -> radio_img.js), dupa nume, apoi frecventa
                media.preset = null;
                const p = m.radio ? RF.find(require('./radio_img'), m.title, m.freq) : null;
                if (p) {
                    try {
                        // 0.8.27: coperta si / sau logo-ul (logo-ul pe card, coperta estompata in dreapta)
                        const un = (o) => (o ? { width: o.w, height: o.h, data: require('zlib').inflateSync(Buffer.from(o.d, 'base64')) } : null);
                        const img = un(p.cover), logo = un(p.logo);
                        media.preset = p.file; media.img = img; media.logo = logo;
                        if (theme) theme.setCover(img, logo);
                        log.info('coperta (radio, predefinita): ' + p.file);
                    } catch (e) { log.warn('radio ' + p.file + ': ' + (e && e.message || e)); }
                }
            }
            st.media = m;
            if (theme) theme.setMedia(m);
        }
        Promise.resolve().then(() => ctx.signals.watch(MEDIA, 'HMI_CID', {
            mainMenuMetadata: (v) => { media.menu = v; mediaMeta(); },
            playerMetadata: (v) => { media.player = v; mediaMeta(); },
            trackProgress: (v) => { st.progress = M.progressOf(v); if (theme) theme.setProgress(st.progress); },
        }, log)).catch((e) => log.warn('media: ' + e));
        Promise.resolve().then(() => ctx.signals.watch(AUDIO_CMD, '1', {
            volumeChanged: (v) => { const n = M.volumeOf(v); if (n !== null && theme) theme.setVolume(n); },
        }, log)).catch((e) => log.warn('volum: ' + e));
        /**
         * La 2 s, cat ruleaza ceva: cea mai noua coperta, daca e a piesei curente, decodata o data. 0.8.21: si la radio
         * (logo-ul postului, daca iDrive il scrie tot acolo), dar doar un fisier aparut dupa schimbarea postului (altfel
         * ar fi coperta ultimei piese de pe telefon). Un fisier nou care nu e jpg se scrie o data in log.
         */
        function coverTick() {
            const m = st.media;
            if (!m || !m.show || media.fails > 5 || media.preset) return;
            const anyF = M.newestCover(fs, null, true);
            if (anyF && !/\.(jpe?g|png)$/i.test(anyF.path) && anyF.path !== media.other && anyF.mtime >= media.trackAt - 5000) {
                media.other = anyF.path;
                log.info('coperta: fisier nou ' + anyF.path.split('/').pop() + ' ' + anyF.size + ' B (nu e jpg/png, nu se arata)' + (m.radio ? ' - radio' : ''));
            }
            let c = M.newestCover(fs);
            // 0.8.25: la radio, imaginea postului poate fi in alta parte din /var/cache/mediaramdisk: fisierele noi de
            // dupa schimbarea postului se scriu in log (cel mult 8), iar o imagine jpg/png de acolo se foloseste
            if (m.radio) {
                const nf = M.newFiles(fs, '/var/cache/mediaramdisk', media.trackAt - 5000, 2);
                nf.forEach((f) => {
                    if (media.seen[f.path] || media.seenN >= 8) return;
                    media.seen[f.path] = true; media.seenN++;
                    log.info('radio: fisier nou ' + f.path + ' ' + f.size + ' B');
                });
                const im = nf.filter((f) => /\.(jpe?g|png)$/i.test(f.path) && f.size > 500)[0];
                if (im && (!c || im.mtime > c.mtime)) c = im;
            }
            if (!c) return;
            const key = c.path + ' ' + c.mtime;
            if (key === media.key) return;
            if ((m.radio || !media.first) && c.mtime < media.trackAt - 5000) return;   // a piesei (postului) de dinainte
            media.key = key;
            try {
                const t0 = Date.now(), img = J.decode(fs.readFileSync(c.path));
                media.img = img; media.logo = null;
                if (theme) theme.setCover(img);
                log.info('coperta' + (m.radio ? ' (radio)' : '') + ': ' + c.path.split('/').pop() + ' ' + img.width + 'x' + img.height + ', ' + (Date.now() - t0) + ' ms');
            } catch (e) { media.fails++; log.warn('coperta ' + c.path.split('/').pop() + ': ' + (e && e.message || e)); }
        }

        // 0.3.8: abonarea la ResetLogic, ca in 0.2.1 (cu ea nu era patratul negru din dreapta; in 0.3.0 a fost scoasa si
        // patratul a aparut). Valorile doar se logheaza o data.
        const rlSeen = {};
        const onRl = (k) => (v) => { if (!rlSeen[k]) { rlSeen[k] = true; log.info('ResetLogic ' + k + ': ' + String((() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })()).slice(0, 120)); } };
        Promise.resolve().then(() => ctx.signals.watch(RESETLOGIC, '1', {
            averageConsumption: onRl('avg'),
            currentConsumption: onRl('cur'),
        }, log)).catch((e) => log.warn('ResetLogic: ' + e));

        // 0.8.0: butonul BC de pe maneta (bitul 64 din operationColumnStalks) schimba cercul: presiunea -> consumul ->
        // ascuns. Presiunea in pneuri (TPMS) doar pentru cerc. Ambele doar cu setarea "Butonul BC" pornita: daca
        // revine patratul negru (ca la abonarile din 0.3.0), setarea le opreste fara alta versiune.
        let bcSubs = [], bcPrev = 0;
        // 0.8.5: consumul instantaneu din cerc, din contorul de injectie (L.FuelFlow); km de la pornire pentru log
        const flow = new L.FuelFlow();
        let flowKm = 0, flowT = 0, flowLog = 0;
        function flowTick(now) {
            if (flowT && st.speed != null) flowKm += st.speed * (now - flowT) / 3600000;
            flowT = now;
            st.inst = L.instCons(flow.lph(now), st.speed);
            if (theme) theme.setInstCons(st.inst);
            if (flow.last && now - flowLog >= 60000) {
                flowLog = now;
                const l = flow.total * flow.k / 3600;
                log.info('consum instant: ' + (flow.rate == null ? '-' : flow.rate.toFixed(1)) + ' pasi/s, ' + L.fmtInst(st.inst) +
                    '; de la pornire ' + flow.total + ' pasi, ' + flowKm.toFixed(1) + ' km -> ' + (flowKm > 1 ? (l / flowKm * 100).toFixed(1) : '-') +
                    ' l/100 (scara ' + flow.k + '); BC mediu ' + (st.consAvg == null ? '-' : st.consAvg));
            }
        }
        const bcOn = () => settings.get('bc') !== 'off';
        function bcPress() {
            // 0.8.19: 4 pasi - muzica (cardul media), presiunea, consumul, nimic
            st.bc = (st.bc + 1) % 4; st.bcN++;
            log.info('BC apasat: ' + BC_NAMES[st.bc]);
            if (theme) theme.setBc(st.bc);
            render();
        }
        function bcSync() {
            if (bcOn() && !bcSubs.length) {
                bcSubs.push(Promise.resolve().then(() => ctx.signals.watch(LIGHT, '1', {
                    IndicatorSteeringColumn: (v) => {
                        const n = Number(v && typeof v === 'object' ? v.operationColumnStalks : v) || 0, on = n & BC_BIT;
                        if (on && !bcPrev) bcPress();
                        bcPrev = on;
                    },
                }, log)).catch((e) => { log.warn('maneta: ' + e); return null; }));
                bcSubs.push(Promise.resolve().then(() => ctx.signals.watch(TPMS, '1', {
                    statusTyrePressure: (v) => { logFirst('presiune', v); st.tyres = L.tyresOf(v, 'actualValuePressureTyre'); if (theme) theme.setTyres(st.tyres, null); },
                    statusTargetTyrePressure: (v) => { logFirst('presiune tinta', v); st.target = L.tyresOf(v, 'targetPressureTyre'); if (theme) theme.setTyres(null, st.target); },
                }, log)).catch((e) => { log.warn('TPMS: ' + e); return null; }));
                bcSubs.push(Promise.resolve().then(() => ctx.signals.watch(CDS2, '1', {
                    statusInjectionVolume: (v) => { logFirst('injectie', v); flow.feed(v && typeof v === 'object' ? v.injectionVolumeFuelEngine : v, Date.now()); },
                }, log)).catch((e) => { log.warn('injectie: ' + e); return null; }));
            } else if (!bcOn() && bcSubs.length) {
                bcSubs.splice(0).forEach((p) => p.then((r) => r && r.shutdown && r.shutdown()).catch(() => {}));
                st.bc = 0; bcPrev = 0;
                if (theme) theme.setBc(0);
            }
        }

        // treapta si modul nu se mai citesc (0.3.4): nu se afiseaza din 0.3.2, iar de cand se citeau (0.3.0) in
        // dreapta a aparut un patrat negru care dispare cat se schimba treapta

        // diagnostic (0.4.2, setarea Ecran): starea lui cluster-render pe ecranul central, la 3 s, si cu tema oprita:
        // tintele si sloturile raportate de cluster (ce continut BMW e in fiecare slot). O conexiune separata, fara layere.
        let dcr = null, statusTimer = null;
        st.status = '';
        const diagOn = () => settings.get('diag') === 'on';
        function diagSync() {
            if (diagOn() && !dcr) {
                dcr = new ClusterRender(ctx.spec.id, SOCKET);
                dcr.on('status', (text) => {
                    const t = String(text || '');
                    if (t !== st.status) { st.status = t; log.info('status: ' + t.replace(/\n/g, ' | ').slice(0, 2000)); }
                    render();
                });
                dcr.on('ready', () => { try { dcr.status(); } catch (e) { /* data viitoare */ } });
                dcr.on('error', (e) => log.warn('diagnostic: ' + (e && e.message || e)));
                dcr.connect();
                statusTimer = setInterval(() => { try { if (dcr && dcr.ready) dcr.status(); } catch (e) { /* data viitoare */ } }, 3000);
            } else if (!diagOn() && dcr) {
                clearInterval(statusTimer); statusTimer = null;
                try { dcr.close(); } catch (e) { /* plecat */ }
                dcr = null; st.status = '';
            }
        }

        function bmwRect() {
            const v = L.variant(settings.get('variant') || DEFAULT_VARIANT);
            if (!v.bmw) return null;
            return { x: Number(settings.get('bmwX')) || v.bmw.x, y: Number(settings.get('bmwY')) || v.bmw.y, w: v.bmw.w, h: v.bmw.h };
        }

        // 0.9.0: avertizarile masinii (Check Control) au intaietate: un mesaj nou (15 s) sau unul rosu activ ascunde tema,
        // clusterul BMW se vede intreg; dupa avertizare tema revine singura (doar daca a pornit-o utilizatorul). warn.js
        const ccw = new Warn();
        st.wanted = false; st.warn = ''; st.ccSeen = null;
        const logCC = (k, v) => { logFirst(k, v); render(); };
        Promise.resolve().then(() => ctx.signals.watch(CCM, '1', {
            basicList: (v) => { logCC('check control', v); st.ccSeen = ccw.basicList(v); warnSync(); },
        }, log)).catch((e) => log.warn('check control: ' + e));
        Promise.resolve().then(() => ctx.signals.watch(KOMBI2, '1', {
            ccList: (v) => { logCC('ccList', v); ccw.ccList(v); warnSync(); },
            newCCMessage: (v) => { logCC('mesaj nou', v); ccw.newMessage(v); warnSync(); },
        }, log)).catch((e) => log.warn('ccList: ' + e));
        function warnSync() {
            const r = ccw.hide() ? ccw.reason() : '';
            if (r !== st.warn) { st.warn = r; log.info(r ? 'tema ascunsa: ' + r : 'avertizarea a trecut'); }
            if (r && theme) stopTheme(true);
            else if (!r && st.wanted && !theme) startTheme();
        }
        setInterval(warnSync, 1000);

        function startTheme() {
            if (theme) return;
            st.wanted = true;
            if (ccw.hide()) { warnSync(); labels(); return; }
            const variant = settings.get('variant') || DEFAULT_VARIANT;
            try {
                cr = new ClusterRender(ctx.spec.id, SOCKET);
                theme = new Theme(cr, { variant: variant, log: log, bmwRect: bmwRect(), mapFit: settings.get('mapFit') || 'fill' }).build();
                theme.setCons(st.consAvg, null);
                theme.setRange(st.range == null ? null : st.range);
                theme.setTank(st.tank);
                theme.setLimit(st.limit);
                theme.setNoPass(st.noPass);
                theme.setTemps(st.ext, st.oil);
                theme.setAvgSpeed(st.avgSpeed);
                theme.setTyres(st.tyres, st.target);
                theme.setBc(st.bc);
                theme.setPhone(st.phone);
                if (st.media) { theme.setMedia(st.media); theme.setProgress(st.progress || null); if (media.img || media.logo) theme.setCover(media.img, media.logo); }
            } catch (e) {
                st.err = String(e && e.message || e).slice(0, 120);
                log.error('tema nu a pornit: ' + (e && e.stack || e));
                cr = null; theme = null;
                st.wanted = false;     // nu reincerca singura la fiecare secunda
                return;
            }
            st.on = true; st.err = ''; st.map = ''; st.quarantine = '';
            cr.on('ready', () => { st.ready = true; st.texts = !!cr.texts; st.cuts = !!cr.cuts; log.info('cluster-render: conectat (text ' + st.texts + ', cutout ' + st.cuts + ')'); render(); });
            cr.on('disconnected', () => { st.ready = false; log.warn('cluster-render: conexiunea s-a inchis'); render(); });
            cr.on('refused', (op, ref, reason) => log.warn('cluster-render a refuzat ' + op + ' (' + ref + '): ' + reason));
            theme.on('hosting', (h) => { st.map = h.state + (h.reason ? ' (' + h.reason + ')' : ''); render(); });
            theme.on('window', (open) => { st.map = open ? 'in panel' : 'plecata'; render(); });
            theme.on('quarantine', (r) => { st.quarantine = r; render(); });
            cr.connect();
            let n = 0;
            timer = setInterval(() => {
                if (!theme) return;     // oprita intre timp (avertizare, buton)
                // 0.8.36: masina gata de drum (8 pornire, 10 READY, si cu motorul oprit de Start/Stop); altfel harta se inchide
                const cond = car.data().condition, drive = cond === undefined ? undefined : cond === 8 || cond === 10;
                if (drive !== st.drive) { st.drive = drive; log.info('stare masina: ' + cond + (drive === false ? ' (harta inchisa)' : '')); }
                theme.setReady(drive);
                theme.tick();
                if (n % 4 === 0 && bcOn()) flowTick(Date.now());
                if (n % 8 === 0) coverTick();
                if (++n % 2) return;     // cardul: de 2 ori pe secunda
                const v = directions.view('route');
                const card = theme.setTurn(v.show, dest);
                st.card = v.show ? nav.describe(v.show).replace(/ <\d+ chars>/, '') : v.mismatch ? 'doua telefoane: fara sageata' : directions.routing() ? 'ruta fara viraje (Waze?)' : 'fara ruta';
                if (card && card.eta) st.card += ' | sosire ' + card.eta + ', ' + card.left + (card.km ? ', ' + card.km : '');
            }, 250);
            log.info('tema pornita: varianta ' + variant);
            labels();
        }

        function stopTheme(byWarn) {
            if (!byWarn) st.wanted = false;
            if (!theme) { labels(); return; }
            clearInterval(timer); timer = null;
            try { theme.stop(); } catch (e) { log.warn('oprire: ' + e); }
            theme = null; cr = null;
            st.on = false; st.ready = false; st.map = '';
            log.info('tema oprita');
            labels();
        }

        function labels() { ui.text('BTN_TOGGLE', st.on || st.wanted ? 'Opreste tema' : 'Porneste tema'); render(); }

        process.on('exit', () => { try { stopTheme(); } catch (e) { /* iesim oricum */ } try { if (dcr) dcr.close(); } catch (e) { /* iesim oricum */ } });
        // "Stop all" din orice aplicatie a kitului: tema se opreste si clusterul revine al masinii
        if (ctx.onPanic) ctx.onPanic((on) => { if (on) stopTheme(); });

        // varianta / fereastra / harta schimbate din setari: tema refacuta (doar daca e pornita)
        const themeKey = () => [settings.get('variant'), settings.get('bmwX'), settings.get('bmwY'), settings.get('mapFit')].join('|');
        let lastKey = themeKey();
        settings.onChange(() => {
            const k = themeKey();
            if (k !== lastKey) { lastKey = k; if (theme) { stopTheme(); startTheme(); } }
            diagSync();
            bcSync();
            limitSync();
            render();
        });

        // 0.8.7: limita de viteza de la camera (doar cand vede un semn); cu setarea "Limita de viteza" oprita, nicio abonare
        let limitSub = null;
        const limitTypes = {};
        const limitOn = () => settings.get('limit') !== 'off';
        function limitSync() {
            if (limitOn() && !limitSub) {
                limitSub = Promise.resolve().then(() => ctx.signals.watch(CAMERA_SIGNS, '1', {
                    TrafficSignRecognitionFrontCamera: (v) => {
                        // 0.8.10: fiecare eveniment cu o limita (sau sfarsitul ei), scurt, cu pozitia fiecarui semn: sa
                        // deosebim semnele de pe banda de iesire (40 pe rampa, 100 pe autostrada)
                        const brief = L.signsBrief(v), n = L.limitOf(v), np = L.noPassOf(v);
                        if (n !== undefined || np !== undefined || /LIMIT|WITHDRAWAL|PASSING/.test(brief)) log.info('camera: ' + brief.slice(0, 600) + '  (viteza ' + (st.speed == null ? '-' : Math.round(st.speed)) + ')');
                        else L.signTypesOf(v).forEach((t) => { if (!limitTypes[t]) { limitTypes[t] = true; log.info('camera: semn nou ' + brief.slice(0, 300)); } });
                        // 0.8.16: depasirea interzisa
                        if (np !== undefined && np !== st.noPass) {
                            st.noPass = np;
                            log.info('depasire interzisa: ' + (np ? 'da' : 'nu'));
                            if (theme) theme.setNoPass(np);
                        }
                        if (n === undefined) return;
                        st.limit = n || null;
                        log.info('limita: ' + (st.limit == null ? 'fara' : st.limit + ' km/h'));
                        if (theme) theme.setLimit(st.limit);
                    },
                }, log)).catch((e) => { log.warn('camera: ' + e); return null; });
            } else if (!limitOn() && limitSub) {
                limitSub.then((r) => r && r.shutdown && r.shutdown()).catch(() => {});
                limitSub = null; st.limit = null; st.noPass = false;
                if (theme) { theme.setLimit(null); theme.setNoPass(false); }
            }
        }

        diagSync();
        bcSync();
        limitSync();
        ui.onClick('BTN_TOGGLE', () => { if (theme || st.wanted) stopTheme(); else startTheme(); });

        function line(cv, t, y, label, value, color) {
            cv.text(label, 60, y, 34, t.dim || '#8a96a8', { literal: true });
            cv.text(value, 520, y, 34, color || t.text || '#ffffff', { literal: true });
        }

        async function render() {
            const t = ctx.theme();
            const cv = ctx.canvas(W, H).clear(t.bg);
            const ok = '#45c46b', warn = '#e5b83a', bad = '#e5534b';
            cv.text('Tema de cluster', 60, 70, 48, t.text || '#ffffff', { literal: true, font: 'bold' });
            const hid = !st.on && st.wanted && st.warn;
            cv.text(st.on ? 'PORNITA' : hid ? 'ASCUNSA (AVERTIZARE)' : 'OPRITA', W - 60, 70, 44, st.on ? ok : hid ? warn : t.dim || '#8a96a8', { literal: true, font: 'bold', align: 'right' });
            if (diagOn()) {
                // diagnostic: liniile starii lui cluster-render (tinte, sloturi, guide), cat incap
                const ls = st.status ? st.status.split('\n').map((x) => x.trim()).filter(Boolean) : ['astept starea lui cluster-render...'];
                const want = ls.filter((x) => /slot|target|guide|hold|cutout|host/i.test(x));
                (want.length ? want : ls).slice(0, 19).forEach((x, i) => cv.text(T.ascii(x).slice(0, 118), 40, 112 + i * 24, 20, t.text || '#ffffff', { literal: true }));
                await ui.image('MAIN_GFX', cv);
                return;
            }
            const sock = (() => { try { return fs.existsSync(SOCKET); } catch (e) { return false; } })();
            line(cv, t, 140, 'cluster-render', !sock ? 'lipseste (instaleaza Maps on cluster)' : !st.on ? 'gasit' : st.ready ?
                'conectat' + (st.texts ? '' : ', FARA text (card ascuns)') + (st.cuts ? '' : ', FARA cutout') : 'ma conectez...',
            !sock ? bad : st.on && st.ready && st.texts && st.cuts ? ok : warn);
            line(cv, t, 195, 'Harta', st.on ? st.map || 'astept Maps on cluster' : '-', st.map === 'in panel' ? ok : warn);
            line(cv, t, 250, 'Garda anti-bucla', st.quarantine ? 'OPRITA DE SERVICIU: ' + st.quarantine.slice(0, 60) : 'ok', st.quarantine ? bad : ok);
            line(cv, t, 305, 'Viteza / turatia', (st.speed == null ? '--' : Math.round(st.speed) + ' km/h') + '   ' + (st.rpm == null ? '--' : Math.round(st.rpm) + ' rpm'));
            line(cv, t, 360, 'Ghidare', T.ascii(st.card).slice(0, 60));
            cv.text('Check Control: ' + (st.ccSeen == null ? 'nu raspunde' : ccw.active.size + ' active') + (st.warn ? ' - ' + T.ascii(st.warn).slice(0, 48) : ''),
                W - 60, 250, 26, st.warn ? warn : t.dim || '#8a96a8', { literal: true, align: 'right' });
            line(cv, t, 415, 'Destinatie (chei)', st.destKeys ? T.ascii(st.destKeys).slice(0, 60) : 'nimic inca');
            cv.text('afara ' + (st.ext == null ? '--' : L.fmtTemp(st.ext).replace('°', '') + ' C') + '   ulei ' + (st.oil == null ? '--' : Math.round(st.oil) + ' C'),
                W - 60, 305, 26, t.dim || '#8a96a8', { literal: true, align: 'right' });
            line(cv, t, 470, 'Autonomie / consum', (st.range == null ? '--' : Math.round(st.range) + ' km') + (st.tank == null ? '' : ' (' + Math.round(st.tank) + '%)') + '   ' + (st.consAvg == null ? '--' : L.fmtCons(st.consAvg, null) + ' l/100 km'), null);
            cv.text(T.ascii(st.consRaw).slice(0, 52), W - 60, 470, 26, t.dim || '#8a96a8', { literal: true, align: 'right' });
            cv.text('BC: ' + (!bcOn() ? 'oprit' : BC_NAMES[st.bc] + ' (' + st.bcN + ' apasari)') +
                (st.tyres ? '   ' + st.tyres.map((x) => (x == null ? '--' : x.toFixed(1))).join(' ') + ' bar' : '') +
                (bcOn() && flow.last ? '   instant ' + L.fmtInst(st.inst) : ''),
                W - 60, 525, 26, t.dim || '#8a96a8', { literal: true, align: 'right' });
            line(cv, t, 525, 'Varianta', String(settings.get('variant') || DEFAULT_VARIANT).toUpperCase() + (st.err ? '   eroare: ' + T.ascii(st.err).slice(0, 50) : ''), st.err ? bad : null);
            await ui.image('MAIN_GFX', cv);
        }

        ui.onVisible((name, on) => { if (name === 'MAIN' && on) render(); });
        ctx.loop('MAIN', 1, render);
        render().catch((e) => log.warn('primul cadru: ' + e));
    },
});
