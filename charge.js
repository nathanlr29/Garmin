"use strict";
// Charge d'entraînement : classement des sports, TSS d'une activité, charge par jour (et par sport),
// série fond / fatigue / forme (CTL / ATL / TSB) et charge récente rapportée à l'habituelle.
// Un seul endroit pour le calcul : recup.js et plan.js (et plus tard la Synthèse) s'appuient dessus.
// Chargé avant recup.js ; lit S.all et RIDE_TYPES (index.html) au moment du calcul, jamais au chargement.
(() => {
const RUN_TYPES = new Set(["running", "trail_running", "treadmill_running", "track_running", "virtual_run"]);
const pad = n => String(n).padStart(2, "0");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const addDays = (d, n) => { const t = new Date(d); t.setDate(t.getDate() + n); return t; };
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
// lundi 0 h de la semaine de t (Date ou ms) ; partagé par le Plan, la Synthèse, la course, la reprise et les zones
const mondayOf = t => { const d = dayStart(t); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; };
// jours de calendrier entre t et maintenant : une sortie d'hier soir vue ce matin, c'est 1 (« hier »), pas 0
const daysAgo = (t, now = new Date()) => Math.round((dayStart(now) - dayStart(t)) / 864e5);
const all = () => S.all || [];

// vélo | run | strength | other
function sportOf(a) {
  if (RIDE_TYPES.has(a.t)) return "bike";
  if (RUN_TYPES.has(a.t)) return "run";
  if (a.t === "strength_training") return "strength";
  return "other";
}

// Course : 1 m de dénivelé positif compte comme RUN_CLIMB m de plat (approximation simple de la montée, sans crédit en descente)
const RUN_CLIMB = 8;
const RUN_PACE_RANGE = [180, 480];   // allure seuil acceptée pour le réglage de secours runThrPace (s/km)

// Seuils lus au moment du calcul :
//  - FTP = saisie dans le Plan, sinon FTP Garmin, sinon 250 ; LTHR (vélo) = seuil Garmin, sinon 165
//  - course : runPace = allure au seuil lactique en s/km, runHr = FC au seuil lactique (profile.run.lt).
//    Le réglage de secours runThrPace (localStorage, 180 à 480 s/km) remplace l'allure Garmin. Aucune interface pour l'instant.
//    lt est UNE valeur (le seuil actuel, pas d'historique) : toute la charge passée est calculée avec ce seuil.
// Seuil course calculé sur les séances seuil (course.js, autoRefresh) : { pace, n, last, hist, base, … } gardé en localStorage (runThrAuto),
// relu ici pour que la charge, les allures des séances clés et l'affichage partent du même seuil (demande de Nathan du 29/11/2026)
const inRange = v => v >= RUN_PACE_RANGE[0] && v <= RUN_PACE_RANGE[1];
function runAuto() {
  let o = null; try { o = JSON.parse(localStorage.getItem("runThrAuto")); } catch (e) {}
  return o && inRange(+o.pace) && o.n > 0 ? o : null;
}
// Ordre (un seul seuil pour tout) : réglage à la main (runThrPace) > calculé sur tes séances seuil > 10 km prédit par Garmin (Daniels, seances.js)
// > seuil lactique Garmin. L'allure du seuil Garmin était plus rapide que l'allure 10 km prédite : elle ne sert plus qu'en dernier recours.
function params() {
  const p = (window.Recup && window.Recup.data && window.Recup.data.profile) || {};
  let own = 0, thr = 0; try { own = +localStorage.getItem("planFtp"); thr = +localStorage.getItem("runThrPace"); } catch (e) {}
  const lt = (p.run && p.run.lt) || {}, pos = v => typeof v === "number" && isFinite(v) && v > 0 ? v : null, A = runAuto(), Se = window.Seances;
  let runPace = null, runSrc = null;
  if (inRange(thr)) { runPace = thr; runSrc = "own"; }
  else if (A) { runPace = +A.pace; runSrc = "auto"; }
  else if (Se && Se.source && p.run && p.run.races) { const src = Se.source({ races: p.run.races }); if (src.how === "10k" || src.how === "5k") { runPace = Se.paces(src).T; runSrc = "pred"; } }
  if (runPace == null && pos(lt.pace)) { runPace = pos(lt.pace); runSrc = "lt"; }
  return { ftp: own || p.ftp || 250, lthr: (p.hrZones && p.hrZones.lthr) || 165, runPace, runSrc, runHr: pos(lt.hr) };
}

// Intensité d'une course (IF) : vitesse « à plat équivalent » rapportée à la vitesse au seuil lactique ; null si on ne peut pas.
// La puissance de course (w, np) n'est pas utilisée. Repli : FC rapportée à la FC au seuil de course.
function runIF(a, p) {
  if (p.runPace && a.m > 0 && a.mt > 0) return (a.m + RUN_CLIMB * (a.el || 0)) / a.mt / (1000 / p.runPace);
  if (p.runHr && a.hr > 0) return a.hr / p.runHr;
  return null;
}

// Charge d'une activité en TSS (course : rTSS à l'allure). Vélo : puissance si on l'a, sinon cardio rapporté au seuil ;
// muscu et autres : cardio rapporté au seuil (formule d'origine, inchangée)
// Durée d'une séance (s) : muscu = durée réelle (Garmin ne compte « en mouvement » que les séries, 15 min sur 46 en médiane : la moitié
// de la charge et du temps manquait, demande de Nathan du 22/12/2026), 3 h au plus (montre oubliée) ; le reste : temps en mouvement
const STRENGTH_MAX = 3 * 3600;
const durOf = a => a.t === "strength_training" ? Math.min(a.et || a.mt || 0, STRENGTH_MAX) : a.mt || 0;
function tssOf(a, p = params()) {
  const h = durOf(a) / 3600; if (!h) return 0;
  let IF = RUN_TYPES.has(a.t) ? runIF(a, p) : null;
  if (IF == null) { const pw = a.np || a.w; IF = pw > 0 && RIDE_TYPES.has(a.t) ? pw / p.ftp : a.hr > 0 ? a.hr / p.lthr : .65; }
  return h * clamp(IF, .4, 1.2) ** 2 * 100;
}

// Charge par jour : { "2026-10-09": tss }
function dayLoads(acts = all(), p = params()) {
  const m = {}; acts.forEach(a => { const k = a.d.slice(0, 10); m[k] = (m[k] || 0) + tssOf(a, p); }); return m;
}
// Charge par jour et par sport : { "2026-10-09": { bike, run, strength, other } }
function dayLoadsBySport(acts = all(), p = params()) {
  const m = {}; acts.forEach(a => { const k = a.d.slice(0, 10), s = sportOf(a), d = m[k] || (m[k] = { bike: 0, run: 0, strength: 0, other: 0 }); d[s] += tssOf(a, p); }); return m;
}
function dayLoad(dt, acts = all(), p = params()) { const key = ymd(dt); return acts.filter(a => a.d.slice(0, 10) === key).reduce((s, a) => s + tssOf(a, p), 0); }

// Fond (42 j) / fatigue (7 j) / forme sur les `days` jours qui précèdent `today` (aujourd'hui exclu)
function series(loads, today = new Date(), days = 120) {
  let ctl = 0, atl = 0; const out = [];
  for (let d = addDays(today, -days); d < today; d = addDays(d, 1)) {
    const l = loads[ymd(d)] || 0; ctl += (l - ctl) / 42; atl += (l - atl) / 7;
    out.push({ d: ymd(d), ctl, atl, tsb: ctl - atl });
  }
  return { ctl, atl, tsb: ctl - atl, days: out };
}
function fitness(today = new Date(), acts = all()) { const s = series(dayLoads(acts), today); return { ctl: s.ctl, atl: s.atl, tsb: s.tsb }; }

// Charge des 2 jours précédents `dt` rapportée aux 4 semaines d'avant (score « Charge récente » de la récup)
function loadPart(dt, acts = all()) {
  const p = params(), day = k => addDays(dt, -k), dl = k => dayLoad(day(k), acts, p);
  const acute = dl(1) + .5 * dl(2);
  let chronic = 0; for (let k = 2; k <= 29; k++) chronic += dl(k); chronic = chronic / 28 * 1.5;
  if (!(chronic > 0)) return null;
  const ratio = acute / chronic, key = ymd(day(1)), km = acts.filter(a => a.d.slice(0, 10) === key).reduce((s, a) => s + a.km, 0);
  return { ratio, km, score: Math.round(clamp(100 - 35 * Math.max(0, ratio - .6), 0, 100)) };
}

// Fatigue des 4 jours précédents `dt` (J-1 à J-4, poids 1 · ¾ · ½ · ¼) rapportée à ta charge habituelle des 28 jours d'avant (J-5 à J-32).
// Remplace loadPart dans le score de récup : un gros week-end compte encore le mardi (loadPart l'avait presque oublié).
const FAT_W = [1, .75, .5, .25];
function fatiguePart(dt, acts = all()) {
  const p = params(), loads = dayLoads(acts, p), dl = k => loads[ymd(addDays(dt, -k))] || 0;
  const days = FAT_W.map((w, i) => dl(i + 1)), acute = days.reduce((s, l, i) => s + FAT_W[i] * l, 0);
  let chronic = 0; for (let k = 5; k <= 32; k++) chronic += dl(k); chronic = chronic / 28 * FAT_W.reduce((a, b) => a + b, 0);
  if (!(chronic > 0)) return null;
  const ratio = acute / chronic, total = days.reduce((a, b) => a + b, 0);
  return { ratio, total, days, score: Math.round(clamp(100 - 35 * Math.max(0, ratio - .6), 0, 100)) };
}

window.Charge = { runAuto, durOf, RUN_TYPES, RUN_CLIMB, RUN_PACE_RANGE, FAT_W, sportOf, params, tssOf, dayLoads, dayLoadsBySport, dayLoad, series, fitness, loadPart, fatiguePart, ymd, mondayOf, daysAgo };
})();
