# Journal

Newest first. No personal data (the repo is becoming public).

## Unreleased: 0.49.4, the km left and the range at arrival right

- "La mine, modul full - pe cluster - distanta totala nu este corecta ... nici autonomia nu este corecta. Uneori avea
  pana la primul viraj (cand era mai departe)": a manoeuvre's distanceToDestination is the way from the manoeuvre to
  the destination, not from the car. In the CarPlay drive of kit/tools/fixtures (09.11.2026) it stays 8985 while the
  turn comes from 1 km to 700 m, drops only after the turn, and is 0 on the destination itself. turn.cardView used it
  as the way left: short by the way to the turn, and with the turn further than what is left after it (5.1 km, then
  3505 m) the 0.37.1 floor showed only the way to the turn.
- "Verifica ce apare in road - acolo era corect": Road (the user's own app, its 0.6.4 of 14.12.2026)
  reads finalDestinationInfo's formattedDistance ({ distance: "54", unit: KM }): the car sends the way left only as
  that text, so the theme's destinationOf found no distance. It reads it now, first; then the way to the turn plus the
  turn's distanceToDestination; the manoeuvre's distanceToDestination alone is no longer used. The range at arrival
  (Full's row, Part's circle) uses the same number.

## 0.49.3 (01.01.2027): the range at arrival in Part's circle

- "Pune autonomia la destinatie si in cercul din Part" ... "Nu, dedesubt, rand nou": the range at arrival (the car's
  range less the way still to go) on its own row under the arrival time, centred: "515" and the pump, as Full's
  (white-grey, yellow under 100 km, red under 50; the drawing shared, _arrivalDraw). GC.eta.range: 32 px under the
  arrival. Hidden without a range or a destination. At least 30 px from the rim with one or two street lines.
- preview.js: g-sim-* (the simulation on Full, night, day and the tyre card); pc-sim-* with a range.

## 0.49.2 (01.01.2027): one Part: the circle with CarPlay, Android Auto's own card

- "2 si 3 sunt acelasi ... Nu putem face o singura optiune?": the setting "Card" is gone (hidden; a saved "none" reads
  as the circle): Part shows our circle with CarPlay; with Android Auto ours is off (as before) and Google draws its own
  card in the map, at the safe area's right edge, centred up / down (~x 580-1040 by the stripes), the car left of it.
- BC in Part ("Vreau sa apara in acelasi cerc ... A 3-a apasare revine la viraj sau dispare pe android"): the
  button now goes pressure, instant consumption, back. The pressure shows in the turn's circle (GC.bc), dark as
  Full's tyre card: the car seen from above, the pressures and temperatures beside it, the wheel dots. It also shows
  with no route. The content is at least 30 px from the rim, as in the turn ("nu vreau padding interior mai mic de
  20"); the rear row 14 px closer to the front one ("pune cifrele de jos mai sus"). Step 2 keeps the turn and shows the instant consumption in the bottom row, in the average's place, as Full's
  strip ("Ala de consum nu imi place ... sa se schimbe cifrele din dreapta jos"). It is written like the average
  ("6.8 l", standing "0.9 l/h"): "6.8 l/100" took the row into BMW's COMFORT / P hole. On the third press the turn
  comes back, or nothing (Android Auto, no route). The speed limit stays beside the speed. Layers: 50 with the song.
- Part's map by the phone kind (as G's): CarPlay b8pc3 (the circle's: x 200..892, narrow, so CarPlay centres the car at
  ~546, midway between the map's left edge and the circle: "Rosu cu galben ar cam trebui sa fie egale"; b8pc2 of 0.49.1
  put it at ~500), Android Auto b8wl (Part +
  song's of 0.48, its card whole); the phone last seen at build, setGPhone on a change (from its next connection).
- Settings: two layouts (Full map, Part).
- By day the map's vignette (110 px to black at the stripes and at the bottom) is 12 px: on the light map it was a dark
  grey band ("pe alb, umbra aceea de pe harta ... este prea inchisa si vizibila", the user's photo).
- Part: the speed's digits 104 px (were 128) and the circle bigger ("In part, vreau viteza font mai mic si cercul mai
  mare"): the circle's left edge kept (1092), 347 wide to 35 px before the limit (x 1474), the limit 35 px before
  "149" (x ~1609); the rows moved down with it, the street 290 wide. "km/h" under the smaller digits.
  Then 40 px further left ("Cercul mai in stanga", three renders, "40 px mai in stanga"): the stripes through its
  right half, 75 px to the limit.
  10 px more between the street and the arrival ("Mai pune 10px intre strada si rezumat"), the block centred.
- preview.js: PREVIEW_PHOTO=<1920x720 RGBA> puts a map photographed in the car in the map's window.

## 0.49.1 (01.01.2027): Part's circle smaller on the speed's line, 35 px to the limit, the car further left; no "Circle"

- The map "Circle" is gone ("Nu imi place, nu o vreau"): its layout, settings picture and code; a saved 'circle' reads
  as Part (alias).
- The car: CarPlay keeps the safe area's left for its card and puts the car in the rest, so 0.49.0's b8pc1 (wider to
  the left) moved it right ("Am impresia ca ai dat-o mai in dreapta"): b8pc2 is narrower from the right (x 200..800).
- The speed limit was under the circle's right edge ("limita de viteza e bagata undeva"); tried on its rim, then ("Nu,
  langa viteza, cercul mai mic.. fara urmatoarele viraje"): the limit back beside the speed, the circle 280 wide (ends
  14 px before it), no next-turn row (GC.next null), on the speed's line (y 334: "Cercul pe aceeasi linie cu viteza"), 298 wide, grown 30 px to the left ("Poti mari putin cercul spre stanga"), the arrow 54, the rows 12 px higher ("Spatiul ... pare prea mic" under the arrival), no line, the arrival 23 px ("Fara linie si ora si minutele mai mari"). The street 25 px in the smaller circle ("Strada Plopilor poate fi
  putin mai mare"). 35 px between the circle and the limit and between the limit and the speed's first digit ("35px la fiecare, cercul mai in stanga"): the limit at 1425, the circle's right edge at 1390. The sign's drawn top at one height and centred on the axis for every sign; a street on two lines (split evenly) with the sign smaller (46): "Daca sunt doua randuri, sa se faca si sageata mai mica". Previews part-card-limit, pc-sign-*, pc-road-*, pc-sim-* (149 km/h, DN / A / DJ, one and two lines).

## 0.49.0 (01.01.2027): the turn in a circle: Part on the M stripes, and a new map "Circle"

- Part + turn card: the turn card is now a circle centred on the M stripes halfway down ("Indicatiile le vreau ca cerc
  pe jumatatea liniilor M"): the arrow, the distance (bold), the road number and the street, the next turn, the
  arrival time and the time left; black at night, white by day ("Card colours"). Its map layout b8pc1: the car and the
  route ~120 px further left ("ruta cu masina mutate putin mai in stanga").
- New Map "Circle" (the user's Figma "BMW iX · B3"): the map on the whole panel, the same circle on the left (centred
  between the panel's edge and the camera), one band at the bottom round the COMFORT / P hole: the song (title only),
  the km left and the range at arrival, the limit and the speed (bold, no km/h), the values. Its CarPlay map layout
  gcc1: the car right of the camera. With Android Auto its own card, ours off; the tyre card hides the circle.
- Settings: four layouts as pictures (Full map, Circle, Part + circle, Part + song); the card colours as two circles.
- theme.js: the circle module (_buildCircle / _circleTurn, 9 layers); layout.js GC, gCircleView, GC_MAP_CP,
  PART_CIRCLE_MAP; a bold digits option (num.bold: the digits twice, 1 px apart). Tests for both.

## 0.48.0 (01.01.2027): over the limit: the sign flashes red, the card stays black

- The user: "bg ramane negru, cercul cu limita devine rosu si palpaie 5 secunde. Atentie, daca intre timp viteza scade
  sub limita, atunci se opreste. Acum palpaitul continua." Over the limit the sign's red face (a red disc, the number in
  white; its own layer over the sign, refs.limitRed) flashes twice a second for 5 s (ALERT_MS), every layout; the
  sign itself stays on. Under the limit again: it stops at once (it went on to its end before).
- The red card of 0.41-0.47 is gone (its picture, G.tower.red), the speed stays white.

## 0.47.0 (31.12.2026): over the limit: the card red, the speed blinking

- The user: "N-as vrea sa mai palpaie tot ala, este static, dar sa palpaie viteza si sa se coloreze toata cu rosu, cu
  textul ... negru, unde e alb acum. Si sa faca 5 secunde de 2 ori pe secunda." G, on crossing the limit: the speed's
  card red and still for 5 s (RED_MS), the speed digits and km/h black on it, the digits blinking twice a second
  (RED_BLINK_MS 500), the sign on (it no longer blinks in G). Then as before; once per crossing as before.
- The other layouts keep the sign's blink (3 s, once a second). Preview g-red (on) and g-red-off (the blink off).

## 0.46.1 (31.12.2026): the settings open again

- A driver (0.45): "the settings menu didn't show up anymore". Cause: the settings page draws in Inter, and the kit
  took the font from the app's inter.js module, which the theme's own drawing (art.js prep) had already changed once
  the theme ran (base64 moved to alpha0, alpha null): the page threw on its first frame. The emulator test drew it
  without the theme, so it passed. In the car (0.46.0, photo 31.12): Settings lit, the page black. fonts.add now takes either form and leaves the module alone (kit test).
- Whatever fails on the app's settings page from now on: the kit's list in its place and a warning in the log
  (telemetry incidents), so the settings always open.

## 0.46.0 (31.12.2026): the settings page by what the settings do

- The user (0.45.0): "nu trebuie sa fie toate egale, unele sunt legate de design". The page is now grouped
  (settings_sheet.js, the kit's ctx.settingsSheet hook; the kit's tile sheet of 0.45.0 is gone):
  - left, "On the cluster": the three layouts as pictures, one choice (Full map, Part + turn card, Part + song: Map and
    Card together); under them Card colours as a night and a day card, greyed with Part + song (no card there);
  - right: On the road (speed limit, units with what they mean), App (language, data sharing), a row each, the
    values as wide as their names; the buttons under them (Start / Stop theme, More settings, Stop all).
- The knob goes through it in that order; Stop all's "press again" shows in the left panel's free corner.

## 0.45.0 (30.12.2026): the settings as tiles

- Settings open on one page, no scrolling: a tile per setting with its values as buttons (kit sheet.js tileSheet,
  hooked by ctx.settingsTiles in mgu.js wireSettings). Map shows two small pictures (Full / Part) to press.
- Knob / tilt up-down go through every value in order, a press picks it; Done, Start/Stop theme, More settings
  (the old full list: consumption unit, history, QR log) and Stop all on the left.
- Card is greyed out with Map: Full ("Only with Map: Part").
- The look of Figma 362:60 (proposal A): Inter (the app's font, kit fonts.js add), blue accent, segmented controls,
  texts in the Language setting (Romanian with diacritics; Thai: English). The map's pictures on the left.

## 0.44.0 (30.12.2026): BC in G: the instant consumption

- "La o alta apasare de BC, as vrea sa inlocuiesc consumul mediu cu instant": G's BC steps: the average on the strip
  -> the tyre card (hidden by itself after 10 s, back to the average) -> the instant consumption in the strip's row
  ("12.4 l", standing "1.3 l/h"; "inst" under it, the strip's picture redrawn) -> the average. main.js bcApply(): G's
  step 2 is no card but theme.setConsInst(true). The instant one is L.FuelFlow's (the injection counter), as B8's.

## 0.43.2 (30.12.2026): the range at arrival no longer comes and goes

- "A aparut si a disparut", "Nu m-am deplasat", "Aparut cateva secunde. Acum nu mai apare" (the photo: "46 min · 29 km
  · 23:49"): the number and its pump were 12 px short of the card's right padding, so a minute's change hid them.
  The card 455 wide (was 427; Part's card too); when even that is short, the number without its pump, hidden only
  when the number alone doesn't fit.

## 0.43.1 (30.12.2026): the range at arrival as one more item of the row

- "Dar stai, fa ca restul, sa nu para altceva": not bold and right-aligned any more but "  ·  581" after the arrival
  time, the row's font and size; only the number in its colour (white, yellow under 100, red under 50; on the day
  card's green strip the yellow / red on a chip).
- "La normal, pune aceeasi culoare": the normal one in the row's own colour (not white).
- "Pe light.. la fel, fara bg": on the day card the same, no chip (yellow / red on the green strip).
- "Adauga icon simplu de pompa", "Pe ambele", "Dupa", "pune un spatiu": a small fuel pump after the number, a space between, in its colour, day and night.

## 0.43.0 (30.12.2026): the range at arrival on the turn card

- "Poti estima autonomia cu care ajung la destinatie?" -> Figma proposals; the user's photo of the card: "Pare ca este
  loc pentru o sageata si niste cifre"; "Doar km. Poti pune galben la sub 100. Rosu la sub 50. Alb normal", "Doar
  cifra". G's card (Full, and Part's turn card): right in the arrival row, the car's range less the way still to go
  (turn.cardView distM), the number alone: white, yellow under 100 km, red under 50 (and below 0, "-18"); on the day
  card's green strip white, the yellow / red ones on a chip of their colour. One picture (C.arrival, +1 layer), redrawn
  when the number or its colour changes; hidden without a range or a destination, or when the row's texts would reach
  it. Previews g-arr-*.

## 0.42.1 (30.12.2026): how long a route waits for its first turn (log only)

- Twice on 30.12.2026 the turn card came "singur, dupa un timp" at a route's start (the event list is asked every
  second while a route runs). main.js: once per route, when the first turn comes more than 5 s after the route began,
  a warning: the seconds, what the card line said meanwhile (e.g. "route without turns" xN) and the speed. Nothing
  shown changes.

## 0.42.0 (30.12.2026): Part map: the full map's turn card, or nothing

- The photo (Map: Part, Card: Round): "Scoate ala negru cu melodia si directia ... Unul din ele sa fie fara nimic, doar
  cu cover-ul in dreapta si muzica acolo", "nu mai vreau indicatiile in Apple CarPlay": Card "None" (B8) now has no
  turn card and no arrival with CarPlay either (as with Android Auto, which draws its own); the cover on the right
  and the song under the speed as before. G keeps its card.
- "Foloseste indicatiile asa cum sunt in harta full": Part's Card is now "Turn card" (cardStyle 'card': B8 None with
  G's black card, the road numbers and the next turn, on the map at 70,229, 427 wide; Day / Night as Full: "Card
  colours" shown with both maps) or "None"; round and classic gone (aliases: a saved one becomes the card).

## 0.41.1 (30.12.2026): the red only on the card, the tower fully black

- In the car: "s-a colorat si partea de jos ... Nu vreau partea de jos in rosu ... unde e confortul, linia aia toata,
  aia ramane la fel": the red picture only down to the card's bottom line (Tw.top - 1), its foot beside COMFORT / P
  stays black. "E negru complet acolo?": no, #05070C at 94 %; now pure black, opaque, as the strip ([0, 0, 0, 255]).
- The dot that came with the red: as in the first versions, drawn over the car's COMFORT / P zone (660..720) the car
  shows it; 0.41.0's red went down over it, 0.41.1's stops at y 659.

## 0.41.0 (30.12.2026): the speed card blinks red over the limit

- "Cand viteza e depasita, poate facem cumva ca acel card sa palpaie totul in rosu.. cateva secunde": G's tower in red
  ([214, 32, 28], the same shape, one picture sent once, over the black one) shown with the limit sign's blink: 1 s
  period for 3 s when the speed goes over the limit, once per crossing (0.35.8). +1 layer.

## 0.40.0 (30.12.2026): our own low fuel and ice warnings

- "Mai exista o avertizare - de combustibil", "Nu am vazut-o niciodata. Si una de temperatura": on this car Check
  Control never sends its list (every start: "no basicList after 60 s"), so the cluster's own warnings, under our
  panel, were never written; the open doors come from the doors signal. warn.js Own: low fuel (range under 50 km;
  off again over 60) new for 15 s, then grey while low; ice (outside 3 °C or less, as the car's snowflake) new for
  15 s once, again after 4 °C. withOwn(): a red one or a door stays first, a new one of ours before a seen one, the
  rest as "+N". Texts: "Rezerva de combustibil", "Pericol de polei" (and Thai).

## 0.39.4 (30.12.2026): no distance: "toward" and the street on two lines, centred

- The photo (the phone sent no distance, only "toward Strada Mecanizarii"): "pune toward pe un rand si strada
  mecanizarii pe alt rand, centrate sus jos". On G with no distance and no road number: a leading toward / towards /
  onto / spre / catre / pe on the first line, the street on the second; with no distance the street's lines (one or
  two) are centred up / down in the turn part (sh.roadY), the arrow on their middle. With a distance as before.
  Previews g-nodist, g-day-nodist.

## 0.39.3 (30.12.2026): the warning grey by day, centred right of the speed

- "Avertizarea gri": on G's day look the warning's text (and "+N") grey [0.36, 0.39, 0.44] (white at night).
- "Si la mijloc intre viteza si dreapta": with the strip, the triangle, the text and "+N" centred at x 1656, between the
  tower (to 1481) and the strip (from 1830), at most 310 px wide (warn.center / maxW).

## 0.39.2 (30.12.2026): the day card's arrival strip in Google's green

- The day look in the car (photo): "Bara cu 49 min, 57 16:51 pune pe verde google": the strip [17, 150, 110] (0.35.9's
  card green), all its text white ("In light. Text alb"). Night unchanged.
- "Si sageata verde?" tried, then "Nu, pe negru sageata": the signs stay black.

## 0.39.1 (30.12.2026): no shade at the bottom of the map

- "Stai. Jos este o umbra", "Nu o vreau": G's fade to the panel's bottom (y 520..720, 90 %) not made with the strip
  (the default; G.fade.offWithSide): the map clear down to the bottom, one layer less.

## 0.39.0 (30.12.2026): fewer settings: the map type first

- "Fa ordine in setari - harta are 2 stiluri - full si part", "Sunt foarte multe.. nu mai vreau" (the user chose: 8
  shown). New "Map": Full (the map on the whole screen, layout 2027) / Part (the map between the gauges, B8); "Card
  colours" only with Full ("when"), "Card" (round / classic / none) only with Part; then Speed limit, Units,
  Consumption unit, Language, Data sharing. The other 11 "hidden": their saved values kept (a Thai 330e's "E %", km/l).
- main.js: once (_mapTypeV), a car that had chosen 2027 in the card setting (cardStyle g) gets Map Full; cardStyleOf()
  gives the theme 'g' with Full, else the card.
- The day look's first photo ("Textul la melodie, nu e negru"): with Card colours Day the song (artist, title, time)
  and the volume black on the light map (theme NS.song / NS.vol). Preview g-day-song.

## 0.38.1 (30.12.2026): no dark corner behind the song

- "Eliminam umbra aceea din colt stanga jos, am uitat": G.corner.off, its picture not made (one layer less).

## 0.38.0 (30.12.2026): the turn card for the phone's day map (setting), without the day / night probe

- "Nu, modul il pun eu din setarile carplay": the phone's own day / night choice never reaches the car, so no signal
  can tell it; the probe below (0.37.2, never published) taken out again. A setting instead, "Turn card colours
  (layout 2027)": Night (black, as before) / Day.
- Day (Figma 341:60 D: "Hai sa incercam cu alb si text negru. Dunga cu arrival time etc, pe negru", "Pe tot randul"):
  the card white, the distance, the street and the signs black (turn_icons draw(): fit.color, the ghost at 30 %), the
  pin's hole white, the next turn's distance a lighter black; the arrival row the night card's black strip, the whole
  width, no line above it. Previews g-day1..3.

## 0.37.2 (never published): looking for the car's day / night signal (read-only)

- "Noi stim cand harta este night/day?" (no: the phone switches its map when the car tells it; we read nothing of
  it), "Da, culorile": to change the cards' colours with it, first the signal. main.js dayNightNames(): once per
  version, 90 s after the start, the names in the unit's SOME/IP catalog (/etc/oap/someip/someip-interfaces.json)
  about day / night, dimming, twilight, the light sensor or the headlights, with their interface, logged as warnings
  (the telemetry keeps them). Nothing subscribed, nothing shown. Next: subscribe to the right one (app.json
  "signals"), sunrise / sunset as the fallback.
- "Carplay are varianta de zi/noapte, pentru harta. Asta ma intereseaza": also the strings in /usr/bin/carplay and
  /usr/bin/aapd about night / day mode, with the text around them (where the daemons read it from). Then a version that
  subscribes and logs each change, to test with the map on day and on night.

## 0.37.1 (30.12.2026): the km left never under the way to the turn, the pin's hole black

- The user's photo ("De unde iei distanta de jos"): "300 m Home" over "1 min · 0 m · 14:50". The km left come from the
  phone's destination info (finalDestinationInfo); it said 0 with a minute to go, and sure() lets a small one through
  under 60 s. Now never less than the way to the card's own turn (turn.cardView: toTurn, metres / km / mi / ft / yd).
- "Punctul ala transparent. Sau negru. A ramas albastru": the destination pin's hole was B8's blue (turn_icons HOLE);
  now the card's black on G (C.arrow.hole, passed to TI.draw's fit; the next-turn row's small arrow too). Preview g-dest.

## 0.37.0 (30.12.2026): the road numbers as badges and the next turn on the turn card (with 0.36.6)

- The user's photos (CarPlay's own card: "toward [401] Bulevardul 1 Mai", the next turn under it): "Am vazut ca primim
  si codul drumurilor", "Vreau simulare. Hai sa gandim si virajul urmator. Uite cum face carplay", Figma 338:60 (badge
  styles) and 340:60 (the simulation, "Ai grija la padding si centrarea icon-urilor"), "Arata ok.. hai sa vad in masina".
- L.roadCode: a Romanian road number in the street's text (CarPlay puts it there; the road data shapes in the shared
  log: description text NUM / NUM+): A and E green, DN red, DJ / DC blue, as on the road signs; a space only after the
  two-letter ones ("DN 1", not "Strada A 2"). On G's card a badge (a picture, redrawn when the code changes): with words
  before it "toward [DJ401]" on the first line and the rest on the second, else the badge first and the street after it.
- The next turn on its own row (nav.js nextOf: the second event however far, not only within THEN_M as "then"): a small
  arrow, the distance between them (when the distances to the destination give it), the street's badge (one picture)
  and the street (a text); 22 px in, centred on the row; fine lines above it and above the arrival.
- The big arrow centred on the distance and the street (one line or two) by its sign's white part (C.codes.mid).
- One background picture for every shape of the card (one / two street lines, with / without the next row), redrawn
  when the shape changes: G's turn card +3 layers (badge, next row, its street), the strip test with everything 61 of 64.
- Previews g-next1..4.

## 0.36.6 (in 0.37.0): the turn card black and wider, from the tower's left edge

- The navy looked bright blue on the cluster (the photo). "Da-mi ceva ce exista deja in fundal", "Si poate fa-l mai
  lat": Figma 337:60 (427 px wide: the map's blocks, the map's light areas, the tower's black); "Cu negru sa
  incercam ... sa inceapa de unde incepe cardul de viteza ... il depaseste in dreapta, la aceeasi inaltime", "Dar nu
  atat de lat": the card at x 1189 (the tower's left edge), y 195, 427 wide (to x 1616), black like the tower
  ([5, 7, 12]) with its outline and a fine line above the arrival; the time left grey-blue; the distance and the
  street 80 px wider.
- The tall picture (the street on two lines) made the first time it is wanted, not at the start (pixel memory).

## 0.36.5 (30.12.2026): the turn card navy

- "Ok, nu imi place verdele din cardul de directie. Propune niste variante de albastru din harta Apple": six blues in
  Figma (336:60: Apple's systemBlue light and dark, Apple Maps' route blue, deep blue, navy, night blue) on a map like
  the user's photo; the user chose 5, navy: the turn part #0B3B8C, the lanes #082C6A, the time left #7FA6EE; the
  arrival row stays dark. It stands apart from the light blue night map.

## 0.36.4 (29.12.2026): CarPlay's car between the two

- "Prea mult": the next photo had the car at x ~420, the middle of gcp4: this narrow, CarPlay keeps no room for its
  card on the left and centres the car (with gcp3's 1121 px it was ~230 px right of the middle). gcp5: the same
  760 px, 190 px further right (x 230), so the car at x ~610, still left of the sensor (x ~730..1160).

## 0.36.3 (29.12.2026): CarPlay's car further left (its route clear of the sensor)

- The user's photo (Google Maps over CarPlay, G): the car at x ~870 and its route straight up under the cluster's
  sensor at the top middle (x ~740..1180). "Ruta mai in stanga, sa nu fie in senzorul din mijloc sus", "Carplay doar":
  CarPlay's map layout 40 px further left and 361 px narrower (gcp4: x 40, w 760), so the car ~220 px left (x ~650).
  Android Auto's (gfull6) unchanged. The phone takes it at its next connection.

## 0.36.2 (29.12.2026): the tyre card: no light behind the car, bigger temperatures and title, even padding

- "De ce este luciul ala la masina?" / "Scoate lumina din spatele masinii": the soft light under the car (from Figma F)
  off (L.G.tyre.glow.a 0); the car stays as in the photo, only its own reflections lighter than the card.
- "Temperatura 20px", "Si titlu": the temperatures and the title 20 px (were 15 and 14); everything 6 px lower, the
  card 6 px taller, still 24 px above the song.
- "Padding cat e stanga dreapta atat si sus si jos", "Presiunea 30px": the pressure 30 px (was 38); the card 48 px
  narrower (292 x 294 at 56,230), so the values are 24 px from the sides as the title from the top and the car from the
  bottom (measured in the preview: 24 / 24 / 23 / 24).
- "Mai mult padding": 32 px on every side (308 x 310 at 56,214, measured 32 / 32 / 32 / 32); "Fara bar": the title
  only "PRESIUNE", no unit.

## 0.36.1 (29.12.2026): the tyre card centred, even padding

- "Te rog sa ai grija la padding", "Cardul ala nu are nimic centrat. Si nu inteleg ce ai facut cu masina": everything
  on the card's axis: the title centred ("PRESIUNE (bar)"), the car in the middle, the two columns mirrored round it
  (pressure and temperature centred on each other, each pair at its wheel's height), the dots on the wheels; 24 px from
  every edge and above the song's cover (340 x 288 at 56,236). Opaque: the map's lines showed through the card and over
  the car; the light under the car fainter.

## 0.36.0 (29.12.2026): G's tyre card at a BC press

- "Vreau propunere cand apesi bc sa fie afisata presiunea" -> Figma variants A..H; the user chose F with a black card
  ("Masina reala, card negru, valori si temperaturi", "In stanga"). A BC press in G shows a black card on the left,
  above the song (L.G.tyre, 340 x 340 at 56,190): the car seen from above (car_top.js) on a soft light, as one
  picture with the card (screen blend, so the black around the car disappears; sent on the first press, ~460 KB),
  the pressure (big) and the tyre temperature at each corner, a dot by each wheel in its state's color
  (L.tyreStates). The temperatures always (the car's °C unless the setting says °F). The song and the speed limit stay.
- main.js: in G the BC button only toggles the card (no consumption step); it hides by itself after 10 s.
- Layers: +14 (card, title, 4 + 4 texts, 4 dots); the strip test with everything open: 59 of 64. Preview g-tyres.

## 0.35.11 (29.12.2026): a hybrid's battery on the strip: "100%" over "E"

- The Thai 330e's photo (G, the strip): the consumption's row showed "E 100%" over "avg". The user: no "avg" under it,
  just "100%" with "E" below. The value without "E "; the strip's picture (its labels) redrawn when the battery comes
  or goes (theme._gStrip(batt)). Preview g-hybrid.

## 0.35.10 (29.12.2026): the speed-limit map loaded 20 s after the start

- "Unele elemente par ca se incarca mai greu": at the start main.js required map_limits_data.js (13.4 MB of
  JavaScript: 0.1 s on a PC, seconds on the unit's CPU under Node 8) while the theme was being built and the car's
  values subscribed. mapSync now loads it MAP_DEFER_MS (20 s) after the start (a timer), so the cluster is drawn
  first; the map's limit comes 20 s later (the camera's signs meanwhile).
- Still slow by design: the range, the tank and the consumption are polled every 10 s, so the strip's rows can come
  up to 10 s after the start.

## 0.35.9 (29.12.2026): the CarPlay card in Google's green

- "Pe CarPlay ... hai sa pastram culorile Google, e acel verde, parca arata mai bine ... nu stiu de ce sta pe creier
  acest albastru": gBlueCard's top [17,150,110] (the teal green of Android Auto's own card, darker than in the photos,
  which the camera brightens), the time left light green; the strip under it near black as before.

## 0.35.8 (29.12.2026): the speed limit blinks only when you go over it; the cover fills its square

- "Limita de viteza blincane doar daca am viteza mai mare ca limita. Doar 3 secunde": a new sign (camera or map) no
  longer blinks; when the shown speed (rounded) goes over the limit it blinks 3 s (1 s period), once per crossing
  (theme._limitOver, from setValues), then stays on. The camera's sign still goes after 10 s, the map's stays.
- "Coperta vreau sa fie marita automat sa incapa toata in acel patrat. Fara margini negre": G's cover is cropped to fill
  its square (no letterbox on the background colour), after media.trimBlack cuts black bars in the picture itself
  (rows / columns with under 3 % of pixels brighter than lum 24, while at least half of each side is kept).

## 0.35.7 (29.12.2026): the strip's fuel in the range's colour

- "Fuel ramane alb, nu alte culori. Sau aceasi culoare cu km": the fuel row takes the range's level (rangeWarn: white,
  yellow under 100 km, red under 50), no limits of its own.

## 0.35.6 (29.12.2026): the strip's time and temperature under the brake light

- In the car (0.35.5, the car's own gauges behind): the time (y 166) and the temperature (y 200) were cut by the
  cluster's frame at the panel's top right corner. Both under the brake light (y 235..262): the time at 278, the
  temperature at 318; the rows from 374 unchanged.

## 0.35.5 (29.12.2026): G: the right strip by default (the user's Figma 326:60); no BC cards in G

- The car's parking brake light sits at the top right (x ~1850..1890, y ~235..262): on when the brake is applied (P,
  Auto Hold), off when it lets go. "O parte din dreapta neagra, doar cat sa acopere punctul ala, si sa punem acolo ce
  este acum in dreapta jos": a black strip x 1830..1920 down the panel; the band right of the tower gone; the tower
  black down to the bottom beside the car's zone ("la viteza coboara pana jos cu negru"; the zone is a cutout).
- The user's Figma 326:60: one value per row, centred, white 20 px, a grey 16 px label 24 px under it: 4 °C; 1.7 rpm;
  92° oil; 7.4 l avg; 611 km; 52% fuel (G.side.rows; theme _side). The labels are drawn in the strip's picture (5
  layers fewer); the oil white / blue / red (oilBar's limits), the range and the fuel white / red (under 100 km, under
  10 %): 61 layers with CarPlay, a song and both BC cards (68 with a layer per label). Upright tank / oil gauges were
  tried and dropped by the user.
- The second pass of 326:60: the time ("11:10", the clock's layer, centred, never hidden by the song) at y 166 on the
  strip's top, the temperature at 200 above the brake light, the rows at 374 / 443 / 512 / 581 / 650. The oil can
  icon left in the frame (on the rpm label) is not used.
- "Stai, scoatem cardurile BC. Le vom gandi in alta parte": G builds no BC cards (pressure / consumption; the BC
  button does nothing in G): 42 layers (43 with the strip) instead of 61, so the range and the fuel have their
  yellow again (under 100 km / 20 %).
- "Am facut ora putin mai mare": the time 25 px. "Implicit si publica": the strip is G's default (o.gSide false keeps
  the band of 0.33-0.35.4 for previews and its test).

## 0.35.4 (29.12.2026): the song's corner lighter

- "Nu vreau opaca umbra .. 50%": G.corner at most 0.5 (was 0.75) in the corner.
- "Si mai mic. Doar in coltul stanga jos": 600 x 190 at y 530 (round the cover and the song's rows), fading over
  200 px right and 70 up.
- The user: "320 x 170": the corner 320 x 170 at y 550 (fading over 120 px right, 50 up), 50%.

## 0.35.3 (29.12.2026): G: a dark corner behind the song

- "Cand e Android, in partea stanga jos sta si Google Maps si se suprapun si griul ala nu prea se vede ... un gradient
  sa fie usor inchis in coltul ala": layout G.corner, at first a picture (240 x 75 stretched to 960 x 300 at y 420), darkest
  (0.8) in the bottom left corner, fading out over the last 420 px to the right and the first 170 px up; shown with
  the song only (with the clock's hiding). One layer more (the G test stays under 61).
- "Parca e prea mare. Si pune culorile alb acolo": the corner 720 x 220 at y 500 (fading over 300 px right, 110 up,
  0.75); the artist and the time white like the title.

## Note (29.12.2026): Android Auto centres its card vertically, like the car

- From the photo with gfull6 (safe y 10..690): the card at y ~215..460 and the car at y ~335, both on the safe area's
  middle (350). So Android Auto puts its card at the safe area's right edge but centred up / down, not at its top;
  0.34.4 (50..650) and 0.35.1 (10..690) kept the middle of 0.34.3 (100..600) and moved nothing. Up / down, the card
  and the car move together (the middle); left / right they part (the card at the right edge, the car centred in
  what is left). The user: "lasa asa momentan" until another drive. To raise both: the middle 40 px up (y 10..610) or
  20 px (y 10..650).
- 0.35.2's video sinks (telemetry and the user's logs, iDrive 7): aapd and carplay hold one sink each,
  avb://media_transport.avb_streaming.15 (the cluster's second display); /etc/aapd.conf describes MAIN_DISPLAY by
  codecs only; carplay reads /etc/cinemo/cinemo_options.xml (no /etc/carplay.conf). The main display's video does not
  go over AVB: Android Auto's satellite view (main display only) cannot be taken for the cluster this way.

## 0.35.2 (29.12.2026): where the unit sends the phones' video (read only), for a satellite map on the cluster

- The user: Android Auto's satellite view works on the main display, not on the cluster: the cluster map is the phone's
  second display (Maps on cluster: aapd / carplay send it to AVB stream 15, the render joins it as a receiver),
  which Google Maps draws in its own style. The main display's stream is not described in Maps on cluster's docs.
  No video on the cluster (the user: "nu vreau video in cluster"); only the map.
- main.js videoSinks(): once per version, 60 s after start, read only: the sink URLs in /usr/bin/aapd and
  /usr/bin/carplay ("avb://", "udp://", "tcp://", "file://", "rtp://", "mime_type=video", scanned in 256 KB chunks)
  and the display / codec / sink / video lines of /etc/aapd.conf and /etc/carplay.conf, logged as warnings
  ("video sinks: ..."). From them: whether the main display's H.264 also goes over an AVB stream another receiver
  can join (then Maps on cluster could show it, cropped to the map), or is decoded inside aapd for the main screen.

## 0.35.1 (29.12.2026): G: Android Auto's card 40 px higher

- In the car (0.35.0, Android Auto): "Sus cardul de Android. Mai sus": 'gfull6', safe y 10..690 (was 50..650): the
  card follows the top (40 px up), the car the middle (unchanged).

## 0.35.0 (29.12.2026): G's CarPlay card in Android Auto's style, BMW blue; the Android Auto cover at startup

- "Lipseste pana schimb melodia. Asa era si inainte": at startup Android Auto's metadata (with the cover) comes first
  (the watch's getValue), iDrive's title seconds later; that title counted as a new track (the cover dropped) and the
  cover was taken back only if it came at most 5 s before it. Android Auto sends it again only with the next song.
  Now its songName is kept with it (media.aaSong) and the cover stays for the track whose song is the same.
- "Imi place cum arata [cardul Google] ... fa-l in stilul ala, cu albastru BMW": layout gBlueCard (top right, x 1543,
  y 175 after the Figma edit, 347 wide): a BMW blue block [28,105,212] 128 high (arrow fit 60, the distance 50, the street 24, left-aligned;
  +28 for a second street line), a near-black strip 52 high with one row (C.eta.row): the time left in light blue,
  then "· 30 km · 15:07"; round 16, no shadow. Google's own design and font are not used (Inter, our colours).
- The user's edits in the editable Figma frame (315:60, "cateva modificari mici"): no M stripes (gM default 'off'; the
  band from the tower, x 1189), the cover 132 px at (56, 548) with the rows at x 220 (y 572 / 601 / 636), the turn card
  180 px further left and 5 px lower (x 1363, y 175). Figma: two editable G frames (CarPlay 315:60, Android Auto
  315:119), every piece a layer, Inter.
- The user's frame 314:727 ("am inlocuit procentul rezervorului cu temperatura uleiului"): no oil line and no rpm line
  in the tower (v.temps.oil.off, v.rpmBar.off: their layers not made); the tower 35 px lower (y 498); the limit at
  (1218, 541), the speed box y 531, km/h at right 1452, y 612; the turn card y 195. On the band the oil temperature
  ("92°") in the tank's place (v.info.oilTank), in three layers like the range: white normal, blue below 70 (cold),
  red from 130 (oilBar's limits; "albastru cand e rece, rosu cand e prea mult, alb normal"). Preview g-oil-cold.
- (In 0.35.0, from the speed-limits session's branch, commit ce194c9:) the camera's sign is no longer dropped where OSM
  splits a road:
- In the car (0.33.3, a county road): HUD 40, the cluster 30; up a ramp to a 70 sign the HUD went to 50, the cluster
  stayed 30; at the sign both 70, then the cluster went back to 50; later HUD 90 and the cluster 70 for a while. In
  the OSM data that road has 30 on ~400 m of short one-way pieces (12 ways of 15-85 m) and 50 / 90 elsewhere, no 70.
- Cause: the fusion ended the camera's sign at every new OSM way, and OSM cuts a road into ways of 20-100 m, so the
  70 lasted seconds and the map's 50 came back. Now a new way alone keeps it; it ends at the first junction (as
  before), the limit's end, the caps, or where OSM's own limit changes along the road (a sign in OSM: the 70 -> 90
  case comes sooner).
- The "side road" guard (a sign within 4 s of a new road, different from the map, is ignored) now counts a new road only
  when a junction was seen in the last 4 s or the new way's limit / kind differs: a split mid-road no longer blocks
  a real sign.
- Not fixed: where OSM itself is wrong (30 vs the HUD's 40) the map shows OSM until the camera reads a sign.

## 0.34.4 (29.12.2026): G: Android Auto's card higher again, its car where it is

- In the car (0.34.3, Android Auto): "E ok. Doar ca ala de indicatii de la android ... este prea jos acum": the card
  sits at the safe area's top (y 100 put it on the tower), the car in its middle. 'gfull5': safe y 50..650 (was
  100..600): the card 50 px up, the car's middle unchanged. CarPlay's (gcp3) unchanged.

## 0.34.3 (29.12.2026): G: the car 40 px lower with both phones; a bigger speed, limit and band values

- "Coboara-o 40 px la amandoua": with the band gone left of the tower, both map layouts 40 px lower (safe y 100..600):
  Android Auto 'gfull4' (x 80..1651), CarPlay 'gcp3' (x 80..1201). New names, so the phone takes them as new.
- "Viteza si limita de viteza un pic mai mare ... si fonturile [de pe bara] un pic mai mari": the speed 64 -> 76 px
  (box x 1294..1458), the limit 56 -> 64 px (x 1212); the tower 6 px taller (y 463); oil line y 483, km/h y 600, rpm line y 636. The band's temperature and BC
  values 22 -> 26 (y 673; the temperature right at 1570, the values at 1880).
- "Mai mareste cu 30 px in dreapta zona aia ... pune negru acolo": the tower 30 px wider to the right (262 -> 292, to
  x 1481); the speed and km/h further right (the gap to the limit); "sa ramana un padding stanga dreapta": 23 px inside
  on both sides again (limit x 1212, speed to 1458, the lines 1212..1458).

## 0.34.2 (29.12.2026): G: no band left of the tower; the song with its cover

- A first 0.34.2 (CarPlay's car further left) was dropped unpublished: after a reconnection CarPlay looked right.
- The black rectangle at the top right went away when the user raised Android Auto's resolution: it was a corner of the
  phone's picture left empty (not the car's; the car's red (P) light sits there when the parking brake is on). The
  right-edge strip for it (preview gSide) stays a preview only.
- "In stanga vitezei nu mai vreau linia de jos": the band now runs from the tower (with its M stripes, x 1174) to the
  right edge; left of it the map with the fade down to the panel's bottom (the song's time on the fade).
- "Timpul poate sa stea sub denumire ... in stanga lor, cover-ul": the song's three rows (artist, title, time) at x 168,
  y 588 / 612 / 652, the cover a 96 px square (round 10) at x 56, y 584 (a new layer for G, r.gCover; the cover or the
  station logo). Without a cover the rows move back to x 56; the volume follows the title.

## 0.34.1 (29.12.2026): G: Android Auto's layout 200 px wider to the right (gfull3)

- "La Android ... cardul cu viraje si mai in dreapta putin, astfel incat masina inca un pic mai centrata, 100 px":
  Android Auto puts its card at the safe area's right edge and centres the car in what is left, so the safe area's
  right edge 1451 -> 1651 moves the card 200 px right and the car ~100 px. CarPlay's (gcp) unchanged.

## 0.34.0 (29.12.2026): G: the turn card top right in B8's colours; CarPlay's own map layout (gcp)

- "Pune cardul de viraj unde este ... dreptunghiul ala negru ... foloseste coloristica de la tema cealalta": the CarPlay
  turn card is B8's card (GCARD: blue turn part, dark blue arrival, round corners) at the top right (G.cardTR: x 1543,
  y 170, 347 wide), over the car's parking brake slot (x ~1850..1890, y ~235..262). The 0.33 module left of the tower
  stays as the preview option gCard 'module'.
- In the car (0.33.5, CarPlay, G): the car at x ~965, just above our turn module: CarPlay keeps the safe area's left
  for its card and centres the car in the rest. The user: "100, 150 px mai in stanga ... doar in CarPlay". Android Auto
  does the opposite (its card right, the car left), so one safe area cannot move only one of them.
- 'gcp' (safe x 80..1201, y 60..560) for CarPlay, 'gfull2' for Android Auto. The phone takes a layout at its
  connection, before we know which phone it is: main.js keeps the kind last seen (dataDir/phone.json, from
  carplay.active / Android Auto guiding) and passes it to the theme at build (gPhone); a new kind re-sends the host
  with its layout (theme.setGPhone), for the next connection. So after a change of phone: one connection with the
  other's layout, then reconnect.

## 0.33.5 (29.12.2026): G's map layout wider and lower (gfull2)

- In the car (0.33.4, Android Auto, G): the phone's card sits at the safe area's right edge (x ~820..1171, y ~174..340)
  and the car in the middle of what is left (x ~450, y ~350). The user: the car lower and further right ("100 px, aproape
  de centru"), the card above the speed or further left. 'gfull2': safe x 80..1451 (the tower's right edge), y
  60..560: the card above the tower, the car ~140 px right and lower. A new name, so the phone takes it as new.
- The black square at the top right (x ~1870, y ~250) is the car's own: its parking brake light "(P)" sits there (seen
  red in a photo with the brake on); off, the car draws a black rectangle. In B8 the right side was black, in G the
  map shows round it.

## 0.33.4 (29.12.2026): G's own map layout (gfull): the car above the turn module

- In the car (0.33.3, CarPlay, G): "Masina este astupata de cardul directie": the route came down left of the module
  and ended under it. G used the full map's layout ('full', safe 80..1240 x 60..660), whose bottom runs under the
  module and the band. G now registers its own layout 'gfull' (safe x 80..1180, y 60..460: above the module and the
  tower, left of the tower). The phone takes a layout at its connection: after switching to G, reconnect it.
- Not clear yet whether the photo was taken before a reconnection (the car's place also matches the None layout
  b8wl stretched). A black square at the top right of the map (near the route's end) is the phone's (not ours?): to see.

## 0.33.3 (28.12.2026): maxDiskUsage 32 MB (0.32.0 .. 0.33.2 did not install)

- In the car the Store failed: "UPDATE_FAILED: AppManager::install failed due update exceeds 'maxDiskUsage'. Abort
  update.; the previous version was kept" (0.31.4 still installed). Since 0.32.0 the package is 21.1 MB (the offline
  speed limits, map_limits_data.js, 13.4 MB) and the kit's default maxDiskUsage is 20 MB (20971520). app.json now
  declares "maxDiskUsage": 33554432 (32 MB). kit/tools/build.py fails when the package + 1 MB exceeds the declared
  budget, so it is caught at build time. The unit accepted 32 MB: 0.33.3 installed (the user, in the car). If the data
  grows past it: its base64 tiles as binary would save about a third.

## 0.33.2 (28.12.2026): G: one inner margin in the turn module and the speed tower; the arrival on one row; the M stripes

- The user: "Nu imi place ce este sub cardul de viraj ... e mult spatiu gol acolo" and "Aceasi problema cu paddingul din
  interior. Mai ales la sageata". The arrival is one row ("Ajungi la 15:07" left, "35 min · 30 km" right-aligned,
  Inter 19); the module is 12 px lower (148 high, its bottom still on the line). One inner margin of 22 px (layout
  gModuleCard GP) for the sign, the fine line and the arrival; the sign drawn 1:1 (96 px picture, 52 px sign; it was
  a 72 px picture with the sign scaled to ~38 px, 12 px from the edge), centred on the distance + street.
- The speed tower too ("Padding si la cardul cu viteza"): it had 23 px at the sides but 59 above the oil line and 56
  under the rpm line. Now 69 px lower (G.tower y 469, 191 above the car's zone), its content 33 px lower (gView DY,
  G.limit): 23 px inside on every side.
- "Ceva cu M, sa fie recognoscibil ca e bmw": a tricolour on the tower's top and the band's hairline in M colours were
  not liked; "Poate in stanga cardului cu viteza ... lipite": three upright 5 px stripes (light blue, dark blue, red;
  layout M_COLORS) flush against the tower's left side, from its top (cut on a "/" slant as in the M logo) down beside
  the car's zone to the panel's bottom; drawn in the tower's picture (no new layer), its top left corner square. The
  turn module 16 px further left (814). Preview option gM: 'left' (default), 'top', 'band', 'off'.

## 0.33.1 (28.12.2026): G's temperature on the band, the oil line above the speed, the rpm line under it

- 0.33.0 put both lines under the speed; the user: "Nu doua linii una sub alta. Una peste viteza, una sub". Then the
  temperature in the tower was not liked; of two choices (preview option gTemp: 'row' = beside the oil line, 'band' =
  on the line at the bottom, right of the tower) the user took the band ("A doua, cu 4 mutat jos. Foloseste tot
  inter"). Now: the oil line alone above the speed (y 459, full width), the limit + the speed, km/h, the rpm line
  (600); "4 °C" on the band (right 1560, y 676, grey, Inter 22), before the BC values. All text in G is Inter (Noto
  only for Thai). The 0.33.0 placement stays as gTemp 'stack' for previews.

## 0.33.0 (28.12.2026): layout G, "2027 (test)" (published with 0.32.0; untested in the car)

- The user (in the car): "Hai sa vad live" the Figma G (311:58). Setting "Turn and music card" gets "2027 (test)" (g);
  the default and the other choices are unchanged (the 38 None previews byte for byte the same).
- G is card "None" (noCard) with its pieces moved (layout.js G, gView, gModuleCard): the map on the whole panel (the
  sharp map's "full" layout), no M edge or black panel; three pictures sent once (theme._buildG): the map's fade into
  the band (4 x 139 stretched), the band with the hairline on its first row (4 x 61 stretched across, y 659), the
  tower (262 x 321: x 1189..1451, the car's zone's width, round top corners, its outline going on down beside the
  zone). In the tower: the limit, the speed (64 px, white), km/h, the outside temperature and the oil line under it
  ("La viteza vreau si temperatura ... Ulei, linie"),
  the rpm line. The CarPlay turn as a dark module rising from the line left of the tower (x 830..1176, y 500..660,
  square bottom, a fine line above the arrival; one-line street); off with Android Auto (the phone's own card on
  the map). The song left-aligned left of the band (artist, title; time on the band), the volume right of the title;
  the BC values on the band, right. No blurred cover in G (its two layers not made): 59 layers with CarPlay + song.
  Previews `g-carplay`, `g-android`, `g-volume`. Test `0.33.0`.
- The sharp map's "full" safe area (80..1240 x 60..660) runs under the turn module and the tower: Android Auto's car
  and card may sit under them; to see in the car.

## 0.32.0 (28.12.2026): the speed limit from an offline OpenStreetMap map + the camera (not yet published, untested in the car)

- The user wants the limit the car shows; the car does not give it to apps (x5-termene's journal, av_semnale 0.2–1.3:
  TrafficSignDisplayControl not offered, navigation adasng.CCP / foresight MPP "Service unavailable", no DID in KAFAS /
  KOMBI found yet). The car's position does come: MapControl.currentMapPosition (Main_Instance_01 / _02).
- map_limits.js (from x5-termene's av_semnale 1.4.2 harta.js): the nearest road in map_limits_data.js (Romania from
  Overpass, `scripts/map_overpass.sh` + `scripts/map_limits.py`: 609 322 road pieces, 487 526 junctions, 13 863 towns,
  13.4 MB; ODbL) and the fusion with the camera's limit signs (until the first junction / end / 500 m–2 km; signs at a
  junction ignored; low signs on a motorway need two). theme.setLimit(n, true): blinks 5 s, then steady.
- Setting **Speed limit**: Camera + map (default) / Camera (0.31.4) / Off. No position for 10 s or no map: as Camera.
- The position stays in memory: never logged (only "limit: position scale ..."), stored or shared (telemetry unchanged).
- Tests: test/map_limits.test.js (6), cluster_tema `0.32.0`. Memory with the map: ~50 MB more; to watch in the car.
## Figma (28.12.2026): proposals for a new cluster variant, the map in front

- The user: "Hai sa mai facem o varianta de cluster. Propune ceva, figma 1st. Tot harta in primplan". New page
  "Propuneri · cluster nou (harta in prim-plan)" (305:33): A (305:34) panoramic: the map 1920 wide, a dark band at
  the bottom it fades into (speed 150 and the limit right, the song left, the BC row in the middle), the turn card top
  left; B (305:68) floating panels: the whole map, three dark translucent panels (turn card top left, speed + limit +
  temperature top right, song and BC row bottom right). Both keep the car's mode / gear zone free. Not in the theme.
- "Ceva de 2027. Aia cu panouri pare 2020": C (306:40) one dynamic capsule bottom centre (turn | speed | limit, the rpm
  as a thin route-coloured line under it), a thin top row (arrival, temperature, range), the map's edges fade; D
  (306:78) typography on the map, no boxes: a huge thin speed right and the turn as a big instruction left, each on
  a soft radial shade, the limit a thin ring next to the speed. Thin / light digits would need Inter Thin / Light
  baked (bake-fonts.py; digits only, the 230 px size is a big atlas).
- "Ceva sa acopere si acel confort si treapta? Sau sa fie negru fundalul acolo": covering the car's mode / gear zone is
  not possible (README: covered, the cluster draws a black square over the speed; the zone is a cutout the car draws
  through). C and D now have a black bar along the bottom (y 648-720, the map fading into it over 90 px) that the
  car's COMFORT / P sit in, with the song (C) or the BC row (D) on the same line.
- "Niciuna nu ma convinge ... Mai bine facem ceva fix in zona aia": E (308:46) two pods flush with the bottom edge
  (round top corners, near black, a fine top line): the right one is the instrument (limit, a thin speed, the rpm as a
  line) whose base row is the car's COMFORT / P with range, consumption and tank beside it; the left one the
  navigation. F (308:76) one pod on the right with a slanted left edge and the M stripes along it, its base the car's
  zone; the turn as a big instruction left on a soft shade.
- "F parca. Ceva si cu M, cover ce canta, melodie si ghidaj. E urat, parca prea mare": F2 (309:52): a smaller M pod
  (760 x 250 from x 1160 at the bottom, slanted to 1250 at its top, the M stripes along the slant and a fine M line
  on its top edge), its base the car's COMFORT / P with temperature, range and consumption; inside: the cover with its
  progress, the title (two lines) and the artist, the limit, the speed (Light 130); the guide small top left (sign,
  300 m 40, street, arrival) on a soft shade, no box.
- "Pare foarte aglomerat si negandita zona": F3 (310:55): one thing per place, 56 px margins: the M pod holds the speed
  alone (Light 110 after "Viteza nu trebuie sa fie foarte mare", the limit left of it, the rpm as a hairline, the base
  row the car's COMFORT / P and the range); the guide top left, the song top right (cover 72 on the outer side),
  both on soft shades; temperature and consumption left to the BC button. The user asked for a prompt for ChatGPT.
- The user's idea (a ChatGPT picture: the car's zone as the foot of a narrow module, a hairline across the screen at
  its top): G (311:58): a tower exactly 260 wide above the zone (x 1190..1450, y 400..660: limit, speed Light 80,
  range, the rpm as a line), its fine outline going on down beside the zone (outside it: the line between COMFORT and
  P in the picture is inside the car's cutout, we cannot draw there), a hairline across the screen at y 659 with a
  near-black band under it (the song left, the BC values right), the turn card dark top right.
  "Nu imi place ala de viraj, nu are nicio legatura cu restul": the turn is now a module rising from the same hairline
  just left of the tower (x 830..1176, y 500..660, the same outline and top corners): sign, 300 m, street, a fine
  separator, the arrival; everything grows from the line.
- For the theme: the map at 1920 x 720 is the sharp map's "full" layout (as the removed full-map layouts); the
  panels' glass blur would need a new shader (to try in the car first): plain translucent black without it.

## 0.31.4 (28.12.2026): the speed limit blinks, then goes (published, untested in the car)

- The user (0.31.3 in the car): the limit is not exact and the last value stayed "chiar si cand camera nu mai vede
  nimica"; "sa palpaie ... 5 secunde sau 10 secunde, dupa care dispare singura" until we read the car's own limit.
  Now a sign seen now (L.limitSeen: a new type|timestampSec|timestamp; the camera repeats a sign in the next events
  with the same id) shows it: it blinks 5 s (1 s period), stays on to 10 s, then goes (theme.limitStep, 100 ms timer);
  the same sign repeated does not bring it back; the limit's end hides it at once. Test `0.31.2` extended.

## 0.31.3 (28.12.2026): Thai names back (Inter + Noto's Thai); settings 38 -> 16 (published, untested in the car)

- The user in Thailand: "nu mai are fonturile pentru thai, sunt doar chineze". 0.26.6 put every layout on Inter (the
  theme in English); Inter has no Thai, so the text atlases lacked the Thai glyphs and Thai street / song names drew
  nothing (Chinese / Japanese kept working: cjk.js has its own cells). art.textFont now takes what the font lacks
  from Noto at the same size (32 / 64 / 110). Preview `b8-none-thai` (before: the street and the song empty).
  Test `0.31.3` (fails without the fix). The HUD (hud_text.js) uses Noto already.
- Settings cleanup (the user: "sunt foarte multe si inutile"), 38 -> 16. Gone: the 8 Custom map settings (and the
  "Custom" map style; a stored 'custom' is the original map), "Layout" with its three two-circles settings (B8 only:
  circles.js / one.js no longer loaded), "Side camera window" (no picture yet), "Demo data" (the kit's car still asks:
  main.js answers "off", or with no setting it would start demo data when the car is silent 5 s), "Phone card
  position" (auto). "Turn card" + "Arrival time" -> none ("nu pot fi by default?"): on, off while Android Auto guides.
  HUD -> one setting (off / route / near); its arrival time on, size 150 %, not moved, white. main.js no longer reads
  any removed key (a value stored in the car has no effect). Left: autostart, sharpMap, cardStyle, mapStyle, mapwin,
  etaFormat, bc, hud, units, pressure, tyreTemperature, hvSoc, cons, tank, lang, telemetry.

## 0.31.2 (28.12.2026): the signs centred in their column; the pin's hole in the card's blue; the camera's speed limit (published, untested in the car)

- The user (Figma screens): "la inainte ... sageata sa stea centrata", the destination pin the same: the signs were
  left-aligned (a narrow one left a wide gap before the text). Now each sign is centred left / right in the column
  16 .. 82 of its picture (and up / down as before).
- The destination pin's hole in the card's blue (36,82,134), not near black, and bigger (13 of 28, was 10).
- Figma: the 16 components on board 295:8 redrawn the same way (the screens' instances follow).
- The camera's speed limit back (the user, Figma 290:581: "Hai sa punem pe cea citita de camera acum .. si vedem daca o
  inlocuim pe parcurs" with the car's own limit): main.js LIMIT reads TrafficSignRecognitionFrontCamera (L.limitOf, the
  parser kept since 0.8.x) and calls theme.setLimit(n): a red ring, a white disc and the number (Inter, drawn twice
  1 px apart for bold: 30 with three digits, 36 with two) in one picture, left of the speed (None: x 1420, the theme's
  speed digits are wider than in Figma), until the next limit or its end; hidden while a BC card is open (same place).
  60 layers. Test `0.31.2`. 0.8.33 removed it because the camera misread limits: to watch in the car.
- Figma (after publishing): an "Android Auto" row on Page 1 (303:34, 303:64): the 0.31.2 screen without our card (with
  Android Auto guiding the theme shows none), a dashed placeholder where the phone draws its own card (safe area
  200..1040 from y 120), one with the speed limit.

## 0.31.1 (28.12.2026): every turn sign the same size and left padding (published, untested in the car)

- The user: "nu exista acelasi spatiu stanga ... ca in design", then "sagetile, partea alba cel putin, sa aibe aceasi
  latime si inaltime". turn_icons.geometry(a, fit): the white part's shape (with the roundabout's ring) scaled into
  66 x 66 (aspect kept; never below 0.8, a U-turn not below 1, or it is all head), its left edge 16 px into the
  picture (24 from the card's edge), centred up / down; the line width (11) and the head (20 x 30) the same for all;
  the road not taken kept inside the picture. The distance and the street 8 px further right (x 112). `svg()` gives the
  same shapes for Figma. Previews `b8-none-sign-*`.
- Figma: board 295:8 "Iconuri viraje · aliniate, aceeasi marime (0.31.1, editabile)" (components `viraj 0.31.1 / <name>`
  from `svg()`), and the screens 295:134 / 295:168: copies of the user's 290:420 / 290:513 as the theme draws them now
  (the new sign, the text at x 112, "in 35 min si 30 km" regular, no shadow). The user's frames unchanged.
- Figma cleanup (the user: "fa curat acolo, sunt prea multe .. vechi"): Page 1's 239 old frames and texts moved (not
  deleted) to a new page "Arhiva (vechi)"; Page 1 now: the 0.31.1 screens (295:134, 295:168 and six more signs:
  left, straight, keep right, roundabout left (two-line card), U-turn, destination), the icon board 295:8, the user's
  290:420 / 290:513, the bigger-right proposal (288:2, 290:476), in labelled rows. The other pages untouched.

## 0.31.0 (28.12.2026): the CarPlay card as the user's Figma 290:420 / 290:513, the new arrows (published, untested in the car)

- The user edited the card in Figma (290:420: one-line street, 290:513: two lines): the turn part blue again (36,82,134),
  the new arrow left, the distance (54) and the street (25, up to two lines) right of it, left-aligned; the arrival centred:
  "Ajungi la 15:07" and "in 35 min si 30 km" (25, no bold: one text layer; i18n 'in ', ' and '). 347 wide.
- Two-line street: the turn part 168 -> 186 (`bg.two`), the arrival block 18 px lower: a second card picture (`bg2`),
  59 layers. Test `0.31.0`.
- The new arrows (turn_icons.js, the Figma board's shapes) drawn with the theme's Canvas into one image layer (it replaces
  the ARROW_FS layer: no new shader, no new layer), redrawn on each new turn. The U-turns were the wrong way round on
  the board (a left one went up the left side): fixed here and the two Figma components renamed.
- No shadow (0.30.4), though the Figma frames have one. Untested in the car.

## Unreleased (28.12.2026): proposal: a bigger right part with the turn card next to the speed

- The user: "partea dreapta mai mare, si sa pun acolo turn card ... pune in figma o propunere". Preview option `slantX`
  (`b8-none-wide-right`, `-wide-right-short`): the M edge 248 px further left (x 1130 at the top), the map 1172 wide,
  the blurred cover 248 px wider; the centred CarPlay card (0.30.7) at x 1110 y 150, the rpm line from x 1640.
- Figma: frame 288:2 "Propunere · dreapta mai mare · card viraj langa viteza (0.30.7)" (a copy of 268:2, editable:
  the card as auto layout), next to the CarPlay frames. No Figma AI credits used.
- New turn icons (the user: "icon-uri noi de viraje - mai bune ca cele actuale"): 16 arrows drawn as SVG
  (`docs/icons/turn_icons.py`: line 11 px, round caps, a filled head, the road not taken at 30 %; straight, slight /
  normal / sharp left and right, keep left / right, U-turns, roundabout right / straight / left, destination, the
  follow-the-route dot), on the Figma board 291:2 "Iconuri viraje · propunere (editabile)" as components
  `viraj / <name>`. No Figma AI credits. In the theme they would be images (no shader change), or ARROW_FS redrawn
  (a shader change: try in the car first).
- In the car it would need a narrower map from the phone (the sharp map layout `b8` is 1420 x 720, its safe area
  880 wide): a new layout name and safe area for Maps on cluster.

## 0.30.7 (28.12.2026): "Arrive at" no longer under the time on the centred card (published, untested in the car)

- 0.30.6 in the car (photo 11:18): the arrival time drawn over "Arrive at". `_gEta` put the time back at its
  left-aligned place on every new arrival time while `_gCenter`'s cache of sent positions said it was centred (the
  preview sets the time once, so it looked right). Now `_gEta` leaves x to `_gCenter` and clears its cache. Test `0.30.7`
  (fails without the fix: "time x 220 < label x 138 + 130").

## 0.30.6 (28.12.2026): the CarPlay card centred, no lanes / "then", the arrow on the distance's row; previews of it on the right

- Published 28.12.2026 (main); untested in the car. Layers with B8 None + CarPlay: 58 (was 64).

- 0.30.5 in the car (photo 13:05, "Turn left", then right): "nimic nu e centrat". The "then" row with no lanes had the
  small arrow and the word stacked in its top-left corner, the rest empty; and the lanes row sat 18 px high (`strip.y`
  stayed 196 when 0.30.5 made the turn part 214). Fixed on the branch: `strip.y` 214; `then.inline`: "apoi", the arrow
  and "120 m" on one line, centred up / down (with lanes only the arrow and the distance, so 4 lanes fit in 330).
- Preview `gCenter` (`L.gCardCentered`, previews `b8-none-carplay-center`, `-center-then`, `-center-lanes`): every row
  centred on the card's axis (arrow + distance, the street's lines, the lanes + "then", the arrival). Preview
  `b8-none-carplay-then`: the fixed left-aligned card with a "then" and no lanes.
- "De ce icon-ul ... nu este pe acelasi rand ca distanta?": the arrow's shape sits low in its 100 px box (measured: arrow
  313..376, digits 306..354, 14 px lower); `GCARD.arrow.y` 10 -> -4: both centred at y 330.
- "Then si benzile le putem elimina?": `GCARD.noStrip`: the CarPlay card has no lanes row and no "then" (their layers
  and the card picture with the lanes row are not made: B8 None with CarPlay 58 layers/assets in the preview, was 64).
- "Turn left (textul) il putem scoate sau acolo este si strada?": that row is the turn's description from the phone
  (nav.js roadOf): the street when there is one, else the instruction ("Turn left", "Exit the parking lot"). Not
  changed; asked the user.
- The user chose the centred card ("Asta pare mai ok"): `GCARD.center` on: the arrow + distance, the street's lines and
  the arrival centred on the card's axis.

- 0.30.5 in the car (photo 11:00, CarPlay, parked): the turn with no background reads well on the map, the arrival block
  under it. The user: could the card (with its details) sit on the right, next to the speed, left of it?
- Preview-only theme option `gPos` { x, y } (`b8-none-carplay-right`, `-right-lanes`): the card at x 1300 (just right
  of the stripes at its top), y 170 (120 with lanes) so it ends above the song; the rpm line then starts right of the card
  (x 1655). It overlaps the BC card's place (1060..1570 x 215..465) when the BC button opens it. Not in the theme yet.
- "Optimizeaza putin toata zona aia": the card scaled 0.88 (`L.gCardAt`: 290 wide, arrow 88, distance 58), at x 1322
  y 176: the distance on the temperature's row, the arrival block's bottom on the rpm line; the rpm line from x 1640,
  under the speed's digits; 30 px between the card and the speed.
- "Sunt foarte inghesuite. Poate sageata pe un rand, distanta mai jos, strada si mai jos": stacked (`L.gCardStack`,
  `gPos.stack`): arrow 76 on its own row, the distance (58) under it, the street (26, two lines) under that, then the
  arrival block; 270 wide at x 1338, its bottom on the rpm line (y 120; 70 with lanes). The lanes row (cells 38) with
  4 lanes and a "then" is tight: the "then" arrow touches the last lane.
- "Arata foarte inghesuit. Sa arate clean": `L.gCardClean` (`gPos.clean`, previews `b8-none-carplay-clean`,
  `-clean-short`, `-clean-lanes`): stacked, no background at all, arrow 60, distance 52, street 24 light grey, the
  arrival as plain text (grey, the time white), between the temperature's row and the rpm line. The lanes row is still
  messy there (the lanes small, the "then" on the last lane, close to the arrival).

## 0.30.5 (28.12.2026): None: the volume on the song title's row; the CarPlay card without its top background, the turn bigger

- The user: the volume left of the song on the right, "doar icon si numar"; and the turn card "fara bg-ul de sus".
- Volume with "None": the speaker (40 px) and the number (34, white), no pill, just left of the song's widest line, centred
  on its rows (`L.NONE.vol`, `_ncVolPos`); the same two layers as the pill. Preview `b8-none-volume`.
  Then on the title's row (the user: "Sa apara in linie cu titlul"): the number as big as the title, the icon 32 px
  centred on it, 24 px left of the title.
- The speaker's wave was drawn above the cone (arc angles count from 12 o'clock; -50..50 is the top), in the pill too
  (the user: "Icon-ul volumului are ceva ciudat"): now right of it, 50..130, round ends; None has two waves.
- The CarPlay card with no background behind the turn part (the user chose it: "fara bg"; `GCARD.bg.noTop`): the arrow,
  the distance and the street straight on the map, bigger ("cat cardul ramas cu bg"): arrow 100, distance 66, street 30
  (line 38), as wide as the arrival block (330); the lanes row and the arrival keep their background, all corners round.
  The street on one line: all of it one line lower, sitting on the arrival block. Previews `b8-none-carplay`,
  `b8-none-carplay-short`, `b8-none-carplay-lanes`. Published 28.12.2026 (main); untested in the car.

## 0.30.4 (28.12.2026): "None" under cluster-render's 64 layers; no shadow under the CarPlay card

- The user's photos (B8 None, CarPlay): no song under the speed, no background behind the BC cards (their texts showed).
  Cause: cluster-render takes at most 64 layers from an app (PROTOCOL.md, `too many layers`); 0.30.1-0.30.3's CarPlay
  card (two card pictures, the street's second line, the arrival texts) brought None to 70 with the song and the BC cards
  made, and the ones made last were refused. The turn card itself showed once a route ran (photo 12:29).
- Fix: None no longer makes the song card's layers it never shows (square, cover, logo, placeholder, bar; their texts share
  one hidden layer), nor the trip row under the CarPlay card (it has its own arrival rows): 60 layers. Test
  `0.30.4: B8 "None" with CarPlay ... under 64 layers`.
- The CarPlay card has no shadow under it (the user: "Nu vreau umbra sub cardul de viraj").
- Tried in the car (photo 28.12.2026, CarPlay route, parked): works. The song (artist, title, time) under the speed, the
  cover behind it, the bottom row (mode, gear, BC values), the CarPlay card top left with no shadow ("0 m", the street on
  one line, "Arrive at 12:47", "12 min · 7.6 km"). In the photo the card looks lighter than the preview (the arrival row
  grey, not dark navy): probably the glare on the screen; to confirm with the user.

## 0.30.3 (28.12.2026): the CarPlay card as the user's Figma frame 272:40

- 330 wide, blue (turn part 36,82,134; lanes row 9,46,87; arrival 0,26,55), top at y 229, round corners, shadow
  (`L.GCARD`, two background images: with / without the lanes row). The arrow 82 and the distance 54 side by side; the
  street under them on up to two lines (25, line 33; on one line the three rows go 17 px lower, centred up / down); the lanes and "apoi / 120 m" in their row (only with lanes or a
  "then"); "Ajungi la 15:07" (light grey-blue regular, the time white and bold: the theme has one typeface, so the time is drawn twice 1 px apart) and "35 min · 30 km" under it (`_gEta`, i18n "Arrive at ").
- Previews `b8-none-carplay`, `b8-none-carplay-lanes`. **Untested in the car.**

## 0.30.1 / 0.30.2 (28.12.2026): "None" with CarPlay shows our turn card, Google-like

- The user's CarPlay photos (B8 None, sharp map): the map at the theme's size, sharp, but the phone draws no turn card
  on the cluster (Android Auto's Google Maps does). So with "None" the theme hides its card and arrival row unless
  CarPlay is connected (`entryButtonSetup` 15) and Android Auto does not guide (`st.aa`); then our card shows, top left of the map
  (0.30.2, `L.GCARD`, the user: "ceva similar ca la google", "cardul in stanga"): green (arrow, distance, street) with a
  dark row under it (arrival · time · km), round corners, shadow, 70..540 x 253..467 (centred up / down); lanes / "then" under it. The settings "Turn card / ETA" still win
  (`setAaGuiding`, `_cardSync`). Preview `b8-none-carplay`. **Untested in the car.**

## 0.30.0 (28.12.2026): B8 "None", Figma 251:47 / 255:2 / 255:41 (variant A)

- The BC card is back with card "None", coming out from under the map: 1060..1570 x 215..465, its part left of the
  slanted edge cut (`cutLeftOf`), centred on the block oil line - speed - rpm line. Contents: B8's BC card scaled 0.85
  around its centre and moved into the visible part (`L.NONE.bc`, `noneBc`). The rpm line starts right of the card
  (x 1595).
- BC button with "None": 3 steps, nothing -> consumption -> pressure (main.js `seq`).
- The pressure card: the car seen from above as a picture (`car_top.js` from `data/car/top.png`, generated with Figma AI,
  no brand / logo; `scripts/car_top.py`); the black around it lets the card show through.
- The song under the speed, right-aligned (artist grey 28, title white 28, "1:34 / 3:52" grey 20); the date makes room
  for it. It stays with the BC card open (and the cover behind).
- The speed block (temperature, oil line, speed, km/h, rpm line) 34 px higher with "None" (`L.noneView`), as in the
  user's frames.
- All B8: the bottom row 11 px lower (y 673): with Inter it sat a little high; now centred on the BMW strip 660..720.
- Preview shots `b8-none-consumption`, `b8-none-pressure`.
- Published. In the car (photo 28.12, Android Auto, "Left, whole card"): Google's card whole, in the left half of the
  map (~x 480-940 as expected, the arrival inside it), the car left of it; the song under the speed, the bottom row
  centred on the BMW strip, the block higher: as in Figma. A bright cover makes the speed and the song a little harder
  to read. BC card not photographed yet.
- CarPlay (photo 10:50, B8 None): the map drawn at the theme's size too (sharp, up to the stripes, no black), the
  route on it, the car about the middle of the map, low. No turn card on the cluster in that photo (route preview, or
  the phone draws none there?): to see with navigation running.

## 0.29.5 (28.12.2026, not published yet)

- "Ideal ar fi cardul complet, in stanga": Google keeps the card whole only in a wide safe area (900 did, 840 split it)
  and puts it at the area's right edge. Test option "Left, whole card": the safe area 900 wide from x 40 (B8 None
  `b8wc`, full map `fullc`): the whole card as far left as it can stay whole, ~x 480-940. Unknown: where the car goes
  (in the wide areas it sat left of the card).
- "Right" removed (not used); a stored "right" gives the default.

## 0.29.4 (28.12.2026, not published yet)

- B8 "None" in the car (photos 28.12.2026, 220 dpi): Google's card follows the safe area's width. A wide one (1060,
  "Left" in 0.29.3, and the full map's 1160): one card with the arrival, its right edge at the safe area's right, a third
  down. A narrow one (840, 520): split: the turn at the safe area's top left (exactly x, y), the arrival bar at its
  bottom centre; the car about the safe area's middle.
- "Left" (and so auto for B8 None) now narrow: 200..1040 from y 120 (layout `b8wl`): the turn at the left under the
  housing's level, the car about the middle of the map.
- Published; in the car (photo 09:37): as expected, the turn on one line at the top left, the arrival bar at the
  bottom centre, the car about the middle of the map. The full map with "Right" (fullr, 900 wide): one whole card by
  the circle.

## 0.29.3 (28.12.2026, not published yet)

- Setting "Phone card position (sharp map)" (auto / left / middle / right): the safe area of B8 "None" and of the full
  map moved (layout.js CARD_POS), each a layout of its own, all registered; the phone takes the new one at its next
  connection. auto: B8 None left (0.29.2), the full map middle (0.29.0).

## 0.29.2 (28.12.2026, not published yet)

- B8 "None": Google's turn on the left ("nu poti pune aia in stanga?"): it sits at the top left of the safe area, so
  `b8w`'s safe area from x 80 (was 300), 80..1140: the turn at the left, the car and the route centred on the map.

## 0.29.1 (28.12.2026, not published yet)

- 0.29.0 in the car: before the phone connected again it had neither new layout (they are registered after it
  connected) and Google's card sat at the far right, behind the circle / the stripes. After a reconnect, B8 "None":
  Google splits it: the turn at the top left of the safe area, the arrival bar at its bottom centre; the turn under
  the cluster's camera housing (top centre, ~x 700-1100, y 0-110).
- The safe area of `b8w` from y 120 (was 40), so the phone's turn sits under the housing. `full` as it was: with
  the one circle the card came out in the middle of the map, left of the circle, clear of the housing (photo 07:23).

## 0.29.0 (28.12.2026, not published yet)

- 0.28.0 in the car (5 GHz, 220 dpi): the sharp map works ("e mai calitativa"), and Google Maps' own turn card shows on
  it: Maps on cluster hides it by cropping, and a map layout is served whole.
- New layout "Full map, one circle" (one.js, layout.js ONE; Figma 243:18 / 243:43): the map on the whole panel with
  the map layout `full` (1920 x 720, the most Maps on cluster takes), the phone's card on the left, one circle on the
  right (circles.js' left circle moved, 1.2x): the oil line, the speed, the rpm arc (no 0 and 5 at the ends: the
  texts), the range with the tank, the trip (time, km, arrival) and the song while music plays. No right circle: the
  BC button does nothing here. Without the sharp map (setting off) our small turn card at the top left.
- B8 card "None" (setting "Turn and music card"; Figma 243:2; "fara cerc, fara patrat"): no card of ours (no turn, no
  arrival row, no song square, no BC card: its numbers will go elsewhere), only the cover behind the speed; the map
  layout `b8w` with the safe area further right (300..1140), so the phone's card sits by the stripes.
- Setting "Sharp map (5 GHz)" for both. Not tried in the car yet.

## 0.28.0 (28.12.2026, not published yet)

- B8's sharp map (setting "Sharp map (B8, 5 GHz)", default on): the theme registers a map layout with Maps on cluster
  (its README "Map layouts"; `cluster_map_layouts.js` copied from Maps on cluster 0.21.x, MPL-2.0) of 1420 x 720, B8's
  map size, and hosts the map with `layout: threeads_cluster/b8`. The phone then draws the map at that size: no
  1.3-1.5x stretch of the 1088 x 480 map. The host keeps its crop: when the phone has not the layout (2.4 GHz: at most
  1280 x 720; Maps on cluster or cluster-render too old) Maps on cluster serves the usual map with that crop
  (map_feed.cpp: a layout's picture fills the host's rect, else the src part).
- Applies at the phone's next connection. The text on the map will look smaller (1:1 instead of stretched): the
  density (dpi) in Maps on cluster may need raising.
- Our copy of cluster_render_client.js sends a host's `layout` and reads the hello's `host_layout`.
- Not tried in the car yet. The safe area (80,60 880 x 600) is a guess: left of the round card and the stripes.

## 0.27.2 (28.12.2026)

- The round card centred up and down ("centreaza totul"): the turn alone, the song alone or both as one block on the
  disc's centre (theme._roundRows). The turn alone has its street on two lines (a second text layer), so "Exit 2 -
  Centura ..." is no longer cut; with the song it stays one line.
- The disc a little transparent again (alpha 225, "lasa-l un pic transparent").
- The BC pressure and consumption cards round too: the same disc in the same place, their contents unchanged.

## 0.27.1 (28.12.2026)

- The round card plain black inside, no cover in it ("il vreau negru simplu"). The blurred cover is back on the black
  panel on the right, behind the speed, as with the classic card: 0.27.0 had taken it out without being asked
  ("Nu ti-am cerut sa scoti ala").

## 0.27.0 (28.12.2026, not published yet)

- B8: the round card (Figma 240:21, "Fa varianta cu un singur cerc"), setting "Turn and music card (B8)", default Round:
  one disc on the M stripes, where the square card was (centre 1213,383, 420 px) with the cover cut to the circle and darkened as its background, the
  turn on top (arrow, distance, street, lanes, all centred), the song below (title, artist, progress, time). Without a
  turn the song moves up; without either the disc hides. Under the BC pressure / consumption cards and the side camera
  window the whole disc hides; BC step 3 hides only the song. The volume pill under the disc. No blurred cover on the
  black panel any more in this mode. Classic = the old card.
- No new shader: the disc, the cover and the placeholder are images drawn at 0.7 of their size and stretched
  (about 0.9 MB of pixels, less than the classic card's 1.3 MB).
- 0.26.6 below is in this version too.

## 0.26.6 (28.12.2026, not published yet)

- B8 in Inter, like the circles layout ("Nu am schimbat fontul?"); Thai stays Noto. The bottom row 34 -> 28 and the
  warning row 24 -> 22, because Inter is wider (the longest row stays right of COMFORT / P).
- No shade under the turn card ("Nu mai vreau umbra de la indicatie").
- Thicker turn signs, closer to Android Auto's: strokes 7-7.5 (were 5), bigger heads, the roundabout with a solid arc
  from the entry to the exit over a faint ring.
- The free parts for Google's card and bar are off and their setting is gone ("Nu e bine, scoate").

## 2026-12-27 – 0.26.5: Google's turn card and arrival bar in their own colours

- The user likes BMW (photo 27.12.2026) but wants Google Maps' own turn card and its arrival bar in their colours.
  cluster-render 0.11.6 (adivro-hub/idrive-apps) takes look_free1/2 (x, y, w, h permille of the hosted picture, from
  its top left; host_look 3); the theme sends LOOK_FREE (card 330,130 340x210, bar 355,780 285x135, measured on the
  B8 photo at the current dpi) with every look, setting lookFree (on). Another dpi moves Google's card: measure again.

## 2026-12-27 – 0.26.4: Map style Custom

- Map style "Custom" with eight number settings "Custom map: ..." (lookSat 30, lookGain 60, lookLift 5, lookR 85,
  lookG 95, lookB 120, lookKeep 72, lookVivid 40; layout.js customLook, clamped as cluster-render takes them); a change
  rebuilds the theme (themeKey). The Store description updated (both layouts, Android Auto, Map style).

## 2026-12-27 – 0.26.3: Map style lighter; "BMW, light"

- In the car (27.12.2026, by day, cluster-render 0.11.5): "BMW, more colour" works: the map dark, the route cyan kept
  (look_vivid), no light strips at the top or the bottom (so the strips with Darken were the subtract layer not
  reaching there). "Prea inchisa": BMW and BMW, more colour gain 32 -> 42, lift 3 -> 5. New "BMW, light": gain 100,
  sat 30 (the user's values). Google's own turn card still shows until Maps on cluster's "Hide phone's turn card"
  and a restart.

## 2026-12-26 – 0.26.2: Darken light / medium / strong

- "Darken (test)" (subtract 110) in the car: the route kept its colour, the rest too dark. Map brightness (two circles)
  now has Darken light 40, medium 60, strong 85 and strongest 110 (circles.js subAmount); any cluster-render with
  render_state. The light strips at the top and the bottom are still open (see 0.26.1, BMW style to tell them apart).

## 2026-12-26 – 0.26.1: Map style keeps the route by its colour; "BMW, more colour"

- In the car (26.12.2026, parked): BMW style works on the cluster GPU (with cluster-render 0.11.4 from adivro-hub/
  idrive-apps; 0.11.3 had the lift taken from keep: one flat colour). The map came out almost black and white and the
  route grey (its blue under the 72 % brightness kept). cluster-render 0.11.5 adds look_vivid (keep the strongly
  coloured pixels, max - min of r, g, b >= vivid); the theme sends look_vivid 40, gain 32 (a little darker).
- New choice "BMW, more colour": sat 35. Also learned: "Darken (test)" (blend subtract) works; Google Maps' own turn
  card shows in B8 (the whole map); Maps on cluster had not been reinstalled after the renderer swap ("Map: gone").

## 2026-12-26 – 0.26.0: setting "Map style" (Original / BMW), with our cluster-render

- The user wants the map dark and muted like BMW's own, with Google Maps' route and traffic (simulation on their photo,
  "Varianta 2 ... e geniala"). A theme can't read the map's pixels; cluster-render's video shader can. adivro-hub/
  idrive-apps (a fork of robertnisipeanu's, branch map-look, merged into its main) adds a host's look_* to
  cluster-render: saturation, gain, lift, tint r/g/b (percent) and "keep" (pixels at least that bright, and red ones,
  stay as they are). The video's quads take look_shader() of their own effect while a host asks for a look; the hello
  has host_look 1. cluster-render's tests (2890 checks) pass, the three shaders pass glslangValidator, the target build
  (Docker, gcc 7.5) passes; published from the fork as cluster-render 0.11.3 (its version, the look added).
- The theme: "Map style" BMW sends look_sat 12, gain 38, lift 3, keep 72, r 85, g 95, b 120 (layout.js MAP_LOOKS, the
  simulation's numbers); Original sends none. Logged at the hello: "map style: sent (the service has host_look)" or
  "... no host_look: the map as it is".
- Also in this version: the drive-mode accent option (only for the preview, PREVIEW_ACCENT), a pixel memory test for the
  two circles (1.58 MiB, 46 layers), preview PREVIEW_MATCH.
- In the car: Store source adivro-hub/idrive-apps; uninstall the theme, Maps on cluster, Cluster renderer; install
  Cluster renderer from the fork; Maps on cluster and the theme again. **Untested in the car.**

## 2026-12-26 – 0.25.0: circles: the left circle "A", the oil line, Map brightness, the cover blurred

- Left circle, Figma 237:2 "A" (chosen 26.12.2026, then "bara sa fie alba"): the rpm as a continuous arc, 54
  segments 12 px wide on r 178, lit white (0.80 -> 1) up to the rpm, red past 4400; dark track, the red zone dark
  red; updated as the changed segments' boxes (cleared, the neighbours drawn again). The numbers 0-5 inside. The
  speed alone ("doar 87, fara km/h"), centred; the oil line above it (40..150 C, blue < 70, green, red >= 130; as
  in B8); the range above the tank's line, no pump.
- Right circle: the cover blurred (box blur 6 px, 2 passes, in circlePixels) and darkened 0.62 -> 0.8 ("pune un
  overlay si blureaza putin coverul").
- Setting "Map brightness (two circles)": 100 / 80 / 60 / 40 % = BG_FS's open (u_shape.w) below 1, its black over
  the map (no new shader, no new layer). "Darken (test)": a CHIP_FS rectangle (its bar larger than the panel) with
  blend `subtract`, 110 of 255 taken from the map, so its dark parts go black and the bright lines stay; shown only
  when the hello has render_state (logged: "map darken (test): on, 110"). Blend `subtract` was never used in the
  car. The phone's night mode (Android Auto) does not change the cluster's map (the user, 26.12.2026).
- preview.js: PREVIEW_BRIGHT=1 (a light map), PREVIEW_DIM=<setting>, PREVIEW_COVER=<baseline jpeg>.
  Tests 75. **Untested in the car.**

## 2026-12-26 – 0.24.9: circles: Inter

- The user chose Inter (Figma 233:2, 7 fonts on the circles). scripts/bake-fonts.py --inter bakes Inter Medium (OFL,
  the npm package inter-ui 4.1.1, web/Inter-Medium.woff2) into inter.js: Latin, Greek, Cyrillic, Vietnamese at 32,
  ASCII at 64, digits at 110 (155 KiB). art.useFont('inter' | 'noto') switches every drawing / atlas; Theme calls it
  with opts.font (the circles: 'inter'; B8: Noto); Thai stays on Noto (Inter has none). The digit atlas's cell is
  0.76 of its height for Inter (its digits are wider; Noto 0.58). **Untested in the car.**

## 2026-12-26 – 0.24.8: circles: ring + halo, the bottom band, no warning row, inner padding

- The user, over a bright map: the circles did not blend with it. Figma 232:2 (6 frames); chosen: 4, ring + halo +
  bottom band. All with the shaders tried in the car:
  - ring: a light 5 px edge (0.88, 0.9, 0.94) under each disc (the left circle's image, the right's BAR_FS disc);
  - halo: SHADE_FS centred, 110 px around the circle, u_alpha 3 (clamped: ~0.7 at the circle's edge);
  - bottom band: BG_FS's own bottom vignette, which shows when the map's rectangle ends above the panel's edge:
    the background's rectangle is 0,0,2160x719 (the map is still hosted on the whole panel); ~110 px, 0.7 black.
    Only with the map on the whole width (not at zoom 1.5x).
- "Scoate avertizarea": the circles show no warning row (setWarn kept, shown null).
- "In dreapta, vreau un padding interior": a centred text of the right circle is no wider than the circle's chord at
  its row less 32 px each side (cut with "..."); the street wraps at 264 px. **Untested in the car.**

## 2026-12-26 – 0.24.7: the circles' texts 1.3x bigger

- In the car (0.24.6 photo): "scrisul este mic mic mic". The right circle's texts were the Figma's 250 px circle
  scaled to 200 px (0.8x): now 1.3x of that (TEXT_K), a little wider; with a song under the turn the street is one
  line. The range under the left circle 21 -> 28. **Untested in the car.**

## 2026-12-26 – 0.24.6: the cover darker under the right circle's texts

- Photos in the car (26.12.2026, Waze and Google Maps over Android Auto, 0.24.2-0.24.5): the texts show (the 64
  layers fix works), the car shows between the circles, the small turn card at the top works. Over a bright cover the
  turn and the song did not read: the cover is darkened 0.66 -> 0.8 (centre -> edge; was 0.35 -> 0.6).
- The grey bar cut at the bottom of the map is the phone's own arrival bar (Waze / Google Maps draw it at the bottom
  of the stream); 1.76x shows rows 36-444 of 480, so it is cut. "Map position": "The car lowest" hides it, "The car
  highest" shows it whole. **Untested in the car.**

## 2026-12-26 – 0.24.5: the map's real size from cluster-render's hello

- Maps on cluster 0.21.1 (23.12.2026) offers Android Auto a 1280x720 cluster map beside the 1920x1080 one; our crop
  assumed the map target is 1088 x 480. cluster-render's hello names its targets ("map:1088x480,panel:1920x720,...");
  at each (re)connect the theme reads the map's size (layout.mapSize) and, when it is another, sends its host again
  with the crop for it (srcCrop / zoomCrop take the size; a zoom setting keeps its look on a bigger map). Logged once
  per size: "map: 1088x480, crop {...}". Both layouts. Tests 74. **Untested in the car.**

## 2026-12-26 – 0.24.4: the circles' map zoom and position as settings

- The user (Android, Google Maps; Maps on cluster has its own DPI setting, 150-300, set at 150): a setting to try in
  the car. "Map zoom (two circles)": 1.5x (the whole stream, black sides), 1.76x (the whole width, default), 2x,
  2.25x, 2.5x. "Map position (two circles)": which rows of the stream, from "the car lowest" (the top rows) to "the
  car highest" (the bottom rows), middle by default. A change rebuilds the theme. Where Google Maps draws the car in
  the stream is not known yet (CarPlay: ~3/4 of the height). **Untested in the car.**

## 2026-12-26 – 0.24.3: the pressure and computer views centred in the right circle

- The user: in the right circle everything centred, up/down and left/right. The turn and music views were stacked on
  the centre already; the pressure view sat ~22 px and the computer ~17 px above it. Now centred (preview checked
  with guides). Figma: the 7 proposals (2-8) centred the same way. **Untested in the car.**

## 2026-12-26 – 0.24.2: the map on the whole width, the circles 20% smaller

- The user: the map on the whole width, no black sides. 1920 x 720 from 1088 x 408 of the stream (rows 36-444,
  1.76x); the car (row ~355) at y ~563.
- The circles 20% smaller (r 250 -> 200, centres x 330 / 1590, y 370); the rpm ring 40 dots; the right circle's
  sizes scaled from the 250 px Figma circle. The rpm numbers brighter ("nu vad cifra"). **Untested in the car.**
- In 0.24.1 the user saw no car on the map at all: not explained yet (photo asked).

## 2026-12-26 – 0.24.1: the circles in the car: no texts (64 layers), the car under the panel, too much zoom

- Tried in the car (photos 26.12.2026): the circles, the dots, the speed and the cover showed, but none of the
  circles' texts (the rpm numbers, the range, the song, the turn). cluster-render takes at most 64 layers from an app
  (PROTOCOL.md, "too many layers"); 0.24.0 made 119 (46 dots, 6 numbers, ~50 texts), so the texts, made last, were
  refused. Now 46: the left circle (disc, edge, numbers, pump and the 46 dots) is one image, a dot that changes is
  sent as its 14 x 14 square; the right circle's texts are a pool of 11 text layers each view places (set x/y/w/h)
  and styles (textStyle); the range is one text whose colour changes. Test: the theme under 54 layers.
- The map: "too big", "the car too low" (it was not on screen: the phone draws the car at ~3/4 of the stream's
  height, not at its centre). Now the whole stream at 1.5x (B8's zoom) at x 144-1776, the car at y ~533.
- The frame round COMFORT and the gear bigger ("mai mare"): x 1172-1468, y 648-720.
- Still to see in the car: textStyle and a text layer's new size (set w/h) on the unit. **Untested in the car.**

## 2026-12-26 – 0.24.0: a second layout, "Full map, two circles" (setting "Layout")

- Figma "Doua cercuri" (the user, 26.12.2026). circles.js, on top of theme.js: the map over the whole panel; the left
  circle has the speed, the rpm as a ring of 46 dots (red from 4400) and, at the bottom of the ring, the tank and the
  range on two lines; the right circle shows what the BC button picks: step 0 automatic (with a route the turn arrow,
  the distance, the street on up to two lines, "19 km · 31 min · 15:03", and the song and artist under it when music
  plays, with the cover as the circle's background; without a route the music, else the on-board computer), 1 the
  tyre pressure, 2 the on-board computer (clock and outside temperature, the average consumption, this drive's km and
  time), 3 the music. When the right circle shows something else, the turn card sits small at the top, with the lanes.
- The car on the map between the circles, ~2 cm above the bottom (y 589): the stream puts the car at its centre, so
  the map is cropped to 782 x 294 of the 1088 x 480 stream (zoom 2.45 against B8's ~1.5): less sharp than B8.
- No new shader (the 0.8.0 rule): the circles and the dots are BAR_FS discs, the shadows SHADE_FS, the numbers
  DIGITS_FS. Pictures: the cover 250 x 250 (scaled to the circle), the placeholder only when needed; no blurred
  background as in B8, so less pixel memory.
- The free BMW zone (mode and gear) as in B8. B8 unchanged (default). Tests 73. **Untested in the car.**

## 2026-12-25 – 0.23.4: the BC card's background sent again after a refusal

- The user in Thailand: the tyre pressure texts again over the map, without their card, until a restart
  ("seems need a restart time to time"). The BC card's image (~400 KB) is made at the first BC press; when
  cluster-render refused it (pixel memory full at that moment) nothing sent it again. Now a refusal of that image is
  logged ("BC card refused"), and the image is dropped and sent anew 15 s later while a card shows, else at the next
  BC press. Test: cluster_tema "0.23.4". **Untested in the car.**

## 2026-12-22 – 0.23.3: logging the shape of the road data (is the road number apart from the street?)

The user's photo with Google Maps over Android Auto: its own card shows a yellow road-number shield ("13") before the
street. Our card has only the street: in the only recorded drive (CarPlay, 2026-11-09, 149 replies) each turn's
description is one text element and `roadlinks` is always `{nil: NO_VALUE}`. Android Auto (Google Maps, Waze) was
never recorded. 0.23.3 logs, as warnings (so the shared data has them too), each new shape of the first turn's road
fields once, at most 30 per start, with who guides: `road data shape 1/30 (ANDROID_AUTO aa): intersection
description={elements:[2: {text:NUM2}, {text:<15>}]} roadlinks={nil:<8>}`. Never the text: strings as their length,
NUM<n> when they look like a road number (DN1, A2, 13), NUM+<n> when one starts with such a number. If Android Auto
sends the number apart, the card can draw a shield. Tests 71.

## 2026-12-22 – 0.23.2: the side window's picture only when wanted; a hybrid's battery on the bottom row

- The 330e in Thailand: "the card background disappeared". 0.23.0 built the side camera window's picture (782 x 720 at
  half resolution, ~0.55 MB) at every start, with the setting off too: the theme's pictures went from ~3.2 to ~3.7 MB
  with music and the BC card, the same kind of excess that made cluster-render refuse the BC card's background in
  0.22.15 (0.22.16). Now the picture is made on the first turn signal with the setting on; off, the memory is as
  before 0.23.0 (3.19 MB in the 0.22.16 count). Not yet confirmed in that car. (The turn card itself has no background in
  B8: its text is on the map.)
- Same user: the hybrid's battery percentage. New setting "Hybrid battery" (off by default): on, "E 62%" on the bottom
  row in the consumption's place (the row stays as long). The value is read by the kit's eDrive app (idrive7-apps,
  from the Store), which reads the high-voltage battery by diagnosis: an app asks for it by keeping
  /tmp/mgu-edrive-wanted.json fresh ({ t, soc }, every 2 s here), eDrive then writes /tmp/mgu-edrive.json every 10 s,
  with its own screens closed too. Older than 60 s or no eDrive: nothing shown, the log says why once ("hybrid battery:
  none yet (is eDrive installed?)"). No signal with the percentage is known on the bus yet (0.22.18's catalog probe).
  Tests 70; preview b8-hybrid-battery.

## 2026-12-22 – 0.23.1: the window's left edge fades in, closes after 0.5 s

The user: the window ended abruptly on the left. Now its first 160 px (x 560-720) go from transparent to opaque
(smoothstep, in the image's alpha), the map shows through. Test: transparent at x 560, half-way at 640, opaque from 724.
Also: the window now goes 0.5 s after the signal (was 1.5 s, too long in the car).

## 2026-12-22 – 0.23.0: the side camera window (no picture yet)

Setting "Side camera window", off by default. On: while the left or right turn signal is on
(de.bmw.body.Light StatusFunctionsIndicators, listen-only; the kit's Ambient config tables, side.js), a dark window
from x 560 to the M stripes, full height; it goes 1.5 s after the signal; hazards never open it. No arrow and no text
(the car shows the signal). The BC / media cards stay hidden while it is open and come back after. One image at half
resolution, z 6, no new shader. The camera picture is the next step (Surround View mosaic over AVB, as BimmerVision
reads it). Tried in this car as a separate app (x5-termene's av_cluster 0.8.39): the window opens on the signal.
Tests 69 (side.js, the window's shape, the cards). **In the car (22.12.2026, 0.23.0 from the Store): the window opens on the
turn signal.**

## 2026-12-18 – 0.22.19: two contributions (jmwhelan, PR #2 and #3)

- **Tyre temperatures** (PR #2): a setting, off by default; on, the BC pressure card shows each wheel's temperature
  under its pressure (TPMS statusTyreTemperature, whole degrees + 40 in the unit the car reports, chosen in the
  setting). A unit without the field: the Store's build drops that field alone, the pressure stays.
- **Time format** (PR #3): 24-hour (default, as before) or 12-hour with AM/PM for the clock on the right and the
  arrival time on the cluster and the HUD.
- Both merged together cleanly; all six test files and check-node8 pass on each and on the two together. Not yet tried
  in this car.

## 2026-12-14 – 0.22.18: Thai / Chinese on the HUD for real; looking for the hybrid's electric range

The 330e in Thailand, testing 0.22.17: turn card / ETA apart, average and instant consumption work; the HUD still
showed no Thai name, and a request: the electric range in place of the consumption at the bottom.
- **The HUD.** Its telemetry: 125 x "hud tick: Error: unknown compression method" in hud_text.js noto(). art.js (the
  theme) moves noto.js's packed atlas to `alpha0` when it loads and puts the inflated one in `alpha` when it first
  draws, on the same shared object; hud_text.js then inflated the inflated bytes, and every HUD frame with such a
  name failed. The tests drew the HUD without the theme. Now hud_text.js takes the atlas in either form, and a failed
  load leaves the name out instead of the frame (`HT.ready()`). New test: a fresh process, the theme first, then a
  long Thai name on the HUD (fails on 0.22.17 with the zlib error). Long names were never the problem: wrapped on two
  lines, cut with ... when longer.
- **Electric range.** No field for it is known: statusRangeTankStatus is the fuel range (the log line was cut at 160
  characters; now 600), the kit's eDrive app estimates the range from the battery read by diagnosis. 0.22.18 logs,
  once per version and as warnings (so they reach the telemetry): statusRangeTankStatus's keys on that car and the
  catalog's fields whose names look like range / electric / charge / SoC / hybrid. The range itself in the next
  version, from what that shows.

## 2026-12-13 – 0.22.17: turn card and ETA apart; Thai / Chinese on the HUD; consumption in km/l

A user's requests (a 330e G20 in Thailand):
- **Turn card and arrival time apart.** New setting "Arrival time (ETA)" (Like the turn card / On / Off with Android
  Auto / Off), next to "Turn card". The default ("Like the turn card") keeps the old behaviour. With the card off and
  the ETA on, the ETA row stays alone at the bottom of the map; with the ETA off, the card alone.
- **The street name on the HUD in Thai, Chinese / Japanese, Greek and Cyrillic.** The kit's fonts have Latin only:
  the HUD card now draws such names with the theme's own fonts (hud_text.js: Noto 32 px with the Thai marks placed,
  the CJK glyphs of 0.22.15), on the same kit canvas. Tested on the PC (test/hud.test.js, a picture); not yet in a car.
- **Average consumption.** The shared data of that car: the on-board computer sends 304, 248, 205 (tenths) at 30-38
  km/h average speed, i.e. km/l, and 4093 when it has nothing. bcAvgOf took only l/100 km, so nothing was shown.
  Now km/l and mpg (by the name of statusUnitOfMeasurementConsumptionBC) are converted, and 4093 means no data. The
  unit's exact name was cut in the log (160 characters): the log line is now 400 characters, and the unit is logged
  on its own. If the name is not recognised, the average still stays empty: the next log will tell.
- **Display in km/l**: new setting "Consumption unit" (As the units above / l/100 km / km/l / mpg). The BC card shows
  one decimal ("30.3 km/l average"); the bottom row a whole number at most 99 ("30 km/l"), so it ends right of x 1450.
- **Instant consumption.** On that car the injection counter (statusInjectionVolume) stayed at 0 (once 21720, once
  65535): it may not count on that engine, or the car drove on electricity. Nothing to show it from yet. ResetLogic
  sends consumptionCombustionCurrent* / consumptionElectricCurrent* there (0 standing): now logged in full and on
  change (at most every 30 s, 40 times, with the speed), and once per start a warning when the counter did not move in
  3 km of driving, so the shared log shows what ResetLogic did while driving.

## 2026-12-12 – 0.22.16: the BC card's background back; traffic signs off

- The user's photos (0.22.15, music playing): the pressure and consumption screens had no card, their texts over the
  M stripes and the map. The media card (same place) had its background. Counted with fake_cr: with a song and its
  cover the theme's pictures were ~6.4 MB (two blurred backgrounds of 776 x 656 = 2 MB each, the two card images
  0.6 MB each, the small font 0.47 MB since 0.22.15); the BC card's image is sent last (first BC press), so it is the
  one cluster-render refuses (as the car picture in 0.22.1: "pixel memory is full"). The blurred background is now
  388 x 328, stretched by the cluster: ~3.3 MB in all. A test keeps it under 4 MB.
- Traffic signs off (main.js SIGNS = false, the setting removed): the user: stop and give way come after the car has
  passed them. The shared data agrees: most stop / give way readings are 4-6 m ahead (one 87 m, then 43, 18).
  signs.js, sign_img.js and the theme's code stay; the camera is still read for data sharing.
- **Untested in the car.**


























## 2026-12-12 – 0.22.15: Chinese / Japanese on the cluster; the cover no longer hides with a title the font lacks

- A user in Thailand: with a Chinese song title the cover disappeared. T.clean() drops the characters the font lacks, the
  title became '' and metaOf() took that for "nothing playing": the whole card hid, cover too. Now "nothing playing" is
  decided from the raw lines (a Korean title: the card and the cover stay, no title) and the track is told apart by its
  raw first line (radio: by the station, as before).
- Chinese (Simplified and Traditional) and Japanese: a CJK atlas doesn't fit on the GPU (20 000+ characters). The small
  font has 128 empty cells (U+E000-E07F, U+E0FF a blank as wide); cjk.js draws the characters of each text into free
  cells (one pixels update of the font's atlas) and sends the cell code points. The glyphs: cjk_glyphs.js, 9566 from
  Noto Sans SC Medium at 32 px, 4-bit, zlib in chunks of 64 (scripts/bake-cjk.py: GB2312 + Big5 level 1 + JIS level 1,
  kana, CJK punctuation, full-width forms; ~2.7 MB, loaded at the first CJK character). Works for every text of the
  small font: song, artist, street, warnings.
- Greek, Cyrillic, Vietnamese added to the font (bake-fonts.py EXTRA). The small font's atlas: 512 x 940 (was ~512 x 350),
  sent once.
- Preview: zh-media, ja-media, ru-vi-media. Not tried in the car.

## 2026-12-11 – 0.22.14: Android Auto connected = entryButtonVisibility.main

- 0.22.13 in the user's car: the Android Auto cover works (currentItemMetadata = {songName, artistName, albumName,
  albumArtPath: /var/cache/projectedmodes/aapd-cover-art-0|1.png, durationInSeconds, rating, playlistName}).
  isVideoStreaming is false with Android Auto connected (0.22.11 used it: the window closed a second after the start);
  entryButtonVisibility is {"main":true,"media":true,"communication":true,"navigation":...}: main true now counts as
  Android Auto connected. The player's package is androidautoprojectedmediaplayer (the other guess removed: it made a
  "not on this unit" report each start); the catalog line is no longer logged.

## 2026-12-11 – 0.22.13: the Android Auto cover, from its player interface

- Android Auto writes no cover to /var/cache/mediaramdisk. The unit's catalog (0.22.10) has AndroidAutoProjectedMediaPlayer
  .currentItemMetadata: watched now (package name guessed, two candidates in app.json, the build keeps the real one;
  instance from the catalog's instanceIDs). Its shape is logged ("Android Auto media: {...}", keys, types, sizes, no
  texts) and a JPEG / PNG in it, or a path to one, becomes the cover.

## 2026-12-11 – 0.22.12: the map with a phone, engine off too

- The user: the map the whole time the phone is connected, engine off and a door open too. "Map window" gets "With a
  phone, engine off too": with a phone connected the car-ready rule (0.8.36, engine off + door) does not close it.

## 2026-12-11 – 0.22.11: the map window always, as a setting

- 0.22.10 in the user's car: Android Auto connected without a route still "Connect your phone" (no entryButtonSetup
  of Android Auto's, or 0). The user: "Harta mereu". New setting "Map window": With a phone (default, as before) or
  Always (when the car is ready: engine off with a door open still closes it).
- 0.22.10's catalog line from the user's unit: AndroidAutoProjectedManager has entryButtonVisibility, featureConfiguration,
  isVideoStreaming, projectedGuidanceActive, projectedGuidanceMetadataAvailable, projectedSpeechActive, showAttentionScreen;
  AndroidAutoProjectedMediaPlayer has currentItemMetadata, deviceInfo, playbackStatus. No entryButtonSetup. Now
  isVideoStreaming counts as Android Auto connected (with "With a phone" too); entryButtonVisibility is only logged.

## 2026-12-11 – 0.22.10: Android Auto without a route

- The user: Google Maps over Android Auto now on the cluster (after reconnecting the phone), but without a route the
  window stays closed: only "guiding" signals are known for Android Auto. Now AndroidAutoProjectedManager.
  entryButtonSetup is asked for too (CarPlay's connection field; the build drops it if this unit's interface lacks it),
  and once per version the interface's field names from /etc/oap/someip/someip-interfaces.json go to the log as a
  warning ("Android Auto fields: ..."), so the telemetry shows the right field if it is another one.
- The volume pill is as wide as "Volume 88" in the theme's language: with the bigger font (0.21.0) "Volume 12" was
  cut under the music card (the Thai user's photo). It grows to the left; preview volume-en/ro/th.

## 2026-12-11 – 0.22.9: the turn card / ETA as a setting

- The Thai user (0.22.7, Google Maps over Android Auto on the cluster: works; tank 40 l (54EB), 65 %): Google Maps draws
  its own turn card, so two showed. New setting "Turn card / ETA": On (default), Off with Android Auto (while
  projectedGuidanceActive or guidingProvider says Android Auto), Off. The HUD's turn stays.

## 2026-12-11 – 0.22.8: Google Maps over Android Auto

- The user, own car, Android phone: Waze over Android Auto showed its map in the theme (0.22.4's rule worked), Google
  Maps over Android Auto did not: "Connect your phone to CarPlay" over the closed window, so AndroidAutoProjectedManager.
  projectedGuidanceActive was not true with Google Maps. Now Guidance.guidingProvider naming Android Auto counts too, and
  the log has every value of both ("Android Auto guiding: ...", "guiding provider: ..."), to see which one Google Maps
  sets. The text: "Connect your phone (CarPlay / Android Auto)".

## 2026-12-11 – 0.22.7: the fuel tank by the car model

- The user: automatic, with the setting over it. "Fuel tank size" on Automatic (the new default): the BMW type code
  (VIN characters 4-7, read once with read-only diagnostics 45 s after the start, as for the car picture up to 0.22.0;
  only the code kept, dataDir/car.json) -> layout.js TANKS (JU81 80 l, 54EB 40 l: the only two known for sure), else
  80 l. The status screen: "tank 40 l (54EB)" on the Version row; the log: "type code 54EB: tank 40 l".

## 2026-12-11 – 0.22.6: the fuel tank size as a setting

- GitHub issue #1 (a G20 330e): "around 80% full (292 km left), the percentage shows 33%". The car sends litres
  (fluidLevelFuelTank 26, the same values in its shared data, install e8f5); the theme divided by the X5 G05's 80 l.
  New setting "Fuel tank size" (80 l default; 40 l for a 330e G20 -> 65 %). No signal with the tank's size is known.

## 2026-12-11 – 0.22.5: the tyre pressure unit on its own

- A user's request: psi with km/h and °C. New setting "Tyre pressure unit": as the units (default), bar, psi or kPa
  (units.js of(id, press); kPa whole, as psi). Changing it rebuilds the theme, as the units do. kPa's three digits fit
  the BC card (preview b8-bc-pressure-kpa).

## 2026-12-11 – 0.22.4: the map window with Android Auto

- GitHub issue #1 (a G20 330e, Android Auto, Maps on cluster "Status: Patched", the map fine on the stock cluster and
  with other themes): no map with our theme. Its QR logs: "CarPlay phone: not connected (entryButtonSetup 0)" all
  along. Since 0.8.17 the window stays closed without a phone, and "phone" was CarPlay's entryButtonSetup only: with
  Android Auto the window never opened. Now the phone also counts as there while Android Auto guides
  (AndroidAutoProjectedManager.projectedGuidanceActive). Without a route, Android Auto's map still stays behind the
  closed window: no connection field of Android Auto's is known yet (to look for with av_semnale).
- The log: "Android Auto guiding: yes / no", "map window: open / closed", "map: our host is live".
- The cover with Android Auto: the wider search found no picture in /var/cache/mediaramdisk (only two .so files),
  so Android Auto does not write its cover where the theme looks. Not solved.

## 2026-12-11 – 0.22.3: the motorway entry sign

- MOTORWAY_START_OF (8 readings in the shared data) -> data/signs/motorway.png: drawn by scripts/draw-motorway.py after the
  user's green picture (its inside had transparent blotches), in the frame of the other signs. Last in priority.

## 2026-12-11 – 0.22.2: the user's second set of traffic signs

- The user's 10 pictures (110 px, all 5 earlier ones redrawn): data/signs/ -> sign_img.js (9 signs, 133 KiB, 100 px on
  the cluster). New: road works (DS_ROAD_WORKS, 64 readings in the shared data), speed bump (DS_ONE_BUMP 42,
  DS_TWO_BUMP 7), end of all restrictions (GENERAL_WITHDRAWAL 13), no stopping (NO_STANDING_ANYTIME 68). Priority after
  the first five, in that order. The pedestrian crossing is the warning triangle: the camera reports only
  DS_PEDESTRIAN_CROSSING; the blue square (data/signs/crossing.png) is kept, not used.
- Still to come: the motorway entry (MOTORWAY_START_OF, 8 readings), no picture yet.

## 2026-12-11 – 0.22.1: the car picture off

- The shared data (D1 incidents): "cluster-render refused layer (66): the service's pixel memory is full" on the
  user's car 9 times (0.20.1-0.20.6), each right after "car picture: JU81 engine off"; then dozens of "refused set (66):
  no such layer". Also once on a 7 Series (7S61) while another client's map was hosted. The car picture is 1100 x 522
  RGBA = 2.2 MB, the rest of the theme's pictures and fonts about 0.3 MB.
- The user: "scoate masina - o sa ma gandesc la altceva". main.js CAR_PICTURE = false: no picture, the type code is
  not read, the "Car picture" setting is gone. car.js, car_img.js, scripts/car.py and the theme's code stay.
- The last drive stays (the user: "asta sa ramana"): engine off, written alone, grey, centered in the closed map
  window (theme _tripAlone). An open door goes to the warning row, as before 0.20.1.

## 2026-12-11 – 0.22.0: traffic signs on the cluster; tyre pressure in psi

- Traffic signs on the cluster (signs.js, the user's 5 pictures in data/signs/ -> scripts/signs.py -> sign_img.js):
  stop, give way, roundabout (also DS_GIVE_WAY_ROUNDABOUT), no overtaking, pedestrian crossing, left of the speed
  (1468,317, 100 px, Figma "6 · Semne de circulatie"). Each one blinks 3 s (0.5 s on / off), stays on 5 s and goes away:
  not permanent, the camera does not report the end of a no-overtaking zone. One at a time; a more important one
  (stop > give way > roundabout > no overtaking > crossing) replaces it, a less important one waits; the same type
  again within 30 s is not shown. The camera is read now even without data sharing (setting "Traffic signs", on by
  default). The log: "sign shown: <key> (speed n)". The type names checked against the shared data (STOP_SIGN 21,
  GIVE_WAY 82, ROUNDABOUT_SIGN 21, NO_PASSING_SIGN 28, DS_PEDESTRIAN_CROSSING 44 readings). Not tried in the car;
  the camera reports a sign about 1-3 s before the car reaches it.
- Tyre pressure: a G20 330e set to psi (GitHub issue #1, its QR log) sends x0.1 psi (380 / 400, target 350 / 400), so
  0.20.x rejected it. 100-999 is now read as x0.1 psi and converted (x0.1 bar never reaches 100).

## 2026-12-11 – 0.21.0: Noto Sans for the cluster, Thai (with 0.20.8)

- The user: "one universal font, Noto Sans" (Thai asked by the user in Thailand). Barlow (barlow.js, bake-barlow.py) is
  replaced by Noto Sans Medium + Noto Sans Thai Medium (OFL, google/fonts), baked by `scripts/bake-fonts.py` into
  `noto.js`: Latin-1, Latin Extended-A, the Romanian commas, Thai. Width axis 80 (narrower than SemiCondensed): about as
  wide as Barlow, so the texts keep their places (at 100 the longest bottom row and a warning did not fit). The speed
  digit cells: CELL_ASPECT 0.66 -> 0.58.
- Thai without a shaping engine: marks have advance 0 and are drawn where the font puts them. Noto's tone marks sit low
  (its tables raise them over an upper vowel): U+0E48-0E4C baked raised, low ones as extra glyphs U+F70A-F70E; after
  ป ฝ ฟ ฬ the upper vowels and tones move left (U+F720-F734). `turn.thai()` picks them, `turn.clean()` keeps what the
  font has (in place of `ascii()` on the cluster: street, music, warnings, door text). The status screen keeps the
  kit's fonts and `ascii()`.
- Setting "Language": *Thai (cluster only)*: the cluster texts and days in Thai (my translations, to be checked by a
  native speaker); the status screen stays in English. Previews th-bc-pressure, th-warning-media, ro-diacritics.
  Not tried in the car (the Thai glyphs make the small font's atlas 512 x ~350 instead of 512 x ~100).
- Covers: the same user sees no cover with Android Auto (the card has the title, the placeholder instead of the cover).
  The search in /var/cache/mediaramdisk for new jpg/png files, so far for radio only, now also runs for any source
  when covers/ has nothing for the track; the new files are logged ("media: new file ..."). The status screen shows
  "cover: ..." on the cluster-render row (right): the file shown and its size, "none (covers/: newest file, age)", a file that is
  not jpg/png, or a decoding error.

## 2026-12-11 – 0.20.8: the raw tyre pressure on the status screen when it can't be read

- A user in Thailand (hybrid, the car shows psi): BC pressure "-- -- -- --": the TPMS signal arrives, but all four
  values are refused (we accept 0-255, x0.1 bar). Likely another scale (kPa?). The status screen now shows, on the BC
  row, "tyres raw FL/FR/RL/RR target ..." (or the keys if FLH... are missing) while none can be read; a
  photo tells the scale. Same report: Android Auto gives no map (Map "live", never "in panel": Maps on cluster gets
  nothing from AA, not ours); data sharing "ECONNREFUSED" on the DNS query (no internet on that unit); Thai asked.

## 2026-12-11 – 0.20.7: BC: the card first, then its contents

- In the car the pressure texts appeared before the card background (the texts likely ignore the opacity, the card
  image fades in). When the card appears, its contents now wait for it (BC_IN_MS). Not tried in the car.

## 2026-12-11 – 0.20.6: the stalk signal listen-only (another car could not install)

A user reported that 0.20.5 "will not install: its manifest asks for a steering column signal that this head unit does
not have". The only such signal is `de.bmw.body.Light . IndicatorSteeringColumn`, asked as `rs`. On the developer's car
the build already took the read out (`not on this unit: ... IndicatorSteeringColumn (r)`: no getter), and the BC button
works on the notifier alone. The Store's check (mgu-deploy `checkSomeip`) and the kit's build (`fit_to_unit`) don't
judge a field the same way (the deploy follows `extends` and wants a getter that is set, the build only looks for the
key), so on some units the build can leave in what the Store then refuses. Now `"s"` only: nothing is lost. If that
unit lacks the field altogether, the next report will say so (ask for the Store's full message).

## 2026-12-10 – 0.20.5: BC: the new contents visible only when their turn comes

- In the car (0.20.4) the BC contents still showed over each other. The order in the code was right (old out 120 ms,
  then new in 150 ms), but the new layers were set visible at once with opacity 0: the cluster likely does not apply
  the opacity to every layer (texts, wheel dots), so they appeared at once. Now they become visible only after the
  delay. Not tried in the car.

## 2026-12-10 – 0.20.4: BC: out, then in, faster; the map stays after the engine off until a door opens

Seen in the car (0.20.3): the map is back. The BC step change overlapped (the new contents came before the old had
gone) and was slow. Now the old contents fade out in 120 ms and only then the new fade in, 150 ms; the card itself
fades in 150 ms when it appears and still goes at once.
- Engine off: the map stays (the window open) until one of the four doors opens; then the window closes and the car
  picture comes with the last drive (and the open door under it). The user: the map went at the engine off, before
  getting out. Without the doors signal (never came): as before, at the engine off. The trip still counts from the
  real engine state. An engine restart without a door opened: no entry picture (the car never "parked").
- **Untested in the car.**

## 2026-12-10 – 0.20.3: the black under the map window taken out again (= 0.20.1)

Seen in the car (0.20.2): once the map showed with a navigation, but after an engine restart the map did not show at
all, also with a route (the card, the arrival row: yes; the window black), while Maps on cluster said "showing map,
31 frames/s" and the status "in panel". The `ambient` black over the window rectangle can end up over the hosted map
(which side of it the map lands on depends on when the map is hosted). Never cover the map rectangle with a layer
under the background. The code is 0.20.1's again.

Still open: without a route (CarPlay connected, no navigation started yet) the window opens but the map is empty, so
BMW's gauges show through it. It began with today's updates (0.16.0 -> 0.19.x); to find out: HUD turn info off, then
Car picture off, one engine start each.

## 2026-12-10 – 0.20.2: black under the map window

Seen in the car (0.20.1, engine started, CarPlay without a route): the map window opened, but BMW's own gauges
(speedometer, belt, frost warning) and its small map showed through it. After starting and stopping a navigation the
phone's map came and stayed, also with no route: the phone sends its cluster map only once a navigation has started.

- A 4x4 black image on cluster-render's `ambient` class over the window rectangle (under the hosted map: seen with
  0.19.1), so an empty window is black until the phone's map comes. The window logic is unchanged.
- **Untested in the car:** whether `ambient` covers BMW's gauges (it sits over BMW's picture, under the map).

## 2026-12-10 – 0.20.1: an open door as text only, centered under the car

- The door pictures are out: the user tried 64 top-view pictures in Figma (141:3-141:266) and did not like them;
  "text only for now". `car.py` / `car.js` / `theme.js` without the picture variants again.
- Engine off + a door / bonnet / tailgate open: "Usa sofer deschisa" centered under the car, yellow, bigger, in place
  of the last drive; the warning row leaves it out meanwhile (a Check Control message still shows there). Driving:
  the row, as in 0.19.4.
- **Untested in the car.**

## 2026-12-10 – 0.20.0: shadows, BC cross-fade, the last drive, door pictures (Figma 137:4-137:840)

- Cards (BC, media): a soft shadow (black 70 %, ~30 px, 10 px down) and a 1.5 px dark grey outline, drawn once into
  the card image (36 px larger on each side). No shader.
- BC steps cross-fade (~250 ms) on the same background; the card fades in when it appears. `_fade`: `set({opacity})`
  at 30 Hz, like the car picture.
- Engine off: under the car, "Ultimul drum   18 km   26 min   7.4 l/100 km" (`trip.js`: speed integrated from ready
  to not ready, gaps capped at 2 s, under 0.2 km nothing; the consumption is the BC average). The user picked this
  over range / tank / temperature (already on the bottom row).
- Door pictures: tried, removed in 0.20.1 (text only).
  generates them); `scripts/car.py` crops them all with one box; the car layer gets the open-door picture's pixels
  while it is open (`Car.doorKey`: exact, else the nearest, else closed). None yet: the code waits for them.
- Not done: the speed in amber over the limit: the limit BMW displays is not confirmed yet (av_semnale 0.8.0 untried
  on a drive).
- **Untested in the car.**

## 2026-12-10 – 0.19.4: an open door on the warning row

- `doors.js`: `de.bmw.body.DoorsWindowsRoofMirrors CentralLockingSystemAndPanelStatus` (as av_ambient, works in the car),
  the four door switches; the tailgate / bonnet by field name (not known yet: the log has `doors: first raw ...`, 700
  chars, to check). Written on the Check Control row, white, yellow triangle ("Usa sofer deschisa", "2 usi deschise");
  a red Check Control message wins. Optional signal in app.json. New test `test/doors.test.js` (2).
- **Untested in the car.**

## 2026-12-10 – 0.19.3: the HUD was marked absent on the X5 that has one

Seen in the car (0.19.1): status "HUD: masina nu are HUD", though av_hudnav drew on this HUD (0.2.0, 09.12.2026).
Seen too: Check Control "no answer" (no basicList), the door open not shown; after lock + unlock the theme was not
back until Start theme (log needed: did the unit sleep or the cluster leave the theme?).

- `hud.js`: cluster-render's target list no longer marks the HUD absent (only logged); 3 refusals pause it for 5 min,
  then it is tried again (the HUD may be off while parked). Status: "HUD not found (retry in 5 min)".
- **Untested in the car.**

## 2026-12-10 – 0.19.2: the car picture, after the first try in the car

Seen in the car (0.19.1, engine off with a route): the car showed, but on a grey-blue map, not on black (the `ambient`
backdrop stayed under the hosted map, the car above it), and the turn card + ETA row were drawn over it.

- The car is now an `overlay` image over the background and the map window stays closed while it shows (black panel
  behind it); no backdrop layer. The entry is short (120 px from the right, fading in) and stays left of the M edge.
- Transparency: `scripts/car.py` also writes the alpha as a grey JPEG (`alpha`, 17 KB), put into the RGBA at runtime:
  the closed panel is dark blue, not pure black, and the JPEG's black rectangle showed.
- The guidance (card, lanes, ETA row, shade) is hidden while the car shows and comes back when it goes.
- Fix: an engine start at time 0 of the picture did not fade it (`out` 0 read as "no fade"); now `null`.
- **Untested in the car.**

## 2026-12-10 – 0.19.1: the new X5 picture

- `data/car/JU81.png`: the user's new picture (clean, transparent, no ground shadow), `ground` 1.0 (nothing faded). **Untested in the car.**

## 2026-12-10 – 0.19.0: the car picture at engine start / stop (Figma 126:3)

- `car.js` + `car_img.js` (from `data/car/JU81.png` by `scripts/car.py`: on black, blotchy ground shadow faded out,
  baseline JPEG 1100 px, ~60 KB). Shown at 75 %, centred between the window's left edge and the M edge, no name.
- On cluster-render's `ambient` class, under the background: the map window (opened while it shows) cuts it at the M
  edge, so it comes from under the stripes; a 4x4 black image scaled over the window hides BMW's gauges and an idle map.
  Moved / faded with `set` at 30 Hz (no shader, no `animate`). Engine off: entry, stays; engine start: entry once,
  holds 2.5 s, fades 0.4 s, layers dropped.
- Type code: VIN 22 F1 90 via read-only diagnostics 45 s after the start, once; only the code goes to `dataDir/car.json`.
  Setting "Car picture" (auto / off). Status screen: "car JU81" next to the version. New test `test/car.test.js` (5).
- **Untested in the car:** whether `ambient` layers draw under the background, whether the hosted map stays under the
  backdrop (anchor), opacity on image layers, how long the cluster stays lit after the engine stops.

## 2026-12-10 – 0.18.0: the turn on the HUD (setting "HUD turn info", off by default)

- From the HUD Navigation app (x5-termene `av_hudnav`, which works in the car): `card.js`, `hud-nav.js` (Redline, MIT),
  `palettes.js` copied; `hud.js` = its `hudout.js` with its own cluster-render client (`threeads_hud`), size capped at
  150 % (the user's choice; over 150 % was never tried). It uses the theme's `nav.js` tracker (wanted while the theme
  or the HUD is on) and `finalDestinationInfo` for the arrival time. Runs every 250 ms in `main.js`, theme on or off;
  on a BMW route without readable turns it gives way to BMW's card. Panic: hidden. Status screen: row "HUD".
- Settings: HUD turn info (off / while a route runs / only turns under 1 km), arrival time, size 100-150 %, X, Y, colours.
- A car without a HUD: when cluster-render's hello lists targets without `hud`, or the layer is refused 3 times in a
  row, it stops trying (status "not on this car", one log line) until the setting is switched off and on.
- New test `test/hud.test.js` (6). **Untested in the car.**

## 2026-12-10 – 0.17.0: Romanian (setting "Language"), the radio station images

- Setting **Language / Limba** (English default, Romanian): `i18n.js` (`tr`, `days`), used by `theme.js` (no-CarPlay
  text, BC card titles, "then", volume, the "Warning" fallback), `turn.js` (`setLang`: weekday, "Exit", "Stop",
  "Destination") and `main.js` (status screen, data sharing question, the button). A change rebuilds the theme, like
  Units. Romanian without diacritics (the fonts have none); app.json labels stay in English. New test (54).
- `data/radio/`: the 11 station images from x5-termene (logo + cover each), `radio_img.js` regenerated (1.3 MB).
- **Untested in the car.**

## 2026-12-10 – data sharing works in the car; server fix for the log lines

- Sender tool 0.1.2 sent at once (`sender: ok, sent 1, last 204`). On the server: the install, the VIN (from the DME,
  0x12), the control-unit list, 58 traffic signs in two 0.15.0 reports, and two 0.16.0 warnings:
  `not on this unit: de.bmw.body.Light: IndicatorSteeringColumn (r)` (the read only; the notifier stays, the BC button
  works) and `check control: no basicList after 60 s (names yes, new no)`.
- At that moment the car had **no active warnings** (fuel added): so `basicList` may simply not be sent while the list
  is empty. To check parked, with a door open.
- Bug: the log lines before each warning were stored as `[object Object]`: the app sends `{ t, l, m }`, the Worker made
  them strings with `String()`. Fixed in the Worker (`"<t> <l> <m>"`), test added, deployed. The two stored incidents
  lost their lines; the next start sends new ones.

## 2026-12-10 – first drive with 0.15.0; 0.16.0 + sender tool 0.1.2: diagnostics on the status screen

Seen in the car (0.15.0, from the Store, with the sender tool 0.1.1): the theme starts with the car; map, turn card
with lanes and "then", ETA row, speed, outside temperature, date and time, COMFORT / D in the free zone, the range in
red at 16 km, the media card with cover, progress and the blurred background, tyre pressures on the status screen.
Status screen: `Data sharing: on   id ...` shows.

Not working:
- **Check Control: no answer**: with two active messages (a red and a yellow one) no row on the theme; `basicList`
  never arrived. Not yet known whether the unit lacks it or it needs asking differently.
- **Nothing reached the server** (no request at all in the Worker's analytics), the Store online. The Store's "Download
  all logs" has only its own journals, not the tool's, so the cause can't be seen.

So 0.16.0 shows it on the status screen:
- Check Control: which of `basicList` / `ccList` / `newCCMessage` answered, the watch error, or "not on this unit"
  (the app reads `kit/missing-interfaces.json`, what the build left out for this unit's catalog; each one is also a
  warning in the log, so with Data sharing on it reaches the developer). After 60 s without a list: a warning.
- Data sharing: the reports waiting in the outbox and the tool's `sender.json` (state, sent, last answer).
- The first report is written 2 minutes after the start, and one is written per start even with nothing else in it
  (id, version, units), so the whole way can be checked. A failed VIN read is now a warning (it was only in the log).

Sender tool 0.1.2: writes `sender.json` into each install's telemetry folder after every round; skips app folders
that are links (root never follows a link the app's uid could plant); a failed uid pick is logged, not thrown.

## 2026-12-09 – 0.15.0: data deletion, issue templates, a lighter start

- The status screen shows **Data sharing: on / off** and the install id's first 8 characters (`Telemetry.savedId()`
  reads it without making one). README (Data → Deleting your data): turn sharing off, open a **Delete my data**
  issue with the id; deleted within 30 days. The commands are in `server/README.md`.
- Issue templates (`.github/ISSUE_TEMPLATE/`): Car report, Problem, Delete my data; each warns not to post the VIN,
  locations or keys.
- The BC card's image (324 x 318 RGBA, ~412 KB) is sent on the first press of the BC button, not at startup. The
  preview shots are byte for byte the same.

## 2026-12-09 – 0.14.1: lane row kept on the panel; README images

- With many lanes plus "then" the lane row is wider than the turn card and, centered on it, started left of the
  panel (off screen). `_strip` now starts it at the panel's left edge at the earliest.
- README images from the preview (`docs/images/`): navigation, tyre pressures, media card, a warning. The preview
  uses neutral street names, a real date, and draws BMW's mode / gear in the free zone like the car does.

## 2026-12-09 – 0.14.0: one layout in the code, two settings without effect removed

- The code of the earlier layouts (A, B, B2-B7) is gone: `layout.js` has one `B8` object (written out, no longer built on
  B6 / B5) and one `TURN_CARD`; `theme.js` lost the dial gauges, the BMW trip-computer window, the consumption / range /
  gear texts, the speed-limit and no-overtaking signs; `RING_FS` is out of `shaders.js`. `BG_FS` is unchanged (it is the
  shader tried in the car): its options for the old layouts are still sent, as zeros.
- Settings removed: **Map** (fill / whole map: B8's map is not full width, so it changed nothing since 0.6) and
  **Speed limit** (the sign is not drawn since 0.8.33). The camera is still read, only with Data sharing on (signs for
  telemetry, the limit events in the log).
- Check: the 16 B8 preview shots (7 before + 9 added for the states the old variants' shots covered) are byte for byte
  the same before and after. The simulation (`preview.js --sim`) now runs on B8.

## 2026-12-09 – the server is online; sender tool 0.1.1

- D1 `cluster-threeads` created, `schema.sql` applied, Worker `cluster-threeads-telemetry` deployed on the owner's
  account, workers.dev subdomain `threeads` (a neutral one: the URL is in this public repo). No `ADMIN_TOKEN`:
  `/v1/stats` refuses everyone; the data is read with `wrangler d1 execute`.
- `endpoint.txt` = `https://cluster-threeads-telemetry.threeads.workers.dev/v1/report`, tool 0.1.1.
## 2026-12-09 – data sharing: the sender tool 0.1.0 and the server

- **`native/threeads-telemetry-d`** (optional Store tool, in `mgu-repo.json` `components`, a repo-tree tool without a
  build step): root, the system's Node 8; every 5 min while `/run/mgu-uplink/lease.json` exists it POSTs the app's
  outbox files (`oap_*/data/telemetry/outbox`) to `endpoint.txt`, deleting each on 2xx or a final 4xx. The request runs
  in a child as the tool's own internet uid (uid.js: lowest free above MainApp's ranges; uplink `uids.d` entry), DNS from
  the lease, TLS with mgu-python's CA bundle. Written from scratch (MIT), the same approach as av-tvlive-d.
- **`server/`**: Cloudflare Worker + D1 (`schema.sql`): validates, caps, dedupes (install, at), 200 reports a day per
  install, `/v1/stats` behind `ADMIN_TOKEN`. No IP stored.
- `endpoint.txt` is **empty**: the tool idles until the Worker is deployed (needs the owner's Cloudflare account,
  server/README.md). Tests: sender 6, worker 5. **Untested on a car**: the uid / uplink entry, Node 8 TLS to workers.dev.
## 2026-12-09 – 0.13.0: data sharing, the app's side (consent, collection, outbox)

- **Consent**: setting **Data sharing** (Ask me / On / Off, default Ask me). While it is "Ask me" the app's screen shows
  the question (Figma 121:2, in English, Yes / No equal): what is sent, what never is, "Settings > Data sharing". The
  bar button reads "Yes, share"; the page has Yes / No touch targets. The theme (and autostart) does not wait for it.
- **Collected only with On** (`telemetry.js`): a random install id, version, units; the VIN (22 F1 90 to BDC 0x40, then
  DME 0x12, then KOMBI 0x60, the first that answers) and the control units (22 F1 50), once, 30 s after the start,
  via `kit/runtime/readonly-diag.js` (new `_optional` InternalTasu signal); camera signs (type, value, plates, side,
  x / y, speed; the same sign within 2 s once; the camera is subscribed for this even with "Speed limit" off); for each
  warning / error log line, the 200 lines before it, without lines starting with media / cover / radio /
  finalDestinationInfo / CarPlay phone.
- **Outbox**: `<dataDir>/telemetry/outbox/<ms>-<n>.json` every 10 min and at exit, max 50 files; Off deletes it all.
  **Nothing is sent yet**: the native sender (Releases component, via mgu-uplink) and the server come next.
- Tests: `test/telemetry.test.js` (5), a consent test in `test/warn.test.js` (11). **Untested in the car**: does the
  InternalTasu signal install / answer, the VIN from 0x40 on the X5.
## 2026-12-09 – 0.12.0: app id `threeads_cluster`, B8 only, units

- **App id** `threeads_cluster` (folder `apps/threeads_cluster`, log `threeads_cluster.log`, log id `OATC`): it no
  longer collides with the personal theme in x5-termene (`av_cluster`). Settings / data of a 0.11 install don't carry over.
- **B8 only**: the Variant, Screen (slot diagnostics) and B2/B3 window settings are gone; the status screen's last row
  shows the version. The old variants' code stays (B8 is built on B6 / B5) and their tests still run.
- **Units** (setting): metric (default), UK (mph, miles, °C, mpg UK, psi), US (mph, miles, °F, mpg US, psi), in
  `units.js`; conversion for display only (the speed, the "mph" label, range, the bottom row, the BC circle, the
  outside temperature, the distance to go on the card). The camera's limit is the sign's number: not converted; the
  over-limit color compares it with the displayed speed. In mpg the bottom row shows whole mpg with tighter spaces, so
  the longest row still ends right of x 1450 (tested). The range warning colors still go by km. New test (60) and
  preview `b8-units-us`. **Untested in the car.**
## 2026-12-09 – 0.11.0: the theme starts with the car

Until now the theme started only with "Start theme" (a safety choice since 0.1.0: a theme that broke the cluster
would have come back at every ignition). Now app.json has `"autostart": true`: the platform starts the app by itself
and the kit calls `background()`, which reads the car and starts the theme when the new setting **Start with the
car** is on (default). Opening the app attaches the status screen and the button to the same engine (`engine()` /
`attach()` in main.js). Safety: the kit's safe boot (two failed starts in a row = no background), cluster-render's
loss guard, the setting, Stop theme. cluster-render may come up after the app: the client reconnects by itself.
New test in `test/warn.test.js` (10). **Untested in the car**: does the theme appear at ignition; with the engine
off the map window stays closed (0.8.36).
## 2026-12-09 – 0.10.0: "Cluster Threeads", everything in English, the car's clock, install guide

- The app is called **Cluster Threeads** (the icon stays "CLUSTER. by threeads").
- Everything in the repository is in English: code comments, log lines (e.g. `first raw`, `theme started`), error
  messages, tests, preview shot names (`b8-warning-red`...), this journal (was `docs/jurnal.md`). The sign
  sides in the log are now `L` / `R` / `up` (were `S` / `D` / `sus`). `README.ro.md` is the only Romanian file.
- The date / time and the arrival time follow **the car's clock**: the kit reads the time the cluster shows
  (`KombiIF.statusShowTimeDate`, `kit/runtime/carclock.js`) and keeps the UTC offset from iDrive's time zone and
  summer time; `turn.js` uses it (`localOffsetMs`), Romanian time only until it is known (and in tests / preview).
  New test (59). Untested in the car.
- README / README.ro: a complete install guide (root SSH once, mgu Store, Maps on cluster + Map view, the source,
  Start theme and the status lines, settings, updates, troubleshooting, uninstall).
## 2026-12-09 – 0.9.3: the title "Cluster Threeads"

The app is now called "Cluster Threeads" (Store, app list, app screen). The icon stays
the one with "CLUSTER. by threeads".
## 2026-12-09 – 0.9.2: everything in English

The user's decision: the public theme is in English by default, all of it. The app is called "Cluster map", the button
"Start theme" / "Stop theme", settings and options in English, the status screen in English. On the cluster: "Exit 2 - …",
"Stop", "Destination", "then", "Volume 23", "PRESSURE", "CONSUMPTION / l/100 km average / instant / avg speed",
"Connect your phone to CarPlay", the date with the weekday in English ("Tuesday, 08.12.2026 13:30"), "Warning" when the car
hasn't yet given the message name. Check Control names come from the car, in the iDrive language. Logs and code comments
stay in Romanian for now. Telemetry (planned): VIN, traffic signs with their position **relative to the car** (no GPS:
the user doesn't want the GPS position), map / theme errors.
## 2026-12-09 – av_cluster 0.9.1: ready for public

- Pressure card: the car outline drawn by us (`art.carOutline`, 64x130, as in 0.8.1) instead of the picture from Figma
  ("Top-Down Black BMW X5", probably from the internet); `car_img.js` deleted.
- `LICENSE`: MIT. README (EN + RO): the warnings, and that this version sends nothing (a future version will ask for
  consent and say exactly what it sends, maybe the VIN too).

## 2026-12-09 – av_cluster 0.9.0: the car's warnings written on the theme

While the theme is running, the panel covers the Check Control message and the triangle (seen in the car, x5-termene 0.6.2): a blocker
for public. The first idea (theme hidden on a warning) was rejected by the user: the warning is written on the theme, discreetly
(Figma 119:2 / 119:81 / 119:167): a row between the date and the bottom row, right-aligned (x <= 1824, y ~584), a triangle
drawn by us (red / yellow, not the BMW icon) + the message name (no diacritics, cut with ...) + "+N".
White = new message (15 s or until it goes out) or active red; grey = old yellow still active; informational messages only while
they are new. `warn.js` reads `CheckControlMaster.basicList` and `KombiInterface_2.ccList` / `newCCMessage`, like the DTC scanner
from idrive7-apps 22f120e; always read (also with the theme stopped), both `_optional`. Screen: the "Check Control" row; log:
the first raw value of each signal, "warning: …" / "no warnings". New test `test/warn.test.js` (9), preview
`b8-avertizare-*`. **Not tested in the car.** To check:
1. do the signals start on the X5 (log: `check control: first raw`, `ccList: first raw`)?
2. an open door: does the row appear (white) and disappear when the door is closed?
3. the real shape of the data (activeState, cCColor, language of the names).

## 2026-12-09 – new repo, started from x5-termene (av_cluster 0.8.36)

Copied: `apps/av_cluster`, `kit/`, `deploy/`, `mgu-repo.json`, `scripts/` (check-node8, radio, bake-barlow),
`test/cluster_tema.test.js`. Without the git history (it had the email, the VIN and locations in the journal; it stays in x5-termene).
Without the radio station images (`radio_img.js` empty). 58 tests OK, the `--preview-only` build works.

### To do before going public

- [ ] Warnings on the theme (0.9.0): to be confirmed in the car.

- [x] The car image on the pressure card: outline drawn by us (0.9.1).
- [x] License of the theme code: MIT (0.9.1).
- [x] App id: `threeads_cluster` (0.12.0; was `av_cluster`, the same as x5-termene's theme), log id `OATC`.
- [x] Test variants (A, B…B7), the slot diagnostics and the B2/B3 window settings removed from the app (0.12.0); B8 is fixed.
  Their code stays in layout.js / theme.js (B8 builds on B6 / B5). The ResetLogic subscription stays: removing it in 0.3.0 brought the black square.
- [x] Units (0.12.0): setting Metric / UK / US (`units.js`); no signal for the car's unit setting is known yet.
- [x] On-screen texts in English, all of them (0.9.2): the app (now "Cluster Threeads"), settings, status, card, date, BC, volume.
- [x] Time: the car's clock (0.10.0, kit `carclock.js`); Romanian time only as the fallback.
- [x] Everything in English (0.10.0): code comments, logs, tests, docs; `README.ro.md` is the only Romanian file.

### Phase 1: data from other cars (telemetry, with consent)

- The theme (an OAP app) has no internet; a small native service sends via `mgu-uplink` (like `av-tvlive-d` from
  x5-tvlive: a separate uid for internet). The user's car needs mgu-uplink.
- The report: random id, model, engine, firmware, cluster-render, version; the control units
  (`readonly-diag.js` → `discover()`, `22 F1 50`: cameras, hybrid, HUD...); the signals that respond (like Signal Hunter);
  the log of map / theme problems (not the car's faults); the VIN (F190, with consent, requested by the user); **traffic
  signs** read by the camera (type, value, plate, position relative to the car; no GPS), as many as possible, to build something with them.
  The limit shown by BMW is looked for only on the user's car (av_semnale in x5-termene), not in telemetry.
  Blocked: serial numbers, images, destinations, media, contacts.
- Server: to be chosen (proposed Cloudflare Worker + D1, the user's account).
- Offline fallback: the kit's QR log (`kit/runtime/qrlog.js`, `kit/tools/qrlog_decode.py`).
- Hybrid / electric: the "Engine" setting (diesel / petrol / PHEV / electric); the battery signals are found from the reports.
