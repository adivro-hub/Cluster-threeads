'use strict';
/**
 * shaders.js - ce deseneaza tema, ca shadere GLSL ES 1.00 (layere `effect` ale lui cluster-render: zero pixeli
 * trimisi, o actualizare = un mesaj `uniform` de cativa zeci de octeti) si, pentru fiecare, geamanul lui in JS
 * cu aceeasi formula, ca preview.js sa poata face PNG-uri pe PC. Cand schimbi una, schimba-le pe amandoua.
 *
 * Shaderele sunt mici intentionat: KOMBI-ul le compileaza in bucla lui de randare (watchdog 1.2 s) si un
 * strat prea greu il face sa reporneasca (README cluster-render, "Shader pacing", "Loss guard"). 4 shadere noi
 * << `shader_burst` (16).
 *
 * Node 8.
 */

/* ---------- utilitare comune (GLSL) ---------- */
const COMMON = `#version 100
precision mediump float;
varying vec2 v_uv;
`;

/* ---------- fundalul: negru, cu fereastra hartii si banda BMW transparente ----------
 * u_size  : marimea panelului (1920, 720)
 * u_rect  : fereastra hartii x, y, w, h (px)
 * u_shape : raza colturilor, latimea vignetei, y-ul benzii BMW, deschis (1 = harta se vede, 0 = fereastra plina)
 * u_hole  : fereastra BMW (computerul de bord) x, y, w, h; w = 0: fara. Golul il face `cutout`; aici doar rama ei.
 * u_holer : raza colturilor ferestrei BMW
 */
const BG_FS = COMMON + `
uniform vec2 u_size;
uniform vec4 u_rect;
uniform vec4 u_shape;
uniform vec4 u_hole;
uniform float u_holer;
uniform vec4 u_slant;
uniform vec4 u_rev;
uniform vec4 u_hole2;
uniform vec4 u_opt;
float rr(vec2 p, vec4 r, float rad) {
    vec2 c = r.xy + r.zw * 0.5;
    vec2 q = abs(p - c) - (r.zw * 0.5 - vec2(rad));
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}
void main() {
    vec2 p = v_uv * u_size;
    if (p.y >= u_shape.z) { gl_FragColor = vec4(0.0); return; }
    float d = rr(p, u_rect, u_shape.x);
    float inside = clamp(0.5 - d, 0.0, 1.0);
    float noL = step(u_rect.x, 0.5) * max(step(0.5, u_slant.w), u_opt.y);
    float ex = min(mix(p.x - u_rect.x, 10000.0, noL), u_rect.x + u_rect.z - p.x);
    float ey = u_rect.y + u_rect.w - p.y;
    float hasB = 1.0 - step(u_size.y - 0.5, u_rect.y + u_rect.w);
    float vig = max(0.85 * (1.0 - smoothstep(0.0, u_shape.y, ex)), 0.7 * hasB * (1.0 - smoothstep(0.0, u_shape.y * 0.8, ey)));
    vec3 col = mix(vec3(0.0), vec3(0.043, 0.059, 0.082), inside * (1.0 - u_shape.w));
    float a = mix(1.0, mix(1.0, vig, u_shape.w), inside);
    float onB = step(2.5, min(min(p.x, p.y), min(u_size.x - p.x, u_size.y - p.y)));
    float edge = (1.0 - smoothstep(0.75, 1.75, abs(d))) * onB;
    col = mix(col, mix(vec3(0.165, 0.204, 0.267), vec3(0.0), u_opt.x), edge);
    a = max(a, edge);
    if (u_hole.z > 0.0) {
        float hd = rr(p, u_hole, u_holer);
        a *= clamp(hd + 0.5, 0.0, 1.0);
        float he = 1.0 - smoothstep(0.75, 1.75, abs(hd - 1.0));
        col = mix(col, vec3(0.165, 0.204, 0.267), he);
        a = max(a, he);
    }
    if (u_slant.w > 0.5) {
        float cs = inversesqrt(1.0 + u_slant.y * u_slant.y);
        float sd = (p.x - (u_slant.x + u_slant.y * p.y)) * cs;
        a = max(a, 0.85 * (1.0 - smoothstep(0.0, u_shape.y, -sd)));
        float right = clamp(sd + 0.5, 0.0, 1.0);
        col = mix(col, vec3(0.0), right);
        a = mix(a, 1.0, right);
        float bw = u_slant.z;
        if (bw > 0.0) {
            float q = sd + 3.0 * bw;
            float i = floor(q / bw);
            vec3 sc = i < 0.5 ? vec3(0.16, 0.62, 0.86) : i < 1.5 ? vec3(0.14, 0.22, 0.56) : vec3(0.89, 0.15, 0.11);
            float band = clamp(q + 0.5, 0.0, 1.0) * clamp(3.0 * bw - q + 0.5, 0.0, 1.0);
            col = mix(col, sc, band);
            a = max(a, band);
        }
        if (u_rev.w > 0.0) {
            float qr = sd + 3.0 * u_slant.z;
            float on = clamp(-qr - 4.0 + 0.5, 0.0, 1.0) * clamp(qr + 4.0 + u_rev.w + 0.5, 0.0, 1.0);
            float t = 1.0 - p.y / u_size.y;
            vec3 rc = t >= u_rev.y ? vec3(0.478, 0.122, 0.141) : vec3(0.22, 0.26, 0.32);
            if (t <= u_rev.x && u_rev.z > 0.5) rc = u_rev.x >= u_rev.y ? vec3(0.86, 0.20, 0.17) : vec3(1.0);
            col = mix(col, rc, on);
            a = max(a, on);
        }
    }
    // u_hole2 (B8, zona free): gaura transparenta peste tot, si peste marginea inclinata (banda BMW se vede)
    if (u_hole2.z > 0.0) a *= clamp(rr(p, u_hole2, 8.0) + 0.5, 0.0, 1.0);
    gl_FragColor = vec4(col, a);
}`;

