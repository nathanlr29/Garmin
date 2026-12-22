"use strict";
// Onglet « Plan » : un objectif, tes disponibilités, et une semaine vélo + muscu construite automatiquement
// puis réajustée chaque jour (séance ratée, récupération basse, séance faite un autre jour), avec « Annuler ».
// La muscu (Push, Pull, Legs, Upper, le matin) est seulement placée : son contenu reste celui de ton programme.
(() => {
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const ymd = d => Charge.ymd(d);
const parseYmd = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDays = (d, n) => { const t = new Date(d); t.setDate(t.getDate() + n); return t; };
const mondayOf = d => Charge.mondayOf(d);
const dayIndex = (d, mon) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - mon) / 864e5);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtMin = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + pad(m % 60) : ""}` : `${m} min`;
const W5 = v => Math.round(v / 5) * 5;
const store2 = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} window.PlanSync?.touch(); }, del(k) { try { localStorage.removeItem(k); } catch (e) {} window.PlanSync?.touch(); } };
const dShort = d => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

const GOAL0 = { ftp: 300, vo2: 65.5, date: "2026-12-31" };
const START0 = "2026-10-05";  // lundi : début du premier bloc
const DAYN = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const dl = d => DAYN[d].toLowerCase();
const DURS = [45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 270, 300, 330, 360, 420, 480, 540, 600];
const DUR_IN = 300, DUR_OUT = 600;   // durée max d'une séance : 5 h en semaine / sur MyWhoosh, 10 h dehors le week-end (demande de Nathan du 01/12/2026)
const TYPES = {
  // couleur = zone dominante de la séance, comme sur MyWhoosh / Zwift (gris Z1, bleu Z2, vert Z3, jaune Z4, orange Z5, rouge Z6)
  // old : séance retirée le 20/10/2026 (tri des séances) ; gardée pour afficher les semaines déjà générées, jamais proposée
  vo2: { l: "VO2max", c: "#ff6a2a", hard: 1, old: 1 },
  vo2r: { l: "VO2max 30/15", c: "#ff2e2e", hard: 1 },
  vo2s: { l: "VO2max 30/30", c: "#f04a2a", hard: 1, old: 1 },
  thr: { l: "Seuil", c: "#ffc21a", hard: 1 },
  ss: { l: "Sweet spot", c: "#c9c21f", hard: 1 },
  tempo: { l: "Endurance + tempo", c: "#3fbf5f" },
  end: { l: "Endurance", c: "#2e8bff" },
  long: { l: "Sortie longue", c: "#1f63d6" },
  grp: { l: "Sortie de groupe", c: "#ff6a2a", hard: 1 },   // dehors, intense : compte comme la séance dure de la semaine
  longplus: { l: "Longue + seuil", c: "#1f63d6", hard: 1, old: 1 },
  rec: { l: "Récupération", c: "#8e8e93" },
  test: { l: "Test FTP 20 min", c: "#a855f7", hard: 1 },
  testr: { l: "Test rampe", c: "#a855f7", hard: 1 },      // à la main seulement (demande du 20/12/2026) : le Plan propose toujours le test de 20 min
  testc: { l: "Test court", c: "#a855f7", hard: 1, old: 1 },
  // course à pied (sport "run") : teintes propres, hors des zones vélo ; durs = rthr, rvo2, rhill ; aucune n'est une séance clé vélo.
  // Contenu des séances clés (lignes droites, tempo, seuil, VO2max, côtes) : seances.js
  rfoot: { l: "Footing", c: "#17a2a2", sport: "run" },
  rstrides: { l: "Footing + lignes droites", c: "#2bb5c9", sport: "run" },
  rlong: { l: "Sortie longue course", c: "#0f7f86", sport: "run" },
  rtempo: { l: "Tempo course", c: "#e0609e", sport: "run" },
  rthr: { l: "Seuil course", c: "#cf2f86", hard: 1, sport: "run" },
  rvo2: { l: "VO2max course", c: "#a3195b", hard: 1, sport: "run" },
  rhill: { l: "Côtes", c: "#8a3fa8", hard: 1, sport: "run" },
  rtest: { l: "Test seuil course", c: "#6d1d8f", hard: 1, sport: "run" },
};
const isKey = t => !!(t && TYPES[t] && TYPES[t].hard && !TYPES[t].sport && t !== "longplus");
const isLong = t => t === "long" || t === "longplus";
// séances clés selon le bloc (0 = dernier bloc avant l'objectif … 3 = base) ; avec une sortie de groupe, elle tient lieu de VO2max :
// l'autre séance clé travaille la FTP (sweet spot et seuil long en alternance d'une semaine à l'autre, GRP_POOL)
const POOLS = [["vo2r", "thr"], ["vo2r", "ss"], ["thr", "vo2r"], ["ss", "thr"]];
const GRP_POOL = wi => wi % 2 ? ["thr", "ss"] : ["ss", "thr"];
// Programme FTP par paliers (demande du 21/10/2026) : on ne change qu'une chose à la fois. Sweet spot / seuil : [blocs, durée d'un bloc (s),
// % de la FTP, récup (s)] ; VO2max 30/15 : [séries, répétitions par série, % de la FTP, récup entre séries (s)].
// Refonte du 20/12/2026 (demande de Nathan : « j'ai du mal à tenir les 10 min au seuil » puis « des formats reconnus : Zwift et des études
// récentes »). Chaque palier reprend un format nommé (STEP_SRC). Seuil : on part du FTP Builder de Zwift (semaine 6 : blocs de 5 min à
// 100 %, 2 à 3 min de récup), puis Seiler et al. 2013 (4 × 8 min, 2 min de récup : meilleure progression que 4 × 4 et 4 × 16), un bloc de
// plus, puis plus fort. Sweet spot : « Devedeset » de Zwift (3 × 10 min), puis Rønnestad et al. 2025 (Eur J Sport Sci, intervalles longs
// « modérés » 10 à 14 min, récup = 1/4 du bloc, effort 14-15/20 : +4,5 % de puissance à 4 mmol, plus que le 30/15), ramenés à 75 min ; puis
// le 2 × 20 classique (Coggan).
const STEPS = {
  ss: [[3, 600, .88, 300], [3, 720, .9, 180], [4, 600, .92, 150], [3, 840, .92, 210], [2, 1200, .92, 300], [2, 1200, .95, 300]],
  thr: [[4, 300, 1, 180], [5, 300, 1, 150], [6, 300, 1, 120], [4, 480, 1, 120], [5, 480, 1, 120], [4, 480, 1.04, 120], [5, 480, 1.04, 120]],
  vo2r: [[2, 10, 1.15, 180], [2, 13, 1.15, 180], [3, 13, 1.15, 180], [3, 13, 1.18, 180], [3, 13, 1.2, 180]],
};
const STEP_SRC = {
  ss: ["« Devedeset » de Zwift", "Rønnestad et al. 2025 (intervalles longs modérés), version courte", "Rønnestad et al. 2025 (4 × 10, récup 2'30)", "Rønnestad et al. 2025 (3 × 14, récup 3'30)", "2 × 20 classique (Coggan)", "2 × 20 classique (Coggan), plus fort"],
  thr: ["FTP Builder de Zwift, semaine 6", "FTP Builder de Zwift, semaine 6", "FTP Builder de Zwift, semaine 6", "Seiler et al. 2013 (4 × 8)", "Seiler et al. 2013 (4 × 8), un bloc de plus", "Seiler et al. 2013 (4 × 8), plus fort", "Seiler et al. 2013 (4 × 8), plus fort, un bloc de plus"],
};
const STEP_NAME = { ss: "Sweet spot", thr: "Seuil", vo2r: "VO2max 30/15" };
const stepL = (t, k) => { const [n, L, pct] = STEPS[t][k]; return `#${k + 1} · ${t === "vo2r" ? `${n} × ${L} × 30/15` : `${n} × ${L / 60}'`} à ${Math.round(pct * 100)} %`; };
// suivi : palLog = [{ d: date de la séance, t, k: palier, ok: réussi ou à refaire, v: 2 }] (synchronisé). Le palier d'une séance = celui qui suit
// le dernier « réussi » d'avant sa date (le même après « à refaire ») ; le sous-menu « Palier » d'un jour (planOv[jour].k) le remplace.
// v : version des paliers (les entrées sans v datent des paliers du 21/10 matin, numérotés autrement : ignorées).
// échelles de paliers : vélo (STEPS) ou course (Seances.LADDERS : seuil, VO2max, côtes), même suivi
const LAD = t => STEPS[t] || (window.Seances && Seances.LADDERS[t]) || null;
const palLog = () => { const L = store2.get("palLog"); return Array.isArray(L) ? L.filter(x => x && x.v === 2 && LAD(x.t) && /^\d{4}-\d\d-\d\d$/.test(x.d) && Number.isInteger(x.k) && x.k >= 0 && x.k < LAD(x.t).length) : []; };
function palFor(t, date) {
  const d = ymd(date), L = palLog().filter(x => x.t === t && x.d < d).sort((a, b) => a.d < b.d ? -1 : 1), r = L[L.length - 1];
  return r ? clamp(r.k + (r.ok ? 1 : 0), 0, LAD(t).length - 1) : 0;
}
function setPal(d, t, k, ok) { const L = palLog().filter(x => !(x.d === d && x.t === t)); if (ok != null) L.push({ d, t, k, ok, v: 2 }); store2.set("palLog", L.sort((a, b) => a.d < b.d ? -1 : 1).slice(-80)); }
const palK = (t, ph) => Number.isInteger(ph.k) && ph.k >= 0 && ph.k < STEPS[t].length ? ph.k : ph.date ? palFor(t, ph.date) : 0;
const FTP0 = 230;  // FTP de travail du 20/10/2026 (meilleur 20 min de l'année : 228 W), remplace les 250-260 W des tests rampe
const MUSCU = { push: { l: "Push", d: "pecs, épaules, triceps" }, pull: { l: "Pull", d: "dos, biceps" }, legs: { l: "Legs", d: "jambes" }, upper: { l: "Upper", d: "haut du corps" } };
const MORDER = ["push", "pull", "legs", "upper"];  // ordre du programme ; avec moins de 4 matins on garde les premières
const ZONES = [[.56, "Z1", "#8e8e93"], [.76, "Z2", "#2e8bff"], [.88, "Z3", "#3fbf5f"], [1.05, "Z4", "#ffc21a"], [1.2, "Z5", "#ff6a2a"], [9, "Z6", "#ff2e2e"]];   // couleurs de zones MyWhoosh / Zwift
const zoneOf = f => ZONES.findIndex(z => f < z[0]);
const RPE = ["2/10, très facile", "3-4/10, conversation facile", "5-6/10, soutenu", "7/10, dur mais tenable", "8-9/10, très dur", "9-10/10, maximal"];

// ------------------------------------------------------------------ Données
const rides = () => (S.all || []).filter(a => RIDE_TYPES.has(a.t));
const isTraining = a => a.mt >= 1200;  // les trajets du quotidien (moins de 20 min) ne comptent pas comme séances
const isMuscu = a => a.t === "strength_training";
function profile() {
  const p = (window.Recup && Recup.data && Recup.data.profile) || {};
  const own = store2.get("planFtp");
  // la FTP Garmin vient des tests rampe, qui te surestiment : un effort tenu de 20 min ou 1 h passe avant
  const est = estimateFtp(), det = detectFtp(), auto = det ? det.ftp : p.ftp || 0;
  const ftp = own || auto || est || FTP0;
  const ftpSrc = own ? "saisie" : det ? `détectée : ${det.l} à ${det.w} W le ${dShort(det.a.dt)}` : p.ftp ? `Garmin${p.ftpDate ? " · " + dShort(new Date(p.ftpDate)) : ""}` : est ? "estimée sur tes séances" : "par défaut";
  return { ...p, ftp, ftpSrc, est, det, auto };
}
// FTP détectée : meilleures puissances Garmin des 60 derniers jours (20 min × 95 %, 1 h). Plus de 5 min ni de test rampe :
// chez toi ils surestiment la FTP (rampe 260-304 W pour un meilleur 20 min de 228 W en 2026)
function detectFtp() {
  const cut = addDays(new Date(), -60); let best = null;
  rides().filter(a => a.dt >= cut && a.pc).forEach(a => {
    const R = [["1200", .95, "20 min"], ["3600", 1, "1 h"]];
    R.forEach(([d, f, l]) => { const w = a.pc[d]; if (w && (!best || w * f > best.ftp)) best = { ftp: Math.round(w * f), w, l, a }; });
  });
  return best;
}
function estimateFtp() { // meilleure puissance normalisée sur 40 min et plus, ces 90 derniers jours
  const cut = addDays(new Date(), -90);
  const c = rides().filter(a => a.dt >= cut && (a.np || a.w) && a.mt >= 2400).map(a => (a.np || a.w) * (a.mt >= 3600 ? .97 : .93));
  return c.length ? W5(Math.max(...c)) : null;
}
// Charge (TSS, jour par jour, fond / fatigue / forme) : voir charge.js. Ici, ce qui est propre au plan.
function fitness() {
  const today = new Date(), f = Charge.fitness(today), p = profile();
  const hard = rides().filter(a => a.te >= 3.8 || ((a.np || a.w) && (a.np || a.w) / p.ftp >= .85 && a.mt >= 1500)).pop();
  const wk = rides().filter(a => a.dt >= addDays(today, -7)), tr = wk.filter(isTraining);
  return { ctl: f.ctl, atl: f.atl, tsb: f.tsb, lastHard: hard ? Charge.daysAgo(hard.dt, today) : null, km7: wk.reduce((s, a) => s + a.km, 0), h7: wk.reduce((s, a) => s + a.mt, 0) / 3600, n7: tr.length, c7: wk.length - tr.length };
}
function readiness() {
  const k = ymd(new Date()), days = ((window.Recup && Recup.days) || []).filter(d => (d.sl || d.tr != null) && d.d <= k), last = days.slice(-3);
  const sc = last.map(d => Recup.recoScore(d).score).filter(v => v != null);
  const td = days.length && days[days.length - 1].d === k ? Recup.recoScore(days[days.length - 1]).score : null;  // score du matin seulement s'il est d'aujourd'hui
  return { today: td ?? null, last: sc.length ? sc[sc.length - 1] : null, avg3: sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : null };
}
// séance intense (hors sortie longue) : sert à compter les séances clés réellement faites
function hardRide(a, ftp) {
  if (!RIDE_TYPES.has(a.t) || a.mt < 1200 || a.mt >= 150 * 60) return false;
  const pw = a.np || a.w, IF = pw > 0 ? pw / ftp : 0, pc = a.pc || {};
  return a.te >= 3.5 || (IF >= .82 && a.mt >= 1500) || (pc["300"] || 0) >= 1.05 * ftp || (pc["1200"] || 0) >= .9 * ftp;
}
function habits() {
  const cut = addDays(new Date(), -56), R = rides().filter(a => a.dt >= cut && isTraining(a));
  const by = Array.from({ length: 7 }, () => ({ n: 0, inn: 0, mins: [] }));
  R.forEach(a => { const w = (a.dt.getDay() + 6) % 7; by[w].n++; if (isIndoor(a)) by[w].inn++; by[w].mins.push(a.mt / 60); });
  const med = arr => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 60; };
  return { perWeek: R.length / 8, by: by.map(b => ({ n: b.n, indoor: b.n ? b.inn / b.n : .5, dur: med(b.mins) })) };
}

// ------------------------------------------------------------------ Réglages : objectif et disponibilités
function habitSets() {  // jours vélo déduits de tes 8 dernières semaines
  const h = habits();
  const order = h.by.map((b, i) => ({ i, n: b.n })).sort((a, b) => b.n - a.n);
  const count = h.perWeek >= 1 ? clamp(Math.round(h.perWeek), 2, 6) : 3;
  const days = order.filter(o => o.n > 0).slice(0, count).map(o => o.i);
  if (days.length < count) [1, 3, 5, 6, 2, 0, 4].forEach(d => { if (days.length < count && !days.includes(d)) days.push(d); });
  return days.sort((a, b) => a - b).map(d => { const b = h.by[d], out = d >= 5 && b.indoor < .6; let dur = DURS.reduce((a, x) => Math.abs(x - b.dur) < Math.abs(a - b.dur) ? x : a, 60);
    if (!b.n) dur = d >= 5 ? 180 : 60; return { day: d, dur: clamp(dur, 45, out ? DUR_OUT : 120), place: out || b.indoor < .4 ? "out" : "mw" }; });
}
function defaultCfg() {
  const sets = store2.get("planSets") || habitSets();  // on reprend les jours de l'ancienne version de l'onglet
  const days = Array.from({ length: 7 }, (_, d) => { const s = sets.find(x => x.day === d);
    return { bike: s ? (s.place === "out" ? "out" : "mw") : "none", dur: s ? s.dur : (d >= 5 ? 180 : 60), muscu: d !== 5 }; });
  return { v: 2, goal: { ...GOAL0 }, start: START0, days };
}
// ------------------------------------------------------------------ Disponibilités déduites des habitudes (24/11/2026 : plus de menu)
// Demande de Nathan : « enlever le menu disponibilités, tout calculer automatiquement ». Modèle choisi par backtest (24/11/2026, 25 semaines
// de vélo du 01/06 au 16/11/2026, muscu sur 75 semaines) : F1 jours vélo 0,77 contre 0,67 pour l'ancien « Vélo selon mes habitudes »,
// séances plus longues que prévu 29 % contre 46 %, 92 % des semaines identiques à la précédente (33 % avant), F1 muscu 0,74 contre 0,65.
// Par semaine, à partir des 16 semaines d'avant le lundi (donc stable toute la semaine, et identique sur tous les appareils) :
// - semaines atypiques ignorées (vacances, malade, blessure) : moins de 30 % de la médiane des minutes de vélo (des séances de muscu pour la muscu) ;
// - probabilité de rouler chaque jour de la semaine, semaines récentes favorisées (demi-vie 6 semaines) ; un jour entre à p ≥ 0,5 et reste tant
//   que p ≥ 0,3 (hystérésis : le plan ne saute pas d'une semaine à l'autre) ; chaque jour retenu a sa séance (2 jours au moins) ;
// - durée max par jour sur les 8 dernières semaines retenues : médiane en semaine, 75e centile le week-end (moins de 3 sorties ce jour-là :
//   tous les jours de semaine, ou les deux jours du week-end), arrondie au palier supérieur, 45 à 300 min ;
// - lieu : la météo décide, pas l'habitude (aucune règle ne dépassait 67 %) : MyWhoosh en semaine, au choix le week-end (dehors à partir de 2 h 30) ;
// - muscu le matin (avant 12 h) les jours où p ≥ 0,3 ;
// - sortie de groupe : jamais automatique (signal trop faible, F1 0,53) ; une sortie dure imprévue est gérée par R3.
// Moins de 4 semaines de vélo retenues : on garde le dernier réglage enregistré (ou celui par défaut).
const AUTO = { weeks: 16, hl: 6, low: .3, enter: .5, stay: .3, durWeeks: 8, minRides: 3, mus: .3, morning: 12, minWeeks: 4, depth: 26 };
const autoMemo = new Map();
const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
const quant = (a, q) => { const s = [...a].sort((x, y) => x - y); if (!s.length) return 0; const i = (s.length - 1) * q, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
// semaines d'avant le lundi `mon` (1 = la dernière) : jours roulés, minutes, matins de muscu
function autoWeeks(mon, acts) {
  const W = [];
  for (let i = 1; i <= AUTO.weeks; i++) { const m = addDays(mon, -7 * i), e = addDays(m, 7), w = { i, ride: Array(7).fill(false), mus: Array(7).fill(false), min: 0, nMus: 0, rides: [] };
    acts.forEach(a => { if (!a.dt || a.dt < m || a.dt >= e) return; const d = (a.dt.getDay() + 6) % 7;
      if (RIDE_TYPES.has(a.t) && isTraining(a)) { w.ride[d] = true; w.min += a.mt / 60; w.rides.push({ d, min: a.mt / 60 }); }
      else if (isMuscu(a) && a.dt.getHours() < AUTO.morning) { w.mus[d] = true; w.nMus++; } });
    W.push(w); }
  return W;
}
function autoProb(W, key, size) {
  const kept = W.filter(w => w[size] >= AUTO.low * med(W.map(x => x[size])) && w[size] > 0);
  const wt = w => Math.pow(.5, (w.i - 1) / AUTO.hl), tot = kept.reduce((s, w) => s + wt(w), 0);
  return { kept, p: Array.from({ length: 7 }, (_, d) => tot ? kept.reduce((s, w) => s + (w[key][d] ? wt(w) : 0), 0) / tot : 0) };
}
function autoAvail(mon, acts = S.all || [], depth = AUTO.depth) {
  const key = ymd(mon) + ":" + acts.length + ":" + depth; if (autoMemo.has(key)) return autoMemo.get(key);
  const W = autoWeeks(mon, acts), B = autoProb(W, "ride", "min");
  let out = null;
  if (B.kept.length >= AUTO.minWeeks) {
    const prev = depth > 0 ? autoAvail(addDays(mon, -7), acts, depth - 1) : null, was = new Set(prev ? prev.avail : []);
    const avail = [0, 1, 2, 3, 4, 5, 6].filter(d => B.p[d] >= AUTO.enter || (was.has(d) && B.p[d] >= AUTO.stay));
    const k = Math.round(B.p.reduce((s, x) => s + x, 0));   // séances attendues (affichage) ; tous les jours probables gardent leur séance :
    // plafonner aux k plus probables faisait tomber le F1 de 0,77 à 0,65-0,69 et changer les jours chaque semaine (backtest du 24/11/2026)
    let bike = avail.slice();
    if (bike.length < 2) bike = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => B.p[b] - B.p[a] || a - b).slice(0, 2);
    // durée max : 8 dernières semaines retenues
    const R8 = B.kept.slice(0, AUTO.durWeeks).flatMap(w => w.rides), we = d => d >= 5;
    const dur = d => { let L = R8.filter(r => r.d === d).map(r => r.min); if (L.length < AUTO.minRides) L = R8.filter(r => we(r.d) === we(d)).map(r => r.min);
      const x = L.length ? (we(d) ? quant(L, .75) : med(L)) : (we(d) ? 180 : 60); return clamp(DURS.find(v => v >= x - 1e-9) || DUR_OUT, 45, we(d) ? DUR_OUT : DUR_IN); };
    const M = autoProb(W, "mus", "nMus");
    const mus = M.kept.length >= AUTO.minWeeks ? M.p.map(p => p >= AUTO.mus) : null;
    out = { avail, bike: bike.sort((a, b) => a - b), k, p: B.p, pm: M.p, weeks: B.kept.length, mus,
      days: Array.from({ length: 7 }, (_, d) => { const on = bike.includes(d), du = dur(d);
        return { bike: on ? (we(d) ? "any" : "mw") : "none", dur: on && we(d) ? Math.max(60, du) : du, muscu: mus ? mus[d] : d !== 5 }; }) };
  }
  autoMemo.set(key, out); return out;
}
// réglages d'une semaine : objectif et départ enregistrés, jours déduits des habitudes
// une semaine à venir prend la semaine type de la semaine en cours : sa propre estimation compterait la semaine en cours, pas finie,
// comme une semaine où il n'a pas roulé les jours qui restent (aperçu de la semaine prochaine qui change chaque jour)
function cfgFor(mon) {
  const m = mondayOf(mon), cur = mondayOf(new Date()), c = getCfg(), A = autoAvail(+m > +cur ? cur : m);
  const O = objWeek(m), fit = D => O ? Objectifs.days(m, D, O) : D;   // plan 2027 : la sortie longue à pied (ou à vélo) prend le samedi
  return A ? { ...c, days: fit(A.days), auto: A } : O ? { ...c, days: fit(c.days) } : c;
}
function getCfg() {
  let c = store2.get("planCfg");
  if (!c || !Array.isArray(c.days) || c.days.length !== 7) c = defaultCfg();
  c.goal = { ...GOAL0, ...(c.goal || {}) }; c.start = c.start || START0;
  c.days.forEach(d => { if (d && d.dur < 45) d.dur = 45; });  // plus de séance de moins de 45 min (20/10/2026) : 60-75 min, ou repos
  return c;
}
const saveCfg = c => store2.set("planCfg", c);
// les réglages course ne comptent pas dans la signature : ils sont figés par semaine (rcFor) et jamais appliqués à une semaine déjà générée
const cfgSig = c => JSON.stringify([c.days.map(d => d.run === undefined && d.runDur === undefined ? d : { bike: d.bike, dur: d.dur, muscu: d.muscu }), c.goal.date, c.start]);

// Périodisation : blocs de 4 semaines (3 de charge + 1 allégée) jusqu'à la semaine de l'objectif
function phase(mon, c) {
  const O = objWeek(mon); if (O) return O.ph;                          // plan 2027 : trail puis brevet (objectifs.js)
  const start = mondayOf(parseYmd(c.start)), last = mondayOf(parseYmd(c.goal.date));
  const wi = Math.round((mon - start) / (7 * 864e5)), W = Math.round((last - start) / (7 * 864e5));
  if (+mon === +last) return { wi, block: Math.ceil(W / 4) + 1, wk: 1, deload: true, final: true, kind: 0, test: "test", focus: "Semaine de tests : on mesure le chemin parcouru" };
  if (mon > last || wi < 0) return { wi, block: 0, wk: 1, deload: false, final: false, kind: 3, test: null, out: true, focus: mon > last ? "Objectif passé : fixes-en un nouveau" : "Avant le début du plan : on construit la base" };
  const w = Math.max(0, wi), block = Math.floor(w / 4) + 1, wk = w % 4 + 1, nb = Math.max(1, Math.ceil(W / 4));
  const kind = clamp(nb - block, 0, 3);
  const deload = wk === 4, nextFinal = +addDays(mon, 7) === +last;
  // test FTP de 20 min toutes les 8 semaines (une semaine allégée sur deux)
  const test = deload && !nextFinal && block % 2 === 0 ? "test" : null;
  const FOC = ["VO2max et seuil long, on consolide", "VO2max et sweet spot", "Seuil long et VO2max", "Base : sweet spot et seuil long"];
  return { wi, block, wk, deload, final: false, kind, test, focus: deload ? (test ? "Semaine allégée + test FTP de 20 min pour mesurer les deux blocs" : nextFinal ? "Semaine allégée avant la semaine de tests" : "Semaine allégée : on récupère, pas de sortie de groupe") : FOC[kind] };
}

// semaine du plan 2027 (objectifs.js) : null avant son début, après le dernier objectif, ou sans le module
function objWeek(mon) { try { return window.Objectifs ? Objectifs.week(mon, S.all || [], Date.now()) : null; } catch (e) { console.error(e); return null; } }

