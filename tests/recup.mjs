// Tests du score de récupération (recup.js) : charge des 4 jours, récupération Garmin restante à 18 h et plafonds, tendance de la VFC.
// node tests/recup.mjs
process.env.TZ = "Europe/Paris";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const here = f => new URL(f, import.meta.url);
const parseLocal = s => { const [d, t = "00:00:00"] = s.split("T"); const [y, m, dd] = d.split("-").map(Number); const [h, mi, se] = t.split(":").map(Number); return new Date(y, m - 1, dd, h || 0, mi || 0, se || 0); };
const RIDE = new Set(["Ride", "VirtualRide", "GravelRide", "MountainBikeRide"]);
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const nf = (v, d = 0) => v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });

async function load(acts, rec) {
  const win = { Recup: { data: rec } };
  const ctx = { window: win, S: { all: acts }, RIDE_TYPES: RIDE, parseLocal, nf, console, MONTHS: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
    localStorage: { getItem: k => k === "planFtp" ? "230" : null },
    document: { addEventListener() {}, getElementById() { return {}; } }, addEventListener() {}, innerWidth: 1, setInterval() {}, setTimeout() {},
    Nav: { apply() {}, curTab() { return "plan"; } }, fetch: async () => ({ ok: true, json: async () => structuredClone(rec) }) };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(here("../charge.js"), "utf8"), ctx); ctx.Charge = win.Charge;
  vm.runInContext(readFileSync(here("../recup.js"), "utf8"), ctx);
  await win.Recup.ensure("x");
  return win;
}
const ride = (d, mt, w) => ({ id: d, d: d + "T18:00:00", t: "VirtualRide", m: 30000, mt, np: w, w, dt: parseLocal(d + "T18:00:00"), km: 30 });

// ------------------------------------------------------------------ 1) Charge des 4 jours (Charge.fatiguePart)
{
  // 28 jours réguliers (1 h à 70 % de 230 W), puis un gros week-end le 17 et le 18, repos le 19
  const acts = [];
  for (let k = 1; k <= 40; k++) { const t = new Date(2026, 8, 10 + k), d = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; if (d < "2026-10-17") acts.push(ride(d, 3600, 161)); }
  acts.push(ride("2026-10-17", 3 * 3600, 184), ride("2026-10-18", 5 * 3600, 184));
  const { Charge } = await load(acts, { days: {} });
  const reg = Charge.fatiguePart(new Date(2026, 9, 16));
  assert.ok(Math.abs(reg.ratio - 1) < .01, "charge régulière : ratio 1");
  const tue = Charge.fatiguePart(new Date(2026, 9, 20)), old = Charge.loadPart(new Date(2026, 9, 20));
  assert.deepEqual([...tue.days].map(Math.round), [0, 320, 192, 49], "J-1 à J-4");
  assert.ok(tue.score < old.score, `le mardi, le gros week-end compte plus qu'avec loadPart (${tue.score} < ${old.score})`);
  assert.equal(Charge.fatiguePart(new Date(2026, 8, 12)), null, "sans historique : rien");
}

