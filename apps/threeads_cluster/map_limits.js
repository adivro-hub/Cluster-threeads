'use strict';
/**
 * map_limits.js - 0.32.0 (0.33.6): the speed limit from an offline OpenStreetMap map (map_limits_data.js, made by
 * scripts/map_limits.py) at the car's position, combined with the limit signs the front camera reads. The car does not
 * give its own limit to apps (x5-termene's journal: TrafficSignDisplayControl, navigation adasng.CCP / MPP not offered).
 * No ctx (tested in test/map_limits.test.js). Node 8.
 *
 * MapLimits.lookup(lat, lon): the nearest road (up to MATCH_M m), staying on the previous one while it is within KEEP_M
 *   -> { limit, kind: 'map' | 'legal' | 'street' | 'town' | 'unknown', road, dist, urban, junction, fast } or null
 *   Road codes in the data: 5..150 = the limit in OSM; 250 = by the law (50 in a town, 90 outside); 251 = expressway
 *   (100); 252 = motorway (130); 253 = residential street (50); 0 = unknown (a ramp without maxspeed). Towns are circles
 *   around their place nodes (city 3.5 km, town 1.8 km, village 700 m, hamlet 250 m).
 * Fusion: what the theme shows.
 *   - the base is the map's limit on the matched road
 *   - a camera sign is taken if it is a limit (no plate), not far to the side (MAX_SIDE) and not within JUNCTION_MS of the
 *     map changing roads (side roads' signs stand at junctions)
 *   - it holds until the first junction after it (roads' shared nodes, from the map, at least AFTER_SIGN_M past the sign),
 *     a new limit in OSM along the road, the limit's end, or at most 500 m (<= 30 in a town) / 1 km (town) / 2 km
 *     (outside). 0.33.6: a new OSM way alone no longer ends it (OSM cuts a road into ways of 20-100 m)
 *   - on a motorway / expressway a sign under 60 counts only when seen twice (exits, ramps)
 * The position is not kept and never logged or shared: only the limit, its kind and the distance to the road.
 */
const MATCH_M = 25, KEEP_M = 35, JUNCTION_MS = 4000, MAX_SIDE = 12;
const JUNCTION_R = 15, AFTER_SIGN_M = 30, CAP_SLOW_M = 500, CAP_TOWN_M = 1000, CAP_OUT_M = 2000;

function zz(n) { return (n & 1) ? -((n + 1) / 2) : n / 2; }

class MapLimits {
    constructor(data) {
        this.d = data || null;
        this.cache = {};
        this.last = null;        this.places = {};        if (!this.d) return;
        const q = this.d.q, T = this.d.tile;
        (this.d.places || []).forEach((p) => {
            const lat = p[0] * q, lon = p[1] * q, dr = p[2] / 111320 + T;            for (let y = Math.floor((lat - dr) / T); y <= Math.floor((lat + dr) / T); y++) {
                for (let x = Math.floor((lon - dr) / T); x <= Math.floor((lon + dr) / T); x++) {
                    const k = y + '_' + x;
                    (this.places[k] = this.places[k] || []).push([lat, lon, p[2]]);
                }
            }
        });
    }

        tile(key) {
        if (this.cache[key]) return this.cache[key];
        const s = this.d && this.d.tiles[key], out = [];
        if (s) {
            const b = Buffer.from(s, 'base64'), q = this.d.q, T = this.d.tile, parts = key.split('_');
            let i = 0;
            const vi = () => { let n = 0, m = 1, c; do { c = b[i++]; n += (c & 0x7F) * m; m *= 128; } while (c & 0x80); return n; };
            const oy = Math.round(Number(parts[0]) * T / q), ox = Math.round(Number(parts[1]) * T / q);
            while (i < b.length) {
                const code = vi(), n = vi(), pts = [];
                let y = oy, x = ox;
                for (let k = 0; k < n; k++) { y += zz(vi()); x += zz(vi()); pts.push([y * q, x * q]); }
                out.push({ code, pts });
            }
        }
        this.cache[key] = out;
        const keys = Object.keys(this.cache);
        if (keys.length > 40) delete this.cache[keys[0]];
        return out;
    }

        junctions(key) {
        const ck = 'j' + key;
        if (this.cache[ck]) return this.cache[ck];
        const s = this.d && this.d.junctions && this.d.junctions[key], out = [];
        if (s) {
            const b = Buffer.from(s, 'base64'), q = this.d.q, T = this.d.tile, parts = key.split('_');
            let i = 0, y = Math.round(Number(parts[0]) * T / q), x = Math.round(Number(parts[1]) * T / q);
            const vi = () => { let n = 0, m = 1, c; do { c = b[i++]; n += (c & 0x7F) * m; m *= 128; } while (c & 0x80); return n; };
            while (i < b.length) { y += zz(vi()); x += zz(vi()); out.push([y * q, x * q]); }
        }
        this.cache[ck] = out;
        return out;
    }

