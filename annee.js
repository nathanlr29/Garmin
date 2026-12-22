"use strict";
// Récap de l'année (demande de Nathan du 22/12/2026) : une story plein écran façon « Year in Sport » de Strava, aux couleurs
// du Gwenn-ha-Du. Tout est dessiné sur un canevas par des fonctions du temps (scène, t) : le même code sert à l'écran, à
// l'image de chaque écran (1080 × 1920) et à la vidéo de toute l'année (MediaRecorder), donc tout est partageable.
// S'ouvre seul une fois par année et par appareil, du 15 décembre au 31 janvier (clé anneeSeen, jamais synchronisée) ;
// revoir : bouton ▶ de la barre pendant cette période, Réglages le reste du temps, ou #annee (#annee=2025).
// Calculs : fonctions pures dans Annee._ (node tests/annee.mjs). Réutilise Recap._ (carte du logo, agrégats, formats) et Charge.
(() => {
const X = window.Recap._, { agg, durOf, hmTxt, paceTxt, clockTxt, sleepAgg, nightsOf, toIcon, parsePath } = X;
const KEY = "anneeSeen", MIN = 20, DAY = 864e5;
const pad = n => String(n).padStart(2, "0"), ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nf = (n, d = 0) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d }).format(n).replace(/\u202f/g, "\u00a0");
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), sum = (l, f) => l.reduce((s, a) => s + (f(a) || 0), 0);
const maxBy = (l, f) => l.reduce((b, a) => b == null || f(a) > f(b) ? a : b, null);
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const dTxt = d => `${d.getDate() === 1 ? "1er" : d.getDate()} ${MOIS[d.getMonth()]}`, deM = X.deM;
const list = a => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} et ${a[a.length - 1]}`;
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
const St = () => (typeof S !== "undefined" ? S : null);

// Repères bretons. GR34 ≈ 2 000 km (2 000 à 2 126 selon les sources) ; Mûr-de-Bretagne : 2 km à 6,9 %, ≈ 140 m ; Roc'h Ruz 385 m (IGN) ;
// galette-saucisse ≈ 550 kcal (440 à 620 selon les recettes) ; pluie à Rennes ≈ 115 jours par an (≥ 1 mm, normale 1991-2020)
const REF = { gr34: 2000, mur: 140, rochRuz: 385, everest: 8849, galette: 550, pluie: 115 };
const HOME = [48.1173, -1.6778];   // centre de Rennes (config.json), jamais le point de départ
const TOWNS = [["Auray", 47.667, -2.984], ["Bain-de-Bretagne", 47.847, -1.686], ["Baud", 47.876, -3.019], ["Brest", 48.39, -4.486], ["Cancale", 48.677, -1.852], ["Carhaix", 48.276, -3.573], ["Châteaubriant", 47.717, -1.376], ["Châteaulin", 48.195, -4.094], ["Combourg", 48.409, -1.751], ["Concarneau", 47.875, -3.919], ["Crozon", 48.246, -4.49], ["Dinan", 48.456, -2.05], ["Dinard", 48.633, -2.063], ["Dol-de-Bretagne", 48.55, -1.751], ["Douarnenez", 48.095, -4.329], ["Fougères", 48.352, -1.2], ["Gourin", 48.139, -3.608], ["Guer", 47.904, -2.12], ["Guingamp", 48.563, -3.153], ["Janzé", 47.96, -1.499], ["Josselin", 47.956, -2.548], ["Lamballe", 48.468, -2.518], ["Lannion", 48.733, -3.457], ["Locminé", 47.887, -2.836], ["Lorient", 47.748, -3.372], ["Loudéac", 48.178, -2.756], ["Merdrignac", 48.194, -2.415], ["Montfort-sur-Meu", 48.138, -1.956], ["Morlaix", 48.578, -3.828], ["Mûr-de-Bretagne", 48.201, -2.986], ["Paimpont", 48.018, -2.17], ["Ploërmel", 47.932, -2.397], ["Pontivy", 48.068, -2.966], ["Pontorson", 48.553, -1.508], ["Quimper", 47.996, -4.098], ["Quimperlé", 47.872, -3.55], ["Redon", 47.652, -2.084], ["Rennes", 48.112, -1.674], ["Rostrenen", 48.236, -3.317], ["Saint-Brieuc", 48.515, -2.768], ["Saint-Malo", 48.647, -2.009], ["Saint-Méen-le-Grand", 48.19, -2.192], ["Vannes", 47.657, -2.762], ["Vitré", 48.123, -1.21]];
const kmB = (a, b) => Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * Math.cos((a[0] + b[0]) / 2 * Math.PI / 180));

// ------------------------------------------------------------------ Fonctions pures : l'année
// année affichée : celle en cours à partir du 15 décembre, sinon l'année passée ; fenêtre d'ouverture automatique : 15/12 → 31/01
const inWindow = now => (now.getMonth() === 11 && now.getDate() >= 15) || now.getMonth() === 0;
const yearOf = now => now.getMonth() === 11 && now.getDate() >= 15 ? now.getFullYear() : now.getFullYear() - 1;
const shouldAuto = (now, seen, n) => inWindow(now) && seen !== String(yearOf(now)) && n >= MIN;

function unpack(a) { const P = []; let la = 0, lo = 0; for (let i = 0; i + 1 < (a || []).length; i += 2) { la += a[i]; lo += a[i + 1]; P.push([la / 1e4, lo / 1e4]); } return P; }
// tracé partageable : 1,5 km retiré à chaque bout (le départ ne se lit pas sur une image envoyée à d'autres)
function trimEnds(P, km = 1.5) {
  const cut = Q => { let d = 0, i = 1; for (; i < Q.length; i++) { d += kmB(Q[i - 1], Q[i]); if (d >= km) break; } return Q.slice(i); };
  return cut(cut(P).reverse()).reverse();
}
const nearTown = (p, r = 12) => { const t = maxBy(TOWNS, t => -kmB(p, [t[1], t[2]])); return kmB(p, [t[1], t[2]]) <= r ? t[0] : null; };
// villes traversées, dans l'ordre (à moins de 2,5 km du centre), espacées d'au moins 22 km
function townsOn(P) {
  const hit = TOWNS.map(t => { let b = 1e9, k = 0; P.forEach((p, i) => { const d = kmB(p, [t[1], t[2]]); if (d < b) { b = d; k = i; } }); return { n: t[0], p: [t[1], t[2]], d: b, i: k }; }).filter(h => h.d < 2.5).sort((a, b) => a.i - b.i);
  return hit.reduce((o, h) => (o.some(q => kmB(q.p, h.p) < 22) ? o : [...o, h]), []);
}
const placeOf = n => ((n || "").match(/^(.+?)\s+(?:Course|Cyclisme|Marche|VTT|Trail|Randonnée|Vélo)/) || [])[1] || null;

// Profils : un trait de 0 à 1 par emblème breton, le plus fort gagne
const PROFILS = {
  phare: ["le Phare", "Allumé tous les jours, par tous les temps. On peut régler sa montre sur toi."],
  goeland: ["le Goéland", "Toujours dehors, face au vent, et rarement là où on t'attendait."],
  menhir: ["le Menhir", "Solide, planté, impossible à déplacer. La fonte t'a sculpté dans le granit."],
  maree: ["la Grande Marée", "Des semaines à marée basse, puis tout remonte d'un coup."],
  korrigan: ["le Korrigan", "Tu sors quand tout le monde dort. Au matin, il ne reste que tes traces."],
};
function profil(o) {
  const T = { phare: (o.active - .35) / .55, goeland: o.outShare / .85, menhir: o.strength / .45, maree: o.cv / .7, korrigan: o.early / .6 };
  const k = Object.keys(T).reduce((a, b) => T[b] > T[a] ? b : a);
  return { id: k, name: PROFILS[k][0], txt: PROFILS[k][1], T };
}

function gather(acts, rec, y, now = new Date(), tracks = {}) {
  const C = window.Charge, y0 = new Date(y, 0, 1), y1 = new Date(y + 1, 0, 1), end = now < y1 ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) : y1;
  const first = acts.reduce((m, a) => a.dt < m ? a.dt : m, now), start = first > y0 ? new Date(first.getFullYear(), first.getMonth(), first.getDate()) : y0;
  const A = acts.filter(a => a.dt >= start && a.dt < end).sort((a, b) => a.dt - b.dt), c = agg(A), sp = a => C.sportOf(a);
  const foot = a => sp(a) === "run" || /walk|hik/.test(a.t), days = Math.round((end - start) / DAY);
  const R = { y, start, end, days, partial: end < y1, late: start > y0, n: A.length, sec: c.sec, cal: c.cal, active: c.days.size, c, A };
  R.asOf = R.partial ? `au ${dTxt(now)}` : "";
  // calendrier : sport principal de chaque jour ; plus longue série
  const by = {}; A.forEach(a => { const k = ymd(a.dt), o = by[k] = by[k] || {}; o[sp(a)] = (o[sp(a)] || 0) + durOf(a); });
  R.cal365 = []; let cur = 0; R.streak = { n: 0 };
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) { const o = by[ymd(d)], s = o && Object.keys(o).reduce((a, b) => o[b] > o[a] ? b : a);
    R.cal365.push({ m: d.getMonth(), d: d.getDate(), s: s || null }); cur = s ? cur + 1 : 0; if (cur > R.streak.n) R.streak = { n: cur, to: new Date(d), from: new Date(d.getFullYear(), d.getMonth(), d.getDate() - cur + 1) }; }
  // temps par activité (bandes du drapeau)
  R.bands = [["Vélo dehors", c.bike.sec - c.bike.inSec], ["Home trainer", c.bike.inSec], ["Course", c.run.sec], ["Muscu", c.strength.sec], ["Le reste", c.other.sec]].filter(b => b[1] >= 3600).sort((a, b) => b[1] - a[1]);
  // distance, comparée à la même période de l'année d'avant (jours couverts par l'historique)
  R.kmBike = c.bike.km; R.kmIn = c.bike.inKm; R.kmFoot = sum(A.filter(foot), a => a.km); R.km = R.kmBike + R.kmFoot; R.laps = R.km / REF.gr34;
  const p0 = new Date(y - 1, start.getMonth(), start.getDate()), ps = first > p0 ? new Date(first.getFullYear(), first.getMonth(), first.getDate()) : p0, pe = new Date(y - 1, end.getMonth(), end.getDate());
  if (end >= y1) pe.setTime(y0.getTime());
  if ((pe - ps) / DAY > 90) { const kmOf = (a, b) => sum(acts.filter(x => x.dt >= a && x.dt < b && (sp(x) === "bike" || foot(x))), x => x.km), prev = kmOf(ps, pe), cu = kmOf(new Date(y, ps.getMonth(), ps.getDate()), end);
    if (prev > 0) R.prev = { km: prev, cur: cu, k: cu / prev, from: ps, full: ps <= p0 }; }
  R.el = ["bike", "run", "strength", "other"].reduce((s, k) => s + c[k].el, 0);
  // carte : tracés dehors, dans l'ordre, sans les bouts ; loin de la Bretagne = lieux seulement
  R.tr = A.filter(a => tracks[a.id]).map(a => ({ a, foot: foot(a), P: trimEnds(unpack(tracks[a.id])) })).filter(t => t.P.length > 2);
  R.map = R.tr.filter(t => kmB(t.P[0], HOME) < 260 && t.P[0][1] < -.6 && t.P[0][0] < 49.2 && t.P[0][0] > 46.9);
  R.far = [...new Set(R.tr.filter(t => !R.map.includes(t)).sort((a, b) => kmB(b.P[0], HOME) - kmB(a.P[0], HOME)).map(t => placeOf(t.a.n)).filter(Boolean))].slice(0, 4);
  // la grande sortie : la plus longue à vélo dehors, avec son tracé
  const big = maxBy(A.filter(a => sp(a) === "bike" && !X.indoor(a)), a => a.km);
  if (big && big.km >= 60 && tracks[big.id]) { const full = unpack(tracks[big.id]), P = trimEnds(full), a = full[0], z = full[full.length - 1], line = kmB(a, z) > 30, farP = maxBy(full, p => kmB(p, a));
    const from = nearTown(a), to = nearTown(line ? z : farP), xy = n => TOWNS.find(t => t[0] === n).slice(1);
    // départ et arrivée toujours nommés (au bout du tracé), puis les villes traversées qui en sont assez loin
    const T = [from && { n: from, p: P[0], i: 0 }, line && to && { n: to, p: P[P.length - 1], i: P.length - 1 }].filter(Boolean); townsOn(P).forEach(h => { if (!T.some(q => q.n === h.n || kmB(q.p, h.p) < 22)) T.push(h); });
    if (!line) T.forEach(q => { if (q.i === 0) q.p = xy(from); });
    R.big = { a: big, P, T: T.sort((p, q) => p.i - q.i), line: !!(line && from && to), from, to, arr: new Date(big.dt.getTime() + (big.et || big.mt) * 1000), kmh: big.km / (big.mt / 3600) }; }
  // marée : heures par mois
  R.months = MOIS.map((n, m) => { const L = A.filter(a => a.dt.getMonth() === m); return { m, h: sum(L, durOf) / 3600, on: new Date(y, m, 1) < end && new Date(y, m + 1, 1) > start, full: new Date(y, m, 1) >= start && new Date(y, m + 1, 1) <= end }; });
  const mf = R.months.filter(m => m.full), mean = sum(mf, m => m.h) / (mf.length || 1);
  if (mf.length >= 3) { R.high = maxBy(mf, m => m.h); R.low = maxBy(mf, m => -m.h); }
  R.cv = mf.length ? Math.sqrt(sum(mf, m => (m.h - mean) ** 2) / mf.length) / (mean || 1) : 0;
  // records : records Garmin de course datés de l'année, meilleurs efforts de puissance de l'année contre l'historique d'avant
  const pf = (rec && rec.profile) || {}, pr = (pf.run && pf.run.pr) || {}, W = (pf.weight || []).filter(e => e[0] < ymd(end)), kg = W.length ? W[W.length - 1][1] : null;
  R.prs = [["5k", "5 km", 5], ["10k", "10 km", 10], ["hm", "Semi", 21.0975], ["m", "Marathon", 42.195]].filter(([k]) => Array.isArray(pr[k]) && pr[k][1] >= ymd(start) && pr[k][1] < ymd(end)).map(([k, l, km]) => ({ l, sec: pr[k][0], dt: new Date(pr[k][1] + "T12:00"), pace: pr[k][0] / km }));
  const bk = A.filter(a => sp(a) === "bike" && a.pc);
  R.pw = [["60", "1 min"], ["300", "5 min"], ["1200", "20 min"]].map(([k, l]) => { const b = maxBy(bk.filter(a => a.pc[k] > 0), a => a.pc[k]); return b && { l, w: b.pc[k], dt: b.dt, kg: kg ? b.pc[k] / kg : null }; }).filter(Boolean);
  R.gal = R.cal / REF.galette;
  // nuits
  const N = nightsOf(rec && rec.days, y0, end); R.sleep = N.length >= 30 ? { ...sleepAgg(N), list: N.map(d => ({ h: d.sl / 3600, s: d.score || 60 })) } : null;
  const early = A.filter(a => a.dt.getHours() < 7 && a.dt.getHours() >= 3).length / (A.length || 1);
  R.profil = profil({ active: R.active / days, outShare: (c.bike.sec - c.bike.inSec + c.run.outSec) / (c.sec || 1), strength: c.strength.sec / (c.sec || 1), cv: R.cv, early });
  return R;
}
const chrono = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`; };

