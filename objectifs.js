"use strict";
/* Objectifs 2027 (demande de Nathan du 22/12/2026) : Bretagne Ultra Trail (112 km à pied) puis brevet de 600 km à vélo.
   Le Plan garde son moteur ; ce module lui dit, pour chaque semaine à partir de START, à quelle distance des deux dates on est :
   volume de course, séance clé, jour de la sortie longue, séances clés vélo, durée de la longue à vélo, semaines allégées, affûtage, récupération.
   Progression de la course bornée par ce qui a vraiment été couru (cap, volume) : jamais plus de ~10 % au-dessus de la plus longue sortie des
   30 derniers jours (Frandsen et al., BJSM 2025, 5 205 coureurs : risque de blessure × 1,6 à 2,3 au-delà), périostite tibiale en juin 2026.
   API : Objectifs.week(lundi, acts, now) → semaine ou null ; days(lundi, jours, sem) → disponibilités adaptées ; card(), rows(), text(), next().
   Fonctions pures dans Objectifs._ (node tests/objectifs.mjs). Chargé avant plan.js ; sans ce fichier le Plan marche comme avant. */
(() => {
const DAY = 864e5, WEEK = 7 * DAY;
const START = "2027-01-04";              // premier lundi du plan 2027 (l'objectif 2026 finit avec la semaine de tests du 28 décembre)
const KEY = "planEvents";                // dates changées à la main : { but: "2027-04-24", brm: "2027-06-26" } (synchronisé avec le Plan)
// Dates et chiffres : organisateur pour le trail (24 avril 2027, 112 km, ≈ 2 500 m D+, départ 5 h) ; brevet : date provisoire, à choisir au calendrier BRM
const EVENTS = {
  but: { id: "but", sport: "run", name: "Bretagne Ultra Trail", short: "Trail", date: "2027-04-24", km: 112, el: 2500 },
  brm: { id: "brm", sport: "bike", name: "Brevet de 600 km", short: "Brevet", date: "2027-06-26", km: 600 } };
// Trail, par semaines avant la course (index 0 = semaine de la course) : KM de chaque course, la première est la sortie longue du samedi.
// 100 km la dernière semaine avant l'affûtage, avec une répétition générale de 60 km le dimanche, trois semaines avant la course (demande de Nathan du
// 22/12/2026 ; ses repères : 63 km en une semaine, 52 km en une sortie en 2025). 60 km au plus : au-delà, la récupération mange l'affûtage.
// Longue : + 10 % au plus d'une fois sur l'autre jusqu'à S−5 ; le saut à 60 km (big) est la seule exception, et il se mérite (BIG).
// 4 courses par semaine, 5 à partir de S−7. S−5 : longue + dimanche à la suite (sun), pour courir sur jambes fatiguées. e = m de D+ par km, p = min par km.
// K = séances dures à vélo : aucune à partir de S−9, sauf le test FTP de la semaine allégée S−8. L = semaine allégée. rest = jours sans course en début de semaine.
const TRAIL = [
  { d: [5, 4], taper: 1, K: 0 }, { d: [10, 7, 6, 5], key: "rstrides", taper: 1, K: 0, e: 10, p: 6.2 }, { d: [16, 9, 7], taper: 1, K: 0, rest: 2, e: 14, p: 6.5 },
  { d: [60, 12, 10, 10, 8], big: 1, K: 0, e: 20, p: 8 }, { d: [20, 13, 11, 10], L: 1, K: 0, e: 20, p: 7 }, { d: [34, 14, 14, 12, 8], sun: 14, key: "rhill", K: 0 }, { d: [31, 14, 12, 10, 8], key: "rthr", K: 0 }, { d: [28, 13, 11, 8, 8], key: "rhill", K: 0 },
  { d: [17, 11, 9, 7], L: 1, test: 1 }, { d: [25, 14, 12, 9], key: "rthr", K: 0 }, { d: [23, 13, 11, 8], key: "rhill" }, { d: [21, 12, 9, 8], key: "rthr" },
  { d: [13, 8, 7, 5], L: 1 }, { d: [19, 11, 8, 8], key: "rhill" }, { d: [17, 9, 8, 7], key: "rthr" }, { d: [15, 8, 7, 6], key: "rhill" }];
// trail qui tombe à la bonne date pour la répétition (page Klikego lue le 22/12/2026 : Extrême Trail, 60 km, 1 200 m D+, dimanche 4 avril à 8 h 30 au port de Landéda, 10 h au plus ; complet, bourse d'échange)
const REP = { date: "2027-04-04", name: "Trail de l'Aber Wrac'h", place: "Le Folgoët" };
// Rennes Urban Trail (demande de Nathan du 22/12/2026 : « prévois que je fais le 24 km ») : dimanche 11 avril 2027 d'après les calendriers, dossard au tirage au sort.
// Une semaine après les 60 km et 13 jours avant la course : couru en footing, il remplace la longue de l'affûtage (S−2), à volume égal (32 km). need = plus longue des 30 jours.
const RUT = { date: "2027-04-11", name: "Rennes Urban Trail", km: 24, el: 150, need: 22 };
const RUT_ROW = { d: [24, 8], taper: 1, K: 0, rest: 2, e: RUT.el / RUT.km, p: 5.8 };
const BIG = { long: 31, week: 70 };      // pour débloquer les 60 km : une longue de 31 km dans les 30 jours et une semaine à 70 km dans les 3 d'avant
// Après le trail : deux semaines pour récupérer, puis montée vers le brevet (durée de la longue du samedi, par semaines avant ; 10 h = plafond du Plan)
const RECOV = [{ d: [], sat: 60, rec: 1, K: 0 }, { d: [], sat: 120, rec: 1, K: 0 }];
const BREVET = [{ sat: 0, taper: 1, K: 0 }, { sat: 150, taper: 1, K: 0 }, { sat: 420 }, { sat: 600, t: "300 km" }, { sat: 180, L: 1 }, { sat: 480, t: "200 km" }, { sat: 300 }];
const BREVET_RUN = [7, 5];                // course d'entretien pendant la préparation du brevet (km)
const CAP = { up: 1.1, floor: 10, vol: 1.15, volMin: 25, min: 5 };
// Allures (min par km), mesurées sur ses courses : footing 5,5 (médiane de nov.-déc. 2026) ; longues à plus de 24 m de D+ par km en 2025 : 7,2 à 7,4.
// La longue commence presque plate et devient plus vallonnée que la course (32 m par km contre 22) entre S−15 et S−7 : les cuisses se préparent aux descentes.
const FOOT = 5.5, LONG_P = [6, 7.4], LONG_E = [8, 32];
const hilly = w => Math.max(0, Math.min(1, (15 - w) / 8)), rowOf = w => TRAIL[Math.min(w, TRAIL.length - 1)] || {};
const longP = w => rowOf(w).p || LONG_P[0] + (LONG_P[1] - LONG_P[0]) * hilly(w), longE = w => rowOf(w).e || LONG_E[0] + (LONG_E[1] - LONG_E[0]) * hilly(w);
// Points de décision avant de partir sur 112 km (sinon le 59 km du même jour)
const GATES = [
  { d: "2027-01-31", t: "volume", need: 35, txt: "au moins 35 km de course par semaine en moyenne depuis le 4 janvier" },
  { d: "2027-03-28", t: "long", need: 31, txt: "une sortie d'au moins 31 km dans les 30 derniers jours : elle débloque les 60 km" },
  { d: "2027-04-04", t: "long", need: 50, txt: "la répétition de 60 km, 50 au moins, sans douleur au tibia le lendemain" }];

const pad = n => String(n).padStart(2, "0");
const parse = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addD = (d, n) => { const t = new Date(d); t.setDate(t.getDate() + n); return t; };
const monday = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; };
const r5 = m => Math.round(m / 5) * 5;
const hm = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + pad(m % 60) : ""}` : `${m} min`;
const dL = d => { const t = parse(d); return `${t.getDate() === 1 ? "1er" : t.getDate()} ${t.toLocaleDateString("fr-FR", { month: "long" })}`; };
const nf0 = n => Math.round(n).toLocaleString("fr-FR");
const okDate = s => typeof s === "string" && /^20\d\d-\d\d-\d\d$/.test(s) && ymd(parse(s)) === s;
const isRun = a => window.Charge ? window.Charge.RUN_TYPES.has(a.t) : /run/.test(a.t);

function saved() { let o = null; try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) {} return o && typeof o === "object" ? o : {}; }
function events() { const s = saved(); return Object.fromEntries(Object.entries(EVENTS).map(([k, e]) => [k, { ...e, date: okDate(s[k]) ? s[k] : e.date, own: okDate(s[k]) }])); }
// le trail reste avant le brevet, et rien avant le début du plan : une date qui casse l'ordre est refusée
function setDate(id, date) {
  const E = events(); if (!E[id] || !okDate(date) || date <= START) return false;
  if (id === "but" ? date >= E.brm.date : date <= E.but.date) return false;
  try { localStorage.setItem(KEY, JSON.stringify({ ...saved(), [id]: date })); } catch (e) { return false; } return true;
}
const weeksTo = (mon, date) => Math.round((monday(parse(date)) - mon) / WEEK);

// ce qui a été couru, en km : plus longue sortie des 30 jours d'avant `t`, total d'une semaine
const kmOf = a => (a.m > 0 ? a.m / 1000 : a.km) || 0, sumA = L => L.reduce((s, x) => s + x, 0);
function ran(acts, t) { const from = t - 30 * DAY; return Math.max(0, ...(acts || []).filter(a => isRun(a) && a.dt >= from && a.dt < t).map(kmOf)); }
function weekKm(acts, mon) { const e = addD(mon, 7); return sumA((acts || []).filter(a => isRun(a) && a.dt >= mon && a.dt < e).map(kmOf)); }
// km bornés : longue ≤ 1,1 × la plus longue des 30 derniers jours, volume ≤ 1,15 × la meilleure des 3 semaines d'avant.
// Semaine à venir (aperçu) : la semaine en cours compte comme faite selon le plan.
function bounded(d, mon, acts, now, curPlan) {
  if (!d.length) return { d: [], capped: false };
  const cur = monday(now), fut = +mon > +cur, ref = fut ? now : +mon;
  let L = ran(acts, ref); if (fut && curPlan && curPlan.d.length) L = Math.max(L, curPlan.d[0]);
  const long = Math.min(d[0], Math.max(CAP.floor, Math.round(L * CAP.up)));
  const best = Math.max(...[1, 2, 3].map(i => { const m = addD(mon, -7 * i); return Math.max(weekKm(acts, m), fut && +m === +cur && curPlan ? sumA(curPlan.d) : 0); })), V = Math.max(CAP.volMin, best * CAP.vol);
  // volume trop haut : on raccourcit d'abord, puis on retire la plus courte
  let out = d.slice(1); const fit = () => { const k = Math.min(1, Math.max(0, V - long) / (sumA(out) || 1)); return out.map(x => Math.min(x, Math.round(x * k))); };
  let r = fit(); while (r.length && r[r.length - 1] < CAP.min && sumA(d) > V) { out = out.slice(0, -1); r = fit(); }
  return { d: [long, ...r], capped: long < d[0] - .5 || sumA(r) < sumA(d.slice(1)) * .95 };
}

function raw(mon) {   // ligne du tableau qui vaut pour cette semaine : { ev, w, ... } ou null
  const m = monday(mon); if (ymd(m) < START) return null;
  const E = events(), wt = weeksTo(m, E.but.date), wb = weeksTo(m, E.brm.date);
  if (wt === 2 && ymd(addD(m, 6)) === RUT.date) return { ev: "but", w: wt, ...RUT_ROW, side: RUT };   // autre date de trail : l'Urban Trail n'est plus dans l'affûtage, la semaine reste normale
  if (wt >= 0) return { ev: "but", w: wt, ...TRAIL[Math.min(wt, TRAIL.length - 1)] };
  if (wb < 0) return null;
  if (wt >= -RECOV.length && wb > 1) return { ev: "rec", w: wb, ...RECOV[-wt - 1] };
  return { ev: "brm", w: wb, d: wb === 0 ? [] : wb === 1 ? [5] : BREVET_RUN, ...BREVET[Math.min(wb, BREVET.length - 1)] };
}
function week(mon, acts, now = Date.now()) {
  const m = monday(mon); let R = raw(m); if (!R) return null;
  const sideNo = R.side && ran(acts, Math.min(+now, +m)) < RUT.need && +m <= +monday(now); if (sideNo) R = { ev: R.ev, w: R.w, ...TRAIL[2] };   // pas assez couru : pas de 24 km
  const cur = monday(now), prevR = +m > +cur ? raw(cur) : null;
  // répétition de 60 km : hors bornes, mais seulement si la préparation a été faite ; sinon la semaine redevient une semaine normale, bornée
  const ref = +m > +cur ? +now : +m, open = R.big && ran(acts, ref) >= BIG.long && Math.max(...[1, 2, 3].map(i => weekKm(acts, addD(m, -7 * i)))) >= BIG.week;
  const B = open ? { d: R.d, capped: false } : bounded(R.d || [], m, acts, +now, prevR), E = events(), light = !!(R.L || R.taper || R.rec), trail = R.ev === "but";
  const K = R.K != null ? R.K : 1, w = R.w, cyc = trail ? `Trail, S−${w}` : R.ev === "rec" ? "Récupération après le trail" : `Brevet, S−${w}`;
  const focus = trail
    ? w === 0 ? `Semaine du ${E.but.name} : du repos, deux footings courts, du sommeil` : R.side ? `Affûtage : ${RUT.name} dimanche, couru en footing ; le reste de la semaine, tu récupères` : R.taper ? "Affûtage : le volume baisse, les jambes se rechargent" : R.L ? `Semaine allégée${R.test ? " avec test FTP" : ""} : les tendons et les os s'adaptent maintenant` : open ? "Répétition générale : 60 km dimanche à l'effort de la course, le reste de la semaine très facile" : R.sun ? "Trail : longue le samedi, puis on recourt le dimanche sur jambes fatiguées, exprès" : w > 8 ? "Trail : on construit le volume à pied, le vélo entretient sans choc" : "Trail : sortie longue vallonnée le samedi, vélo facile autour ; la seule séance dure est à pied"
    : R.ev === "rec" ? "Récupération après le trail : pas de course, vélo très facile" : w === 0 ? `Semaine du ${E.brm.name.toLowerCase()} : du repos et du sommeil` : R.taper ? "Affûtage avant le brevet" : R.L ? "Semaine allégée avant la dernière montée vers le brevet" : `Brevet : ${R.t ? `sortie de ${R.t}` : `sortie longue de ${hm(R.sat)}`} le samedi`;
  const min = B.d.map((x, i) => r5(x * (trail && w > 0 && !i ? R.big && !open ? LONG_P[1] : R.p || longP(w) : FOOT))), lg = trail && w > 0 && B.d.length ? B.d[0] : null;
  return { ev: R.ev, w, light, taper: !!R.taper, km: B.d, total: sumA(B.d), durs: min, long: lg ? min[0] : null, longKm: lg, longEl: lg ? Math.round(lg * (R.e || longE(w)) / 50) * 50 : null, plan: R.d || [], big: !!open, ...(open && ymd(addD(m, 6)) === REP.date ? { rep: REP } : {}), bigNo: !!(R.big && !open), ...(R.side && !B.capped ? { side: R.side } : {}), sideNo: !!sideNo, rest: R.rest || 0, ...(R.sun && B.d[1] ? { sunKm: Math.min(R.sun, B.d[1]) } : {}), capped: B.capped, key: R.key || null, cyc, sat: R.sat,
    race: w === 0 && R.ev !== "rec" ? E[R.ev] : null,
    ph: { wi: 0, block: 1, wk: 1, deload: light, final: false, kind: w % 2 ? 1 : 2, test: R.test ? "test" : null, focus, cyc: cyc + (R.L ? " (allégée)" : ""), K, runDay: trail && w > 0 ? open || R.side ? 6 : 5 : null } };
}
// disponibilités de la semaine : les tiennes, avec la place de la sortie longue
function days(mon, D, W) {
  if (!W) return D;
  const out = D.map(x => ({ ...x })), off = d => { out[d].bike = "none"; }, on = d => out[d].bike && out[d].bike !== "none", max = (d, m) => { if (on(d)) out[d].dur = Math.min(out[d].dur, m); };
  if (W.ev === "but") {
    off(5); for (let d = 0; d < 5; d++) max(d, 60);
    if (on(6)) { out[6].bike = "any"; out[6].dur = Math.min(out[6].dur, W.light ? 90 : 120); }
    if (W.plan.length >= 5) { [1, 4].forEach(off); max(2, 45); max(3, 45); max(6, 90); }   // 63 km et plus à pied : le vélo se réduit à trois sorties faciles
    if (W.big) { [3, 6].forEach(off); out.forEach((x, d) => { if (d >= 2) x.muscu = false; }); }   // semaine des 60 km : pas de vélo du jeudi au dimanche, ni jambes ni muscu dès mercredi
    if (W.sunKm || W.side) off(6);
    if (W.side) off(4);
    if (W.rest) for (let d = 0; d < W.rest; d++) off(d);
    if (W.w === 1) { [0, 2, 4].forEach(off); max(1, 45); max(3, 45); max(6, 60); }
    if (W.w === 0) { [0, 2, 3, 4, 6].forEach(off); max(1, 45); }
    if (W.taper) out.forEach((x, d) => { if (W.w === 0 || d >= 2) x.muscu = false; });   // plus de jambes ni de muscu tardive avant la course
  } else {
    for (let d = 0; d < 5; d++) max(d, W.ev === "rec" ? 45 : 75);
    if (W.ev === "rec") { [0, 2, 4, 6].forEach(off); out[5] = { ...out[5], bike: "any", dur: W.sat }; if (!on(1)) out[1] = { ...out[1], bike: "mw", dur: 45 }; if (W.sat <= 60) out.forEach((x, d) => { if (d >= 2) x.muscu = false; }); }   // première semaine : pas de jambes
    else { out[5] = W.sat ? { ...out[5], bike: "out", dur: W.sat, muscu: false } : { ...out[5], bike: "none", muscu: false };
      if (W.w <= 1) off(6); else max(6, 90);
      if (W.sat >= 300 || W.taper) off(4);
      if (W.w === 0) [2, 3].forEach(off);
      if (W.taper) out.forEach((x, d) => { if (W.w === 0 ? d >= 1 : d >= 2) x.muscu = false; }); }
  }
  return out;
}
// contenu de la sortie longue de trail : au cardio, jamais à l'allure de la route. tr = { km, el } de la semaine
function longWork(w, dur, tr) {
  const { km, el, big, side } = tr, p = dur / km;
  if (side) return { ...w, title: `${side} ${nf0(km)} km · en footing`, km, steps: w.steps.map(s => ({ ...s, pace: null, plo: null, phi: null, km: s.d / 60 / p, sub: s.label === "Sortie longue" ? "allure footing, on marche dans les escaliers" : s.sub })),
    goal: `${nf0(km)} km et ${nf0(el)} m de D+ dans Rennes, en ${hm(dur)} environ : allure footing, 5:45 à 6:00 /km, sous 150 bpm. Pas de chrono : tu sors de 60 km et les 112 km arrivent dans 13 jours, une course rapide ici se paierait là-bas. Pars en fond de peloton pour ne pas te faire emmener. Vendredi, tibia sensible ou descentes d'escalier encore douloureuses : tu laisses passer.` };
  if (big) return { ...w, title: `Répétition générale ${nf0(km)} km · ${nf0(el)} m D+`, km, steps: w.steps.map(s => ({ ...s, pace: null, plo: null, phi: null, km: s.d / 60 / p, sub: s.label === "Sortie longue" ? "marche dès que ça monte, ravito toutes les 30 min" : s.sub })),
    goal: `${nf0(km)} km en ${hm(dur)} environ, à l'effort du jour J et pas plus vite : marche active dans toutes les montées, trot facile ailleurs. Départ tôt, sac, chaussures, bâtons et ravito de la course, 60 g de glucides par heure du début à la fin. Le but est de finir en ayant encore envie de courir. Passe près d'une gare ou de chez toi tous les 20 km : tibia au-dessus de 2/10, tu t'arrêtes.` };
  return { ...w, title: `Longue trail ${nf0(km)} km · ${nf0(el)} m D+`, km, steps: w.steps.map(s => ({ ...s, pace: null, plo: null, phi: null, km: s.d / 60 / p, sub: s.label === "Sortie longue" ? "chemins, marche dans les montées raides" : s.sub })),
    goal: `${nf0(km)} km, environ ${hm(dur)}, au cardio et pas à l'allure : zone 2 (sous 150 bpm environ), marche active dès que ça monte raide. Vise ${nf0(el)} m de D+. ${dur >= 90 ? "Sac, chaussures et ravito du jour J : 60 g de glucides par heure, à répéter chaque samedi. " : ""}Tibia au-dessus de 2/10 : tu coupes et tu rentres en marchant.` };
}
// km d'un footing du plan, à partir de sa durée arrondie à 5 min
const footKm = min => Math.round(min / FOOT);

