'use strict';
/**
 * main.js - the "Cluster Threeads" app: the theme on cluster-render's `panel` target (theme.js), started and
 * stopped from the central display.
 *
 * The theme starts with the car (0.11.0, setting "Start with the car", on by default), or with "Start theme"; it stays
 * on while the app is alive (even with the screen closed), until "Stop theme". If something goes wrong (the cluster goes
 * dark and comes back), press Stop theme, turn the setting off, or uninstall the app from the Store - do NOT stop it
 * any other way (kill = MainApp deletes the app's data, and uninstalls it on the second crash).
 *
 * The central display shows the status, for the in-car test: the cluster-render service (connected? supports text
 * and cutout?), the map (did it arrive in the panel?), the loop guard, speed / rpm as read, guidance (no street
 * names) and the keys of finalDestinationInfo (to find the distance field on the X5).
 *
 * Data: speed / rpm from kit/car.js; average consumption and range from the on-board computer (KombiIF, like Live Data), gear and drive mode; the turn, lanes and "then" from nav.js (bimmer-lab shared/nav.js, MIT);
 * time remaining from Guidance.finalDestinationInfo. Read-only, nothing is written to the car.
 *
 * Node 8.
 */
const fs = require('fs');
const mgu = require('./kit/mgu');
const Car = require('./kit/car');
const { ClusterRender } = require('./cluster_render_client.js');
const { Theme } = require('./theme');
// 0.31.3: the layouts "two circles" / "one circle" (circles.js, one.js) are no longer loaded: B8 only
const nav = require('./nav');
const T = require('./turn');
const L = require('./layout');
const M = require('./media');
const J = require('./jpeg');
const RF = require('./radio_find');
const { Warn } = require('./warn');
const SideCam = require('./side');
const Doors = require('./doors');
const { Trip } = require('./trip');
const { Telemetry } = require('./telemetry');
const I = require('./i18n');
const Sg = require('./signs');
const Hud = require('./hud');
const MapLayouts = require('./cluster_map_layouts.js');   // 0.28.0: Maps on cluster's map layouts (MPL-2.0, its README)
const CarPic = require('./car');

const W = 1600, H = 560;
const SOCKET = '/dev/shm/cluster-render/render.sock';
const GUIDANCE = 'de.bmw.infotainment.navigation.guiding.Guidance';
const KOMBI = 'de.bmw.infotainment.KombiIF';
const CCM = 'de.bmw.infotainment.checkcontrol.CheckControlMaster';
const KOMBI2 = 'de.bmw.infotainment.KombiInterface_2';
const DOORS_IF = 'de.bmw.body.DoorsWindowsRoofMirrors';
const RESETLOGIC = 'de.bmw.infotainment.resetlogic.ResetLogic';
const LIGHT = 'de.bmw.body.Light';
const TPMS = 'de.bmw.infotainment.vehicle.TPMS';
const CDS2 = 'de.bmw.infotainment.vehicle.CDS2';
const CAMERA_SIGNS = 'de.bmw.environmentalmodel.SignRecognitionFrontCamera';
const MAP_CONTROL = 'de.bmw.infotainment.navigation.mapcontrol.MapControl';   // 0.32.0: the car's position for map_limits.js
// 0.8.18: now playing and the volume (found with Stalk signals 0.6-0.7.2, 09.12.2026)
const MEDIA = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState';
const AUDIO_CMD = 'org.genivi.am.commandinterface.CommandControl';
/** operationColumnStalks: the BC button bit (found with Stalk signals, 08.12.2026) */
const BC_BIT = 64;
const BC_NAMES = ['music', 'pressure', 'consumption', 'nothing'];
const BC_TYRE_MS = 10000;   // 0.36.0: G's tyre card hides after this

/**
 * 0.11.0: the theme starts with the car. app.json "autostart": the platform starts the app by itself, without its
 * screens, and the kit calls background(bg) (bg = { log, settings, signals, spec, dataDir, onPanic }): the car values
 * are read and, with the "Start with the car" setting on (the default), the theme starts. Opening the app later
 * calls start(ctx) with ctx.background = that same engine: attach() adds the status screen and the button. Safety: the
 * kit's safe boot (two failed starts in a row = no background), cluster-render's loss guard, the setting, Stop theme.
 */
const autoOn = (settings) => settings.get('autostart') !== 'off';

