// Bibliothèque de traces GPX — accueil (recherche, filtres, carte) et pages parcours, sans étape de build côté site.
// Ajouter un parcours = déposer le GPX dans gpx/, ajouter une entrée dans parcours.json,
// puis lancer `uv run outils/verifier_gares.py` pour recalculer data/index.json (gares, statut, aperçu carte).
// Un parcours couru par Amaury porte "teste": true et "teste_le" : il reçoit le badge vert TESTÉ.

const fmtKm = (km) => km.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// ——— participation : propositions et signalements par formulaires GitHub, commentaires par giscus (Discussions GitHub) ———
const REPO = "adreux/traces-gpx";
const URL_PROPOSER = `https://github.com/${REPO}/issues/new?template=proposer-un-parcours.yml`;
const urlSignaler = (r) => `https://github.com/${REPO}/issues/new?template=signaler-un-probleme.yml` +
  `&title=${encodeURIComponent(`[Signalement] ${r.titre}`)}&parcours=${encodeURIComponent(`${r.titre} — ${location.origin}${location.pathname}?id=${r.id}`)}`;
// giscus : les commentaires d'une fiche vivent dans une discussion GitHub nommée d'après l'id du parcours.
// categoryId vide = commentaires pas encore branchés (Discussions ou application giscus pas encore installées).
const GISCUS = { repoId: "R_kgDOVrmBEw", category: "", categoryId: "" };

function commentaires(r) {
  const zone = document.querySelector("#commentaires .giscus");
  if (!zone || !GISCUS.categoryId) return;
  const s = document.createElement("script");
  Object.entries({
    src: "https://giscus.app/client.js", "data-repo": REPO, "data-repo-id": GISCUS.repoId,
    "data-category": GISCUS.category, "data-category-id": GISCUS.categoryId,
    "data-mapping": "specific", "data-term": r.id, "data-strict": "1",
    "data-reactions-enabled": "1", "data-emit-metadata": "0", "data-input-position": "top",
    "data-theme": "preferred_color_scheme", "data-lang": "fr", "data-loading": "lazy", crossorigin: "anonymous",
  }).forEach(([k, v]) => s.setAttribute(k, v));
  s.async = true;
  zone.appendChild(s);
  // si giscus signale une erreur d'installation, on masque le bloc plutôt que d'afficher un message technique
  addEventListener("message", (e) => {
    if (e.origin !== "https://giscus.app" || typeof e.data !== "object" || !e.data?.giscus?.error) return;
    if (/install/i.test(e.data.giscus.error)) zone.hidden = true;
  });
}
const fmtDate = (iso) =>
  new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const fmtM = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${fmtKm(m / 1000)} km`);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const link = (txt, href) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(txt)}</a>` : esc(txt));
// recherche insensible aux accents, à la casse et aux tirets : « etang la ville » trouve « L'Étang-la-Ville »
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ");
// « ligne H », « RER B », « métro 12 », « tram 10 » : un seul mot, pour ne pas trouver toutes les fiches qui contiennent un « h »
const LIGNE_RE = /\b(ligne|rer|transilien|train|metro|tram|t)\s+([a-z]|\d{1,2}[ab]?)\b/g;
const lineTokens = (q) => norm(q).replace(LIGNE_RE, (_, mode, x) => `${mode === "t" ? "tram" : mode}_${x}`);
const lineWords = (l) => {
  const [mode, x] = norm(l).split(/\s+/);
  const out = [`${mode}_${x}`, `ligne_${x}`];
  if (mode === "transilien") out.push(`train_${x}`);
  if (mode === "tram") out.push(`t_${x}`);
  return out.join(" ");
};
const deGare = (nom) => (/^[aeiouyhâéèêîôû]/i.test(nom) ? `d'${nom}` : `de ${nom}`);

const PARIS = [48.8585, 2.347];
const GARE_OK = ["gare-a-gare", "boucle-gare"];
const STATUT_COULEUR = {
  "gare-a-gare": "var(--st-gare)", "boucle-gare": "var(--st-gare)", "gare-proche": "var(--st-proche)",
  "loin": "var(--st-loin)", "loin-tc": "var(--st-loin)", "voiture": "var(--st-voiture)", "hors-idf": "var(--st-voiture)",
};
// seuils du curseur « gare la plus proche » (en mètres)
const ACCES_PALIERS = [300, 600, 1000, 2000, 5000, Infinity];

