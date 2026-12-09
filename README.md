# Cluster theme for BMW iDrive 7 (MGU)

[Română](README.ro.md)

A custom instrument cluster theme for BMW cars with the iDrive 7 head unit (HU_MGU): the phone's map
(Maps on cluster) on the left two thirds with the turn card, lanes and arrival time; speed, revs, outside
temperature, oil temperature and range on the right; a media card (cover, title, progress) and a BC-button
circle with tyre pressures and consumption.

> **Status: early, data-collection phase.** The theme is developed and tested on one car (G05 X5 xDrive30d,
> diesel). The first public versions exist mainly to learn what other cars report (engines, hybrids, cameras,
> firmware). Hybrid and electric cars are not supported yet.

## Requirements

- iDrive 7 head unit (HU_MGU) with the **mgu Store** installed.
- **cluster-render** ≥ 0.8.19, which comes with **Maps on cluster** (source `robertnisipeanu/idrive-apps`).

## Install

In the car: Store → Settings → Add source → `adivro-hub/Cluster-adivro`, branch `main` → install
**Cluster harta**. The Store builds the app on the head unit with the car's own SDK; nothing proprietary is
in this repository.

## Data the theme may send (planned, opt-in)

Nothing is sent unless you answer **Yes** on the first start. If you do, a report is sent with: a random
install id (not the VIN), model and engine, head unit firmware, cluster-render and theme versions, which
control units and signals the car has, and the theme's error log with destinations, media titles and
location removed. The VIN, serial numbers and camera images are never read or sent.
*Not implemented yet.*

## Radio station images

The repository ships with no station logos (they belong to the stations). Add your own to `data/radio/`
and run `node scripts/radio.js`; see [data/radio/README.md](data/radio/README.md).

## Development

```sh
node test/cluster_tema.test.js && node test/warn.test.js && node scripts/check-node8.js
python3 kit/tools/build.py --preview-only av_cluster     # no SDK needed
```

The head unit runs Node.js 8: no `?.`, `??`, `catch {}` without a parameter, `.flat()`, `Object.fromEntries`.

## Licenses

- Theme code: see [LICENSE](LICENSE) *(to be chosen before going public)*.
- `kit/`, `deploy/`: [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) at 22f120e, MIT
  ([LICENSE-kit](LICENSE-kit)).
- `apps/av_cluster/cluster_render_client.js`: MPL-2.0 ([LICENSE-nav.txt](apps/av_cluster/LICENSE-nav.txt)).
- Barlow font: SIL OFL ([OFL-Barlow.txt](apps/av_cluster/OFL-Barlow.txt)).

Not affiliated with or endorsed by BMW AG. BMW and iDrive are trademarks of BMW AG.
