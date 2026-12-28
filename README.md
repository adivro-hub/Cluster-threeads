# Cluster Threeads: a cluster theme for BMW iDrive 7 (MGU)

[Română](README.ro.md)

A custom instrument cluster theme for BMW cars with the iDrive 7 head unit (HU_MGU): the phone's map
(Maps on cluster) on the left two thirds with the turn card, lanes and arrival time; speed, revs, outside
temperature, oil temperature and range on the right; a media card (cover, title, progress) and a BC-button
circle with tyre pressures and consumption.

> **Status: early, data-collection phase.** The theme is developed and tested on one car (G05 X5 xDrive30d,
> diesel). The first public versions exist mainly to learn what other cars report (engines, hybrids, cameras,
> firmware). Hybrid and electric cars are not supported yet.

![Navigation: turn card, lanes and the next turn](docs/images/navigation.png)

| | |
|---|---|
| ![BC button: tyre pressures](docs/images/tyre-pressure.png) | ![Media card](docs/images/media.png) |
| BC button: tyre pressures (then consumption) | Media card |
| ![A car warning under the speed](docs/images/warning.png) | |
| A car warning (Check Control) under the speed | |

*Images from the PC preview (`preview.js`), with demo data; the map is a drawn placeholder.*

## Requirements

- A BMW with the **iDrive 7** head unit (HU_MGU). Developed on a G05 X5 xDrive30d (diesel).
- **Root SSH access** to the head unit and root's private key, needed once, to install the mgu Store. The
  [mgu Store page](https://github.com/robertnisipeanu/mgu-store) links the tool that sets this up (idrive7-8-ssh-root,
  over an ENET cable).
- A computer (Windows, macOS or Linux) with the OpenSSH client.
- **Apple CarPlay** (Waze, Apple Maps or Google Maps) or **Android Auto** (Google Maps) for the map.
- The car parked, ignition on, ideally with a battery charger connected, while you install.

## Installation guide

### 1. Install the mgu Store (once, from a computer)

