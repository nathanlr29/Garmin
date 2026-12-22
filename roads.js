// Carte « Routes parcourues » de l'onglet Activités (demande de Nathan du 19/12/2026, façon Wandrer) :
// toutes les routes déjà roulées ou courues, les découvertes des 30 derniers jours en bleu, et les km de routes différentes.
// Données (chargées seulement quand la carte s'affiche) : data/tracks.json (tracés complets de toutes les activités Garmin dehors,
// sans coupe autour du départ, choix de Nathan du 19/12/2026), à défaut data/routes.json et data/explore.json (anciens tracés coupés,
// le temps que tracks.json se remplisse), plus data/strava.json (historique Strava d'avant Garmin, 2020 → mars 2025).
(() => {
const FOOT = new Set(["running", "trail_running", "track_running", "walking", "hiking"]);
const RUNK = new Set(["running", "trail_running", "track_running"]);
const RD = { cell: 40, step: 20, recent: 30 };   // grille de 40 m, tracé recoupé tous les 20 m, « récent » = 30 jours
const COL = { bike: "#f26a0a", foot: "#8d8680", new: "#14110f" };
const ST = { raw: null, busy: null, stats: {} };
const nf = (n, d = 0) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d }).format(n);
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const isOut = a => a.t === "Ride" ? a.tr !== 1 && !/whoosh|zwift|home ?trainer|rouvy/i.test(a.n || "") : FOOT.has(a.tk);
// filtre de l'onglet → activités de la carte (home trainer : pas de carte)
const pickS = sp => sp === "bike" || sp === "out" ? s => s === "bike" : sp === "run" ? s => s === "run" : sp === "all" ? () => true : null;   // historique Strava
const pick = sp => sp === "bike" || sp === "out" ? a => a.t === "Ride" : sp === "run" ? a => RUNK.has(a.tk) : sp === "all" ? () => true : null;

// Leaflet : le chargeur de sortie.js (un seul chargement pour tout le site) ; s'il manque (ancien sortie.js encore en cache), le nôtre
let LEAF = null;
function leaflet() {
  if (window.L) return Promise.resolve();
  if (window.Sortie?.leaflet) return Sortie.leaflet();
  return LEAF || (LEAF = new Promise((ok, ko) => { const B = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/";
    const c = document.createElement("link"); c.rel = "stylesheet"; c.href = B + "leaflet.min.css"; document.head.appendChild(c);
    const j = document.createElement("script"); j.src = B + "leaflet.min.js"; j.onload = ok; j.onerror = () => { LEAF = null; ko(new Error("Leaflet")); }; document.head.appendChild(j); }));
}
function unpack(p) { const out = []; let a = 0, o = 0; for (let i = 0; i < p.length; i += 2) { a += p[i]; o += p[i + 1]; out.push([a / 1e4, o / 1e4]); } return out; }
async function getJ(u) { try { const r = await fetch(u, { cache: "no-cache" }); return r.ok ? await r.json() : {}; } catch (e) { return {}; } }
function load() {
  return ST.raw ? Promise.resolve(ST.raw) : ST.busy || (ST.busy = Promise.all(["tracks", "routes", "explore", "strava"].map(f => getJ(`data/${f}.json`))).then(([t, r, x, sv]) => {
    const m = new Map(); for (const k in t) if (t[k]) m.set(k, unpack(t[k]));
    for (const k in r) if (r[k] && !m.has(k)) m.set(k, r[k]); for (const k in x) if (x[k] && !m.has(k)) m.set(k, unpack(x[k]));
    ST.full = new Set(Object.keys(t));   // déjà demandé en tracé complet (null = pas de GPS)
    ST.strava = Object.entries(sv).map(([id, v]) => ({ id: "s" + id, dt: new Date(v.d + "T12:00:00"), s: v.s, foot: v.s !== "bike", pts: unpack(v.p) }));
    return ST.raw = m; }));
}

