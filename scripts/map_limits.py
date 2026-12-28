#!/usr/bin/env python3
"""
map_limits.py - the speed limits from OpenStreetMap for the theme (0.32.0): the map matched with the car's position when
the camera sees no sign.

    pip install osmium                      # once (on Windows: python instead of python3)
    sh scripts/map_overpass.sh osm          # Romania's roads and streets from Overpass (or a geofabrik .osm.pbf)
    sh scripts/map_overpass.sh osm https://overpass.openstreetmap.fr/api/interpreter streets
    python3 scripts/map_limits.py osm/*.osm # -> apps/threeads_cluster/map_limits_data.js (COMMITTED: the Store build takes .js only)

What goes in: the main roads (motorway .. tertiary and their links) with their limit, every road with maxspeed, the
streets (residential, living_street: 50; unclassified: by the law), the towns (place nodes) as circles, and the
junctions (nodes shared by 3+ roads, or by 2 when not the end of both). Codes: see apps/threeads_cluster/map_limits.js.
Format: tiles of TILE degrees; in each, the road lines (varint code, varint n, then the points as zigzag varints in Q
degrees, the first from the tile's corner, the rest from the point before), base64. Geometry simplified to ~SIMPL_M.
Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
"""
import base64
import math
import os
import sys
import time

Q = 1e-5
TILE = 0.05
SIMPL_M = 8.0
PLACE_R = {'city': 3500, 'town': 1800, 'village': 700, 'hamlet': 250}
MAJOR = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary',
         'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'}
ROADS = MAJOR | {'unclassified', 'residential', 'living_street', 'road', 'service'}
ZONE = {'ro:urban': 50, 'ro:rural': 90, 'ro:trunk': 100, 'ro:expressway': 100, 'ro:motorway': 130}

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.environ.get('MAP_OUT') or os.path.join(ROOT, 'apps', 'threeads_cluster', 'map_limits_data.js')


def speed_of(v):
    if not v:
        return None
    v = v.strip().lower()
    if v in ZONE:
        return ZONE[v]
    v = v.replace('km/h', '').replace('kmh', '').strip()
    if v.isdigit():
        n = int(v)
        return n if 5 <= n <= 150 else None
    return None


def code_of(tags):
    hw = tags.get('highway')
    if hw not in ROADS:
        return None
    s = speed_of(tags.get('maxspeed'))
    if s is None:
        f, b = speed_of(tags.get('maxspeed:forward')), speed_of(tags.get('maxspeed:backward'))
        if f is not None or b is not None:
            s = min(x for x in (f, b) if x is not None)
    if s is not None:
        return s
    if hw in ('residential', 'living_street'):
        return 253
    if hw == 'unclassified':
        return 250
    if hw not in MAJOR:
        return None
    if hw == 'motorway':
        return 252
    if hw == 'trunk' and tags.get('motorroad') == 'yes':
        return 251
    if hw.endswith('_link'):
        return 0
    return 250


def simplify(pts, tol_m):
    if len(pts) < 3:
        return pts
    k = math.cos(math.radians(pts[0][0])) * 111320.0
    xy = [(p[1] * k, p[0] * 111320.0) for p in pts]
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = xy[a]
        bx, by = xy[b]
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            px, py = xy[i]
            if L2 == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
                d = math.hypot(px - ax - t * dx, py - ay - t * dy)
            if d > best:
                best, bi = d, i
        if best > tol_m and bi > 0:
            keep[bi] = True
            stack.append((a, bi))
            stack.append((bi, b))
    return [p for p, k2 in zip(pts, keep) if k2]


def tile_of(lat, lon):
    return (int(math.floor(lat / TILE)), int(math.floor(lon / TILE)))


def varint(out, n):
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return


def zz(n):
    return (n << 1) if n >= 0 else ((-n << 1) - 1)


class Collect:
    def __init__(self):
        self.tiles = {}
        self.places = []
        self.ways = 0
        self.points = 0

    def add_line(self, code, pts):
        pts = simplify(pts, SIMPL_M)
        cur, key = [], None
        for p in pts:
            k = tile_of(p[0], p[1])
            if key is not None and k != key:
                cur.append(p)
                self.emit(key, code, cur)
                cur = [cur[-2]]
            key = k
            cur.append(p)
        if key is not None and len(cur) >= 2:
            self.emit(key, code, cur)

    def emit(self, key, code, pts):
        if len(pts) < 2:
            return
        buf = self.tiles.setdefault(key, bytearray())
        varint(buf, code)
        varint(buf, len(pts))
        oy, ox = round(key[0] * TILE / Q), round(key[1] * TILE / Q)
        py, px = oy, ox
        for lat, lon in pts:
            y, x = round(lat / Q), round(lon / Q)
            varint(buf, zz(y - py))
            varint(buf, zz(x - px))
            py, px = y, x
        self.ways += 1
        self.points += len(pts)