async function loadRoutes() {
  const [routes, index, photos] = await Promise.all([
    fetch("parcours.json", { cache: "no-cache" }).then((r) => r.json()),
    fetch("data/index.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch("data/photos.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);
  const byId = new Map(index.map((x) => [x.id, x]));
  return routes.map((r) => ({
    ...r,
    v: byId.get(r.id) || null,
    photos: photos.parcours?.[r.id] || [],                 // photos prises sur ce parcours
    photoZone: photos.zones?.[r.zone] || null,             // sinon, une photo d'illustration de la zone
  }));
}

// ——— photos ———
// Photos d'Amaury : deux tailles hébergées ici. Photos Wikimedia Commons : vignettes servies par Commons.
const photoUrl = (p, grand = false) =>
  p.src.replace("{w}", p.commons ? (grand ? 1280 : 500) : (p.tailles?.[grand ? 1 : 0] ?? 480));
const photoCredit = (p) => p.commons
  ? `Photo : ${link(p.auteur, p.page)}, ${link(p.licence, p.licence_url)}, via Wikimedia Commons`
  : `Photo : ${esc(p.auteur || "Amaury Dreux")}`;
const photoCarte = (r) => r.photos[0] || r.photoZone;

// Difficulté à la manière des sites de rando : effort = km + D+/100 (1 km ≈ 100 m de montée)
function difficulte(r) {
  const e = r.distance_km + r.dplus_m / 100;
  if (e <= 15) return { cls: "facile", txt: "Facile" };
  if (e <= 30) return { cls: "modere", txt: "Modéré" };
  return { cls: "difficile", txt: "Difficile" };
}

// Vignette : la forme du tracé sur un fond de courbes de niveau
function thumbSvg(r) {
  const t = r.v?.trace;
  if (!t?.length) return "";
  const lat0 = (t.reduce((a, p) => a + p[0], 0) / t.length) * Math.PI / 180;
  const xy = t.map(([la, lo]) => [lo * Math.cos(lat0), -la]);
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const S = 100, pad = 14, k = (S - 2 * pad) / Math.max(x1 - x0, y1 - y0, 1e-6);
  const ox = (S - (x1 - x0) * k) / 2, oy = (S - (y1 - y0) * k) / 2;
  const pts = xy.map(([x, y]) => `${(ox + (x - x0) * k).toFixed(1)},${(oy + (y - y0) * k).toFixed(1)}`);
  const [sx, sy] = pts[0].split(",");
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <polyline points="${pts.join(" ")}" fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${pts.join(" ")}" fill="none" stroke="#e2622b" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${sx}" cy="${sy}" r="3.6" fill="#26331c" stroke="#fff" stroke-width="1.6"/></svg>`;
}

const isBoucle = (r) => r.v?.boucle ?? /^(boucle|aller-retour)/i.test(r.type || "");
const raideur = (r) => (r.distance_km ? r.dplus_m / r.distance_km : 0);
// Deux versions pour une trace raccordée à une gare : « avec accès » (le GPX principal) et « trace seule » (sans les liaisons)
const version = (r, vue) => (vue === "seule" && r.trace_seule ? r.trace_seule : { distance_km: r.distance_km, dplus_m: r.dplus_m });
const dplusKm = (x) => (x.distance_km ? Math.round(x.dplus_m / x.distance_km) : 0);
const chiffres = (x) => `<b>${fmtKm(x.distance_km)} km</b><span class="sep">·</span><b>${Math.round(x.dplus_m)} m D+</b><span class="sep">·</span><b class="dpk">${dplusKm(x)} m D+/km</b>`;
const loinTC = (r) => r.v?.statut === "loin-tc";
const lignesDe = (g) => (g?.lignes || []).join(", ");

// Badges : testé (vert) ou pas encore, accès gare vérifié, tracé de course, alerte.
function badges(r, liste = false) {
  // dans la liste, seul le badge vert « Testé » s'affiche ; la fiche dit aussi « Pas encore testé »
  const t = r.teste
    ? `<span class="tag ok">✓ Testé${r.teste_le ? ` le ${fmtDate(r.teste_le)}` : ""}</span>`
    : liste ? "" : `<span class="tag todo">Pas encore testé</span>`;
  const kind = r.origine?.type === "course" ? `<span class="tag">Tracé de course</span>` : "";
  const closed = r.alerte ? `<span class="tag warn">⚠ ${esc(r.alerte)}</span>` : "";
  return `<div class="tags">${t}${gareTag(r)}${kind}${closed}</div>`;
}

function gareTag(r) {
  const v = r.v;
  if (!v) return "";
  const txt = {
    "gare-a-gare": "🚉 De gare à gare",
    "boucle-gare": "🚉 Boucle depuis la gare",
    "gare-proche": `Gare à ${fmtM(v.acces_m)}`,
    "loin": `Gare à ${fmtM(v.acces_m)}`,
    "voiture": "Accès voiture",
    "loin-tc": `🚶 Loin des transports · ${fmtM(v.acces_m)} d'accès`,
    "hors-idf": "Hors Île-de-France",
  }[v.statut];
  return `<span class="tag st st-${v.statut}">${esc(txt)}</span>`;
}

// Origine du tracé, toujours citée : course (organisation), balisage officiel (parc, fédération…), ou personnel.
function originHtml(r, compact = false) {
  const o = r.origine || { type: "personnel" };
  if (o.type === "course") {
    const main = `Tracé de ${link(o.course, o.lien)}, par <b>${esc(o.organisation)}</b>.${compact ? "" : " Tout le mérite du tracé revient à l'organisation."}`;
    return `<div class="credit">${main}${o.detail && !compact ? `<br><span class="meta">${esc(o.detail)}</span>` : ""}</div>`;
  }
  if (o.type === "balisage") {
    const src = o.source ? `Itinéraire balisé : ${link(o.source, o.lien)}.` : "Itinéraire balisé.";
    const osm = o.osm
      ? (compact ? " Tracé OpenStreetMap." : ` Tracé issu d'${link("OpenStreetMap", o.osm)} (© contributeurs OSM, ODbL).`)
      : "";
    return `<div class="credit">${src}${osm}</div>`;
  }
  return compact ? "" : `<span class="tag">Itinéraire personnel</span>`;
}

// Accès déclaré dans la fiche : de gare à gare, depuis une gare (boucle), ou en voiture.
function accessLine(r) {
  const a = r.acces || {};
  const g = (x) => `Gare de ${esc(x.gare)}${x.ligne ? ` (${esc(x.ligne)})` : ""}${x.distance ? `, ${esc(x.distance)}` : ""}`;
  if (a.depart && a.arrivee) return `<div class="route-line">${g(a.depart)}<span class="arrow">→</span>${g(a.arrivee)}</div>`;
  if (a.depart) return `<div class="route-line">Depuis : ${g(a.depart)}</div>`;
  if (a.voiture) return `<div class="route-line">Accès en voiture${a.texte ? ` · <span class="meta">${esc(a.texte)}</span>` : ""}</div>`;
  return a.texte ? `<div class="route-line">${esc(a.texte)}</div>` : "";
}

// Accès vérifié sur la trace : la gare réellement la plus proche de chaque bout.
function verifiedLine(r) {
  const v = r.v;
  if (!v || v.statut === "hors-idf") return accessLine(r);
  const g = (x) => `<b>${esc(x.gare)}</b> <span class="lines">${esc(lignesDe(x))}</span>`;
  const loin = (x) => (x.m > 600 ? ` <span class="far">à ${fmtM(x.m)}</span>` : "");
  if (v.statut === "voiture") return accessLine(r) || `<div class="route-line">Accès en voiture</div>`;
  if (v.statut === "loin-tc" && r.liaison) {
    const km = (m) => ` <span class="far">${fmtM(m)} à pied</span>`;
    if (v.depart.gare === v.arrivee.gare) return `<div class="route-line">Depuis ${g(v.depart)}${km(r.liaison.depart_m)}<span class="meta"> pour rejoindre le tracé, autant au retour</span></div>`;
    return `<div class="route-line">${g(v.depart)}${km(r.liaison.depart_m)}<span class="arrow">→</span>${g(v.arrivee)}${km(r.liaison.arrivee_m)}</div>`;
  }
  if (v.prise_en_route) {
    const p = v.prise_en_route;
    return `<div class="route-line">Boucle par ${g(p)}${loin(p)}<span class="meta"> · trace à prendre au km ${fmtKm(p.km)}</span></div>`;
  }
  if (isBoucle(r) || v.depart.gare === v.arrivee.gare) {
    return `<div class="route-line">${isBoucle(r) ? "Boucle depuis" : "Départ et retour"} ${g(v.depart)}${loin(v.depart)}</div>`;
  }
  return `<div class="route-line">${g(v.depart)}${loin(v.depart)}<span class="arrow">→</span>${g(v.arrivee)}${loin(v.arrivee)}</div>`;
}

function stats(r, small = false) {
  return `<div class="stats${small ? " small" : ""}"><span class="box">${fmtKm(r.distance_km)} km</span><span class="box">${Math.round(r.dplus_m)} m D+</span>${
    `<span class="meta">${Math.round(raideur(r))} m/km${r.type ? ` · ${esc(r.type)}` : ""}</span>`
  }</div>`;
}

// Crédit court pour la liste ; la fiche du parcours donne le crédit complet.
function creditLine(r) {
  const o = r.origine || {};
  if (o.type === "course") return `Tracé : ${esc(o.course)} (${esc(o.organisation)})`;
  if (o.type === "balisage") return `Itinéraire balisé${o.source ? ` · ${esc(o.source)}` : ""}${o.osm ? " · tracé OpenStreetMap" : ""}`;
  return "Itinéraire personnel";
}

function card(r) {
  const href = `parcours.html?id=${encodeURIComponent(r.id)}`;
  const d = difficulte(r);
  return `<article class="card${r.teste ? " is-tested" : ""}" data-id="${esc(r.id)}" style="--st:${STATUT_COULEUR[r.v?.statut] || "var(--line)"}">
    ${(() => {
      const ph = photoCarte(r);
      if (!ph) return `<a class="thumb" href="${href}" tabindex="-1" aria-hidden="true">${thumbSvg(r)}<span class="st-dot"></span></a>`;
      return `<a class="thumb photo" href="${href}" tabindex="-1" aria-hidden="true">
        <img src="${esc(photoUrl(ph))}" alt="" loading="lazy" decoding="async" onerror="this.remove()">
        <span class="mini">${thumbSvg(r)}</span><span class="st-dot"></span>${r.photos.length ? `<span class="own">📷 ${r.photos.length}</span>` : ""}</a>`;
    })()}
    <div class="body">
      ${badges(r, true)}
      <h3><a href="${href}">${esc(r.titre)}</a></h3>
      ${loinTC(r) ? `<div class="duo">
          <div><span class="duo-k">Trace seule</span>${chiffres(version(r, "seule"))}</div>
          <div><span class="duo-k">+ accès en train</span>${chiffres(version(r, "acces"))}</div>
        </div>` : `<div class="facts"><span class="diff ${d.cls}">${d.txt}</span><span class="sep">·</span>${chiffres(r)}<span class="sep">·</span><span>${isBoucle(r) ? "Boucle" : "Aller simple"}</span></div>`}
      ${verifiedLine(r)}
      <div class="credit-line">${creditLine(r)}</div>
      <div class="actions">
        ${loinTC(r) ? `<a class="btn" href="${esc(r.gpx_sans_liaison)}" download>⬇ GPX trace seule</a><a class="btn" href="${esc(r.gpx)}" download>⬇ GPX avec accès</a>` : `<a class="btn" href="${esc(r.gpx)}" download>⬇ GPX</a>`}
        ${r.v?.trace?.length ? `<button class="btn ghost" data-fly="${esc(r.id)}">Voir sur la carte</button>` : ""}
      </div>
    </div>
  </article>`;
}

// ———————————————————————————————————————— Accueil : recherche, filtres, carte ————————————————————————————————————————

function haystack(r) {
  const v = r.v || {};
  const a = r.acces || {};
  const gares = [v.depart, v.arrivee, v.prise_en_route, ...(v.gares_en_route || []), a.depart, a.arrivee].filter(Boolean);
  const texte = norm([
    r.titre, r.zone, r.resume, r.type, a.texte, r.origine?.course, r.origine?.organisation, r.origine?.source,
    ...gares.map((g) => g.gare),
    ...(r.notes || []),
    GARE_OK.includes(v.statut) ? "gare a gare" : "",
    v.statut_libelle,
  ].join(" | "));
  // lignes en mots entiers (« ligne_h », « rer_b »…), ajoutées après la normalisation qui retire les « _ »
  const lignes = gares.filter((g) => !(g.m > 2000)).flatMap((g) => [...(g.lignes || []), g.ligne].filter(Boolean)).map(lineWords).join(" ");
  return ` ${texte} ${lignes} ${lineTokens([r.titre, a.texte, r.zone].join(" "))} `;
}

function lignesPrincipales(r) {
  const v = r.v;
  if (!v || !v.depart) return [];
  return [...new Set([v.depart, v.arrivee, v.prise_en_route].filter(Boolean).filter((g) => g.m <= 2000).flatMap((g) => g.lignes))];
}

// Fonds de carte sans clé d'API. (CARTO, utilisé avant, exige maintenant une clé : « API key required ».)
function fondsDeCarte() {
  const plan = L.tileLayer(
    "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
    { maxZoom: 19, attribution: '© <a href="https://www.ign.fr/">IGN</a> – <a href="https://geoservices.ign.fr/">Géoplateforme</a>' });
  const topo = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
    maxZoom: 17,
    attribution: 'Carte : © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | Style : © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
  });
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
  return { plan, topo, osm };
}

