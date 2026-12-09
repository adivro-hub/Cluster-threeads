# Temă de cluster pentru BMW iDrive 7 (MGU)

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
**Cluster harta**. Store-ul construiește aplicația pe unitate cu SDK-ul mașinii; în repo nu e nimic proprietar.

## Ce date poate trimite tema (planificat, doar cu acordul tău)

Nu se trimite nimic dacă nu răspunzi **Da** la prima pornire. Dacă da, se trimite un raport cu: un id aleator
al instalării (nu VIN-ul), modelul și motorizarea, firmware-ul unității, versiunile cluster-render și ale temei,
ce unități de control și semnale are mașina, și logul de erori al temei, fără destinații, titluri media și
locație. VIN-ul, numerele de serie și imaginile de la camere nu se citesc și nu se trimit niciodată.
*Încă neimplementat.*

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

- Codul temei: vezi [LICENSE](LICENSE) *(de ales înainte de public)*.
- `kit/`, `deploy/`: [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) la 22f120e, MIT
  ([LICENSE-kit](LICENSE-kit)).
- `apps/av_cluster/cluster_render_client.js`: MPL-2.0 ([LICENSE-nav.txt](apps/av_cluster/LICENSE-nav.txt)).
- Fontul Barlow: SIL OFL ([OFL-Barlow.txt](apps/av_cluster/OFL-Barlow.txt)).

Fără legătură cu BMW AG. BMW și iDrive sunt mărci ale BMW AG.