// km de routes différentes : chaque tracé recoupé tous les 20 m, une case de 40 m est « connue » dès qu'un passage plus ancien
// y est passé (cases voisines comprises) ; un tronçon est nouveau si plus de la moitié de ses points le sont
function stats(list, now) {
  const ky = 111320, kx = 111320 * Math.cos(48.1 * Math.PI / 180), seen = new Set(), recent = now - RD.recent * 864e5;
  let uniq = 0, tot = 0, newRecent = 0, nRecent = 0;
  for (const r of list) {
    const P = r.pts, nw = []; const cells = []; let nu = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const [a1, b1] = P[i], [a2, b2] = P[i + 1], dm = Math.hypot((b2 - b1) * kx, (a2 - a1) * ky), n = Math.max(1, Math.floor(dm / RD.step)); let k0 = 0;
      for (let k = 0; k < n; k++) {
        const cx = Math.floor((b1 + (b2 - b1) * k / n) * kx / RD.cell), cy = Math.floor((a1 + (a2 - a1) * k / n) * ky / RD.cell);
        let kn = false; for (let u = -1; u <= 1 && !kn; u++) for (let w = -1; w <= 1; w++) if (seen.has(cx + u + "," + (cy + w))) { kn = true; break; }
        if (!kn) k0++; cells.push(cx + "," + cy);
      }
      nu += dm * k0 / n; tot += dm; nw.push(k0 / n > .5);
    }
    cells.forEach(c => seen.add(c));
    const km = nu / 1000; uniq += km; r.nw = nw; r.nkm = km;
    if (r.dt >= recent) { newRecent += km; nRecent++; }
  }
  return { uniq, tot: tot / 1000, newRecent, nRecent };
}

function answer(s, sp, first, missing) {
  const what = sp === "run" ? "à pied" : sp === "all" ? "à vélo et à pied" : "à vélo";
  if (!s.uniq) return missing ? `Tes tracés arrivent : ${missing} activités dehors à récupérer, la carte se remplit à chaque mise à jour.` : "Pas encore de tracé dehors à afficher.";
  const share = Math.round(s.uniq / s.tot * 100);
  return `<b>${nf(s.uniq)} km de routes différentes</b> ${what} depuis ${MOIS[first.getMonth()]} ${first.getFullYear()}, sur ${nf(s.tot)} km parcourus (${share} % de routes différentes, le reste tu le connais déjà).`
    + (s.nRecent ? ` Ces 30 derniers jours : <b>${nf(s.newRecent)} km de routes nouvelles</b> en ${s.nRecent} sortie${s.nRecent > 1 ? "s" : ""}, en noir.` : " Rien de nouveau ces 30 derniers jours.")
    + (missing ? ` La carte se complète : encore ${missing} tracé${missing > 1 ? "s" : ""} à récupérer en entier${missing > 30 ? ", d'ici une ou deux mises à jour" : ", à la prochaine mise à jour"}.` : "");
}

function html(sp) {
  if (!pick(sp)) return "";
  const leg = `<span class="legend">${sp !== "run" ? `<span><i style="background:${COL.bike}"></i>vélo</span>` : ""}${sp === "all" || sp === "run" ? `<span><i style="background:${COL.foot}"></i>à pied</span>` : ""}<span><i style="background:${COL.new}"></i>nouvelles (30 j)</span></span>`;
  return `<section class="card span12 roads" id="roads" data-fold="aRoads" data-fold-open><h2>Routes parcourues ${leg}</h2><p class="fold-keep afk" id="roadsAns">Touche pour voir toutes les routes que tu as déjà parcourues.</p><div id="roadsMap"></div><p class="note" id="roadsNote">Tracés complets, départ et arrivée compris. Avant le 27 mars 2025 : ton historique Strava.</p></section>`;
}

