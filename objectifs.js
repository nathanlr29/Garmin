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
// Trail, par semaines avant la course (index 0 = semaine de la course) : durées en min, la première est la sortie longue du samedi.
// Quatre courses par semaine au plus (moins de jours d'impact pour les tibias, le vélo complète). K = séances dures à vélo : aucune dès que la
// longue dépasse 2 h 30, la seule séance dure est alors à pied. L = semaine allégée. Longue : + 10 % au plus d'une fois sur l'autre, 3 h 25 au plus haut trois semaines avant.
const TRAIL = [
  { d: [30, 25], taper: 1, K: 0 }, { d: [80, 45, 40, 30], key: "rstrides", taper: 1, K: 0 }, { d: [140, 60, 45, 40], key: "rstrides", taper: 1, K: 1 },
  { d: [205, 80, 60, 45], key: "rhill", K: 0 }, { d: [110, 50, 45, 40], L: 1 }, { d: [185, 75, 60, 45], key: "rhill", K: 0 }, { d: [170, 70, 55, 45], key: "rthr", K: 0 }, { d: [155, 65, 55, 45], key: "rhill", K: 0 },
  { d: [90, 45, 40, 40], L: 1, test: 1 }, { d: [140, 60, 50, 45], key: "rthr" }, { d: [125, 60, 50, 45], key: "rhill" }, { d: [115, 55, 45, 45], key: "rthr" },
  { d: [65, 40, 35, 30], L: 1 }, { d: [105, 50, 45, 40], key: "rhill" }, { d: [95, 45, 40, 40], key: "rthr" }, { d: [85, 45, 40, 30], key: "rhill" }];
// Après le trail : deux semaines pour récupérer, puis montée vers le brevet (durée de la longue du samedi, par semaines avant ; 10 h = plafond du Plan)
const RECOV = [{ d: [], sat: 60, rec: 1, K: 0 }, { d: [], sat: 120, rec: 1, K: 0 }];
const BREVET = [{ sat: 0, taper: 1, K: 0 }, { sat: 150, taper: 1, K: 0 }, { sat: 420 }, { sat: 600, t: "300 km" }, { sat: 180, L: 1 }, { sat: 480, t: "200 km" }, { sat: 300 }];
const BREVET_RUN = [40, 30];             // course d'entretien pendant la préparation du brevet
const CAP = { up: 1.1, floor: 60, vol: 1.15, volMin: 150, min: 25 };
const PACE = 7.2, CLIMB = 22;            // sortie longue de trail : min par km (marche en montée comprise) et m de D+ par km (celui de la course)
// Points de décision avant de partir sur 112 km (sinon le 59 km du même jour)
const GATES = [
  { d: "2027-01-31", t: "volume", need: 185, txt: "au moins 3 h 05 de course par semaine en moyenne depuis le 4 janvier" },
  { d: "2027-03-28", t: "long", need: 165, txt: "une sortie d'au moins 2 h 45 dans les 30 derniers jours" }];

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

// ce qui a été couru : minutes de chaque semaine d'avant, plus longue sortie des 30 jours d'avant `t`
function ran(acts, t) { const from = t - 30 * DAY; return Math.max(0, ...(acts || []).filter(a => isRun(a) && a.dt >= from && a.dt < t).map(a => a.mt / 60)); }
function weekMin(acts, mon) { const e = addD(mon, 7); return (acts || []).filter(a => isRun(a) && a.dt >= mon && a.dt < e).reduce((s, a) => s + a.mt / 60, 0); }
// durées bornées : longue ≤ 1,1 × la plus longue des 30 derniers jours, volume ≤ 1,15 × la meilleure des 3 semaines d'avant.
// Semaine à venir (aperçu) : la semaine en cours compte comme faite selon le plan.
function bounded(d, mon, acts, now, curPlan) {
  if (!d.length) return { d: [], capped: false };
  const cur = monday(now), fut = +mon > +cur, ref = fut ? now : +mon;
  let L = ran(acts, ref); if (fut && curPlan && curPlan.d.length) L = Math.max(L, curPlan.d[0]);
  const long = Math.min(d[0], Math.max(CAP.floor, r5(L * CAP.up)));
  let V = Math.max(...[1, 2, 3].map(i => { const m = addD(mon, -7 * i); return Math.max(weekMin(acts, m), fut && +m === +cur && curPlan ? curPlan.d.reduce((s, x) => s + x, 0) : 0); }));
  V = Math.max(CAP.volMin, V * CAP.vol);
  const rest = d.slice(1), R = rest.reduce((s, x) => s + x, 0), k = Math.min(1, Math.max(0, V - long) / (R || 1));
  // volume trop haut : on raccourcit d'abord, puis on retire la plus courte
  let out = rest.map(m => Math.min(m, r5(m * k))); while (out.length && out[out.length - 1] < CAP.min) { out.pop(); const S = out.reduce((s, x) => s + x, 0), q = Math.min(1, Math.max(0, V - long) / (rest.slice(0, out.length).reduce((s, x) => s + x, 0) || 1)); if (S) out = rest.slice(0, out.length).map(m => Math.min(m, r5(m * q))); }
  return { d: [long, ...out], capped: long < d[0] - 4 || k < .97 };
}

