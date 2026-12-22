"use strict";
// Récap du mois (demande de Nathan du 02/12/2026). À la première ouverture du 1er au 7 de chaque mois, une animation 3D
// résume le mois écoulé, façon « récap mensuel » de Strava, avec ce que Strava réserve à ses abonnés (charge, intensité,
// forme, meilleurs efforts, carte de chaleur) et ce que Breizh Watts sait en plus (sommeil, VFC, anecdotes).
// Un fil d'Ariane orange court sur le relief de la Bretagne (IGN, relief.js) et s'arrête une fois par lot de statistiques,
// sur une boucle au départ de Rennes : Brocéliande (vélo), Josselin et le chemin de halage (course), Pontivy (régularité),
// Mûr-de-Bretagne et sa côte (intensité, charge), Moncontour et le Mené (forme), cap Fréhel (records), Saint-Malo
// (sommeil), retour à Rennes (anecdotes, carte de chaleur), puis toute la Bretagne vue d'en haut (image à partager).
// Un lot sans donnée (pas de course ce mois-là…) : le fil passe sans s'arrêter.
// Calculs : fonctions pures dans Recap._ (node tests/recap.mjs). Scène : three.js (cdnjs), chargé à l'ouverture seulement ;
// repli 2D (SVG) sans WebGL. Une fois par mois et par appareil (clé recapSeen, jamais synchronisée) ; revoir : la ligne
// de la Synthèse ou l'adresse #recap (#recap=2026-10 pour un autre mois).
// Contour de la Bretagne repris de icon-512.png (repère 512 × 512), départ au cercle du Finistère ; aussi lu par annee.js
window.BW_COAST = "M61.0 199.5 L61.5 197.0 L66.0 194.5 L76.0 192.5 L79.5 189.0 L81.0 185.5 L95.0 182.5 L102.0 177.5 L106.0 177.5 L113.0 180.5 L116.0 179.5 L120.0 175.5 L130.0 175.5 L137.0 172.5 L141.0 169.5 L142.5 170.0 L143.5 175.0 L146.0 177.5 L149.0 178.5 L153.0 177.5 L159.0 172.5 L160.0 173.5 L175.0 173.5 L178.0 174.5 L181.0 173.5 L184.5 170.0 L185.5 167.0 L184.5 159.0 L188.0 156.5 L191.0 152.5 L196.0 153.5 L201.0 156.5 L211.0 151.5 L219.0 150.5 L222.0 147.5 L228.0 149.5 L235.0 146.5 L239.0 152.5 L244.5 154.0 L245.5 160.0 L249.0 163.5 L251.0 163.5 L252.5 165.0 L253.5 171.0 L264.5 181.0 L265.5 189.0 L270.0 193.5 L275.0 195.5 L278.0 199.5 L281.0 200.5 L285.0 199.5 L293.0 190.5 L298.0 188.5 L300.5 186.0 L302.0 181.5 L306.0 181.5 L307.0 182.5 L319.0 177.5 L328.0 187.5 L331.0 188.5 L334.0 187.5 L337.0 183.5 L341.0 183.5 L348.0 181.5 L353.0 176.5 L357.0 174.5 L364.0 173.5 L368.5 176.0 L366.5 181.0 L367.5 184.0 L370.0 186.5 L375.0 188.5 L383.0 187.5 L384.0 186.5 L389.0 186.5 L390.0 185.5 L396.0 185.5 L397.0 184.5 L402.5 193.0 L402.5 196.0 L401.5 197.0 L404.5 204.0 L407.0 206.5 L409.0 206.5 L413.0 210.5 L416.0 211.5 L419.0 210.5 L429.0 199.5 L432.0 198.5 L438.0 198.5 L450.0 203.5 L449.5 218.0 L450.5 219.0 L452.5 233.0 L448.5 239.0 L447.5 247.0 L448.5 248.0 L451.5 266.0 L455.5 275.0 L455.5 284.0 L454.0 285.5 L446.0 286.5 L441.5 290.0 L432.5 318.0 L430.0 319.5 L426.0 317.5 L420.0 316.5 L416.0 312.5 L413.0 311.5 L410.0 312.5 L407.0 315.5 L395.0 320.5 L390.5 325.0 L389.5 328.0 L387.0 330.5 L384.0 331.5 L372.0 331.5 L371.0 330.5 L368.0 330.5 L361.0 333.5 L357.0 336.5 L356.0 335.5 L349.0 336.5 L342.5 341.0 L341.5 344.0 L341.5 357.0 L335.5 362.0 L334.0 364.5 L328.0 363.5 L321.0 365.5 L318.0 369.5 L313.0 369.5 L312.0 370.5 L306.0 369.5 L302.0 371.5 L299.5 370.0 L298.5 365.0 L295.0 361.5 L285.0 360.5 L280.0 363.5 L277.0 363.5 L276.0 362.5 L269.0 365.5 L266.0 365.5 L263.0 364.5 L252.0 352.5 L249.0 351.5 L248.0 352.5 L245.0 352.5 L241.0 350.5 L237.0 351.5 L233.5 355.0 L232.5 359.0 L235.5 366.0 L232.0 367.5 L230.5 365.0 L230.5 352.0 L229.5 349.0 L215.0 331.5 L207.0 330.5 L201.0 332.5 L199.0 331.5 L198.0 332.5 L190.0 322.5 L183.0 320.5 L173.0 319.5 L170.0 316.5 L167.0 315.5 L163.0 317.5 L158.0 317.5 L153.0 313.5 L148.0 307.5 L145.0 306.5 L139.0 308.5 L135.0 308.5 L133.0 306.5 L129.0 305.5 L126.0 306.5 L123.5 309.0 L120.0 315.5 L102.0 316.5 L100.5 315.0 L100.5 312.0 L102.5 307.0 L95.5 291.0 L87.0 284.5 L79.0 283.5 L72.0 279.5 L66.0 279.5 L64.5 275.0 L66.0 273.5 L74.0 272.5 L79.0 270.5 L88.0 269.5 L89.0 268.5 L98.0 267.5 L99.0 266.5 L101.0 267.5 L106.0 266.5 L108.5 264.0 L109.5 261.0 L107.5 255.0 L104.0 251.5 L91.0 246.5 L88.0 247.5 L84.5 251.0 L82.5 255.0 L80.5 256.0 L80.5 249.0 L79.5 246.0 L76.5 243.0 L79.5 237.0 L78.5 234.0 L75.0 230.5 L72.5 230.0 L75.5 222.0 L75.5 215.0 L73.5 209.0 L66.0 201.5 Z";
(() => {
const DAY = 864e5, pad = n => String(n).padStart(2, "0");
// win : jours du mois où il s'ouvre seul ; min : séances (Strava : 3) ; readMin / readMax : temps de lecture d'un arrêt (ms, selon le texte)
const RCP = { win: 7, min: 3, key: "recapSeen", readMin: 10000, readMax: 13500 };
const THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.module.min.js";
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MOIS_C = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const deM = n => /^[aeiouyàâéèêîôûh]/i.test(n) ? `d'${n}` : `de ${n}`;   // « mois d'octobre », « mois de novembre »
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const SPORT = { bike: ["Vélo", "--accent"], run: ["Course", "--info"], strength: ["Muscu", "--z7"], other: ["Autre", "--ghost"] };
// repères des anecdotes : kouign-amann individuel (≈ 100 g), point culminant de la Bretagne (Roc'h Ruz, IGN), Brest → Rennes à vol d'oiseau (calculé)
const REF = { kouign: 430, rochRuz: 385 };
const PWR = [["5", "5 s"], ["60", "1 min"], ["300", "5 min"], ["1200", "20 min"], ["3600", "1 h"]];

// ------------------------------------------------------------------ Carte : repère de icon-512.png (1 unité ≈ 0,7 km dans les deux sens)
const P0 = { x: 386, y: 265.5, lat: 48.1173, lon: -1.6778, kx: 106, ky: 160 };
const toIcon = (lat, lon) => [P0.x + (lon - P0.lon) * P0.kx, P0.y - (lat - P0.lat) * P0.ky];
const ISL = [[[19, 209], [23, 207.5], [28, 208], [31, 210], [29, 212], [25, 214], [21, 213.5]],   // Ouessant
  [[46.5, 278], [48.5, 277.4], [51, 278.3], [48.6, 279.2]],   // Sein
  [[190.5, 341.5], [195, 340], [201, 340.5], [203.5, 342.5], [199, 344.8], [193, 344.3]],   // Groix
  [[218, 383], [223, 381.5], [230, 384], [238, 389.5], [240, 394], [236, 398.5], [229, 396], [222, 391], [218.5, 387]],   // Belle-Île
  [[135.5, 165], [138, 163.6], [141, 164.5], [138.5, 166]], [[244.6, 149], [245.5, 146.6], [247, 147.5], [246.3, 149.9]]];   // Batz, Bréhat
// Boucle au départ de Rennes : [nom, lat, lon, lot de statistiques de l'arrêt]
const ROUTE = [["Rennes", 48.1173, -1.6778, "intro"], ["Mordelles", 48.074, -1.843], ["Paimpont", 48.020, -2.172, "velo"], ["Ploërmel", 47.932, -2.397],
  ["Josselin", 47.954, -2.547, "course"], ["Rohan", 48.069, -2.751], ["Pontivy", 48.068, -2.963, "regul"], ["Mûr-de-Bretagne", 48.200, -3.000, "effort"],
  ["Uzel", 48.280, -2.840], ["Moncontour", 48.358, -2.633, "forme"], ["Lamballe", 48.469, -2.517], ["Cap Fréhel", 48.684, -2.317, "records"],
  ["Saint-Cast", 48.630, -2.256], ["Dinard", 48.632, -2.061], ["Saint-Malo", 48.649, -2.026, "sommeil"], ["Combourg", 48.410, -1.750], ["Rennes", 48.1173, -1.6778, "maison"]];
const STOPS = { intro: "départ de la boucle", velo: "forêt de Brocéliande", course: "chemin de halage du canal", regul: "au cœur de la Bretagne",
  effort: "la côte du Tour de France", forme: "massif du Mené", records: "en haut des falaises", sommeil: "à la tombée de la nuit", maison: "retour à la maison" };
// Caméra à l'arrêt : largeur vue (unités), hauteur (rad), angle par rapport à l'arrivée du fil ; ox, oz : décalage du point visé
// (az : azimut imposé, 0 = depuis le sud, pour lire les colonnes de face)
const CAMS = { intro: { w: 46, el: .5, turn: .5 }, velo: { w: 42, el: .42, turn: .9 }, course: { w: 40, el: .42, turn: -.9 }, regul: { w: 50, el: .85, az: .1, ox: -16, oz: 3 },
  effort: { w: 40, el: .36, turn: 1.1 }, forme: { w: 46, el: .4, turn: -.8 }, records: { w: 40, el: .34, turn: .9 }, sommeil: { w: 62, el: .5, az: 0, ox: -26, oz: 12 },
  maison: { w: 64, el: .95, turn: .2 }, final: { w: 470, el: .9 } };

// ------------------------------------------------------------------ Formats
const nf = (n, d = 0) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d }).format(n).replace(/\u202f/g, "\u00a0");   // Barlow n'a pas l'espace fine
const kmTxt = v => nf(v, v < 100 ? 1 : 0);
const hmTxt = sec => { const m = Math.round(sec / 60), h = Math.floor(m / 60); return h ? `${h}\u00a0h\u00a0${pad(m % 60)}` : `${m}\u00a0min`; };   // insécables : « 41 h 09 » jamais coupé
const clockTxt = min => { const m = Math.round(min); return `${Math.floor(m / 60) % 24}:${pad(m % 60)}`; };
const paceTxt = s => { let m = Math.floor(s / 60), r = Math.round(s % 60); if (r === 60) { m++; r = 0; } return `${m}:${pad(r)}`; };
const timeTxt = sec => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`; };
const sgn = (v, d = 0) => (v > 0 ? "+" : v < 0 ? "−" : "±") + nf(Math.abs(v), d);
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [d, t = "00:00"] = s.split("T"), [y, m, dd] = d.split("-").map(Number), [h, mi] = t.split(":").map(Number); return new Date(y, m - 1, dd, h || 0, mi || 0); };
const dayTxt = dt => `${JOURS[dt.getDay()]} ${dt.getDate()}`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sum = (arr, f) => arr.reduce((s, a) => s + (f(a) || 0), 0);
const maxBy = (arr, f) => { let b = null, bv = -Infinity; for (const a of arr) { const v = f(a); if (v > bv) { bv = v; b = a; } } return b; };
const minBy = (arr, f) => maxBy(arr, a => -f(a));
const mean = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hav = (a, b) => { const r = Math.PI / 180, dl = (b[0] - a[0]) * r, dg = (b[1] - a[1]) * r, h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dg / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(h)); };
const BREST_RENNES = hav([48.390, -4.486], [48.1173, -1.6778]);
const SS = () => (typeof S !== "undefined" ? S : null);   // état de index.html (const globale, pas sur window)
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

// ------------------------------------------------------------------ Fonctions pures : le mois
const monthOf = now => { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); return { y: d.getFullYear(), m: d.getMonth() }; };
const mKey = (y, m) => `${y}-${pad(m + 1)}`;
const range = (y, m) => ({ t0: new Date(y, m, 1), t1: new Date(y, m + 1, 1) });
// s'ouvre seul : du 1er au 7, une fois par mois (le mois écoulé), s'il compte au moins 3 séances
function shouldAuto(now, seen, nActs) {
  const { y, m } = monthOf(now);
  return now.getDate() <= RCP.win && seen !== mKey(y, m) && nActs >= RCP.min;
}
const sportOf = a => window.Charge.sportOf(a);
const indoor = a => a.t === "VirtualRide" || a.tr === 1 || a.t === "treadmill_running" || a.t === "virtual_run";
// temps en mouvement (Strava) ; muscu et autres : durée de la séance (Garmin ne compte presque rien « en mouvement » en muscu)
const durOf = a => { const s = sportOf(a); return s === "bike" || s === "run" ? (a.mt || 0) : (a.et || a.mt || 0); };
const inRange = (a, t0, t1) => a.dt >= t0 && a.dt < t1;
function agg(list) {
  const z = () => ({ n: 0, sec: 0, km: 0, el: 0, outN: 0, outKm: 0, outSec: 0, inN: 0, inKm: 0, inSec: 0 });
  const o = { n: 0, sec: 0, cal: 0, days: new Set(), bike: z(), run: z(), strength: z(), other: z() };
  for (const a of list) {
    const s = sportOf(a), d = durOf(a), k = o[s];
    o.n++; o.sec += d; o.cal += a.cal || 0; o.days.add(ymd(a.dt));
    k.n++; k.sec += d; k.km += a.km || 0;
    if (indoor(a)) { k.inN++; k.inKm += a.km || 0; k.inSec += d; } else { k.outN++; k.outKm += a.km || 0; k.outSec += a.mt || 0; k.el += a.el || 0; }
  }
  o.km = o.bike.km + o.run.km; o.el = o.bike.el + o.run.el;
  return o;
}
// les `n` mois d'avant, seulement ceux entièrement couverts par l'historique
function monthsBefore(y, m, first, n = 12) {
  const out = [];
  for (let k = 1; k <= n; k++) { const t0 = new Date(y, m - k, 1), t1 = new Date(y, m - k + 1, 1); if (first != null && t0 >= first) out.push({ y: t0.getFullYear(), m: t0.getMonth(), t0, t1 }); }
  return out;
}
const rankOf = (v, others) => 1 + others.filter(o => o > v).length;
// dernière valeur d'une liste [[AAAA-MM-JJ, …]] avant une date (exclue)
const valueBefore = (list, t, i = 1) => { const k = ymd(t); let v = null; for (const e of list || []) if (e[0] < k && e[i] != null) v = e[i]; return v; };
// heures de coucher : minutes après 18 h (un coucher à 0 h 30 suit un coucher à 23 h 30), lever : minutes après minuit
const bedMin = s => { const d = parse(s); return (d.getHours() * 60 + d.getMinutes() - 1080 + 1440) % 1440; };
const wakeMin = s => { const d = parse(s); return d.getHours() * 60 + d.getMinutes(); };
function longestStreak(dates, t0, dim) {
  let best = 0, cur = 0, end = null;
  for (let i = 0; i < dim; i++) { const k = ymd(new Date(t0.getFullYear(), t0.getMonth(), 1 + i)); if (dates.has(k)) { cur++; if (cur > best) { best = cur; end = i + 1; } } else cur = 0; }
  return { n: best, from: end ? end - best + 1 : null, to: end };
}
function nightsOf(days, t0, t1) {
  const a = ymd(t0), b = ymd(t1);
  return Object.values(days || {}).filter(d => d && d.d >= a && d.d < b && d.sl > 0).sort((x, y) => x.d < y.d ? -1 : 1);
}
function sleepAgg(N) {
  if (!N.length) return null;
  const sl = mean(N.map(d => d.sl)), sc = N.filter(d => d.score > 0), hrv = N.filter(d => d.hrv > 0), rhr = N.filter(d => d.rhr > 0);
  const bed = N.filter(d => d.bed), wake = N.filter(d => d.wake);
  return { n: N.length, sl, total: sum(N, d => d.sl), score: sc.length ? mean(sc.map(d => d.score)) : null, n8: N.filter(d => d.sl >= 8 * 3600).length,
    bed: bed.length ? (mean(bed.map(d => bedMin(d.bed))) + 1080) % 1440 : null, wake: wake.length ? mean(wake.map(d => wakeMin(d.wake))) : null,
    hrv: hrv.length ? mean(hrv.map(d => d.hrv)) : null, rhr: rhr.length ? mean(rhr.map(d => d.rhr)) : null, rhrMin: rhr.length ? Math.min(...rhr.map(d => d.rhr)) : null,
    best: maxBy(sc, d => d.score * 1e6 + d.sl) };
}

// Tout le mois : acts = S.all (avec dt, km), rec = data/recovery.json, traces = data/traces.json
function gather(acts, rec, y, m, traces = {}) {
  const C = window.Charge, { t0, t1 } = range(y, m), dim = Math.round((t1 - t0) / DAY), p = C.params();
  const A = acts.filter(a => inRange(a, t0, t1)), pm = new Date(y, m - 1, 1);
  const first = acts.length ? new Date(Math.min(...acts.map(a => a.dt.getTime()))) : null;
  const H = monthsBefore(y, m, first).map(h => ({ ...h, a: agg(acts.filter(a => inRange(a, h.t0, h.t1))) }));
  const cur = agg(A), prevH = H.find(h => h.m === pm.getMonth() && h.y === pm.getFullYear()), prev = prevH ? prevH.a : agg(acts.filter(a => inRange(a, pm, t0)));
  const R = { y, m, key: mKey(y, m), name: MOIS[m], Name: MOIS[m][0].toUpperCase() + MOIS[m].slice(1), prevName: MOIS[pm.getMonth()], t0, t1, dim, cur, prev, nHist: H.length, A };
  const avgOf = f => H.length ? mean(H.map(h => f(h.a))) : null;
  R.avg = { sec: avgOf(a => a.sec), n: avgOf(a => a.n), bike: avgOf(a => a.bike.km), run: avgOf(a => a.run.km), days: avgOf(a => a.days.size) };
  R.rankSec = rankOf(cur.sec, H.map(h => h.a.sec));
  const profile = (rec && rec.profile) || {}, days = (rec && rec.days) || {};

  // vélo
  const rides = A.filter(a => sportOf(a) === "bike");
  if (rides.length) {
    const np = rides.filter(a => a.np > 0 && a.mt > 0), lg = maxBy(rides, a => a.km);
    R.bike = { ...cur.bike, prevKm: prev.bike.km, avgKm: R.avg.bike, longest: lg && { km: lg.km, dt: lg.dt, in: indoor(lg) },
      np: np.length ? sum(np, a => a.np * a.mt) / sum(np, a => a.mt) : null };
  }
  // course
  const runs = A.filter(a => sportOf(a) === "run");
  if (runs.length) {
    const out = runs.filter(a => !indoor(a) && a.km > 0 && a.mt > 0), pOut = acts.filter(a => inRange(a, pm, t0) && sportOf(a) === "run" && !indoor(a) && a.km > 0 && a.mt > 0);
    const five = out.filter(a => a.km >= 5), lg = maxBy(runs, a => a.km), bp = minBy(five, a => a.mt / a.km);
    const hist = profile.run && profile.run.races && profile.run.races.hist, Rp = window.Reprise && window.Reprise._;
    const rep = Rp ? { k0: Rp.progress(acts, t0).k, k1: Rp.progress(acts, t1).k, n: Rp.LADDER.length, started: Rp.progress(acts, t1).started } : null;
    R.run = { ...cur.run, prevKm: prev.run.km, pace: out.length ? sum(out, a => a.mt) / sum(out, a => a.km) : null,
      prevPace: pOut.length ? sum(pOut, a => a.mt) / sum(pOut, a => a.km) : null, longest: lg && { km: lg.km, dt: lg.dt },
      best5: bp && { pace: bp.mt / bp.km, km: bp.km, dt: bp.dt }, p10: hist ? { from: valueBefore(hist, t0, 2), to: valueBefore(hist, t1, 2) } : null, rep };
  }
  // régularité (calendrier jour par jour : durée et sport principal)
  const per = Array.from({ length: dim }, (_, i) => ({ d: i + 1, sec: 0, by: {} }));
  A.forEach(a => { const c = per[a.dt.getDate() - 1], s = sportOf(a), d = durOf(a); c.sec += d; c.by[s] = (c.by[s] || 0) + d; });
  per.forEach(c => { c.sp = c.sec ? Object.entries(c.by).sort((x, z) => z[1] - x[1])[0][0] : null; });
  const wk = Array(7).fill(0); A.forEach(a => wk[a.dt.getDay()]++);
  const top = wk.indexOf(Math.max(...wk)), early = minBy(A, a => a.dt.getHours() * 60 + a.dt.getMinutes());
  R.regul = { active: cur.days.size, dim, prevActive: prev.days.size, prevDim: Math.round((t0 - pm) / DAY), streak: longestStreak(cur.days, t0, dim),
    top: { day: top, n: wk[top] }, early: early && { min: early.dt.getHours() * 60 + early.dt.getMinutes(), sp: sportOf(early), dt: early.dt },
    strength: cur.strength.n, cal: per, offset: (t0.getDay() + 6) % 7 };

  // charge et intensité
  const loads = C.dayLoads(acts, p), mload = (a, b) => { let s = 0; for (let d = new Date(a); d < b; d.setDate(d.getDate() + 1)) s += loads[ymd(d)] || 0; return s; };
  const L = mload(t0, t1), LH = H.map(h => mload(h.t0, h.t1)), dayL = per.map(c => ({ d: c.d, v: loads[ymd(new Date(y, m, c.d))] || 0 }));
  const weeks = []; for (let d = new Date(y, m, 1 - (t0.getDay() + 6) % 7); d < t1; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) {
    const th = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3); if (th >= t0 && th < t1) weeks.push({ mon: new Date(d), v: mload(d, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) }); }
  const hz = [0, 0, 0, 0, 0]; A.filter(a => ["bike", "run"].includes(sportOf(a)) && Array.isArray(a.hz)).forEach(a => a.hz.forEach((v, i) => { if (i < 5) hz[i] += v || 0; }));
  const hzT = hz.reduce((a, b) => a + b, 0);
  R.effort = { load: L, avg: LH.length ? mean(LH) : null, rank: rankOf(L, LH), bigDay: maxBy(dayL, c => c.v), bigWeek: maxBy(weeks, w => w.v), hz, hzT,
    easy: hzT ? (hz[0] + hz[1]) / hzT : null, z3: hzT ? hz[2] / hzT : null };

  // forme (niveau = fenêtre de 120 jours, comme le Plan et la Synthèse)
  const fS = C.series(loads, t0, 120), fE = C.series(loads, t1, 120);
  const ftpAt = t => { const Y = window.Synthese && window.Synthese._; if (!Y || !Y.ftpPoints) return null; const pts = Y.ftpPoints(acts, t.getTime() - 1); return pts.length ? pts[pts.length - 1].v : null; };
  const W = (profile.weight || []).filter(e => e[0] >= ymd(t0) && e[0] < ymd(t1));
  R.forme = { from: fS.ctl, to: fE.ctl, tsb: fE.tsb, ftp: p.ftp, ftpFrom: ftpAt(t0), ftpTo: ftpAt(t1), vo2From: valueBefore(profile.vo2, t0), vo2To: valueBefore(profile.vo2, t1),
    kgFrom: W.length ? W[0][1] : null, kgTo: W.length ? W[W.length - 1][1] : null, kgN: W.length };

  // records : meilleurs efforts de puissance du mois contre les 12 mois d'avant
  const yr0 = new Date(y - 1, m, 1), before = acts.filter(a => a.pc && sportOf(a) === "bike" && a.dt >= yr0 && a.dt < t0);
  const kg = valueBefore(profile.weight, t1) || +lsGet("bwWeight") || null;
  const pw = PWR.map(([k, l]) => { const b = maxBy(rides.filter(a => a.pc && a.pc[k] > 0), a => a.pc[k]), pv = Math.max(0, ...before.map(a => (a.pc[k] || 0)));
    return b ? { k, l, w: b.pc[k], dt: b.dt, prev: pv || null, rec: !pv || b.pc[k] >= pv, share: pv ? b.pc[k] / pv : null } : null; }).filter(Boolean);
  const runsY = acts.filter(a => sportOf(a) === "run" && !indoor(a) && a.km >= 5 && a.mt > 0 && a.dt >= yr0 && a.dt < t0), bestY = minBy(runsY, a => a.mt / a.km);
  const pr = (profile.run && profile.run.pr) || {}, PRN = { "1k": "1 km", "1mi": "1 mile", "5k": "5 km", "10k": "10 km", hm: "semi", m: "marathon" };
  R.records = { pw, kg, run: R.run && R.run.best5 ? { pace: R.run.best5.pace, km: R.run.best5.km, dt: R.run.best5.dt, prev: bestY ? bestY.mt / bestY.km : null } : null,
    garmin: Object.entries(pr).filter(([, v]) => Array.isArray(v) && v[1] >= ymd(t0) && v[1] < ymd(t1)).map(([k, v]) => ({ l: PRN[k] || k, sec: v[0], dt: parse(v[1]) })) };
  R.records.n = pw.filter(r => r.rec && r.prev).length + (R.records.run && R.records.run.prev && R.records.run.pace <= R.records.run.prev ? 1 : 0) + R.records.garmin.length;

  // sommeil (nuits datées du réveil)
  const N = nightsOf(days, t0, t1), SA = sleepAgg(N);
  if (SA) {
    const dd = Object.keys(days).sort(), sFirst = dd.length ? parse(dd[0]) : null;
    const SH = monthsBefore(y, m, sFirst).map(h => sleepAgg(nightsOf(days, h.t0, h.t1))).filter(s => s && s.n >= 10);
    const PN = sleepAgg(nightsOf(days, pm, t0)), DM = Object.values(days).filter(d => d && d.d >= ymd(t0) && d.d < ymd(t1) && d.steps > 0);
    R.sleep = { ...SA, prev: PN, rank: rankOf(SA.sl, SH.map(s => s.sl)), nHist: SH.length, avg: SH.length ? mean(SH.map(s => s.sl)) : null,
      steps: sum(DM, d => d.steps), stepDays: DM.length, nights: N.map(d => ({ d: +d.d.slice(8), h: d.sl / 3600, score: d.score || null })) };
  }

  // anecdotes
  const F = [], cal = cur.cal, dist = cur.km, el = cur.el, beats = sum(A.filter(a => a.hr > 0), a => a.hr * a.mt / 60), hrA = A.filter(a => a.hr > 0 && a.mt > 0);
  if (cal >= REF.kouign) F.push({ n: nf(cal / REF.kouign), t: "kouign-amann", sub: `≈ ${REF.kouign} kcal l'un : ${nf(cal)} kcal dépensées à l'effort` });
  if (dist >= 50) F.push({ n: nf(dist / BREST_RENNES, 1), t: "fois Brest → Rennes", sub: `${nf(BREST_RENNES)} km à vol d'oiseau : tu as fait ${nf(dist)} km à vélo et à pied` });
  if (el >= REF.rochRuz) F.push({ n: nf(el / REF.rochRuz, 1), t: "fois le Roc'h Ruz", sub: `point culminant de la Bretagne (${REF.rochRuz} m) : ${nf(el)} m de D+ dehors` });
  if (beats > 0) F.push({ n: nf(beats), t: "battements de cœur à l'effort", sub: `${nf(sum(hrA, a => a.hr * a.mt) / sum(hrA, a => a.mt))} bpm de moyenne en séance` });
  if (R.sleep) F.push({ n: nf(R.sleep.total / 3600), t: "heures de sommeil", sub: `soit ${nf(R.sleep.total / DAY, 1)} jours entiers à dormir` });
  if (R.sleep && R.sleep.steps) F.push({ n: nf(R.sleep.steps), t: "pas", sub: `${nf(R.sleep.steps / R.sleep.stepDays)} par jour en moyenne` });
  if (R.regul.early) F.push({ n: clockTxt(R.regul.early.min), t: "ta séance la plus matinale", sub: `${SPORT[R.regul.early.sp][0].toLowerCase()}, le ${dayTxt(R.regul.early.dt)}` });
  R.facts = F.slice(0, 4);

  // carte de chaleur : sorties dehors du mois (traces déjà publiées et tronquées autour du départ)
  R.heat = A.filter(a => !indoor(a) && traces[a.id] && traces[a.id].length > 1).map(a => traces[a.id]);
  R.verdict = verdict(R);
  return R;
}
// la phrase du mois (écran final), en trois morceaux calculés
function verdict(R) {
  const c = R.cur, a = R.avg.sec;
  const vol = R.nHist >= 3 && R.rankSec === 1 ? "ton mois le plus actif des 12 derniers mois" : a == null ? `${hmTxt(c.sec)} d'entraînement`
    : c.sec > a * 1.05 ? "plus actif que ta moyenne" : c.sec < a * .95 ? "moins actif que ta moyenne" : "dans ta moyenne d'heures";
  const d = R.forme.to - R.forme.from, rel = R.forme.from > 0 ? d / R.forme.from : 0;
  const fo = rel > .03 ? "niveau d'entraînement en hausse" : rel < -.03 ? "niveau d'entraînement en baisse" : "niveau d'entraînement stable";
  const sl = R.sleep ? (R.sleep.sl >= 7.5 * 3600 ? `des nuits longues (${hmTxt(R.sleep.sl)})` : R.sleep.sl < 7 * 3600 ? `des nuits courtes (${hmTxt(R.sleep.sl)})` : `des nuits correctes (${hmTxt(R.sleep.sl)})`) : null;
  return `${R.Name} : ${vol}, ${fo}${sl ? ` et ${sl}` : ""}.`;
}

