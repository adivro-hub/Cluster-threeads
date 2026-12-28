#!/bin/sh
# map_overpass.sh - Romania's roads and towns from Overpass, in 1 x 1 degree pieces, for map_limits.py (when
# romania-latest.osm.pbf cannot be downloaded). Usage: sh scripts/map_overpass.sh <folder> [server] [streets]
#   the third argument "streets": only the streets (residential, living_street, unclassified), files ro_s_*.osm
#   python3 scripts/map_limits.py <folder>/*.osm
DIR=${1:-osm}; SRV=${2:-https://overpass.openstreetmap.fr/api/interpreter}; KIND=${3:-}
mkdir -p "$DIR"
for lat in 43 44 45 46 47 48; do for lon in 20 21 22 23 24 25 26 27 28 29; do
  f="$DIR/ro_${lat}_${lon}.osm"; [ "$KIND" = streets ] && f="$DIR/ro_s_${lat}_${lon}.osm"
  [ -s "$f" ] && grep -q '</osm>' "$f" && continue
  q="[out:xml][timeout:600];area[\"ISO3166-1\"=\"RO\"][admin_level=2]->.ro;(way[\"highway\"~\"^(motorway|trunk|primary|secondary|tertiary)(_link)?\$\"](area.ro)($lat,$lon,$((lat+1)),$((lon+1)));way[\"highway\"][\"maxspeed\"](area.ro)($lat,$lon,$((lat+1)),$((lon+1)));way[\"highway\"][\"maxspeed:forward\"](area.ro)($lat,$lon,$((lat+1)),$((lon+1)));node[\"place\"~\"^(city|town|village|hamlet)\$\"](area.ro)($lat,$lon,$((lat+1)),$((lon+1))););(._;>;);out qt;"
  [ "$KIND" = streets ] && q="[out:xml][timeout:600];area[\"ISO3166-1\"=\"RO\"][admin_level=2]->.ro;(way[\"highway\"~\"^(residential|living_street|unclassified)\$\"](area.ro)($lat,$lon,$((lat+1)),$((lon+1))););(._;>;);out qt;"
  for try in 1 2 3; do
    curl -sS --max-time 900 --data-urlencode "data=$q" -o "$f" "$SRV" && grep -q '</osm>' "$f" && break
    echo "again $f ($try)"; sleep 30
  done
  echo "$f $(wc -c < "$f") B"
  sleep 3
done; done