// ------------------------------------------------------------------ Construction de la semaine
function combos(arr, k) { const out = []; const rec = (i, cur) => { if (cur.length === k) { out.push(cur.slice()); return; } for (let j = i; j < arr.length; j++) { cur.push(arr[j]); rec(j + 1, cur); cur.pop(); } }; if (k <= arr.length) rec(0, []); return out; }
function perms(arr) { if (arr.length <= 1) return [arr.slice()]; const out = []; arr.forEach((x, i) => perms(arr.filter((_, j) => j !== i)).forEach(p => out.push([x, ...p]))); return out; }
function muscuOptions(days, sess) {
  if (!sess.length) return [[]];
  const out = [], P = perms(sess);
  combos(days, sess.length).forEach(ds => P.forEach(p => out.push(ds.map((d, i) => ({ day: d, s: p[i] })))));
  return out;
}
function bikeScore(ko, K, longS, ph, prev) {
  let sc = 0; const kd = ko.keys.map(s => s.day).sort((a, b) => a - b);
  ko.keys.forEach(s => {
    if (s.place === "mw") sc += 10;                                  // puissance maîtrisée sur MyWhoosh
    if (longS && s.day === longS.day - 1) sc -= 4;
    if (longS && s.day === longS.day + 1) sc -= 20;                  // lendemain de la sortie longue
    if (s.day === 0 && prev && prev.legsSun) sc -= 50;               // jambes dimanche matin, séance clé lundi : non
    // gros week-end (groupe le samedi, sortie longue ou dure le dimanche) : la séance clé attend le mercredi, mardi = endurance
    const wl = prev ? (prev.hardSun ? 1 : 0) + (prev.grpSat ? 1 : 0) : 0;
    if (s.day === 0) sc -= 25 * wl; else if (s.day === 1) sc -= 18 * wl;
    if (ph.test || ph.final) sc += [-6, 0, 6, 8, 4, 2, -4][s.day];   // le test en milieu de semaine, reposé
  });
  for (let i = 0; i < kd.length; i++) for (let j = i + 1; j < kd.length; j++) { const g = kd[j] - kd[i]; sc += g === 1 ? -25 : g === 2 ? 4 : 6; }
  if (ko.keys.length < K) sc -= 30 * (K - ko.keys.length);
  return sc;
}
const MUS_AFTER_BIG = 14;
function muscuScore(mo, ko, longS, bikeDays, ph, prev) {
  const key = new Set(ko.keys.map(s => s.day)), long = longS ? longS.day : -9, testDay = (ph.test || ph.final) && ko.keys.length ? ko.keys[0].day : null;
  let sc = 0; const at = {};
  mo.forEach(x => at[x.day] = x.s);
  const L = mo.find(x => x.s === "legs");
  if (L) { const d = L.day;
    if (key.has(d)) sc -= 60;                    // jambes le matin, séance clé le soir
    if (key.has(d + 1)) sc -= 50;                // veille d'une séance clé
    if (d + 1 === long) sc -= 45;                // veille de la sortie longue
    if (d === long) sc -= 100;
    if (testDay != null && d + 2 === testDay) sc -= 15;
    if (key.has(d - 1)) sc += 10;               // on enchaîne la fatigue, puis récupération
    if (!bikeDays.has(d + 1)) sc += 3;
    if (d === 6) sc -= 2;                        // le lundi suivant sera contraint
    if (ph.runDay != null && (d === ph.runDay || d === ph.runDay - 1)) sc -= 80;   // longue à pied : ni jambes la veille, ni le matin même
  }
  // pas de muscu le matin qui suit une grosse journée (sortie longue, gros dimanche) : nuit déjà courte et hachée, et un matin de muscu
  // te lève ~1 h plus tôt (Récup, « Après une grosse journée », 10/11/2026)
  mo.forEach(x => { if (x.day === long + 1 || (x.day === 0 && prev && prev.hardSun)) sc -= MUS_AFTER_BIG; });
  for (let d = 0; d < 6; d++) { const a = at[d], b = at[d + 1]; if (a && b) { const p = [a, b].sort().join(); if (p === "push,upper" || p === "pull,upper") sc -= 8; } }  // mêmes muscles deux matins de suite
  if (prev && prev.musSun && at[0]) { const p = [prev.musSun, at[0]].sort().join(); if (p === "push,upper" || p === "pull,upper") sc -= 8; }
  const seq = mo.slice().sort((a, b) => a.day - b.day).map(x => MORDER.indexOf(x.s));
  let desc = 0; for (let i = 0; i < seq.length; i++) if (seq[(i + 1) % seq.length] < seq[i]) desc++;
  if (seq.length > 1 && desc <= 1) sc += 6;      // ordre du programme respecté : Push → Pull → Legs → Upper
  mo.forEach(x => { if (x.s !== "legs" && key.has(x.day)) sc -= 1; });
  for (let d = 0; d < 5; d++) if (at[d] && at[d + 1] && at[d + 2]) sc -= 2;
  return sc;
}
// fixed : jours déjà passés de la semaine en cours (on les garde quand tu changes tes disponibilités en cours de semaine)
function genWeek(mon, c, ctx, fixed) {
  const ph = phase(mon, c), form = ctx.form, ready = ctx.ready, upto = fixed ? fixed.upto : 0, isFixed = d => d < upto;
  const slots = [];
  for (let i = 0; i < 7; i++) {
    if (isFixed(i)) { const b = fixed.items[i] && fixed.items[i].bike; if (b && TYPES[b.t]) slots.push({ day: i, dur: b.dur, place: b.place, fixed: true, t: b.t }); continue; }
    const d = c.days[i]; if (!d.bike || d.bike === "none") continue;
    // sortie de groupe : séance dure fixée ce jour-là ; en semaine allégée ou de tests, simple sortie dehors
    if (d.bike === "grp" && !ph.deload && !ph.final) slots.push({ day: i, dur: d.dur, place: "out", grp: true, t: "grp" });
    else slots.push({ day: i, dur: d.dur, place: d.bike === "any" ? (d.dur >= 150 ? "out" : "mw") : d.bike === "grp" ? "out" : d.bike });
  }
  const fixedLong = slots.find(s => s.fixed && isLong(s.t)), hasGrp = slots.some(s => s.grp || (s.fixed && s.t === "grp"));
  const longS = fixedLong || slots.filter(s => !s.fixed && !s.grp && s.place === "out" && s.dur >= 150).sort((a, b) => b.dur - a.dur || b.day - a.day)[0] || null;
  const n = slots.length;
  // 2 séances clés par semaine : la sortie longue est déjà une grosse journée et la muscu pèse aussi.
  // 3 seulement avec 6 séances vélo ou plus, sans sortie longue et avec 2 matins de muscu au plus.
  const nMus = c.days.filter(d => d.muscu).length;
  let K = Math.min(n, 2);
  if (n >= 6 && !longS && nMus <= 2 && !(ready.last != null && ready.last < 60) && form.tsb > -10) K = 3;
  const tired = (ready.avg3 != null && ready.avg3 < 45) || form.tsb < -25;
  if (ph.K != null) K = Math.min(ph.K, tired ? Math.max(0, ph.K - 1) : ph.K, n);   // plan 2027 : au plus une séance dure à vélo
  else if (ph.deload || ph.final) K = Math.min(1, n); else if (tired) K = Math.max(Math.min(1, n), K - 1);
  const pool = ph.final ? ["test"] : ph.test ? [ph.test] : hasGrp ? GRP_POOL(ph.wi) : POOLS[ph.kind];
  const fixedKeys = slots.filter(s => (s.fixed || s.grp) && isKey(s.t)), Krem = Math.max(0, K - fixedKeys.length);
  const cands = slots.filter(s => !s.fixed && !s.grp && s !== longS && s.dur >= 45);
  // muscu : séances des jours passés gardées, les autres réparties sur les matins restants
  // séance choisie à la main pour un matin à venir (ctx.mfix, planOv[jour].m) : gardée telle quelle, le reste de la semaine se recalcule autour
  const fixedMus = []; for (let d = 0; d < upto; d++) { const m = fixed.items[d] && fixed.items[d].muscu; if (m && MUSCU[m]) fixedMus.push({ day: d, s: m }); }
  const mDays = [], mfix = ctx.mfix || {}; for (let d = upto; d < 7; d++) { if (MUSCU[mfix[d]]) fixedMus.push({ day: d, s: mfix[d] }); else if (mfix[d] !== "none" && c.days[d].muscu && !(longS && longS.day === d)) mDays.push(d); }   // un choix vaut aussi un matin non coché ; "none" = pas de muscu ce matin-là
  const total = Math.min(4, fixedMus.length + mDays.length);
  const sess = MORDER.slice(0, total).filter(s => !fixedMus.some(f => f.s === s)).slice(0, mDays.length);
  const kOpts = [];
  combos(cands, Math.min(Krem, cands.length)).forEach(ks => kOpts.push({ keys: fixedKeys.concat(ks) }));
  if (!kOpts.length) kOpts.push({ keys: fixedKeys.slice() });
  const mOpts = muscuOptions(mDays, sess).map(mo => fixedMus.concat(mo)), bikeDays = new Set(slots.map(s => s.day));
  let best = null;
  for (const ko of kOpts) { const bs = bikeScore(ko, K, longS, ph, ctx.prev);
    for (const mo of mOpts) { const sc = bs + muscuScore(mo, ko, longS, bikeDays, ph, ctx.prev); if (!best || sc > best.sc + 1e-9) best = { sc, ko, mo }; } }
  const items = Array.from({ length: 7 }, (_, d) => isFixed(d) ? { day: d, bike: fixed.items[d].bike ? { ...fixed.items[d].bike } : null, muscu: fixed.items[d].muscu || null, ...(fixed.items[d].run ? { run: { ...fixed.items[d].run } } : {}) } : { day: d, bike: null, muscu: null });
  slots.forEach(s => { if (!s.fixed) items[s.day].bike = { dur: s.dur, place: s.place, t: s.grp ? "grp" : null }; });
  const rest = pool.slice(); fixedKeys.forEach(f => { const k = rest.indexOf(f.t); if (k >= 0) rest.splice(k, 1); });
  best.ko.keys.filter(s => !s.fixed && !s.grp).sort((a, b) => a.day - b.day).forEach((s, i) => items[s.day].bike.t = (rest.length ? rest : pool)[i % (rest.length || pool.length)]);
  items.forEach(it => { if (!isFixed(it.day) && it.bike && it.bike.t === "test") it.bike.place = "mw"; });  // le test de 20 min se fait sur MyWhoosh
  if (longS && !longS.fixed) { const L = items[longS.day].bike; L.t = "long";
    if (ph.deload && !ph.cyc) L.dur = DURS.reduce((a, x) => Math.abs(x - L.dur * .7) < Math.abs(a - L.dur * .7) ? x : a, 150); }  // semaine allégée : sortie longue raccourcie
  best.mo.forEach(x => { if (!isFixed(x.day)) items[x.day].muscu = x.s; });
  if (ctx.mfix) Object.keys(ctx.mfix).forEach(d => { if (isFixed(+d)) return; if (items[d].muscu === ctx.mfix[d]) items[d].mown = 1; else if (ctx.mfix[d] === "none") items[d].mnone = 1; });
  fillEasy(items, ph, tired, best.ko.keys.length, upto);
  // 2e passe : la course, seulement si des jours de course sont réglés (sinon rien ne change, voir tests/plan.mjs)
  const rc = ctx.rc !== undefined ? ctx.rc : runCfg(c), run = rc ? placeRuns(items, rc, ph, ctx, mon, upto) : null;
  return run ? { items, K: best.ko.keys.length, tired, ph, run } : { items, K: best.ko.keys.length, tired, ph };
}
function fillEasy(items, ph, tired, nKeys, from = 0) {
  const hardAt = d => { const b = items[d] && items[d].bike; return !!(b && b.t && TYPES[b.t].hard); };
  items.forEach(it => { const b = it.bike; if (!b || b.t || it.day < from) return; const d = it.day;
    const afterHard = hardAt(d - 1), legs = it.muscu === "legs", legsBefore = items[d - 1] && items[d - 1].muscu === "legs";
    // lendemain d'une séance clé : endurance + tempo (3 × 8 min) ; récupération seulement les jours de jambes ou après le groupe / un test
    const afterGrp = afterHard && ["grp", "test", "testr"].includes(items[d - 1].bike.t);
    if ((afterGrp || legs) && b.dur <= 75) { b.t = "rec"; b.dur = Math.min(b.dur, 60); }
    else if (!ph.deload && !ph.final && !tired && nKeys < 3 && b.dur >= 60 && afterHard && !legs && !legsBefore && !hardAt(d + 1)) b.t = "tempo";
    else b.t = "end"; });
}
// la semaine d'avant compte pour le lundi : jambes ou grosse séance le dimanche
function prevCtx(mon) {
  const sun = addDays(mon, -1), k = ymd(sun), pw = store2.get("planWk:" + ymd(addDays(mon, -7)));
  const acts = (S.all || []).filter(a => a.d.slice(0, 10) === k), ftp = profile().ftp;
  const lblMap = store2.get("muscuLbl") || {};
  const mAct = acts.find(isMuscu), planned = pw && pw.items && pw.items[6] ? pw.items[6].muscu : null;
  const musSun = mAct ? (lblMap[mAct.id] || planned || null) : (mon > new Date() && planned ? planned : null);
  const pt = d => pw && pw.items && pw.items[d] && pw.items[d].bike && TYPES[pw.items[d].bike.t] ? pw.items[d].bike.t : null, fut = mon > new Date();
  const sat = ymd(addDays(mon, -2)), satActs = (S.all || []).filter(a => a.d.slice(0, 10) === sat && RIDE_TYPES.has(a.t));
  return { legsSun: musSun === "legs", musSun,
    hardSun: acts.some(a => hardRide(a, ftp) || (RIDE_TYPES.has(a.t) && a.mt >= 150 * 60)) || !!(fut && pt(6) && (TYPES[pt(6)].hard || isLong(pt(6)))),
    grpSat: satActs.some(a => hardRide(a, ftp) || (a.te >= 3.5 && a.mt >= 3600)) || (fut && pt(5) === "grp") };
}

// ------------------------------------------------------------------ Course : réglages, volumes et placement (étape 5a)
// Le vélo et la muscu sont choisis comme avant ; la course vient ensuite dans les jours restants (2e passe, placeRuns).
// Sans aucun jour de course réglé, rien de tout cela ne s'exécute : la semaine est identique à celle d'avant (tests/plan.mjs).
const RUN_EASY = 1.28;       // allure de footing = RUN_EASY × allure au seuil (78 % de la vitesse seuil : bas de la zone 2 de bilan.js)
const RUN_PACE0 = 300;       // allure seuil de repli (s/km) si le profil n'en donne pas
// vitesse visée en fraction de la vitesse au seuil, cohérente avec RUN_ZONES (bilan.js) : < .78 récup, .78-.88 endurance, .88-.95 tempo, .95-1.02 seuil, > 1.02 VO2max
const RUN_V = { foot: 1 / RUN_EASY, warm: .74, trot: .7, long: .76, strides: 1.05, tempo: .92, thr: .99, vo2: 1.06 };
const RUN_IF = { rfoot: .65, rstrides: .68, rlong: .7, rtempo: .88, rthr: .97, rvo2: 1.08, rhill: .82, rtest: .85 };   // intensité par type : charge = h × IF² × 100
const RUN_MIN = 20, RUN_GROW = 1.1, RUN_DELOAD = .7, RUN_LONG = 1.25;   // durée mini d'une course (min) ; +10 % sur la semaine d'avant ; semaine allégée ; sortie longue = 1,25 footing
const RUN_COOL = 30;         // jour coché mais dur (clé, longue, jambes) : footing court et très facile, en plus de la séance du jour
const RUN_HARDMIN = { rthr: 40, rvo2: 35, rhill: 35, rtest: 120 };                           // durée minimale d'une séance dure (échauffement + efforts + retour au calme)
const RUN_ALT_ONLY = new Set(["rlong", "rtempo", "rthr", "rvo2", "rhill", "rtest"]);    // jamais sur un jour « en plus » (footing seulement)
const RUN_MODES = ["auto", "reprise", "entretien", "progression"], RUN_SLOTS = ["none", "alt", "add"], RUN_DURS = [20, 30, 40, 45, 50, 60, 75, 90, 105, 120];
const RPE_RUN = { trot: "2/10, très facile", easy: "3-4/10, tu peux parler", long: "3-4/10, très régulier", tempo: "6/10, soutenu", thr: "7-8/10, dur mais tenable", vo2: "9/10, très dur", strides: "7/10, vite mais relâché" };
const RZ = [[.78, "#8e8e93"], [.88, "#2e8bff"], [.95, "#3fbf5f"], [1.02, "#ffc21a"], [99, "#ff6a2a"]];   // couleurs des zones d'allure (comme RUN_ZONES de bilan.js)
const RUN_OWN_DURS = [20, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300];
// course réglée à la main (planOv), validée : toute durée par pas de 5 min de 20 à 150 (les durées générées, 35 ou 55 min, ne sont pas dans la liste du menu)
const RUN_OWN = r => !!(r && TYPES[r.t] && TYPES[r.t].sport === "run" && Number.isInteger(r.dur) && r.dur >= 20 && r.dur <= 600 && r.dur % 5 === 0);
const runMinTotal = n => RUN_MIN * (n >= 2 ? 2 : 1);
const runTss = (t, dur) => Math.round(dur / 60 * RUN_IF[t] ** 2 * 100);
const fmtPace = s => { const r = Math.round(s); return `${Math.floor(r / 60)}:${pad(r % 60)}`; };

// réglages course d'une config (planCfg) : champ absent = aucune course ; null si aucun jour n'est coché
function runCfg(c) {
  const days = c.days.map(d => ({ r: RUN_SLOTS.includes(d.run) ? d.run : "none", dur: d.runDur >= RUN_MIN && d.runDur <= 120 ? Math.round(d.runDur) : 60 }));
  if (!days.some(d => d.r !== "none")) return null;
  const n = Math.round(+c.runN); return { days, n: n >= 1 && n <= 4 ? n : 2, mode: RUN_MODES.includes(c.runMode) ? c.runMode : "auto" };
}
// Réglages course appliqués à une semaine : historique `planRc` [{ from: lundi, rc }]. Un changement ne vaut qu'à partir du lundi suivant.
function rcFor(mon) { const h = store2.get("planRc"); let rc = null; if (Array.isArray(h)) h.forEach(e => { if (e && e.from <= ymd(mon)) rc = e.rc || null; }); return rc; }
function setRc(c) {
  const h = store2.get("planRc"), from = ymd(addDays(mondayOf(new Date()), 7)), hist = Array.isArray(h) ? h.filter(e => e && e.from < from) : [], rc = runCfg(c);
  if (JSON.stringify(rc) !== JSON.stringify(hist.length ? hist[hist.length - 1].rc : null)) hist.push({ from, rc });
  store2.set("planRc", hist);
}
// ce que la jauge de reprise (course.js) et la semaine d'avant donnent pour le volume
function runCtx(mon) {
  const acts = S.all || [], pm = addDays(mon, -7), isRunA = a => Charge.RUN_TYPES.has(a.t);
  const prevMin = acts.filter(isRunA).reduce((s, a) => { const k = dayIndex(a.dt, pm); return k >= 0 && k <= 6 ? s + (a.mt || 0) / 60 : s; }, 0);
  let G = null; try { G = window.Course && Course._ && Course._.gauge ? Course._.gauge(acts, Date.now()) : null; } catch (e) {}
  const lim = G && window.Course._.GAUGE ? Course._.GAUGE.resumeKm : 15;
  return { pace: Charge.params().runPace || RUN_PACE0, prevMin, resume: !!(G && G.resume), chronic: G ? G.chronic : null, advice: G ? G.advice : null, ratio: G ? G.ratio : null, zone: G ? G.zone : null, ladder: ladderFor(acts, mon) };
}
// Palier du programme de reprise (reprise.js) pour la semaine du lundi `mon` : null avant son début, une fois fini ou sans reprise.js.
// Même lecture que la carte « Ta reprise course » : palier rejoué depuis les courses Garmin, plus longue sortie plafonnée (longCap).
function ladderFor(acts, mon) {
  const X = window.Reprise && window.Reprise._; if (!X) return null;
  try {
    if (ymd(mon) < X.START) return null;
    // semaine à venir (aperçu) : la semaine en cours n'est pas finie, on la compte comme réussie (le palier suivant), sinon l'aperçu
    // la jugerait ratée et la séance clé de lundi n'apparaîtrait (ni sur la montre) qu'une fois la semaine passée. Lundi, tout est relu.
    const cur = mondayOf(new Date()), base = +mon > +cur ? cur : mon, P = X.progress(acts, base), last = X.LADDER.length - 1;
    if (P.hist.some(h => h.k === last && h.res === "up")) return null;   // dernier palier réussi : programme fini, retour au mode normal
    let k = P.k;
    for (let w = new Date(Math.max(+base, +parseYmd(X.START))); w < mon; w = addDays(w, 7)) k = Math.min(k + 1, last);
    P.k = k;
    const cap = X.longCap(acts, Math.min(Date.now(), mon.getTime()));
    return { k: P.k, of: X.LADDER.length, light: X.LIGHT.has(P.k), split: P.k < X.SPLIT_FROM, durs: X.LADDER[P.k].map(m => Math.min(m, cap)).sort((a, b) => b - a),
      ...(X.KEYS && X.KEYS[P.k] && TYPES[X.KEYS[P.k]] ? { key: X.KEYS[P.k], keyDur: X.KEY_DUR || 40 } : {}) };
  } catch (e) { return null; }
}
// séances de la semaine selon le mode : reprise = footings (plus la séance clé du palier pendant le programme de reprise, passée en `hard`),
// entretien = footings + 1 sortie longue, progression = + au plus 1 séance dure
function runKinds(mode, n, hard) {
  const K = Array(n).fill("rfoot");
  if (mode !== "reprise" && n >= 2) K[0] = "rlong";
  if ((mode === "progression" || mode === "reprise") && hard && n >= 2) K[n - 1] = hard;
  return K;
}
function placeRuns(items, rc, ph, ctx, mon, upto) {
  const R = ctx.run || {};
  // programme de reprise en cours (reprise.js) : en « auto » ou « reprise », c'est lui qui fixe le nombre et la durée des sorties
  const L = (rc.mode === "auto" || rc.mode === "reprise") && R.ladder ? R.ladder : null;
  const pace = R.pace || RUN_PACE0, mode = L ? "reprise" : rc.mode === "auto" ? (R.resume ? "reprise" : "entretien") : rc.mode;
  const info = { mode, auto: rc.mode === "auto", notes: [] };
  const nTgt = L ? L.durs.length : rc.n;
  let T;
  if (L) { T = L.durs.reduce((a, x) => a + x, 0);
    info.ladder = { k: L.k, of: L.of };
    info.notes.push(`Palier ${L.k + 1} sur ${L.of} de ta reprise${L.light ? " (semaine allégée)" : ""} : ${L.durs.length} ${L.key ? "sorties" : "footings"} de ${L.durs.slice().reverse().join(", ")} min${L.key ? `, dont une séance clé (${TYPES[L.key].l.toLowerCase()})` : ""}${L.split ? ", jamais deux jours de suite" : ""}.`); }
  else {
    // volume cible : +10 % sur la semaine d'avant, plafonné par le haut de la fourchette de la jauge, jamais sous le minimum
    const cap = R.advice ? R.advice[1] * RUN_EASY * pace / 60 : Infinity;
    T = Math.max(runMinTotal(rc.n), Math.min(RUN_GROW * (R.prevMin || 0), cap));
    if (ph.deload) { T *= RUN_DELOAD; info.notes.push("Semaine allégée : volume de course × 0,7, pas de séance dure."); }
  }
  info.T = Math.round(T);
  const hardAt = d => d >= 0 && d <= 6 && !!(items[d].muscu === "legs" || (items[d].bike && (TYPES[items[d].bike.t].hard || isLong(items[d].bike.t))) || (items[d].run && TYPES[items[d].run.t].hard));
  const have = items.filter(it => it.run), haveHard = have.some(it => TYPES[it.run.t].hard), E = [];
  for (let d = upto; d < 7; d++) { const x = rc.days[d], it = items[d], b = it.bike;
    if (x.r === "none" || it.run) continue;
    // tu as demandé une course ce jour-là : on la garde, mais courte et très facile (jamais le jour d'un test FTP : il fausserait la mesure)
    if (it.muscu === "legs" || (b && (TYPES[b.t].hard || isLong(b.t)))) { if (!(b && b.t.startsWith("test"))) E.push({ d, alt: false, max: Math.min(x.dur, RUN_COOL), rep: null, cool: true }); continue; }
    E.push({ d, alt: x.r === "alt", max: x.dur, rep: x.r === "alt" && b ? b : null }); }
  const nVol = L ? nTgt : Math.max(1, Math.floor(T / RUN_MIN)), want = Math.max(0, nTgt - have.length), nWant = Math.min(want, nVol, E.length);
  const hardType = L ? L.key || null : Math.round(mon.getTime() / (7 * 864e5)) % 2 ? "rvo2" : "rthr", wantHard = L ? !!L.key && !haveHard : mode === "progression" && !ph.deload && !haveHard;
  // meilleure affectation des séances aux jours possibles (recherche exhaustive : 4 courses au plus sur 7 jours)
  const fit = kinds => { let best = null;
    combos(E, kinds.length).forEach(ds => perms(kinds).forEach(p => { let sc = 0, ok = true;
      ds.forEach((e, i) => { const t = p[i], hard = TYPES[t].hard;
        if (e.cool && t !== "rfoot") ok = false;                                     // jour dur : footing seulement
        if (e.cool) sc -= 20;                                                        // les jours libres d'abord, toujours
        if ((RUN_ALT_ONLY.has(t) && !e.alt) || (hard && (e.max < RUN_HARDMIN[t] || hardAt(e.d - 1) || hardAt(e.d + 1)))) ok = false;   // dure : jamais collée à un jour dur
        if (t === "rlong") sc += (e.d >= 5 ? 6 : 0) + e.max / 30;                    // sortie longue : le week-end, sur le jour le plus long
        if (e.rep) sc -= 3; else if (!e.alt && items[e.d].bike) sc -= 1;             // on évite de remplacer du vélo, ou de faire deux séances dans la journée
        if (hardAt(e.d + 1)) sc -= 2;                                                // la veille d'un jour dur
        if (i && e.d - ds[i - 1].d === 1) { sc -= 4; if (L && L.split) ok = false; } });   // début de reprise : jamais deux jours de suite                               // deux jours de suite
      if (ok && (!best || sc > best.sc + 1e-9)) best = { sc, p, ds }; }));
    return best; };
  let got = null, full = null;
  for (let n = nWant; n >= 1 && !got; n--) {
    full = runKinds(mode, n, wantHard ? hardType : null);
    const noHard = full.map(t => t === hardType ? "rfoot" : t), noLong = full.map(t => t === "rlong" ? "rfoot" : t), none = noHard.map(t => t === "rlong" ? "rfoot" : t);
    const plain = full.map(() => "rfoot");   // en dernier recours, que des footings (un jour dur coché ne prend ni lignes droites ni sortie longue)
    for (const kinds of [full, noHard, noLong, none, plain]) { const a = fit(kinds); if (a) { got = { a, kinds }; break; } }
  }
  const S0 = got ? got.a.ds.map((e, i) => ({ d: e.d, t: got.a.p[i], e, dur: 0 })) : [];
  const floor = x => Math.max(RUN_MIN, RUN_HARDMIN[x.t] || 0), wt = x => x.t === "rlong" ? RUN_LONG : 1, tot = () => S0.reduce((a, x) => a + x.dur, 0);
  if (S0.length) {
    if (L) {   // durées du palier : les plus longues sur les jours qui en permettent le plus (une sortie qui manque = une des plus courtes)
      const D = L.durs.slice(0, Math.max(0, L.durs.length - have.length)), kx = L.key ? S0.find(x => x.t === L.key) : null;
      // séance clé : la sortie du palier la plus proche de 40 min (la plus courte à égalité) ; la plus longue reste un footing
      if (kx && D.length) { const gap = d => Math.abs(d - L.keyDur); let bi = 0;
        D.forEach((d, i) => { if (gap(d) < gap(D[bi]) || (gap(d) === gap(D[bi]) && d < D[bi])) bi = i; }); kx.dur = Math.min(D[bi], kx.e.max); D.splice(bi, 1); }
      S0.filter(x => x !== kx).sort((a, b) => b.e.max - a.e.max || a.d - b.d).forEach((x, i) => { x.dur = Math.min(D[i] || RUN_MIN, x.e.max); });
    } else {
      const f = T / S0.reduce((a, x) => a + wt(x), 0);
      S0.forEach(x => { x.dur = Math.min(Math.max(W5(wt(x) * f), floor(x)), x.e.max); });
    }
    // le total dépasse la cible : on rogne d'abord la sortie longue, puis la plus longue
    for (let g = 0; g < 200 && tot() > T + 1e-9; g++) { const c = S0.filter(x => x.dur > floor(x)).sort((a, b) => (b.t === "rlong") - (a.t === "rlong") || b.dur - a.dur)[0]; if (!c) break; c.dur = Math.max(floor(c), c.dur - 5); }
    // vélo + course dans la fourchette de charge du Plan (7 jours de la fourchette quotidienne) : sinon on réduit d'abord la course
    const hi = ctx.form ? 7 * todayLoad(ctx.form, null).hi : Infinity;
    if (hi < Infinity) { const bikeT = items.reduce((s, it) => it.bike && !S0.some(x => x.d === it.day && x.e.rep) ? s + build(it.bike.t, it.bike.dur, ph).tss : s, 0), runT = () => S0.reduce((s, x) => s + runTss(x.t, x.dur), 0);
      const t0 = runT();
      while (bikeT + runT() > hi) { const c = S0.filter(x => x.dur > floor(x)).sort((a, b) => (b.t === "rlong") - (a.t === "rlong") || b.dur - a.dur)[0]; if (!c) break; c.dur = Math.max(floor(c), c.dur - 5); }
      if (runT() < t0) info.notes.push("Volume de course réduit : vélo + course dépassaient la charge conseillée de la semaine.");
      if (bikeT + runT() > hi) info.notes.push("Même avec des courses au minimum, vélo + course dépassent la charge conseillée de la semaine : le vélo y est déjà presque seul."); }
  }
  // pourquoi il manque quelque chose (cas normal : les règles de placement priment)
  if (L && wantHard && !(got && got.kinds.includes(hardType)) && nWant >= 2) info.notes.push(`Pas de séance clé cette semaine (${TYPES[hardType].l.toLowerCase()}) : il lui faut un jour de course « à la place du vélo », sans séance clé ni sortie longue vélo, ni jambes, la veille ou le lendemain.`);
  else if (wantHard && !(got && got.kinds.includes(hardType)) && nWant >= 2) info.notes.push("Pas de séance dure de course cette semaine : aucun jour possible n'a un jour de repos de chaque côté (séance clé ou sortie longue du vélo, jambes) ou une durée assez longue.");
  if (full && full.includes("rlong") && got && !got.kinds.includes("rlong")) info.notes.push("Pas de sortie longue en course : elle ne va que sur un jour « à la place du vélo » libre.");
  if (!E.length && want) info.notes.push("Aucune course cette semaine : aucun jour de course n'est possible (jamais le jour d'un test FTP).");
  else if (S0.length < want && E.length) info.notes.push(`${S0.length} course${S0.length > 1 ? "s" : ""} au lieu de ${nTgt} : ${E.length < Math.min(want, nVol) ? `seulement ${E.length} jour${E.length > 1 ? "s" : ""} de course coché${E.length > 1 ? "s" : ""} possible${E.length > 1 ? "s" : ""}${L ? " : coche d'autres jours dans Mes disponibilités" : ""}` : nVol < want ? `volume trop bas pour des séances de ${RUN_MIN} min minimum` : L && L.split ? "pas deux jours de suite en début de reprise" : "les règles de placement le demandent"}.`);
  S0.forEach(x => { if (x.e.rep) items[x.d].bike = null; items[x.d].run = { t: x.t, dur: x.dur, slot: x.e.alt ? "alt" : "add", ...(x.e.rep ? { rep: { t: x.e.rep.t, dur: x.e.rep.dur } } : {}), ...(x.e.cool ? { cool: 1 } : {}) };
    if (x.e.cool) { const it = items[x.d], why = it.muscu === "legs" ? "la muscu jambes" : isLong(it.bike.t) ? "la sortie longue vélo" : "la séance clé vélo";
      info.notes.push(`${DAYN[x.d]} : footing de ${x.dur} min très facile, en plus de ${why} (allure où tu parles sans effort).`); } });
  info.n = items.filter(it => it.run).length; info.min = items.reduce((s, it) => s + (it.run ? it.run.dur : 0), 0);
  return info;
}
// Contenu d'une séance course : lignes { d (s), label, sub, v (part de la vitesse seuil), pace (s/km ou null), plo?, phi? (fourchette), rpe, km, n?, on? }.
// Footing et sortie longue ici (allure = RUN_EASY × allure seuil de la charge) ; séances clés (lignes droites, tempo, seuil, VO2max, côtes) :
// seances.js, allures de Daniels d'après ta forme du moment, paliers, volume borné par tes km de la semaine, et `spec` pour la montre.
// o : { P (allures Seances.paces), k (palier), wkKm (km par semaine), hr (seuil cardio course) }
function buildRun(type, durMin, thr, o = {}) {
  thr = thr || RUN_PACE0;
  if (type === "rtest" && window.Seances) durMin = Seances.TEST.min;     // durée fixe : 3 efforts et 2 × 30 min de récup
  if (window.Seances && Seances.KEY.has(type)) {
    const P = o.P || Seances.paces(Seances.source({ fallback: thr })), w = Seances.build(type, durMin, { ...o, P });
    if (w) return { ...w, tss: runTss(type, durMin), thr: P.T, key: true };
  }
  const T = durMin * 60, S = [], M = m => m * 60, km = (d, v) => d * v / thr, E = o.P && o.P.E;
  // footing et sortie longue : zone facile de Daniels (63-72 % de la VDOT) quand les allures des séances clés sont là, sinon RUN_EASY × seuil
  const one = (d, label, v, rpe) => { if (E && (v === RUN_V.foot || v === RUN_V.long)) { const p = (E[0] + E[1]) / 2; S.push({ d, label, v: thr / p, pace: p, plo: E[0], phi: E[1], rpe, km: d / p }); }
    else S.push({ d, label, v, pace: thr / v, rpe, km: km(d, v) }); };
  const warm = m => one(M(m), "Échauffement", RUN_V.warm, RPE_RUN.easy), cool = m => one(M(m), "Retour au calme", RUN_V.warm, RPE_RUN.easy);
  const wu = durMin >= 35 ? 5 : 3, body = (m, label, v, rpe) => { const d = T - 2 * M(m); if (d > 0) one(d, label, v, rpe); };
  let title = TYPES[type].l, goal = "";
  if (type === "rlong") { warm(10); one(T - M(15), "Sortie longue", RUN_V.long, RPE_RUN.long); cool(5); title = `Sortie longue ${fmtMin(durMin)}`; goal = "La plus longue sortie de la semaine, à allure très facile : endurance, tendons, habitude de durer. Emporte à boire au-delà de 90 min."; }
  else { warm(wu); body(wu, "Footing", RUN_V.foot, RPE_RUN.easy); cool(wu); title = `Footing ${fmtMin(durMin)}`; goal = "Footing facile : une allure où tu peux parler. Il construit l'endurance sans fatiguer ; mieux vaut trop lent que trop vite."; }
  return { title, goal, steps: S, tss: runTss(type, durMin), km: S.reduce((a, s) => a + s.km, 0), thr };
}