// Diaporama de la grande photo d'accueil (arrêté si l'utilisateur préfère moins d'animations)
function heroSlides() {
  const slides = [...document.querySelectorAll(".hero .slide")];
  const cap = document.querySelector(".photo-credit");
  const w = matchMedia("(max-width: 900px)").matches ? 1280 : 2400;
  // la première tout de suite, les suivantes après le chargement de la page
  slides.forEach((s, j) => {
    const set = () => (s.style.backgroundImage = `url("${s.dataset.img}-${w}.webp")`);
    j === 0 ? set() : addEventListener("load", set);
  });
  if (slides.length < 2) return;
  let i = 0;
  const show = (k) => {
    slides.forEach((s, j) => s.classList.toggle("on", j === k));
    if (cap) cap.textContent = slides[k].dataset.legende;
  };
  show(0);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  setInterval(() => { if (!document.hidden) show((i = (i + 1) % slides.length)); }, 7000);
}

async function renderIndex() {
  heroSlides();
  const all = await loadRoutes();
  all.forEach((r) => { r._h = haystack(r); r._lignes = lignesPrincipales(r); });
  const $ = (s) => document.querySelector(s);
  const list = $("#list");

  // bornes des curseurs, arrondies
  const kmMax = Math.ceil(Math.max(...all.map((r) => r.distance_km)) / 5) * 5;
  const dpMax = Math.ceil(Math.max(...all.map((r) => r.dplus_m)) / 100) * 100;
  const DEF = { q: "", gare: false, teste: false, course: false, forme: "", kmin: 0, kmax: kmMax, dmin: 0, dmax: dpMax, acces: 5, zone: "", ligne: "", tri: "zone", inview: false };

  // état lu dans l'adresse : une recherche se partage par lien
  const st = { ...DEF };
  const qs = new URLSearchParams(location.search);
  for (const [k, d] of Object.entries(DEF)) {
    if (!qs.has(k)) continue;
    const val = qs.get(k);
    st[k] = typeof d === "boolean" ? val === "1" : typeof d === "number" ? Number(val) : val;
  }
  const syncUrl = () => {
    const p = new URLSearchParams();
    for (const [k, d] of Object.entries(DEF)) if (st[k] !== d) p.set(k, typeof d === "boolean" ? (st[k] ? "1" : "0") : st[k]);
    history.replaceState(null, "", p.toString() ? `?${p}` : location.pathname);
  };

  // ——— contrôles ———
  const q = $("#q");
  q.value = st.q;
  const narrow = matchMedia("(max-width: 900px)").matches;
  if (narrow) q.placeholder = "Forêt, gare, ligne (RER B)…";
  const finder = $(".finder");
  const advanced = ["kmin", "kmax", "dmin", "dmax", "acces", "zone", "ligne", "tri"].some((k) => st[k] !== DEF[k]);
  finder.classList.toggle("collapsed", narrow && !advanced);
  $("#more").addEventListener("click", () => finder.classList.toggle("collapsed"));
  q.addEventListener("input", () => { st.q = q.value; update(); });
  // depuis la grande photo : Entrée ou un filtre rapide descend jusqu'aux résultats
  const toResults = () => document.getElementById("parcours")?.scrollIntoView({ behavior: "smooth" });
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); q.blur(); toResults(); } });
  document.querySelectorAll(".hero .chip").forEach((c) => c.addEventListener("click", toResults));
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== q && !/input|select|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); }
  });

  document.querySelectorAll("[data-toggle]").forEach((b) => b.addEventListener("click", () => { st[b.dataset.toggle] = !st[b.dataset.toggle]; update(); }));
  document.querySelectorAll("[data-forme]").forEach((b) => b.addEventListener("click", () => { st.forme = st.forme === b.dataset.forme ? "" : b.dataset.forme; update(); }));

  const dual = (id, kMin, kMax, max, step, fmt) => {
    const box = $(id);
    const [lo, hi] = box.querySelectorAll("input");
    [lo, hi].forEach((i) => Object.assign(i, { min: 0, max, step }));
    const out = box.querySelector("output");
    const paint = () => {
      lo.value = st[kMin]; hi.value = st[kMax];
      out.textContent = st[kMin] === 0 && st[kMax] === max ? "Toutes" : `${fmt(st[kMin])} – ${fmt(st[kMax])}${st[kMax] === max ? " et +" : ""}`;
      box.style.setProperty("--a", `${(st[kMin] / max) * 100}%`);
      box.style.setProperty("--b", `${(st[kMax] / max) * 100}%`);
    };
    lo.addEventListener("input", () => { st[kMin] = Math.min(+lo.value, st[kMax] - step); update(); });
    hi.addEventListener("input", () => { st[kMax] = Math.max(+hi.value, st[kMin] + step); update(); });
    return paint;
  };
  const paintDist = dual("#r-dist", "kmin", "kmax", kmMax, 1, (v) => `${v} km`);
  const paintDplus = dual("#r-dplus", "dmin", "dmax", dpMax, 50, (v) => `${v} m`);
  const acces = $("#acces");
  const paintAcces = () => {
    acces.value = st.acces;
    const m = ACCES_PALIERS[st.acces];
    $("#r-acces output").textContent = m === Infinity ? "Peu importe" : `à moins de ${fmtM(m)}${m === 600 ? " (≈ 8 min à pied)" : ""}`;
    $("#r-acces").style.setProperty("--b", `${(st.acces / 5) * 100}%`);
  };
  acces.addEventListener("input", () => { st.acces = +acces.value; update(); });

  // zones rangées de la plus proche à la plus éloignée de Paris
  const zoneDist = new Map();
  all.forEach((r) => {
    const z = r.zone || "Autres";
    zoneDist.set(z, Math.min(zoneDist.get(z) ?? Infinity, r.v?.distance_paris_km ?? 9999));
  });
  const zones = [...zoneDist.keys()].sort((a, b) => zoneDist.get(a) - zoneDist.get(b));
  $("#zone").insertAdjacentHTML("beforeend", zones.map((z) => `<option>${esc(z)}</option>`).join(""));
  const lignes = [...new Set(all.flatMap((r) => r._lignes))].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  $("#ligne").insertAdjacentHTML("beforeend", lignes.map((l) => `<option>${esc(l)}</option>`).join(""));
  for (const k of ["zone", "ligne", "tri"]) $(`#${k}`).addEventListener("change", (e) => { st[k] = e.target.value; update(); });
  $("#inview").addEventListener("change", (e) => { st.inview = e.target.checked; update(); });
  $("#reset").addEventListener("click", () => { Object.assign(st, DEF, { tri: st.tri }); q.value = ""; update(); });

  // ——— carte ———
  const map = L.map("bigmap", { zoomSnap: 0.25, scrollWheelZoom: true });
  // vue d'ensemble : Paris au centre, rayon = la trace d'Île-de-France la plus éloignée
  const rayon = Math.max(...all.filter((r) => r.v && r.v.statut !== "hors-idf").flatMap((r) => r.v.trace.map((p) => map.distance(PARIS, p))));
  const vueParis = () => map.getBoundsZoom(L.latLng(PARIS).toBounds(rayon * 2.1));
  map.setView(PARIS, vueParis());
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  // Fonds de carte gratuits et sans clé : Plan IGN (Géoplateforme), OpenTopoMap, OpenStreetMap
  const { plan, topo, osm } = fondsDeCarte();
  plan.addTo(map);
  L.control.layers({ "Plan IGN": plan, "Topo": topo, "OpenStreetMap": osm }, null, { position: "topright" }).addTo(map);

  // Paris au centre, avec des cercles tous les 10 km pour situer les parcours
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const rings = L.layerGroup().addTo(map);
  [10, 20, 30, 50, 75].forEach((km) => {
    L.circle(PARIS, { radius: km * 1000, color: css("--moss"), weight: 1.2, opacity: 0.45, dashArray: "4 6", fill: false, interactive: false }).addTo(rings);
    L.marker([PARIS[0] + km / 111.2, PARIS[1]], {
      interactive: false,
      icon: L.divIcon({ className: "ring-label", html: `${km} km`, iconSize: [48, 16], iconAnchor: [24, 8] }),
    }).addTo(rings);
  });
  L.marker(PARIS, { interactive: false, icon: L.divIcon({ className: "paris-pin", html: "<span>Paris</span>", iconSize: [64, 26], iconAnchor: [32, 13] }) }).addTo(map);

  const layers = new Map();
  const garesLayer = L.layerGroup().addTo(map);

  // nom du parcours au survol : une bulle cliquable qui mène à la fiche. Elle s'ouvre là où la souris arrive
  // sur le tracé et ne bouge plus (elle ne suit la souris que si celle-ci s'en éloigne nettement le long du tracé),
  // pour qu'on puisse l'atteindre ; elle se ferme peu après qu'on a quitté le tracé et la bulle.
  const tip = L.tooltip({ direction: "top", offset: [0, -8], className: "trace-tip", interactive: true, opacity: 1 });
  let tipId = null, tipTimer = null, tipBranche = false;
  const garderTip = () => clearTimeout(tipTimer);
  const fermerTip = (delai = 400) => {
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => {
      map.closeTooltip(tip);
      if (tipId) highlight(tipId, false);
      tipId = null;
    }, delai);
  };
  const ouvrirTip = (r, href, latlng) => {
    garderTip();
    if (tipId === r.id && map.hasLayer(tip)) return;          // même parcours, bulle déjà ouverte : on ne la déplace pas
    if (tipId && tipId !== r.id) highlight(tipId, false);
    tipId = r.id;
    highlight(r.id, true);
    tip.setContent(`<a href="${href}">${esc(r.titre)}<span class="tip-go" aria-hidden="true">→</span></a>`);
    tip.setLatLng(latlng);
    if (!map.hasLayer(tip)) map.openTooltip(tip);
    if (!tipBranche) {
      const el = tip.getElement();
      L.DomEvent.on(el, "mouseenter", garderTip);
      L.DomEvent.on(el, "mouseleave", () => fermerTip());
      tipBranche = true;
    }
  };
  map.on("popupopen", (e) => { fermerTip(0); epingler(e.popup._source?.options?.routeId || null); });
  map.on("popupclose", (e) => { if (epingle && e.popup._source?.options?.routeId === epingle) epingler(null); });

  all.forEach((r) => {
    if (!r.v?.trace?.length) return;
    const color = css(STATUT_COULEUR[r.v.statut].slice(4, -1)) || "#888";
    const halo = L.polyline(r.v.trace, { color: dark ? "#000" : "#fff", weight: 7, opacity: 0.95, interactive: false, className: "trace" });
    const line = L.polyline(r.v.trace, { color, weight: 4, opacity: 0.95, className: "trace", routeId: r.id });
    const start = L.circleMarker(r.v.trace[0], { radius: 5, color: dark ? "#000" : "#fff", weight: 2, fillColor: color, fillOpacity: 1, className: "trace", routeId: r.id });
    const href = `parcours.html?id=${encodeURIComponent(r.id)}`;
    const popup = `<div class="pop"><a class="pop-titre" href="${href}">${esc(r.titre)}</a>${fmtKm(r.distance_km)} km · ${Math.round(r.dplus_m)} m D+<br>
      <span class="meta">${esc(r.v.statut_libelle)}${r.teste ? " · ✓ testé" : ""}</span><br>
      <a href="${href}">Voir le parcours →</a></div>`;
    [line, start].forEach((l) => {
      l.bindPopup(popup);
      l.on("mouseover", (e) => ouvrirTip(r, href, e.latlng));
      l.on("mousemove", (e) => {
        if (tipId !== r.id || !map.hasLayer(tip)) return;
        if (e.containerPoint.distanceTo(map.latLngToContainerPoint(tip.getLatLng())) > 90) tip.setLatLng(e.latlng);
      });
      l.on("mouseout", () => fermerTip());
      l.on("click", () => {
        const el = list.querySelector(`[data-id="${CSS.escape(r.id)}"]`);
        if (el) { el.scrollIntoView({ behavior: "smooth", block: "nearest" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1200); }
      });
    });
    const group = L.featureGroup([halo, line, start]);
    layers.set(r.id, { group, line, halo, start, color });
  });

  // Mise en avant d'un parcours (focus + contexte) : les autres tracés s'estompent, le parcours actif passe devant,
  // plus épais, cerclé de sombre (de clair en mode sombre), avec son départ et son arrivée.
  // Deux sources : le survol (tracé ou fiche de la liste) et la bulle ouverte (clic ou « Voir sur la carte »),
  // qui garde son parcours en avant jusqu'à sa fermeture. Le survol l'emporte.
  let survol = null, epingle = null, actif = null;
  const reperes = L.layerGroup().addTo(map);
  const mapEl = map.getContainer();
  function styler(id, on) {
    const l = layers.get(id);
    if (l && map.hasLayer(l.group)) {
      l.line.setStyle({ weight: on ? 6 : 4, opacity: on ? 1 : 0.95 });
      l.halo.setStyle({ weight: on ? 12 : 7, color: on ? (dark ? "#fff" : css("--ink") || "#1d2617") : (dark ? "#000" : "#fff"), opacity: on ? 1 : 0.95 });
      [l.halo, l.line, l.start].forEach((x) => x.getElement()?.classList.toggle("actif", on));
      if (on) l.group.bringToFront();
    }
    list.querySelector(`[data-id="${CSS.escape(id)}"]`)?.classList.toggle("hover", on);
  }
  function majFocus() {
    const nouveau = survol || epingle;
    if (nouveau !== actif) {
      if (actif) styler(actif, false);
      actif = nouveau;
      if (actif) styler(actif, true);
    } else if (actif) styler(actif, true);   // couches recréées entre-temps (filtres) : on réapplique
    mapEl.classList.toggle("focus", !!actif && !!layers.get(actif) && map.hasLayer(layers.get(actif).group));
    reperes.clearLayers();
    const r = actif && all.find((x) => x.id === actif);
    if (r?.v?.trace?.length && map.hasLayer(layers.get(actif).group)) {
      const t = r.v.trace, a = t[0], b = t.at(-1);
      const boucle = map.distance(a, b) < 150;
      L.circleMarker(a, { radius: 8, color: dark ? "#fff" : "#1d2617", weight: 3, fillColor: "#ffffff", fillOpacity: 1, interactive: false, pane: "markerPane" })
        .bindTooltip(boucle ? "Départ et arrivée" : "Départ", { direction: "top", offset: [0, -8] }).addTo(reperes);
      if (!boucle) L.circleMarker(b, { radius: 8, color: dark ? "#fff" : "#1d2617", weight: 3, fillColor: "#e2622b", fillOpacity: 1, interactive: false, pane: "markerPane" }).addTo(reperes);
    }
  }
  function highlight(id, on) {
    if (on) survol = id;
    else if (survol === id) survol = null;
    majFocus();
  }
  function epingler(id) { epingle = id; majFocus(); }

  // gares de départ et d'arrivée des parcours affichés, visibles quand on zoome
  function drawGares(routes) {
    garesLayer.clearLayers();
    if (map.getZoom() < 11) return;
    const seen = new Set();
    routes.forEach((r) => {
      const v = r.v;
      if (!v?.depart) return;
      [v.depart, v.arrivee, v.prise_en_route, ...v.gares_en_route].filter((g) => g && g.m <= 2000).forEach((g) => {
        if (seen.has(g.gare)) return;
        seen.add(g.gare);
        L.marker([g.lat, g.lon], {
          icon: L.divIcon({ className: "gare-pin", html: `<span>🚉 ${esc(g.gare)}</span>`, iconSize: null, iconAnchor: [10, 10] }),
          keyboard: false,
        }).bindTooltip(`${esc(g.gare)} · ${esc(lignesDe(g))}`).addTo(garesLayer);
      });
    });
  }

  // ——— filtre et rendu ———
  const matches = (r, ignoreMap = false) => {
    const terms = lineTokens(st.q).split(/\s+/).filter(Boolean);
    // chaque mot cherché doit commencer un mot de la fiche : « fontaine » trouve Fontainebleau, « igny » ne trouve pas Montigny
    if (terms.length && !terms.every((t) => r._h.includes(t.includes("_") ? ` ${t} ` : ` ${t}`))) return false;
    if (st.gare && !GARE_OK.includes(r.v?.statut)) return false;
    if (st.teste && !r.teste) return false;
    if (st.course && r.origine?.type !== "course") return false;
    if (st.forme === "boucle" && !isBoucle(r)) return false;
    if (st.forme === "ligne" && isBoucle(r)) return false;
    if (r.distance_km < st.kmin || (st.kmax < kmMax && r.distance_km > st.kmax)) return false;
    if (r.dplus_m < st.dmin || (st.dmax < dpMax && r.dplus_m > st.dmax)) return false;
    const lim = ACCES_PALIERS[st.acces];
    if (lim !== Infinity && !((r.v?.acces_m ?? Infinity) <= lim && r.v?.statut !== "hors-idf")) return false;
    if (st.zone && (r.zone || "Autres") !== st.zone) return false;
    if (st.ligne && !r._lignes.includes(st.ligne)) return false;
    if (!ignoreMap && st.inview) {
      const b = map.getBounds();
      if (!r.v?.trace?.some((p) => b.contains(p))) return false;
    }
    return true;
  };

  const sorters = {
    paris: (a, b) => (a.v?.distance_paris_km ?? 9999) - (b.v?.distance_paris_km ?? 9999),
    "km-asc": (a, b) => a.distance_km - b.distance_km,
    "km-desc": (a, b) => b.distance_km - a.distance_km,
    "dplus-desc": (a, b) => b.dplus_m - a.dplus_m,
    raideur: (a, b) => raideur(b) - raideur(a),
  };

  let lastFit = "";
  function update(fromMap = false) {
    syncUrl();
    // état des contrôles
    document.querySelectorAll("[data-toggle]").forEach((b) => b.setAttribute("aria-pressed", String(st[b.dataset.toggle])));
    document.querySelectorAll("[data-forme]").forEach((b) => b.setAttribute("aria-pressed", String(st.forme === b.dataset.forme)));
    paintDist(); paintDplus(); paintAcces();
    $("#zone").value = st.zone; $("#ligne").value = st.ligne; $("#tri").value = st.tri; $("#inview").checked = st.inview;

    const shownOnMap = all.filter((r) => matches(r, true));
    const routes = all.filter((r) => matches(r));
    // compteurs des puces : combien on en aurait en activant le filtre
    const withFlag = (k) => all.filter((r) => { const s = st[k]; st[k] = true; const ok = matches(r); st[k] = s; return ok; }).length;
    $('[data-count="gare"]').textContent = withFlag("gare");
    $('[data-count="teste"]').textContent = withFlag("teste");

    const changed = Object.keys(DEF).some((k) => k !== "tri" && k !== "inview" && st[k] !== DEF[k]);
    $("#reset").hidden = !changed;
    $("#count").innerHTML = `<b>${routes.length}</b> parcours${routes.length === all.length ? "" : ` sur ${all.length}`}` +
      (routes.length ? ` · ${routes.filter((r) => GARE_OK.includes(r.v?.statut)).length} de gare à gare` : "");

    // carte : seules les traces retenues par les filtres (la carte elle-même ne filtre pas sa propre vue)
    const ids = new Set(shownOnMap.map((r) => r.id));
    layers.forEach((l, id) => (ids.has(id) ? l.group.addTo(map) : l.group.remove()));
    majFocus();
    drawGares(shownOnMap);
    // recadrer la carte quand la recherche change, sans perdre Paris de vue quand tout est affiché
    const key = [...ids].sort().join(",");
    if (!fromMap && !st.inview && key !== lastFit) {
      lastFit = key;
      const idf = shownOnMap.filter((r) => r.v?.statut !== "hors-idf" && r.v?.trace);
      if (changed && idf.length && idf.length < all.length) {
        map.flyToBounds(L.latLngBounds(idf.flatMap((r) => r.v.trace)).pad(0.15), { maxZoom: 13, duration: 0.6 });
      } else if (!changed) {
        map.flyTo(PARIS, vueParis(), { duration: 0.6 });
      }
    }

    // liste
    if (!routes.length) {
      list.innerHTML = `<div class="empty"><b>Aucun parcours</b><p>Élargis la distance, le dénivelé ou la distance à la gare, ou efface la recherche.</p><button class="btn" id="reset2">Tout effacer</button></div>`;
      $("#reset2").addEventListener("click", () => $("#reset").click());
      return;
    }
    const byTested = (a, b) => (b.teste ? 1 : 0) - (a.teste ? 1 : 0);
    if (st.tri === "zone") {
      const groups = new Map();
      routes.forEach((r) => { const z = r.zone || "Autres"; if (!groups.has(z)) groups.set(z, []); groups.get(z).push(r); });
      list.innerHTML = [...groups.entries()]
        .sort((a, b) => zoneDist.get(a[0]) - zoneDist.get(b[0]))
        .map(([z, rs]) => `<section class="zone"><h3 class="zone-title"><button data-zone="${esc(z)}" title="Voir la zone sur la carte">${esc(z)}</button>
          <span class="meta">${rs.length} parcours · ${zoneDist.get(z) > 1000 ? "hors Île-de-France" : `${Math.round(zoneDist.get(z))} km de Paris`}</span></h3>
          <div class="list-inner">${rs.sort((a, b) => byTested(a, b) || GARE_OK.includes(b.v?.statut) - GARE_OK.includes(a.v?.statut) || a.distance_km - b.distance_km).map(card).join("")}</div></section>`)
        .join("");
    } else {
      list.innerHTML = `<div class="list-inner">${routes.sort(sorters[st.tri]).map(card).join("")}</div>`;
    }
  }

  // interactions liste ↔ carte
  list.addEventListener("mouseover", (e) => { const c = e.target.closest(".card"); if (c && !c.contains(e.relatedTarget)) highlight(c.dataset.id, true); });
  list.addEventListener("mouseout", (e) => { const c = e.target.closest(".card"); if (c && !c.contains(e.relatedTarget)) highlight(c.dataset.id, false); });
  list.addEventListener("click", (e) => {
    const fly = e.target.closest("[data-fly]");
    if (fly) {
      const l = layers.get(fly.dataset.fly);
      if (l) {
        if (matchMedia("(max-width: 900px)").matches) $("#bigmap").scrollIntoView({ behavior: "smooth" });
        map.flyToBounds(l.line.getBounds().pad(0.2), { maxZoom: 14, duration: 0.7 });
        setTimeout(() => { highlight(fly.dataset.fly, true); l.line.openPopup(); }, 750);
      }
    }
    const zb = e.target.closest("[data-zone]");
    if (zb) {
      const rs = all.filter((r) => (r.zone || "Autres") === zb.dataset.zone && r.v?.trace && matches(r, true));
      if (rs.length) map.flyToBounds(L.latLngBounds(rs.flatMap((r) => r.v.trace)).pad(0.15), { maxZoom: 13, duration: 0.7 });
    }
  });
  let t;
  map.on("moveend zoomend", () => { clearTimeout(t); t = setTimeout(() => (st.inview ? update(true) : drawGares(all.filter((r) => matches(r, true)))), 120); });

  update();
}