// ------------------------------------------------------------------ Dessin : couleurs, texte, emblèmes (repère 1080 de large)
const K = { du: "#000000", gwenn: "#ffffff", or: "#ff5b1f", glaz: "#0b6470", ajonc: "#ffc800", granit: "#f0a08c", nuit: "#101d3d" };
const NUM = "'Barlow Condensed','Barlow',sans-serif", UI = "Barlow,sans-serif", W = 1080, PADX = 72;
const FONTS = [`italic 800 100px ${NUM}`, `700 40px ${NUM}`, `600 40px ${UI}`, `500 40px ${UI}`];
const eo = x => 1 - (1 - x) ** 3, eio = x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2, back = x => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
const seg = (t, a, b, e = eo) => e(clamp((t - a) / (b - a)));
const rnd = i => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
function wrap(g, s, max) { s = s.replace(/(\d) (?=(?:km|m|h|W|kcal|fois|[!?:;])(?![\wà-ÿ]))/g, "$1\u00a0").replace(/ (?=[!?:;»])/g, "\u00a0").replace(/« /g, "«\u00a0"); const out = []; let l = ""; for (const w of s.split(" ")) { const n = l ? l + " " + w : w; if (l && g.measureText(n).width > max) { out.push(l); l = w; } else l = n; } if (l) out.push(l); return out; }
function txt(g, s, x, y, size, o = {}) {   // renvoie le y de la ligne suivante ; fit : réduit pour tenir sur une ligne
  const f = k => o.big ? `italic 800 ${k}px ${NUM}` : o.num ? `700 ${k}px ${NUM}` : `${o.w || 500} ${k}px ${UI}`;
  g.font = f(size); g.textAlign = o.al || "left"; g.fillStyle = o.c || K.gwenn; if (o.a != null) g.globalAlpha = o.a;
  if (o.fit) { const w = g.measureText(s).width; if (w > o.fit) { size = size * o.fit / w; g.font = f(size); } }
  const L = o.max ? wrap(g, s, o.max) : [s], lh = size * (o.lh || (o.big ? .96 : 1.3)); L.forEach((l, i) => g.fillText(l, x, y + i * lh)); g.globalAlpha = 1;
  return y + L.length * lh;
}
// titre : chaque ligne monte derrière un cache
function title(C, s, t, { y = C.top, size = 104, c = K.gwenn, max = W - 2 * PADX } = {}) {
  const g = C.g; g.font = `italic 800 ${size}px ${NUM}`; const L = wrap(g, s, max), lh = size * .98;
  L.forEach((l, i) => { const k = seg(t, .25 + i * .1, .8 + i * .1); g.save(); g.beginPath(); g.rect(0, y + i * lh - size * .82, W, size * 1.08); g.clip(); txt(g, l, PADX, y + i * lh + (1 - k) * size * 1.1, size, { big: 1, c }); g.restore(); });
  return y + L.length * lh;
}
// moucheture d'hermine : trois points et une queue à trois pointes
function hermine(g, x, y, s, c, r = 0) {
  g.save(); g.translate(x, y); g.rotate(r); g.scale(s / 100, s / 100); g.fillStyle = c;
  [[0, -44], [-17, -24], [17, -24]].forEach(([a, b]) => { g.beginPath(); g.moveTo(a, b - 11); g.quadraticCurveTo(a + 9, b, a, b + 11); g.quadraticCurveTo(a - 9, b, a, b - 11); g.fill(); });
  g.beginPath(); g.moveTo(0, -16); g.bezierCurveTo(4, 8, 12, 26, 30, 38); g.quadraticCurveTo(16, 40, 9, 34); g.quadraticCurveTo(6, 46, 0, 56); g.quadraticCurveTo(-6, 46, -9, 34); g.quadraticCurveTo(-16, 40, -30, 38); g.bezierCurveTo(-12, 26, -4, 8, 0, -16); g.fill(); g.restore();
}
// anecdote bretonne, en bas, signée d'une hermine
function note(C, s, t, c = K.gwenn, at = 2.4) {
  const g = C.g, k = seg(t, at, at + .6); if (!k) return; g.font = `500 39px ${UI}`; const L = wrap(g, s, W - 2 * PADX - 92), h = L.length * 50, y = C.bot - h;
  g.globalAlpha = k; hermine(g, PADX + 30, y + 26, 78 * back(k), c, (1 - k) * -.8); L.forEach((l, i) => txt(g, l, PADX + 92, y + 34 + i * 50, 39, { c, a: k })); g.globalAlpha = 1;
}
const noteTop = (C, s) => { C.g.font = `500 39px ${UI}`; return C.bot - wrap(C.g, s, W - 2 * PADX - 92).length * 50; };
const poly = (g, P, f) => { g.beginPath(); P.forEach((p, i) => { const [a, b] = f(p); i ? g.lineTo(a, b) : g.moveTo(a, b); }); };
// longueur cumulée d'une ligne déjà projetée + tracé jusqu'à une fraction k, renvoie la tête
function lineTo(g, Q, k) { let L = Q.L; if (!L) { L = [0]; for (let i = 1; i < Q.length; i++) L.push(L[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); Q.L = L; }
  const end = L[L.length - 1] * clamp(k); let h = Q[0]; g.beginPath(); g.moveTo(...Q[0]);
  for (let i = 1; i < Q.length; i++) { if (L[i] <= end) { g.lineTo(...Q[i]); h = Q[i]; } else { const f = (end - L[i - 1]) / (L[i] - L[i - 1] || 1); h = [Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * f, Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * f]; g.lineTo(...h); break; } } return h; }
const dot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
function cyclist(g, x, y, s, rot, spin, c) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 5; g.lineCap = g.lineJoin = "round";
  [-30, 30].forEach(q => { g.beginPath(); g.arc(q, -20, 19, 0, 7); g.stroke(); g.lineWidth = 2; for (let i = 0; i < 3; i++) { const a = spin + i * Math.PI / 3; g.beginPath(); g.moveTo(q - Math.cos(a) * 18, -20 - Math.sin(a) * 18); g.lineTo(q + Math.cos(a) * 18, -20 + Math.sin(a) * 18); g.stroke(); } g.lineWidth = 5; });
  g.beginPath(); g.moveTo(-30, -20); g.lineTo(-12, -50); g.lineTo(20, -52); g.lineTo(-2, -20); g.closePath(); g.moveTo(-12, -50); g.lineTo(-2, -20); g.moveTo(30, -20); g.lineTo(19, -58); g.lineTo(28, -60); g.stroke();
  const a = spin * .7, fx = -2 + Math.cos(a) * 9, fy = -20 + Math.sin(a) * 9; g.lineWidth = 8; g.beginPath(); g.moveTo(-14, -58); g.lineTo(7, -42 + Math.sin(a) * 4); g.lineTo(fx, fy); g.moveTo(-14, -58); g.lineTo(6, -84); g.lineTo(25, -62); g.stroke(); dot(g, 15, -96, 10, c); g.restore();
}