// ------------------------------------------------------------------ Semaine réelle : ce qui a été fait, et les réajustements
function weekFacts(mon) {
  const f = Array.from({ length: 7 }, () => ({ rides: [], muscu: [], runs: [] }));
  (S.all || []).forEach(a => { const k = dayIndex(a.dt, mon); if (k < 0 || k > 6) return;
    if (RIDE_TYPES.has(a.t) && isTraining(a)) f[k].rides.push(a); else if (isMuscu(a)) f[k].muscu.push(a); else if (Charge.RUN_TYPES.has(a.t) && isTraining(a)) f[k].runs.push(a); });
  return f;
}
function baseWeek(mon, c, ctx) {
  const key = "planWk:" + ymd(mon), cur = mondayOf(new Date());
  let base = store2.get(key);
  // muscu choisie à la main (planOv[jour].m) : la semaine est recalculée quand ce choix change ; sans choix, msig = "" (rien ne change)
  const ov = store2.get("planOv:" + ymd(mon)) || {}, mfix = {};
  for (let d = 0; d < 7; d++) if (ov[d] && (MUSCU[ov[d].m] || ov[d].m === "none")) mfix[d] = ov[d].m;
  const msig = Object.keys(mfix).length ? JSON.stringify(mfix) : "";
  if (msig) ctx = { ...ctx, mfix };
  if (!base || base.v !== 2 || base.sig !== cfgSig(c) || (base.msig || "") !== msig || !Array.isArray(base.items)) {
    const td = (new Date().getDay() + 6) % 7;  // disponibilités changées en cours de semaine : les jours passés restent tels quels
    const fixed = +mon === +cur && base && base.v === 2 && Array.isArray(base.items) && td > 0 ? { upto: td, items: base.items } : null;
    const g = genWeek(mon, c, ctx, fixed);
    base = { v: 2, sig: cfgSig(c), ...(msig ? { msig } : {}), K: g.K, tired: g.tired, items: g.items, at: new Date().toISOString(), ...(g.run ? { run: g.run } : {}) };
    if (+mon <= +cur && (S.all || []).length) store2.set(key, base);  // la semaine en cours est figée (une fois les activités chargées : sinon forme et volume de course seraient calculés à vide) ; la suivante reste un aperçu
  }
  return base;
}
const BIG_DAY = { rideH: 4, load: 250 };   // grosse journée (R4) : 4 h de vélo ou 250 de charge (≈ 97e centile de ses journées actives, 24/11/2026)
// créneau pour une séance clé déplacée : pas collée à un jour dur, pas le jour ni le lendemain des jambes
function keySlot(items, from, F, ftp, opt = {}) {
  // withLong : une sortie longue compte comme jour dur la veille de la séance (pas le lendemain : vendredi clé + samedi long, c'est classique)
  const runHard = d => d >= 0 && d <= 6 && !!(items[d].run && items[d].run.st !== "missed" && TYPES[items[d].run.t].hard);   // course dure prévue (sans course, toujours faux)
  const hardDay = (d, withLong) => { if (d < 0 || d > 6 || d === opt.ignore) return false; const it = items[d];
    if (F[d].rides.some(a => hardRide(a, ftp) || (withLong && a.mt >= 150 * 60))) return true;
    return runHard(d) || !!(it.bike && it.bike.st !== "missed" && TYPES[it.bike.t] && (isKey(it.bike.t) || (withLong && isLong(it.bike.t)))); };
  const legs = d => d >= 0 && d <= 6 && items[d].muscu && items[d].muscu.s === "legs" && items[d].muscu.st !== "missed";
  let best = null;
  for (let d = from; d < 7; d++) { const b = items[d].bike;
    if (!b || b.st !== "plan" || b.added || TYPES[b.t].hard || isLong(b.t) || b.dur < 45 || d === opt.ignore) continue;
    if (items[d].run && items[d].run.st !== "missed") continue;   // pas de séance clé le jour d'une course prévue
    if (hardDay(d - 1, true) || hardDay(d + 1, false) || legs(d) || legs(d - 1)) continue;
    const sc = (b.place === "mw" ? 10 : 0) - d;
    if (!best || sc > best.sc) best = { d, sc }; }
  return best ? best.d : null;
}
// matin libre pour une séance de muscu reportée
function muscuSlot(items, from, s, c) {
  const key = d => d >= 0 && d <= 6 && items[d].bike && items[d].bike.st === "plan" && isKey(items[d].bike.t);
  const longAt = d => d >= 0 && d <= 6 && items[d].bike && isLong(items[d].bike.t) && items[d].bike.st !== "missed";
  const has = d => d >= 0 && d <= 6 && items[d].muscu && items[d].muscu.st !== "missed" ? items[d].muscu.s : null;
  let best = null;
  for (let d = from; d < 7; d++) {
    if (!c.days[d].muscu || items[d].mnone || has(d) || longAt(d)) continue;
    if (s === "legs" && (key(d) || key(d + 1) || longAt(d + 1))) continue;
    let sc = -d;
    [has(d - 1), has(d + 1)].forEach(o => { if (o) { const p = [o, s].sort().join(); if (p === "push,upper" || p === "pull,upper") sc -= 5; } });
    if (!best || sc > best.sc) best = { d, sc }; }
  return best ? best.d : null;
}
// ------------------------------------------------------------------ Course : ajustements quotidiens (étape 5b), chacun annulable comme ceux du vélo
const RUN_READY_LOW = 45, RUN_READY_REST = 35;   // mêmes seuils que R2 / R2 bis du vélo
const RUN_HARD_V = .85, RUN_HARD_MIN = 20, RUN_HARD_TSS = 60;   // course dure : plus de 85 % de la vitesse seuil sur plus de 20 min, ou rTSS > 60
const RUN_RISK_ZONE = 3, RUN_RISK_DUR = 20;      // jauge de reprise en « risque élevé » (zone 3 de course.js, ratio > 1,5) : footings de 20 min
// Course dure faite (relevé Garmin : vitesse moyenne de la séance, pas le détail des efforts)
function hardRun(a, pace) {
  if (!Charge.RUN_TYPES.has(a.t) || !(a.mt > 0)) return false;
  const m = a.m > 0 ? a.m : (a.km || 0) * 1000;
  return (a.mt >= RUN_HARD_MIN * 60 && m / a.mt > RUN_HARD_V * 1000 / (pace || RUN_PACE0)) || Charge.tssOf(a) > RUN_HARD_TSS;
}
// Jour pour une course ratée de type t (dur min) : les règles de placement de la 5a, le jour possible le plus proche
function runSlot(items, from, r, rc, F, ftp) {
  const notMissed = x => x && x.st !== "missed";
  const legs = d => !!(items[d].muscu && items[d].muscu.s === "legs" && notMissed(items[d].muscu));
  const hardAt = d => { if (d < 0 || d > 6) return false; const it = items[d], b = it.bike;
    return legs(d) || !!(notMissed(b) && (TYPES[b.t].hard || isLong(b.t))) || !!(notMissed(it.run) && TYPES[it.run.t].hard) || F[d].rides.some(a => hardRide(a, ftp)); };
  for (let d = from; d < 7; d++) { const x = rc.days[d], it = items[d], b = it.bike;
    if (x.r === "none" || it.run || (b && b.t.startsWith("test"))) continue;
    if (legs(d) || (notMissed(b) && (TYPES[b.t].hard || isLong(b.t)))) {   // jour dur : footing court et très facile, en plus
      if (r.t === "rfoot" || r.t === "rstrides") return { d, t: "rfoot", dur: Math.min(r.dur, x.dur, RUN_COOL), slot: "add", cool: true };
      continue; }
    const alt = x.r === "alt", hard = TYPES[r.t].hard, dur = Math.min(r.dur, x.dur);
    if (alt && b && b.st !== "plan") continue;                                  // le vélo du jour est déjà fait
    if (RUN_ALT_ONLY.has(r.t) && !alt) continue;
    if (hard && (dur < RUN_HARDMIN[r.t] || hardAt(d - 1) || hardAt(d + 1))) continue;
    return { d, t: r.t, dur, slot: alt ? "alt" : "add", rep: alt && b ? b : null };
  }
  return null;
}
function runAdjust(out, o) {
  const { items } = out, { td, now, F, ftp, ready, rc, run, step, info } = o, cur = td < 7, pace = run.pace || Charge.params().runPace || RUN_PACE0;
  const runAt = d => items[d].run, planned = items.filter(it => it.run).length;
  // course dure non prévue faite la veille → la séance clé vélo du jour est déplacée (comme R3)
  items.forEach(x => { if (x.day < td || x.day === 0 || x.day - 1 > td || !x.bike || x.bike.st !== "plan" || !isKey(x.bike.t)) return;
    const pr = runAt(x.day - 1), a = F[x.day - 1].runs.find(a => hardRun(a, pace));
    if (!a || (pr && TYPES[pr.t].hard)) return;
    const t = x.bike.t, tgt = keySlot(items, x.day + 1, F, ftp, { ignore: x.day });
    step(`radj-${x.day}`, `Course intense imprévue ${dl(x.day - 1)} : ${TYPES[t].l} ${tgt != null ? `décalée à ${dl(tgt)}` : "remplacée par de l'endurance"} pour ne pas enchaîner deux jours durs.`,
      () => { if (tgt != null) { const b = items[tgt].bike; b.t = t; b.moved = x.day; } x.bike.t = "end"; x.bike.changed = true; });
  });
  // course ratée → replacée au prochain jour possible de la semaine, sinon abandonnée
  // il manque (prévues − faites − encore à faire) courses : une course faite un autre jour en compense une ; les plus récentes d'abord
  const doneN = F.filter((f, d) => d <= td && f.runs.length).length;
  let lack = planned - doneN - items.filter(x => x.day >= td && x.run && x.run.st === "plan").length;
  items.slice().reverse().forEach(it => { const r = it.run; if (!r || r.st !== "missed" || lack <= 0) return; lack--;
    const nm = TYPES[r.t].l, tgt = rc ? runSlot(items, td + (now.getHours() >= 20 ? 1 : 0), r, rc, F, ftp) : null;
    if (!tgt) { info(`« ${nm} » de ${dl(it.day)} non faite : aucun jour de course possible d'ici dimanche, on la laisse passer.`); return; }
    step(`rmove-${it.day}`, `« ${nm} » de ${dl(it.day)} non faite : déplacée à ${dl(tgt.d)}${tgt.cool ? ` (footing de ${tgt.dur} min très facile, en plus de la séance du jour)` : ""}.`, () => {
      const T = items[tgt.d]; if (tgt.rep) T.bike = null;
      T.run = { t: tgt.t, dur: tgt.dur, slot: tgt.slot, st: "plan", moved: it.day, ...(tgt.rep ? { rep: { t: tgt.rep.t, dur: tgt.rep.dur } } : {}), ...(tgt.cool ? { cool: 1 } : {}) };
      r.movedTo = tgt.d; });
  });
  // récupération basse ce matin : course dure → footing ; très basse : course → repos
  const T = cur ? items[td] : null, rd = ready && ready.today;
  if (T && T.run && T.run.st === "plan" && rd != null && rd < RUN_READY_LOW) {
    const r = T.run, nm = TYPES[r.t].l;
    if (rd < RUN_READY_REST) step(`rrest-${ymd(now)}`, `Récupération à ${rd}/100 ce matin : pas de course aujourd'hui (« ${nm} » de ${fmtMin(r.dur)} remplacée par du repos).`, () => { T.run = null; });
    else if (TYPES[r.t].hard) step(`rready-${ymd(now)}`, `Récupération à ${rd}/100 ce matin : « ${nm} » remplacée par un footing facile de ${fmtMin(r.dur)}.`, () => { r.t = "rfoot"; r.changed = true; });
  }
  // jauge de reprise en « risque élevé » : courses restantes de la semaine réduites à des footings de 20 min
  // une course réglée à la main (durée ou type choisis dans le Plan) n'est jamais touchée : ton choix passe avant
  if (cur && run.zone === RUN_RISK_ZONE) {
    const L = items.filter(x => x.day >= td && x.run && x.run.st === "plan" && !x.run.own && !(x.run.t === "rfoot" && x.run.dur <= RUN_RISK_DUR));
    if (L.length) step("rgauge", `Jauge de reprise à ${nf(run.ratio, 1)} (risque élevé au-delà de 1,5 : tu as couru bien plus ces 7 derniers jours que d'habitude) : ${L.length > 1 ? `les ${L.length} courses restantes passent` : "la course restante passe"} en footing${L.length > 1 ? "s" : ""} de ${RUN_RISK_DUR} min.`,
      () => L.forEach(x => { x.run.t = "rfoot"; x.run.dur = RUN_RISK_DUR; x.run.changed = true; delete x.run.cool; }));
  }
}
// ------------------------------------------------------------------ Courses de la semaine, calées sur ta forme (demande de Nathan du 14/12/2026)
// « Les CAP ne se mettent pas sur la semaine en fonction de ma forme ; ce matin une séance côtes était prévue alors que je suis fatigué. »
// Le Plan propose où caser les sorties qui restent (palier de la reprise, puis entretien = dernier palier) et la séance clé de la semaine.
// Rien n'est figé : tout est recalculé à chaque ouverture d'après ce qui est fait, le vélo prévu et la récup du matin.
// - séance clé : jamais un jour dur (séance clé vélo, sortie longue ou de groupe, test, jambes, repos imposé, course dure), ni le lendemain d'une
//   grosse journée (sortie longue ou de groupe, 3 h de vélo, 250 de charge), des jambes ou d'une course dure, ni (séance dure) le lendemain d'un
//   repos imposé ; à côté d'une séance dure du vélo seulement s'il n'y a pas mieux ; aujourd'hui seulement si la récup du matin est ≥ 45 et la VFC
//   de la nuit ≥ 95 % du bas de ta zone ; aucun jour possible pour une séance dure : footing + lignes droites à la place ;
// - footings : jamais le jour d'une sortie longue, d'une grosse journée ou d'un repos imposé, plutôt les jours sans vélo ; pas deux jours de
//   course de suite avant le palier 9 de la reprise (une sortie sans place saute) ; récup < 35 : pas de course aujourd'hui.
// En production seulement (ctxFor : sugRuns) : les tests du moteur vélo (plan.ref.json) n'en voient rien.
const RUN_GATE = { ready: 45, rest: 35, hrv: .95 };   // seuils de R2 / R2 bis du vélo ; VFC sous 95 % du bas de la zone : 17 % des matins (juin-déc. 2026)
const RUN_BIG_H = 3;                                  // grosse journée pour la course : 3 h de vélo (ou BIG_DAY.load de charge)
const RUN_KEY_RE = /seuil|vo2|côte|cote|lignes droites|allure semi|30\/15|30\/30|fractionn|interval/i;   // course faite qui tient lieu de séance clé
const keyLight = (t, k) => t === "rstrides" || (t === "rhill" && !!window.Seances && Seances.LADDERS.rhill[k] && Seances.LADDERS.rhill[k].on <= 10);   // sprints de 10 s : presque sans fatigue
const fastRun = (a, pace) => a.mt >= RUN_HARD_MIN * 60 && (a.m > 0 ? a.m : (a.km || 0) * 1000) / a.mt > RUN_HARD_V * 1000 / pace;
// forme du matin pour la course du jour : séance dure interdite (récup < 45 ou VFC basse), course interdite (récup < 35)
function runGate(ctx) {
  const r = ctx.ready ? ctx.ready.today : null, n = ctx.night, why = [];
  if (r != null && r < RUN_GATE.ready) why.push(`récup à ${r}/100`);
  if (n && n.hrv > 0 && n.hrvLo > 0 && n.hrv < RUN_GATE.hrv * n.hrvLo) why.push(`VFC à ${Math.round(n.hrv)} ms, sous ta zone normale de ${Math.round(n.hrvLo)} à ${Math.round(n.hrvUp)} ms`);
  return { hard: why.length > 0, rest: r != null && r < RUN_GATE.rest, why: why.join(", ") };
}
const nmRun = it => !!(it.run && it.run.st !== "missed");
function runPlan(out, ctx) {
  const X = window.Reprise && Reprise._, { mon, items, td } = out;
  if (!window.Seances || td > 6 || (X && ymd(mon) < X.START)) return;
  const acts = S.all || [], now = new Date(), F = weekFacts(mon), ftp = profile().ftp, pace = Charge.params().runPace || RUN_PACE0;
  const O = objWeek(mon), L = O ? null : ladderFor(acts, mon), ov = store2.get("planOv:" + ymd(mon)) || {}, notes = [];
  // sorties de la semaine (min, de la plus longue à la plus courte) et séance clé
  let durs = [], key = null, keyDur = null;
  if (O) { durs = O.durs.slice(); if (O.key) { key = O.key; keyDur = 45; } }
  else if (L) { durs = L.durs.slice(); if (L.key) { key = L.key; keyDur = L.keyDur; } }
  else {
    if (X) { const last = X.LADDER.length - 1, cap = X.longCap(acts, Math.min(Date.now(), mon.getTime())); durs = X.LADDER[out.ph.deload ? last - 1 : last].map(m => Math.min(m, cap)).sort((a, b) => b - a); }
    if (!out.ph.deload) key = KEY_AFTER[Math.round(mon.getTime() / (7 * 864e5)) % 2];
  }
  const skipped = !!key && keySkip().includes(ymd(mon)); if (skipped) key = null;
  const k = key && LAD(key) ? palFor(key, mon) : null;
  let kDur = null;   // la séance clé prend la sortie la plus proche de sa durée (40 min pendant la reprise ; la plus courte à égalité)
  if (key) { const want = keyDur || (LAD(key) ? Seances.fullMin(key, k) : 40), gap = d => Math.abs(d - want);
    if (durs.length) { let bi = 0; durs.forEach((d, i) => { if (gap(d) < gap(durs[bi]) || (gap(d) === gap(durs[bi]) && d < durs[bi])) bi = i; }); kDur = keyDur ? durs[bi] : want; durs.splice(bi, 1); }
    else kDur = want; }
  // ce qui est fait ou déjà prévu à la main : une course qui ressemble à la séance clé la compte, les autres comptent les sorties les plus proches
  // la longue de trail n'est comptée que par une vraie longue (75 % de sa durée au moins) : un footing de 55 min ne la remplace pas
  const isLg = a => !!(O && O.long) && a.m / 1000 >= .75 * O.longKm;
  const longLeft = O && O.long ? !F.some((f, d) => d <= td && f.runs.some(a => isLg(a))) : false; let longSkip = O && O.long ? 1 : 0;
  const left = durs.filter(x => !(longSkip && x === O.long && longSkip--)), take = m => { if (!left.length) return; let bi = 0; left.forEach((x, i) => { if (Math.abs(x - m) < Math.abs(left[bi] - m)) bi = i; }); left.splice(bi, 1); };
  const e = key ? keyLog().find(x => x.w === ymd(mon)) : null, eD = e ? dayIndex(parseYmd(e.d), mon) : null;
  let keyAct = null, keyOwn = null, doneMin = 0, doneN = 0, doneKm = 0;
  for (let d = 0; d <= Math.min(td, 6); d++) F[d].runs.forEach(a => { doneMin += a.mt / 60; doneKm += a.m / 1000 || 0; doneN++;
    const isK = eD != null ? d === eD : RUN_KEY_RE.test(a.n || "") || fastRun(a, pace);
    if (key && !keyAct && isK && !isLg(a)) keyAct = { d, a }; else if (!isLg(a)) take(a.mt / 60); });
  items.forEach(it => { const r = it.run; if (!r || r.st !== "plan" || it.day < Math.max(td, 0)) return;
    if (key && !e && !keyAct && !keyOwn && Seances.KEY.has(r.t)) keyOwn = it; else take(r.dur); });
  const wantKey = !!key && !e && !keyAct && !keyOwn;
  // plan 2027 : la sortie longue à pied d'abord, le samedi, sinon le dimanche puis vendredi ; jamais un jour de séance dure à vélo ni un matin de forme basse
  if (longLeft) {
    const g = out.isCur ? runGate(ctx) : { hard: false }, from0 = td < 0 ? 0 : td + (now.getHours() >= 18 ? 1 : 0);
    const free0 = (O.side ? [6] : O.big ? [6, 5] : [5, 6, 4]).filter(d => d >= from0 && !(ov[d] && ov[d].run === 0) && !nmRun(items[d]) && !F[d].runs.length && !(d === td && g.hard) && !(items[d].bike && items[d].bike.st !== "missed" && (TYPES[items[d].bike.t].hard || items[d].bike.t.startsWith("test") || isLong(items[d].bike.t))));
    if (free0.length) { const d = free0[0]; items[d].run = { t: "rlong", dur: O.long, st: "plan", sug: 1, trail: { km: O.longKm, el: O.longEl, ...(O.big ? { big: 1 } : {}), ...(O.side ? { side: O.side.name } : {}) }, slot: items[d].bike ? "add" : "alt" }; }
    else if (from0 <= 6) notes.push(`Sortie longue de ${O.longKm} km sans place d'ici dimanche : elle saute, sans rattrapage la semaine suivante.`);
  }
  // enchaînement : après la longue du samedi, on recourt le dimanche sur jambes fatiguées (une semaine du plan 2027)
  if (O && O.sunKm && td <= 6) {
    const m = Math.round(O.sunKm * 5.5 / 5) * 5, i = left.indexOf(m), sat = (nmRun(items[5]) && items[5].run.trail) || F[5].runs.some(isLg), g = td === 6 && runGate(ctx).hard;
    if (i >= 0 && sat && !g && !F[6].runs.length && !nmRun(items[6]) && !(ov[6] && ov[6].run === 0)) { left.splice(i, 1); items[6].run = { t: "rfoot", dur: m, km: O.sunKm, st: "plan", sug: 1, slot: items[6].bike ? "add" : "alt" };
      notes.push(`Dimanche : ${O.sunKm} km faciles à la suite de la longue, pour t'habituer à courir fatigué. Tibia sensible au réveil : 1 h 30 de vélo à la place.`); }
  }
  // drapeaux de chaque jour (-1 = dimanche d'avant, 7 = lundi suivant)
  const P = ctx.prev || {}, nm = x => x && x.st !== "missed", sunK = ymd(addDays(mon, -1)), sunA = acts.filter(a => a.d.slice(0, 10) === sunK);
  const fl = d => {
    if (d > 6) return {};
    if (d < 0) { const rh = sunA.filter(a => RIDE_TYPES.has(a.t)).reduce((s, a) => s + a.mt, 0) / 3600;
      return { hardBike: !!P.hardSun, big: !!P.hardSun || rh >= RUN_BIG_H || (sunA.length > 0 && Charge.dayLoad(addDays(mon, -1)) >= BIG_DAY.load), legs: !!P.legsSun,
        run: sunA.some(a => Charge.RUN_TYPES.has(a.t) && isTraining(a)), hardR: sunA.some(a => Charge.RUN_TYPES.has(a.t) && (fastRun(a, pace) || RUN_KEY_RE.test(a.n || ""))) }; }
    const it = items[d], b = nm(it.bike) ? it.bike : null, R = F[d].rides, rh = R.reduce((s, a) => s + a.mt, 0) / 3600;
    const hardBike = !!(b && (isKey(b.t) || b.t === "grp" || b.t.startsWith("test"))) || R.some(a => hardRide(a, ftp));
    const big = !!(items[d].run && items[d].run.trail && items[d].run.st !== "missed") || F[d].runs.some(a => a.mt >= 5400) || !!(b && (isLong(b.t) || b.t === "grp")) || rh >= RUN_BIG_H || (d <= td && (R.length + F[d].runs.length) > 0 && Charge.dayLoad(addDays(mon, d)) >= BIG_DAY.load);
    return { hardBike, big, legs: !!(it.muscu && it.muscu.s === "legs" && nm(it.muscu)), rest: !!(b && b.rest), bike: !!b, run: F[d].runs.length > 0 || !!nm(it.run),
      hardR: F[d].runs.some(a => fastRun(a, pace) || RUN_KEY_RE.test(a.n || "")) || !!(nm(it.run) && TYPES[it.run.t].hard) };
  };
  const f = {}; for (let d = -1; d <= 7; d++) f[d] = fl(d);
  const hard = d => { const x = f[d]; return !!(x.hardBike || x.big || x.legs || x.rest || x.hardR); };
  const gate = out.isCur ? runGate(ctx) : { hard: false, rest: false, why: "" };
  const from = td < 0 ? 0 : td + (now.getHours() >= 20 ? 1 : 0);
  const free = []; for (let d = from; d < 7; d++) if (!(ov[d] && ov[d].run === 0) && !f[d].run && !(d === td && gate.rest) && !(O && O.rest && d < O.rest) && !(O && O.big && d >= 4) && !(O && O.side && d >= 4)) free.push(d);   // plan 2027 : rien juste après les 60 km, ni la veille
  // séance clé : jours possibles, et « idéal » = pas de séance dure du vélo la veille ni de jour dur le lendemain
  const okKey = (d, light) => !hard(d) && !f[d - 1].big && !f[d - 1].legs && !f[d - 1].hardR && (light || !f[d - 1].rest) && !(d === td && gate.hard);
  const ideal = d => !f[d - 1].hardBike && !hard(d + 1);
  const eve = d => O && O.long && items[d + 1] && items[d + 1].run && items[d + 1].run.trail;   // veille de la sortie longue de trail
  const keySc = (d, light) => (f[d].bike ? -3 : 3) - .5 * d - (O && O.long >= 150 && d === 0 ? 12 : 0) - (eve(d) ? 25 : 0) - (f[d - 1].hardBike ? (light ? 5 : 20) : 0) - (hard(d + 1) ? (light ? 4 : 15) : 0);
  let kt = wantKey ? key : null, light = kt ? keyLight(kt, k) : false, down = null;
  let kc = kt ? free.filter(d => okKey(d, light)) : [];
  if (kt && !kc.length && !light) { const c2 = free.filter(d => okKey(d, true)); if (c2.length) { down = kt; kt = "rstrides"; light = true; kc = c2; } }
  // footings : jamais le jour d'une grosse journée ni d'un repos imposé ; pas deux jours de suite en début de reprise
  const split = !!(L && L.split), fixed = [-1, 0, 1, 2, 3, 4, 5, 6].filter(d => f[d].run);
  const tired = d => (f[d - 1].big ? 1 : 0) + (d === td && gate.hard ? 1 : 0);   // lendemain de grosse journée, forme basse ce matin : footing court seulement
  const footSc = d => (eve(d) ? -3 : 0) + (O && O.long && d === 6 ? -4 : 0) + (f[d].bike ? (f[d].hardBike ? -6 : -1) : 2) - (f[d].legs ? 4 : 0) - 2 * tired(d) - .1 * d;
  const fc = free.filter(d => !f[d].big && !f[d].rest);
  let best = null;
  (kc.length ? kc : [null]).forEach(kd => { const av = fc.filter(d => d !== kd);
    for (let n = Math.min(left.length, av.length); n >= 0; n--) {
      if (best && (best.kd != null) === (kd != null) && best.n > n) break;
      combos(av, n).forEach(ds => { const nw = new Set(kd != null ? [kd, ...ds] : ds), all = new Set([...fixed, ...nw]);
        let adj = 0; all.forEach(d => { if (all.has(d + 1) && (nw.has(d) || nw.has(d + 1))) adj++; });   // jours de course collés, dont au moins un nouveau
        if (split && adj) return;
        const sc = (kd != null ? keySc(kd, light) : 0) + ds.reduce((s, d) => s + footSc(d), 0) - 3 * adj;
        const cand = { kd, n, ds, sc }, better = !best || ((cand.kd != null) - (best.kd != null) || cand.n - best.n || cand.sc - best.sc - 1e-9) > 0;
        if (better) best = cand; }); } });
  const put = (d, t, dur, o = {}) => { items[d].run = { t, dur, st: "plan", sug: 1, slot: items[d].bike ? "add" : "alt", ...o }; };
  let kd = null;
  if (best) { kd = best.kd;
    if (kd != null) put(kd, kt, kDur, { key: 1, ...(kt === key && k != null ? { k } : {}), ...(light || ideal(kd) ? {} : { loose: 1 }) });
    // durées : les plus longues sur les jours sans vélo, puis le week-end
    const room = d => (eve(d) ? -6 : 0) + (O && O.long >= 150 && d === 0 ? -3 : 0) + (f[d].bike ? 0 : 2) + (d >= 5 ? 1 : 0) - 4 * tired(d);
    best.ds.slice().sort((a, b) => room(b) - room(a) || a - b).forEach((d, i) => put(d, "rfoot", left[i], O ? { km: Objectifs.footKm(left[i]) } : {})); }
  const placed = best ? best.ds.length : 0, unplaced = left.slice(placed);
  // pourquoi pas aujourd'hui, pourquoi moins de sorties
  let todayWhy = "", todayNo = "";
  if (td >= 0 && td <= 6 && td >= from && !f[td].run) {
    const why = [gate.why, f[td - 1].big ? "lendemain d'une grosse journée" : f[td - 1].legs ? "lendemain des jambes" : f[td - 1].hardR ? "course dure hier" : "", f[td].rest ? "jour de repos" : hard(td) ? "journée déjà dure" : ""].filter(Boolean).join(", ");
    if (gate.rest && (wantKey || left.length)) { todayNo = "pas de course"; todayWhy = gate.why; }
    else if (wantKey && kd !== td && why) { todayNo = "pas de séance clé"; todayWhy = why; }
  }
  if (down) notes.push(`Pas de jour pour ${TYPES[down].l.toLowerCase()} sans enchaîner avec une séance dure : footing + lignes droites à la place, presque sans fatigue.`);
  if (wantKey && kd == null) notes.push(free.length ? "Plus de jour possible pour la séance clé d'ici dimanche sans enchaîner avec une séance dure : elle saute cette semaine." : "Plus de jour pour la séance clé cette semaine.");
  if (unplaced.length) notes.push(`${unplaced.length > 1 ? `${unplaced.length} sorties` : "Une sortie"} de ${unplaced.join(", ")} min sans place d'ici dimanche${split ? " (pas deux jours de course de suite en début de reprise)" : ""} : ${unplaced.length > 1 ? "elles sautent" : "elle saute"}, sans rattrapage.`);
  if (O && O.race) notes.unshift(`${DAYN[(new Date(O.race.date + "T12:00:00").getDay() + 6) % 7]} : ${O.race.name}, ${O.race.km} km. Rien d'autre ne compte cette semaine.`);
  if (O && O.big) notes.push(O.rep ? `Les 60 km : ${O.rep.name} (${O.rep.place}) part dimanche à 8 h 30 du port de Landéda, 10 h au plus. Complet : dossard par la bourse d'échange de Klikego, sinon une boucle qui repasse chez toi tous les 20 km.` : "Les 60 km : un trail organisé, ou une boucle qui repasse chez toi tous les 20 km.");
  if (O && O.bigNo) notes.push("Pas de 60 km cette semaine : il fallait une longue de 31 km ce mois-ci et une semaine à 70 km. Longue normale à la place, et le 59 km en avril.");
  if (O && O.side) notes.push(`Dimanche : ${O.side.name}, ${O.side.km} km en footing, à la place de la longue. Date et dossard à confirmer (tirage au sort).`);
  if (O && O.sideNo) notes.push("Pas de 24 km de l'Urban Trail cette semaine : aucune sortie de 22 km ces 30 derniers jours, ce serait trop d'un coup.");
  if (O && O.rest && td < O.rest) notes.push("Pas de course lundi ni mardi : tu récupères de ta grosse semaine.");
  if (O && O.capped) notes.push("Km ramenés à ce que tu as couru récemment : longue à 10 % au plus au-dessus de ta plus longue des 30 derniers jours, volume à 15 % au plus au-dessus de ta meilleure des 3 dernières semaines.");
  const cat = d => ideal(d) ? 0 : 1;
  out.runPlan = { L, k: L ? L.k : null, O, T: durs.reduce((a, x) => a + x, 0) + (kDur || 0), doneMin: Math.round(doneMin), doneKm: Math.round(doneKm), doneN, gate, todayWhy, todayNo, notes, unplaced, split,
    hd: [0, 1, 2, 3, 4, 5, 6].filter(hard), skipped,
    key: key ? { t: kt || key, base: key, k, dur: kDur, d: kd, light, down, days: kd != null ? [kd].concat(kc.filter(d => d > kd && cat(d) <= cat(kd))) : [], loose: kd != null && !light && !ideal(kd),
      done: e ? { d: e.d, ok: e.ok, t: e.t } : null, act: keyAct, own: keyOwn ? keyOwn.day : null } : null };
}
// semaine ajustée + courses proposées (production seulement : ctx.sugRuns)
function effective(mon, c, ctx) {
  const out = effBase(mon, c, ctx);
  if (ctx.sugRuns) try { runPlan(out, ctx); } catch (e) { console.error(e); }
  return out;
}
function effBase(mon, c, ctx) {
  const cur = mondayOf(new Date()), isCur = +mon === +cur, now = new Date();
  const base = baseWeek(mon, c, ctx), ph = phase(mon, c), key = ymd(mon), ov = store2.get("planOv:" + key) || {};
  const items = base.items.map((it, d) => { const o = ov[d] || {}; let bike = it.bike ? { ...it.bike, st: "plan" } : null;
    // vélo ajouté à la main un jour sans vélo (planOv[jour].bike = {}, demande de Nathan du 26/11/2026) : endurance 1 h MyWhoosh par défaut, « Changer » ensuite
    if (!bike && o.bike && typeof o.bike === "object" && !Array.isArray(o.bike)) bike = { t: "end", dur: 60, place: "mw", st: "plan", own: true, added: true };
    if (bike && o.t && TYPES[o.t]) { bike.t = o.t; bike.own = true; } if (bike && o.dur) { bike.dur = o.dur; bike.own = true; } if (bike && o.place) { bike.place = o.place; bike.own = true; } if (bike && Number.isInteger(o.k) && STEPS[bike.t] && o.k < STEPS[bike.t].length) { bike.k = o.k; bike.own = true; }
    if (bike && RAMP_WU[o.wu]) bike.wu = o.wu;   // échauffement du test rampe
    // vélo retiré à la main (planOv[jour].bike = 0, demande de Nathan du 26/11/2026) : le jour passe en repos vélo, une sortie faite quand même compte « en plus »
    const bikeOff = !!(bike && o.bike === 0); if (bikeOff) bike = null;
    let run = it.run && !ctx.noRuns ? { ...it.run, st: "plan" } : null;   // une semaine figée avant le 24/11/2026 peut encore porter des courses placées
    // course choisie à la main (n'importe quel jour, même avec muscu et vélo) : jamais bloquée par les règles de placement ; 0 = retirée
    if (o.run === 0) run = null;
    else if (o.run && RUN_OWN(o.run)) { run = { ...(run || { slot: bike ? "add" : "alt" }), t: o.run.t, dur: o.run.dur, st: "plan", own: true, ...(run ? {} : { added: true }) }; delete run.cool; delete run.k;
      if (Number.isInteger(o.run.k) && LAD(o.run.t) && o.run.k >= 0 && o.run.k < LAD(o.run.t).length) run.k = o.run.k;
      if (o.run.flat && o.run.t === "rvo2") run.flat = 1; else delete run.flat; }
    return { day: d, date: addDays(mon, d), bike, muscu: it.muscu ? { s: it.muscu, st: "plan", ...(it.mown ? { own: true } : {}) } : null, ...(it.mnone ? { mnone: true } : {}), ...(bikeOff ? { bikeOff: true } : {}), ...(o.run === 0 ? { runOff: true } : {}), extra: [], ...(run ? { run } : {}) }; });
  const out = { mon, ph, items, changes: [], K: base.K, tired: base.tired, isCur, td: isCur ? (now.getDay() + 6) % 7 : mon < cur ? 7 : -1, ...(base.run && !ctx.noRuns ? { runInfo: base.run } : {}) };
  if (out.td < 0) return out;  // semaine à venir : simple aperçu
  const td = out.td, F = weekFacts(mon), ftp = profile().ftp, undo = new Set(store2.get("planUndo:" + key) || []), lbl = store2.get("muscuLbl") || {};
  const ready = ctx.ready, morningOver = now.getHours() >= 12, eveningOver = now.getHours() >= 22;
  const step = (id, text, fn) => { if (undo.has(id)) return false; fn(); out.changes.push({ id, text }); return true; };
  const info = text => out.changes.push({ id: null, text });
  // --- vélo : ce qui a été fait
  let hardDays = 0;
  for (let d = 0; d < 7 && d <= td; d++) { const it = items[d], R = F[d].rides;
    if (R.some(a => hardRide(a, ftp))) hardDays++;
    if (R.length) { if (it.bike) { it.bike.st = "done"; it.bike.acts = R; } else it.extra = R; }
    else if (it.bike && (d < td || (d === td && eveningOver))) it.bike.st = "missed";
    // course : faite (rattachée au jour, bilan), non prévue = « extra » comme le vélo, ou ratée ; les ajustements course viennent après ceux du vélo (runAdjust)
    const RN = F[d].runs;
    if (RN.length) { if (it.run) { it.run.st = "done"; it.run.acts = RN; } else it.extra = it.extra.concat(RN); }
    else if (it.run && (d < td || (d === td && eveningOver))) it.run.st = "missed"; }
  const plannedKeys = items.filter(it => it.bike && isKey(it.bike.t)).length;
  // --- muscu : ce qui a été fait (étiquette choisie, sinon séance prévue ce jour-là, sinon la prochaine de la semaine)
  const doneS = new Set(), planM = items.filter(it => it.muscu && !it.muscu.own).map(it => it.muscu.s);   // une séance choisie à la main n'est jamais prise par une séance faite sans étiquette
  for (let d = 0; d < 7 && d <= td; d++) F[d].muscu.forEach(a => {
    const it = items[d], here = it.muscu && it.muscu.st === "plan" ? it.muscu.s : null;
    let s = lbl[a.id] || (here && !doneS.has(here) ? here : planM.find(x => !doneS.has(x)));
    if (!s || doneS.has(s)) { it.muscuExtra = a; return; }
    doneS.add(s);
    if (here === s) { it.muscu.st = "done"; it.muscu.act = a; return; }
    const from = items.find(x => x.day !== d && x.muscu && x.muscu.s === s && x.muscu.st === "plan");
    if (from) { if (from.day > d) { from.muscu = null; info(`${MUSCU[s].l} faite ${dl(d)} au lieu de ${dl(from.day)}.`); } else from.muscu.st = "swapped"; }
    if (here) { it.muscu = { s, st: "done", act: a, displaced: here }; }
    else it.muscu = { s, st: "done", act: a };
  });
  // séances de muscu prévues passées non faites (ou déplacées par une autre séance faite ce jour-là)
  const missedM = [];
  items.forEach(it => { if (it.muscu && it.muscu.displaced && !doneS.has(it.muscu.displaced)) missedM.push({ s: it.muscu.displaced, from: it.day });
    if (it.muscu && it.muscu.st === "plan" && (it.day < td || (it.day === td && morningOver))) { it.muscu.st = "missed"; if (!doneS.has(it.muscu.s)) missedM.push({ s: it.muscu.s, from: it.day }); } });
  // --- R0 : jambes faites un matin où elles n'étaient pas prévues → pas de séance clé ce soir-là ni le lendemain (règle de placement de la muscu)
  items.forEach(it => { const d = it.day, m = it.muscu;
    if (d > td || !m || m.st !== "done" || m.s !== "legs" || base.items[d].muscu === "legs") return;
    [d, d + 1].forEach(x => { const X = items[x], b = X && X.bike;
      if (x > 6 || x < td || !b || b.st !== "plan" || !isKey(b.t) || b.t === "grp") return;   // la sortie de groupe ne se déplace pas
      const t = b.t, tgt = keySlot(items, Math.max(x + 1, td + (now.getHours() >= 20 ? 1 : 0)), F, ftp, { ignore: x }), easy = x === d ? "rec" : "end";
      step(`legs-${x}`, `Legs faite ${dl(d)} matin : ${TYPES[t].l} de ${dl(x)} ${tgt != null ? `décalée à ${dl(tgt)}` : "remplacée (pas d'autre jour possible cette semaine)"}, ${easy === "rec" ? "récupération" : "endurance"} ${x === td ? "ce soir" : dl(x)} : pas de séance clé le jour des jambes ni le lendemain.`,
        () => { if (tgt != null) { const B = items[tgt].bike; B.t = t; B.dur = Math.max(B.dur, 60); B.moved = x; } b.t = easy; b.dur = Math.min(b.dur, easy === "rec" ? 60 : b.dur); b.changed = true; }); }); });
  // --- R4 (24/11/2026, demande de Nathan : « une grosse sortie de 5 h le dimanche, le lundi c'est repos ») : lendemain d'une grosse journée,
  // prévue ou non (≥ 4 h de vélo ou ≥ 250 de charge, tous sports : ≈ 97e centile de ses journées) → repos, au plus 45 min très faciles.
  // Appliquée à tous les jours de la semaine jusqu'à demain (pas seulement aujourd'hui), avant R1 : le repos reste affiché une fois le jour passé
  // (même s'il a roulé les 45 min), et une séance clé prévue ce jour-là devient « perdue » (keyLost) : R1 la déplace comme une clé ratée, une seule
  // fois (le compte des séances dures faites l'arrête ensuite). Une vraie séance dure faite ce jour-là quand même : on n'y touche pas.
  // Sur 18 mois, après de telles journées il s'est reposé ou a roulé facile 30 fois sur 36 ; VFC −29 % la nuit suivante (17 journées ≥ 250).
  for (let d = 0; d <= Math.min(6, td + 1); d++) { const it = items[d], b = it.bike, prev = addDays(mon, d - 1);
    if (!b || b.t === "rec" || b.t === "grp" || b.added || ymd(prev) > ymd(now)) continue;   // séance ajoutée à la main : jamais bloquée (le reste : « Annuler »)
    if (b.st === "done" && (b.acts || []).some(a => hardRide(a, ftp))) continue;
    const pa = (S.all || []).filter(a => a.d.slice(0, 10) === ymd(prev)), rideH = pa.filter(a => RIDE_TYPES.has(a.t)).reduce((x, a) => x + a.mt, 0) / 3600, load = Charge.dayLoad(prev);
    if (rideH < BIG_DAY.rideH && load < BIG_DAY.load) continue;
    const t0 = b.t, key = isKey(t0), nm = TYPES[t0].l, what = `${rideH >= 1 ? `${fmtMin(Math.round(rideH * 12) * 5)} de vélo, ` : ""}charge ${Math.round(load)}`;
    const prevTxt = d - 1 === td ? "aujourd'hui" : d === 0 ? "dimanche" : dl(d - 1), when = d === td ? "aujourd'hui" : dl(d);
    step(`big-${d}`, `Grosse journée ${prevTxt} (${what}) : repos ${when}${key ? ` ; ${nm} replacée un autre jour si possible` : d >= td ? ` (${nm.toLowerCase()} retirée ; au plus 45 min très faciles si tu as envie de rouler)` : ""}.`,
      () => { b.t = "rec"; b.dur = Math.min(b.dur, 45); b.rest = true; b.changed = true; if (key) b.keyLost = t0; });
  }
  // --- R1 : séance clé ratée → déplacée si possible
  // (aussi une clé remplacée par du repos le lendemain d'une grosse journée : keyLost, R4)
  items.forEach(it => { const lost = it.bike && it.bike.keyLost;
    if (!it.bike || it.bike.t === "grp" || (!lost && (it.bike.st !== "missed" || !isKey(it.bike.t)))) return;  // une sortie de groupe ne se déplace pas
    const future = items.filter(x => x.day >= td && x.bike && x.bike.st === "plan" && isKey(x.bike.t)).length;
    if (hardDays + future >= plannedKeys) return;
    const from = td + (now.getHours() >= 20 ? 1 : 0), tgt = keySlot(items, from, F, ftp, { ignore: it.day });  // le vélo se fait le soir
    const t = lost || it.bike.t, nm = TYPES[t].l, why = lost ? "remplacée par du repos" : "non faite";
    if (tgt == null) { info(`${nm} de ${dl(it.day)} ${why} : pas de place cette semaine sans enchaîner deux jours durs, on la laisse passer.`); return; }
    step(`move-${it.day}`, `${nm} de ${dl(it.day)} ${why} : déplacée à ${dl(tgt)}.`, () => { const b = items[tgt].bike; b.t = t; b.dur = Math.max(b.dur, 60); b.moved = it.day; it.bike.movedTo = tgt; });
  });
  // --- R2 : récupération basse ce matin et séance clé prévue aujourd'hui
  const T = td < 7 ? items[td] : null;
  if (isCur && T && T.bike && T.bike.st === "plan" && isKey(T.bike.t) && ready.today != null && ready.today < 45) {
    const t = T.bike.t, tgt = t === "grp" ? null : keySlot(items, td + 1, F, ftp, { ignore: td }), easy = ready.today < 35 ? "rec" : "end";
    step(`ready-${ymd(now)}`, tgt != null ? `Récupération à ${ready.today}/100 ce matin : ${TYPES[t].l} décalée à ${dl(tgt)}, ${easy === "rec" ? "récupération" : "endurance facile"} ce soir.` : `Récupération à ${ready.today}/100 ce matin : ${TYPES[t].l} remplacée par ${easy === "rec" ? "une récupération" : "de l'endurance facile"} (pas d'autre jour possible cette semaine).`,
      () => { if (tgt != null) { const b = items[tgt].bike; b.t = t; b.dur = Math.max(b.dur, 60); b.moved = td; } T.bike.t = easy; T.bike.dur = Math.min(T.bike.dur, easy === "rec" ? 45 : 60); T.bike.changed = true; });
  }
  // --- R2 bis : récupération très basse, séance facile prévue ce soir → récupération courte
  if (isCur && T && T.bike && T.bike.st === "plan" && !T.bike.changed && (T.bike.t === "end" || T.bike.t === "tempo") && ready.today != null && ready.today < 35)
    step(`easy-${ymd(now)}`, `Récupération à ${ready.today}/100 ce matin : ${TYPES[T.bike.t].l.toLowerCase()} remplacée par 45 min de récupération (ou repos).`, () => { T.bike.t = "rec"; T.bike.dur = 45; T.bike.changed = true; });
  // --- R3 : séances intenses déjà faites (y compris imprévues) → on n'en rajoute pas
  const fut = items.filter(x => x.day >= td && x.bike && x.bike.st === "plan" && isKey(x.bike.t));
  let excess = hardDays + fut.length - Math.max(plannedKeys, hardDays);
  fut.slice().reverse().forEach(x => { if (excess <= 0) return;
    if (step(`enough-${x.day}`, `Tu as déjà fait ${hardDays} séance${hardDays > 1 ? "s" : ""} intense${hardDays > 1 ? "s" : ""} cette semaine : ${dl(x.day)} passe en endurance.`, () => { x.bike.t = "end"; x.bike.changed = true; })) excess--; });
  items.forEach(x => { if (x.day < td || !x.bike || x.bike.st !== "plan" || !isKey(x.bike.t)) return;
    const prevHard = x.day > 0 && x.day - 1 <= td && F[x.day - 1].rides.some(a => hardRide(a, ftp)) && !(items[x.day - 1].bike && isKey(items[x.day - 1].bike.t));
    if (!prevHard) return;
    const t = x.bike.t, tgt = t === "grp" ? null : keySlot(items, x.day + 1, F, ftp, { ignore: x.day });
    step(`adj-${x.day}`, `Séance intense imprévue ${dl(x.day - 1)} : ${TYPES[t].l} ${tgt != null ? `décalée à ${dl(tgt)}` : "remplacée par de l'endurance"} pour ne pas enchaîner deux jours durs.`,
      () => { if (tgt != null) { const b = items[tgt].bike; b.t = t; b.moved = x.day; } x.bike.t = "end"; x.bike.changed = true; });
  });
  // --- course (étape 5b) : seulement si la semaine porte des courses (sans jour de course, rien ne change)
  if (base.run && !ctx.noRuns) runAdjust(out, { td, now, F, ftp, ready, rc: ctx.rc !== undefined ? ctx.rc : runCfg(c), run: ctx.run || {}, step, info });
  // --- muscu manquée → reportée sur un matin libre
  const seen = new Set();
  missedM.forEach(m => { if (seen.has(m.s)) return; seen.add(m.s);
    const tgt = muscuSlot(items, td + (morningOver ? 1 : 0), m.s, c);
    if (tgt == null) { info(`${MUSCU[m.s].l} non faite ${dl(m.from)} : plus de matin libre cette semaine.`); return; }
    step(`mmove-${m.s}-${m.from}`, `${MUSCU[m.s].l} non faite ${dl(m.from)} : reportée à ${dl(tgt)} matin.`, () => { items[tgt].muscu = { s: m.s, st: "plan", moved: m.from }; });
  });
  items.forEach(it => { if (it.bike && (it.bike.st === "plan" || it.bike.changed || it.bike.moved != null) && it.bike.t === "rec") it.bike.dur = Math.min(it.bike.dur, 60); });
  // séance faite autre que prévue (planOv[jour].ft / fk, demande du 21/11/2026) : appliquée après les ajustements, qui ne la voient pas ;
  // la durée devient celle de la sortie faite, pour que le bilan et le palier lisent la bonne séance
  items.forEach(it => { const o = ov[it.day] || {}, b = it.bike;
    if (!b || b.st !== "done" || !o.ft || !TYPES[o.ft] || TYPES[o.ft].sport || o.ft === b.t) return;
    b.t = o.ft; b.relab = true; delete b.k; b.dur = Math.max(20, Math.round(b.acts.reduce((s, a) => s + a.mt, 0) / 300) * 5);
    if (Number.isInteger(o.fk) && STEPS[b.t] && o.fk >= 0 && o.fk < STEPS[b.t].length) b.k = o.fk; });
  return out;
}
// ------------------------------------------------------------------ Contenu des séances vélo
const TEST_F = .95;  // test de 20 min : FTP = 95 % de la puissance moyenne des 20 min
// Test rampe (demande de Nathan du 20/12/2026) : protocole Zwift à l'identique, choix de Nathan : 100 W, +20 W par minute jusqu'à ne plus tenir,
// FTP = 75 % de la meilleure minute (Zwift fait foi). En repère seulement, pour en discuter après le test : le ratio FTP mesurée (meilleur
// 20 min × 95 % ou 1 h, à ±4 semaines) / meilleure minute de tes rampes passées (rampFactor : 61 à 65 % sur 3 tests en 2026, médiane 61 %).
// échauffement au choix (planOv[jour].wu) : z = celui de Zwift (5 min, défaut)
const RAMP_WU = { z: "5 min (comme Zwift)", l: "10 min progressif", a: "15 min avec 2 activations", n: "Aucun (déjà échauffé)" };
const RAMP = { w0: 100, dw: 20, top: 1.8, std: .75, lo: .58, hi: .78, win: 28, re: /ramp\s*test|test\s*(de\s*)?rampe/i };   // pas « Sweet Spot Ramps »
function rampFactor(acts = rides(), exclude = new Set()) {
  const R = acts.filter(a => a.pc && a.pc["60"] && RAMP.re.test(a.n || "") && !exclude.has(a.id)), win = RAMP.win * 864e5, r = [];
  R.forEach(t => { let f = 0; acts.forEach(a => { if (a === t || !a.pc || Math.abs(a.dt - t.dt) > win) return; f = Math.max(f, (a.pc["1200"] || 0) * TEST_F, a.pc["3600"] || 0); });
    if (f && t.pc["60"] > f) r.push(f / t.pc["60"]); });   // une « rampe » dont la meilleure minute est sous la FTP mesurée est un test abandonné
  if (!r.length) return { f: RAMP.std, n: 0 };
  r.sort((a, b) => a - b); const m = r.length % 2 ? r[(r.length - 1) / 2] : (r[r.length / 2 - 1] + r[r.length / 2]) / 2;
  return { f: clamp(m, RAMP.lo, RAMP.hi), n: r.length };
}
const lthr = () => (window.Recup && Recup.data && Recup.data.profile && Recup.data.profile.hrZones && Recup.data.profile.hrZones.lthr) || 168;
// pas : { d: secondes, lo, hi (fraction de FTP), free?, label }
function build(type, durMin, ph) {
  const T = durMin * 60, S = [], p = ph.deload ? 0 : clamp(ph.wk, 1, 3) - 1, light = ph.deload ? .8 : 1;  // semaine allégée : blocs les plus courts
  const ramp = (d, lo, hi, label) => S.push({ d, lo, hi, label });
  const st = (d, f, label) => S.push({ d, lo: f, hi: f, label });
  const free = (d, label) => S.push({ d, lo: 1, hi: 1, free: true, label });
  const hardWarm = () => { ramp(600, .5, .75, "Échauffement progressif"); st(60, 1.02, "Activation"); st(60, .55, "Récup"); st(60, 1.02, "Activation"); st(60, .55, "Récup"); };
  const cool = d => ramp(d, .65, .45, "Retour au calme");
  const used = () => S.reduce((a, s) => a + s.d, 0);
  const fill = (end, f = .65, label = "Endurance") => { const r = T - end - used(); if (r >= 120) st(r, f, label); };
  const vo2note = " Bloc continu de 20 min ou plus : bon pour l'estimation VO2max de Garmin.";
  let title = TYPES[type].l, goal = "", palier;
  if (type === "vo2") {
    const on = [240, 240, 300][p], off = Math.round(on * .75), pct = [1.15, 1.17, 1.18][p];
    hardWarm(); const M = T - used() - 480, reps = clamp(Math.floor((M + off) / (on + off) * light), 3, [5, 6, 5][p]);
    for (let i = 0; i < reps; i++) { st(on, pct, `Intervalle ${i + 1}/${reps}`); if (i < reps - 1) st(off, .5, "Récupération"); }
    fill(480); cool(480); title = `VO2max ${reps} × ${on / 60}'`; goal = `Le cœur du travail VO2max : ${reps} efforts de ${on / 60} min à ${Math.round(pct * 100)} % de FTP. Tenir la puissance jusqu'au bout, cadence 95-105.`;
  } else if (type === "vo2r") {  // protocole de Rønnestad 30/15, par paliers (STEPS.vo2r) : d'abord le nombre de répétitions et de séries, puis l'intensité
    const k = palK(type, ph), [nS, reps, pct, R] = STEPS.vo2r[k];
    ramp(600, .5, .7, "Échauffement progressif"); st(300, .7, "Endurance");
    for (let i = 0; i < 2; i++) { st(30, 1.2, "Activation"); st(90, .55, "Récup"); } st(120, .55, "Souple");
    const M = T - used() - 300, sets = clamp(Math.floor((M + R) / (reps * 45 + R) * light), 1, nS);
    for (let j = 0; j < sets; j++) { for (let i = 0; i < reps; i++) { st(30, pct, `Série ${j + 1} · ${i + 1}/${reps}`); st(15, .5, "Récup"); } if (j < sets - 1) st(R, .55, "Entre deux séries"); }
    fill(600); cool(clamp(T - used(), 300, 600)); title = `VO2max #${k + 1} · ${sets} × ${reps} × 30/15`; palier = k;
    goal = `Palier ${k + 1}/${STEPS.vo2r.length}, protocole de Rønnestad : ${sets} série${sets > 1 ? "s" : ""} de ${reps} × (30 s à ${Math.round(pct * 100)} % / 15 s à 50 %), ${R / 60} min souples entre les séries. Effort 7-8/10 en fin de série, cadence 95-105, assis. Séance faite : dis si elle est réussie (toutes les répétitions tenues à la puissance demandée). Réussie, la suivante passe au palier d'après ; sinon tu refais celui-ci. Chez des cyclistes entraînés, ce format a fait gagner 8,7 % de VO2max contre 2,6 % pour des intervalles de 5 min.${sets < nS ? ` La séance est trop courte pour ${nS} séries : allonge-la pour faire le palier complet.` : ""}`;
  } else if (type === "vo2s") {
    hardWarm(); const M = T - used() - 480, sets = clamp(Math.floor((M + 300) / 900 * light), 1, 3);
    for (let k = 0; k < sets; k++) { for (let i = 0; i < 10; i++) { st(30, 1.3, `Série ${k + 1} · ${i + 1}/10`); st(30, .5, "Récup"); } if (k < sets - 1) st(300, .55, "Entre deux séries"); }
    fill(480); cool(480); title = `VO2max ${sets} × 10 × 30/30`; goal = `Des efforts courts à 130 % qui font monter la VO2 sans s'épuiser : ${sets} série${sets > 1 ? "s" : ""} de 10 × (30 s dur / 30 s facile).`;
  } else if (type === "thr" || type === "ss") {  // paliers (demande du 21/10/2026), voir STEPS et palFor
    const S_ = STEPS[type], k = palK(type, ph), [n, L0, pct, R] = S_[k], th = type === "thr";
    ramp(th ? 480 : 600, .5, .75, "Échauffement progressif"); st(120, th ? .85 : .8, "Montée"); st(120, .6, "Souple");
    const M = T - used() - (th ? 300 : 360), reps = clamp(Math.floor((M + R) / (L0 + R) * light), 2, n);
    // séance trop courte même pour 2 blocs (sweet spot long) : blocs raccourcis à la minute, 8 min au moins
    const L = reps * L0 + (reps - 1) * R > M ? Math.max(480, Math.min(L0, Math.floor((M - (reps - 1) * R) / reps / 60) * 60)) : L0;
    for (let i = 0; i < reps; i++) { st(L, pct, `${th ? "Bloc seuil" : "Sweet spot"} ${i + 1}/${reps}`); if (i < reps - 1) st(R, .55, "Récupération"); }
    if (th) { fill(480); cool(clamp(T - used(), 300, 480)); } else { fill(360); cool(clamp(T - used(), 300, 360)); }
    title = `${th ? "Seuil" : "Sweet spot"} #${k + 1} · ${reps} × ${L / 60}'`; palier = k;
    goal = `Palier ${k + 1}/${S_.length} : ${reps} blocs de ${L / 60} min à ${Math.round(pct * 100)} % de ta FTP, ${R / 60} min souples entre deux, cadence ${th ? "85-95" : "88-95"}, assis. Format : ${STEP_SRC[type][k]}. ${th ? (pct > 1 ? "Au-dessus de ta FTP avec des récups courtes : effort 8/10, régulier, le dernier bloc aussi propre que le premier. Chez des cyclistes entraînés, 4 × 8 min au plus fort tenable avec 2 min de récup a fait mieux progresser que 4 × 4 et 4 × 16 (Seiler 2013)." : "Effort 7/10, régulier, le dernier bloc aussi propre que le premier. Des blocs courts que tu finis tous donnent plus de temps au seuil que des blocs de 10 min lâchés en route.") : "Sous ton seuil, contrôlé, jamais à fond (accumuler beaucoup de temps juste sous le seuil sans se cramer : chez des cyclistes entraînés, ces blocs longs ont fait gagner 4,5 % de puissance au seuil, Rønnestad 2025) : effort 6-7/10, respiration appuyée mais tu pourrais dire une phrase ; tu dois finir le dernier bloc en te disant que tu en aurais tenu 5 min de plus."}${L < L0 ? ` Blocs raccourcis à ${L / 60} min pour tenir dans la séance.` : ""} Séance faite : dis si elle est réussie (tous les blocs finis sans baisse de puissance ni effort maximal), « Palier » dans « Changer » pour en prendre un autre. Réussie, la suivante passe au palier d'après ; sinon tu refais celui-ci. Si ta FC monte sans plateau jusqu'à près de ta FC max, baisse de 3 % et finis le bloc.${reps < n || L < L0 ? ` La séance est trop courte pour ${n} blocs de ${L0 / 60} min : allonge-la pour faire le palier complet.` : ""}${L >= 1200 ? vo2note : ""}`;
  } else if (type === "tempo") {  // lendemain de la séance clé (proposition du 20/10/2026) : zone 2, puis 3 × 8 min de tempo en fin de séance
    ramp(420, .5, .65, "Échauffement"); const M = T - used() - 300 - 3 * 480 - 2 * 180;   // blocs de 10 min au plus (25/11/2026) : 3 × 8 au lieu de 2 × 12
    if (M >= 120) st(M, .67, "Zone 2");
    for (let i = 0; i < 3; i++) { st(480, .83, `Tempo ${i + 1}/3`); if (i < 2) st(180, .6, "Souple"); }
    cool(clamp(T - used(), 120, 300)); title = "Endurance + 3 × 8' tempo";
    goal = "Zone 2 à 67 %, puis 3 blocs de 8 min à 83 % en fin de séance, quand les jambes sont déjà chargées : c'est ce qui prépare à tenir des watts au bout de 200 km. Effort 5/10, respiration appuyée mais régulière, cadence 85-95. Si la séance de la veille t'a vidé, garde seulement la zone 2.";
  } else if (type === "end") {  // Z2 de la proposition du 14/10/2026 : régulière, sans relances
    ramp(420, .5, .65, "Échauffement"); fill(300, .67, "Zone 2"); cool(300); title = `Endurance ${fmtMin(durMin)}`;
    goal = "Zone 2 régulière à 67 % (65-70 %), sans relances : la base aérobie qui soutient FTP et VO2max. Tu dois pouvoir parler en phrases complètes. Dehors, au cardio : environ 120 à 138 bpm, 142 au plus sur le plat, et ne cours pas après la FC dans les bosses courtes (elle réagit avec 30 à 90 s de retard).";
  } else if (type === "rec") {
    ramp(300, .45, .55, "Mise en route"); fill(240, .5, "Très facile"); cool(240); title = `Récupération ${fmtMin(durMin)}`; goal = "Faire tourner les jambes sans fatigue. Aucune intensité.";
  } else if (type === "long") {  // séance fondatrice S3 (proposée le 14/10, appliquée le 20/10/2026) : endurance au cardio, sans tempo
    const cap = Math.round(lthr() * .83), hr0 = cap - 5;
    ramp(900, .5, .65, "Mise en route"); fill(600, .65, "Zone 2 au cardio"); cool(600); title = `Sortie longue ${fmtMin(durMin)} au cardio`;
    goal = `La séance qui construit la tenue sur 250-300 km : tout en zone 2, au cardio et pas à la sensation. Sous ${hr0} bpm la première heure, puis jamais plus de ${cap} bpm, même si le groupe roule plus vite : laisse partir, ou reste dans les roues. Bosses : monte en souplesse, sans dépasser ${cap + 10} bpm. Mange dès la première heure, 60 à 90 g de sucre par heure, et 500 à 750 ml d'eau par heure. Repère : ton cardio ne doit pas monter de plus de 5 % à allure égale entre la première et la dernière heure.${durMin > 300 ? " Au-delà de 5 h : prévois au moins un arrêt pour remplir les bidons et acheter à manger (onglet Sortie, arrêts conseillés et carte Nutrition)." : ""}`;
  } else if (type === "grp") {
    ramp(900, .5, .65, "Mise en route"); free(Math.max(600, T - used() - 600), "Sortie de groupe"); cool(600); title = `Sortie de groupe ${fmtMin(durMin)}`;
    goal = "Ta séance dure de la semaine : elle remplace la séance VO2max. Prends des relais, suis les accélérations, mais roule à l'abri le reste du temps. Mange 60 g de sucre par heure. Le lendemain : endurance ou sortie longue au cardio, jamais une autre séance dure.";
  } else if (type === "longplus") {
    ramp(900, .5, .68, "Mise en route"); const L = [10, 12, 15][p] * 60;
    const mid = Math.round((T - 900 - 600 - 3 * L - 2 * 360) / 2); st(Math.max(600, mid), .68, "Endurance");
    for (let i = 0; i < 3; i++) { st(L, .95, `Bloc seuil ${i + 1}/3`); if (i < 2) st(360, .62, "Souple"); }
    fill(600, .68); cool(600); title = `Sortie longue ${fmtMin(durMin)} + 3 × ${L / 60}' seuil`; goal = `Ta deuxième séance clé de la semaine, intégrée à la sortie longue : 3 blocs de ${L / 60} min au seuil (zone 4 au cardio) au milieu de la sortie, sur une portion roulante.`;
  } else if (type === "test") {  // test de 20 min (proposition du 20/10/2026) : le test rampe surestimait ta FTP de 30 à 70 W
    ramp(600, .5, .75, "Échauffement progressif"); st(180, .9, "Montée"); st(120, .55, "Souple"); st(60, 1.1, "Ouverture"); st(240, .55, "Souple");
    free(1200, "TEST 20 MIN : le plus fort possible, régulier"); cool(600); title = "Test FTP 20 min";
    goal = `Le seul test qui mesure ce que tu tiens vraiment. À faire reposé (la veille facile), ventilateur à fond, en mode libre ou résistance (pas d'ERG) : le fichier laisse les 20 min libres. Pars à ta FTP actuelle les 5 premières minutes, monte un peu si ça tient, et vide-toi sur les 3 dernières. Ta FTP = ${Math.round(TEST_F * 100)} % de ta puissance moyenne sur les 20 min ; le Plan la lit tout seul après la séance.`;
  } else if (type === "testr") {  // protocole du test rampe Zwift (le même que tes 3 tests de calage) : 100 W, puis +20 W par minute, quelle que soit la FTP
    let F = FTP0; try { F = profile().ftp || FTP0; } catch (e) {}
    const w0 = RAMP.w0, n = Math.ceil((F * RAMP.top - w0) / RAMP.dw) + 1, wu = RAMP_WU[ph.wu] ? ph.wu : "z";
    if (wu === "z") ramp(300, .4, w0 / F, "Échauffement");
    else if (wu === "l") ramp(600, .45, .7, "Échauffement progressif");
    else if (wu === "a") { ramp(600, .45, .7, "Échauffement progressif"); st(60, 1, "Activation"); st(120, .5, "Souple"); st(60, 1, "Activation"); st(180, .45, "Souple"); }
    for (let i = 0; i < n; i++) st(60, (w0 + i * RAMP.dw) / F, "Rampe");
    cool(300); title = "Test rampe";
    goal = `Protocole du test rampe Zwift : ${wu === "n" ? "sans échauffement" : `échauffement ${RAMP_WU[wu].replace(" (comme Zwift)", "")}`}, puis paliers d'1 min à partir de ${w0} W, +${RAMP.dw} W chaque minute, jusqu'à ne plus tenir la puissance (en ERG, arrête quand la cadence s'effondre sous 70). Ta FTP = 75 % de ta meilleure minute, comme Zwift ; le Plan la lit après la séance. Pas le lendemain d'une grosse séance. Fais-le avec ce fichier ou la rampe de Zwift, pas avec la rampe intégrée de MyWhoosh (+6 % de la FTP par minute, 14 W pour toi) : le protocole ne serait plus celui de Zwift.`;
  } else if (type === "testc") {
    ramp(900, .5, .75, "Échauffement progressif"); st(60, 1.05, "Ouverture"); st(240, .55, "Récup");
    free(10, "SPRINT : 6 à 8 s à fond"); st(230, .5, "Récup"); free(10, "SPRINT : 6 à 8 s à fond"); st(300, .5, "Récup");
    free(60, "1 MIN à fond"); st(480, .5, "Récup"); free(300, "5 MIN à fond, régulier"); st(480, .5, "Récup");
    fill(300, .55, "Souple"); cool(300); title = "Test court : sprint, 1 min, 5 min"; goal = "Trois efforts maximaux pour ton profil de coureur (carte Progression) : 2 sprints, 1 min et 5 min à fond. En mode libre (pas ERG), sur un braquet moyen.";
  }
  for (let k = S.length - 1; k >= 0; k--) if (S[k].d < 10) S.splice(k, 1);
  // cohérence des rampes : l'échauffement monte jusqu'au niveau de la suite, le retour au calme part d'au plus bas que ce qui précède
  const first = S[0], next = S[1];
  if (first && next && first.lo !== first.hi && !next.free && next.lo < .75) { first.hi = next.lo; first.lo = Math.min(first.lo, Math.max(.35, next.lo - .12)); }
  const last = S[S.length - 1], prev = S[S.length - 2];
  if (last && prev && last.lo !== last.hi && !prev.free) { last.lo = Math.min(.65, prev.lo, prev.hi); last.hi = Math.min(last.hi, Math.max(.35, last.lo - .12)); }
  const tss = Math.round(S.reduce((a, s) => { const f = s.free ? (s.d <= 60 ? 1.3 : 1) : (s.lo + s.hi) / 2; return a + s.d / 3600 * f * f * 100; }, 0));
  return { title, goal, steps: S, tss, k: palier };
}

