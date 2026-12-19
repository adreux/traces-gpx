#!/usr/bin/env python3
"""Vérifie, pour chaque parcours, s'il part d'une gare et arrive à une gare, et prépare l'index de la page d'accueil.

Lancer depuis la racine du dépôt, après avoir ajouté ou modifié un parcours :

    uv run outils/verifier_gares.py

Entrées :
  - parcours.json            les fiches (écrites à la main)
  - gpx/*.gpx                les traces
  - data/gares-idf.json      gares et stations d'Île-de-France : métro, RER, Transilien, tram
                             (données ouvertes Île-de-France Mobilités, « Gares et stations du réseau ferré d'Île-de-France »)
Sortie :
  - data/index.json          pour chaque parcours : gare la plus proche du départ et de l'arrivée, distance à vol d'oiseau,
                             statut (gare à gare, boucle depuis la gare, gare à moins de 2 km, loin d'une gare, hors Île-de-France),
                             gares croisées en route, tracé simplifié pour la carte.

Rien d'autre que la bibliothèque standard de Python.
"""

import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent

EN_GARE_M = 600         # départ ou arrivée à moins de 600 m à vol d'oiseau d'une gare (≈ 8 min à pied) : « en gare »
GARE_PROCHE_M = 2000    # jusqu'à 2 km : gare proche, liaison à pied à prévoir
VOITURE_M = 5000        # au-delà de 5 km : parcours à rejoindre en voiture
LIAISON_LONGUE_M = 3000 # trace raccordée à une gare par plus de 3 km de liaisons : « loin des transports en commun »
HORS_IDF_M = 20000      # plus de 20 km de toute gare francilienne : parcours hors Île-de-France
SUR_LE_TRACE_M = 350    # gares croisées en route (échappatoires)
BOUCLE_M = 400          # départ et arrivée à moins de 400 m l'un de l'autre : boucle ou aller-retour
TOLERANCE_APERCU_M = 25 # simplification du tracé pour la carte de l'accueil
CHATELET = (48.8585, 2.3470)


def haversine(a, b):
    R = 6371000.0
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def lire_gpx(chemin):
    arbre = ET.parse(chemin)
    pts = []
    for el in arbre.iter():
        tag = el.tag.rsplit("}", 1)[-1]
        if tag in ("trkpt", "rtept"):
            pts.append((float(el.get("lat")), float(el.get("lon"))))
    if not pts:
        raise ValueError(f"aucun point dans {chemin}")
    return pts


def simplifier(pts, tol):
    """Douglas-Peucker sur une projection locale en mètres."""
    if len(pts) < 3:
        return pts
    lat0 = math.radians(sum(p[0] for p in pts) / len(pts))
    xy = [(p[1] * 111320 * math.cos(lat0), p[0] * 110540) for p in pts]
    garde = [False] * len(pts)
    garde[0] = garde[-1] = True
    pile = [(0, len(pts) - 1)]
    while pile:
        i, j = pile.pop()
        ax, ay = xy[i]
        bx, by = xy[j]
        dx, dy = bx - ax, by - ay
        n2 = dx * dx + dy * dy
        dmax, kmax = -1.0, -1
        for k in range(i + 1, j):
            px, py = xy[k]
            if n2 == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / n2))
                d = math.hypot(px - ax - t * dx, py - ay - t * dy)
            if d > dmax:
                dmax, kmax = d, k
        if dmax > tol:
            garde[kmax] = True
            pile += [(i, kmax), (kmax, j)]
    return [p for p, g in zip(pts, garde) if g]


def plus_proche(p, gares):
    best = min(gares, key=lambda g: haversine(p, (g["lat"], g["lon"])))
    return best, haversine(p, (best["lat"], best["lon"]))


def lignes_courtes(lignes):
    # « TRAIN J » → « Transilien J », « METRO 12 » → « Métro 12 »…
    noms = {"TRAIN": "Transilien", "METRO": "Métro", "RER": "RER", "TRAM": "Tram", "VAL": "Orlyval", "FUNICULAIRE": "Funiculaire"}
    out = []
    for l in lignes:
        mode, _, num = l.partition(" ")
        out.append(f"{noms.get(mode, mode.title())} {num}".strip())
    return out


def gare_info(g, d):
    return {"gare": g["nom"], "lignes": lignes_courtes(g["lignes"]), "m": round(d), "lat": g["lat"], "lon": g["lon"]}


def statut(pire, boucle):
    """pire = distance (m) entre la gare et le bout du parcours le plus éloigné d'une gare."""
    if pire > HORS_IDF_M:
        return "hors-idf", "Hors Île-de-France"
    if pire <= EN_GARE_M:
        return ("boucle-gare", "Boucle depuis la gare") if boucle else ("gare-a-gare", "De gare à gare")
    if pire <= GARE_PROCHE_M:
        return "gare-proche", "Gare à moins de 2 km"
    if pire <= VOITURE_M:
        return "loin", "Gare à plus de 2 km"
    return "voiture", "Accès en voiture"