/* u_slant (B5): marginea inclinata a hartii: x = x-ul liniei la y 0, y = dx/dy (tan unghiului fata de verticala, cu
 * semn), z = latimea unei dungi M (px, perpendicular; 0 = fara dungi), w = 1 pornit. In dreapta liniei: negru opac;
 * dungile (si linia turatiei, u_rev) stau in stanga ei, pe harta.
 * u_rev (B5): turatia ca linie de-a lungul marginii, pe partea hartii, plina de jos in sus: x = cat e plina (0..1),
 * y = de unde e zona rosie, z = 1 valoare cunoscuta, w = grosimea liniei (px; 0 = fara).
 * Cu u_slant pornit, marginea din stanga a panelului nu mai are vigneta; harta pana jos (u_rect pana la 720) nici jos.
 * Linia subtire de contur nu se deseneaza pe marginile panelului.
 * u_opt (B7): x = 1 conturul hartii negru (nu gri), y = 1 fara vigneta pe marginea din stanga a panelului (harta de la x 0). */

/* ---------- dialul mic (varianta A) ----------
 * u_px    : jumatate din latura cutiei, in px (120)
 * u_val   : x = cat e plin (0..1), y = de unde incepe zona rosie (0..1; > 1: fara), z = 1 daca valoarea e cunoscuta,
 *           w = pana unde e zona rosie de jos (0: fara)
 * u_color : culoarea arcului
 */
const RING_FS = COMMON + `
uniform float u_px;
uniform vec4 u_val;
uniform vec4 u_color;
void main() {
    vec2 p = (v_uv * 2.0 - 1.0) * u_px;
    float r = length(p);
    float ang = degrees(atan(p.x, -p.y));
    float f = (ang + 135.0) / 270.0;
    float sweep = step(0.0, f) * step(f, 1.0);
    vec4 c = vec4(0.043, 0.059, 0.082, 1.0 - smoothstep(113.0, 114.5, r));
    float band = (1.0 - smoothstep(5.0, 6.5, abs(r - 100.0))) * sweep;
    vec3 arc = vec3(0.133, 0.169, 0.220);
    if (f >= u_val.y || f < u_val.w) arc = vec3(0.478, 0.122, 0.141);
    if (f <= u_val.x && u_val.z > 0.5) arc = u_color.rgb;
    c.rgb = mix(c.rgb, arc, band);
    float tk = abs(fract(f * 10.0 + 0.5) - 0.5) / 10.0 * 270.0;
    float tick = (1.0 - smoothstep(0.6, 1.4, tk * r * 0.01745)) * step(70.0, r) * step(r, 80.0) * sweep;
    c.rgb = mix(c.rgb, vec3(0.357, 0.400, 0.471), tick);
    float ea = radians(u_val.x * 270.0 - 135.0);
    vec2 e = vec2(sin(ea), -cos(ea)) * 100.0;
    float dot_ = (1.0 - smoothstep(8.0, 9.5, length(p - e))) * u_val.z;
    c.rgb = mix(c.rgb, vec3(1.0), dot_);
    gl_FragColor = c;
}`;

/* ---------- eticheta cu bara (variantele B) ----------
 * u_size  : marimea cutiei (px)
 * u_bar   : bara x, y, w, h in cutie (px); w = 0: fara bara
 * (in rezerva - sub u_val.w - sau peste zona rosie - de la u_val.y - bara plina e rosie)
 * u_bg    : 1 = fundalul rotunjit al etichetei, 0 = doar bara (de ex. turatia din eticheta vitezei, B3)
 * u_val, u_color: ca la dial
 */