// ------------------------------------------------------------------ Export MyWhoosh (.zwo)
function zwo(b, date, prof) {
  const x = v => v.toFixed(3), esc2 = t => String(t).replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
  const lines = b.w.steps.map((st, i) => {
    if (st.free) return `    <FreeRide Duration="${st.d}" FlatRoad="1"/>`;
    if (st.lo !== st.hi) { const tag = i === 0 ? "Warmup" : i === b.w.steps.length - 1 ? "Cooldown" : "Ramp"; return `    <${tag} Duration="${st.d}" PowerLow="${x(st.lo)}" PowerHigh="${x(st.hi)}"/>`; }
    return `    <SteadyState Duration="${st.d}" Power="${x(st.lo)}"/>`;
  }).join("\n");
  return `<workout_file>\n  <author>Breizh Watts</author>\n  <name>${esc2(b.w.title)}</name>\n  <description>${esc2(b.w.goal + ` (FTP de référence : ${prof.ftp} W)`)}</description>\n  <sportType>bike</sportType>\n  <tags/>\n  <workout>\n${lines}\n  </workout>\n</workout_file>\n`;
}
const fileName = (b, date) => `${ymd(date)}_${b.w.title.replace(/[^A-Za-z0-9À-ÿ×' ]/g, "").replace(/[×' ]+/g, "-")}.zwo`;
function download(name, text) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/xml" })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function downloadAll(list, prof) {
  if (!window.JSZip) await new Promise((ok, ko) => { const sc = document.createElement("script"); sc.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"; sc.onload = ok; sc.onerror = ko; document.head.appendChild(sc); });
  const z = new JSZip(); list.forEach(it => z.file(fileName(it.bike, it.date), zwo(it.bike, it.date, prof)));
  const blob = await z.generateAsync({ type: "blob" }), a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `seances_${ymd(list[0].date)}.zip`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ------------------------------------------------------------------ Affichage d'une séance
function hrRange(f, prof) {
  const z = prof.hrZones, zi = Math.min(4, zoneOf(f)), fl = z && z.floors;
  if (!fl || fl.some(v => v == null)) return null;
  const lo = fl[zi], hi = zi < 4 ? fl[zi + 1] - 1 : (z.max || fl[4] + 15);
  return `${lo}-${hi} bpm`;
}
function profileSvg(steps) {
  const T = steps.reduce((a, s) => a + s.d, 0), W = 600, H = 70; let x = 0, out = "";
  steps.forEach(s => { const w = s.d / T * W, f = s.free ? 1.05 : Math.max(s.lo, s.hi), col = ZONES[zoneOf(f)][2];
    if (s.lo !== s.hi && !s.free) { const y1 = H - Math.min(1.4, s.lo) / 1.4 * H, y2 = H - Math.min(1.4, s.hi) / 1.4 * H; out += `<path d="M${x},${H}L${x},${y1}L${x + w},${y2}L${x + w},${H}Z" fill="${ZONES[zoneOf((s.lo + s.hi) / 2)][2]}"/>`; }
    else { const h = Math.min(1.4, f) / 1.4 * H; out += `<rect x="${x}" y="${H - h}" width="${Math.max(.5, w - .4)}" height="${h}" fill="${col}" ${s.free ? 'opacity=".55"' : ""}/>`; }
    x += w; });
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="wprof" role="img" aria-label="Profil de la séance">${out}<line x1="0" x2="${W}" y1="${H - 1 / 1.4 * H}" y2="${H - 1 / 1.4 * H}" stroke="currentColor" stroke-dasharray="4 4" opacity=".35"/></svg>`;
}
// Semaine en une bande (design v2, 10/11/2026) : un mini-profil par jour (vélo puis course), coloré par zone comme profileSvg ;
// largeur proportionnelle à la durée (la plus longue journée de la semaine remplit sa case), jour en cours entouré
function weekStrip(W, mode = "all") {
  const lvl = s => s.free ? 1.05 : s.v != null ? s.v : Math.max(s.lo, s.hi);
  const sess = it => [mode !== "run" && it.bike, mode !== "bike" && it.run].filter(x => x && x.w && x.w.steps && x.w.steps.length);
  const dur = it => sess(it).reduce((a, x) => a + x.w.steps.reduce((b, s) => b + s.d, 0), 0), maxT = Math.max(1, ...W.items.map(dur));
  const cells = W.items.map(it => {
    const L = sess(it), T = dur(it), Wd = 100, H = 36; let x = 0, out = "";
    L.forEach(ses => ses.w.steps.forEach(s => { const w = s.d / maxT * Wd, f = Math.min(1.4, lvl(s)), h = Math.max(3, f / 1.4 * H);
      out += `<rect x="${x.toFixed(2)}" y="${(H - h).toFixed(1)}" width="${Math.max(.4, w - .3).toFixed(2)}" height="${h.toFixed(1)}" fill="${ZONES[zoneOf(lvl(s))][2]}"/>`; x += w; }));
    const now = W.isCur && it.day === W.td, b = (mode !== "run" && it.bike) || (mode !== "bike" && it.run), done = L.length && L.every(x => x.st === "done"), miss = L.some(x => x.st === "missed");
    const xr = !b && mode === "run" && it.extra.some(a => Charge.RUN_TYPES.has(a.t)), lab = b ? TYPES[b.t].l : xr ? "✓ course" : it.muscu && mode !== "run" ? "muscu" : "repos";
    const svg = T ? `<svg viewBox="0 0 ${Wd} ${H}" preserveAspectRatio="none" aria-hidden="true">${out}</svg>` : "";
    const tip = `${DAYN[it.day]} : ${L.length ? L.map(x => `${x.w.title} (${fmtMin(Math.round(x.w.steps.reduce((a, s) => a + s.d, 0) / 60))})`).join(" + ") : lab}${done ? ", faite" : miss ? ", non faite" : ""}`;
    const inner = `<span class="wsd">${DAYN[it.day].slice(0, 3)}</span><span class="wsc${miss ? " miss" : ""}">${svg}</span><span class="wsl">${done ? "✓ " : ""}${esc(lab)}</span>`;
    return b ? `<button class="wscell${now ? " now" : ""}" data-open="${ymd(it.date)}${b === it.bike ? "" : ":r"}" title="${esc(tip)}" aria-label="${esc(tip)}">${inner}</button>` : `<div class="wscell${now ? " now" : ""}" title="${esc(tip)}">${inner}</div>`;
  }).join("");
  return `<div class="wstrip" role="group" aria-label="La semaine en un coup d'œil">${cells}</div>`;
}
function cleanDur(d) { return d < 60 ? `${d} s` : fmtMin(Math.round(d / 60)); }
function stepsTable(b, prof) {
  const st = b.w.steps, same = (a, c) => a && c && a.d === c.d && a.lo === c.lo && a.hi === c.hi && !!a.free === !!c.free;
  const base = l => l.split(/ \d/)[0];
  const rows = []; let i = 0;
  while (i < st.length) {
    if (st[i].label === "Rampe") { let j = i; while (j < st.length && st[j].label === "Rampe") j++; rows.push({ ramp: st.slice(i, j) }); i = j; continue; }
    if (i + 3 < st.length && same(st[i], st[i + 2]) && same(st[i + 1], st[i + 3])) {
      let k = 1; while (i + 2 * k + 1 < st.length && same(st[i], st[i + 2 * k]) && same(st[i + 1], st[i + 2 * k + 1])) k++;
      let reps = k, j = i + 2 * k; if (same(st[j], st[i])) { reps++; j++; }
      rows.push({ on: st[i], off: st[i + 1], reps }); i = j;
    } else { rows.push({ on: st[i] }); i++; }
  }
  const out = b.place === "out";
  const tgt = x => { const f = (x.lo + x.hi) / 2;
    if (x.free) return out ? "à fond, régulier" : "libre : à fond";
    if (out) return `${hrRange(f, prof) ? hrRange(f, prof) + " · " : ""}RPE ${RPE[Math.min(5, zoneOf(f))]}`;
    return (x.lo === x.hi ? `${W5(x.lo * prof.ftp)} W` : `${W5(x.lo * prof.ftp)} → ${W5(x.hi * prof.ftp)} W`) + ` <small>${Math.round(x.lo * 100)}${x.lo !== x.hi ? "-" + Math.round(x.hi * 100) : ""} %</small>`; };
  const dot = x => `<i style="background:${ZONES[zoneOf(x.free ? 1.02 : Math.max(x.lo, x.hi))][2]}"></i>`;
  const rampRow = L => `<tr><td>${dot({ lo: 1.2, hi: 1.2 })}${L.length} × 1 min</td><td>Rampe<small>+${W5((L[1] ? L[1].lo - L[0].lo : 0) * prof.ftp)} W par minute, jusqu'à ne plus tenir</small></td><td class="tg">${W5(L[0].lo * prof.ftp)} → ${W5(L[L.length - 1].lo * prof.ftp)} W</td></tr>`;
  return `<table class="steps"><tbody>${rows.map(r => r.ramp ? rampRow(r.ramp) : r.off
    ? (o => `<tr><td>${dot(r.on)}${r.reps} × ${cleanDur(r.on.d)}</td><td>${base(r.on.label)}<small>${o === "récup" ? `récup ${cleanDur(r.off.d)}` : `${cleanDur(r.off.d)} de ${o}`} entre chaque</small></td><td class="tg">${tgt(r.on)}<small>${o} : ${out ? (o === "récup" ? "très facile" : "même effort, cadence haute") : W5(r.off.lo * prof.ftp) + " W"}</small></td></tr>`)(/r[ée]cup|souple|entre/i.test(r.off.label) ? "récup" : base(r.off.label).toLowerCase())
    : `<tr><td>${dot(r.on)}${cleanDur(r.on.d)}</td><td>${base(r.on.label)}</td><td class="tg">${tgt(r.on)}</td></tr>`).join("")}</tbody></table>`;
}
// ------------------------------------------------------------------ Affichage de l'onglet
const PS = { mon: null, open: {}, avail: false, goalEdit: false, W: null, Wc: null, past: false, pgAll: false, sub: null };
// sous-onglets du Plan (demande de Nathan du 29/11/2026) : Synthèse (la journée et la semaine, vélo et course mêlés), Vélo seul, CAP seule.
// Choix gardé sur l'appareil (planSub, non synchronisé), Synthèse par défaut.
const SUBS = [["synthese", "Synthèse"], ["velo", "Vélo"], ["cap", "CAP"]];
const subGet = () => { if (PS.sub) return PS.sub; let v = null; try { v = localStorage.getItem("planSub"); } catch (e) {} return PS.sub = SUBS.some(x => x[0] === v) ? v : "synthese"; };
const subSet = v => { PS.sub = v; try { localStorage.setItem("planSub", v); } catch (e) {} };
function weekTarget() { const t = new Date(), mon = mondayOf(t); return (t.getDay() === 0 || t.getDay() === 6) ? addDays(mon, 7) : mon; }
function toast(t) { const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 4000); }
const placeL = p => p === "mw" ? "MyWhoosh" : "dehors";

function renderHead(prof, form, ready, ph, c) {
  const G = c.goal, end = parseYmd(G.date), weeksLeft = Math.max(1, Math.round((end - new Date()) / (7 * 864e5)));
  const ftp0 = (prof.ftpHist && prof.ftpHist.length ? prof.ftpHist[0][1] : prof.ftp) || prof.ftp;
  const need = G.ftp - prof.ftp, perW = need / weeksLeft;
  const vo2 = prof.vo2 && prof.vo2.length ? prof.vo2[prof.vo2.length - 1][1] : null, vo2first = prof.vo2 && prof.vo2.length ? prof.vo2[0][1] : null;
  const over = ymd(new Date()) > G.date, plan27 = !!(window.Objectifs && Objectifs.next().length);   // objectif daté passé : le plan suit les objectifs 2027
  const pct = (v, a, b) => clamp((v - a) / (b - a || 1) * 100, 0, 100);
  const verdict = need <= 0 ? "objectif atteint" : perW <= 1.2 ? "rythme réaliste" : perW <= 2.5 ? "ambitieux mais jouable" : "très ambitieux";
  const r = ready.today ?? ready.last, rc = r == null ? "var(--muted)" : r >= 75 ? "var(--good)" : r >= 55 ? "var(--info)" : r >= 40 ? "var(--warn)" : "var(--bad)";
  const tsbTxt = form.tsb > 5 ? "frais" : form.tsb > -10 ? "équilibré" : form.tsb > -25 ? "chargé" : "très chargé";
  const until = end.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const goalH = `
  <section class="card hud span12 goalcard">
    <div class="gc">
      <div class="g"><div class="gl">FTP <small>· touche le chiffre pour la changer</small></div><div class="gv"><input id="pFtp" type="number" min="80" max="600" step="1" value="${prof.ftp}" aria-label="FTP en watts" title="Changer ta FTP" style="width:${String(prof.ftp).length * .46 + .08}em"><span>W</span><span class="arrow">→ ${G.ftp} W</span></div>
        <div class="pbar"><div style="width:${pct(prof.ftp, Math.min(ftp0, prof.ftp) - 20, G.ftp)}%"></div></div>
        <div class="gs">${over ? `visé pour le ${until} : ${need > 0 ? `il manquait ${need} W` : "atteint"}` : need > 0 ? `encore <b>+${need} W</b> en ${weeksLeft} semaine${weeksLeft > 1 ? "s" : ""}, soit +${perW.toFixed(1).replace(".", ",")} W/sem · ${verdict}` : "objectif atteint"} · source : ${prof.ftpSrc}${prof.det && prof.det.ftp > prof.ftp ? ` · <b>détectée : ${prof.det.ftp} W</b> (${prof.det.l} à ${prof.det.w} W)` : ""}</div></div>
      <div class="g"><div class="gl">VO2max (Garmin)</div><div class="gv"><b>${vo2 != null ? String(vo2).replace(".", ",") : "–"}</b><span class="arrow">→ ${String(G.vo2).replace(".", ",")}</span></div>
        <div class="pbar"><div style="width:${vo2 != null ? pct(vo2, Math.min(vo2first || vo2, vo2) - 3, G.vo2) : 0}%"></div></div>
        <div class="gs">${vo2 != null ? `${vo2first != null && vo2first !== vo2 ? `${vo2 > vo2first ? "+" : ""}${(vo2 - vo2first).toFixed(1).replace(".", ",")} depuis janvier · ` : ""}encore ${Math.max(0, G.vo2 - vo2).toFixed(1).replace(".", ",")} à prendre` : "pas encore de valeur Garmin"}</div></div>
    </div>
    <div class="gedit">${PS.goalEdit ? `<form id="pGoalF"><label>FTP visée <input type="number" id="gFtp" min="100" max="600" value="${G.ftp}"> W</label><label>VO2max visée <input type="number" id="gVo2" min="30" max="90" step="0.5" value="${G.vo2}"></label><label>Pour le <input type="date" id="gDate" value="${G.date}" min="${ymd(addDays(new Date(), 14))}"></label><button class="btn2 primary">Enregistrer</button><button type="button" class="btn2 ghost" id="gCancel">Annuler</button></form>`
      : `<span>${over ? `Objectif du ${until} terminé${plan27 ? " : le plan suit tes objectifs 2027, la FTP se reteste en semaine allégée" : ""}` : `Objectif au ${until}`}</span><button class="lnk" id="gEdit">Modifier</button>`}</div>
  </section>`;
  const formH = `<section class="card span12 formc">
    <div class="formrow">
      <div class="fi"><div class="l">Récupération</div><div class="v" style="color:${rc}">${r ?? "–"}<small>/100</small></div><div class="s">${ready.today == null && r != null ? "dernier score connu" : ready.avg3 != null ? `moy. 3 j : ${Math.round(ready.avg3)}` : "onglet Récup"}</div></div>
      <div class="fi"><div class="l">Forme (fraîcheur)</div><div class="v">${form.tsb >= 0 ? "+" : ""}${Math.round(form.tsb)}</div><div class="s">${tsbTxt} · fond ${Math.round(form.ctl)} / fatigue ${Math.round(form.atl)}</div></div>
      <div class="fi"><div class="l">7 derniers jours</div><div class="v">${Math.round(form.km7)}<small> km</small></div><div class="s">${form.n7} séance${form.n7 > 1 ? "s" : ""}${form.c7 ? ` + ${form.c7} trajet${form.c7 > 1 ? "s" : ""}` : ""} · ${form.h7.toFixed(1).replace(".", ",")} h</div></div>
      <div class="fi"><div class="l">Dernière séance dure</div><div class="v sm">${form.lastHard == null ? "–" : form.lastHard === 0 ? "aujourd'hui" : form.lastHard === 1 ? "hier" : `il y a ${form.lastHard} j`}</div><div class="s">intensité ou effet aérobie élevé</div></div>
      <div class="fi wide"><div class="l">Cycle d'entraînement</div><div class="v sm">${ph.cyc ? ph.cyc : (ph.final ? "Semaine finale" : ph.out ? "Hors plan" : `Bloc ${ph.block} · semaine ${ph.wk}/4`) + (ph.deload && !ph.final ? " (allégée)" : "")}</div><div class="s">${esc(ph.focus)}</div></div>
    </div>
  </section>`;
  return { goal: goalH, form: formH };
}

function bikeStatus(b) {
  if (b.st === "done") return `<span class="stg ok">faite ✓</span>`;
  if (b.st === "missed") return `<span class="stg ko">${b.movedTo != null ? `déplacée à ${dl(b.movedTo)}` : "non faite"}</span>`;
  if (b.moved != null) return `<span class="stg mv">vient de ${dl(b.moved)}</span>`;
  if (b.changed) return `<span class="stg mv">allégée</span>`;
  if (b.added) return `<span class="stg">ajoutée</span>`;
  if (b.own) return `<span class="stg">modifiée</span>`;
  return "";
}
function doneSummary(acts) { const a = acts[0], km = acts.reduce((s, x) => s + x.km, 0), mt = acts.reduce((s, x) => s + x.mt, 0); return `${isIndoor(a) ? (a.w ? `${a.w} W · ` : "") : `${nf(km)} km · `}${fmtMin(Math.round(mt / 60))}`; }
function runStatus(r) {
  if (r.st === "done") return `<span class="stg ok">faite ✓</span>`;
  if (r.sug) return r.key ? `<span class="stg${r.loose ? " mv" : ""}">séance clé${r.loose ? ", vélo dur à côté" : ""}</span>` : "";
  if (r.st === "missed") return `<span class="stg ko">${r.movedTo != null ? `déplacée à ${dl(r.movedTo)}` : "non faite"}</span>`;
  if (r.moved != null) return `<span class="stg mv">vient de ${dl(r.moved)}</span>`;
  if (r.changed) return `<span class="stg mv">allégée</span>`;
  return r.added ? `<span class="stg">ajoutée</span>` : r.own ? `<span class="stg">modifiée</span>` : "";
}
function runDone(acts) { const km = acts.reduce((s, x) => s + x.km, 0), mt = acts.reduce((s, x) => s + x.mt, 0); return `${nf(km, 1)} km · ${fmtMin(Math.round(mt / 60))}${km > 0 ? ` · ${fmtPace(mt / km)} /km` : ""}`; }
function runTable(w) {
  const col = v => RZ[RZ.findIndex(z => v < z[0])][1];
  const tg = s => s.plo ? `${fmtPace(s.plo)}-${fmtPace(s.phi)} /km` : s.pace ? `${fmtPace(s.pace)} /km` : "à l'effort";
  return `<table class="steps"><tbody>${w.steps.map(s => `<tr><td><i style="background:${col(s.v)}"></i>${s.n ? `${s.n} × ${cleanDur(s.on)}` : cleanDur(s.d)}</td><td>${esc(s.label)}${s.sub ? `<small>${esc(s.sub)}</small>` : ""}</td><td class="tg">${tg(s)}<small>${esc(s.rpe)}</small></td></tr>`).join("")}</tbody></table>`;
}
const editable = (W, it) => W.td < 0 || it.day >= W.td;   // jour à venir (ou aujourd'hui)
const addRunBtn = it => `<button class="wadd" data-addrun="${ymd(it.date)}" title="Ajouter une course ce jour-là, même avec du vélo ou de la muscu">+ course</button>`;
// séance clé course : palier fait (« Réussi / À refaire »), comme le programme FTP du vélo
function runPal(it) {
  const r = it.run, L = LAD(r.t); if (!L || r.st !== "done") return "";
  const d = ymd(it.date), e = palLog().find(x => x.d === d && x.t === r.t), k = e ? e.k : r.w.k, N = L.length;
  return `<p class="sg">Palier #${k + 1} fait. ${e ? `${e.ok ? `<b>Réussi ✓</b>${k < N - 1 ? ` : la prochaine passe au #${k + 2}.` : " : dernier palier."}` : "<b>À refaire</b> : la prochaine reprend ce palier."} <button class="lnk" data-pal="${d}:${r.t}:${k}:x">Changer</button>`
    : `Toutes les répétitions tenues à l'allure (ou à l'effort), sans finir à bloc ni douleur au tibia ? <button class="btn2 primary" data-pal="${d}:${r.t}:${k}:1">Réussi</button> <button class="btn2" data-pal="${d}:${r.t}:${k}:0">À refaire</button>`}</p>`;
}
// course structurée : état côté Garmin (ajoutée à la main : elle part sur la montre comme la séance clé de la semaine) et son fichier .fit
function runWatch(it) {
  const r = it.run; if (!r.w.spec || r.st !== "plan") return "";
  const id = r.own ? "own:" + ymd(it.date) : r.key ? ymd(mondayOf(it.date)) : null;
  const st = id && window.Seances && ymd(it.date) >= ymd(new Date()) ? Seances.status(id, r.w.spec) : null;
  const on = st && st.k === "ok" ? (st.date === ymd(it.date) ? "Sur ta montre comme séance du jour" + (st.date === ymd(new Date()) ? ", aujourd'hui." : ` le ${st.date.slice(8)}/${st.date.slice(5, 7)}.`) : `Sur ta montre le ${st.date.slice(8)}/${st.date.slice(5, 7)} : elle passe à ce jour-ci au prochain passage du workflow.`) : null;
  return `<div class="kwline">${st ? `<p class="note">${esc(on || st.txt)}</p>` : ""}<button class="btn2" data-kfitd="${ymd(it.date)}">Fichier pour la montre (.fit)</button></div>`;
}
function runDetail(W, it) {
  const r = it.run;
  let h = `<p class="sg">${esc(r.w.goal)}</p>${runTable(r.w)}<p class="note">≈ ${nf(r.w.km, 1)} km, charge ≈ ${r.w.tss}. Allures de Daniels d'après ton seuil (${fmtPace(r.w.thr)} /km).${r.sug ? ` ${r.key ? `Séance clé de la semaine, placée ce jour-là d'après ton vélo et ta forme${r.loose ? " (pas de jour sans séance dure du vélo à côté : vas-y à la sensation)" : ""}.` : "Sortie de ton palier, placée là d'après ton vélo et ta forme."} Le Plan la recale chaque jour d'après ce que tu fais.` : ""}${r.w.cut ? ` ${esc(r.w.cut.charAt(0).toUpperCase() + r.w.cut.slice(1))}.` : ""}${r.rep ? ` Remplace : ${TYPES[r.rep.t].l.toLowerCase()} de ${fmtMin(r.rep.dur)} au vélo.` : ""}</p>`;
  h += runPal(it) + runWatch(it);
  if (r.st === "done" && r.acts) h += `<div class="ddone">${r.acts.map(a => `<button class="btn2 primary" data-bilan="${a.id}">Bilan : ${esc(a.n)}</button>`).join("")}</div>`;
  if (r.st === "plan" && editable(W, it)) {
    const opt = (v, cur, l) => `<option value="${v}" ${String(v) === String(cur) ? "selected" : ""}>${l}</option>`, durs = RUN_OWN_DURS.includes(r.dur) ? RUN_OWN_DURS : RUN_OWN_DURS.concat(r.dur).sort((a, b) => a - b);
    h += `<div class="dmod" data-date="${ymd(it.date)}"><span>Changer :</span><select data-ovr="t" aria-label="Type de course">${Object.entries(TYPES).filter(([, t]) => t.sport === "run").map(([k, t]) => opt(k, r.t, t.l)).join("")}</select>
      ${LAD(r.t) ? `<select data-ovr="k" aria-label="Palier">${LAD(r.t).map((_, k) => { const e = palLog().filter(x => x.t === r.t && x.k === k).sort((a, c) => a.d < c.d ? -1 : 1).pop();
        return opt(k, r.w.k, Seances.stepL(r.t, k) + (e ? (e.ok ? ` ✓ ${dShort(parseYmd(e.d))}` : ` · à refaire (${dShort(parseYmd(e.d))})`) : "")); }).join("")}</select>` : ""}
      <select data-ovr="dur" aria-label="Durée de la course">${durs.map(d => opt(d, r.dur, fmtMin(d))).join("")}</select>
      <button class="lnk" data-ovrdel="1"${r.sug ? ` title="La sortie passe à un autre jour possible"` : ""}>${r.sug ? "Pas ce jour-là" : "Retirer cette course"}</button>${r.own && !r.added ? `<button class="lnk" data-ovrreset="1">Revenir au plan</button>` : ""}</div>`;
  }
  return `<div class="wdet" data-d="${it.day}" data-r="1">${h}</div>`;
}
// jour à venir : un seul menu « + ajouter » (vélo, course, muscu du matin) au lieu de trois boutons par jour
function addMenu(W, it, mode, b, rn) {
  if (!W || !editable(W, it)) return "";
  const o = [];
  if (mode !== "run" && !b && !it.bikeOff) o.push(`<option value="bike">Séance vélo</option>`);
  if (mode !== "bike" && !rn) o.push(`<option value="run">Course</option>`);
  if (mode !== "run" && !it.muscu && !it.muscuExtra && !it.mnone) o.push(`<optgroup label="Muscu le matin">${MORDER.map(s => `<option value="m:${s}">${MUSCU[s].l}</option>`).join("")}</optgroup>`);
  return o.length ? `<label class="wadd wplus" title="Ajouter une séance ce jour-là : le reste de la semaine ne bouge pas (la muscu, elle, se recale autour)"><select data-add="${ymd(it.date)}" aria-label="Ajouter une séance ce jour-là"><option value="" selected>+ ajouter</option>${o.join("")}</select></label>` : "";
}
// matin à venir sans muscu : menu pour en mettre une (la semaine se recalcule autour)
function muscuAdd(W, it) {
  if (!W || !editable(W, it) || it.muscuExtra) return "";
  return `<label class="mchip plan add${it.mnone ? " own" : ""}" title="Ajoute une séance de muscu ce matin : le reste de la semaine se recalcule autour."><select data-mov="${ymd(it.date)}" aria-label="Ajouter une séance de muscu"><option value="" selected>${it.mnone ? "Pas de muscu" : "+ muscu"}</option>${MORDER.map(s => `<option value="${s}">${MUSCU[s].l}</option>`).join("")}${it.mnone ? `<option value="plan">↺ choix du plan</option>` : ""}</select>${it.mnone ? "<small>choisi</small>" : ""}</label>`;
}
function muscuChip(it, W) {
  const m = it.muscu, M = MUSCU[m.s];
  // séance à venir : on peut en changer avant de la faire, la semaine se recalcule autour (planOv[jour].m)
  if (W && m.st === "plan" && m.moved == null && editable(W, it)) return `<label class="mchip plan${m.own ? " own" : ""}" title="Change la séance : le reste de la semaine se recalcule autour."><select data-mov="${ymd(it.date)}" aria-label="Séance de muscu prévue">${MORDER.map(s => `<option value="${s}" ${s === m.s ? "selected" : ""}>${MUSCU[s].l}</option>`).join("")}<option value="none">Pas de muscu</option>${m.own ? `<option value="">↺ choix du plan</option>` : ""}</select><small>${m.own ? "choisie" : M.d}</small></label>`;
  if (m.st === "done" && m.act) return `<label class="mchip done" title="Séance faite (Garmin). Change l'étiquette si ce n'était pas celle-ci."><b>✓</b><select data-mlbl="${m.act.id}" aria-label="Séance de muscu faite">${MORDER.map(s => `<option value="${s}" ${s === m.s ? "selected" : ""}>${MUSCU[s].l}</option>`).join("")}</select></label>`;
  const sub = m.st === "missed" ? "non faite" : m.st === "swapped" ? "faite un autre jour" : m.moved != null ? `reportée de ${dl(m.moved)}` : M.d;
  return `<span class="mchip ${m.st}${m.moved != null ? " moved" : ""}"><b>${M.l}</b><small>${sub}</small></span>`;
}
function renderDay(W, ready) {
  if (W.td < 0 || W.td > 6) return "";
  const it = W.items[W.td], b = it.bike, r = ready.today;
  const morning = it.muscu ? muscuChip(it, W) : it.muscuExtra ? `<span class="mchip done"><b>✓ Muscu</b><small>en plus</small></span>` : muscuAdd(W, it) || `<span class="dnone">Pas de muscu</span>`;
  const rn = it.run, runBtn = rn ? `<button class="dbk" data-open="${ymd(it.date)}:r" style="--tc:${TYPES[rn.t].c}"><span class="badge">${TYPES[rn.t].l}</span><span class="dbt">${esc(rn.w.title)}</span><small>${rn.st === "done" ? runDone(rn.acts) : `${nf(rn.w.km, rn.km || rn.trail ? 0 : 1)} km · ${rn.km || rn.trail ? "≈ " : ""}${fmtMin(rn.dur)}${rn.sug ? " · quand tu veux" : ""}${rn.cool ? " · très facile" : ""} · ≈ ${nf(rn.w.km, 1)} km · ≈ ${rn.w.tss} de charge`}</small>${runStatus(rn)}</button>` : "";
  const evening = b ? `<button class="dbk" data-open="${ymd(it.date)}" style="--tc:${TYPES[b.t].c}"><span class="badge">${TYPES[b.t].l}</span><span class="dbt">${esc(b.w.title)}</span><small>${b.st === "done" ? doneSummary(b.acts) : `${fmtMin(b.dur)} · ${placeL(b.place)} · ≈ ${b.w.tss} de charge`}</small>${bikeStatus(b)}</button>`
    : rn && rn.slot === "alt" && !rn.sug ? runBtn : it.extra.length ? `<span class="dnone">Repos prévu · ${it.extra.length} sortie faite</span>` : `<span class="dnone">Repos vélo</span>`;
  const undoN = (store2.get("planUndo:" + ymd(W.mon)) || []).length;
  const last = rides().filter(isTraining).slice(-1)[0];
  return `<section class="card span6 dayc" id="pDay"><h2>Aujourd'hui <small>${new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}${r != null ? ` · récup ${r}/100` : ""}</small></h2>
    <div class="drow"><span class="dk">Matin</span><div>${morning}</div></div>
    ${rn && (rn.slot === "add" || rn.sug) ? `<div class="drow"><span class="dk">${rn.sug ? "Course" : "Midi"}</span><div>${runBtn}</div></div>` : !rn ? `<div class="drow"><span class="dk">Course</span><div>${W.runPlan && W.runPlan.todayWhy ? `<span class="dnone">${W.runPlan.todayNo.charAt(0).toUpperCase() + W.runPlan.todayNo.slice(1)} (${esc(W.runPlan.todayWhy)})</span> ` : ""}${addRunBtn(it)}</div></div>` : ""}
    <div class="drow"><span class="dk">${b && isLong(b.t) ? "Sortie" : "Soir"}</span><div>${evening}</div></div>
    ${W.changes.length ? `<div class="chgh">Ajustements de la semaine</div><ul class="chg">${W.changes.map(x => `<li>${esc(x.text)}${x.id ? ` <button class="lnk" data-undo="${esc(x.id)}">Annuler</button>` : ""}</li>`).join("")}</ul>` : ""}
    ${undoN ? `<button class="lnk small" id="pRedo">Rétablir ${undoN > 1 ? `les ${undoN} ajustements annulés` : "l'ajustement annulé"}</button>` : ""}
    ${last ? `<div class="dlast"><button class="lnk" data-bilan="${last.id}">Bilan de ta dernière séance : ${esc(last.n)} (${dShort(last.dt)})</button></div>` : ""}
  </section>`;
}
function detailHtml(W, it, prof) {
  const b = it.bike; if (!b) return "";
  let h = `${profileSvg(b.w.steps)}<p class="sg">${b.w.goal}</p>`;
  if (STEPS[b.t] && b.st === "done") { const d = ymd(it.date), e = palLog().find(x => x.d === d && x.t === b.t), k = e ? e.k : b.w.k, N = STEPS[b.t].length;
    h += `<p class="sg">Palier #${k + 1} fait. ${e ? `${e.ok ? `<b>Réussi ✓</b>${k < N - 1 ? ` : la prochaine séance passe au #${k + 2}.` : " : dernier palier."}` : "<b>À refaire</b> : la prochaine séance reprend ce palier."} <button class="lnk" data-pal="${d}:${b.t}:${k}:x">Changer</button>`
      : `Tous les blocs finis sans baisse de puissance ni effort maximal ? <button class="btn2 primary" data-pal="${d}:${b.t}:${k}:1">Réussi</button> <button class="btn2" data-pal="${d}:${b.t}:${k}:0">À refaire</button>`}</p>`; }
  h += stepsTable(b, prof);
  if (b.st !== "done") h += b.place === "mw" ? `<button class="btn2 dl" data-dl="${it.day}">Télécharger pour MyWhoosh (.zwo)</button>`
    : `<div class="outnote">${b.t === "grp" || b.t === "long" ? "Sans capteur de puissance, c'est le cardio qui pilote : les repères sont dans le texte ci-dessus." : /^vo2/.test(b.t) ? "Sans capteur de puissance, pilote les intervalles courts à la sensation : le cœur met 1 à 2 min à monter." : "Garde un œil sur le cardio : il dérive un peu à la chaleur et en fin de sortie."}</div>`;
  if (b.st === "done" && b.acts) h += `<div class="ddone">${b.acts.map(a => `<button class="btn2 primary" data-bilan="${a.id}">Bilan : ${esc(a.n)}</button>`).join("")}</div>`;
  if (b.st === "done" && b.acts && b.t === "test") {  // les séances MyWhoosh arrivent sur Garmin sans le nom du test : on lit le meilleur 20 min
    const w = Math.max(0, ...b.acts.map(a => (a.pc && a.pc["1200"]) || 0)), f = Math.round(w * TEST_F);
    if (w) h += `<p class="sg">Test 20 min : ${w} W de moyenne → <b>FTP ≈ ${f} W</b> (${Math.round(TEST_F * 100)} %).${f !== prof.ftp ? ` <button class="btn2" data-setftp="${f}">Utiliser ${f} W comme FTP</button>` : " C'est ta FTP actuelle."}</p>`;
  }
  if (b.st === "done" && b.acts && b.t === "testr") {  // meilleure minute de la séance × ton facteur (rampFactor), sans compter ce test dans le calage
    const best = b.acts.reduce((m, a) => (a.pc && a.pc["60"] || 0) > (m && m.pc["60"] || 0) ? a : m, null), w = best ? best.pc["60"] : 0;
    if (w) { const rf = rampFactor(rides(), new Set(b.acts.map(a => a.id))), f = Math.round(w * RAMP.std), d = f - prof.ftp;
      h += `<p class="sg">Test rampe : meilleure minute ${w} W → <b>FTP ${f} W</b> (75 %, calcul de Zwift), ${d ? `${d > 0 ? "+" : "−"}${Math.abs(d)} W par rapport à ta FTP actuelle (${prof.ftp} W)` : "comme ta FTP actuelle"}.${f !== prof.ftp ? ` <button class="btn2" data-setftp="${f}">Utiliser ${f} W comme FTP</button>` : ""}</p>`
        + (rf.n ? `<p class="note">Pour en discuter : sur tes ${rf.n} rampe${rf.n > 1 ? "s" : ""} précédente${rf.n > 1 ? "s" : ""}, ta FTP mesurée en 20 min ou 1 h valait ${Math.round(rf.f * 100)} % de la meilleure minute, ce qui ferait ${W5(w * rf.f)} W ici.</p>` : ""); }
  }
  const opt = (v, cur, l) => `<option value="${v}" ${String(v) === String(cur) ? "selected" : ""}>${l}</option>`;
  const palOpts = sel => STEPS[b.t].map((_, k) => { const L = palLog().filter(x => x.t === b.t && x.k === k).sort((a, c) => a.d < c.d ? -1 : 1), e = L[L.length - 1];
    return opt(k, sel, stepL(b.t, k) + (e ? (e.ok ? ` ✓ ${dShort(parseYmd(e.d))}` : ` · à refaire (${dShort(parseYmd(e.d))})`) : "")); }).join("");
  // séance faite : on peut dire laquelle on a vraiment faite (bilan, palier « Réussi / À refaire ») ; le reste du plan ne bouge pas
  if (b.st === "done") h += `<div class="dmod"><span>Séance faite :</span><select data-ov="ft" aria-label="Séance vraiment faite">${Object.entries(TYPES).filter(([k, t]) => !t.sport && (!t.old || k === b.t)).map(([k, t]) => opt(k, b.t, t.l)).join("")}</select>
