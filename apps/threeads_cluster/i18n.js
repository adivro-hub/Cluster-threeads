'use strict';
/**
 * 0.17.0: the language of the texts the app draws (setting "Language": English, default, or Romanian). 0.21.0: Thai,
 * on the cluster only (the cluster font is Noto Sans + Thai; the status screen uses the kit's fonts: English there).
 *
 *   tr(lang, text)   the English text in the language, or the English text when there is no translation
 *   days(lang)       the weekday names, Sunday first
 *
 * The kit's fonts (the app's screen) have no Romanian diacritics, so the Romanian texts are written without them. The settings' own
 * labels (app.json) are fixed at build time and stay in English; Check Control names come from the car, in the
 * iDrive language.
 */
const LANGS = ['en', 'ro', 'th'];

const RO = {
    // cluster
    'Connect your phone (CarPlay / Android Auto)': 'Conecteaza telefonul (CarPlay / Android Auto)',
    'Volume ': 'Volum ',
    // 0.24.0: the two circles layout (circles.js)
    'All tyres OK': 'Toate in regula',
    'Pressure differs': 'Presiune diferita',
    'Check the tyres': 'Verifica rotile',
    'drive': 'drum',
    'time': 'timp',
    'PRESSURE': 'PRESIUNE',
    'CONSUMPTION': 'CONSUM',
    'instant': 'instant',
    'avg speed': 'viteza medie',
    'l/100 km average': 'l/100 km mediu',
    'mpg average': 'mpg mediu',
    'km/l average': 'km/l mediu',
    'then': 'apoi',
    'Arrive at ': 'Ajungi la ',
    'at arrival': 'la sosire',   // 0.49.0: Circle's band, the range at arrival
    'in ': 'in ',          // 0.31.0: "in 35 min si 30 km" under the arrival time
    ' and ': ' si ',
    'Exit ': 'Iesirea ',
    'Stop': 'Oprire',
    'Destination': 'Destinatia',
    'Warning': 'Avertizare',
    // the app's screen
    'Start theme': 'Porneste tema',
    'Stop theme': 'Opreste tema',
    'Yes, share': 'Da, trimite',
    'No': 'Nu',
    'Cluster theme': 'Tema de cluster',
    'ON': 'PORNITA',
    'OFF': 'OPRITA',
    'Map': 'Harta',
    'Loop guard': 'Garda anti-bucla',
    'Speed / rpm': 'Viteza / turatia',
    'Guidance': 'Ghidare',
    'Destination (keys)': 'Destinatie (chei)',
    'nothing yet': 'nimic inca',
    'Range / consumption': 'Autonomie / consum',
    'Version': 'Versiune',
    'Data sharing: ': 'Trimitere date: ',
    'on': 'da',
    'off': 'nu',
    'outside ': 'afara ',
    '   oil ': '   ulei ',
    'missing (install Maps on cluster)': 'lipseste (instaleaza Maps on cluster)',
    'found': 'gasit',
    'connecting...': 'ma conectez...',
    'waiting for Maps on cluster': 'astept Maps on cluster',
    'in panel': 'in panel',
    'gone': 'plecata',
    'no route': 'fara ruta',
    'HUD not found (retry in 5 min)': 'HUD negasit (reincearca la 5 min)',
    'Last drive': 'Ultimul drum',
    'Low fuel': 'Rezerva de combustibil',
    'Risk of ice': 'Pericol de polei',
    'Driver door open': 'Usa sofer deschisa',
    'Passenger door open': 'Usa pasager deschisa',
    'Rear left door open': 'Usa spate stanga deschisa',
    'Rear right door open': 'Usa spate dreapta deschisa',
    'Tailgate open': 'Portbagaj deschis',
    'Bonnet open': 'Capota deschisa',
    'doors open': 'usi deschise',
    'Doors open': 'Usi deschise',
    // the data sharing question
    'Help improve Cluster Threeads': 'Ajuta la imbunatatirea Cluster Threeads',
    'With your OK, the theme sends to its developer:': 'Cu acordul tau, tema trimite dezvoltatorului:',
    'the car\'s VIN and its control units (model, engine, software versions)': 'VIN-ul masinii si modulele ei (model, motor, versiuni de software)',
    'traffic signs read by the camera, with their position relative to the car (no GPS)': 'indicatoarele citite de camera, cu pozitia fata de masina (fara GPS)',
    'map and theme problems, with the app\'s log': 'problemele hartii si ale temei, cu logul aplicatiei',
    'Never sent:': 'Nu se trimit niciodata:',
    'your location or destinations': 'locul unde esti sau destinatiile',
    'music, radio, contacts': 'muzica, radio, contacte',
    'camera images': 'imagini de la camere',
    'You can change it any time: Settings > Data sharing. The theme works either way.':
        'Poti schimba oricand: Setari > Data sharing. Tema merge oricum.',
};

// 0.21.0 (a user in Thailand, 11.12.2026): the texts drawn on the cluster; the status screen and the data sharing question
// stay in English (the kit's fonts have no Thai)
const TH = {
    'Connect your phone (CarPlay / Android Auto)': 'เชื่อมต่อโทรศัพท์ (CarPlay / Android Auto)',
    'Volume ': 'ระดับเสียง ',
    'All tyres OK': 'ยางปกติทั้งหมด',
    'Pressure differs': 'แรงดันลมยางไม่เท่ากัน',
    'Check the tyres': 'ตรวจสอบยาง',
    'drive': 'ระยะทาง',
    'time': 'เวลา',
    'PRESSURE': 'แรงดันลมยาง',
    'CONSUMPTION': 'อัตราสิ้นเปลือง',
    'instant': 'ขณะนี้',
    'avg speed': 'ความเร็วเฉลี่ย',
    'l/100 km average': 'l/100 km เฉลี่ย',
    'mpg average': 'mpg เฉลี่ย',
    'km/l average': 'km/l เฉลี่ย',
    'then': 'จากนั้น',
    'Exit ': 'ทางออก ',
    'Stop': 'จุดแวะ',
    'Destination': 'จุดหมาย',
    'Warning': 'คำเตือน',
    'Last drive': 'การขับขี่ล่าสุด',
    'Low fuel': 'น้ำมันเหลือน้อย',
    'Risk of ice': 'ระวังถนนลื่น',
    'Driver door open': 'ประตูคนขับเปิดอยู่',
    'Passenger door open': 'ประตูผู้โดยสารเปิดอยู่',
    'Rear left door open': 'ประตูหลังซ้ายเปิดอยู่',
    'Rear right door open': 'ประตูหลังขวาเปิดอยู่',
    'Tailgate open': 'ฝาท้ายเปิดอยู่',
    'Bonnet open': 'ฝากระโปรงหน้าเปิดอยู่',
    'doors open': 'ประตูเปิดอยู่',
    'Doors open': 'ประตูเปิดอยู่',
};

const DAYS = {
    en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    ro: ['Duminica', 'Luni', 'Marti', 'Miercuri', 'Joi', 'Vineri', 'Sambata'],
    th: ['วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ', 'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์'],
};

const of = (lang) => (LANGS.indexOf(lang) >= 0 ? lang : 'en');

function tr(lang, text) {
    const d = { ro: RO, th: TH }[of(lang)];
    return d && Object.prototype.hasOwnProperty.call(d, text) ? d[text] : text;
}

function days(lang) { return DAYS[of(lang)]; }

module.exports = { tr, days, of, LANGS, RO, TH };
