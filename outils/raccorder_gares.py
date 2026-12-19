#!/usr/bin/env python3
"""Fait partir et arriver les traces à une gare RER ou Transilien, en ajoutant des liaisons à pied.

    uv run outils/raccorder_gares.py

Entrées :
  - parcours.json, gpx/*.gpx                       les fiches et les traces d'origine
  - data/liaisons.json                              les liaisons à pied gare ↔ tracé, calculées avec BRouter
                                                    (profil hiking-mountain, données OpenStreetMap), avec l'altitude
Sorties :
  - gpx/sans-liaison/<fichier>.gpx                  copie de la trace d'origine, gardée telle quelle
  - gpx/<fichier>.gpx                               la trace de gare à gare (liaison aller + tracé + liaison retour)
  - parcours.json                                   distance, D+, accès, type et notes mis à jour

Le script ne repart que des copies gardées dans gpx/sans-liaison/ : on peut le relancer sans empiler les liaisons.
Pour une boucle, la trace est remise dans l'ordre pour commencer au point le plus proche de la gare ;
la liaison est faite à l'aller et au retour. Pour un aller simple, une liaison au départ et une à l'arrivée.
"""

import json
import re
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path
from xml.sax.saxutils import escape

from verifier_gares import haversine

RACINE = Path(__file__).resolve().parent.parent
NS = {"g": "http://www.topografix.com/GPX/1/1"}


def lire(chemin):
    arbre = ET.parse(chemin)
    pts = []
    for el in arbre.iter():
        if el.tag.rsplit("}", 1)[-1] in ("trkpt", "rtept"):
            e = el.find("g:ele", NS)
            pts.append((float(el.get("lat")), float(el.get("lon")), float(e.text) if e is not None and e.text else None))
    meta = arbre.getroot().find("g:metadata", NS)
    return pts, meta


def plus_proche(pts, p):
    return min(range(len(pts)), key=lambda i: haversine(pts[i][:2], p))


def longueur(pts):
    return sum(haversine(pts[i - 1][:2], pts[i][:2]) for i in range(1, len(pts)))


def denivele(pts, seuil=3.0):
    """D+ avec hystérésis de 3 m, pour ne pas compter le bruit d'altitude."""
    plus, ref = 0.0, None
    for p in pts:
        if p[2] is None:
            continue
        if ref is None:
            ref = p[2]
        elif p[2] - ref >= seuil:
            plus += p[2] - ref
            ref = p[2]
        elif ref - p[2] >= seuil:
            ref = p[2]
    return plus


def ligne_lisible(lignes):
    out = []
    for l in lignes:
        mode, _, num = l.partition(" ")
        out.append({"TRAIN": f"Transilien {num}", "RER": f"RER {num}", "METRO": f"Métro {num}", "TRAM": f"Tram {num}"}.get(mode, l))
    return " / ".join(out)


def ecrire_gpx(chemin, meta, titre, pts):
    lignes = ['<?xml version="1.0" encoding="UTF-8"?>',
              '<gpx version="1.1" creator="adreux/traces-gpx" xmlns="http://www.topografix.com/GPX/1/1">']
    if meta is not None:
        ET.register_namespace("", NS["g"])
        txt = ET.tostring(meta, encoding="unicode")
        lignes.append("  " + re.sub(r'\s+xmlns(:\w+)?="[^"]+"', "", txt).strip())
    lignes += ["  <trk>", f"    <name>{escape(titre)}</name>", "    <trkseg>"]
    for la, lo, el in pts:
        ele = f"<ele>{el:.1f}</ele>" if el is not None else ""
        lignes.append(f'      <trkpt lat="{la:.6f}" lon="{lo:.6f}">{ele}</trkpt>')
    lignes += ["    </trkseg>", "  </trk>", "</gpx>", ""]
    chemin.write_text("\n".join(lignes), encoding="utf-8")


def fmt_km(m):
    return f"{m / 1000:.1f}".replace(".", ",") + " km" if m >= 1000 else f"{round(m / 10) * 10:.0f} m"