${b.relab && STEPS[b.t] ? `<select data-ov="fk" aria-label="Palier fait">${palOpts(b.w.k)}</select>` : ""}${b.relab ? `<button class="lnk" data-ovfreset="1">Revenir à la séance prévue</button>` : ""}</div>`;
  if (b.st === "plan" && (W.td < 0 || it.day >= W.td)) {
    h += `<div class="dmod"><span>Changer :</span><select data-ov="t" aria-label="Type">${Object.entries(TYPES).filter(([k, t]) => !t.sport && (!t.old || k === b.t)).map(([k, t]) => opt(k, b.t, t.l)).join("")}</select>
${STEPS[b.t] ? `<select data-ov="k" aria-label="Palier">${palOpts(b.w.k)}</select>` : ""}${b.t === "testr" ? `<select data-ov="wu" aria-label="Échauffement">${Object.entries(RAMP_WU).map(([k, l]) => opt(k, b.wu || "z", "Échauffement : " + l)).join("")}</select>` : ""}
      <select data-ov="dur" aria-label="Durée">${DURS.map(d => opt(d, b.dur, fmtMin(d))).join("")}</select><select data-ov="place" aria-label="Lieu">${opt("mw", b.place, "MyWhoosh")}${opt("out", b.place, "Dehors")}</select>
      ${b.own && !b.added ? `<button class="lnk" data-ovreset="1">Revenir au plan</button>` : ""}<button class="lnk" data-ovbdel="1">${b.added ? "Retirer cette séance" : "Supprimer cette séance"}</button></div>`;
  }
  return `<div class="wdet" data-d="${it.day}">${h}</div>`;
}
// phrase-réponse de « Ta semaine course » : aujourd'hui (et pourquoi pas de séance clé), la séance clé, les footings qui restent, le palier
function runAnswer(W) {
  const R = W.runPlan, K = R.key, sug = W.items.filter(it => it.run && it.run.sug && it.run.st === "plan"), cur = W.isCur && W.td <= 6;
  const t = cur ? W.items[W.td] : null, tr = t && t.run && t.run.st !== "missed" ? t.run : null, kIt = sug.find(it => it.run.key);
  const when = d => cur && d === W.td + 1 ? "demain" : dl(d), out = [];
  if (cur) {
    const ran = W.items[W.td].extra.some(a => Charge.RUN_TYPES.has(a.t)) || (tr && tr.st === "done");
    if (ran) out.push("Aujourd'hui : course faite ✓.");
    else if (tr && tr.sug) out.push(`Aujourd'hui : ${tr.key ? `séance clé, ${esc(tr.w.title)}` : `footing de ${tr.km ? `${tr.km} km (≈ ${fmtMin(tr.dur)})` : fmtMin(tr.dur)}, quand tu veux${R.todayWhy ? `, mais ${R.todayNo} (${esc(R.todayWhy)})` : ""}`}.`);
    else if (tr) out.push(`Aujourd'hui : ${esc(tr.w.title)}, ta course prévue.`);
    else if (R.todayWhy) out.push(`Aujourd'hui : ${R.todayNo} (${esc(R.todayWhy)}).`);
    else if (!W.items[W.td].run) out.push("Aujourd'hui : pas de course prévue.");
  }
  if (kIt && kIt !== t) out.push(`Séance clé ${when(kIt.day)} : ${esc(kIt.run.w.title)}${kIt.run.loose ? " (pas de jour sans séance dure du vélo à côté)" : ""}.`);
  else if (K && (K.done || K.act)) out.push("Séance clé de la semaine faite ✓.");
  else if (K && K.own != null) out.push(`Séance clé : ta course de ${dl(K.own)} en tient lieu.`);
  // autres courses à venir : footings proposés et courses fixées à la main
  const foot = W.items.filter(it => it.run && it.run.st === "plan" && !it.run.key && it !== t && (!cur || it.day > W.td));
  if (foot.length) out.push(`${foot.every(it => it.run.sug && it.run.t === "rfoot") ? "Footings" : "Courses"} : ${foot.map(it => `${when(it.day)} ${it.run.t === "rfoot" ? it.run.km ? `${it.run.km} km` : `${it.run.dur} min` : esc(it.run.w.title)}${it.run.sug ? "" : " (fixée)"}`).join(", ")}.`);
  if (!out.length) out.push(W.isCur && R.doneN ? "Rien d'autre à faire cette semaine." : "Pas de course à proposer cette semaine.");
  const head = R.O ? R.O.ph.cyc : R.L ? `Palier ${R.L.k + 1} sur ${R.L.of} de ta reprise${R.L.light ? ", semaine allégée" : ""}` : "Entretien";
  out.push(R.O ? `${head} : ${R.O.total ? `${R.O.total} km (≈ ${fmtMin(R.T)}) de course${W.isCur ? R.doneN ? `, ${R.doneKm} km faits` : ", rien de fait encore" : ""}` : "pas de course"}.` : `${head} : ${fmtMin(R.T)} de course (≈ ${Math.round(R.T / 5.5)} km)${W.isCur ? R.doneN ? `, ${fmtMin(R.doneMin)} faits` : ", rien de fait encore" : ""}.`);
  return out.join(" ");
}
// mode : "all" (Synthèse : vélo, course et muscu), "bike" (sans aucune course), "run" (course seule)
function weekRow(W, it, prof, mode = "all") {
  const now = W.isCur && it.day === W.td, past = W.td > it.day, b = mode !== "run" ? it.bike : null, open = !!PS.open[ymd(it.date)];
  const bikeH = b ? `<button class="wsess" data-open="${ymd(it.date)}" style="--tc:${TYPES[b.t].c}" aria-expanded="${open}"><span class="badge">${TYPES[b.t].l}</span><span class="wt">${esc(b.w.title)}</span><small>${b.st === "done" ? doneSummary(b.acts) : `${fmtMin(b.dur)} · ${placeL(b.place)} · ≈ ${b.w.tss} de charge`}</small>${bikeStatus(b)}</button>` : "";
  const extra = it.extra.filter(a => mode === "all" || (mode === "run") === Charge.RUN_TYPES.has(a.t)).map(a => `<button class="wextra" data-bilan="${a.id}"><span>+ ${esc(a.n)}</span><small>${Charge.RUN_TYPES.has(a.t) ? runDone([a]) : doneSummary([a])} · bilan</small></button>`).join("");
  const rn = mode !== "bike" ? it.run : null, openR = !!PS.open[ymd(it.date) + ":r"];
  const runH = rn ? `<button class="wsess" data-open="${ymd(it.date)}:r" style="--tc:${TYPES[rn.t].c}" aria-expanded="${openR}"><span class="badge">${TYPES[rn.t].l}</span><span class="wt">${esc(rn.w.title)}</span><small>${rn.st === "done" ? runDone(rn.acts) : `${nf(rn.w.km, rn.km || rn.trail ? 0 : 1)} km · ${rn.km || rn.trail ? "≈ " : ""}${fmtMin(rn.dur)} · ${rn.sug ? "quand tu veux dans la journée" : rn.slot === "add" ? "midi" : "soir"}${rn.cool ? " · très facile" : ""} · ≈ ${rn.w.tss} de charge`}</small>${runStatus(rn)}</button>` : "";
  const back = mode !== "bike" && it.runOff && editable(W, it) ? `<button class="wadd" data-ovrback="${ymd(it.date)}" title="Le Plan peut de nouveau y proposer une course">Rendre ce jour au plan</button>` : "";
  return `<div class="wrow${now ? " now" : ""}${past ? " past" : ""}"><div class="wday"><b>${DAYN[it.day].slice(0, 3)}</b><span>${it.date.getDate()} ${it.date.toLocaleDateString("fr-FR", { month: "short" })}</span></div>
    ${mode === "run" ? "" : `<div class="wmus">${it.muscu ? muscuChip(it, W) : it.muscuExtra ? `<span class="mchip done"><b>✓ Muscu</b><small>en plus</small></span>` : it.mnone ? muscuAdd(W, it) : ""}</div>`}
    <div class="wbike">${bikeH}${runH}${extra}${!b && !rn && !extra ? `<span class="wrest">${mode === "run" ? "Pas de course" : `Repos vélo${it.bikeOff ? " (séance supprimée)" : ""}`}</span>` : ""}${mode !== "run" && it.bikeOff && editable(W, it) ? `<button class="wadd" data-ovbback="${ymd(it.date)}">Remettre la séance vélo</button>` : ""}${addMenu(W, it, mode, b, rn)}${back}</div></div>${open && b ? detailHtml(W, it, prof) : ""}${openR && rn ? runDetail(W, it) : ""}`;
}
// semaine en cours : les jours déjà passés tiennent en une ligne (« Lun → jeu : 4 séances faites »), dépliable ;
// dépliés d'office si l'un d'eux a son détail ouvert
function pastFold(W, prof, mode = "all") {
  const past = W.isCur && W.td > 0 ? W.items.slice(0, W.td) : [], rows = it => weekRow(W, it, prof, mode), B = mode !== "run", R = mode !== "bike";
  const open = PS.past || past.some(it => PS.open[ymd(it.date)] || PS.open[ymd(it.date) + ":r"]);
  if (!past.length || open) return (past.length ? `<button class="wpast" data-past="0" aria-expanded="true"><span>Replier les jours passés</span></button>` : "") + W.items.map(rows).join("");
  let ok = 0, ko = 0, pal = 0;
  past.forEach(it => {
    [B && it.bike, R && it.run].forEach(x => { if (x && x.st === "done") ok++; else if (x && x.st === "missed") ko++; });
    if (B && it.muscu) { if (it.muscu.st === "done" || it.muscu.st === "swapped") ok++; else if (it.muscu.st === "missed") ko++; }
    if (B && it.muscuExtra) ok++;
    ok += it.extra.filter(a => mode === "all" || (mode === "run") === Charge.RUN_TYPES.has(a.t)).length;
    const b = B && it.bike; if (b && b.st === "done" && STEPS[b.t] && !palLog().some(x => x.d === ymd(it.date) && x.t === b.t)) pal++;
    const r = R && it.run; if (r && r.st === "done" && LAD(r.t) && !palLog().some(x => x.d === ymd(it.date) && x.t === r.t)) pal++;
  });
  const lbl = past.length === 1 ? DAYN[0] : `${DAYN[0].slice(0, 3)} → ${DAYN[W.td - 1].slice(0, 3).toLowerCase()}`;
  return `<button class="wpast" data-past="1" aria-expanded="false"><b>${lbl}</b><span>${ok ? `${ok} séance${ok > 1 ? "s" : ""} faite${ok > 1 ? "s" : ""} ✓` : "rien de fait"}${ko ? ` · ${ko} non faite${ko > 1 ? "s" : ""}` : ""}${pal ? ` · <em>${pal} palier${pal > 1 ? "s" : ""} à valider</em>` : ""}</span><small>Afficher</small></button>`
    + W.items.slice(W.td).map(rows).join("");
}
function renderWeek(W, prof, mode = "all") {
  const thisMon = mondayOf(new Date()), ph = W.ph, B = mode !== "run", R = mode !== "bike";
  const plannedT = W.items.reduce((s, it) => s + (B && it.bike && it.bike.st !== "missed" ? it.bike.w.tss : 0) + (R && it.run && it.run.st !== "missed" ? it.run.w.tss : 0), 0);
  const RI = mode === "all" && W.runInfo, runNote = RI ? `<p class="pnote runnote">${RI.n ? `Course : ${RI.n} séance${RI.n > 1 ? "s" : ""}, ${fmtMin(RI.min)} au total (cible ${fmtMin(RI.T)}), mode ${RI.mode}${RI.auto ? " choisi automatiquement" : ""}.` : RI.notes.length ? "" : "Course : aucune séance cette semaine."}${RI.notes.map(x => " " + esc(x)).join("")}</p>` : "";
  const doneT = Math.round((S.all || []).filter(a => { const k = dayIndex(a.dt, W.mon); return k >= 0 && k <= 6 && (mode === "all" || (mode === "run") === Charge.RUN_TYPES.has(a.t)); }).reduce((s, a) => s + Charge.tssOf(a), 0));
  const cyc = ph.cyc ? ph.cyc : ph.final ? "Semaine finale" : ph.out ? "Hors plan" : `Bloc ${ph.block} · semaine ${ph.wk}/4${ph.deload ? " (allégée)" : ""}`;
  const sel = `<span class="wsel"><button class="chip" data-w="0" aria-pressed="${+W.mon === +thisMon}">Cette semaine</button><button class="chip" data-w="7" aria-pressed="${+W.mon === +addDays(thisMon, 7)}">Semaine prochaine</button></span>`;
  if (mode === "run") {
    const R = W.runPlan, runs = W.items.filter(it => it.run && it.run.st !== "missed"), doneN = W.items.filter(it => it.run && it.run.st === "done").length + W.items.reduce((n, it) => n + it.extra.filter(a => Charge.RUN_TYPES.has(a.t)).length, 0);
    const ans = R ? runAnswer(W) : runs.length ? `${runs.length} course${runs.length > 1 ? "s" : ""} prévue${runs.length > 1 ? "s" : ""} ${W.isCur ? "cette semaine" : "la semaine prochaine"} (≈ ${plannedT} de charge)${W.isCur ? `, ${doneN} faite${doneN > 1 ? "s" : ""}` : ""}.` : W.isCur && doneN ? `${doneN} course${doneN > 1 ? "s" : ""} faite${doneN > 1 ? "s" : ""} cette semaine, aucune autre prévue.` : "Aucune course prévue : cours quand ça t'arrange.";
    const notes = R && R.notes.length ? `<p class="pnote">${R.notes.map(esc).join(" ")}</p>` : "";
    return `<section class="card span12 wkc" id="pWeek"><h2>Ta semaine course <small>${W.isCur ? `${doneT} de charge faits` : "aperçu"}</small>${sel}</h2>
    <p class="tdmsg">${ans}</p>${notes}
    ${weekStrip(W, "run")}
    <div class="wk wkrun">${pastFold(W, prof, "run")}</div>
    <p class="note">Les sorties sont proposées d'après ton vélo et ta forme du matin, et recalées chaque jour sur ce que tu as fait : une course faite n'importe quel jour compte. « Pas ce jour-là » dans le détail d'une sortie la décale ; « + ajouter › Course » en fixe une toi-même.</p></section>`;
  }
  const mw = W.items.filter(it => it.bike && it.bike.place === "mw" && it.bike.st === "plan" && (W.td < 0 || it.day >= W.td));
  return `<section class="card span12 wkc" id="pWeek"><h2>${mode === "bike" ? "Ta semaine vélo" : "La semaine"} <small>${cyc} · ≈ ${plannedT} de charge prévus${W.isCur ? ` · ${doneT} faits` : ""}</small>${sel}</h2>
    <p class="pnote">${esc(ph.focus)}.${W.tired ? " Version allégée : fatigue détectée." : ""}${W.td < 0 ? " Aperçu : la semaine se fige lundi, puis s'ajuste chaque jour." : ""} Muscu le matin, vélo le soir ; jamais les jambes le jour ou la veille d'une séance clé.</p>
    ${mode === "bike" ? habitsNote(W) : ""}
    ${weekStrip(W, mode)}
    <div class="wk">${pastFold(W, prof, mode)}</div>${runNote}
    ${mode === "bike" && mw.length ? `<div class="factions">${mw.length > 1 ? `<button class="btn2 primary" id="pZip">Télécharger les ${mw.length} séances MyWhoosh (.zip)</button>` : ""}</div>
    <details class="howto"><summary>Importer dans MyWhoosh</summary><ol>
      <li>Va sur <a href="https://workout.mywhoosh.com" target="_blank" rel="noopener">workout.mywhoosh.com</a> et connecte-toi.</li>
      <li>Importe le fichier .zwo (décompresse le .zip d'abord), vérifie l'aperçu, puis « Export to MyWhoosh ».</li>
      <li>La séance apparaît dans le dossier <b>MyWorkout</b> de l'appli (redémarre MyWhoosh s'il était ouvert).</li>
      <li>Les puissances sont en % de FTP : règle ta FTP MyWhoosh sur <b>${prof.ftp} W</b> pour retrouver les watts indiqués ici.</li></ol></details>` : ""}
  </section>`;
}
// une phrase qui dit ce qu'« auto » a choisi, avec le chiffre de la jauge de reprise (km courus par semaine sur les 4 semaines d'avant)
// semaine type déduite des habitudes (autoAvail) : une ligne dans la carte La semaine, à la place de l'ancien menu « Mes disponibilités »
function habitsNote(W) {
  const A = cfgFor(W.mon).auto, dn = d => DAYN[d].toLowerCase();
  if (!A) return `<p class="pnote">Pas encore assez d'historique pour déduire tes jours (4 semaines de vélo au moins) : semaine type par défaut.</p>`;
  const list = a => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} et ${a[a.length - 1]}`;
  const span = ds => ds.length >= 3 && ds.every((d, i) => !i || d === ds[i - 1] + 1) ? `du ${dn(ds[0])} au ${dn(ds[ds.length - 1])}` : list(ds.map(dn));
  const bike = A.bike.map(d => `${dn(d)} (${fmtMin(A.days[d].dur)}${A.days[d].bike === "mw" ? "" : ", dehors s'il fait beau"})`), mus = A.days.map((x, d) => x.muscu ? d : null).filter(d => d != null);
  return `<p class="pnote">Ta semaine type, déduite de tes ${A.weeks} dernières semaines (vacances et semaines blessé ignorées) : vélo ${list(bike)}${mus.length ? ` ; muscu le matin ${span(mus)}` : ""}${W.ph.cyc ? `, adapté cette semaine à ta préparation (${W.ph.cyc})` : ""}. Durées au plus, recalculées chaque lundi ; chaque jour, le Plan suit ce que tu as vraiment fait (séance ratée, sortie imprévue, grosse journée, récup basse).</p>`;
}

// ------------------------------------------------------------------ Charge conseillée du jour
function todayLoad(form, r) {
  const base = Math.max(30, form.ctl);
  const F = r == null ? [.6, 1.1] : r >= 80 ? [1, 1.6] : r >= 65 ? [.8, 1.3] : r >= 50 ? [.5, 1] : r >= 35 ? [.2, .6] : [0, .3];
  const k = form.tsb < -20 ? .8 : form.tsb > 10 ? 1.1 : 1;
  return { lo: Math.round(base * F[0] * k / 5) * 5, hi: Math.max(15, Math.round(base * F[1] * k / 5) * 5), r };
}
function renderToday(form, ready, W) {
  const L = todayLoad(form, ready.today ?? ready.last), today = ymd(new Date());
  const done = Math.round((S.all || []).filter(a => a.d.slice(0, 10) === today).reduce((s, a) => s + Charge.tssOf(a), 0));
  const it = W.td >= 0 && W.td < 7 ? W.items[W.td] : null, pb = it && it.bike && it.bike.st === "plan" ? it.bike : null, pr = it && it.run && it.run.st === "plan" ? it.run : null;
  const ps = pb || pr, planned = (pb ? pb.w.tss : 0) + (pr ? pr.w.tss : 0);   // séance du soir (ou course) : la phrase parle de la première
  const both = pb && pr, what = both ? `Tes séances prévues (« ${esc(pb.w.title)} » et « ${esc(pr.w.title)} », ≈ ${planned} à elles deux)` : ps ? `Ta séance prévue (« ${esc(ps.w.title)} », ≈ ${planned})` : "";
  const addMin = Math.round((L.lo - done - planned) / 50 * 60 / 5) * 5, soft = pb && !TYPES[pb.t].hard && !pb.t.startsWith("test") && !pb.rest && pb.t !== "rec";   // on n'allonge que de l'endurance, jamais un test ni une séance dure
  const max = Math.max(L.hi * 1.4, done + planned + 10, 60), X = v => Math.min(100, v / max * 100);
  let msg;
  if (L.r != null && L.r < 35) msg = "Récupération très basse : repos, ou 30 à 45 min très faciles.";
  else if (ps && done + planned > L.hi * 1.1) msg = `${what} ${both ? "dépassent" : "dépasse"} la cible : ${both ? "raccourcis le plus facile des deux" : "raccourcis-la"} si tu te sens lourd.`;
  else if (ps && done + planned < L.lo) msg = soft && addMin >= 10 ? `${what} ${both ? "sont" : "est"} en dessous de la cible : tu peux allonger le vélo d'environ ${addMin} min en endurance.` : `${what} ${both ? "suffisent" : "suffit"} pour aujourd'hui : rien à ajouter.`;
  else if (ps) msg = `${what} ${both ? "sont" : "est"} dans la cible.`;
  else if (done >= L.lo) msg = done > L.hi ? "Tu as déjà dépassé la cible du jour : récupère." : "Cible du jour atteinte avec ce que tu as déjà fait.";
  else { const mid = (L.lo + L.hi) / 2 - done; msg = `Pas de séance prévue : environ ${Math.round(mid / 50 * 60 / 5) * 5} min d'endurance si tu as envie de rouler.`; }
  return `<section class="card span6 today"><h2>Charge conseillée <small>${L.r != null ? `récup ${L.r}/100` : "sans donnée de récup"} · forme ${form.tsb >= 0 ? "+" : ""}${Math.round(form.tsb)}</small></h2>
    <div class="tdv"><b>${L.lo}–${L.hi}</b><span>de charge</span></div>
    <div class="tdbar"><div class="tg" style="left:${X(L.lo)}%;width:${X(L.hi) - X(L.lo)}%"></div>${done ? `<div class="dn" style="width:${X(done)}%"></div>` : ""}${planned ? `<div class="pl" style="left:${X(done)}%;width:${X(done + planned) - X(done)}%"></div>` : ""}</div>
    <div class="tdleg"><span><i class="g"></i>cible</span>${done ? `<span><i class="d"></i>déjà fait : ${done}</span>` : ""}${planned ? `<span><i class="p"></i>prévu : ≈ ${planned}</span>` : ""}</div>
    <p class="tdmsg">${msg}</p>
    <p class="note">Charge calculée avec ta puissance (home trainer) ou ta fréquence cardiaque (dehors) : 1 h d'endurance ≈ 50, 1 h au seuil ≈ 100.</p></section>`;
}

