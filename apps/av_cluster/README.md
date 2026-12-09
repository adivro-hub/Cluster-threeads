# Cluster harta (`av_cluster`) – tema de cluster „hartă mare”

Clusterul X5-ului redesenat pe ținta `panel` a lui **cluster-render** (1920x720, tot clusterul, peste ceasurile BMW,
sub martorii de avarie): harta din **Maps on cluster** mare (o găzduim, n-o decodăm noi), viteza și turația mici,
iar ce e al mașinii (autonomia, ceasul, treapta, computerul de bord, martorii) rămâne desenat de mașină.

Design în Figma: https://www.figma.com/design/qlUA3eDNAonly4DCkcnEu1 (variantele A, B, B2, B3, B4a, **B4b**, plus planșa C cu zonele tehnice).
Varianta curentă: **B5** (din 0.3.0, după a doua probă în mașină):
- **harta pe ~2/3 din stânga, pe tot ecranul** (și peste zona BMW de jos, la cererea ta: limitele de viteză, mesajele
  Check Control și banda BMW nu se mai văd; martorii de avarie da). Fluxul e decupat spre dreapta, așa că mașina ajunge
  la x ~620, **la stânga camerei**. În B4 drumul (mijlocul hărții) cădea sub cameră și se vedea îngust;
- **marginea dreaptă e înclinată la 25°** (ca „/”, de la x 1440 sus la x 1104 jos), cu **dungile M** (albastru deschis,
  albastru închis, roșu) pe partea hărții, lipite de margine: negrul începe exact la ea;
- **turația pe margine:** o linie albă lângă dungi, pe hartă, care se umple de jos în sus (roșie peste 4400 rpm);
- **în stânga, centrat sus/jos, la aceeași distanță de margine ca viteza de cealaltă:** doar săgeata cu distanța
  („300 m”) și strada, benzile centrate sub ele;
- **în dreapta, pe negru:** viteza mare (fără unitate), singură, centrată sus/jos. Caseta ei începe la x 1440, după
  fereastra hărții (0.3.1). Treapta nu o arătăm: BMW desenează P / D jos, peste temă;
- **rândul de jos (y 648, la mărimea lui P al BMW), același font și aceeași culoare:** în stânga ora sosirii, timpul și km rămași
  („14:58   26 min   18 km”), în dreapta autonomia, turația în mii și consumul mediu („611 km   2.2   7.4 l”, fără mod: BMW îl scrie jos, cu P,
  `KombiIF.statusRangeTankStatus.range` și `statusBordcomputerAverage`, ca Live Data). Ce lipsește e sărit.
  Harta nu are margine (contur, umbră) jos și în stânga.

B4 (desenată de tine în Figma, B4b) rămâne în setări: viteza, turația și consumul în stânga, cardul în dreapta,
harta pe toată lățimea până la y 568.

B2 și B3 rămân în setări. Fereastra computerului de bord BMW e acum unde îl desenează mașina (în mijlocul
turometrului, 1150,190 320x320), iar cardul lor stă sub cameră, spre stânga.

**Prima probă în mașină (07.12.2026, v0.1.0, B3):** tema pornește, harta pe toată lățimea, eticheta vitezei și
banda BMW de jos se văd. Probleme, rezolvate în 0.2.0: cardul de viraj stătea sub camera șoferului; fereastra
computerului de bord arăta turometrul (era jos în dreapta, computerul de bord e mai sus); harta acoperea limitele de
viteză și mesajele BMW de deasupra benzii.

**A doua probă în mașină (07.12.2026, v0.2.1, B4):** drumul stătea pe mijloc, sub cameră, deci îngust. Consumul
arăta 0: `ResetLogic.averageConsumption` / `currentConsumption` nu dau consumul pe X5. Rezolvat în 0.3.0 (B5 + alt semnal).

