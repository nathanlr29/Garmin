"use strict";
// Onglet « Sortie » : on importe une trace GPX, et on prépare la sortie (vent, météo, soleil, montées).
(() => {
const $ = id => document.getElementById(id);
const LS = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } } };
const pad = n => String(n).padStart(2, "0");
const rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (v, d = 0) => nf(v, d);
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = d => `${d.getHours()} h ${pad(d.getMinutes())}`;
const dur = s => { const h = Math.floor(s / 3600), m = Math.round(s % 3600 / 60); return h ? `${h} h ${pad(m)}` : `${m} min`; };
const ticks = (lo, hi, n) => { const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p, st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p, out = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(Math.round(v * 100) / 100); return out; };
const STEP = 25;  // un point de profil tous les 25 m
const DIRS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
const dirName = d => DIRS[Math.round(((d % 360) + 360) % 360 / 22.5) % 16];
const DIRF = ["le nord", "le nord-nord-est", "le nord-est", "l'est-nord-est", "l'est", "l'est-sud-est", "le sud-est", "le sud-sud-est", "le sud", "le sud-sud-ouest", "le sud-ouest", "l'ouest-sud-ouest", "l'ouest", "l'ouest-nord-ouest", "le nord-ouest", "le nord-nord-ouest"];
const vers = d => DIRF[Math.round(((d % 360) + 360) % 360 / 22.5) % 16];
const vdu = d => { const n = dirName(d); return /^[AEIOU]/.test(n) ? `d'${n}` : `du ${n}`; };  // « vent d'ouest », « vent du nord »
const WMO = c => c == null ? "" : c === 0 ? "Ciel clair" : c === 1 ? "Peu nuageux" : c === 2 ? "Éclaircies" : c === 3 ? "Couvert" : c <= 48 ? "Brouillard" : c <= 57 ? "Bruine" : c <= 67 ? "Pluie" : c <= 77 ? "Neige" : c <= 82 ? "Averses" : c <= 86 ? "Averses de neige" : "Orage";
const COL = { face: "#e5484d", travers: "#f2a20d", dos: "#16a34a", calme: "#8e8e93" };   // vent (aussi sur la carte : couleurs en clair, pas de variables CSS pour Leaflet)
const CAT = [["HC", 80000, "#8b2fc9"], ["1", 64000, "#d6245a"], ["2", 32000, "#ff2e2e"], ["3", 16000, "#ff6a2a"], ["4", 8000, "#e09a00"], ["", 3500, "#8e8e93"]];

const SO = { route: null, P: null, climbs: null, wx: null, wxKey: null, res: null, map: null, layers: [], grp: {}, hover: null, busy: false };
// filtres de la carte du parcours (cet appareil) : montées, flèches de vent, bornes km ; les arrêts affichés sont réglés dans arrets.js (même clé, champ s)
const K_MAPF = "soMapF", mapF = () => ({ c: true, w: true, k: false, ...LS.get(K_MAPF, {}) });

// ------------------------------------------------------------------ Géométrie
function dist(a, b) { const dl = rad(b[0] - a[0]), dn = rad(b[1] - a[1]); const x = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dn / 2) ** 2; return 2 * 6371e3 * Math.asin(Math.sqrt(x)); }
function brg(a, b) { const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0])), x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1])); return (deg(Math.atan2(y, x)) + 360) % 360; }

function parseGPX(text, fname) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Ce fichier n'est pas un GPX lisible.");
  let nodes = [...doc.getElementsByTagName("trkpt")];
  if (nodes.length < 2) nodes = [...doc.getElementsByTagName("rtept")];
  if (nodes.length < 2) throw new Error("Aucune trace trouvée dans ce GPX.");
  const pts = nodes.map(n => { const e = n.getElementsByTagName("ele")[0]; const v = e ? parseFloat(e.textContent) : NaN; return [+n.getAttribute("lat"), +n.getAttribute("lon"), isFinite(v) ? v : null]; }).filter(p => isFinite(p[0]) && isFinite(p[1]));
  const nm = doc.querySelector("metadata > name, trk > name, rte > name");
  return { name: (nm && nm.textContent.trim()) || fname.replace(/\.gpx$/i, ""), pts: thin(pts) };
}
function thin(pts) {  // au plus un point tous les 10 m, pour alléger
  const out = [pts[0]]; let acc = 0;
  for (let i = 1; i < pts.length; i++) { acc += dist(pts[i - 1], pts[i]); if (acc >= 10 || i === pts.length - 1) { out.push(pts[i]); acc = 0; } }
  return out.map(p => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5, p[2] == null ? null : Math.round(p[2] * 10) / 10]);
}
// indices de n points régulièrement espacés le long de la trace, et retour à tous les points par interpolation
function evenIdx(pts, n) {
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1], idx = [];
  for (let k = 0, j = 0; k < n; k++) { const t = total * k / (n - 1); while (j < cum.length - 1 && cum[j] < t) j++; idx.push(j); }
  return { idx, total };
}
function spreadEl(pts, idx, el) {
  let k = 0;
  return pts.map((p, i) => { while (k < idx.length - 2 && idx[k + 1] <= i) k++; const a = idx[k], b = idx[k + 1], f = b > a ? (i - a) / (b - a) : 0; return [p[0], p[1], Math.round((el[k] + (el[k + 1] - el[k]) * clamp(f, 0, 1)) * 10) / 10]; });
}
// Altitude IGN (RGE ALTI de la Géoplateforme, sans clé ; demande de Nathan du 29/10/2026) : précise au mètre en France, là où
// BRouter (SRTM) et Open-Meteo (Copernicus 90 m) lissent les côtes bretonnes. Un point tous les 25 m (le pas du profil), 2 500 par
// requête, l'une après l'autre. En mer ou hors de France l'IGN répond -99999 : au-delà de 10 % de tels points, on n'utilise pas l'IGN.
const IGN_ALTI = "https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json", IGN_STEP = 25, IGN_MAX = 2500, IGN_PAR = 2;
// segments plus longs que `step` recoupés (parcours Garmin : un point tous les 300 à 400 m) : sinon l'IGN n'est lu qu'aux sommets
// de la trace et le profil coupe les bosses (D+ sous-estimé d'environ 12 %, mesuré le 29/10/2026 sur 14 sorties)
function densePts(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], k = Math.ceil(dist(a, b) / step);
    for (let j = 1; j < k; j++) out.push([Math.round((a[0] + (b[0] - a[0]) * j / k) * 1e5) / 1e5, Math.round((a[1] + (b[1] - a[1]) * j / k) * 1e5) / 1e5, null]);
    out.push(b);
  }
  return out;
}
// paquets égaux (3 201 points → 2 × 1 601), 2 requêtes à la fois : une boucle de 80 km passe de 5-6 s à 2,5-3 s (mesuré le 29/10/2026)
async function ignElevation(pts) {
  pts = densePts(pts, IGN_STEP);
  const { total } = evenIdx(pts, 2), n = clamp(Math.round(total / IGN_STEP) + 1, 2, 16000), I = evenIdx(pts, n).idx;
  const k = Math.ceil(I.length / IGN_MAX), sz = Math.ceil(I.length / k), parts = [];
  for (let s = 0; s < I.length; s += sz) parts.push(I.slice(s, s + sz));
  const one = async part => {
    const r = await fetch(IGN_ALTI, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lon: part.map(i => pts[i][1].toFixed(5)).join("|"), lat: part.map(i => pts[i][0].toFixed(5)).join("|"), resource: "ign_rge_alti_wld", zonly: "true" }) });
    if (!r.ok) throw new Error("IGN " + r.status);
    const e = (await r.json()).elevations; if (!Array.isArray(e) || e.length !== part.length) throw new Error("IGN : réponse illisible");
    return e;
  };
  const out = []; let next = 0;
  await Promise.all(Array.from({ length: Math.min(IGN_PAR, parts.length) }, async () => { while (next < parts.length) { const j = next++; out[j] = await one(parts[j]); } }));
  const el = out.flat();
  const ok = v => typeof v === "number" && v > -500;
  if (el.filter(v => !ok(v)).length > el.length * .1) throw new Error("hors de la zone IGN");
  // quelques points sans valeur (bord de mer, pont) : la valeur valable la plus proche
  for (let i = 0; i < el.length; i++) if (!ok(el[i])) { let a = i - 1, b = i + 1; while (a >= 0 && !ok(el[a])) a--; while (b < el.length && !ok(el[b])) b++; el[i] = a >= 0 ? el[a] : el[b]; }
  return spreadEl(pts, I, el);
}
// altitude IGN déjà lue pour la page (boucle revue, sens inversé) : aucun nouvel appel
const IGN_C = new Map();
// empreinte de tous les points (dans le sens demandé) : avec seulement le 1er, le milieu et le dernier, deux tracés différents
// (mêmes départ et arrivée, étapes dans un autre ordre) pouvaient prendre l'altitude, donc le tracé, de l'autre (08/11/2026)
const ignSig = (pts, rev) => { const n = pts.length, at = i => pts[rev ? n - 1 - i : i]; let h = 0;
  for (let i = 0; i < n; i++) { const p = at(i); h = (h * 31 + Math.round(p[0] * 1e5) * 7 + Math.round(p[1] * 1e5)) % 2147483647; }
  return [n, at(0), at(n - 1)].map(p => Array.isArray(p) ? p[0] + "," + p[1] : p).join("|") + "|" + h; };
