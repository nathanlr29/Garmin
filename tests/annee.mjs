// Test des fonctions pures du récap de l'année (annee.js) : node tests/annee.mjs
process.env.TZ = "Europe/Paris";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const read = f => readFileSync(new URL(f, import.meta.url), "utf8"), json = f => JSON.parse(read(f));
const RIDE = new Set(["Ride", "VirtualRide", "GravelRide", "MountainBikeRide", "EBikeRide", "EMountainBikeRide", "Velomobile", "Handcycle"]);
const NOW = new Date(2026, 11, 21, 23), local = s => new Date(s);
const acts = json("../data/activities.json").map(a => ({ ...a, km: a.m / 1000, dt: local(a.d) })).filter(a => a.dt <= NOW), rec = json("../data/recovery.json"), tracks = json("../data/tracks.json");
const win = { Recup: { data: rec }, BW_COAST: read("../splash.js").match(/const COAST = "([^"]+)"/)[1] };
const ctx = { window: win, S: { all: acts, traces: {} }, RIDE_TYPES: RIDE, localStorage: { getItem: () => null, setItem() {} }, document: { addEventListener() {}, getElementById: () => null }, addEventListener() {}, nf: String, Intl, console };
vm.createContext(ctx); for (const f of ["../charge.js", "../recap.js", "../annee.js"]) vm.runInContext(read(f), ctx);
const X = win.Annee._, near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m} : ${a} ≠ ${b}`);

// déclenchement : du 15 décembre au 31 janvier, une fois par année
assert.equal(X.yearOf(new Date(2026, 11, 22)), 2026); assert.equal(X.yearOf(new Date(2027, 0, 5)), 2026); assert.equal(X.yearOf(new Date(2027, 5, 1)), 2026); assert.equal(X.yearOf(new Date(2026, 11, 14)), 2025);
assert.equal(X.shouldAuto(new Date(2026, 11, 22), null, 500), true); assert.equal(X.shouldAuto(new Date(2027, 0, 31), null, 500), true);
assert.equal(X.shouldAuto(new Date(2026, 11, 22), "2026", 500), false, "déjà vu"); assert.equal(X.shouldAuto(new Date(2027, 11, 15), "2026", 500), true, "l'année suivante");
assert.equal(X.shouldAuto(new Date(2027, 1, 1), null, 500), false); assert.equal(X.shouldAuto(new Date(2026, 11, 22), null, 5), false, "trop peu de séances");

// tracés
assert.equal(JSON.stringify(X.unpack([481000, -16000, 10, -20])), "[[48.1,-1.6],[48.101,-1.602]]");
const L = Array.from({ length: 101 }, (_, i) => [48 + i * .001, -2]), T = X.trimEnds(L); assert.ok(X.kmB(L[0], T[0]) >= 1.5 && X.kmB(L[100], T[T.length - 1]) >= 1.5, "1,5 km retiré à chaque bout");
assert.equal(X.trimEnds(L.slice(0, 5)).length, 0, "tracé trop court : rien");
assert.equal(X.placeOf("Loulé Course à pied"), "Loulé"); assert.equal(X.placeOf("La Courneuve Course à pied"), "La Courneuve"); assert.equal(X.placeOf("Musculation"), null);

// 2026 sur les vraies données
const R = X.gather(acts, rec, 2026, NOW, tracks), A = acts.filter(a => a.dt >= new Date(2026, 0, 1));
assert.equal(R.days, 355); assert.equal(R.n, A.length); assert.equal(R.active, new Set(A.map(a => a.d.slice(0, 10))).size);
assert.equal(R.cal365.length, 355); assert.equal(R.cal365.filter(d => d.s).length, R.active);
near(R.months.reduce((s, m) => s + m.h, 0) * 3600, R.sec, 1, "les mois somment l'année"); assert.ok(!R.months[11].full && R.low.m !== 11, "décembre en cours n'est pas une marée basse");
near(R.kmBike, A.filter(a => RIDE.has(a.t)).reduce((s, a) => s + a.km, 0), 1e-6, "km vélo");
near(R.prev.cur, acts.filter(a => a.dt >= new Date(2026, 2, 27) && (RIDE.has(a.t) || /run|walk|hik/.test(a.t))).reduce((s, a) => s + a.km, 0), 1e-6, "comparaison sur la même période");
assert.equal(Math.round(R.big.a.km), 343); assert.equal(R.big.from, "Rennes"); assert.equal(R.big.to, "Quimper"); assert.ok(R.big.line);
assert.ok(R.prs.length >= 3 && R.pw.length === 3); assert.equal(R.profil.id, "phare");
for (const [r, m] of [[R, "2026"], [X.gather(acts, rec, 2025, NOW, tracks), "2025, historique partiel"], [X.gather(acts, null, 2026, NOW, {}), "sans récup ni tracés"]]) {
  const S = X.scenes(r); assert.equal(S[0].id, "couverture"); assert.ok(S[S.length - 1].final);
  for (const s of S) { assert.ok(s.say.length > 20, `${m}, ${s.id}`); assert.ok(!/NaN|undefined|null|Infinity|\b(CTL|ATL|TSB|TSS)\b/.test(s.say), `${m}, ${s.id} : ${s.say}`); }
  const v = S.reduce((t, s) => t + s.vid, 0); assert.ok(v <= 60, `vidéo d'une minute au plus (${v})`);
}
assert.ok(!X.scenes(X.gather(acts, null, 2026, NOW, {})).some(s => ["carte", "grande", "nuits"].includes(s.id)), "un écran sans donnée saute");
console.log(X.scenes(R).map(s => `${s.id.padEnd(10)} ${s.say}`).join("\n")); console.log("annee : OK");
