#!/usr/bin/env python3
"""Écrit dans chaque GPX un résumé lisible : distance, D+ et D+ par km (balise <desc> de la trace).

    uv run outils/annoter_gpx.py

À lancer après outils/raccorder_gares.py (qui réécrit les GPX raccordés aux gares).
Les montres et applis (Garmin, Strava, Komoot…) affichent souvent cette description à l'import.
"""

import json
import re
from pathlib import Path
from xml.sax.saxutils import escape

RACINE = Path(__file__).resolve().parent.parent


def chiffres(km, dplus):
    return f"{str(km).replace('.', ',')} km · {dplus} m D+ · {round(dplus / km)} m D+/km"


def annoter(chemin, texte):
    gpx = chemin.read_text(encoding="utf-8")
    desc = f"<desc>{escape(texte)}</desc>"
    gpx = re.sub(r"(<trk>\s*<name>.*?</name>)\s*<desc>.*?</desc>", r"\1", gpx, count=1, flags=re.S)
    gpx, n = re.subn(r"(<trk>\s*<name>.*?</name>)", lambda m: m.group(1) + "\n    " + desc, gpx, count=1, flags=re.S)
    if not n:  # trace sans <name> : la description va juste après <trk>
        gpx = gpx.replace("<trk>", "<trk>\n    " + desc, 1)
    chemin.write_text(gpx, encoding="utf-8")


def main():
    parcours = json.loads((RACINE / "parcours.json").read_text(encoding="utf-8"))
    for r in parcours:
        total = chiffres(r["distance_km"], r["dplus_m"])
        seule = r.get("trace_seule")
        if seule:
            gare = r["acces"]["depart"]["gare"]
            s = chiffres(seule["distance_km"], seule["dplus_m"])
            annoter(RACINE / r["gpx"], f"{r['titre']}. Trace + accès en train depuis la gare de {gare} : {total}. Trace seule : {s}.")
            annoter(RACINE / r["gpx_sans_liaison"], f"{r['titre']}. Trace seule, sans l'accès depuis la gare : {s}. Avec l'accès en train : {total}.")
        else:
            annoter(RACINE / r["gpx"], f"{r['titre']} : {total}.")
    print(f"{len(parcours)} parcours annotés")


if __name__ == "__main__":
    main()