// altitude d'une trace : IGN d'abord ; sinon celle de la trace (GPX, BRouter) ; sinon Open-Meteo. Rend { pts, src }.
async function fillElevation(pts) {
  const key = ignSig(pts), rk = ignSig(pts, true);
  if (IGN_C.has(key)) return { pts: IGN_C.get(key), src: "ign" };
  if (IGN_C.has(rk)) return { pts: IGN_C.get(rk).slice().reverse(), src: "ign" };
  try { const p = await ignElevation(pts); IGN_C.set(key, p); if (IGN_C.size > 12) IGN_C.delete(IGN_C.keys().next().value); return { pts: p, src: "ign" }; }
  catch (e) { console.warn("Altitude IGN", e); }
  const have = pts.filter(p => p[2] != null).length;
  if (have > pts.length * .8) return { pts, src: "" };
  const { total } = evenIdx(pts, 2), n = clamp(Math.min(pts.length, Math.round(total / 100)), 2, 200);  // l'API compte chaque point : on reste sobre
  const { idx } = evenIdx(pts, n), el = [];
  for (let s = 0; s < idx.length; s += 100) {
    const part = idx.slice(s, s + 100);
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${part.map(i => pts[i][0]).join(",")}&longitude=${part.map(i => pts[i][1]).join(",")}`;
    let r = await fetch(url);
    if (r.status === 429) { await new Promise(ok => setTimeout(ok, 2500)); r = await fetch(url); }
    if (!r.ok) throw new Error(r.status === 429 ? "Le service d'altitude est saturé, réessaie dans une minute." : "Altitude indisponible pour cette trace.");
    el.push(...(await r.json()).elevation);
  }
  return { pts: spreadEl(pts, idx, el), src: "" };
}

// Profil régulier tous les 25 m : altitude lissée, pente, cap
function profile(pts) {
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1], n = Math.max(2, Math.floor(total / STEP) + 1), P = [];
  let j = 0; let lastE = pts.find(p => p[2] != null)?.[2] ?? 0;
  for (let k = 0; k < n; k++) {
    const d = Math.min(total, k * STEP); while (j < pts.length - 2 && cum[j + 1] < d) j++;
    const a = pts[j], b = pts[j + 1] || a, f = cum[j + 1] > cum[j] ? (d - cum[j]) / (cum[j + 1] - cum[j]) : 0;
    const ea = a[2] ?? lastE, eb = b[2] ?? ea; lastE = ea;
    P.push({ d, lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f, raw: ea + (eb - ea) * f });
  }
  if (P[P.length - 1].d < total) { const z = pts[pts.length - 1]; P.push({ d: total, lat: z[0], lon: z[1], raw: z[2] ?? lastE }); }
  const W = 4;  // lissage sur ± 100 m
  P.forEach((p, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - W); k <= Math.min(P.length - 1, i + W); k++) { s += P[k].raw; c++; } p.e = s / c; });
  P.forEach((p, i) => { const a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)]; p.g = b.d > a.d ? (b.e - a.e) / (b.d - a.d) * 100 : 0; p.b = brg([a.lat, a.lon], [b.lat, b.lon]); });
  return P;
}
function climbs(P) {
  const out = [], n = P.length, TOL = 12;
  let i = 0;
  while (i < n - 1) {
    while (i < n - 1 && P[i + 1].e <= P[i].e) i++;
    let lo = i, peak = i, j = i;
    while (j < n - 1) { j++; if (P[j].e >= P[peak].e) peak = j; else if (P[peak].e - P[j].e > TOL) break; }
    // on retire les replats au pied et au sommet
    const gr = (a, b) => (P[b].e - P[a].e) / Math.max(1, P[b].d - P[a].d) * 100;
    while (lo < peak - 8 && gr(lo, lo + 8) < 2) lo += 2;
    let hi = peak; while (hi > lo + 8 && gr(hi - 8, hi) < 2) hi -= 2;
    const len = P[hi].d - P[lo].d, gain = P[hi].e - P[lo].e, avg = gain / Math.max(1, len) * 100;
    if (len >= 300 && gain >= 20 && avg >= 3) {
      const score = len * avg, cat = CAT.find(c => score >= c[1]);
      if (cat) { let mx = 0; for (let k = lo; k + 4 <= hi; k++) mx = Math.max(mx, gr(k, k + 4)); out.push({ lo, hi, len, gain, avg, max: Math.max(mx, avg), score, cat: cat[0], col: cat[2] }); }
    }
    i = Math.max(peak, i + 1);
  }
  return out;
}

// Fond de carte : OpenStreetMap par défaut (ses couleurs : bois en vert, eau en bleu ; Nathan les préfère, 29/10/2026),
// Plan IGN (Géoplateforme, sans clé) au choix ; le choix est gardé sur l'appareil (soBase2).
const IGN_PLAN = "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";
function baseLayers(map) {
  const B = { "OpenStreetMap": L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }),
    "Plan IGN": L.tileLayer(IGN_PLAN, { maxZoom: 19, attribution: "© IGN-F / Géoplateforme" }) };
  // soBase2 : un « Plan IGN » mémorisé quand il était le fond par défaut (29/10/2026) repasse sur OpenStreetMap
  const pick = LS.get("soBase2", "OpenStreetMap"); (B[pick] || B.OpenStreetMap).addTo(map);
  L.control.layers(B, null, { position: "topleft" }).addTo(map);
  map.on("baselayerchange", e => LS.set("soBase2", e.name));
}

// ------------------------------------------------------------------ Météo (Open-Meteo, sans clé)
// AROME HD de Météo-France (maille de 1,3 km, ~2 jours d'échéance) pour le vent côtier, sinon le modèle par défaut d'Open-Meteo
// (déjà Météo-France en France, maille de 2,5 km, puis d'autres modèles au-delà de 4 jours) ; le risque de pluie et l'UV n'existent
// que dans le modèle par défaut. Demande de Nathan du 29/10/2026. Même fusion dans synthese.js.
const AROME = "&models=meteofrance_arome_france_hd,best_match";
// heures d'Open-Meteo : un seul décalage pour toute la réponse, celui du moment de la demande (utc_offset_seconds) ; lire les
// étiquettes comme heure locale du jour prévu décalait d'une heure les prévisions de l'autre côté d'un changement d'heure
const omTime = (j, s) => j && j.utc_offset_seconds != null ? Date.parse(s + "Z") - j.utc_offset_seconds * 1000 : parseLocal(s.length === 16 ? s + ":00" : s).getTime();
function arome(j) {
  for (const s of ["hourly", "daily"]) { const h = j[s]; if (!h) continue; const out = { time: h.time };
    for (const k in h) { const m = /^(.+)_best_match$/.exec(k); if (!m) continue; const a = h[m[1] + "_meteofrance_arome_france_hd"];
      out[m[1]] = h[k].map((v, i) => a && a[i] != null ? a[i] : v); }
    if (Object.keys(out).length > 1) j[s] = out; }
  return j;
}
// ---- Indice de confiance du vent (demande de Nathan du 29/10/2026 : « le vent est le facteur principal »)
// Une 2e requête, légère (vent seul), au modèle européen ECMWF et au modèle américain GFS : s'ils disent la même chose que
// Météo-France, la prévision est sûre ; s'ils divergent, le site le dit et donne la fourchette. Trois modèles plutôt que deux :
// au-delà de ~4 jours le modèle par défaut d'Open-Meteo n'est plus Météo-France et peut être l'un des deux, la 3e voix reste indépendante.
const ALT_M = [["ecmwf_ifs025", "le modèle européen"], ["gfs_seamless", "le modèle américain"]];
const WC = { ok: { ws: 5, dir: 30 }, mid: { ws: 10, dir: 60 }, calm: 10 };  // écarts tolérés (km/h, degrés) ; sous 10 km/h la direction compte peu
async function loadAlt(lats, lons, day, d2) {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&hourly=wind_speed_10m,wind_direction_10m&start_date=${ymd(day)}&end_date=${ymd(d2)}&timezone=Europe%2FParis&models=${ALT_M.map(m => m[0]).join(",")}`);
    if (!r.ok) return null;
    let j = await r.json(); if (!Array.isArray(j)) j = [j];
    return j.map(x => ({ t0: omTime(x, x.hourly.time[0]), nH: x.hourly.time.length, m: ALT_M.map(([k]) => ({ ws: x.hourly["wind_speed_10m_" + k], wd: x.hourly["wind_direction_10m_" + k] })) }));
  } catch (e) { return null; }
}
// vent d'un modèle à l'heure t (interpolation vectorielle, comme wxAt) ; null hors de ses échéances
function altAt(a, m, t) {
  const x = (t - a.t0) / 3600e3; if (x < 0 || x > a.nH - 1) return null;
  const i = Math.floor(x), f = x - i, i2 = Math.min(a.nH - 1, i + 1), S = a.m[m].ws, D = a.m[m].wd;
  if (S[i] == null || S[i2] == null || D[i] == null || D[i2] == null) return null;
  const u = k => S[k] * Math.sin(rad(D[k])), v = k => S[k] * Math.cos(rad(D[k])), U = u(i) + (u(i2) - u(i)) * f, V = v(i) + (v(i2) - v(i)) * f;
  return { ws: S[i] + (S[i2] - S[i]) * f, U, V };
}
const angGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
// L = [{ name, ws, wd }] (vent moyen de la sortie selon chaque modèle, le premier = celui affiché) → niveau et phrase
function windAgree(L) {
  L = L.filter(x => x && isFinite(x.ws)); if (L.length < 2) return null;
  const lo = Math.min(...L.map(x => x.ws)), hi = Math.max(...L.map(x => x.ws)), strong = L.filter(x => x.ws >= WC.calm);
  const dir = strong.length < 2 ? 0 : Math.max(...strong.flatMap(a => strong.map(b => angGap(a.wd, b.wd)))), sp = hi - lo;
  const lvl = hi < WC.calm ? "ok" : sp <= WC.ok.ws && dir <= WC.ok.dir ? "ok" : sp <= WC.mid.ws && dir <= WC.mid.dir ? "mid" : "low";
  const rng = Math.round(lo) === Math.round(hi) ? `${fmt(lo)} km/h` : `${fmt(lo)} à ${fmt(hi)} km/h`;
  const dirs = [...new Set(strong.map(x => vers(x.wd)))], others = L.slice(1).map(x => x.name).join(" et ");
  const txt = hi < WC.calm ? `Vent faible selon les trois modèles (${rng}) : sa direction compte peu.`
    : lvl === "ok" ? `Prévision de vent fiable : Météo-France, ${others} sont d'accord (vent venant de ${vers(L[0].wd)}, ${rng}).`
    : `${lvl === "mid" ? "Prévision de vent à confirmer" : "Prévision de vent incertaine"} : les modèles annoncent ${rng}${dirs.length > 1 ? `, et hésitent entre ${dirs.slice(0, -1).join(", ")} et ${dirs[dirs.length - 1]}` : ""}. Revérifie la veille ou le matin${lvl === "low" ? ", le choix du sens peut changer" : ""}.`;
  return { lvl, txt, lo, hi, dir };
}
// vent moyen de la sortie selon chaque modèle (vitesse moyenne, direction de la moyenne vectorielle), tous les ~1 km
function rideWinds(P, r, wx) {
  if (!wx || !wx.alt || !r.ok) return null;
  const acc = [{ s: 0, U: 0, V: 0, n: 0 }, ...ALT_M.map(() => ({ s: 0, U: 0, V: 0, n: 0 }))], stp = Math.max(1, Math.round(1000 / STEP));
  for (let k = 0; k < P.length; k += stp) { const w = r.W[k]; if (!w) continue; const li = clamp(Math.round(P[k].d / wx.step), 0, wx.alt.length - 1), t = r.T[k];
    acc[0].s += w.ws; acc[0].U += w.ws * Math.sin(rad(w.wd)); acc[0].V += w.ws * Math.cos(rad(w.wd)); acc[0].n++;
    ALT_M.forEach((_, m) => { const a = altAt(wx.alt[li], m, t); if (!a) return; const o = acc[m + 1]; o.s += a.ws; o.U += a.U; o.V += a.V; o.n++; }); }
  const names = ["Météo-France", ...ALT_M.map(m => m[1])];
  return acc.map((o, m) => o.n ? { name: names[m], ws: o.s / o.n, wd: (deg(Math.atan2(o.U, o.V)) + 360) % 360 } : null);
}
function samples(P) {  // points météo tous les ~12 km
  const total = P[P.length - 1].d, n = clamp(Math.round(total / 12000) + 1, 2, 16), out = [];
  for (let k = 0; k < n; k++) { const d = total * k / (n - 1); out.push(P[Math.min(P.length - 1, Math.round(d / STEP))]); }
  return out;
}
async function loadWx(P, day) {  // uniquement le jour choisi (et le lendemain), pour ménager l'API
  const d2 = new Date(day); d2.setDate(d2.getDate() + 1);
  const S_ = samples(P), key = S_.map(p => p.lat.toFixed(2) + "," + p.lon.toFixed(2)).join(";") + "|" + ymd(day) + "|" + new Date().toISOString().slice(0, 13);
  if (SO.wxKey === key && SO.wx) return SO.wx;
  const H = "temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day";
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${S_.map(p => p.lat.toFixed(3)).join(",")}&longitude=${S_.map(p => p.lon.toFixed(3)).join(",")}&hourly=${H}&daily=sunrise,sunset&start_date=${ymd(day)}&end_date=${ymd(d2)}&timezone=Europe%2FParis${AROME}`;
  const altP = loadAlt(S_.map(p => p.lat.toFixed(3)).join(","), S_.map(p => p.lon.toFixed(3)).join(","), day, d2);
  const r = await fetch(url);
  if (r.status === 400) throw new Error("Pas encore de prévisions pour cette date (16 jours maximum).");
  if (!r.ok) throw new Error(r.status === 429 ? "Trop de demandes météo, réessaie dans une minute." : "Prévisions météo indisponibles pour l'instant.");
  let j = await r.json(); if (!Array.isArray(j)) j = [j]; j = j.map(arome);
  const alt = await altP;
  const t0 = omTime(j[0], j[0].hourly.time[0]);
  SO.wx = { S: S_, loc: j, t0, nH: j[0].hourly.time.length, step: P[P.length - 1].d / Math.max(1, S_.length - 1), alt: alt && alt.length === j.length ? alt : null };
  SO.wxKey = key;
  return SO.wx;
}
function wxAt(wx, d, t) {  // valeurs météo interpolées au point (distance d) et à l'heure t
  const li = clamp(Math.round(d / wx.step), 0, wx.loc.length - 1), h = wx.loc[li].hourly;
  const x = (t - wx.t0) / 3600e3; if (x < 0 || x > wx.nH - 1) return null;
  const i = Math.floor(x), f = x - i, i2 = Math.min(wx.nH - 1, i + 1), L = k => h[k][i] + ((h[k][i2] ?? h[k][i]) - h[k][i]) * f;
  const u = k => h.wind_speed_10m[k] * Math.sin(rad(h.wind_direction_10m[k])), v = k => h.wind_speed_10m[k] * Math.cos(rad(h.wind_direction_10m[k]));
  const U = u(i) + (u(i2) - u(i)) * f, V = v(i) + (v(i2) - v(i)) * f;
  const near = f < .5 ? i : i2, nxt = f > 0 ? i2 : i;  // pluie, risque et code météo : cumul de l'heure qui précède l'étiquette
  return { ws: L("wind_speed_10m"), wd: (deg(Math.atan2(U, V)) + 360) % 360, gust: L("wind_gusts_10m"), temp: L("temperature_2m"), app: L("apparent_temperature"),
    pp: h.precipitation_probability[nxt] ?? 0, mm: h.precipitation[nxt] ?? 0, code: h.weather_code[nxt], cloud: h.cloud_cover[near], uv: h.uv_index[near] ?? 0, day: h.is_day[near], li };
}
function sun(wx, date) {
  const d = wx.loc[0].daily, k = d.time.indexOf(ymd(date));
  return k < 0 ? null : { rise: new Date(omTime(wx.loc[0], d.sunrise[k])), set: new Date(omTime(wx.loc[0], d.sunset[k])) };
}

// ------------------------------------------------------------------ Simulation de la sortie
// ------------------------------------------------------------------ Modèle physique (puissance ↔ vitesse)
const PHY = { cda: .34, crr: .006, bike: 9.5, eta: .97, g: 9.81 };  // position mains sur les cocottes, routes bretonnes
const riderKg = () => +LS.get("bwWeight", 0) || 0;
const rhoAt = T => 1.225 * 288.15 / (273.15 + (T ?? 15));
function powerAt(v, M, gr, vw, rho) {  // v en m/s, gr = pente (fraction), vw = vent de face en m/s
  const th = Math.atan(gr), va = v + vw;
  return (M * PHY.g * (PHY.crr * Math.cos(th) + Math.sin(th)) * v + .5 * rho * PHY.cda * va * Math.abs(va) * v) / PHY.eta;
}
function speedFor(P, M, gr, vw, rho) { let lo = .5, hi = 25; for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (powerAt(m, M, gr, vw, rho) > P) hi = m; else lo = m; } return (lo + hi) / 2; }

function simulate(P, wx, start, v0, reverse) {
  const n = P.length, T = new Float64Array(n), Hd = new Float32Array(n), W = new Array(n);
  const idx = k => reverse ? n - 1 - k : k;
  let t = start.getTime(); T[idx(0)] = t;
  let face = 0, dos = 0, trav = 0, calme = 0, headSum = 0, dtSum = 0, rain = 0, ppMax = 0, gust = 0, uv = 0, tmin = 99, tmax = -99, amin = 99, codeMax = -1, U = 0, V = 0, dark = 0;
  let kj = 0, p4 = 0, tAll = 0;
  const total = P[n - 1].d, sn = wx ? sun(wx, start) : null;
  // puissance « de croisière » qui donne la vitesse prévue sur le plat sans vent ; on pousse un peu plus en montée, on récupère en descente
  const M = (riderKg() || 75) + PHY.bike, P0 = powerAt(v0 / 3.6, M, 0, 0, rhoAt(15));
  for (let k = 1; k < n; k++) {
    const p = P[idx(k)], q = P[idx(k - 1)], step = Math.abs(p.d - q.d), g = reverse ? -p.g : p.g, b = reverse ? (p.b + 180) % 360 : p.b;
    const w = wx ? wxAt(wx, p.d, t) : null; W[idx(k)] = w;
    const head = w ? w.ws * Math.cos(rad(w.wd - b)) : 0, gr = clamp(g, -25, 25) / 100;
    const Pt = gr > 0 ? P0 * (1 + Math.min(.25, 3 * gr)) : P0 * Math.max(0, 1 + 15 * gr);
    const v = clamp(speedFor(Pt, M, gr, head / 3.6 * .75, rhoAt(w ? w.temp : 15)), 1.9, 15.3);  // 7 à 55 km/h
    const dt = step / v; t += dt * 1000; T[idx(k)] = t; Hd[idx(k)] = head;
    kj += Pt * dt / 1000; p4 += Pt ** 4 * dt; tAll += dt;
    if (w) {
      const km = step / 1000, c = w.ws < 8 ? "calme" : head > w.ws * .5 ? "face" : head < -w.ws * .5 ? "dos" : "travers";
      if (c === "face") face += km; else if (c === "dos") dos += km; else if (c === "travers") trav += km; else calme += km;
      headSum += head * dt; dtSum += dt; rain += w.mm * dt / 3600; ppMax = Math.max(ppMax, w.pp); gust = Math.max(gust, w.gust); uv = Math.max(uv, w.uv);
      tmin = Math.min(tmin, w.temp); tmax = Math.max(tmax, w.temp); amin = Math.min(amin, w.app); codeMax = Math.max(codeMax, w.code);
      U += w.ws * Math.sin(rad(w.wd)) * dt; V += w.ws * Math.cos(rad(w.wd)) * dt;
      if (sn && (t < sn.rise.getTime() || t > sn.set.getTime())) dark += dt;
    }
  }
  const secs = (t - start.getTime()) / 1000, ok = wx && dtSum > 0;
  return { T, Hd, W, secs, end: new Date(t), ok, face, dos, trav, calme, total: total / 1000, head: ok ? headSum / dtSum : 0, rain, ppMax, gust, uv, tmin, tmax, amin, codeMax,
    ws: ok ? Math.hypot(U, V) / dtSum : 0, wd: ok ? (deg(Math.atan2(U, V)) + 360) % 360 : 0, dark, sun: sn,
    kj, avgP: kj * 1000 / Math.max(1, tAll), np: Math.pow(p4 / Math.max(1, tAll), .25), P0, M };
}
function penalty(r) {
  return Math.max(0, r.head) * 1.2 + Math.min(0, r.head) * .4 + r.rain * 6 + r.ppMax * .08 + r.dark / 60 * .25 + Math.max(0, 8 - r.amin) * 1.5 + Math.max(0, r.tmax - 28) * 1.5;
}

// ------------------------------------------------------------------ Réglages
function defSpeed() {
  const cut = Date.now() - 90 * 864e5, R = (S.all || []).filter(a => RIDE_TYPES.has(a.t) && !isIndoor(a) && a.dt.getTime() > cut && a.km >= 30 && a.mt > 0);
  const km = R.reduce((s, a) => s + a.km, 0), h = R.reduce((s, a) => s + a.mt, 0) / 3600;
  return h > 0 ? Math.round(km / h * 1.04 * 2) / 2 : 27;
}
function settings() {
  const s = LS.get("sortieSet", {}), now = new Date();
  let date = s.date && s.date >= ymd(now) ? s.date : null, hour = s.hour ?? 9;
  if (!date) { date = ymd(now); if (now.getHours() >= 15) { const t = new Date(now); t.setDate(t.getDate() + 1); date = ymd(t); } else hour = Math.max(hour, now.getHours() + 1); }
  return { date, hour, min: s.min ?? 0, speed: s.speed || defSpeed() };
}
const startOf = s => { const [y, m, d] = s.date.split("-").map(Number); return new Date(y, m - 1, d, s.hour, s.min); };

// ------------------------------------------------------------------ Affichage
let LEAF = null;  // un seul chargement : deux appels en même temps chargeaient Leaflet deux fois, et la 2e copie de window.L
// ne reconnaissait plus les objets de la 1re (« Bounds are not valid », tracés disparus)
function ensureLeaflet() { if (window.L) return Promise.resolve(); return LEAF || (LEAF = loadLeaflet().catch(e => { LEAF = null; throw e; })); }
async function loadLeaflet() {
  const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"; document.head.appendChild(css);
  await new Promise((ok, ko) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"; s.onload = ok; s.onerror = () => ko(new Error("Carte indisponible")); document.head.appendChild(s); });
}
function shell() {
  const box = $("sortie");
  if (box.dataset.ready) return;
  box.dataset.ready = 1;
  box.innerHTML = `<div class="grid">
    <section class="card span12" id="soLoad"></section>
    <div class="span12 sosub" id="soBody" hidden>
      <div class="grid">
        <section class="span12"><div class="tiles sotiles" id="soTiles"></div></section>
        <section class="card span12 soverdict" id="soVerdict"></section>
        <section class="card span8"><h2>Vent sur le parcours <span class="legend"><span><i style="background:${COL.face}"></i>face</span><span><i style="background:${COL.travers}"></i>côté</span><span><i style="background:${COL.dos}"></i>dos</span><span><i style="background:${COL.calme}"></i>faible</span></span></h2><div class="somapf" id="soMapF"></div><div id="soMap"></div><p class="note">Flèches : sens du vent prévu (à 10 m du sol, au guidon c'est souvent un peu moins, surtout entre les talus).</p></section>
        <section class="card span4"><h2>Meilleur créneau <small id="soBestInfo"></small></h2><div id="soBest"></div></section>
        <section class="card span12"><h2>Profil <small id="soProfInfo"></small></h2><div id="soProf"></div></section>
        <section class="card span12"><h2>Arrêts sur le parcours <small id="soStopInfo"></small></h2><div id="soStops"><p class="note">${window.Arrets ? "Recherche des points d'arrêt…" : "Points d'arrêt indisponibles : recharge la page, ou mets à jour ton navigateur."}</p></div></section>
        <section class="card span7"><h2>Montées <small id="soClimbInfo"></small></h2><div id="soClimbs"></div></section>
        <section class="card span5"><h2>Pratique</h2><div id="soTips"></div></section>
        <section class="card span12"><h2>Nutrition <small id="soNutInfo"></small></h2><div id="soNut"></div></section>
        <section class="card span12"><h2>Météo au fil de la sortie</h2><div id="soTimeline"></div></section>
      </div>
    </div>
    <section class="card span12" id="chain"></section>
  </div>`;
}
// écran sans parcours : une façon de choisir à la fois, la dernière utilisée est gardée (soMode, appareil seulement)
const MODES = [["loop", "Boucle face au vent"], ["ab", "D'un point à un autre"], ["redo", "Refaire une sortie ou GPX"]];
function renderLoad() {
  const r = SO.route, s = settings(), m0 = LS.get("soMode", "loop"), mode = MODES.some(([v]) => v === m0) ? m0 : "loop";
  $("soLoad").innerHTML = r ? `
    <div class="sohead"><div><div class="soname">${esc(r.name)}</div><div class="sosmall">${fmt(SO.P[SO.P.length - 1].d / 1000, 1)} km · ${fmt(gain(SO.P))} m D+${r.ev === "ign" ? " · altitude IGN" : ""}${r.src === "garmin" ? ` · ${cutNote()}` : ""}</div></div>
      <div class="soform">
        <label>Départ <input type="date" id="soDate" value="${s.date}" min="${ymd(new Date())}"></label>
        <label><select id="soHour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === s.hour ? "selected" : ""}>${h} h</option>`).join("")}</select></label>
        <label><select id="soMin">${[0, 15, 30, 45].map(m => `<option value="${m}" ${m === s.min ? "selected" : ""}>${pad(m)}</option>`).join("")}</select></label>
        <label>Vitesse sur le plat <input type="number" id="soSpeed" min="12" max="45" step="0.5" value="${s.speed}"> km/h</label>
        <label>Poids <input type="number" id="soKg" min="35" max="150" step="0.1" value="${riderKg() || ""}" placeholder="75"> kg</label>
      </div></div>
    <div class="sobar"><span class="sobarl">Envoyer sur ton GPS</span><button class="btn primary" id="soFit" title="Parcours FIT avec les points d'arrêt : alertes « À venir » sur le GPS Garmin">Pour Garmin (.fit)</button><button class="btn" id="soGpx">En GPX</button>
      <span class="sobarl">Autre parcours</span><button class="btn" id="soLoop" aria-pressed="${!!SO.genOpen}">Boucle face au vent</button><button class="btn" id="soABBtn" aria-pressed="${!!SO.abOpen}">D'un point à un autre</button><button class="btn" id="soPickBtn" aria-pressed="${!!SO.pickOpen}">Refaire une sortie</button><button class="btn" id="soChange">Importer un GPX</button></div>
    <p class="soerr" id="soErr"></p>
    ${altBar(r)}
    <div class="sogen" id="soAB" ${SO.abOpen ? "" : "hidden"}></div>
    <div class="sopick" id="soPick" ${SO.pickOpen ? "" : "hidden"}></div>
    <div class="sogen" id="soGen" ${SO.genOpen ? "" : "hidden"}></div>
    <input type="file" id="soFile" hidden>` : `
    <h2>Choisis ton parcours</h2>
    <div class="chips somode" role="group" aria-label="Façon de choisir le parcours">${MODES.map(([v, l]) => `<button class="chip" data-somode="${v}" aria-pressed="${v === mode}">${l}</button>`).join("")}</div>
    <p class="soerr" id="soErr"></p>
    ${mode === "ab" ? `<div class="soab0" id="soAB"></div>` : ""}
    ${mode === "redo" ? `<div class="sopick" id="soPick"></div>
    <label class="sodrop" id="soDrop"><input type="file" id="soFile"><b>Ou importe une trace GPX</b><span>Dans Garmin Connect : Entraînement et planification → Parcours → ouvre le parcours → ⋯ → Exporter au format GPX.</span></label>` : `<input type="file" id="soFile" hidden>`}
    ${mode === "loop" ? `<div class="sogen sogen0" id="soGen"></div>` : ""}`;
  const file = $("soFile");
  file.onchange = async () => { const f = file.files[0]; if (!f) return; try { setRoute(parseGPX(await f.text(), f.name)); } catch (e) { showErr(e.message); } };
  if ($("soChange")) $("soChange").onclick = () => file.click();
  if ($("soLoop")) $("soLoop").onclick = () => { SO.genOpen = !SO.genOpen; if (SO.genOpen) SO.pickOpen = SO.abOpen = false; renderLoad(); };
  if ($("soABBtn")) $("soABBtn").onclick = () => { SO.abOpen = !SO.abOpen; if (SO.abOpen) SO.pickOpen = SO.genOpen = false; renderLoad(); if (SO.abOpen) $("abA").focus(); };
  if ($("soPickBtn")) $("soPickBtn").onclick = () => { SO.pickOpen = !SO.pickOpen; if (SO.pickOpen) SO.genOpen = SO.abOpen = false; renderLoad(); if (SO.pickOpen) $("soPick").scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  document.querySelectorAll("#soLoad [data-somode]").forEach(b => b.onclick = () => { LS.set("soMode", b.dataset.somode); renderLoad(); if (b.dataset.somode === "ab") $("abA")?.focus(); });
  if ($("soAB") && !$("soAB").hidden) renderAB();
  if ($("soPick") && !$("soPick").hidden) renderPick();
  if ($("soGpx")) $("soGpx").onclick = exportGPX;
  if ($("soFit")) $("soFit").onclick = exportFIT;
  bindAlt();
  if ($("soGen") && !$("soGen").hidden) renderGen();
  const drop = $("soDrop");
  if (drop) { drop.ondragover = e => { e.preventDefault(); drop.classList.add("on"); }; drop.ondragleave = () => drop.classList.remove("on");
    drop.ondrop = async e => { e.preventDefault(); drop.classList.remove("on"); const f = e.dataTransfer.files[0]; if (f) try { setRoute(parseGPX(await f.text(), f.name)); } catch (er) { showErr(er.message); } }; }
  const save = () => { LS.set("sortieSet", { date: $("soDate").value, hour: +$("soHour").value, min: +$("soMin").value, speed: +$("soSpeed").value || defSpeed() }); compute(); };
  ["soDate", "soHour", "soMin", "soSpeed"].forEach(id => { if ($(id)) $(id).onchange = save; });
  if ($("soKg")) $("soKg").onchange = () => { const v = +$("soKg").value; LS.set("bwWeight", v >= 35 && v <= 150 ? v : null); compute(); };
}
// ------------------------------------------------------------------ Refaire une sortie Garmin
// Traces publiées (data/routes.json, complété par data/traces.json) : début et fin tronqués pour la confidentialité.
const cutNote = () => `début et fin tronqués de ${fmt(S.cfg.rayon_confidentialite_m ?? 400)} m (confidentialité)`;
const NOT_OUT = /whoosh|zwift|home ?trainer|rouvy/i;
const norm = t => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const monthOf = a => a.dt.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
async function routesData() {
  if (!SO.routes) SO.routes = getJSON("data/routes.json", {});
  return SO.routes;
}
function pickList(R) {
  return (S.all || []).filter(a => RIDE_TYPES.has(a.t) && !isIndoor(a) && !NOT_OUT.test(a.n || "") && ((R[a.id] && R[a.id].length > 1) || (S.traces && S.traces[a.id] && S.traces[a.id].length > 1)))
    .sort((a, b) => b.dt - a.dt);
}
async function renderPick() {
  const box = $("soPick"); if (!box || box.hidden) return;
  if (!SO.routesLoaded) box.innerHTML = `<p class="note">Chargement des sorties…</p>`;
  const R = await routesData(); SO.routesLoaded = true;
  if ($("soPick") !== box || box.hidden) return;
  const all = pickList(R), months = [...new Set(all.map(monthOf))], short = SO.pickShort !== false;
  // sorties de 20 km et plus des 2 dernières années dont le parcours n'est pas encore publié (récupéré 10 par heure)
  const cut = Date.now() - 730 * 864e5, todo = (S.all || []).filter(a => a.t === "Ride" && !isIndoor(a) && a.km >= 20 && a.dt.getTime() >= cut && !NOT_OUT.test(a.n || "") && !(a.id in R)).length;
  box.innerHTML = `<h3>Refaire une sortie Garmin</h3>
    <p class="sosmall">Sorties vélo dehors uniquement (ni home trainer ni MyWhoosh). Le ${cutNote()}.</p>
    <div class="soform pform"><input type="search" id="pQ" placeholder="Rechercher : nom, mois…" value="${esc(SO.pickQ || "")}" aria-label="Rechercher une sortie">
      <select id="pMonth" aria-label="Mois"><option value="">Tous les mois</option>${months.map(m => `<option ${m === SO.pickMonth ? "selected" : ""}>${esc(m)}</option>`).join("")}</select>
      <label class="pshort"><input type="checkbox" id="pShort" ${short ? "checked" : ""}> Masquer les trajets de moins de 30 min</label></div>
    <p class="note pcount" id="pCount"></p><div class="plist" id="pList"></div>`;
  const list = () => {  // seule la liste est redessinée : le champ de recherche garde le focus
    const q = norm(SO.pickQ || ""), mo = SO.pickMonth || "", sh = SO.pickShort !== false;
    const shown = all.filter(a => (!sh || a.mt >= 1800) && (!mo || monthOf(a) === mo) && (!q || norm(`${a.n} ${monthOf(a)} ${a.d.slice(0, 10)}`).includes(q)));
    $("pCount").textContent = `${shown.length} sortie${shown.length > 1 ? "s" : ""}${all.length > shown.length ? ` sur ${all.length}` : ""}${todo ? ` · ${todo} plus ancienne${todo > 1 ? "s" : ""} en cours de récupération (10 par heure)` : ""}`;
    $("pList").innerHTML = shown.map(a => `<button class="prow" data-aid="${a.id}"><span class="map">${traceSvg(R[a.id] || S.traces[a.id])}</span>
      <span class="ptx"><b>${esc(a.n || "Sortie")}</b><small>${a.dt.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</small></span>
      <span class="pst"><b>${fmt(a.km, 1)} km</b><small>${a.el ? `${fmt(a.el)} m D+ · ` : ""}${hfmt(a.mt)}</small></span></button>`).join("") || `<p class="note">Aucune sortie ne correspond.</p>`;
    $("pList").querySelectorAll("[data-aid]").forEach(b => b.onclick = () => { const a = all.find(x => String(x.id) === b.dataset.aid); if (!a) return;
      SO.pickOpen = false;
      setRoute({ name: `${a.n || "Sortie"} du ${a.dt.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}`, pts: (R[a.id] || S.traces[a.id]).map(p => [p[0], p[1], null]), src: "garmin", aid: a.id }); });
  };
  $("pQ").oninput = e => { SO.pickQ = e.target.value; clearTimeout(SO.pickT); SO.pickT = setTimeout(list, 120); };
  $("pMonth").onchange = e => { SO.pickMonth = e.target.value; list(); };
  $("pShort").onchange = e => { SO.pickShort = e.target.checked; list(); };
  list();
}
function showErr(m) { const e = $("soErr"); if (e) e.textContent = m; }
// D+ avec un seuil de 1 m (comme un GPS) : le RGE ALTI au mètre voit talus, fossés et ponts, chaque petit écart s'ajoutait
// (+9 % contre le baromètre de la montre ; avec le seuil, écart médian 3 %, 14 sorties, 29/10/2026)
const GAIN_H = 1;
function gain(P) { let g = 0, ref = P[0].e; for (const p of P) { if (p.e > ref + GAIN_H) { g += p.e - ref; ref = p.e; } else if (p.e < ref - GAIN_H) ref = p.e; } return g; }

// Changer de parcours plusieurs fois de suite : seul le dernier choix s'affiche (les calculs plus anciens sont abandonnés en route)
async function setRoute(r) {
  const seq = SO.routeSeq = (SO.routeSeq || 0) + 1, body = $("soBody");
  if (body) body.classList.add("sobusy");   // pas d'écran d'attente : l'ancienne analyse s'estompe le temps du calcul
  try {
    const fe = await fillElevation(r.pts); r.pts = fe.pts; r.ev = fe.src;
    if (seq !== SO.routeSeq) return;
    if (!LS.set("sortieRoute", r)) { r.pts = r.pts.filter((_, i) => i % 3 === 0 || i === r.pts.length - 1); LS.set("sortieRoute", r); }
    SO.route = r; SO.P = profile(r.pts); SO.climbs = climbs(SO.P); SO.wx = null;
    renderLoad(); $("soBody").hidden = false; compute();
  } catch (e) { if (seq === SO.routeSeq) showErr(e.message); }
  finally { if (seq === SO.routeSeq && body) body.classList.remove("sobusy"); }
}

async function compute() {
  if (!SO.P) return;
  const seq = SO.seq = (SO.seq || 0) + 1, P = SO.P, s = settings(), start = startOf(s);
  let wx = null, err = "";
  try { wx = await loadWx(P, start); } catch (e) { err = e.message; }
  if (seq !== SO.seq || P !== SO.P) return;   // parcours ou réglages changés pendant l'attente de la météo
  if (wx && wx.loc[0].hourly.temperature_2m.every(v => v == null)) { err = "Pas encore de prévisions pour cette date (16 jours maximum)."; wx = null; }
  const res = simulate(P, wx, start, s.speed, false);
  SO.res = res;
  const loop = dist([P[0].lat, P[0].lon], [P[P.length - 1].lat, P[P.length - 1].lon]) < 3000;
  const rev = wx && loop ? simulate(P, wx, start, s.speed, true) : null;
  // créneaux de départ de la journée
  const best = [];
  if (wx) for (let h = 6; h <= 19; h++) { const st = new Date(start); st.setHours(h, 0, 0, 0); if (st < Date.now() - 36e5) continue; const r = simulate(P, wx, st, s.speed, false); if (r.ok) best.push({ h, r, p: penalty(r) }); }
  res.conf = windAgree(rideWinds(P, res, wx) || []);
  renderTiles(res, err); renderVerdict(res, rev, best, err, s); renderBest(best, s);
  await renderMap(res, wx); if (seq !== SO.seq) return;
  renderProfile(res); renderClimbs(res); renderTips(res, wx); renderNutrition(res); renderTimeline(res, wx);
  // briefing de l'entraîneur (IA, à la demande) : lit l'analyse affichée au moment du clic (arrêts compris), jamais le nom ni le départ
  if (window.IA) IA.mount($("soVerdict"), { kind: "sortie", title: "Briefing de l'entraîneur", button: "Préparer le briefing",
    about: () => { const d = startOf(settings()); return `Briefing d'une sortie vélo à venir, pas encore faite : départ prévu ${IA.rel(d)} à ${IA.hh(d)}.`; },
    ctx: () => IA.textOf(["#soTiles", "#soVerdict", "#soClimbs", "#soTips", "#soNut", "#soStops .stadv"]) });
  // points d'arrêt (OpenStreetMap) : en dernier, la sortie s'affiche même si le service ne répond pas
  if (window.Arrets && SO.res === res) Arrets.update({ P, r: res, map: SO.map, nut: SO.nut, route: SO.route,
    onDone: () => { if (SO.res === res) { renderProfile(res); renderNutrition(res); renderMapF(); } }, onIcons: () => { if (SO.res === res) { renderProfile(res); renderMapF(); } } });
}