function parseGpx(text) {
  const xml = new DOMParser().parseFromString(text, "application/xml");
  let nodes = [...xml.getElementsByTagName("trkpt")];
  if (!nodes.length) nodes = [...xml.getElementsByTagName("rtept")];
  const pts = nodes.map((p) => ({
    lat: +p.getAttribute("lat"),
    lon: +p.getAttribute("lon"),
    // altitude absente = portion non mesurée : on la laisse vide plutôt que d'inventer un profil
    ele: p.getElementsByTagName("ele")[0] ? +p.getElementsByTagName("ele")[0].textContent : NaN,
  }));
  let d = 0;
  pts.forEach((p, i) => {
    if (i) {
      const a = pts[i - 1], R = 6371000, toR = Math.PI / 180;
      const dLat = (p.lat - a.lat) * toR, dLon = (p.lon - a.lon) * toR;
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(p.lat * toR) * Math.sin(dLon / 2) ** 2;
      d += 2 * R * Math.asin(Math.sqrt(h));
    }
    p.d = d;
  });
  return pts;
}

function profileSvg(pts) {
  const W = 1000, H = 250, padL = 100, padB = 42, padT = 14;
  const maxD = pts[pts.length - 1].d;
  const eles = pts.map((p) => p.ele).filter((e) => !Number.isNaN(e));
  if (!eles.length) return `<p class="meta" style="margin:4px 0 6px">Pas d'altitude dans ce GPX.</p>`;
  const lo = Math.floor(Math.min(...eles) / 25) * 25, hi = Math.max(Math.ceil(Math.max(...eles) / 25) * 25, lo + 25);
  const x = (d) => padL + (d / maxD) * (W - padL - 10);
  const y = (e) => padT + (1 - (e - lo) / (hi - lo)) * (H - padT - padB);
  // une suite de morceaux là où l'altitude est connue (les trous restent vides)
  const runs = [];
  let cur = [];
  pts.forEach((p) => {
    if (Number.isNaN(p.ele)) { if (cur.length > 1) runs.push(cur); cur = []; }
    else cur.push(p);
  });
  if (cur.length > 1) runs.push(cur);
  const seg = (run) => run.map((p, i) => `${i ? "L" : "M"}${x(p.d).toFixed(1)},${y(p.ele).toFixed(1)}`).join("");
  const line = runs.map(seg).join("");
  const area = runs.map((run) => seg(run) + `L${x(run[run.length - 1].d).toFixed(1)},${H - padB}L${x(run[0].d).toFixed(1)},${H - padB}Z`).join("");
  const missing = pts.some((p) => Number.isNaN(p.ele));
  const step = maxD > 30000 ? 10 : 5;
  let ticks = "";
  for (let km = 0; km <= maxD / 1000; km += step) {
    ticks += `<text class="axis" x="${x(km * 1000)}" y="${H - 6}" text-anchor="middle">${km} km</text>`;
  }
  ticks += `<text class="axis" x="${padL - 10}" y="${y(hi) + 8}" text-anchor="end">${hi} m</text>`;
  ticks += `<text class="axis" x="${padL - 10}" y="${y(lo)}" text-anchor="end">${lo} m</text>`;
  // data-* : de quoi retrouver le kilomètre et l'altitude sous la souris (voir brancherProfil)
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Profil altimétrique : survole-le pour situer le point sur la carte"
      data-w="${W}" data-h="${H}" data-padl="${padL}" data-padt="${padT}" data-padb="${padB}" data-maxd="${maxD}" data-lo="${lo}" data-hi="${hi}">
    <path d="${area}" fill="#5f7f3f" fill-opacity="0.22"/>
    <path d="${line}" fill="none" stroke="#3f5a2b" stroke-width="3"/>
    <line x1="${x(0)}" x2="${x(maxD)}" y1="${H - padB}" y2="${H - padB}" stroke="currentColor" stroke-opacity="0.2"/>
    ${ticks}
    <g class="prof-curseur" visibility="hidden"><line class="prof-ligne" y1="${padT}" y2="${H - padB}"/><circle class="prof-point" r="9"/></g>
    </svg><div class="prof-info" hidden></div>${missing ? `<p class="meta" style="margin:4px 0 6px">Altitude non mesurée sur les portions laissées vides.</p>` : ""}`;
}


// Point du tracé à la distance d (m) depuis le départ, interpolé entre deux points du GPX.
function pointA(pts, d) {
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].d <= d) lo = m; else hi = m; }
  const a = pts[lo], b = pts[hi], t = b.d > a.d ? Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d))) : 0;
  const ele = Number.isNaN(a.ele) || Number.isNaN(b.ele) ? NaN : a.ele + t * (b.ele - a.ele);
  return { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon), ele, d };
}

// Survol du profil : un curseur sur le profil (km, altitude, pente sur 100 m) et un point au même endroit sur la carte.
function brancherProfil(conteneur, getPts, onPoint) {
  const montrer = (ev) => {
    const svg = conteneur.querySelector("svg"), pts = getPts();
    if (!svg || !svg.dataset.maxd || !pts) return;
    const g = svg.dataset, W = +g.w, H = +g.h, padL = +g.padl, padT = +g.padt, padB = +g.padb, maxD = +g.maxd, lo = +g.lo, hi = +g.hi;
    const r = svg.getBoundingClientRect(), k = r.width / W;
    const vx = (ev.clientX - r.left) / k;
    const d = Math.max(0, Math.min(maxD, ((vx - padL) / (W - padL - 10)) * maxD));
    const p = pointA(pts, d);
    const x = padL + (d / maxD) * (W - padL - 10);
    const cur = svg.querySelector(".prof-curseur"), info = conteneur.querySelector(".prof-info");
    cur.setAttribute("visibility", "visible");
    cur.querySelector("line").setAttribute("x1", x); cur.querySelector("line").setAttribute("x2", x);
    const rond = cur.querySelector("circle");
    if (Number.isNaN(p.ele)) rond.setAttribute("visibility", "hidden");
    else { rond.setAttribute("visibility", "visible"); rond.setAttribute("cx", x); rond.setAttribute("cy", padT + (1 - (p.ele - lo) / (hi - lo)) * (H - padT - padB)); }
    // pente moyenne sur 100 m autour du point (50 m de chaque côté)
    const avant = pointA(pts, Math.max(0, d - 50)), apres = pointA(pts, Math.min(maxD, d + 50));
    const pente = apres.d > avant.d && !Number.isNaN(avant.ele) && !Number.isNaN(apres.ele) ? Math.round(((apres.ele - avant.ele) / (apres.d - avant.d)) * 100) : null;
    info.innerHTML = `<b>${fmtKm(d / 1000)} km</b>${Number.isNaN(p.ele) ? "" : ` · ${Math.round(p.ele)} m`}${pente === null ? "" : ` · ${pente > 0 ? "+" : pente < 0 ? "−" : ""}${Math.abs(pente)} %`}`;
    info.hidden = false;
    const cr = conteneur.getBoundingClientRect(), demi = info.offsetWidth / 2;
    info.style.left = `${Math.max(demi + 4, Math.min(cr.width - demi - 4, r.left - cr.left + x * k))}px`;
    onPoint(p);
  };
  const cacher = () => {
    conteneur.querySelector(".prof-curseur")?.setAttribute("visibility", "hidden");
    const info = conteneur.querySelector(".prof-info"); if (info) info.hidden = true;
    onPoint(null);
  };
  conteneur.addEventListener("pointermove", montrer);
  conteneur.addEventListener("pointerdown", montrer);
  conteneur.addEventListener("pointerleave", cacher);
}

// Photos sur la fiche : celles du parcours (galerie), sinon une photo d'illustration de la zone, clairement signalée.
function galerie(r) {
  if (r.photos.length) {
    const [first, ...rest] = r.photos;
    const fig = (p, grand) => `<figure${grand ? ' class="big"' : ""}><a href="${esc(photoUrl(p, true))}" target="_blank" rel="noopener"><img src="${esc(photoUrl(p, grand))}" alt="${esc(p.legende)}" loading="lazy"></a><figcaption>${esc(p.legende)}</figcaption></figure>`;
    const more = rest.slice(4);
    return `<section class="gallery n${Math.min(r.photos.length, 5)}" aria-label="Photos du parcours">${fig(first, true)}${rest.slice(0, 4).map((p) => fig(p, false)).join("")}</section>
      ${more.length ? `<div class="gallery-more">${more.map((p) => `<a href="${esc(photoUrl(p, true))}" target="_blank" rel="noopener" title="${esc(p.legende)}"><img src="${esc(photoUrl(p))}" alt="${esc(p.legende)}" loading="lazy"></a>`).join("")}</div>` : ""}
      <p class="photo-note">${r.photos.length} photo${r.photos.length > 1 ? "s" : ""} prise${r.photos.length > 1 ? "s" : ""} sur le parcours${r.teste_le ? ` (${fmtDate(r.teste_le)})` : ""} · ${photoCredit(first)} · clique pour agrandir</p>`;
  }
  if (r.photoZone) {
    const p = r.photoZone;
    return `<figure class="zone-photo"><img src="${esc(photoUrl(p, true))}" alt="${esc(p.legende)}" loading="lazy"><figcaption><b>Photo d'illustration de la zone</b>, pas du parcours lui-même : ${esc(p.legende)}. ${photoCredit(p)}.</figcaption></figure>`;
  }
  return "";
}

