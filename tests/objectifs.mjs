// node tests/objectifs.mjs : plan 2027 (objectifs.js) seul, puis dans le vrai moteur du Plan, semaine après semaine jusqu'au brevet
process.env.TZ = "Europe/Paris";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = f => readFileSync(new URL(f, import.meta.url), "utf8"), pad = n => String(n).padStart(2, "0"), ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const RIDE = new Set(["Ride", "VirtualRide"]), RUN = new Set(["running", "trail_running"]);
const store = new Map([["planFtpMig", "1"], ["planFtp", "230"], ["planSince", '"2026-10-05"'], ["runThrPace", "264"]]), clock = { t: +new Date(2026, 11, 22, 10) };
class FD extends Date { constructor(...a) { a.length ? super(...a) : super(clock.t); } static now() { return clock.t; } }
const S = { all: [] }, win = { Recup: { data: { profile: {} }, days: [] } };
const ctx = vm.createContext({ window: win, Recup: win.Recup, S, RIDE_TYPES: RIDE, Date: FD, console, setTimeout() {}, clearTimeout() {}, innerWidth: 1280, addEventListener() {}, dispatchEvent() {}, HashChangeEvent: class {},
  localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), key: i => [...store.keys()][i] ?? null, get length() { return store.size; } },
  document: { addEventListener() {}, getElementById: () => null, createElement: () => ({ style: {}, remove() {} }), body: { appendChild() {} } }, location: { hash: "", origin: "", pathname: "/" }, history: { replaceState() {} },
  Nav: { curTab: () => "" }, atob, btoa, isIndoor: a => a.t === "VirtualRide", nf: n => String(n), esc: s => String(s) });
for (const f of ["charge", "seances", "reprise", "objectifs", "plan"]) { vm.runInContext(read(`../${f}.js`), ctx); for (const k of ["Charge", "Seances", "Reprise", "Objectifs", "Plan"]) if (win[k]) ctx[k] = win[k]; }
const O = win.Objectifs, _ = O._, P = win.Plan, D = (y, m, d) => new Date(y, m - 1, d), plain = x => JSON.parse(JSON.stringify(x));

// ---- le tableau : progression et repères
const T = plain(_.TRAIL); assert.equal(T.length, 16, "16 semaines, du 4 janvier à la semaine de la course"); assert.equal(_.weeksTo(D(2027, 1, 4), "2027-04-24"), 15);
let last = [14]; for (let i = 15; i >= 4; i--) { const l = T[i].d[0], ref = Math.max(...last.slice(-4)); assert.ok(l <= Math.round(ref * 1.1), `S−${i} : longue de ${l} km pour ${ref} au plus sur 4 semaines`); last.push(l); assert.deepEqual([...T[i].d].sort((a, b) => b - a), T[i].d, "la plus longue d'abord"); }
{ const V = T.map(w => w.d.reduce((a, b) => a + b, 0)); assert.equal(V[3], 100, "100 km la dernière semaine avant l'affûtage"); assert.equal(Math.max(...V), 100); assert.equal(T[3].d[0], 60); assert.ok(T.filter(w => w.big).length === 1, "un seul saut"); let past = [26, 20, 33]; for (let i = 15; i >= 4; i--) { assert.ok(V[i] <= Math.max(...past.slice(-3)) * 1.15, `S−${i} : ${V[i]} km après ${past.slice(-3)}`); past.push(V[i]); } }
T.forEach((w, i) => { if (w.L) assert.ok(!w.key, `S−${i} allégée : pas de séance dure`); if ([12, 8, 4].includes(i)) assert.ok(w.L); if (i < 3) assert.ok(w.taper); });
const sum = w => w.d.reduce((a, b) => a + b, 0); assert.ok(sum(T[2]) < sum(T[3]) && sum(T[1]) < sum(T[2]) && sum(T[0]) < sum(T[1]), "affûtage");