function renderTiles(r, err) {
  const sn = r.sun, late = sn && r.end > sn.set;
  const tile = (l, v, s, c) => `<div class="tile"><div class="l">${l}</div><div class="v"${c ? ` style="color:${c}"` : ""}>${v}</div><div class="s">${s}</div></div>`;
  $("soTiles").innerHTML = [
    tile("Distance", `${fmt(r.total, 1)}<small> km</small>`, `${fmt(gain(SO.P))} m D+ · ${fmt(r.total ? gain(SO.P) / r.total : 0)} m/km`),
    tile("Durée estimée", dur(r.secs), `arrivée vers ${hm(r.end)}${late ? " · après le coucher du soleil" : ""}`, late ? "var(--bad)" : null),
    r.ok ? tile("Vent", `${fmt(r.ws)}<small> km/h</small>`, `${vdu(r.wd)} · rafales ${fmt(r.gust)} km/h${r.conf ? ` · <span class="soconf ${r.conf.lvl}">${CONF_L[r.conf.lvl]}</span>` : ""}`) : tile("Vent", "–", err || "prévisions indisponibles"),
    r.ok ? tile("Vent de face", `${fmt(r.face / r.total * 100)}<small> %</small>`, `de dos ${fmt(r.dos / r.total * 100)} % · côté ${fmt(r.trav / r.total * 100)} %`, r.face / r.total > .4 ? "var(--bad)" : r.dos > r.face ? "var(--good)" : null) : "",
    r.ok ? tile("Températures", `${fmt(r.tmin)}–${fmt(r.tmax)}<small> °C</small>`, `ressenti mini ${fmt(r.amin)} °C`) : "",
    r.ok ? tile("Pluie", r.rain >= .2 ? `${fmt(r.rain, 1)}<small> mm</small>` : `${fmt(r.ppMax)}<small> %</small>`, r.rain >= .2 ? `risque max ${fmt(r.ppMax)} % · ${WMO(r.codeMax).toLowerCase()}` : `risque max · ${WMO(r.codeMax).toLowerCase()}`, r.rain >= 1 ? "#1e88e5" : null) : "",
  ].join("");
}
const CONF_L = { ok: "prévision fiable", mid: "à confirmer", low: "incertaine" };
function renderVerdict(r, rev, best, err, s) {
  const box = $("soVerdict");
  if (!r.ok) { box.innerHTML = `<p>${err || "Prévisions indisponibles."} Je peux quand même t'afficher le profil et les montées.</p>`; return; }
  const L = [];
  // où se trouve le vent de face
  const n = SO.P.length, parts = [0, 1, 2].map(k => { let s_ = 0, c = 0; for (let i = Math.floor(n * k / 3); i < Math.floor(n * (k + 1) / 3); i++) { s_ += r.Hd[i]; c++; } return s_ / Math.max(1, c); });
  const worst = parts.indexOf(Math.max(...parts)), names = ["le premier tiers", "le milieu", "le dernier tiers"];
  L.push(`Vent ${vdu(r.wd)} autour de ${fmt(r.ws)} km/h (rafales ${fmt(r.gust)}).` + (parts[worst] > 5 ? ` C'est dans ${names[worst]} de la sortie que tu l'auras le plus de face.` : " Peu gênant sur ce parcours."));
  if (r.conf) L.push(r.conf.txt);
  if (parts[2] > 6 && parts[0] < 0) L.push("Attention : retour vent de face, garde des forces.");
  else if (parts[0] > 6 && parts[2] < 0) L.push("Bonne configuration : vent de face à l'aller, retour poussé par le vent.");
  if (rev) { const a = r.face / r.total, b = rev.face / rev.total; if (b < a - .1 || (parts[2] > 6 && rev.head < r.head - 2)) L.push(`Dans l'autre sens, tu aurais ${fmt(b * 100)} % de vent de face au lieu de ${fmt(a * 100)} % : ça vaut le coup d'y penser.`); }
  if (r.rain >= 1) L.push(`Pluie attendue (${fmt(r.rain, 1)} mm sur la sortie) : garde-boue, veste, et chaîne à regraisser au retour.`);
  else if (r.ppMax >= 40) L.push(`Risque d'averse jusqu'à ${fmt(r.ppMax)} % : prends un coupe-vent.`);
  const bb = best.length ? best.reduce((a, b) => b.p < a.p ? b : a) : null, cur = best.find(b => b.h === s.hour);
  if (bb && cur && bb.h !== s.hour && cur.p - bb.p > 4) L.push(`Un départ à ${bb.h} h serait plus agréable (${bb.r.rain >= .5 ? `${fmt(bb.r.rain, 1)} mm de pluie, ` : ""}${fmt(bb.r.face / bb.r.total * 100)} % de vent de face).`);
  box.innerHTML = `<p>${L.join(" ")}</p>`;
}
function renderBest(best, s) {
  const box = $("soBest");
  if (!best.length) { box.innerHTML = `<p class="note">Choisis une date dans les 16 prochains jours.</p>`; $("soBestInfo").textContent = ""; return; }
  const mx = Math.max(...best.map(b => b.p)), mn = Math.min(...best.map(b => b.p));
  $("soBestInfo").textContent = new Date(startOf(s)).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric" });
  box.innerHTML = `<div class="sobest">${best.map(b => { const q = mx > mn ? 1 - (b.p - mn) / (mx - mn) : 1, col = q > .75 ? "var(--good)" : q > .45 ? "var(--warn)" : "var(--bad)";
    return `<button data-h="${b.h}" class="${b.h === s.hour ? "sel" : ""}" title="${b.h} h : vent de face ${fmt(b.r.face / b.r.total * 100)} %, pluie ${fmt(b.r.rain, 1)} mm, ${fmt(b.r.tmin)}-${fmt(b.r.tmax)} °C"><i style="height:${18 + q * 62}px;background:${col}"></i><span>${b.h}</span></button>`; }).join("")}</div>
    <p class="note">Plus la barre est haute, plus le créneau est agréable (vent, pluie, froid, nuit). Touche une heure pour la choisir.</p>`;
  box.querySelectorAll("[data-h]").forEach(b => b.onclick = () => { LS.set("sortieSet", { ...settings(), hour: +b.dataset.h, min: 0 }); renderLoad(); compute(); });
}

function arrowIcon(w) {
  const sz = 28;
  return L.divIcon({ className: "sowind", iconSize: [sz, sz + 14], iconAnchor: [sz / 2, sz / 2],
    html: `<svg viewBox="-17 -17 34 34" width="${sz}" height="${sz}" style="transform:rotate(${(w.wd + 180) % 360}deg)"><circle r="15" fill="#fff" stroke="#1e88e5" stroke-width="1.5" opacity=".92"/><path d="M0,-11 L7,5 L0,1 L-7,5 Z" fill="#1e88e5"/></svg><b>${fmt(w.ws)}</b>` });
}
async function renderMap(r, wx) {
  try { await ensureLeaflet(); } catch (e) { $("soMap").innerHTML = `<p class="note">Carte indisponible.</p>`; return; }
  if (SO.res !== r) return;   // un autre parcours a été choisi entre-temps
  if (!SO.map) {
    SO.map = L.map("soMap", { zoomControl: true, attributionControl: true });
    baseLayers(SO.map);
  }
  SO.layers.forEach(l => l.remove()); SO.layers = [];
  const P = SO.P, add = l => { l.addTo(SO.map); SO.layers.push(l); return l; };
  // tracé coloré par tronçons de 500 m selon le vent
  const seg = 20;
  add(L.polyline(P.map(p => [p.lat, p.lon]), { color: "#fff", weight: 8, opacity: .9 }));
  for (let i = 0; i < P.length - 1; i += seg) {
    const j = Math.min(P.length - 1, i + seg), mid = Math.floor((i + j) / 2), w = r.W[mid] || r.W[j];
    const c = !w ? "#fc4c02" : w.ws < 8 ? COL.calme : r.Hd[mid] > w.ws * .5 ? COL.face : r.Hd[mid] < -w.ws * .5 ? COL.dos : COL.travers;
    add(L.polyline(P.slice(i, j + 1).map(p => [p.lat, p.lon]), { color: c, weight: 5, opacity: 1, lineCap: "round" }));
  }
  // calques que l'on peut masquer (filtres au-dessus de la carte) : montées, vent, bornes kilométriques
  const F = mapF(), grp = k => { const g = L.layerGroup(); SO.layers.push(g); SO.grp[k] = g; if (F[k]) g.addTo(SO.map); return g; };
  SO.grp = {};
  const gc = grp("c"), gw = grp("w"), gk = grp("k");
  SO.climbs.forEach((c, k) => L.polyline(P.slice(c.lo, c.hi + 1).map(p => [p.lat, p.lon]), { color: c.col, weight: 3, opacity: .9, dashArray: "1 7" }).addTo(gc));
  SO.climbs.forEach((c, k) => L.marker([P[c.hi].lat, P[c.hi].lon], { icon: L.divIcon({ className: "soclimb", html: `<span style="background:${c.col}">${c.cat || "▲"}</span>`, iconSize: [22, 22], iconAnchor: [11, 11] }) }).bindTooltip(`Montée ${k + 1} · ${fmt(c.len / 1000, 1)} km à ${fmt(c.avg, 1)} %`).addTo(gc));
  // flèches de vent aux points météo, à l'heure de passage
  if (wx) wx.S.filter((_, i, a) => a.length <= 9 || i % Math.ceil(a.length / 9) === 0).forEach(p => { const k = Math.min(P.length - 1, Math.round(p.d / STEP)), w = r.W[k] || wxAt(wx, p.d, r.T[k]); if (w) L.marker([p.lat, p.lon], { icon: arrowIcon(w), interactive: false }).addTo(gw); });
  // bornes kilométriques (tous les 5, 10 ou 20 km selon la longueur), heure de passage au survol
  const km = P[P.length - 1].d / 1000, ev = km < 40 ? 5 : km <= 200 ? 10 : 20;
  for (let d = ev; d < km - ev / 3; d += ev) { const k = Math.min(P.length - 1, Math.round(d * 1000 / STEP)), q = P[k];
    L.marker([q.lat, q.lon], { icon: L.divIcon({ className: "sokm", html: `<b>${d}</b>`, iconSize: [30, 18], iconAnchor: [15, 9] }), zIndexOffset: 200 }).bindTooltip(`km ${d}${r.T[k] ? ` · passage vers ${hm(new Date(r.T[k]))}` : ""}`).addTo(gk); }
  renderMapF();
  add(L.circleMarker([P[0].lat, P[0].lon], { radius: 7, color: "#fff", weight: 3, fillColor: "#16a34a", fillOpacity: 1 }).bindTooltip("Départ"));
  add(L.circleMarker([P[P.length - 1].lat, P[P.length - 1].lon], { radius: 6, color: "#fff", weight: 3, fillColor: "#222226", fillOpacity: 1 }).bindTooltip("Arrivée"));
  SO.hover = add(L.circleMarker([P[0].lat, P[0].lon], { radius: 7, color: "#fff", weight: 3, fillColor: "#fc4c02", opacity: 0, fillOpacity: 0 }));
  // cadrage sur le nouveau parcours, refait une fois la mise en page terminée (carte qui vient d'apparaître ou de changer de taille)
  const bounds = L.latLngBounds(P.map(p => [p.lat, p.lon])), frame = () => { if (SO.P !== P) return; SO.map.invalidateSize(); SO.map.fitBounds(bounds, { padding: [24, 24] }); };
  frame(); requestAnimationFrame(frame); setTimeout(frame, 120);
}