def main():
    if len(sys.argv) < 2:
        sys.exit('usage: python3 scripts/map_limits.py romania-latest.osm.pbf [more .osm files ...]')
    try:
        import osmium
    except ImportError:
        sys.exit('pyosmium missing: pip install osmium')
    srcs = sys.argv[1:]
    refs = {}
    locs = {}
    src = srcs[0] if len(srcs) == 1 else '%d files (%s ...)' % (len(srcs), os.path.basename(srcs[0]))
    col = Collect()
    seen_w, seen_n = set(), set()

    class H(osmium.SimpleHandler):
        def node(self, n):
            p = n.tags.get('place')
            if p in PLACE_R and n.location.valid() and n.id not in seen_n:
                seen_n.add(n.id)
                col.places.append([round(n.location.lat / Q), round(n.location.lon / Q), PLACE_R[p]])

        def way(self, w):
            if w.id in seen_w:
                return
            code = code_of(w.tags)
            if code is None:
                return
            seen_w.add(w.id)
            pts = []
            for nd in w.nodes:
                if nd.location.valid():
                    pts.append((nd.location.lat, nd.location.lon))
            ends = (w.nodes[0].ref, w.nodes[len(w.nodes) - 1].ref)
            for nd in set((nd.ref, nd.location.lat, nd.location.lon) for nd in w.nodes if nd.location.valid()):
                c = refs.get(nd[0], [0, 0])
                c[0] += 1
                c[1] += 1 if nd[0] in ends else 0
                refs[nd[0]] = c
                if c[0] >= 2:
                    locs[nd[0]] = (nd[1], nd[2])
            if len(pts) >= 2:
                col.add_line(code, pts)

    t0 = time.time()
    for f in srcs:
        H().apply_file(f, locations=True, idx='flex_mem')
    tiles = {'%d_%d' % k: base64.b64encode(bytes(v)).decode('ascii') for k, v in sorted(col.tiles.items())}
    jb = {}
    locs = {k: v for k, v in locs.items() if refs[k][0] >= 3 or refs[k][1] < 2}
    for lat, lon in sorted(locs.values()):
        k = tile_of(lat, lon)
        e = jb.setdefault(k, [bytearray(), round(k[0] * TILE / Q), round(k[1] * TILE / Q)])
        y, x = round(lat / Q), round(lon / Q)
        varint(e[0], zz(y - e[1]))
        varint(e[0], zz(x - e[2]))
        e[1], e[2] = y, x
    junctions = {'%d_%d' % k: base64.b64encode(bytes(v[0])).decode('ascii') for k, v in sorted(jb.items())}
    lines = ['// GENERATED by scripts/map_limits.py from %s - do not edit.' % (os.path.basename(src) if len(srcs) == 1 else src),
             '// Date (c) OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright',
             "'use strict';",
             'module.exports = {',
             '    v: 1, q: %r, tile: %r, made: %r,' % (Q, TILE, time.strftime('%Y-%m-%d')),
             '    places: %s,' % ('[' + ','.join('[%d,%d,%d]' % tuple(p) for p in col.places) + ']'),
             '    tiles: {']
    for k, v in tiles.items():
        lines.append("        '%s': '%s'," % (k, v))
    lines += ['    },', '    junctions: {']
    for k, v in junctions.items():
        lines.append("        '%s': '%s'," % (k, v))
    lines += ['    },', '};', '']
    with open(OUT, 'w', encoding='ascii') as f:
        f.write('\n'.join(lines))
    size = os.path.getsize(OUT)
    print('map: %d road pieces, %d points, %d tiles, %d towns, %d junctions -> %s (%.1f MB) in %d s'
          % (col.ways, col.points, len(tiles), len(col.places), len(locs), os.path.relpath(OUT, ROOT), size / 1e6, time.time() - t0))


if __name__ == '__main__':
    main()