**Fontul (din 0.3.0):** Barlow Medium (SIL OFL 1.1, licența în `OFL-Barlow.txt`), ales pentru că seamănă cu fontul
BMW de pe cluster. Fontul BMW (BMW Type Next) e proprietar și nu se poate pune în aplicație. Kitul are doar Ubuntu, deci
atlasele Barlow sunt coapte de `scripts/bake-barlow.py` în `barlow.js` (build-ul ia doar `.js`):
`python scripts/bake-barlow.py /cale/Barlow-Medium.ttf` (fișierul .ttf din google/fonts, `ofl/barlow`).

**Treapta și modul (din 0.3.0):** `VehicleInformation.statusGearboxDrive` / `DataPowerTrain2` și
`FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience`, aceleași ca în Live Data. Ecranul central
le arată în rândul „Viteza / turatia”, iar logul are primul brut al fiecăruia.

**Consumul (din 0.3.0):** consumul mediu al computerului de bord, `KombiIF.statusBordcomputerAverage.consumptionAverage1BC1`
(în zecimi de l/100 km, 65535 = fără date), același semnal pe care îl folosește aplicația Live Data a kitului, re-citit
la 10 s. Ascuns cât nu vine o valoare sau dacă unitatea mașinii nu e l/100 km. Consumul instantaneu nu are un semnal
simplu (Live Data îl calculează din debitul de motorină, cu calibrare), deci nu-l mai afișăm. Ecranul central arată
valoarea brută lângă cea afișată: compar-o cu media de pe computerul de bord.

**Zoom-ul hărții:** îl alege telefonul (cu CarPlay, iOS; Maps on cluster are zoom doar pentru Android Auto).
Harta din cluster e alt flux decât ecranul central. Noi doar o așezăm; setarea **Harta** (din 0.2.1, doar pentru
variantele cu harta pe toată lățimea: B, B2, B3, B4; B5 arată oricum tot fluxul) alege cum:
- **Pe toată lățimea** (implicit): lățimea hărții (1088 px) întinsă pe 1920 px, decupată sus și jos;
- **Toată harta:** tot ce trimite telefonul (1088x480), la înălțimea ferestrei, centrat (~1288 px lățime),
  cu marginile topite în negru: se vede mai mult și e mai puțin întinsă.

Stare: **v0.3.0, gata de instalat din Store; B5 (designul final, aprobat pe imagini) netestată în mașină.** E a doua aplicație din repo-ul ăsta.
Store-ul o construiește ca pe Termene, după merge pe `main` și push.

```sh
node apps/av_cluster/preview.js preview/sim --sim   # simularea B5: 120 de cadre PNG (12 s, 10/s) dintr-un drum inventat, din care se face un GIF
node apps/av_cluster/preview.js             # PNG-uri ale clusterului în preview/cluster_tema/ (a-*, b-*, b2-*, b3-*, b4-*, b5-*, *-toata-harta)
python kit/tools/build.py --preview-only av_cluster                                     # build fără SDK
node kit/tools/preview.js dist/av_cluster preview/av_cluster BTN_TOGGLE wait=2 render   # ecranul central
node test/cluster_tema.test.js              # 33 de teste
node scripts/check-node8.js                 # sintaxa pentru Node 8 (apps/av_termene + apps/av_cluster)
```

## Cum funcționează

| Fișier | Ce face |
|---|---|
| `layout.js` | coordonatele variantelor, decupajul hărții (`src_*`), zona ascunsă de cozoroc (măsurată pe un G01), banda BMW de jos |
| `shaders.js` | 6 shadere GLSL ES 1.00 mici (fundal, dial, etichetă cu bară, cifre, săgeata de viraj, benzile) și geamănul JS al fiecăruia, folosit de preview |
| `turn.js` | ce arată cardul de viraj: săgeata după direcție, distanța, strada (fără diacritice, scurtată), ora sosirii în ora României, timpul și km rămași |
| `nav.js` | virajul următor din ghidarea mașinii, copiat neschimbat din bimmer-lab/apps `shared/nav.js` @bfecc14 (MIT, `LICENSE-nav.txt`), portat din Redline |
| `theme.js` | trimite layerele la cluster-render, `host` pentru hartă, `cutout` pentru computerul de bord, actualizează valorile |
| `art.js` | ce se trimite o singură dată: atlasul de cifre (r8), etichetele și cele două fonturi ale cardului (din atlasele Ubuntu ale kitului, reîmpachetate) |
| `fake_cr.js`, `preview.js` | client cluster-render fals și compozitorul care face PNG-urile |
| `app.json` | aplicația: semnalele (viteza, turația; ghidarea `_optional`), ecranul MAIN, setările (varianta, fereastra computerului de bord, demo) |
| `main.js` | aplicația kitului: butonul Pornește / Oprește, ecranul de stare, viteza / turația din `kit/car.js`, ghidarea, „Stop all” |
| `cluster_render_client.js` | clientul Node 8 al lui cluster-render, copiat neschimbat (MPL-2.0, idrive-apps@067c04a) |