const CHIP_FS = COMMON + `
uniform vec2 u_size;
uniform vec4 u_bar;
uniform float u_bg;
uniform vec4 u_val;
uniform vec4 u_color;
float rr(vec2 p, vec2 c, vec2 h, float rad) {
    vec2 q = abs(p - c) - (h - vec2(rad));
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}
void main() {
    vec2 p = v_uv * u_size;
    float d = rr(p, u_size * 0.5, u_size * 0.5 - vec2(1.0), 22.0);
    vec4 c = vec4(0.024, 0.035, 0.051, 0.78 * clamp(0.5 - d, 0.0, 1.0) * u_bg);
    float edge = (1.0 - smoothstep(0.5, 1.5, abs(d))) * u_bg;
    c = mix(c, vec4(0.165, 0.204, 0.267, 1.0), edge);
    if (u_bar.z > 0.0) {
        float bd = rr(p, u_bar.xy + u_bar.zw * 0.5, u_bar.zw * 0.5, u_bar.w * 0.5);
        float f = (p.x - u_bar.x) / u_bar.z;
        vec3 bar = vec3(0.133, 0.169, 0.220);
        if (f >= u_val.y || f < u_val.w) bar = vec3(0.478, 0.122, 0.141);
        if (f <= u_val.x && u_val.z > 0.5) bar = (u_val.x < u_val.w || u_val.x >= u_val.y) ? vec3(0.86, 0.20, 0.17) : u_color.rgb;
        float inBar = clamp(0.5 - bd, 0.0, 1.0);
        c = mix(c, vec4(bar, 1.0), inBar);
    }
    gl_FragColor = c;
}`;

/* ---------- umbra discreta (B4): o elipsa inchisa, moale, sub textele de peste harta ----------
 * u_size  : marimea layer-ului (px)
 * u_alpha : opacitatea in centru
 */
const SHADE_FS = COMMON + `
uniform vec2 u_size;
uniform float u_alpha;
void main() {
    vec2 q = (v_uv - vec2(0.5)) * 2.0;
    float a = u_alpha * (1.0 - smoothstep(0.0, 1.0, length(q)));
    gl_FragColor = vec4(0.02, 0.03, 0.05, a);
}`;

/* ---------- cifrele: un atlas r8 cu CHARS in celule egale, codurile in u_text ----------
 * u_size  : marimea layer-ului (px); textul are inaltimea layer-ului
 * u_text  : pana la 4 coduri (index in CHARS; 99 = gol)
 * u_fmt   : x = cate caractere, y = alinierea (0 stanga, 0.5 centru, 1 dreapta), z = latime celula / inaltime
 * u_color : culoarea textului
 */
/* ---------- linia temperaturii uleiului (B6): bara rotunjita, plina din stanga ----------
 * u_size  : marimea layer-ului (px) = bara
 * u_val   : x = cat e plina (0..1), y = 1 valoare cunoscuta
 * u_color : culoarea partii pline (albastru rece, alb normal, rosu prea cald); restul gri inchis
 */
const BAR_FS = COMMON + `
uniform vec2 u_size;
uniform vec4 u_val;
uniform vec4 u_color;
void main() {
    vec2 p = v_uv * u_size;
    float r = u_size.y * 0.5;
    vec2 q = abs(p - u_size * 0.5) - (u_size * 0.5 - vec2(r));
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    float fx = u_val.x * u_size.x;
    // u_val.z = 1: plina de la dreapta spre stanga (turatia din B8)
    vec2 pf = vec2(mix(p.x, u_size.x - p.x, step(0.5, u_val.z)), p.y);
    vec2 qf = abs(pf - vec2(fx * 0.5, r)) - (vec2(fx * 0.5, r) - vec2(r));
    float df = length(max(qf, 0.0)) + min(max(qf.x, qf.y), 0.0) - r;
    float on = clamp(0.5 - df, 0.0, 1.0) * step(0.5, u_val.y) * step(u_size.y, fx);
    vec3 c = mix(vec3(0.22, 0.26, 0.32), u_color.rgb, on);
    gl_FragColor = vec4(c, clamp(0.5 - d, 0.0, 1.0));
}`;

const CHARS = '0123456789.-%';
const DIGITS_FS = COMMON + `
uniform sampler2D u_font;
uniform vec2 u_size;
uniform vec4 u_text;
uniform vec3 u_fmt;
uniform vec4 u_color;
void main() {
    float cw = u_size.y * u_fmt.z;
    float x0 = (u_size.x - cw * u_fmt.x) * u_fmt.y;
    float x = (v_uv.x * u_size.x - x0) / cw;
    float cell = floor(x);
    float code = cell < 0.5 ? u_text.x : cell < 1.5 ? u_text.y : cell < 2.5 ? u_text.z : u_text.w;
    float ok = step(0.0, x) * step(x, u_fmt.x) * step(code, 98.0);
    float ink = texture2D(u_font, vec2((code + fract(x)) / ${CHARS.length}.0, v_uv.y)).r * ok;
    gl_FragColor = vec4(u_color.rgb, u_color.a * ink);
}`;