// ------------------------------------------------------------------ 2) Récupération Garmin restante et plafonds
{
  const day = (d, recov, wake = "07:00", extra = {}) => ({ d, f: 1, bed: d + "T00:00", wake: `${d}T${wake}`, sl: 8 * 3600, deep: 7200, light: 14400, rem: 7200, awake: 0, recov, ...extra });
  const days = {};
  for (let k = 1; k <= 20; k++) { const d = `2026-09-${String(k).padStart(2, "0")}`; days[d] = day(d, 0, "07:00", { hrv: 90, rhr: 45 }); }
  days["2026-09-21"] = day("2026-09-21", 11 * 60 + 600, "07:00", { hrv: 90, rhr: 45 });   // 21 h au réveil → 10 h à 18 h
  days["2026-09-22"] = day("2026-09-22", 30 * 60, "06:00", { hrv: 90, rhr: 45 });          // 30 h au réveil → 18 h à 18 h
  days["2026-09-23"] = day("2026-09-23", 120, "07:00", { hrv: 90, rhr: 45 });              // récupéré avant 18 h
  days["2026-09-24"] = day("2026-09-24", null, "07:00", { hrv: 90, rhr: 45 });
  const { Recup } = await load([], { days });
  const D = k => Recup.days.find(x => x.d === k), { recovLeft, REC } = Recup._;
  assert.equal(REC.at, 18);
  assert.equal(recovLeft(D("2026-09-21")), 10);
  assert.equal(recovLeft(D("2026-09-22")), 18);
  assert.equal(recovLeft(D("2026-09-23")), 0);
  assert.equal(recovLeft(D("2026-09-24")), null, "sans mesure Garmin : rien");
  const s21 = Recup.recoScore(D("2026-09-21")), s22 = Recup.recoScore(D("2026-09-22")), s23 = Recup.recoScore(D("2026-09-23")), s24 = Recup.recoScore(D("2026-09-24"));
  assert.ok(s23.score >= 80 && s23.score === s23.raw, "récupéré : pas de plafond");
  assert.equal(s21.score, 64, "≥ 6 h restantes : 64 au plus"); assert.ok(s21.raw > 64);
  assert.match(s21.text, /encore ~10 h de récupération à 18 h : score ramené de \d+ à 64/);
  assert.equal(s22.score, 44, "≥ 18 h restantes : 44 au plus, sous le seuil de 45 du Plan");
  assert.match(s22.text, /pas de séance dure aujourd'hui/);
  assert.ok(!s24.parts.some(p => p.key === "recov") && s24.score === s24.raw, "sans mesure : ni composante ni plafond");
}

// ------------------------------------------------------------------ 3) Tendance de la VFC
{
  const mk = (n, f) => { const days = {}; for (let k = 0; k < n; k++) { const t = new Date(2026, 8, 1 + k), d = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; days[d] = { d, f: 1, ...f(k) }; } return { days }; };
  const { Recup: A } = await load([], mk(40, k => ({ hrv7: 95, hrvLo: 85, hrvUp: 120 })));
  let t = A._.hrvTrend(A.days);
  assert.equal(t.zone, "in"); assert.equal(t.trend, "stable");
  assert.match(A._.hrvTrendAnswer(t), /95 ms<\/b>, stable sur 4 semaines \(95 → 95\), dans ta zone normale \(85–120 ms\)/);
  const { Recup: B } = await load([], mk(40, k => ({ hrv7: k < 37 ? 100 : 80, hrvLo: 85, hrvUp: 120 })));
  t = B._.hrvTrend(B.days);
  assert.equal(t.zone, "below"); assert.equal(t.below, 3); assert.equal(t.trend, "down");
  assert.match(B._.hrvTrendAnswer(t), /en baisse de 20 ms sur 4 semaines \(100 → 80\), sous ta zone normale \(85–120 ms\) depuis 3 jours/);
  const { Recup: C } = await load([], mk(10, k => ({ hrv7: 130, hrvLo: 85, hrvUp: 120 })));
  t = C._.hrvTrend(C.days);
  assert.equal(t.trend, null, "moins de 4 semaines : pas de tendance"); assert.equal(t.zone, "above");
  assert.ok(!/semaines/.test(C._.hrvTrendAnswer(t)));
  const { Recup: E } = await load([], { days: {} });
  assert.equal(E._.hrvTrend(E.days), null);
}

// ------------------------------------------------------------------ 4) Respiration de la nuit
{
  const mk = (vals, f = () => ({})) => { const days = {}; vals.forEach((v, k) => { const t = new Date(2026, 8, 1 + k), d = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; days[d] = { d, f: 1, sl: 8 * 3600, ...(v == null ? {} : { rx: v }), rhr: 45, ...f(k) }; }); return { days }; };
  const base = Array.from({ length: 30 }, (_, k) => 11 + (k % 3) * .2);   // 11,0 · 11,2 · 11,4 : normale 11,2
  const run = async (tail, f) => { const { Recup } = await load([], mk([...base, ...tail], f)); return { R: Recup, t: Recup._.respTrend(Recup.days) }; };
  let { R, t } = await run([11.4]);
  assert.equal(t.level, "ok"); near(t.base.m, 11.2); assert.equal(t.fine, true);
  assert.match(R._.respAnswer(t, true), /11,4 \/min<\/b> cette nuit, dans ta normale \(11,2 \/min/);
  ({ R, t } = await run([12.5]));
  assert.equal(t.level, "watch", "une nuit à +1,3 seule : à surveiller"); assert.match(R._.respAnswer(t, true), /1,3 au-dessus de ta normale \(11,2\) : à surveiller/);
  ({ R, t } = await run([12.5, 12.6]));
  assert.equal(t.level, "alert"); assert.equal(t.streak, 2); assert.match(R._.respAnswer(t, true), /depuis 2 nuits \(<b>12,6 \/min<\/b>/);
  ({ R, t } = await run([12.5], k => k === 30 ? { rhr: 50 } : {}));
  assert.equal(t.level, "alert", "une nuit + cœur au repos +5 bpm"); assert.match(R._.respAnswer(t, true), /avec le cœur au repos 5 bpm plus haut/);
  ({ R, t } = await run([12.5], k => k === 30 ? { hrv: 70, hrvLo: 85 } : {}));
  assert.equal(t.level, "alert"); assert.match(R._.respAnswer(t, true), /la VFC sous sa zone normale/);
  ({ R, t } = await run([11.6], k => k === 30 ? { rhr: 52 } : {}));
  assert.equal(t.level, "ok", "cœur haut mais respiration normale : pas d'alerte respiration");
  ({ R, t } = await run([10]));
  assert.equal(t.level, "low");
  ({ R, t } = await run([12.5, null]));
  assert.equal(t.v, 12.5, "dernière nuit sans mesure : on garde la précédente"); assert.match(R._.respAnswer(t, false), /la nuit du 30 sept\. au 1 oct\./);
  // valeur Garmin arrondie (resp) quand rx manque
  const { Recup: G } = await load([], { days: Object.fromEntries(Object.entries(mk(base).days).map(([k, v]) => [k, { ...v, rx: undefined, resp: 11 }])) });
  t = G._.respTrend(G.days); assert.equal(t.fine, false); assert.match(G._.respAnswer(t, true), /<b>11 \/min<\/b>/);
  const { Recup: F } = await load([], mk(base.slice(0, 10)));
  t = F._.respTrend(F.days); assert.equal(t.level, "nobase"); assert.match(F._.respAnswer(t, true), /Il faut 14 nuits/);
  const { Recup: E } = await load([], { days: {} });
  assert.equal(E._.respTrend(E.days), null); assert.match(E._.respAnswer(null), /Pas encore/);
}

// ------------------------------------------------------------------ 6) Régularité du sommeil et moniteur santé
{
  const ymd = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  const mk = (n, f = () => ({})) => { const days = {}; for (let k = 0; k < n; k++) { const t = new Date(2026, 8, 1 + k), e = new Date(2026, 8, k), d = ymd(t);
    days[d] = { d, f: 1, sl: 7.75 * 3600, bed: ymd(e) + "T22:00", wake: d + "T05:45", rhr: 45, hrv: 100, hrvLo: 85, hrvUp: 120, rx: 11.2, spo2: 98, sstress: 12, ...f(k, ymd(e), d) }; } return { days }; };
  // mêmes heures chaque soir : 100
  let { Recup: R } = await load([], mk(40));
  let t = R._.sriAt(R.days, R.days.length - 1);
  assert.equal(t.score, 100); assert.match(R._.sriAnswer(t, []), /<b>100\/100<\/b> sur 7 jours, régulier/);
  // une nuit décalée de 4 h (coucher 2 h, lever 9 h 45) : 2 paires sur 7 à 8 h d'écart chacune
  ({ Recup: R } = await load([], mk(40, (k, e, d) => k === 37 ? { bed: d + "T02:00", wake: d + "T09:45" } : {})));
  t = R._.sriAt(R.days, R.days.length - 1);
  assert.equal(t.score, Math.round(200 * (1 - (2 * 480 / 7) / 1440) - 100)); assert.equal(t.worst.d, "2026-10-08");
  assert.match(R._.sriAnswer(t, Array(40).fill(100)), /assez régulier.*19 points en dessous de ta médiane de l'année \(100\)\. Le plus gros écart : la nuit du 7 au 8 oct\., de 02:00 à 09:45 \(d'habitude 22:00 → 05:45\)/);
  // trou de plus d'un jour : pas de paire ; moins de 4 paires = pas de score
  ({ Recup: R } = await load([], mk(40, k => k % 2 ? { bed: undefined, wake: undefined } : {})));
  assert.equal(R._.sriAt(R.days, R.days.length - 1), null); assert.match(R._.sriAnswer(null), /Il faut 4 paires/);
  // heures cibles : médiane des 30 derniers jours, arrondie à 5 min ; nuits de la semaine dans la marge
  ({ Recup: R } = await load([], mk(40, (k, e, d) => k === 37 ? { bed: d + "T02:00", wake: d + "T09:45" } : k === 38 ? { bed: e + "T22:12", wake: d + "T05:52" } : {})));
  let tg = R._.sleepTarget(R.days);
  assert.equal(tg.bed, 240); assert.equal(tg.wake, 705); assert.equal(tg.n, 30); assert.equal(tg.week, 7); assert.equal(tg.ok, 6);
  assert.match(R._.targetLine(tg), /couche-toi vers <b>22:00<\/b> et lève-toi vers <b>05:45<\/b>, à 30 min près.*7 h 45 au lit\)\. 6 des 7 dernières nuits y étaient/);
  ({ Recup: R } = await load([], mk(6))); assert.equal(R._.sleepTarget(R.days), null, "moins de 7 nuits : pas de cible");
  // moniteur santé : tout normal
  ({ Recup: R } = await load([], mk(40)));
  let h = R._.healthAt(R.days, R.days.length - 1);
  assert.equal(h.bad.length, 0); assert.match(R._.healthAnswer(h, true), /<b>5 mesures sur 5<\/b> dans ta normale cette nuit/);
  // un signal (cœur +4), puis deux (cœur +4 et oxygène −3), cœur plus bas = hors normale mais dans le bon sens
  ({ Recup: R } = await load([], mk(40, k => k === 39 ? { rhr: 49 } : {})));
  h = R._.healthAt(R.days, 39); assert.deepEqual([...h.bad.map(x => x.k)], ["rhr"]); assert.match(R._.healthAnswer(h, true), /<b>1 signal<\/b> hors de ta normale cette nuit : cœur au repos plus haut/);
  ({ Recup: R } = await load([], mk(40, k => k === 39 ? { rhr: 49, spo2: 95 } : {})));
  h = R._.healthAt(R.days, 39); assert.deepEqual([...h.bad.map(x => x.k)], ["rhr", "spo2"]); assert.match(R._.healthAnswer(h, false), /<b>2 signaux<\/b> hors de ta normale cette nuit-là : cœur au repos plus haut et oxygène plus bas\. .*allège/);
  ({ Recup: R } = await load([], mk(40, k => k === 39 ? { rhr: 40, hrv: 125, sstress: 30, rx: 12.5 } : {})));
  h = R._.healthAt(R.days, 39);
  assert.equal(h.rows.find(x => x.k === "rhr").st, "off"); assert.equal(h.rows.find(x => x.k === "hrv").st, "off");
  assert.deepEqual([...h.bad.map(x => x.k)], ["resp", "sstress"], "stress du sommeil > normale + 8, respiration +1,3");
  // historique trop court : pas de normale, pas de signal
  ({ Recup: R } = await load([], mk(5, () => ({ hrvLo: undefined, hrvUp: undefined }))));
  h = R._.healthAt(R.days, 4); assert.equal(h.bad.length, 0); assert.ok(h.rows.every(x => x.st === "nobase")); assert.match(R._.healthAnswer(h, true), /pas encore assez d'historique/);
}

// ------------------------------------------------------------------ 5) Contrôle sur les vraies données : la séance seuil ratée du 20/10/2026
{
  const acts = JSON.parse(readFileSync(here("../data/activities.json"), "utf8")).map(a => ({ ...a, dt: parseLocal(a.d), km: a.m / 1000 }));
  const rec = JSON.parse(readFileSync(here("../data/recovery.json"), "utf8"));
  if (rec.days["2026-10-20"] && rec.days["2026-10-20"].recov === 1234) {
    const { Recup } = await load(acts.filter(a => a.d < "2026-10-20T12"), rec);
    const r = Recup.recoScore(Recup.days.find(x => x.d === "2026-10-20"));
    assert.equal(r.score, 64, "20/10 : 74 avant, 64 maintenant (~9 h de récupération Garmin à 18 h)");
  }
}
// ------------------------------------------------------------------ 6) Poids : pesées Garmin -> bwWeight, variation, phrase
{
  const { Recup: R } = await load([], { days: {} }), W = R._;
  const mem = {}, st = { get: k => mem[k] ?? null, set: (k, v) => { mem[k] = v; } };
  const prof = { weight: [["2026-09-20", 73.4], ["2026-10-01", 72.9], ["2026-10-20", 72.6], ["2026-11-05", 72.1], ["2026-11-06", 999]] };
  assert.deepEqual(W.weightSeries(prof).pop(), ["2026-11-05", 72.1], "valeur hors plage écartée");
  assert.equal(W.syncWeight(prof, st), true); assert.equal(mem.bwWeight, 72.1); assert.equal(mem.bwKgAt, "2026-11-05");
  mem.bwWeight = 71; assert.equal(W.syncWeight(prof, st), false, "même pesée : la correction à la main tient"); assert.equal(mem.bwWeight, 71);
  prof.weight.push(["2026-11-07", 71.8]); assert.equal(W.syncWeight(prof, st), true); assert.equal(mem.bwWeight, 71.8, "nouvelle pesée : elle remplace");
  const m2 = {}, s2 = { get: k => m2[k] ?? null, set: (k, v) => { m2[k] = v; } };
  assert.equal(W.syncWeight({ weightProfile: 74 }, s2), true); assert.equal(m2.bwWeight, 74, "sans pesée : poids du profil Garmin si rien n'est réglé");
  m2.bwWeight = 70; assert.equal(W.syncWeight({ weightProfile: 74 }, s2), false, "… mais ne remplace pas un poids réglé");
  const t = W.weightTrend(W.weightSeries({ weight: prof.weight.slice(0, 4) }), new Date(2026, 10, 6));
  assert.equal(t.kg, 72.1); assert.equal(t.past[0], "2026-10-01"); assert.equal(t.dv, -0.8); assert.equal(t.age, 1);
  const a = W.weightAnswer(t, 230, 72.1);
  assert.match(a, /72,1 kg<\/b> hier, −0,8 kg sur 30 jours \(72,9 kg\)/); assert.match(a, /3,19 W\/kg<\/b> \(3,16 au poids d'il y a 30 jours\)/);
  assert.match(W.weightAnswer(t, 230, 70), /corrigé ton poids à la main \(70,0 kg\)/);
  assert.match(W.weightAnswer({ ...t, age: 20 }, 230, 72.1), /il y a 20 jours : pèse-toi/);
  assert.match(W.weightAnswer(null, 230, null), /Pas de pesée dans Garmin/);
  assert.equal(W.weightTrend([]), null);
}
// ------------------------------------------------------------------ 7) Creux de VFC expliqués (design v2)
{
  const win = await load([], { days: {}, profile: {} }), R = win.Recup._;
  const day = (d, hrv, sl) => ({ d, dt: parseLocal(d), hrv, hrvLo: 88, hrvUp: 118, sl });
  const days = Array.from({ length: 12 }, (_, k) => day(`2026-11-${String(k + 1).padStart(2, "0")}`, 100, 8 * 3600));
  days[8] = day("2026-11-09", 73, 8 * 3600); days[10] = day("2026-11-11", 80, 6 * 3600); days[11] = day("2026-11-12", 85, 8 * 3600);
  const acts = [{ ...ride("2026-11-08", 6 * 3600, 170), t: "Ride", m: 158000 }];
  assert.equal(R.lowCause(days, 0, acts), null, "nuit dans la zone : pas de cause");
  const c1 = R.lowCause(days, 8, acts); assert.equal(c1.k, "load"); assert.match(c1.short, /lendemain des 158 km/);
  assert.equal(R.lowCause(days, 10, acts).k, "sleep", "2 h sous la médiane");
  assert.equal(R.lowCause(days, 11, acts).k, "none");
  const L = [8, 10, 11].map(i => ({ d: days[i], c: R.lowCause(days, i, acts) }));
  assert.match(R.lowNightsLine(L), /3 nuits sous ta zone sur la période, dont 1 le lendemain d'une grosse journée ; la dernière, le 12 nov\. : pas de cause visible/);
  assert.match(R.lowNightsLine([]), /Aucune nuit/);
}
// ------------------------------------------------------------------ 8) Après une grosse journée (10/11/2026)
{
  // 16 semaines : nuits normales (VFC 100, 7 h 30, endormi 22 h 30, lever 6 h), grosse sortie chaque dimanche (3 à 6 h),
  // nuit suivante : VFC qui baisse avec la charge, endormi 1 h plus tard une semaine sur deux (nuit courte), 2e nuit : 102, 3e : 106.
  const pad = n => String(n).padStart(2, "0"), key = t => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  const days = {}, acts = [];
  for (let k = 0; k < 16 * 7; k++) { const t = new Date(2026, 6, 1 + k), d = key(t), p = new Date(t); p.setDate(p.getDate() - 1);
    days[d] = { d, f: 1, bed: `${key(p)}T22:30`, wake: `${d}T06:00`, sl: 7.5 * 3600, awake: 300, deep: 5400, hrv: 100, hrvLo: 85, hrvUp: 120 }; }
  let w = 0;
  for (let k = 0; k < 16 * 7; k++) { const t = new Date(2026, 6, 1 + k); if (t.getDay() !== 0 || k < 35) continue;
    const d = key(t), h = 3 + (w % 4), n = [1, 2, 3].map(i => { const x = new Date(t); x.setDate(x.getDate() + i); return key(x); });
    acts.push({ ...ride(d, h * 3600, 184), t: "Ride", m: h * 30000, km: h * 30 });
    if (!days[n[2]]) break;
    const short = w % 2 === 1;
    Object.assign(days[n[0]], { hrv: 100 - 5 * h - (short ? 8 : 0), bed: `${d}T${short ? "23:30" : "22:40"}`, sl: (short ? 6.5 : 7.4) * 3600, awake: 1500, deep: 3600 });
    days[n[1]].hrv = 102; days[n[2]].hrv = 106; w++; }
  const win = await load(acts, { days, profile: {} }), R = win.Recup._, D = win.Recup.days;
  const r = R.reactions(D, acts);
  assert.ok(r.n >= R.BIG.min, `assez de grosses journées (${r.n})`);
  assert.ok(r.avg[0] <= -15 && r.avg[0] >= -35, `VFC de la nuit suivante en baisse (${r.avg[0]})`);
  assert.equal(r.back, 2, "de retour dès la 2e nuit");
  assert.ok(r.fit.b < 0, "plus la charge est grosse, plus la VFC baisse");
  assert.ok(r.short && r.short.dev < r.short.okDev, "une nuit courte aggrave la baisse");
  assert.ok(r.sleep.awake >= 12 && r.sleep.awake <= 20, `éveil en plus (${r.sleep.awake} min ; la moyenne de référence contient les grosses nuits d'avant)`);
  assert.ok(r.sleep.deep <= -20, `moins de profond (${r.sleep.deep})`);
  assert.ok(r.sleep.bed >= 10, "endormi plus tard");
  const a = R.bigAnswer(r).replace(/<[^>]+>/g, "");
  assert.match(a, /revient à ta normale dès la 2e nuit/); assert.match(a, /par tranche de 100 de charge/); assert.match(a, /Une nuit courte aggrave tout/);
  assert.match(R.bigSleepLine(r), /min de plus éveillé/);
  assert.match(R.lastBigLine(r), /^Dernière en date, dimanche/);
  assert.match(R.bigAnswer({ rows: [], n: 3 }), /3 sur 8/, "pas assez de données");
  assert.equal(R.bigPredict(null, 300), null);
  assert.ok(R.bigPredict(r, 400) < R.bigPredict(r, 200), "prévision : plus de charge, plus de baisse");
  // heure d'endormissement : lever 6 h − (sommeil médian des 30 nuits + éveil en plus), arrondie à 5 min
  const last = D[D.length - 1].d, nx = (() => { const t = parseLocal(last); t.setDate(t.getDate() + 1); return key(t); })();
  const bt = R.bedTarget(D, r, nx), want = Math.round((360 - 450 - r.sleep.awake) / 5) * 5 + 1440;
  assert.equal(bt.at, want); assert.equal(bt.wakeTxt, "6 h 00");
  const h = R.aheadHtml(r, { k: last, load: 300, label: "Sortie longue", dur: 240 }, bt).replace(/<[^>]+>/g, "");
  assert.match(h, /Ta prochaine grosse journée : .*Sortie longue de 4 h 00 \(≈ 300 de charge\)/i); assert.ok(h.includes(`endormi vers ${bt.txt}`));
  assert.match(R.aheadHtml(r, null, null), /Aucune grosse journée/);
  assert.equal(R.muscuMornings(D, acts), null, "sans muscu : rien");
}
// ------------------------------------------------------------------ 9) D'où vient ta fatigue ? (28/11/2026)
{
  // 200 jours : VFC 100 (zone 90-115), cœur 45, 7 h 30 ; vélo 1 h à 70 % chaque mardi et jeudi, course 40 min le samedi,
  // course + vélo le dimanche (la nuit suivante coûte 12 %), la veille d'un lundi bas ; puis les 10 dernières nuits sous la zone.
  const pad = n => String(n).padStart(2, "0"), key = t => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
  const days = {}, acts = [], N = 200, t0 = new Date(2026, 3, 1);
  const run = (d, mt) => ({ id: d + "r", d: d + "T12:00:00", t: "running", m: mt / 300 * 1000, mt, el: 0, hr: 140, dt: parseLocal(d + "T12:00:00"), km: mt / 300 });
  for (let k = 0; k < N; k++) { const t = new Date(t0); t.setDate(t.getDate() + k); const d = key(t), p = new Date(t); p.setDate(p.getDate() - 1); const wd = t.getDay();
    const late = k >= N - 10, we = wd === 0 || wd === 6;
    days[d] = { d, f: 1, bed: `${key(p)}T22:15`, wake: `${d}T${we ? "07:45" : "05:45"}`, sl: 7.5 * 3600, rhr: 45, stress: 25, hrv: wd === 1 ? 88 : 100, hrv7: late ? 82 : 98, hrvLo: 90, hrvUp: 115 };
    if (wd === 2 || wd === 4) acts.push(ride(d, 3600, 161));
    if (wd === 6) acts.push(run(d, 2400));
    if (wd === 5) acts.push(ride(d, 7200, 161));   // vélo seul à la charge d'une journée course + vélo
    if (wd === 0) acts.push(run(d, 2400), ride(d, 3600, 161)); }
  const prof = { run: { lt: { pace: 252, hr: 178 } } };
  const win = await load(acts, { days, profile: prof }), R = win.Recup._, D = win.Recup.days, now = new Date(2026, 3, N, 20);
  const F = R.fatigueNow(D, acts, now);

  assert.equal(F.k, "elsewhere", "VFC sous la zone, charge régulière et légère : ailleurs");
  assert.ok(!F.loaded && F.hrvLow && !F.rhrUp);
  assert.equal(F.sl.now, 450, "sommeil en minutes"); assert.equal(Math.round(F.rhr.now - F.rhr.ref), 0);
  assert.equal(F.spell.cur.below, 10); assert.equal(F.spell.rank, 1);
  const a = R.fatigueAnswer(F).replace(/<[^>]+>/g, "");
  assert.match(a, /^Ta fatigue ne vient pas de ta charge d'entraînement : ta fraîcheur est à/);
  assert.match(a, /sous ta zone normale \(82 ms, zone 90–115 ms\)\. Elle y est depuis 10 jours/);
  assert.match(a, /ta plus longue période sous la zone de l'année/);
  assert.match(a, /rien qui ressemble à un virus/);
  // charge haute : 4 h la veille et l'avant-veille → fatigue d'entraînement
  const heavy = acts.concat([ride(key(new Date(2026, 3, N - 1)), 4 * 3600, 184), ride(key(new Date(2026, 3, N - 2)), 4 * 3600, 184)]);
  const F2 = R.fatigueNow(D, heavy, now);
  assert.ok(F2.loaded); assert.equal(F2.k, "training");
  assert.match(R.fatigueAnswer(F2).replace(/<[^>]+>/g, ""), /^Fatigue d'entraînement : ta fraîcheur est à −/);
  // corps dans la zone
  const ok = Object.fromEntries(Object.entries(days).map(([k, v]) => [k, { ...v, hrv7: 98 }]));
  const w2 = await load(acts, { days: ok, profile: prof }), F3 = w2.Recup._.fatigueNow(w2.Recup.days, acts, now), F4 = w2.Recup._.fatigueNow(w2.Recup.days, heavy, now);
  assert.equal(F3.k, "fresh"); assert.equal(F3.spell.cur, null);
  assert.equal(F4.k, "absorb"); assert.match(R.fatigueAnswer(F4), /ton corps suit/);
  assert.match(R.fatigueAnswer(null), /Pas encore assez/);
  // ce que coûte chaque sport : course seule (samedi) = vélo seul ; course + vélo (dimanche) → lundi à −12 %
  const C = R.sportCost(D, acts);
  assert.ok(C.ok && C.g.run.n >= 8 && C.g.bike.n >= 8 && C.g.both.n >= 8);
  assert.ok(Math.abs(C.g.both.dev - (-12)) < 1.5, `course + vélo : ${C.g.both.dev}`);
  assert.ok(Math.abs(C.gap) < 3, "course et vélo seuls : même coût");
  const sl = R.sportLine(C).replace(/<[^>]+>/g, "");
  assert.match(sl, /^Course et vélo te coûtent autant/);
  assert.match(R.sportLine({ ok: false }), /Pas encore assez/);
  // semaine type : le lundi le plus bas, la veille plus chargée ; lever 5 h 45 / 7 h 45
  const W = R.weekProfile(D, acts, now);
  assert.equal(W.low[0].w, 1, "lundi le plus bas");
  assert.equal(W.wk, 345); assert.equal(W.we, 465); assert.equal(W.shift, 120);
  const wl = R.weekLine(W).replace(/<[^>]+>/g, "");
  assert.match(wl, /la plus basse le lundi \(−11 % de ta normale\), la plus haute/);
  assert.match(wl, /5 h 45 en semaine et 7 h 45 le week-end : 2 h 00 de décalage/);
  const tips = R.fatigueTips(F, C, W).replace(/<[^>]+>/g, "");
  assert.match(tips, /Séance dure seulement un matin où ta VFC de la nuit est dans ta zone \(90 ms et plus\)/);
  assert.match(tips, /pas de course et vélo le même jour/);
  assert.match(tips, /Garde un lever à moins d'une heure/);
  assert.match(tips, /stress Garmin de la journée est à 25 contre 25 d'habitude : il ne l'explique pas/);
  assert.equal(R.fatigueTips(F3, null, null), "", "rien à dire sans fatigue ni données");
  // la carte ne s'ouvre seule qu'après 3 jours sous la zone (ou cœur + respiration en hausse)
  assert.equal(R.fatigueAlert(F), true); assert.equal(R.fatigueAlert(F3), false); assert.equal(R.fatigueAlert(null), false);
  assert.match(R.fatigueShort(F, true).replace(/<[^>]+>/g, ""), /^VFC moyenne des 7 nuits sous ta zone depuis 10 jours \(82 ms, zone 90–115\) : touche pour voir/);
  assert.match(R.fatigueShort(F3, false), /^Rien à creuser : VFC moyenne des 7 nuits dans ta zone \(98 ms, zone 90–115\), fraîcheur [+−]?\d+\. L'analyse s'ouvre seule si ta VFC reste basse 3 jours\./);
  const two = Object.fromEntries(Object.entries(days).map(([k, v], i, A) => [k, { ...v, hrv7: i >= A.length - 2 ? 82 : 98 }]));
  const w3 = await load(acts, { days: two, profile: prof }), F5 = w3.Recup._.fatigueNow(w3.Recup.days, acts, now);
  assert.equal(R.fatigueAlert(F5), false, "2 jours sous la zone : pas encore");
  assert.match(R.fatigueShort(F5, false), /^VFC moyenne des 7 nuits sous ta zone depuis 2 jours .* L'analyse s'ouvre seule si ça dure 3 jours\./);
}
console.log("recup : ok");
