# Cluster Threeads: temă de cluster pentru BMW iDrive 7 (MGU)

[English](README.md)

O temă pentru clusterul (bordul digital) mașinilor BMW cu head unit iDrive 7 (HU_MGU): harta telefonului
(Maps on cluster) pe 2/3 în stânga, cu cardul de viraj, benzile și ora sosirii; viteza, turația, temperatura
exterioară, temperatura uleiului și autonomia în dreapta; un card media (copertă, titlu, progres) și un cerc la
butonul BC cu presiunea în pneuri și consumul.

> **Stadiu: la început, faza de colectare de date.** Tema e făcută și testată pe o singură mașină (G05 X5
> xDrive30d, diesel). Primele versiuni publice există mai ales ca să aflăm ce raportează alte mașini (motorizări,
> hibride, camere, firmware). Hibridele și electricele nu sunt încă suportate.

## Cerințe

- Un BMW cu head unit **iDrive 7** (HU_MGU). Făcută pe un G05 X5 xDrive30d (diesel).
- **Acces root prin SSH** la unitate și cheia privată root, o singură dată, pentru instalarea mgu Store. Pagina
  [mgu Store](https://github.com/robertnisipeanu/mgu-store) trimite la unealta care face asta (idrive7-8-ssh-root,
  prin cablu ENET).
- Un calculator (Windows, macOS sau Linux) cu clientul OpenSSH.
- **Apple CarPlay** (Waze, Apple Maps sau Google Maps) sau **Android Auto** (Google Maps) pentru hartă.
- Mașina parcată, contactul pus, ideal cu încărcător pe baterie, cât timp instalezi.

## Ghid de instalare

### 1. Instalezi mgu Store (o dată, de pe calculator)