def main():
    gares = json.loads((RACINE / "data/gares-idf.json").read_text(encoding="utf-8"))
    parcours = json.loads((RACINE / "parcours.json").read_text(encoding="utf-8"))
    index = []
    for r in parcours:
        pts = lire_gpx(RACINE / r["gpx"])
        a, b = pts[0], pts[-1]
        ga, da = plus_proche(a, gares)
        gb, db = plus_proche(b, gares)
        dep, arr = gare_info(ga, da), gare_info(gb, db)
        typ = (r.get("type") or "").lower()
        boucle = haversine(a, b) <= BOUCLE_M or typ.startswith(("boucle", "aller-retour"))

        cumul, km = [0.0], 0.0
        for i in range(1, len(pts)):
            km += haversine(pts[i - 1], pts[i]) / 1000
            cumul.append(km)

        # gares autour du tracé (pré-filtre par emprise, puis distance au point le plus proche)
        lat_min = min(p[0] for p in pts) - 0.03
        lat_max = max(p[0] for p in pts) + 0.03
        lon_min = min(p[1] for p in pts) - 0.045
        lon_max = max(p[1] for p in pts) + 0.045
        autour = []
        for g in gares:
            if lat_min <= g["lat"] <= lat_max and lon_min <= g["lon"] <= lon_max:
                d, i = min((haversine((g["lat"], g["lon"]), p), i) for i, p in enumerate(pts))
                autour.append((d, i, g))
        autour.sort(key=lambda x: x[0])

        # Boucle : on peut la prendre en route, donc on retient la gare la plus proche de n'importe quel point.
        prise = None
        if boucle and max(da, db) > EN_GARE_M and autour and autour[0][0] < max(da, db) - 100:
            d, i, g = autour[0]
            prise = {**gare_info(g, d), "km": round(cumul[i], 1)}
        if boucle:
            pire = prise["m"] if prise else max(da, db)
        else:
            pire = max(da, db)
        code, libelle = statut(pire, boucle)
        # Trace raccordée à une gare par de longues liaisons à pied (outils/raccorder_gares.py) :
        # elle part bien d'une gare, mais le tracé lui-même est loin des transports en commun.
        li = r.get("liaison")
        if li and li["m"] > LIAISON_LONGUE_M and code != "hors-idf":
            code, libelle = "loin-tc", "Loin des transports en commun"
            pire = max(li.get("depart_m", 0), li.get("arrivee_m", 0))

        # gares croisées en route (échappatoires), hors gares de départ, d'arrivée et de prise en route
        exclues = {ga["nom"], gb["nom"]} | ({prise["gare"]} if prise else set())
        croisees, vus = [], set()
        for d, i, g in autour:
            if d <= SUR_LE_TRACE_M and g["nom"] not in exclues and g["nom"] not in vus:
                vus.add(g["nom"])
                croisees.append({**gare_info(g, d), "km": round(cumul[i], 1)})
        croisees.sort(key=lambda x: x["km"])
        if code == "hors-idf":
            dep = arr = None
            croisees = []

        apercu = simplifier(pts, TOLERANCE_APERCU_M)
        index.append({
            "id": r["id"],
            "depart": dep,
            "arrivee": arr,
            "boucle": boucle,
            "prise_en_route": prise,
            "acces_m": round(pire) if code != "hors-idf" else None,
            "statut": code,
            "statut_libelle": libelle,
            "gares_en_route": croisees,
            "distance_paris_km": round(haversine(a, CHATELET) / 1000, 1),
            "trace": [[round(p[0], 5), round(p[1], 5)] for p in apercu],
        })

    sortie = RACINE / "data/index.json"
    sortie.write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # récapitulatif lisible dans le terminal
    largeur = max(len(r["id"]) for r in index)
    for r in sorted(index, key=lambda x: (x["statut"], x["id"])):
        d, a, p = r["depart"], r["arrivee"], r["prise_en_route"]
        if not d:
            print(f"{r['statut_libelle']:<24} {r['id']:<{largeur}}")
            continue
        extra = f"   [boucle : prise en route à {p['gare']}, {p['m']} m, km {p['km']}]" if p else ""
        print(f"{r['statut_libelle']:<24} {r['id']:<{largeur}}  départ {d['gare']} ({d['m']} m)  →  arrivée {a['gare']} ({a['m']} m){extra}")
    print(f"\n{len(index)} parcours → {sortie.relative_to(RACINE)}", file=sys.stderr)


if __name__ == "__main__":
    main()
