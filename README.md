# Traces GPX · trail au départ des gares

Des parcours trail autour de Paris, accessibles en train. Ceux que j'ai courus portent le badge vert ✓ Testé ; les autres sont sur ma liste à tester.

Site : https://adreux.github.io/traces-gpx/

## Les règles

1. **Badge vert = testé** : les parcours que j'ai courus portent le badge ✓ Testé, avec la date (`"teste": true`, `"teste_le"`). Les autres sont sur ma liste à tester.
2. **Accès en train, vérifié sur la trace** : pour chaque GPX, le script `outils/verifier_gares.py` cherche la gare la plus proche du départ et de l'arrivée (métro, RER, Transilien, tram) et range le parcours :
   - **De gare à gare** : départ et arrivée à moins de 600 m d'une gare (à vol d'oiseau, ≈ 8 min à pied) ;
   - **Boucle depuis la gare** : boucle ou aller-retour qui passe à moins de 600 m d'une gare (si la trace GPX démarre ailleurs, la page indique à quel km la prendre) ;
   - **Gare à moins de 2 km**, **Gare à plus de 2 km**, **Accès en voiture** (plus de 5 km), **Hors Île-de-France**.
   Le filtre 🚉 *De gare à gare* de l'accueil regroupe les deux premières catégories.
3. **Tracés crédités** : course, parc ou fédération, celui qui a tracé le parcours est toujours cité (`origine`). Pour un tracé de course, le nom de la course et l'organisation sont obligatoires. Pour un tracé issu d'OpenStreetMap : © contributeurs OSM, licence ODbL.

## Ajouter un parcours

1. Exporter la trace (Strava : activité → ⋯ → Exporter le GPX). Retirer horaires et fréquence cardiaque si besoin.
2. La déposer dans `gpx/` sous le nom `AAAA-MM-JJ_gare-depart_gare-arrivee.gpx`.
3. Ajouter une entrée dans `parcours.json` :

```json
{
  "id": "gare-depart-gare-arrivee",
  "titre": "…",
  "resume": "…",
  "acces": {
    "depart": { "gare": "…", "ligne": "Transilien J", "paris": "depuis Paris Saint-Lazare" },
    "arrivee": { "gare": "…", "ligne": "…" }
  },
  "distance_km": 20.8,
  "dplus_m": 610,
  "teste": true,
  "teste_le": "AAAA-MM-JJ",
  "zone": "…",
  "origine": { "type": "personnel" },
  "gpx": "gpx/….gpx",
  "notes": ["…"]
}
```

Parcours inspiré d'une course :

```json
"origine": {
  "type": "course",
  "course": "Nom de la course",
  "organisation": "Nom de l'organisation",
  "lien": "https://site-de-la-course"
}
```

4. Recalculer les gares et l'aperçu de la carte :

```bash
uv run outils/verifier_gares.py
```

Le script (bibliothèque standard Python uniquement) écrit `data/index.json` et affiche dans le terminal le statut de chaque parcours. Il lit `data/gares-idf.json` : gares et stations d'Île-de-France issues des données ouvertes Île-de-France Mobilités (« Gares et stations du réseau ferré d'Île-de-France »).

Pas d'étape de build côté site : les pages lisent `parcours.json`, `data/index.json` et les GPX directement. Leaflet est inclus dans `assets/vendor/` (licence BSD-2), la police Manrope dans `assets/fonts/` (SIL OFL), les photos dans `assets/photos/` (WebP, sans données EXIF ni GPS).

## Photos

`data/photos.json` associe des photos aux parcours et aux zones :
- `parcours` : photos prises sur le parcours (les miennes, dans `assets/photos/`), affichées en galerie sur la fiche et en vignette dans la liste ;
- `zones` : une photo d'illustration par zone, pour les parcours sans photo. Elles viennent de Wikimedia Commons, sous licence libre (CC BY ou CC BY-SA) : l'auteur, la licence et le lien vers la page Commons sont affichés sur chaque fiche, avec la mention « photo d'illustration de la zone ». Elles sont servies directement par Commons. Aperçu en local : `python3 -m http.server`, puis http://localhost:8000.

## Traces de gare à gare

Les traces d'Île-de-France que je n'ai pas encore courues ont été reprises pour partir d'une gare RER ou Transilien et y arriver :

```bash
uv run outils/raccorder_gares.py
```

- `data/liaisons.json` : pour chaque parcours, la gare retenue (celle dont la liaison à pied est la plus courte) et la liaison gare ↔ tracé, calculée avec [BRouter](https://brouter.de) (profil randonnée, données OpenStreetMap) avec l'altitude ;
- une boucle est remise dans l'ordre pour commencer au point le plus proche de la gare, avec la même liaison à l'aller et au retour ; un aller simple reçoit une liaison au départ et une à l'arrivée ;
- le tracé d'origine reste dans `gpx/sans-liaison/` (téléchargeable sur la fiche) ; le script repart toujours de ces copies, on peut donc le relancer ;
- distance et D+ de la fiche incluent les liaisons ; une note sur la fiche donne la longueur des liaisons et les valeurs du tracé d'origine.

Puis relancer `uv run outils/verifier_gares.py` et `uv run outils/annoter_gpx.py` (qui écrit dans chaque GPX son résumé : distance, D+ et D+ par km).

Quand les liaisons ajoutent plus de 3 km, le parcours est marqué **Loin des transports en commun** : la liste et la fiche proposent les deux traces (trace seule, et trace + accès en train), avec un sélecteur qui change les chiffres, la carte, le profil et le tableau des pentes.

## Tableau des pentes

En bas de chaque fiche, la distance par tranche de pente de 5 % (plus de 25 %, 20 à 25 %… moins de 5 %), en montée et en descente. Calcul dans la page, sur le GPX : rééchantillonnage tous les 20 m, altitude lissée sur environ 100 m, pente de chaque pas de 20 m.

## La page d'accueil

- **Recherche** par nom, forêt, ville, gare ou ligne (« Marly », « Igny », « RER B », « ligne H », « métro 12 »), sans se soucier des accents ;
- **Filtres** : 🚉 de gare à gare, testés, boucle ou aller simple, tracé de course, distance, dénivelé, distance à la gare, zone, ligne ; tri par zone, proximité de Paris, distance, dénivelé ou raideur (D+/km) ;
- **Carte** centrée sur Paris, cercles tous les 10 km, couleur des traces selon l'accès en gare ; on zoome, on clique une trace, et la liste peut se limiter à ce qui est visible ;
- l'adresse de la page garde la recherche : un lien `?gare=1&dmin=500` se partage tel quel.

## Avertissement

Traces données à titre indicatif. Vérifie l'état des chemins, les accès et les périodes de chasse avant de partir, et respecte les propriétés privées. Fonds de carte © IGN – Géoplateforme, OpenStreetMap et OpenTopoMap (CC-BY-SA), tous sans clé d'API. Gares : données ouvertes Île-de-France Mobilités.