// ---- semaines : bornes
assert.equal(O.week(D(2026, 12, 28), []), null, "2026 : l'ancien plan"); assert.equal(O.week(D(2027, 6, 28), []), null, "après le brevet : rien");
clock.t = +new Date(2027, 0, 4, 9); let w = O.week(D(2027, 1, 4), [], clock.t); assert.equal(w.longKm, 10, "sans course récente : 10 km au plus"); assert.ok(w.capped); assert.ok(w.total <= 25 && w.total >= 20, `${w.total} km`);
const run = (d, h, min, n = "Footing", o = {}) => { const dt = new Date(d); dt.setHours(h, 0, 0, 0); return { id: Math.random(), t: "running", n, dt, d: `${ymd(dt)}T${pad(h)}:00:00`, mt: Math.round(min * 60), et: min * 60, m: min / 5.5 * 1000, km: min / 5.5, el: min * 2, hr: 138, te: 2.5, ...o }; };
const base = [[14, 45], [16, 27], [17, 27], [20, 78], [22, 35], [24, 30], [26, 50], [29, 35], [31, 40]].map(([d, m]) => run(D(2026, 12, d), 12, m));
w = O.week(D(2027, 1, 4), base, clock.t); assert.deepEqual(plain(w.km), [15, 8, 7, 6], "4 janvier avec tes courses de décembre : le tableau tel quel"); assert.equal(w.total, 36); assert.deepEqual(plain(w.durs), [90, 45, 40, 35], "15 km à 6:00, le reste à 5:30"); assert.equal(w.capped, false); assert.equal(w.ph.cyc, "Trail, S−15");
clock.t = +new Date(2027, 2, 29, 9); w = O.week(D(2027, 3, 29), base, clock.t); assert.ok(w.longKm <= 10 && w.total <= 27 && w.capped, `${w.longKm} / ${w.total} km, arrêt de trois mois : on ne reprend pas à 100 km`); assert.equal(plain(_.bounded(T[3].d, D(2027, 3, 29), [], clock.t, null)).d.reduce((a, b) => a + b, 0) <= 27, true);

// ---- dates
assert.equal(_.setDate("brm", "2027-04-01"), false, "brevet avant le trail refusé"); assert.equal(_.setDate("but", "2026-12-31"), false); assert.equal(_.setDate("brm", "2027-13-40"), false);
assert.equal(_.setDate("brm", "2027-06-12"), true); assert.equal(_.events().brm.date, "2027-06-12"); assert.equal(_.raw(D(2027, 6, 7)).w, 0); store.delete("planEvents");
store.set("planEvents", '{"but":"n\'importe quoi","brm":5}'); assert.equal(_.events().but.date, "2027-04-24", "valeur illisible ignorée"); store.delete("planEvents");
assert.match(O.answer([], +D(2026, 12, 22)), /^Bretagne Ultra Trail dans 123 jours\. Sa préparation commence le lundi 4 janvier/); assert.match(O.answer(base, +D(2027, 2, 2)), /pars plutôt sur le 59 km/, "point du 31 janvier manqué");
assert.equal(O.next(+D(2027, 5, 1)).length, 1); assert.match(O.answer([], +D(2027, 7, 1)), /sont passés/);