// Encadré « Gares vérifiées sur la trace » de la page parcours
function verifPanel(r) {
  const v = r.v;
  if (!v) return "";
  if (v.statut === "hors-idf") {
    return `<div class="panel verif st-hors-idf"><h3>Gares</h3><p>Parcours hors Île-de-France : pas de vérification gare (métro, RER, Transilien).</p></div>`;
  }
  const ligne = (label, g, extra = "") =>
    `<li><span class="k">${label}</span><span><b>${esc(g.gare)}</b> · ${esc(lignesDe(g))}<span class="${g.m > 600 ? "far" : "near"}"> · ${fmtM(g.m)} à vol d'oiseau</span>${extra}</span></li>`;
  const verdict = {
    "gare-a-gare": "✓ De gare à gare : le départ et l'arrivée de la trace sont à moins de 600 m d'une gare.",
    "boucle-gare": v.prise_en_route
      ? `✓ Boucle accessible en train : la trace GPX démarre ailleurs, mais elle passe à ${fmtM(v.prise_en_route.m)} de la gare ${deGare(v.prise_en_route.gare)} au km ${fmtKm(v.prise_en_route.km)}. Prends-la à cet endroit.`
      : "✓ Boucle depuis la gare : départ et retour à moins de 600 m d'une gare.",
    "gare-proche": `Pas tout à fait de gare à gare : compte ${fmtM(v.acces_m)} à pied (à vol d'oiseau) entre la gare et la trace.`,
    "loin": `Pas de gare à gare : la gare la plus proche est à ${fmtM(v.acces_m)} de la trace.`,
    "voiture": "Pas de gare à gare : le parcours est à plus de 5 km de toute gare, il se rejoint en voiture.",
    "loin-tc": r.liaison ? `Loin des transports en commun : la trace avec accès part bien d'une gare, mais il faut ${fmtM(r.liaison.depart_m)} à pied pour rejoindre le tracé${
      r.liaison.arrivee_m ? ` et ${fmtM(r.liaison.arrivee_m)} pour en revenir` : ""}. Les deux versions sont proposées : trace seule (en voiture) ou trace + accès en train.` : "",
  }[v.statut];
  const rows = [];
  if (v.prise_en_route) rows.push(ligne("Gare d'accès", v.prise_en_route, ` · trace au km ${fmtKm(v.prise_en_route.km)}`));
  if (!v.prise_en_route || v.depart.m <= 2000) {
    if (v.prise_en_route) rows.push(ligne("Début de la trace", v.depart));
    else if (v.depart.gare === v.arrivee.gare && Math.abs(v.depart.m - v.arrivee.m) < 100) rows.push(ligne("Départ et arrivée", v.depart));
    else rows.push(ligne("Départ", v.depart), ligne("Arrivée", v.arrivee));
  }
  const route = v.gares_en_route.length
    ? `<p class="meta" style="margin-top:10px">Gares croisées en route (pour abréger) : ${v.gares_en_route.map((g) => `${esc(g.gare)} <span class="lines">${esc(lignesDe(g))}</span> au km ${fmtKm(g.km)}`).join(" · ")}</p>`
    : "";
  return `<div class="panel verif st-${v.statut}"><h3>Gares vérifiées sur la trace</h3><p class="verdict">${esc(verdict)}</p><ul class="gare-rows">${rows.join("")}</ul>${route}</div>`;
}