// ---- où j'en suis
function gates(acts, now) {
  return GATES.map(g => { const end = +addD(parse(g.d), 1), past = now >= end, t = Math.min(now, end);
    const v = g.t === "long" ? ran(acts, t) : (() => { const s = parse(START), n = Math.max(0, Math.min(4, Math.floor((monday(t) - s) / WEEK) + (past ? 1 : 0))); return n ? Array.from({ length: n }, (_, i) => weekKm(acts, addD(s, 7 * i))).reduce((a, b) => a + b, 0) / n : null; })();
    return { ...g, v, past, ok: v != null && v >= g.need }; });
}
function next(now = Date.now()) { return Object.values(events()).filter(e => +addD(parse(e.date), 1) > now).sort((a, b) => a.date < b.date ? -1 : 1).map(e => ({ ...e, left: Math.round((parse(e.date) - new Date(now).setHours(0, 0, 0, 0)) / DAY) })); }
function answer(acts, now) {
  const N = next(now); if (!N.length) return "Tes deux objectifs sont passés : choisis les suivants.";
  const e = N[0], W = week(monday(now), acts, now), G = gates(acts, now), bad = G.find(g => g.past && !g.ok);
  const when = e.left === 0 ? "c'est aujourd'hui" : `dans ${e.left} jour${e.left > 1 ? "s" : ""}`;
  if (e.id === "but" && bad && W) return `${e.name} ${when}. Point du ${dL(bad.d)} manqué : pars plutôt sur le 59 km, le même jour.`;
  if (!W) return `${e.name} ${when}. Sa préparation commence le lundi ${dL(START)} ; d'ici là, tu suis ta reprise.`;
  if (W.race) return `${W.race.name} ${when} : plus rien à gagner à l'entraînement, tout à gagner au repos.`;
  const T = W.total, f = weekKm(acts, monday(now));
  return `${e.name} ${when}. ${W.ph.cyc} : ${T ? `${nf0(T)} km de course cette semaine${W.long ? `, dont une longue de ${nf0(W.longKm)} km (≈ ${hm(W.long)})` : ""}${f ? ` ; ${nf0(f)} km déjà faits` : ""}` : "pas de course cette semaine"}${W.ev !== "but" && W.sat ? `, ${hm(W.sat)} de vélo samedi` : ""}.${W.capped ? " Volume ramené à ce que tu as vraiment couru ces dernières semaines." : ""}`;
}
// une ligne par objectif : { name, date, txt }
function rows(acts, now = Date.now()) {
  const out = (acts || []).filter(a => a.t === "Ride" && a.dt <= now && a.dt >= now - 365 * DAY), big = L => L.reduce((b, a) => !b || a.m > b.m ? a : b, null);
  const b8 = big(out.filter(a => a.dt >= now - 56 * DAY)), b1 = big(out), r30 = ran(acts, now), W2 = {}; (acts || []).forEach(a => { if (isRun(a) && a.dt <= now && a.dt >= now - 730 * DAY) { const k = +monday(a.dt); W2[k] = (W2[k] || 0) + kmOf(a); } }); const best = Math.max(0, ...Object.values(W2));
  return next(now).map(e => ({ ...e, txt: e.sport === "run" ? `${nf0(e.km)} km, ≈ ${nf0(e.el)} m D+. ${e.left > 27 ? `Le plan monte à ${nf0(sumA(TRAIL[3].d))} km dans la semaine, dont ${nf0(TRAIL[3].d[0])} km le dimanche (≈ ${hm(r5(TRAIL[3].d[0] * longP(3)))}), trois semaines avant${ymd(addD(monday(parse(e.date)), -15)) === REP.date ? ` : le ${REP.name} (60 km, complet : bourse d'échange sur Klikego) tombe pile ce jour-là` : ""}. ` : ""}${ymd(new Date(now)) <= RUT.date && (raw(parse(RUT.date)) || {}).side ? `${RUT.name} (${RUT.km} km) le ${dL(RUT.date)}, en footing. ` : ""}Ta plus longue à pied des 30 derniers jours : ${r30 ? `${nf0(r30)} km` : "aucune"}${best ? ` ; ta plus grosse semaine sur deux ans : ${nf0(best)} km` : ""}.`
    : `Ta plus longue sortie dehors : ${b8 ? `${nf0(b8.m / 1000)} km ces 8 semaines` : "aucune ces 8 semaines"}${b1 && (!b8 || b1.m > b8.m) ? `, ${nf0(b1.m / 1000)} km sur un an` : ""}. Montée après le trail : 200 km, puis 300 km.` }));
}
const text = (acts, now = Date.now()) => next(now).map(e => `${e.name} (${e.km} km${e.el ? `, ${e.el} m D+` : ""}) le ${e.date}, dans ${e.left} jours${e.id === "brm" && !e.own ? " (date provisoire)" : ""}`).join(" ; ") + `. ${answer(acts, now)}`;