// ------------------------------------------------------------------ Scènes : { id, bg, len (s à l'écran), vid (s en vidéo), say (texte lu), draw(C, t) }
const SPC = { bike: K.or, run: K.ajonc, strength: K.gwenn, other: "#38b6c4" };
function scenes(R) {
  const L = [], add = (id, bg, say, draw, o = {}) => L.push({ id, bg, say, draw, len: 8.5, vid: 4.3, ...o }), upto = R.partial ? ` (${R.asOf})` : "";

  add("couverture", K.gwenn, `Ton année ${R.y} en Bretagne et ailleurs${upto}.`, (C, t) => {
    const { g, H } = C, h = H / 9, up = C.H * .44;   // 9 bandes du drapeau, puis le canton d'hermines s'ouvre
    for (let i = 0; i < 9; i++) { const k = seg(t, .05 + i * .06, .75 + i * .06, eio); g.fillStyle = i % 2 ? K.gwenn : K.du; const w = W * k; g.fillRect(i % 2 ? W - w : 0, i * h, w, h + 1); }
    const k = seg(t, .95, 1.6, eio); if (!k) return;
    g.fillStyle = K.gwenn; g.fillRect(0, 0, W * k, up); g.save(); g.beginPath(); g.rect(0, 0, W * k, up); g.clip();
    const n = 5; for (let r = 0; r < 4; r++) for (let q = 0; q < n - r % 2; q++) { const kk = seg(t, 1.3 + (r + q) * .07, 1.8 + (r + q) * .07); if (kk) hermine(g, W / n * (q + .5 + (r % 2) / 2), up * (.2 + r * .22) + 10, 118 * back(kk), K.du, Math.sin(t * 1.4 + r + q) * .05); } g.restore();
    const b = seg(t, 1.5, 2.1, eio), y = up, hh = h * 3 + 90; g.fillStyle = K.or; g.fillRect(0, y, W * b, hh); g.save(); g.beginPath(); g.rect(0, y, W * b, hh); g.clip();
    const yr = Math.round(R.y - 6 * (1 - seg(t, 1.6, 2.5))); txt(g, String(yr), W / 2, y + hh * .64, 520, { big: 1, al: "center", c: K.du, fit: W - 90 });
    txt(g, `Ton année Breizh Watts${R.partial ? `, ${R.asOf}` : ""}`, W / 2, y + hh - 46, 52, { w: 600, al: "center", c: K.du, fit: W - 120, a: seg(t, 2.1, 2.6) }); g.restore();
  }, { len: 5, vid: 3.6 });

  { const an = `« Plutôt la mort que la souillure », dit la devise bretonne. Avec environ ${REF.pluie} jours de pluie par an à Rennes, c'est raté.`;
    add("jours", K.du, `Tu as bougé ${R.active} jours sur ${R.days}. ${an}`, (C, t) => {
      const { g } = C, k = seg(t, .4, 2.8, x => x), n = Math.round(R.cal365.length * k), act = R.cal365.slice(0, n).filter(d => d.s).length;
      let y = title(C, "Les jours où tu as bougé", t); txt(g, nf(act), PADX - 8, y + 250, 330, { big: 1, c: K.or });
      g.font = `italic 800 330px ${NUM}`; const w = g.measureText(nf(R.active)).width; txt(g, `sur ${R.days}`, PADX + w + 24, y + 206, 84, { big: 1 }); txt(g, `${nf(R.active / R.days * 100)} % de l'année`, PADX + w + 24, y + 258, 42);
      const y0 = y + 356, y1 = noteTop(C, an) - 172, rh = Math.min(84, (y1 - y0) / 11.6), cw = (W - 2 * PADX - 74) / 30, rr = Math.min(cw, rh) * .4;
      MOIS.forEach((m, i) => txt(g, ["jan", "fév", "mar", "avr", "mai", "jun", "jul", "aoû", "sep", "oct", "nov", "déc"][i], PADX, y0 + i * rh + 9, 27, { a: .75 }));
      R.cal365.forEach((d, i) => { const q = i - n; if (q > 0 && !d.s) return dot(g, PADX + 74 + (d.d - 1) * cw, y0 + d.m * rh, 3.5, "#3a3a3a"); const p = d.s && i < n ? back(clamp((n - i) / 9)) : 0; p ? dot(g, PADX + 74 + (d.d - 1) * cw, y0 + d.m * rh, rr * p, SPC[d.s]) : dot(g, PADX + 74 + (d.d - 1) * cw, y0 + d.m * rh, 3.5, "#3a3a3a"); });
      let x = PADX; [["bike", "vélo"], ["run", "course"], ["strength", "muscu"], ["other", "autre"]].forEach(([s, l]) => { if (!R.c[s].n) return; const ly = y1 + 58; dot(g, x + 12, ly - 11, 12, SPC[s]); txt(g, l, x + 34, ly, 34); x += 62 + g.measureText(l).width; });
      if (R.streak.n > 1) txt(g, `Plus longue série : ${R.streak.n} jours, du ${dTxt(R.streak.from)} au ${dTxt(R.streak.to)}`, PADX, y1 + 112, 36, { w: 600, a: seg(t, 2, 2.6), fit: W - 2 * PADX });
      note(C, an, t); }, { vid: 4.8 }); }

  { const an = `Le Gwenn-ha-Du a neuf bandes : cinq noires pour les évêchés de Haute-Bretagne, quatre blanches pour la Basse-Bretagne. Ton drapeau en a ${R.bands.length}.`;
    add("temps", K.or, `${hmTxt(R.sec)} de sport, soit ${nf(R.sec / 86400, 1)} jours entiers. ${an}`, (C, t) => {
      const { g } = C, k = seg(t, .4, 2); let y = title(C, "Ton temps d'effort", t, { c: K.du });
      txt(g, `${nf(R.sec / 3600 * k)} h`, PADX - 8, y + 250, 340, { big: 1, c: K.du, fit: W - 2 * PADX }); y += 330;
      txt(g, `en ${nf(R.n)} séances, soit ${nf(R.sec / 86400, 1)} jours et nuits sans t'arrêter`, PADX, y, 42, { w: 600, c: K.du, max: W - 2 * PADX, a: seg(t, 1.2, 1.8) });
      const y0 = y + 100, y1 = noteTop(C, an) - 64, tot = sum(R.bands, b => b[1]), mn = 84, sp = y1 - y0 - mn * R.bands.length; let yy = y0;
      R.bands.forEach(([l, s], i) => { const h = mn + sp * s / tot, q = seg(t, .9 + i * .16, 1.7 + i * .16, eio), dk = !(i % 2), w = W * q; g.fillStyle = dk ? K.du : K.gwenn; g.fillRect(dk ? 0 : W - w, yy, w, h + 1);
        const a = seg(t, 1.5 + i * .16, 2 + i * .16), c = dk ? K.gwenn : K.du, z = Math.min(112, h * .72); txt(g, l, PADX, yy + h / 2 + 15, 46, { w: 600, c, a }); txt(g, `${nf(s / 3600)} h`, W - PADX, yy + h / 2 + z * .34, z, { big: 1, al: "right", c, a }); yy += h; });
      note(C, an, t, K.du); }); }

  { const p = R.prev, an = `Le GR34 longe toute la côte, du Mont-Saint-Michel à Saint-Nazaire, sur environ 2 000 km. Et non, le Mont n'est pas breton. Officiellement.`;
    add("distance", K.glaz, `${nf(R.km)} km, soit ${nf(R.laps, 1)} fois le GR34. ${an}`, (C, t) => {
      const { g } = C, k = seg(t, .5, 3.2, eio); let y = title(C, "Ta distance", t);
      txt(g, `${nf(R.km * k)} km`, PADX - 8, y + 220, 300, { big: 1, fit: W - 2 * PADX }); y += 292;
      txt(g, `${nf(R.kmBike)} km à vélo${R.kmIn ? `, dont ${nf(R.kmIn)} sur home trainer` : ""}, et ${nf(R.kmFoot)} km à pied`, PADX, y, 42, { w: 600, max: W - 2 * PADX, a: seg(t, 1, 1.6) });
      const f = C.fit(COAST(), PADX - 20, y + 110, W - 2 * PADX + 40, noteTop(C, an) - y - 330), Q = C.memo("coast" + C.H, () => [...COAST(), COAST()[0]].map(f));
      poly(g, COAST(), f); g.fillStyle = K.gwenn; g.fill(); const laps = R.laps * k, fl = Math.floor(laps), fr = laps - fl;
      g.lineJoin = g.lineCap = "round"; if (fl) { lineTo(g, Q, 1); g.strokeStyle = K.or; g.lineWidth = 9; g.stroke(); } const h = lineTo(g, Q, fr); g.strokeStyle = fl ? K.ajonc : K.or; g.lineWidth = 15; g.stroke(); dot(g, ...h, 24, K.du); dot(g, ...h, 13, K.ajonc);
      const [cx, cy] = f([232, 268]); txt(g, nf(laps, 1), cx, cy, 170, { big: 1, al: "center", c: K.du }); txt(g, "tours de Bretagne par le GR34", cx, cy + 50, 36, { w: 600, al: "center", c: K.du });
      if (p) txt(g, p.k >= 1.05 ? `${nf(p.k, 1)} fois ta distance de ${R.y - 1}${p.full ? "" : `, depuis le ${dTxt(p.from)}`}` : `${nf(p.k * 100)} % de ta distance de ${R.y - 1}${p.full ? "" : `, depuis le ${dTxt(p.from)}`}`, PADX, noteTop(C, an) - 62, 42, { w: 600, c: K.ajonc, a: seg(t, 2.2, 2.8), fit: W - 2 * PADX });
      note(C, an, t, K.gwenn, 2.8); }, { vid: 4.8 }); }

  if (R.el >= 1000) { const ev = R.el / REF.everest, an = `Mûr-de-Bretagne, « l'Alpe d'Huez bretonne », grimpe d'environ ${REF.mur} m en 2 km. Tu l'as montée ${nf(R.el / REF.mur)} fois.`;
    add("denivele", K.ajonc, `${nf(R.el)} m de dénivelé dehors, soit ${nf(ev, 1)} fois l'Everest dans une région qui culmine à ${REF.rochRuz} m. ${an}`, (C, t) => {
      const { g } = C, k = seg(t, .5, 3.2, eio); let y = title(C, "Une région plate, disaient-ils", t, { c: K.du });
      txt(g, `${nf(R.el * k)} m`, PADX - 8, y + 220, 300, { big: 1, c: K.du, fit: W - 2 * PADX }); y += 292;
      txt(g, `de D+ dehors, alors que la Bretagne culmine à ${REF.rochRuz} m, au Roc'h Ruz`, PADX, y, 42, { w: 600, c: K.du, max: W - 2 * PADX, a: seg(t, 1, 1.6) });
      const base = noteTop(C, an) - 60, top = y + 270, px = 690, hw = z => 60 + (330 - 60) * ((z - top) / (base - top)), cx = z => px + Math.sin(z / 90) * 10;
      g.fillStyle = K.du; g.beginPath(); g.moveTo(0, base); g.lineTo(px - 400, base); for (let z = base; z >= top - 50; z -= 14) g.lineTo(cx(z) - hw(z) - 46 + rnd(Math.round(z)) * 16, z); g.lineTo(px - 6, top - 88); for (let z = top - 50; z <= base; z += 14) g.lineTo(cx(z) + hw(z) + 46 - rnd(Math.round(z) + 9) * 16, z); g.lineTo(W, base); g.lineTo(W, C.H); g.lineTo(0, C.H); g.fill();
      const st = ev > 14 ? 5 : ev > 7 ? 2 : 1; if (ev >= 1) for (let i = st; i <= ev; i += st) { const z = base - (base - top) * i / ev, a = clamp((k * ev - i) * 6); if (!a) continue; g.globalAlpha = a; g.fillStyle = K.du; g.fillRect(PADX, z, Math.max(0, cx(z) - hw(z) - 60 - PADX), 4); txt(g, i === 1 ? "1 Everest" : `${i} Everest`, PADX, z - 12, 44, { num: 1, c: K.du, a }); }
      const Q = C.memo("zig" + C.H, () => { const o = [], n = 9; for (let i = 0; i <= n; i++) { const z = base - (base - top) * i / n; o.push([cx(z) + (i % 2 ? 1 : -1) * hw(z), z]); } o.push([px, top - 40]); return o; });
      const h = lineTo(g, Q, k); g.strokeStyle = K.ajonc; g.lineWidth = 11; g.lineJoin = "round"; g.lineCap = "round"; g.stroke();
      const i = Q.L.findIndex(v => v >= Q.L[Q.L.length - 1] * k), a = Q[Math.max(0, i - 1)], b = Q[Math.max(1, i)], dir = b[0] >= a[0] ? 1 : -1; g.save(); g.translate(h[0], h[1] - 4); g.scale(dir, 1); cyclist(g, 0, k > .985 ? -40 : 0, 1.05, k > .985 ? 0 : -Math.atan2(a[1] - b[1], Math.abs(b[0] - a[0])), t * 9 * (k < 1 ? 1 : .15), K.gwenn); g.restore();
      note(C, an, t, K.gwenn, 2.8); }, { vid: 4.8 }); }

  if (R.map.length > 4) { const an = R.far.length ? `Tu as aussi semé des traces à ${list(R.far)}. Même là-bas, il y avait sûrement un Breton.` : "Tout ça sans quitter la Bretagne. On te comprend.";
    add("carte", K.du, `Ta Bretagne : ${R.map.length} tracés dessinés dans l'ordre. ${an}`, (C, t) => {
      const { g, H } = C, z = 5, x0 = 10, y0 = 128, N = R.map.length, k = seg(t, .4, 4.2, x => x < .5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2), n = Math.floor(N * k);
      const S = C.memo("map", () => { const c = document.createElement("canvas"); c.width = 460 * z; c.height = 285 * z; return { c, g: c.getContext("2d"), n: 0 }; });
      if (S.n > n) { S.g.clearRect(0, 0, S.c.width, S.c.height); S.n = 0; }
      S.g.lineJoin = S.g.lineCap = "round"; for (; S.n < n; S.n++) { const tr = R.map[S.n]; poly(S.g, tr.P, p => { const [a, b] = toIcon(...p); return [(a - x0) * z, (b - y0) * z]; }); S.g.strokeStyle = tr.foot ? K.ajonc : K.or; S.g.globalAlpha = .6; S.g.lineWidth = 6; S.g.stroke(); }
      const e = seg(t, 2.6, 4.6, eio), sc = 4.6 + (2.32 - 4.6) * e, [hx, hy] = toIcon(...HOME), fx = hx + (239 - hx) * e, fy = hy + (268 - hy) * e, mx = W / 2, my = H * .53, f = ([a, b]) => [mx + (a - fx) * sc, my + (b - fy) * sc];
      poly(g, COAST(), f); g.closePath(); g.fillStyle = "#1c1c1e"; g.fill(); g.strokeStyle = "#6a6a70"; g.lineWidth = 3; g.stroke();
      g.drawImage(S.c, mx + (x0 - fx) * sc, my + (y0 - fy) * sc, 460 * sc, 285 * sc);
      const cur = R.map[Math.min(n, N - 1)]; if (k < 1 && k > 0) { const Q = cur.P.map(p => f(toIcon(...p))); const h = lineTo(g, Q, N * k - n); g.strokeStyle = K.gwenn; g.lineWidth = 6; g.stroke(); dot(g, ...h, 9, K.gwenn); }
      const [rx, ry] = f([hx, hy]); dot(g, rx, ry, 13, K.du); dot(g, rx, ry, 9, K.gwenn); 
      g.fillStyle = K.du; g.globalAlpha = .82; g.fillRect(0, 0, W, C.top + 160); g.globalAlpha = 1; title(C, "Ta Bretagne à toi", t);
      txt(g, k < 1 ? MOIS[cur.a.dt.getMonth()] : `${nf(N)} tracés, dessinés un par un`, PADX, C.top + 112, 60, { num: 1, c: K.ajonc });
      const ly = noteTop(C, an) - 76; dot(g, PADX + 12, ly - 12, 12, K.or); txt(g, "à vélo", PADX + 34, ly, 36); dot(g, PADX + 192, ly - 12, 12, K.ajonc); txt(g, "à pied", PADX + 214, ly, 36); txt(g, "Rennes au centre", W - PADX, ly, 36, { al: "right" }); dot(g, W - PADX - g.measureText("Rennes au centre").width - 24, ly - 12, 9, K.gwenn);
      note(C, an, t, K.gwenn, 4.2); }, { len: 11, vid: 5.6, still: 6 }); }

  if (R.big) { const B = R.big, a = B.a, night = B.arr.getDate() !== a.dt.getDate(), ti = B.line && B.to ? `De ${B.from} à ${B.to}, d'une traite` : "Ta plus grande sortie";
    const an = `Parti à ${a.dt.getHours()} h ${pad(a.dt.getMinutes())}, arrivé à ${B.arr.getHours()} h ${pad(B.arr.getMinutes())}${night ? " le lendemain" : ""}. À vol d'oiseau, Brest et Rennes ne sont qu'à ${nf(X.BREST_RENNES)} km.`;
    add("grande", K.granit, `Le ${dTxt(a.dt)}, ${nf(a.km)} km d'une traite${B.line ? `, de ${B.from} à ${B.to}` : ""}. ${an}`, (C, t) => {
      const { g } = C, k = seg(t, .6, 3.4, eio); let y = title(C, ti, t, { c: K.du }); txt(g, `${JOURS[a.dt.getDay()]} ${dTxt(a.dt)}, ta plus longue sortie`, PADX, y + 12, 42, { w: 600, c: K.du, a: seg(t, .8, 1.3) });
      txt(g, `${nf(a.km * k)} km`, PADX - 8, y + 284, 310, { big: 1, c: K.du, fit: W - 2 * PADX }); y += 340;
      const bot = noteTop(C, an) - 220, I = C.memo("ipts", () => B.P.map(p => toIcon(...p))), f = C.fit(I, 110, y + 40, W - 220, bot - y - 100), Q = C.memo("bq" + C.H, () => I.map(f));
      g.save(); g.beginPath(); g.rect(0, y - 20, W, bot - y + 30); g.clip(); poly(g, COAST(), f); g.fillStyle = K.du; g.fill(); g.restore();
      const h = lineTo(g, Q, k); g.lineJoin = g.lineCap = "round"; g.strokeStyle = K.ajonc; g.lineWidth = 13; g.stroke();
      const used = []; B.T.forEach(v => { const kk = seg(k, clamp(v.i / (B.P.length || 1)) * .94, clamp(v.i / (B.P.length || 1)) * .94 + .04, x => x); if (!kk) return; const [x, z] = f(toIcon(...v.p)); g.font = `700 44px ${NUM}`; const w = g.measureText(v.n).width, rt = x + w + 50 > W, tx = rt ? x - w - 22 : x + 22, tz = z + (used.some(u => Math.abs(u[0] - tx) < 170 && Math.abs(u[1] - z) < 50) || v.i === B.P.length - 1 ? 50 : -16); used.push([tx, z]); dot(g, x, z, 11 * kk, K.gwenn); txt(g, v.n, tx, tz, 44, { num: 1, a: kk }); });
      if (k < 1) cyclist(g, h[0], h[1] + 4, 1, 0, t * 9, K.gwenn);
      const cs = [[hmTxt(a.mt), "sur le vélo"], [`${nf(a.el)} m`, "de D+"], [`${nf(B.kmh, 1)} km/h`, "de moyenne"]]; cs.forEach(([v, l], i) => { const x = PADX + i * 318, al = seg(t, 2.4 + i * .12, 2.9 + i * .12); txt(g, v, x, bot + 106, 82, { big: 1, c: K.du, a: al, fit: 300 }); txt(g, l, x, bot + 150, 34, { w: 600, c: K.du, a: al }); });
      note(C, an, t, K.du, 3); }, { vid: 5 }); }

  if (R.high) { const an = "À Saint-Malo, la mer peut monter de 13 m aux grandes marées, parmi les plus fortes d'Europe. Tes mois ont leurs coefficients aussi.", hi = R.high, lo = R.low;
    add("maree", K.gwenn, `Marée haute en ${MOIS[hi.m]} avec ${nf(hi.h)} h de sport, marée basse en ${MOIS[lo.m]} avec ${nf(lo.h)} h. ${an}`, (C, t) => {
      const { g, H } = C; const M = R.months.filter(m => m.on); let y = title(C, `Marée haute en ${MOIS[hi.m]}`, t, { c: K.du }); txt(g, `et marée basse en ${MOIS[lo.m]} : tes heures de sport, mois par mois${R.partial ? `, ${MOIS[M[M.length - 1].m]} en cours` : ""}`, PADX, y + 10, 42, { w: 600, c: K.du, max: W - 2 * PADX, a: seg(t, .8, 1.3) });
      const top = y + 330, bot = noteTop(C, an) - 230, X0 = i => PADX + 20 + (W - 2 * PADX - 40) * i / Math.max(1, M.length - 1), rise = seg(t, .4, 2, eo), hv = i => M[clamp(Math.round(i), 0, M.length - 1)].h;
      const lev = x => { const i = clamp((x - X0(0)) / (X0(1) - X0(0)), 0, M.length - 1), a = Math.floor(i), f = i - a, s = (1 - Math.cos(f * Math.PI)) / 2, v = hv(a) * (1 - s) + hv(Math.min(M.length - 1, a + 1)) * s; return bot - (bot - top) * v / hi.h * rise; };
      const sea = (off, amp, c, sh) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 12) g.lineTo(x, lev(x) + off + Math.sin(x / 62 + t * 2.1 + sh) * amp); g.lineTo(W, H); g.fill(); };
      sea(-16, 9, "#8cc7cc", 2); sea(0, 7, K.glaz, 0);
      M.forEach((m, i) => { const a = seg(t, 1.2 + i * .06, 1.6 + i * .06), pk = m === hi || m === lo; txt(g, `${nf(m.h)}${pk ? " h" : ""}`, X0(i), lev(X0(i)) + (m === hi ? -44 : 80), pk ? 66 : 42, { num: 1, al: "center", c: m === hi ? K.du : pk ? K.ajonc : K.gwenn, a }); txt(g, ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"][m.m], X0(i), bot + 130, 42, { w: 600, al: "center", a }); });
      const bx = X0(0) + (W + 130 - X0(0)) * seg(t, 1, 8, x => x), by = lev(bx) + Math.sin(bx / 62 + t * 2.1) * 7, sl = Math.atan2(lev(bx + 26) - lev(bx - 26), 52) * .6; g.save(); g.translate(bx, by + 4); g.rotate(sl + Math.sin(t * 2) * .04);
      g.fillStyle = K.du; g.beginPath(); g.moveTo(-62, -20); g.lineTo(66, -24); g.quadraticCurveTo(48, 14, 30, 16); g.lineTo(-40, 16); g.quadraticCurveTo(-56, 6, -62, -20); g.fill(); g.fillRect(-4, -168, 7, 148); g.fillStyle = K.or; g.beginPath(); g.moveTo(8, -160); g.quadraticCurveTo(66, -100, 60, -38); g.lineTo(8, -34); g.fill(); g.beginPath(); g.moveTo(-10, -146); g.lineTo(-10, -36); g.lineTo(-56, -36); g.quadraticCurveTo(-44, -100, -10, -146); g.fill(); g.restore();
      note(C, an, t, K.gwenn, 2.2); }, { still: 4.2 }); }

  if (R.prs.length || R.pw.length) { const an = "Bernard Hinault, né à Yffiniac, a gagné cinq Tours de France. Il t'en manque cinq pour l'égaler.", rows = [...R.prs.map(p => [p.l, chrono(p.sec), `${paceTxt(p.pace)} /km, le ${dTxt(p.dt)}`]), ...R.pw.map(p => [p.l, `${nf(p.w)} W`, `${p.kg ? `${nf(p.kg, 1)} W/kg, ` : ""}le ${dTxt(p.dt)}`])], np = R.prs.length;
    const ti = np ? `${np > 1 ? `${np} records` : "Un record"} en course` : "Tes meilleurs watts";
    add("records", K.or, `${rows.map(r => `${r[0]} : ${r[1]}, ${r[2]}`).join(" ; ")}. ${an}`, (C, t) => {
      const { g } = C; let y = title(C, ti, t, { c: K.du }) + 6; txt(g, np && R.pw.length ? "battus cette année, et tes meilleurs watts à vélo" : np ? "battus cette année" : "de l'année, à vélo", PADX, y, 42, { w: 600, c: K.du, a: seg(t, .7, 1.2) });
      const y0 = y + 50, rh = Math.min(236, (noteTop(C, an) - 60 - y0) / rows.length), z = Math.min(180, rh * .84);
      rows.forEach(([l, v, s], i) => { const k = seg(t, .7 + i * .22, 1.3 + i * .22), yy = y0 + i * rh; if (!k) return; g.fillStyle = K.du; g.fillRect(0, yy, W * k, i < np ? rh - 8 : 5); const c = i < np ? K.gwenn : K.du; g.save(); g.beginPath(); g.rect(0, yy, W * k, rh); g.clip();
        txt(g, l, PADX, yy + rh * .46, 54, { num: 1, c }); txt(g, s, PADX, yy + rh * .46 + 48, 34, { c }); txt(g, v, W - PADX, yy + rh / 2 + z * .3, z, { big: 1, al: "right", c: i < np ? K.ajonc : K.du }); g.restore(); });
      note(C, an, t, K.du); }); }

  if (R.gal >= 5) { const an = "La galette-saucisse est née à Rennes. Les puristes la mangent sans moutarde, et ils te le feront savoir.", per = Math.max(1, Math.ceil(R.gal / 60 / 5) * 5), n = Math.round(R.gal / per);
    add("galettes", K.gwenn, `${nf(R.cal)} kcal dépensées, soit ${nf(R.gal)} galettes-saucisses. ${an}`, (C, t) => {
      const { g } = C, k = seg(t, .5, 3.2, x => x); let y = title(C, "Ton droit à la galette-saucisse", t, { c: K.du }); txt(g, nf(R.gal * seg(t, .5, 3.2)), PADX - 8, y + 250, 340, { big: 1, c: K.or }); g.font = `italic 800 340px ${NUM}`; const w = g.measureText(nf(R.gal)).width;
      txt(g, "galettes", PADX + w + 24, y + 160, 84, { big: 1, c: K.du }); txt(g, "méritées", PADX + w + 24, y + 242, 84, { big: 1, c: K.du }); y += 316; txt(g, `${nf(R.cal)} kcal brûlées, à environ ${REF.galette} kcal pièce`, PADX, y, 42, { w: 600, c: K.du, a: seg(t, 1, 1.5), fit: W - 2 * PADX });
      const sp = C.memo("gal", () => { const c = document.createElement("canvas"); c.width = 420; c.height = 160; const q = c.getContext("2d"); q.translate(210, 80); const rr = (a, b, w, h, r, f) => { q.fillStyle = f; q.beginPath(); q.moveTo(a + r, b); q.arcTo(a + w, b, a + w, b + h, r); q.arcTo(a + w, b + h, a, b + h, r); q.arcTo(a, b + h, a, b, r); q.arcTo(a, b, a + w, b, r); q.fill(); };
        rr(-196, -30, 392, 60, 30, "#8a3a1e"); rr(-186, -20, 372, 16, 8, "#b4583a"); rr(-140, -56, 280, 112, 26, "#8d6238"); rr(-140, -56, 280, 92, 26, "#b98a55"); q.fillStyle = "#7d5227"; for (let i = 0; i < 46; i++) { q.beginPath(); q.arc(-128 + rnd(i) * 256, -46 + rnd(i + 50) * 88, 2 + rnd(i + 90) * 4, 0, 7); q.fill(); } q.strokeStyle = "#7d5227"; q.lineWidth = 6; q.beginPath(); q.moveTo(-134, 14); q.quadraticCurveTo(0, -20, 134, 20); q.stroke(); return c; });
      const bot = noteTop(C, an) - 96, avail = bot - y - 40; let cols = 5, gw = 0, gh = 0, rows = 0; for (; cols < 12; cols++) { gw = (W - 60) / cols; gh = gw * .32; rows = Math.ceil(n / cols); if (rows * gh <= avail) break; }
      for (let i = 0; i < n; i++) { const p = clamp(k * (n + 14) - i, 0, 14) / 14; if (!p) continue; const r = Math.floor(i / cols), q = i % cols, fall = p < .7 ? (p / .7) ** 2 : 1 - .06 * Math.sin((p - .7) / .3 * Math.PI), tx = 30 + gw * (q + .5) + (r % 2 ? 1 : -1) * gw * .05, ty = bot - gh * (r + .5); g.save(); g.translate(tx, -100 + (ty + 100) * fall); g.rotate((rnd(i) - .5) * .16 + (1 - clamp(p / .7)) * (rnd(i + 7) - .5) * 5); g.drawImage(sp, -gw * .53, -gw * .202, gw * 1.06, gw * .404); g.restore(); }
      if (per > 1) txt(g, `1 dessinée = ${per} méritées`, W - PADX, bot + 48, 34, { al: "right", c: K.du }); note(C, an, t, K.du, 3); }, { vid: 4.8 }); }

  if (R.sleep) { const Z = R.sleep, an = "La nuit, les korrigans dansent autour des menhirs. Toi, tu dors, et c'est là que tu progresses.";
    add("nuits", K.nuit, `${hmTxt(Z.sl)} de sommeil par nuit en moyenne sur ${Z.n} nuits. ${an}`, (C, t) => {
      const { g, H } = C, y0 = C.top + 560, y1 = noteTop(C, an) - 330, best = C.memo("best", () => Z.list.map(d => d.s).sort((a, b) => b - a)[Math.floor(Z.list.length * .12)]), k = seg(t, .4, 2.8, x => x);
      Z.list.forEach((d, i) => { if (i > Z.list.length * k) return; const x = 40 + rnd(i) * (W - 80), y = y0 + rnd(i + 500) * (y1 - y0), q = clamp((d.s - 40) / 55), r = 2 + q * 7, tw = .75 + .25 * Math.sin(t * 2 + i); if (Math.hypot(x - 850, y - y0 - 120) < 150) return; g.globalAlpha = (.35 + .65 * q) * tw; if (d.s > best) { g.fillStyle = K.ajonc; g.beginPath(); for (let a = 0; a < 8; a++) { const rr = a % 2 ? r * .5 : r * 2.1; g.lineTo(x + Math.cos(a * Math.PI / 4) * rr, y + Math.sin(a * Math.PI / 4) * rr); } g.fill(); } else dot(g, x, y, r, K.gwenn); }); g.globalAlpha = 1;
      const m = seg(t, .6, 2, eio), my = y0 + 120 + (1 - m) * 160; dot(g, 850, my, 112 * m, "#fff3c9"); dot(g, 850 - 46, my - 22, 100 * m, K.nuit);
      const by = noteTop(C, an) - 60; g.fillStyle = K.du; g.beginPath(); g.moveTo(0, by); g.quadraticCurveTo(300, by - 60, W, by - 20); g.lineTo(W, H); g.lineTo(0, H); g.fill(); [[170, 210, 62], [330, 150, 50], [470, 250, 70], [640, 130, 46], [770, 190, 58], [930, 140, 48]].forEach(([x, h, w], i) => { const hh = h * seg(t, .2 + i * .08, 1 + i * .08); g.beginPath(); g.moveTo(x - w, by + 20); g.quadraticCurveTo(x - w * 1.1, by - hh * .6 - 30, x - w * .25, by - hh - 30); g.quadraticCurveTo(x + w * .6, by - hh - 24, x + w * .85, by - hh * .5 - 30); g.lineTo(x + w, by + 20); g.fill(); });
      let y = title(C, "Tes nuits", t); txt(g, hmTxt(Z.sl * seg(t, .4, 1.6)), PADX - 8, y + 200, 270, { big: 1, fit: W - 2 * PADX }); txt(g, `par nuit en moyenne, soit ${nf(Z.total / 86400)} jours entiers à dormir. Une étoile par nuit, en jaune les meilleures.`, PADX, y + 274, 42, { w: 600, max: W - 2 * PADX, a: seg(t, 1, 1.6) });
      note(C, an, t); }); }

  { const P = R.profil, why = { phare: `${nf(R.active / R.days * 100)} % de jours actifs, et jusqu'à ${R.streak.n} d'affilée`, goeland: "la plus grande part de ton temps, tu l'as passée dehors", menhir: `${nf(R.c.strength.n)} séances de muscu`, maree: R.high ? `de ${nf(R.low.h)} h en ${MOIS[R.low.m]} à ${nf(R.high.h)} h en ${MOIS[R.high.m]}` : "", korrigan: "une bonne part de tes séances démarre avant 7 h" }[P.id];
    const an = "Le phare de l'île Vierge, à Plouguerneau, est le plus haut d'Europe en pierre : 82,5 m et plus de 390 marches. Bon pour les cuisses.";
    add("profil", K.glaz, `Ton profil breton : ${P.name}. ${P.txt} ${why}.`, (C, t) => {
      const { g, H } = C, cx = 760, by = noteTop(C, an) - 50, th = Math.min(900, by - C.top - 420), ly = by - th, on = seg(t, .9, 1.5), a = t * .9, w = Math.cos(a);
      if (on) [1, -1].forEach(s => { const q = w * s, L = 1500 * q * on, sp = 130 + 150 * Math.abs(q); g.fillStyle = K.ajonc; g.globalAlpha = .28 + .6 * Math.abs(q); g.beginPath(); g.moveTo(cx, ly - 12); g.lineTo(cx + L, ly - sp); g.lineTo(cx + L, ly + sp); g.fill(); }); g.globalAlpha = 1;
      const up = (1 - seg(t, .2, 1.1)) * (th + 260); g.save(); g.beginPath(); g.rect(0, 0, W, by); g.clip(); g.translate(0, up); g.fillStyle = K.gwenn; g.beginPath(); g.moveTo(cx - 100, by); g.lineTo(cx - 58, ly + 70); g.lineTo(cx + 58, ly + 70); g.lineTo(cx + 100, by); g.fill();
      g.fillStyle = "#cfd8d8"; g.beginPath(); g.moveTo(cx + 22, by); g.lineTo(cx + 14, ly + 70); g.lineTo(cx + 58, ly + 70); g.lineTo(cx + 100, by); g.fill(); g.fillStyle = K.du; for (let i = 0; i < 5; i++) g.fillRect(cx - 16, ly + 170 + i * (th - 220) / 5, 22, 38);
      g.fillRect(cx - 82, ly + 48, 164, 24); g.fillRect(cx - 50, ly - 46, 100, 94); g.fillStyle = on ? K.ajonc : "#555"; g.fillRect(cx - 38, ly - 36, 76, 76); g.fillStyle = K.or; g.beginPath(); g.moveTo(cx - 62, ly - 46); g.quadraticCurveTo(cx, ly - 130, cx + 62, ly - 46); g.fill(); g.fillRect(cx - 4, ly - 126, 8, 46); g.restore();
      g.fillStyle = K.du; g.beginPath(); g.moveTo(0, by + 10); for (let x = 0; x <= W; x += 60) g.lineTo(x, by - 26 * rnd(x) - (Math.abs(x - cx) < 200 ? 30 : 0)); g.lineTo(W, H); g.lineTo(0, H); g.fill();
      let y = txt(g, "Cette année, tu étais", PADX, C.top - 20, 52, { w: 600, a: seg(t, .3, .8) }); y = title(C, P.name, t - .3, { y: y + 130, size: 190 }); g.globalAlpha = 1;
      const ty = txt(g, P.txt, PADX, y - 50, 46, { w: 600, max: 900, a: seg(t, 1.4, 1.9) }); if (why) txt(g, why[0].toUpperCase() + why.slice(1) + ".", PADX, ty + 34, 42, { max: 470, a: seg(t, 1.7, 2.2) });
      note(C, an, t); }); }

  add("affiche", K.gwenn, `${R.y} : ${nf(R.km)} km, ${nf(R.sec / 3600)} heures, ${nf(R.el)} m de dénivelé, ${R.active} jours actifs. Kenavo ${R.y}, bloavezh mat !`, (C, t) => {
    const { g, H } = C, top = C.top - 40, split = H * .46; g.fillStyle = K.du; g.fillRect(0, 0, W, split);
    if (R.map.length > 4) { const S = C.memo("aff", () => { const c = document.createElement("canvas"), z = 2.9; c.width = 460 * z; c.height = 285 * z; const q = c.getContext("2d"); q.lineJoin = "round"; poly(q, COAST(), ([a, b]) => [(a - 10) * z, (b - 128) * z]); q.closePath(); q.fillStyle = "#1c1c1e"; q.fill(); R.map.forEach(tr => { poly(q, tr.P, p => { const [a, b] = toIcon(...p); return [(a - 10) * z, (b - 128) * z]; }); q.strokeStyle = tr.foot ? K.ajonc : K.or; q.globalAlpha = .65; q.lineWidth = 4; q.stroke(); }); return c; }); const h = Math.min(split - top - 262, 640), w = h * 460 / 285; g.globalAlpha = seg(t, .3, 1.2); g.drawImage(S, W - w + 10, split - h - 10, w, h); g.globalAlpha = 1; }
    txt(g, String(R.y), PADX - 8, top + 190, 290, { big: 1 }); txt(g, `Mon année${R.partial ? ` ${R.asOf}` : ""}`, PADX, top + 246, 42, { w: 600 });
    const cells = [[`${nf(R.km)} km`, "parcourus"], [`${nf(R.sec / 3600)} h`, "de sport"], [`${nf(R.el)} m`, "de D+ dehors"], [`${R.active} jours`, `actifs sur ${R.days}`], R.big ? [`${nf(R.big.a.km)} km`, R.big.line ? `de ${R.big.from} à ${R.big.to}` : "d'une traite"] : null, R.prs.length ? [chrono(R.prs[Math.min(1, R.prs.length - 1)].sec), `record sur ${R.prs[Math.min(1, R.prs.length - 1)].l}`] : R.pw.length ? [`${nf(R.pw[R.pw.length - 1].w)} W`, `sur ${R.pw[R.pw.length - 1].l}`] : null].filter(Boolean);
    const rows = Math.ceil(cells.length / 2), end = C.bot - 150, rh = (end - split) / rows; for (let r = 0; r < rows; r++) { const k = seg(t, .5 + r * .18, 1.2 + r * .18, eio), dk = r % 2; g.fillStyle = dk ? K.du : K.gwenn; g.fillRect(dk ? W * (1 - k) : 0, split + r * rh, W * k, rh + 1);
      [0, 1].forEach(q => { const c = cells[r * 2 + q]; if (!c) return; const a = seg(t, .9 + r * .18 + q * .08, 1.4 + r * .18 + q * .08), x = PADX + q * 480, col = dk ? K.gwenn : K.du, z = Math.min(120, rh * .52); txt(g, c[0], x, split + r * rh + rh * .55, z, { big: 1, c: col, a, fit: 430 }); txt(g, c[1], x, split + r * rh + rh * .55 + 56, 37, { w: 600, c: col, a, fit: 450 }); }); }
    const k = seg(t, 1.4, 2, eio); g.fillStyle = K.or; g.fillRect(0, end, W * k, H - end); if (k === 1 || k > .9) { hermine(g, PADX + 32, end + 78, 96, K.du); txt(g, `Kenavo ${R.y}, bloavezh mat !`, PADX + 96, end + 80, 74, { big: 1, c: K.du, fit: W - 2 * PADX - 96 }); txt(g, "Au revoir et bonne année, en breton", PADX + 96, end + 130, 36, { w: 600, c: K.du }); }
  }, { vid: 5, final: true });
  return L;
}
let coastP = null; const COAST = () => coastP || (coastP = parsePath(window.BW_COAST));

// un peintre par canevas : hauteur logique, marges, mémoire des calques ; paint(i, t) = scène i à l'instant t, bandes de transition comprises
function painter(cv, SL, H, px, brand) {
  cv.width = px; cv.height = Math.round(px * H / W); const g = cv.getContext("2d"), mem = {}; let prev = null;
  const C = { g, H, top: brand ? 210 : 300, bot: H - (brand ? 170 : 230), memo: (k, f) => mem[C.id + k] || (mem[C.id + k] = f()),
    fit(P, x, y, w, h) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; P.forEach(([u, v]) => { a = Math.min(a, u); c = Math.max(c, u); b = Math.min(b, v); d = Math.max(d, v); }); const s = Math.min(w / (c - a || 1), h / (d - b || 1)), ox = x + (w - (c - a) * s) / 2, oy = y + (h - (d - b) * s) / 2; return ([u, v]) => [ox + (u - a) * s, oy + (v - b) * s]; } };
  const one = (i, t) => { const s = SL[i]; C.id = s.id; g.save(); g.fillStyle = s.bg; g.fillRect(0, 0, W, H); s.draw(C, t); g.restore();
    if (brand) { g.save(); const lt = ["denivele", "maree", "nuits", "profil"].includes(s.id) || [K.du, K.glaz, K.nuit].includes(s.bg); txt(g, "Breizh Watts", PADX, H - 72, 44, { big: 1, c: lt ? K.gwenn : K.du }); txt(g, "Mon année en Bretagne", W - PADX, H - 72, 34, { al: "right", w: 600, c: lt ? K.gwenn : K.du }); g.restore(); } };
  const WIPE = .75;
  return { C, cv, paint(i, t, from) {
    g.setTransform(cv.width / W, 0, 0, cv.width / W, 0, 0);
    if (from == null || t >= WIPE) return one(i, t);
    if (!prev || prev.i !== from) { const c = prev ? prev.c : document.createElement("canvas"); c.width = cv.width; c.height = cv.height; one(from, 60); c.getContext("2d").drawImage(cv, 0, 0); prev = { i: from, c }; }
    // neuf bandes noires et blanches balayent l'écran, une sur deux dans chaque sens ; le nouvel écran apparaît derrière elles
    one(i, t); const h = H / 9, r = cv.width / W;
    for (let b = 0; b < 9; b++) { const k = eio(clamp((t - b * .025) / (WIPE - .2))), e = k * (W + 260), y = b * h, l = !(b % 2); const x = l ? e : W - e; g.save(); g.beginPath(); g.rect(l ? x : 0, y, l ? W : x, h + 1); g.clip(); g.drawImage(prev.c, 0, 0, W, prev.c.height / r); g.restore(); g.fillStyle = l ? K.du : K.gwenn; g.fillRect(l ? x - 260 : x, y, 260, h + 1); }
  }, free() { prev = null; Object.keys(mem).forEach(k => delete mem[k]); } };
}