// Filtres au-dessus de la carte : quels arrêts (aucun, conseillés, cochés « GPS », tous), puis montées, vent, bornes km
function renderMapF() {
  const box = $("soMapF"); if (!box || !SO.P) return;
  const F = mapF(), A = window.Arrets && Arrets.mapState ? Arrets.mapState() : null, nC = (SO.climbs || []).length;
  const ch = (attr, on, txt, n, dis) => `<button type="button" class="chip" ${attr} aria-pressed="${!!on}"${dis ? " disabled" : ""}>${txt}${n != null ? ` <small>${n}</small>` : ""}</button>`;
  const modes = [["none", "Aucun"], ["adv", "Conseillés"], ["gps", "Mes choix"], ["all", "Tous"]];
  box.innerHTML = `${A ? `<div class="chips" role="group" aria-label="Arrêts sur la carte"><span class="somapl">Arrêts</span>${modes.map(([m, l]) => ch(`data-ms="${m}"`, A.mode === m, l, m === "none" ? null : A.n[m])).join("")}</div>
    ${A.mode === "all" && A.cats.length ? `<div class="chips somapc" role="group" aria-label="Catégories sur la carte">${A.cats.map(c => `<button type="button" class="chip" data-mc="${c.k}" aria-pressed="${c.on}" style="--c:${c.col}">${c.ic} ${c.l} <small>${c.n}</small></button>`).join("")}</div>` : ""}` : ""}
    <div class="chips" role="group" aria-label="Calques de la carte"><span class="somapl">Afficher</span>${ch('data-ml="c"', F.c, "Montées", nC, !nC)}${ch('data-ml="w"', F.w, "Vent", null, !SO.res || !SO.res.ok)}${ch('data-ml="k"', F.k, "Bornes km")}</div>`;
  box.querySelectorAll("[data-ms]").forEach(b => b.onclick = () => Arrets.setMode(b.dataset.ms));
  box.querySelectorAll("[data-mc]").forEach(b => b.onclick = () => Arrets.toggleCat(b.dataset.mc));
  box.querySelectorAll("[data-ml]").forEach(b => b.onclick = () => { const k = b.dataset.ml, f = LS.get(K_MAPF, {}); f[k] = !mapF()[k]; LS.set(K_MAPF, f);
    const g = SO.grp[k]; if (g && SO.map) { if (f[k]) g.addTo(SO.map); else g.remove(); } renderMapF(); });
}
function renderProfile(r) {
  const IC = window.Arrets ? Arrets.icons() : [];
  const P = SO.P, box = $("soProf"), Wd = Math.max(320, box.clientWidth || 800), H = IC.length ? 210 : 190, pl = 34, pr = 8, pt = IC.length ? 30 : 10, pb = 34;
  const total = P[P.length - 1].d, emin = Math.min(...P.map(p => p.e)), emax = Math.max(...P.map(p => p.e));
  const lo = Math.floor((emin - 5) / 10) * 10, hi = Math.max(lo + 40, Math.ceil((emax + 5) / 10) * 10);
  const X = d => pl + d / total * (Wd - pl - pr), Y = e => pt + (1 - (e - lo) / (hi - lo)) * (H - pt - pb);
  const step = Math.max(1, Math.floor(P.length / 600)), pts = P.filter((_, i) => i % step === 0 || i === P.length - 1);
  const area = `M${X(0)},${Y(lo)}` + pts.map(p => `L${X(p.d).toFixed(1)},${Y(p.e).toFixed(1)}`).join("") + `L${X(total)},${Y(lo)}Z`;
  const cl = SO.climbs.map((c, k) => { const ps = P.slice(c.lo, c.hi + 1).filter((_, i) => i % step === 0); return `<path d="M${X(P[c.lo].d)},${Y(lo)}${ps.map(p => `L${X(p.d).toFixed(1)},${Y(p.e).toFixed(1)}`).join("")}L${X(P[c.hi].d)},${Y(P[c.hi].e)}L${X(P[c.hi].d)},${Y(lo)}Z" fill="${c.col}" opacity=".75"/><text x="${X((P[c.lo].d + P[c.hi].d) / 2)}" y="${Y(P[c.hi].e) - 5}" text-anchor="middle" class="socl">${k + 1}</text>`; }).join("");
  const yt = ticks(lo, hi, 4).map(v => `<line x1="${pl}" x2="${Wd - pr}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pl - 5}" y="${Y(v) + 4}" text-anchor="end" class="ax">${v}</text>`).join("");
  const kmT = ticks(0, total / 1000, Wd < 500 ? 4 : 8).map(v => `<text x="${X(v * 1000)}" y="${H - pb + 13}" text-anchor="middle" class="ax">${v}</text>`).join("");
  let strip = "";
  if (r.ok) { const sg = 20; for (let i = 0; i < P.length - 1; i += sg) { const j = Math.min(P.length - 1, i + sg), m = Math.floor((i + j) / 2), w = r.W[m]; if (!w) continue; const c = w.ws < 8 ? COL.calme : r.Hd[m] > w.ws * .5 ? COL.face : r.Hd[m] < -w.ws * .5 ? COL.dos : COL.travers; strip += `<rect x="${X(P[i].d)}" y="${H - 14}" width="${Math.max(.5, X(P[j].d) - X(P[i].d) + .3)}" height="8" fill="${c}"/>`; } }
  // arrêts : petites icônes à leur distance (les arrêts conseillés passent devant)
  let ics = "", lastX = -99;
  IC.filter(i => !i.adv).sort((a, b) => a.d - b.d).concat(IC.filter(i => i.adv)).forEach(i => { const x = X(i.d);
    if (!i.adv && x - lastX < 12) return; if (!i.adv) lastX = x;
    const e = P[Math.min(P.length - 1, Math.round(i.d / STEP))].e;
    ics += `<g class="soic${i.adv ? " adv" : ""}"><title>${esc(i.name)}</title><line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${i.adv ? 23 : 21}" y2="${Y(e).toFixed(1)}"/><text x="${x.toFixed(1)}" y="${i.adv ? 19 : 17}" text-anchor="middle">${i.ic}</text></g>`; });
  box.innerHTML = `<svg viewBox="0 0 ${Wd} ${H}" width="100%" height="${H}" class="soprof">${yt}${ics}<path d="${area}" fill="var(--accent-soft)" stroke="none"/>${cl}<path d="${pts.map((p, i) => `${i ? "L" : "M"}${X(p.d).toFixed(1)},${Y(p.e).toFixed(1)}`).join("")}" fill="none" stroke="var(--accent)" stroke-width="2"/>${kmT}${strip}<line id="soCur" y1="${pt}" y2="${H - pb}" stroke="var(--ink)" stroke-width="1" opacity="0"/><rect x="${pl}" y="0" width="${Wd - pl - pr}" height="${H}" fill="transparent" id="soHit"/></svg>`;
  $("soProfInfo").textContent = `${fmt(emin)}–${fmt(emax)} m · bande du bas : vent`;
  const hit = $("soHit"), cur = $("soCur");
  const move = ev => {
    const rc = hit.getBoundingClientRect(), x = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - rc.left) / rc.width;
    const d = clamp(x, 0, 1) * total, k = Math.min(P.length - 1, Math.round(d / STEP)), p = P[k], w = r.W[k];
    cur.setAttribute("x1", X(d)); cur.setAttribute("x2", X(d)); cur.setAttribute("opacity", ".5");
    if (SO.hover) { SO.hover.setLatLng([p.lat, p.lon]); SO.hover.setStyle({ opacity: 1, fillOpacity: 1 }); }
    showTip(ev.touches ? ev.touches[0] : ev, `<b>km ${fmt(d / 1000, 1)}</b> · ${fmt(p.e)} m · ${fmt(p.g, 1)} %<br>passage vers ${hm(new Date(r.T[k]))}${w ? `<br>${fmt(w.temp)} °C · vent ${vdu(w.wd)} ${fmt(w.ws)} km/h${w.ws >= 8 ? ` (${r.Hd[k] > w.ws * .5 ? "de face" : r.Hd[k] < -w.ws * .5 ? "de dos" : "de côté"})` : ""}${w.pp >= 20 ? `<br>pluie ${fmt(w.pp)} %` : ""}` : ""}`);
  };
  hit.onmousemove = move; hit.ontouchmove = e => { move(e); e.preventDefault(); }; hit.ontouchstart = move;
  hit.onmouseleave = hit.ontouchend = () => { hideTip(); cur.setAttribute("opacity", "0"); if (SO.hover) SO.hover.setStyle({ opacity: 0, fillOpacity: 0 }); };
}
function renderClimbs(r) {
  const C = SO.climbs, P = SO.P;
  const cats = C.filter(c => c.cat).length;
  $("soClimbInfo").textContent = C.length ? `${C.length} montée${C.length > 1 ? "s" : ""}${cats ? `, dont ${cats} classée${cats > 1 ? "s" : ""}` : ""}` : "";
  if (!C.length) { $("soClimbs").innerHTML = `<p class="note">Pas de vraie montée sur ce parcours (aucune côte de plus de 300 m à 3 % et 20 m de dénivelé).</p>`; return; }
  $("soClimbs").innerHTML = `<table class="sotab"><thead><tr><th></th><th>km</th><th>Longueur</th><th>D+</th><th>Pente</th><th>Max</th><th>Passage</th></tr></thead><tbody>${C.map((c, k) => { const m = Math.floor((c.lo + c.hi) / 2), w = r.W[m], hd = r.Hd[m];
    return `<tr><td><span class="socat" style="background:${c.col}">${c.cat ? (c.cat === "HC" ? "HC" : "Cat " + c.cat) : "Côte"}</span></td><td>${fmt(P[c.lo].d / 1000, 1)}</td><td>${c.len >= 1000 ? fmt(c.len / 1000, 1) + " km" : fmt(c.len) + " m"}</td><td>${fmt(c.gain)} m</td><td><b>${fmt(c.avg, 1)} %</b></td><td>${fmt(c.max, 1)} %</td><td>${hm(new Date(r.T[c.lo]))}${w && w.ws >= 8 ? `<small>${hd > w.ws * .5 ? "vent de face" : hd < -w.ws * .5 ? "vent de dos" : "vent de côté"}</small>` : ""}</td></tr>`; }).join("")}</tbody></table>
    <p class="note">Catégories façon Strava (longueur × pente). Pente max mesurée sur 100 m, profil lissé : les vrais murs peuvent être un peu plus raides.</p>`;
}
function renderTips(r, wx) {
  const T = [];
  if (r.ok) {
    const wet = r.rain >= .5 || r.ppMax >= 50, E = window.Equip;
    if (E) {
      T.push(["Tenue", `${E.wearLine({ tmin: r.tmin, tmax: r.tmax, wind: r.ws, speed: settings().speed, rain: r.rain, pp: r.ppMax })}
        <span class="sokit">Après la sortie : <button type="button" class="sokitb" data-kit="cold">j'ai eu froid</button> <button type="button" class="sokitb" data-kit="hot">j'ai eu trop chaud</button></span>`]);
      const w = E.tyreWidth();
      T.push(["Pneus", `${E.tyreLine(riderKg(), w, r.rain >= .5)} <select id="soTyre" aria-label="Largeur des pneus">${E.TYRE.widths.map(x => `<option value="${x}"${x === w ? " selected" : ""}>${x} mm</option>`).join("")}</select>
        <span class="sokit">À l'usage : <button type="button" class="sokitb" data-pb="up">plus gonflé</button> <button type="button" class="sokitb" data-pb="down">moins gonflé</button></span>`]);
    } else T.push(["Tenue", wet ? "Veste de pluie et garde-boue." : "Prévisions sans conseil de tenue."]);
    if (r.sun) { const late = r.end > r.sun.set, dusk = r.end > new Date(r.sun.set.getTime() - 1800e3); T.push(["Soleil", `Lever ${hm(r.sun.rise)}, coucher ${hm(r.sun.set)}.${late ? " Tu rentres de nuit : éclairage avant et arrière obligatoires." : dusk ? " Arrivée proche du coucher : prends tes lumières." : ""}${r.uv >= 5 ? ` UV jusqu'à ${fmt(r.uv)} : crème solaire.` : ""}`]); }
    if (r.gust >= 50) T.push(["Rafales", `Jusqu'à ${fmt(r.gust)} km/h : prudence dans les descentes et sur les zones dégagées.`]);
  }
  try { const st = window.Chain?.status?.(); if (st && st.km != null) { const after = st.km + r.total; T.push(["Chaîne", r.rain >= .5 ? "Sortie humide : nettoie et regraisse la chaîne en rentrant (Squirt)." : after >= st.lim ? `Avec cette sortie tu seras à ${fmt(after)} km depuis le graissage (rappel à ${st.lim}) : graisse-la la veille.` : `${fmt(after)} km sur la chaîne après cette sortie, ça passe.`]); } } catch (e) {}
  $("soTips").innerHTML = T.length ? `<dl class="sotips">${T.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` : `<p class="note">Les conseils apparaissent avec les prévisions.</p>`;
  const box = $("soTips");
  box.querySelectorAll("[data-kit]").forEach(b => b.onclick = () => { window.Equip.setBias(b.dataset.kit === "cold"); renderTips(r, wx); });
  box.querySelectorAll("[data-pb]").forEach(b => b.onclick = () => { window.Equip.setPBias(b.dataset.pb === "up"); renderTips(r, wx); });
  const ty = $("soTyre"); if (ty) ty.onchange = () => { try { localStorage.setItem(window.Equip.TYRE.key, JSON.stringify(+ty.value)); } catch (e) {} renderTips(r, wx); };
}
// ------------------------------------------------------------------ Nutrition
// Ce que Nathan emporte vraiment : 1 bidon de 850 ml avec 140 g de poudre au plus, l'autre à l'eau ; 6 produits en poche au plus ;
// le reste s'achète à l'arrêt ravito. Glucides par unité : étiquettes Decathlon, valeurs moyennes pour les achats (à corriger si besoin).
const BIDON = .85, POCHE = 6, ULTRA_H = 6;
const NUT_POW = { name: "boisson 1:0,8 CMA CGM", max: 140, step: 10, cho: .95 };  // g de poudre ; ≈ 95 % de glucides
const NUT = [
  { id: "pate", one: "pâte de fruits", many: "pâtes de fruits", g: 20, at: "poche" },
  { id: "gel", one: "gel 1:0,8", many: "gels 1:0,8", g: 45, at: "poche" },
  { id: "sach", one: "sachet de boisson", many: "sachets de boisson", g: 90, at: "remplissage" },
  { id: "coca", one: "Coca 33 cl", many: "Coca 33 cl", g: 35, at: "ravito" },
  { id: "pain", one: "pain au chocolat", many: "pains au chocolat", g: 30, at: "ravito" },
  { id: "ban", one: "banane", many: "bananes", g: 25, at: "ravito" },
];
const NUTI = Object.fromEntries(NUT.map(n => [n.id, n]));
const nutQty = (n, id) => `${n} ${n > 1 ? NUTI[id].many : NUTI[id].one}`;
const nutG = c => Math.round((c.pow || 0) * NUT_POW.cho) + NUT.reduce((t, n) => t + (c[n.id] || 0) * n.g, 0);
const nutPocket = c => (c.pate || 0) + (c.gel || 0);
// proposition : le bidon d'abord, puis les poches (6 au plus, pâtes de fruits tant que ça suffit, sinon gels),
// puis les achats au ravito s'il y a un commerce sur la route, puis (ultra seulement) des sachets pour les remplissages
function nutSuggest(target, o) {
  const c = { pow: 0 }; NUT.forEach(n => c[n.id] = 0);
  if (target <= 0) return c;
  c.pow = Math.min(NUT_POW.max, Math.ceil(target / NUT_POW.cho / NUT_POW.step) * NUT_POW.step);
  let rem = target - nutG(c);
  if (rem > 10) { c.gel = Math.min(POCHE, Math.ceil(rem / NUTI.gel.g));
    while (c.gel > 0 && (c.gel - 1) * NUTI.gel.g + (c.pate + 1) * NUTI.pate.g >= rem) { c.gel--; c.pate++; } }
  rem = target - nutG(c);
  for (let k = 0; rem > 10 && o.shop && k < 4; k++) { const id = k % 2 ? "pain" : "coca"; c[id]++; rem -= NUTI[id].g; }
  while (rem > 10 && o.h >= ULTRA_H && c.sach < o.refills) { c.sach++; rem -= NUTI.sach.g; }
  return c;
}
// déroulé : poches réparties de 40 min à 20 min de l'arrivée (pâtes de fruits d'abord, gels pour la fin), achats mangés à l'arrêt ravito
function nutSchedule(c, h) {
  const items = [...Array(c.pate || 0).fill("pate"), ...Array(c.gel || 0).fill("gel")], n = items.length, a = 40, b = Math.max(a, h * 60 - 20);
  return items.map((id, i) => ({ m: Math.round(n > 1 ? a + i * (b - a) / (n - 1) : Math.min(b, (a + b) / 2)), id }));
}
function nutAnswer(c, target, shop) {
  const got = nutG(c), miss = target - got, pk = nutPocket(c);
  const over = pk > POCHE ? ` Attention : ${pk} produits en poche, tu en tiens ${POCHE} au plus.` : "";
  if (target <= 0) return "Sortie courte : de l'eau suffit, rien à manger." + over;
  if (miss <= 10) return `✓ Ta sélection apporte ${fmt(got)} g de glucides pour ${fmt(target)} g visés.` + over;
  const fix = pk < POCHE ? `ajoute ${Math.min(POCHE - pk, Math.ceil(miss / NUTI.gel.g))} gel${miss > NUTI.gel.g ? "s" : ""}` : shop ? `achète de quoi manger à ${esc(shop.p.name)} (km ${fmt(shop.p.km)})` : "prévois un arrêt pour acheter de quoi manger";
  return `Ta sélection apporte ${fmt(got)} g de glucides sur ${fmt(target)} g visés : il manque ${fmt(miss)} g, ${fix}.` + over;
}
function renderNutrition(r) {
  const box = $("soNut"); if (!box) return;
  const ftp = (window.Plan && Plan.ftp && Plan.ftp()) || 0, kg = riderKg(), h = r.secs / 3600, P = SO.P;
  const IF = ftp ? r.np / ftp : null, x = IF ?? .7;
  const kcal = r.kj / (4.184 * .24);                          // rendement humain ≈ 24 %
  const choFrac = clamp(.35 + (x - .5) * 1.5, .3, .95);       // part des glucides dans l'énergie selon l'intensité
  const burn = kcal * choFrac / 4 / h;                        // g de glucides brûlés par heure
  const lvl = clamp((x - .6) / .2, 0, 1);
  let rate = h < 1.25 ? 0 : h < 2 ? 30 : h < 3 ? 45 + 15 * lvl : 60 + 30 * lvl;
  rate = Math.round(Math.max(Math.min(rate, burn), h >= 3 ? 45 : 0) / 5) * 5;  // jamais plus que ce qu'on brûle, mais au moins 45 g/h au-delà de 3 h
  const tAvg = r.ok ? (r.tmin + r.tmax) / 2 : 15;
  const drink = Math.round(clamp(.4 + .03 * (tAvg - 10) + .5 * (x - .6), .35, 1.3) * .8 * 20) / 20;  // L/h (≈ 80 % de la sueur)
  const na = Math.round(drink * (tAvg > 25 ? 700 : 500) / 50) * 50;                                 // mg de sodium par heure
  const water = drink * h, carbs = Math.round(rate * h), cap = 2 * BIDON;
  const kmAt = tt => { let k = 0; while (k < P.length - 1 && r.T[k] < tt) k++; return P[k].d / 1000; };
  const t0 = r.T[0], rows = [];
  const refillT = []; for (let k = 1; k * cap < water; k++) refillT.push(t0 + k * cap / drink * 3600e3);
  // arrêts conseillés (carte Arrêts) : où remplir les bidons, où acheter à manger
  const adv = window.Arrets ? Arrets.advice() : [], advW = adv.filter(a => /eau/.test(a.role));
  const shop = adv.find(a => /ravito/.test(a.role)) || adv.find(a => a.p.cat === "ravito");
  // sélection : proposée, puis réglée à la main (+/−), gardée par parcours
  const key = `${SO.route ? SO.route.name : ""}|${Math.round(r.total)}`, saved = LS.get("soNutSel", null);
  const auto = nutSuggest(carbs, { h, shop: !!shop, refills: refillT.length });
  const c = saved && saved.key === key && saved.c ? { ...auto, ...saved.c } : auto;
  nutSchedule(c, h).forEach(e => { const tt = t0 + e.m * 6e4; rows.push({ t: new Date(tt), km: kmAt(tt), what: `${nutQty(1, e.id)} <small>≈ ${NUTI[e.id].g} g</small>` }); });
  const buy = ["coca", "pain", "ban"].filter(id => c[id]);
  if (buy.length) { const g = buy.reduce((t, id) => t + c[id] * NUTI[id].g, 0), tt = shop ? shop.p.t0 : new Date(t0 + h * .55 * 3600e3);
    rows.push({ t: tt, km: shop ? shop.p.km : kmAt(+tt), what: `<b>Acheter et manger</b> : ${buy.map(id => nutQty(c[id], id)).join(" + ")} <small>≈ ${g} g${shop ? ` → ${esc(shop.p.name)}` : " (pas encore de commerce trouvé sur le parcours)"}</small>`, buy: 1 }); }
  refillT.forEach((tt, k) => { const sa = Math.floor((c.sach || 0) / refillT.length) + (k < (c.sach || 0) % refillT.length ? 1 : 0);
    rows.push({ t: new Date(tt), km: kmAt(tt), what: `<b>Remplir les bidons</b>${sa ? ` + ${nutQty(sa, "sach")}` : " d'eau"} <small>(${fmt((k + 1) * cap, 1)} L bus)</small>`, water: 1 }); });
  rows.forEach(rw => { if (!rw.water) return; const a = advW.find(a => Math.abs(a.p.t0 - rw.t) < 50 * 6e4); if (a) rw.what += `<small>→ ${esc(a.p.name)}, km ${fmt(a.p.km)} (${hm(a.p.t0)})</small>`; });
  if (!rows.some(rw => rw.water)) advW.forEach(a => rows.push({ t: a.p.t0, km: a.p.km, what: `<b>Arrêt eau conseillé</b><small>${esc(a.p.name)}</small>`, water: 1 }));
  SO.nut = { drink, rate, water, cap, h };
  rows.sort((a, b) => a.t - b.t);
  const pk = nutPocket(c), got = nutG(c);
  // menu : bidon, poches, remplissages (s'il y en a), achats au ravito
  const line = (id, label, n, g, sub) => `<tr><td>${label}${sub ? `<small>${sub}</small>` : ""}</td><td class="nq"><button type="button" class="nb" data-nut="${id}" data-d="-1" aria-label="moins" ${n ? "" : "disabled"}>−</button><b>${n}</b><button type="button" class="nb" data-nut="${id}" data-d="1" aria-label="plus">+</button></td><td>${fmt(g)} g</td></tr>`;
  const grp = (t, html) => html ? `<tr class="ng"><td colspan="3">${t}</td></tr>${html}` : "";
  const menu = rate ? `<table class="sotab nutmenu"><tbody>
      ${grp("Bidon de 850 ml (l'autre à l'eau)", line("pow", `${NUT_POW.name}`, c.pow, c.pow * NUT_POW.cho, `g de poudre, ${NUT_POW.max} au plus`).replace(`<b>${c.pow}</b>`, `<b>${c.pow} g</b>`))}
      ${grp(`Poches : ${pk} / ${POCHE}`, ["pate", "gel"].map(id => line(id, NUTI[id].one, c[id], c[id] * NUTI[id].g, `${NUTI[id].g} g`)).join(""))}
      ${refillT.length && (h >= ULTRA_H || c.sach) ? grp("Pour les remplissages (ultra)", line("sach", NUTI.sach.one, c.sach, c.sach * NUTI.sach.g, `${NUTI.sach.g} g`)) : ""}
      ${grp(shop ? `Au ravito : ${esc(shop.p.name)}, km ${fmt(shop.p.km)} (${hm(shop.p.t0)})` : "À acheter en route", ["coca", "pain", "ban"].map(id => line(id, NUTI[id].one, c[id], c[id] * NUTI[id].g, `≈ ${NUTI[id].g} g`)).join(""))}
    </tbody></table>
    <div class="nutbar${got >= carbs - 10 ? " ok" : ""}"><i style="width:${Math.min(100, carbs ? got / carbs * 100 : 100).toFixed(0)}%"></i></div>
    <p class="note">${fmt(got)} / ${fmt(carbs)} g · ${pk > POCHE ? `<b class="nwarn">${pk} produits en poche</b>` : `${pk} produit${pk > 1 ? "s" : ""} en poche`}${saved && saved.key === key ? ` · <button type="button" class="nreset" id="nutAuto">revenir à la proposition</button>` : ""}</p>` : "";
  $("soNutInfo").textContent = `${fmt(kcal)} kcal${ftp ? ` · intensité ${Math.round(x * 100)} % FTP` : ""}`;
  const tile = (l, v, s_) => `<div class="tile"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s_}</div></div>`;
  box.innerHTML = `<div class="tiles sotiles nuttiles">
      ${tile("Dépense", `${fmt(kcal)}<small> kcal</small>`, `${fmt(r.kj)} kJ · ${fmt(r.avgP)} W moyens`)}
      ${tile("Intensité", ftp ? `${Math.round(x * 100)}<small> % FTP</small>` : "–", ftp ? `≈ ${fmt(r.np)} W normalisés (FTP ${ftp} W)` : "FTP inconnue")}
      ${tile("Glucides", rate ? `${rate}<small> g/h</small>` : "0", rate ? `${fmt(carbs)} g au total` : "sortie courte : l'eau suffit")}
      ${tile("Boire", `${fmt(drink * 1000)}<small> ml/h</small>`, `${fmt(water, 1)} L · ${Math.ceil(water / BIDON)} bidon${Math.ceil(water / BIDON) > 1 ? "s" : ""}`)}
      ${tile("Sel", `${na}<small> mg/h</small>`, tAvg > 25 ? "chaleur : pastilles d'électrolytes" : "boisson iso ou pastille")}
      ${tile("Brûlés", `${fmt(burn)}<small> g/h</small>`, `glucides utilisés (${Math.round(choFrac * 100)} % de l'énergie)`)}
    </div>
    <div class="nutgrid">
      <div><h3>Avant</h3><p>${h >= 2 ? (kg ? `Repas 2 à 3 h avant avec environ <b>${Math.round(kg * (h >= 3 ? 2 : 1.2) / 10) * 10} g de glucides</b> (pâtes, riz, pain, flocons d'avoine), peu de fibres et de graisses.` : "Repas riche en glucides 2 à 3 h avant (indique ton poids pour la quantité).") : "Un repas normal ou une collation 1 à 2 h avant suffit."}${h >= 4 ? " La veille, un dîner riche en glucides." : ""}</p>
        <h3>Après</h3><p>${h >= 2 ? `Dans l'heure : ${kg ? `environ <b>${Math.round(kg / 5) * 5} g de glucides</b>` : "des glucides"} et 20 à 25 g de protéines, plus ${fmt(Math.max(.5, water * .5), 1)} L à boire dans les heures qui suivent.` : "Un repas normal."}</p></div>
      <div><h3>Ce que tu prends</h3><p class="nutans">${nutAnswer(c, rate ? carbs : 0, shop)}</p>${menu}
        <h3>Pendant</h3>${rows.length ? `<table class="sotab nuttab"><tbody>${rows.map(rw => `<tr${rw.water ? ' class="w"' : ""}><td>${hm(rw.t)}</td><td>km ${fmt(rw.km)}</td><td>${rw.what}</td></tr>`).join("")}</tbody></table>` : "<p>Pas besoin de manger : boire régulièrement suffit.</p>"}
        ${c.pow ? `<p class="note">Bidon de boisson (${c.pow} g de poudre, ≈ ${fmt(c.pow * NUT_POW.cho)} g de glucides) : bois-le en alternant avec l'eau${refillT.length ? ", fini avant le premier remplissage" : ""}.</p>` : ""}</div>
    </div>
    <p class="note">Calcul à partir d'un modèle physique (poids ${kg ? fmt(kg, 1) + " kg" : "75 kg par défaut"} + vélo, pente, vent prévu, vitesse visée). Au-delà de 60 g/h, entraîne ton estomac à l'entraînement avant le jour J.</p>`;
  const save = nc => { LS.set("soNutSel", { key, c: nc }); renderNutrition(r); };
  box.querySelectorAll("[data-nut]").forEach(bt => bt.onclick = () => { const id = bt.dataset.nut, st = id === "pow" ? NUT_POW.step : 1;
    const v = clamp((c[id] || 0) + st * +bt.dataset.d, 0, id === "pow" ? NUT_POW.max : 20); save({ ...c, [id]: v }); });
  const ra = $("nutAuto"); if (ra) ra.onclick = () => { try { localStorage.removeItem("soNutSel"); } catch (e) {} renderNutrition(r); };
}
function renderTimeline(r, wx) {
  if (!r.ok) { $("soTimeline").innerHTML = `<p class="note">Pas de prévisions pour ce départ.</p>`; return; }
  const P = SO.P, rows = []; let next = r.T[0];
  for (let k = 0; k < P.length; k++) { if (r.T[k] >= next || k === P.length - 1) { const w = r.W[k] || r.W[k + 1]; if (w) rows.push({ k, t: new Date(r.T[k]), w }); next = r.T[k] + (r.secs > 4 * 3600 ? 45 : 30) * 60e3; } }
  $("soTimeline").innerHTML = `<div class="sotl">${rows.map(({ k, t, w }) => { const hd = r.Hd[k], c = w.ws < 8 ? COL.calme : hd > w.ws * .5 ? COL.face : hd < -w.ws * .5 ? COL.dos : COL.travers;
    return `<div class="sotc"><div class="h">${hm(t)}</div><div class="k">km ${fmt(P[k].d / 1000)}</div><div class="t">${fmt(w.temp)}°</div><div class="c">${WMO(w.code)}</div>
      <div class="w"><svg viewBox="-10 -10 20 20" width="20" height="20" style="transform:rotate(${(w.wd + 180) % 360}deg)"><path d="M0,-8 L5,5 L0,2 L-5,5 Z" fill="${c}"/></svg>${fmt(w.ws)}<small> km/h</small></div>
      <div class="p" style="opacity:${w.pp >= 20 ? 1 : .45}">${fmt(w.pp)} %${w.mm >= .1 ? ` · ${fmt(w.mm, 1)} mm` : ""}</div></div>`; }).join("")}</div>`;
}

// ------------------------------------------------------------------ Générateur de boucle face au vent
// Itinéraires : BRouter (open source, sans clé) avec un profil « routes ouvertes » : pas de pistes cyclables,
// voies vertes, chemins, ni grands axes si on peut l'éviter. Le point de départ reste sur cet appareil.
const BR = "https://brouter.de/brouter", BRF_V = 2;  // v2 (29/10/2026) : moins de grands axes rapides, BRouter retire les allers-retours des points de passage
const BRF = `---context:global
assign validForBikes = true
assign allow_steps = false
assign allow_ferries = false
assign allow_motorways = false
assign use_proposed_cycleroutes = false
assign consider_traffic = 0.6
assign consider_noise = false
assign consider_river = false
assign consider_forest = false
assign consider_town = false
assign consider_elevation = true
assign downhillcost = 60
assign downhillcutoff = 1.5
assign uphillcost = 0
assign uphillcutoff = 1.5
assign downhillcost = if consider_elevation then downhillcost else 0
assign uphillcost = if consider_elevation then uphillcost else 0
assign totalMass = 90
assign maxSpeed = 45
assign S_C_x = 0.225
assign C_r = 0.01
assign bikerPower = 100
assign turnInstructionMode = 0
assign turnInstructionCatchingRange = 40
assign turnInstructionRoundabouts = true
assign considerTurnRestrictions = true
assign correctMisplacedViaPoints = true
assign correctMisplacedViaPointsDistance = 0
assign processUnusedTags = false
---context:way
assign any_cycleroute
 switch not use_proposed_cycleroutes
 or route_bicycle_icn=yes or route_bicycle_ncn=yes or route_bicycle_rcn=yes route_bicycle_lcn=yes
 or route_bicycle_icn=yes|proposed or route_bicycle_ncn=yes|proposed or route_bicycle_rcn=yes|proposed route_bicycle_lcn=yes|proposed
assign nodeaccessgranted or any_cycleroute lcn=yes
assign ispaved or surface=paved or surface=asphalt or surface=concrete or surface=paving_stones or surface=sett or smoothness=excellent smoothness=good
assign isunpaved or surface=unpaved|gravel|fine_gravel|compacted|dirt|earth|ground|grass|sand|mud|pebblestone|clay|grass_paver
 or tracktype=grade2|grade3|grade4|grade5 smoothness=bad|very_bad|horrible|very_horrible|impassable
assign roughpenalty
 add switch surface=sett|cobblestone 2 switch surface=paving_stones 0.3 0
 switch smoothness=bad 1.5 switch smoothness=very_bad|horrible|very_horrible|impassable 10 0
assign maxspeedpenalty
 switch highway=primary|primary_link|secondary|secondary_link|tertiary|tertiary_link
 switch maxspeed=90|100|110|120|130 1.0 switch maxspeed=80|rural 0.2 0
 0
assign turncost = if junction=roundabout then 0
 else 90
assign initialclassifier =
 if route=ferry then 1
 else 0
assign initialcost switch route=ferry 10000 0
assign defaultaccess
 switch access=
 (
 if motorroad=yes then false
 else if highway=motorway|motorway_link then false
 else true
 )
 switch or access=private access=no
 false
 true
assign bikeaccess =
 switch bicycle=
 switch bicycle_road=yes
 true
 switch vehicle=
 ( if highway=footway then false else defaultaccess )
 not vehicle=private|no
 not or bicycle=private or bicycle=no or bicycle=dismount bicycle=use_sidepath
assign footaccess =
 or bicycle=dismount
 switch foot=
 defaultaccess
 not or foot=private or foot=no foot=use_sidepath
assign accesspenalty
 switch bikeaccess
 0
 switch footaccess
 5
 switch any_cycleroute
 15
 switch bicycle=use_sidepath
 25
 10000
assign badoneway =
 if reversedirection=yes then
 if oneway:bicycle=yes then true
 else if oneway= then junction=roundabout
 else oneway=yes|true|1
 else oneway=-1
assign hascycleway = not
 and ( or cycleway= cycleway=no|none ) and ( or cycleway:left= cycleway:left=no ) and ( or cycleway:right= cycleway:right=no ) ( or cycleway:both= cycleway:both=no )
assign onewaypenalty =
 if ( badoneway ) then
 (
 if (
 and hascycleway
 or and cycleway:left=lane|track|shared_lane|share_busway
 cycleway:left:oneway=no|-1
 or and cycleway:right=lane|track|shared_lane|share_busway
 cycleway:right:oneway=no|-1
 or and cycleway:both=lane|track|shared_lane|share_busway
 or cycleway:left:oneway=no|-1
 cycleway:right:oneway=no|-1
 or cycleway=opposite|opposite_lane|opposite_track
 or cycleway:left=opposite|opposite_lane|opposite_track
 cycleway:right=opposite|opposite_lane|opposite_track
 ) then 0
 else if ( oneway:bicycle=no ) then 0
 else if ( not footaccess ) then 100
 else if ( junction=roundabout|circular ) then 60
 else if ( highway=primary|primary_link ) then 50
 else if ( highway=secondary|secondary_link ) then 30
 else if ( highway=tertiary|tertiary_link ) then 20
 else 6.0
 )
 else 0.0
assign trafficpenalty =
 if not consider_traffic then 0
 else
 min switch hascycleway 0.3 100
 if estimated_traffic_class=|1|2 then 0
 else if estimated_traffic_class=3 then multiply 0.3 consider_traffic
 else if estimated_traffic_class=4 then multiply 0.6 consider_traffic
 else if estimated_traffic_class=5 then multiply 0.9 consider_traffic
 else if estimated_traffic_class=6|7 then multiply 1.5 consider_traffic
 else 0
assign isresidentialorliving = or highway=residential|living_street living_street=yes
assign noise_penalty
 switch consider_noise
 switch estimated_noise_class= 0
 switch estimated_noise_class=1 0.3
 switch estimated_noise_class=2 0.5
 switch estimated_noise_class=3 0.7
 switch estimated_noise_class=4 1
 switch estimated_noise_class=5 1.2
 switch estimated_noise_class=6 1.5 0 0
assign no_river_penalty
 switch consider_river
 switch estimated_river_class= 3
 switch estimated_river_class=1 2
 switch estimated_river_class=2 1.5
 switch estimated_river_class=3 1
 switch estimated_river_class=4 0.5
 switch estimated_river_class=5 0.2
 switch estimated_river_class=6 0 99 0
assign no_forest_penalty
 switch consider_forest
 switch estimated_forest_class= 1
 switch estimated_forest_class=1 0.5
 switch estimated_forest_class=2 0.4
 switch estimated_forest_class=3 0.25
 switch estimated_forest_class=4 0.15
 switch estimated_forest_class=5 0.1
 switch estimated_forest_class=6 0 99 0
assign town_penalty
 switch consider_town
 switch estimated_town_class= 0
 switch estimated_town_class=1 0.2
 switch estimated_town_class=2 0.4
 switch estimated_town_class=3 0.6
 switch estimated_town_class=4 0.7
 switch estimated_town_class=5 0.8
 switch estimated_town_class=6 1 99 0
assign costfactor
 switch and highway= not route=ferry 10000
 switch or highway=proposed highway=abandoned 10000
 min 9999
 add max onewaypenalty accesspenalty
 add trafficpenalty
 add roughpenalty
 add maxspeedpenalty
 add town_penalty
 add no_forest_penalty
 add no_river_penalty
 add noise_penalty
 switch or highway=motorway highway=motorway_link switch allow_motorways 1.5 10000
 switch or highway=trunk highway=trunk_link switch allow_motorways 1.5 30
 switch or highway=primary highway=primary_link 2.5
 switch or highway=secondary highway=secondary_link 1.2
 switch or highway=tertiary highway=tertiary_link 1.0
 switch highway=unclassified switch isunpaved 40 1.0
 switch highway=pedestrian 10
 switch highway=steps switch allow_steps 120 10000
 switch route=ferry switch allow_ferries 5.67 10000
 switch highway=bridleway 40
 switch highway=cycleway switch isunpaved 40 6
 switch isresidentialorliving switch isunpaved 40 1.3
 switch highway=service switch isunpaved 40 1.6
 switch or highway=track or highway=road or highway=path highway=footway
 switch tracktype=grade1 switch isunpaved 40 6
 switch tracktype=grade2 40
 switch tracktype=grade3 60
 switch tracktype=grade4 80
 switch tracktype=grade5 100
 switch or bicycle=designated bicycle_road=yes switch isunpaved 40 8
 switch ispaved 6 switch isunpaved 50 25
 10.0
assign priorityclassifier =
 if ( highway=motorway ) then 30
 else if ( highway=motorway_link ) then 29
 else if ( highway=trunk ) then 28
 else if ( highway=trunk_link ) then 27
 else if ( highway=primary ) then 26
 else if ( highway=primary_link ) then 25
 else if ( highway=secondary ) then 24
 else if ( highway=secondary_link ) then 23
 else if ( highway=tertiary ) then 22
 else if ( highway=tertiary_link ) then 21
 else if ( highway=unclassified ) then 20
 else if ( isresidentialorliving ) then 6
 else if ( highway=service ) then 6
 else if ( highway=cycleway ) then 6
 else if ( or bicycle=designated bicycle_road=yes ) then 6
 else if ( highway=track ) then if tracktype=grade1 then 6 else 4
 else if ( highway=bridleway|road|path|footway ) then 4
 else if ( highway=steps ) then 2
 else if ( highway=pedestrian ) then 2
 else 0
assign isbadoneway = not equal onewaypenalty 0
assign isgoodoneway = if reversedirection=yes then oneway=-1
 else if oneway= then junction=roundabout else oneway=yes|true|1
assign isroundabout = junction=roundabout
assign islinktype = highway=motorway_link|trunk_link|primary_link|secondary_link|tertiary_link
assign isgoodforcars = if greater priorityclassifier 6 then true
 else if ( or isresidentialorliving highway=service ) then true
 else if ( and highway=track tracktype=grade1 ) then true
 else false
assign classifiermask add isbadoneway
 add multiply isgoodoneway 2
 add multiply isroundabout 4
 add multiply islinktype 8
 multiply isgoodforcars 16
assign dummyUsage = smoothness=
---context:node
assign defaultaccess
 switch access=
 1
 switch or access=private access=no
 0
 1
assign bikeaccess
 or nodeaccessgranted=yes
 switch bicycle=
 switch vehicle=
 defaultaccess
 switch or vehicle=private vehicle=no
 0
 1
 switch or bicycle=private or bicycle=no bicycle=dismount
 0
 1
assign footaccess
 or bicycle=dismount
 switch foot=
 defaultaccess
 switch or foot=private foot=no
 0
 1
assign initialcost
 switch or highway=traffic_signals and highway=crossing crossing=traffic_signals 20
 switch bikeaccess
 0
 switch footaccess
 300
 1000000
`;
const GEN = { busy: false, res: null, msg: "", map: null, layers: [], wind: null, fit: false, refreshing: false };
const K_GEN = "soGenRes", K_SEL = "soGenSel", GEN_MAX = 6;
function dest(p, b, km) { const R = 6371, d = km / R, la = rad(p[0]), lo = rad(p[1]), br = rad(b);
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br)), lo2 = lo + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return [deg(la2), ((deg(lo2) + 540) % 360) - 180]; }
function startPt() { const h = LS.get("soStart", null); return h && isFinite(h.lat) ? { lat: h.lat, lon: h.lon, label: h.label || "ton point de départ", own: true } : { lat: S.cfg.latitude ?? 48.1173, lon: S.cfg.longitude ?? -1.6778, label: `centre de ${S.cfg.ville || "Rennes"}`, own: false }; }
// Profil « routes goudronnées seulement » (demande de Nathan du 07/11/2026, Départ → Arrivée puis boucles) : BRF, mais chemins,
// pistes, sentiers, graviers et routes forestières non revêtus sont interdits (coût 10000 = jamais pris) au lieu d'être pénalisés.
// Chemin ou piste sans revêtement connu = interdit aussi (en Bretagne, presque toujours de la terre). Pistes cyclables goudronnées gardées (coût 6).
const BRF_STRICT = [
  [" switch highway=unclassified switch isunpaved 40 1.0", " switch highway=unclassified switch isunpaved 10000 1.0"],
  [" switch highway=bridleway 40", " switch highway=bridleway 10000"],
  [" switch highway=cycleway switch isunpaved 40 6", " switch highway=cycleway switch isunpaved 10000 6"],
  [" switch isresidentialorliving switch isunpaved 40 1.3", " switch isresidentialorliving switch isunpaved 10000 1.3"],
  [" switch highway=service switch isunpaved 40 1.6", " switch highway=service switch isunpaved 10000 1.6"],
  [" switch tracktype=grade1 switch isunpaved 40 6", " switch tracktype=grade1 switch isunpaved 10000 6"],
  [/ switch tracktype=grade([2-5]) \d+/g, " switch tracktype=grade$1 10000"],
  [" switch or bicycle=designated bicycle_road=yes switch isunpaved 40 8", " switch or bicycle=designated bicycle_road=yes switch isunpaved 10000 8"],
  [" switch ispaved 6 switch isunpaved 50 25", " switch ispaved 6 10000"],
].reduce((t, [a, b]) => t.replace(a, b), BRF);
async function brProfile(force) {  // boucles et Départ → Arrivée : routes goudronnées seulement (BRF_STRICT, 07/11/2026)
  const key = "soBrfS", c = LS.get(key, null); if (!force && c && c.v === BRF_V && Date.now() - c.at < 2 * 864e5) return c.id;
  const r = await fetch(BR + "/profile", { method: "POST", body: BRF_STRICT }); const j = r.ok ? await r.json() : {};
  if (!j.profileid || j.error) throw new Error("Le service d'itinéraires BRouter ne répond pas, réessaie dans un moment.");
  LS.set(key, { id: j.profileid, at: Date.now(), v: BRF_V }); return j.profileid;
}
async function brRoute(wps, prof, alt = 0) {
  const ll = wps.map(p => `${p[1].toFixed(5)},${p[0].toFixed(5)}`).join("|");
  const r = await fetch(`${BR}?lonlats=${ll}&profile=${prof}&alternativeidx=${alt}&format=geojson`);
  if (!r.ok) { const t = await r.text().catch(() => ""); const e = new Error(t.slice(0, 120) || "itinéraire impossible"); e.prof = /profile|lookup|ParseException|not found/i.test(t); throw e; }
  const f = (await r.json()).features[0], pr = f.properties, M = pr.messages || [], head = M[0] || [], iT = head.indexOf("WayTags"), iD = head.indexOf("Distance");
  const share = { bad: 0, main: 0, dirt: 0, cyc: 0, tot: 0 };
  M.slice(1).forEach(m => { const d = +m[iD] || 0, wt = m[iT] || ""; share.tot += d;
    if (/highway=(cycleway|path)/.test(wt)) share.cyc += d;
    if (/highway=(cycleway|path|footway|track|bridleway|pedestrian)/.test(wt)) share.bad += d;
    if (/highway=(primary|trunk)/.test(wt)) share.main += d;
    if (/surface=(gravel|compacted|ground|dirt|fine_gravel|unpaved|grass|sand)/.test(wt)) share.dirt += d; });
  return { pts: f.geometry.coordinates.map(c => [Math.round(c[1] * 1e5) / 1e5, Math.round(c[0] * 1e5) / 1e5, c[2] != null ? Math.round(c[2] * 10) / 10 : null]), km: +pr["track-length"] / 1000, asc: +pr["filtered ascend"] || 0,
    bad: share.tot ? share.bad / share.tot : 0, main: share.tot ? share.main / share.tot : 0, dirt: share.tot ? share.dirt / share.tot : 0, cyc: share.cyc };
}
async function windHere(st, day) {  // prévisions à un seul point (départ) pour noter les boucles
  const d2 = new Date(day); d2.setDate(d2.getDate() + 1);
  const H = "temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day";
  const altP = loadAlt(st.lat.toFixed(3), st.lon.toFixed(3), day, d2);
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${st.lat.toFixed(3)}&longitude=${st.lon.toFixed(3)}&hourly=${H}&daily=sunrise,sunset&start_date=${ymd(day)}&end_date=${ymd(d2)}&timezone=Europe%2FParis${AROME}`);
  if (r.status === 400) throw new Error("Pas encore de prévisions pour cette date (16 jours maximum).");
  if (!r.ok) throw new Error(r.status === 429 ? "Trop de demandes météo, réessaie dans une minute." : "Prévisions météo indisponibles pour l'instant.");
  const j = arome(await r.json());
  const alt = await altP;
  return { alt, S: [{ d: 0, lat: st.lat, lon: st.lon }], loc: [j], t0: omTime(j, j.hourly.time[0]), nH: j.hourly.time.length, step: 1e12 };
}
// --- Allers-retours (éperons) : un point de passage tombé dans une impasse fait faire à BRouter un aller-retour sur la même route.
const SP = { step: 10, near: 25, gap: 100, ang: 30, min: 150, home: 2000, far: 15000 };  // far : au-delà, ce n'est plus un aller-retour mais la boucle qui recroise sa route
function resample(pts, step) {  // un point tous les `step` m, avec l'indice du segment d'origine
  const R = []; let cum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], L = dist(a, b), n = Math.max(1, Math.ceil(L / step));
    for (let k = 0; k < n; k++) { const f = k / n, e = a[2] != null && b[2] != null ? a[2] + (b[2] - a[2]) * f : a[2];
      R.push({ lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f, e, c: cum + L * f, i }); }
    cum += L;
  }
  const z = pts[pts.length - 1]; R.push({ lat: z[0], lon: z[1], e: z[2], c: cum, i: pts.length - 1 });
  R.forEach((p, k) => { const a = R[Math.max(0, k - 1)], b = R[Math.min(R.length - 1, k + 1)]; p.b = brg([a.lat, a.lon], [b.lat, b.lon]); });
  return R;
}
function dblScan(pts) {  // points déjà parcourus (à moins de 25 m, plus de 100 m plus tôt), et ceux parcourus en sens inverse
  if (!pts || pts.length < 3) return { R: [], tot: 0, dbl: 0, opp: [] };
  const R = resample(pts, SP.step), tot = R[R.length - 1].c, ky = 1 / (SP.near / 111320), kx = ky * Math.cos(rad(R[0].lat)), G = new Map();
  const key = (y, x) => y * 1e6 + x;
  R.forEach((p, k) => { p.y = Math.floor(p.lat * ky); p.x = Math.floor(p.lon * kx); const q = key(p.y, p.x); (G.get(q) || G.set(q, []).get(q)).push(k); });
  let dbl = 0; const opp = new Array(R.length).fill(-1);
  for (let k = 1; k < R.length; k++) {
    const p = R[k]; let any = false, bj = -1, bd = 1e9;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const j of G.get(key(p.y + dy, p.x + dx)) || []) {
      if (j >= k) break;
      const q = R[j]; if (p.c - q.c < SP.gap) continue;
      if (q.c < SP.home && tot - p.c < SP.home) continue;  // même route à l'aller et au retour près du départ : toléré
      const d = dist([p.lat, p.lon], [q.lat, q.lon]); if (d > SP.near) continue;
      any = true; const da = Math.abs(((p.b - q.b + 540) % 360) - 180);  // écart de cap : 180° = sens inverse
      if (da > 180 - SP.ang && d < bd && p.c - q.c < SP.far) { bd = d; bj = j; }
    }
    if (any) dbl += p.c - R[k - 1].c;
    opp[k] = bj;
  }
  return { R, tot, dbl, opp };
}
const DBL = new WeakMap();  // une trace ne change pas : son taux de double est calculé une fois
function dblShare(pts) { if (!DBL.has(pts)) { const s = dblScan(pts); DBL.set(pts, s.tot ? s.dbl / s.tot : 0); } return DBL.get(pts); }
function spurs(pts) {  // [{a, b, tip, entry, len}] : retour [a..b] sur l'aller ; on coupe de R[j] (entrée) à R[b] (sortie)
  const { R, opp } = dblScan(pts), out = []; let k = 1;
  while (k < R.length) {
    if (opp[k] < 0) { k++; continue; }
    let a = k, b = k, gap = 0;
    for (k++; k < R.length; k++) { if (opp[k] >= 0) { b = k; gap = 0; } else if ((gap += R[k].c - R[k - 1].c) > 30) break; }
    if (R[b].c - R[a].c < SP.min) continue;
    let jmin = opp[a], jmax = opp[a]; for (let t = a; t <= b; t++) if (opp[t] >= 0) { jmin = Math.min(jmin, opp[t]); jmax = Math.max(jmax, opp[t]); }
    const E = R[jmin]; let tip = R[jmax], td = 0;
    for (let t = jmax; t <= a; t++) { const d = dist([E.lat, E.lon], [R[t].lat, R[t].lon]); if (d > td) { td = d; tip = R[t]; } }
    out.push({ j: jmin, b, entry: [E.lat, E.lon], tip: [tip.lat, tip.lon], len: R[b].c - E.c, R });
  }
  return out;
}
function cutSpurs(pts) {  // dernier recours : on raccorde l'entrée et la sortie de chaque éperon
  let cut = 0;
  for (let n = 0; n < 6; n++) {
    const s = spurs(pts)[0]; if (!s) break;
    const A = s.R[s.j], B = s.R[s.b], r1 = p => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5, p.e != null ? Math.round(p.e * 10) / 10 : null];
    pts = pts.slice(0, A.i + 1).concat([r1(A), r1(B)], pts.slice(B.i + 1)); cut += s.len;
  }
  return { pts, cut };
}
const ptsKm = pts => { let L = 0; for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]); return L / 1000; };
async function routeFix(wps, prof) {  // itinéraire d'une boucle, sans éperon si possible (1 ou 2 requêtes de plus, seulement si besoin)
  let r = await brRouteQ(wps, prof), sp = spurs(r.pts); r.wps = wps;
  const near = (s, w) => { let k = -1, bd = 1500; for (let i = 1; i < w.length - 1; i++) { const d = dist(s.tip, w[i]); if (d < bd) { bd = d; k = i; } } return k; };
  const better = async w => { try { const r2 = await brRouteQ(w, prof), s2 = spurs(r2.pts); if (s2.length < sp.length) { r = r2; r.wps = w; sp = s2; } } catch (e) {} };
  if (sp.length) {  // a) point de passage déplacé sur l'entrée de l'éperon : un vrai carrefour, sur une route traversante
    const w = wps.slice(); let m = false; sp.forEach(s => { const k = near(s, w); if (k > 0) { w[k] = s.entry.map(v => Math.round(v * 1e5) / 1e5); m = true; } });
    if (m) await better(w);
  }
  if (sp.length && r.wps.length > 4) {  // b) losange : on retire le point de passage en cause
    const k = near(sp[0], r.wps); if (k > 0) await better(r.wps.filter((_, i) => i !== k));
  }
  if (sp.length) { const c = cutSpurs(r.pts); r = { ...r, pts: c.pts, km: ptsKm(c.pts), cut: Math.round(c.cut) }; }  // c) coupé, distance et D+ recalculés
  return r;
}
function scoreLoop(c, o, wx) {
  const P = profile(c.pts), r = simulate(P, wx, o.start, o.speed, false), n = P.length; c.asc = gain(P);
  const part = (a, b) => { let s_ = 0, k = 0; for (let i = Math.floor(n * a); i < Math.floor(n * b); i++) { s_ += r.Hd[i] || 0; k++; } return s_ / Math.max(1, k); };
  const first = part(0, .4), last = part(.6, 1), mpk = c.asc / Math.max(1, c.km);
  const windPen = r.ok ? Math.max(0, last) * 2 + Math.max(0, last - first) * .8 + Math.max(0, r.head) * .5 : 0;
  const relPen = o.rel === "flat" ? Math.max(0, mpk - 6) * 3 : o.rel === "hilly" ? Math.max(0, 9 - mpk) * 3 : 0;
  const ov = dblShare(c.pts);  // part du parcours en double (hors 2 km autour du départ)
  c.P = P; c.sim = r; c.first = first; c.last = last; c.ov = ov; c.mpk = mpk;
  c.pen = windPen + Math.abs(c.km - o.km) / o.km * 40 + relPen + ov * 400 + c.bad * 60 + c.main * 25 + c.dirt * 40;
  return c;
}
// --- Propositions : générées, gardées (6 max) et comparées sur une carte. Tout reste en localStorage (soGenRes, soGenSel).
// BRouter : 2 requêtes au plus en même temps, 600 ms entre deux départs, et jamais deux fois les mêmes points de passage.
const BRQ = { active: 0, last: 0, cache: new Map() };
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
function brRouteQ(wps, prof) {
  const k = prof + "|" + wps.map(p => p[0].toFixed(5) + "," + p[1].toFixed(5)).join(";");
  if (!BRQ.cache.has(k)) {
    const pr = (async () => {
      for (;;) { const w = 600 - (Date.now() - BRQ.last); if (BRQ.active < 2 && w <= 0) break; await sleep(Math.max(80, w)); }
      BRQ.active++; BRQ.last = Date.now();
      try { return await brRoute(wps, prof); } finally { BRQ.active--; }
    })();
    BRQ.cache.set(k, pr); pr.catch(() => BRQ.cache.delete(k));
  }
  return BRQ.cache.get(k);
}
const pool = async (items, fn, k = 2) => { const out = []; let i = 0; await Promise.all(Array.from({ length: k }, async () => { while (i < items.length) { const j = i++; out[j] = await fn(items[j]); } })); return out; };