// Tranches d'âge acceptées (carte « Tes performances » de perf.js, import d'un lien #plan=)
const AFY = { "<30": [4.95, 5.77], "30-39": [4.3, 5.59], "40-49": [4, 4.88], "50-59": [3.63, 4.38], "60+": [3.23, 4.18] };  // médiane, top 10 % (hommes)

// ------------------------------------------------------------------ Logique de page
// Plus de jours de course ni de courses placées par le Plan (demande de Nathan du 24/11/2026 : « trop restrictif ») : la course se fait quand il veut,
// la séance clé de la semaine n'a pas de jour (weekKey). Le moteur de placement (placeRuns, runAdjust) reste testé mais n'est plus appelé ici.
// courses proposées par runPlan (sugRuns) ; nuit d'aujourd'hui (VFC et sa zone) pour la séance clé du jour
function ctxFor(mon, form, ready) {
  const k = ymd(new Date()), D = (window.Recup && Recup.days) || [], n = D.length && D[D.length - 1].d === k ? D[D.length - 1] : null;
  return { form, ready, prev: prevCtx(mon), rc: null, noRuns: true, sugRuns: true, night: n ? { hrv: n.hrv, hrvLo: n.hrvLo, hrvUp: n.hrvUp } : null };
}
// allures des séances clés course (seances.js) : réglage à la main, sinon 10 km prédit par Garmin, sinon seuil Garmin ; km par semaine (4 dernières)
function runKeyCtx() {
  if (!window.Seances) return {};
  const pr = (window.Recup && Recup.data && Recup.data.profile) || {}, run = pr.run || {}, thr = Charge.params().runPace;
  let own = 0; try { own = +localStorage.getItem("runThrPace"); } catch (e) {}
  // 4 semaines jusqu'à hier soir : une course faite aujourd'hui ne change pas les séances du jour (ni leur version déjà sur la montre)
  const t0 = new Date(); t0.setHours(0, 0, 0, 0); const to = +t0, from = to - 28 * 864e5;
  const km = (S.all || []).filter(a => Charge.RUN_TYPES.has(a.t) && a.dt && +a.dt >= from && +a.dt < to).reduce((x, a) => x + (a.m || 0) / 1000, 0);
  return { P: Seances.paces(Seances.source({ own, auto: Charge.runAuto(), races: run.races, lt: run.lt, fallback: thr })), wkKm: km / 4, hr: run.lt && run.lt.hr > 120 && run.lt.hr < 215 ? run.lt.hr : null };
}
function withWorkouts(W) {
  const thr = W.items.some(it => it.run) ? Charge.params().runPace : null, RK = thr ? runKeyCtx() : {};
  W.items.forEach(it => { if (it.bike) { it.bike.w = build(it.bike.t, it.bike.dur, { ...W.ph, date: it.date, k: it.bike.k, wu: it.bike.wu });
      if (it.bike.rest) it.bike.w = { ...it.bike.w, title: "Repos (ou 45 min très faciles)", goal: "Lendemain de grosse journée : repos. Si tu as vraiment envie de rouler, 45 min très faciles, sans forcer, puis récupère (sommeil, glucides, protéines)." }; }
    if (it.run) it.run.w = (w => it.run.trail && it.run.t === "rlong" ? Objectifs.longWork(w, it.run.dur, it.run.trail) : it.run.km && it.run.t === "rfoot" ? { ...w, km: it.run.km, title: `Footing ${it.run.km} km` } : w)(buildRun(it.run.t, it.run.dur, thr, { ...RK, ...(it.run.flat ? { flat: 1 } : {}), k: LAD(it.run.t) ? (Number.isInteger(it.run.k) && it.run.k < LAD(it.run.t).length ? it.run.k : palFor(it.run.t, it.date)) : null })); });
  return W;
}
// Proposition de séances fondatrices (page de conception, privée) : lien seulement, rien n'est appliqué au plan
const DESIGN_URL = "https://claude.ai/artifact/L69eY3jybaGrp1MQQZyFr4";
const STATE_URL = "https://claude.ai/code/artifact/70fc8fa6-f042-43da-a65f-b06d176b215f";  // état des lieux vélo du 20/10/2026 (doc Claude privé)
function renderDesign() {
  return `<div class="design"><p class="tdmsg">Ton plan garde seulement les séances qui font progresser : VO2max 30/15, sweet spot et seuil long pour la FTP, endurance + tempo, sortie longue au cardio, et un test de 20 min toutes les 8 semaines. Une sortie dure imprévue (groupe) décale la séance clé suivante, après un gros week-end la séance clé attend le mercredi, et le lendemain d'une grosse journée (4 h de vélo ou 250 de charge) est un jour de repos.</p>
    <p class="note"><a href="${DESIGN_URL}" target="_blank" rel="noopener">Les séances fondatrices</a> · <a href="${STATE_URL}" target="_blank" rel="noopener">l'état des lieux du 20 octobre</a> · pages privées, visibles seulement avec ton compte Claude.</p></div>`;
}
// carte « Ton programme FTP » : où tu en es de chaque échelle de paliers (palLog)
function renderProgram() {
  const tm = addDays(new Date(), 1), cur = Object.fromEntries(Object.keys(STEPS).map(t => [t, palFor(t, tm)]));
  const left = Object.keys(STEPS).reduce((a, t) => a + STEPS[t].length - cur[t], 0), done = palLog().filter(x => x.ok).length;
  const row = t => `<li><b>${STEP_NAME[t]}</b><span class="pgsteps">${STEPS[t].map((_, k) => { const e = palLog().filter(x => x.t === t && x.k === k && x.ok).pop();
    return `<span class="${e ? "ok" : k === cur[t] ? "cur" : ""}" title="${stepL(t, k)}">${e ? `✓ #${k + 1}` : `#${k + 1}`}<small>${e ? dShort(parseYmd(e.d)) : (k === cur[t] ? "prochaine · " : "") + stepL(t, k).slice(stepL(t, k).indexOf("·") + 2)}</small></span>`; }).join("")}</span></li>`;
  const bar = t => { const N = STEPS[t].length, ok = k => palLog().some(x => x.t === t && x.k === k && x.ok);
    return `<li><b>${STEP_NAME[t]}</b><span class="pgseg" role="img" aria-label="palier ${cur[t] + 1} sur ${N}">${STEPS[t].map((_, k) => `<i class="${ok(k) ? "ok" : k === cur[t] ? "cur" : ""}"></i>`).join("")}</span>
      <span class="pgnext">${cur[t] + 1}/${N} · ${stepL(t, cur[t]).slice(stepL(t, cur[t]).indexOf("·") + 2)}</span></li>`; };
  return `<section class="card span12 pgram" id="pPgram"><h2>Ton programme FTP <small>environ 12 semaines</small></h2>
    <p class="tdmsg">${done ? `${done} palier${done > 1 ? "s" : ""} réussi${done > 1 ? "s" : ""}, encore ${left} à franchir.` : "Tu démarres au palier #1 de chaque séance, le plus facile."} Chaque séance réussie fait passer la suivante au palier d'après : on allonge d'abord les blocs, puis on monte l'intensité, comme les plans FTP de MyWhoosh et Zwift.</p>
    <ul class="pgbars">${Object.keys(STEPS).map(bar).join("")}</ul>
    <details class="pgall"${PS.pgAll ? " open" : ""}><summary>Voir tous les paliers</summary><ul class="pgl">${Object.keys(STEPS).map(row).join("")}</ul></details>${renderDesign()}</section>`;
}
const objCard = () => { try { return window.Objectifs ? Objectifs.card(S.all || [], Date.now(), !!PS.objEdit) : ""; } catch (e) { console.error(e); return ""; } };
function render() {
  const box = $("plan"); if (!box) return;
  if (!store2.get("planSince")) store2.set("planSince", ymd(new Date()));
  const c = getCfg(), prof = profile(), form = fitness(), ready = readiness(), cur = mondayOf(new Date());
  if (!PS.mon || PS.mon < cur) PS.mon = weekTarget();
  const Wc = withWorkouts(effective(cur, cfgFor(cur), ctxFor(cur, form, ready)));
  const W = +PS.mon === +cur ? Wc : withWorkouts(effective(PS.mon, cfgFor(PS.mon), ctxFor(PS.mon, form, ready)));
  fixKeyLog();
  PS.W = W; PS.Wc = Wc; PS.KW = keyWeeks(Wc); offerWatch(PS.KW);
  if (window.Seances) Seances.loadState(() => { if (Nav.curTab() === "plan" && PS.W) render(); });
  if (!$("pTop")) box.innerHTML = `<nav class="psum psub" aria-label="Partie du plan">${SUBS.map(([id, l]) => `<button class="chip" data-sub="${id}">${l}</button>`).join("")}</nav>
    <div class="grid" id="pTop"></div><div class="grid" id="pAna"></div>`;
  const sub = subGet();
  box.querySelectorAll("[data-sub]").forEach(b => b.setAttribute("aria-pressed", b.dataset.sub === sub));
  const H = renderHead(prof, form, ready, W.ph, c);
  $("pTop").innerHTML = sub === "velo" ? `${H.goal}${renderWeek(W, prof, "bike")}${renderProgram()}${H.form}`
    : sub === "cap" ? `${objWeek(cur) ? objCard() : ""}${renderRunHead()}${renderWeek(W, prof, "run")}${renderKey(Wc, PS.KW)}${window.Reprise && !objWeek(cur) ? Reprise.html({ acts: S.all, items: Wc.items, now: Date.now() }) : ""}${window.Course && Course.renderThr ? `<section class="card span12 thrc" id="pThr"><h2>Ton allure seuil <small>d'où elle vient, et la changer</small></h2><div id="pThrBody"></div></section>` : ""}`
    : `${renderDay(Wc, ready)}${renderToday(form, ready, Wc)}${renderWeek(W, prof, "all")}${objCard()}`;
  renderAna(c, prof, sub);
  bind(c, prof);
  if (sub === "cap" && $("pThrBody")) Course.renderThr($("pThrBody"), () => render());
}
// en-tête de la CAP : un seul seuil (allures des séances et charge course), sa source, et le contrôle avec Garmin
function renderRunHead() {
  const RK = runKeyCtx(), P = RK.P; if (!P) return "";
  const A = Charge.runAuto(), how = P.src && P.src.how, pr = (window.Recup && Recup.data && Recup.data.profile) || {}, run = pr.run || {}, lt = run.lt || {};
  const base = window.Course && Course._ ? (() => { const S0 = Seances.source({ races: run.races }); return S0.how === "10k" || S0.how === "5k" ? Seances.paces(S0).T : null; })() : null;
  const srcTxt = how === "own" ? "ton réglage à la main" : how === "auto" ? `calculé sur ${A.n} séance${A.n > 1 ? "s" : ""} seuil, dernière le ${new Date(A.last).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}` : esc(P.src.txt);
  const gap = base ? P.T - base : null;
  const ctl = base == null ? "pas de prédiction Garmin pour comparer" : Math.abs(gap) > (Course.AUTO ? Course.AUTO.flag : 10) ? `<span class="crwarn">écart de ${Math.abs(gap)} s/km : à confirmer par un test de 30 min</span>` : how === "auto" ? `écart ${gap > 0 ? "+" : gap < 0 ? "−" : ""}${Math.abs(gap)} s : cohérent` : "c'est la base de départ";
  const ans = `Ton seuil : <b>${fmtPace(P.T)} /km</b>, ${how === "auto" ? "calculé sur tes séances seuil" : how === "own" ? "réglé à la main" : "tiré de ton 10 km prédit (pas encore de séance seuil retenue)"}. Il donne les allures de tes séances (sous le seuil ${fmtPace(Seances.subT ? Seances.subT(P) : P.HM)}, VO2max ${fmtPace(P.I)}, footing ${fmtPace(P.E[0])}-${fmtPace(P.E[1])} /km) et compte ta charge course.`;
  return `<section class="card hud span12 goalcard runhud" id="pSeuil">
    <p class="tdmsg">${ans}</p>
    <div class="gc">
      <div class="g"><div class="gl">Allure seuil</div><div class="gv"><b>${fmtPace(P.T)}</b><span>/km</span></div>
        <div class="gs">${srcTxt} · VDOT ${nf(P.V, 1)}</div></div>
      <div class="g"><div class="gl">Contrôle Garmin <small>· 10 km prédit</small></div><div class="gv"><b>${base ? fmtPace(base) : "–"}</b><span>/km</span></div>
        <div class="gs">${ctl}${lt.pace && base && lt.pace < base - 10 ? ` · seuil lactique Garmin ${fmtPace(lt.pace)} écarté : plus rapide que ton allure 10 km` : ""}</div></div>
    </div>
    <div class="gedit"><span>Chaque séance seuil met ce seuil à jour ; l'historique est plus bas.</span><button class="lnk" id="pThrGo">Voir le détail</button></div>
  </section>`;
}
// ------------------------------------------------------------------ Séance clé course de la semaine (sans jour fixe, demande du 24/11/2026)
// Pendant la reprise : celle du palier (Reprise._.KEYS, aucune en semaine allégée). Ensuite : seuil et VO2max en alternance, aucune en
// semaine allégée du Plan. Pas de jour : elle se fait le jour qui arrange Nathan, parmi les jours conseillés = jours restants sans séance
// clé vélo, sortie longue, test, sortie de groupe ni jambes (prévus ou faits) ; pour seuil, VO2max et côtes, ni la veille ni le lendemain.
// Faite = validée (« Réussie / À refaire », keyLog synchronisé, + palLog pour le palier) ou suivie sur la montre (data/montre.json).
const KEY_AFTER = ["rthr", "rvo2"];                       // après la reprise, une semaine sur deux
const keyLog = () => { const L = store2.get("keyLog"); return Array.isArray(L) ? L.filter(x => x && /^\d{4}-\d\d-\d\d$/.test(x.w) && /^\d{4}-\d\d-\d\d$/.test(x.d) && TYPES[x.t]) : []; };
// type et palier d'une course faite, lus dans son nom (« Rennes - VO2max #1 · 3×3' piste ») ; null si le nom ne dit rien (course rapide sans titre)
const RUN_NAME = [["rvo2", /vo2|30\s?\/\s?15|30\s?\/\s?30/i], ["rhill", /c[ôo]tes?\b/i], ["rstrides", /lignes droites/i], ["rtempo", /allure semi/i], ["rtest", /test.*seuil/i], ["rthr", /seuil/i]];
function runNameOf(a) {
  const n = (a && a.n) || "", r = RUN_NAME.find(([, re]) => re.test(n)); if (!r) return null;
  const m = /#(\d{1,2})/.exec(n), k = m ? +m[1] - 1 : null;
  return { t: r[0], k: k != null && LAD(r[0]) && k >= 0 && k < LAD(r[0]).length ? k : null };
}
// Validations enregistrées sous le mauvais type (avant le 22/12/2026, une VO2max faite la semaine des côtes validait un palier de côtes) :
// remises sur le type réellement couru, d'après le nom de l'activité. Sans effet quand tout est juste.
function fixKeyLog() {
  const acts = S.all || []; if (!acts.length) return;
  const L = keyLog(); let ch = false;
  L.forEach(e => { const real = acts.filter(a => Charge.RUN_TYPES.has(a.t) && a.d.slice(0, 10) === e.d).map(runNameOf).find(Boolean); if (!real || real.t === e.t) return;
    if (LAD(e.t)) setPal(e.d, e.t, 0, null);
    if (LAD(real.t) && e.ok != null) setPal(e.d, real.t, real.k != null ? real.k : palFor(real.t, parseYmd(e.d)), e.ok);
    e.t = real.t; ch = true; });
  if (ch) store2.set("keyLog", L);
}
function setKeyLog(w, t, d, ok, k0 = null) {
  const L = keyLog().filter(x => x.w !== w); if (ok != null) L.push({ w, t, d, ok }); store2.set("keyLog", L.sort((a, b) => a.w < b.w ? -1 : 1).slice(-30));
  if (LAD(t)) setPal(d, t, k0 != null ? k0 : palFor(t, parseYmd(d)), ok);
}
// séance clé passée à la main pour une semaine (demande de Nathan du 26/11/2026) : lundis, synchronisés ; la semaine n'en a plus, la montre la retire
const keySkip = () => { const L = store2.get("keySkip"); return Array.isArray(L) ? L.filter(x => /^\d{4}-\d\d-\d\d$/.test(x)) : []; };
function setKeySkip(mon, on) { const L = keySkip().filter(x => x !== mon); if (on) L.push(mon); store2.set("keySkip", L.sort().slice(-20)); }
function weekKey(W) {
  const R = W && W.runPlan, K = R && R.key;
  if (!window.Seances || !K) return null;
  const mon = W.mon, wk = d => ymd(addDays(mon, d)), it = K.d != null ? W.items[K.d] : null;
  // course qui a servi de séance clé (reconnue à son nom ou à son allure), sinon la dernière de la semaine : « Réussie / À refaire »
  const F = weekFacts(mon), rs = F.flatMap((f, d) => f.runs.map(a => ({ a, d }))), A = K.act || (rs.length ? rs[rs.length - 1] : null);
  // ce qui a été couru fait foi, pas ce qui était prévu : une VO2max faite à la place des côtes valide (ou non) un palier de VO2max
  const real = K.done ? { t: K.done.t, k: null } : K.act ? runNameOf(K.act.a) : null, swap = !!(real && TYPES[real.t] && real.t !== K.base);
  const t = swap ? real.t : K.done || K.act || K.own != null ? K.base : K.t, kk = swap ? real.k : null;
  const w = !swap && it && it.run && it.run.w ? it.run.w : buildRun(t, swap && LAD(t) ? Seances.fullMin(t, kk ?? palFor(t, parseYmd(K.done ? K.done.d : wk(K.act.d)))) : K.dur, Charge.params().runPace, { ...runKeyCtx(), k: swap ? kk ?? (LAD(t) ? palFor(t, parseYmd(K.done ? K.done.d : wk(K.act.d))) : null) : t === K.base ? K.k : null });
  const why = d => { const x = W.items[d], b = x.bike; return b && b.rest ? "repos après une grosse journée" : b && (isKey(b.t) || b.t === "grp" || b.t.startsWith("test")) ? b.w.title.split(" · ")[0].toLowerCase() : b && isLong(b.t) ? "sortie longue" : x.muscu && x.muscu.s === "legs" ? "jambes" : "grosse séance faite"; };
  const near = TYPES[t].hard, avoid = R.hd.length ? `Jours durs de ta semaine : ${R.hd.map(d => `${DAYN[d].toLowerCase()} (${why(d)})`).join(", ")}${near ? " : la séance clé n'y va pas, ni le lendemain." : " : la séance clé n'y va pas."}` : "";
  return { pk: kk, swap: swap ? TYPES[K.base].l : null, sure: !K.act || !!real, mon: ymd(mon), t, base: K.base, k: t === K.base ? K.k : null, dur: K.dur, w, d: K.d != null ? wk(K.d) : null, days: K.days.map(wk), loose: K.loose, down: K.down, avoid, why: R.todayWhy ? `${R.todayNo} aujourd'hui : ${R.todayWhy}` : "",
    done: K.done, act: !!K.act, own: K.own != null ? wk(K.own) : null, run: A ? { d: wk(A.d), label: `${A.a.n ? A.a.n.replace(/^.* - /, "") + ", " : ""}${DAYN[A.d].toLowerCase()}, ${nf(A.a.km, 1)} km` } : null };
}
// séances clés de la semaine en cours et de la suivante (aperçu), déposées pour la montre
function keyWeeks(Wc) {
  if (!window.Seances || !Wc) return { cur: null, next: null };
  const nextMon = addDays(Wc.mon, 7), Wn = PS.W && +PS.W.mon === +nextMon ? PS.W : withWorkouts(effective(nextMon, cfgFor(nextMon), ctxFor(nextMon, fitness(), readiness())));
  // courses structurées ajoutées à la main (lignes droites, côtes, seuil, VO2max, allure semi) : elles partent aussi sur la montre
  const own = [Wc, Wn].flatMap(W => W.items.filter(it => it.run && it.run.own && it.run.st !== "missed" && it.run.w && it.run.w.spec).map(it => ({ date: ymd(it.date), spec: it.run.w.spec })));
  return { cur: weekKey(Wc), next: weekKey(Wn), own };
}
function offerWatch(KW) {
  // activités pas encore chargées (ou fichier en échec) : rien n'est envoyé, sinon la Sheet recevrait « pas de séance clé » et le workflow la retirerait
  if (!(S.all || []).length) return;
  // « faite » ici = validée sur le site ; faite en suivant la séance de la montre, le workflow le voit lui-même (associatedActivityId)
  try { Seances.offer(ymd(new Date()), [KW.cur, KW.next].filter(Boolean).map(x => ({ mon: x.mon, spec: x.w.spec, days: x.days, done: !!x.done })), KW.own || []); } catch (e) { console.error(e); }
}
function renderKey(Wc, KW) {
  if (!window.Seances) return "";
  const L = objWeek(Wc.mon) ? null : ladderFor(S.all || [], Wc.mon), X = window.Reprise && Reprise._, RK = runKeyCtx(), pr = (window.Recup && Recup.data && Recup.data.profile) || {};
  const pal = {}, palDone = {}; ["rthr", "rhill", "rvo2"].forEach(t => { pal[t] = palFor(t, addDays(new Date(), 1)); palDone[t] = new Set(palLog().filter(x => x.t === t && x.ok).map(x => x.k)); });
  const tests = window.Course && Course._.testsGet ? Course._.testsGet() : [], sk = keySkip(), nm = ymd(addDays(Wc.mon, 7));
  return Seances.cardHtml({ P: RK.P, key: KW.cur, next: KW.next, skip: { cur: sk.includes(ymd(Wc.mon)) ? ymd(Wc.mon) : null, next: sk.includes(nm) ? nm : null }, pal, palDone, lt: pr.run && pr.run.lt, lastTest: tests.length ? tests[tests.length - 1].d : null, auto: Charge.runAuto(),
    reprise: L ? { k: L.k, light: L.light, nextKey: X && X.nextKey ? X.nextKey(L.k) : null } : null });
}
// sans ouvrir le Plan (appelé par la Synthèse) : la séance de la semaine part quand même vers la montre
function watch() {
  if (!window.Seances || !store2.get("planSince")) return;
  try { fixKeyLog(); const cur = mondayOf(new Date()), Wc = withWorkouts(effective(cur, cfgFor(cur), ctxFor(cur, fitness(), readiness()))); offerWatch(keyWeeks(Wc)); } catch (e) { console.error(e); }
}