// ------------------------------------------------------------------ Lecteur
let P = null, trk = null;
const tracksOf = () => trk || (trk = fetch("data/tracks.json").then(r => r.ok ? r.json() : {}).catch(() => { trk = null; return {}; }));
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const yearN = y => { const s = St(); return s && s.all ? s.all.filter(a => a.dt.getFullYear() === y).length : 0; };
async function open(o = {}) {
  const now = new Date(), y = o.year || yearOf(now); if (P || yearN(y) < MIN) return;
  const el = document.createElement("div"); el.id = "annee"; el.tabIndex = -1; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", `Ton année ${y}`);
  el.innerHTML = `<div class="an-f"><canvas class="an-c" aria-hidden="true"></canvas><p class="an-say" aria-live="polite"></p><div class="an-hit an-prev"></div><div class="an-hit an-next"></div>
    <div class="an-top"><div class="an-bars"></div><div class="an-head"><button class="an-b an-pause" type="button" aria-label="Pause">❚❚</button><button class="an-b an-x" type="button" aria-label="Fermer">✕</button></div></div>
    <div class="an-act"></div><p class="an-load">Ton année ${y} arrive…</p></div>`;
  document.body.appendChild(el); document.documentElement.classList.add("an-open"); el.focus({ preventScroll: true });
  const p = P = { el, y, i: 0, t: 0, from: null, paused: false, last: 0, q: s => el.querySelector(s) };
  p.q(".an-x").onclick = close; bind(p);
  try {
    const wait = (x, ms) => Promise.race([x, new Promise(r => setTimeout(r, ms))]);
    const [tr] = await Promise.all([tracksOf(), wait(Promise.resolve(window.loadProfile && window.loadProfile()).catch(() => {}), 6000), wait(document.fonts ? Promise.all(FONTS.map(f => document.fonts.load(f, "é4"))).catch(() => {}) : 0, 4000)]);
    if (P !== p) return;
    p.R = gather(St().all, window.Recup && Recup.data, y, now, tr); p.SL = scenes(p.R);
  } catch (e) { console.error(e); if (P === p) p.q(".an-load").textContent = "Impossible de préparer ton année. Ferme et réessaie depuis les Réglages."; return; }
  if (y === yearOf(now)) { ls.set(KEY, String(y)); }
  p.q(".an-load").remove(); p.q(".an-bars").innerHTML = p.SL.map(() => "<i><b></b></i>").join("");
  layout(p); go(p, 0); p.last = performance.now(); p.raf = requestAnimationFrame(n => tick(p, n));
}
function close() {
  const p = P; if (!p) return; P = null; if (p.rec) p.rec.cancel(); cancelAnimationFrame(p.raf); removeEventListener("keydown", p.onKey); removeEventListener("resize", p.onSize); document.removeEventListener("visibilitychange", p.onVis);
  if (p.pt) p.pt.free(); if (p.url) URL.revokeObjectURL(p.url); p.el.remove(); document.documentElement.classList.remove("an-open"); if (/^#annee/.test(location.hash)) history.replaceState(null, "", "#" + (window.Nav ? Nav.curTab() : "synthese")); mountBtn();
}
function layout(p) {   // téléphone : plein écran, hauteur logique adaptée ; écran large : cadre 9:16 centré
  const vw = innerWidth, vh = innerHeight, full = vw / vh < .62, H = full ? Math.round(clamp(W * vh / vw, 1740, 2400)) : 1920, w = Math.min(vw, vh * W / H), f = p.q(".an-f"); f.style.width = w + "px"; f.style.height = w * H / W + "px";
  if (!p.pt || p.H !== H || p.w !== w) { p.H = H; p.w = w; p.pt = painter(p.q(".an-c"), p.SL, H, Math.round(Math.min(W, w * Math.min(devicePixelRatio || 1, 3)))); p.from = null; }
}
function go(p, i) {
  if (p.rec || !p.SL || i < 0 || i >= p.SL.length) return; const s = p.SL[i]; p.from = p.i === i || reduced() ? null : p.i; p.i = i; p.t = 0; if (p.paused) pause(p, false);
  p.q(".an-say").textContent = s.say; p.el.querySelectorAll(".an-bars b").forEach((b, k) => { b.style.transform = `scaleX(${k < i ? 1 : 0})`; });
  p.el.classList.toggle("dark", !s.final && [K.gwenn, K.or, K.ajonc, K.granit].includes(s.bg)); p.el.classList.toggle("low", ["couverture", "denivele"].includes(s.id)); acts(p);   // low : bas de l'écran noir, bouton blanc
}
const canVid = () => typeof MediaRecorder !== "undefined" && HTMLCanvasElement.prototype.captureStream && mime();
const mime = () => ["video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find(m => MediaRecorder.isTypeSupported(m));
function acts(p) {
  const s = p.SL[p.i], a = p.q(".an-act"), v = canVid(); a.className = "an-act" + (s.final ? " fin" : "");
  a.innerHTML = s.final ? `${v ? `<button class="an-p main" data-a="vid" type="button">${p.vid ? "Partager la vidéo" : "Créer la vidéo"}</button>` : ""}<button class="an-p${v ? "" : " main"}" data-a="img" type="button">Partager l'image</button><button class="an-p" data-a="again" type="button">Revoir</button>` : `<button class="an-p" data-a="img" type="button">Partager cet écran</button>`;
}
function pause(p, v) { p.paused = v; const b = p.q(".an-pause"); b.textContent = v ? "▶" : "❚❚"; b.setAttribute("aria-label", v ? "Reprendre" : "Pause"); }
function bind(p) {
  p.q(".an-pause").onclick = () => p.rec || pause(p, !p.paused);
  const press = d => e => { if (e.button > 0 || p.rec || !p.SL) return; const was = p.paused, t0 = performance.now(); let held = false; const h = setTimeout(() => { held = true; pause(p, true); }, 230); const up = ev => { clearTimeout(h); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); if (held) pause(p, was); else if (ev.type === "pointerup" && performance.now() - t0 < 400) go(p, p.i + d); }; addEventListener("pointerup", up); addEventListener("pointercancel", up); };
  p.q(".an-prev").addEventListener("pointerdown", press(-1)); p.q(".an-next").addEventListener("pointerdown", press(1));
  p.q(".an-act").addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a; if (a === "again") go(p, 0); else if (a === "img") shareImg(p, b); else if (a === "vid") p.vid ? share(p.vid, p.vidName) : record(p); else if (a === "stop" && p.rec) p.rec.cancel(); });
  p.onKey = e => { if (e.key === "Escape") close(); else if (e.key === "ArrowRight") go(p, p.i + 1); else if (e.key === "ArrowLeft") go(p, p.i - 1); else if (e.key === " " && !e.target.closest("button") && p.SL && !p.rec) { e.preventDefault(); pause(p, !p.paused); } };
  p.onSize = () => { if (p.SL && !p.rec) layout(p); }; p.onVis = () => { p.last = performance.now(); };
  addEventListener("keydown", p.onKey); addEventListener("resize", p.onSize); document.addEventListener("visibilitychange", p.onVis);
}
function tick(p, now) {
  if (P !== p) return; const dt = Math.min(.05, Math.max(0, (now - p.last) / 1000)); p.last = now;
  if (p.rec) p.rec.step(dt); else {
    const s = p.SL[p.i]; if (!p.paused) p.t += dt; p.pt.paint(p.i, reduced() ? 60 : p.t, p.from);
    const b = p.el.querySelectorAll(".an-bars b")[p.i]; if (b) b.style.transform = `scaleX(${s.final ? 1 : clamp(p.t / s.len).toFixed(3)})`;
    if (!s.final && !p.paused && p.t >= s.len) go(p, p.i + 1);
  }
  p.raf = requestAnimationFrame(n => tick(p, n));
}