        junctionNear(lat, lon, r) {
        if (!this.d || !this.d.junctions) return false;
        const T = this.d.tile, ty = Math.floor(lat / T), tx = Math.floor(lon / T);
        for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
            if (this.junctions(y + '_' + x).some((p) => dist(lat, lon, p[0], p[1]) <= r)) return true;
        }
        return false;
    }

    urban(lat, lon) {
        if (!this.d) return false;
        const T = this.d.tile, list = this.places[Math.floor(lat / T) + '_' + Math.floor(lon / T)] || [];
        return list.some((p) => dist(lat, lon, p[0], p[1]) <= p[2]);
    }

    lookup(lat, lon) {
        if (!this.d || !isFinite(lat) || !isFinite(lon)) return null;
        const T = this.d.tile, ty = Math.floor(lat / T), tx = Math.floor(lon / T);
        let best = null, prev = null;
        for (let y = ty - 1; y <= ty + 1; y++) {
            for (let x = tx - 1; x <= tx + 1; x++) {
                const key = y + '_' + x;
                this.tile(key).forEach((l, i) => {
                    const dd = lineDist(lat, lon, l.pts);
                    const c = { key, i, code: l.code, dist: dd };
                    if (!best || dd < best.dist) best = c;
                    if (this.last && this.last.key === key && this.last.i === i) prev = c;
                });
            }
        }
        if (prev && prev.dist <= KEEP_M && prev.dist <= best.dist + 6) best = prev;
        const urb = this.urban(lat, lon), jn = this.junctionNear(lat, lon, JUNCTION_R);
        if (!best || best.dist > MATCH_M) {
            this.last = null;
            return urb ? { limit: 50, kind: 'town', road: null, dist: null, urban: true, junction: jn } : null;
        }
        this.last = { key: best.key, i: best.i };
        const road = best.key + ':' + best.i, dm = Math.round(best.dist);
        const r = this.resolve(best.code, urb);
        r.road = road; r.dist = dm; r.junction = jn;
        r.urban = urb || best.code === 253 || (r.kind === 'map' && r.limit <= 50);
        return r;
    }

    resolve(code, urb) {
        if (code >= 5 && code <= 150) return { limit: code, kind: 'map' };
        if (code === 250) return { limit: urb ? 50 : 90, kind: 'legal' };
        if (code === 251) return { limit: 100, kind: 'legal', fast: true };
        if (code === 252) return { limit: 130, kind: 'legal', fast: true };
        if (code === 253) return { limit: 50, kind: 'street' };
        return { limit: urb ? 50 : undefined, kind: urb ? 'town' : 'unknown' };
    }
}

function dist(a, b, c, d) {
    const k = Math.cos(a * Math.PI / 180) * 111320, dy = (c - a) * 111320, dx = (d - b) * k;
    return Math.sqrt(dx * dx + dy * dy);
}
function lineDist(lat, lon, pts) {
    const k = Math.cos(lat * Math.PI / 180) * 111320;
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
        const ax = (pts[i - 1][1] - lon) * k, ay = (pts[i - 1][0] - lat) * 111320;
        const bx = (pts[i][1] - lon) * k, by = (pts[i][0] - lat) * 111320;
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
        const x = ax + t * dx, y = ay + t * dy, d = Math.sqrt(x * x + y * y);
        if (d < best) best = d;
    }
    return best;
}

class Fusion {
    constructor() { this.map = null; this.cam = null; this.roadAt = 0; this.jAt = -1e9; this.pending = null; this.since = 0; }

    onMap(r, now, meters) {
        const road = r ? r.road : null, prev = this.map;
        // OSM splits a road into many short ways, so a new way alone is no new road: only one reached at a junction
        // (seen in the last JUNCTION_MS: at 1 position a second a 15 m junction can pass between two) or a different one
        if (r && r.junction) this.jAt = now;
        const turned = !prev || !r || r.kind !== prev.kind || r.limit !== prev.limit || now - this.jAt < JUNCTION_MS;
        if (!prev || (road !== prev.road && turned)) this.roadAt = now;
        // a different limit in OSM along the way stands for a sign there: it replaces the camera's older sign
        if (this.cam && prev && r && r.kind === 'map' && prev.limit && r.limit !== prev.limit) this.cam = null;
        this.map = r;
        if (this.cam) {
            this.cam.m += meters || 0;
            const cap = this.cam.urban ? (this.cam.n <= 30 ? CAP_SLOW_M : CAP_TOWN_M) : CAP_OUT_M;
            if (this.cam.m > cap) this.cam = null;
            else if (r && r.junction && this.cam.m >= AFTER_SIGN_M) this.cam = null;
        }
    }

    onSign(s, now) {
        if (!s) return 'empty';
        if (s.end) { this.cam = null; return 'end'; }
        if (!(s.n >= 5 && s.n <= 150)) return 'not a limit';
        if (s.side != null && Math.abs(s.side) > MAX_SIDE) return 'to the side';
        if (this.map && now - this.roadAt < JUNCTION_MS && this.map.limit !== s.n) return 'at a junction';
        if (this.map && this.map.fast && s.n < 60) {
            if (!this.pending || this.pending.n !== s.n || now - this.pending.at > 30000) { this.pending = { n: s.n, at: now }; return 'waiting for a second sign'; }
        }
        this.pending = null;
        const urban = this.map ? !!this.map.urban : s.n <= 50;
        this.cam = { n: s.n, at: now, m: 0, road: this.map ? this.map.road : null, urban };
        return 'taken';
    }

    value() {
        if (this.cam) return { limit: this.cam.n, src: 'camera' };
        if (this.map && this.map.limit) return { limit: this.map.limit, src: this.map.kind };
        return { limit: undefined, src: null };
    }
}

const SCALES = [1, 1e-6, 1e-7, 180 / 2147483648, 360 / 4294967296, 1 / 3600000];
function degrees(lat, lon) {
    if (typeof lat !== 'number' || typeof lon !== 'number') return null;
    for (const s of SCALES) {
        const a = lat * s, b = lon * s;
        if (a > 43 && a < 49 && b > 19.5 && b < 30.5) return { lat: a, lon: b, scale: s };
    }
    return null;
}

module.exports = { MapLimits, Fusion, degrees, dist, lineDist, MATCH_M };