Urmezi [instrucțiunile mgu Store](https://github.com/robertnisipeanu/mgu-store): te conectezi la hotspotul Wi-Fi al
mașinii (unitatea e de obicei `172.16.222.97`) sau prin ENET, rulezi instalatorul cu cheia root
(`first-install --identity <cheia ta>`) și răspunzi `y` când întreabă dacă repornește unitatea. După aceea tile-ul
**Store** e în aplicațiile mașinii. De aici încolo totul se face în mașină.

### 2. Instalezi Maps on cluster (aduce cluster-render)

1. Store → **Store** → sursa `robertnisipeanu/idrive-apps` (e sursă implicită; dacă lipsește, o adaugi din
   Settings → **Add source**) → instalezi **Maps on cluster**. Instalează și **cluster-render** (trebuie 0.8.19
   sau mai nou), waze-on-cluster și mgu-deploy.
2. Repornești unitatea când îți cere Store-ul (Settings → **Restart head unit**).
3. În mașină: **Instrument cluster → Central display area → Map view**.
4. Conectezi telefonul (CarPlay sau Android Auto) și pornești navigația: harta trebuie să apară pe cluster.
   Dacă nu apare, rezolvi întâi asta (vezi pagina Maps on cluster): tema se desenează în jurul hărții.

### 3. Instalezi Cluster Threeads

1. Store → Settings → **Add source** → `adivro-hub/Cluster-adivro` → alegi branch-ul **main**.
2. Settings → **Check now**, apoi instalezi **Cluster Threeads**. Store-ul construiește aplicația pe unitate cu
   SDK-ul mașinii (câteva minute); în repo nu e nimic proprietar.
3. Tile-ul **Cluster Threeads** apare în aplicațiile mașinii.

### 4. Pornești tema

Tema **pornește singură cu mașina** (setarea **Start with the car**, activată implicit). Prima dată, după instalare,
deschizi **Cluster Threeads** și apeși **Start theme** (sau repornești unitatea). Rămâne pornită cât rulează
aplicația, chiar cu ecranul ei închis. Ecranul aplicației arată starea:

| Rândul | Bine | Dacă nu |
|---|---|---|
| cluster-render | `connected` | `missing`: instalezi Maps on cluster (pasul 2) |
| Map | `in panel` | `waiting for Maps on cluster`: Map view, telefonul conectat, navigația pornită |
| Loop guard | `ok` | `STOPPED BY SERVICE`: cluster-render a oprit tema; se poate porni din nou după următorul contact |

**Stop theme** dă imediat clusterul înapoi lui BMW (la fel „Stop all” din kit); cu **Start with the car** activat,
tema revine la următoarea pornire.

### 5. Setări

În aplicație: **Settings**. Valorile implicite sunt cele recomandate.

- **Start with the car**: activat = tema pornește singură; dezactivat = apeși **Start theme** de fiecare dată.
- **Variant**: aranjamentul. **B8** e cel curent; celelalte sunt variante de test mai vechi.
- **BC button (B8)**: butonul BC de pe maneta semnalizării trece prin muzică → presiunea în pneuri → consum → ascuns.
- **Speed limit (B8)**: limita citită de camera din față, lângă viteză (doar la mașinile cu cameră).
- **Map**: pe toată lățimea (decupată) sau toată harta (margini întunecate).
- **Screen**: starea temei sau diagnosticul cluster-render.
- **Demo data**: ca să încerci tema fără să mergi.

Ceasul temei urmează ceasul mașinii (fusul orar și ora de vară setate în iDrive).

### 6. Actualizări

Actualizările nu se instalează singure: Store → Settings → **Check now** → **Installed** → **Update**.

### 7. Dacă ceva nu merge

- **Clusterul se stinge și revine în buclă:** apeși **Stop theme** și dezactivezi **Start with the car**; dacă nu
  poți, dezinstalezi Cluster Threeads
  din Store (**Installed**). Nu omorî niciodată procesul aplicației: unitatea șterge atunci datele aplicației și,
  la al doilea crash, o dezinstalează.
- **Build-ul eșuează în Store:** deschide un issue cu mesajul de eroare al Store-ului.
- **Loguri:** logul aplicației e `av_cluster.log` în folderul de date al aplicației pe unitate; pagina de telefon a
  Store-ului (Settings → **Phone access**) arată instalările, erorile și logurile.
- Id-ul aplicației e `av_cluster`: nu o instala din două surse diferite în același timp.

### Dezinstalare

Store → **Installed** → Cluster Threeads → dezinstalezi. Clusterul e din nou al lui BMW.

## Limba

Tot ce apare pe ecran e în engleză: aplicația, setările și textele de pe cluster. Numele mesajelor Check Control
vin de la mașină, în limba setată în iDrive.

## Avertizările mașinii (Check Control)

Panoul temei acoperă mesajul Check Control al mașinii, așa că tema îl scrie singură: un rând mic sub dată, cu un
triunghi roșu sau galben și numele mesajului (alb cât e nou sau roșu, gri pentru unul galben mai vechi). Martorii
mașinii (centură, frână, airbag...) îi desenează clusterul peste temă.

## Date

**Versiunea asta nu trimite nimic.** O versiune viitoare poate propune trimiterea unor date din mașină, ca să
ajute la tema (modelul, motorul, versiunile software, VIN-ul, semnele de circulație citite de cameră cu poziția
lor față de mașină (fără GPS) și erorile hărții / temei). La prima pornire va arăta exact ce
trimite și nu va trimite nimic fără acordul tău; te poți răzgândi oricând din setări. Destinațiile din
navigație, muzica, contactele și imaginile de la camere nu se trimit niciodată.

## Imaginile posturilor de radio

Repo-ul nu are logo-uri de posturi (sunt ale posturilor). Le pui pe ale tale în `data/radio/` și rulezi
`node scripts/radio.js`; vezi [data/radio/README.md](data/radio/README.md).

## Dezvoltare

```sh
node test/cluster_tema.test.js && node test/warn.test.js && node scripts/check-node8.js
python3 kit/tools/build.py --preview-only av_cluster     # fără SDK
```

Pe unitate rulează Node.js 8: fără `?.`, `??`, `catch {}` fără parametru, `.flat()`, `Object.fromEntries`.

## Licențe

- Codul temei: MIT ([LICENSE](LICENSE)).
- `kit/`, `deploy/`: [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) la 22f120e, MIT
  ([LICENSE-kit](LICENSE-kit)).
- `apps/av_cluster/cluster_render_client.js`: MPL-2.0 ([LICENSE-nav.txt](apps/av_cluster/LICENSE-nav.txt)).
- Fontul Barlow: SIL OFL ([OFL-Barlow.txt](apps/av_cluster/OFL-Barlow.txt)).

Fără legătură cu BMW AG. BMW și iDrive sunt mărci ale BMW AG.