Follow the [mgu Store instructions](https://github.com/robertnisipeanu/mgu-store): connect to the car's Wi-Fi
hotspot (the head unit is usually `172.16.222.97`) or use ENET, run the installer with root's key
(`first-install --identity <your key>`), and answer `y` when it asks to restart the head unit. Afterwards the
**Store** tile is in the car's apps. From here on everything is done in the car.

### 2. Install Maps on cluster (gives you cluster-render)

1. Store → **Store** → source `robertnisipeanu/idrive-apps` (a default source; add it under Settings →
   **Add source** if it is missing) → install **Maps on cluster**. This also installs **cluster-render**
   (version 0.8.19 or newer is needed), waze-on-cluster and mgu-deploy.
2. Restart the head unit when the Store asks (Settings → **Restart head unit**).
3. On the car: **Instrument cluster → Central display area → Map view**.
4. Connect the phone (CarPlay or Android Auto) and start navigation: the map should appear on the cluster.
   If it doesn't, fix that first (see the Maps on cluster page): the theme draws around that map.

### 3. Install Cluster Threeads

1. Store → Settings → **Add source** → `adivro-hub/cluster-threeads` → choose the branch **main**
   (not *Releases* or *Tags*: there are no prebuilt packages, the unit builds the app from the code; *Releases* gives
   "no catalog release").
2. Settings → **Check now**, then install **Cluster Threeads**. The Store builds the app on the head unit with
   the car's own SDK (a few minutes); nothing proprietary is in this repository.
3. The **Cluster Threeads** tile appears in the car's apps.
4. Optional: install **Cluster Threeads data sharing** from the same source, if you want to send the data you agreed
   to share (see [Data](#data)). It needs mgu-uplink (the car's internet in the Store).

### 4. Start the theme

The theme **starts by itself with the car** (setting **Start with the car**, on by default). The first time, after
installing, open **Cluster Threeads** and press **Start theme** (or restart the head unit). It stays on while the app
runs, even with its screen closed. The app's screen shows the status:

| Line | Good | If not |
|---|---|---|
| cluster-render | `connected` | `missing`: install Maps on cluster (step 2) |
| Map | `in panel` | `waiting for Maps on cluster`: set Map view, connect the phone, start navigation |
| Loop guard | `ok` | `STOPPED BY SERVICE`: cluster-render stopped the theme; it can be started again after the next ignition |

On the right, **Data sharing** shows `on` or `off`, the install's id (see [Deleting your data](#deleting-your-data)), the reports
waiting in the car and what the sender tool last did (`sender: ok, sent 3`, `no uplink`, `send failed`...;
`sender: none` = the tool is not installed or older than 0.1.2). **Check Control** says whether the car answers the
warning signals.

**Stop theme** gives the cluster back to BMW at once (as does the kit's "Stop all"); with **Start with the car**
on, the theme comes back at the next start.

### 5. Settings

In the app: **Settings**. The defaults are the recommended ones.

- **Start with the car**: on = the theme starts by itself; off = press **Start theme** each time.
- **Layout**: *Map on the left, speed on the right (B8)* (default) or *Full map, two circles*: the map over the whole cluster, the car between the circles; on the left the speed, the rpm ring, the tank and the range; on the right the next turn and the destination (over the song's cover when music plays), and with the BC button the tyre pressure, the on-board computer and the music. New in 0.24.0, not yet tried in a car.
  With *two circles*, **Map zoom (two circles)** (1.5x to 2.5x) and **Map position (two circles)** (the car lower or higher) move the map; **Map brightness (two circles)** dims it (100% to 40%), or *Darken (test)* takes the same light from all of it, so the bright lines stay. **Map style** *BMW* makes the map dark and muted with the route and the traffic kept: it needs the Cluster renderer from the `adivro-hub/idrive-apps` Store source (with `host_look`); with the original one the map stays as it is.
- **Map window**: with a phone (default) or always, when the car is ready to drive; or with a phone, engine off too (a door open does not close it).
- **Turn card**: on, off, or off while Android Auto guides (Google Maps draws its own on the cluster map).
- **Arrival time (ETA)**: the row with the arrival time, time and distance left, on its own: like the turn card (default), on, off, or off while Android Auto guides. For example the turn card on the map without the ETA row.
- **Time format** selects a 24-hour clock (default) or a 12-hour clock with AM/PM for the current time on the right of the cluster and route arrival times on the cluster and HUD.
- **Fuel tank size**: for the tank percentage on the bottom row (the car sends litres): Automatic by the car model (VIN characters 4-7, read locally, only the code kept) where the tank is known, else 80 l; or the litres by hand.
- **Tyre temperatures** is off by default. If your car is coded to report tyre temperatures, select the unit shown in iDrive. The BC pressure card shows each available reading below its wheel in the cluster app’s selected units.
- **Tyre pressure unit**: as the units (default), or bar, psi or kPa on their own.
- **Consumption unit**: as the units (default), or l/100 km, km/l or mpg on their own. The car's average is read in
  whatever unit its on-board computer is set to (l/100 km, km/l or mpg) and converted.
- **BC button**: the BC button on the indicator stalk cycles music → tyre pressure → consumption → hidden.
- **Units**: metric (km/h, km, °C, l/100 km, bar), UK (mph, miles, °C, mpg, psi) or US (mph, miles, °F, mpg, psi).
- **Speed limit**: *Camera + map* (default): the limit signs the front camera reads, else the limit of the road you are on from an offline OpenStreetMap map (see [Speed limit](#speed-limit)); *Camera*: each sign for 10 s, then it goes; *Off*.
- **Data sharing**: ask me / on / off (see [Data](#data)).
- **Demo data**: for trying the theme without driving.

The clock on the theme follows the car's clock (the time zone and summer time set in iDrive).

### 6. Updates

Updates never install on their own: Store → Settings → **Check now** → **Installed** → **Update**.

If you added the source under the old name `Cluster-adivro`, the Store stops with "more than the expected 1024
bytes" (GitHub redirects the old name): remove it and add `adivro-hub/cluster-threeads` (branch **main**).

### 7. If something goes wrong

- **The cluster goes dark and comes back in a loop:** press **Stop theme** and turn **Start with the car** off;
  if you can't, uninstall
  Cluster Threeads from the Store (**Installed**). Never kill the app's process: the head unit then deletes the
  app's data and, on a second crash, uninstalls it.
- **The build fails in the Store:** open an issue (template **Problem**) with the Store's error message.
- **It works (or not) on your car:** an issue with the **Car report** template helps the most.
- **Logs:** the app's log is `threeads_cluster.log` in the app's data folder on the head unit; the Store's phone page
  (Settings → **Phone access**) shows installs, errors and logs.

### Uninstall

Store → **Installed** → Cluster Threeads → uninstall. The cluster is BMW's again.

## Car picture

Off since 0.22.1: at full size the picture sometimes did not fit in the cluster's image memory when the engine
stopped. With the engine off the last drive (distance, time, average consumption) is still written in the map area.
The code stays (car.js, scripts/car.py) for something else in that place.

## Turn info on the HUD

With Google Maps or Apple Maps via CarPlay / Android Auto the BMW head-up display stays blank. Settings → **HUD turn
info** (off by default) puts the next turn there: arrow, distance, street or lanes, and the arrival time, in the bottom
right corner of the glass. *While a route runs* or *Only turns under 1 km*. A sample shows for 10 s when you switch it
on. Size 100-150 %, position (left / right, up / down), white or amber. It works with the theme stopped too.

- When BMW's own navigation guides, its card stays: the HUD layer is taken off.
- Waze sends no turns, so with Waze the HUD stays blank.
- It doesn't need the HUD Navigation app. A car without a head-up display: the status screen says *HUD: not on this car*
  and it stops trying.
- In Maps on cluster, don't pick the HUD as a display while this is on: both would draw there.

## Language

English by default. Settings → **Language / Limba** → *Romana* switches the texts on the cluster (turn card, date,
BC cards, volume) and the app's screen to Romanian (without diacritics, as the app's screen has none). *Thai* switches the
texts on the cluster to Thai; the app's screen stays in English (its fonts have no Thai). The cluster's font is Noto Sans
with Noto Sans Thai, so street names, songs and car messages show with their diacritics or in Thai whatever the language.
Greek, Cyrillic and Vietnamese are in the font too, and Chinese (Simplified and Traditional) and Japanese (~9,500 common
characters, Noto Sans SC) are drawn into the font as they appear. Other scripts (Korean, Arabic...) are not shown; the
song's cover still is.
The settings' own labels stay in English. Check Control message names come from the car, in the language set in iDrive.

## Speed limit

The car does not give apps the limit it shows on the cluster / HUD, so the theme works it out (0.32.0, Romania only for now):

- the **map**: an offline OpenStreetMap map of Romania's roads in the app (`map_limits_data.js`, ~13 MB, made with
  `scripts/map_overpass.sh` + `scripts/map_limits.py`): the road's limit where OSM has it, else by the law (50 in a town,
  90 outside, 100 on an expressway, 130 on a motorway; streets 50). The car's position on the map (iDrive's navigation)
  finds the road; it is **used on the head unit only, never stored, logged or shared**;
- the **camera**: a limit sign it reads wins, until the first junction after it, the limit's end, or at most 500 m
  (30 or less in a town) / 1 km (town) / 2 km (outside). A sign right at a junction is ignored (side roads' signs), and
  on a motorway a sign under 60 needs to be seen twice (exits).

A new value blinks 5 s, then stays until the next one. Short limits missing from OSM (school zones, crossings) come from
the camera only; OSM can be wrong or old where nobody mapped it. Without the map or the position it falls back to *Camera*.

## Car warnings (Check Control)

The theme's panel covers the car's own Check Control message, so the theme shows it itself: a small line under
the date with a red or yellow triangle and the message name (white while new or red, grey for an older yellow
one). The car's warning lights (seat belt, brakes, airbag...) are drawn by the cluster above the theme.

> **Not working yet (0.16.0):** on the developer's car the warning list does not reach the theme, so no line is
> shown; it is being fixed. Until then the warnings are in iDrive (Notifications). The status screen's
> **Check Control** line shows what the car answers.

## Data

On the first start the app asks whether you want to share data with the developer (**Yes, share** / **No**). The
theme works the same either way, and you can change your answer any time in **Settings → Data sharing**.

With **Yes**, the theme collects:

- the car's **VIN** and its control units (which ones are there: model, engine, software versions), read once per
  start with read-only diagnostics;
- the **traffic signs** read by the front camera: type, value, plate, side and position relative to the car (metres
  ahead / to the side), and the car's speed. **No GPS, no location**;
- **map and theme problems**: on each warning or error in the app's log, the log lines just before it;
- a random id for the install and the app's version and units.

Never collected: your location or destinations, street names, music / radio, contacts, camera images.

The app only writes the data in its own folder on the head unit (at most 50 files; **No** deletes them). It is sent
by a separate, optional Store tool, **Cluster Threeads data sharing** (same source, see the installation guide), which
posts each file to the developer's server and then deletes it. Without that tool nothing leaves the car. The server
keeps only the fields above, no IP address ([server/](server/README.md)). The server is online since 0.1.1 of the tool.

### Deleting your data

The app's status screen shows **Data sharing** with the install's id, e.g. `id 1a2b3c4d` (the first 8 characters
of the random id; it is made the first time you share). To have everything sent from your install deleted from the
server:

1. turn **Settings → Data sharing** off (this also deletes what is still waiting in the car);
2. open an issue with the **Delete my data** template and that id. Don't post the VIN: the id is enough.

The data is deleted and the issue closed, within 30 days at the latest.

## Radio station images

Images for 11 Romanian stations are included (Actualitati, Digi FM, Digi24 FM, Europa FM, Guerilla, Kiss FM,
Magic FM, Pro FM, Rock FM, Romantic FM, ZU): the logo on the card and a cover on the right. The logos belong to the
stations. To add others, put them in `data/radio/` and run `node scripts/radio.js`; see
[data/radio/README.md](data/radio/README.md).

## Development

```sh
node test/cluster_tema.test.js && node test/warn.test.js && node test/hud.test.js && node test/car.test.js && node test/doors.test.js && node test/telemetry.test.js && node test/map_limits.test.js && node scripts/check-node8.js
sh scripts/map_overpass.sh osm && sh scripts/map_overpass.sh osm https://overpass.openstreetmap.fr/api/interpreter streets && python3 scripts/map_limits.py osm/*.osm   # the speed limit map (pip install osmium)
node native/threeads-telemetry-d/test/test_sender.js && node server/test/test_worker.mjs   # the sender tool, the server
python3 kit/tools/build.py --preview-only threeads_cluster     # no SDK needed
```

The head unit runs Node.js 8: no `?.`, `??`, `catch {}` without a parameter, `.flat()`, `Object.fromEntries`.

## Licenses

- Theme code: MIT ([LICENSE](LICENSE)).
- `kit/`, `deploy/`: [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) at 22f120e, MIT
  ([LICENSE-kit](LICENSE-kit)).
- `apps/threeads_cluster/cluster_render_client.js`: MPL-2.0 ([LICENSE-nav.txt](apps/threeads_cluster/LICENSE-nav.txt)).
- Noto Sans, Noto Sans Thai and Noto Sans SC fonts: SIL OFL ([OFL-Noto.txt](apps/threeads_cluster/OFL-Noto.txt)).
- Inter font (the two circles layout): SIL OFL ([OFL-Inter.txt](apps/threeads_cluster/OFL-Inter.txt)).
- `apps/threeads_cluster/map_limits_data.js`: map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL 1.0.

Not affiliated with or endorsed by BMW AG. BMW and iDrive are trademarks of BMW AG.
