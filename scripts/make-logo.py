"""Generate the MinTCG mint-leaf SVG: a cartoon mint leaf, finely serrated,
thinly outlined, after the owner's reference picture (an original drawing).

Built in leaf-local coordinates (base at y=+L/2, tip at y=-L/2), rotated so the
tip leans up-right, then fitted to the 64-unit box from its real bounds.
Usage:
  python3 -I scripts/make-logo.py logo     > src/img/logo.svg     (also src/img/mintcg.svg)
  python3 -I scripts/make-logo.py any      > icon-any.svg         rounded mint tile
  python3 -I scripts/make-logo.py maskable > icon-maskable.svg    full bleed, leaf in the safe zone
Render the two icon SVGs to src/img/mintcg-{192,512}.png and
src/img/mintcg-maskable-{192,512}.png at those sizes with any SVG renderer
(headless Chrome works). Keep the maskable leaf inside a circle of radius 40%
of the icon: at the current size its farthest point is 24.4 of 25.6 units.
"""
import math, sys

L, W = 46.0, 33.5            # leaf length and width
TEETH = 13                   # teeth per side
DEPTH = 1.9                  # tooth depth
TILT = 32                    # degrees clockwise from upright
STEM = 9.0                   # stem length below the base
OUT, OUT_W = '#1d2150', 1.1 # navy outline and its width
LIGHT, MID, DARK = '#9ad06c', '#5ea444', '#3f7536'
VEIN, VEIN_W = '#a9d47b', 1.0

def half_width(s):
    """s = 0 at the base, 1 at the tip: a rounded base rising to its widest at
    40%, then tapering to a point, like a mint leaf."""
    s = min(max(s, 0.0), 1.0); sp = 0.40
    if s <= sp:
        return W / 2 * math.sin(math.pi / 2 * s / sp) ** 0.72
    return W / 2 * math.cos(math.pi / 2 * (s - sp) / (1 - sp)) ** 1.25

def edge(side, s):
    return side * half_width(s), L / 2 - L * s

def outline():
    """Smooth edge with forward-leaning sawtooth teeth, base to tip and back."""
    def side_pts(side):
        pts = []
        for i in range(TEETH):
            s0 = 0.05 + 0.91 * i / TEETH
            s1 = 0.05 + 0.91 * (i + 1) / TEETH
            d = DEPTH * math.sin(math.pi * (s0 + s1) / 2) ** 0.5   # smaller near base and tip
            sm = s0 + 0.82 * (s1 - s0)                            # tooth tip leans to the leaf tip
            x, y = edge(side, sm); x2, y2 = edge(side, sm + 0.005)
            nx, ny = -(y2 - y), (x2 - x)                          # a normal to the edge
            if nx * side < 0: nx, ny = -nx, -ny                   # make it point outward
            n = math.hypot(nx, ny) or 1
            pts += [edge(side, s0), (x + nx / n * d, y + ny / n * d)]
        return pts
    right = side_pts(1)
    left = side_pts(-1)
    tip = (0.0, -L / 2 - 0.8)
    base = (0.0, L / 2 + 0.4)
    return [base] + right + [tip] + left[::-1]

def path(pts, dx=0.0, dy=0.0):
    return 'M' + ' L'.join(f'{x + dx:.2f} {y + dy:.2f}' for x, y in pts) + 'Z'

def leaf_group():
    p = outline(); full = path(p)
    veins = [f'M0 {L/2 - 0.5:.2f} C 0.9 {L/6:.2f}, 0.9 {-L/6:.2f}, 0.3 {-L/2 + 4:.2f}']
    for s, side, reach in ((0.22, 1, .70), (0.40, 1, .74), (0.58, 1, .70), (0.74, 1, .58),
                           (0.32, -1, .66), (0.52, -1, .66), (0.70, -1, .52)):
        y = L / 2 - L * s
        hw = half_width(s + 0.10) * reach * side
        veins.append(f'M{0.55 * side:.2f} {y:.2f} Q {hw * 0.5:.2f} {y - 3.2:.2f} {hw:.2f} {y - 7.4:.2f}')
    stem = f'M0 {L/2 - 1.5:.2f} C -0.3 {L/2 + 3:.2f}, -0.9 {L/2 + 6:.2f}, -1.6 {L/2 + STEM:.2f}'
    return f'''
  <defs>
    <clipPath id="mt-a"><path d="{full}"/></clipPath>
    <clipPath id="mt-b"><path d="{path(p, 2.0, 2.0)}"/></clipPath>
  </defs>
  <path d="{stem}" fill="none" stroke="{OUT}" stroke-width="{2.1 + 2 * OUT_W:.2f}" stroke-linecap="round"/>
  <path d="{stem}" fill="none" stroke="{MID}" stroke-width="2.1" stroke-linecap="round"/>
  <ellipse cx="-1.6" cy="{L/2 + STEM:.2f}" rx="1.05" ry=".7" fill="{DARK}" transform="rotate(-20 -1.6 {L/2 + STEM:.2f})"/>
  <path d="{full}" fill="{LIGHT}"/>
  <g clip-path="url(#mt-a)"><path d="{path(p, 2.0, 2.0)}" fill="{DARK}"/></g>
  <g clip-path="url(#mt-a)"><g clip-path="url(#mt-b)"><path d="{path(p, -1.2, -1.2)}" fill="{MID}"/></g></g>
  <path d="{' '.join(veins)}" fill="none" stroke="{VEIN}" stroke-width="{VEIN_W}" stroke-linecap="round"/>
  <path d="{full}" fill="none" stroke="{OUT}" stroke-width="{OUT_W}" stroke-linejoin="round"/>'''

def svg(variant):
    a = math.radians(TILT)
    pts = outline() + [(-1.6 + dx, L / 2 + STEM + dy) for dx in (-2.2, 2.2) for dy in (-2.2, 2.2)]
    rx = [x * math.cos(a) - y * math.sin(a) for x, y in pts]
    ry = [x * math.sin(a) + y * math.cos(a) for x, y in pts]
    span = max(max(rx) - min(rx), max(ry) - min(ry)) + 2 * OUT_W
    k = {'logo': 62.0, 'any': 47.0, 'maskable': 41.0}[variant] / span
    cx, cy = (max(rx) + min(rx)) / 2, (max(ry) + min(ry)) / 2
    place = f'translate({32 - cx * k:.2f} {32 - cy * k:.2f}) scale({k:.3f}) rotate({TILT})'
    bg = {'logo': '', 'any': '<rect x="3" y="3" width="58" height="58" rx="15" fill="#e3f6ea"/>',
          'maskable': '<rect width="64" height="64" fill="#e3f6ea"/>'}[variant]
    label = 'MinTCG logo' if variant == 'logo' else 'MinTCG icon'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" '
            f'role="img" aria-label="{label}">\n  {bg}\n  <g transform="{place}">{leaf_group()}\n  </g>\n</svg>\n')

if __name__ == '__main__':
    sys.stdout.write(svg(sys.argv[1]))