// formes : triangle (2 points) et losange (3 points), orientées face au vent (le vent vient de wd) ; [cap relatif, fraction du rayon]
const SHAPES = { tri: [[-35, 1], [35, 1]], los: [[-55, .62], [0, 1], [55, .62]] };
const specKey = c => `${c.sh}|${c.rt}|${c.dir}`;
function genSpecs(calm) {  // dans l'ordre d'essai : les 12 premières au départ, puis 6 par « Proposer d'autres boucles »
  const rots = calm ? [0, 90, 180, 270, 45, 135, 225, 315, 20, 110, 200, 290] : [-25, 0, 25, -50, 50, -12, 12, -75, 75, -38, 38, -100, 100];
  const out = [];
  rots.forEach(rt => ["tri", "los"].forEach(sh => [1, -1].forEach(dir => { if (!(calm && dir < 0 && sh === "los")) out.push({ sh, rt, dir }); })));
  return out;
}
function candOf(sp, S0, km) {
  const pts = SHAPES[sp.sh]; let pv = S0, L = 0;
  pts.forEach(([b, f]) => { const q = dest(S0, b, f); L += dist(pv, q) / 1000; pv = q; });
  const unit = L + dist(pv, S0) / 1000;
  return { sh: sp.sh, rt: sp.rt, dir: sp.dir, unit, ord: sp.dir > 0 ? pts : pts.slice().reverse(), rk: km / 1.3 / unit };
}
const wpsOf = (c, S0, wd) => [S0, ...c.ord.map(([b, f]) => dest(S0, wd + c.rt + b, c.rk * f)), S0];
function windSum(wx, o) {  // vent moyen sur la première moitié de la sortie
  const w0 = wxAt(wx, 0, o.start.getTime()), w1 = wxAt(wx, 0, o.start.getTime() + o.km / o.speed * 3600e3 / 2) || w0;
  if (!w0) return null;
  const U = w0.ws * Math.sin(rad(w0.wd)) + w1.ws * Math.sin(rad(w1.wd)), V = w0.ws * Math.cos(rad(w0.wd)) + w1.ws * Math.cos(rad(w1.wd)), ws = Math.hypot(U, V) / 2;
  return { ws, wd: (deg(Math.atan2(U, V)) + 360) % 360, calm: ws < 8 };
}
function genOpts() { const s = settings(); return { km: LS.get("soGenKm", 80), rel: LS.get("soGenRel", "any"), start: startOf(s), speed: s.speed, date: s.date, hour: s.hour, min: s.min }; }
const cellsOf = pts => new Set(pts.map(p => `${Math.round(p[0] * 300)}:${Math.round(p[1] * 200)}`));
const jac = (a, b) => { let n = 0; a.forEach(x => { if (b.has(x)) n++; }); return n / (a.size + b.size - n); };

