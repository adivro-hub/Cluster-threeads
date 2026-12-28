# Turn-arrow icon proposal (28.12.2026): writes icons.json (name -> SVG, 96 x 96, white) and icons.html (a contact
# sheet) next to this file. Imported into Figma as components on the board "Iconuri viraje · propunere". Not used
# by the theme yet (it draws its arrows with ARROW_FS).
import math, json, os
OUT = os.path.dirname(os.path.abspath(__file__))
S, W = 96, 11
WHITE = '#FFFFFF'; GA = 0.3
def P(x, y): return f'{x:.1f} {y:.1f}'
def u(a): t = math.radians(a); return math.sin(t), -math.cos(t)
def head(tip, ang, L=20, half=15):
    dx, dy = u(ang); px, py = -dy, dx
    bx, by = tip[0] - dx * L, tip[1] - dy * L
    pts = [tip, (bx + px * half, by + py * half), (bx - px * half, by - py * half)]
    return f'<path d="M {" L ".join(P(*p) for p in pts)} Z" fill="{WHITE}" stroke="{WHITE}" stroke-width="5" stroke-linejoin="round"/>'
def line(d, op=1):
    return f'<path d="{d}" stroke="{WHITE}" stroke-opacity="{op}" stroke-width="{W}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
def svg(body): return f'<svg width="{S}" height="{S}" viewBox="0 0 {S} {S}" fill="none" xmlns="http://www.w3.org/2000/svg">{body}</svg>'
HL = 20   # head length
def turn(ang):
    if ang == 0:
        return svg(line(f'M {P(48, 88)} L {P(48, 8 + HL)}') + head((48, 8), 0))
    dx, dy = u(ang)
    sharp = abs(ang) > 100
    L = 40 if abs(ang) < 60 else (42 if not sharp else 54)
    jy = 54 if abs(ang) < 60 else (50 if not sharp else 26)   # sharp: the bend high, the arm going down, wide open
    jx = 48 - dx * L / 2                       # the whole shape centred left / right
    r = 14 if not sharp else 16
    tip = (jx + dx * L, jy + dy * L)
    base = (tip[0] - dx * (HL - 2), tip[1] - dy * (HL - 2))
    d = f'M {P(jx, 88)} L {P(jx, jy + r)} Q {P(jx, jy)} {P(jx + dx * r, jy + dy * r)} L {P(*base)}'
    ghost = line(f'M {P(jx, jy)} L {P(jx, 10)}', GA) if not sharp else line(f'M {P(jx, jy)} L {P(jx, 8)}', GA)
    return svg(ghost + line(d) + head(tip, ang))
def keep(side):
    s = -1 if side == 'L' else 1
    g = line(f'M {P(48, 60)} C {P(48, 44)} {P(48 - s * 20, 40)} {P(48 - s * 20, 14)}', GA)
    d = f'M {P(48, 88)} L {P(48, 60)} C {P(48, 46)} {P(48 + s * 20, 44)} {P(48 + s * 20, 8 + HL)}'
    return svg(g + line(d) + head((48 + s * 20, 8), 0))
def uturn(side):
    s = -1 if side == 'L' else 1
    x2, x1 = 48 + s * 14, 48 - s * 14
    d = f'M {P(x2, 88)} L {P(x2, 34)} A 14 14 0 0 {0 if s > 0 else 1} {P(x1, 34)} L {P(x1, 88 - HL - 2)}'
    return svg(line(d) + head((x1, 88), 180))
def roundabout(e):
    cx, cy, R = 48, 50, 15
    def on(a, r=R): dx, dy = u(a); return (cx + dx * r, cy + dy * r)
    ring = f'<circle cx="{cx}" cy="{cy}" r="{R}" stroke="{WHITE}" stroke-opacity="{GA}" stroke-width="{W}"/>'
    # right-hand traffic: anticlockwise on the map, from the entry at the bottom (180) to the exit e
    end = e if e < 180 else e - 360
    sweep = 180 - end
    s0, s1 = on(180), on(end)
    tip = on(end, R + 27); base = on(end, R + 27 - HL + 2)
    d = f'M {P(48, 90)} L {P(*s0)} A {R} {R} 0 {1 if sweep > 180 else 0} 0 {P(*s1)} L {P(*base)}'
    return svg(ring + line(d) + head(tip, end))
def destination():
    d = 'M 48 90 C 48 90 20 62 20 40 A 28 28 0 0 1 76 40 C 76 62 48 90 48 90 Z'
    return svg(f'<path d="{d}" fill="{WHITE}"/><circle cx="48" cy="40" r="10" fill="#001A37"/>')
def dot(): return svg(f'<circle cx="48" cy="48" r="13" fill="{WHITE}"/>')
icons = {
    'drept inainte': turn(0), 'usor stanga': turn(-45), 'usor dreapta': turn(45), 'stanga': turn(-90), 'dreapta': turn(90),
    'brusc stanga': turn(-135), 'brusc dreapta': turn(135), 'tine stanga': keep('L'), 'tine dreapta': keep('R'),
    'intoarcere stanga': uturn('L'), 'intoarcere dreapta': uturn('R'),
    'giratoriu iesire dreapta': roundabout(90), 'giratoriu inainte': roundabout(0), 'giratoriu iesire stanga': roundabout(-90),
    'destinatie': destination(), 'urmeaza traseul': dot(),
}
json.dump(icons, open(os.path.join(OUT, 'icons.json'), 'w'))
cell = lambda k, v: f'<div style="width:150px;text-align:center"><div style="background:#24528A;border-radius:16px;padding:20px">{v.replace(f"width=\"{S}\" height=\"{S}\"", "width=\"110\" height=\"110\"")}</div>{k}</div>'
open(os.path.join(OUT, 'icons.html'), 'w').write('<html><body style="background:#0B1E33;display:flex;flex-wrap:wrap;gap:24px;padding:24px;font:14px sans-serif;color:#ccc">' + ''.join(cell(k, v) for k, v in icons.items()) + '</body></html>')
print(len(icons))