// ——— Pentes : distance par tranche de 5 % ———
// La trace est rééchantillonnée tous les 20 m, l'altitude lissée sur environ 100 m (pour gommer le bruit),
// puis la pente de chaque pas de 20 m est rangée dans une tranche, en montée ou en descente.
const TRANCHES = [
  [25, Infinity, "Plus de 25 %"], [20, 25, "20 à 25 %"], [15, 20, "15 à 20 %"],
  [10, 15, "10 à 15 %"], [5, 10, "5 à 10 %"], [0, 5, "Moins de 5 % (presque plat)"],
];
function pentes(pts) {
  const PAS = 20, LISSE = 2; // ± 2 pas de part et d'autre
  const res = { montee: TRANCHES.map(() => 0), descente: TRANCHES.map(() => 0), plat: 0, nonMesure: 0, total: pts.at(-1).d };
  // morceaux continus où l'altitude est connue
  const runs = []; let cur = [];
  pts.forEach((p) => { if (Number.isNaN(p.ele)) { if (cur.length > 1) runs.push(cur); cur = []; } else cur.push(p); });
  if (cur.length > 1) runs.push(cur);
  let mesure = 0;
  for (const run of runs) {
    const d0 = run[0].d, d1 = run.at(-1).d;
    mesure += d1 - d0;
    const xs = [], es = []; let k = 0;
    for (let x = d0; x <= d1; x += PAS) {
      while (k < run.length - 2 && run[k + 1].d < x) k++;
      const a = run[k], b = run[k + 1], t = b.d > a.d ? (x - a.d) / (b.d - a.d) : 0;
      xs.push(x); es.push(a.ele + t * (b.ele - a.ele));
    }
    const lis = es.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - LISSE); j <= Math.min(es.length - 1, i + LISSE); j++) { s += es[j]; n++; } return s / n; });
    for (let i = 1; i < lis.length; i++) {
      const dx = xs[i] - xs[i - 1], g = ((lis[i] - lis[i - 1]) / dx) * 100;
      const t = TRANCHES.findIndex(([lo, hi]) => Math.abs(g) >= lo && Math.abs(g) < hi);
      if (t === TRANCHES.length - 1) res.plat += dx;
      else (g > 0 ? res.montee : res.descente)[t] += dx;
    }
  }
  res.nonMesure = Math.max(0, res.total - mesure);
  return res;
}
function tableauPentes(p, vue, avecChoix) {
  const km = (m) => (m < 50 ? "–" : `${fmtKm(m / 1000)} km`);
  const pc = (m) => (m < 50 ? "" : `${Math.round((m / p.total) * 100)} %`);
  const barre = (m, cls) => (m < 1 ? "" : `<span class="bar ${cls}" style="width:${((m / p.total) * 100).toFixed(1)}%"></span>`);
  const rows = TRANCHES.map(([, , label], t) => {
    if (t === TRANCHES.length - 1) {
      return `<tr class="flat"><th scope="row">${label}</th><td colspan="2" class="c">montée et descente confondues</td><td class="num">${km(p.plat)}</td><td class="num">${pc(p.plat)}</td><td class="viz">${barre(p.plat, "f")}</td></tr>`;
    }
    const tot = p.montee[t] + p.descente[t];
    return `<tr><th scope="row">${label}</th><td class="num up">${km(p.montee[t])}</td><td class="num down">${km(p.descente[t])}</td><td class="num">${km(tot)}</td><td class="num">${pc(tot)}</td><td class="viz">${barre(p.montee[t], "u")}${barre(p.descente[t], "d")}</td></tr>`;
  }).join("");
  const nm = p.nonMesure > 50 ? `<tr class="nm"><th scope="row">Altitude non mesurée</th><td colspan="2"></td><td class="num">${km(p.nonMesure)}</td><td class="num">${pc(p.nonMesure)}</td><td></td></tr>` : "";
  return `<div class="panel pentes"><div class="pentes-head"><h3>Distance par pente</h3>${avecChoix ? choixVue(vue) : ""}</div>
    <p class="meta">${vue === "seule" ? "Trace seule, sans les liaisons à pied." : avecChoix ? "Trace complète, liaisons à pied depuis et vers la gare comprises." : "Trace complète."} Pente calculée tous les 20 m sur l'altitude lissée : les murs très courts sont adoucis.</p>
    <div class="table-wrap"><table>
      <thead><tr><th scope="col">Pente</th><th scope="col" class="num">Montée</th><th scope="col" class="num">Descente</th><th scope="col" class="num">Total</th><th scope="col" class="num">Part</th><th scope="col"><span class="sr">Répartition</span></th></tr></thead>
      <tbody>${rows}${nm}</tbody>
      <tfoot><tr><th scope="row">Total</th><td></td><td></td><td class="num">${km(p.total)}</td><td class="num">100 %</td><td></td></tr></tfoot>
    </table></div></div>`;
}
function choixVue(vue) {
  return `<div class="seg" role="group" aria-label="Version de la trace">
    <button type="button" data-vue="seule" aria-pressed="${vue === "seule"}">Trace seule</button>
    <button type="button" data-vue="acces" aria-pressed="${vue === "acces"}">Trace + accès en train</button></div>`;
}