/* ---------- sageata de viraj (cardul viraj + ETA) ----------
 * Desenata in coordonate de 90x90 (scalata la cutie). Fara bucle, doar distante la segmente.
 * u_size  : marimea cutiei (px)
 * u_arrow : x = modul (0 nimic, 1 sageata, 2 sens giratoriu, 3 intoarcere, 4 destinatie, 5 punct "urmeaza ruta"),
 *           y = unghiul (grade, sensul acelor de ceas de la "inainte"; la giratoriu > 360: iesire necunoscuta),
 *           z = partea (-1 stanga, +1 dreapta: intoarcerea; la giratoriu sensul de circulatie), w = nefolosit
 * u_color : culoarea
 */
const ARROW_FS = COMMON + `
uniform vec2 u_size;
uniform vec4 u_arrow;
uniform vec4 u_color;
float seg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}
float head(vec2 p, vec2 at, vec2 dir, float len) {
    vec2 q = p - at;
    float u = dot(q, dir), v = abs(dot(q, vec2(-dir.y, dir.x)));
    return max(-(u + 2.0), v - (len - u) * 0.8) * 0.78;
}
void main() {
    vec2 p = v_uv * u_size * (90.0 / u_size.y);
    float m = u_arrow.x, d = 1000.0, faint = 1000.0;
    float a = radians(u_arrow.y);
    vec2 dir = vec2(sin(a), -cos(a));
    if (m > 0.5 && m < 1.5) {
        vec2 c = vec2(45.0, 50.0), e = c + dir * 22.0;
        d = min(seg(p, vec2(45.0, 84.0), c), seg(p, c, e)) - 5.0;
        d = min(d, head(p, e, dir, 16.0));
    } else if (m < 2.5 && m > 1.5) {
        vec2 c = vec2(45.0, 42.0);
        faint = abs(length(p - c) - 15.0) - 3.0;
        d = seg(p, vec2(45.0, 84.0), vec2(45.0, 57.0)) - 5.0;
        if (u_arrow.y < 360.0) {
            vec2 e = c + dir * 26.0;
            d = min(d, seg(p, c + dir * 15.0, e) - 5.0);
            d = min(d, head(p, e, dir, 13.0));
        }
    } else if (m < 3.5 && m > 2.5) {
        float s = u_arrow.z;
        vec2 c = vec2(45.0, 40.0);
        float arc = p.y < c.y ? abs(length(p - c) - 13.0) : 1000.0;
        d = min(min(seg(p, vec2(45.0 - 13.0 * s, 84.0), vec2(45.0 - 13.0 * s, 40.0)), arc),
                seg(p, vec2(45.0 + 13.0 * s, 40.0), vec2(45.0 + 13.0 * s, 52.0))) - 5.0;
        d = min(d, head(p, vec2(45.0 + 13.0 * s, 52.0), vec2(0.0, 1.0), 16.0));
    } else if (m < 4.5 && m > 3.5) {
        d = min(abs(length(p - vec2(45.0, 40.0)) - 18.0) - 4.0, length(p - vec2(45.0, 40.0)) - 7.0);
        d = min(d, seg(p, vec2(45.0, 58.0), vec2(45.0, 80.0)) - 4.0);
    } else if (m > 4.5) {
        d = length(p - vec2(45.0, 45.0)) - 9.0;
    }
    float k = 90.0 / u_size.y;
    float ink = clamp(0.5 - d / k, 0.0, 1.0);
    float fa = clamp(0.5 - faint / k, 0.0, 1.0) * 0.45;
    gl_FragColor = vec4(u_color.rgb, u_color.a * max(ink, fa));
}`;

/* ---------- benzile (randul de sub cardul de viraj) ----------
 * Pana la 8 benzi in celule egale; in fiecare sageata benzii (alba = de urmat, gri = alta), intre ele linii pline
 * sau intrerupte, doua puncte pe o parte unde mai sunt benzi nearatate.
 * u_size  : marimea layer-ului (px)
 * u_l0/1  : codurile benzilor 0-3 / 4-7 (turn.js lanesOf: directia 0-8, +10 = de urmat, 9 = fara sageata)
 * u_meta  : x = cate benzi, y = masca liniilor pline (bitul i = linia din stanga benzii i), z / w = mai sunt benzi
 *           in stanga / dreapta
 * u_cell  : x = latimea unei benzi (px), y = alinierea (0 stanga, 0.5 centru)
 */