// ------------------------------------------------------------------ Partage : image de l'écran (1080 × 1920), vidéo de toute l'année (720 × 1280)
async function share(blob, name) {
  const f = new File([blob], name, { type: blob.type.split(";")[0] });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === "AbortError") return; } }   // refusé (geste expiré…) : téléchargement
  const a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}
async function shareImg(p, b) {
  const s = p.SL[p.i], pt = painter(document.createElement("canvas"), p.SL, 1920, 1080, true); b.disabled = true; pause(p, true);
  try { pt.paint(p.i, s.still || 7); const blob = await new Promise(ok => pt.cv.toBlob(ok, "image/png")); await share(blob, `breizh-watts-${p.y}-${s.id}.png`); } finally { b.disabled = false; }
}
function record(p) {   // enregistre en temps réel : le lecteur joue la version courte sur un canevas 720 × 1280
  const cv = document.createElement("canvas"), pt = painter(cv, p.SL, 1920, 720, true), type = mime(), total = p.SL.reduce((s, x) => s + x.vid, 0), chunks = []; cv.className = "an-rec"; pt.paint(0, 0);
  const st = cv.captureStream(30), mr = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 6e6 }); let i = 0, t = 0, done = 0, over = false, dead = false;
  p.q(".an-f").insertBefore(cv, p.q(".an-say")); p.el.classList.add("recording"); const a = p.q(".an-act"); a.className = "an-act fin"; a.innerHTML = `<span class="an-msg"></span><button class="an-p" data-a="stop" type="button">Annuler</button>`; const msg = a.firstChild;
  const end = () => { document.removeEventListener("visibilitychange", vis); st.getTracks().forEach(x => x.stop()); cv.remove(); pt.free(); p.rec = null; p.el.classList.remove("recording"); if (P === p) acts(p); };
  const vis = () => { try { document.hidden ? mr.state === "recording" && mr.pause() : mr.state === "paused" && mr.resume(); } catch (e) {} }; document.addEventListener("visibilitychange", vis);
  mr.ondataavailable = e => e.data.size && chunks.push(e.data); mr.onerror = () => { dead = true; end(); };
  mr.onstop = () => { if (!dead) { p.vid = new Blob(chunks, { type: type.split(";")[0] }); p.vidName = `breizh-watts-${p.y}.${/mp4/.test(type) ? "mp4" : "webm"}`; } end(); };
  p.rec = { cancel() { dead = true; if (mr.state !== "inactive") mr.stop(); else end(); }, step(dt) {
    if (over) return; t += dt; const s = p.SL[i]; if (t >= s.vid) { done += s.vid; if (i === p.SL.length - 1) { over = true; mr.stop(); return; } t -= s.vid; i++; }
    pt.paint(i, t, i ? i - 1 : null); msg.textContent = `Ta vidéo se fabrique, encore ${Math.max(1, Math.ceil(total - done - t))} s`; const bs = p.el.querySelectorAll(".an-bars b"); bs.forEach((b, k) => { b.style.transform = `scaleX(${k < i ? 1 : k === i ? clamp(t / p.SL[i].vid).toFixed(3) : 0})`; }); } };
  mr.start(1000);
}