async function routeSpecs(specs, R, o, wx, nRefit) {
  const S0 = [R.key.lat, R.key.lon]; let prof = await brProfile(), profErr = false, ok = 0;
  const route = async c => { try { Object.assign(c, await routeFix(wpsOf(c, S0, R.wd0), prof)); setMsg(`Itinéraires : ${++ok} calculés…`); return scoreLoop(c, o, wx); }
    catch (e) { if (e.prof) profErr = true; return null; } };
  let res = (await pool(specs.map(sp => candOf(sp, S0, o.km)), route)).filter(Boolean);
  if (!res.length && profErr) { prof = await brProfile(true); res = (await pool(specs.map(sp => candOf(sp, S0, o.km)), route)).filter(Boolean); }  // profil expiré sur le serveur : on le renvoie une fois
  res.sort((a, b) => a.pen - b.pen);
  const keep = res.filter(c => c.ov <= .03); if (keep.length) res = keep;  // plus de 3 % en double : rejetée (sauf s'il ne reste rien)
  // on recale la distance des meilleures
  const top = res.slice(0, nRefit).filter(c => Math.abs(c.km - o.km) / o.km > .06).map(c => ({ sh: c.sh, rt: c.rt, dir: c.dir, unit: c.unit, ord: c.ord, rk: c.rk * clamp(o.km / c.km, .6, 1.6) }));
  const all = res.concat((await pool(top, route)).filter(Boolean)), ok2 = all.filter(c => c.ov <= .03);
  return (ok2.length ? ok2 : all).sort((a, b) => a.pen - b.pen);
}
function addPicks(R, res, k) {  // boucles vraiment différentes de celles déjà gardées (routes en grande partie communes = écartée)
  const keys = new Set(R.list.map(specKey)); let n = 0;
  for (const c of res) {
    if (n >= k) break;
    if (keys.has(specKey(c))) continue;
    c.cells = cellsOf(c.pts);
    if (R.list.some(p => jac(p.cells || (p.cells = cellsOf(p.pts)), c.cells) > .55)) continue;
    c.id = c.n = R.seq++; keys.add(specKey(c)); R.list.push(c); n++;
  }
  return n;
}
function dosRet(c) {  // part du retour (seconde moitié) avec le vent dans le dos
  const P = c.P, r = c.sim, n = P.length, half = P[n - 1].d / 2; let tot = 0, dos = 0;
  for (let i = 1; i < n; i++) { if (P[i].d <= half) continue; const st = P[i].d - P[i - 1].d, w = r.W[i]; tot += st; if (w && w.ws >= 8 && r.Hd[i] < -w.ws * .5) dos += st; }
  return tot ? dos / tot : 0;
}
function whyAll(R, o) {  // une phrase par boucle : ce qui la distingue des autres
  const L = R.list, many = L.length > 1, W = {};
  const best = f => L.reduce((a, b) => f(b) > f(a) ? b : a), add = (c, t) => (W[c.id] = W[c.id] || []).push(t);
  if (!R.calm) { const b = best(c => c.dosRet); if (b.dosRet >= .3) add(b, `${many ? "le meilleur vent : " : ""}retour poussé sur ${fmt(b.dosRet * 100)} %`); }
  if (many) {
    const d = best(c => -Math.abs(c.km - o.km)); add(d, `la plus proche des ${fmt(o.km)} km demandés`);
    const r = o.rel === "hilly" ? best(c => c.mpk) : best(c => -c.mpk); add(r, o.rel === "hilly" ? `la plus vallonnée (${fmt(r.mpk)} m/km)` : `la plus plate (${fmt(r.mpk)} m/km)`);
    const q = best(c => -(c.main + c.ov + c.bad)); if (q.main + q.ov + q.bad < .03) add(q, "presque uniquement des petites routes");
  }
  L.forEach(c => {
    const s0 = [c.P[0].lat, c.P[0].lon]; let far = c.P[0], fd = 0;
    for (let i = 0; i < c.P.length; i += 8) { const d = dist(s0, [c.P[i].lat, c.P[i].lon]); if (d > fd) { fd = d; far = c.P[i]; } }
    const t = (W[c.id] || []).slice(0, 2).join(", ") || `une variante qui part vers ${vers(brg(s0, [far.lat, far.lon]))}`;
    c.why = t[0].toUpperCase() + t.slice(1) + ".";
  });
}
function rescoreAll(R, o) {  // profil, vent et phrases recalculés en local (aucun appel BRouter)
  Object.assign(R, windSum(R.wx, o) || { ws: 0, wd: R.wd0, calm: true });
  R.list.forEach(c => { scoreLoop(c, o, R.wx); c.dosRet = dosRet(c); });
  whyAll(R, o);
  R.scored = `${o.date}|${o.hour}|${o.min}|${o.speed}`;
}
async function makeLoops(o) {
  const st = startPt(); setMsg("Prévisions de vent…");
  const wx = await windHere(st, o.start), w = windSum(wx, o);
  if (!w) throw new Error("Pas de prévisions pour ce départ.");
  const R = { v: 1, key: { km: o.km, rel: o.rel, lat: st.lat, lon: st.lon }, wx, wxDate: o.date, wd0: w.wd, calm0: w.calm, list: [], tried: [], seq: 1, sel: null };
  const specs = genSpecs(w.calm).slice(0, 12);
  const res = await routeSpecs(specs, R, o, wx, 4);
  if (!res.length) throw new Error("Aucun itinéraire trouvé : réessaie, ou choisis un autre point de départ.");
  R.tried = specs.map(specKey); addPicks(R, res, 3); R.sel = R.list[0].id;
  rescoreAll(R, o);
  return R;
}
async function moreLoops() {
  const R = GEN.res; if (!R || GEN.busy) return;
  const o = genOpts(), specs = genSpecs(R.calm0).filter(sp => !R.tried.includes(specKey(sp))).slice(0, 6);
  if (!specs.length) return setMsg("J'ai déjà essayé toutes les directions depuis ce départ.");
  GEN.busy = "more"; GEN.msg = "Recherche de nouvelles boucles…"; renderGen();
  try {
    const res = await routeSpecs(specs, R, o, R.wx, 2);
    R.tried.push(...specs.map(specKey));
    const n = addPicks(R, res, 3), chosen = SO.route && SO.route.gid;
    while (R.list.length > GEN_MAX) R.list.splice(R.list.findIndex(c => c.id !== R.sel && c.id !== chosen), 1);  // les plus anciennes partent
    rescoreAll(R, o); saveRes(); GEN.fit = true;
    GEN.msg = n ? `${n} nouvelle${n > 1 ? "s" : ""} boucle${n > 1 ? "s" : ""}.` : "Pas de nouvelle boucle assez différente : réessaie pour explorer d'autres directions.";
  } catch (e) { GEN.msg = e.message || "Recherche impossible pour l'instant."; }
  GEN.busy = false; if (SO.route) renderLoad(); else renderGen();
}

// --- Persistance (localStorage uniquement : la liste contient le point de départ)
const KEEP = ["id", "n", "sh", "rt", "dir", "rk", "unit", "ord", "km", "bad", "main", "dirt", "pts", "rev", "wps", "cut"];
function saveRes() {
  const R = GEN.res; if (!R) return;
  const pack = th => ({ v: 1, key: R.key, wx: R.wx, wxDate: R.wxDate, wd0: R.wd0, calm0: R.calm0, tried: R.tried, seq: R.seq,
    list: R.list.map(c => { const o = {}; KEEP.forEach(k => o[k] = c[k]); if (th > 1) o.pts = c.pts.filter((_, i) => i % th === 0 || i === c.pts.length - 1); return o; }) });
  for (const th of [1, 2, 4]) if (LS.set(K_GEN, pack(th))) break;  // localStorage plein : on allège les traces enregistrées
  LS.set(K_SEL, R.sel);
}
function dropRes() { GEN.res = null; try { localStorage.removeItem(K_GEN); localStorage.removeItem(K_SEL); } catch (e) {}
  // les numéros repartent de 1 : la boucle affichée ne doit pas passer pour la « Boucle 1 » de la prochaine génération
  if (SO.route && SO.route.gid != null) { delete SO.route.gid; LS.set("sortieRoute", SO.route); } }
function loadRes() {
  if (GEN.res) return;
  const R = LS.get(K_GEN, null), st = startPt();
  if (!R || R.v !== 1 || !Array.isArray(R.list) || !R.list.length || !R.wx || !R.key) return;
  if (R.key.km !== LS.get("soGenKm", 80) || R.key.rel !== LS.get("soGenRel", "any") || R.key.lat !== st.lat || R.key.lon !== st.lon) return dropRes();
  R.sel = LS.get(K_SEL, null); if (!R.list.some(c => c.id === R.sel)) R.sel = R.list[0].id;
  try { rescoreAll(R, genOpts()); GEN.res = R; GEN.fit = true; } catch (e) { dropRes(); }
}
async function syncRes() {  // date, heure ou vitesse changées : on garde les tracés et on recalcule le vent (1 appel météo si la date change)
  const R = GEN.res; if (!R || GEN.refreshing) return;
  const o = genOpts(); if (R.scored === `${o.date}|${o.hour}|${o.min}|${o.speed}` && R.wxDate === o.date) return;
  GEN.refreshing = true;
  if (R.wxDate !== o.date) { try { R.wx = await windHere({ lat: R.key.lat, lon: R.key.lon }, o.start); } catch (e) { GEN.msg = e.message || "Prévisions indisponibles."; } R.wxDate = o.date; }
  if (GEN.res === R) { rescoreAll(R, o); saveRes(); }
  GEN.refreshing = false; renderGen();
}

// --- Actions
function setMsg(m) { GEN.msg = m; const e = $("gMsg"); if (e) e.textContent = m; }
function selectLoop(id, fromMap) {
  const R = GEN.res; if (!R || R.sel === id) return;
  R.sel = id; LS.set(K_SEL, id); renderGen();
  if (fromMap) { const card = document.querySelector(`#soGen .gcard[data-id="${id}"]`), cont = card && card.parentElement;
    if (cont && cont.scrollWidth > cont.clientWidth) cont.scrollTo({ left: card.offsetLeft - 4, behavior: "smooth" }); }
}
function chooseLoop(c, keepOpen) {
  const R = GEN.res; R.sel = c.id; LS.set(K_SEL, c.id); if (!keepOpen) SO.genOpen = false;
  setRoute({ name: `Boucle ${c.n} · ${fmt(c.km)} km · ${R.calm ? "vent faible" : "vent " + vdu(R.wd)}${c.rev ? " · sens inversé" : ""}`, pts: c.pts, gen: true, gid: c.id });
}
function invertLoop(c) {  // même tracé, parcouru dans l'autre sens : pas de nouvel appel BRouter
  const R = GEN.res; c.pts = c.pts.slice().reverse(); c.rev = !c.rev;
  rescoreAll(R, genOpts()); saveRes();
  if (SO.route && SO.route.gid === c.id) chooseLoop(c, SO.genOpen); else renderGen();
}

