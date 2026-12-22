"use strict";
// Accueil de Breizh Watts (refonte du 22/12/2026) : trois écrans (Aujourd'hui, Semaine, Progrès), un entraîneur, des réglages, et des feuilles
// pour le détail. Tout est calculé par les modules existants (Charge, Recup, Plan, Synthese, Course, Perf, Bilan…) : ce fichier ne contient
// aucun seuil d'entraînement, seulement de la mise en page, des phrases et des gestes.
//   1. model()   : ce que l'accueil affiche, relu à chaque changement (données Garmin, séance déplacée, objectif)
//   2. phrases   : fonctions pures (say), testées par tests/app.mjs
//   3. écrans    : V.jour, V.sem, V.prog ; feuilles : sheetOf
//   4. gestes    : barre qui se replie, menu à l'appui long, feuilles qui se ferment en glissant
// Le détail complet (toutes les séances, nuit, plan, préparation d'une sortie) est dans les outils (nav.js).
(() => {
const G = window.Graphes, { esc, dm, sg } = G;
const J = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"], MOL = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const DAY = 864e5, ymd = d => window.Charge.ymd(d), addD = (d, n) => { const t = new Date(d); t.setDate(t.getDate() + n); return t; }, dt = G.dt;
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
const hm = s => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}`; };
const hmN = min => { const m = Math.round(min); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const clock = d => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
const pace = s => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`; };
const nbsp = "\u00a0";
// espaces insécables entre un nombre et son unité, et avant la ponctuation double ; hors des balises
const apo = t => t.replace(/([a-zà-ÿ])\.\.(?!\.)/g, "$1.").replace(/([a-zà-ÿ])(?:'|&#39;)(?=[a-zà-ÿ0-9])/gi, "$1’");
const nb = h => h.replace(/(^|>)([^<]+)/g, (_, a, t) => a + apo(t).replace(/(\d) (?=(?:km|W|ms|bpm|h|min|m|g|kg|bar|nuits|jours|°C|ms)(?![a-zà-ÿ])|%)/g, "$1" + nbsp).replace(/ ([:?;!»])/g, nbsp + "$1").replace(/« /g, "«" + nbsp));
const list = a => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} et ${a[a.length - 1]}`;
const low1 = s => /^.[a-zà-ÿ ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;   // « Durée » → « durée », « VFC » reste
const NUM = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const SP = { bike: ["Vélo", "var(--b)"], run: ["Course", "var(--r)"], strength: ["Muscu", "var(--m)"], other: ["Autre", "var(--mut)"] };
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

const I = { dem: '<rect x="4" y="5.500" width="16" height="14" rx="3.500"/><path d="M4 10h16M10 14.700h5M13 12.500l2.200 2.200-2.200 2.200"/>', min: '<circle cx="12" cy="13" r="7.500"/><path d="M12 13V9.200M9.800 3h4.400"/>', swap: '<path d="M5 9h13l-3-3M19 15H6l3 3"/>', skip: '<circle cx="12" cy="12" r="8"/><path d="M6.500 17.500l11-11"/>', info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.2"/>', ok: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', back: '<path d="M14.500 6l-6 6 6 6"/>', go: '<path d="M9.500 6l6 6-6 6"/>', cible: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.500"/>', an: '<path d="M12 4l2.300 5 5.200.6-3.900 3.600 1.100 5.300L12 15.800 7.300 18.500l1.100-5.300L4.500 9.600 9.700 9z"/>', jour: '<path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/><circle cx="12" cy="12" r="4"/>', sem: '<path d="M5 20v-6M10 20V9M15 20v-9M20 20V5"/>', prog: '<path d="M3 17l5-6 4 3 8-9M15 5h5v5"/>', coach: '<path d="M5 18.500V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H9z"/><path d="M9 8.500h6M9 11.800h3.500"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', set: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.600"/><circle cx="8" cy="16" r="2.600"/>', dots: '<circle cx="5.500" cy="12" r="1.300"/><circle cx="12" cy="12" r="1.300"/><circle cx="18.500" cy="12" r="1.300"/>', plus: '<path d="M12 6v12M6 12h12"/>', velo: '<circle cx="6" cy="16.500" r="3.500"/><circle cx="18" cy="16.500" r="3.500"/><path d="M6 16.500 9.500 9H16l2 7.500M9.500 9l3 7.500H6M16 9l-1-3h-2"/>', course: '<circle cx="14.500" cy="4.800" r="1.700"/><path d="M7 21l3.200-5.500 3.300 2.500v4M5.500 11.500 9 8.500h4.500l2 3.500 3 1M10.200 15.500 12 9"/>', muscu: '<path d="M4 10v4M7 7.500v9M17 7.500v9M20 10v4M7 12h10"/>', route: '<circle cx="6" cy="18" r="2.200"/><circle cx="18" cy="6" r="2.200"/><path d="M8.200 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.800"/>', plan: '<rect x="4" y="5" width="16" height="15" rx="3.500"/><path d="M4 10h16M8.500 3v4M15.500 3v4"/>', up: '<path d="M12 18V6M6.500 11.500 12 6l5.500 5.500"/>' };
const ic = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;

// ================================================================== Phrases (fonctions pures)
const SHORT = { vo2: "VO2max", vo2r: "VO2max", vo2s: "VO2max", thr: "seuil", ss: "sweet spot", tempo: "endurance et tempo", end: "endurance", long: "sortie longue", longplus: "sortie longue", grp: "sortie de groupe", rec: "récupération", test: "test FTP", testr: "test rampe", testc: "test court",
  rfoot: "footing", rstrides: "footing et lignes droites", rlong: "sortie longue à pied", rtempo: "allure semi à pied", rthr: "seuil à pied", rvo2: "VO2max à pied", rhill: "côtes", rtest: "test seuil à pied" };
const say = {
  SHORT,
  // titre d'une séance du Plan, en clair : « Seuil #1 · 3 × 4' » → « Seuil, 3 × 4 min »
  title(w, x = {}) {
    if (x.rest) return "Repos";
    return String(w && w.title || x.label || "").replace(/ au cardio$/, "").replace(/ #\d+ · /, ", ").replace(/ #\d+$/, "").replace(/(\d)'(?!\d)/g, "$1 min").replace(/ × (\d+) × 30\/15/, " × $1 × 30/15");
  },
  // moment habituel d'un sport, d'après l'heure médiane de départ
  when(h) { return h == null ? "" : h < 11.5 ? "ce matin" : h < 14.5 ? "à midi" : h < 17.5 ? "cet après-midi" : "ce soir"; },
  // consigne du jour. o = { tone (good | mid | bad), left: [{ name, when, hard }], done (nombre), late (après 20 h 30) }
  headline(o) {
    const L = o.left;
    if (!L.length) return o.done ? "C'est fait. Place à la récup." : o.tone === "bad" ? "Repos aujourd'hui. Ton corps le demande." : "Repos aujourd'hui.";
    const hard = L.some(x => x.hard), head = o.tone === "bad" ? (hard ? "Lève le pied." : "Reste facile.") : o.tone === "mid" ? "À la sensation." : o.late ? "Il reste une séance." : "Feu vert.";
    const g = []; L.forEach(x => { const l = g[g.length - 1]; if (l && l.w === x.when) l.n.push(x.name); else g.push({ w: x.when, n: [x.name] }); });   // même moment : « Footing et VO2max ce matin »
    return `${head} ${cap(g.map(q => list(q.n) + (q.w ? " " + q.w : "")).join(", "))}.`;
  },
  // compte à rebours : « Le test FTP est dans huit jours. »
  until(what, n) { return n < 0 || n > 10 ? "" : n === 0 ? `${what} est aujourd'hui.` : n === 1 ? `${what} est demain.` : `${what} est dans ${NUM[n]} jours.`; },
  // nuit et VFC en une phrase
  night(n) {
    if (!n) return "Ta nuit n'est pas encore arrivée de Garmin.";
    const v = n.hrv != null && n.lo != null ? (n.hrv < n.lo ? "VFC sous ta zone" : n.hi != null && n.hrv > n.hi ? "VFC au-dessus de ta zone" : "VFC dans ta zone") : "";
    return n.sl ? `Nuit de ${hmN(n.sl / 60)}${v ? ` et ${v}` : ""}.` : v ? `${v}.` : "Nuit sans mesure de sommeil.";
  },
  day(k, today) { const n = Math.round((dt(k) - dt(today)) / DAY); return n === 0 ? "aujourd'hui" : n === 1 ? "demain" : n === -1 ? "hier" : J[dt(k).getDay()]; },
  // semaine : o = { total, avg (4 dernières), deload, next: { name, k } | null, today }
  week(o) {
    const r = o.avg > 0 ? o.total / o.avg : 1;
    const a = o.deload ? "Semaine allégée." : r > 1.2 ? "Grosse semaine." : r < .75 ? "Petite semaine." : "Semaine normale.";
    return a + (o.next ? ` ${cap(o.next.name)} ${say.day(o.next.k, o.today)}.` : " Plus de séance dure d'ici dimanche.");
  },
  level(p) {
    if (!p) return "Ton niveau se calcule encore.";
    const d = p.v30 ? Math.round(p.v30.delta) : null, c = Math.round(p.cur);
    return d == null || p.word === "stable" ? `Tu tiens ${c}${d == null ? "" : ", stable depuis un mois"}.` : p.word === "en hausse" ? `Tu montes à ${c}, ${sg(d)} en un mois.` : `Tu es à ${c}, ${sg(d)} en un mois.`;
  },
  fresh(q) { return q > 5 ? "Frais : les meilleures conditions." : q > -4 ? "Équilibré : le test sera juste." : q > -10 ? "Encore équilibré, mais sans marge." : "Chargé : décale le test ou roule moins."; },
  freshDay(q) { return q > 5 ? "Tu repars frais." : q > -10 ? "Tu repars équilibré." : q > -25 ? "Tu repars chargé : prévois deux jours faciles derrière." : "Tu repars très chargé : c'est trop pour enchaîner."; },
};