// ---- dans le vrai Plan : on suit la semaine type et on rejoue tout jusqu'au brevet
const days = [["none", 60, 1], ["mw", 60, 1], ["mw", 60, 0], ["mw", 45, 1], ["mw", 45, 1], ["any", 105, 0], ["any", 300, 0]].map(([bike, dur, m]) => ({ bike, dur, muscu: !!m })), cfg = { v: 2, goal: { ftp: 300, vo2: 65, date: "2026-12-31" }, start: "2026-10-05", days };
S.all = base.slice(); const log = []; let tot = 0;
for (let i = 0; i < 25; i++) { const mon = new Date(2027, 0, 4 + 7 * i); clock.t = +new Date(2027, 0, 4 + 7 * i, 7);
  const o = O.week(mon, S.all, clock.t); if (!o) { log.push(["-", ymd(mon)]); continue; }
  const c = { ...cfg, days: O.days(mon, days, o) }, W = P._eff(mon, c, { form: { ctl: 66, atl: 60, tsb: 6 }, ready: { today: 75, last: 75, avg3: 74 }, prev: { legsSun: false, musSun: null, hardSun: false }, rc: null, noRuns: true, sugRuns: true, night: null });
  const runs = W.items.filter(it => it.run), long = runs.find(it => it.run.trail), keys = W.items.filter(it => it.bike && P.TYPES[it.bike.t].hard), legs = W.items.find(it => it.muscu && it.muscu.s === "legs"), n = `${ymd(mon)} ${o.ph.cyc}`;
  assert.ok(keys.length <= (o.ph.K ?? 1), `${n} : ${keys.length} séance dure à vélo`);
  if (o.long) { assert.ok(long, `${n} : longue placée`); assert.equal(long.day, o.big || o.side ? 6 : 5, `${n} : le samedi (dimanche pour les 60 km et l'Urban Trail)`); assert.ok(!W.items[5].bike, `${n} : pas de vélo le samedi`); assert.ok(!legs || ![4, 5].includes(legs.day), `${n} : jambes ni la veille ni le matin de la longue`);
    assert.ok(!W.items[6].bike || W.items[6].bike.dur <= 120, `${n} : dimanche court`); assert.equal(long.run.trail.km, o.longKm); }
  if (o.big) { assert.ok(!runs.some(it => it.day === 4 || it.day === 5) && !W.items.slice(3).some(it => it.bike) && !W.items.slice(2).some(it => it.muscu), `${n} : trois jours légers avant les 60 km`); assert.ok(W.runPlan.notes.some(x => /Aber Wrac/.test(x))); }
  if (o.rest) assert.ok(!runs.some(it => it.day < 2) && !W.items.slice(0, 2).some(it => it.bike), `${n} : deux jours sans rien après les 60 km`);
  if (o.side) { const s = runs.filter(it => it.day >= 4); assert.ok(s.length === 1 && s[0].day === 6 && s[0].run.trail.side === "Rennes Urban Trail" && s[0].run.trail.km === 24, `${n} : Urban Trail le dimanche, rien la veille`); assert.ok(!W.items.slice(4).some(it => it.bike)); assert.equal(o.total, 32); assert.ok(W.runPlan.notes.some(x => /tirage au sort/.test(x))); }
  if (o.sunKm) { const s = runs.find(it => it.day === 6); assert.ok(s && s.run.km === 14 && s.run.t === "rfoot" && !W.items[6].bike, `${n} : on recourt le dimanche`); }
  if (o.race) assert.ok(W.runPlan.notes[0].includes(o.race.name), `${n} : la course est annoncée`);
  if (o.ev === "brm") assert.ok(o.total <= 12, `${n} : course d'entretien, ${o.total} km`);
  if (o.ev === "rec") assert.equal(runs.length, 0, `${n} : pas de course`);
  if (o.ev === "brm" && o.sat) assert.equal(W.items[5].bike.t === "long" || o.sat < 150 || o.light, true, `${n} : longue à vélo le samedi`);
  assert.ok(runs.reduce((s, it) => s + it.run.dur, 0) <= o.durs.reduce((a, b) => a + b, 0) + 15, `${n} : pas plus que prévu`);
  const kd = runs.find(it => it.run.key); if (kd && long) { assert.ok(long.day - kd.day >= 2, `${n} : séance clé (${kd.day}) loin de la longue`); if (o.long >= 150) assert.ok(kd.day >= 1, `${n} : pas de séance dure deux jours après une grosse longue`); }
  const eve = runs.find(it => it.day === 4); if (eve && long) assert.ok(eve.run.dur <= Math.min(...runs.filter(it => it !== long && !it.run.key).map(it => it.run.dur)), `${n} : veille de la longue, le footing le plus court`);
  assert.ok(runs.length <= 5, `${n} : cinq courses au plus`); if (long && !W.runPlan.unplaced.length) { const km = runs.reduce((s, it) => s + (it.run.key ? 8 : it.run.trail ? it.run.trail.km : it.run.km), 0); assert.ok(Math.abs(km - o.total) <= 2, `${n} : ${km} km placés pour ${o.total}`); } assert.equal(W.runPlan.unplaced.length, 0, `${n} : toutes les courses ont une place`); if (o.ev === "rec") assert.equal(keys.length, 0, `${n} : rien de dur après le trail`);
  const done = runs.map(it => run(it.date || new Date(2027, 0, 4 + 7 * i + it.day), 12, it.run.dur, undefined, it.run.trail ? { m: it.run.trail.km * 1000, km: it.run.trail.km } : {})); S.all.push(...done); tot += done.length;
  log.push([n, o.total + " km |", runs.map(it => "LMMJVSD"[it.day] + ":" + (it.run.key ? it.run.t.slice(1) + it.run.dur + "min" : (it.run.trail ? "LONGUE" : "") + (it.run.km || it.run.trail.km))).join(" "), "| vélo", W.items.filter(it => it.bike).map(it => it.day + ":" + it.bike.t + it.bike.dur).join(" "), "| muscu", W.items.filter(it => it.muscu).map(it => it.day + it.muscu.s).join(" "), W.runPlan.unplaced.length ? "SANS PLACE " + W.runPlan.unplaced : "", o.capped ? "borné" : ""]);
}
if (process.argv.includes("-v")) console.log(log.map(l => l.join(" ")).join("\n"));
// un footing de 55 min ne tient pas lieu de sortie longue ; une vraie longue faite, si
{ const mon = D(2027, 3, 8), eff = (acts, at) => { S.all = acts; clock.t = at; const o = O.week(mon, acts, at); return [o, P._eff(mon, { ...cfg, days: O.days(mon, days, o) }, { form: { ctl: 66, atl: 60, tsb: 6 }, ready: { today: 75, last: 75, avg3: 74 }, prev: {}, rc: null, noRuns: true, sugRuns: true, night: null })]; }, keep = S.all, B4 = keep.filter(a => a.dt < mon);
  let [o, W] = eff([...B4, run(D(2027, 3, 8), 12, 45), run(D(2027, 3, 9), 12, 70), run(D(2027, 3, 11), 12, 55)], +new Date(2027, 2, 13, 8)); assert.equal(W.items[5].run && W.items[5].run.t, "rlong", "samedi matin après trois footings : la longue est toujours là"); assert.equal(W.items[5].run.dur, o.long);
  [o, W] = eff([...B4, run(D(2027, 3, 12), 12, 165)], +new Date(2027, 2, 13, 8)); assert.ok(!W.items.some(it => it.run && it.run.trail), "longue faite vendredi : pas une deuxième"); S.all = keep; }