// --- Carte des propositions
const GC = { sel: "#fc4c02", oth: "#8e8e93" };
async function renderGenMap() {
  const R = GEN.res, el = $("gMap"); if (!R || !el) return;
  try { await ensureLeaflet(); } catch (e) { el.innerHTML = `<p class="note">Carte indisponible.</p>`; return; }
  if (GEN.res !== R || !el.isConnected) return;
  if (!GEN.map) {
    GEN.map = L.map(el, { zoomControl: true, attributionControl: true, zoomSnap: .25 });  // cadrage plus serré sur les boucles
    baseLayers(GEN.map);
    GEN.wind = L.control({ position: "topright" }); GEN.wind.onAdd = () => L.DomUtil.create("div", "gwindctl"); GEN.wind.addTo(GEN.map);
    GEN.fit = true;
  }
  const map = GEN.map, add = l => { l.addTo(map); GEN.layers.push(l); return l; };
  GEN.layers.forEach(l => l.remove()); GEN.layers = [];
  const sel = R.list.find(c => c.id === R.sel) || R.list[0], line = c => c.P.map(p => [p.lat, p.lon]);
  R.list.filter(c => c !== sel).forEach(c => {
    add(L.polyline(line(c), { color: GC.oth, weight: 3, opacity: .8, interactive: false }));
    add(L.polyline(line(c), { color: "#000", weight: 20, opacity: 0 })).on("click", () => selectLoop(c.id, true)).bindTooltip(`Boucle ${c.n} · ${fmt(c.km)} km`, { sticky: true });
  });
  add(L.polyline(line(sel), { color: "#fff", weight: 9, opacity: .95, interactive: false }));
  add(L.polyline(line(sel), { color: GC.sel, weight: 5, opacity: 1, interactive: false }));
  // chevrons : sens de parcours
  const P = sel.P, N = clamp(Math.round(sel.km / 8), 6, 14);
  for (let k = 0; k < N; k++) { const p = P[Math.round((k + .5) / N * (P.length - 1))];
    add(L.marker([p.lat, p.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: "gchev", iconSize: [18, 18], iconAnchor: [9, 9],
      html: `<svg viewBox="-9 -9 18 18" width="18" height="18" style="transform:rotate(${Math.round(p.b)}deg)"><circle r="8" fill="${GC.sel}" stroke="#fff" stroke-width="1.5"/><path d="M-3.5,2 L0,-2.5 L3.5,2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>` }) })); }
  add(L.circleMarker([R.key.lat, R.key.lon], { radius: 8, color: "#fff", weight: 3, fillColor: "#16a34a", fillOpacity: 1 }).bindTooltip("Départ"));
  GEN.wind.getContainer().innerHTML = R.calm ? `<b>Vent faible</b><small>${fmt(R.ws)} km/h</small>`
    : `<svg viewBox="-17 -17 34 34" width="30" height="30" style="transform:rotate(${Math.round((R.wd + 180) % 360)}deg)"><circle r="15" fill="#fff" stroke="#1e88e5" stroke-width="1.5"/><path d="M0,-11 L7,5 L0,1 L-7,5 Z" fill="#1e88e5"/></svg><b>${fmt(R.ws)} km/h</b><small>vent ${vdu(R.wd)}</small>`;
  map.invalidateSize();
  if (GEN.fit && el.offsetWidth) { map.fitBounds(L.latLngBounds(R.list.flatMap(c => c.P.filter((_, i) => i % 10 === 0).map(p => [p.lat, p.lon]))), { padding: [18, 18] }); GEN.fit = false; }
  else if (GEN.fit) setTimeout(renderGenMap, 120);  // panneau pas encore affiché
}
function miniProf(c) {
  const P = c.P, n = 48, W = 200, H = 34, es = Array.from({ length: n }, (_, k) => P[Math.round(k * (P.length - 1) / (n - 1))].e);
  const lo = Math.min(...es), hi = Math.max(lo + 60, ...es), xy = es.map((e, k) => `${(k * W / (n - 1)).toFixed(1)},${(H - 1 - (e - lo) / (hi - lo) * (H - 5)).toFixed(1)}`);
  return `<div class="gprof"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="M0,${H} L${xy.join(" L")} L${W},${H} Z"/><path class="l" d="M${xy.join(" L")}"/></svg><small>${fmt(lo)}–${fmt(Math.max(...es))} m</small></div>`;
}
function altBar(r) {  // bandeau au-dessus de l'analyse : passer à une autre proposition sans relancer BRouter
  const R = GEN.res; if (!r || !r.gen || !R || !R.list.some(c => c.id === r.gid)) return "";
  const others = R.list.filter(c => c.id !== r.gid);
  return `<div class="soalt"><div class="soalt-t">Autres boucles (${others.length})</div>
    <div class="soalt-s">${others.map(c => `<button class="soalt-c" data-alt="${c.id}"><span class="map">${loopTrace(c)}</span><span><b>Boucle ${c.n}</b><small>${fmt(c.km)} km · ${fmt(c.asc)} m D+${R.calm ? "" : ` · dos ${fmt(c.dosRet * 100)} %`}</small></span></button>`).join("")}</div>
    <div class="soalt-a"><button class="btn2" id="aRev">⇄ Inverser le sens</button><button class="btn2" id="aCmp">Comparer sur la carte</button></div></div>`;
}
function bindAlt() {
  const R = GEN.res; if (!R || !$("aRev")) return;
  document.querySelectorAll("#soLoad [data-alt]").forEach(b => b.onclick = () => { const c = R.list.find(x => x.id === +b.dataset.alt); if (c) chooseLoop(c); });
  $("aRev").onclick = () => { const c = R.list.find(x => x.id === SO.route.gid); if (c) invertLoop(c); };
  $("aCmp").onclick = () => { SO.genOpen = true; R.sel = SO.route.gid; LS.set(K_SEL, R.sel); GEN.fit = true; renderLoad(); $("soGen").scrollIntoView({ behavior: "smooth", block: "start" }); };
}

