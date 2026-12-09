# Jurnal

Cel mai nou sus. Fără date personale (repo-ul devine public).



## 2026-12-09 – 0.9.3: titlul „ClusterTheme - adivro”

Aplicația se numește acum „ClusterTheme - adivro” (Store, lista de aplicații, ecranul aplicației). Icon-ul rămâne
cel cu „CLUSTER. by threeads”.
## 2026-12-09 – 0.9.2: totul în engleză

Decizia utilizatorului: tema publică e implicit în engleză, toată. Aplicația se numește „Cluster map”, butonul
„Start theme” / „Stop theme”, setările și opțiunile în engleză, ecranul de stare în engleză. Pe cluster: „Exit 2 - …”,
„Stop”, „Destination”, „then”, „Volume 23”, „PRESSURE”, „CONSUMPTION / l/100 km average / instant / avg speed”,
„Connect your phone to CarPlay”, data cu ziua în engleză („Tuesday, 08.12.2026 13:30”), „Warning” când mașina
n-a dat încă numele mesajului. Numele Check Control vin de la mașină, în limba iDrive. Logurile și comentariile din cod
rămân deocamdată în română. Telemetria (planificată): VIN, semnele de circulație cu poziția **față de mașină** (fără GPS:
utilizatorul nu vrea poziția GPS), erorile hărții / temei.
## 2026-12-09 – av_cluster 0.9.1: pregătit pentru public

- Cardul presiunii: conturul mașinii desenat de noi (`art.carOutline`, 64x130, ca în 0.8.1) în locul pozei din Figma
  („Top-Down Black BMW X5”, probabil de pe internet); `car_img.js` șters.
- `LICENSE`: MIT. README (EN + RO): avertizările, și că versiunea asta nu trimite nimic (o versiune viitoare va cere
  acordul și va spune exact ce trimite, poate și VIN-ul).

## 2026-12-09 – av_cluster 0.9.0: avertizarile masinii scrise pe tema

Cat e tema pornita, panoul acopera mesajul Check Control si triunghiul (vazut in masina, x5-termene 0.6.2): blocant
pentru public. Prima idee (tema ascunsa la avertizare) respinsa de utilizator: avertizarea se scrie pe tema, discret
(Figma 119:2 / 119:81 / 119:167): un rand intre data si randul de jos, aliniat la dreapta (x <= 1824, y ~584), triunghi
desenat de noi (rosu / galben, nu pictograma BMW) + numele mesajului (fara diacritice, taiat cu ...) + „+N”.
Alb = mesaj nou (15 s sau pana se stinge) sau rosu activ; gri = galben vechi inca activ; mesajele informative doar cat
sunt noi. `warn.js` citeste `CheckControlMaster.basicList` si `KombiInterface_2.ccList` / `newCCMessage`, ca DTC scanner
din idrive7-apps 22f120e; mereu citite (si cu tema oprita), ambele `_optional`. Ecranul: randul „Check Control”; logul:
primul brut al fiecarui semnal, „avertizare: …” / „fara avertizari”. Test nou `test/warn.test.js` (9), preview
`b8-avertizare-*`. **Netestat in masina.** De verificat:
1. pornesc semnalele pe X5 (logul: `check control: primul brut`, `ccList: primul brut`)?
2. o usa deschisa: apare randul (alb), dispare cand se inchide usa?
3. forma reala a datelor (activeState, cCColor, limba numelor).

## 2026-12-09 – repo nou, pornit din x5-termene (av_cluster 0.8.36)

Copiate: `apps/av_cluster`, `kit/`, `deploy/`, `mgu-repo.json`, `scripts/` (check-node8, radio, bake-barlow),
`test/cluster_tema.test.js`. Fără istoria git (avea email-ul, VIN-ul și locații în jurnal; rămâne în x5-termene).
Fără imaginile posturilor de radio (`radio_img.js` gol). 58 de teste OK, build-ul `--preview-only` merge.

### De făcut înainte de public

- [ ] Avertizările pe temă (0.9.0): de confirmat în mașină.

- [x] Imaginea mașinii de pe cardul presiunii: contur desenat de noi (0.9.1).
- [x] Licența codului temei: MIT (0.9.1).
- [ ] Id-ul aplicației: tot `av_cluster`, ca în x5-termene. Nu adăuga ambele surse în Store în același timp.
- [ ] Scoase variantele de test (A, B…B7), diagnosticul de sloturi, abonarea ResetLogic de test; rămâne B8.
- [x] Textele de pe ecran în engleză, toate (0.9.2): aplicația (acum „ClusterTheme - adivro”), setările, starea, cardul, data, BC, volumul.
- [ ] Ora: tot ora României (`bucharestOffset` în turn.js); pentru alte țări trebuie ora unității sau o setare.
- [ ] `apps/av_cluster/README.md` și comentariile din cod: încă doar în română.

### Faza 1: date de la alte mașini (telemetrie, cu acord)

- Tema (aplicație OAP) nu are internet; trimite un serviciu nativ mic prin `mgu-uplink` (ca `av-tvlive-d` din
  x5-tvlive: uid separat pentru internet). Pe mașina utilizatorului trebuie mgu-uplink.
- Raportul: id aleator, model, motor, firmware, cluster-render, versiunea; unitățile de control
  (`readonly-diag.js` → `discover()`, `22 F1 50`: camere, hibrid, HUD...); semnalele care răspund (ca Signal Hunter);
  logul problemelor hărții / temei (nu defectele mașinii); VIN-ul (F190, cu acord, cerut de utilizator); **semnele de
  circulație** citite de cameră (tipul, valoarea, plăcuța, poziția față de mașină; fără GPS), cât mai multe, ca să construim ceva cu ele.
  Limita afișată de BMW se caută doar pe mașina utilizatorului (av_semnale în x5-termene), nu în telemetrie.
  Blocat: numere de serie, imagini, destinații, media, contacte.
- Serverul: de ales (propus Cloudflare Worker + D1, contul utilizatorului).
- Rezervă fără internet: QR log al kitului (`kit/runtime/qrlog.js`, `kit/tools/qrlog_decode.py`).
- Hibrid / electric: setarea „Motor” (diesel / benzină / PHEV / electric); semnalele bateriei se află din rapoarte.