Stratificarea pe `panel`, de jos în sus:
1. **ce e sub panel**: ceasurile BMW și banda BMW de jos (ceas, autonomie, temperatură, treaptă, martorul de centură);
2. **harta**, pusă de Maps on cluster în panel când primește `host` (PROTOCOL.md „Hosting from layers”); stă chiar sub
   *ancora* (fundalul nostru, care acoperă dreptunghiul);
3. **fundalul** (`effect`): negru opac peste ceasurile BMW, transparent în fereastra hărții (cu vignetă și ramă) și în
   banda BMW de jos. Fereastra rămâne plină (gri închis) până când serviciul spune că harta a ajuns în panel, ca să nu
   se vadă ceasurile BMW prin ea. După ce harta pleacă, mai stă deschisă 8 s;
4. **etichetele** (`effect` + cifre din atlas + o imagine statică pentru unitate);
5. **computerul de bord** (B2): un `cutout` (PROTOCOL.md „Cut-outs”) deschide o fereastră prin toate layerele
   panelului, harta inclusiv, așa că se vede computerul de bord desenat de mașină, schimbat ca acum de pe manetă.

Costul: la pornire ~172 KB (atlasul de cifre, etichetele, fonturile cardului). Pe drum, o schimbare de viteză înseamnă 3 mesaje `uniform`
(sub 400 de octeți), de cel mult 10 ori pe secundă. Harta costă cât pe slotul ei (cel mult 1088x480 pe cadru),
nu cât panelul întreg.

## Viraj și ETA

Cardul (520x150, sus la mijloc, ca în Figma):

- **stânga**: săgeata și distanța până la **manevra următoare** („300 m”), sub ea strada. La giratoriu: „Iesirea 2 - …”.
- **dreapta**: ora sosirii, timpul și km rămași până la **destinație** (capătul rutei), nu până la manevră.
- **sub card**, un rând care apare doar când e nevoie:
  - **benzile**: săgeata albă pentru benzile de urmat, gri pentru celelalte, cu linii pline sau întrerupte între ele.
    Se văd cel mult 8, în jurul benzilor de urmat; două puncte pe o parte înseamnă că acolo mai sunt benzi.
  - **„apoi”**: virajul de după, cu distanța până la el când se știe („apoi ← 120 m”). Apare când două viraje vin
    unul după altul.

  Regulile vin din `nav.js`: „apoi” la cel mult 150 m sau când telefonul îl trimite singur, niciodată după un
  „înainte”. Rândul se strânge după câte benzi sunt.

De unde vin datele (doar citire):

- **Virajul**: `GuidanceEventList.queryContent`, o dată pe secundă cât merge o rută (`nav.js`, ca Redline și
  HUD Widgets). Un viraj mai vechi de 3 s nu mai apare. O direcție pe care catalogul mașinii n-o numește dă un punct,
  niciodată o săgeată ghicită.
- **Timpul rămas**: `Guidance.finalDestinationInfo.travelTime`, aceeași sursă ca waze-on-cluster. Ora sosirii o
  calculăm noi: ora României plus timpul rămas, fiindcă CarPlay trimite uneori ora în UTC.
