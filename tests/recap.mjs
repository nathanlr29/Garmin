// Test des fonctions pures du récap du mois (recap.js) : node tests/recap.mjs
process.env.TZ = "Europe/Paris";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const here = f => new URL(f, import.meta.url), read = f => readFileSync(here(f), "utf8");
const RIDE = new Set(["Ride", "VirtualRide", "GravelRide", "MountainBikeRide", "EBikeRide", "EMountainBikeRide", "Velomobile", "Handcycle"]);
const rec = JSON.parse(read("../data/recovery.json")), traces = JSON.parse(read("../data/traces.json"));
const NOW = new Date(2026, 11, 2, 7, 30);
const parseLocal = s => { const [d, t = "00:00:00"] = s.split("T"); const [y, m, dd] = d.split("-").map(Number); const [h, mi, se] = t.split(":").map(Number); return new Date(y, m - 1, dd, h || 0, mi || 0, se || 0); };
const acts = JSON.parse(read("../data/activities.json")).filter(a => parseLocal(a.d) <= NOW).map(a => ({ ...a, km: a.m / 1000, dt: parseLocal(a.d) }));
const win = { Recup: { data: rec } };
const COAST = read("../splash.js").match(/const COAST = "([^"]+)"/)[1];
win.BW_COAST = COAST;
const ctx = { window: win, S: { all: acts, traces }, RIDE_TYPES: RIDE, localStorage: { getItem: () => null, setItem() {} }, document: { addEventListener() {}, getElementById: () => null },
  addEventListener() {}, innerWidth: 1280, MONTHS: [], nf: n => String(n), Intl, console };
vm.createContext(ctx);
for (const f of ["../charge.js", "../reprise.js", "../synthese.js", "../recap.js"]) vm.runInContext(read(f), ctx);
const same = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
const X = win.Recap._, near = (x, y, e, m) => assert.ok(Math.abs(x - y) <= e, `${m} : ${x} ≠ ${y} (± ${e})`);

// ---- mois écoulé, déclenchement
assert.deepEqual({ ...X.monthOf(NOW) }, { y: 2026, m: 10 }, "le 2 décembre : novembre");
assert.deepEqual({ ...X.monthOf(new Date(2027, 0, 1)) }, { y: 2026, m: 11 }, "le 1er janvier : décembre de l'année d'avant");
assert.equal(X.mKey(2026, 10), "2026-11");
assert.equal(X.deM("octobre"), "d'octobre"); assert.equal(X.deM("août"), "d'août"); assert.equal(X.deM("novembre"), "de novembre");
assert.equal(X.shouldAuto(NOW, null, 54), true, "2 décembre, jamais vu, 54 séances : s'ouvre");
assert.equal(X.shouldAuto(new Date(2026, 11, 1, 6), null, 3), true, "le 1er, 3 séances : s'ouvre");
assert.equal(X.shouldAuto(NOW, "2026-11", 54), false, "déjà vu ce mois-ci");
assert.equal(X.shouldAuto(NOW, "2026-10", 54), true, "vu le mois d'avant : s'ouvre");
assert.equal(X.shouldAuto(new Date(2026, 11, 7, 23), null, 54), true, "jusqu'au 7 inclus");
assert.equal(X.shouldAuto(new Date(2026, 11, 8, 6), null, 54), false, "pas après le 7");
assert.equal(X.shouldAuto(NOW, null, 2), false, "moins de 3 séances (comme Strava)");
const r = X.range(2026, 9); assert.equal(Math.round((r.t1 - r.t0) / 864e5), 31, "octobre : 31 jours malgré le changement d'heure");

// ---- petites fonctions
assert.equal(X.hmTxt(3600 * 41 + 12 * 60), "41\u00a0h\u00a012", "espaces insécables"); assert.equal(X.hmTxt(45 * 60), "45\u00a0min"); assert.equal(X.paceTxt(299.6), "5:00");
assert.equal(X.clockTxt(X.bedMin("2026-11-14T22:59") + 1080), "22:59");
const bedAvg = (X.bedMin("2026-11-01T23:30") + X.bedMin("2026-11-02T00:30")) / 2; assert.equal(X.clockTxt((bedAvg + 1080) % 1440), "0:00", "coucher moyen de 23 h 30 et 0 h 30 = minuit, pas midi");
assert.equal(X.rankOf(10, [12, 9, 11]), 3); assert.equal(X.rankOf(13, [12, 9, 11]), 1);
assert.equal(X.valueBefore([["2026-10-30", 1], ["2026-11-01", 2], ["2026-11-20", 3]], new Date(2026, 10, 1)), 1, "valeur connue au début du mois : la veille");
const st = X.longestStreak(new Set(["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-06", "2026-11-07"]), new Date(2026, 10, 1), 30);
assert.deepEqual({ ...st }, { n: 3, from: 2, to: 4 });
const mb = X.monthsBefore(2026, 10, new Date(2026, 5, 15)); assert.equal(mb.length, 4, "juin 2026 incomplet : juillet → octobre seulement"); assert.equal(mb[0].m, 9);
assert.ok(Math.abs(X.BREST_RENNES - 208) < 3, `Brest → Rennes à vol d'oiseau ≈ 208 km (${X.BREST_RENNES})`);