// ------------------------------------------------------------------ Cartes (une par arrêt) : phrase-réponse, puis les chiffres avec leur repère
const pill = (cur, ref, { d = 0, unit = "", pct = true, upGood = true, txt } = {}) => {
  if (cur == null || ref == null || !(ref > 0 || ref < 0)) return "";
  const delta = cur - ref, rel = delta / ref * 100, v = pct ? rel : delta;
  if (Math.abs(v) < (pct ? 1 : Math.pow(10, -d) / 2)) return `<span class="dpill">= ${txt || ""}</span>`;
  const cls = upGood == null ? "" : (delta > 0) === upGood ? "good" : "warn";
  return `<span class="dpill ${cls}">${delta > 0 ? "↑" : "↓"} ${txt || (pct ? `${sgn(v)} %` : `${sgn(v, d)}${unit}`)}</span>`;
};
const tiles = arr => `<div class="rc-tiles">${arr.filter(Boolean).map(([l, v, s]) => `<div><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ""}</div>`).join("")}</div>`;
const bigN = (v, unit, ref) => `<div class="rc-big"><b>${v}</b>${unit ? `<span>${unit}</span>` : ""}</div>${ref ? `<p class="rc-ref">${ref}</p>` : ""}`;
const meth = (...s) => `<p class="rc-meth">${s.filter(Boolean).map(x => `<span>${x}</span>`).join("")}</p>`;
const rankMonth = (r, adj) => r === 1 ? `ton mois le plus ${adj} des 12 derniers` : `ton ${r}e mois le plus ${adj} des 12 derniers`;