async function draw(card, acts, sp) {
  const f = pick(sp), el = card.querySelector("#roadsMap"); if (!f || !el) return;
  const raw = await load(); if (!card.isConnected) return;
  const byId = new Map(acts.map(a => [String(a.id), a])), list = [], out = acts.filter(a => f(a) && isOut(a));
  out.forEach(a => { const p = raw.get(String(a.id)); if (p && p.length > 1) list.push({ id: a.id, dt: a.dt, foot: FOOT.has(a.tk), pts: p }); });
  const fs = pickS(sp); ST.strava.forEach(r => { if (fs(r.s)) list.push(r); });
  list.sort((a, b) => a.dt - b.dt);
  const missing = out.filter(a => !ST.full.has(String(a.id)) && a.m > 2000 && a.dt > new Date(2025, 2, 1)).length;   // rien de récupérable avant l'historique Garmin
  const s = ST.stats[sp] || (ST.stats[sp] = stats(list, Date.now()));
  card.querySelector("#roadsAns").innerHTML = answer(s, sp, list[0] ? list[0].dt : new Date(), missing);
  if (!list.length) { el.remove(); return; }
  try { await leaflet(); } catch (e) { console.warn("Routes parcourues : Leaflet", e); el.innerHTML = `<p class="note">Carte indisponible : la bibliothèque de carte ne s'est pas chargée. Recharge la page.</p>`; return; }
  if (!card.isConnected || el._map) return;
  const map = el._map = L.map(el, { preferCanvas: true, zoomSnap: .25 }); if (window.Sortie?.baseLayers) Sortie.baseLayers(map); else L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(map);
  const lines = g => list.filter(g).map(r => r.pts);
  const w = () => map.getZoom() >= 13 ? 3.5 : 2.5;
  const L1 = L.polyline(lines(r => !r.foot), { color: COL.bike, weight: w(), opacity: .9, interactive: false }).addTo(map);
  const L2 = L.polyline(lines(r => r.foot), { color: COL.foot, weight: w(), opacity: .85, interactive: false }).addTo(map);
  const since = Date.now() - RD.recent * 864e5, segs = [];
  list.filter(r => r.dt >= since).forEach(r => { let cur = null; r.nw.forEach((n, i) => { if (n) { if (!cur) segs.push(cur = [r.pts[i]]); cur.push(r.pts[i + 1]); } else cur = null; }); });
  const L3 = L.polyline(segs, { color: COL.new, weight: w() + 1, opacity: 1, interactive: false }).addTo(map);
  map.on("zoomend", () => { [L1, L2].forEach(l => l.setStyle({ weight: w() })); L3.setStyle({ weight: w() + 1 }); });
  // cadrage sur la zone habituelle : boîte de chaque activité, 10 % des plus excentrées ignorées de chaque côté (une sortie lointaine ne réduit pas tout)
  const bx = list.map(r => r.pts.reduce((b, [a, o]) => [Math.min(b[0], a), Math.min(b[1], o), Math.max(b[2], a), Math.max(b[3], o)], [90, 180, -90, -180]));
  const q = (k, x) => { const A = bx.map(b => b[k]).sort((a, b) => a - b); return A[Math.floor(x * (A.length - 1))]; };
  const B = L.latLngBounds([q(0, .1), q(1, .1)], [q(2, .9), q(3, .9)]), fit = () => { map.invalidateSize(); map.fitBounds(B, { padding: [16, 16] }); };
  fit(); requestAnimationFrame(fit); setTimeout(fit, 250);
  if ("ResizeObserver" in window) { let w0 = el.clientWidth; const ro = new ResizeObserver(() => { if (!el.isConnected) return ro.disconnect(); if (el.clientWidth !== w0) { w0 = el.clientWidth; fit(); } }); ro.observe(el); }
  card.addEventListener("fold", e => { if (e.detail) setTimeout(fit, 30); });
}

// appelé par le rendu de l'onglet Activités : carte dessinée dès qu'elle approche de l'écran et qu'elle est dépliée
function mount(acts, sp) {
  const card = document.getElementById("roads"); if (!card) return;
  const go = () => { if (card.classList.contains("open") || !card.classList.contains("fold")) draw(card, acts, sp); };
  card.addEventListener("fold", e => { if (e.detail) go(); });
  if (!("IntersectionObserver" in window)) return go();
  const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "300px" }); io.observe(card);
}
window.Roads = { html, mount, _stats: stats, _unpack: unpack, _answer: answer, _isOut: isOut };
})();
