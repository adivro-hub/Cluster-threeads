# ClusterTheme - adivro: a cluster theme for BMW iDrive 7 (MGU)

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
**ClusterTheme - adivro**, then **Start theme**. The Store builds the app on the head unit with the car's own SDK; nothing proprietary is
in this repository.

## Language

Everything on screen is in English: the app, its settings and the texts on the cluster. Check Control
message names come from the car, in the language set in iDrive.

## Car warnings (Check Control)

The theme's panel covers the car's own Check Control message, so the theme shows it itself: a small line under
the date with a red or yellow triangle and the message name (white while new or red, grey for an older yellow
one). The car's warning lights (seat belt, brakes, airbag...) are drawn by the cluster above the theme.

## Data

**This version sends nothing.** A later version may offer to send data from the car to help build the theme
(model, engine, software versions, the VIN, the traffic signs read by the camera with their position relative to the car (no GPS), and the
map's / theme's errors). It will list exactly what it sends on the first start and
send nothing unless you agree; you can change your mind in the settings at any time. Navigation destinations,
music, contacts and camera images are never sent.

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

- Theme code: MIT ([LICENSE](LICENSE)).
- `kit/`, `deploy/`: [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) at 22f120e, MIT
  ([LICENSE-kit](LICENSE-kit)).
- `apps/av_cluster/cluster_render_client.js`: MPL-2.0 ([LICENSE-nav.txt](apps/av_cluster/LICENSE-nav.txt)).
- Barlow font: SIL OFL ([OFL-Barlow.txt](apps/av_cluster/OFL-Barlow.txt)).

Not affiliated with or endorsed by BMW AG. BMW and iDrive are trademarks of BMW AG.