// ------------------------------------------------------------------ Démarrage : seul une fois (après l'animation du jour), bouton de la barre, #annee
const pending = () => { const now = new Date(); return shouldAuto(now, ls.get(KEY), yearN(yearOf(now))); };
function fromHash() { const m = /^#annee(?:=(\d{4}))?$/.exec(location.hash); if (!m) return false; open(m[1] ? { year: +m[1] } : {}); return true; }
function mountBtn() {
  const now = new Date(), bar = document.querySelector(".appbar-in"), y = yearOf(now); if (!bar || document.getElementById("yrBtn") || !inWindow(now) || yearN(y) < MIN) return;
  const b = document.createElement("button"); b.id = "yrBtn"; b.type = "button"; b.className = "yrbtn"; b.setAttribute("aria-label", `Revoir ton année ${y}`); b.innerHTML = `<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 1l9 5-9 5z" fill="currentColor"/></svg>${y}`; b.onclick = () => open(); bar.insertBefore(b, document.getElementById("iaBtn") || document.getElementById("setBtn"));
}
let started = false;
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("velo:loaded", () => { mountBtn(); if (started) return; started = true; if (fromHash() || /^#recap/.test(location.hash) || !pending()) return; tracksOf();
    const t0 = Date.now(), w = () => !document.getElementById("splash") || Date.now() - t0 > 6000 ? open({ auto: true }) : setTimeout(w, 100); w(); });
  addEventListener("hashchange", () => { if (!P) fromHash(); });
}
window.Annee = { open, close, pending, yearOf, get state() { return P; }, _: { KEY, REF, inWindow, yearOf, shouldAuto, unpack, trimEnds, townsOn, placeOf, profil, gather, scenes, painter, kmB, chrono } };
})();