const LANES_FS = COMMON + `
uniform vec2 u_size;
uniform vec4 u_l0;
uniform vec4 u_l1;
uniform vec4 u_meta;
uniform vec2 u_cell;
float seg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}
void main() {
    vec2 p = v_uv * u_size;
    float H = u_size.y, cw = u_cell.x, n = u_meta.x;
    float x0 = (u_size.x - cw * n) * u_cell.y;
    float fx = (p.x - x0) / cw, c = floor(fx);
    float code = c < 0.5 ? u_l0.x : c < 1.5 ? u_l0.y : c < 2.5 ? u_l0.z : c < 3.5 ? u_l0.w :
        c < 4.5 ? u_l1.x : c < 5.5 ? u_l1.y : c < 6.5 ? u_l1.z : u_l1.w;
    float bright = step(9.5, code), k = code - 10.0 * bright;
    float a = k < 0.5 ? 0.0 : k < 1.5 ? -45.0 : k < 2.5 ? -90.0 : k < 3.5 ? -135.0 : k < 4.5 ? -170.0 :
        k < 5.5 ? 45.0 : k < 6.5 ? 90.0 : k < 7.5 ? 135.0 : 170.0;
    float ar = radians(a);
    vec2 dir = vec2(sin(ar), -cos(ar));
    vec2 o = vec2(x0 + (c + 0.5) * cw, 0.0);
    vec2 j = o + vec2(0.0, 0.52 * H), e = j + dir * 0.18 * H;
    float d = min(seg(p, o + vec2(0.0, 0.84 * H), j), seg(p, j, e)) - 0.045 * H;
    vec2 q = p - e;
    float u = dot(q, dir), v = abs(dot(q, vec2(-dir.y, dir.x)));
    d = min(d, max(-(u + 1.0), v - (0.16 * H - u) * 0.8) * 0.78);
    float on = step(0.0, fx) * step(fx, n) * step(k, 8.5);
    float ink = clamp(0.5 - d, 0.0, 1.0) * on;
    float b = floor(fx + 0.5);
    float solid = mod(floor(u_meta.y / pow(2.0, b)), 2.0);
    float dash = max(solid, step(fract(p.y / (H / 3.0)), 0.55));
    float sep = (1.0 - smoothstep(0.5, 1.5, abs(p.x - x0 - b * cw))) * step(0.0, b) * step(b, n) * dash *
        step(0.12 * H, p.y) * step(p.y, 0.9 * H);
    float dots = 0.0;
    if (u_meta.z > 0.5) dots = max(dots, 1.0 - smoothstep(1.3, 2.3, min(length(p - vec2(x0 - 6.0, 0.5 * H - 5.0)), length(p - vec2(x0 - 6.0, 0.5 * H + 5.0)))));
    if (u_meta.w > 0.5) dots = max(dots, 1.0 - smoothstep(1.3, 2.3, min(length(p - vec2(x0 + n * cw + 6.0, 0.5 * H - 5.0)), length(p - vec2(x0 + n * cw + 6.0, 0.5 * H + 5.0)))));
    vec3 dim = vec3(0.54, 0.59, 0.66);
    vec3 col = mix(dim, vec3(1.0), bright * step(0.01, ink));
    float al = max(ink * mix(0.55, 1.0, bright), max(sep, dots) * 0.5);
    gl_FragColor = vec4(col, al);
}`;