function loopTrace(c) { const st = Math.max(1, Math.floor(c.pts.length / 160)); return traceSvg(c.pts.filter((_, i) => i % st === 0).map(p => [p[0], p[1]])); }
// phrase-réponse du générateur : le vent au départ à l'heure choisie, et donc par où partir (1 appel météo par jour et par départ, gardé en mémoire)
const GA = new Map();
async function genAnswer(st, s) {
  const k = `${st.lat.toFixed(3)},${st.lon.toFixed(3)},${s.date}`;
  try {
    if (!GA.has(k)) GA.set(k, windHere(st, new Date(s.date + "T00:00:00")).catch(e => { GA.delete(k); throw e; }));
    const w = await GA.get(k), h = w.loc[0].hourly, i = h.time.findIndex(t => { const d = new Date(omTime(w.loc[0], t)); return ymd(d) === s.date && d.getHours() === s.hour; }), el = $("gAns");
    if (!el || i < 0) return;
    const v = Math.round(h.wind_speed_10m[i]), g = Math.round(h.wind_gusts_10m[i]), d = h.wind_direction_10m[i], t = Math.round(h.temperature_2m[i]), pp = h.precipitation_probability[i];
    const day = new Date(s.date + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long" });
    el.innerHTML = `${day.charAt(0).toUpperCase() + day.slice(1)} à ${s.hour} h : <b>${t} °C</b>, vent ${vers(d).replace(/^le /, "du ").replace(/^l'/, "de l'")} à <b>${v} km/h</b> (rafales ${g})${pp >= 30 ? `, risque de pluie ${pp} %` : ""}. `
      + (v < 10 ? "Vent faible : la direction compte peu, choisis la boucle qui te plaît." : `Pars vers ${vers(d)}, face au vent, pour rentrer vent dans le dos.`)
      + (() => { const tt = omTime(w.loc[0], h.time[i]), A = w.alt && w.alt[0] ? ALT_M.map((m, k) => { const a = altAt(w.alt[0], k, tt); return a && { name: m[1], ws: a.ws, wd: (deg(Math.atan2(a.U, a.V)) + 360) % 360 }; }) : [];
        const c = windAgree([{ name: "Météo-France", ws: h.wind_speed_10m[i], wd: d }, ...A]); return c ? ` <span class="soconf ${c.lvl}">${esc(c.txt)}</span>` : ""; })();
  } catch (e) { const el = $("gAns"); if (el) el.textContent = ""; }
}
function renderGen() {
  const box = $("soGen"); if (!box) return;
  const st = startPt(), s = settings(), R = GEN.res;
  if (R) syncRes();
  const ready = R && R.list.length && R.list[0].sim, sel = ready ? R.list.find(c => c.id === R.sel) || R.list[0] : null;
  const keep = GEN.map && GEN.map.getContainer(), sx = box.querySelector(".gres")?.scrollLeft || 0, stOpen = box.querySelector(".gstart")?.open;
  const chosen = SO.route && SO.route.gen ? SO.route.gid : null;
  const card = c => { const on = c === sel;
    return `<div class="gcard${on ? " sel" : ""}" data-id="${c.id}">
      <button class="ghead" data-sel="${c.id}" aria-pressed="${on}"><i style="background:${on ? GC.sel : GC.oth}"></i><b>Boucle ${c.n}</b><span>${fmt(c.km)} km</span></button>
      <div class="gstat">${fmt(c.asc)} m D+ · ≈ ${dur(c.sim.secs)}</div>
      ${miniProf(c)}
      <div class="gwind">${R.calm ? "Vent faible : peu d'effet" : `Retour vent dans le dos : <b>${fmt(c.dosRet * 100)} %</b>`}</div>
      <p class="gwhy">${esc(c.why)}</p>
      ${(w => w.length ? `<small class="gwarn">${w.join(" · ")}</small>` : "")([c.ov >= .01 ? `${fmt(c.ov * 100)} % en double` : "", c.main > .03 ? `${fmt(c.main * 100)} % sur grande route` : ""].filter(Boolean))}
      ${c.cut ? `<small class="gnote2">Aller-retour de ${fmt(c.cut)} m retiré du tracé</small>` : ""}
      ${on ? (chosen === c.id ? `<button class="btn2" disabled>Boucle affichée ✓</button>` : `<button class="btn2 primary" id="gChoose">Choisir cette boucle</button>`) : ""}
    </div>`; };
  box.innerHTML = `<h3>Créer une boucle face au vent</h3>
    <p class="rans" id="gAns"></p>
    <p class="sosmall">Départ : <b>${esc(st.label)}</b>${st.own ? "" : " (définis le tien ci-dessous)"} · aller face au vent, retour poussé. Uniquement des routes goudronnées : ni chemins, ni sentiers, ni graviers, ni routes forestières.</p>
    <div class="soform gform">
      <label>Distance <input type="number" id="gKm" min="20" max="300" step="5" value="${LS.get("soGenKm", 80)}"> km</label>
      <label>Relief <select id="gRel">${[["flat", "plutôt plat"], ["any", "peu importe"], ["hilly", "vallonné"]].map(([v, l]) => `<option value="${v}" ${LS.get("soGenRel", "any") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label>Le <input type="date" id="gDate" value="${s.date}" min="${ymd(new Date())}"></label>
      <label>à <select id="gHour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === s.hour ? "selected" : ""}>${h} h</option>`).join("")}</select></label>
      <button class="btn2 primary" id="gGo" ${GEN.busy ? "disabled" : ""}>${GEN.busy === "new" ? "Calcul…" : R ? "Recommencer" : "Créer des boucles"}</button>
    </div>
    <details class="gstart"${stOpen ? " open" : ""}><summary>Changer le point de départ</summary>
      <div class="soform"><button class="btn" id="gHere">Ma position actuelle</button><input type="text" id="gAddr" placeholder="ou une adresse, une ville…" aria-label="Adresse de départ"><button class="btn" id="gFind">Chercher</button>${st.own ? `<button class="btn" id="gReset">Revenir au centre de ${esc(S.cfg.ville || "Rennes")}</button>` : ""}</div>
      <p class="note">Ce point reste sur cet appareil : il n'est jamais envoyé sur GitHub ni affiché sur le site.</p></details>
    <p class="soerr" id="gMsg">${esc(GEN.msg || "")}</p>
    ${ready ? `<p class="sosmall">${R.calm ? `Vent faible (${fmt(R.ws)} km/h) : boucles dans plusieurs directions.` : `Vent ${vdu(R.wd)} à ${fmt(R.ws)} km/h : on part vers ${vers(R.wd)}, face au vent, pour l'avoir dans le dos au retour.`} Touche une boucle sur la carte ou dans la liste pour la comparer.</p>
      <div class="gmapbox"><div id="gMapPh" class="gmap"></div></div>
      <div class="gact"><button class="btn2" id="gRev">⇄ Inverser le sens</button><button class="btn2" id="gMore" ${GEN.busy ? "disabled" : ""}>${GEN.busy === "more" ? "Recherche…" : "+ Proposer d'autres boucles"} <small>${R.list.length}/${GEN_MAX}</small></button></div>
      ${sel.rev ? `<p class="note gnote">Boucle ${sel.n} inversée sans recalcul de l'itinéraire : attention aux éventuels sens uniques près du départ.</p>` : ""}
      <div class="gres">${R.list.map(card).join("")}</div>` : ""}`;
  // réglages : distance, relief ou départ changés = propositions périmées ; date ou heure = vent recalculé
  const save = () => { const k0 = `${LS.get("soGenKm", 80)}|${LS.get("soGenRel", "any")}`, t0 = `${s.date}|${s.hour}`;
    LS.set("soGenKm", clamp(+$("gKm").value || 80, 20, 300)); LS.set("soGenRel", $("gRel").value); LS.set("sortieSet", { ...settings(), date: $("gDate").value, hour: +$("gHour").value, min: 0 });
    if (GEN.res && k0 !== `${LS.get("soGenKm", 80)}|${LS.get("soGenRel", "any")}`) dropRes();
    if (!SO.route) return renderGen();
    renderLoad(); if (t0 !== `${$("gDate").value}|${$("gHour").value}`) compute(); };
  ["gKm", "gRel", "gDate", "gHour"].forEach(id => $(id).onchange = save);
  genAnswer(st, s);
  $("gGo").onclick = async () => { if (GEN.busy) return; dropRes(); GEN.busy = "new"; GEN.msg = "Préparation…"; renderGen();
    try { GEN.res = await makeLoops(genOpts()); GEN.fit = true; saveRes(); GEN.msg = ""; }
    catch (e) { GEN.msg = e.message || "Création impossible pour l'instant."; }
    GEN.busy = false;
    if (SO.route) renderLoad(); else renderGen();
    if (GEN.res && SO.route) chooseLoop(GEN.res.list[0], true); };  // une analyse était affichée : elle passe sur la nouvelle Boucle 1
  const newStart = v => { LS.set("soStart", v); GEN.msg = ""; dropRes(); renderGen(); };
  $("gHere").onclick = () => { if (!navigator.geolocation) { GEN.msg = "Géolocalisation indisponible sur cet appareil."; return renderGen(); }
    setMsg("Localisation…");
    navigator.geolocation.getCurrentPosition(p => newStart({ lat: Math.round(p.coords.latitude * 1e4) / 1e4, lon: Math.round(p.coords.longitude * 1e4) / 1e4, label: "ma position" }),
      () => { GEN.msg = "Position refusée ou introuvable."; renderGen(); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 }); };
  $("gFind").onclick = async () => { const q = $("gAddr").value.trim(); if (!q) return; setMsg("Recherche de l'adresse…");
    try { const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=fr&q=${encodeURIComponent(q)}`); const j = r.ok ? await r.json() : [];
      if (!j.length) throw 0; newStart({ lat: Math.round(+j[0].lat * 1e4) / 1e4, lon: Math.round(+j[0].lon * 1e4) / 1e4, label: j[0].display_name.split(",").slice(0, 2).join(",") }); }
    catch (e) { GEN.msg = "Adresse introuvable."; renderGen(); } };
  if ($("gReset")) $("gReset").onclick = () => newStart(null);
  if (!ready) { if (GEN.map) { GEN.map.remove(); GEN.map = null; GEN.layers = []; } return; }
  // la carte survit aux re-rendus : on remet le même conteneur Leaflet à sa place
  const ph = $("gMapPh"); if (keep) ph.replaceWith(keep); else ph.id = "gMap";
  const res = box.querySelector(".gres"), selEl = res.querySelector(".gcard.sel");
  res.scrollLeft = sx || (selEl && res.scrollWidth > res.clientWidth ? selEl.offsetLeft - 4 : 0);  // carrousel : la boucle sélectionnée reste visible
  res.querySelectorAll(".gcard").forEach(el => el.onclick = e => { if (!e.target.closest("#gChoose")) selectLoop(+el.dataset.id); });
  if ($("gChoose")) $("gChoose").onclick = () => chooseLoop(sel);
  $("gRev").onclick = () => invertLoop(sel);
  $("gMore").onclick = moreLoops;
  renderGenMap();
}
// --- Départ → Arrivée (demande de Nathan du 07/11/2026) : recherche d'adresses (géocodage IGN de la Géoplateforme, sans clé,
// prévu pour la saisie au fil des lettres) et itinéraire BRouter sur les routes goudronnées seulement (BRF_STRICT).
// Départ et arrivée restent sur l'appareil (soAB), jamais publiés.
const GEO = "https://data.geopf.fr/geocodage/completion", AB = { busy: false, msg: "", res: null, seq: 0, again: null, map: null, layers: [], fit: true };
const VIA_MAX = 8;
// trajet (demande de Nathan du 07/11/2026) : aller simple, aller-retour par la même route, ou retour par d'autres routes
const RT = [["", "Aller simple"], ["same", "Aller-retour, même route"], ["other", "Aller-retour, retour par d'autres routes"]];
// part du retour sur les routes de l'aller : points du retour (tous les 25 m) à moins de ~40 m d'un point de l'aller
function overlapShare(out, back) {
  const key = (la, lo) => `${Math.round(la / 4e-4)}:${Math.round(lo / 6e-4)}`, set = new Set();
  densePts(out, 25).forEach(p => set.add(key(p[0], p[1])));
  const B = densePts(back, 25); let n = 0;
  B.forEach(p => { const i = Math.round(p[0] / 4e-4), j = Math.round(p[1] / 6e-4);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (set.has(`${i + di}:${j + dj}`)) { n++; return; } });
  return B.length ? n / B.length : 0;
}
// aller + retour en un seul tracé (parts pondérées par la distance)
function joinRoutes(o, b) {
  const t = o.km + b.km, w = k => t ? (o[k] * o.km + b[k] * b.km) / t : 0;
  return { pts: [...o.pts, ...b.pts.slice(1)], km: t, asc: o.asc + b.asc, bad: w("bad"), main: w("main"), dirt: w("dirt"), cyc: (o.cyc || 0) + (b.cyc || 0), ov: overlapShare(o.pts, b.pts) };
}
const abShort = t => String(t || "").replace(/\s*\b\d{5}\b\s*/g, " ").replace(/\s+,/g, ",").replace(/,\s*$/, "").replace(/\s+/g, " ").trim()
  .replace(/^([^,]+), \1$/, "$1");  // « Bain-de-Bretagne, 35470 Bain-de-Bretagne » → « Bain-de-Bretagne »
async function geoSuggest(q, signal) {  // biais vers la ville de config.json (jamais le point de départ)
  const ll = `${(S.cfg.longitude ?? -1.6778).toFixed(2)},${(S.cfg.latitude ?? 48.1173).toFixed(2)}`;
  const r = await fetch(`${GEO}?text=${encodeURIComponent(q)}&type=StreetAddress,PositionOfInterest&maximumResponses=8&lonlat=${ll}`, { signal });
  const j = r.ok ? await r.json() : {}, seen = new Set();
  return (j.results || []).map(x => ({ label: abShort(x.fulltext), lat: Math.round(x.y * 1e5) / 1e5, lon: Math.round(x.x * 1e5) / 1e5, kind: x.kind || "" }))
    .filter(x => isFinite(x.lat) && isFinite(x.lon) && !seen.has(x.label) && seen.add(x.label)).slice(0, 6);
}
const viaName = p => p[2] || "point sur la carte";
function abAnswer(a, b, r, via = 0, rt = "") {  // phrase-réponse du calcul ; via = étapes [lat, lon, nom] (ou leur nombre)
  if (!r) return `Tape un départ et une arrivée, ou touche la carte : l'itinéraire passe uniquement par des routes goudronnées, les petites d'abord (ni chemins, ni sentiers, ni graviers, ni routes forestières).`;
  const bits = [r.dirt > .005 ? `${fmt(r.dirt * 100)} % sans revêtement connu (aucune autre route possible)` : "tout goudronné",
    r.main > .03 ? `${fmt(r.main * 100)} % sur route principale` : "", r.cyc >= 500 ? `${fmt(r.cyc / 1000, 1)} km de piste cyclable goudronnée` : ""].filter(Boolean);
  const ret = !rt || r.ov == null ? "" : rt === "same" ? (r.ov >= .8 ? " Retour par la même route." : ` Retour par la même route sur ${fmt(r.ov * 100)} % (sens uniques ou étapes évitées au retour).`)
    : r.ov <= .2 ? " Retour par d'autres routes." : r.ov >= .8 ? " Pas d'autre route raisonnable : le retour reprend surtout l'aller." : ` Retour par d'autres routes sur ${fmt((1 - r.ov) * 100)} % du chemin.`;
  const V = Array.isArray(via) ? via : [], nv = Array.isArray(via) ? via.length : via || 0;
  // jusqu'à 3 étapes nommées : « par Redon et Guer » ; sinon leur nombre
  const par = !nv ? "" : nv <= 3 && V.length === nv && V.every(p => p[2]) ? ` par ${V.map(p => esc(p[2])).join(", ").replace(/, ([^,]*)$/, " et $1")}` : ` par ${nv} étape${nv > 1 ? "s" : ""}`;
  return `${esc(a.label)} ${rt ? "⇄" : "→"} ${esc(b.label)}${rt ? " aller-retour" : ""}${par} : <b>${fmt(r.km, 1)} km</b> et <b>${fmt(r.asc)} m D+</b> par les petites routes, ${bits.join(", ")}.${ret}`;
}
function abState() { const v = LS.get("soAB", {}); return { a: v.a || null, b: v.b || null, rt: RT.some(x => x[0] === v.rt) ? v.rt : "", via: Array.isArray(v.via) ? v.via.filter(p => isFinite(p[0]) && isFinite(p[1])).slice(0, VIA_MAX).map(p => typeof p[2] === "string" && p[2] ? [p[0], p[1], p[2]] : [p[0], p[1]]) : [] }; }
// Étape touchée sur la carte : rangée dans l'ordre du trajet. Avec un itinéraire déjà tracé, selon l'endroit du tracé le plus
// proche (départ = début, arrivée = fin) ; sinon là où il allonge le moins le trajet à vol d'oiseau.
function viaInsert(a, b, via, p, line) {
  const out = via.slice();
  if (line && line.length > 1) {
    const st = Math.max(1, Math.floor(line.length / 400)), near = q => { let bi = 0, bd = Infinity; for (let i = 0; i < line.length; i += st) { const d = dist(q, line[i]); if (d < bd) { bd = d; bi = i; } } return bi; };
    const t = near(p); out.splice(via.filter(v => near(v) <= t).length, 0, p); return out;
  }
  const S = [a, ...via, b]; let bk = 0, bc = Infinity;
  for (let k = 0; k < S.length - 1; k++) { const c = dist(S[k], p) + dist(p, S[k + 1]) - dist(S[k], S[k + 1]); if (c < bc) { bc = c; bk = k; } }
  out.splice(bk, 0, p); return out;
}
async function geoReverse(lat, lon) {  // nom d'un point touché (rue et commune), sinon « point sur la carte »
  try { const r = await fetch(`https://data.geopf.fr/geocodage/reverse?lon=${lon}&lat=${lat}&index=address&limit=1`), j = r.ok ? await r.json() : {}, f = j.features && j.features[0], q = f && f.properties;
    if (q && q.city) return q.distance < 300 && (q.street || q.name) ? `${q.street || q.name}, ${q.city}` : `près de ${q.city}`; } catch (e) {}
  return "point sur la carte";
}
function renderAB() {
  const box = $("soAB"); if (!box) return;
  const st = abState(), r = AB.res && AB.res.key === abKey(st) ? AB.res : null;
  // la carte ne bouge jamais dans la page (une carte Leaflet déplacée pendant une animation perdait son tracé et ses points) :
  // seuls l'en-tête et le pied sont redessinés ; panneau recréé (renderLoad) = nouvelle carte, même cadrage
  if (!box.querySelector("#abMap")) {
    if (AB.map) { AB.view = [AB.map.getCenter(), AB.map.getZoom()]; AB.map.remove(); AB.map = null; AB.layers = []; }
    box.innerHTML = `<div id="abHead"></div><div class="gmapbox"><div id="abMap" class="gmap abmap"></div></div><div id="abFoot"></div>`;
  }
  // itinéraire affiché : distance et D+ de l'analyse (altitude IGN), comme l'en-tête, plutôt que ceux de BRouter (SRTM)
  if (r && SO.route && SO.route.src === "ab" && SO.route.abKey === r.key && SO.P) r.r = { ...r.r, km: SO.P[SO.P.length - 1].d / 1000, asc: gain(SO.P) };
  $("abHead").innerHTML = `<h3>Aller d'un point à un autre</h3>
    <p class="rans" id="abAns">${abAnswer(st.a, st.b, r && r.r, st.via, st.rt)}</p>
    <div class="ablist">
      ${field("abA", "Départ", st.a && st.a.label, `<button class="btn abic" id="abSwap" title="Inverser le trajet" aria-label="Inverser le trajet">⇅</button>`)}
      ${st.via.map((p, k) => field(`abV${k}`, `Étape ${k + 1}`, viaName(p), `<button class="btn abic" data-up="${k}" ${k ? "" : "disabled"} title="Monter" aria-label="Monter l'étape ${k + 1}">↑</button><button class="btn abic" data-down="${k}" ${k < st.via.length - 1 ? "" : "disabled"} title="Descendre" aria-label="Descendre l'étape ${k + 1}">↓</button><button class="btn abic" data-del="${k}" title="Retirer" aria-label="Retirer l'étape ${k + 1}">✕</button>`, "abv")).join("")}
      ${AB.adding ? field("abN", `Étape ${st.via.length + 1}`, "", `<button class="btn abic" id="abNx" title="Annuler" aria-label="Annuler la nouvelle étape">✕</button>`, "abv") : ""}
      ${field("abB", "Arrivée", st.b && st.b.label, "")}
    </div>
    ${st.via.length < VIA_MAX && !AB.adding ? `<button class="btn2 abadd" id="abAdd">+ Ajouter une étape</button>` : ""}`;
  $("abFoot").innerHTML = `<p class="note abhint">${!st.a ? "Touche la carte pour placer le départ, puis l'arrivée." : !st.b ? "Touche la carte pour placer l'arrivée." : `Touche la carte pour ajouter une étape (${VIA_MAX} au plus, rangée dans l'ordre du trajet) ; fais glisser un point pour le déplacer, touche une étape pour la retirer.`}</p>
    <div class="gact"><select id="abRt" aria-label="Trajet">${RT.map(([v, l]) => `<option value="${v}" ${v === st.rt ? "selected" : ""}>${l}</option>`).join("")}</select><button class="btn2 primary" id="abGo" ${AB.busy ? "disabled" : ""}>${AB.busy === "go" ? "Calcul…" : "Calculer l'itinéraire"}</button>${r ? `<button class="btn2" id="abAlt" ${AB.busy ? "disabled" : ""}>${AB.busy === "alt" ? "Recherche…" : "Autre itinéraire"} <small>${r.alt + 1}/4</small></button>` : ""}${st.via.length ? `<button class="btn2" id="abClr">Effacer les étapes <small>${st.via.length}</small></button>` : ""}</div>
    <p class="soerr" id="abMsg">${esc(AB.msg || "")}</p>
    <p class="note">Départ et arrivée restent sur cet appareil. Recherche d'adresses : IGN (Géoplateforme) ; itinéraire : BRouter (OpenStreetMap).</p>`;
  bindField("abA", "a"); bindField("abB", "b"); st.via.forEach((_, k) => bindField(`abV${k}`, k));
  if (AB.adding) { bindField("abN", "new"); $("abNx").onclick = () => { AB.adding = false; renderAB(); }; if (AB.adding === "focus") { AB.adding = true; $("abN").focus(); } }
  if ($("abAdd")) $("abAdd").onclick = () => { AB.adding = "focus"; renderAB(); };
  const moveVia = (k, d) => { const v = abState(), j = k + d; if (j < 0 || j >= v.via.length) return; [v.via[k], v.via[j]] = [v.via[j], v.via[k]]; LS.set("soAB", v); AB.msg = ""; if (v.a && v.b) abGo(0); else renderAB(); };
  $("abHead").querySelectorAll("[data-up]").forEach(bt => bt.onclick = () => moveVia(+bt.dataset.up, -1));
  $("abHead").querySelectorAll("[data-down]").forEach(bt => bt.onclick = () => moveVia(+bt.dataset.down, 1));
  $("abHead").querySelectorAll("[data-del]").forEach(bt => bt.onclick = () => { const v = abState(); v.via.splice(+bt.dataset.del, 1); LS.set("soAB", v); AB.msg = ""; if (v.a && v.b) abGo(0); else renderAB(); });
  $("abSwap").onclick = () => { const v = abState(); LS.set("soAB", { a: v.b, b: v.a, via: v.via.slice().reverse() }); AB.msg = ""; renderAB(); if (v.a && v.b) abGo(0); };
  $("abGo").onclick = () => abGo(0);
  if ($("abAlt")) $("abAlt").onclick = () => abGo((r.alt + 1) % 4, "alt");
  $("abRt").onchange = e => { const v = abState(); v.rt = e.target.value; LS.set("soAB", v); AB.msg = ""; if (v.a && v.b) abGo(0); else renderAB(); };
  if ($("abClr")) $("abClr").onclick = () => { const v = abState(); v.via = []; LS.set("soAB", v); AB.msg = ""; if (v.a && v.b) abGo(0); else renderAB(); };
  renderABMap();
}
const abKey = st => st.a && st.b ? `${st.rt || ""}|${st.a.lat},${st.a.lon}|${(st.via || []).map(p => p[0] + "," + p[1]).join("|")}|${st.b.lat},${st.b.lon}` : "";
// un champ d'adresse avec suggestions (départ, étape, arrivée), ses boutons à droite
const field = (id, lab, val, acts, cls = "") => `<div class="abrow ${cls}"><div class="abf"><label for="${id}">${lab}</label><input type="text" id="${id}" autocomplete="off" placeholder="Adresse, ville, lieu-dit…" value="${esc(val || "")}" role="combobox" aria-expanded="false" aria-controls="${id}L"><ul class="abs" id="${id}L" role="listbox" hidden></ul></div>${acts ? `<div class="abacts">${acts}</div>` : ""}</div>`;
const pin = (cls, txt) => L.divIcon({ className: "abpin", iconSize: [26, 26], iconAnchor: [13, 13], html: `<span class="${cls}">${txt}</span>` });
async function renderABMap() {
  const el = $("abMap"); if (!el) return;
  try { await ensureLeaflet(); } catch (e) { el.innerHTML = `<p class="note">Carte indisponible.</p>`; return; }
  if (!el.isConnected || (AB.map && AB.map.getContainer() !== el)) return;
  const st = abState();
  if (!AB.map) {
    const c = st.a || { lat: S.cfg.latitude ?? 48.1173, lon: S.cfg.longitude ?? -1.6778 };
    AB.map = L.map(el, { zoomControl: true, attributionControl: true, zoomSnap: .25 });
    if (AB.view) AB.map.setView(...AB.view); else AB.map.setView([c.lat, c.lon], 11);
    baseLayers(AB.map);
    AB.map.on("click", e => abTap(e.latlng.lat, e.latlng.lng));
  }
  const map = AB.map, add = l => { l.addTo(map); AB.layers.push(l); return l; };
  AB.layers.forEach(l => l.remove()); AB.layers = [];
  const R = AB.res, line = R && R.r.pts.map(p => [p[0], p[1]]), fresh = R && R.key === abKey(st);
  if (line) { add(L.polyline(line, { color: "#fff", weight: 9, opacity: fresh ? .95 : .5, interactive: false })); add(L.polyline(line, { color: GC.sel, weight: 5, opacity: fresh ? 1 : .4, interactive: false })); }
  const drag = (m, set) => m.on("dragend", () => { const q = m.getLatLng(); set(Math.round(q.lat * 1e5) / 1e5, Math.round(q.lng * 1e5) / 1e5); });
  st.via.forEach((p, k) => { const m = add(L.marker([p[0], p[1]], { draggable: true, icon: pin("v", k + 1), title: `Étape ${k + 1} : ${viaName(p)} (glisse pour la déplacer, touche pour la retirer)` }));
    m.on("click", () => { const v = abState(); v.via.splice(k, 1); LS.set("soAB", v); abGo(0); });
    drag(m, (la, lo) => { const v = abState(); v.via[k] = [la, lo]; LS.set("soAB", v); abGo(0); viaLabel(la, lo); }); });
  ["a", "b"].forEach(w => { const p = st[w]; if (!p) return;
    const m = add(L.marker([p.lat, p.lon], { draggable: true, zIndexOffset: 500, icon: pin(w, w.toUpperCase()), title: w === "a" ? "Départ" : "Arrivée" }));
    drag(m, async (la, lo) => { const v = abState(); v[w] = { label: "point sur la carte", lat: la, lon: lo }; LS.set("soAB", v); abGo(0);
      const nm = await geoReverse(la, lo), v2 = abState(); if (v2[w] && v2[w].lat === la && v2[w].lon === lo) { v2[w].label = nm; LS.set("soAB", v2); renderAB(); } }); });
  map.invalidateSize();
  if (AB.fit && el.offsetWidth) {
    const pts = line && fresh ? line.filter((_, i) => i % 10 === 0) : [st.a, ...st.via.map(p => ({ lat: p[0], lon: p[1] })), st.b].filter(Boolean).map(p => [p.lat, p.lon]);
    if (pts.length > 1) { map.fitBounds(L.latLngBounds(pts), { padding: [24, 24], animate: false }); if (fresh || !AB.busy) AB.fit = false; } else if (pts.length) map.setView(pts[0], Math.max(map.getZoom(), 12));
  } else if (AB.fit) setTimeout(renderABMap, 120);  // panneau pas encore affiché
}
async function viaLabel(lat, lon) {  // nom d'une étape posée ou déplacée sur la carte
  const nm = await geoReverse(lat, lon), v = abState(), p = v.via.find(q => q[0] === lat && q[1] === lon);
  if (p && nm !== "point sur la carte") { p[2] = nm; LS.set("soAB", v); renderAB(); }
}
async function abTap(lat, lon) {  // départ, puis arrivée, puis étapes
  lat = Math.round(lat * 1e5) / 1e5; lon = Math.round(lon * 1e5) / 1e5;
  const v = abState(), w = !v.a ? "a" : !v.b ? "b" : null;
  if (w) { v[w] = { label: "point sur la carte", lat, lon }; LS.set("soAB", v); AB.msg = ""; if (v.a && v.b) abGo(0); else renderAB();
    const nm = await geoReverse(lat, lon), v2 = abState(); if (v2[w] && v2[w].lat === lat) { v2[w].label = nm; LS.set("soAB", v2); renderAB(); } return; }
  if (v.via.length >= VIA_MAX) { AB.msg = `${VIA_MAX} étapes au plus : retires-en une en la touchant.`; return renderAB(); }
  const R = AB.res;
  v.via = viaInsert([v.a.lat, v.a.lon], [v.b.lat, v.b.lon], v.via, [lat, lon], R && R.r.pts); LS.set("soAB", v); abGo(0); viaLabel(lat, lon);
}
function bindField(id, which) {
  const inp = $(id), ul = $(id + "L"), ends = which === "a" || which === "b"; let items = [], hi = -1, t = 0, ctl = null;
  const cur = () => { const v = abState(); return ends ? v[which] : typeof which === "number" && v.via[which] ? { label: viaName(v.via[which]) } : null; };
  const pick = it => { const v = abState(); AB.msg = ""; AB.fit = true; close();
    if (ends) v[which] = it;
    else { const p = [it.lat, it.lon, it.label]; if (which === "new") { v.via.push(p); AB.adding = false; } else v.via[which] = p; }
    LS.set("soAB", v); inp.value = it.label;
    if (which === "a" && !v.b) $("abB").focus(); else if (v.a && v.b) abGo(0); else renderAB(); };
  const close = () => { ul.hidden = true; inp.setAttribute("aria-expanded", "false"); hi = -1; };
  const show = () => { ul.innerHTML = items.map((it, k) => `<li role="option" data-k="${k}" class="${k === hi ? "on" : ""}" aria-selected="${k === hi}">${esc(it.label)}${it.note ? ` <small>${esc(it.note)}</small>` : ""}</li>`).join("");
    ul.hidden = !items.length; inp.setAttribute("aria-expanded", String(!!items.length));
    ul.querySelectorAll("li").forEach(li => li.onmousedown = e => { e.preventDefault(); const it = items[+li.dataset.k]; if (it.here) here(); else pick(it); }); };
  const here = () => { close(); if (!navigator.geolocation) { AB.msg = "Géolocalisation indisponible sur cet appareil."; return renderAB(); }
    inp.value = "Localisation…";
    navigator.geolocation.getCurrentPosition(p => pick({ label: "Ma position", lat: Math.round(p.coords.latitude * 1e5) / 1e5, lon: Math.round(p.coords.longitude * 1e5) / 1e5 }),
      () => { AB.msg = "Position refusée ou introuvable."; renderAB(); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 120000 }); };
  const own = () => { const sp = startPt(); return [{ label: "Ma position actuelle", here: true }, ...(sp.own ? [{ label: "Mon point de départ", note: sp.label, lat: sp.lat, lon: sp.lon }] : [])]; };
  inp.onfocus = () => { if (!inp.value.trim() || inp.value === (cur() || {}).label) { items = own(); show(); } };
  inp.onblur = () => setTimeout(close, 150);
  inp.oninput = () => { const q = inp.value.trim(); clearTimeout(t); if (ctl) ctl.abort();
    const v = abState(); if (ends && v[which]) { v[which] = null; LS.set("soAB", v); }  // une étape garde sa place tant qu'on n'en a pas choisi une autre
    items = q.length < 3 && !q ? own() : []; hi = -1; show(); if (q.length < 3) return;
    t = setTimeout(async () => { ctl = new AbortController(); try { items = await geoSuggest(q, ctl.signal); hi = items.length ? 0 : -1; show(); } catch (e) { if (e.name !== "AbortError") { items = []; show(); } } }, 250); };
  inp.onkeydown = e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!items.length) return; e.preventDefault(); hi = (hi + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; show(); }
    else if (e.key === "Enter") { e.preventDefault(); const it = items[hi >= 0 ? hi : 0]; if (!ul.hidden && it) { if (it.here) here(); else pick(it); } else abGo(0); }
    else if (e.key === "Escape") close(); };
}
async function abResolve(which, id) {  // texte tapé sans choisir dans la liste : on prend la première adresse trouvée
  const v = abState(); if (v[which]) return v[which];
  const q = ($(id)?.value || "").trim(); if (q.length < 2) return null;
  const L = await geoSuggest(q); if (!L.length) throw new Error(`Adresse introuvable : « ${q} ».`);
  v[which] = L[0]; LS.set("soAB", v); return L[0];
}
async function abGo(alt, mode = "go") {
  if (AB.busy) { AB.again = [alt, mode]; renderAB(); return; }  // touché pendant un calcul : on recalcule juste après
  const seq = ++AB.seq;
  AB.busy = mode; AB.msg = ""; renderAB();
  try {
    const a = await abResolve("a", "abA"), b = await abResolve("b", "abB");
    if (!a || !b) throw new Error("Indique un départ et une arrivée.");
    if (dist([a.lat, a.lon], [b.lat, b.lon]) < 200) throw new Error("Départ et arrivée sont presque au même endroit : pour une boucle, choisis « Boucle face au vent ».");
    const { via, rt } = abState(), wps = [[a.lat, a.lon], ...via, [b.lat, b.lon]];
    let prof = await brProfile(), r;
    try { r = await brRoute(wps, prof, alt); }
    catch (e) { if (!e.prof) throw e; prof = await brProfile(true); r = await brRoute(wps, prof, alt); }  // profil expiré sur le serveur : renvoyé une fois
    // retour : même route = B → A par les points de passage à l'envers (1 requête, sens uniques respectés) ;
    // autres routes = B → A sans les points de passage, puis la 2e proposition de BRouter si le retour reprend trop l'aller (2 requêtes au plus)
    if (rt === "same") r = joinRoutes(r, await brRoute(wps.slice().reverse(), prof));
    else if (rt === "other") {
      let bk = await brRoute([wps[wps.length - 1], wps[0]], prof), ov = overlapShare(r.pts, bk.pts);
      if (ov > .6) { try { const b2 = await brRoute([wps[wps.length - 1], wps[0]], prof, 1), o2 = overlapShare(r.pts, b2.pts); if (o2 < ov - .1 && b2.km < bk.km * 1.4) bk = b2; } catch (e) {} }
      r = joinRoutes(r, bk);
    }
    if (seq !== AB.seq) return;
    AB.res = { key: abKey({ a, b, via, rt }), alt, r }; AB.busy = false; AB.msg = ""; SO.abOpen = true; SO.genOpen = SO.pickOpen = false;  // le panneau reste ouvert au-dessus de l'analyse
    setRoute({ name: `${a.label} ${rt ? "⇄" : "→"} ${b.label}`, pts: r.pts, src: "ab", abKey: AB.res.key });
    abNext();
  } catch (e) {
    if (seq !== AB.seq) return;
    AB.busy = false; if (mode === "alt" && AB.res) AB.res.alt = 3;  // la suivante repart de l'itinéraire principal
    AB.msg = alt && mode === "alt" ? "Pas d'autre itinéraire par les routes goudronnées." : /target island|not found|no route|position not mapped/i.test(e.message) ? "Aucun itinéraire par les routes goudronnées : place le départ, l'arrivée et les points de passage au bord d'une route." : /retry later|Failed to fetch|NetworkError/i.test(e.message) ? "Le service d'itinéraires BRouter est saturé ou injoignable : réessaie dans une minute." : e.message || "Itinéraire impossible pour l'instant.";
    renderAB(); abNext();
  }
}
function abNext() { const n = AB.again; AB.again = null; if (n) abGo(...n); }
// --- Export : GPX (trace + waypoints des arrêts) et parcours FIT (points de parcours typés, le plus fiable pour les alertes Garmin)
const xml = t => String(t).replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
function toGPX(r, W = []) {
  const wpt = W.map(w => `<wpt lat="${w.lat}" lon="${w.lon}"><name>${xml(w.name)}</name><cmt>${xml(w.desc)}</cmt><desc>${xml(w.desc)}</desc><sym>${xml(w.sym)}</sym><type>${xml(w.type)}</type></wpt>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Breizh Watts" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${xml(r.name)}</name></metadata>\n${wpt ? wpt + "\n" : ""}<trk><name>${xml(r.name)}</name><trkseg>\n${r.pts.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] != null ? `<ele>${p[2]}</ele>` : ""}</trkpt>`).join("\n")}\n</trkseg></trk>\n</gpx>\n`;
}
const fileBase = r => r.name.replace(/[^A-Za-z0-9À-ÿ ]/g, "").trim().replace(/\s+/g, "_") || "boucle";
function download(data, type, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
const stopPts = () => window.Arrets ? Arrets.gpsPoints() : [];
function exportGPX() { const r = SO.route; if (!r) return; download(toGPX(r, stopPts()), "application/gpx+xml", fileBase(r) + ".gpx"); }
function exportFIT() {
  const r = SO.route, res = SO.res, P = SO.P; if (!r || !res || !P || !window.FitCourse) return;
  const recs = P.map((p, k) => ({ t: res.T[k], lat: p.lat, lon: p.lon, alt: p.e, d: p.d }));
  download(FitCourse.build(r.name.slice(0, 30).trim(), recs, stopPts()), "application/vnd.ant.fit", fileBase(r) + ".fit");
}

// ------------------------------------------------------------------ Entrée
async function open() {
  $("title").textContent = "Planifier une sortie";
  shell();
  // profil Garmin (FTP, zones) nécessaire à la nutrition : chargé sans toucher à l'affichage
  if (window.Recup && !Recup.data) { try { await Recup.ensure("soProfil", () => {}); } catch (e) {} }
  loadRes();
  if (!SO.route) { const r = LS.get("sortieRoute", null); if (r && r.pts && r.pts.length > 1) { SO.route = r; SO.P = profile(r.pts); SO.climbs = climbs(SO.P); } }
  renderLoad();
  $("soBody").hidden = !SO.route;
  if (SO.route) compute();
  window.Chain?.render();   // graissage de chaîne : préparer le vélo avant de partir
}
window.Sortie = { open, leaflet: ensureLeaflet, baseLayers, _parse: parseGPX, _profile: profile, _climbs: climbs, _gpx: toGPX, _spurs: spurs, _cutSpurs: cutSpurs, _dbl: dblShare, _nutSuggest: nutSuggest, _nutSchedule: nutSchedule, _nutG: nutG, _nutAnswer: nutAnswer, _windAgree: windAgree, _altAt: altAt, _brfStrict: BRF_STRICT, _brf: BRF, _abShort: abShort, _abAnswer: abAnswer, _viaInsert: viaInsert, _ignSig: ignSig, _join: joinRoutes, _overlap: overlapShare };
let rt, lw = innerWidth; addEventListener("resize", () => { if (innerWidth === lw) return; lw = innerWidth; clearTimeout(rt); rt = setTimeout(() => { if (window.Nav?.curTab() === "sortie" && SO.res) renderProfile(SO.res); }, 200); });
document.addEventListener("velo:loaded", () => { if (window.Nav?.curTab() === "sortie") open(); });
})();