function slides(R) {
  const S = [], c = R.cur, pn = R.prevName;
  // 1. le mois en bref
  {
    const a = R.avg.sec, rk = R.nHist >= 3 && R.rankSec <= 3 ? rankMonth(R.rankSec, "actif") : a == null ? "" : c.sec >= a ? `plus que ta moyenne mensuelle (${hmTxt(a)})` : `moins que ta moyenne mensuelle (${hmTxt(a)})`;
    const parts = ["bike", "run", "strength", "other"].filter(k => c[k].n);
    const bar = `<div class="rc-split" role="img" aria-label="Temps par sport">${parts.map(k => `<i style="flex:${c[k].sec};background:var(${SPORT[k][1]})"></i>`).join("")}</div>
      <div class="rc-leg">${parts.map(k => `<span><i style="background:var(${SPORT[k][1]})"></i>${SPORT[k][0]} <b>${c[k].n}</b> · ${hmTxt(c[k].sec)}</span>`).join("")}</div>`;
    S.push({ id: "intro", title: `Ton mois ${deM(R.name)}`,
      ans: `${c.n} séances sur ${c.days.size} jours, ${hmTxt(c.sec)} d'entraînement${rk ? ` : ${rk}` : ""}.`,
      html: bigN(hmTxt(c.sec), "", `${pill(c.sec, R.prev.sec)} sur ${pn} (${hmTxt(R.prev.sec)})${a != null ? ` · moyenne des 12 mois : ${hmTxt(a)}` : ""}`) + bar
        + meth("temps en mouvement ; muscu : durée de la séance", R.nHist ? `12 mois : ${R.nHist} mois d'historique` : "") });
  }
  // 2. vélo
  if (R.bike) {
    const B = R.bike, cmp = B.prevKm > 0 ? `${Math.abs(Math.round((B.km / B.prevKm - 1) * 100))} % de ${B.km >= B.prevKm ? "plus" : "moins"} qu'en ${pn}` : `rien en ${pn}`;
    S.push({ id: "velo", title: "À vélo", ans: `${kmTxt(B.km)} km en ${B.n} sortie${B.n > 1 ? "s" : ""}, ${cmp}${B.inN ? `, dont ${kmTxt(B.inKm)} km sur home trainer` : ""}.`,
      html: bigN(kmTxt(B.km), "km", `${pill(B.km, B.prevKm)} sur ${pn} (${kmTxt(B.prevKm)} km)${B.avgKm != null ? ` · moyenne 12 mois : ${kmTxt(B.avgKm)} km` : ""}`)
        + tiles([["Temps", hmTxt(B.sec), `${B.n} sortie${B.n > 1 ? "s" : ""}`],
          B.outN ? ["Dehors", `${kmTxt(B.outKm)} km`, `${B.outN} sortie${B.outN > 1 ? "s" : ""} · ${nf(B.el)} m D+`] : ["Dehors", "aucune", "tout sur home trainer"],
          B.inN ? ["Home trainer", hmTxt(B.inSec), `${B.inN} séance${B.inN > 1 ? "s" : ""}`] : null,
          B.longest ? ["La plus longue", `${kmTxt(B.longest.km)} km`, `${dayTxt(B.longest.dt)}${B.longest.in ? " · home trainer" : ""}`] : null,
          B.np ? ["Puissance normalisée", `${nf(B.np)} W`, "moyenne pondérée par le temps"] : null])
        + meth("home trainer : distance virtuelle de MyWhoosh") });
  }
  // 3. course
  if (R.run) {
    const U = R.run, rep = U.rep && U.rep.started ? ` Reprise : palier ${U.rep.k0 + 1} → ${U.rep.k1 + 1} sur ${U.rep.n}.` : "";
    S.push({ id: "course", title: "Course à pied", ans: `${kmTxt(U.km)} km en ${U.n} sortie${U.n > 1 ? "s" : ""}${U.pace ? `, à ${paceTxt(U.pace)} /km de moyenne` : ""}.${rep}`,
      html: bigN(kmTxt(U.km), "km", `${pill(U.km, U.prevKm)} sur ${pn} (${kmTxt(U.prevKm)} km) · ${hmTxt(U.sec)} de course`)
        + tiles([U.pace ? ["Allure moyenne", `${paceTxt(U.pace)} /km`, U.prevPace ? `${paceTxt(U.prevPace)} en ${pn}` : "dehors"] : null,
          U.longest ? ["La plus longue", `${kmTxt(U.longest.km)} km`, dayTxt(U.longest.dt)] : null,
          U.best5 ? ["Meilleure allure ≥ 5 km", `${paceTxt(U.best5.pace)} /km`, `${kmTxt(U.best5.km)} km, ${dayTxt(U.best5.dt)}`] : null,
          U.p10 && U.p10.to ? ["10 km prédit", timeTxt(U.p10.to), U.p10.from ? `${timeTxt(U.p10.from)} au 1er ${R.name} (${sgn(U.p10.to - U.p10.from)} s)` : "Garmin"] : null])
        + meth("allures : sorties dehors", "10 km prédit : Garmin") });
  }
  // 4. régularité (calendrier 3D)
  {
    const G = R.regul, st = G.streak, prevShare = G.prevDim ? G.prevActive / G.prevDim : null;
    S.push({ id: "regul", title: "Régularité", ans: `Actif ${G.active} jours sur ${G.dim}${st.n > 1 ? `, avec ${st.n} jours d'affilée au plus long (du ${st.from} au ${st.to})` : ""}.`,
      html: bigN(`${G.active}`, `jours actifs sur ${G.dim}`, `${pill(G.active / G.dim, prevShare, { txt: `${G.prevActive} sur ${G.prevDim}` })} en ${pn}${R.avg.days != null ? ` · moyenne des 12 mois : ${nf(R.avg.days)} jours` : ""}`)
        + tiles([["Jour préféré", JOURS[G.top.day], `${G.top.n} séance${G.top.n > 1 ? "s" : ""}`], G.strength ? ["Muscu", `${G.strength} séance${G.strength > 1 ? "s" : ""}`, `${nf(G.strength / (G.dim / 7), 1)} par semaine`] : null,
          ["Repos", `${G.dim - G.active} jour${G.dim - G.active > 1 ? "s" : ""}`, "sans aucune séance"]])
        + meth("un jour par colonne, une semaine par rangée, hauteur = durée"), bars: "cal" });
  }
  // 5. intensité et charge
  {
    const E = R.effort, z = window.Zones && E.hzT ? window.Zones.zbar(E.hz) : "";
    const cmp = E.avg ? `${Math.abs(Math.round((E.load / E.avg - 1) * 100))} % ${E.load >= E.avg ? "au-dessus" : "en dessous"} de ta moyenne des 12 mois (${nf(E.avg)})` : "";
    S.push({ id: "effort", title: "Intensité et charge", ans: `Charge du mois : ${nf(E.load)}${cmp ? `, ${cmp}` : ""}${E.easy != null ? ` ; ${nf(E.easy * 100)} % de ton temps cardio en facile, pour une cible de 80 %` : ""}.`,
      html: bigN(nf(E.load), "de charge", R.nHist >= 3 && E.rank <= 3 ? rankMonth(E.rank, "chargé") : "")
        + z + tiles([E.bigWeek ? ["Plus grosse semaine", nf(E.bigWeek.v), `du lundi ${E.bigWeek.mon.getDate()} ${MOIS_C[E.bigWeek.mon.getMonth()]}`] : null,
          E.bigDay && E.bigDay.v > 0 ? ["Plus grosse journée", nf(E.bigDay.v), dayTxt(new Date(R.y, R.m, E.bigDay.d))] : null,
          E.z3 != null ? ["Zone 3", `${nf(E.z3 * 100)} %`, E.z3 > .2 ? "au-dessus du repère de 20 %" : "sous le repère de 20 %"] : null])
        + meth("charge : vélo à la puissance, course à l'allure seuil", "zones cardio : vélo et course") });
  }
  // 6. forme
  {
    const F = R.forme, d = F.to - F.from, rel = F.from > 0 ? d / F.from : 0;
    const word = rel > .03 ? "tu as gagné en forme" : rel < -.03 ? "tu as levé le pied" : "tu as tenu ton niveau";
    const fr = F.tsb > 5 ? "frais" : F.tsb > -10 ? "équilibré" : F.tsb > -25 ? "chargé" : "très chargé";
    S.push({ id: "forme", title: "Ta forme", ans: `Niveau d'entraînement ${nf(F.from)} → ${nf(F.to)} sur le mois : ${word}.`,
      html: bigN(nf(F.to), "niveau d'entraînement", `${pill(F.to, F.from, { pct: false, unit: " pts" })} depuis le 1er ${R.name} (${nf(F.from)}) · fraîcheur au ${R.dim} : ${sgn(F.tsb)} (${fr})`)
        + tiles([F.ftpTo ? ["FTP mesurée", `${nf(F.ftpTo)} W`, F.ftpFrom ? `${nf(F.ftpFrom)} W au 1er ${R.name}` : "20 min × 95 % ou 1 h"] : ["FTP de travail", `${nf(F.ftp)} W`, "celle du Plan"],
          F.vo2To ? ["VO2max vélo", nf(F.vo2To), F.vo2From ? `${nf(F.vo2From)} au 1er ${R.name}` : "Garmin"] : null,
          F.kgTo ? ["Poids", `${nf(F.kgTo, 1)} kg`, F.kgN > 1 ? `${nf(F.kgFrom, 1)} kg à la 1re pesée (${F.kgN} pesées)` : "une pesée"] : null])
        + meth("niveau : charge 42 j, fenêtre de 120 j comme le Plan", "FTP : meilleur 20 min × 95 % ou 1 h sur 4 semaines") });
  }
  // 7. records
  {
    const P = R.records, kg = P.kg, best = P.pw.filter(r => r.rec && r.prev), close = maxBy(P.pw.filter(r => !r.rec), r => r.share);
    const ans = P.n ? `${P.n} record${P.n > 1 ? "s" : ""} ce mois-ci${best.length ? ` : ${best.map(r => `${r.l} (${nf(r.w)} W)`).join(", ")}` : ""}.`
      : close ? `Pas de record cette fois : ton meilleur ${close.l} est à ${nf(close.share * 100)} % de ton record des 12 mois.` : "Pas d'effort de puissance enregistré ce mois-ci.";
    const rows = P.pw.map(r => `<div class="rc-row"><span>${r.l}</span><b>${nf(r.w)} W${kg ? `<small>${nf(r.w / kg, 1)} W/kg</small>` : ""}</b><em class="${r.rec ? "ok" : ""}">${r.rec ? (r.prev ? "record des 12 mois" : "premier effort mesuré") : `${nf(r.share * 100)} % du record (${nf(r.prev)} W)`}</em></div>`).join("");
    const run = P.run ? `<div class="rc-row"><span>Allure ≥ 5 km</span><b>${paceTxt(P.run.pace)} /km</b><em class="${P.run.prev && P.run.pace <= P.run.prev ? "ok" : ""}">${P.run.prev ? (P.run.pace <= P.run.prev ? "record des 12 mois" : `record : ${paceTxt(P.run.prev)} /km`) : "première mesure"}</em></div>` : "";
    const gm = P.garmin.length ? `<p class="rc-note">Records Garmin battus : ${P.garmin.map(g => `${g.l} en ${timeTxt(g.sec)} (${dayTxt(g.dt)})`).join(", ")}.</p>` : "";
    if (rows || run || gm) S.push({ id: "records", title: "Tes meilleurs efforts", ans, html: `<div class="rc-rows">${rows}${run}</div>${gm}` + meth("puissance : meilleur effort du mois contre les 12 mois d'avant", kg ? `W/kg à ${nf(kg, 1)} kg` : "") });
  }
  // 8. sommeil (une colonne par nuit)
  if (R.sleep) {
    const Z = R.sleep, P = Z.prev, d = P ? Z.sl - P.sl : null;
    const rk = Z.nHist >= 3 && Z.rank === 1 ? " : ta meilleure moyenne de l'année" : "";
    S.push({ id: "sommeil", title: "Ton sommeil", ans: `${hmTxt(Z.sl)} de sommeil par nuit en moyenne${d != null ? `, ${Math.abs(d) < 60 ? "comme" : `${hmTxt(Math.abs(d))} de ${d > 0 ? "plus" : "moins"}`} qu'en ${pn}` : ""}${rk}.`,
      html: bigN(hmTxt(Z.sl), "par nuit", `${P ? `${pill(Z.sl, P.sl, { pct: false, txt: `${d > 0 ? "+" : "−"}${hmTxt(Math.abs(d))}` })} sur ${pn} · ` : ""}${Z.avg != null ? `moyenne des 12 mois : ${hmTxt(Z.avg)}` : ""}`)
        + tiles([Z.bed != null ? ["Coucher · lever", `${clockTxt(Z.bed)} · ${clockTxt(Z.wake)}`, "en moyenne"] : null,
          ["Nuits de 8 h et plus", `${Z.n8} sur ${Z.n}`, Z.score != null ? `score moyen ${nf(Z.score)}` : ""],
          Z.best ? ["Meilleure nuit", `${nf(Z.best.score)}/100`, `${hmTxt(Z.best.sl)}, ${dayTxt(parse(Z.best.d))}`] : null,
          Z.hrv != null ? ["VFC moyenne", `${nf(Z.hrv)} ms`, P && P.hrv ? `${nf(P.hrv)} ms en ${pn}` : ""] : null,
          Z.rhr != null ? ["Cœur au repos", `${nf(Z.rhr)} bpm`, `au plus bas ${nf(Z.rhrMin)}`] : null])
        + meth("une colonne par nuit (datée du réveil), trait = 8 h"), bars: "sleep" });
  }
  // 9. anecdotes et carte de chaleur, retour à Rennes
  if (R.facts.length || R.heat.length) {
    S.push({ id: "maison", title: "Le mois en anecdotes", heat: true,
      ans: R.heat.length ? `Retour à Rennes, avec ta carte de chaleur : ${R.heat.length} sortie${R.heat.length > 1 ? "s" : ""} dehors ce mois-ci.` : `Retour à Rennes : ton mois en quelques repères.`,
      html: `<div class="rc-facts">${R.facts.map(f => `<div class="fact"><div class="n">${esc(f.n)}</div><div class="t">${esc(f.t)}<small>${esc(f.sub)}</small></div></div>`).join("")}</div>`
        + meth(R.heat.length ? "tracés tronqués au départ, comme dans Activités" : "") });
  }
  // 10. toute la Bretagne : l'image du mois
  {
    const Z = R.sleep;
    S.push({ id: "final", title: `${R.Name} ${R.y} en une image`, ans: R.verdict, final: true,
      html: tiles([["Entraînement", hmTxt(c.sec), `${c.n} séances`], ["Vélo", `${kmTxt(c.bike.km)} km`, `${c.bike.n} sorties`], c.run.n ? ["Course", `${kmTxt(c.run.km)} km`, `${c.run.n} sorties`] : null,
        ["Charge", nf(R.effort.load), R.effort.avg ? `moyenne ${nf(R.effort.avg)}` : ""], ["Niveau", `${nf(R.forme.from)} → ${nf(R.forme.to)}`, "d'entraînement"], Z ? ["Sommeil", hmTxt(Z.sl), "par nuit"] : null])
        + `<div class="rc-actions"><button class="btn rc-share" type="button">Partager l'image</button><button class="btn rc-again" type="button">Revoir</button><button class="btn rc-done" type="button">Fermer</button></div>` });
  }
  S.forEach(x => { x.read = readOf(x); });
  return S;
}
// temps passé à un arrêt (après le trajet) : 10 s, plus 12 ms par caractère affiché, 13,5 s au plus (demande de Nathan : plus de temps dans chaque zone)
const readOf = s => clamp(7000 + 12 * (s.ans + " " + s.html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").length, RCP.readMin, RCP.readMax);

// ------------------------------------------------------------------ Fonctions pures : le fil
const parsePath = d => (d || "").match(/[\d.]+\s+[\d.]+/g)?.map(p => p.split(/\s+/).map(Number)) || [];
function inPoly(P, x, y) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function nearestSeg(P, x, y) {
  let best = null;
  for (let i = 0; i < P.length; i++) { const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? clamp(((x - ax) * dx + (y - ay) * dy) / L, 0, 1) : 0, px = ax + t * dx, py = ay + t * dy, d = Math.hypot(x - px, y - py);
    if (!best || d < best.d) best = { d, px, py }; }
  return best;
}
// la carte du logo est simplifiée : Saint-Malo ou le cap Fréhel tombent en mer. On ramène chaque point à 2 unités dans les terres.
function snapIn(P, x, y, m = 2) {
  const inside = inPoly(P, x, y), n = nearestSeg(P, x, y);
  if (inside && n.d >= m) return [x, y];
  for (let k = 1; k <= 40; k++) {   // vers l'intérieur, en s'éloignant du point de côte le plus proche (ou en le traversant)
    const ux = (x - n.px) / (n.d || 1), uy = (y - n.py) / (n.d || 1), s = inside ? 1 : -1, qx = n.px + s * ux * (m + k * .25), qy = n.py + s * uy * (m + k * .25);
    if (inPoly(P, qx, qy) && nearestSeg(P, qx, qy).d >= m * .9) return [qx, qy];
  }
  return [x, y];
}

// ------------------------------------------------------------------ Scène 3D (three.js)
const css = (el, v) => getComputedStyle(el).getPropertyValue(v).trim() || "#ff5b1f";
function relief() {
  const R = window.BW_RELIEF; if (!R) return null;
  const bin = atob(R.b), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  const at = (x, y) => {   // altitude (m) bilinéaire en coordonnées du logo
    const gx = clamp((x - R.x0) / R.s, 0, R.w - 1.001), gy = clamp((y - R.y0) / R.s, 0, R.h - 1.001), i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, v = (ii, jj) => a[jj * R.w + ii] * R.k;
    return v(i, j) * (1 - fx) * (1 - fy) + v(i + 1, j) * fx * (1 - fy) + v(i, j + 1) * (1 - fx) * fy + v(i + 1, j + 1) * fx * fy;
  };
  return { ...R, a, at };
}
// courbes de niveau (marching squares) sur la grille de relief : segments en coordonnées du logo
function contours(Rl, levels) {
  const out = [], v = (i, j) => Rl.a[j * Rl.w + i] * Rl.k, X = i => Rl.x0 + i * Rl.s, Y = j => Rl.y0 + j * Rl.s;
  for (const L of levels) { const segs = [];
    for (let j = 0; j < Rl.h - 1; j++) for (let i = 0; i < Rl.w - 1; i++) {
      const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1), k = (a >= L) | (b >= L) << 1 | (c >= L) << 2 | (d >= L) << 3; if (!k || k === 15) continue;
      const e = [], ip = (p, q, x0, y0, x1, y1) => { const t = (L - p) / (q - p); return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; };
      if ((a >= L) !== (b >= L)) e.push(ip(a, b, X(i), Y(j), X(i + 1), Y(j)));
      if ((b >= L) !== (c >= L)) e.push(ip(b, c, X(i + 1), Y(j), X(i + 1), Y(j + 1)));
      if ((c >= L) !== (d >= L)) e.push(ip(c, d, X(i + 1), Y(j + 1), X(i), Y(j + 1)));
      if ((d >= L) !== (a >= L)) e.push(ip(d, a, X(i), Y(j + 1), X(i), Y(j)));
      if (e.length >= 2) segs.push([e[0], e[1]]); if (e.length === 4) segs.push([e[2], e[3]]);
    }
    out.push({ L, segs }); }
  return out;
}

const CX = 250, CZ = 265, EXAG = 20 / 697;   // origine de la scène (coordonnées du logo) ; relief exagéré 20 fois (1 unité ≈ 697 m)
function buildScene(T, canvas, R, SL, coast) {
  const root = canvas.closest("#recap"), col = { acc: css(root, "--accent"), info: css(root, "--info"), z7: css(root, "--z7"), ghost: css(root, "--ghost"), good: css(root, "--good"), warn: css(root, "--warn"), bad: css(root, "--bad") };
  const BG = 0x060709, Rl = relief(), H = (x, z) => Rl ? Rl.at(x + CX, z + CZ) * EXAG : 0, W = (x, y) => [x - CX, y - CZ];
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setClearColor(BG, 1);
  const scene = new T.Scene(); scene.fog = new T.Fog(BG, 80, 300);
  const camera = new T.PerspectiveCamera(46, 1, .3, 4000);
  scene.add(new T.HemisphereLight(0xcfd8ff, 0x16120e, .75));
  const sun = new T.DirectionalLight(0xfff1e0, 3.4); sun.position.set(-90, 62, -55); scene.add(sun);   // soleil bas au nord-ouest : le relief se lit
  const disposables = [];
  const keep = o => (disposables.push(o), o);

  // terrain : grille de relief, texture terre / mer + courbes de niveau dessinées sur un canevas
  const gw = Rl ? Rl.w : 2, gh = Rl ? Rl.h : 2, gs = Rl ? Rl.s : 448, x0 = Rl ? Rl.x0 : 14, y0 = Rl ? Rl.y0 : 136, Wd = (gw - 1) * gs, Hd = (gh - 1) * gs;
  const geo = keep(new T.PlaneGeometry(Wd, Hd, gw - 1, gh - 1)); geo.rotateX(-Math.PI / 2); geo.translate(x0 + Wd / 2 - CX, 0, y0 + Hd / 2 - CZ);
  if (Rl) { const pos = geo.attributes.position, cl = new Float32Array(gw * gh * 3);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const n = j * gw + i, h = Rl.a[n] * Rl.k, f = 1 + .55 * clamp(h / 300, 0, 1);   // les hauteurs s'éclaircissent (mer et côte inchangées)
      pos.setY(n, h * EXAG); cl[n * 3] = f; cl[n * 3 + 1] = f * .985; cl[n * 3 + 2] = f * .96; }
    geo.setAttribute("color", new T.BufferAttribute(cl, 3)); geo.computeVertexNormals(); }
  const tc = document.createElement("canvas"), TW = 2048, TH = Math.round(TW * Hd / Wd); tc.width = TW; tc.height = TH;
  const g = tc.getContext("2d"), tx = x => (x - x0) / Wd * TW, ty = y => (y - y0) / Hd * TH, polys = [coast, ...ISL];
  const SEA = "#0b0d12"; g.fillStyle = SEA; g.fillRect(0, 0, TW, TH);
  g.fillStyle = "#383940"; polys.forEach(P => { g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(tx(x), ty(y)) : g.moveTo(tx(x), ty(y))); g.closePath(); g.fill(); });
  const tex = keep(new T.CanvasTexture(tc)); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  scene.add(new T.Mesh(geo, keep(new T.MeshLambertMaterial({ map: tex, vertexColors: !!Rl, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }))));
  // mer : même matière que la grille de relief (raccord invisible), quadrillage tous les 10 unités (≈ 7 km) façon compteur
  const sea = new T.Mesh(keep(new T.PlaneGeometry(6000, 6000)), keep(new T.MeshLambertMaterial({ color: SEA }))); sea.rotation.x = -Math.PI / 2; sea.position.y = -.05; scene.add(sea);
  const grid = new T.GridHelper(1600, 160, 0x8c9bb9, 0x8c9bb9); grid.material.transparent = true; grid.material.opacity = .07; grid.material.depthWrite = false; grid.position.set(0, -.02, 0); scene.add(grid); disposables.push(grid.geometry, grid.material);
  // courbes de niveau en vraies lignes 3D, à leur altitude (nettes à toutes les distances)
  if (Rl) [[[50, 150, 250, 350], .07], [[100, 200, 300], .16]].forEach(([lv, op]) => { const pos = [];
    contours(Rl, lv).forEach(({ L, segs }) => segs.forEach(([a, b]) => { const [ax, az] = W(...a), [bx, bz] = W(...b); pos.push(ax, L * EXAG + .12, az, bx, L * EXAG + .12, bz); }));
    const cg = keep(new T.BufferGeometry()); cg.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    scene.add(new T.LineSegments(cg, keep(new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: op, depthWrite: false })))); });
  // trait de côte orange (comme le logo), posé sur le relief
  const coastMat = keep(new T.LineBasicMaterial({ color: col.acc, transparent: true, opacity: .75 }));
  polys.forEach(P => { const pts = []; P.forEach(([x, y]) => { const [a, b] = W(x, y); pts.push(new T.Vector3(a, H(a, b) + .08, b)); }); pts.push(pts[0].clone());
    scene.add(new T.Line(keep(new T.BufferGeometry().setFromPoints(pts)), coastMat)); });

  // le fil : boucle Catmull-Rom posée sur le relief
  const ctrl = ROUTE.map(([, la, lo]) => { const [x, y] = snapIn(coast, ...toIcon(la, lo)); const [a, b] = W(x, y); return new T.Vector3(a, 0, b); });
  const flat = new T.CatmullRomCurve3(ctrl, false, "centripetal"), NS = 1400, sp = flat.getSpacedPoints(NS);
  sp.forEach(p => { const [x, y] = snapIn(coast, p.x + CX, p.z + CZ, 1.2); p.x = x - CX; p.z = y - CZ; p.y = H(p.x, p.z) + .55; });   // jamais en mer
  const curve = new T.CatmullRomCurve3(sp, false, "catmullrom", .1), RAD = 6;
  const tube = keep(new T.TubeGeometry(curve, NS, .3, RAD, false)), glow = keep(new T.TubeGeometry(curve, NS, .72, RAD, false));
  const thread = new T.Mesh(tube, keep(new T.MeshBasicMaterial({ color: col.acc })));
  const halo = new T.Mesh(glow, keep(new T.MeshBasicMaterial({ color: col.acc, transparent: true, opacity: .2, blending: T.AdditiveBlending, depthWrite: false })));
  scene.add(thread, halo);
  const ahead = new T.Line(keep(new T.BufferGeometry().setFromPoints(sp.map(p => new T.Vector3(p.x, p.y + .05, p.z)))), keep(new T.LineDashedMaterial({ color: 0xffffff, dashSize: 1.2, gapSize: 1.4, transparent: true, opacity: .28 })));
  ahead.computeLineDistances(); scene.add(ahead);
  const setDrawn = u => { const n = Math.round(clamp(u, 0, 1) * NS) * RAD * 6; tube.setDrawRange(0, n); glow.setDrawRange(0, n); };
  // tête du fil : halo (sprite) et perle blanche
  const gc = document.createElement("canvas"); gc.width = gc.height = 128; const gg = gc.getContext("2d"), rg = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, "rgba(255,220,200,1)"); rg.addColorStop(.25, "rgba(255,110,40,.55)"); rg.addColorStop(1, "rgba(255,91,31,0)"); gg.fillStyle = rg; gg.fillRect(0, 0, 128, 128);
  const head = new T.Sprite(keep(new T.SpriteMaterial({ map: keep(new T.CanvasTexture(gc)), blending: T.AdditiveBlending, depthWrite: false, transparent: true }))); head.scale.set(4.6, 4.6, 1);
  const pearl = new T.Mesh(keep(new T.SphereGeometry(.55, 16, 12)), keep(new T.MeshBasicMaterial({ color: 0xffffff }))); scene.add(head, pearl);

  // arrêts : un par lot de statistiques présent (les autres villes ne sont que des points de passage)
  const uOf = v => { let b = 0, bd = Infinity; sp.forEach((p, i) => { const d = (p.x - v.x) ** 2 + (p.z - v.z) ** 2; if (d < bd) { bd = d; b = i; } }); return b / NS; };
  const stopU = {}; ROUTE.forEach(([n, , , id], i) => { if (id) stopU[id] = { u: id === "maison" ? 1 : id === "intro" ? 0 : uOf(ctrl[i]), name: n, p: ctrl[i] }; });
  const pillarGeo = keep(new T.CylinderGeometry(.13, .13, 1, 8)); pillarGeo.translate(0, .5, 0);
  const ringGeo = keep(new T.RingGeometry(1.1, 1.45, 48)); ringGeo.rotateX(-Math.PI / 2);
  const pMat = keep(new T.MeshBasicMaterial({ color: col.acc, transparent: true, opacity: .9 })), rMat = keep(new T.MeshBasicMaterial({ color: col.acc, transparent: true, opacity: .6, depthWrite: false, side: T.DoubleSide }));
  const stops = SL.map(s => {
    if (s.id === "final") return { s, u: 1, final: true };
    const st = stopU[s.id], v = st.p, y = H(v.x, v.z), grp = new T.Group(); grp.position.set(v.x, y, v.z);
    const pillar = new T.Mesh(pillarGeo, pMat), ring = new T.Mesh(ringGeo, rMat.clone()), cap = new T.Mesh(keep(new T.SphereGeometry(.42, 12, 10)), pMat);
    disposables.push(ring.material); ring.position.y = .12; grp.add(pillar, ring, cap); grp.visible = false; scene.add(grp);
    const c = CAMS[s.id] || CAMS.velo;
    return { s, u: st.u, name: st.name, grp, pillar, ring, cap, y, c, focus: new T.Vector3(v.x + (c.ox || 0), y + 2.5, v.z + (c.oz || 0)) };
  });

  // colonnes 3D : calendrier du mois (régularité) et nuits (sommeil)
  const boxGeo = keep(new T.BoxGeometry(1, 1, 1)); boxGeo.translate(0, .5, 0);
  const mats = {}; const mat = c => mats[c] || (mats[c] = keep(new T.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: .35 })));
  const bars = {};
  const st = id => stops.find(o => o.s.id === id);
  const S1 = st("regul");
  if (S1) { const G = R.regul, grp = new T.Group(), P = 3.1, rows = Math.ceil((G.offset + G.dim) / 7), list = [];
    G.cal.forEach((c, i) => { const k = G.offset + i, cx = S1.focus.x + (k % 7 - 3) * P, cz = S1.focus.z + (Math.floor(k / 7) - (rows - 1) / 2) * P, base = H(cx, cz);
      const h = c.sec ? .6 + Math.min(c.sec / 3600, 4.5) * 2.4 : .25, m = new T.Mesh(boxGeo, mat(c.sp ? col[{ bike: "acc", run: "info", strength: "z7", other: "ghost" }[c.sp]] : "#2a2b31"));
      m.position.set(cx, base - .6, cz); m.scale.set(2.3, .001, 2.3); grp.add(m); list.push({ m, h: h + .6, i }); });
    grp.visible = false; scene.add(grp); bars.cal = { grp, list }; }
  const S2 = st("sommeil");
  if (S2 && R.sleep) { const N = R.sleep.nights, grp = new T.Group(), P = 1.55, list = [], n = N.length, base = Math.max(...N.map((_, i) => H(S2.focus.x + (i - (n - 1) / 2) * P, S2.focus.z)));
    N.forEach((d, i) => { const cx = S2.focus.x + (i - (n - 1) / 2) * P, cz = S2.focus.z, sc = d.score;
      const m = new T.Mesh(boxGeo, mat(sc == null ? col.ghost : sc >= 80 ? col.good : sc >= 60 ? col.info : col.warn)); m.position.set(cx, base - .6, cz); m.scale.set(1.1, .001, 1.1); grp.add(m); list.push({ m, h: d.h * .95 + .6, i }); });
    const ref = new T.Mesh(boxGeo, keep(new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55 }))); ref.scale.set(n * P + 1.5, .06, .06); ref.position.set(S2.focus.x, base - .6 + 8 * .95 + .6, S2.focus.z + .7); grp.add(ref);
    grp.visible = false; scene.add(grp); bars.sleep = { grp, list, ref, refY: ref.position.y }; }
  // carte de chaleur autour de Rennes : sorties dehors du mois
  const heat = new T.Group(), hMat = keep(new T.MeshBasicMaterial({ color: col.acc, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
  R.heat.forEach(tr => { const pts = tr.map(([la, lo]) => { const [a, b] = W(...toIcon(la, lo)); return new T.Vector3(a, H(a, b) + .3, b); }).filter((p, i, A) => !i || p.distanceTo(A[i - 1]) > .02);
    if (pts.length < 2) return; heat.add(new T.Mesh(keep(new T.TubeGeometry(new T.CatmullRomCurve3(pts), Math.min(400, pts.length * 2), .09, 3, false)), hMat)); });
  heat.visible = false; scene.add(heat);

  // caméra : visée, distance, hauteur (rad), azimut (0 = depuis le sud), lissés vers l'objectif
  const cam = { t: new T.Vector3(0, 0, 0), d: 900, el: 1.1, az: 0 }, goal = { t: new T.Vector3(), d: 0, el: 0, az: 0 };
  const view = { x: 0, y: 0, w: 1, h: 1, W: 1, H: 1 };
  const fitDist = w => w / 2 / (Math.tan(T.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
  const headAt = u => curve.getPointAt(clamp(u, 0, 1));
  const dirAt = u => { const a = curve.getPointAt(clamp(u - .009, 0, 1)), b = curve.getPointAt(clamp(u + .009, 0, 1)); return new T.Vector2(b.x - a.x, b.z - a.z).normalize(); };
  const [ccx, ccz] = W(238, 272), center = new T.Vector3(ccx, 0, ccz);   // milieu de la Bretagne
  return {
    T, renderer, scene, camera, stops, bars, heat, hMat, curve, cam, goal, view, setDrawn, head, pearl, headAt, dirAt, fitDist, center, H, col,
    size(Wd, Hd, force) { if (force || view.W !== Wd || view.H !== Hd) { view.W = Wd; view.H = Hd; renderer.setSize(Wd, Hd, false); } },
    // zone regardée (x, y, w, h) dans le canevas W × H : le centre optique et le champ suivent cette zone, le reste du canevas la prolonge
    lens(v) { Object.assign(view, v); camera.aspect = v.w / v.h; camera.setViewOffset(v.w, v.h, -v.x, -v.y, v.W, v.H); camera.updateProjectionMatrix(); },
    // compile les matières et envoie toute la géométrie à la carte graphique une fois, tout visible, avant la première image
    warm() { const st = []; scene.traverse(o => { st.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
      try { renderer.compile(scene, camera); renderer.render(scene, camera); } catch (e) {} st.forEach(([o, v, f]) => { o.visible = v; o.frustumCulled = f; }); },
    dispose() { disposables.forEach(o => o.dispose && o.dispose()); renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) {} },
  };
}

// ------------------------------------------------------------------ Lecteur (overlay façon story)
const ease = x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
let P = null;   // lecteur ouvert

let opening = false;
async function open(o = {}) {
  const St = SS(); if (P || opening || !(St && St.all && St.all.length)) return;
  opening = true;
  try { if (window.loadProfile) await window.loadProfile(); } catch (e) {}
  opening = false;
  const now = new Date(), mm = o.month || monthOf(now), lm = monthOf(now), rec = window.Recup && Recup.data;
  const R = gather(St.all, rec, mm.y, mm.m, St.traces || {});
  if (R.cur.n < 1 || P) return;
  if (R.key === mKey(lm.y, lm.m)) lsSet(RCP.key, R.key);   // vu : il ne se relancera pas seul ce mois-ci sur cet appareil
  const SL = slides(R);
  const el = document.createElement("div");
  el.id = "recap"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", `Récap ${deM(R.name)} ${R.y}`); el.tabIndex = -1;
  el.innerHTML = `<canvas class="rc-gl" aria-hidden="true"></canvas><div class="rc-svg" aria-hidden="true"></div><div class="rc-labs" aria-hidden="true"></div>
    <div class="rc-top"><div class="rc-bars">${SL.map(() => `<i><b></b></i>`).join("")}</div>
      <div class="rc-head"><span class="rc-brand"><img src="icon-180.png" alt="" width="22" height="22">${R.Name} ${R.y}</span><button class="rc-pause" type="button" aria-label="Pause">❚❚</button><button class="rc-x" type="button" aria-label="Fermer le récap">✕</button></div></div>
    <div class="rc-hit rc-prev" aria-hidden="true"></div><div class="rc-hit rc-next" aria-hidden="true"></div>
    <section class="rc-card" aria-live="polite"></section><div class="rc-load">Préparation de ton récap…</div>`;
  document.body.appendChild(el); document.documentElement.classList.add("rc-open");
  requestAnimationFrame(() => el.classList.add("on"));
  P = { el, R, SL, i: -1, t: 0, paused: false, hold: null, raf: 0, last: 0, scene: null, u: 0, tr: null, hash: location.hash };
  bindUI(P);
  el.focus({ preventScroll: true });
  // three.js + relief (chargés une fois) ; sans WebGL ou hors ligne : repli 2D
  try {
    const [T] = await Promise.all([import(THREE_URL), loadScript("relief.js", "BW_RELIEF")]);
    if (P && P.el === el) { P.scene = buildScene(T, el.querySelector(".rc-gl"), R, SL, parsePath(window.BW_COAST)); el.classList.add("gl"); }
  } catch (e) { if (P && P.el === el) svgFallback(P); }
  if (!P || P.el !== el) return;
  el.querySelector(".rc-load").remove();
  layout(P); if (P.scene) P.scene.warm(); go(P, 0);
  P.last = performance.now(); P.raf = requestAnimationFrame(t => tick(P, t));
}
function loadScript(src, glob) {
  if (window[glob]) return Promise.resolve();
  return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
}
function close() {
  if (!P) return; const p = P; P = null;
  cancelAnimationFrame(p.raf); removeEventListener("keydown", p.onKey); removeEventListener("resize", p.onResize); document.removeEventListener("visibilitychange", p.onVis);
  p.el.classList.remove("on"); document.documentElement.classList.remove("rc-open");
  setTimeout(() => { if (p.scene) p.scene.dispose(); p.el.remove(); }, 260);
  if (/^#recap/.test(location.hash)) history.replaceState(null, "", location.pathname + (window.Nav && Nav.curTab() ? "#" + Nav.curTab() : ""));
}

function bindUI(p) {
  const el = p.el, q = s => el.querySelector(s);
  q(".rc-x").onclick = close;
  q(".rc-pause").onclick = () => setPause(p, !p.paused);
  // toucher : à gauche = arrêt précédent, à droite = suivant ; appui long = pause (comme une story)
  const press = side => e => { if (e.button > 0) return; const t0 = performance.now(); p.hold = setTimeout(() => setPause(p, true, true), 220);
    const up = () => { clearTimeout(p.hold); removeEventListener("pointerup", up); if (p.heldPause) { p.heldPause = false; setPause(p, false); return; } if (performance.now() - t0 < 400) go(p, p.i + side); };
    addEventListener("pointerup", up); };
  q(".rc-prev").addEventListener("pointerdown", press(-1)); q(".rc-next").addEventListener("pointerdown", press(1));
  q(".rc-card").addEventListener("click", e => {
    if (e.target.closest(".rc-share")) return shareImage(p);
    if (e.target.closest(".rc-again")) return go(p, 0);
    if (e.target.closest(".rc-done")) return close();
    if (e.target.closest("a,button,details,summary") || getSelection().toString()) return;
    if (!p.SL[p.i].final) go(p, p.i + 1);
  });
  p.onKey = e => { if (e.key === "Escape") close(); else if (e.key === "ArrowRight") go(p, p.i + 1); else if (e.key === "ArrowLeft") go(p, p.i - 1); else if (e.key === " ") { e.preventDefault(); setPause(p, !p.paused); } };
  p.onResize = () => layout(p);
  p.onVis = () => { if (document.hidden) setPause(p, true); };
  addEventListener("keydown", p.onKey); addEventListener("resize", p.onResize); document.addEventListener("visibilitychange", p.onVis);
}
function setPause(p, v, held) {
  p.paused = v; if (held) p.heldPause = v;
  const b = p.el.querySelector(".rc-pause"); b.textContent = v ? "▶" : "❚❚"; b.setAttribute("aria-label", v ? "Reprendre" : "Pause");
  p.el.classList.toggle("paused", v);
}
// partie de l'écran où l'on regarde la scène : au-dessus de la carte (téléphone) ou à sa gauche (ordinateur)
function layout(p) {
  const W = innerWidth, H = innerHeight, side = W >= 860 && W > H * 1.05, card = p.el.querySelector(".rc-card"), top = p.el.querySelector(".rc-top").offsetHeight;
  p.el.classList.toggle("side", side);
  // téléphone : la carte prend la hauteur de la plus haute (52 % de l'écran au plus, défile au-delà), pour que la scène garde le même cadre d'un arrêt à l'autre
  if (!side) { const key = W + "x" + H; if (p.cardKey !== key) { const keep = card.innerHTML; let mx = 0; card.style.height = "auto";
      p.SL.forEach((_, j) => { card.innerHTML = cardHtml(p, j); mx = Math.max(mx, card.scrollHeight); }); card.innerHTML = keep;
      p.cardKey = key; p.cardH = Math.min(mx + 1, Math.round(H * .52)); }
    card.style.height = p.cardH + "px"; } else { p.cardKey = null; card.style.height = ""; }
  const ch = side ? 0 : card.offsetHeight, cw = side ? card.offsetWidth + 24 : 0;
  p.viewT = side ? { x: 0, y: 0, w: W - cw, h: H, W, H } : { x: 0, y: top, w: W, h: Math.max(160, H - top - ch - 8), W, H };
  if (!p.view || p.view.W !== W || p.view.H !== H) p.view = { ...p.viewT };   // premier affichage, rotation : sans transition
  if (p.scene) { p.scene.size(W, H); p.scene.lens(p.view); }
}

function cardHtml(p, i) {
  const s = p.SL[i], step = p.SL.filter(x => !x.final), k = step.indexOf(s);
  return `<p class="rc-kick">${s.final ? "Toute la Bretagne" : `${esc(ROUTE.find(r => r[3] === s.id)[0])} · ${STOPS[s.id]}`}<span>${s.final ? "" : `étape ${k + 1} sur ${step.length}`}</span></p>
    <h2>${esc(s.title)}</h2><p class="rc-ans">${s.ans}</p>${s.html}`;
}
function go(p, i) {
  if (i < 0 || i >= p.SL.length) return;
  const prevI = p.i, s = p.SL[i], card = p.el.querySelector(".rc-card");
  p.i = i; p.t = 0;
  p.el.querySelectorAll(".rc-bars i").forEach((b, k) => { b.className = k < i ? "done" : k === i ? "cur" : ""; b.firstChild.style.transform = `scaleX(${k < i ? 1 : 0})`; });
  p.bar = p.el.querySelector(".rc-bars i.cur b");
  card.classList.remove("in"); void card.offsetWidth;
  card.innerHTML = cardHtml(p, i);
  card.classList.add("in"); card.scrollTop = 0;
  p.el.classList.toggle("final", !!s.final);
  layout(p);
  // trajet du fil jusqu'à l'arrêt
  const sc = p.scene, u1 = sc ? sc.stops[i].u : i / (p.SL.length - 1), du = Math.abs(u1 - p.u);
  const dur = reduced() || prevI < 0 && i === 0 ? 0 : i < prevI ? 900 : clamp(1100 + du * 11000, 1800, 4200);
  p.tr = { u0: p.u, u1, t0: performance.now(), dur, first: prevI < 0 };
  if (prevI < 0 && sc) { sc.cam.t.copy(sc.center); sc.cam.d = sc.fitDist(CAMS.final.w) * 1.15; sc.cam.el = 1.15; sc.cam.az = -.2; sc.cam.v = null; p.tr.dur = reduced() ? 0 : 2800; p.tr.intro = true; }
  if (p.svg) p.svg.go(i, u1);
}

function tick(p, now) {
  if (P !== p) return;
  const raw = (now - p.last) / 1000, dt = Math.min(.05, raw); p.last = now;   // dt : la story (pas de saut après une pause) ; raw : la caméra suit le temps réel
  p.dtc = Math.min(.25, raw);
  const s = p.SL[p.i], tr = p.tr, k = tr.dur ? clamp((now - tr.t0) / tr.dur, 0, 1) : 1, moving = k < 1;
  p.u = tr.u0 + (tr.u1 - tr.u0) * ease(k);
  // progression de la story : trajet + lecture ; dernier écran : pas d'avance automatique
  if (!moving && !p.paused && !s.final) { p.t += dt * 1000; if (p.t >= s.read) go(p, p.i + 1); }
  if (p.bar) p.bar.style.transform = `scaleX(${s.final ? 1 : clamp(p.t / s.read, 0, 1).toFixed(4)})`;
  if (p.scene) { frame(p, now, dt, moving, k); adapt(p, raw); if (!p.shown) { p.shown = true; p.el.classList.add("ready"); } }
  p.raf = requestAnimationFrame(t => tick(p, t));
}

// résolution adaptative : si les images dépassent ~22 ms en moyenne (moins de 45 par seconde), on baisse la définition (2 → 1,5 → 1,25)
function adapt(p, raw) {
  const sc = p.scene, q = p.perf || (p.perf = { n: 0, s: 0 });
  if (p.paused || document.hidden || raw > .5) return;
  q.n++; q.s += raw; if (q.n < 90) return;
  const avg = q.s / q.n, pr = sc.renderer.getPixelRatio(); q.n = q.s = 0;
  if (avg > 1 / 45 && pr > 1.25) { sc.renderer.setPixelRatio(Math.max(1.25, pr - .5)); sc.size(p.view.W, p.view.H, true); sc.lens(p.view); }
}
// amortisseur critique (vitesse continue, comme SmoothDamp) : la caméra rejoint son objectif en ≈ sm s, sans à-coup quand l'objectif change
function damp(o, k, v, goal, sm, dt) {
  if (!(sm > 0)) { o[k] = goal; v[k] = 0; return; }
  const w = 2 / sm, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), c = o[k] - goal, t = (v[k] + w * c) * dt;
  v[k] = (v[k] - w * t) * e; o[k] = goal + (c + t) * e;
}
function frame(p, now, dt, moving, k) {
  const sc = p.scene, T = sc.T, s = p.SL[p.i], st = sc.stops[p.i], cam = sc.cam, goal = sc.goal, red = reduced();
  // la carte change de hauteur d'un arrêt à l'autre (téléphone) : la zone regardée suit en douceur
  const v = p.view, vt = p.viewT, kv = red ? 1 : 1 - Math.exp(-dt * 6);
  if (Math.abs(v.y - vt.y) + Math.abs(v.h - vt.h) + Math.abs(v.w - vt.w) > .5) { v.y += (vt.y - v.y) * kv; v.h += (vt.h - v.h) * kv; v.w += (vt.w - v.w) * kv; sc.lens(v); }
  sc.setDrawn(p.u);
  const hp = sc.headAt(p.u); sc.head.position.set(hp.x, hp.y + .25, hp.z); sc.pearl.position.copy(sc.head.position);
  const pulse = 1 + .12 * Math.sin(now / 160); sc.head.scale.set(4.6 * pulse, 4.6 * pulse, 1);
  // caméra : pendant le trajet, derrière la tête du fil (vue rasante) ; à l'arrêt, de trois quarts, en tournant doucement
  if (s.final) {
    goal.t.copy(sc.center); goal.d = sc.fitDist(CAMS.final.w); goal.el = CAMS.final.el; goal.az = -.2 + Math.sin(now / 9000) * .18;
  } else if (moving && !p.tr.intro && p.tr.dur > 700) {
    const d = sc.dirAt(p.u), look = sc.headAt(Math.min(1, p.u + .012));
    goal.t.set((hp.x * 2 + look.x) / 3, hp.y, (hp.z * 2 + look.z) / 3); goal.d = 30; goal.el = .3; goal.az = Math.atan2(-d.x, -d.y);
  } else {
    const d = sc.dirAt(Math.max(.002, st.u - .01)), base = st.c.az != null ? st.c.az : Math.atan2(-d.x, -d.y) + st.c.turn;
    goal.t.copy(st.focus); goal.d = sc.fitDist(st.c.w); goal.el = st.c.el; goal.az = base + (red ? 0 : (p.t / 1000) * .045);
  }
  const sm = red ? 0 : s.final ? 1.4 : moving ? (p.tr.intro ? 1.1 : .55) : .95, V = cam.v || (cam.v = { x: 0, y: 0, z: 0, d: 0, el: 0, az: 0 }), dc = p.dtc;
  ["x", "y", "z"].forEach(a => damp(cam.t, a, V, goal.t[a], sm, dc));
  damp(cam, "d", V, goal.d, sm, dc); damp(cam, "el", V, goal.el, sm, dc);
  damp(cam, "az", V, cam.az + Math.atan2(Math.sin(goal.az - cam.az), Math.cos(goal.az - cam.az)), sm, dc);   // par le plus court
  const ce = Math.cos(cam.el), camY = Math.max(cam.t.y + cam.d * Math.sin(cam.el), sc.H(cam.t.x + cam.d * ce * Math.sin(cam.az), cam.t.z + cam.d * ce * Math.cos(cam.az)) + 2);
  sc.camera.position.set(cam.t.x + cam.d * ce * Math.sin(cam.az), camY, cam.t.z + cam.d * ce * Math.cos(cam.az)); sc.camera.lookAt(cam.t);
  sc.scene.fog.near = cam.d * .9; sc.scene.fog.far = cam.d * 3.2 + 60;
  // arrêts atteints : la colonne pousse, l'anneau de l'arrêt en cours bat
  sc.stops.forEach((o, i) => { if (o.final) return; const on = o.u <= p.u + 1e-4 || p.SL[p.i].final;
    o.grp.visible = on; if (!on) { o.g = 0; return; } o.g = Math.min(1, (o.g || 0) + dt * 2.2);
    const cur = i === p.i && !moving, hgt = (cur ? 11 : 6) * (1 - (1 - o.g) ** 3); o.pillar.scale.y = Math.max(.01, hgt); o.cap.position.y = hgt;
    const r = cur ? 1 + ((now / 1400) % 1) * 2.4 : 1; o.ring.scale.set(r, 1, r); o.ring.material.opacity = cur ? .7 * (1 - ((now / 1400) % 1)) : .35; });
  // colonnes : elles poussent à l'arrivée, rentrent au départ
  Object.entries(sc.bars).forEach(([id, B]) => { const here = s.bars === id && !moving; B.k = clamp((B.k || 0) + (here ? dt * 1.1 : -dt * 3), 0, 1.6); B.grp.visible = B.k > 0;
    B.list.forEach(b => { const e = clamp(B.k * 1.6 - b.i * .022, 0, 1), v = e < 1 ? 1 + 2.2 * (e - 1) ** 3 + 1.2 * (e - 1) ** 2 : 1; b.m.scale.y = Math.max(.001, b.h * v); });
    if (B.ref) B.ref.visible = B.k > .9; });
  const hk = s.heat && !moving; sc.hMat.opacity += ((hk ? .8 : 0) - sc.hMat.opacity) * Math.min(1, dt * 2.5); sc.heat.visible = sc.hMat.opacity > .01;
  sc.renderer.render(sc.scene, sc.camera);
  labels(p, moving);
}
// noms des arrêts, au-dessus des colonnes (HTML, projeté)
function labels(p, moving) {
  const sc = p.scene, box = p.labBox || (p.labBox = p.el.querySelector(".rc-labs")), v = p.labV || (p.labV = new sc.T.Vector3()), W = p.view.W, H = p.view.H, top = p.view.y + 22, seen = new Set();
  const set = (lab, k, val) => { if (lab["_" + k] !== val) { lab["_" + k] = val; if (k === "h") lab.hidden = val; else if (k === "c") lab.className = val; else lab.style.transform = val; } };
  if (!box.childElementCount) box.innerHTML = sc.stops.map(o => o.final ? "<span hidden></span>" : `<span>${esc(o.name)}</span>`).join("");
  for (let i = sc.stops.length - 1; i >= 0; i--) { const o = sc.stops[i], lab = box.children[i];   // « Rennes » deux fois (départ, retour) : un seul nom
    if (o.final || !o.grp.visible || seen.has(o.name)) { set(lab, "h", true); continue; } seen.add(o.name);
    v.set(o.grp.position.x, o.grp.position.y + o.cap.position.y + 1.4, o.grp.position.z).project(sc.camera);
    const x = (v.x + 1) / 2 * W, y = Math.max(top, (1 - v.y) / 2 * H), off = v.z > 1 || x < -60 || x > W + 60 || y > H; set(lab, "h", off); if (off) continue;
    set(lab, "c", i === p.i && !moving ? "cur" : "");
    set(lab, "t", `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(${o.s.id === "records" && p.SL[p.i].final ? "-100%" : "-50%"},-100%)`); }
}

// ------------------------------------------------------------------ Repli 2D (sans WebGL) : la boucle sur la carte du logo
function svgFallback(p) {
  const box = p.el.querySelector(".rc-svg"), coast = parsePath(window.BW_COAST);
  const pts = ROUTE.map(([, la, lo]) => snapIn(coast, ...toIcon(la, lo)));
  const d = "M" + pts.map(q => q.map(v => v.toFixed(1)).join(" ")).join(" L");
  box.innerHTML = `<svg viewBox="200 130 230 190" preserveAspectRatio="xMidYMid meet"><path d="${window.BW_COAST || ""}" fill="#2a2b31" stroke="var(--accent)" stroke-width=".8"/>
    <path class="rc-svroute" d="${d}" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="1" stroke-dasharray="2 2"/><path class="rc-svdone" d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    ${ROUTE.map(([n, , , id], i) => id ? `<circle data-id="${id}" cx="${pts[i][0]}" cy="${pts[i][1]}" r="2.2" fill="#fff"/>` : "").join("")}</svg>`;
  const path = box.querySelector(".rc-svdone"), L = path.getTotalLength(); path.style.strokeDasharray = L; path.style.strokeDashoffset = L;
  p.svg = { go: (i, u) => { path.style.transition = "stroke-dashoffset 1.6s ease"; path.style.strokeDashoffset = L * (1 - u); } };
  p.el.classList.add("flat");
}

// ------------------------------------------------------------------ Image à partager (vue de toute la Bretagne, sans la carte de chaleur)
async function shareImage(p) {
  const btn = p.el.querySelector(".rc-share"); if (btn) { btn.disabled = true; btn.textContent = "Préparation…"; }
  try {
    const R = p.R, Wd = 1080, Hd = 1350, cv = document.createElement("canvas"); cv.width = Wd; cv.height = Hd;
    const g = cv.getContext("2d"), root = p.el, ink = "#ffffff", mute = "#a3a3ad", acc = css(root, "--accent");
    g.fillStyle = "#060709"; g.fillRect(0, 0, Wd, Hd);
    if (p.scene) {
      const sc = p.scene, v0 = { ...p.view }, hv = sc.heat.visible, pr = sc.renderer.getPixelRatio(); sc.heat.visible = false;
      sc.renderer.setPixelRatio(1); sc.size(Wd, 820, true); sc.lens({ x: 0, y: 0, w: Wd, h: 820, W: Wd, H: 820 });
      const c = sc.camera, t = sc.center, d = sc.fitDist(CAMS.final.w * .92), el = .92, az = -.2;
      c.position.set(t.x + d * Math.cos(el) * Math.sin(az), t.y + d * Math.sin(el), t.z + d * Math.cos(el) * Math.cos(az)); c.lookAt(t);
      sc.scene.fog.near = d; sc.scene.fog.far = d * 3;
      sc.renderer.render(sc.scene, c); g.drawImage(sc.renderer.domElement, 0, 150);
      sc.heat.visible = hv; sc.renderer.setPixelRatio(pr); sc.size(v0.W, v0.H, true); sc.lens(v0); p.view = v0;
    }
    await (document.fonts && document.fonts.ready);
    g.fillStyle = acc; g.fillRect(0, 0, Wd, 8);
    g.fillStyle = ink; g.font = "italic 800 104px 'Barlow Condensed', sans-serif"; g.fillText(`${R.Name} ${R.y}`, 64, 132);
    g.fillStyle = mute; g.font = "500 34px Barlow, sans-serif"; g.fillText("Breizh Watts · mon mois au fil de la Bretagne", 66, 182);
    const c = R.cur, cells = [["entraînement", hmTxt(c.sec)], ["séances", `${c.n}`], ["à vélo", `${kmTxt(c.bike.km)} km`], c.run.n ? ["à pied", `${kmTxt(c.run.km)} km`] : ["charge", nf(R.effort.load)],
      ["niveau d'entraînement", `${nf(R.forme.from)} → ${nf(R.forme.to)}`], R.sleep ? ["de sommeil par nuit", hmTxt(R.sleep.sl)] : ["jours actifs", `${R.regul.active}`]];
    cells.forEach(([l, v], i) => { const x = 64 + (i % 3) * 330, y = 1040 + Math.floor(i / 3) * 150;
      g.fillStyle = "#2c2c31"; g.fillRect(x, y - 78, 300, 2);
      g.fillStyle = ink; g.font = "italic 800 66px 'Barlow Condensed', sans-serif"; g.fillText(v, x, y);
      g.fillStyle = mute; g.font = "500 28px Barlow, sans-serif"; g.fillText(l, x, y + 40); });
    const blob = await new Promise(ok => cv.toBlob(ok, "image/png")), name = `breizh-watts-${R.key}.png`, file = new File([blob], name, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: `Mon mois ${deM(R.name)}` }).catch(() => {});
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  } finally { if (btn) { btn.disabled = false; btn.textContent = "Partager l'image"; } }
}

// ------------------------------------------------------------------ Démarrage : seul du 1er au 7, après l'animation du jour ; #recap ; ligne de la Synthèse
function fromHash() {
  const m = /^#recap(?:=(\d{4})-(\d{2}))?$/.exec(location.hash); if (!m) return false;
  open(m[1] ? { month: { y: +m[1], m: +m[2] - 1 } } : {}); return true;
}
let started = false;
// ligne de la Synthèse (carte « Est-ce que je progresse ? ») : le mois écoulé, tout le mois suivant
function entryHtml() {
  const St = SS(); if (!(St && St.all && St.all.length)) return "";
  const { y, m } = monthOf(new Date()), { t0, t1 } = range(y, m);
  if (St.all.filter(a => inRange(a, t0, t1)).length < RCP.min) return "";
  return `<p class="syobl rc-entry">Ton mois ${deM(MOIS[m])} en 3D, en boucle au départ de Rennes. <a href="#recap" data-recap role="button">Revoir le récap</a></p>`;
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("velo:loaded", () => { if (!started) { started = true; fromHash(); } });
  addEventListener("hashchange", () => { if (/^#recap/.test(location.hash) && !P) fromHash(); });
  document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("[data-recap]"); if (a) { e.preventDefault(); open(); } });
}

window.Recap = { open, close, entryHtml, get state() { return P; }, cardHtml: (p, i) => cardHtml(p, i), _: { deM, RCP, REF, ROUTE, STOPS, CAMS, monthOf, mKey, range, shouldAuto, agg, durOf, monthsBefore, rankOf, valueBefore, bedMin, wakeMin, longestStreak, nightsOf, sleepAgg, indoor, gather, verdict, slides, toIcon, inPoly, snapIn, parsePath, contours, hmTxt, clockTxt, paceTxt, BREST_RENNES } };
})();