/* ---------- geamanii JS (aceleasi formule) ---------- */
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const step = (e, x) => (x < e ? 0 : 1);
function smooth(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
function rr(px, py, cx, cy, hw, hh, rad) {
    const qx = Math.abs(px - cx) - (hw - rad), qy = Math.abs(py - cy) - (hh - rad);
    return Math.sqrt(Math.max(qx, 0) * Math.max(qx, 0) + Math.max(qy, 0) * Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
}
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function bg(u) {
    const R = u.u_rect, S = u.u_shape, H = u.u_hole || [0, 0, 0, 0], HR = u.u_holer ? u.u_holer[0] : 0, K = u.u_slant || [0, 0, 0, 0], RV = u.u_rev || [0, 0, 0, 0], H2 = u.u_hole2 || [0, 0, 0, 0], OP = u.u_opt || [0, 0, 0, 0];
    const M3 = [[0.16, 0.62, 0.86], [0.14, 0.22, 0.56], [0.89, 0.15, 0.11]];
    return (px, py) => {
        if (py >= S[2]) return [0, 0, 0, 0];
        const d = rr(px, py, R[0] + R[2] / 2, R[1] + R[3] / 2, R[2] / 2, R[3] / 2, S[0]);
        const inside = clamp(0.5 - d, 0, 1);
        const noL = R[0] <= 0.5 && (K[3] > 0.5 || OP[1] > 0.5);
        const ex = Math.min(noL ? 10000 : px - R[0], R[0] + R[2] - px), ey = R[1] + R[3] - py;
        const Z = u.u_size || [1920, 720], hasB = R[1] + R[3] >= Z[1] - 0.5 ? 0 : 1;
        const vig = Math.max(0.85 * (1 - smooth(0, S[1], ex)), 0.7 * hasB * (1 - smooth(0, S[1] * 0.8, ey)));
        let col = mix3([0, 0, 0], [0.043, 0.059, 0.082], inside * (1 - S[3]));
        let a = mix(1, mix(1, vig, S[3]), inside);
        const onB = Math.min(px, py, Z[0] - px, Z[1] - py) < 2.5 ? 0 : 1;
        const edge = (1 - smooth(0.75, 1.75, Math.abs(d))) * onB;
        col = mix3(col, mix3([0.165, 0.204, 0.267], [0, 0, 0], OP[0]), edge);
        a = Math.max(a, edge);
        if (H[2] > 0) {
            const hd = rr(px, py, H[0] + H[2] / 2, H[1] + H[3] / 2, H[2] / 2, H[3] / 2, HR);
            a *= clamp(hd + 0.5, 0, 1);
            const he = 1 - smooth(0.75, 1.75, Math.abs(hd - 1));
            col = mix3(col, [0.165, 0.204, 0.267], he);
            a = Math.max(a, he);
        }
        if (K[3] > 0.5) {
            const sd = (px - (K[0] + K[1] * py)) / Math.sqrt(1 + K[1] * K[1]);
            a = Math.max(a, 0.85 * (1 - smooth(0, S[1], -sd)));
            const right = clamp(sd + 0.5, 0, 1);
            col = mix3(col, [0, 0, 0], right);
            a = mix(a, 1, right);
            if (K[2] > 0) {
                const q = sd + 3 * K[2], i = Math.floor(q / K[2]), sc = M3[i < 0.5 ? 0 : i < 1.5 ? 1 : 2];
                const band = clamp(q + 0.5, 0, 1) * clamp(3 * K[2] - q + 0.5, 0, 1);
                col = mix3(col, sc, band);
                a = Math.max(a, band);
            }
            if (RV[3] > 0) {
                const qr = sd + 3 * K[2], on = clamp(-qr - 4 + 0.5, 0, 1) * clamp(qr + 4 + RV[3] + 0.5, 0, 1);
                const t = 1 - py / (u.u_size ? u.u_size[1] : 720);
                let rc = t >= RV[1] ? [0.478, 0.122, 0.141] : [0.22, 0.26, 0.32];
                if (t <= RV[0] && RV[2] > 0.5) rc = RV[0] >= RV[1] ? [0.86, 0.20, 0.17] : [1, 1, 1];
                col = mix3(col, rc, on);
                a = Math.max(a, on);
            }
        }
        if (H2[2] > 0) a *= clamp(rr(px, py, H2[0] + H2[2] / 2, H2[1] + H2[3] / 2, H2[2] / 2, H2[3] / 2, 8) + 0.5, 0, 1);
        return [col[0], col[1], col[2], a];
    };
}

function ring(u) {
    const P = u.u_px, V = u.u_val, C = u.u_color;
    const ea = (V[0] * 270 - 135) * Math.PI / 180, ex = Math.sin(ea) * 100, ey = -Math.cos(ea) * 100;
    return (px, py, w, h) => {
        const x = (px / w * 2 - 1) * P, y = (py / h * 2 - 1) * P, r = Math.sqrt(x * x + y * y);
        const f = (Math.atan2(x, -y) * 180 / Math.PI + 135) / 270;
        const sweep = step(0, f) * step(f, 1);
        let c = [0.043, 0.059, 0.082], a = 1 - smooth(113, 114.5, r);
        const band = (1 - smooth(5, 6.5, Math.abs(r - 100))) * sweep;
        let arc = [0.133, 0.169, 0.220];
        if (f >= V[1] || f < (V[3] || 0)) arc = [0.478, 0.122, 0.141];
        if (f <= V[0] && V[2] > 0.5) arc = C;
        c = mix3(c, arc, band);
        const fr = f * 10 + 0.5, tk = Math.abs(fr - Math.floor(fr) - 0.5) / 10 * 270;
        const tick = (1 - smooth(0.6, 1.4, tk * r * 0.01745)) * step(70, r) * step(r, 80) * sweep;
        c = mix3(c, [0.357, 0.400, 0.471], tick);
        const dot = (1 - smooth(8, 9.5, Math.sqrt((x - ex) * (x - ex) + (y - ey) * (y - ey)))) * V[2];
        c = mix3(c, [1, 1, 1], dot);
        return [c[0], c[1], c[2], a];
    };
}

function chip(u) {
    const S = u.u_size, V = u.u_val, C = u.u_color, B = u.u_bar || [0, 0, 0, 0], BG = u.u_bg ? u.u_bg[0] : 1;
    return (px, py) => {
        const d = rr(px, py, S[0] / 2, S[1] / 2, S[0] / 2 - 1, S[1] / 2 - 1, 22);
        let c = [0.024, 0.035, 0.051], a = 0.78 * clamp(0.5 - d, 0, 1) * BG;
        const edge = (1 - smooth(0.5, 1.5, Math.abs(d))) * BG;
        c = mix3(c, [0.165, 0.204, 0.267], edge); a = mix(a, 1, edge);
        if (B[2] > 0) {
            const bd = rr(px, py, B[0] + B[2] / 2, B[1] + B[3] / 2, B[2] / 2, B[3] / 2, B[3] / 2);
            const f = (px - B[0]) / B[2];
            let bar = [0.133, 0.169, 0.220];
            if (f >= V[1] || f < (V[3] || 0)) bar = [0.478, 0.122, 0.141];
            if (f <= V[0] && V[2] > 0.5) bar = (V[0] < (V[3] || 0) || V[0] >= V[1]) ? [0.86, 0.20, 0.17] : C;
            const inBar = clamp(0.5 - bd, 0, 1);
            c = mix3(c, bar, inBar); a = mix(a, 1, inBar);
        }
        return [c[0], c[1], c[2], a];
    };
}

function bar(u) {
    const S = u.u_size, V = u.u_val || [0, 0, 0, 0], C = u.u_color || [1, 1, 1, 1], r = S[1] / 2, fx = V[0] * S[0];
    return (px, py) => {
        const d = rr(px, py, S[0] / 2, S[1] / 2, S[0] / 2, S[1] / 2, r);
        const qx = V[2] > 0.5 ? S[0] - px : px;
        const df = fx > 0 ? rr(qx, py, fx / 2, r, fx / 2, r, r) : 1;
        const on = clamp(0.5 - df, 0, 1) * (V[1] > 0.5 ? 1 : 0) * (fx >= S[1] ? 1 : 0);
        const c = mix3([0.22, 0.26, 0.32], C, on);
        return [c[0], c[1], c[2], clamp(0.5 - d, 0, 1)];
    };
}

function shade(u) {
    const S = u.u_size, A = u.u_alpha ? u.u_alpha[0] : 0;
    return (px, py) => {
        const qx = (px / S[0] - 0.5) * 2, qy = (py / S[1] - 0.5) * 2;
        return [0.02, 0.03, 0.05, A * (1 - smooth(0, 1, Math.sqrt(qx * qx + qy * qy)))];
    };
}

/** atlas: { w, h, d (Uint8Array r8) } cu CHARS.length celule pe orizontala. */
function digits(u, atlas) {
    const S = u.u_size, T = u.u_text, F = u.u_fmt, C = u.u_color, n = CHARS.length;
    return (px, py) => {
        const cw = S[1] * F[2], x0 = (S[0] - cw * F[0]) * F[1], x = (px - x0) / cw, cell = Math.floor(x);
        const code = cell < 0.5 ? T[0] : cell < 1.5 ? T[1] : cell < 2.5 ? T[2] : T[3];
        const ok = step(0, x) * step(x, F[0]) * step(code, 98);
        if (!ok) return [C[0], C[1], C[2], 0];
        const ax = Math.min(atlas.w - 1, Math.floor((code + (x - cell)) / n * atlas.w));
        const ay = Math.min(atlas.h - 1, Math.floor(py / S[1] * atlas.h));
        return [C[0], C[1], C[2], C[3] * atlas.d[ay * atlas.w + ax] / 255];
    };
}

function arrow(u) {
    const Z = u.u_size, A = u.u_arrow, C = u.u_color;
    const len = (x, y) => Math.sqrt(x * x + y * y);
    const seg = (px, py, ax, ay, bx, by) => {
        const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
        const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
        return len(pax - bax * h, pay - bay * h);
    };
    const head = (px, py, ax, ay, dx, dy, l) => {
        const qx = px - ax, qy = py - ay, uu = qx * dx + qy * dy, vv = Math.abs(qx * -dy + qy * dx);
        return Math.max(-(uu + 2), vv - (l - uu) * 0.8) * 0.78;
    };
    const m = A[0], a = A[1] * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), s = A[2], k = 90 / Z[1];
    return (X, Y) => {
        const px = X * k, py = Y * k;
        let d = 1000.0, faint = 1000.0;
        if (m > 0.5 && m < 1.5) {
            const ex = 45 + dx * 22, ey = 50 + dy * 22;
            d = Math.min(seg(px, py, 45, 84, 45, 50), seg(px, py, 45, 50, ex, ey)) - 5;
            d = Math.min(d, head(px, py, ex, ey, dx, dy, 16));
        } else if (m < 2.5 && m > 1.5) {
            faint = Math.abs(len(px - 45, py - 42) - 15) - 3;
            d = seg(px, py, 45, 84, 45, 57) - 5;
            if (A[1] < 360) {
                const ex = 45 + dx * 26, ey = 42 + dy * 26;
                d = Math.min(d, seg(px, py, 45 + dx * 15, 42 + dy * 15, ex, ey) - 5);
                d = Math.min(d, head(px, py, ex, ey, dx, dy, 13));
            }
        } else if (m < 3.5 && m > 2.5) {
            const arc = py < 40 ? Math.abs(len(px - 45, py - 40) - 13) : 1000.0;
            d = Math.min(Math.min(seg(px, py, 45 - 13 * s, 84, 45 - 13 * s, 40), arc), seg(px, py, 45 + 13 * s, 40, 45 + 13 * s, 52)) - 5;
            d = Math.min(d, head(px, py, 45 + 13 * s, 52, 0, 1, 16));
        } else if (m < 4.5 && m > 3.5) {
            d = Math.min(Math.abs(len(px - 45, py - 40) - 18) - 4, len(px - 45, py - 40) - 7);
            d = Math.min(d, seg(px, py, 45, 58, 45, 80) - 4);
        } else if (m > 4.5) {
            d = len(px - 45, py - 45) - 9;
        }
        const ink = clamp(0.5 - d / k, 0, 1), fa = clamp(0.5 - faint / k, 0, 1) * 0.45;
        return [C[0], C[1], C[2], C[3] * Math.max(ink, fa)];
    };
}

function lanes(u) {
    const Z = u.u_size, L0 = u.u_l0, L1 = u.u_l1, M = u.u_meta, CE = u.u_cell;
    const H = Z[1], cw = CE[0], n = M[0], x0 = (Z[0] - cw * n) * CE[1];
    const codes = L0.concat(L1), ANG = [0, -45, -90, -135, -170, 45, 90, 135, 170];
    const len = (x, y) => Math.sqrt(x * x + y * y);
    const seg = (px, py, ax, ay, bx, by) => {
        const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
        const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
        return len(pax - bax * h, pay - bay * h);
    };
    return (px, py) => {
        const fx = (px - x0) / cw, c = Math.floor(fx);
        const code = codes[clamp(c, 0, 7)], bright = step(9.5, code), k = code - 10 * bright;
        const a = ANG[clamp(Math.round(k), 0, 8)] * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
        const ox = x0 + (c + 0.5) * cw, jy = 0.52 * H, ex = ox + dx * 0.18 * H, ey = jy + dy * 0.18 * H;
        let d = Math.min(seg(px, py, ox, 0.84 * H, ox, jy), seg(px, py, ox, jy, ex, ey)) - 0.045 * H;
        const qx = px - ex, qy = py - ey, uu = qx * dx + qy * dy, vv = Math.abs(qx * -dy + qy * dx);
        d = Math.min(d, Math.max(-(uu + 1), vv - (0.16 * H - uu) * 0.8) * 0.78);
        const on = step(0, fx) * step(fx, n) * step(k, 8.5);
        const ink = clamp(0.5 - d, 0, 1) * on;
        const b = Math.floor(fx + 0.5);
        const solid = Math.floor(M[1] / Math.pow(2, b)) % 2;
        const fr = py / (H / 3) - Math.floor(py / (H / 3));
        const dash = Math.max(solid, step(fr, 0.55));
        const sep = (1 - smooth(0.5, 1.5, Math.abs(px - x0 - b * cw))) * step(0, b) * step(b, n) * dash * step(0.12 * H, py) * step(py, 0.9 * H);
        let dots = 0;
        const dd = (cx) => Math.min(len(px - cx, py - (0.5 * H - 5)), len(px - cx, py - (0.5 * H + 5)));
        if (M[2] > 0.5) dots = Math.max(dots, 1 - smooth(1.3, 2.3, dd(x0 - 6)));
        if (M[3] > 0.5) dots = Math.max(dots, 1 - smooth(1.3, 2.3, dd(x0 + n * cw + 6)));
        const col = bright && ink > 0.01 ? [1, 1, 1] : [0.54, 0.59, 0.66];
        return [col[0], col[1], col[2], Math.max(ink * mix(0.55, 1, bright), Math.max(sep, dots) * 0.5)];
    };
}

/** Codurile pentru u_text si u_fmt.x dintr-un sir ("1.8" -> [1, 10, 8, 99], 3). */
function encode(s) {
    const out = [99, 99, 99, 99];
    const str = String(s).slice(0, 4);
    for (let i = 0; i < str.length; i++) { const k = CHARS.indexOf(str[i]); out[i] = k < 0 ? 99 : k; }
    return { text: out, len: str.length };
}

module.exports = { BG_FS, RING_FS, CHIP_FS, SHADE_FS, BAR_FS, DIGITS_FS, ARROW_FS, LANES_FS, CHARS, encode, js: { bg, ring, chip, shade, bar, digits, arrow, lanes } };