// ================================================================== Modèle
let M = null;
const effNum = a => window.Charge.sportOf(a) === "run" ? (a.hr && a.mt ? (a.m + window.Charge.RUN_CLIMB * (a.el || 0)) / a.mt * 60 / a.hr : null) : a.hr && (a.np || a.w) ? (a.np || a.w) / a.hr : null;
const isInd = a => a.t === "VirtualRide" || a.tr === 1 || a.t === "treadmill_running" || a.t === "virtual_run";
const spOf = a => window.Charge.sportOf(a);
function nameOf(a) {
  const s = spOf(a); if (s === "strength") return "Musculation";
  const n = a.n || ""; if (/#|seuil|vo2|sweet|tempo|côte|test|endurance|récup/i.test(n) && !/^MyWhoosh$/i.test(n)) return n.split(" - ").pop().replace(/ #\d+ · /, ", ").replace(/(\d)'(?!\d)/g, "$1 min");
  return s === "run" ? (a.km > 12 ? "Sortie longue à pied" : "Footing") : s === "bike" ? (isInd(a) ? "Home trainer" : a.km > 90 ? "Longue sortie" : "Sortie vélo") : n || "Activité";
}
const subOf = a => spOf(a) === "strength" || !(a.km > 0) ? hm(a.et || a.mt) : `${nf(a.km, 1)} km en ${hm(a.mt)}`;
const keyOf = a => spOf(a) === "run" && a.km > 0 ? pace(a.mt / a.km) + " /km" : spOf(a) === "bike" ? (isInd(a) || !a.km ? (a.np || a.w ? Math.round(a.np || a.w) + " W" : "") : nf(a.km / a.mt * 3600, 1) + " km/h") : "";

// heure habituelle de départ d'un sport, en semaine ou le week-end (8 dernières semaines, 3 séances au moins)
function usual(sport, we) {
  const from = Date.now() - 56 * DAY, H = S.all.filter(a => +a.dt > from && spOf(a) === sport && a.mt >= 1200 && [0, 6].includes(a.dt.getDay()) === we).map(a => a.dt.getHours() + a.dt.getMinutes() / 60).sort((x, y) => x - y);
  return H.length >= 3 ? H[H.length >> 1] : null;
}
function model() {
  const now = new Date(), today = ymd(now), P = window.Plan, C = window.Charge, D = window.Synthese.gather(true);
  const W = [0, 1, 2].map(n => P.week(n)), all = W.flatMap((w, wi) => w.items.map(it => ({ ...it, k: ymd(it.date), wi })));
  const mus = (() => { const v = S.all.filter(a => spOf(a) === "strength" && now - a.dt < 60 * DAY).map(a => C.tssOf(a)).sort((x, y) => x - y); return v.length ? v[v.length >> 1] : 3; })();
  const days = all.map(it => {
    const we = [0, 6].includes(it.date.getDay()), L = [];
    if (it.muscu) L.push({ kind: "muscu", t: it.muscu.s, title: P.muscu[it.muscu.s].l, sub: cap(P.muscu[it.muscu.s].d), st: it.muscu.st === "swapped" ? "missed" : it.muscu.st, h: 6.5, c: SP.strength[1], tss: mus, acts: it.muscu.act ? [it.muscu.act] : null, name: P.muscu[it.muscu.s].l.toLowerCase() });
    if (it.run) L.push({ kind: "run", t: it.run.t, title: say.title(it.run.w, { label: P.TYPES[it.run.t].l }), st: it.run.st, h: usual("run", we), c: SP.run[1], w: it.run.w, dur: it.run.dur, tss: it.run.w.tss, acts: it.run.acts, x: it.run, name: SHORT[it.run.t], hard: !!P.TYPES[it.run.t].hard, flag: flagOf(it.run, it) });
    if (it.bike) L.push({ kind: "bike", t: it.bike.t, title: say.title(it.bike.w, { rest: it.bike.rest, label: P.TYPES[it.bike.t].l }), st: it.bike.st, h: usual("bike", we), c: SP.bike[1], w: it.bike.w, dur: it.bike.dur, place: it.bike.place, tss: it.bike.rest ? 0 : it.bike.w.tss, acts: it.bike.acts, x: it.bike, rest: it.bike.rest, name: it.bike.rest ? "repos" : SHORT[it.bike.t], hard: !!P.TYPES[it.bike.t].hard, flag: flagOf(it.bike, it) });
    L.forEach(x => { x.k = it.k; if (!x.sub) x.sub = subPlan(x, D); });
    L.sort((a, b) => (a.h ?? 18) - (b.h ?? 18));
    return { ...it, L, extra: it.extra || [], ph: W[it.wi].ph };
  });
  const ti = days.findIndex(d => d.k === today), T = days[ti];
  // fraîcheur, niveau et fatigue du matin (Charge.series) puis projection jour par jour avec ce qui reste au Plan
  const f0 = D.fit[D.fit.length - 1], done0 = D.loads[today] || 0;
  const proj = (over = {}, n = 14) => { let c = f0.ctl, a = f0.atl; const o = [];
    for (let i = 0; i < n; i++) { const d = days[ti + i]; if (!d) break;
      const plan = d.L.filter(x => x.st === "plan").reduce((s, x) => s + (over[d.k + x.kind] ?? x.tss), 0) + (over[d.k + "+"] || 0);
      const l = (i ? 0 : done0) + plan; c += (l - c) / 42; a += (l - a) / 7; o.push({ k: ymd(addD(d.date, 1)), ctl: c, atl: a, tsb: c - a }); }
    return o; };
  const test = days.slice(ti).find(d => d.bike && d.bike.st === "plan" && /^test/.test(d.bike.t)) || null, tn = test ? Math.round((dt(test.k) - dt(today)) / DAY) : null;
  // sortie dehors la plus longue des 8 prochains jours (simulateur) ; à défaut, dimanche
  const nx = days.slice(ti, ti + 9), long = nx.filter(d => d.bike && d.bike.st === "plan" && (d.bike.t === "long" || d.bike.place === "out")).sort((a, b) => b.bike.dur - a.bike.dur)[0] || nx.find(d => d.date.getDay() === 0);
  const RD = window.Recup.days, last = RD.length ? RD.filter(d => d.sl || d.tr != null).pop() : null, health = last ? window.Recup._.healthAt(RD, RD.indexOf(last)) : null;
  const acts = S.all.filter(a => spOf(a) === "strength" ? (a.et || a.mt) >= 1200 : a.mt >= 900).slice().reverse();
  const checks = days.slice(Math.max(0, ti - 4), ti + 1).flatMap(d => ["run", "bike"].map(k => { const p = P.palOf(d, k); return p && p.ok == null ? { k: d.k, kind: k, ...p, title: d.L.find(x => x.kind === k).title } : null; })).filter(Boolean);
  return { now, today, D, W, days, ti, T, f0, proj, test, tn, long, last, health, acts, checks, reco: D.rec.today ? D.rec.score : null, by: D.daily, prof: window.Recup.data.profile || {} };
}
function flagOf(b) { return b.st === "plan" ? (b.moved != null ? "déplacée" : b.changed && !b.rest ? "allégée" : "") : ""; }
// sous-titre d'une séance prévue : durée, lieu, cible
function subPlan(x) {
  if (x.rest) return "ou 45 min très faciles";
  const st = x.w.steps, dur = hm(x.dur * 60), has = new RegExp(dur.replace(/ /g, " ?")).test(x.title);
  if (x.kind === "run") { const m = st.filter(s => s.pace).sort((a, b) => (b.n ? 9e9 : b.d) - (a.n ? 9e9 : a.d))[0], p = m ? (m.n ? `blocs à ${pace(m.pace)} /km` : m.plo ? `${pace(m.plo)} à ${pace(m.phi)} /km` : `${pace(m.pace)} /km`) : ""; return [has ? "" : dur, p].filter(Boolean).join(", ") || dur; }
  const main = st.filter(s => !s.free).sort((a, b) => b.d - a.d)[0], hard = st.filter(s => !s.free && Math.max(s.lo, s.hi) >= .8).sort((a, b) => b.d - a.d)[0], m = hard || main, w = m && x.place === "mw" ? `à ${Math.round((m.lo + m.hi) / 2 * window.Plan.ftp() / 5) * 5} W` : "";
  return [has ? "" : dur, w, x.place === "mw" ? "MyWhoosh" : "dehors"].filter(Boolean).join(", ");
}

// ================================================================== Morceaux communs
const mini = x => x.w && !x.rest ? `<span class="mp">${G.prof(G.stepsOf(x.w, x.kind === "run"), 70, 26, x.kind === "run")}</span>` : "";
const kv = (a, b) => `<span class="kv">${a}${b ? `<small>${b}</small>` : ""}</span>`;
function row(x, wh, o = {}) {   // une séance ; le menu « ••• » (ou l'appui long) agit dessus
  const st = x.st === "done" ? " done" : x.st === "missed" ? " miss" : "", sheet = x.st === "done" && x.acts && x.acts[0] ? "ac:" + x.acts[0].id : o.day ? "jr:" + x.k : `jr:${x.k}:${x.kind}`;
  return `<li class="se${st}" data-k="${x.k}" data-kind="${x.kind}"><button class="go" data-sheet="${sheet}"><i class="dot" style="background:${x.c}"></i><span class="wh">${wh}</span><span class="nm"><b>${esc(x.title)}</b><small>${esc(cap(o.sub ?? (x.st === "missed" ? "Non faite" : [x.flag, x.st === "done" && x.acts && x.acts[0] ? subOf(x.acts[0]) : x.sub].filter(Boolean).join(", "))))}</small></span>${x.st === "done" ? "" : mini(x)}</button>${x.st === "plan" || o.menu ? `<button class="mo" aria-label="Options pour ${esc(x.title)}">${ic("dots")}</button>` : ""}</li>`;
}
const actRow = a => { const s = spOf(a); return `<li class="se"><button class="go" data-sheet="ac:${a.id}"><i class="dot" style="background:${SP[s][1]}"></i><span class="wh">${J[a.dt.getDay()].slice(0, 3)}. ${a.dt.getDate()}</span><span class="nm"><b>${esc(nameOf(a))}</b><small>${subOf(a)}</small></span>${kv(keyOf(a))}</button></li>`; };
const lg = a => `<p class="lg">${a.map(x => `<span${x[2] ? ' class="pv"' : ""}><i${x[1] ? ` style="background:${x[1]}"` : ""}></i>${x[0]}</span>`).join("")}</p>`;
const zShare = a => { const z = a.hz || [], t = z.reduce((x, y) => x + y, 0); return t ? z.map(v => v / t) : null; };
function lastLine(a) {   // dernière séance en deux phrases, avec sa place parmi les séances comparables
  const s = spOf(a), d = say.day(ymd(a.dt), M.today), z = zShare(a), easy = z ? Math.round((z[0] + z[1]) * 100) : null;
  let t = s === "run" ? `${nf(a.km, 1)} km ${d}, à ${pace(a.mt / a.km)} au km${a.hr ? ` et ${a.hr} bpm` : ""}.` : isInd(a) ? `${hm(a.mt)} ${d}${a.np || a.w ? `, à ${Math.round(a.np || a.w)} W` : ""}${a.hr ? ` et ${a.hr} bpm` : ""}.` : `${nf(a.km)} km ${d}, à ${nf(a.km / a.mt * 3600, 1)} km/h${a.el ? ` avec ${nf(a.el)} m de montée` : ""}.`;
  const c = compare(a);
  if (c && Math.abs(c.pct) >= 3) t += ` À cœur égal, ${Math.abs(Math.round(c.pct))} % ${c.pct > 0 ? "mieux" : "moins bien"} que tes ${c.n} dernières comparables.`;
  else if (c) t += ` À cœur égal, pareil que tes ${c.n} dernières comparables.`;
  else if (easy != null) t += ` ${easy} % du temps en zones faciles.`;
  return t;
}
function compare(a) {   // efficacité (mètres ou watts par battement) contre la médiane des séances comparables (IA._.similar)
  const L = window.IA._.similar(a).filter(b => effNum(b)), e = effNum(a); if (!e || L.length < 3) return null;
  const v = L.map(effNum).sort((x, y) => x - y), m = v[v.length >> 1]; return { n: L.length, pct: (e / m - 1) * 100, L };
}

// ================================================================== Écrans
const V = {
jour() {
  const { T, D, checks, last, health, tn, acts } = M, A = D.adv, left = T.L.filter(x => x.st === "plan" && !(x.kind === "muscu" && M.now.getHours() >= 12)), h = M.now.getHours() + M.now.getMinutes() / 60;
  const main = left.filter(x => x.kind !== "muscu"), L = (main.length ? main : left).filter(x => !x.rest).map(x => ({ name: x.h != null && x.kind === "run" && !main.some(y => y !== x && y.name === x.name.replace(" à pied", "")) ? x.name.replace(" à pied", "") : x.name, hard: x.hard, when: x.h != null && x.h >= h - 1.5 ? say.when(x.h) : "" }));
  const doneN = T.L.filter(x => x.st === "done").length + T.extra.length, tonight = last && last.d === M.today ? last : null;
  // deux sorts d'info au plus : la nuit, puis ce qui change la journée
  const hard = left.find(x => x.kind === "run" && x.hard) || left.find(x => x.hard), run = hard && hard.kind === "run" && hard.w.steps.find(s => s.n > 1 && s.pace);
  const l2 = A.reasons && A.reasons.length && L.length ? `${cap(list(A.reasons))} : ${hard ? (A.tone === "bad" ? "allège ou décale la séance dure." : "coupe si les jambes tirent.") : "reste vraiment facile."}` : D.adv.done && /Grosse journée/.test(A.text) ? A.text.slice(A.text.indexOf("Grosse journée")) : run ? `Tes blocs se courent à ${pace(run.pace)} au km, pas plus vite.` : "";
  const l3 = tn != null && tn <= 10 ? say.until("Le test FTP", tn) : "";
  const alerts = window.Synthese._.DETECTORS.filter(([k]) => D.det.res[k].active).map(([k, , , t]) => ({ t, ...window.Synthese._.DET_TXT[k](D.det.res[k]) }));
  const ch = D.chain && D.chain.km >= D.chain.lim ? D.chain : null, a0 = acts.find(a => spOf(a) !== "strength"), goalOver = dt(D.obj.goals.date) < dt(M.today);
  return `<header class="hd"><p class="dl">${cap(M.now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }))}</p><h1 class="br">${say.headline({ tone: A.tone, left: L, done: doneN, late: h >= 20.5 })}</h1><p class="ld">${[say.night(tonight && { sl: tonight.sl, hrv: tonight.hrv, lo: tonight.hrvLo, hi: tonight.hrvUp }), l2, l3].filter(Boolean).slice(0, 3).join(" ")}</p></header>
  <div class="hero"><div class="rd">${[["Niveau", "var(--acc)"], ["Fatigue", "var(--fat)"], ["Fraîcheur", "var(--fre)"]].map(q => `<p><span><i style="background:${q[1]}"></i>${q[0]}</span><b></b></p>`).join("")}<em></em></div><div class="pm"></div></div>
  ${checks.slice(0, 1).map(c => `<section class="pn wide"><h2>${esc(c.title)} : réussie ?</h2><p class="st">Tous les blocs tenus sans finir à bloc : la prochaine passe au palier ${Math.min(c.n, c.k + 2)} sur ${c.n}. Sinon tu refais celui-ci.</p><div class="two"><button class="cta" data-pal="${c.k}:${c.kind}:1">Réussie</button><button class="cta alt" data-pal="${c.k}:${c.kind}:0">À refaire</button></div></section>`).join("")}
  ${alerts.length || ch || goalOver ? `<section class="pn wide"><h2>À surveiller</h2><ul class="warn">${alerts.map(x => `<li><b>${x.t}</b><span>${cap(x.tip)}</span></li>`).join("")}${ch ? `<li><b>Chaîne à graisser</b><span>${nf(ch.km)} km dehors depuis la dernière fois.</span><button class="lk" data-do="lube">Je viens de la graisser</button></li>` : ""}${goalOver ? `<li><b>Ton objectif est passé</b><span>Le Plan tourne en base tant que tu n'en fixes pas un autre.</span><button class="lk" data-sheet="cap">Fixer le prochain</button></li>` : ""}</ul></section>` : ""}
  <section class="pn pr"><h2>Aujourd'hui</h2><ul class="ls">${T.L.map(x => row(x, x.kind === "muscu" ? "Matin" : cap(say.when(x.h).replace(/^(ce |cet |à )/, "")) || SP[x.kind][0])).join("")}${T.extra.map(a => actRow(a)).join("")}${T.L.some(x => x.kind !== "muscu") || T.extra.length ? "" : `<li class="se rest" data-k="${T.k}"><div class="go"><i class="dot" style="background:var(--tr)"></i><span class="wh">Vélo</span><span class="nm"><b>Repos</b><small>Rien de prévu</small></span></div></li>`}</ul><button class="lk" data-add="${T.k}">Ajouter une séance</button></section>
  ${bodyCard(last, health)}
  ${a0 ? `<section class="pn la"><button class="tp" data-sheet="ac:${a0.id}"><h2>Dernière séance</h2><span class="ch">Voir le bilan</span></button><p class="st">${lastLine(a0)}</p><div class="gx g-last" data-id="${a0.id}"></div></section>` : ""}`;
},
sem() {
  const { W, days, ti, today, D, acts, long } = M, w0 = days.filter(d => d.wi === 0), wk = weeks(D.daily, 53);
  const done = w0.reduce((s, d) => s + (D.loads[d.k] || 0), 0), left = w0.filter(d => d.k >= today).reduce((s, d) => s + d.L.filter(x => x.st === "plan").reduce((a, x) => a + x.tss, 0), 0), tot = done + left;
  const prev = wk.slice(-5, -1).map(x => x.t), avg = prev.reduce((a, b) => a + b, 0) / 4, mx = Math.max(...wk.slice(0, -1).map(x => x.t));
  const hard = days.slice(ti + (M.T.L.some(x => x.hard && x.st === "plan") ? 0 : 1), ti + 9).find(d => d.L.some(x => x.hard && x.st === "plan")), hx = hard && hard.L.find(x => x.hard && x.st === "plan");
  const next = days.slice(ti + 1, ti + 8), a = w0[0], b = w0[6];
  const chg = W[0].changes || [];
  return `<header class="hd"><p class="dl">${a.date.getDate()}${a.date.getMonth() !== b.date.getMonth() ? " " + MOL[a.date.getMonth()] : ""} au ${b.date.getDate()} ${MOL[b.date.getMonth()]}</p><h1 class="br">${say.week({ total: tot, avg, deload: W[0].ph.deload, today, next: hx ? { name: hx.name, k: hard.k } : null })}</h1></header>
  <section class="pn wk"><div class="fg"><b>${nf(tot)}</b><span>de charge cette semaine, ${avg > 0 ? `contre ${nf(avg)} d'habitude` : "tout compris"}${mx > 0 ? ` et ${nf(mx)} au plus fort de l'année` : ""}</span></div><div class="gx g-week"></div>${lg([["vélo", "var(--b)"], ["course", "var(--r)"], ["prévu", "", 1]])}</section>
  <section class="pn dy"><h2>À venir</h2><ul class="ls">${next.map(d => { const L = d.L.filter(x => x.st === "plan"), m = L.slice().sort((x, y) => y.tss - x.tss)[0], j = cap(J[d.date.getDay()].slice(0, 3));
    return m && !m.rest ? row(m, j, { day: 1, sub: [m.flag, m.kind === "bike" && m.place === "out" ? "dehors" : L.length < 2 ? m.sub : "", ...L.filter(x => x !== m).map(x => x.name)].filter(Boolean).join(", ") }) : `<li class="se rest" data-k="${d.k}"><button class="go" data-sheet="jr:${d.k}"><i class="dot" style="background:var(--tr)"></i><span class="wh">${j}</span><span class="nm"><b>Repos</b><small>${cap(m ? m.sub : L.map(x => x.name).join(", "))}</small></span></button><button class="mo" data-add="${d.k}" aria-label="Ajouter une séance ${J[d.date.getDay()]}">${ic("plus")}</button></li>`; }).join("")}</ul><button class="lk" data-tool="plan">Ouvrir le plan complet</button></section>
  ${long ? `<section class="pn si"><h2>Et si je roulais plus ${say.day(long.k, today)} ?</h2><p class="st" aria-live="polite"></p><label class="sl"><span>Durée de la sortie</span><output></output><input type="range" min="0" max="${Math.max(6, Math.ceil((long.bike ? long.bike.dur : 0) / 60) + 2)}" step=".5" value="${long.bike ? Math.round(long.bike.dur / 30) / 2 : 0}" aria-label="Durée de la sortie"></label><div class="gx g-sim"></div><p class="lg"><span>Au-dessus du pointillé, tu es frais</span></p><button class="lk" data-do="sim" hidden></button></section>` : ""}
  ${chg.length ? `<section class="pn adjc"><h2>Le Plan s'est adapté</h2><ul class="adj">${chg.slice(0, 5).map(c => `<li><span>${esc(c.text)}</span>${c.id ? `<button data-undo="${esc(c.id)}">Annuler</button>` : ""}</li>`).join("")}</ul></section>` : ""}
  <section class="pn jo"><h2>Déjà fait</h2><ul class="ls">${acts.slice(0, 9).map(actRow).join("")}</ul><button class="lk" data-tool="activites">Toutes tes séances</button></section>`;
},
prog: () => `<header class="hd"><div class="seg" role="tablist"><i class="th"></i>${["Forme", "Vélo", "Course", "Corps"].map((t, i) => `<button role="tab" data-p="${i}" aria-selected="false">${t}</button>`).join("")}</div></header><div class="pg"></div>`,
};
function bodyCard(n, h) {
  if (!n) return `<section class="pn bo"><h2>Ton corps</h2><p class="st">Aucune nuit enregistrée pour l'instant.</p></section>`;
  const RD = window.Recup.days, prevOf = f => RD.slice(0, RD.indexOf(n)).filter(d => f(d) != null).pop(), bad = h ? h.bad : [], isT = n.d === M.today, R = Object.fromEntries((h ? h.rows : []).map(x => [x.k, x]));
  const cells = [], put = (l, v, gauge) => cells.push(`<div><dt>${l}</dt><dd>${v}</dd>${gauge || ""}</div>`), isBad = k => R[k] && R[k].st === "bad";
  if (n.hrv != null) put("VFC", `${n.hrv} ms`, n.hrvLo != null ? G.rng(n.hrv, n.hrvLo, n.hrvUp, n.hrvLo - 32, n.hrvUp + 22, isBad("hrv")) : "");
  if (n.sl) put("Sommeil", hmN(n.sl / 60), G.rng(n.sl / 3600, 7, 9, 4.5, 10.5, n.sl < 6.5 * 3600));
  const f = d => d.rhr ?? d.srhr ?? null, nr = f(n) != null ? n : prevOf(f);
  if (nr) { const hr = window.Recup._.healthAt(RD, RD.indexOf(nr)).rows.find(x => x.k === "rhr"), away = nr === n ? "" : `, ${say.day(nr.d, M.today)}`; put(`Cœur au repos${away}`, `${f(nr)} bpm`, hr && hr.lo != null ? G.rng(f(nr), hr.lo, hr.hi, hr.lo - 6, hr.hi + 8, hr.st === "bad") : ""); }
  if (R.resp && R.resp.v != null) put("Respiration", `${nf(R.resp.v, 1)} /min`, R.resp.lo != null ? G.rng(R.resp.v, R.resp.lo, R.resp.hi, R.resp.lo - 2, R.resp.hi + 2, isBad("resp")) : "");
  else if (R.sstress && R.sstress.v != null) put("Stress de nuit", Math.round(R.sstress.v), R.sstress.hi != null ? G.rng(R.sstress.v, 0, R.sstress.hi, 0, R.sstress.hi * 1.8, isBad("sstress")) : "");
  const t = !isT ? "Dernière nuit connue" : bad.length === 0 ? "Ton corps est dans ta normale" : bad.length === 1 ? "Un signal hors de ta normale" : `${cap(NUM[bad.length])} signaux hors de ta normale`;
  return `<section class="pn bo"><button class="tp" data-sheet="nuit"><h2>${t}</h2><span class="ch">${isT ? "Voir la nuit" : "Nuit de " + say.day(n.d, M.today)}</span></button>${bad.length ? `<p class="st">${cap(window.Recup._.healthAnswer(h, isT).replace(/<[^>]+>/g, "").split(" : ").slice(1).join(" : "))}</p>` : ""}<dl class="mt">${cells.slice(0, 4).join("")}</dl></section>`;
}
// charge par semaine : [{ k (lundi), b, r, m, t }], la semaine en cours en dernier
function weeks(by, n) { return window.Synthese._.weeklyBySport(by, M.now, n).map(w => ({ k: ymd(new Date(w.t)), b: w.bike, r: w.run, m: w.strength + w.other, t: w.total })); }
const sum28 = (sp, end) => { let s = 0; for (let i = 0; i < 28; i++) { const d = M.by[ymd(addD(end, -i))]; if (d) s += d[sp]; } return s; };

// ---- Progrès : [titre et chapeau, cartes, dessin]
const PER = [["1 mois", 31], ["3 mois", 92], ["6 mois", 183], ["1 an", 365]];
const PG = [
function forme() {
  const { D } = M, P = D.prog, pk = P && P.peak, sp = ["bike", "run", "strength"], t = sp.map(k => sum28(k, M.now)), T = t.reduce((a, b) => a + b, 0) || 1;
  return [`<h1 class="br">${say.level(P)}</h1><p class="ld">${P && pk ? (P.atPeak ? "C'est ton plus haut de l'année." : `${Math.round(P.share)} % de ton pic de l'année, ${Math.round(pk.v)} le ${dm(ymd(new Date(pk.t)))}.`) : ""}${M.W[0].ph.deload ? " La semaine est allégée : le creux est voulu." : ""}</p>`,
  `<section class="pn w2"><h2>Niveau d'entraînement</h2><div class="per">${PER.map(p => `<button data-per="${p[1]}" aria-pressed="${p[1] === UI.per}">${p[0]}</button>`).join("")}</div><div class="gx g1"></div></section>
  <section class="pn"><h2>Charge par semaine</h2><div class="gx g2"></div>${lg([["vélo", "var(--b)"], ["course", "var(--r)"]])}</section>
  <section class="pn"><h2>VO2max à vélo</h2><div class="gx g3"></div></section>
  <section class="pn rp"><h2>Par sport, 28 jours</h2><div class="zb">${sp.map((k, i) => t[i] > 0 ? `<i style="flex:${t[i]};background:${SP[k][1]}"></i>` : "").join("")}</div><ul class="ls">${sp.map((k, i) => { const o = sum28(k, addD(M.now, -28)), v = o > 0 ? Math.round((t[i] / o - 1) * 100) : null; return `<li class="ps"><span class="nm"><b>${SP[k][0]}</b><small>${Math.round(t[i] / T * 100)} % de la charge</small></span><span class="spk" data-s="${k}"></span>${kv(nf(t[i]), v == null ? "" : `${sg(v)} %`)}</li>`; }).join("")}</ul></section>`,
  e => {
    const F = D.fit.slice(-UI.per), x = F.map(f => ymd(new Date(f.t))), v = F.map(f => f.ctl), mi = v.indexOf(Math.max(...v));
    G.line(e(".g1"), { x, h: 230, l: [{ n: "Niveau", c: "var(--acc)", v, fill: 1 }], y: G.span(v, .14), f: q => Math.round(q), tick: UI.per <= 31 ? (k, i) => i % 7 === 3 ? dm(k) : "" : undefined, mk: mi < v.length - 3 ? [{ i: mi, v: v[mi], t: `${Math.round(v[mi])}, le ${dm(x[mi])}`, a: mi > v.length * .35 ? "end" : "start", dy: -4 }] : [], more: i => `<span>Fraîcheur ${sg(F[i].tsb)}</span>`, t: "Niveau d'entraînement" });
    let pm = -1; const W = weeks(M.by, 26);
    G.bars(e(".g2"), { h: 170, b: W.map((w, i) => { const m = dt(w.k).getMonth(), t = m !== pm && (i === 0 ? dt(w.k).getDate() < 15 : true) ? G.MO[m] : ""; pm = m; return { k: `Semaine du ${dm(w.k)}`, t: i % 1 === 0 && m % 2 === 0 ? t : "", s: [[w.b, "var(--b)", 0, "vélo"], [w.r, "var(--r)", 0, "course"]] }; }), t: "Charge par semaine" });
    const Q = D.vo2.ser, go = D.obj.goals.vo2;
    if (Q.length > 1) G.line(e(".g3"), { x: Q.map(q => ymd(new Date(q.t))), h: 170, f: q => nf(q, 1), fa: q => nf(q), l: [{ n: "VO2max", c: "var(--acc)", v: Q.map(q => q.v) }], y: G.span(Q.map(q => q.v).concat(go), .1), ref: [{ v: go, t: `objectif ${nf(go, go % 1 ? 1 : 0)}` }], pr: 48 }); else e(".g3").innerHTML = '<p class="st">Pas encore assez de mesures.</p>';
    sp.forEach(k => { const o = []; for (let i = 26; i >= 0; i--) o.push(sum28(k, addD(M.now, -7 * i))); G.spark(e(`.spk[data-s=${k}]`), o, SP[k][1]); });
  }];
},
function velo() {
  const { D } = M, S1 = D.ftp.ser, cur = measured(), yr = measured(+M.now, 365), best = cur && yr && cur.v >= yr.v, past = dt(D.obj.goals.date) < dt(M.today), P = D.proj.ftp, gl = D.obj.goals, L = ladders();
  const cap_ = capOf(), out = P && P.verdict === "hors de portée au rythme actuel";
  return [`<h1 class="br">${cur ? `${cur.v} W mesurés${best ? ", ton meilleur niveau sur un an" : ""}.` : "Pas d'effort de 20 min récent."}</h1><p class="ld">${cur ? `${cap(cur.l)} à ${cur.w} W, le ${dm(ymd(cur.a.dt))}. ` : ""}${past ? `Ton objectif du ${dm(gl.date)}, ${gl.ftp} W, est passé.` : !P ? "" : P.verdict === "atteint" ? "Objectif atteint : fixe le suivant." : out ? `${gl.ftp} W au ${dm(gl.date)} est hors d'atteinte : à ce rythme, ${Math.round(P.projected)} W.` : `Au rythme actuel, ${Math.round(P.projected)} W au ${dm(gl.date)} pour un objectif de ${gl.ftp}.`}${M.test ? ` Le test du ${dm(M.test.k)} fixera le prochain cap.` : ""}</p>${!M.test && (out || dt(gl.date) - M.now < 15 * DAY) ? `<button class="lk" data-sheet="cap">Viser ${cap_.ftp} W le ${dm(cap_.date)}</button>` : ""}`,
  `<section class="pn w2"><h2>Puissance tenue, 90 jours contre l'année</h2><div class="gx g1"></div>${lg([["90 derniers jours", "var(--acc)"], ["meilleur de l'année", "var(--mut)"]])}</section>
  <section class="pn"><h2>FTP mesurée sur tes efforts</h2><div class="gx g2"></div></section>
  <section class="pn"><h2>Programme FTP</h2><ul class="stl">${L.map(l => `<li><p><b>${l.n}</b><span>${l.next}</span></p><div class="stg" role="img" aria-label="palier ${l.k + 1} sur ${l.N}">${l.s.map(x => `<i class="${x}"></i>`).join("")}</div></li>`).join("")}</ul></section>
  <section class="pn mpc w2"><button class="tp" data-tool="activites"><h2>Toutes tes routes</h2><span class="ch">Ouvrir la carte</span></button><div class="map g3"></div></section>`,
  e => {
    const R = window.Perf._.records(S.all, M.now).filter(r => +r.k >= 60 && r.year), v = R.flatMap(r => [r.cur && r.cur.v, r.year.v]);
    if (R.length > 1) G.line(e(".g1"), { x: R.map(r => r.l), xt: k => k, tick: k => k, h: 220, pr: 56, y: G.span(v, .1), f: q => `${Math.round(q)} W`, fa: q => q, l: [{ n: "Année", c: "var(--mut)", v: R.map(r => r.year.v), w: 1.6, end: 0 }, { n: "90 jours", c: "var(--acc)", v: R.map(r => r.cur ? r.cur.v : null), fill: 1 }], more: i => R[i].cur ? `<span>le ${dm(ymd(new Date(R[i].cur.t)))}</span>` : "" }); else e(".g1").innerHTML = '<p class="st">Il faut au moins deux durées mesurées avec la puissance.</p>';
    if (S1.length > 1) G.line(e(".g2"), { x: S1.map(q => ymd(new Date(q.t))), h: 170, pr: 56, f: q => `${Math.round(q)} W`, fa: q => q, l: [{ n: "FTP", c: "var(--acc)", v: S1.map(q => q.v), fill: 1 }], more: i => S1[i].l ? `<span>${S1[i].l} à ${S1[i].w} W</span>` : "" }); else e(".g2").innerHTML = '<p class="st">Aucun effort de 20 min ou 1 h mesuré.</p>';
    drawRoutes(e(".g3"));
  }];
},
function course() {
  const run = M.prof.run || {}, X = window.Course._, H = X.histSeries(run.races && run.races.hist, UI.dist), c = H[H.length - 1], p = window.Charge.params(), g = X.gauge(S.all), wk = g.weeks || [], lw = wk[wk.length - 2], DL = { "5k": "5 km", "10k": "10 km", hm: "semi", m: "marathon" }, v30 = X.variation(H, +M.now, 30);
  const eff = X.effPoints(S.all, run), ms = X.medianSeries(eff, +M.now - 365 * DAY, +M.now), z = g.ratio == null ? "" : ["Tu peux en faire plus.", "Ta progression est sûre.", "Ralentis un peu la hausse.", "Tu montes trop vite : garde des footings courts."][g.zone], full = s => s >= 3600 ? timeTxt(s) : pace(s);
  const thr = p.runPace ? `Ton seuil est à ${pace(p.runPace)} au km${p.runSrc === "auto" ? ", calculé sur tes séances" : ""}.` : "";
  return [`<h1 class="br">${c ? `Ton ${DL[UI.dist]} est prédit en ${full(c.v)}.` : "Pas encore de chrono prédit."}</h1><p class="ld">${thr}${lw ? ` ${nf(lw.km)} km la semaine dernière.` : ""} ${z}</p>`,
  `<section class="pn w2"><h2>Chrono prédit, plus haut = plus rapide</h2><div class="per">${Object.entries(DL).map(([k, l]) => `<button data-dist="${k}" aria-pressed="${k === UI.dist}">${cap(l)}</button>`).join("")}</div><div class="gx g1"></div>${v30 ? `<p class="st">${Math.abs(v30.delta) < 3 ? "Stable" : `${Math.abs(Math.round(v30.delta))} s de ${v30.delta < 0 ? "mieux" : "moins bien"}`} en un mois.</p>` : ""}</section>
  <section class="pn"><h2>Kilomètres par semaine</h2><div class="gx g2"></div></section>
  <section class="pn"><h2>Allure à 145 bpm</h2><div class="gx g3"></div></section>
  <div class="foot"><button class="lk" data-tool="plan" data-sub="cap">Séances clés, reprise et allure seuil</button></div>`,
  e => {
    const T = H.filter(q => q.t > +M.now - 365 * DAY); if (T.length > 1) G.line(e(".g1"), { x: T.map(q => ymd(new Date(q.t))), h: 220, inv: 1, pr: 58, f: full, l: [{ n: cap(DL[UI.dist]), c: "var(--r)", v: T.map(q => q.v) }], y: G.span(T.map(q => q.v), .12), more: i => `<span>${pace(T[i].v / { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 }[UI.dist])} au km</span>` }); else e(".g1").innerHTML = '<p class="st">Garmin n\'a pas encore donné de prédiction.</p>';
    let pm = -1; const w = window.Course._.gauge ? kmWeeks(16) : [];
    G.bars(e(".g2"), { h: 170, b: w.map((x, i) => { const m = dt(x.k).getMonth(), t = m !== pm ? G.MO[m] : ""; pm = m; return { k: `Semaine du ${dm(x.k)}`, t, v: i >= w.length - 2 && x.km ? Math.round(x.km) : null, s: [[x.km, "var(--r)", i === w.length - 1, "course"]] }; }), f: q => `${nf(q, 1)} km`, none: "pas de course" });
    if (ms.length > 1) G.line(e(".g3"), { x: ms.map(q => ymd(new Date(q.t))), h: 170, inv: 1, pr: 52, f: pace, l: [{ n: "Allure", c: "var(--r)", v: ms.map(q => q.v) }], y: G.span(ms.map(q => q.v), .15) }); else e(".g3").innerHTML = '<p class="st">Il faut au moins trois footings réguliers sur huit semaines.</p>';
  }];
},
function corps() {
  const R = window.Recup, X = R._, RD = R.days, t = X.hrvTrend(RD), F = X.fatigueNow(RD, S.all, M.now), z = t ? { above: "au-dessus de", below: "sous", in: "dans" }[t.zone] || "dans" : "", first = F && F.k !== "fresh" ? X.fatigueAnswer(F).split(/(?<=\.)\s/)[0] : "", tg = X.sleepTarget(RD), cmp = R.cmpRows().slice(0, 3);
  return [`<h1 class="br">${t ? `Ta VFC est ${z} ta zone.` : "Pas encore assez de nuits."}</h1><p class="ld">${t ? `${Math.round(t.v)} ms de moyenne sur 7 nuits, pour une zone de ${t.lo} à ${t.up}.` : ""} ${first}</p>`,
  `<section class="pn w2"><h2>VFC de chaque nuit, 90 jours</h2><div class="gx g1"></div>${lg([["chaque nuit", "var(--s)"], ["moyenne 7 nuits", "var(--ink)"]])}</section>
  <section class="pn"><h2>Sommeil, 30 nuits</h2><div class="gx g2"></div>${tg ? `<p class="st">${bedLine(tg)}</p>` : ""}</section>
  <section class="pn"><h2>Récupération, 30 matins</h2><div class="gx g3"></div></section>
  ${cmp.length ? `<section class="pn"><h2>Ce qui joue sur tes nuits</h2><ul class="cmpl">${cmp.map(r => `<li><span>${r.label}<br><small>${r.n} nuits</small></span><b>${sg(r.dm)} min</b><b>${r.ds >= 0 ? "+" : "−"}${nf(Math.abs(r.ds), 1)} pts</b></li>`).join("")}</ul></section>` : ""}
  <section class="pn"><h2>Cœur au repos, 90 jours</h2><div class="gx g4"></div></section>
  <div class="foot"><button class="lk" data-tool="recup">Toute l'analyse de tes nuits</button></div>`,
  e => {
    const B = RD.slice(-90), k = B.map(d => d.d), h = B.flatMap(d => [d.hrv, d.hrvLo, d.hrvUp]).filter(v => v != null);
    if (h.length > 4) G.line(e(".g1"), { x: k, h: 220, pr: 58, y: G.span(h, .08), f: v => `${Math.round(v)} ms`, fa: v => v, band: [B.map(d => d.hrvLo ?? null), B.map(d => d.hrvUp ?? null)], l: [{ n: "Nuit", c: "var(--s)", v: B.map(d => d.hrv ?? null), dots: 1, end: 0, dc: (v, i) => B[i].hrvLo != null && v < B[i].hrvLo ? "var(--wa)" : "var(--s)" }, { n: "7 nuits", c: "var(--ink)", v: B.map(d => d.hrv7 ?? null), w: 2 }] });
    const N = RD.slice(-30); G.bars(e(".g2"), { h: 170, max: 10, ref: 8, b: N.map((d, i) => ({ k: cap(J[d.dt.getDay()]) + " " + dm(d.d), t: i % 7 === 1 ? String(d.dt.getDate()) : "", s: [[(d.sl || 0) / 3600, d.sl < 6.5 * 3600 ? "var(--wa)" : "var(--s)"]] })), f: v => hmN(v * 60), none: "pas de mesure" });
    const Q = N.map(d => ({ d, s: R.recoScore(d).score })); G.bars(e(".g3"), { h: 170, max: 100, b: Q.map((q, i) => ({ k: cap(J[q.d.dt.getDay()]) + " " + dm(q.d.d), t: i % 7 === 1 ? String(q.d.dt.getDate()) : "", v: i === Q.length - 1 ? q.s : null, s: [[q.s || 0, q.s < 45 ? "var(--wa)" : "var(--acc)"]] })), f: v => `${Math.round(v)} sur 100`, none: "pas de score" });
    const r = B.map(d => d.rhr ?? d.srhr ?? null); if (r.filter(v => v != null).length > 4) G.line(e(".g4"), { x: k, h: 170, pr: 60, f: v => `${Math.round(v)} bpm`, fa: v => v, l: [{ n: "Repos", c: "var(--acc)", v: r }], y: G.span(r, .2) });
  }];
}];
// heures cibles (Recup._.sleepTarget, minutes depuis 18 h)
const bedLine = t => { const at = v => `${Math.floor((1080 + v) / 60) % 24}:${String(Math.round(v % 60)).padStart(2, "0")}`; return `Vise ${at(t.bed)} à ${at(t.wake)}, à 30 min près, week-end compris : ${t.ok} de tes ${t.week} dernières nuits y étaient.`; };
function kmWeeks(n) { return window.Synthese._.weeklyBySport(Object.fromEntries(Object.entries(S.all.filter(a => spOf(a) === "run").reduce((o, a) => { const k = a.d.slice(0, 10); o[k] = (o[k] || 0) + a.km; return o; }, {})).map(([k, v]) => [k, { bike: 0, run: v, strength: 0, other: 0 }])), M.now, n).map(w => ({ k: ymd(new Date(w.t)), km: w.run })); }
function ladders() {   // paliers du programme FTP (Plan) : réussis, prochain
  const log = ls.get("palLog") || [], N = window.Synthese._.PAL, tm = addD(M.now, 1);
  return ["vo2r", "ss", "thr"].map(t => { const n = N[t][1], w = window.Plan._build(t, 75, { wk: 1, date: tm }), k = w.k ?? 0, ok = new Set(log.filter(x => x.t === t && x.v === 2 && x.ok).map(x => x.k)); return { n: cap(N[t][0]), N: n, k, next: `${say.title(w).replace(/^[^,]+, /, "")}, palier ${k + 1} sur ${n}`, s: Array.from({ length: n }, (_, i) => ok.has(i) ? "ok" : i === k ? "cur" : "") }; });
}
// meilleure FTP mesurée (20 min × 95 % ou 1 h) sur les 60 jours qui finissent à t : { v, a, l, w } ; la fenêtre du Plan (detectFtp), datée à l'affichage
function measured(t = +M.now, days = 60) { let b = null; S.all.forEach(a => { if (spOf(a) !== "bike" || !a.pc || +a.dt > t || +a.dt <= t - days * DAY) return; const m = window.Synthese._.ftpOf(a); if (m && (!b || m.v > b.v)) b = { ...m, a }; }); return b; }
// prochain cap réaliste : +4 % sur huit semaines, arrondi à 5 W, un dimanche ; proposé, jamais appliqué seul
function capOf() { const D = M.D, ms = measured(), base = Math.max(ms ? ms.v : 0, D.ftp.cur || 0) || 230, d = addD(M.now, 63); d.setDate(d.getDate() + (7 - d.getDay()) % 7); return { ftp: Math.max(base + 5, Math.round(base * 1.04 / 5) * 5), date: ymd(d), base, vo2: D.obj.goals.vo2 }; }
let TR = null;
const tracks = () => TR || (TR = Promise.all([getJSON("data/tracks.json", {}), getJSON("data/strava.json", {})]).then(([a, b]) => {
  const un = p => { const o = []; let x = 0, y = 0; for (let i = 0; i + 1 < p.length; i += 2) { x += p[i]; y += p[i + 1]; o.push([x / 1e4, y / 1e4]); } return o; }, by = new Map(S.all.map(q => [String(q.id), q]));
  return Object.entries(a).filter(([, p]) => p && p.length > 7).map(([id, p]) => { const q = by.get(id); return { p: un(p), foot: q ? spOf(q) !== "bike" : false }; }).concat(Object.values(b).filter(r => r.p && r.p.length > 7).map(r => ({ p: un(r.p), foot: r.s !== "bike" })));
}).catch(() => { TR = null; return []; }));
// carte dessinée quand elle approche de l'écran (1,7 Mo de tracés, lus une fois)
function drawRoutes(el, hot) { if (!el) return; const go = () => tracks().then(t => { if (el.isConnected) (t.length || hot) && G.routes(el, t, hot); }); if (hot || !("IntersectionObserver" in window)) return go(); const io = new IntersectionObserver(x => { if (x.some(q => q.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "300px" }); io.observe(el); }

// ================================================================== Feuilles
function sheetOf(key) {
  const [k, a, b] = key.split(":");
  if (k === "nuit") return nightSheet();
  if (k === "jr") return daySheet(a, b);
  if (k === "ac") return actSheet(+a);
  if (k === "coach") return coachSheet();
  if (k === "cap") return capSheet();
  return setSheet();
}
function nightSheet() {
  const n = M.last, R = window.Recup, q = R.recoScore(n), low = q.parts.slice().sort((x, y) => x.score * x.w - y.score * y.w)[0];
  const min = (n.awake || 0) / 60, pts = (key, unit) => { const v = n[key] || []; return v.length > 3 ? { x: v.map(p => clock(new Date(+n.bedDt + p[0] * 6e4))), v: v.map(p => p[1]), unit } : null; };
  return { t: n.d === M.today ? "Ta nuit" : `Nuit de ${say.day(n.d, M.today)}`, b: `<div class="fg"><b>${n.sl ? hmN(n.sl / 60) : "–"}</b><span>${n.bedDt && n.wakeDt ? `de ${clock(n.bedDt)} à ${clock(n.wakeDt)}, ${min < 2 ? "presque aucun éveil" : `${Math.round(min)} min d'éveil`}` : "pas de sommeil enregistré"}</span></div>
    ${n.hyp && n.hyp.length ? '<div class="gx g0"></div>' : ""}${q.score != null ? `<h3>${q.score} de récupération : ${q.label.toLowerCase()}</h3><ul class="pt">${q.parts.map(p => `<li><span>${p.label}</span><i><b style="width:${p.score}%"></b></i><em>${p.score}</em></li>`).join("")}</ul><p class="st">${low && low.score < 60 ? `Ce qui retient le score : ${low1(low.label)}, ${low.detail}.` : "Rien ne retient le score ce matin."}</p>` : ""}
    ${pts("nhrv") ? '<h3>VFC au fil de la nuit</h3><div class="gx g1"></div>' : ""}${pts("nhr") ? '<h3>Fréquence cardiaque</h3><div class="gx g2"></div>' : ""}<button class="lk" data-tool="recup">Toute l'analyse de tes nuits</button>`,
  f: e => { if (n.hyp && n.hyp.length) G.hypno(e(".g0"), n.hyp, clock);
    [["nhrv", ".g1", "ms", "var(--s)", "VFC"], ["nhr", ".g2", "bpm", "var(--wa)", "Cœur"]].forEach(([key, sel, u, c, nm]) => { const p = pts(key); if (p) G.line(e(sel), { x: p.x, xt: x => x, tick: (x, i) => i && /:0\d$/.test(x) && x.split(":")[0] % 2 === 0 && x.split(":")[0] !== p.x[i - 1].split(":")[0] ? x.split(":")[0] + " h" : "", h: 140, pr: 10, f: v => `${v} ${u}`, fa: v => v, l: [{ n: nm, c, v: p.v, end: 0, fill: 1 }] }); }); } };
}
// une journée du Plan : chaque séance avec son profil, son but, ses étapes et ce qu'on peut en faire
function daySheet(k, kind) {
  const d = M.days.find(x => x.k === k), P = window.Plan, L = d.L.filter(x => !kind || x.kind === kind), one = L.length === 1, name = cap(k === M.today ? "aujourd'hui" : say.day(k, M.today)) + (Math.abs(dt(k) - dt(M.today)) > 6.5 * DAY ? " " + dm(k) : "");
  const block = (x, i) => {
    const run = x.kind === "run", head = one ? "" : `<h2>${esc(x.title)}</h2>`;
    if (x.kind === "muscu") return `<div class="${i ? "part" : ""}">${head}<p class="st">${x.sub}, le matin${x.t === "legs" ? ". Pas de séance dure à vélo ce soir ni demain." : ". Aucun effet sur les jambes."}</p>${x.st === "plan" ? `<button class="cta alt" data-mod="${x.k}:muscu">Modifier</button>` : ""}</div>`;
    const out = x.kind === "bike" && x.place === "out" && !x.rest, st = run && x.w.spec && x.st === "plan" ? watchLine(d, x) : "";
    return `<div class="${i ? "part" : ""}">${head}<div class="fg"><b>${hm(x.dur * 60)}</b><span>${run ? `à pied, environ ${nf(x.w.km, 1)} km` : x.place === "mw" ? "sur MyWhoosh" : "dehors"}, ${nf(x.w.tss)} de charge${x.flag ? `, ${x.flag}` : ""}</span></div>
      <div class="bigp" data-kind="${x.kind}"></div><p class="st">${goalShort(x.w.goal)}</p>${out ? '<dl class="kit" data-out="1"></dl>' : ""}${st ? `<p class="st">${st}</p>` : ""}
      ${x.st === "plan" ? `<div class="two">${run ? (x.w.spec ? `<button class="cta" data-file="${x.k}:run">Fichier montre</button>` : `<button class="cta" data-mod="${x.k}:run">Modifier</button>`) : out ? `<button class="cta" data-route="${x.k}">Préparer le parcours</button>` : x.rest ? "" : `<button class="cta" data-file="${x.k}:bike">Ouvrir dans MyWhoosh</button>`}${run && !x.w.spec ? "" : `<button class="cta alt" data-mod="${x.k}:${x.kind}">Modifier</button>`}</div>` : ""}
      <details class="fold2"><summary>Étapes et objectif</summary><p class="st">${esc(x.w.goal)}</p>${P.stepsHtml(d, x.kind)}</details></div>`;
  };
  return { t: one ? L[0].title : name, b: (L.length ? L.map(block).join("") : `<p class="st">Rien de prévu ${name.toLowerCase()}.</p>`) + (kind ? "" : `<button class="lk" data-add="${k}">Ajouter une séance</button>`),
    f: (e, sh) => { L.forEach(x => { const el = sh.querySelector(`.bigp[data-kind=${x.kind}]`); if (el) { const run = x.kind === "run", ftp = P.ftp(), thr = window.Charge.params().runPace || 300; G.bigProf(el, G.stepsOf(x.w, run), run, q => run ? (q[1] >= 1.04 && !x.w.steps.some(s => s.pace) ? "à l'effort" : `${pace(thr / q[1])} au km`) : q[1] === 1.05 && q[2] === 1.05 && x.w.steps.some(s => s.free) ? "libre" : `${Math.round((q[1] + q[2]) / 2 * ftp)} W`); } });
      const o = sh.querySelector("[data-out]"); if (o) outKit(o, d); } };
}
const goalShort = g => { const s = String(g || "").replace(/^Palier \d+\/\d+(, [^:]*)? : /, "").split(/(?<=[.!])\s+/), o = [s[0]]; if (s[1] && (s[0] + s[1]).length < 210) o.push(s[1]); return esc(cap(o.join(" "))); };
function watchLine(d, x) { const id = x.x.own ? "own:" + d.k : x.x.key ? ymd(window.Charge.mondayOf(d.date)) : null; if (!id || !window.Seances) return ""; const s = window.Seances.status(id, x.w.spec); return s.k === "load" ? "" : esc(s.txt); }
// sortie dehors : météo du jour, tenue, pneus, à manger (Equip, Sortie), sans rien demander
async function outKit(el, d) {
  const h = d.bike.dur / 60, kg = +(ls.get("bwWeight") || 0), E = window.Equip, gh = h >= 2.5 ? 60 : h >= 1.5 ? 40 : 0, c = window.Sortie._nutSuggest(Math.round(gh * h), { h, refills: 1 });
  const eat = [c.pow ? `1 bidon à ${c.pow} g` : "", c.pate ? `${c.pate} pâte${c.pate > 1 ? "s" : ""} de fruits` : "", c.gel ? `${c.gel} gel${c.gel > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ") || "de l'eau suffit";
  const draw = w => { const wet = w && (w.rain >= 1 || w.pct >= 60), t = E.tyres(kg || E.TYRE.kg, E.tyreWidth(), wet), k = w && E.wear({ tmin: w.tmin, tmax: w.tmax, wind: w.wind, speed: 27, rain: w.rain, pp: w.pct }), rows = [["Météo", w ? cap(window.Synthese._.wxLine(w)) : "Prévision pas encore disponible"]]; if (k) rows.push(["Tenue", `${cap(k.level)}, ressenti ${Math.round(k.feel)} °C`]); rows.push(["Pneus", `${nf(t.front, 1)} / ${nf(t.rear, 1)} bar`], ["À manger", eat]); el.innerHTML = nb(rows.map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join("")); };
  draw(null); const L = await window.Synthese.wxFor([new Date(d.date.getFullYear(), d.date.getMonth(), d.date.getDate())], "accWx").catch(() => null); if (el.isConnected && L && L[0] && L[0].ok) draw(L[0]);
}
function actSheet(id) {
  const a = S.all.find(x => x.id === id), s = spOf(a), run = s === "run", z = a.hz || [], tz = z.reduce((x, y) => x + y, 0), c = s === "strength" ? null : compare(a), d = M.days.find(x => x.k === ymd(a.dt)), pl = d && d.L.find(x => x.st === "done" && x.acts && x.acts.some(y => y.id === id)), pal = pl && pl.kind !== "muscu" ? window.Plan.palOf(d, pl.kind) : null, pc = a.pc || {};
  const big = s === "strength" || !(a.km > 0) || (s === "bike" && isInd(a)) ? hm(a.et && s === "strength" ? a.et : a.mt) : `${nf(a.km, 1)} km`, sub = [`${J[a.dt.getDay()]} ${dm(ymd(a.dt))}`, big.includes("km") ? hm(a.mt) : "", keyOf(a), a.hr ? `${a.hr} bpm` : "", !isInd(a) && a.el ? `${nf(a.el)} m de montée` : "", `${nf(window.Charge.tssOf(a))} de charge`].filter(Boolean).join(", ");
  const f = pl && pl.t === "test" && pc["1200"] ? Math.round(pc["1200"] * .95) : pl && pl.t === "testr" && pc["60"] ? Math.round(pc["60"] * .75) : null;
  return { t: pl && pl.kind !== "muscu" ? pl.title : nameOf(a), b: `<div class="fg"><b>${big}</b><span>${sub}</span></div>
    ${f && f !== window.Plan.ftp() ? `<p class="st"><b>Ta FTP passe à ${f} W</b>, contre ${window.Plan.ftp()} aujourd'hui.</p><button class="cta" data-ftp="${f}">Utiliser ${f} W</button>` : ""}
    ${pal ? `<p class="st">Palier ${pal.k + 1} sur ${pal.n}${pal.ok == null ? " : tous les blocs tenus sans finir à bloc ?" : pal.ok ? ", réussi." : ", à refaire."}</p><div class="two"><button class="cta${pal.ok === false ? " alt" : ""}" data-pal="${d.k}:${pl.kind}:1">Réussie</button><button class="cta${pal.ok === false ? "" : " alt"}" data-pal="${d.k}:${pl.kind}:0">À refaire</button></div>` : ""}
    <div class="det">${s === "strength" ? "" : '<p class="st">Lecture de la séance…</p>'}</div>
    ${tz && s !== "strength" ? `<h3>Temps par zone cardio</h3><div class="zb">${z.map((v, i) => v / tz > .01 ? `<i style="flex:${v};background:var(--z${i + 1})"></i>` : "").join("")}</div>${lg(z.map((v, i) => [`Z${i + 1} ${Math.round(v / tz * 100)} %`, `var(--z${i + 1})`]).filter((_, i) => z[i] / tz > .03))}` : ""}
    ${c ? `<h3>À cœur égal, ${Math.abs(c.pct) < 3 ? "comme" : Math.abs(Math.round(c.pct)) + " % " + (c.pct > 0 ? "mieux que" : "moins bien que")} tes comparables</h3><ul class="cmpl"><li class="on"><span>Cette séance</span><span>${keyOf(a)}</span><span>${a.hr} bpm</span></li>${c.L.map(b => `<li><span>${dm(ymd(b.dt))} <small>${hm(b.mt)}</small></span><span>${keyOf(b)}</span><span>${b.hr} bpm</span></li>`).join("")}</ul>` : ""}
    ${s === "bike" || run ? `<button class="cta alt" data-bilan="${id}">Analyse complète</button>` : ""}`,
  f: async (e, sh) => {
    if (s === "strength") return; const st = await window.Bilan.stream(id).catch(() => null), box = e(".det"); if (!box || !sh.isConnected) return;
    if (!st || !(st.h || st.p || st.v)) { box.innerHTML = ""; return; }
    const n = (st.h || st.p || st.v).length, x = Array.from({ length: n }, (_, i) => i * st.dt), stp = n * st.dt > 7200 ? 3600 : n * st.dt > 3600 ? 1200 : 600, tk = (v, i) => i && Math.floor(v / stp) !== Math.floor((v - st.dt) / stp) ? hm(Math.floor(v / stp) * stp) : "", xt = v => hm(v), O = { x, xt, tick: tk, pr: 8, gaps: 1 }, pw = st.p && st.p.some(v => v > 0) && !run, sp_ = !pw && st.v && st.v.some(v => v > 0);
    box.innerHTML = `${pw ? '<h3>Puissance</h3><div class="gx g1"></div>' : sp_ ? `<h3>${run ? "Allure" : "Vitesse"}</h3><div class="gx g1"></div>` : ""}${st.h ? '<h3>Cœur</h3><div class="gx g2"></div>' : ""}${!isInd(a) && st.a ? '<h3>Altitude</h3><div class="gx g3"></div>' : ""}`;
    if (pw) { const F = window.Plan.ftp(), v = smooth(st.p, Math.max(1, Math.round(10 / st.dt))); G.line(box.querySelector(".g1"), { ...O, h: 160, y: [0, Math.max(...v) * 1.08], f: q => `${Math.round(q)} W`, fa: q => q, l: [{ n: "Puissance", c: "var(--b)", v, fill: 1, end: 0, w: 1.4, zs: [[F * .56, "var(--z1)"], [F * .76, "var(--z2)"], [F * .88, "var(--z3)"], [F * 1.05, "var(--z4)"]], zl: "var(--z5)" }] }); }
    else if (sp_ && run) { const v = smooth(st.v, Math.max(1, Math.round(30 / st.dt))).map(q => q > 55 ? 36000 / q : null), q = v.filter(Boolean).sort((m, o) => m - o), hi = q[Math.floor(q.length * .97)] || 600; G.line(box.querySelector(".g1"), { ...O, h: 160, inv: 1, y: [q[0] - 6, hi + 10], f: w => `${pace(w)} /km`, fa: pace, l: [{ n: "Allure", c: "var(--r)", v: v.map(w => w && Math.min(w, hi + 10)), end: 0 }] }); }
    else if (sp_) { const v = smooth(st.v, Math.max(1, Math.round(30 / st.dt))).map(q => q / 10); G.line(box.querySelector(".g1"), { ...O, h: 160, y: [0, Math.max(...v) * 1.08], f: q => `${nf(q, 1)} km/h`, fa: q => q, l: [{ n: "Vitesse", c: "var(--b)", v, fill: 1, end: 0 }] }); }
    if (st.h) { const v = st.h.map(q => q > 0 ? q : null); G.line(box.querySelector(".g2"), { ...O, h: 140, f: q => `${Math.round(q)} bpm`, fa: q => q, y: G.span(v, .08), l: [{ n: "Cœur", c: "var(--wa)", v, end: 0, fill: 1, w: 2.2 }] }); }
    if (!isInd(a) && st.a) G.line(box.querySelector(".g3"), { ...O, h: 110, f: q => `${Math.round(q)} m`, fa: q => q, l: [{ n: "Altitude", c: "var(--mut)", v: st.a.map(q => q ?? null), end: 0, fill: 1, w: 1.6 }] });
  } };
}
function smooth(v, k) { if (k < 2) return v.map(x => x || 0); const o = []; let s = 0; for (let i = 0; i < v.length; i++) { s += v[i] || 0; if (i >= k) s -= v[i - k] || 0; o.push(s / Math.min(k, i + 1)); } return o; }

// ---- Entraîneur : cinq réponses calculées sur l'appareil, instantanées ; puis la conversation libre (Gemini) si la synchro est configurée
const txt = h => String(h).replace(/<span class="bsrc">.*?<\/span>/g, "");
const QA = [
  { q: () => `Pourquoi je plafonne à ${window.Plan.ftp()} W ?`, a() { const c = measured(), o = measured(+M.now - 60 * DAY), R = window.Perf._.records(S.all, M.now), f = R.find(r => r.k === "300"), V_ = window.Perf._.volume(S.all, M.now); if (!c) return "<p><b>Il manque une mesure.</b> Aucun effort de 20 min ou 1 h ces deux derniers mois : le test de 20 min tranchera.</p>";
      const up = o ? c.v - o.v : 0, gap = f && f.cur && f.year ? f.year.v - f.cur.v : 0, vol = V_ && V_.pct != null && V_.pct < -15;
      return `<p><b>${up >= 5 ? "Tu ne plafonnes pas, tu remontes." : up <= -5 ? "Tu as reculé, ce n'est pas un plafond." : "Ta puissance au seuil est stable depuis deux mois."}</b> Mesurée sur tes efforts, ta FTP est à ${c.v} W${o ? `, contre ${o.v} W deux mois plus tôt` : ""}.</p><div class="gx g1"></div><p>${gap > 8 ? `Ce qui manque est au-dessus : ton 5 min est à ${f.cur.v} W, contre ${f.year.v} W au mieux cette année.` : "Ton 5 min est proche de ton meilleur de l'année : le moteur est là."}${vol ? ` Et tu roules ${nf(V_.wk4, 1)} h par semaine, contre ${nf(V_.wk12, 1)} sur trois mois.` : ""}</p><p><b>À faire :</b> ${gap > 8 ? "ne saute aucune séance de VO2max, elle vise exactement ce trou." : vol ? "remets du volume facile avant d'ajouter de l'intensité." : "continue les paliers, et valide-les un par un."}</p>`; },
    f(e) { const F = M.D.ftp.ser.slice(-16); if (F.length > 1) G.line(e(".an:last-of-type .g1") || e(".g1"), { x: F.map(q => ymd(new Date(q.t))), h: 140, pr: 56, f: v => `${Math.round(v)} W`, fa: v => v, l: [{ n: "FTP", c: "var(--acc)", v: F.map(q => q.v), fill: 1 }] }); } },
  { q: () => { const l = M.long; return l ? `Je peux rouler 5 h ${say.day(l.k, M.today)} ?` : null; }, a() { const l = M.long, h0 = l.bike ? l.bike.dur / 60 : 0, A = simAt(h0), B = simAt(5), R = window.Recup._.reactions(window.Recup.days, S.all), dv = window.Recup._.bigPredict(R, 5 * rate()), d = B.q - A.q;
      return `<p><b>${B.q > -10 ? (d < -5 ? "Oui, mais ça coûte." : "Oui, sans souci.") : "Pas cette fois."}</b> ${h0 ? `Avec les ${hm(h0 * 3600)} prévues, tu ${B.test ? "arrives au test" : "es " + B.lab} à ${sg(A.q)} de fraîcheur. ` : ""}Avec 5 h, à ${sg(B.q)}.</p>${dv != null && dv < 0 ? `<p>Après une telle journée, ta VFC baisse d'environ ${Math.abs(dv)} % la nuit suivante, puis revient.</p>` : ""}<p><b>À faire :</b> ${M.test && B.q < -3 ? "décale le test de deux jours, ou reste à la durée prévue." : B.q > -10 ? "garde le lendemain vraiment facile." : "coupe à 3 h, ou choisis un week-end sans séance dure derrière."}</p>`; } },
  { q: () => "Qu'est-ce qui abîme mes nuits ?", a() { const r = window.Recup.cmpRows(), n = r.filter(x => x.dm < 0 || x.ds < 0), t = window.Recup._.sleepTarget(window.Recup.days); if (!n.length) return "<p><b>Rien de net.</b> Tes nuits varient sans lien clair avec ce que ta montre mesure.</p>";
      return `<p><b>${n[0].label}.</b> C'est le facteur le plus net de l'année : ${Math.abs(Math.round(n[0].dm))} min de sommeil ${n[0].dm < 0 ? "en moins" : "en plus"} et ${nf(Math.abs(n[0].ds), 1)} points de score ${n[0].ds < 0 ? "perdus" : "gagnés"}, sur ${n[0].n} nuits.</p>${n[1] ? `<p>Ensuite : ${n[1].label.toLowerCase()}, ${Math.abs(Math.round(n[1].dm))} min ${n[1].dm < 0 ? "en moins" : "en plus"}.</p>` : ""}${t ? `<p><b>À faire :</b> ${bedLine(t)}</p>` : ""}`; } },
  { q: () => "D'où vient ma fatigue ?", a() { const X = window.Recup._, F = X.fatigueNow(window.Recup.days, S.all, M.now), C = X.sportCost(window.Recup.days, S.all), t = X.fatigueTips(F, C, X.weekProfile(window.Recup.days, S.all, M.now)); return `<p>${txt(X.fatigueAnswer(F))}</p><p>${txt(X.sportLine(C))}</p>${txt(t)}`; } },
  { q: () => "Mes objectifs tiennent la route ?", a() { const D = M.D, P = D.proj.ftp, V_ = D.proj.vo2, g = D.obj.goals, c = capOf(), T = window.Synthese._; return `<p><b>${T.objectivesAnswer([{ name: "FTP", verdict: P && P.verdict }, { name: "VO2max", verdict: V_ && V_.verdict }])}</b></p><p>FTP : ${T.objLine(P, "W", 0, g.date)}</p><p>VO2max : ${T.objLine(V_, "", 1, g.date)}</p>${P && P.verdict !== "atteint" && P.verdict !== "dans les temps" ? `<p><b>À faire :</b> ${M.test ? `passe le test du ${dm(M.test.k)}, puis vise` : "vise"} environ 4 % de plus en neuf semaines, soit ${c.ftp} W le ${dm(c.date)} si ta FTP n'a pas bougé. C'est ambitieux et tenable.</p>` : ""}`; } },
];
function coachSheet() {
  const ia = window.IA && IA.avail(), H = ia ? IA.history() : [];
  const chat = m => m.r === "u" ? `<p class="me">${esc(m.t)}</p>` : `<div class="an">${IA.html(m.t)}</div>`;
  return { t: "Ton entraîneur", b: `<div class="fil">${H.map(chat).join("") || '<p class="st">Ces réponses sont calculées sur tes données, tout de suite.</p>'}</div><div class="sug">${QA.map((q, i) => { const t = q.q(); return t ? `<button data-q="${i}">${esc(t)}</button>` : ""; }).join("")}</div>
    ${ia ? '<form class="askq"><input type="text" maxlength="600" placeholder="Ta question" aria-label="Ta question" autocomplete="off" enterkeyhint="send"><button type="submit" aria-label="Envoyer">' + ic("up") + '</button></form><p class="st">Une question libre part vers Gemini avec tes données.</p>' : '<p class="st">Pour poser tes propres questions, active la synchronisation dans les réglages.</p>'}`,
  f(e, sh) {
    const fil = e(".fil"), body = sh.querySelector(".sb"), down = () => { const l = fil.lastElementChild; if (l) body.scrollTop = Math.max(0, l.offsetTop - 60); };
    const add = h => { if (fil.querySelector(":scope > .st")) fil.innerHTML = ""; fil.insertAdjacentHTML("beforeend", nb(h)); };
    sh.querySelectorAll("[data-q]").forEach(b => b.onclick = () => { const q = QA[+b.dataset.q]; add(`<p class="me">${esc(q.q())}</p><div class="an">${q.a()}</div>`); b.hidden = true; const an = [...fil.querySelectorAll(".an")].pop(); if (q.f) q.f(s => an.querySelector(s.replace(/^.*\s/, ""))); const me = an.previousElementSibling; body.scrollTop = me.offsetTop - 60; });
    const fm = sh.querySelector(".askq"); if (H.length) down();
    if (fm) fm.onsubmit = async ev => { ev.preventDefault(); const i = fm.querySelector("input"), q = i.value.trim(), bt = fm.querySelector("button"); if (q.length < 2 || bt.disabled) return; i.value = ""; i.blur(); bt.disabled = true;
      add(`<p class="me">${esc(q)}</p><div class="an wait"><p>Il lit tes données…</p></div>`); down(); const w = fil.lastElementChild;
      try { const r = await IA.ask(q, IA.textOf(["#bw .scr .hd", "#bw .scr .pn"]).slice(0, 3500)); w.innerHTML = IA.html(r.t) + (r.note ? `<p class="st">${esc(r.note)}</p>` : ""); }
      catch (err) { w.innerHTML = `<p>Pas de réponse : ${esc(err.message)}.</p>`; i.value = q; }
      w.classList.remove("wait"); bt.disabled = false; down(); };
  } };
}
function capSheet() {
  const g = M.D.obj.goals, c = capOf(), over = !M.test && (dt(g.date) - M.now < 15 * DAY || (M.D.proj.ftp && M.D.proj.ftp.verdict === "hors de portée au rythme actuel"));
  return { t: "Ton objectif", b: `<div class="fg"><b>${over ? c.ftp : g.ftp} W</b><span>${over ? `le ${dm(c.date)}, proposé : 4 % de plus que tes ${c.base} W d'aujourd'hui, en neuf semaines` : `le ${dm(g.date)}`}</span></div><p class="st">La date cale les blocs du Plan : base, seuil, VO2max, puis une semaine de tests. La changer recalcule les semaines à venir.${M.test ? ` <b>Ton test FTP du ${dm(M.test.k)} disparaîtrait du Plan</b> : fais-le d'abord, puis fixe le cap sur ton vrai chiffre.` : ""}</p>
    <form class="frm"><label>FTP visée, en watts<input type="number" name="ftp" min="100" max="600" step="5" inputmode="numeric" value="${over ? c.ftp : g.ftp}"></label><label>VO2max visée<input type="number" name="vo2" min="30" max="90" step=".5" inputmode="decimal" value="${g.vo2}"></label><label>Date<input type="date" name="date" min="${ymd(addD(M.now, 7))}" value="${over ? c.date : g.date}"></label><button class="cta" type="submit">Viser cet objectif</button></form>`,
  f(e, sh) { sh.querySelector("form").onsubmit = ev => { ev.preventDefault(); const f = new FormData(ev.target), o = { ftp: +f.get("ftp"), vo2: +f.get("vo2") || g.vo2, date: f.get("date") }; if (!(o.ftp >= 100 && o.ftp <= 600) || !/^\d{4}-\d\d-\d\d$/.test(o.date)) return UI.say("Indique une FTP entre 100 et 600 W et une date."); const old = { ftp: g.ftp, vo2: g.vo2, date: g.date }; window.Plan.setGoal(o); UI.close(); UI.refresh(); UI.say(`Objectif : ${o.ftp} W, le ${dt(o.date).getDate()} ${MOL[dt(o.date).getMonth()]}.`, () => { window.Plan.setGoal(old); UI.refresh(); }); }; } };
}
const APN = [["auto", "Auto", "linear-gradient(115deg,#fff 50%,#0a0908 0)"], ["jour", "Clair", "linear-gradient(90deg,#fff 62%,#f26a0a 0)"], ["noir", "Noir", "linear-gradient(90deg,#0a0908 62%,#ff7d1f 0)"], ["plein", "Orange", "linear-gradient(90deg,#ff8326 62%,#0a0908 0)"]];
const apHtml = () => `<div class="ap" role="group" aria-label="Apparence">${APN.map(n => `<button data-t="${n[0]}" aria-pressed="${Nav.ap() === n[0]}"><i style="background:${n[2]}"></i>${n[1]}</button>`).join("")}</div>`;
const apNote = () => Nav.ap() === "auto" ? "Suit le réglage clair ou sombre de ton appareil." : "Reste la même, quel que soit le réglage de ton appareil.";
function setSheet() {
  const g = M.D.obj.goals, ch = window.Chain && Chain.status(), kg = ls.get("bwWeight"), E = window.Equip, t = E.tyres(+kg || E.TYRE.kg, E.tyreWidth(), false), u = S.meta.updated_at ? new Date(S.meta.updated_at) : null, meas = measured(), y = window.Annee ? Annee.yearOf(M.now) : null;
  return { t: "Réglages", b: `<h3 class="sh">Apparence</h3>${apHtml()}<p class="sn">${apNote()}</p>
    <h3 class="sh">Entraînement</h3><ul class="pl"><li><span>Objectif</span><em><button class="pill" data-sheet="cap">${g.ftp} W le ${dm(g.date)}</button></em></li>
      <li><span>FTP de travail${meas ? `<br><small>mesurée ${meas.v} W</small>` : ""}</span><em><input class="num" type="number" data-set="ftp" min="80" max="600" inputmode="numeric" aria-label="FTP de travail en watts" value="${window.Plan.ftp()}">W</em></li>
      <li><span>Poids</span><em><input class="num" type="number" data-set="kg" min="35" max="150" step="0.1" inputmode="decimal" aria-label="Poids en kilos" value="${kg || ""}">kg</em></li></ul>
    <h3 class="sh">Vélo</h3><ul class="pl"><li><span>Chaîne${ch ? `<br><small>${nf(ch.km)} km sur ${ch.lim}</small>` : ""}</span><em><button class="pill" data-do="lube">Je viens de la graisser</button></em></li><li><span>Pneus, route sèche</span><em>${nf(t.front, 1)} / ${nf(t.rear, 1)} bar</em></li></ul>
    <h3 class="sh">Tout le détail</h3><ul class="pl">${[["sortie", "Préparer une sortie", "Boucle, vent, arrêts, GPS"], ["plan", "Plan complet", "Chaque jour, paliers, muscu"], ["activites", "Toutes tes séances", "Records, carte des routes"], ["recup", "Récupération", "Nuits, tendances"]].map(x => `<li><span>${x[1]}<br><small>${x[2]}</small></span><em><button class="pill" data-tool="${x[0]}">Ouvrir</button></em></li>`).join("")}${y ? `<li><span>Ton année ${y}</span><em><button class="pill" data-do="annee">Revoir</button></em></li>` : ""}</ul>
    <details class="fold2"${Sync.configured() ? "" : ""}><summary>Synchronisation ${Sync.configured() ? "active" : "à configurer"}</summary><p class="st">Plan, chaîne, allure seuil, séances pour la montre et entraîneur passent par ta Google Sheet privée.</p><div class="sybox">${Sync.settingsHtml()}</div></details>
    <p class="st">${u ? `Garmin lu ${ymd(u) === M.today ? "aujourd'hui" : "le " + dm(ymd(u))} à ${clock(u)}, puis toutes les heures. ` : ""}<a href="https://github.com/${esc(S.cfg.depot || "nathanlr29/Garmin")}/actions/workflows/update.yml" target="_blank" rel="noopener">Forcer la mise à jour</a></p>`,
  f(e, sh) {
    const bx = sh.querySelector(".sybox"), bindS = () => Sync.bindSettings(bx, () => { bx.innerHTML = Sync.settingsHtml(); bindS(); }); bindS();
    sh.querySelectorAll("[data-set]").forEach(i => i.onchange = () => { const v = +i.value, f = i.dataset.set === "ftp", ok = f ? v >= 80 && v <= 600 : v >= 35 && v <= 150; if (!ok) return UI.say(f ? "Une FTP entre 80 et 600 W." : "Un poids entre 35 et 150 kg."); if (f) window.Plan.act.ftp(v); else { ls.set("bwWeight", v); window.PlanSync?.touch(); } UI.refresh(); UI.say(f ? `FTP de travail : ${Math.round(v)} W.` : `Poids : ${nf(v, 1)} kg.`); });
  } };
}

// ---- simulateur
const rate = () => { const b = M.long && M.long.bike; return b && b.dur ? b.w.tss / b.dur * 60 : 42; };   // charge par heure de la sortie prévue (endurance)
function simAt(h) {   // fraîcheur la veille du test, sinon le surlendemain de la sortie
  const l = M.long, key = l.bike && l.bike.st === "plan" ? l.k + "bike" : l.k + "+", s = M.proj({ [key]: h * rate() }, 14), tgt = M.test && dt(M.test.k) > dt(l.k) ? M.test.k : ymd(addD(l.date, 2)), i = s.findIndex(p => p.k === tgt), p = s[i < 0 ? s.length - 1 : i];
  return { s, i: i < 0 ? s.length - 1 : i, q: p.tsb, lab: M.test && tgt === M.test.k ? "au test" : J[dt(tgt).getDay()], test: !!(M.test && tgt === M.test.k) };
}

// ================================================================== Verre : réfraction réelle sous Chromium, flou saturé ailleurs (Safari)
const LENS = typeof navigator !== "undefined" && /Chrome\//.test(navigator.userAgent) && !("ongesturestart" in window);
let lz = 0;
function lens(el, rad) {
  if (!LENS || !el) return; const w = el.offsetWidth, h = el.offsetHeight; if (!w || !h || w > 520) return;
  const sig = `${w}x${h}`; if (el.dataset.lsig === sig) return; el.dataset.lsig = sig;
  const r = Math.min(rad ?? h / 2, h / 2), c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"), m = x.createImageData(w, h), E = Math.min(18, h / 3);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const cx = Math.max(r, Math.min(w - r, i + .5)), cy = Math.max(r, Math.min(h - r, j + .5)); let dx = i + .5 - cx, dy = j + .5 - cy, l = Math.hypot(dx, dy), d; if (l > 0) { d = r - l; dx /= l; dy /= l; } else { d = r; dx = dy = 0; } const f = d < E && d >= 0 ? (1 - d / E) ** 2.2 : 0, q = (j * w + i) * 4; m.data[q] = 128 - dx * f * 127; m.data[q + 1] = 128 - dy * f * 127; m.data[q + 2] = 128; m.data[q + 3] = 255; }
  x.putImageData(m, 0, 0); let s = document.getElementById("lensdefs"); if (!s) { s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.id = "lensdefs"; s.setAttribute("width", 0); s.setAttribute("height", 0); s.style.position = "absolute"; document.body.append(s); }
  const id = el.dataset.lens || (el.dataset.lens = "lz" + (++lz)); document.getElementById(id)?.remove();
  s.insertAdjacentHTML("beforeend", `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" result="m"/><feGaussianBlur in="SourceGraphic" stdDeviation="${el.dataset.blur || 3}" result="b"/><feDisplacementMap in="b" in2="m" scale="46" xChannelSelector="R" yChannelSelector="G"/></filter>`);
  el.style.backdropFilter = `url(#${id}) saturate(1.35) brightness(var(--gb,1))`;
}

// ================================================================== Application
const TT = { jour: "Aujourd'hui", sem: "Semaine", prog: "Progrès" };
const UI = { per: 183, dist: "10k", v: "jour", pg: 0, key: null, say() {}, close() {}, refresh() {} };
function start() {
  const root = document.getElementById("bw"); if (!root) return;
  const e = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)], narrow = () => root.clientWidth < 760;
  root.className = "app"; root.dataset.d = Nav.apReal(); if (PER.some(p => p[1] === ls.get("accPer"))) UI.per = ls.get("accPer"); if (["5k", "10k", "hm", "m"].includes(ls.get("courseDist"))) UI.dist = ls.get("courseDist");
  root.innerHTML = `<div class="scr" tabindex="-1"><div class="load" role="status" aria-label="Chargement"><i></i><i></i><i></i></div></div><div class="edge" aria-hidden="true"></div><button class="gear glass" aria-label="Apparence et réglages">${ic("set")}</button><nav class="dock" aria-label="Écrans"><div class="bar glass" role="tablist" data-blur="7"><i class="lens"></i>${Object.entries(TT).map(([k, t]) => `<button role="tab" data-v="${k}" aria-label="${t}">${ic(k)}<span>${apo(t)}</span></button>`).join("")}</div><button class="acc glass" data-blur="12" tabindex="-1"><b></b><small></small></button><button class="ask glass" aria-label="Demander à ton entraîneur" data-sheet="coach">${ic("coach")}</button></nav><div class="veil" hidden></div><div class="menu glass" role="menu" data-blur="11" hidden></div><section class="sheet glass" hidden role="dialog" aria-modal="true"></section><div class="say glass" role="status" hidden></div>`;
  const scr = e(".scr"), veil = e(".veil"), sheet = e(".sheet"), menu = e(".menu"), msg = e(".say");
  const slide = (b, l) => { if (!b || !l || !b.offsetWidth) return; l.style.width = b.offsetWidth + "px"; l.style.transform = `translateX(${b.offsetLeft}px)`; }, mvLens = () => slide(e(`.bar [data-v=${UI.v}]`), e(".lens")), seg = () => slide($$(".seg button")[UI.pg], e(".seg .th")), rs = () => { [".bar", ".ask", ".gear", ".acc"].forEach(s => lens(e(s))); };
  // ---- barre repliée en descendant, dépliée en remontant
  let ly = 0, mini_ = false, ft = 0; const fold = m => { if (m === mini_) return; mini_ = m; root.classList.toggle("mini", m); e(".acc").tabIndex = m ? 0 : -1; clearTimeout(ft); ft = setTimeout(() => { mvLens(); rs(); }, calm() ? 0 : 440); };
  scr.addEventListener("scroll", () => { const y = scr.scrollTop, end = y + scr.clientHeight > scr.scrollHeight - 8; root.classList.toggle("scd", y > 54); if (!narrow()) return; if (y < 30) fold(false); else if (!end && Math.abs(y - ly) > 10) fold(y > ly); ly = y; }, { passive: true });
  // ---- écrans
  const page = () => { const g = PG[UI.pg](), q = e(".pg"); q.innerHTML = nb(`<div class="hd in">${g[0]}</div>${g[1]}`); g[2](s => q.querySelector(s)); $$(".seg button").forEach((b, i) => b.setAttribute("aria-selected", String(i === UI.pg))); seg(); };
  function show(n, keep) {
    const y = scr.scrollTop; UI.v = n; root.dataset.v = n; if (!M) return;
    scr.innerHTML = `<div class="v v-${n}">${nb(V[n]())}</div>`; scr.scrollTop = keep ? y : 0; ly = scr.scrollTop; if (!keep) { fold(false); root.classList.remove("scd"); }
    e(".edge").textContent = apo(TT[n]); $$(".bar button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.v === n))); mvLens();
    const nx = M.T.L.find(x => x.st === "plan" && x.kind !== "muscu" && !x.rest) || M.days.slice(M.ti + 1).flatMap(d => d.L).find(x => x.st === "plan" && x.kind !== "muscu" && !x.rest);
    e(".acc").hidden = !nx; if (nx) { e(".acc b").textContent = nx.title; e(".acc small").textContent = apo(`${cap(say.day(nx.k, M.today))}, ${hm(nx.dur * 60)}`); e(".acc").dataset.sheet = `jr:${nx.k}:${nx.kind}`; }
    ({ jour: drawJour, sem: drawSem, prog: () => { page(); requestAnimationFrame(seg); } })[n]();
    if (!calm() && !keep) scr.firstChild.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  }
  function drawJour() {
    const N = 77, past = M.D.fit.slice(-N).map(f => ({ k: ymd(new Date(f.t)), ctl: f.ctl, atl: f.atl, tsb: f.tsb })), H = Math.max(12, Math.min(16, (M.tn ?? 0) + 4)), rd = $$(".rd b"), em = e(".rd em");
    G.pmc(e(".pm"), past, M.proj({}, H), M.test ? { k: M.test.k, t: "Test FTP" } : null, (p, f) => { rd[0].textContent = Math.round(p.ctl); rd[1].textContent = Math.round(p.atl); rd[2].textContent = sg(p.tsb); em.textContent = f === 0 ? "ce matin" : (f > 0 ? "prévu le " : "le ") + dm(p.k); });
    const g = e(".g-last"), a = g && S.all.find(x => x.id === +g.dataset.id); if (a) window.Bilan.stream(a.id).then(st => { if (!g.isConnected) return; if (!st || !st.h) return g.remove(); const v = st.h.map(q => q > 0 ? q : null); G.line(g, { x: v.map((_, i) => i * st.dt), xt: q => hm(q), h: 104, pr: 6, lab: 0, g: [], y: G.span(v, .1), f: q => `${Math.round(q)} bpm`, tick: () => "", l: [{ n: "Cœur", c: spOf(a) === "run" ? "var(--r)" : "var(--acc)", v, fill: 1, end: 0 }] }); }).catch(() => g.remove());
  }
  function drawSem() {
    const w0 = M.days.filter(d => d.wi === 0), done = (d, s) => (M.by[d.k] || {})[s] || 0, pl = (d, k) => d.k < M.today ? 0 : d.L.filter(x => x.kind === k && x.st === "plan").reduce((s, x) => s + x.tss, 0);
    G.bars(e(".g-week"), { h: 180, none: "repos", b: w0.map((d, i) => { const s = [[done(d, "bike"), SP.bike[1], 0, "vélo"], [done(d, "run"), SP.run[1], 0, "course"], [done(d, "strength") + done(d, "other"), SP.strength[1], 0, "muscu et autres"], [pl(d, "bike"), SP.bike[1], 1, "vélo"], [pl(d, "run"), SP.run[1], 1, "course"]], t = s.reduce((a, q) => a + q[0], 0); return { k: cap(J[d.date.getDay()]) + " " + d.date.getDate(), t: "LMMJVSD"[i], on: d.k === M.today, v: t >= 5 ? Math.round(t) : t > 0 ? "✓" : "", s }; }), t: "Charge de la semaine" });
    const r = e(".sl input"); if (!r) return; const base = +r.value, bt = e("[data-do=sim]");
    const up = () => { const h = +r.value, A = simAt(h); e(".sl output").textContent = h ? hm(h * 3600) : "repos"; e(".si .st").innerHTML = nb(A.test ? `Tu arriverais au test à <b>${sg(A.q)}</b> de fraîcheur. ${say.fresh(A.q)}` : `Tu serais ${A.lab} à <b>${sg(A.q)}</b> de fraîcheur. ${say.freshDay(A.q)}`);
      const g = e(".g-sim"), n = g.cloneNode(false); g.replaceWith(n); const v = A.s.map(p => p.tsb);
      G.line(n, { x: A.s.map(p => p.k), h: 150, pr: 40, y: UI.simY || (UI.simY = G.span(v.concat(simAt(+r.max).s.map(p => p.tsb), simAt(0).s.map(p => p.tsb), 6), .08)), lab: 0, g: [], f: sg, ref: [{ v: 5, t: "" }], l: [{ n: "Fraîcheur", c: "var(--acc)", v }], mk: [{ i: A.i, v: A.q, t: A.test ? "test" : J[dt(A.s[A.i].k).getDay()], dy: -12, a: "middle" }], tick: (k, i) => i % 3 === 0 ? `${J[dt(k).getDay()].slice(0, 3)}. ${dt(k).getDate()}` : "" });
      bt.hidden = h === base; bt.textContent = h ? `Prévoir ${hm(h * 3600)} ${say.day(M.long.k, M.today)}` : `Prévoir un repos ${say.day(M.long.k, M.today)}`; };
    UI.simY = null; r.oninput = up; up();
  }
  // ---- feuilles, menus, messages
  let up_ = null, tt = 0, opener = null;
  const shut = () => { menu.hidden = true; up_?.remove(); up_ = null; e(".gear").style.visibility = ""; };
  const close = () => { veil.hidden = true; veil.className = "veil"; shut(); UI.key = null; if (sheet.hidden) return; const f = () => { if (UI.key) return; sheet.hidden = true; sheet.style.transform = ""; sheet.innerHTML = ""; }; if (document.activeElement && sheet.contains(document.activeElement)) document.activeElement.blur(); calm() ? f() : (sheet.animate([{ transform: sheet.style.transform || "none" }, { transform: "translateY(108%)" }], { duration: 240, easing: "ease-in" }).onfinish = f); opener?.focus?.({ preventScroll: true }); opener = null; };
  const open = (key, still) => {
    if (!M) return; const s = sheetOf(key), y = still ? sheet.querySelector(".sb")?.scrollTop : 0; if (!UI.key) opener = document.activeElement; shut(); UI.key = key; veil.className = "veil";
    sheet.setAttribute("aria-label", s.t); sheet.innerHTML = `<header><i class="grab"></i><h2>${nb(esc(s.t))}</h2><button class="x" aria-label="Fermer">${ic("x")}</button></header><div class="sb">${nb(s.b)}</div>`; veil.hidden = false; sheet.hidden = false; sheet.style.transform = "";
    if (s.f) s.f(q => sheet.querySelector(q), sheet); if (still) sheet.querySelector(".sb").scrollTop = y; else { if (!calm()) sheet.animate([{ transform: "translateY(104%) scale(.96)" }, { transform: "translateY(-1.2%)", offset: .72 }, { transform: "none" }], { duration: 480, easing: "cubic-bezier(.2,.85,.3,1)" }); sheet.querySelector(".x").focus({ preventScroll: true }); }
    const h = sheet.querySelector("header"); let y0 = null, d = 0;   // glisser l'en-tête vers le bas referme
    h.onpointerdown = q => { if (q.target.closest("button") || !narrow()) return; y0 = q.clientY; d = 0; h.setPointerCapture(q.pointerId); };
    h.onpointermove = q => { if (y0 == null) return; d = Math.max(0, q.clientY - y0); sheet.style.transform = `translateY(${d}px)`; };
    h.onpointerup = h.onpointercancel = () => { if (y0 == null) return; y0 = null; if (d > 100) return close(); if (d && !calm()) sheet.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.3,1.3,.4,1)" }); sheet.style.transform = ""; };
  };
  const say_ = (t, undo) => { msg.innerHTML = nb(`<span>${esc(t)}</span>${undo ? "<button>Annuler</button>" : ""}`); msg.hidden = false; if (undo) msg.querySelector("button").onclick = () => { undo(); msg.hidden = true; }; clearTimeout(tt); tt = setTimeout(() => { msg.hidden = true; }, undo ? 6000 : 3600); };
  // menu : contenu = [icône, texte, action, "sub" | "bad"] ; null = filet
  const fill = (h, L, sub) => { menu.innerHTML = nb(h + L.map((x, i) => x ? `<button role="menuitem" data-i="${i}" class="${x[3] === "bad" ? "bad" : ""}">${ic(x[0])}<span>${esc(x[1])}</span>${x[3] === "sub" ? `<span class="r">${ic("go")}</span>` : ""}</button>` : "<hr>").join("")); menu.querySelectorAll("[data-i]").forEach(b => b.onclick = q => { q.stopPropagation(); L[+b.dataset.i][2](); });
    if (sub) { fit(); if (!calm()) menu.animate([{ opacity: .3, transform: "scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 200 }); } };
  const fit = () => { const over = menu.offsetTop + menu.offsetHeight - (root.offsetHeight - 14); if (over > 0) menu.style.top = Math.max(10, menu.offsetTop - over) + "px"; };   // sous-menu plus long : reste à l'écran
  const pop = or => { menu.style.transformOrigin = or; menu.hidden = false; lens(menu, 30); if (!calm()) menu.animate([{ transform: "scale(.15)", opacity: 0 }, { transform: "scale(1.03)", opacity: 1, offset: .65 }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.3,.9,.3,1)" }); };
  const at = (el, dy = 18) => { const R = root.getBoundingClientRect(), b = el.getBoundingClientRect(); menu.style.left = "auto"; menu.style.right = Math.max(12, R.right - b.right) + "px"; menu.hidden = false; const mh = menu.offsetHeight, y = b.bottom - R.top + dy; menu.style.top = Math.max(12, Math.min(y, root.offsetHeight - mh - 14)) + "px"; };
  // une action du Plan : appliquée, écran redessiné, annulable 6 s
  const act = (text, undo) => { close(); refresh(); say_(text, () => { undo(); refresh(); }); };
  const A = window.Plan.act, dayW = k => { const t = say.day(k, M.today); return t === "demain" ? "demain" : t; };
  function menuFor(k, kind) {
    const d = M.days.find(x => x.k === k), x = d.L.find(y => y.kind === kind), P = window.Plan, back = (t, L) => [["back", t, () => fill("", menuFor(k, kind), 1)], null, ...L];
    const room = M.days.slice(M.ti, M.ti + 9).filter(y => y.k !== k && y.k >= M.today).slice(0, 6);
    const move = back("Reporter", room.map(y => { const o = y.L.find(q => q.kind === kind && q.st === "plan" && !(q.x && q.x.sug)); return ["dem", cap(dayW(y.k)) + (o && !o.rest ? `, à la place de ${o.name}` : ""), () => act(`${x.title} : ${dayW(y.k)}${o && !o.rest ? `, échangée avec ${o.name}` : ""}.`, A.move(k, kind, y.k))]; }));
    const r5 = (m, lo) => Math.max(lo, Math.round(m / 5) * 5), lo = kind === "run" ? 20 : 30, durs = kind === "muscu" ? [] : [...new Set([r5(x.dur * .5, lo), r5(x.dur * .75, lo), x.dur + 15, x.dur + 30, x.dur + 60].filter(m => m !== x.dur && m <= (kind === "run" ? 150 : 600)))].sort((a, b) => a - b);
    const types = kind === "muscu" ? Object.keys(P.muscu).filter(t => t !== x.t) : (kind === "run" ? ["rfoot", "rstrides", "rthr", "rvo2", "rhill", "rlong"] : ["end", "rec", "tempo", "ss", "thr", "vo2r", "long", "grp", "test"]).filter(t => t !== x.t);
    const nameT = t => kind === "muscu" ? P.muscu[t].l : cap(SHORT[t]);
    return [["info", "Voir la séance", () => open(`jr:${k}:${kind}`)], null, ["dem", "Reporter", () => fill("", move, 1), "sub"],
      kind === "muscu" ? undefined : ["min", "Changer la durée", () => fill("", back("Durée", durs.map(m => ["min", hm(m * 60), () => act(`${x.title} : ${hm(m * 60)}.`, A.change(k, kind, { dur: m }))])), 1), "sub"],
      ["swap", "Remplacer", () => fill("", back("Remplacer par", types.map(t => ["swap", nameT(t), () => act(`Remplacée par ${nameT(t).toLowerCase()}.`, A.change(k, kind, { t }))])), 1), "sub"],
      kind === "bike" ? ["route", x.place === "mw" ? "Faire dehors" : "Faire sur MyWhoosh", () => act(x.place === "mw" ? "Séance prévue dehors." : "Séance prévue sur MyWhoosh.", A.change(k, "bike", { place: x.place === "mw" ? "out" : "mw" }))] : undefined,
      (x.x && x.x.own) || (kind === "muscu" && d.muscu && d.muscu.own) ? ["back", "Rendre au Plan", () => act("Séance rendue au Plan.", A.reset(k, kind))] : undefined,
      null, ["skip", "Passer cette séance", () => act(`${x.title} : passée.`, A.drop(k, kind)), "bad"]].filter(q => q !== undefined);
  }
  function addMenu(k, el) {
    const d = M.days.find(x => x.k === k), has = q => d.L.some(x => x.kind === q), P = window.Plan, L = [];
    if (!has("bike")) L.push(["velo", "Vélo, endurance 1 h", () => act(`Vélo ajouté ${dayW(k)}.`, A.add(k, "bike"))]);
    if (!has("run")) L.push(["course", "Footing 40 min", () => act(`Footing ajouté ${dayW(k)}.`, A.add(k, "run"))]);
    if (!has("muscu") && !(k === M.today && M.now.getHours() >= 12)) Object.entries(P.muscu).forEach(([t, m]) => L.push(["muscu", m.l, () => act(`${m.l} ${dayW(k)} matin.`, A.add(k, "muscu", { t }))]));
    if (!L.length) return say_("Vélo, course et muscu sont déjà prévus ce jour-là.");
    shut(); fill(`<div class="tt">Ajouter ${dayW(k)}</div>`, L); veil.hidden = false; veil.className = "veil lt"; at(el, 6); pop("85% 0%");
  }
  function ctx(li) {   // appui long ou « ••• » : la séance se soulève, le menu s'ouvre dessous
    const { k, kind } = li.dataset; if (!kind) return; navigator.vibrate?.(8);
    const R = root.getBoundingClientRect(), b = li.getBoundingClientRect(), top = b.top - R.top, H = b.height, lr = li.closest(".pn").getBoundingClientRect();
    fill("", menuFor(k, kind)); veil.hidden = false; veil.className = "veil lt"; menu.hidden = false; const mh = menu.offsetHeight, y = Math.max(60, Math.min(top, root.offsetHeight - 24 - H - 20 - mh));
    up_ = document.createElement("ul"); up_.className = "lift"; up_.innerHTML = li.outerHTML; up_.style.left = lr.left - R.left + "px"; up_.style.right = R.right - lr.right + "px"; up_.style.top = y + "px"; root.append(up_);
    menu.style.left = "auto"; menu.style.right = R.right - lr.right + "px"; menu.style.top = y + H + 18 + "px"; if (!calm()) up_.animate([{ transform: `translateY(${top - y}px) scale(.97)` }, { transform: "scale(1.03)", offset: .6 }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.3,.9,.3,1)" }); pop("85% 0%");
  }
  function gear() {
    const y = window.Annee ? Annee.yearOf(new Date()) : null;
    fill(`<div class="tt">Apparence</div>${apHtml()}<hr>`, [["cible", "Réglages et objectif", () => open("set")], ["route", "Préparer une sortie", () => tool("sortie")], ["plan", "Plan complet", () => tool("plan")], ...(y ? [["an", `Revoir ton année ${y}`, () => { close(); Annee.open(); }]] : [])]);
    veil.hidden = false; veil.className = "veil no"; const g = e(".gear"); menu.style.left = "auto"; menu.style.right = root.offsetWidth - g.offsetLeft - g.offsetWidth + "px"; menu.style.top = g.offsetTop + "px"; g.style.visibility = "hidden"; pop("92% 6%");
  }
  const tool = (id, sub) => { if (sub) try { localStorage.setItem("planSub", sub); } catch (x) {} close(); Nav.setTab(id); };
  // ---- appui long sur une séance (annulé si le doigt bouge : c'est un défilement)
  let lp = 0, held = false;
  root.addEventListener("pointerdown", q => { const g = q.target.closest(".scr .se .go"); held = false; if (!g || !g.parentElement.dataset.kind || !g.parentElement.querySelector(".mo")) return; const x = q.clientX, y = q.clientY, li = g.closest("li"); clearTimeout(lp); lp = setTimeout(() => { held = true; ctx(li); }, 430);
    const mv = z => { if (Math.hypot(z.clientX - x, z.clientY - y) > 9) end(); }, end = () => { clearTimeout(lp); removeEventListener("pointermove", mv); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); }; addEventListener("pointermove", mv); addEventListener("pointerup", end); addEventListener("pointercancel", end); });
  root.addEventListener("contextmenu", q => { const li = q.target.closest(".scr .se"); if (li && li.dataset.kind && li.querySelector(".mo")) { q.preventDefault(); clearTimeout(lp); if (menu.hidden) ctx(li); } });
  const DO = {
    lube: () => { const u = Chain.lube(); act("Chaîne graissée.", u); },
    annee: () => { close(); Annee.open(); },
    sim: () => { const h = +e(".sl input").value, l = M.long, u = !h ? A.drop(l.k, "bike") : l.bike && l.bike.st === "plan" ? A.change(l.k, "bike", { dur: h * 60 }) : A.add(l.k, "bike", { t: "long", dur: h * 60, place: "out" }); act(h ? `${hm(h * 3600)} ${dayW(l.k)}.` : `Repos vélo ${dayW(l.k)}.`, u); },
  };
  root.addEventListener("click", ev => {
    if (held) { held = false; ev.stopPropagation(); return; }
    if (ev.target === veil) return close(); const t = ev.target.closest("button"); if (!t || !root.contains(t) || up_?.contains(t)) return; const s = t.dataset;
    if (s.t) { Nav.apSet(s.t); return; } if (t.classList.contains("x")) return close(); if (t.classList.contains("gear")) return gear();
    if (s.v) { if (mini_) return fold(false); if (s.v === UI.v && scr.scrollTop > 4) return scr.scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" }); close(); return show(s.v); }
    if (s.p) { UI.pg = +s.p; const y = scr.scrollTop; page(); if (y > 60) scr.scrollTop = 0; return; }
    if (s.per) { UI.per = +s.per; ls.set("accPer", UI.per); return page(); } if (s.dist) { UI.dist = s.dist; try { localStorage.setItem("courseDist", JSON.stringify(s.dist)); } catch (x) {} return page(); }
    if (s.add) return addMenu(s.add, t); if (s.sheet) return open(s.sheet); if (s.tool) return tool(s.tool, s.sub);
    if (s.do) return DO[s.do] && DO[s.do](); if (s.undo) return act("Ajustement annulé.", A.undoAuto(s.undo));
    if (s.pal) { const [k, kind, ok] = s.pal.split(":"); return act(ok === "1" ? "Réussie : la prochaine passe au palier suivant." : "Notée : tu refais ce palier.", A.pal(k, kind, ok === "1")); }
    if (s.ftp) return act(`FTP de travail : ${s.ftp} W.`, A.ftp(+s.ftp)); if (s.bilan) { close(); return window.Bilan.open(+s.bilan); }
    if (s.file) { const [k, kind] = s.file.split(":"); if (window.Plan.file(k, kind)) say_(kind === "run" ? "Fichier .fit prêt : copie-le dans GARMIN/NewFiles sur la montre." : "Fichier .zwo prêt : importe-le dans MyWhoosh."); return; }
    if (s.mod) { const [k, kind] = s.mod.split(":"); shut(); fill("", menuFor(k, kind).slice(2)); at(t, 6); menu.style.zIndex = 12; return pop("85% 100%"); }
    if (s.route) { const d = M.days.find(x => x.k === s.route), o = ls.get("sortieSet") || {}, v = o.speed || 27; ls.set("sortieSet", { ...o, date: d.k, hour: Math.round(usual("bike", [0, 6].includes(d.date.getDay())) || 9) }); ls.set("soGenKm", Math.max(20, Math.round(d.bike.dur / 60 * v / 5) * 5)); ls.set("soMode", "loop"); return tool("sortie"); }
    if (t.classList.contains("mo")) ctx(t.closest("li"));
  });
  addEventListener("keydown", ev => { if (ev.key === "Escape" && !Nav.curTab()) close(); });
  // ---- données : relues au retour sur l'application ; l'écran garde sa place
  let busy = false;
  function refresh() { if (!(S.all.length && window.Recup.data)) return; try { M = model(); } catch (x) { console.error(x); if (!M) scr.innerHTML = `<div class="v"><header class="hd"><h1 class="br">Tes données ne se lisent pas.</h1><p class="ld">Recharge l'application. Si ça continue, ouvre l'analyse complète depuis les réglages.</p></header></div>`; return; } if (Nav.curTab()) return; show(UI.v, true); }
  UI.say = say_; UI.close = close; UI.refresh = refresh;
  async function boot() {
    if (busy) return; busy = true;
    try { const first = !M, ok = await window.loadProfile(); if (!ok || !S.all.length) { if (first) scr.innerHTML = `<div class="v"><header class="hd"><h1 class="br">Pas encore de données.</h1><p class="ld">Garmin est lu toutes les heures. Si tu es hors ligne, reviens avec du réseau.</p></header></div>`; return; }
      if (first) window.Seances?.loadState?.(() => { if (M && UI.key && /^jr:/.test(UI.key)) open(UI.key, true); }); else await window.Recup.reload(); refresh(); if (first) scr.scrollTop = 0; }
    finally { busy = false; }
  }
  document.addEventListener("velo:loaded", boot);
  document.addEventListener("visibilitychange", async () => { if (document.visibilityState !== "visible" || !M) return; if (await window.Recup.reload().catch(() => false) || M.today !== ymd(new Date())) refresh(); });   // nouvelle nuit, ou nouveau jour
  document.addEventListener("nav", ev => { if (!ev.detail.cur && M) { refresh(); requestAnimationFrame(() => { mvLens(); seg(); rs(); }); } });   // retour d'un outil : le Plan a pu changer
  document.addEventListener("apparence", ev => { root.dataset.d = ev.detail; $$("[data-t]").forEach(z => z.setAttribute("aria-pressed", String(z.dataset.t === Nav.ap()))); const n = sheet.querySelector(".sn"); if (n) n.textContent = apNote(); requestAnimationFrame(() => $$(".map").forEach(m => m._draw?.())); });
  if (/^#(recap|annee)/.test(location.hash) === false && location.hash === "#synthese") history.replaceState(null, "", location.pathname);
  G.watch(root, () => { mvLens(); seg(); rs(); if (!narrow()) fold(false); });
  $$(".bar button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.v === UI.v)));
  window.Accueil = { open, close, refresh, show, page: i => { UI.pg = i; show("prog"); }, get m() { return M; } };
}
window.AccueilSay = { ...say, nb, hm, pace };   // tests/app.mjs
if (typeof document !== "undefined" && document.getElementById) start();
if (typeof navigator !== "undefined" && "serviceWorker" in navigator && location.protocol === "https:") addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
})();