async function renderRoute() {
  const qs = new URLSearchParams(location.search);
  const id = qs.get("id");
  const routes = await loadRoutes();
  const r = routes.find((x) => x.id === id) || routes[0];
  document.title = `${r.titre} · Traces GPX`;
  const a = r.acces || {};
  const deux = !!r.gpx_sans_liaison;   // deux versions : trace seule / trace + accès en train
  // par défaut : la trace seule pour un parcours loin des transports, la trace avec accès sinon
  let vue = deux ? (qs.get("vue") === "seule" || qs.get("vue") === "acces" ? qs.get("vue") : loinTC(r) ? "seule" : "acces") : "acces";

  const panel = (h, x) => `<div class="panel"><h3>${h}</h3><p>Gare de <b>${esc(x.gare)}</b>${x.ligne ? ` · ${esc(x.ligne)}` : ""}${
    x.paris ? ` · ${esc(x.paris)}` : ""}${x.distance ? ` · ${esc(x.distance)} du tracé` : ""}</p></div>`;
  const accessPanels = a.depart
    ? `<div class="grid2">${panel(a.arrivee ? "Aller" : "Accès", a.depart)}${a.arrivee ? panel("Retour", a.arrivee) : ""}</div>`
    : a.voiture || a.texte
      ? `<div class="grid2"><div class="panel"><h3>Accès</h3><p>${a.voiture ? "En voiture" : ""}${a.texte ? `${a.voiture ? " · " : ""}${esc(a.texte)}` : ""}</p></div></div>`
      : "";
  document.getElementById("route").innerHTML = `
    <div class="route-head">
      ${badges(r)}
      <h1>${esc(r.titre)}</h1>
      ${r.zone ? `<div class="where">${esc(r.zone)}</div>` : ""}
    </div>
    ${loinTC(r) ? `<div class="alerte-tc">🚶 <b>Loin de tout transport en commun.</b> Le tracé est à ${fmtM(r.liaison.depart_m)} à pied de la gare ${deGare(r.acces.depart.gare)}${
      r.acces.arrivee.gare !== r.acces.depart.gare ? ` et l'arrivée à ${fmtM(r.liaison.arrivee_m)} de la gare ${deGare(r.acces.arrivee.gare)}` : ""}. Les deux traces sont proposées : la trace seule (en voiture) et la trace avec l'accès en train.</div>` : ""}
    ${deux ? `<div class="vue-bar">${choixVue(vue)}<span class="meta" id="vue-note"></span></div>` : ""}
    <div class="statrow five" id="statrow"></div>
    ${galerie(r)}
    ${verifiedLine(r)}
    ${r.liaison ? `<p class="liaison-note"><span class="dash"></span><span>Liaisons à pied gare ↔ tracé : <b>${fmtM(r.liaison.m)}</b> au total, en pointillés sur la carte avec « Trace + accès en train » (itinéraire calculé avec BRouter sur OpenStreetMap).</span></p>` : ""}
    <div style="margin-top:14px">${originHtml(r)}</div>
    <div id="map" aria-label="Carte du parcours"></div>
    <div class="profile" id="profile"></div>
    ${verifPanel(r)}
    ${accessPanels}
    ${r.resume || r.notes?.length ? `<div class="panel"><h3>Le parcours</h3>${r.resume ? `<p>${esc(r.resume)}</p>` : ""}
      ${r.notes?.length ? `<ul class="notes">${r.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
    </div>` : ""}
    <div class="actions" style="margin-top:16px">${deux
      ? `<a class="btn primary" href="${esc(r.gpx_sans_liaison)}" download>⬇ GPX trace seule</a><a class="btn primary" href="${esc(r.gpx)}" download>⬇ GPX trace + accès en train</a>`
      : `<a class="btn primary" href="${esc(r.gpx)}" download>⬇ Télécharger le GPX</a>`}</div>
    <div id="pentes"></div>
    <section class="panel commentaires" id="commentaires">
      <h3>Commentaires</h3>
      <p class="meta">État des chemins, boue, passage fermé, variante conseillée : partage ce que tu as vu sur le terrain${GISCUS.categoryId ? " (il faut un compte GitHub pour écrire)" : ""}.</p>
      ${GISCUS.categoryId ? `<div class="giscus"></div>` : `<p class="meta">Les commentaires arrivent bientôt sur les fiches.</p>`}
      <p class="signaler"><a href="${esc(urlSignaler(r))}" target="_blank" rel="noopener">Signaler un problème sur ce parcours ou demander le retrait de la trace</a></p>
    </section>`;
  commentaires(r);

  const complet = parseGpx(await (await fetch(r.gpx)).text());
  const seule = deux ? parseGpx(await (await fetch(r.gpx_sans_liaison)).text()) : complet;
  const calcul = { acces: pentes(complet), seule: deux ? pentes(seule) : null };

  // carte
  const { plan, topo, osm } = fondsDeCarte();
  const map = L.map("map", { layers: [topo], scrollWheelZoom: false });
  L.control.layers({ "Topo": topo, "Plan IGN": plan, "OpenStreetMap": osm }).addTo(map);
  const llC = complet.map((p) => [p.lat, p.lon]), llS = seule.map((p) => [p.lat, p.lon]);
  const coucheAcces = L.layerGroup([
    L.polyline(llC, { color: "#ffffff", weight: 8, opacity: 0.9 }),
    L.polyline(llC, { color: "#26331c", weight: 4, dashArray: "2 8", lineCap: "round" }),
  ]);
  const coucheTrace = L.layerGroup([L.polyline(llS, { color: "#ffffff", weight: 9, opacity: 0.9 }), L.polyline(llS, { color: "#e2622b", weight: 5 })]).addTo(map);
  const lbl = (x) => (x ? ` : gare de ${x.gare}` : "");
  const marqueurs = L.layerGroup().addTo(map);
  const garesLayer = L.layerGroup().addTo(map);
  const v = r.v;
  if (v?.depart) {
    const seen = new Set();
    [v.prise_en_route, v.depart, v.arrivee, ...v.gares_en_route].filter((g) => g && g.m <= 2000).forEach((g) => {
      if (seen.has(g.gare)) return;
      seen.add(g.gare);
      L.marker([g.lat, g.lon], { icon: L.divIcon({ className: "gare-pin", html: `<span>🚉 ${esc(g.gare)}</span>`, iconSize: null, iconAnchor: [10, 10] }) })
        .bindTooltip(`${esc(g.gare)} · ${esc(lignesDe(g))}`).addTo(garesLayer);
    });
  }

  // point qui suit la souris sur le profil
  const curseur = L.circleMarker([0, 0], { radius: 8, color: "#ffffff", weight: 3, fillColor: "#26331c", fillOpacity: 1, interactive: false, className: "carte-curseur" });
  let ptsProfil = null;
  brancherProfil(document.getElementById("profile"), () => ptsProfil, (p) => {
    if (!p) { curseur.remove(); return; }
    curseur.setLatLng([p.lat, p.lon]);
    if (!map.hasLayer(curseur)) curseur.addTo(map);
    curseur.bringToFront();
  });
  // ordre d'affichage : liaisons en pointillés dessous, trace seule en orange, puis départ/arrivée et curseur
  const ordonner = () => {
    coucheTrace.eachLayer((l) => l.bringToFront());
    marqueurs.eachLayer((l) => l.bringToFront());
    if (map.hasLayer(curseur)) curseur.bringToFront();
  };

  const dessiner = (premier = false) => {
    const pts = vue === "seule" ? seule : complet;
    ptsProfil = pts;
    const ll = vue === "seule" ? llS : llC;
    const x = version(r, vue), d = difficulte(x);
    document.getElementById("statrow").innerHTML = `
      <div><small>Distance</small><strong>${fmtKm(x.distance_km)} km</strong></div>
      <div><small>Dénivelé positif</small><strong>${Math.round(x.dplus_m)} m</strong></div>
      <div class="hl"><small>D+ par km</small><strong>${dplusKm(x)} m/km</strong></div>
      <div><small>Type</small><strong>${isBoucle(r) ? "Boucle" : "Aller simple"}</strong></div>
      <div><small>Difficulté</small><strong class="diff ${d.cls}">${d.txt}</strong></div>`;
    if (deux) {
      const autre = version(r, vue === "seule" ? "acces" : "seule");
      document.getElementById("vue-note").textContent = vue === "seule"
        ? `Avec l'accès en train : ${fmtKm(autre.distance_km)} km, ${Math.round(autre.dplus_m)} m D+, ${dplusKm(autre)} m D+/km`
        : `Trace seule : ${fmtKm(autre.distance_km)} km, ${Math.round(autre.dplus_m)} m D+, ${dplusKm(autre)} m D+/km`;
      document.querySelectorAll("[data-vue]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vue === vue)));
    }
    document.getElementById("profile").innerHTML = profileSvg(pts);
    document.getElementById("pentes").innerHTML = tableauPentes(calcul[vue] || calcul.acces, vue, deux);
    document.querySelectorAll("#pentes [data-vue]").forEach((b) => b.addEventListener("click", () => choisir(b.dataset.vue)));
    // carte : la trace seule en orange ; avec l'accès, les liaisons en pointillés dessous
    if (deux) (vue === "acces" ? coucheAcces.addTo(map) : coucheAcces.remove());
    coucheTrace.eachLayer((l) => l.bringToFront());
    marqueurs.clearLayers();
    L.circleMarker(ll[0], { radius: 8, color: "#26331c", weight: 3, fillColor: "#ffffff", fillOpacity: 1 })
      .bindTooltip(`Départ${vue === "acces" && a.depart ? lbl(a.depart) : ""}`).addTo(marqueurs);
    L.circleMarker(ll.at(-1), { radius: 8, color: "#26331c", weight: 3, fillColor: "#e2622b", fillOpacity: 1 })
      .bindTooltip(`Arrivée${vue === "acces" && a.arrivee ? lbl(a.arrivee) : ""}`).addTo(marqueurs);
    const b = L.latLngBounds(ll);
    if (vue === "acces" && v?.depart) [v.depart, v.arrivee].forEach((g) => b.extend([g.lat, g.lon]));
    premier ? map.fitBounds(b, { padding: [20, 20] }) : map.flyToBounds(b, { padding: [20, 20], duration: 0.6 });
    // au premier affichage, les couches n'entrent dans la carte qu'à son chargement : on les remet dans l'ordre après
    map.whenReady(ordonner);
  };
  const choisir = (nv) => {
    if (nv === vue) return;
    vue = nv;
    const u = new URL(location.href); u.searchParams.set("vue", vue); history.replaceState(null, "", u);
    dessiner();
  };
  document.querySelectorAll(".vue-bar [data-vue]").forEach((b) => b.addEventListener("click", () => choisir(b.dataset.vue)));
  dessiner(true);
}