// ------------------------------------------------------------------ Navigation dans l'onglet
// Analyses (Progression, Zones cardio, Tes performances) : repliées par défaut, la phrase-réponse reste visible.
// Elles ne sont reconstruites que si leurs données changent (FTP, objectif, poids, âge, activités), pas à chaque clic dans la semaine,
// et la Progression (qui lit les flux) n'est calculée qu'à l'ouverture. Cartes ouvertes : clé planFold (préférence d'appareil, non synchronisée).
const FOLD = { progc: "prog", hrz: "hrz", perf: "perf" };
const foldGet = () => { try { return JSON.parse(localStorage.getItem("planFold")) || {}; } catch (e) { return {}; } };
const foldSet = o => { try { localStorage.setItem("planFold", JSON.stringify(o)); } catch (e) {} };
let anaCtx = null, anaObs = null;
function renderAna(c, prof, sub) {
  const box = $("pAna"), acts = S.all || [], last = acts[acts.length - 1];
  const sig = JSON.stringify([sub, prof.ftp, c.goal, store2.get("bwWeight"), store2.get("bwAge"), acts.length, last && last.id]);
  anaCtx = { c, prof };
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  if (sub !== "velo") { box.innerHTML = sub === "cap" && window.Zones ? Zones.html({ profile: prof, acts, now: Date.now(), sport: "run" }) : ""; if (window.Zones) Zones.bind(box); foldify(box); return; }
  box.innerHTML = `<section class="card span12 progc" id="pProg"><h2>Progression <small>tes séances analysées</small></h2><p class="note foldsum">FTP estimée, endurance, profil de puissance : ouvre pour analyser tes séances.</p><div id="pProgBody"></div></section>${window.Zones ? Zones.html({ profile: prof, acts, now: Date.now(), sport: "bike" }) : ""}${window.Perf ? Perf.html({ profile: prof, ftp: prof.ftp, goal: c.goal, acts }) : ""}`;
  if (window.Zones) Zones.bind(box);
  if (!anaObs || anaObs.box !== box) { if (anaObs) anaObs.disconnect(); anaObs = new MutationObserver(() => foldify(box)); anaObs.box = box; anaObs.observe(box, { childList: true }); }
  foldify(box);
}
function foldKey(sec) { return Object.keys(FOLD).find(k => sec.classList.contains(k)); }
function foldify(box) {
  const st = foldGet();
  box.querySelectorAll(":scope > section.card").forEach(sec => {
    const k = foldKey(sec), h = sec.querySelector("h2"); if (!k || !h || h.querySelector(".foldt")) return;
    const ans = sec.querySelector(".hrz-ans, .tdmsg");
    if (ans && !sec.querySelector(".foldsum")) { const p = document.createElement("p"); p.className = "tdmsg foldsum"; p.textContent = ans.textContent; h.after(p); }
    const t = document.createElement("button"); t.className = "foldt"; t.type = "button";
    while (h.firstChild) t.appendChild(h.firstChild);
    h.appendChild(t); sec.classList.add("fold");
    t.onclick = () => { const o = foldGet(); o[FOLD[k]] = !sec.classList.contains("open"); if (!o[FOLD[k]]) delete o[FOLD[k]]; foldSet(o); setFold(sec, k, !!o[FOLD[k]]); };
    setFold(sec, k, !!st[FOLD[k]]);
  });
}
function setFold(sec, k, open) {
  sec.classList.toggle("open", open); sec.querySelector(".foldt").setAttribute("aria-expanded", open);
  if (!open || sec.dataset.ready) return;
  sec.dataset.ready = "1";
  const { c, prof } = anaCtx;
  if (k === "perf" && window.Perf) Perf.bind(sec);
  if (k === "progc" && window.Bilan) { $("pProgBody").innerHTML = `<p class="note">Analyse en cours…</p>`; Bilan.progress($("pProgBody"), { ftp: prof.ftp, goal: c.goal, profile: prof }).catch(() => {}); }
}
function bind(c, prof) {
  const box = $("plan");
  const kgIn = $("pKg"), ageIn = $("pAge");
  if (kgIn) kgIn.onchange = () => { const v = +kgIn.value; store2.set("bwWeight", v >= 35 && v <= 150 ? v : null); render(); };
  if (ageIn) ageIn.onchange = () => { store2.set("bwAge", ageIn.value); render(); };
  box.querySelectorAll("[data-sub]").forEach(b => b.onclick = () => { if (b.dataset.sub === subGet()) return; subSet(b.dataset.sub); render(); const n = box.querySelector(".psub"); if (n && n.getBoundingClientRect().top < 0) scrollTo({ top: scrollY + box.getBoundingClientRect().top - 70 }); });
  if ($("pThrGo")) $("pThrGo").onclick = () => $("pThr") && $("pThr").scrollIntoView({ behavior: "smooth", block: "start" });
  if ($("pFtp")) $("pFtp").onchange = e => { const v = Math.round(+e.target.value); if (v >= 80 && v <= 600) { store2.set("planFtp", v === profile().auto ? null : v); render(); } };
  if ($("obEdit")) $("obEdit").onclick = () => { PS.objEdit = true; render(); };
  if ($("obCancel")) $("obCancel").onclick = () => { PS.objEdit = false; render(); };
  if ($("obForm")) $("obForm").onsubmit = e => { e.preventDefault(); const err = Objectifs.save(e.target); if (err) return toast(err); PS.objEdit = false; window.PlanSync?.touch(); render(); };
  if ($("gEdit")) $("gEdit").onclick = () => { PS.goalEdit = true; render(); };
  if ($("gCancel")) $("gCancel").onclick = () => { PS.goalEdit = false; render(); };
  if ($("pGoalF")) $("pGoalF").onsubmit = e => { e.preventDefault(); const f = +$("gFtp").value, v = +$("gVo2").value, d = $("gDate").value;
    if (f >= 100 && f <= 600 && d) { c.goal = { ftp: Math.round(f), vo2: v >= 30 && v <= 90 ? v : c.goal.vo2, date: d }; saveCfg(c); PS.goalEdit = false; render(); } };
  box.querySelectorAll("[data-w]").forEach(b => b.onclick = () => { PS.mon = addDays(mondayOf(new Date()), +b.dataset.w); render(); });
  box.querySelectorAll("[data-open]").forEach(b => b.onclick = () => { const k = b.dataset.open, d = parseYmd(k.slice(0, 10)), mon = mondayOf(d), isR = k.endsWith(":r");
    const inDay = !!b.closest(".dayc, .wstrip, .keyrun");   // carte Aujourd'hui et bande de la semaine : ouvre et fait défiler jusqu'au détail
    if (+mon !== +PS.mon) { PS.mon = mon; PS.open = {}; }
    PS.open[k] = inDay ? true : !PS.open[k]; render();
    if (inDay) setTimeout(() => document.querySelector(`.wdet[data-d="${dayIndex(d, mon)}"]${isR ? "[data-r]" : ":not([data-r])"}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 30); });
  box.querySelectorAll("[data-undo]").forEach(b => b.onclick = () => { const k = "planUndo:" + ymd(PS.Wc.mon), u = store2.get(k) || []; u.push(b.dataset.undo); store2.set(k, u); render(); });
  if ($("pRedo")) $("pRedo").onclick = () => { store2.del("planUndo:" + ymd(PS.Wc.mon)); render(); };
  box.querySelectorAll("[data-bilan]").forEach(b => b.onclick = () => window.Bilan ? Bilan.open(+b.dataset.bilan) : window.open(`https://connect.garmin.com/modern/activity/${b.dataset.bilan}`, "_blank", "noopener"));
  box.querySelectorAll("[data-mlbl]").forEach(s => s.onchange = () => { const m = store2.get("muscuLbl") || {}; m[s.dataset.mlbl] = s.value; store2.set("muscuLbl", m); render(); });
  // muscu prévue changée à la main : gardée pour ce jour (une seule fois par séance dans la semaine), la semaine se recalcule
  const setMuscu = (date, val) => { const dt = parseYmd(date), k = "planOv:" + ymd(mondayOf(dt)), d = dayIndex(dt, mondayOf(dt)), ov = store2.get(k) || {};
    Object.keys(ov).forEach(x => { if (+x !== d && ov[x] && MUSCU[val] && ov[x].m === val) { delete ov[x].m; if (!Object.keys(ov[x]).length) delete ov[x]; } });
    const v = val === "plan" ? "" : val; ov[d] = { ...(ov[d] || {}) }; if (v) ov[d].m = v; else delete ov[d].m; if (!Object.keys(ov[d]).length) delete ov[d];
    store2.set(k, ov); toast(MUSCU[v] ? `${MUSCU[v].l} ${dl(d)} : semaine recalculée.` : v === "none" ? `Pas de muscu ${dl(d)} : semaine recalculée.` : "Muscu rendue au plan : semaine recalculée."); render(); };
  box.querySelectorAll("[data-mov]").forEach(s => s.onchange = () => setMuscu(s.dataset.mov, s.value));
  box.querySelectorAll("[data-pal]").forEach(b => b.onclick = () => { const [d, t, k, ok] = b.dataset.pal.split(":"); setPal(d, t, +k, ok === "x" ? null : ok === "1"); render(); });
  box.querySelectorAll("[data-setftp]").forEach(b => b.onclick = () => { store2.set("planFtp", +b.dataset.setftp); render(); });
  box.querySelectorAll("[data-dl]").forEach(b => b.onclick = () => { const it = PS.W.items[+b.dataset.dl]; download(fileName(it.bike, it.date), zwo(it.bike, it.date, prof)); });
  if ($("pZip")) $("pZip").onclick = () => { const L = PS.W.items.filter(it => it.bike && it.bike.place === "mw" && it.bike.st === "plan" && (PS.W.td < 0 || it.day >= PS.W.td)); downloadAll(L, prof).catch(() => toast("Téléchargement groupé impossible : télécharge les séances une par une.")); };
  box.querySelectorAll("[data-ov]").forEach(s => s.onchange = () => { const d = +s.closest(".wdet").dataset.d, k = "planOv:" + ymd(PS.W.mon), ov = store2.get(k) || {};
    ov[d] = { ...(ov[d] || {}), [s.dataset.ov]: ["dur", "k", "fk"].includes(s.dataset.ov) ? +s.value : s.value }; if (s.dataset.ov === "t") delete ov[d].k; if (s.dataset.ov === "ft") delete ov[d].fk; store2.set(k, ov); render(); });
  box.querySelectorAll("[data-ovfreset]").forEach(b => b.onclick = () => { const d = +b.closest(".wdet").dataset.d, k = "planOv:" + ymd(PS.W.mon), ov = store2.get(k) || {};
    if (ov[d]) { delete ov[d].ft; delete ov[d].fk; if (!Object.keys(ov[d]).length) delete ov[d]; } store2.set(k, ov); render(); });
  box.querySelectorAll("[data-ovbdel]").forEach(b => b.onclick = () => { const d = +b.closest(".wdet").dataset.d, k = "planOv:" + ymd(PS.W.mon), ov = store2.get(k) || {};
    if (PS.W.items[d].bike && PS.W.items[d].bike.added) { const o = { ...(ov[d] || {}) }; ["bike", "t", "dur", "place", "k"].forEach(x => delete o[x]); if (Object.keys(o).length) ov[d] = o; else delete ov[d]; }
    else ov[d] = { ...(ov[d] || {}), bike: 0 };
    store2.set(k, ov); delete PS.open[ymd(PS.W.items[d].date)]; toast(`Séance vélo de ${DAYN[d].toLowerCase()} supprimée.`); render(); });
  const addBike = date => { const dt = parseYmd(date), mon = mondayOf(dt), k = "planOv:" + ymd(mon), d = dayIndex(dt, mon), ov = store2.get(k) || {};
    const o = { ...(ov[d] || {}) }; ["t", "dur", "place", "k"].forEach(x => delete o[x]); o.bike = {}; ov[d] = o; store2.set(k, ov);
    if (+mon !== +PS.mon) { PS.mon = mon; PS.open = {}; } PS.open[date] = true; render(); };
  box.querySelectorAll("[data-addbike]").forEach(b => b.onclick = () => addBike(b.dataset.addbike));
  box.querySelectorAll("[data-ovbback]").forEach(b => b.onclick = () => { const dt = parseYmd(b.dataset.ovbback), k = "planOv:" + ymd(mondayOf(dt)), d = dayIndex(dt, mondayOf(dt)), ov = store2.get(k) || {};
    if (ov[d]) { delete ov[d].bike; if (!Object.keys(ov[d]).length) delete ov[d]; } store2.set(k, ov); render(); });
  box.querySelectorAll("[data-kskip]").forEach(b => b.onclick = () => { const [m, on] = b.dataset.kskip.split(":"); setKeySkip(m, on === "1");
    toast(on === "1" ? "Séance clé course passée : elle sera retirée de ta montre au prochain passage du workflow." : "Séance clé course remise."); render(); });
  box.querySelectorAll("[data-gokey]").forEach(b => b.onclick = () => { const el = $("pKey"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); });
  box.querySelectorAll("[data-ovreset]").forEach(b => b.onclick = () => { const d = +b.closest(".wdet").dataset.d, k = "planOv:" + ymd(PS.W.mon), ov = store2.get(k) || {};
    if (ov[d]) { ["t", "dur", "place", "k"].forEach(x => delete ov[d][x]); if (!Object.keys(ov[d]).length) delete ov[d]; } store2.set(k, ov); render(); });
  // course à la main : ajoutée, changée, retirée (planOv:<lundi>[jour].run), effet immédiat, y compris cette semaine
  const ovRun = (date, f) => { const dt = parseYmd(date), k = "planOv:" + ymd(mondayOf(dt)), d = dayIndex(dt, mondayOf(dt)), ov = store2.get(k) || {};
    const o = ov[d] = { ...(ov[d] || {}) }; f(o); if (!Object.keys(o).length) delete ov[d]; store2.set(k, ov); };
  const addRun = date => { ovRun(date, o => { o.run = { t: "rfoot", dur: 40 }; });
    const mon = mondayOf(parseYmd(date)); if (+mon !== +PS.mon) { PS.mon = mon; PS.open = {}; } PS.open[date + ":r"] = true; render(); };
  box.querySelectorAll("[data-addrun]").forEach(b => b.onclick = () => addRun(b.dataset.addrun));
  box.querySelectorAll("[data-add]").forEach(s => s.onchange = () => { const date = s.dataset.add, v = s.value;
    if (v === "bike") addBike(date); else if (v === "run") addRun(date); else if (v.startsWith("m:")) setMuscu(date, v.slice(2)); });
  box.querySelectorAll("[data-ovr]").forEach(s => s.onchange = () => { const date = s.closest(".dmod").dataset.date, it = PS.W.items[dayIndex(parseYmd(date), PS.W.mon)], f = s.dataset.ovr;
    ovRun(date, o => { o.run = { t: it.run.t, dur: it.run.dur, ...(Number.isInteger(it.run.k) && f !== "t" ? { k: it.run.k } : {}), [f]: f === "t" ? s.value : +s.value }; }); render(); });
  // séances clés course : fichier .fit (copie par câble sur la montre), d'un jour du Plan ou du palier en cours d'une échelle
  box.querySelectorAll("[data-kfitd]").forEach(b => b.onclick = () => { const d = b.dataset.kfitd, it = [...PS.W.items, ...PS.Wc.items].find(y => ymd(y.date) === d && y.run && y.run.w.spec), x = it ? it.run.w : null;
    if (x) Seances.download(x.spec, d); });
  box.querySelectorAll("[data-kfitw]").forEach(b => b.onclick = () => { const K = [PS.KW.cur, PS.KW.next].find(x => x && x.mon === b.dataset.kfitw); if (K) Seances.download(K.w.spec, K.mon); });
  box.querySelectorAll("[data-kdone]").forEach(b => b.onclick = () => { const [w, d, ok] = b.dataset.kdone.split(":"), K = PS.KW.cur && PS.KW.cur.mon === w ? PS.KW.cur : null; if (!K) return;
    setKeyLog(w, K.t, d, ok === "x" ? null : ok === "1", K.pk); render(); });
  box.querySelectorAll("[data-kfit]").forEach(b => b.onclick = () => { const [t, k] = b.dataset.kfit.split(":"), w = buildRun(t, Seances.fullMin(t, +k), Charge.params().runPace, { ...runKeyCtx(), k: +k }); if (w && w.spec) Seances.download(w.spec); });
  box.querySelectorAll("[data-ovrdel]").forEach(b => b.onclick = () => { const date = b.closest(".dmod").dataset.date; ovRun(date, o => { o.run = 0; }); delete PS.open[date + ":r"]; render(); });
  box.querySelectorAll("[data-ovrreset]").forEach(b => b.onclick = () => { ovRun(b.closest(".dmod").dataset.date, o => { delete o.run; }); render(); });
  box.querySelectorAll("[data-ovrback]").forEach(b => b.onclick = () => { ovRun(b.dataset.ovrback, o => { delete o.run; }); render(); });
  box.querySelectorAll("[data-past]").forEach(b => b.onclick = () => { PS.past = b.dataset.past === "1"; if (!PS.past) Object.keys(PS.open).forEach(k => { if (k < ymd(new Date())) delete PS.open[k]; }); render(); });
  const pa = box.querySelector(".pgall"); if (pa) pa.ontoggle = () => { PS.pgAll = pa.open; };
}
// Un lien #plan= vient de l'extérieur : tout est validé (type, liste, bornes) et le reste est ignoré ; rien d'autre n'est jamais enregistré
const isNum = v => typeof v === "number" && isFinite(v);
const isYmd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseYmd(s)) === s;
function cleanCfg(c) {
  if (!c || typeof c !== "object" || !Array.isArray(c.days) || c.days.length !== 7) return null;
  const days = c.days.map(d => { d = d && typeof d === "object" ? d : {};
    const o = { bike: ["none", "mw", "out", "grp", "any"].includes(d.bike) ? d.bike : "none", dur: isNum(d.dur) ? clamp(Math.round(d.dur), 45, DUR_OUT) : 60, muscu: d.muscu === true };
    if (RUN_SLOTS.includes(d.run)) o.run = d.run;
    if (isNum(d.runDur)) o.runDur = clamp(Math.round(d.runDur), RUN_MIN, 120);
    return o; });
  const g = c.goal && typeof c.goal === "object" ? c.goal : {}, goal = {};
  if (isNum(g.ftp)) goal.ftp = clamp(Math.round(g.ftp), 100, 600);
  if (isNum(g.vo2)) goal.vo2 = clamp(g.vo2, 30, 90);
  if (isYmd(g.date)) goal.date = g.date;
  const out = { v: 2, goal, start: isYmd(c.start) ? c.start : START0, days };
  if (isNum(c.runN)) out.runN = clamp(Math.round(c.runN), 1, 4);
  if (RUN_MODES.includes(c.runMode)) out.runMode = c.runMode;
  return out;
}
function importLink() {
  const h = location.hash; if (!h.startsWith("#plan=")) return false;
  try {
    const raw = h.slice(6).replace(/-/g, "+").replace(/_/g, "/"), o = JSON.parse(decodeURIComponent(escape(atob(raw + "===".slice((raw.length + 3) % 4))))), cfg = cleanCfg(o.c);
    if (cfg) { saveCfg(cfg); setRc(cfg); }
    if (isNum(o.kg) && o.kg >= 35 && o.kg <= 150) store2.set("bwWeight", o.kg);
    if (typeof o.age === "string" && Object.prototype.hasOwnProperty.call(AFY, o.age)) store2.set("bwAge", o.age);
    if (isNum(o.ftp) && o.ftp >= 80 && o.ftp <= 600) store2.set("planFtp", o.ftp);
    toast("Réglages du plan importés sur cet appareil.");
  } catch (e) { toast("Lien de réglages illisible."); }
  history.replaceState(null, "", "#plan");
  return true;
}
// séance prévue un jour donné (pour le bilan) : rien avant la mise en route de ce plan.
// sport "bike" : la séance vélo ou null ; "run" : la séance course ou null ; sans argument : la séance vélo (avec `run` si une course est prévue le même jour),
// sinon la course seule (`sport: "run"`), sinon null
function planItem(key) {
  const since = store2.get("planSince"); if (!since || key < since) return null;
  const d = parseYmd(key), mon = mondayOf(d), form = fitness(), ready = readiness();
  return withWorkouts(effective(mon, cfgFor(mon), ctxFor(mon, form, ready))).items[dayIndex(d, mon)] || null;
}
// séance muscu placée ce jour-là (pour l'entraîneur IA) : { s, label, st } ou null
function muscuOn(key) { const it = planItem(key), m = it && it.muscu; return m && MUSCU[m.s] ? { s: m.s, label: MUSCU[m.s].l, st: m.st } : null; }
function plannedFor(key, sport) {
  const it = planItem(key);
  if (!it) return null;
  const run = it.run ? { day: it.day, date: it.date, t: it.run.t, dur: it.run.dur, slot: it.run.slot, w: it.run.w, label: TYPES[it.run.t].l, sport: "run", st: it.run.st, acts: it.run.acts } : null;
  const bike = it.bike ? { day: it.day, date: it.date, t: it.bike.t, dur: it.bike.dur, place: it.bike.place, w: it.bike.w, label: TYPES[it.bike.t].l, ftp: profile().ftp, st: it.bike.st, acts: it.bike.acts } : null;
  if (sport === "run") return run; if (sport === "bike") return bike;
  return bike ? (run ? { ...bike, run } : bike) : run;
}
// sorties vélo et course d'entraînement faites un jour donné (mêmes règles que le Plan), prévues ou non
function doneOn(key) { const d = parseYmd(key), mon = mondayOf(d), f = weekFacts(mon)[dayIndex(d, mon)]; return f ? f.rides.concat(f.runs) : []; }

// une seule fois par appareil : une FTP saisie issue des tests rampe (245 W et plus) passe à FTP0. Une FTP plus basse
// (un test de 20 min fait depuis, saisi sur un autre appareil et synchronisé) n'est jamais écrasée.
function migrateFtp() {
  if (store2.get("planFtpMig")) return;
  const o = store2.get("planFtp"); if (!o || o >= 245) store2.set("planFtp", FTP0);
  try { localStorage.setItem("planFtpMig", "1"); } catch (e) {}
}
async function open() {
  $("title").textContent = "Mon plan";
  const ok = await Recup.ensure("plan", () => open());
  if (!ok) return;
  render();
}
window.Plan = { open, refresh: () => { if (Nav.curTab() === "plan" && PS.W) render(); }, ftp: () => profile().ftp, plannedFor, watch,
  _auto: autoAvail, _cfgFor: cfgFor,
  _skip: setKeySkip, _key: { week: mon => weekKey(withWorkouts(effective(mon, cfgFor(mon), ctxFor(mon, fitness(), readiness())))), set: setKeyLog, log: keyLog, fix: fixKeyLog, name: runNameOf }, muscuOn, doneOn, hardRide: a => hardRide(a, profile().ftp), TYPES, isKey, _build: build, _zwo: zwo, _ramp: rampFactor, _gen: genWeek, _eff: effective, _cfg: getCfg, _phase: phase,
  _run: { place: placeRuns, hard: hardRun, slot: runSlot, cfg: runCfg, rcFor, setRc, ctx: runCtx, kinds: runKinds, build: buildRun, clean: cleanCfg, tss: runTss, RUN_EASY, RUN_V, RUN_IF, RUN_MIN, RUN_GROW, RUN_DELOAD, RUN_LONG, RUN_HARDMIN } };
if (window.Seances) Seances.setTable(runTable);   // même tableau d'étapes que le détail d'une course
migrateFtp();  // dès le chargement : la Synthèse et la charge lisent la même FTP que le Plan, même sans avoir ouvert le Plan
if (importLink() && Nav.curTab() === "plan") dispatchEvent(new HashChangeEvent("hashchange"));
document.addEventListener("velo:loaded", () => { if (Nav.curTab() === "plan") open(); });
let rt3, lw3 = innerWidth; addEventListener("resize", () => { if (innerWidth === lw3) return; lw3 = innerWidth; clearTimeout(rt3); rt3 = setTimeout(() => { if (Nav.curTab() === "plan" && PS.W) { const a = $("pAna"); if (a) delete a.dataset.sig; render(); } }, 200); });
if (Nav.curTab() === "plan") open();
})();