// les 60 km se méritent : sans longue de 31 km ni semaine à 70, la semaine redevient normale
{ const mon = D(2027, 3, 29), B4 = S.all.filter(a => a.dt < mon); clock.t = +mon; assert.equal(O.week(mon, B4, clock.t).big, true);
  const w1 = O.week(mon, B4.filter(a => a.km < 30), clock.t); assert.equal(w1.big, false); assert.equal(w1.bigNo, true); assert.ok(w1.longKm <= 32, `${w1.longKm} km`); assert.ok(w1.capped);
  const w2 = O.week(mon, B4.filter(a => a.km >= 20), clock.t); assert.equal(w2.big, false, "une grande longue mais pas de volume : non"); }
// Urban Trail du 11 avril : dans la semaine S−2, en footing ; sans sortie de 22 km récente, la semaine normale revient ; trail déplacé : pas d'Urban Trail
{ const mon = D(2027, 4, 5); clock.t = +mon; const A = S.all.filter(a => a.dt < mon), w = O.week(mon, A, clock.t); assert.equal(w.side.km, 24); assert.equal(w.longEl, 150); assert.equal(w.sideNo, false);
  const w0 = O.week(mon, A.filter(a => a.km < 20), clock.t); assert.ok(!w0.side && w0.sideNo && w0.longKm <= 21); assert.match(O.longWork({ steps: [{ d: 8400, label: "Sortie longue" }] }, 140, { km: 24, el: 150, side: "Rennes Urban Trail" }).title, /^Rennes Urban Trail 24 km · en footing$/); assert.equal(O._.TRAIL[2].d[0], 16); }
clock.t = +D(2027, 3, 29); assert.ok(log.some(l => /S−3$/.test(l[0]) && l[1].startsWith("100 km") && !l.includes("borné")), "plan suivi : 100 km avant l'affûtage, sans réduction"); const g = _.gates(S.all, clock.t); assert.ok(g.slice(0, 2).every(x => x.past && x.ok), "plan suivi : les deux premiers points sont passés " + JSON.stringify(g.map(x => x.v)));
assert.ok(tot >= 60);
assert.match(O.longWork({ steps: [{ d: 28800, label: "Sortie longue" }] }, 480, { km: 60, el: 1200, big: 1 }).title, /^Répétition générale 60 km · 1\s?200 m D\+$/);
const lw = O.longWork({ steps: [{ d: 600, label: "Échauffement", pace: 330 }, { d: 13380, label: "Sortie longue", pace: 330 }, { d: 300, label: "Retour au calme", pace: 330 }] }, 238, { km: 33, el: 750 }); assert.match(lw.title, /^Longue trail 33 km · 750 m D\+$/); assert.ok(lw.steps.every(s => s.pace === null)); assert.ok(Math.abs(lw.steps.reduce((a, s) => a + s.km, 0) - 33) < .1);
for (let k = 4; k <= 16; k++) assert.equal(O.footKm(Math.round(k * 5.5 / 5) * 5), k, `footing de ${k} km : même nombre après arrondi de la durée`);
clock.t = +D(2027, 1, 12); const html = O.card(S.all.filter(a => a.dt < clock.t), clock.t); assert.match(html, /Brevet de 600 km/); assert.match(html, /date provisoire/); assert.doesNotMatch(html, /undefined|NaN|null/); assert.match(O.card([], clock.t, true), /name="brm" value="2027-06-26"/);
console.log(`ok objectifs : 100 km et 60 en une sortie avant l'affûtage, progression ≤ 10 %, bornes, dates, 25 semaines rejouées dans le Plan (${tot} courses), points de décision, carte`);