def main():
    parcours = json.loads((RACINE / "parcours.json").read_text(encoding="utf-8"))
    liaisons = json.loads((RACINE / "data/liaisons.json").read_text(encoding="utf-8"))
    (RACINE / "gpx/sans-liaison").mkdir(exist_ok=True)
    faits = []
    for r in parcours:
        L = liaisons.get(r["id"])
        if not L:
            continue
        nom = Path(r["gpx"]).name
        orig = RACINE / "gpx/sans-liaison" / nom
        if not orig.exists():
            shutil.copy(RACINE / r["gpx"], orig)
        pts, meta = lire(orig)
        base = L["origine"]                      # valeurs de la fiche avant raccord
        conn = lambda seg: [(c[1], c[0], c[2]) for c in seg["c"]]

        if L["mode"] == "boucle":
            if "gap" in L:                       # boucle pas tout à fait fermée : on la referme
                pts = pts + conn(L["gap"])[1:]
            g = L["gare"]
            seg = conn(L["liaison"]) if L.get("liaison") else [(g["lat"], g["lon"], pts[0][2]), ]
            i = plus_proche(pts, seg[-1][:2])
            if 0 < i < len(pts) - 1:             # on fait commencer la boucle au point de raccord
                pts = pts[i:] + pts[1:i + 1]
            aller = seg if L.get("liaison") else [seg[0]]
            neuf = aller + pts + list(reversed(aller))
            dep = arr = g
            dep_m = arr_m = longueur(aller) if len(aller) > 1 else haversine(aller[0][:2], pts[0][:2])
            liaison_m = dep_m + arr_m
        else:
            dep, arr = L["depart"], L["arrivee"]
            a = conn(L["liaison_depart"]) if L.get("liaison_depart") else [(dep["lat"], dep["lon"], pts[0][2])]
            b = conn(L["liaison_arrivee"]) if L.get("liaison_arrivee") else [(arr["lat"], arr["lon"], pts[-1][2])]
            neuf = a + pts + b
            dep_m = longueur(a) if len(a) > 1 else haversine(a[0][:2], pts[0][:2])
            arr_m = longueur(b) if len(b) > 1 else haversine(b[0][:2], pts[-1][:2])
            liaison_m = dep_m + arr_m

        ajout_m = longueur(neuf) - longueur(pts)
        ajout_dplus = max(0, denivele(neuf) - denivele(pts))
        ecrire_gpx(RACINE / r["gpx"], meta, r["titre"], neuf)

        r["distance_km"] = round(base["distance_km"] + ajout_m / 1000, 1)
        r["dplus_m"] = int(round((base["dplus_m"] + ajout_dplus) / 5) * 5)
        r["acces"] = {
            "depart": {"gare": dep["gare"], "ligne": ligne_lisible(dep["lignes"])},
            "arrivee": {"gare": arr["gare"], "ligne": ligne_lisible(arr["lignes"])},
        }
        if L["mode"] == "boucle":
            r["type"] = "Boucle depuis la gare" if base.get("type", "").lower().startswith("boucle") else (base.get("type") or "Boucle") + ", depuis la gare"
        else:
            r["type"] = "Aller simple, de gare à gare"
        r["gpx_sans_liaison"] = f"gpx/sans-liaison/{nom}"
        r["liaison"] = {"m": round(liaison_m), "depart_m": round(dep_m), "arrivee_m": round(arr_m),
                        "dplus_m": round(ajout_dplus), "source": "BRouter (OpenStreetMap)"}
        # chiffres de la trace seule, sans les liaisons (affichés avec le choix « trace seule »)
        r["trace_seule"] = {"distance_km": base["distance_km"], "dplus_m": base["dplus_m"]}
        note = (f"Trace reprise pour partir de la gare {('d’' if dep['gare'][0] in 'AEIOUÉÈ' else 'de ')}{dep['gare']} "
                + ("et y revenir" if dep["gare"] == arr["gare"] else f"et arriver à la gare {('d’' if arr['gare'][0] in 'AEIOUÉÈ' else 'de ')}{arr['gare']}")
                + f" : {fmt_km(liaison_m)} de liaison à pied au total, comptés dans la distance et le dénivelé "
                + f"(itinéraire calculé avec BRouter sur OpenStreetMap). Le tracé d'origine fait {str(base['distance_km']).replace('.', ',')} km et {base['dplus_m']} m D+ ; "
                + "il reste téléchargeable sans les liaisons.")
        r["notes"] = [n for n in r.get("notes", []) if not n.startswith("Trace reprise pour partir")]
        r["notes"].insert(0, note)
        faits.append((r["id"], base["distance_km"], r["distance_km"], base["dplus_m"], r["dplus_m"], dep["gare"], arr["gare"], liaison_m))

    (RACINE / "parcours.json").write_text(json.dumps(parcours, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for f in faits:
        print(f"{f[0][:46]:46} {f[1]:5} → {f[2]:5} km  {f[3]:5} → {f[4]:5} m D+  {f[5]} → {f[6]}  (liaisons {fmt_km(f[7])})")
    print(f"\n{len(faits)} traces raccordées aux gares")


if __name__ == "__main__":
    main()