- **Km rămași**: distanța din `finalDestinationInfo`, dacă vine. Numele câmpului nu e confirmat pe X5: aplicația scrie
  o dată în log cheile structurii, fără valori. Altfel se folosește `distanceToDestination` de la virajul următor,
  care e aproximativ.

Pe ce merge:

- **Apple Maps și Google Maps** prin CarPlay trimit virajele, deci cardul apare.
- **Waze** prin CarPlay nu trimite nici manevre, nici ETA (idrive-apps#55, Redline #91). Cardul rămâne ascuns: nimic
  de pe unitate nu-l poate inventa.
- Cardul lui Maps on cluster nu ajută aici: apare doar pe slotul hărții, nu când harta e găzduită.

Cum e desenat:

- **Textul**: straturi `text` native ale lui cluster-render (≥ 0.8.11; oricum cerem ≥ 0.8.19 pentru `cutout`).
  Cele două fonturi se trimit o dată (~85 KB), apoi o schimbare de distanță costă un mesaj de ~50 de octeți.
- **Săgeata și benzile**: două shadere mici, fără bucle. Când se schimbă manevra sau benzile, se trimit câteva
  `uniform`-uri. Rândul își schimbă forma (`set`) doar când se schimbă numărul de benzi sau apare ori dispare „apoi”.

## Instalarea (prin Store, cu confirmarea ta la fiecare pas care scrie pe unitate)

Aplicația stă în `apps/av_cluster/` din repo-ul ăsta: Store-ul o vede ca aplicație a sursei
`adivro-hub/Cluster-adivro`. Se instalează și se dezinstalează separat.

0. **Pe unitate trebuie să fie cluster-render** ≥ 0.8.19, ideal ≥ 0.9.0 pentru garda anti-buclă. Vine cu
   **Maps on cluster**, din sursa `robertnisipeanu/idrive-apps`. Ecranul aplicației arată dacă îl găsește:
   rândul „cluster-render” e roșu dacă lipsește.
1. Codul ajunge pe `main` (merge + push). Orice schimbare ulterioară = versiune nouă în `app.json` + push.
2. Store → actualizezi sursa → instalezi **Cluster harta**. Store-ul construiește cu SDK-ul unității, ca la Termene.
3. Prima pornire o faci **parcat**, cu contactul pus (pașii de mai jos). Aplicația **nu pornește singură cu
   mașina**: tema apare doar după „Porneste tema”.

## Riscuri

| Risc | Ce face prototipul | Ce rămâne |
|---|---|---|
| **Buclă de restart KOMBI** (#321): un strat prea greu face clusterul să repornească la fiecare mapare | 4 shadere mici (< 4 KB, fără bucle), fără video, fără mesh, ~100 KB la pornire. cluster-render ≥ 0.9.0 are *loss guard*: o aplicație vinovată de 2 ori în 10 minute e oprită până la următorul contact | prima pornire doar parcat; dacă clusterul se stinge, **dezinstalezi din Store** (nu `kill`). Garda anti-buclă e pe partea serviciului, deci trebuie verificată versiunea |
| **Bugetul de upload** (5500 KB/s, comun cu harta și HUD-ul) | ~0 octeți/s pe drum în afară de hartă. Harta găzduită costă cât pe slotul ei | dacă se văd sacadări: `always_packed`/`hosted_vpp_scale` din waze-on-cluster (experimentale) |
| **Avertizări acoperite** | panelul e *sub* martori (verificat de autorul cluster-render). La avertizări sau cu ușa deschisă, KOMBI blochează sloturile și scoate tema de pe ecran singur. Banda BMW (martorul de centură, treapta) e transparentă | **pop-up-urile Check Control** pot rămâne sub temă (de aceea a apărut `cutout`). De verificat în mașină; dacă se ascund, adăugăm un cutout în zona lor (pasul 6) |
| **Litera treptei** acoperită, caz în care BMW pune o cutie neagră peste temă | banda de jos e transparentă (y ≥ 652) | de confirmat pe X5 |
| **Cozorocul** ascunde colțurile de sus | măsurătoarea de pe G01 e în `layout.js` și testele o verifică (colțurile hărții A, dialurile, cardul de viraj) | de confirmat pe X5 (poză) |
| **Conflict cu Maps on cluster** | nu-i trimitem nimic lui waze-on-cluster. Doar `host`: la ieșirea noastră harta revine în slotul ei | dacă e prea vechi și nu știe `hosted`, harta se desenează la locul ei în stivă (tot în fereastră) |
| **Conflict cu alte teme** (Cluster Themes / Redline pe panel) | din mai multe host-uri câștigă tema desenată cel mai sus | **nu rula două teme deodată** |
| **HUD-ul** | nu-l atingem. Panelul are propriul scene id (0x010004f8), separat de HUD | dacă KOMBI refuză id-ul, panelul cade pe id-ul HUD-ului și cele două se exclud (logat de cluster-render) |
| **Fereastra computerului de bord** pusă greșit | poziția e reglabilă (`bmwRect`) și testată să nu intre în bandă | trebuie măsurată din poze (pasul 5) |

## Pașii de test în mașină

Mașina parcată, cu contactul pus, ideal cu încărcător pe baterie. Fiecare pas care scrie pe unitate îl confirmi tu.

1. **Doar citire**: `cluster-render status` (versiune, `host_layers`, `cutout`, plafonul de upload) și
   `cat /run/waze-on-cluster/status.json`.
2. **Instalare din Store**, apoi în aplicație **Porneste tema**. Ecranul trebuie să arate „cluster-render: conectat”,
   iar clusterul tema în 1–3 s. Dacă se stinge și revine în buclă: **Opreste tema** sau „Stop all”; dacă nu se
   poate, dezinstalezi din Store. Apoi trimiți logul aplicației (`av_cluster.log`) și pe cel al lui cluster-render
   (`/var/opt/cluster-render/log/cluster-render.log`).
3. **Harta**: telefonul conectat, CarPlay pornit. Fereastra se deschide când vine harta, iar `status` arată host-ul
   `live`. Deconectezi telefonul: fereastra se închide după ~8 s, fără să se vadă ceasurile BMW prin ea.
4. **Banda de jos**: ceasul, autonomia, temperatura și treapta BMW se văd, fără cutie neagră. Pornești motorul
   fără centură: martorul de centură trebuie să se vadă.
5. **Calibrare (B4)**: poză cu tema pornită. Nimic important sub camera de sus; limita de viteză și mesajele
   Check Control se văd sub hartă; viteza, turația și cardul nu sunt tăiate de cozoroc. Consumul: pe ecranul central
   rândul „Consum med / inst” și valoarea brută; compari cu computerul de bord al mașinii (avem nevoie de o poză cu
   amândouă, ca să confirmăm scara). B2 / B3: fereastra se mută din Setări (X, Y).
6. **Avertizări**: ușa deschisă (tema dispare și revine?) și un mesaj Check Control, de exemplu „apasă frâna”
   la pornire (se vede peste temă?).
7. **Drum scurt** cu Google Maps sau Apple Maps: viteza și turația urmăresc acul, harta nu sacadează. Cardul de viraj
   arată săgeata corectă, distanța scade, iar ora sosirii e cea din telefon. La o intersecție cu mai multe benzi:
   benzile albe sunt cele din telefon, iar „apoi” apare la două viraje apropiate. Din log: cheile lui `finalDestinationInfo`
   (pentru km rămași). Apoi la fel cu Waze (fără card, cum e de așteptat).
8. **Oprire**: **Opreste tema**. Harta revine în slotul ei, iar clusterul BMW revine întreg. La fel la „Stop all”.

## Alternativa existentă

**Cluster Themes** (`bimmer-lab/apps`, MIT, în Store) face deja teme pe `panel` cu harta găzduită (temele M, Sport,
M view, Vector cu „Show Waze map inside the theme”). Nu are un layout cu harta pe toată lățimea și computerul de bord
BMW la vedere, dar e o cale testată de alții dacă vrei să vezi întâi cum arată o temă în mașină. Măsurătorile de
cozoroc și centură din `layout.js` sunt luate de acolo.
