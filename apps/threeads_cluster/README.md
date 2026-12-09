# Cluster Threeads (`threeads_cluster`) – "big map" cluster theme

The X5 cluster redrawn on the `panel` target of **cluster-render** (1920x720, the whole cluster, over the BMW gauges,
under the warning lights): the map from **Maps on cluster** shown big (we host it, we don't decode it), small speed and RPM,
while what belongs to the car (range, clock, gear, on-board computer, warning lights) stays drawn by the car.

Design in Figma: https://www.figma.com/design/qlUA3eDNAonly4DCkcnEu1 (variants A, B, B2, B3, B4a, **B4b**, plus board C with the technical areas).
Current variant: **B5** (since 0.3.0, after the second in-car test):
- **the map on ~2/3 from the left, on the full screen** (also over the bottom BMW area, at your request: speed limits,
  Check Control messages and the BMW strip are no longer visible; warning lights are). The stream is cropped to the right, so the car ends up
  at x ~620, **left of the camera**. In B4 the road (the middle of the map) fell under the camera and looked narrow;
- **the right edge is slanted at 25°** (like "/", from x 1440 at the top to x 1104 at the bottom), with the **M stripes** (light blue,
  dark blue, red) on the map side, against the edge: the black starts exactly at it;
- **RPM on the edge:** a white line next to the stripes, on the map, that fills from bottom to top (red above 4400 rpm);
- **on the left, vertically centred, at the same distance from the edge as the speed on the other side:** only the arrow with the distance
  ("300 m") and the street, the lanes centred below them;
- **on the right, on black:** the big speed (no unit), alone, vertically centred. Its box starts at x 1440, after
  the map window (0.3.1). We don't show the gear: BMW draws P / D at the bottom, over the theme;
- **the bottom row (y 648, the size of BMW's P), same font and same colour:** on the left the arrival time, time and km remaining
  ("14:58   26 min   18 km"), on the right the range, RPM in thousands and average consumption ("611 km   2.2   7.4 l", no mode: BMW writes it at the bottom, with P,
  `KombiIF.statusRangeTankStatus.range` and `statusBordcomputerAverage`, like Live Data). Whatever is missing is skipped.
  The map has no border (outline, shadow) at the bottom and on the left.

B4 (drawn by you in Figma, B4b) stays in the settings: speed, RPM and consumption on the left, the card on the right,
the map across the full width down to y 568.

B2 and B3 stay in the settings. The BMW on-board computer window is now where the car draws it (in the middle of
the tachometer, 1150,190 320x320), and their card sits under the camera, to the left.

**First in-car test (07.12.2026, v0.1.0, B3):** the theme starts, the map across the full width, the speed label and
the bottom BMW strip are visible. Problems, fixed in 0.2.0: the turn card sat under the driver camera; the
on-board computer window showed the tachometer (it was bottom right, the on-board computer is higher); the map covered the
speed limits and the BMW messages above the strip.

**Second in-car test (07.12.2026, v0.2.1, B4):** the road sat in the middle, under the camera, so it looked narrow. Consumption
showed 0: `ResetLogic.averageConsumption` / `currentConsumption` don't give the consumption on the X5. Fixed in 0.3.0 (B5 + another signal).

**The font (since 0.3.0):** Barlow Medium (SIL OFL 1.1, license in `OFL-Barlow.txt`), chosen because it resembles the BMW
font on the cluster. The BMW font (BMW Type Next) is proprietary and cannot be put in the app. The kit only has Ubuntu, so
the Barlow atlases are baked by `scripts/bake-barlow.py` into `barlow.js` (the build only takes `.js`):
`python scripts/bake-barlow.py /path/Barlow-Medium.ttf` (the .ttf file from google/fonts, `ofl/barlow`).

**Gear and mode (since 0.3.0):** `VehicleInformation.statusGearboxDrive` / `DataPowerTrain2` and
`FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience`, the same as in Live Data. The central screen
shows them in the "Speed / RPM" row, and the log has the first raw value of each.

**Consumption (since 0.3.0):** the on-board computer's average consumption, `KombiIF.statusBordcomputerAverage.consumptionAverage1BC1`
(in tenths of l/100 km, 65535 = no data), the same signal the kit's Live Data app uses, re-read
every 10 s. Hidden until a value arrives or if the car's unit is not l/100 km. Instant consumption has no simple
signal (Live Data computes it from the diesel flow, with calibration), so we no longer display it. The central screen shows
the raw value next to the displayed one: compare it with the average on the on-board computer.

**Map zoom:** chosen by the phone (with CarPlay, iOS; Maps on cluster has zoom only for Android Auto).
The cluster map is a different stream than the central screen. We only place it; the **Map** setting (since 0.2.1, only for
the full-width map variants: B, B2, B3, B4; B5 shows the whole stream anyway) chooses how:
- **Full width** (default): the map width (1088 px) stretched to 1920 px, cropped at top and bottom;
- **Whole map:** everything the phone sends (1088x480), at the window height, centred (~1288 px wide),
  with the edges faded into black: you see more and it is less stretched.

Status: **v0.3.0, ready to install from the Store; B5 (the final design, approved on images) not tested in the car.** It is the second app in this repo.
The Store builds it like Termene, after a merge to `main` and a push.

```sh
node apps/threeads_cluster/preview.js preview/sim --sim   # B5 simulation: 120 PNG frames (12 s, 10/s) from a made-up drive, to make a GIF from
node apps/threeads_cluster/preview.js             # PNGs of the cluster in preview/cluster_tema/ (a-*, b-*, b2-*, b3-*, b4-*, b5-*, *-full-map)
python kit/tools/build.py --preview-only threeads_cluster                                     # build without the SDK
node kit/tools/preview.js dist/threeads_cluster preview/threeads_cluster BTN_TOGGLE wait=2 render   # the central screen
node test/cluster_tema.test.js              # 33 tests
node scripts/check-node8.js                 # syntax for Node 8 (apps/av_termene + apps/threeads_cluster)
```

## How it works

| File | What it does |
|---|---|
| `layout.js` | the variants' coordinates, the map crop (`src_*`), the area hidden by the cowl (measured on a G01), the bottom BMW strip |
| `shaders.js` | 6 small GLSL ES 1.00 shaders (background, dial, label with bar, digits, turn arrow, lanes) and the JS twin of each, used by the preview |
| `turn.js` | what the turn card shows: the arrow by direction, the distance, the street (no diacritics, shortened), the arrival time in Romania's time, time and km remaining |
| `nav.js` | the next turn from the car's guidance, copied unchanged from bimmer-lab/apps `shared/nav.js` @bfecc14 (MIT, `LICENSE-nav.txt`), ported from Redline |
| `theme.js` | sends the layers to cluster-render, `host` for the map, `cutout` for the on-board computer, updates the values |
| `art.js` | what is sent only once: the digit atlas (r8), the labels and the card's two fonts (from the kit's Ubuntu atlases, repacked) |
| `fake_cr.js`, `preview.js` | fake cluster-render client and the compositor that makes the PNGs |
| `app.json` | the app: signals (speed, RPM; guidance `_optional`), the MAIN screen, settings (variant, on-board computer window, demo) |
| `main.js` | the kit app: the Start / Stop button, the status screen, speed / RPM from `kit/car.js`, guidance, "Stop all" |
| `cluster_render_client.js` | the Node 8 client of cluster-render, copied unchanged (MPL-2.0, idrive-apps@067c04a) |

Layering on `panel`, bottom to top:
1. **what is under the panel**: the BMW gauges and the bottom BMW strip (clock, range, temperature, gear, seatbelt light);
2. **the map**, put by Maps on cluster into the panel when it receives `host` (PROTOCOL.md "Hosting from layers"); it sits right under
   the *anchor* (our background, which covers the rectangle);
3. **the background** (`effect`): opaque black over the BMW gauges, transparent in the map window (with vignette and frame) and in
   the bottom BMW strip. The window stays filled (dark grey) until the service says the map has reached the panel, so that
   the BMW gauges don't show through it. After the map leaves, it stays open for another 8 s;
4. **the labels** (`effect` + digits from the atlas + a static image for the unit);
5. **the on-board computer** (B2): a `cutout` (PROTOCOL.md "Cut-outs") opens a window through all layers of the
   panel, the map included, so you see the on-board computer drawn by the car, switched from the stalk as now.

Cost: at start ~172 KB (digit atlas, labels, card fonts). While driving, a speed change means 3 `uniform` messages
(under 400 bytes), at most 10 times per second. The map costs as much as on its own slot (at most 1088x480 per frame),
not as much as the whole panel.

## Turn and ETA

The card (520x150, top centre, as in Figma):

- **left**: the arrow and the distance to the **next manoeuvre** ("300 m"), the street below it. At a roundabout: "Exit 2 - …".
- **right**: arrival time, time and km remaining to the **destination** (the end of the route), not to the manoeuvre.
- **under the card**, a row that appears only when needed:
  - **lanes**: white arrow for the lanes to follow, grey for the others, with solid or dashed lines between them.
    At most 8 are shown, around the lanes to follow; two dots on one side mean there are more lanes there.
  - **"then"**: the turn after, with the distance to it when known ("then ← 120 m"). It appears when two turns come
    one after the other.

  The rules come from `nav.js`: "then" at most 150 m away or when the phone sends it by itself, never after a
  "straight". The row shrinks to the number of lanes.

Where the data comes from (read only):

- **The turn**: `GuidanceEventList.queryContent`, once per second while a route is running (`nav.js`, like Redline and
  HUD Widgets). A turn older than 3 s no longer appears. A direction the car's catalogue doesn't name gives a dot,
  never a guessed arrow.
- **Time remaining**: `Guidance.finalDestinationInfo.travelTime`, the same source as waze-on-cluster. We compute the arrival time
  ourselves: Romania's time plus the time remaining, because CarPlay sometimes sends the time in UTC.
- **Km remaining**: the distance from `finalDestinationInfo`, if it arrives. The field name is not confirmed on the X5: the app writes
  the keys of the structure to the log once, without values. Otherwise `distanceToDestination` from the next turn is used,
  which is approximate.

What it works with:

- **Apple Maps and Google Maps** via CarPlay send the turns, so the card appears.
- **Waze** via CarPlay sends neither manoeuvres nor ETA (idrive-apps#55, Redline #91). The card stays hidden: nothing
  on the unit can make it up.
- The Maps on cluster card doesn't help here: it appears only on the map slot, not when the map is hosted.

How it is drawn:

- **Text**: native cluster-render `text` layers (≥ 0.8.11; we require ≥ 0.8.19 anyway for `cutout`).
  The two fonts are sent once (~85 KB), then a distance change costs a ~50-byte message.
- **The arrow and the lanes**: two small shaders, no loops. When the manoeuvre or the lanes change, a few
  `uniform`s are sent. The row changes its shape (`set`) only when the number of lanes changes or "then" appears or disappears.

## Installation (via the Store, with your confirmation at every step that writes to the unit)

The app lives in `apps/threeads_cluster/` of this repo: the Store sees it as an app of the source
`adivro-hub/Cluster-adivro`. It is installed and uninstalled separately.

0. **cluster-render must be on the unit** ≥ 0.8.19, ideally ≥ 0.9.0 for the anti-loop guard. It comes with
   **Maps on cluster**, from the `robertnisipeanu/idrive-apps` source. The app screen shows whether it finds it:
   the "cluster-render" row is red if it is missing.
1. The code reaches `main` (merge + push). Any later change = new version in `app.json` + push.
2. Store → refresh the source → install **Cluster Threeads**. The Store builds it with the unit's SDK, like Termene.
3. Do the first start **parked**, with the ignition on (steps below). The app **does not start by itself with
   the car**: the theme appears only after "Start theme".

## Risks

| Risk | What the prototype does | What remains |
|---|---|---|
| **KOMBI restart loop** (#321): a layer that is too heavy makes the cluster restart at every mapping | 4 small shaders (< 4 KB, no loops), no video, no mesh, ~100 KB at start. cluster-render ≥ 0.9.0 has a *loss guard*: an app found guilty twice in 10 minutes is stopped until the next ignition | first start only parked; if the cluster goes dark, **uninstall from the Store** (not `kill`). The anti-loop guard is on the service side, so the version must be checked |
| **Upload budget** (5500 KB/s, shared with the map and the HUD) | ~0 bytes/s while driving apart from the map. The hosted map costs as much as on its own slot | if stutter is visible: `always_packed`/`hosted_vpp_scale` from waze-on-cluster (experimental) |
| **Covered warnings** | the panel is *under* the warning lights (verified by the cluster-render author). On warnings or with the door open, KOMBI blocks the slots and takes the theme off the screen by itself. The BMW strip (seatbelt light, gear) is transparent | **Check Control pop-ups** may stay under the theme (that's why `cutout` appeared). To check in the car; if they are hidden, we add a cutout in their area (step 6) |
| **The gear letter** covered, in which case BMW puts a black box over the theme | the bottom strip is transparent (y ≥ 652) | to be confirmed on the X5 |
| **The cowl** hides the top corners | the G01 measurement is in `layout.js` and the tests check it (map corners of A, the dials, the turn card) | to be confirmed on the X5 (photo) |
| **Conflict with Maps on cluster** | we send nothing to waze-on-cluster. Only `host`: when we exit, the map returns to its slot | if it is too old and doesn't know `hosted`, the map is drawn at its place in the stack (still in the window) |
| **Conflict with other themes** (Cluster Themes / Redline on panel) | among several hosts, the theme drawn highest wins | **don't run two themes at once** |
| **The HUD** | we don't touch it. The panel has its own scene id (0x010004f8), separate from the HUD | if KOMBI refuses the id, the panel falls back to the HUD's id and the two exclude each other (logged by cluster-render) |
| **On-board computer window** misplaced | the position is adjustable (`bmwRect`) and tested not to enter the strip | must be measured from photos (step 5) |

## In-car test steps

Car parked, ignition on, ideally with a charger on the battery. You confirm every step that writes to the unit.

1. **Read only**: `cluster-render status` (version, `host_layers`, `cutout`, upload ceiling) and
   `cat /run/waze-on-cluster/status.json`.
2. **Install from the Store**, then in the app **Start theme**. The screen must show "cluster-render: connected",
   and the cluster the theme within 1–3 s. If it goes dark and comes back in a loop: **Stop theme** or "Stop all"; if that's not
   possible, uninstall from the Store. Then send the app log (`threeads_cluster.log`) and the cluster-render log
   (`/var/opt/cluster-render/log/cluster-render.log`).
3. **The map**: phone connected, CarPlay on. The window opens when the map arrives, and `status` shows the host
   `live`. Disconnect the phone: the window closes after ~8 s, without the BMW gauges showing through it.
4. **The bottom strip**: the BMW clock, range, temperature and gear are visible, with no black box. Start the engine
   without a seatbelt: the seatbelt light must be visible.
5. **Calibration (B4)**: a photo with the theme running. Nothing important under the top camera; the speed limit and
   Check Control messages are visible under the map; speed, RPM and the card are not cut by the cowl. Consumption: on the central screen
   the "Range / consumption" row and the raw value; compare with the car's on-board computer (we need a photo with
   both, to confirm the scale). B2 / B3: the window is moved from Settings (X, Y).
6. **Warnings**: the door open (does the theme disappear and come back?) and a Check Control message, for example "press the brake"
   at start (is it visible over the theme?).
7. **Short drive** with Google Maps or Apple Maps: speed and RPM follow the needle, the map doesn't stutter. The turn card
   shows the correct arrow, the distance decreases, and the arrival time matches the phone. At an intersection with several lanes:
   the white lanes are the ones from the phone, and "then" appears at two close turns. From the log: the keys of `finalDestinationInfo`
   (for km remaining). Then the same with Waze (no card, as expected).
8. **Stop**: **Stop theme**. The map returns to its slot, and the BMW cluster comes back whole. Same with "Stop all".

## Existing alternative

**Cluster Themes** (`bimmer-lab/apps`, MIT, in the Store) already makes themes on `panel` with a hosted map (the M, Sport,
M view, Vector themes with "Show Waze map inside the theme"). It doesn't have a layout with a full-width map and the BMW on-board computer
visible, but it's a path tested by others if you want to see first what a theme looks like in the car. The cowl and
seatbelt measurements in `layout.js` are taken from there.