// ---- le fil reste dans les terres (la carte du logo est simplifiée)
const coast = X.parsePath(COAST);
assert.ok(coast.length > 200, "contour lu");
for (const [n, la, lo] of X.ROUTE) { const [x, y] = X.snapIn(coast, ...X.toIcon(la, lo)); assert.ok(X.inPoly(coast, x, y), `${n} dans les terres`); }
const [fx, fy] = X.toIcon(48.684, -2.317); assert.equal(X.inPoly(coast, fx, fy), false, "le cap Fréhel tombe en mer sur la carte du logo…");
assert.ok(X.inPoly(coast, ...X.snapIn(coast, fx, fy)), "… et il est ramené à terre");
same(X.ROUTE.filter(r => r[3]).map(r => r[3]), ["intro", "velo", "course", "regul", "effort", "forme", "records", "sommeil", "maison"], "un arrêt par lot de statistiques");

// ---- novembre 2026 sur les vraies données
const R = X.gather(acts, rec, 2026, 10, traces), A = acts.filter(a => a.dt >= new Date(2026, 10, 1) && a.dt < new Date(2026, 11, 1));
assert.equal(R.cur.n, A.length, "toutes les séances du mois"); assert.equal(R.cur.n, 54);
assert.equal(R.cur.bike.n + R.cur.run.n + R.cur.strength.n + R.cur.other.n, R.cur.n);
near(R.cur.sec, A.reduce((s, a) => s + X.durOf(a), 0), 1e-6, "temps total");
assert.equal(R.cur.bike.n, 27); assert.equal(R.cur.run.n, 12); assert.equal(R.cur.strength.n, 14);
assert.equal(R.dim, 30); assert.equal(R.nHist, 12, "12 mois de référence");
assert.ok(R.regul.active <= 30 && R.regul.active >= R.regul.streak.n);
assert.equal(R.regul.cal.length, 30); near(R.regul.cal.reduce((s, c) => s + c.sec, 0), R.cur.sec, 1e-6, "le calendrier somme le mois");
assert.equal(R.regul.offset, 6, "1er novembre 2026 : un dimanche (7e colonne, lundi = 0)");
// niveau : identique à ce que le Plan affichait le 1er novembre et le 1er décembre
const Ch = win.Charge; near(R.forme.to, Ch.fitness(new Date(2026, 11, 1)).ctl, 1e-9, "niveau au 1er décembre = Charge.fitness"); near(R.forme.from, Ch.fitness(new Date(2026, 10, 1)).ctl, 1e-9, "niveau au 1er novembre");
// charge du mois = somme des charges des jours
const L = Ch.dayLoads(acts); let lm = 0; for (let d = 1; d <= 30; d++) lm += L[`2026-11-${String(d).padStart(2, "0")}`] || 0; near(R.effort.load, lm, 1e-6, "charge du mois");
assert.ok(R.effort.easy > 0 && R.effort.easy <= 1);
// sommeil : 30 nuits, moyenne exacte
const N = Object.values(rec.days).filter(d => d.d >= "2026-11-01" && d.d < "2026-12-01" && d.sl > 0);
assert.equal(R.sleep.n, N.length); near(R.sleep.sl, N.reduce((s, d) => s + d.sl, 0) / N.length, 1e-6, "sommeil moyen"); assert.equal(R.sleep.nights.length, N.length);
assert.ok(R.sleep.bed > 20 * 60 || R.sleep.bed < 2 * 60, `coucher moyen plausible (${X.clockTxt(R.sleep.bed)})`);
// records de puissance : le meilleur du mois, comparé aux 12 mois d'avant
for (const p of R.records.pw) { const m = Math.max(...A.filter(a => a.pc && a.pc[p.k]).map(a => a.pc[p.k])); assert.equal(p.w, m, `meilleur ${p.l} du mois`); }
// carte de chaleur : seulement des sorties dehors du mois
assert.ok(R.heat.length > 0 && R.heat.every(t => Array.isArray(t) && t.length > 1));
assert.ok(R.facts.length >= 3 && R.facts.length <= 4, "3 ou 4 anecdotes");
assert.match(R.verdict, /^Novembre : /);

// ---- les cartes : une par lot, chacune commence par une phrase-réponse ; jamais de sigle
const SL = X.slides(R);
same(SL.map(s => s.id), ["intro", "velo", "course", "regul", "effort", "forme", "records", "sommeil", "maison", "final"]);
for (const s of SL) { assert.ok(s.ans && s.ans.length > 20 && /[.!]$/.test(s.ans.trim()), `${s.id} : phrase-réponse`); assert.ok(!/\b(CTL|ATL|TSB|TSS)\b/.test(s.ans + s.html), `${s.id} : pas de sigle`); assert.ok(!/NaN|undefined|null/.test(s.ans + s.html), `${s.id} : pas de valeur manquante`); }
for (const s of SL) assert.ok(s.read >= 10000 && s.read <= 13500, `${s.id} : 10 à 13,5 s à l'arrêt (${s.read})`);
assert.ok(SL.some(s => s.read > 10000), "plus de texte, plus de temps");
// un mois sans course : l'arrêt de Josselin saute, le fil passe
const noRun = acts.filter(a => !win.Charge.RUN_TYPES.has(a.t)), R2 = X.gather(noRun, rec, 2026, 10, traces);
assert.equal(R2.run, undefined); assert.ok(!X.slides(R2).some(s => s.id === "course"), "pas de course : pas d'arrêt course");
// un mois sans sommeil enregistré
const R3 = X.gather(acts, { profile: rec.profile, days: {} }, 2026, 10, {}); const S3 = X.slides(R3);
assert.ok(!S3.some(s => s.id === "sommeil")); assert.ok(S3.every(s => !/NaN|undefined/.test(s.ans + s.html)));

console.log(SL.map(s => `${s.id.padEnd(8)} ${s.ans}`).join("\n"));
console.log("recap : OK");