function engine(ctx) {
        const raw = ctx.log, settings = ctx.settings;
        // 0.13.0: data sharing, only with the driver's OK (setting "Data sharing"; telemetry.js). Every log line also goes to
        // telemetry, which keeps the lines before a warning / error (never the ones about media or the destination)
        const consent = () => settings.get('telemetry') || 'ask';
        const tel = new Telemetry({ dataDir: ctx.dataDir, log: raw, version: ctx.spec && ctx.spec.version,
            units: () => settings.get('units') || 'metric', consent: consent });
        const log = {
            info: (m) => { raw.info(m); tel.line('info', m); },
            warn: (m) => { raw.warn(m); tel.line('warn', m); },
            error: (m) => { raw.error(m); tel.line('error', m); },
        };
        // 0.17.0: the language of the texts (setting "Language", i18n.js)
        const lang = () => I.of(settings.get('lang'));
        // 0.31.3: "Custom" map style is gone (its 8 settings too): a stored 'custom' is the original map
        const mapStyleOf = () => { const m = settings.get('mapStyle'); return m === 'custom' ? 'original' : String(m || 'original'); };
        const tr = (x) => I.tr(lang(), x);
        let ui = null, screen = null;    // the app's screen, once it is opened (attach)
        // the state shown on screen
        const st = { on: false, ready: false, texts: false, cuts: false, map: '', quarantine: '', card: 'no route',
            destKeys: '', speed: null, rpm: null, err: '', consAvg: null, consRaw: '', consUnit: '', range: undefined, ext: null, oil: null,
            bc: 0, bcN: 0, inst: null, tank: null, tyres: null, target: null, tyreTemps: null, avgSpeed: null };
        let cr = null, theme = null, timer = null;

        // car values: always read (even with the theme off), so the screen shows that they arrive
        // temperatures (B6): oil (CDS, with speed and rpm) and outside (EnvironmentalInformation, sent only
        // on change), read-only; the first raw value goes to the log
        const firstRaw = {};
        const logFirst = (k, v) => { if (!firstRaw[k]) { firstRaw[k] = true; log.info(k + ': first raw ' + String((() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })()).slice(0, 160)); } };
        // 0.31.3: the setting "Demo data" is gone: the kit's car still asks for it, and with none it would start demo data
        // whenever the car is silent for 5 s; for it "demo" stays off (its default before)
        const carSettings = Object.create(ctx.settings);
        carSettings.get = (k) => (k === 'demo' ? 'off' : ctx.settings.get(k));
        const carCtx = Object.create(ctx);
        carCtx.settings = carSettings;
        const car = new Car(carCtx, ['rpm', 'speed', 'condition'], {
            'de.bmw.infotainment.vehicle.CDS': { statusEngineTemperature: (v) => {
                logFirst('oil', v); st.oil = L.oilOf(v); if (theme) theme.setTemps(st.ext, st.oil);
            } },
            'de.bmw.infrastructure.EnvironmentalInformation': { ExteriorTemperature: (v) => {
                logFirst('outside', v); st.ext = L.outsideOf(v); if (theme) theme.setTemps(st.ext, st.oil);
            } },
        });
        const trip = new Trip();   // 0.20.0: the last drive, under the car picture when the engine stops
        car.onSample((d) => {
            st.speed = d.speed; st.rpm = d.rpm;
            trip.speed(d.speed, Date.now());
            if (theme) theme.setValues(d.speed, d.rpm);
        });

        // guidance: the turn (nav.js) and the destination; street names never reach the log
        // 0.8.17: phone connected to CarPlay (CarPlayManager.entryButtonSetup: 15 connected, 0 not).
        // 0.22.4: or Android Auto guiding (AndroidAutoProjectedManager.projectedGuidanceActive): with CarPlay alone the
        // window never opened for Android Auto (GitHub issue #1, a G20: "CarPlay phone: not connected" all along, while
        // Maps on cluster had the AA map). No connection field of Android Auto's is known yet.
        // 0.22.8: Google Maps over Android Auto left the window closed ("Connect your phone", the user 11.12.2026; Waze over
        // Android Auto opened it): also BMW's own Guidance.guidingProvider naming Android Auto counts; its changes are logged
        // 0.22.10: without a route the window stayed closed with Android Auto (the user 11.12.2026): Android Auto's own
        // entryButtonSetup, if its interface has one, counts as CarPlay's; the interface's fields on this unit are logged
        // once (the unit's catalog), to find its connection field if that is another one
        let carplayOn = null, aaGuiding = false, aaProvider = false, aaOn = null;
        // (0.22.14: aaFields no longer called: the user's catalog line is in the journal)
        // 0.22.9: the turn card / ETA: on, off, or off while Android Auto guides (it draws its own on the cluster map)
        // 0.22.11: setting "Map window": with a phone (default, as before) or always (the user: "Harta mereu"); the car not
        // ready to drive still closes it
        const phoneFor = (p) => settings.get('mapwin') === 'always' ? true : p;
        function phoneSync() { if (theme) theme.setPhone(phoneFor(st.phone)); }
        // 0.22.17: the arrival row has its own setting ("Like the turn card" by default: as before)
        function cardSync() {
            if (!theme) return;
            // 0.31.3: no settings "Turn card" / "Arrival time" any more (the user: "on ... pentru carplay - off pentru android
            // - nu pot fi by default?"): our card and arrival on, off while Android Auto guides (it draws its own)
            theme.setTimeFormat(settings.get('etaFormat'));
            // 0.30.1: with "None" our card shows only with CarPlay connected and Android Auto not guiding
            theme.setAaGuiding(!!st.aa || !st.carplay);
            theme.setCardOff(!!st.aa);
            theme.setEtaOff(!!st.aa);
        }
        /** 0.22.10: Android Auto's fields in this unit's interface catalog, logged once per version (a warning, so the
         *  log reaches the telemetry when data sharing is on). Names only. */
        function aaFields() {
            try {
                const fs = require('fs'), path = require('path');
                const mark = ctx.dataDir ? path.join(ctx.dataDir, 'aafields.txt') : '';
                const ver = String(ctx.spec && ctx.spec.version);
                try { if (mark && fs.readFileSync(mark, 'utf8') === ver) return; } catch (e) { /* first time */ }
                const db = JSON.parse(fs.readFileSync('/etc/oap/someip/someip-interfaces.json', 'utf8'));
                const have = (db && db.interfaces) || {};
                const out = Object.keys(have).filter((k) => /androidauto|\.aap\./i.test(k)).map((k) => {
                    const f = have[k] && have[k].fields;
                    const names = f && typeof f === 'object' ? (Array.isArray(f) ? f.map((x) => x && x.name) : Object.keys(f)) : [];
                    return k.split('.').pop() + ': ' + names.join(',');
                });
                log.warn('Android Auto fields: ' + (out.join(' | ') || 'none in the catalog').slice(0, 900));
                if (mark) fs.writeFileSync(mark, ver);
            } catch (e) { log.info('Android Auto fields: ' + String(e && e.message || e).slice(0, 120)); }
        }
        /** 0.22.18: a plug-in hybrid's electric range (a 330e in Thailand asked for it in place of the consumption): no
         *  field for it is known yet. Once per version, a warning (it reaches the telemetry when data sharing is on) with
         *  the catalog's fields that may carry it, and the keys statusRangeTankStatus has on that car. Names only. */
        let evProbed = false;
        function evFields(rangeV) {
            if (evProbed) return;
            evProbed = true;
            try {
                const fs = require('fs'), path = require('path');
                const mark = ctx.dataDir ? path.join(ctx.dataDir, 'evfields.txt') : '';
                const ver = String(ctx.spec && ctx.spec.version);
                try { if (mark && fs.readFileSync(mark, 'utf8') === ver) return; } catch (e) { /* first time */ }
                const keys = rangeV && typeof rangeV === 'object' ? Object.keys(rangeV).join(',') : typeof rangeV;
                let out = [];
                try {
                    const db = JSON.parse(fs.readFileSync('/etc/oap/someip/someip-interfaces.json', 'utf8'));
                    const have = (db && db.interfaces) || {}, RX = /range|reichweite|electric|elektr|charg|soc$|stateofcharge|hvbat|hybrid|edrive/i;
                    out = Object.keys(have).map((k) => {
                        const f = have[k] && have[k].fields;
                        const names = (f && typeof f === 'object' ? (Array.isArray(f) ? f.map((x) => x && x.name) : Object.keys(f)) : []).filter((n) => n && RX.test(n));
                        return names.length ? k.split('.').slice(-2).join('.') + ': ' + names.join(',') : '';
                    }).filter(Boolean);
                    // the ones with "range" first: the likeliest
                    out.sort((a, b) => (/range|reichweite/i.test(b) ? 1 : 0) - (/range|reichweite/i.test(a) ? 1 : 0));
                } catch (e) { out = ['no catalog: ' + String(e && e.message || e).slice(0, 60)]; }
                // the telemetry keeps 400 characters a line: the keys, then the catalog in pieces (at most 4)
                log.warn('electric range: statusRangeTankStatus keys ' + String(keys).slice(0, 340));
                const parts = [];
                (out.length ? out : ['none']).forEach((x) => { if (parts.length && (parts[parts.length - 1] + ' | ' + x).length <= 360) parts[parts.length - 1] += ' | ' + x; else parts.push(x.slice(0, 360)); });
                parts.slice(0, 4).forEach((x, i) => log.warn('electric range: catalog ' + (i + 1) + '/' + Math.min(parts.length, 4) + ' ' + x));
                if (mark) fs.writeFileSync(mark, ver);
            } catch (e) { log.info('electric range: ' + String(e && e.message || e).slice(0, 120)); }
        }
        /**
         * 0.35.2 (read only, once per version, 60 s after start): where this unit sends the phones' video. The cluster
         * map comes from the phone's second display (AVB stream 15, Maps on cluster); Google Maps' satellite view is only
         * on the main display ("pe ecranul central merge"). To know whether the main display's stream can be taken too,
         * the sink URLs in aapd and carplay (strings "avb://", "udp://", "tcp://", "file://", "mime_type=video") and the
         * display / codec / sink lines of their configuration files are logged as warnings (the telemetry keeps them).
         * Nothing is changed, nothing else is read; the files are scanned in chunks so the app is not held up.
         */
        function videoSinks() {
            const path = require('path');
            const mark = ctx.dataDir ? path.join(ctx.dataDir, 'videosinks.txt') : '';
            const ver = String(ctx.spec && ctx.spec.version);
            try { if (mark && fs.readFileSync(mark, 'utf8') === ver) return; } catch (e) { /* first time */ }
            const RX = /(?:avb|udp|tcp|file|rtp):\/\/[\x21-\x7e]{3,120}|[\x21-\x7e]{0,40}mime_type=video[\x21-\x7e]{0,40}/g;
            const lines = [];
            const out = (tag, list) => {
                const parts = [];
                (list.length ? list : ['none']).forEach((x) => { if (parts.length && (parts[parts.length - 1] + ' | ' + x).length <= 340) parts[parts.length - 1] += ' | ' + x; else parts.push(String(x).slice(0, 340)); });
                parts.slice(0, 4).forEach((x, i) => lines.push('video sinks: ' + tag + ' ' + (i + 1) + '/' + Math.min(parts.length, 4) + ' ' + x));
            };
            const scan = (file, cb) => {
                const found = {};
                let tail = '';
                let st;
                try { st = fs.createReadStream(file, { highWaterMark: 256 * 1024 }); } catch (e) { cb(['cannot read: ' + String(e && e.message || e).slice(0, 60)]); return; }
                st.on('data', (b) => {
                    const t = tail + b.toString('latin1');
                    let m; RX.lastIndex = 0;
                    while ((m = RX.exec(t))) found[m[0]] = true;
                    tail = t.slice(-200);
                });
                st.on('error', (e) => cb(['cannot read: ' + String(e && e.message || e).slice(0, 60)]));
                st.on('end', () => cb(Object.keys(found).slice(0, 40)));
            };
            const conf = (file) => {
                try {
                    return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => /display|codec|sink|video|url|stream|screen|dimension/i.test(l) && !/^\s*[#;]/.test(l))
                        .map((l) => l.trim().slice(0, 120)).slice(0, 40);
                } catch (e) { return ['cannot read: ' + String(e && e.message || e).slice(0, 60)]; }
            };
            scan('/usr/bin/aapd', (a) => {
                out('aapd', a);
                scan('/usr/bin/carplay', (c) => {
                    out('carplay', c);
                    out('aapd.conf', conf('/etc/aapd.conf'));
                    out('carplay.conf', conf('/etc/carplay.conf'));
                    lines.forEach((l) => log.warn(l));
                    try { if (mark) fs.writeFileSync(mark, ver); } catch (e) { /* next start */ }
                });
            });
        }
        { const vt = setTimeout(() => { try { videoSinks(); } catch (e) { log.info('video sinks: ' + String(e && e.message || e).slice(0, 120)); } }, 60000); if (vt && vt.unref) vt.unref(); }
        /*
         * 0.37.2: day / night ("Noi stim cand harta este night/day?", "Da, culorile"): the car tells the phone when to
         * switch its map; we read no such signal yet. Read-only, once per version, 90 s after the start: the names in the
         * unit's SOME/IP catalog (/etc/oap/someip/someip-interfaces.json, what the installer builds the app's interfaces
         * from) that speak of day / night, dimming, twilight, the light sensor or the headlights, each with the interface
         * it is in, logged as warnings (the telemetry keeps them). Nothing is subscribed, nothing changed.
         */
        function dayNightNames() {
            const path = require('path');
            const mark = ctx.dataDir ? path.join(ctx.dataDir, 'daynight.txt') : '';
            const ver = String(ctx.spec && ctx.spec.version);
            try { if (mark && fs.readFileSync(mark, 'utf8') === ver) return; } catch (e) { /* first time */ }
            const RX = /"(de\.bmw\.[A-Za-z0-9_.]{3,90})"|"([A-Za-z0-9_]*(?:[Nn]ight|[Dd]ay[A-Z_]|[Dd]aylight|[Dd]imm|[Tt]wilight|[Dd]usk|[Ll]ightSensor|[Ll]ightsensor|[Bb]rightness|[Ii]llumin|[Hh]eadlight|[Ll]owBeam|[Dd]rivingLight)[A-Za-z0-9_]*)"/g;
            const found = {};
            let iface = '?', tail = '', st;
            const done = (err) => {
                const list = Object.keys(found).slice(0, 80), parts = [];
                (list.length ? list : [err || 'none']).forEach((x) => { if (parts.length && (parts[parts.length - 1] + ' | ' + x).length <= 340) parts[parts.length - 1] += ' | ' + x; else parts.push(String(x).slice(0, 340)); });
                parts.slice(0, 6).forEach((x, i) => log.warn('day/night names ' + (i + 1) + '/' + Math.min(parts.length, 6) + ': ' + x));
                try { if (mark) fs.writeFileSync(mark, ver); } catch (e) { /* next start */ }
            };
            try { st = fs.createReadStream('/etc/oap/someip/someip-interfaces.json', { highWaterMark: 256 * 1024 }); } catch (e) { done('cannot read: ' + String(e && e.message || e).slice(0, 60)); return; }
            st.on('data', (b) => {
                const t = tail + b.toString('latin1');
                let m; RX.lastIndex = 0;
                while ((m = RX.exec(t))) { if (m[1]) iface = m[1].replace(/^de\.bmw\./, ''); else found[iface + '.' + m[2]] = true; }
                tail = t.slice(-120);
            });
            st.on('error', (e) => done('cannot read: ' + String(e && e.message || e).slice(0, 60)));
            st.on('end', () => nightStrings('/usr/bin/carplay', 'carplay', () => nightStrings('/usr/bin/aapd', 'aapd', () => done())));
        }
        /*
         * 0.37.2: CarPlay's map has a day and a night look ("Carplay are varianta de zi/noapte, pentru harta. Asta ma
         * intereseaza"): the car tells the phone which. The strings in the phone daemons that speak of night / day mode
         * (with the text around them: the interface or setting they read it from), logged with the catalog's names.
         */
        function nightStrings(file, tag, cb) {
            const RX = /[\x20-\x7e]{0,48}(?:[Nn]ight[Mm]ode|NIGHT_MODE|night_mode|[Dd]ay[Nn]ight|DAY_NIGHT|day_night|[Nn]ightMode|isNight|appearance[Mm]ode|[Dd]arkMode|dark_mode)[\x20-\x7e]{0,48}/g;
            const seen = {};
            let tail = '', st;
            const end = () => {
                const list = Object.keys(seen).slice(0, 30), parts = [];
                (list.length ? list : ['none']).forEach((x) => { if (parts.length && (parts[parts.length - 1] + ' | ' + x).length <= 340) parts[parts.length - 1] += ' | ' + x; else parts.push(String(x).slice(0, 340)); });
                parts.slice(0, 4).forEach((x, i) => log.warn('day/night ' + tag + ' ' + (i + 1) + '/' + Math.min(parts.length, 4) + ': ' + x));
                cb();
            };
            try { st = fs.createReadStream(file, { highWaterMark: 256 * 1024 }); } catch (e) { seen['cannot read: ' + String(e && e.message || e).slice(0, 60)] = true; end(); return; }
            st.on('data', (b) => {
                const t = tail + b.toString('latin1');
                let m; RX.lastIndex = 0;
                while ((m = RX.exec(t))) seen[m[0].trim()] = true;
                tail = t.slice(-120);
            });
            st.on('error', (e) => { seen['cannot read: ' + String(e && e.message || e).slice(0, 60)] = true; end(); });
            st.on('end', end);
        }
        { const dt = setTimeout(() => { try { dayNightNames(); } catch (e) { log.info('day/night names: ' + String(e && e.message || e).slice(0, 120)); } }, 90000); if (dt && dt.unref) dt.unref(); }
        // 0.33.6: the last phone kind (carplay / aa), for G's map layout at the next connection
        const PHONE_FILE = ctx.dataDir ? require('path').join(ctx.dataDir, 'phone.json') : '';
        let phoneKind = null;
        try { if (PHONE_FILE) phoneKind = JSON.parse(fs.readFileSync(PHONE_FILE, 'utf8')).kind || null; } catch (e) { phoneKind = null; }
        function lastPhone() { return phoneKind; }
        function phoneSeen(kind) {
            if (!kind) return;
            if (theme && theme.setGPhone) theme.setGPhone(kind);
            if (kind === phoneKind) return;
            phoneKind = kind;
            try { if (PHONE_FILE) fs.writeFileSync(PHONE_FILE, JSON.stringify({ kind: kind })); } catch (e) { log.warn('phone kind: ' + e); }
        }
        const directions = nav.start(ctx, log, { wanted: () => st.on || hudOn(), onField: (src, name, v) => {
            if (src === 'carplay' && name === 'entryButtonSetup') {
                const on = Number(v) > 0;
                if (on === carplayOn) return;
                carplayOn = on;
                log.info('CarPlay phone: ' + (on ? 'connected' : 'not connected') + ' (entryButtonSetup ' + v + ')');
            } else if (src === 'androidauto' && name === 'isVideoStreaming') {
                log.info('Android Auto streaming: ' + JSON.stringify(v));   // 0.22.14: false with Android Auto on: only logged
                return;
            } else if (src === 'androidauto' && name === 'entryButtonVisibility') {
                // 0.22.14: {"main":true,"media":true,...} with Android Auto connected (the user's car, 11.12.2026) = a phone
                const on = !!(v && typeof v === 'object' && v.main === true);
                log.info('Android Auto entry button: ' + JSON.stringify(v).slice(0, 90));
                if (on === aaOn) return;
                aaOn = on;
            } else if (src === 'androidauto' && name === 'projectedGuidanceActive') {
                const on = v === true || v === 1 || v === 'true';
                log.info('Android Auto guiding: ' + JSON.stringify(v));
                if (on === aaGuiding) return;
                aaGuiding = on;
            } else if (src === 'guidance' && name === 'guidingProvider') {
                const on = /ANDROID|AAP/i.test(String(v));
                log.info('guiding provider: ' + String(v).slice(0, 40));
                if (on === aaProvider) return;
                aaProvider = on;
            } else return;
            const aa = aaGuiding || aaProvider;
            st.aa = aa; st.carplay = !!carplayOn; cardSync();
            phoneSeen(aa ? 'aa' : carplayOn ? 'carplay' : null);
            const phone = carplayOn === null && aaOn === null && !aa ? undefined : !!carplayOn || !!aaOn || aa;
            if (phone === st.phone) return;
            st.phone = phone;
            phoneSync();
        } });
        let dest = null, destAt = -Infinity;
        Promise.resolve().then(() => ctx.signals.watch(GUIDANCE, 'Main_Instance', {
            finalDestinationInfo: (v) => {
                dest = T.destinationOf(v); destAt = Date.now();
                const keys = v && typeof v === 'object' ? Object.keys(v).join(',') : '';
                if (keys && keys !== st.destKeys) { st.destKeys = keys; log.info('finalDestinationInfo: keys ' + keys); }
            },
        }, log)).catch((e) => log.warn('finalDestinationInfo: ' + e));

        // 0.18.0: the turn on the HUD (setting "HUD turn info", off by default; hud.js), with the theme on or off.
        // Its own cluster-render connection, made only while the setting is on.
        let hud = null, hudPanic = false, hudMode = settings.get('hud') || 'off', hudLine = '';
        const HUD_ETA_STALE_MS = 120000;     // an arrival time not renewed for this long is not shown
        function hudOn() { return (settings.get('hud') || 'off') !== 'off' && !hudPanic; }
        function hudEta() {
            // 0.31.3: one HUD setting (off / route / near): the arrival time always, size 150 %, not moved, white
            if (!directions.routing() || !dest || dest.travelS == null) return null;
            if (Date.now() - destAt > HUD_ETA_STALE_MS) return null;
            return { at: T.clockRO(Date.now() + dest.travelS * 1000, settings.get('etaFormat')), left: T.fmtLeft(dest.travelS) };
        }
        function hudTick() {
            try {
                if (!hudOn()) { if (hud) { hud.close(); hud = null; log.info('hud: off'); } st.hud = ''; return; }
                if (!hud) hud = Hud.create(log, { place: () => ({ dx: 0, dy: 0, scale: 1.5 }) });
                const v = directions.view(settings.get('hud') === 'near' ? 'near' : 'route');
                // on a BMW route without readable turns nav.js says to give way to BMW's own card
                const m = v.giveWay ? null : v.show, e = v.giveWay ? null : hudEta();
                hud.update(m, e, { palette: 'colour' });
                const line = hud.sampling() ? 'sample' : m ? nav.describe(m).replace(/ <\d+ chars>/, '') : v.giveWay ? 'left to BMW' : 'nothing';
                const core = line.replace(/ [\d.,]+ (km|m|mi|yd|ft)\b/, '');
                if (core !== hudLine) { hudLine = core; log.info('hud: ' + line + (e ? ' | arrival ' + e.at + ', ' + e.left : '')); }
                const hs = hud.status();
                st.hud = hs.absent ? 'HUD not found (retry in 5 min)' : (hs.connected ? 'connected' + (hs.target ? ', ' + hs.target : '') : 'connecting') + '   ' + (hs.shown ? line : '-');
            } catch (err) {
                log.warn('hud tick: ' + (err && err.stack || err));
            }
        }
        /** Settings changed: position / size moved, the sample for 10 s when it is switched on. */
        function hudSettings() {
            const mode = settings.get('hud') || 'off';
            if (mode !== hudMode) {
                const was = hudMode; hudMode = mode;
                log.info('hud: setting ' + mode);
                if (was === 'off' && mode !== 'off') { hudTick(); if (hud) hud.sample(); }
            }
            if (hud) hud.move();
        }
        setInterval(hudTick, 250);

        // 0.19.0: the car picture (car.js, setting "Car picture"): the BMW type code (VIN characters 4-7) read once, locally,
        // with read-only diagnostics, 45 s after the start; only the code is kept (dataDir/car.json), never the VIN
        const CAR_FILE = ctx.dataDir ? require('path').join(ctx.dataDir, 'car.json') : '';
        let carCode = (() => { try { return String(JSON.parse(fs.readFileSync(CAR_FILE, 'utf8')).code || ''); } catch (e) { return ''; } })();
        // 0.22.1: the car picture is off (the user, 11.12.2026): at 1100 x 522 RGBA (2.2 MB) cluster-render sometimes refused
        // it ("the service's pixel memory is full", right after the engine stopped, seen in the shared data since 0.20.1).
        // car.js / car_img.js and the theme's code stay for something else in its place.
        // 0.22.7: the type code is read again, for the fuel tank's size (layout.js TANKS, setting "Fuel tank size")
        const CAR_PICTURE = false;
        function carPic() { return CAR_PICTURE ? CarPic.pick(carCode) : null; }
        const tankL = () => L.tankSize(settings.get('tank'), carCode);
        function tankInfo() { st.carPic = 'tank ' + tankL() + ' l' + (carCode ? ' (' + carCode + ')' : ''); }
        function tankAgain() { tankInfo(); if (st.tankRaw) { st.tank = L.tankOf(st.tankRaw, tankL()); if (theme) theme.setTank(st.tank); } }
        tankInfo();
        if (!carCode) {
            const t0 = setTimeout(() => {
                Promise.resolve().then(async () => {
                    const { ReadOnlyDiag } = require('./kit/readonly-diag');
                    const link = new ReadOnlyDiag(ctx.signals, raw);
                    await link.init();
                    for (const ecu of [0x40, 0x12, 0x60]) {
                        let u = null;
                        try { u = await link.physical(ecu, 0x22, [0xF1, 0x90], 1500, (r) => r[0] === 0x62 && r[1] === 0xF1 && r[2] === 0x90); } catch (e) { u = null; }
                        const code = u && u.length >= 20 ? CarPic.codeOf(String.fromCharCode.apply(null, Array.from(u).slice(3, 20))) : '';
                        if (!code) continue;
                        carCode = code;
                        try { fs.writeFileSync(CAR_FILE, JSON.stringify({ code: code })); } catch (e) { log.warn('type code: ' + e); }
                        log.info('type code ' + code + ': tank ' + L.tankSize('auto', code) + ' l' + (L.TANKS[code] ? '' : ' (not in the table)'));
                        tankAgain();
                        if (theme) theme.setCar(carPic());
                        render();
                        return;
                    }
                    log.info('type code: none (no VIN answer)');
                }).catch((e) => log.warn('type code: diagnostics: ' + (e && e.message || e)));
            }, 45000);
            if (t0.unref) t0.unref();
        }

        // average consumption (B4) and range (B5): the on-board computer, read-only; re-read every 10 s (like Live Data). Raw value on screen
        let rawCons = '';
        Promise.resolve().then(() => ctx.signals.watch(KOMBI, '1', {
            statusBordcomputerAverage: (v) => {
                const s = (() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })();
                if (!rawCons) log.info('average consumption: first raw ' + String(s).slice(0, 400));
                rawCons = s;
                const m = v && typeof v === 'object' ? v.consumptionAverage1BC1 : v;
                // 0.22.17: the car's unit too (a 330e in Thailand sends km/l); logged when it changes
                const cu = v && typeof v === 'object' ? v.statusUnitOfMeasurementConsumptionBC : undefined;
                if (String(cu) !== st.consUnit) { st.consUnit = String(cu); log.info('average consumption: unit ' + st.consUnit + ' (' + (L.bcUnitOf(v) || 'none') + ')'); }
                st.consRaw = 'raw ' + String(m == null ? '-' : m).slice(0, 12) + ' ' + String(cu == null ? '' : cu).replace('VERBRAUCH_IN_', '').slice(0, 24);
                st.consAvg = L.bcAvgOf(v);
                st.avgSpeed = L.avgSpeedOf(v);
                if (theme) { theme.setCons(st.consAvg, null); theme.setAvgSpeed(st.avgSpeed); }
            },
            // remaining range (B5), km
            statusRangeTankStatus: (v) => {
                if (st.range === undefined) {
                    const s = (() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })();
                    log.info('range: first raw ' + String(s).slice(0, 600));
                }
                evFields(v);
                st.range = L.rangeOf(v);
                st.tankRaw = v; st.tank = L.tankOf(v, tankL());
                if (theme) { theme.setRange(st.range); theme.setTank(st.tank); }
            },
        }, log, { pollMs: 10000 })).catch((e) => log.warn('consumption: ' + e));

        // 0.8.18: now playing (the iDrive texts), progress, volume; the cover from a file (coverTick)
        const media = { preset: null, seen: {}, seenN: 0, menu: null, player: null, title: null, trackAt: Date.now(), first: true, key: '', img: null, fails: 0 };
        function mediaMeta() {
            const m = M.metaOf(media.menu, media.player);
            if (m.id !== media.title) {
                const was = media.title;
                media.title = m.id;   // 0.22.15: the raw lines (a title in Chinese / Korean cleans to less)
                media.trackAt = Date.now();
                log.info('media: ' + (m.show ? (m.radio ? 'radio ' : '') + m.title.slice(0, 60) : 'nothing'));
                // 0.8.25: for radio, also the raw lines (the station name may come on any of them)
                if (m.radio) log.info('media radio: ' + ['firstLineText', 'secondLineText', 'thirdLineText'].map((k) => k[0] + '=' + JSON.stringify(String((media.menu || {})[k] || '').slice(0, 40))).join(' '));
                media.seen = {}; media.seenN = 0;
                // new track: drop the old cover until its own arrives (the first one, at startup, is taken anyway)
                if (was !== null && (media.img || media.logo)) { media.img = null; media.logo = null; if (theme) theme.setCover(null); }
                if (was !== null) media.first = false;
                media.fails = 0;   // 0.8.23: a broken file no longer stops covers for the whole trip
                // 0.8.25: the station's preset image (data/radio/ -> radio_img.js), by name, then by frequency
                media.preset = null;
                const p = m.radio ? RF.find(require('./radio_img'), m.title, m.freq) : null;
                if (p) {
                    try {
                        // 0.8.27: cover and / or logo (logo on the card, faded cover on the right)
                        const un = (o) => (o ? { width: o.w, height: o.h, data: require('zlib').inflateSync(Buffer.from(o.d, 'base64')) } : null);
                        const img = un(p.cover), logo = un(p.logo);
                        media.preset = p.file; media.img = img; media.logo = logo;
                        if (theme) theme.setCover(img, logo);
                        log.info('cover (radio, preset): ' + p.file);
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
        }, log)).catch((e) => log.warn('volume: ' + e));
        // 0.22.13: the Android Auto cover. Android Auto writes none to /var/cache/mediaramdisk (a user, 11.12.2026); its
        // player interface (AndroidAutoProjectedMediaPlayer.currentItemMetadata, in the unit's catalog) may carry it. The
        // value's shape is logged once per kind (keys, types, sizes; no texts), and a JPEG / PNG found in it is the cover.
        const AA_MP = ['de.bmw.infotainment.sdi.aap.androidautoprojectedmediaplayer.AndroidAutoProjectedMediaPlayer'];
        function aaShape(v, depth) {
            if (v === null || v === undefined) return String(v);
            if (Buffer.isBuffer(v) || ArrayBuffer.isView(v)) return 'bytes[' + v.length + ']';
            if (Array.isArray(v)) return v.length > 16 && typeof v[0] === 'number' ? 'nums[' + v.length + ']' : '[' + v.length + ']' + (v.length && depth < 3 ? aaShape(v[0], depth + 1) : '');
            if (typeof v === 'object') return depth >= 3 ? '{..}' : '{' + Object.keys(v).slice(0, 20).map((k) => k + ':' + aaShape(v[k], depth + 1)).join(',') + '}';
            if (typeof v === 'string') return 'str' + v.length + (/^(\/|file:|content:|https?:)/.test(v) ? '(' + v.slice(0, 48) + ')' : '');
            return typeof v;
        }
        function aaImage(v, depth) {
            if (v === null || v === undefined || depth > 4) return null;
            let b = null;
            if (Buffer.isBuffer(v)) b = v;
            else if (ArrayBuffer.isView(v)) b = Buffer.from(v.buffer, v.byteOffset, v.byteLength);
            else if (Array.isArray(v) && v.length > 500 && typeof v[0] === 'number') b = Buffer.from(v);
            if (b) return b.length > 500 && ((b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50)) ? { buf: b } : null;
            if (typeof v === 'string' && /^(\/|file:\/\/)/.test(v) && /\.(jpe?g|png)$/i.test(v)) return { path: v.replace(/^file:\/\//, '') };
            if (typeof v === 'object') for (const k of Object.keys(v)) { const r = aaImage(v[k], depth + 1); if (r) return r; }
            return null;
        }
        /** 0.34.5: the first string under the key k (songName) in Android Auto's metadata, lower case, or ''. */
        function aaText(v, k, depth) {
            if (!v || typeof v !== 'object' || depth > 4) return '';
            if (typeof v[k] === 'string') return v[k].trim().toLowerCase();
            for (const q of Object.keys(v)) { const r = aaText(v[q], k, depth + 1); if (r) return r; }
            return '';
        }
        /** 0.34.5: Android Auto's cover is for the track shown (by its song name), however late iDrive's title came. */
        function aaSameSong(m) {
            const a = media.aaSong, t = String((m && (m.song || m.title)) || '').trim().toLowerCase();
            return !!(a && t && (t === a || t.indexOf(a) >= 0 || a.indexOf(t) >= 0));
        }
        function aaCover(v) {
            try {
                const shape = aaShape(v, 0).slice(0, 600);
                if (shape !== media.aaShape) { media.aaShape = shape; log.info('Android Auto media: ' + shape); }
                const f = aaImage(v, 0);
                if (!f) return;
                const buf = f.buf || fs.readFileSync(f.path);
                const key = buf.length + ':' + buf.slice(-16).toString('hex');
                if (key === media.aaKey) return;
                media.aaKey = key;
                const img = J.decode(buf);
                media.aaImg = img; media.aaAt = Date.now();
                // 0.34.5: the song it belongs to (to keep it when iDrive's title comes later than 5 s, at startup)
                media.aaSong = aaText(v, 'songName', 0);
                media.img = img; media.logo = null; media.key = 'aa ' + key;
                if (theme) theme.setCover(img);
                st.cover = 'Android Auto ' + img.width + 'x' + img.height;
                log.info('cover (Android Auto): ' + img.width + 'x' + img.height + (f.path ? ' from ' + f.path.split('/').pop() : ''));
            } catch (e) { log.info('Android Auto cover: ' + String(e && e.message || e).slice(0, 100)); }
        }
        (function aaWatch() {
            let inst = '*';
            try {
                const db = JSON.parse(fs.readFileSync('/etc/oap/someip/someip-interfaces.json', 'utf8'));
                const ids = db && db.instanceIDs;
                AA_MP.forEach((i) => { const o = ids && ids[i]; if (o && typeof o === 'object' && inst === '*') inst = Object.keys(o)[0] || '*'; });
            } catch (e) { /* no catalog: '*' */ }
            AA_MP.forEach((iface) => {
                Promise.resolve().then(() => ctx.signals.watch(iface, inst, { currentItemMetadata: aaCover }, null)).then((res) => {
                    if (res && !res.error) log.info('Android Auto media: watching ' + iface.split('.').slice(-2).join('.') + ' / ' + inst);
                }).catch(() => { /* not this name */ });
            });
        })();
        /**
         * Every 2 s, while something plays: the newest cover, if it belongs to the current track, decoded once. 0.8.21: also
         * for radio (the station logo, if iDrive writes it there too), but only a file that appeared after the station
         * changed (otherwise it would be the cover of the last track from the phone). A new non-jpg file is logged once.
         */
        function coverTick() {
            const m = st.media;
            if (media.preset) st.cover = 'radio preset ' + media.preset;
            if (!m || !m.show || media.fails > 5 || media.preset) return;
            // 0.22.13: Android Auto's cover, if it came with this track (its metadata may arrive before the title changes)
            if (media.aaImg && (media.aaAt >= media.trackAt - 5000 || aaSameSong(m))) {
                if (!media.img) { media.img = media.aaImg; if (theme) theme.setCover(media.aaImg); }
                st.cover = 'Android Auto ' + media.aaImg.width + 'x' + media.aaImg.height;
                return;
            }
            const anyF = M.newestCover(fs, null, true);
            // 0.21.0: what the cover search sees, on the status screen (Android Auto showed no cover, a user 11.12.2026)
            const age = (f) => Math.round((Date.now() - f.mtime) / 1000) + ' s';
            if (!media.img) st.cover = 'none (covers/: ' + (anyF ? anyF.path.split('/').pop().slice(0, 28) + ', ' + age(anyF) + ' old' : 'empty') + ')';
            if (anyF && !/\.(jpe?g|png)$/i.test(anyF.path) && anyF.path !== media.other && anyF.mtime >= media.trackAt - 5000) {
                media.other = anyF.path;
                log.info('cover: new file ' + anyF.path.split('/').pop() + ' ' + anyF.size + ' B (not jpg/png, not shown)' + (m.radio ? ' - radio' : ''));
            }
            if (anyF && !/\.(jpe?g|png)$/i.test(anyF.path) && !media.img) st.cover = anyF.path.split('/').pop().slice(0, 28) + ' ' + anyF.size + ' B, not jpg/png';
            let c = M.newestCover(fs);
            // 0.8.25: for radio, the station image may be elsewhere in /var/cache/mediaramdisk: new files from
            // after the station change are logged (at most 8), and a jpg/png image from there is used.
            // 0.21.0: for any source when covers/ has nothing for this track (Android Auto: no cover, a user 11.12.2026)
            if (m.radio || !c || c.mtime < media.trackAt - 5000) {
                const nf = M.newFiles(fs, '/var/cache/mediaramdisk', media.trackAt - 5000, 2);
                nf.forEach((f) => {
                    if (media.seen[f.path] || media.seenN >= 8) return;
                    media.seen[f.path] = true; media.seenN++;
                    log.info((m.radio ? 'radio' : 'media') + ': new file ' + f.path + ' ' + f.size + ' B');
                });
                const im = nf.filter((f) => /\.(jpe?g|png)$/i.test(f.path) && f.size > 500)[0];
                if (im && (!c || im.mtime > c.mtime)) c = im;
            }
            if (!c) return;
            const key = c.path + ' ' + c.mtime;
            if (key === media.key) return;
            if ((m.radio || !media.first) && c.mtime < media.trackAt - 5000) return;   // from the previous track (station)
            media.key = key;
            try {
                const t0 = Date.now(), img = J.decode(fs.readFileSync(c.path));
                media.img = img; media.logo = null;
                if (theme) theme.setCover(img);
                log.info('cover' + (m.radio ? ' (radio)' : '') + ': ' + c.path.split('/').pop() + ' ' + img.width + 'x' + img.height + ', ' + (Date.now() - t0) + ' ms');
                st.cover = c.path.replace('/var/cache/mediaramdisk/', '').slice(-40) + ' ' + img.width + 'x' + img.height;
            } catch (e) { media.fails++; log.warn('cover ' + c.path.split('/').pop() + ': ' + (e && e.message || e)); st.cover = 'error ' + c.path.split('/').pop().slice(0, 24) + ': ' + String(e && e.message || e).slice(0, 30); }
        }

        // 0.3.8: the ResetLogic subscription, as in 0.2.1 (with it there was no black square on the right; in 0.3.0 it was
        // removed and the square appeared). 0.22.17: logged in full, then on change (at most every 30 s, 40 times): a 330e
        // plug-in hybrid sends consumptionCombustionCurrent* / consumptionElectricCurrent* here, maybe its instant value.
        const rlSeen = {}, rlLast = {}, rlAt = {};
        let rlN = 0;
        const onRl = (k) => (v) => {
            const s = String((() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })());
            const now = Date.now();
            if (!rlSeen[k]) { rlSeen[k] = true; rlLast[k] = s; rlAt[k] = now; log.info('ResetLogic ' + k + ': ' + s.slice(0, 500)); return; }
            if (s === rlLast[k] || now - rlAt[k] < 30000 || rlN >= 40) return;
            rlLast[k] = s; rlAt[k] = now; rlN++;
            log.info('ResetLogic ' + k + ' now (' + (st.speed == null ? '-' : Math.round(st.speed)) + ' km/h): ' + s.slice(0, 500));
        };
        Promise.resolve().then(() => ctx.signals.watch(RESETLOGIC, '1', {
            averageConsumption: onRl('avg'),
            currentConsumption: onRl('cur'),
        }, log)).catch((e) => log.warn('ResetLogic: ' + e));

        // 0.8.0: the BC button on the stalk (bit 64 of operationColumnStalks) cycles the circle: pressure -> consumption ->
        // hidden. Tyre pressure (TPMS) only for the circle. Both only with the "BC button" setting on: if the
        // black square comes back (as with the 0.3.0 subscriptions), the setting turns them off without a new version.
        let bcSubs = [], bcPrev = 0, bcHideT = null;
        // 0.8.5: instant consumption in the circle, from the injection counter (L.FuelFlow); km since start for the log
        const flow = new L.FuelFlow();
        let flowKm = 0, flowT = 0, flowLog = 0, flowWarned = false;
        function flowTick(now) {
            if (flowT && st.speed != null) flowKm += st.speed * (now - flowT) / 3600000;
            flowT = now;
            // 0.22.17: a 330e (plug-in hybrid) showed no instant consumption: its counter may not count, or it drove
            // on electricity. Once per start, a warning (with the log before it, if data sharing is on)
            if (!flowWarned && flow.last && flowKm > 3 && flow.total === 0) {
                flowWarned = true;
                log.warn('instant consumption: the injection counter did not move in ' + flowKm.toFixed(1) + ' km (last raw ' +
                    (flow.last ? flow.last.raw : '-') + ', BC average ' + (st.consAvg == null ? '-' : st.consAvg) + ', ' + T.ascii(st.consRaw) + ')');
            }
            st.inst = L.instCons(flow.lph(now), st.speed);
            if (theme) theme.setInstCons(st.inst);
            if (flow.last && now - flowLog >= 60000) {
                flowLog = now;
                const l = flow.total * flow.k / 3600;
                log.info('instant consumption: ' + (flow.rate == null ? '-' : flow.rate.toFixed(1)) + ' steps/s, ' + L.fmtInst(st.inst) +
                    '; since start ' + flow.total + ' steps, ' + flowKm.toFixed(1) + ' km -> ' + (flowKm > 1 ? (l / flowKm * 100).toFixed(1) : '-') +
                    ' l/100 (scale ' + flow.k + '); BC average ' + (st.consAvg == null ? '-' : st.consAvg));
            }
        }
        const bcOn = () => settings.get('bc') !== 'off';
        function bcPress() {
            // 0.8.19: 4 steps - music (the media card), pressure, consumption, nothing
            // 0.30.0: card "None" (the song always under the speed): 3 steps - nothing, consumption, pressure
            // 0.36.0: G: on / off of the tyre card, hidden by itself after BC_TYRE_MS
            const seq = theme && theme.g ? [0, 1] : theme && theme.noCard ? [0, 2, 1] : [0, 1, 2, 3];
            st.bc = seq[(seq.indexOf(st.bc) + 1) % seq.length]; st.bcN++;
            log.info('BC pressed: ' + BC_NAMES[st.bc]);
            if (theme) theme.setBc(st.bc);
            if (bcHideT) { clearTimeout(bcHideT); bcHideT = null; }
            if (theme && theme.g && st.bc === 1) {
                bcHideT = setTimeout(() => {
                    bcHideT = null;
                    if (st.bc !== 1 || !theme || !theme.g) return;
                    st.bc = 0; theme.setBc(0); render();
                }, BC_TYRE_MS);
            }
            render();
        }
        // 0.20.8: the pressure as the car sends it, on the status screen when we can't read it (a car showing psi: all
        // four "--", the user 11.12.2026): the 4 values, or the keys when the expected ones are missing
        function tyreRaw(v, pre) {
            if (!v || typeof v !== 'object') return String(v).slice(0, 16);
            const ks = ['FLH', 'FRH', 'RLH', 'RRH'];
            if (ks.some((k) => v[pre + k] !== undefined)) return ks.map((k) => String(v[pre + k])).join('/');
            return Object.keys(v).slice(0, 3).join(',').slice(0, 40);
        }
        function bcSync() {
            if (bcOn() && !bcSubs.length) {
                bcSubs.push(Promise.resolve().then(() => ctx.signals.watch(LIGHT, '1', {
                    IndicatorSteeringColumn: (v) => {
                        const n = Number(v && typeof v === 'object' ? v.operationColumnStalks : v) || 0, on = n & BC_BIT;
                        if (on && !bcPrev) bcPress();
                        bcPrev = on;
                    },
                }, log)).catch((e) => { log.warn('stalk: ' + e); return null; }));
                bcSubs.push(Promise.resolve().then(() => ctx.signals.watch(TPMS, '1', {
                    statusTyrePressure: (v) => { logFirst('pressure', v); st.tyreRaw = tyreRaw(v, 'actualValuePressureTyre'); st.tyres = L.tyresOf(v, 'actualValuePressureTyre'); if (theme) theme.setTyres(st.tyres, null); },
                    statusTargetTyrePressure: (v) => { logFirst('target pressure', v); st.targetRaw = tyreRaw(v, 'targetPressureTyre'); st.target = L.tyresOf(v, 'targetPressureTyre'); if (theme) theme.setTyres(null, st.target); },
                    statusTyreTemperature: (v) => {
                        st.tyreTemps = L.tyreTemperaturesOf(v);
                        if (theme) theme.setTyres(null, null, st.tyreTemps);
                    },
                }, log)).catch((e) => { log.warn('TPMS: ' + e); return null; }));
                bcSubs.push(Promise.resolve().then(() => ctx.signals.watch(CDS2, '1', {
                    statusInjectionVolume: (v) => { logFirst('injection', v); flow.feed(v && typeof v === 'object' ? v.injectionVolumeFuelEngine : v, Date.now()); },
                }, log)).catch((e) => { log.warn('injection: ' + e); return null; }));
            } else if (!bcOn() && bcSubs.length) {
                bcSubs.splice(0).forEach((p) => p.then((r) => r && r.shutdown && r.shutdown()).catch(() => {}));
                st.bc = 0; bcPrev = 0;
                if (theme) theme.setBc(0);
            }
        }

        // gear and mode are no longer read (0.3.4): not shown since 0.3.2, and since they were read (0.3.0) a black
        // square appeared on the right that disappears while the gear changes


        // 0.9.0: the car's warnings (Check Control) on the theme: our panel covers the BMW message, so we draw it ourselves,
        // discreetly, between the date and the bottom row (Figma 119:2). warn.js picks what is shown; always read (even with the theme off)
        const ccw = new Warn();
        st.ccSeen = null; st.warnTxt = '';
        // 0.16.0: which of the three answered, and why not (seen in the car: "no answer"), on the status screen
        st.cc = { list: false, names: false, fresh: false, err: '', gone: '' };
        // what the build left out because this unit's catalog does not have it (kit/missing-interfaces.json)
        (() => {
            let miss = {};
            try { miss = JSON.parse(fs.readFileSync(require('path').join(__dirname, 'kit', 'missing-interfaces.json'), 'utf8')); } catch (e) { miss = {}; }
            Object.keys(miss).forEach((k) => {
                log.warn('not on this unit: ' + k);
                if (/checkcontrol|KombiInterface_2/.test(k)) st.cc.gone += (st.cc.gone ? '; ' : '') + k.replace(/^de\.bmw\.infotainment\./, '');
            });
        })();
        Promise.resolve().then(() => ctx.signals.watch(CCM, '1', {
            basicList: (v) => { logFirst('check control', v); st.cc.list = true; st.ccSeen = ccw.basicList(v); warnSync(); },
        }, log)).catch((e) => { st.cc.err = 'list: ' + (e && e.message || e); log.warn('check control: ' + e); });
        Promise.resolve().then(() => ctx.signals.watch(KOMBI2, '1', {
            ccList: (v) => { logFirst('ccList', v); st.cc.names = true; ccw.ccList(v); warnSync(); },
            newCCMessage: (v) => { logFirst('new message', v); st.cc.fresh = true; ccw.newMessage(v); warnSync(); },
        }, log)).catch((e) => { st.cc.err = 'names: ' + (e && e.message || e); log.warn('ccList: ' + e); });
        // no list a minute after the start: said once in the log (a warning: with Data sharing on it reaches the developer)
        setTimeout(() => { if (!st.cc.list) log.warn('check control: no basicList after 60 s (names ' + (st.cc.names ? 'yes' : 'no') + ', new ' + (st.cc.fresh ? 'yes' : 'no') + ')'); }, 60000).unref();
        // 0.19.4: an open door (not a Check Control message on this car): the doors signal, written on the same row
        let doorsOpen = [], doorsKnown = false, leaving = false;
        Promise.resolve().then(() => ctx.signals.watch(DOORS_IF, '1', {
            CentralLockingSystemAndPanelStatus: (v) => {
                doorsKnown = true;
                if (!firstRaw.doors) { firstRaw.doors = true; log.info('doors: first raw ' + String((() => { try { return JSON.stringify(v); } catch (e) { return String(v); } })()).slice(0, 700)); }
                const d = Doors.openOf(v);
                if (d.join() !== doorsOpen.join()) { doorsOpen = d; log.info('doors open: ' + (d.join(', ') || 'none')); warnSync(); }
            },
        }, log)).catch((e) => log.warn('doors: ' + (e && e.message || e)));
        function warnSync() {
            let w = ccw.view();
            const dt = Doors.textOf(doorsOpen, tr);
            if (dt && !(w && w.level === 'red')) w = { level: 'yellow', text: dt, fresh: true, more: w ? 1 + (w.more || 0) : 0, door: true, cc: w };
            if (theme) theme.setDoorText(dt);
            const txt = w ? w.level + (w.fresh ? ' new' : '') + ': ' + w.text + (w.more ? ' +' + w.more : '') : '';
            if (txt !== st.warnTxt) { st.warnTxt = txt; log.info(txt ? 'warning: ' + txt : 'no warnings'); render(); }
            if (theme) theme.setWarn(w);
        }
        setInterval(warnSync, 1000);

        // 0.28.0: B8's sharp map: its map layout registered with Maps on cluster once per start (kept by it while this
        // app is installed; the phone takes it at its next connection). Without Maps on cluster, or an older one: logged
        let layoutsDone = false;
        function registerLayouts() {
            if (layoutsDone) return;
            layoutsDone = true;
            try {
                MapLayouts.register(L.APP_ID, L.mapLayouts(), (err) => {
                    log.info(err ? 'map layouts: not registered: ' + err.message : 'map layouts: registered (' + L.mapLayouts().map((l) => l.name + ' ' + l.w + 'x' + l.h).join(', ') + '; the phone takes them at its next connection)');
                });
            } catch (e) { log.warn('map layouts: ' + e.message); }
        }

        function startTheme() {
            if (theme) return;
            registerLayouts();
            try {
                cr = new ClusterRender(ctx.spec.id, SOCKET);
                // 0.24.0: setting "Layout": B8 (default) or the two circles (circles.js)
                // 0.31.3: B8 only (the setting "Layout" is gone; circles.js / one.js stay, unused)
                const Cls = Theme;
                theme = new Cls(cr, { log: log, units: settings.get('units') || 'metric', pressure: settings.get('pressure'), tyreTemperature: settings.get('tyreTemperature'), cons: settings.get('cons'), lang: lang(), car: carPic(), mapStyle: mapStyleOf(), cardStyle: settings.get('cardStyle'), sharpMap: settings.get('sharpMap'), gPhone: lastPhone() }).build();
                theme.setCons(st.consAvg);
                theme.setRange(st.range == null ? null : st.range);
                theme.setTank(st.tank);
                theme.setTemps(st.ext, st.oil);
                theme.setAvgSpeed(st.avgSpeed);
                theme.setTyres(st.tyres, st.target, st.tyreTemps);
                if (theme.g && st.bc > 1) st.bc = 0;   // 0.36.0: G has only the tyre card
                theme.setBc(st.bc);
                theme.setSide(side.view(Date.now()));
                theme.setSoc(socSeen());
                phoneSync();
                cardSync();
                warnSync();
                if (st.media) { theme.setMedia(st.media); theme.setProgress(st.progress || null); if (media.img || media.logo) theme.setCover(media.img, media.logo); }
            } catch (e) {
                st.err = String(e && e.message || e).slice(0, 120);
                log.error('theme did not start: ' + (e && e.stack || e));
                cr = null; theme = null;
                return;
            }
            st.on = true; st.err = ''; st.map = ''; st.quarantine = '';
            cr.on('ready', () => { st.ready = true; st.texts = !!cr.texts; st.cuts = !!cr.cuts; log.info('cluster-render: connected (text ' + st.texts + ', cutout ' + st.cuts + ')'); render(); });
            cr.on('disconnected', () => { st.ready = false; log.warn('cluster-render: connection closed'); render(); });
            cr.on('refused', (op, ref, reason) => log.warn('cluster-render refused ' + op + ' (' + ref + '): ' + reason));
            theme.on('hosting', (h) => { st.map = h.state + (h.reason ? ' (' + h.reason + ')' : ''); render(); });
            // 0.22.4: in the log too (issue #1: whether the window opened could not be told from a QR log)
            theme.on('window', (open) => { st.map = open ? 'in panel' : 'gone'; log.info('map window: ' + (open ? 'open' : 'closed')); render(); });
            theme.on('quarantine', (r) => { st.quarantine = r; render(); });
            cr.connect();
            let n = 0;
            timer = setInterval(() => {
                if (!theme) return;     // stopped in the meantime
                // 0.8.36: car ready to drive (8 start, 10 READY, also with the engine stopped by Start/Stop); otherwise the map closes
                const cond = car.data().condition, drive = cond === undefined ? undefined : cond === 8 || cond === 10;
                if (drive !== st.drive) { st.drive = drive; log.info('car state: ' + cond + (drive === false ? ' (map closed)' : '')); }
                trip.ready(drive, Date.now());
                // 0.24.0: the drive so far, in the circles' on-board computer
                if (theme.setDrive) theme.setDrive(trip.cur ? { km: trip.cur.km, min: (Date.now() - trip.cur.t0) / 60000 } : null);
                if (drive === false) theme.setTrip(trip.last ? { km: trip.last.km, min: trip.last.min, cons: st.consAvg } : null);
                // 0.20.4: engine off, the map stays until a door opens (the user: "only when I open the door"); then the
                // window closes and the car picture comes. Without the doors signal: as before, at the engine off
                if (drive !== false) leaving = false;
                else if (!doorsKnown || doorsOpen.some((x) => x === 'FL' || x === 'FR' || x === 'RL' || x === 'RR')) leaving = true;
                if (leaving !== st.leaving) { st.leaving = leaving; if (leaving) log.info('engine off and a door opened: map closed'); }
                // 0.22.12: "With a phone, engine off too": a phone connected keeps the map with the engine off and a door open
                const phoneKeeps = settings.get('mapwin') === 'phoneoff' && st.phone === true;
                theme.setReady(phoneKeeps ? true : drive === false && !leaving ? true : drive);
                theme.tick();
                theme.setSide(side.view(Date.now()));
                if (n % 4 === 0 && bcOn()) flowTick(Date.now());
                if (n % 8 === 0) coverTick();
                if (++n % 2) return;     // the card: twice per second
                const v = directions.view('route');
                const card = theme.setTurn(v.show, dest);
                st.card = v.show ? nav.describe(v.show).replace(/ <\d+ chars>/, '') : v.mismatch ? 'two phones: no arrow' : directions.routing() ? 'route without turns (Waze?)' : 'no route';
                if (card && card.eta) st.card += ' | arrival ' + card.eta + ', ' + card.left + (card.km ? ', ' + card.km : '');
            }, 250);
            log.info('theme started');
            labels();
        }

        function stopTheme() {
            if (!theme) return;
            clearInterval(timer); timer = null;
            try { theme.stop(); } catch (e) { log.warn('stop: ' + e); }
            theme = null; cr = null;
            st.on = false; st.ready = false; st.map = '';
            log.info('theme stopped');
            labels();
        }

        function labels() { if (ui) ui.text('BTN_TOGGLE', tr(consent() === 'ask' ? 'Yes, share' : st.on ? 'Stop theme' : 'Start theme')); render(); }

        process.on('exit', () => { try { stopTheme(); } catch (e) { /* exiting anyway */ } try { if (hud) hud.close(); } catch (e) { /* exiting anyway */ } });
        // "Stop all" from any kit app: the theme stops and the cluster goes back to the car
        if (ctx.onPanic) ctx.onPanic((on) => { hudPanic = on; if (on) { stopTheme(); if (hud) hud.hide(); } });

        // units or language changed in settings: theme rebuilt (only if it is on)
        const themeKey = () => String(settings.get('cardStyle')) + '|' + String(settings.get('sharpMap')) + '|' + mapStyleOf() + '|' + String(settings.get('units')) + '|' + String(settings.get('pressure')) + '|' + String(settings.get('tyreTemperature')) + '|' + String(settings.get('cons')) + '|' + lang();
        let lastKey = themeKey();
        let lastLimitMode = null;   // 0.32.0: set once limitMode exists (below)
        settings.onChange(() => {
            hudSettings();
            if (theme) theme.setCar(carPic());
            const k = themeKey();
            if (k !== lastKey) { lastKey = k; if (theme) { stopTheme(); startTheme(); } }
            // 0.22.6: the tank size changed: the percentage again from the last reading
            tankAgain();
            phoneSync();
            cardSync();
            bcSync();
            cameraSync();
            mapSync();
            // 0.32.0: the speed limit's mode changed: what was shown goes
            if (lastLimitMode !== null && limitMode() !== lastLimitMode) { shownLimit = ''; if (theme) theme.setLimit(0); }
            lastLimitMode = limitMode();
            sideSync();
            socSync();
            consentChanged();
            render();
        });

        // the traffic signs read by the front camera (only when it sees one): for data sharing, and since 0.22.0 a few of
        // them shown for some seconds (signs.js, setting "Traffic signs"). 0.8.7-0.8.33 drew the speed limit next to the
        // speed; removed, the camera does not read well enough (x5-termene's journal)
        let camSub = null;
        const camTypes = {}, signs = new Sg.Signs();
        // 0.22.16: off (the user: the camera reports stop / give way when the car is already at them, so they come too
        // late to be of use); signs.js, sign_img.js and the theme's code stay, the setting is gone
        const SIGNS = false;
        const signsOn = () => SIGNS && settings.get('signs') !== 'off';
        // 0.31.2: the speed limit the camera read, left of the speed (the user: "Hai sa punem pe cea citita de camera acum ..
        // si vedem daca o inlocuim pe parcurs" with the car's own limit); until the next limit sign or its end
        const LIMIT = true;
        let limitId = null;
        // 0.32.0: setting "Speed limit": 'map' (default) = the camera's signs combined with an offline OpenStreetMap map at the
        // car's position (map_limits.js), shown until the next value; 'camera' = 0.31.4 (each sign blinks, then goes); 'off'.
        // The position (MapControl.currentMapPosition) stays in memory only: never logged, stored or shared (README).
        const limitMode = () => { const m = settings.get('speedLimit'); return m === 'camera' || m === 'off' ? m : 'map'; };
        lastLimitMode = limitMode();
        let ML = null, mapLim = null, fusion = null, posAt = 0, posPrev = null, posFmt = '', mapSubs = null, shownLimit = '';
        function mapLoad() {
            if (mapLim) return true;
            try {
                ML = require('./map_limits');
                const data = require('./map_limits_data');
                mapLim = new ML.MapLimits(data); fusion = new ML.Fusion();
                log.info('limit: OSM map from ' + data.made + ', ' + Object.keys(data.tiles).length + ' tiles');
                return true;
            } catch (e) { log.warn('limit: no OSM map (' + e + ')'); ML = null; mapLim = null; fusion = null; return false; }
        }
        const posFresh = () => Date.now() - posAt < 10000;
        function limitApply(why) {
            if (!fusion || !theme) return;
            const v = fusion.value(), n = v.limit || 0, key = n + ' ' + (v.src || '');
            if (key === shownLimit && theme.limitN === n) return;
            shownLimit = key;
            log.info('limit: shown ' + (n || '-') + ' ' + (v.src || '') + (why ? ' (' + why + ')' : ''));
            theme.setLimit(n, true);
        }
        function onPosition(v) {
            const now = Date.now();
            if (now - posAt < 1000 || !mapLim) return;
            const num = (x) => (typeof x === 'number' ? x : (x && typeof x === 'object' ? Object.keys(x).map((k) => x[k]).filter((y) => typeof y === 'number')[0] : undefined));
            const g = ML.degrees(num(v && v.latitude), num(v && v.longitude));
            const fmt = g ? 'scale ' + g.scale : 'unknown format (' + typeof (v && v.latitude) + ')';
            if (fmt !== posFmt) { posFmt = fmt; log.info('limit: position ' + fmt); }
            if (!g) return;
            posAt = now;
            const m = posPrev ? ML.dist(posPrev.lat, posPrev.lon, g.lat, g.lon) : 0;
            posPrev = g;
            const r = mapLim.lookup(g.lat, g.lon);
            fusion.onMap(r, now, m);
            limitApply(r ? r.kind + (r.dist != null ? ' ' + r.dist + ' m' : '') : 'no road');
        }
        // 0.35.10: the OSM map (13 MB of JavaScript) is loaded MAP_DEFER_MS after the start, not with it: on the unit its
        // parsing holds the app up for seconds, and the cluster's pieces came late ("unele elemente se incarca mai greu")
        const MAP_DEFER_MS = 20000, mapT0 = Date.now();
        let mapDeferT = null;
        function mapSync() {
            const wantMap = LIMIT && limitMode() === 'map';
            if (wantMap && !mapLim && Date.now() - mapT0 < MAP_DEFER_MS) {
                if (!mapDeferT) { mapDeferT = setTimeout(() => { mapDeferT = null; try { mapSync(); } catch (e) { log.warn('limit: ' + e); } }, MAP_DEFER_MS - (Date.now() - mapT0)); if (mapDeferT.unref) mapDeferT.unref(); }
                return;
            }
            const want = wantMap && mapLoad();
            if (want && !mapSubs) {
                mapSubs = ['Main_Instance_01', 'Main_Instance_02'].map((inst) => Promise.resolve().then(() => ctx.signals.watch(MAP_CONTROL, inst, {
                    currentMapPosition: (v) => { try { onPosition(v); } catch (e) { log.warn('limit: ' + e); } },
                }, log)).catch((e) => { log.warn('map position: ' + e); return null; }));
            } else if (!want && mapSubs) {
                mapSubs.forEach((p) => p.then((r) => r && r.shutdown && r.shutdown()).catch(() => {}));
                mapSubs = null; posAt = 0; posPrev = null;
            }
        }
        function cameraSync() {
            const want = tel.on || signsOn() || LIMIT;
            if (want && !camSub) {
                camSub = Promise.resolve().then(() => ctx.signals.watch(CAMERA_SIGNS, '1', {
                    TrafficSignRecognitionFrontCamera: (v) => {
                        tel.camera(v, st.speed);
                        const sk = signsOn() ? signs.feed(v, Date.now()) : null;
                        if (sk) { log.info('sign shown: ' + sk + (st.speed == null ? '' : ' (speed ' + Math.round(st.speed) + ')')); if (theme) theme.showSign(sk); }
                        // every event with a limit (or its end), short, with each sign's position; other types once
                        const brief = L.signsBrief(v), n = L.limitOf(v);
                        // 0.31.4: only a sign seen now (a new id) shows the limit (it blinks, then goes); the camera repeats the
                        // same sign in the next events: ignored; the limit's end hides it at once
                        const mode = limitMode();
                        const ls = LIMIT && mode !== 'off' ? L.limitSeen(v) : undefined;
                        if (ls && (ls.n === 0 || ls.id !== limitId)) {
                            limitId = ls.id;
                            if (mode === 'map' && fusion && posFresh()) {
                                // 0.32.0: the sign goes through the fusion (junctions, side roads, motorway exits)
                                const r = fusion.onSign({ n: ls.n, end: ls.n === 0, side: null }, Date.now());
                                log.info('limit: sign ' + (ls.n || 'end') + ': ' + r);
                                limitApply('sign');
                            } else if (theme) theme.setLimit(ls.n);   // no map / no position: 0.31.4, blinks then goes
                        }
                        if (n !== undefined || /LIMIT|WITHDRAWAL/.test(brief)) log.info('camera: ' + brief.slice(0, 600) + '  (speed ' + (st.speed == null ? '-' : Math.round(st.speed)) + ')');
                        else L.signTypesOf(v).forEach((t) => { if (!camTypes[t]) { camTypes[t] = true; log.info('camera: new sign ' + brief.slice(0, 300)); } });
                    },
                }, log)).catch((e) => { log.warn('camera: ' + e); return null; });
            } else if (!want && camSub) {
                camSub.then((r) => r && r.shutdown && r.shutdown()).catch(() => {});
                camSub = null;
            }
        }

        bcSync();
        cameraSync();
        mapSync();

        // 0.23.0: the side camera window (side.js, setting "Side camera window", off by default): open while the left or
        // right signal is on, 0.5 s after (0.23.1); hazards never. With the setting off, no subscription
        const side = new SideCam.Side();
        let sideSub = null, sidePrev = null;
        const sideOn = () => false;   // 0.31.3: the setting "Side camera window" is gone (no picture yet); side.js stays
        function sideSync() {
            if (sideOn() && !sideSub) {
                sideSub = Promise.resolve().then(() => ctx.signals.watch(LIGHT, '1', {
                    StatusFunctionsIndicators: (v) => {
                        const d = SideCam.turnOf(v);
                        if (d !== sidePrev) { sidePrev = d; log.info('turn signal: ' + (d || 'off')); }
                        side.input(d, Date.now());
                        if (theme) theme.setSide(side.view(Date.now()));
                    },
                }, log)).catch((e) => { log.warn('turn signal: ' + e); return null; });
            } else if (!sideOn() && sideSub) {
                sideSub.then((r) => r && r.shutdown && r.shutdown()).catch(() => {});
                sideSub = null;
                side.input('both', Date.now());
                if (theme) theme.setSide(null);
            }
        }
        sideSync();

        // 0.23.2: a plug-in hybrid's battery charge (setting "Hybrid battery", off by default), in the consumption's place
        // on the bottom row. Read by the kit's eDrive app (idrive7-apps, from the Store; it reads the battery by
        // diagnosis): an app asks for it by keeping /tmp/mgu-edrive-wanted.json fresh ({ t, soc }), eDrive writes
        // /tmp/mgu-edrive.json ({ t, soc, ... }) every 10 s while asked, with its own screens closed too. No eDrive: nothing shown
        const EDRIVE = '/tmp/mgu-edrive.json', EDRIVE_WANTED = '/tmp/mgu-edrive-wanted.json', SOC_STALE_MS = 60000;
        let socTimer = null, soc = null, socSaid = '';
        const socOn = () => settings.get('hvSoc') === 'on';
        function socSeen() { return socOn() && soc && Date.now() - soc.t < SOC_STALE_MS ? soc.v : null; }
        function socTick() {
            const fs = require('fs');
            try { fs.writeFileSync(EDRIVE_WANTED, JSON.stringify({ t: Date.now(), soc: true }), { mode: 0o644 }); } catch (e) { /* another app's file: it asks too */ }
            let said;
            try {
                const x = JSON.parse(fs.readFileSync(EDRIVE, 'utf8'));
                if (x && typeof x.soc === 'number' && isFinite(x.soc) && typeof x.t === 'number') { soc = { v: x.soc, t: Math.min(x.t, Date.now()) }; said = 'read'; }
                else said = 'no charge in it';
            } catch (e) { said = e && e.code === 'ENOENT' ? 'none yet (is eDrive installed?)' : 'unreadable'; }
            if (said !== socSaid) { socSaid = said; log.info('hybrid battery: ' + said); }
            if (theme) theme.setSoc(socSeen());
        }
        function socSync() {
            if (socOn() && !socTimer) { socTimer = setInterval(socTick, 2000); socTick(); }
            else if (!socOn() && socTimer) { clearInterval(socTimer); socTimer = null; soc = null; if (theme) theme.setSoc(null); }
        }
        socSync();

        // 0.13.0: the VIN and the control units, once, 30 s after the start (read-only diagnostics); the outbox every minute
        let carTimer = null;
        function telSync() {
            if (!tel.on) { clearTimeout(carTimer); carTimer = null; return; }
            if (tel.car || carTimer) return;
            carTimer = setTimeout(() => {
                Promise.resolve().then(async () => {
                    const { ReadOnlyDiag } = require('./kit/readonly-diag');
                    const link = new ReadOnlyDiag(ctx.signals, raw);
                    await link.init();
                    await tel.readCar(link);
                }).catch((e) => log.warn('telemetry: diagnostics: ' + (e && e.message || e)));
            }, 30000);
            if (carTimer.unref) carTimer.unref();
        }
        let lastConsent = consent();
        telSync();
        const telTimer = setInterval(() => { try { tel.flush(false); } catch (e) { raw.warn('telemetry: ' + e); } }, 60000);
        if (telTimer.unref) telTimer.unref();
        process.on('exit', () => { try { tel.flush(true); } catch (e) { /* exiting anyway */ } });
        function consentChanged() {
            const c = consent();
            if (c === lastConsent) return;
            lastConsent = c;
            raw.info('data sharing: ' + c);
            if (c !== 'on') tel.forget();
            telSync(); cameraSync(); labels();
        }

        /** The driver's answer to the data sharing question. */
        function answer(c) { settings.set('telemetry', c, 'user'); consentChanged(); }

        /** 0.13.0: the question, at the first start (Figma 121:2, in English): what is sent and what never is. */
        function consentPage(cv, t) {
            const txt = t.text || '#ffffff', dim = t.dim || '#8a96a8';
            cv.text(tr('Help improve Cluster Threeads'), 60, 66, 42, txt, { literal: true, font: 'bold' });
            cv.text(tr('With your OK, the theme sends to its developer:'), 60, 116, 26, dim, { literal: true });
            ['the car\'s VIN and its control units (model, engine, software versions)',
                'traffic signs read by the camera, with their position relative to the car (no GPS)',
                'map and theme problems, with the app\'s log'].forEach((s, i) => cv.text('+  ' + tr(s), 80, 160 + i * 38, 26, txt, { literal: true }));
            cv.text(tr('Never sent:'), 60, 290, 26, dim, { literal: true });
            ['your location or destinations', 'music, radio, contacts', 'camera images'].forEach((s, i) => cv.text('-  ' + tr(s), 80, 330 + i * 34, 24, dim, { literal: true }));
            cv.text(tr('You can change it any time: Settings > Data sharing. The theme works either way.'), 60, 450, 22, dim, { literal: true });
            const B = [{ x: 960, label: 'Yes, share', c: 'on', fill: '#2f7de1' }, { x: 1260, label: 'No', c: 'off', fill: '#3a4250' }];
            B.forEach((b) => {
                if (cv.roundRect) cv.roundRect(b.x, 470, 280, 64, 32, b.fill);
                cv.text(tr(b.label), b.x + 140, 512, 28, '#ffffff', { literal: true, align: 'center' });
                if (cv.target) cv.target(b.x, 470, 280, 64, () => answer(b.c), 'consent-' + b.c, 32);
            });
        }

        /** 0.16.0: the reports waiting and what the sender tool last said (its telemetry/sender.json). */
        function senderLine() {
            const n = tel.outboxCount(), s = tel.senderStatus();
            // the unit's clock zone may not be the car's: how long ago, not the time
            const ago = (ms) => Math.max(0, Math.round((Date.now() - ms) / 60000)) + ' min ago';
            const last = s && s.last ? (s.last.status ? s.last.status : String(s.last.error || '').slice(0, 30)) + (s.last.at ? ' ' + ago(s.last.at) : '') : '';
            const tool = !s ? 'sender: none' : s.stale ? 'sender: not running' : 'sender: ' + String(s.state || '?').slice(0, 24) + (s.sent ? ', sent ' + s.sent : '') + (last ? ', last ' + last : '');
            return 'waiting ' + n + '   ' + T.ascii(tool);
        }

        function line(cv, t, y, label, value, color) {
            cv.text(label, 60, y, 34, t.dim || '#8a96a8', { literal: true });
            cv.text(value, 520, y, 34, color || t.text || '#ffffff', { literal: true });
        }

        async function render() {
            if (!screen) return;
            const t = screen.theme();
            const cv = screen.canvas(W, H).clear(t.bg);
            const ok = '#45c46b', warn = '#e5b83a', bad = '#e5534b';
            if (consent() === 'ask') { consentPage(cv, t); await ui.image('MAIN_GFX', cv); return; }
            cv.text(tr('Cluster theme'), 60, 70, 48, t.text || '#ffffff', { literal: true, font: 'bold' });
            cv.text(tr(st.on ? 'ON' : 'OFF'), W - 60, 70, 44, st.on ? ok : t.dim || '#8a96a8', { literal: true, font: 'bold', align: 'right' });
            const sock = (() => { try { return fs.existsSync(SOCKET); } catch (e) { return false; } })();
            line(cv, t, 140, 'cluster-render', !sock ? tr('missing (install Maps on cluster)') : !st.on ? tr('found') : st.ready ?
                'connected' + (st.texts ? '' : ', NO text (card hidden)') + (st.cuts ? '' : ', NO cutout') : tr('connecting...'),
            !sock ? bad : st.on && st.ready && st.texts && st.cuts ? ok : warn);
            line(cv, t, 195, tr('Map'), st.on ? tr(st.map) || tr('waiting for Maps on cluster') : '-', st.map === 'in panel' ? ok : warn);
            line(cv, t, 250, tr('Loop guard'), st.quarantine ? 'STOPPED BY SERVICE: ' + st.quarantine.slice(0, 60) : 'ok', st.quarantine ? bad : ok);
            // 0.15.0: the install id's first 8 characters, to ask for this install's data to be deleted (README, Data)
            const tid = tel.on ? tel.id() : tel.savedId();
            cv.text(tr('Data sharing: ') + tr(tel.on ? 'on' : 'off') + (tid ? '   id ' + tid.slice(0, 8) : '') + (tel.on ? '   ' + senderLine() : ''),
                W - 60, 250, 26, t.dim || '#8a96a8', { literal: true, align: 'right' });
            line(cv, t, 305, tr('Speed / rpm'), (st.speed == null ? '--' : Math.round(st.speed) + ' km/h') + '   ' + (st.rpm == null ? '--' : Math.round(st.rpm) + ' rpm'));
            line(cv, t, 360, tr('Guidance'), T.ascii(tr(st.card)).slice(0, 60));
            cv.text('cover: ' + (st.cover ? T.ascii(st.cover).slice(0, 60) : st.media && st.media.show ? 'looking' : 'nothing playing'), W - 60, 140, 26, t.dim || '#8a96a8', { literal: true, align: 'right' });
            const ccWhy = st.cc.gone ? 'not on this unit: ' + st.cc.gone : st.cc.err ? st.cc.err : 'list -  names ' + (st.cc.names ? 'ok' : '-') + '  new ' + (st.cc.fresh ? 'ok' : '-');
            cv.text('Check Control: ' + (st.ccSeen == null ? 'no answer (' + T.ascii(ccWhy).slice(0, 56) + ')' : ccw.active.size + ' active') + (st.warnTxt ? ' - ' + T.ascii(st.warnTxt).slice(0, 44) : ''),
                W - 60, 195, 26, st.warnTxt ? warn : t.dim || '#8a96a8', { literal: true, align: 'right' });
            cv.text('HUD: ' + (st.hud ? T.ascii(tr(st.hud)).slice(0, 48) : tr('off')), W - 60, 415, 26, st.hud ? t.text || '#ffffff' : t.dim || '#8a96a8', { literal: true, align: 'right' });
            line(cv, t, 415, tr('Destination (keys)'), st.destKeys ? T.ascii(st.destKeys).slice(0, 24) : tr('nothing yet'));
            cv.text(tr('outside ') + (st.ext == null ? '--' : L.fmtTemp(st.ext).replace('°', '') + ' C') + tr('   oil ') + (st.oil == null ? '--' : Math.round(st.oil) + ' C'),
                W - 60, 305, 26, t.dim || '#8a96a8', { literal: true, align: 'right' });
            line(cv, t, 470, tr('Range / consumption'), (st.range == null ? '--' : Math.round(st.range) + ' km') + (st.tank == null ? '' : ' (' + Math.round(st.tank) + '%)') + '   ' + (st.consAvg == null ? '--' : L.fmtCons(st.consAvg, null) + ' l/100 km'), null);
            const noTyres = st.tyreRaw && (!st.tyres || st.tyres.every((x) => x == null));
            cv.text(T.ascii(st.consRaw).slice(0, 52), W - 60, 470, 26, t.dim || '#8a96a8', { literal: true, align: 'right' });
            cv.text('BC: ' + (!bcOn() ? 'off' : BC_NAMES[st.bc] + ' (' + st.bcN + ' presses)') +
                (noTyres ? '   tyres raw ' + T.ascii(st.tyreRaw).slice(0, 24) + (st.targetRaw ? ' target ' + T.ascii(st.targetRaw).slice(0, 24) : '')
                    : st.tyres ? '   ' + st.tyres.map((x) => (x == null ? '--' : x.toFixed(1))).join(' ') + ' bar' : '') +
                (bcOn() && flow.last ? '   instant ' + L.fmtInst(st.inst) : ''),
                W - 60, 525, 26, t.dim || '#8a96a8', { literal: true, align: 'right' });
            line(cv, t, 525, tr('Version'), (ctx.spec.version || '-') + (st.carPic ? '   ' + st.carPic : '') + (st.err ? '   error: ' + T.ascii(st.err).slice(0, 50) : ''), st.err ? bad : null);
            await ui.image('MAIN_GFX', cv);
        }

        /** The app's screen opened: the status screen, the Start / Stop button. */
        function attach(c) {
            if (screen) return;
            screen = c; ui = c.ui;
            ui.onClick('BTN_TOGGLE', () => { if (consent() === 'ask') answer('on'); else if (theme) stopTheme(); else startTheme(); });
            ui.onVisible((name, on) => { if (name === 'MAIN' && on) render(); });
            c.loop('MAIN', 1, render);
            labels();
            render().catch((e) => log.warn('first frame: ' + e));
        }
        return { attach, startTheme, stopTheme, on: () => st.on };
}

mgu.run({
    background(bg) {
        const e = engine(bg);
        if (autoOn(bg.settings)) { bg.log.info('start with the car: on'); e.startTheme(); } else bg.log.info('start with the car: off');
        return e;
    },
    start(ctx) {
        // ctx.background: the engine from background() (null in safe mode; absent in the PC emulator)
        const e = ctx.background || engine(ctx);
        e.attach(ctx);
    },
});
