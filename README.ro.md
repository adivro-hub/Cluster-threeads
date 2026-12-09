# ClusterTheme - adivro: temă de cluster pentru BMW iDrive 7 (MGU)

[English](README.md)

O temă pentru clusterul (bordul digital) mașinilor BMW cu head unit iDrive 7 (HU_MGU): harta telefonului
(Maps on cluster) pe 2/3 în stânga, cu cardul de viraj, benzile și ora sosirii; viteza, turația, temperatura
exterioară, temperatura uleiului și autonomia în dreapta; un card media (copertă, titlu, progres) și un cerc la
butonul BC cu presiunea în pneuri și consumul.

> **Stadiu: la început, faza de colectare de date.** Tema e făcută și testată pe o singură mașină (G05 X5
> xDrive30d, diesel). Primele versiuni publice există mai ales ca să aflăm ce raportează alte mașini (motorizări,
> hibride, camere, firmware). Hibridele și electricele nu sunt încă suportate.

## Cerințe

- Head unit iDrive 7 (HU_MGU) cu **mgu Store** instalat.
- **cluster-render** ≥ 0.8.19, vine cu **Maps on cluster** (sursa `robertnisipeanu/idrive-apps`).

## Instalare

În mașină: Store → Settings → Add source → `adivro-hub/Cluster-adivro`, branch `main` → instalezi
**ClusterTheme - adivro**, apoi **Start theme**. Store-ul construiește aplicația pe unitate cu SDK-ul mașinii; în repo nu e nimic proprietar.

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