function raw(mon) {   // ligne du tableau qui vaut pour cette semaine : { ev, w, ... } ou null
  const m = monday(mon); if (ymd(m) < START) return null;
  const E = events(), wt = weeksTo(m, E.but.date), wb = weeksTo(m, E.brm.date);
  if (wt >= 0) return { ev: "but", w: wt, ...TRAIL[Math.min(wt, TRAIL.length - 1)] };
  if (wb < 0) return null;
  if (wt >= -RECOV.length && wb > 1) return { ev: "rec", w: wb, ...RECOV[-wt - 1] };
  return { ev: "brm", w: wb, d: wb === 0 ? [] : wb === 1 ? [30] : BREVET_RUN, ...BREVET[Math.min(wb, BREVET.length - 1)] };
}
function week(mon, acts, now = Date.now()) {
  const m = monday(mon), R = raw(m); if (!R) return null;
  const cur = monday(now), prevR = +m > +cur ? raw(cur) : null;
  const B = bounded(R.d || [], m, acts, +now, prevR), E = events(), light = !!(R.L || R.taper || R.rec), trail = R.ev === "but";
  const K = R.K != null ? R.K : 1, w = R.w, cyc = trail ? `Trail, S−${w}` : R.ev === "rec" ? "Récupération après le trail" : `Brevet, S−${w}`;
  const focus = trail
    ? w === 0 ? `Semaine du ${E.but.name} : du repos, deux footings courts, du sommeil` : R.taper ? "Affûtage : le volume baisse, les jambes se rechargent" : R.L ? `Semaine allégée${R.test ? " avec test FTP" : ""} : les tendons et les os s'adaptent maintenant` : w > 8 ? "Trail : on construit le volume à pied, le vélo entretient sans choc" : "Trail : sortie longue vallonnée le samedi, vélo facile autour ; la seule séance dure est à pied"
    : R.ev === "rec" ? "Récupération après le trail : pas de course, vélo très facile" : w === 0 ? `Semaine du ${E.brm.name.toLowerCase()} : du repos et du sommeil` : R.taper ? "Affûtage avant le brevet" : R.L ? "Semaine allégée avant la dernière montée vers le brevet" : `Brevet : ${R.t ? `sortie de ${R.t}` : `sortie longue de ${hm(R.sat)}`} le samedi`;
  return { ev: R.ev, w, light, taper: !!R.taper, durs: B.d, long: trail && w > 0 && B.d.length ? B.d[0] : null, plan: R.d || [], capped: B.capped, key: R.key || null, cyc, sat: R.sat,
    race: w === 0 && R.ev !== "rec" ? E[R.ev] : null,
    ph: { wi: 0, block: 1, wk: 1, deload: light, final: false, kind: w % 2 ? 1 : 2, test: R.test ? "test" : null, focus, cyc: cyc + (R.L ? " (allégée)" : ""), K, runDay: trail && w > 0 ? 5 : null } };
}
// disponibilités de la semaine : les tiennes, avec la place de la sortie longue
function days(mon, D, W) {
  if (!W) return D;
  const out = D.map(x => ({ ...x })), off = d => { out[d].bike = "none"; }, on = d => out[d].bike && out[d].bike !== "none", max = (d, m) => { if (on(d)) out[d].dur = Math.min(out[d].dur, m); };
  if (W.ev === "but") {
    off(5); for (let d = 0; d < 5; d++) max(d, 60);
    if (on(6)) { out[6].bike = "any"; out[6].dur = Math.min(out[6].dur, W.light ? 90 : 120); }
    if (W.plan[0] >= 150) off(4);                                         // grosses semaines : veille de la longue sans vélo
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
// contenu de la sortie longue de trail : au temps et à l'effort, jamais à l'allure de la route
function longWork(w, dur) {
  const km = dur / PACE, el = Math.round(km * CLIMB / 50) * 50;
  return { ...w, title: `Sortie longue trail ${hm(dur)} · ≈ ${nf0(el)} m D+`, km, steps: w.steps.map(s => ({ ...s, pace: null, plo: null, phi: null, km: s.d / 60 / PACE, sub: s.label === "Sortie longue" ? "chemins, marche dans les montées raides" : s.sub })),
    goal: `Au temps et au cardio, pas à l'allure : zone 2 (sous 150 bpm environ), marche active dès que ça monte raide. Vise ${nf0(el)} m de D+, le rythme de la course (${CLIMB} m par km). ${dur >= 90 ? "Sac, chaussures et ravito du jour J : 60 g de glucides par heure, à répéter chaque samedi. " : ""}Tibia au-dessus de 2/10 : tu coupes et tu rentres en marchant.` };
}

// ---- où j'en suis
function gates(acts, now) {
  return GATES.map(g => { const end = +addD(parse(g.d), 1), past = now >= end, t = Math.min(now, end);
    const v = g.t === "long" ? ran(acts, t) : (() => { const s = parse(START), n = Math.max(0, Math.min(4, Math.floor((monday(t) - s) / WEEK) + (past ? 1 : 0))); return n ? Array.from({ length: n }, (_, i) => weekMin(acts, addD(s, 7 * i))).reduce((a, b) => a + b, 0) / n : null; })();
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
  const T = W.durs.reduce((s, x) => s + x, 0), f = Math.round(weekMin(acts, monday(now)));
  return `${e.name} ${when}. ${W.ph.cyc} : ${T ? `${hm(T)} de course cette semaine${W.long ? `, dont une longue de ${hm(W.long)}` : ""}${f ? ` (${hm(f)} déjà faites)` : ""}` : "pas de course cette semaine"}${W.ev !== "but" && W.sat ? `, ${hm(W.sat)} de vélo samedi` : ""}.${W.capped ? " Volume ramené à ce que tu as vraiment couru ces dernières semaines." : ""}`;
}
// une ligne par objectif : { name, date, txt }
function rows(acts, now = Date.now()) {
  const out = (acts || []).filter(a => a.t === "Ride" && a.dt <= now && a.dt >= now - 365 * DAY), big = L => L.reduce((b, a) => !b || a.m > b.m ? a : b, null);
  const b8 = big(out.filter(a => a.dt >= now - 56 * DAY)), b1 = big(out), r30 = ran(acts, now);
  return next(now).map(e => ({ ...e, txt: e.sport === "run" ? `${nf0(e.km)} km, ≈ ${nf0(e.el)} m D+. Ta plus longue sortie à pied des 30 derniers jours : ${r30 ? hm(Math.round(r30)) : "aucune"}${e.left > 27 ? ` ; le plan t'amène à ${hm(TRAIL[3].d[0])} trois semaines avant` : ""}.`
    : `Ta plus longue sortie dehors : ${b8 ? `${nf0(b8.m / 1000)} km ces 8 semaines` : "aucune ces 8 semaines"}${b1 && (!b8 || b1.m > b8.m) ? `, ${nf0(b1.m / 1000)} km sur un an` : ""}. Montée après le trail : 200 km, puis 300 km.` }));
}
const text = (acts, now = Date.now()) => next(now).map(e => `${e.name} (${e.km} km${e.el ? `, ${e.el} m D+` : ""}) le ${e.date}, dans ${e.left} jours${e.id === "brm" && !e.own ? " (date provisoire)" : ""}`).join(" ; ") + `. ${answer(acts, now)}`;

function card(acts, now = Date.now(), edit = false) {
  const E = events(), N = next(now); if (!N.length) return "";
  const s0 = parse(START), n = weeksTo(s0, E.but.date) + 1, cur = monday(now), wk = Array.from({ length: Math.max(0, Math.min(n, 26)) }, (_, i) => { const m = addD(s0, 7 * i), R = raw(m), p = (R.d || []).reduce((a, b) => a + b, 0); return { m, p, f: weekMin(acts, m), L: R.L || R.taper, now: +m === +cur, race: R.w === 0 }; });
  const max = Math.max(...wk.map(x => Math.max(x.p, x.f)), 1), G = gates(acts, now);
  const bars = E.but.date >= ymd(new Date(now)) && wk.length ? `<div class="obbars" role="img" aria-label="Minutes de course par semaine jusqu'au trail, de ${hm(wk[0].p)} à ${hm(max)}">${wk.map(x => `<i class="${x.now ? "now" : ""}${x.L ? " l" : ""}" title="Semaine du ${dL(ymd(x.m))} : ${x.race ? "course" : hm(x.p) + " prévues"}${x.f ? `, ${hm(Math.round(x.f))} faites` : ""}"><b style="height:${x.p / max * 100}%"></b><u style="height:${Math.min(100, x.f / max * 100)}%"></u></i>`).join("")}</div>
    <p class="note">Course par semaine jusqu'au trail : prévu en gris, fait en orange, ${hm(max)} au plus haut. Semaine allégée une fois sur quatre.</p>` : "";
  const li = e => `<div class="obrow"><b>${e.name}</b><span>${dL(e.date)} ${e.date.slice(0, 4)} · J−${e.left}${e.id === "brm" && !e.own ? " · date provisoire" : ""}</span><p>${e.txt}</p></div>`;
  const gl = E.but.date >= ymd(new Date(now)) ? `<ul class="obgates">${G.map(g => `<li class="${g.past ? g.ok ? "ok" : "ko" : ""}"><b>${dL(g.d)}</b> ${g.txt}${g.v ? ` <small>(${g.t === "long" ? "ta plus longue" : "ta moyenne"} : ${hm(Math.round(g.v))})</small>` : ""}${g.past ? g.ok ? " ✓" : " : pas atteint, prends le 59 km" : ""}</li>`).join("")}</ul>` : "";
  const form = edit ? `<form id="obForm" class="obform">${Object.values(E).map(e => `<label>${e.name} <input type="date" name="${e.id}" value="${e.date}"></label>`).join("")}<button class="btn2 primary">Enregistrer</button><button type="button" class="btn2 ghost" id="obCancel">Annuler</button><p class="note">Brevets de 600 km repérés en Bretagne pour 2027, à vérifier auprès des clubs : Pontivy le 5 juin, Bruz et Loudéac le 12 juin, Guipavas le 26 juin.</p></form>` : `<button class="lnk" id="obEdit">Changer les dates</button>`;
  return `<section class="card span12 obj27" id="pObj"><h2>Objectifs 2027 <small>le Plan est calé dessus</small></h2>
    <p class="tdmsg">${answer(acts, now)}</p><div class="obrows">${rows(acts, now).map(li).join("")}</div>${bars}
    ${gl ? `<p class="obt">Deux points avant de partir sur ${EVENTS.but.km} km</p>${gl}` : ""}${form}</section>`;
}
// form : enregistre les dates changées ; rend un message d'erreur ou null
function save(form) {
  const E = events(), v = Object.fromEntries(Object.keys(E).map(k => [k, form.elements[k].value]));
  if (!okDate(v.but) || !okDate(v.brm) || v.but <= START || v.brm <= v.but) return "Le trail doit venir après le 4 janvier 2027, et le brevet après le trail.";
  const o = { ...saved() }; for (const k of Object.keys(E)) if (v[k] !== E[k].date) o[k] = v[k];
  try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { return "Enregistrement impossible sur cet appareil."; } return null;
}
window.Objectifs = { week, days, longWork, card, rows, text, answer, next, save, _: { START, KEY, EVENTS, TRAIL, BREVET, RECOV, CAP, GATES, events, setDate, raw, bounded, gates, ran, weekMin, weeksTo, monday, hm } };
})();