function card(acts, now = Date.now(), edit = false) {
  const E = events(), N = next(now); if (!N.length) return "";
  const s0 = parse(START), n = weeksTo(s0, E.but.date) + 1, cur = monday(now), wk = Array.from({ length: Math.max(0, Math.min(n, 26)) }, (_, i) => { const m = addD(s0, 7 * i), R = raw(m); return { m, w: R.w, d: R.d || [], key: R.key, sun: R.sun, p: sumA(R.d || []), f: weekKm(acts, m), L: R.L, side: R.side, e: R.e, pc: R.p, now: +m === +cur, race: R.w === 0 }; });
  const max = Math.max(...wk.map(x => Math.max(x.p, x.f)), 1), G = gates(acts, now), dS = d => `${d.getDate()}/${d.getMonth() + 1}`, KN = { rhill: "côtes", rthr: "seuil", rstrides: "lignes droites" };
  const live = E.but.date >= ymd(new Date(now)) && wk.length;
  const bars = live ? `<div class="obbars" role="img" aria-label="Km de course par semaine jusqu'au trail, de ${nf0(wk[0].p)} à ${nf0(max)}">${wk.map(x => `<i class="${x.now ? "now" : ""}"><em>${nf0(x.p)}</em><span><b style="height:${x.p / max * 100}%"></b><u style="height:${Math.min(100, x.f / max * 100)}%"></u></span><small>${x.race ? "J" : `S−${x.w}`}</small></i>`).join("")}</div>
    <p class="note">Km de course par semaine : prévu en gris, fait en orange. Une semaine sur quatre est allégée ; la semaine de la course, les ${E.but.km} km sont en plus.</p>
    <details class="pgall obweeks"><summary>Voir les ${wk.length} semaines en km</summary><div class="obtab"><table><thead><tr><th>Lundi</th><th>Total km</th><th>Longue km</th><th>D+ m</th><th>Autres km</th></tr></thead><tbody>${wk.map(x => `<tr class="${x.now ? "now" : ""}"><td>${dS(x.m)}${x.L ? " <small>allégée</small>" : ""}</td><td><b>${nf0(x.p)}</b>${x.race ? "<small>+ la course</small>" : ""}${x.f ? `<small>${nf0(x.f)} faits</small>` : ""}</td><td>${x.race ? E.but.km : `${x.d[0]}<small>≈ ${hm(r5(x.d[0] * (x.pc || longP(x.w))))}</small>`}</td><td>${nf0(x.race ? E.but.el : Math.round(x.d[0] * (x.e || longE(x.w)) / 50) * 50)}</td><td>${(x.race ? x.d : x.d.slice(1)).join(" + ")}${x.w === 3 ? "<small>60 le dimanche</small>" : x.side ? "<small>Urban Trail</small>" : x.sun ? `<small>dont dimanche ${x.sun}${x.key ? `, ${KN[x.key]}` : ""}</small>` : x.key ? `<small>dont ${KN[x.key]}</small>` : ""}</td></tr>`).join("")}</tbody></table></div>
    <p class="note">Durées estimées à tes allures : footing à 5:30 /km, longue de 6:00 à 7:24 /km à mesure qu'elle devient vallonnée, 8:00 /km pour les 60 km (marche et ravitos compris). Le Plan réduit une semaine si tu as peu couru avant.</p></details>` : "";
  const li = e => `<div class="obrow"><b>${e.name}</b><span>${dL(e.date)} ${e.date.slice(0, 4)} · J−${e.left}${e.id === "brm" && !e.own ? " · date provisoire" : ""}</span><p>${e.txt}</p></div>`;
  const gl = E.but.date >= ymd(new Date(now)) ? `<ul class="obgates">${G.map(g => `<li class="${g.past ? g.ok ? "ok" : "ko" : ""}"><b>${dL(g.d)}</b> ${g.txt}${g.v ? ` <small>(${g.t === "long" ? "ta plus longue" : "ta moyenne"} : ${nf0(g.v)} km)</small>` : ""}${g.past ? g.ok ? " ✓" : " : pas atteint, prends le 59 km" : ""}</li>`).join("")}</ul>` : "";
  const form = edit ? `<form id="obForm" class="obform">${Object.values(E).map(e => `<label>${e.name} <input type="date" name="${e.id}" value="${e.date}"></label>`).join("")}<button class="btn2 primary">Enregistrer</button><button type="button" class="btn2 ghost" id="obCancel">Annuler</button><p class="note">Brevets de 600 km repérés en Bretagne pour 2027, à vérifier auprès des clubs : Pontivy le 5 juin, Bruz et Loudéac le 12 juin, Guipavas le 26 juin.</p></form>` : `<button class="lnk" id="obEdit">Changer les dates</button>`;
  return `<section class="card span12 obj27" id="pObj"><h2>Objectifs 2027 <small>le Plan est calé dessus</small></h2>
    <p class="tdmsg">${answer(acts, now)}</p><div class="obrows">${rows(acts, now).map(li).join("")}</div>${bars}
    ${gl ? `<p class="obt">Trois points avant de partir sur ${EVENTS.but.km} km</p>${gl}` : ""}${form}</section>`;
}
// form : enregistre les dates changées ; rend un message d'erreur ou null
function save(form) {
  const E = events(), v = Object.fromEntries(Object.keys(E).map(k => [k, form.elements[k].value]));
  if (!okDate(v.but) || !okDate(v.brm) || v.but <= START || v.brm <= v.but) return "Le trail doit venir après le 4 janvier 2027, et le brevet après le trail.";
  const o = { ...saved() }; for (const k of Object.keys(E)) if (v[k] !== E[k].date) o[k] = v[k];
  try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { return "Enregistrement impossible sur cet appareil."; } return null;
}
window.Objectifs = { week, days, longWork, footKm, card, rows, text, answer, next, save, _: { START, KEY, EVENTS, TRAIL, BREVET, RECOV, CAP, GATES, BIG, RUT, events, setDate, raw, bounded, gates, ran, weekKm, longP, longE, weeksTo, monday, hm } };
})();
