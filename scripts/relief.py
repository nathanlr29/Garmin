#!/usr/bin/env python3
"""Relief de la Bretagne pour le récap du mois (recap.js) : écrit relief.js à la racine.

Altitudes IGN RGE ALTI (Géoplateforme, data.geopf.fr/altimetrie, sans clé, licence ouverte Etalab 2.0) lues tous les
1 unité (≈ 0,7 km) dans le repère de icon-512.png, seulement sur la terre (contour de splash.js et îles de recap.js,
marge de 1,6 unité), puis moyenne pondérée 1-2-1 des voisins, une valeur tous les 2 unités, un octet par point (m ÷ 2).
À relancer seulement si le contour ou la grille changent : python3 scripts/relief.py (environ 25 requêtes, 1 à 2 min).
"""
import base64, json, re, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json"
X0, X1, Y0, Y1, S, K = 14, 462, 136, 404, 2, 2          # grille (coordonnées du logo), pas, mètres par unité d'octet
lon = lambda x: -1.6778 + (x - 386) / 106
lat = lambda y: 48.1173 - (y - 265.5) / 160


def polys():
    coast = re.search(r'const COAST = "([^"]+)"', (ROOT / "splash.js").read_text()).group(1)
    main = [tuple(map(float, p.split())) for p in re.findall(r"[\d.]+ [\d.]+", coast)]
    isl = re.search(r"const ISL = (\[.*?\]\]\]);", (ROOT / "recap.js").read_text(), re.S).group(1)
    isl = json.loads(re.sub(r"//[^\n]*", "", isl).replace("\n", ""))
    return [main] + isl


def inside(P, x, y):
    c = False
    for i in range(len(P)):
        (x1, y1), (x2, y2) = P[i], P[(i + 1) % len(P)]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def dseg(px, py, a, b):
    (ax, ay), (bx, by) = a, b
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    return ((ax + t * dx - px) ** 2 + (ay + t * dy - py) ** 2) ** .5


def near(P_all, x, y, m=1.6):
    for P in P_all:
        xs, ys = [p[0] for p in P], [p[1] for p in P]
        if x < min(xs) - m or x > max(xs) + m or y < min(ys) - m or y > max(ys) + m:
            continue
        if inside(P, x, y) or any(dseg(x, y, P[i], P[(i + 1) % len(P)]) < m for i in range(len(P))):
            return True
    return False


def main():
    P = polys()
    want = [(x, y) for y in range(Y0, Y1 + 1) for x in range(X0, X1 + 1) if near(P, x, y)]
    H = {}
    for s in range(0, len(want), 2500):
        part = want[s:s + 2500]
        body = json.dumps({"lon": "|".join(f"{lon(x):.5f}" for x, _ in part), "lat": "|".join(f"{lat(y):.5f}" for _, y in part),
                           "resource": "ign_rge_alti_wld", "zonly": "true"}).encode()
        for k in range(4):
            try:
                req = urllib.request.Request(API, data=body, headers={"Content-Type": "application/json"})
                e = json.load(urllib.request.urlopen(req, timeout=120))["elevations"]
                break
            except Exception as ex:   # IGN parfois saturé : on réessaie
                print("nouvel essai :", ex, file=sys.stderr); time.sleep(5)
        assert len(e) == len(part)
        for (x, y), v in zip(part, e):
            H[(x, y)] = max(0.0, v) if v > -500 else 0.0   # mer : -99999
        print(f"{s + len(part)} / {len(want)}", file=sys.stderr)
    cols, rows, out = (X1 - X0) // S + 1, (Y1 - Y0) // S + 1, bytearray()
    for j in range(rows):
        for i in range(cols):
            x, y, t, w = X0 + i * S, Y0 + j * S, 0.0, 0
            for dx, wx in ((-1, 1), (0, 2), (1, 1)):
                for dy, wy in ((-1, 1), (0, 2), (1, 1)):
                    t += H.get((x + dx, y + dy), 0.0) * wx * wy; w += wx * wy
            out.append(min(255, round(t / w / K)))
    hdr = ('"use strict";\n'
           "// Relief de la Bretagne pour le récap du mois (recap.js, chargé à l'ouverture seulement).\n"
           f"// Source : IGN, RGE ALTI (Géoplateforme, data.geopf.fr/altimetrie), licence ouverte Etalab 2.0 ; généré le {time.strftime('%d/%m/%Y')} par scripts/relief.py.\n"
           "// Grille dans le repère de icon-512.png (x = 386 + (lon + 1,6778) × 106, y = 265,5 − (lat − 48,1173) × 160, 1 unité ≈ 0,7 km) :\n"
           "// x0, y0 = premier point, s = pas (unités), w × h points ; b = base64 d'un octet par point (altitude en mètres ÷ k, mer = 0),\n"
           "// moyenne pondérée 1-2-1 des points voisins tous les 1 unité (lissage).\n")
    data = {"x0": X0, "y0": Y0, "s": S, "w": cols, "h": rows, "k": K, "b": base64.b64encode(bytes(out)).decode()}
    (ROOT / "relief.js").write_text(hdr + "window.BW_RELIEF = " + json.dumps(data, separators=(",", ":")) + ";\n")
    print("relief.js écrit :", cols, "×", rows, file=sys.stderr)


if __name__ == "__main__":
    main()
