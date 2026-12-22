// Test du moteur du Plan (plan.js) : node tests/plan.mjs   (régénérer la référence : node tests/plan.mjs --regen)
// Garde-fou n°1 : sans aucun jour de course, la semaine générée (Plan._gen) et la semaine ajustée (Plan._eff) doivent rester
// IDENTIQUES à tests/plan.ref.json (empreintes), et la génération ne doit pas devenir plus lente.
process.env.TZ = "Europe/Paris";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import assert from "node:assert/strict";

const here = f => new URL(f, import.meta.url), read = f => readFileSync(here(f), "utf8");
const RIDE = new Set(["Ride", "VirtualRide", "GravelRide", "MountainBikeRide", "EBikeRide", "EMountainBikeRide", "Velomobile", "Handcycle"]);
const REGEN = process.argv.includes("--regen");
const DAY = 864e5, pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const sha = o => createHash("sha256").update(JSON.stringify(o)).digest("hex").slice(0, 16);
const same = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);

// ---- Plan.js chargé dans un contexte vm avec de faux objets (date figée, localStorage en mémoire)
function load({ hash = "", acts = [], course = null, extra = {}, fresh = false } = {}) {
  // appareil déjà migré (FTP 230), sauf fresh = appareil neuf
  const store = new Map(fresh ? [] : [["planFtpMig", "1"]]), clock = { t: new Date(2026, 9, 12, 12, 0, 0).getTime() }, calls = { replace: [], toasts: [] };
  class FD extends Date { constructor(...a) { a.length ? super(...a) : super(clock.t); } static now() { return clock.t; } }
  const win = { Recup: { data: { profile: { ftp: 250 } }, days: [] } };
  const ctx = { window: win, Recup: win.Recup, S: { all: acts }, RIDE_TYPES: RIDE, Date: FD, setTimeout() {}, clearTimeout() {}, innerWidth: 1280, addEventListener() {}, dispatchEvent() {}, HashChangeEvent: class {},
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: k => { store.delete(k); } },
    document: { addEventListener() {}, getElementById: () => null, createElement: () => ({ style: {}, remove() {} }), body: { appendChild() {} } },
    location: { hash, origin: "https://exemple.test", pathname: "/" }, history: { replaceState: (a, b, u) => calls.replace.push(u) },
    Nav: { curTab: () => "velo" }, atob, btoa, isIndoor: a => a.t === "VirtualRide" || a.tr === 1, nf: n => String(n), esc: s => String(s), ...extra };
  vm.createContext(ctx); vm.runInContext(read("../charge.js"), ctx); ctx.Charge = win.Charge;   // dans le navigateur window est l'objet global
  vm.runInContext(read("../seances.js"), ctx); ctx.Seances = win.Seances;                       // séances clés course (chargé avant plan.js)
  if (course) { win.Course = course; ctx.Course = course; }
  vm.runInContext(read("../plan.js"), ctx);
  return { Plan: win.Plan, ctx, store, clock, calls, win };
}

// ---- jeu de cas
const MON0 = new Date(2026, 10, 2);                             // lundi 2 novembre 2026 : 8 semaines consécutives
const monday = i => { const d = new Date(MON0); d.setDate(d.getDate() + 7 * i); return d; };
const dayCfg = (bike, dur, muscu) => ({ bike, dur, muscu });
const CFGS = {
  defaut: null,   // config par défaut du moteur (aucune activité, rien en localStorage) : remplie après le premier chargement
  cinq: { v: 2, goal: { ftp: 300, vo2: 65.5, date: "2026-12-31" }, start: "2026-10-05", days: [dayCfg("none", 60, true), dayCfg("mw", 60, true), dayCfg("mw", 75, false), dayCfg("mw", 90, true), dayCfg("none", 60, false), dayCfg("out", 180, true), dayCfg("out", 210, true)] },
  six: { v: 2, goal: { ftp: 280, vo2: 64, date: "2026-11-16" }, start: "2026-10-05", days: [dayCfg("mw", 60, false), dayCfg("mw", 75, true), dayCfg("out", 90, false), dayCfg("mw", 60, true), dayCfg("any", 90, false), dayCfg("any", 120, false), dayCfg("mw", 60, false)] },
  trois: { v: 2, goal: { ftp: 310, vo2: 66, date: "2027-01-31" }, start: "2026-10-19", days: [dayCfg("none", 60, true), dayCfg("any", 60, true), dayCfg("none", 60, true), dayCfg("any", 90, true), dayCfg("none", 60, true), dayCfg("any", 150, true), dayCfg("none", 60, true)] },
  // semaine type du 20/10/2026 : trois soirs MyWhoosh, groupe le samedi, sortie longue le dimanche
  groupe: { v: 2, goal: { ftp: 300, vo2: 65.5, date: "2026-12-31" }, start: "2026-10-05", days: [dayCfg("none", 60, true), dayCfg("mw", 75, true), dayCfg("mw", 75, false), dayCfg("mw", 75, true), dayCfg("none", 60, true), dayCfg("grp", 150, false), dayCfg("out", 240, false)] },
};
const SIT = {
  frais: { form: { ctl: 70, atl: 55, tsb: 15, lastHard: 3, km7: 120, h7: 6, n7: 4, c7: 0 }, ready: { today: 82, last: 80, avg3: 78 } },
  fatigue: { form: { ctl: 70, atl: 100, tsb: -30, lastHard: 1, km7: 220, h7: 10, n7: 6, c7: 0 }, ready: { today: 60, last: 60, avg3: 40 } },
  rdy44: { form: { ctl: 70, atl: 70, tsb: 0, lastHard: 2, km7: 150, h7: 7, n7: 5, c7: 0 }, ready: { today: 40, last: 40, avg3: 50 } },
  rdy34: { form: { ctl: 70, atl: 75, tsb: -5, lastHard: 2, km7: 150, h7: 7, n7: 5, c7: 0 }, ready: { today: 30, last: 30, avg3: 35 } },
};
const PREV = [{ legsSun: false, musSun: null, hardSun: false }, { legsSun: true, musSun: "legs", hardSun: true }, { legsSun: false, musSun: null, hardSun: true, grpSat: true }];
// séances « faites » factices : une clé le lundi, de la muscu, de l'endurance, une sortie longue, un trajet
let aid = 1;
const mk = (mon, di, h, o) => { const dt = new Date(mon); dt.setDate(dt.getDate() + di); dt.setHours(h, 0, 0, 0); return { id: aid++, n: "Séance", t: "Ride", dt, d: `${ymd(dt)}T${pad(h)}:00:00`, mt: 3600, km: 30, np: 0, w: 0, te: 2, hr: 140, ...o }; };
function fakeActs() {
  const out = [];
  for (let i = -1; i < 9; i++) { const m = monday(i);
    out.push(mk(m, 0, 18, { np: 230, w: 220, te: 4 }), mk(m, 1, 7, { t: "strength_training", mt: 3000, km: 0 }), mk(m, 2, 18, { t: "VirtualRide", np: 150, w: 148 }),
      mk(m, 3, 7, { t: "strength_training", mt: 3000, km: 0 }), mk(m, 4, 8, { mt: 900, km: 5 }), mk(m, 5, 9, { mt: 10800, km: 80, np: 170, w: 165, te: 3 })); }
  return out;
}
// instants figés : aperçu (3 j avant), mercredi matin, jeudi soir, dimanche tard, une semaine passée
const NOWS = [[-3, 12], [2, 9], [3, 19], [6, 23], [10, 12]];

function runAll(Plan, clock, store, cfgs, acts) {
  const out = {};
  for (let w = 0; w < 8; w++) for (const [cn, cfg] of Object.entries(cfgs)) for (const [sn, s] of Object.entries(SIT)) {
    const mon = monday(w), key = `${w}|${cn}|${sn}`;
    // génération directe (deux contextes de « semaine d'avant »), sans jours passés puis avec des jours passés figés
    PREV.forEach((prev, pi) => { const g = Plan._gen(mon, cfg, { ...s, prev }); out[`gen|${key}|p${pi}`] = sha(g);
      if (pi === 0) { const f = Plan._gen(mon, cfg, { ...s, prev }, { upto: 3, items: g.items }); out[`genfix|${key}`] = sha(f); } });
    // semaine ajustée : aux instants figés, sans puis avec des séances faites
    for (const withActs of [false, true]) for (const [off, h] of NOWS) {
      store.clear(); const A = withActs ? acts : [];
      clock.t = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + off, h, 0, 0).getTime();
      Plan._setActs(A);
      out[`eff|${key}|${withActs ? "faites" : "rien"}|${off}`] = sha(Plan._eff(mon, cfg, { ...s, prev: PREV[0] }));
    }
  }
  return out;
}

// ---- 1. garde-fou n°1
const H = load({ acts: [] });
const planA = H.Plan;
H.ctx.S.all = [];
CFGS.defaut = JSON.parse(JSON.stringify(planA._cfg()));
// le contexte vm partage S : on remplace simplement le contenu de S.all selon le cas
planA._setActs = A => { H.ctx.S.all = A; };
const acts = fakeActs();
const t0 = performance.now();
const cases = runAll(planA, H.clock, H.store, CFGS, acts);
const tAll = performance.now() - t0;
// types de séance vélo : contenu inchangé
const BIKE = ["vo2", "vo2r", "vo2s", "thr", "ss", "tempo", "end", "long", "grp", "longplus", "rec", "test", "testc"];
const PH = [{ wk: 1, deload: false }, { wk: 3, deload: false }, { wk: 4, deload: true }];
BIKE.forEach(t => [45, 75, 120, 210].forEach(d => PH.forEach((ph, i) => { cases[`build|${t}|${d}|${i}`] = sha(planA._build(t, d, ph)); })));
// temps de génération : pire cas des appels directs à _gen (meilleur de 5 essais pour chaque cas)
let worst = 0, worstKey = "";
for (const [cn, cfg] of Object.entries(CFGS)) for (const [sn, s] of Object.entries(SIT)) for (let w = 0; w < 8; w++) {
  let best = Infinity; for (let r = 0; r < 5; r++) { const a = performance.now(); planA._gen(monday(w), cfg, { ...s, prev: PREV[0] }); best = Math.min(best, performance.now() - a); }
  if (best > worst) { worst = best; worstKey = `${w}|${cn}|${sn}`; }
}

const refFile = here("./plan.ref.json");
if (REGEN) {
  writeFileSync(refFile, JSON.stringify({ v: 1, note: "empreintes de Plan._gen / Plan._eff / Plan._build sans jour de course (node tests/plan.mjs --regen, seulement en connaissance de cause)", genMaxMs: +worst.toFixed(3), genMaxKey: worstKey, cases }, null, 1) + "\n");
  console.log(`référence écrite : ${Object.keys(cases).length} cas, _gen pire cas ${worst.toFixed(2)} ms (${worstKey})`);
  process.exit(0);
}
const ref = JSON.parse(readFileSync(refFile, "utf8"));
const bad = Object.keys(ref.cases).filter(k => ref.cases[k] !== cases[k]);
assert.equal(bad.length, 0, `${bad.length} cas différents de la référence, par exemple : ${bad.slice(0, 5).join(", ")}`);
assert.equal(Object.keys(cases).length, Object.keys(ref.cases).length, "même nombre de cas");
assert.ok(worst <= 3 * ref.genMaxMs + 0.5, `_gen trop lent : ${worst.toFixed(2)} ms contre ${ref.genMaxMs} ms en référence (3 × + 0,5 ms de marge de mesure)`);
assert.ok(worst <= 50, "_gen : jamais plus de 50 ms par semaine");

// ---- 2. anciens planCfg et anciens liens #plan= (sans champ course) : chargement sans erreur, même plan
const old = CFGS.cinq, ctxOld = { ...SIT.frais, prev: PREV[0] };
{
  const h = load(); h.store.set("planCfg", JSON.stringify(old));
  same(h.Plan._cfg(), old, "ancien planCfg relu tel quel (aucun champ course ajouté)");
  assert.equal(sha(h.Plan._gen(monday(2), h.Plan._cfg(), ctxOld)), ref.cases[`gen|2|cinq|frais|p0`], "même semaine que la référence avec un ancien planCfg");
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const l = load({ hash: "#plan=" + b64({ c: old, kg: 72, age: "30-39", ftp: 260 }) });
  same(JSON.parse(l.store.get("planCfg")), old, "ancien lien #plan= : même planCfg");
  assert.equal(l.store.get("bwWeight"), "72"); assert.equal(l.store.get("bwAge"), JSON.stringify("30-39")); assert.equal(l.store.get("planFtp"), "260");
  assert.deepEqual(l.calls.replace, ["#plan"], "le lien est effacé de l'adresse");
  assert.equal(sha(l.Plan._gen(monday(2), l.Plan._cfg(), ctxOld)), ref.cases[`gen|2|cinq|frais|p0`], "même plan après import d'un ancien lien");
}

console.log(`ok plan (garde-fou n°1) : ${Object.keys(ref.cases).length} cas identiques à la référence, _gen pire cas ${worst.toFixed(2)} ms (référence ${ref.genMaxMs} ms), ${(tAll / 1000).toFixed(1)} s de calcul`);

// ======================================================================= 2 bis. tri des séances et semaine type (20/10/2026)
{
  const P = planA, TY = P.TYPES, kept = Object.keys(TY).filter(k => !TY[k].sport && !TY[k].old);
  same(kept, ["vo2r", "thr", "ss", "tempo", "end", "long", "grp", "rec", "test", "testr"], "menu vélo : 10 séances (test rampe à la main), les anciennes masquées");
  // aucune séance retirée n'est générée, quelle que soit la semaine, la config ou la forme
  for (let w = 0; w < 8; w++) for (const cfg of Object.values(CFGS)) for (const s of Object.values(SIT)) for (const prev of PREV) {
    const g = P._gen(monday(w), cfg, { ...s, prev });
    g.items.forEach(it => { if (it.bike) assert.ok(!TY[it.bike.t].old, `séance retirée générée : ${it.bike.t}`); });
  }
  // semaine type : groupe le samedi = la séance dure ; l'autre clé travaille la FTP ; mardi en endurance après un gros week-end
  const wk = (w, prev, sit = SIT.frais) => P._gen(monday(w), CFGS.groupe, { ...sit, prev }).items.map(it => it.bike ? it.bike.t : "-").join(" ");
  const ph0 = P._phase(monday(0), CFGS.groupe);
  assert.ok(!ph0.deload, "semaine de charge");
  const lourd = wk(0, PREV[2]), g0 = P._gen(monday(0), CFGS.groupe, { ...SIT.frais, prev: PREV[2] });
  assert.match(lourd, /^- end (ss|thr) (tempo|rec) - grp long$/, "après groupe + longue : mardi endurance, clé FTP mercredi : " + lourd);
  assert.ok(g0.items[3].bike.t === "tempo" || g0.items[3].muscu === "legs", "jeudi : endurance + tempo, sauf jambes le matin");
  const sansMuscu = { ...CFGS.groupe, days: CFGS.groupe.days.map(d => ({ ...d, muscu: false })) };
  assert.equal(P._gen(monday(0), sansMuscu, { ...SIT.frais, prev: PREV[2] }).items.map(it => it.bike ? it.bike.t : "-").join(" ").split(" ")[3], "tempo", "sans muscu : tempo le lendemain de la clé");
  const leger = wk(0, PREV[0]);
  assert.ok(!/ (vo2r)/.test(leger), "avec un groupe, pas de VO2max en plus : " + leger);
  const typesW = [0, 1].map(w => wk(w, PREV[2]).split(" ")[2]);
  assert.notEqual(typesW[0], typesW[1], "sweet spot et seuil long alternent d'une semaine à l'autre : " + typesW);
  // semaine allégée : pas de groupe, une séance clé au plus
  const dl = [0, 1, 2, 3, 4, 5, 6, 7].find(w => P._phase(monday(w), CFGS.groupe).deload);
  const g = P._gen(monday(dl), CFGS.groupe, { ...SIT.frais, prev: PREV[0] });
  assert.ok(!g.items.some(it => it.bike && it.bike.t === "grp"), "pas de sortie de groupe en semaine allégée");
  // test de 20 min : 20 min libres (pas d'ERG) ; pas de test rampe ; sortie longue sans tempo, au cardio
  const t = P._build("test", 75, { wk: 4, deload: true });
  assert.ok(t.steps.some(st => st.free && st.d === 1200), "test : 20 min libres"); assert.match(t.title, /20 min/);
  const L = P._build("long", 240, { wk: 2, deload: false });
  assert.ok(L.steps.every(st => st.free || st.hi <= .75), "sortie longue : rien au-dessus de la zone 2"); assert.match(L.goal, /bpm/);
  // programme FTP par paliers (demande du 21/10/2026) : palier = celui qui suit le dernier « réussi » d'avant la date (palLog, v: 2), ou choisi (ph.k)
  { const q = load(), D = d => new Date(2026, 9, d), sig = w => w.title.replace(/ ·.*/, "") + " " + w.steps.filter(st => /^(Sweet spot|Bloc seuil) \d/.test(st.label)).map(st => `${st.d / 60}@${st.lo}`).join(" ");
    const B = (t, d, x = {}) => q.Plan._build(t, 75, { wk: 1, deload: false, date: D(d), ...x }), v2 = a => JSON.stringify(a.map(x => ({ ...x, v: 2 })));
    assert.equal(sig(B("ss", 21)), "Sweet spot #1 10@0.88 10@0.88 10@0.88", "sweet spot #1 : 3 × 10 à 88 % (Devedeset de Zwift)"); assert.equal(B("ss", 21).k, 0);
    assert.ok(B("ss", 21).steps.filter(st => st.label === "Récupération").every(st => st.d === 300), "5 min de récup");
    assert.equal(sig(B("thr", 21)), "Seuil #1 5@1 5@1 5@1 5@1", "seuil #1 : 4 × 5 à 100 % (FTP Builder de Zwift)");
    const vo = B("vo2r", 21); assert.match(vo.title, /^VO2max #1 · 2 × 10 × 30\/15/); assert.equal(vo.steps.filter(st => /^Série/.test(st.label)).length, 20);
    assert.ok(vo.steps.filter(st => /^Série/.test(st.label)).every(st => st.lo === 1.15 && st.d === 30), "VO2max #1 : 2 × 10 × 30 s à 115 %");
    q.store.set("palLog", v2([{ d: "2026-10-21", t: "ss", k: 0, ok: true }, { d: "2026-10-22", t: "thr", k: 0, ok: false }, { d: "2026-10-20", t: "vo2r", k: 3, ok: true }]));
    assert.equal(sig(B("ss", 21)), "Sweet spot #1 10@0.88 10@0.88 10@0.88", "la séance du jour garde son palier");
    assert.equal(sig(B("ss", 28)), "Sweet spot #2 12@0.9 12@0.9 12@0.9", "réussi : palier suivant");
    assert.equal(sig(B("thr", 29)), "Seuil #1 5@1 5@1 5@1 5@1", "à refaire : même palier");
    assert.match(B("vo2r", 28).title, /^VO2max #5 · 3 × 13 × 30\/15/, "VO2max réussie : palier suivant");
    assert.equal(sig(B("ss", 28, { k: 4 })), "Sweet spot #5 20@0.92 20@0.92", "palier choisi dans le sous-menu (2 × 20 tient en 75 min)");
    assert.equal(sig(B("thr", 28, { k: 9 })), "Seuil #1 5@1 5@1 5@1 5@1", "palier choisi hors plage ignoré");
    q.store.set("palLog", v2([{ d: "2026-10-01", t: "thr", k: 6, ok: true }])); assert.equal(sig(B("thr", 28)), "Seuil #7 8@1.04 8@1.04 8@1.04 8@1.04 8@1.04", "après le dernier palier on y reste (5 × 8 à 104 %, Seiler 2013)");
    q.store.set("palLog", JSON.stringify([{ d: "2026-10-01", t: "thr", k: 3, ok: true }])); assert.match(B("thr", 28).title, /^Seuil #1/, "entrée sans version (anciens paliers) ignorée");
    const c45 = q.Plan._build("ss", 45, { wk: 1, deload: false, k: 2 }); assert.equal(sig(c45), "Sweet spot #3 10@0.92 10@0.92", "séance courte : 2 blocs, raccourcis"); assert.match(c45.goal, /trop courte/);
    const l45 = q.Plan._build("ss", 45, { wk: 1, deload: false, k: 3 }); assert.equal(sig(l45), "Sweet spot #4 10@0.92 10@0.92", "sweet spot long en 45 min : blocs raccourcis"); assert.ok(l45.steps.reduce((a, st) => a + st.d, 0) <= 2700, "séance de 45 min tenue");
    for (const t of ["ss", "thr"]) for (let k = 0; k < (t === "ss" ? 6 : 7); k++) { const w = q.Plan._build(t, 75, { wk: 1, deload: false, k }), n = w.steps.filter(st => /^(Sweet spot|Bloc seuil) \d/.test(st.label)).length; assert.ok(!/trop courte/.test(w.goal), `${t} #${k + 1} complet en 75 min (${n} blocs)`); }
    q.store.set("palLog", "\"x\""); assert.equal(sig(B("ss", 28)), "Sweet spot #1 10@0.88 10@0.88 10@0.88", "suivi illisible ignoré"); }
  const tp = P._build("tempo", 75, { wk: 2, deload: false });
  assert.equal(tp.steps.filter(st => /^Tempo/.test(st.label)).length, 3); assert.ok(tp.steps.filter(st => /^Tempo/.test(st.label)).every(st => st.d === 480), "tempo : 3 × 8 min"); assert.equal(tp.steps.reduce((a, st) => a + st.d, 0), 4500, "tempo : durée exacte");
  // plus de séance de moins de 45 min : une ancienne config à 30 min passe à 45
  const h = load(); h.store.set("planCfg", JSON.stringify({ ...CFGS.cinq, days: CFGS.cinq.days.map((d, i) => i === 1 ? { ...d, dur: 30 } : d) }));
  assert.equal(h.Plan._cfg().days[1].dur, 45);
  console.log(`ok plan (tri des séances) : semaine type ${lourd}, alternance ${typesW.join(" / ")}`);
}

// ======================================================================= 2 ter. test rampe (20/12/2026, à la main seulement)
{ const acts = JSON.parse(read("../data/activities.json")).map(a => ({ ...a, dt: new Date(a.d), km: (a.m || 0) / 1000 }));
  const q = load({ acts: acts.filter(a => RIDE.has(a.t)) }); q.store.set("planFtp", "230"); const r = q.Plan._build("testr", 60, { wk: 1, deload: false });
  const R = r.steps.filter(st => st.label === "Rampe"), W = R.map(st => Math.round(st.lo * 230));
  assert.equal(W[0], 100, "rampe : départ à 100 W pour 230 W de FTP"); assert.ok(W.every((w, i) => !i || w - W[i - 1] === 20), "rampe : +20 W par minute");
  assert.ok(R.every(st => st.d === 60) && W[W.length - 1] >= 1.8 * 230 - 20, "rampe : paliers d'1 min jusqu'à 180 % de la FTP");
  assert.ok(!r.steps.some(st => st.free), "rampe : en ERG, rien de libre"); assert.match(r.goal, /75 %/);
  // échauffement au choix : 5 min (Zwift, défaut), 10 min, 15 min avec 2 activations, aucun ; la rampe ne change pas
  const wu = k => q.Plan._build("testr", 60, { wk: 1, deload: false, wu: k }), ramps = b => JSON.stringify(b.steps.filter(st => st.label === "Rampe"));
  assert.equal(r.steps[0].d, 300); assert.equal(wu("l").steps[0].d, 600);
  assert.equal(wu("a").steps.filter(st => st.label === "Activation").length, 2); assert.equal(wu("n").steps[0].label, "Rampe");
  assert.equal(wu("zz").steps[0].d, 300, "échauffement inconnu : celui de Zwift");
  ["l", "a", "n"].forEach(k => assert.equal(ramps(wu(k)), ramps(r), "même rampe quel que soit l'échauffement"));
  const f = q.Plan._ramp();   // 3 tests rampe Zwift de 2026 (mars, avril, juillet), le « Lite » abandonné écarté
  assert.equal(f.n, 3); assert.ok(f.f > .6 && f.f < .65, "facteur perso : " + f.f);
  assert.deepEqual(JSON.parse(JSON.stringify(q.Plan._ramp([]))), { f: .75, n: 0 }, "sans test rampe : facteur standard");
  assert.ok(!q.Plan.TYPES.testr.old && q.Plan.isKey("testr"), "rampe : dans les menus, comptée comme séance dure");
  console.log(`ok plan (test rampe) : ${R.length} paliers de ${W[0]} à ${W[W.length - 1]} W, facteur ${Math.round(f.f * 100)} % sur ${f.n} tests`);
}

// ======================================================================= 3. course (étape 5a)
const P = planA, RUN = P._run, TY = P.TYPES;
const COURSE = { _: { GAUGE: { resumeKm: 15 } } };
const runCtx = (o = {}) => ({ pace: 232, prevMin: 0, resume: false, advice: null, ladder: null, ...o });
const FORM = SIT.frais.form;
const cfgRun = (base, runs, runN = 2, runMode = "auto") => ({ ...base, days: base.days.map((d, i) => runs[i] ? { ...d, run: runs[i][0], runDur: runs[i][1] ?? 60 } : { ...d }), runN, runMode });
const it0 = (bike, muscu = null) => ({ bike: bike ? { ...bike } : null, muscu });
const week = specs => specs.map((s, d) => ({ day: d, ...it0(...s) }));
const E60 = { t: "end", dur: 60, place: "mw" }, KEY = { t: "vo2", dur: 60, place: "mw" }, LONG = { t: "long", dur: 210, place: "out" };
const PHN = { deload: false, final: false }, PHD = { deload: true, final: false };
const rcOf = (days, n, mode = "auto") => ({ days: Array.from({ length: 7 }, (_, i) => ({ r: days[i] ? days[i][0] : "none", dur: days[i] ? days[i][1] ?? 60 : 60 })), n, mode });
const place = (items, rc, o = {}) => RUN.place(items, rc, o.ph || PHN, { form: FORM, run: runCtx(o.run) }, o.mon || monday(2), 0);
const free = () => week([[null], [null], [null], [null], [null], [null], [null]]);
const near = (x, y, e, m) => assert.ok(Math.abs(x - y) <= e, `${m} : ${x} ≠ ${y}`);

// ---- 3.1 le cas du cahier des charges : mardi « en plus », jeudi « à la place », dimanche « à la place », 3 courses, auto
{
  const items = week([[null], [E60, "push"], [KEY], [E60, "pull"], [null, "legs"], [{ ...KEY, t: "thr" }, "upper"], [LONG]]);
  const info = place(items, rcOf({ 1: ["add"], 3: ["alt"], 6: ["alt"] }, 3), { run: { prevMin: 200 } });
  assert.equal(info.mode, "entretien"); assert.equal(info.auto, true);
  assert.equal(info.n, 3, "dimanche (sortie longue) coché : 3 courses sur 3");
  assert.ok(items[6].run && items[6].run.cool && items[6].run.t === "rfoot" && items[6].run.dur <= 30 && items[6].run.slot === "add", "jour de la sortie longue : footing court et très facile");
  assert.equal(items[6].bike.t, "long", "la sortie longue reste");
  assert.ok(info.notes.some(n => /^Dimanche : footing de \d+ min très facile, en plus de la sortie longue vélo/.test(n)), "une ligne le dit : " + info.notes.join(" | "));
  assert.ok(items[1].run && items[1].run.slot === "add" && items[1].run.t === "rfoot", "mardi « en plus » : footing");
  assert.equal(items[1].bike.t, "end", "« en plus » ne remplace rien");
  assert.ok(items[3].run && items[3].run.slot === "alt" && items[3].run.t === "rlong", "la sortie longue ne va que sur un jour « à la place »");
  assert.equal(items[3].bike, null, "jeudi : la séance facile du vélo est remplacée"); assert.equal(items[3].run.rep.t, "end");
}
// ---- 3.2 règles de placement
{
  // alt : clé -> pas de course ; facile -> remplacée ; rien -> la course s'y place sans rien remplacer
  const items = week([[KEY], [E60], [null], [LONG], [null], [null], [null]]);
  place(items, rcOf({ 0: ["alt"], 1: ["alt"], 2: ["alt"] }, 3, "reprise"), { run: { prevMin: 200 } });
  assert.ok(items[0].run && items[0].run.cool && items[0].run.t === "rfoot" && items[0].run.slot === "add" && items[0].bike.t === "vo2", "alt sur une clé : footing très facile en plus, la clé reste");
  assert.ok(items[1].run && items[1].bike === null && items[1].run.rep, "alt sur du facile : remplacé");
  assert.ok(items[2].run && !items[2].run.rep && items[2].bike === null, "alt sans vélo : rien à remplacer");
  // clé, longue, jambes cochées : footing très facile en plus ; un jour libre passe d'abord
  const b = week([[KEY], [LONG], [E60, "legs"], [E60], [null], [null], [null]]);
  place(b, rcOf({ 0: ["add"], 1: ["add"], 2: ["add"], 3: ["add"] }, 4, "reprise"), { run: { prevMin: 200 } });
  assert.deepEqual(b.map(i => !!i.run), [true, true, true, true, false, false, false], "les 4 jours cochés ont une course");
  assert.ok([0, 1, 2].every(d => b[d].run.cool && b[d].run.t === "rfoot" && b[d].run.dur <= 30), "jours durs : footing court");
  assert.ok(!b[3].run.cool, "jour libre : course normale");
  const b2 = week([[KEY], [null], [null], [null], [null], [null], [null]]);
  place(b2, rcOf({ 0: ["add"], 1: ["add"] }, 1));
  assert.ok(!b2[0].run && b2[1].run, "1 course demandée : le jour libre avant le jour de la clé");
  const c = week([[null], [E60, "legs"], [null], [null], [null], [null], [null]]);
  place(c, rcOf({ 1: ["alt"] }, 2)); assert.ok(c[1].run && c[1].run.cool && c[1].bike.t === "end", "alt le jour de Legs : footing très facile, le vélo reste");
  const t = week([[{ ...KEY, t: "test" }], [null], [null], [null], [null], [null], [null]]);
  place(t, rcOf({ 0: ["add"] }, 1)); assert.ok(!t[0].run, "jamais le jour d'un test FTP");
}
{
  // course dure (progression) : jamais un jour dur, ni la veille/le lendemain d'un jour dur, ni le lendemain de Legs
  let items = free().map((it, d) => d === 0 ? { ...it, ...it0(KEY) } : d === 4 ? { ...it, ...it0(null, "legs") } : d === 6 ? { ...it, ...it0(LONG) } : it);   // jours durs : 0, 4, 6
  let info = place(items, rcOf({ 0: ["alt"], 1: ["alt"], 2: ["alt"], 3: ["alt"], 4: ["alt"], 5: ["alt"] }, 2, "progression"), { run: { prevMin: 90 } });
  const hard = items.filter(i => i.run && TY[i.run.t].hard);
  assert.equal(hard.length, 1); assert.equal(hard[0].day, 2, "la seule place d'une séance dure (1, 3 et 5 touchent un jour dur)"); assert.ok(["rthr", "rvo2"].includes(hard[0].run.t));
  // lendemain de Legs : interdit même s'il n'y a aucun autre jour dur
  items = free().map((it, d) => d === 1 ? { ...it, ...it0(null, "legs") } : it);
  place(items, rcOf({ 2: ["alt"], 4: ["alt"] }, 2, "progression"), { run: { prevMin: 90 } });
  assert.ok(items.filter(i => i.run && TY[i.run.t].hard).every(i => i.day !== 2), "pas de séance dure le lendemain de Legs");
  // aucune séance dure possible : cas normal, le reste de la semaine est placé, une ligne explique
  items = week([[KEY], [E60], [KEY], [E60], [KEY], [E60], [null]]);
  info = place(items, rcOf({ 1: ["alt"], 3: ["alt"], 5: ["alt"] }, 3, "progression"), { run: { prevMin: 90 } });
  assert.equal(items.filter(i => i.run && TY[i.run.t].hard).length, 0, "aucun jour ne convient : pas de séance dure");
  assert.equal(info.n, 3); assert.ok(info.notes.some(n => /Pas de séance dure de course/.test(n)), "ligne explicative : " + info.notes.join("|"));
  // avec de la place, il y en a une et une seule
  items = free(); info = place(items, rcOf({ 0: ["alt"], 2: ["alt"], 4: ["alt"], 6: ["alt"] }, 4, "progression"), { run: { prevMin: 200 } });
  assert.equal(items.filter(i => i.run && TY[i.run.t].hard).length, 1, "au plus une séance dure par semaine"); assert.equal(items.filter(i => i.run).length, 4);
  // rlong de préférence le week-end
  items = free(); place(items, rcOf({ 1: ["alt"], 3: ["alt"], 5: ["alt"] }, 3, "entretien"));
  assert.equal(items.find(i => i.run && i.run.t === "rlong").day, 5, "sortie longue le samedi quand c'est possible");
  // au plus runN
  items = free(); place(items, rcOf({ 0: ["alt"], 1: ["add"], 2: ["alt"], 3: ["alt"], 4: ["alt"] }, 2, "entretien"));
  assert.equal(items.filter(i => i.run).length, 2);
}
// ---- 3.3 volumes (minutes)
{
  const T = (o, rc = rcOf({ 0: ["alt"], 2: ["alt"], 4: ["alt"] }, 3, "entretien")) => place(free(), rc, o).T;
  assert.equal(T({ run: { prevMin: 0 } }), 40, "précédent 0 : le minimum (2 × 20 min)");
  assert.equal(T({ run: { prevMin: 0 } }, rcOf({ 0: ["alt"] }, 1, "entretien")), 20, "une seule course : 20 min");
  assert.equal(T({ run: { prevMin: 100 } }), 110, "+10 % sur la semaine d'avant");
  // plafond : haut de la fourchette de la jauge (km/sem.) converti en minutes de footing = km × 1,28 × allure seuil / 60
  assert.equal(T({ run: { prevMin: 100, advice: [8, 10] } }), Math.round(10 * 1.28 * 232 / 60), "plafond de la jauge : 10 km à 1,28 × 3:52 = 49 min");
  assert.equal(T({ run: { prevMin: 100, advice: [8, 40] } }), 110, "plafond au-dessus de +10 % : sans effet");
  assert.equal(T({ run: { prevMin: 100, advice: [1, 2] } }), 40, "le minimum gagne si le plafond est plus bas");
  assert.equal(T({ run: { prevMin: 100, advice: null } }), 110, "advice null : pas de plafond");
  assert.equal(T({ ph: PHD, run: { prevMin: 100 } }), Math.round(110 * RUN.RUN_DELOAD), "semaine allégée : × 0,7");
  // durées : f = T / (n + 0,25), rlong = 1,25 f, arrondis à 5 min, bornés par runDur, total au plus T
  let items = free(); place(items, rcOf({ 0: ["alt", 120], 2: ["alt", 120], 4: ["alt", 120] }, 3, "entretien"), { run: { prevMin: 200 } });   // T = 220, f = 67,7
  const du = items.filter(i => i.run).map(i => [i.run.t, i.run.dur]);
  assert.deepEqual(du.map(x => x[0]).sort(), ["rfoot", "rfoot", "rlong"]);
  assert.equal(du.find(x => x[0] === "rlong")[1], 80, "1,25 × 67,7 = 85, rognée à 80 parce que le total (225) dépasse la cible (220)");
  assert.deepEqual(du.filter(x => x[0] === "rfoot").map(x => x[1]), [70, 70]); assert.equal(du.reduce((a, x) => a + x[1], 0), 220, "le total reste sous la cible");
  items = free(); place(items, rcOf({ 0: ["alt", 45], 2: ["alt", 45], 4: ["alt", 45] }, 3, "entretien"), { run: { prevMin: 200 } });
  assert.ok(items.filter(i => i.run).every(i => i.run.dur <= 45), "bornées par runDur du jour");
  // volume trop bas pour 4 séances de 20 min minimum
  items = free(); let inf = place(items, rcOf({ 0: ["alt"], 2: ["alt"], 4: ["alt"], 5: ["alt"] }, 4, "entretien"), { run: { prevMin: 52 } });   // T = 57,2
  assert.equal(items.filter(i => i.run).length, 2); assert.ok(inf.notes.some(n => /volume trop bas/.test(n)), inf.notes.join("|")); assert.ok(items.filter(i => i.run).every(i => i.run.dur >= 20));
  items = free(); place(items, rcOf({ 0: ["alt"], 2: ["alt"], 4: ["alt"] }, 3, "reprise"), { run: { prevMin: 0 } });
  assert.ok(items.filter(i => i.run).length === 2 && items.filter(i => i.run).every(i => i.run.dur === 20), "T = 40 : deux footings de 20 min");
}
// ---- 3.4 modes
{
  const rc4 = mode => rcOf({ 0: ["alt"], 2: ["alt"], 4: ["alt"], 6: ["alt"] }, 3, mode);
  let items = free(), info = place(items, rc4("auto"), { run: { resume: true, prevMin: 100 } });
  assert.equal(info.mode, "reprise"); assert.ok(items.filter(i => i.run).every(i => i.run.t === "rfoot"), "reprise : footings seulement");
  items = free(); info = place(items, rc4("auto"), { run: { resume: false, prevMin: 100 } });
  assert.equal(info.mode, "entretien"); assert.deepEqual(items.filter(i => i.run).map(i => i.run.t).sort(), ["rfoot", "rfoot", "rlong"]);
  items = free(); info = place(items, rc4("entretien"), { run: { resume: true } }); assert.equal(info.mode, "entretien", "un mode choisi bat « auto »"); assert.equal(info.auto, false);
  // reprise : jamais de lignes droites (retour de périostite), même après plusieurs semaines sous le seuil
  for (const under of [0, 2, 5]) { items = free(); place(items, rc4("reprise"), { run: { under, prevMin: 100 } }); assert.equal(items.filter(i => i.run && i.run.t === "rstrides").length, 0, `reprise, ${under} semaine(s) sous le seuil avant`); }
  // programme de reprise (reprise.js) : le palier fixe le nombre et la durée des footings, en « auto » comme en « reprise »
  const LAD = { k: 0, of: 17, light: false, split: true, durs: [30, 25, 25] }, rc7 = m => rcOf({ 0: ["add"], 1: ["add"], 2: ["alt"], 3: ["alt"], 4: ["add"], 5: ["alt"], 6: ["alt"] }, 1, m);
  for (const m of ["auto", "reprise"]) { items = free(); info = place(items, rc7(m), { run: { ladder: LAD, prevMin: 300, resume: false } });
    const R = items.filter(i => i.run); assert.equal(info.mode, "reprise", m); assert.equal(R.length, 3, `${m} : 3 sorties du palier malgré runN = 1`);
    same(R.map(i => i.run.dur).sort((a, b) => a - b), [25, 25, 30], `${m} : durées du palier`); assert.ok(R.every(i => i.run.t === "rfoot"));
    assert.ok(R.every((x, i) => !i || x.day - R[i - 1].day > 1), `${m} : jamais deux jours de suite avant le palier 9`); assert.equal(info.T, 80); assert.equal(info.ladder.k, 0); }
  items = free(); info = place(items, rc7("entretien"), { run: { ladder: LAD, prevMin: 100 } }); assert.equal(info.mode, "entretien", "un mode choisi (hors reprise) ignore le palier");
  // un seul jour coché : 1 sortie, la plus longue du palier, et une ligne demande d'en cocher d'autres
  items = free(); info = place(items, rcOf({ 0: ["add", 40] }, 2), { run: { ladder: LAD } });
  same(items.filter(i => i.run).map(i => i.run.dur), [30]); assert.ok(info.notes.some(n => /1 course au lieu de 3 .*coche d'autres jours/.test(n)), info.notes.join(" | "));
  // jours de suite permis à partir du palier 9 ; durée plafonnée par le réglage du jour
  items = free(); place(items, rcOf({ 0: ["alt", 40], 1: ["alt"], 2: ["alt"], 3: ["alt"], 4: ["alt"] }, 2), { run: { ladder: { ...LAD, k: 9, split: false, durs: [60, 35, 30, 30, 25] } } });
  same(items.map(i => i.run ? i.run.dur : 0), [25, 60, 35, 30, 30, 0, 0], "la plus courte sur le jour réglé à 40 min");
  // séance clé du palier (reprise.js, KEYS) : une sortie du palier devient la séance clé, celle la plus proche de 40 min ; la plus longue reste un footing
  { const L5 = { k: 4, of: 17, light: false, split: true, durs: [40, 30, 25, 25], key: "rstrides", keyDur: 40 };
    items = free(); info = place(items, rc7("auto"), { run: { ladder: L5, prevMin: 100 } });
    const R = items.filter(i => i.run); assert.equal(R.length, 4); assert.equal(R.filter(i => i.run.t === "rstrides").length, 1, "une séance clé");
    assert.equal(R.find(i => i.run.t === "rstrides").run.dur, 40, "la sortie de 40 min"); same(R.map(i => i.run.dur).sort((a, b) => a - b), [25, 25, 30, 40], "minutes du palier inchangées");
    assert.ok(info.notes.some(n => /dont une séance clé \(footing \+ lignes droites\)/.test(n)), info.notes.join(" | "));
    // seuil : sur un jour « à la place du vélo », jamais collé à un jour dur ; égalité 35 / 45 → la plus courte
    const L7 = { k: 6, of: 17, light: false, split: true, durs: [45, 35, 30, 25], key: "rthr", keyDur: 40 };
    items = free(); info = place(items, rc7("auto"), { run: { ladder: L7, prevMin: 100 } });
    const k7 = items.filter(i => i.run && i.run.t === "rthr"); assert.equal(k7.length, 1, "seuil placé"); assert.equal(k7[0].run.dur, 35); assert.equal(k7[0].run.slot, "alt");
    // que des jours « en plus » : pas de seuil (deux séances dans la journée), une ligne le dit, les footings restent
    items = free(); info = place(items, rcOf({ 0: ["add"], 2: ["add"], 4: ["add"], 6: ["add"] }, 1, "auto"), { run: { ladder: L7, prevMin: 100 } });
    assert.equal(items.filter(i => i.run && i.run.t !== "rfoot").length, 0); assert.ok(info.notes.some(n => /Pas de séance clé cette semaine \(seuil course\)/.test(n)), info.notes.join(" | ")); }
  // progression : au plus 1 séance dure, en alternance d'une semaine à l'autre
  const kinds = [];
  for (let w = 0; w < 4; w++) { items = free(); place(items, rc4("progression"), { mon: monday(w), run: { prevMin: 100 } });
    const h = items.filter(i => i.run && TY[i.run.t].hard); assert.ok(h.length <= 1); kinds.push(h[0] ? h[0].run.t : "-"); }
  assert.ok(kinds.every(k => k !== "-") && kinds.every((k, i) => !i || k !== kinds[i - 1]), "rthr / rvo2 en alternance : " + kinds);
  items = free(); place(items, rc4("progression"), { ph: PHD, run: { prevMin: 100 } }); assert.equal(items.filter(i => i.run && TY[i.run.t].hard).length, 0, "décharge : pas de séance dure");
}
// ---- 3.5 charge de la semaine : la course est réduite d'abord
{
  const items = week([[null], [{ t: "thr", dur: 120, place: "mw" }], [null], [{ t: "vo2", dur: 120, place: "mw" }], [null], [{ t: "ss", dur: 120, place: "mw" }], [null]]);
  const info = RUN.place(items, rcOf({ 0: ["alt"], 2: ["alt"], 4: ["alt"] }, 3, "entretien"), PHN, { form: { ...FORM, ctl: 30, tsb: 0 }, run: runCtx({ prevMin: 300 }) }, monday(2), 0);   // fourchette basse : 7 × 35
  assert.ok(info.notes.some(n => /réduit/.test(n)), "course réduite : " + info.notes.join("|"));
  assert.ok(info.notes.some(n => /au minimum/.test(n)), "le vélo dépasse déjà seul la fourchette : on le dit");
  assert.equal(items.filter(i => i.run).length, 3, "on réduit les durées, on ne supprime pas de séance"); assert.ok(items.filter(i => i.run).every(i => i.run.dur === 20), "courses au plancher de 20 min");
  // fourchette large : rien n'est réduit
  const items2 = week([[null], [E60], [null], [E60], [null], [null], [null]]);
  const i2 = RUN.place(items2, rcOf({ 0: ["alt"], 2: ["alt"], 4: ["alt"] }, 3, "entretien"), PHN, { form: FORM, run: runCtx({ prevMin: 120 }) }, monday(2), 0);
  assert.ok(!i2.notes.some(n => /réduit/.test(n)));
}
// ---- 3.6 types : couleurs propres, durs, charge, allures
{
  const R6 = ["rfoot", "rstrides", "rlong", "rtempo", "rthr", "rvo2"], bikeCol = new Set(Object.values(TY).filter(t => !t.sport).map(t => t.c));
  R6.forEach(t => { assert.equal(TY[t].sport, "run"); assert.ok(!bikeCol.has(TY[t].c), `couleur propre : ${t}`); assert.equal(P.isKey(t), false, "jamais une séance clé vélo"); });
  assert.deepEqual(R6.filter(t => TY[t].hard), ["rthr", "rvo2"]);
  const thr = 240, W = Object.fromEntries(R6.map(t => [t, RUN.build(t, 60, thr)]));
  R6.forEach(t => { assert.equal(W[t].tss, Math.round(RUN.RUN_IF[t] ** 2 * 100), `charge de ${t} = h × IF² × 100`); assert.ok(W[t].title && W[t].goal && W[t].km > 5); assert.ok(W[t].steps.reduce((a, s) => a + s.d, 0) <= 3601); });
  assert.deepEqual(Object.values(RUN.RUN_IF), [.65, .68, .7, .88, .97, 1.08, .82, .85]);
  near(W.rfoot.steps[1].pace, thr * 1.28, 1e-9, "footing = 1,28 × l'allure seuil");
  const mainPace = t => W[t].steps.find(s => s.n || /Footing|Sortie/.test(s.label)).pace, v = p => thr / p;
  assert.ok(v(mainPace("rtempo")) >= .93 && v(mainPace("rtempo")) < .995, "tempo = allure semi, un cran sous le seuil (Daniels : ≈ 97 % de la vitesse seuil)");
  assert.ok(v(mainPace("rthr")) >= .95 && v(mainPace("rthr")) <= 1.02, "seuil en zone 4"); assert.ok(v(mainPace("rvo2")) > 1.02, "VO2max en zone 5");
  assert.ok(v(mainPace("rlong")) < v(mainPace("rfoot")), "sortie longue plus lente que le footing");
  assert.match(W.rthr.title, /^Seuil #1 · 3 × 4'$/); assert.match(W.rvo2.title, /^VO2max #1 · 4 × 3' côte$/); assert.ok(W.rthr.key && W.rthr.spec && W.rthr.thr === thr, "séance clé : seances.js, avec sa version montre"); assert.equal(RUN.build("rfoot", 20, thr).steps.reduce((a, s) => a + s.d, 0), 1200);
  assert.ok(W.rstrides.steps.some(s => s.n === 6 && s.on === 20), "6 lignes droites");
}
// ---- 3.7 génération complète : le vélo et la muscu ne changent pas ; invariants sur beaucoup de réglages
{
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let nRuns = 0, nCases = 0, tMax = 0;
  for (let k = 0; k < 400; k++) {
    const base = [CFGS.defaut, CFGS.cinq, CFGS.six, CFGS.trois][k % 4], runs = {}, pick = ["none", "alt", "add"];
    for (let d = 0; d < 7; d++) { const r = pick[Math.floor(rnd() * 3)]; if (r !== "none") runs[d] = [r, [20, 30, 45, 60, 90, 120][Math.floor(rnd() * 6)]]; }
    const runN = 1 + Math.floor(rnd() * 4), mode = ["auto", "reprise", "entretien", "progression"][Math.floor(rnd() * 4)], c = cfgRun(base, runs, runN, mode), mon = monday(k % 8), rcfg = RUN.cfg(c);
    const sit = Object.values(SIT)[k % 4], o = { ...sit, prev: PREV[k % 2], run: runCtx({ prevMin: [0, 40, 90, 200][k % 4], resume: k % 3 === 0, under: k % 5, advice: k % 2 ? [20, 30] : null }) };
    const a = performance.now(), g = P._gen(mon, c, o); tMax = Math.max(tMax, performance.now() - a);
    const g0 = P._gen(mon, base, { ...sit, prev: PREV[k % 2] });   // même semaine sans course
    nCases++;
    g.items.forEach((it, d) => {
      const r = it.run, b0 = g0.items[d].bike;
      assert.equal(JSON.stringify(it.muscu), JSON.stringify(g0.items[d].muscu), "la muscu ne bouge jamais");
      if (!r) { assert.equal(JSON.stringify(it.bike), JSON.stringify(b0), "sans course ce jour-là, le vélo est identique"); return; }
      nRuns++;
      const x = rcfg.days[d];
      assert.notEqual(x.r, "none", "course seulement un jour réglé");
      const dur = (b0 && (TY[b0.t].hard || b0.t === "long" || b0.t === "longplus")) || it.muscu === "legs";
      assert.ok(!(b0 && b0.t.startsWith("test")), "jamais le jour d'un test");
      if (dur) { assert.ok(r.cool && r.t === "rfoot" && r.dur <= 30 && r.slot === "add", "jour dur : footing court et très facile"); assert.equal(JSON.stringify(it.bike), JSON.stringify(b0), "jour dur : le vélo reste"); return; }
      assert.ok(!r.cool, "jour libre : pas de footing forcé");
      assert.ok(r.dur >= 20 && r.dur <= x.dur, `durée de ${r.t} : ${r.dur} / ${x.dur}`);
      if (x.r === "add") { assert.ok(["rfoot", "rstrides"].includes(r.t), "« en plus » : footing seulement (lignes droites comprises)"); assert.equal(JSON.stringify(it.bike), JSON.stringify(b0), "« en plus » ne remplace rien"); assert.equal(r.slot, "add"); }
      else { assert.equal(it.bike, null, "« à la place » : le vélo du jour est parti"); if (b0) assert.equal(r.rep.t, b0.t); else assert.ok(!r.rep); }
      if (TY[r.t].hard) {
        for (const e of [d - 1, d + 1]) { const n = g.items[e]; if (!n) continue; const nb = g0.items[e].bike; assert.ok(!(n.muscu === "legs" || (nb && (TY[nb.t].hard || nb.t === "long")) || (n.run && TY[n.run.t].hard)), `séance dure collée à un jour dur (${d}/${e})`); }
        assert.ok(!g.ph.deload, "pas de séance dure en décharge"); }
      if (r.t === "rlong") assert.equal(r.slot, "alt");
    });
    const nR = g.items.filter(i => i.run).length; assert.ok(nR <= runN, "au plus runN courses"); assert.equal(g.run.n, nR);
    assert.ok(g.items.filter(i => i.run && TY[i.run.t].hard).length <= 1);
  }
  assert.ok(nRuns > 300, "le jeu de cas place vraiment des courses : " + nRuns); assert.ok(tMax <= 50, `_gen avec courses : ${tMax.toFixed(1)} ms`);
  console.log(`ok plan (course) : ${nCases} semaines générées, ${nRuns} courses placées, règles de placement vérifiées, _gen avec courses ${tMax.toFixed(1)} ms au pire`);
}
// ---- 3.8 réglages : appliqués à partir du lundi suivant, semaine en cours jamais modifiée
{
  const h = load({ acts: [{ id: 1, n: "Footing", t: "running", dt: new Date(2026, 9, 1, 18), d: "2026-10-01T18:00:00", mt: 1800, km: 5 }], course: COURSE }), RUN = h.Plan._run; h.store.set("planCfg", JSON.stringify(CFGS.cinq));   // RUN : celui de CE chargement (son localStorage, son horloge)
  h.clock.t = new Date(2026, 10, 4, 10, 0, 0).getTime();   // mercredi 4 novembre
  const cur = new Date(2026, 10, 2), next = new Date(2026, 10, 9), ctx = { ...SIT.frais, prev: PREV[0] }, E = (mon, c, o = {}) => h.Plan._eff(mon, c, { ...ctx, rc: RUN.rcFor(mon), ...o });
  const before = sha(E(cur, h.Plan._cfg()));
  const c = cfgRun(CFGS.cinq, { 0: ["alt", 45], 1: ["add", 45], 4: ["alt", 60] }, 3, "auto"); h.store.set("planCfg", JSON.stringify(c)); RUN.setRc(c);
  assert.equal(RUN.rcFor(cur), null, "la semaine en cours n'est pas concernée"); assert.ok(RUN.rcFor(next), "la semaine suivante l'est");
  assert.equal(sha(E(cur, c)), before, "semaine en cours identique");
  const W = E(next, c, { run: runCtx({ prevMin: 60 }) });
  assert.ok(W.items.some(i => i.run) && W.runInfo, "la semaine suivante porte des courses");
  // tout enlever : de nouveau rien à partir du lundi suivant ; remettre deux fois : pas de doublon
  RUN.setRc(cfgRun(CFGS.cinq, {}, 3, "auto")); assert.equal(RUN.rcFor(next), null);
  RUN.setRc(c); RUN.setRc(c); assert.equal(JSON.parse(h.store.get("planRc")).length, 1, "pas de doublon dans l'historique");
  // une semaine déjà figée n'est pas régénérée par un changement de réglages course
  h.store.delete("planWk:2026-11-02"); E(cur, c); const frozen = h.store.get("planWk:2026-11-02"); assert.ok(frozen, "la semaine en cours est figée"); const c2 = cfgRun(CFGS.cinq, { 2: ["alt"] }, 1, "reprise"); RUN.setRc(c2);
  E(cur, c2); assert.equal(h.store.get("planWk:2026-11-02"), frozen, "planWk figé : jamais régénéré par un changement de réglages course");
  assert.equal(RUN.cfg(CFGS.cinq), null, "champ course absent = aucune course");
  // activités pas encore chargées (au démarrage sur l'onglet Plan) : la semaine en cours n'est pas figée avec une forme et un volume calculés à vide
  const e = load({ acts: [], course: COURSE }); e.clock.t = new Date(2026, 10, 4, 10, 0, 0).getTime(); e.Plan._eff(cur, CFGS.cinq, { ...ctx, rc: null });
  assert.equal(e.store.has("planWk:2026-11-02"), false, "rien n'est figé tant que les activités ne sont pas là");
}
// ---- 3.9 courses faites : rattachées au jour, « extra » sinon
{
  const mkr = (d, h) => ({ id: 900 + d, n: "Footing", t: "running", dt: new Date(2026, 10, 2 + d, h, 0, 0), d: `2026-11-0${2 + d}T${pad(h)}:00:00`, mt: 2700, km: 8, hr: 140 });
  const h = load({ acts: [mkr(1, 18), mkr(3, 12)], course: COURSE });   // mardi 18 h, jeudi 12 h
  h.clock.t = new Date(2026, 10, 6, 21, 0, 0).getTime();   // vendredi soir
  const c = cfgRun(CFGS.cinq, { 0: ["alt"], 1: ["alt"], 3: ["add"], 4: ["alt"] }, 4, "entretien"), mon = new Date(2026, 10, 2);
  const W = h.Plan._eff(mon, c, { ...SIT.frais, prev: PREV[0], rc: RUN.cfg(c), run: runCtx({ prevMin: 200 }) });
  assert.equal(W.td, 4); let nPlanned = 0;
  W.items.forEach(it => { if (!it.run) return; nPlanned++; const done = [1, 3].includes(it.day); assert.equal(it.run.st, done ? "done" : it.day < W.td ? "missed" : "plan", `jour ${it.day}`); if (done) assert.equal(it.run.acts[0].id, 900 + it.day); });
  assert.ok(nPlanned >= 2);
  [1, 3].filter(d => !W.items[d].run).forEach(d => assert.equal(W.items[d].extra.some(a => a.id === 900 + d), true, "course faite non prévue = extra"));
  // sans aucun réglage course, une course faite apparaît quand même comme « extra » (comme le vélo)
  h.store.clear(); const W0 = h.Plan._eff(mon, CFGS.cinq, { ...SIT.frais, prev: PREV[0] });
  assert.ok(W0.items[1].extra.some(a => a.id === 901) && W0.items[3].extra.some(a => a.id === 903) && W0.items.every(i => !i.run));
}
// ---- 3.9 bis migration de la FTP dès le chargement (la Synthèse lit la même FTP que le Plan sans ouvrir le Plan)
{
  assert.equal(load({ fresh: true }).store.get("planFtp"), "230", "appareil neuf : 230 W");
  assert.equal(load({ fresh: true }).store.get("planFtpMig"), "1", "migration notée");
}
// ---- 3.10 liens #plan= : tout est validé, rien de dangereux n'entre
{
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const evil = '<img src=x onerror=alert(1)>';
  const bad = { c: { v: 9, goal: { ftp: evil, vo2: "70", date: evil }, start: evil, days: CFGS.cinq.days.map((d, i) => ({ bike: i ? d.bike : evil, dur: i === 1 ? evil : d.dur, muscu: d.muscu, run: i === 2 ? evil : i === 3 ? "alt" : undefined, runDur: i === 3 ? 9999 : evil, extra: evil })), runN: 99, runMode: evil, junk: evil }, kg: evil, age: evil, ftp: 9999 };
  const l = load({ hash: "#plan=" + b64(bad), course: COURSE });
  const all = [...l.store.entries()].map(([k, v]) => k + "=" + v).join("\n");
  assert.ok(!/[<>]|onerror|junk/.test(all), "aucune valeur du lien ne reste : " + all.slice(0, 300));
  assert.equal(l.store.get("bwAge"), undefined, "âge hors liste : rejeté"); assert.equal(l.store.get("bwWeight"), undefined); assert.equal(l.store.get("planFtp"), undefined);
  const c = JSON.parse(l.store.get("planCfg"));
  assert.equal(c.days.length, 7); assert.equal(c.days[0].bike, "none"); assert.equal(c.days[1].dur, 60); assert.equal(c.days[2].run, undefined); assert.equal(c.days[3].run, "alt"); assert.equal(c.days[3].runDur, 120, "runDur borné");
  assert.equal(c.runN, 4, "runN borné"); assert.equal(c.runMode, undefined); assert.equal(c.start, "2026-10-05"); assert.deepEqual(c.goal, {}, "objectif invalide ignoré");
  assert.equal(c.days[0].extra, undefined); assert.deepEqual(Object.keys(c).sort(), ["days", "goal", "runN", "start", "v"]);
  // valeurs valides : acceptées telles quelles, champs course compris
  const good = { c: cfgRun(CFGS.six, { 1: ["add", 45], 3: ["alt", 75] }, 3, "progression"), kg: 71.5, age: "40-49", ftp: 265 };
  const g = load({ hash: "#plan=" + b64(good), course: COURSE });
  same(JSON.parse(g.store.get("planCfg")), good.c, "lien valide : planCfg identique, champs course compris"); assert.equal(g.store.get("bwWeight"), "71.5"); assert.equal(g.store.get("bwAge"), '"40-49"'); assert.equal(g.store.get("planFtp"), "265");
  assert.ok(g.store.get("planRc"), "les réglages course importés valent à partir du lundi suivant");
  // nombres hors bornes, clés héritées
  const one = o => load({ hash: "#plan=" + b64(o), course: COURSE }).store;
  assert.equal(one({ kg: 20 }).get("bwWeight"), undefined); assert.equal(one({ kg: 200 }).get("bwWeight"), undefined); assert.equal(one({ kg: "80" }).get("bwWeight"), undefined); assert.equal(one({ ftp: 50 }).get("planFtp"), undefined);
  assert.equal(one({ age: "constructor" }).get("bwAge"), undefined, "âge « constructor » rejeté (pas de clé héritée)"); assert.equal(one({ age: "<30" }).get("bwAge"), '"<30"', "« <30 » est dans la liste (affiché échappé)");
}
// ---- 3.10 bis séance clé course de la semaine, sans jour fixe (24/11/2026)
{
  const h = load({ acts: [], course: COURSE }), K = h.Plan._key;
  h.store.set("planCfg", JSON.stringify(CFGS.cinq)); h.store.set("planSince", '"2026-10-01"');
  h.clock.t = new Date(2026, 10, 3, 9, 0, 0).getTime();          // mardi 3 novembre, 9 h (sans reprise.js : seuil / VO2max en alternance)
  const W = h.Plan._eff(new Date(2026, 10, 2), CFGS.cinq, { ...SIT.frais, prev: PREV[0], rc: null, noRuns: true });
  const k = K.week(new Date(2026, 10, 2));
  assert.ok(k && ["rthr", "rvo2"].includes(k.t) && k.w.spec && k.w.title, "une séance clé, avec sa version montre");
  const di = s => Math.round((new Date(s + "T12:00:00") - new Date(2026, 10, 2, 12)) / 864e5);
  // jours durs vus par le Plan lui-même (même calcul que weekKey : plannedFor et muscuOn)
  const hardD = [0, 1, 2, 3, 4, 5, 6].filter(d => { const key = `2026-11-0${2 + d}`, b = h.Plan.plannedFor(key, "bike"), m = h.Plan.muscuOn(key);
    return (b && (P.isKey(b.t) || b.t === "long" || b.t === "grp" || /^test/.test(b.t))) || (m && m.s === "legs"); });
  assert.ok(k.days.length >= 1, "au moins un jour conseillé : " + JSON.stringify(k.days));
  // semaine chargée (vélo dur mercredi, jeudi, samedi, dimanche) : aucun jour sans voisin dur, donc repli « loose » sur les jours non durs
  k.days.forEach(s => { const d = di(s); assert.ok(d >= 1, "jamais un jour passé"); assert.ok(!hardD.includes(d), `${s} : jamais un jour dur (${hardD})`);
    if (!k.loose) assert.ok(![d - 1, d + 1].some(x => hardD.includes(x)), `${s} : ni la veille ni le lendemain d'un jour dur (${hardD})`); });
  assert.equal(k.loose, ![1, 2, 3, 4, 5, 6].some(d => ![d - 1, d, d + 1].some(x => hardD.includes(x))), "repli seulement s'il n'y a aucun jour idéal");
  assert.match(k.avoid, /Jours durs de ta semaine : mercredi/);
  assert.equal(k.done, null);
  // validée : faite pour la semaine, palier enregistré (seuil et VO2max ont des paliers)
  K.set(k.mon, k.t, "2026-11-04", true);
  const k2 = K.week(new Date(2026, 10, 2)); assert.equal(JSON.stringify(k2.done), JSON.stringify({ d: "2026-11-04", ok: true, t: k.t }));
  assert.ok(JSON.parse(h.store.get("palLog")).some(x => x.t === k.t && x.d === "2026-11-04" && x.ok), "palier réussi enregistré");
  K.set(k.mon, k.t, "2026-11-04", null); assert.equal(K.week(new Date(2026, 10, 2)).done, null, "annulée");
  assert.ok(!JSON.parse(h.store.get("palLog") || "[]").some(x => x.d === "2026-11-04"), "palier retiré aussi");
  // aucune course placée par le Plan, quels que soient les anciens réglages
  assert.ok(W.items.every(it => !it.run), "plus de course placée");
}
// ---- 3.10 ter lendemain de grosse journée (R4, 24/11/2026) : repos, séance clé décalée
{
  const big = { id: 7001, n: "Grosse sortie", t: "Ride", dt: new Date(2026, 10, 1, 9), d: "2026-11-01T09:00:00", mt: 5 * 3600, km: 150, np: 190, w: 180, te: 4, hr: 140 };
  const h = load({ acts: [big] }); h.clock.t = new Date(2026, 10, 2, 8, 0, 0).getTime();   // lundi 2 novembre, 8 h, après 5 h de vélo dimanche
  const ctx = { ...SIT.frais, prev: PREV[0], rc: null, noRuns: true }, mon = new Date(2026, 10, 2);
  const W = h.Plan._eff(mon, CFGS.six, ctx), b = W.items[0].bike;
  const ch = W.changes.find(x => x.id === "big-0");
  assert.ok(ch, "règle appliquée : " + W.changes.map(x => x.text).join(" | ")); assert.match(ch.text, /^Grosse journée dimanche \(5 h de vélo, charge \d+\) : repos aujourd'hui/);
  assert.equal(b.t, "rec"); assert.equal(b.rest, true); assert.ok(b.dur <= 45);
  if (W.items[0].bike && P.isKey(h.Plan._eff(mon, CFGS.six, { ...ctx }).items[0].bike.t)) assert.match(ch.text, /décalée|laissée/);
  // annulable
  h.store.set("planUndo:2026-11-02", JSON.stringify(["big-0"])); assert.equal(h.Plan._eff(mon, CFGS.six, ctx).items[0].bike.rest, undefined, "annulée : séance d'origine");
  // petite sortie la veille : rien
  const h2 = load({ acts: [{ ...big, mt: 2 * 3600, np: 150, w: 140 }] }); h2.clock.t = h.clock.t;
  assert.ok(!h2.Plan._eff(mon, CFGS.six, ctx).changes.some(x => /^big-/.test(x.id || "")), "2 h tranquilles la veille : pas de repos imposé");
  // scénario de la relecture du 24/11/2026 : séance clé lundi, 45 min faciles faites lundi soir → le repos reste, la clé reste déplacée (une fois)
  const hk = load({ acts: [big] }); hk.store.set("planOv:2026-11-02", JSON.stringify({ 0: { t: "vo2r" } }));
  hk.clock.t = new Date(2026, 10, 2, 8, 0, 0).getTime();
  const K1 = hk.Plan._eff(mon, CFGS.six, ctx), mv = K1.changes.find(x => x.id === "move-0");
  assert.ok(K1.changes.some(x => x.id === "big-0") && mv, "repos lundi et VO2max déplacée : " + K1.changes.map(x => x.text).join(" | "));
  assert.match(mv.text, /remplacée par du repos : déplacée à/); const tgt = K1.items.findIndex(it => it.bike && it.bike.moved === 0); assert.ok(tgt > 0);
  const easy = { id: 7100, n: "Récup", t: "VirtualRide", dt: new Date(2026, 10, 2, 18), d: "2026-11-02T18:00:00", mt: 45 * 60, km: 0, np: 120, w: 115, te: 1.2, hr: 115 };
  const hk2 = load({ acts: [big, easy] }); hk2.store.set("planOv:2026-11-02", JSON.stringify({ 0: { t: "vo2r" } })); hk2.clock.t = new Date(2026, 10, 2, 19, 0, 0).getTime();
  const K2 = hk2.Plan._eff(mon, CFGS.six, ctx);
  assert.equal(K2.items[0].bike.t, "rec"); assert.equal(K2.items[0].bike.rest, true); assert.equal(K2.items[0].bike.st, "done", "45 min faites : repos fait, pas « VO2max faite »");
  assert.equal(K2.items[tgt].bike.t, "vo2r", "la VO2max reste déplacée");
  hk2.clock.t = new Date(2026, 10, 3, 9, 0, 0).getTime();
  const K3 = hk2.Plan._eff(mon, CFGS.six, ctx); assert.equal(K3.items[0].bike.t, "rec", "le lendemain, lundi reste un repos");
  assert.equal(K3.items.filter(it => it.bike && it.bike.moved === 0).length, 1, "la clé de lundi n'est déplacée qu'une fois");
  // séance clé course : jamais le lundi qui suit 5 h de vélo le dimanche (jour de repos R4), ni le mardi pour une séance dure (lendemain du repos)
  { const hs = load({ acts: [big], course: COURSE }); hs.store.set("planCfg", JSON.stringify(CFGS.six)); hs.store.set("planSince", '"2026-10-01"');
    hs.clock.t = new Date(2026, 10, 2, 7, 0, 0).getTime(); const kk = hs.Plan._key.week(mon);
    assert.ok(kk && !kk.days.includes("2026-11-02"), "pas le lundi : " + JSON.stringify(kk && kk.days));
    if (TY[kk.t].hard) assert.ok(!kk.days.includes("2026-11-03"), "pas le mardi pour une séance dure : " + JSON.stringify(kk.days)); }
  // séance clé passée à la main (keySkip, 26/11/2026) : plus de séance clé cette semaine, remise possible
  { const hs = load({ acts: [big], course: COURSE }); hs.store.set("planCfg", JSON.stringify(CFGS.six)); hs.store.set("planSince", '"2026-10-01"');
    hs.clock.t = new Date(2026, 10, 2, 7, 0, 0).getTime(); assert.ok(hs.Plan._key.week(mon));
    hs.Plan._skip("2026-11-02", true); assert.equal(hs.Plan._key.week(mon), null, "séance clé passée");
    hs.Plan._skip("2026-11-02", false); assert.ok(hs.Plan._key.week(mon), "séance clé remise"); }
  // grosse journée aujourd'hui (dimanche) : demain lundi n'est pas dans la semaine ; mercredi grosse journée faite → jeudi repos dès mercredi soir
  const wed = { ...big, id: 7002, dt: new Date(2026, 10, 4, 9), d: "2026-11-04T09:00:00" };
  const h3 = load({ acts: [wed] }); h3.clock.t = new Date(2026, 10, 4, 18, 0, 0).getTime();
  const W3 = h3.Plan._eff(mon, CFGS.six, ctx);
  if (W3.items[3].bike) assert.ok(W3.changes.some(x => x.id === "big-3" && /aujourd'hui/.test(x.text)), "jeudi : repos annoncé dès mercredi");
}
// ---- 3.10 quater semaine type déduite des habitudes (24/11/2026 : plus de menu « Mes disponibilités »)
{
  const MON = new Date(2026, 10, 23); let id = 9000;
  const at = (w, d, h, o) => { const dt = new Date(MON); dt.setDate(dt.getDate() - 7 * w + d); dt.setHours(h, 0, 0, 0); return { id: id++, n: "x", t: "Ride", dt, d: `${ymd(dt)}T${pad(h)}:00:00`, mt: 3600, km: 30, ...o }; };
  // 16 semaines : mardi 45 min et jeudi 1 h au home trainer le soir, samedi 2 h et dimanche 4 h dehors ; muscu lundi, mardi, mercredi à 6 h ;
  // semaines 5 et 6 = vacances (rien) ; une seule sortie un lundi (semaine 10)
  const acts = [];
  for (let w = 1; w <= 16; w++) { if (w === 5 || w === 6) continue;
    acts.push(at(w, 1, 18, { t: "VirtualRide", mt: 2700 }), at(w, 3, 18, { t: "VirtualRide", mt: 3600 }), at(w, 5, 9, { mt: 7200 }), at(w, 6, 9, { mt: 4 * 3600 }));
    [0, 1, 2].forEach(d => acts.push(at(w, d, 6, { t: "strength_training", mt: 3000, km: 0 }))); }
  acts.push(at(10, 0, 18, { mt: 3600 }));
  const h = load({ acts }), A = h.Plan._auto(MON, acts);
  same(A.bike, [1, 3, 5, 6], "mardi, jeudi, samedi, dimanche ; le lundi isolé ne compte pas");
  assert.equal(A.weeks, 14, "les 2 semaines de vacances sont ignorées");
  same(A.days.map(x => x.bike), ["none", "mw", "none", "mw", "none", "any", "any"], "MyWhoosh en semaine, au choix le week-end");
  same([A.days[1].dur, A.days[3].dur], [45, 60], "durée médiane en semaine, arrondie au palier supérieur");
  assert.ok(A.days[6].dur >= 240 && A.days[5].dur >= 120, "week-end : 75e centile (dimanche 4 h, samedi 2 h)");
  same(A.days.map(x => x.muscu), [true, true, true, false, false, false, false], "muscu les matins habituels");
  // hystérésis : plus de jeudi depuis 4 semaines (p ≈ 0,48) : il reste, car il était là la semaine d'avant
  const acts2 = acts.filter(a => !(a.t === "VirtualRide" && a.dt.getDay() === 4 && a.dt >= addD(MON, -35)));
  const A2 = h.Plan._auto(MON, acts2);
  assert.ok(A2.p[3] < .5 && A2.p[3] >= .3, "p du jeudi entre 0,3 et 0,5 : " + A2.p[3]); assert.ok(A2.bike.includes(3), "jeudi gardé (hystérésis)");
  // historique trop court : pas de semaine type (le Plan garde le réglage enregistré ou celui par défaut)
  assert.equal(h.Plan._auto(MON, acts.filter(a => a.dt >= addD(MON, -21))), null);
  // sorties de plus de 5 h (01/12/2026) : dimanches de 6 h 30 dehors → 7 h le dimanche ; en semaine, 5 h au plus
  const acts3 = acts.map(a => a.dt.getDay() === 0 && a.t === "Ride" ? { ...a, mt: 6.5 * 3600 } : a.dt.getDay() === 2 && a.t === "VirtualRide" ? { ...a, mt: 7 * 3600 } : a);
  const A3 = load({ acts: acts3 }).Plan._auto(MON, acts3);   // nouveau chargement : le cache est indexé par le nombre d'activités
  assert.equal(A3.days[6].dur, 420, "dimanche : 6 h 30 → palier de 7 h"); assert.equal(A3.days[1].dur, 300, "mardi : 5 h au plus");
  // les réglages d'une semaine utilisent ces jours ; l'objectif et le départ enregistrés restent
  const c = h.Plan._cfgFor(MON); same(c.days.map(x => x.bike), A.days.map(x => x.bike)); assert.ok(c.goal && c.start);
  function addD(d, n) { const t = new Date(d); t.setDate(t.getDate() + n); return t; }
}
// ---- 3.11 jauge de reprise et plannedFor
{
  const mon = (m, d) => new Date(2026, m, d).getTime();
  const gauge = () => ({ resume: true, chronic: 8, advice: [6.4, 10.4], weeks: [{ t: mon(9, 12), km: 3 }, { t: mon(9, 19), km: 5 }, { t: mon(9, 26), km: 20 }, { t: mon(10, 2), km: 4 }, { t: mon(10, 9), km: 6 }] });
  const h = load({ acts: [], course: { _: { GAUGE: { resumeKm: 15 }, gauge } } });
  const rc = RUN_(h).ctx(new Date(2026, 10, 16));
  assert.equal(rc.resume, true); assert.deepEqual(rc.advice, [6.4, 10.4]); assert.equal(rc.ladder, null, "sans reprise.js, pas de palier");
  // palier de reprise.js : null avant le 2 novembre, palier 1 ensuite, plus longue sortie plafonnée (aucune course : 25 min)
  vm.runInContext(read("../reprise.js"), h.ctx);
  assert.equal(RUN_(h).ctx(new Date(2026, 9, 26)).ladder, null, "avant le début de la reprise");
  const lad = RUN_(h).ctx(new Date(2026, 10, 2)).ladder; assert.equal(lad.k, 0); same(lad.durs, [25, 25, 25]); assert.equal(lad.split, true);
  // aperçu d'une semaine à venir : les semaines pas encore finies comptent comme réussies (relu chaque lundi)
  assert.equal(RUN_(h).ctx(new Date(2026, 10, 9)).ladder.k, 1, "horloge au 12/10 : 2e semaine de la reprise = palier 2");
  { const t0 = h.clock.t; h.clock.t = new Date(2026, 10, 4, 12).getTime();
    assert.equal(RUN_(h).ctx(new Date(2026, 10, 2)).ladder.k, 0, "semaine en cours : palier en cours");
    assert.equal(RUN_(h).ctx(new Date(2026, 10, 9)).ladder.k, 1, "semaine suivante, semaine en cours inachevée (0 min) : palier suivant, pas un palier en arrière");
    h.clock.t = new Date(2026, 10, 10, 12).getTime();
    assert.equal(RUN_(h).ctx(new Date(2026, 10, 9)).ladder.k, 0, "une fois la semaine passée et ratée : relue, on reste au palier 1");
    h.clock.t = t0; }
  const r2 = RUN_(load({ acts: [] })).ctx(new Date(2026, 10, 2)); assert.equal(r2.resume, false); assert.equal(r2.advice, null); assert.equal(r2.pace, 300, "allure seuil de repli");
  function RUN_(x) { return x.Plan._run; }
  // plannedFor : course seule, vélo seul, les deux
  const c = cfgRun(CFGS.cinq, { 0: ["alt"], 2: ["add"], 4: ["add"] }, 3, "entretien"); h.store.set("planCfg", JSON.stringify(c)); h.store.set("planSince", '"2026-10-01"');
  h.clock.t = new Date(2026, 10, 1, 12, 0, 0).getTime(); RUN_(h).setRc(c);   // dimanche : valable dès le lundi 2 novembre
  h.clock.t = new Date(2026, 10, 3, 12, 0, 0).getTime();
  // depuis le 24/11/2026 le Plan ne place plus de courses (plus de jours de course) : les réglages course ne donnent rien…
  const none = [0, 1, 2, 3, 4, 5, 6].map(d => h.Plan.plannedFor(`2026-11-0${2 + d}`, "run"));
  assert.ok(none.every(x => !x), "plus aucune course placée par les réglages");
  // … seule une course ajoutée à la main (+ course) apparaît : lundi (vélo) et vendredi (pas de vélo)
  h.store.set("planOv:2026-11-02", JSON.stringify({ 0: { run: { t: "rfoot", dur: 40 } }, 4: { run: { t: "rthr", dur: 45 } } }));
  const days = [0, 1, 2, 3, 4, 5, 6].map(d => { const k = `2026-11-0${2 + d}`; return { d, any: h.Plan.plannedFor(k), run: h.Plan.plannedFor(k, "run"), bike: h.Plan.plannedFor(k, "bike") }; });
  assert.ok(days.some(x => x.run), "plannedFor(…, 'run') renvoie la course du jour");
  days.forEach(x => { assert.equal(!!x.run, !!(x.any && (x.any.sport === "run" || x.any.run)), "plannedFor sans argument voit aussi la course"); if (x.bike) assert.notEqual(x.bike.sport, "run"); });
  const runOnly = days.find(x => x.run && !x.bike); assert.ok(runOnly, "un jour avec course seule"); assert.equal(runOnly.any.sport, "run"); assert.equal(P.isKey(runOnly.any.t), false); assert.ok(runOnly.any.w && runOnly.any.label);
  const both = days.find(x => x.run && x.bike); if (both) assert.ok(both.any.run && both.any.t === both.bike.t, "vélo + course le même jour : la course est dans `.run`");
}
console.log("ok plan (course) : modes, volumes, plafonds, placement, liens validés, réglages à partir du lundi suivant, courses faites");

// ---- 3.12 synchro : chaque écriture du Plan dans le localStorage prévient plansync.js (sans lui, rien ne change)
{
  const h = load(), seen = []; h.win.PlanSync = { touch: () => seen.push(1) };
  h.Plan._run.setRc(cfgRun(CFGS.cinq, { 0: ["alt", 45] }, 2, "auto"));
  assert.ok(seen.length >= 1, "store2.set appelle PlanSync.touch");
  const h2 = load(); h2.Plan._run.setRc(cfgRun(CFGS.cinq, { 0: ["alt", 45] }, 2, "auto"));   // pas de PlanSync : aucune erreur
  console.log("ok plan (synchro) : le crochet PlanSync.touch est appelé, et facultatif");
}

// ======================================================================= 4. ajustements quotidiens de la course (étape 5b)
// Semaine de référence (lundi 2 novembre, config « cinq ») avec course lundi « à la place », mardi « en plus », jeudi et vendredi « à la place »,
// 3 courses en progression : lun Seuil course 40 min (à la place), mar footing 40 min (midi), mer VO2 vélo (clé), jeu Legs + endurance,
// ven sortie longue course 50 min, sam sweet spot, dim sortie longue vélo.
{
  const MON = new Date(2026, 10, 2), C5 = cfgRun(CFGS.cinq, { 0: ["alt"], 1: ["add"], 3: ["alt"], 4: ["alt"] }, 3, "progression");
  const FORM5 = { ctl: 150, atl: 140, tsb: 10, lastHard: 3, km7: 120, h7: 6, n7: 4, c7: 0 };
  const runAct = (d, h, o = {}) => ({ id: 700 + d * 10 + h, n: "Course", t: "running", dt: new Date(2026, 10, 2 + d, h, 0, 0), d: `2026-11-0${2 + d}T${pad(h)}:00:00`, mt: 3600, km: 9, m: 9000, hr: 140, ...o });
  // eff(jour, heure, options) : semaine ajustée à cet instant
  const setup = (acts = []) => { const h = load({ acts, course: COURSE }); h.store.set("runThrPace", "232"); return h; };
  const eff = (h, d, hr, o = {}) => { h.clock.t = new Date(2026, 10, 2 + d, hr, 0, 0).getTime();
    return h.Plan._eff(MON, C5, { form: FORM5, ready: { today: 80, last: 80, avg3: 78, ...(o.ready || {}) }, prev: PREV[0], rc: h.Plan._run.cfg(C5), run: runCtx({ prevMin: 120, ...(o.run || {}) }) }); };
  const runs = W => W.items.map(it => it.run ? `${it.run.t}/${it.run.dur}${it.run.st !== "plan" ? "/" + it.run.st : ""}` : "-").join(" ");
  const ids = W => W.changes.map(x => x.id);
  const W0 = eff(setup(), 0, 8);
  assert.equal(runs(W0), "rthr/40 rfoot/40 - - rlong/50 - -", "semaine de référence");
  assert.deepEqual([W0.items[2].bike.t, W0.items[3].muscu.s, W0.items[6].bike.t], ["vo2r", "legs", "long"]);
  assert.equal(W0.changes.length, 0, "lundi matin, rien à ajuster");

  // ---- 4.1 course ratée → replacée au prochain jour possible, sinon abandonnée (une ligne)
  {
    const h = setup(), W = eff(h, 2, 10);   // mercredi 10 h : lundi et mardi non faits
    assert.equal(W.items[0].run.st, "missed"); assert.equal(W.items[1].run.st, "missed");
    // le seuil de lundi : jeudi est un jour de jambes (jour dur : footing seulement), vendredi a déjà une course, samedi et dimanche ne sont pas cochés
    assert.equal(W.items[0].run.movedTo, undefined);
    assert.ok(W.changes.some(x => x.id === null && /^« Seuil course » de lundi non faite : aucun jour de course possible d'ici dimanche/.test(x.text)), W.changes.map(x => x.text).join(" | "));
    // le footing de mardi : jeudi, en footing court et très facile, en plus de la séance du jour (règle de la 5a)
    const th = W.items[3].run;
    assert.ok(th && th.t === "rfoot" && th.cool && th.slot === "add" && th.dur <= 30 && th.moved === 1, JSON.stringify(th));
    assert.equal(W.items[3].bike.t, "end", "le vélo de jeudi reste"); assert.equal(W.items[1].run.movedTo, 3);
    assert.ok(ids(W).includes("rmove-1"));
    // annulable
    h.store.set("planUndo:2026-11-02", JSON.stringify(["rmove-1"]));
    const U = eff(h, 2, 10); assert.equal(U.items[3].run, undefined, "annulé : rien n'est replacé"); assert.equal(U.items[1].run.movedTo, undefined);
    // une seule course (lundi) et vendredi coché « à la place », libre : la course ratée y va
    const C6 = cfgRun(CFGS.cinq, { 0: ["alt"], 4: ["alt"] }, 1, "entretien");
    const h6 = setup(); h6.clock.t = new Date(2026, 10, 4, 10).getTime();
    const W6 = h6.Plan._eff(MON, C6, { form: FORM5, ready: { today: 80, last: 80, avg3: 78 }, prev: PREV[0], rc: h6.Plan._run.cfg(C6), run: runCtx({ prevMin: 120 }) });
    const moved = W6.items.find(it => it.run && it.run.moved != null);
    assert.equal(runs(W6), "rfoot/60/missed - - - rfoot/60 - -"); assert.equal(W6.items[4].run.moved, 0); assert.equal(W6.items[4].run.slot, "alt");
    assert.ok(moved, "la course ratée de lundi trouve un jour : " + runs(W6)); { assert.ok(moved.day >= 2 && moved.day !== 3, "jamais un jour non coché"); if (TY[moved.run.t].hard) for (const e of [moved.day - 1, moved.day + 1]) { const n = W6.items[e]; if (n) assert.ok(!(n.muscu && n.muscu.s === "legs") && !(n.bike && (TY[n.bike.t].hard || n.bike.t === "long")), "séance dure : jamais collée à un jour dur"); } }
    // une course faite un autre jour compense : rien n'est replacé
    const hc = setup([runAct(2, 7)]), Wc = eff(hc, 2, 10);
    assert.ok(Wc.items[2].extra.some(a => a.t === "running"), "course de mercredi : en plus");
    assert.ok(ids(Wc).includes("rmove-1") && !Wc.changes.some(x => /de lundi/.test(x.text)), "2 non faites, 1 faite en plus : il en manque une seule, la plus récente est replacée");
    const hd = setup([runAct(0, 18), runAct(2, 7)]), Wd = eff(hd, 2, 10);
    assert.equal(Wd.items[0].run.st, "done"); assert.ok(!Wd.changes.some(x => /non faite/.test(x.text) && /course|Footing/.test(x.text)), "lundi fait, mardi raté, mercredi couru en plus : le compte y est, rien à replacer : " + JSON.stringify(Wd.changes));
  }
  // ---- 4.2 récupération basse : course dure → footing ; très basse : course → repos
  {
    let h = setup(), W = eff(h, 0, 8, { ready: { today: 40 } });
    assert.equal(W.items[0].run.t, "rfoot"); assert.equal(W.items[0].run.changed, true); assert.equal(W.items[0].run.dur, 40, "même durée");
    assert.ok(W.changes.some(x => x.id === "rready-2026-11-02" && /« Seuil course » remplacée par un footing facile de 40 min/.test(x.text)));
    h.store.set("planUndo:2026-11-02", JSON.stringify(["rready-2026-11-02"])); assert.equal(eff(h, 0, 8, { ready: { today: 40 } }).items[0].run.t, "rthr", "annulable");
    W = eff(setup(), 0, 8, { ready: { today: 30 } });
    assert.equal(W.items[0].run, null, "récup < 35 : repos"); assert.ok(ids(W).includes("rrest-2026-11-02"));
    W = eff(setup(), 4, 8, { ready: { today: 40 } }); assert.equal(W.items[4].run.t, "rlong", "récup 40, course facile : rien ne change");
    W = eff(setup(), 4, 8, { ready: { today: 34 } }); assert.equal(W.items[4].run, null, "récup 34 : même la course facile passe en repos");
    W = eff(setup(), 0, 8, { ready: { today: 45 } }); assert.equal(W.items[0].run.t, "rthr", "45 : pas basse (même seuil que le vélo)");
    W = eff(setup(), 0, 8, { ready: { today: null } }); assert.equal(W.items[0].run.t, "rthr", "pas de récup du jour : rien");
  }
  // ---- 4.3 course dure non prévue faite la veille → la séance clé vélo du jour est déplacée (comme R3)
  {
    const RUN = setup().Plan._run;   // allure seuil 3:52/km (runThrPace)
    assert.equal(RUN.hard(runAct(0, 12, { m: 14000 }), 232), true, "3,9 m/s sur 1 h : plus de 85 % de la vitesse seuil (4,31 m/s)");
    assert.equal(RUN.hard(runAct(0, 12, { m: 14000, mt: 1140, km: 4.4 }), 232) , false, "19 min : trop court (rTSS 17)");
    assert.equal(RUN.hard(runAct(0, 12), 232), false, "2,5 m/s : footing");
    assert.equal(RUN.hard(runAct(0, 12, { mt: 7800, m: 20000, km: 20 }), 232), true, "2 h 10 lente : rTSS > 60");
    assert.equal(RUN.hard({ ...runAct(0, 12, { m: 14000 }), t: "Ride" }, 232), false, "le vélo n'est pas concerné ici");
    const hard = runAct(1, 18, { m: 14000, km: 14 });
    let h = setup([hard]), W = eff(h, 2, 8);
    assert.equal(W.items[1].run.st, "done", "la course de mardi est faite (c'était un footing prévu)");
    assert.notEqual(W.items[2].bike.t, "vo2r"); assert.ok(W.items[2].bike.changed);
    const ch = W.changes.find(x => x.id === "radj-2"); assert.ok(ch && /^Course intense imprévue mardi : VO2max 30\/15 remplacée par de l.endurance/.test(ch.text), JSON.stringify(W.changes));
    const tgt = W.items.find(it => it.bike && it.bike.moved === 2);
    if (tgt) assert.equal(tgt.bike.t, "vo2r"); else assert.equal(W.items[2].bike.t, "end");
    h.store.set("planUndo:2026-11-02", JSON.stringify(["radj-2"])); assert.equal(eff(h, 2, 8).items[2].bike.t, "vo2r", "annulable");
    // footing la veille : rien ; course dure PRÉVUE la veille : rien
    assert.equal(eff(setup([runAct(1, 18)]), 2, 8).items[2].bike.t, "vo2r");
    h = setup([hard]); eff(h, 2, 8); const k = "planWk:2026-11-02", base = JSON.parse(h.store.get(k)); base.items[1].run.t = "rthr"; h.store.set(k, JSON.stringify(base));
    assert.equal(eff(h, 2, 8).items[2].bike.t, "vo2r", "séance dure prévue : déjà comptée dans le plan");
    // sans aucun jour de course réglé : jamais (garde-fou n°1)
    const h0 = load({ acts: [hard], course: COURSE }); h0.store.set("runThrPace", "232"); h0.clock.t = new Date(2026, 10, 4, 8).getTime();
    const W0b = h0.Plan._eff(MON, CFGS.cinq, { form: FORM5, ready: { today: 80, last: 80, avg3: 78 }, prev: PREV[0] }); assert.ok(!W0b.changes.some(x => /^r/.test(x.id || "")));
  }
  // ---- 4.4 jauge de reprise en « risque élevé » → courses restantes réduites à des footings de 20 min
  {
    let h = setup(), W = eff(h, 1, 8, { run: { zone: 3, ratio: 1.62 } });
    assert.equal(runs(W), "rthr/40/missed rfoot/20 - - rfoot/20 - -");
    assert.ok(W.items[1].run.changed && W.items[4].run.changed);
    const ch = W.changes.find(x => x.id === "rgauge"); assert.ok(ch && /^Jauge de reprise à 1[.,]6\d* \(risque élevé au-delà de 1,5/.test(ch.text) && /les 2 courses restantes passent en footings de 20 min/.test(ch.text), ch && ch.text);
    h.store.set("planUndo:2026-11-02", JSON.stringify(["rgauge"])); assert.equal(runs(eff(h, 1, 8, { run: { zone: 3, ratio: 1.62 } })), "rthr/40/missed rfoot/40 - - rlong/50 - -", "annulable");
    for (const z of [0, 1, 2, null]) assert.equal(eff(setup(), 1, 8, { run: { zone: z, ratio: 1.4 } }).changes.filter(x => x.id === "rgauge").length, 0, `zone ${z} : rien`);
    // course réglée à la main (durée choisie dans le Plan) : la jauge ne la ramène pas à 20 min
    h = setup(); h.store.set("planOv:2026-11-02", JSON.stringify({ 4: { run: { t: "rfoot", dur: 45 } } }));
    W = eff(h, 1, 8, { run: { zone: 3, ratio: 1.62 } });
    assert.equal(runs(W), "rthr/40/missed rfoot/20 - - rfoot/45 - -", "vendredi réglé à 45 min : gardé");
    assert.ok(/la course restante passe en footing de 20 min/.test(W.changes.find(x => x.id === "rgauge").text));
    // semaine passée : pas d'ajustement (la jauge est celle d'aujourd'hui)
    h = setup(); h.clock.t = new Date(2026, 10, 12, 8).getTime();
    const Wp = h.Plan._eff(MON, C5, { form: FORM5, ready: { today: 30, last: 30, avg3: 30 }, prev: PREV[0], rc: h.Plan._run.cfg(C5), run: runCtx({ prevMin: 120, zone: 3, ratio: 2 }) });
    assert.ok(!Wp.changes.some(x => ["rgauge", "rrest-2026-11-12"].includes(x.id)));
  }
  // des jours cochés tous durs gardent des footings très faciles en reprise (avant le 13/10/2026, avec les lignes droites, ils en gardaient 0)
  {
    const items = week([[KEY], [LONG], [E60, "legs"], [null], [null], [null], [null]]);
    const info = place(items, rcOf({ 0: ["add"], 1: ["alt"], 2: ["add"] }, 3, "reprise"), { run: { prevMin: 0, under: 4 } });
    assert.equal(info.n, 2, info.notes.join(" | ")); assert.ok(items.filter(i => i.run).every(i => i.run.t === "rfoot" && i.run.cool));
  }
  // course à la main (planOv) : n'importe quel jour, même avec Legs et vélo, tout de suite, sans règle de placement ; retirée ; sans jour de course coché
  {
    const h = setup(); h.store.set("planOv:2026-11-02", JSON.stringify({ 3: { run: { t: "rvo2", dur: 45 } }, 4: { run: 0 }, 2: { run: { t: "rfoot", dur: 999 } } }));
    const W = eff(h, 0, 8);
    assert.equal(runs(W), "rthr/40 rfoot/40 - rvo2/45 - - -", "jeudi (Legs + endurance) : course ajoutée ; vendredi : retirée ; durée hors liste ignorée");
    { const h3 = setup(); h3.store.set("planOv:2026-11-02", JSON.stringify({ 3: { run: { t: "rtempo", dur: 35 } } })); assert.equal(eff(h3, 0, 8).items[3].run.t, "rtempo", "durée générée hors menu (35 min) : le changement de type est gardé"); }
    assert.ok(W.items[3].run.own && W.items[3].run.added && W.items[3].run.slot === "add" && W.items[3].bike && W.items[3].muscu, "vélo et muscu gardés");
    const h2 = load({ course: COURSE }); h2.store.set("planOv:2026-11-02", JSON.stringify({ 5: { run: { t: "rfoot", dur: 30 } } })); h2.clock.t = new Date(2026, 10, 2, 8).getTime();
    const W2 = h2.Plan._eff(MON, CFGS.cinq, { form: FORM5, ready: { today: 80, last: 80, avg3: 78 }, prev: PREV[0] });
    assert.equal(W2.items[5].run.t, "rfoot", "sans aucun jour de course coché, une course ajoutée à la main apparaît"); assert.equal(W2.items.filter(i => i.run).length, 1);
  }
  console.log("ok plan (course 5b) : course ratée replacée ou abandonnée, récup basse, course dure imprévue la veille, jauge en risque élevé, chacun annulable");
}

// ---- 6. Muscu changée à la main avant la séance (planOv[jour].m) : gardée, le reste de la semaine se recalcule autour
{
  const h = load(), cfg = CFGS.trois, mon = monday(1), s = { ...SIT.frais, prev: PREV[0] };
  const g0 = h.Plan._gen(mon, cfg, s), mus = a => a.map(x => x || "-").join(" ");
  const legs0 = g0.items.findIndex(x => x.muscu === "legs"), tgt = g0.items.findIndex(x => x.muscu && x.muscu !== "legs");
  const g1 = h.Plan._gen(mon, cfg, { ...s, mfix: { [tgt]: "legs" } });
  assert.equal(g1.items[tgt].muscu, "legs", "Legs choisie à la main : gardée ce jour-là");
  assert.ok(g1.items[tgt].mown, "séance marquée « choisie »");
  assert.equal(g1.items.filter(x => x.muscu === "legs").length, 1, "pas de deuxième Legs dans la semaine");
  assert.equal(g1.items.filter(x => x.muscu).length, g0.items.filter(x => x.muscu).length, "même nombre de séances de muscu");
  const key = d => g1.items[d] && g1.items[d].bike && h.Plan.isKey(g1.items[d].bike.t);
  assert.ok(!key(tgt) && !key(tgt + 1), "pas de séance clé le jour des jambes ni le lendemain : le vélo s'est recalculé");
  assert.notEqual(legs0, tgt);
  // par l'effectif : planOv[jour].m relance la génération (semaine à venir), et sans choix rien ne change
  const W0 = h.Plan._eff(mon, cfg, s), dk = ymd(mon);
  h.store.set("planOv:" + dk, JSON.stringify({ [tgt]: { m: "legs" } }));
  const W1 = h.Plan._eff(mon, cfg, s);
  assert.equal(W1.items[tgt].muscu.s, "legs"); assert.ok(W1.items[tgt].muscu.own);
  h.store.set("planOv:" + dk, JSON.stringify({ [tgt]: { m: "zzz" } }));
  assert.equal(mus(h.Plan._eff(mon, cfg, s).items.map(x => x.muscu && x.muscu.s)), mus(W0.items.map(x => x.muscu && x.muscu.s)), "valeur inconnue ignorée");
  // un matin sans muscu prévue (même non coché) : Upper ajoutée ; « Pas de muscu » : le matin est vidé
  const free = g0.items.findIndex(x => !x.muscu), g2 = h.Plan._gen(mon, cfg, { ...s, mfix: { [free]: "upper" } });
  assert.equal(g2.items[free].muscu, "upper", "Upper ajoutée un matin sans muscu");
  assert.equal(g2.items.filter(x => x.muscu === "upper").length, 1, "une seule Upper");
  const busy = g0.items.findIndex(x => x.muscu), g3 = h.Plan._gen(mon, cfg, { ...s, mfix: { [busy]: "none" } });
  assert.ok(!g3.items[busy].muscu && g3.items[busy].mnone, "« Pas de muscu » : matin vidé");
  const c6 = { ...CFGS.cinq, days: CFGS.cinq.days.map(d => ({ ...d })) }, nm = c6.days.findIndex(d => !d.muscu);
  assert.equal(h.Plan._gen(mon, c6, { ...s, mfix: { [nm]: "upper" } }).items[nm].muscu, "upper", "même un matin non coché dans les dispos");
  // jambes faites (étiquette Legs) un matin de séance clé, sans qu'elles soient prévues ce jour-là → clé décalée ou remplacée, rien de dur le lendemain
  {
    const MON = new Date(2026, 10, 2), cfgL = CFGS.cinq, ctxL = { form: SIT.frais.form, ready: SIT.frais.ready, prev: PREV[0] };
    const hb = load(); hb.clock.t = new Date(2026, 10, 2, 5).getTime(); const Wb = hb.Plan._eff(MON, cfgL, ctxL);
    const k = Wb.items.findIndex(it => it.bike && h.Plan.isKey(it.bike.t) && it.bike.t !== "grp" && !(it.muscu && it.muscu.s === "legs"));
    const act = { id: 9901, n: "Musculation", t: "strength_training", dt: new Date(2026, 10, 2 + k, 6, 20), d: `2026-11-0${2 + k}T06:20:00`, mt: 900, km: 0, np: 0, w: 0, te: 0, hr: 70 };
    const hl = load({ acts: [act] }); hl.store.set("muscuLbl", JSON.stringify({ 9901: "legs" })); hl.store.set("planWk:2026-11-02", hb.store.get("planWk:2026-11-02"));
    hl.clock.t = new Date(2026, 10, 2 + k, 10).getTime();
    const WL = hl.Plan._eff(MON, cfgL, ctxL), key = d => WL.items[d] && WL.items[d].bike && WL.items[d].bike.st === "plan" && hl.Plan.isKey(WL.items[d].bike.t);
    assert.equal(WL.items[k].muscu.s, "legs"); assert.equal(WL.items[k].bike.t, "rec", "récupération le soir des jambes");
    assert.ok(!key(k) && !key(k + 1), "pas de séance clé le jour des jambes ni le lendemain");
    assert.ok(WL.changes.some(c => c.id === `legs-${k}`), WL.changes.map(c => c.text).join(" | "));
    hl.store.set("planUndo:2026-11-02", JSON.stringify([`legs-${k}`, `legs-${k + 1}`]));
    assert.equal(hl.Plan._eff(MON, cfgL, ctxL).items[k].bike.t, Wb.items[k].bike.t, "annulable");
  }
  console.log("ok plan (muscu choisie) : gardée, pas de doublon, vélo recalculé autour, valeur inconnue ignorée");
}

// ---- 7. pas de muscu le matin qui suit une grosse journée (Récup, « Après une grosse journée », 10/11/2026)
{
  const { Plan } = load({ acts: [] }), c = Plan._cfg(), s = SIT.frais, mon = monday(1);
  const calm = Plan._gen(mon, c, { ...s, prev: PREV[0] }), big = Plan._gen(mon, c, { ...s, prev: { hardSun: true } });
  assert.ok(calm.items[0].muscu, "sans gros dimanche : muscu le lundi matin (config par défaut)");
  assert.equal(big.items[0].muscu, null, "gros dimanche : pas de muscu le lundi matin, déplacée");
  assert.equal(big.items.filter(i => i.muscu).length, calm.items.filter(i => i.muscu).length, "même nombre de séances de muscu");
  // seulement 4 matins possibles : la muscu reste (on ne retire jamais une séance)
  const g = Plan._gen(mon, CFGS.groupe, { ...s, prev: { hardSun: true } });
  assert.equal(g.items.filter(i => i.muscu).length, 4, "4 matins pour 4 séances : rien n'est retiré");
  console.log("ok plan (lendemain de grosse journée) : muscu déplacée quand c'est possible, jamais retirée");
}

// ---- 8. séance faite autre que prévue (planOv[jour].ft / fk, 21/11/2026) : type et palier changés, durée de la sortie faite, ajustements inchangés
{
  const MON = new Date(2026, 10, 2), cfg = CFGS.cinq, ctx = { form: SIT.frais.form, ready: SIT.frais.ready, prev: PREV[0] };
  const hb = load(); hb.clock.t = new Date(2026, 10, 2, 5).getTime(); const Wb = hb.Plan._eff(MON, cfg, ctx);
  const d = Wb.items.findIndex(it => it.bike && !hb.Plan.isKey(it.bike.t) && it.bike.t !== "long");
  const ride = { id: 9911, n: "MyWhoosh", t: "VirtualRide", dt: new Date(2026, 10, 2 + d, 18), d: `2026-11-0${2 + d}T18:00:00`, mt: 3720, km: 0, np: 210, w: 200, te: 3, hr: 150 };
  const h = load({ acts: [ride] }); h.store.set("planWk:2026-11-02", hb.store.get("planWk:2026-11-02")); h.clock.t = new Date(2026, 10, 2 + d, 21).getTime();
  const W0 = h.Plan._eff(MON, cfg, ctx);
  assert.equal(W0.items[d].bike.st, "done");
  h.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { ft: "ss" } }));
  const W1 = h.Plan._eff(MON, cfg, ctx), b = W1.items[d].bike;
  assert.equal(b.t, "ss"); assert.ok(b.relab); assert.equal(b.dur, 60, "durée = celle de la sortie (62 min → 60)"); assert.equal(b.k, undefined, "palier : celui du suivi");
  same(W1.changes, W0.changes, "les ajustements ne voient pas le changement");
  same(W1.items.filter((_, i) => i !== d).map(it => it.bike && it.bike.t), W0.items.filter((_, i) => i !== d).map(it => it.bike && it.bike.t), "le reste de la semaine ne bouge pas");
  h.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { ft: "ss", fk: 2 } })); assert.equal(h.Plan._eff(MON, cfg, ctx).items[d].bike.k, 2, "palier choisi");
  h.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { ft: "ss", fk: 99 } })); assert.equal(h.Plan._eff(MON, cfg, ctx).items[d].bike.k, undefined, "palier hors liste ignoré");
  h.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { ft: "rfoot" } })); assert.equal(h.Plan._eff(MON, cfg, ctx).items[d].bike.t, W0.items[d].bike.t, "type de course ignoré");
  h.clock.t = new Date(2026, 10, 2 + d, 10).getTime(); h.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { ft: "ss" } }));
  const h2 = load(); h2.store.set("planWk:2026-11-02", hb.store.get("planWk:2026-11-02")); h2.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { ft: "ss" } })); h2.clock.t = new Date(2026, 10, 2 + d, 10).getTime();
  assert.equal(h2.Plan._eff(MON, cfg, ctx).items[d].bike.t, W0.items[d].bike.t, "séance pas encore faite : ft sans effet");
  console.log("ok plan (séance faite autre que prévue) : type, palier, durée, reste de la semaine inchangé");
}
// ---- 9. séance vélo supprimée à la main (planOv[jour].bike = 0, 26/11/2026) : jour en repos vélo, sortie faite quand même = « en plus », remise possible
{
  const MON = new Date(2026, 10, 2), cfg = CFGS.cinq, ctx = { form: SIT.frais.form, ready: SIT.frais.ready, prev: PREV[0] };
  const h = load(); h.clock.t = new Date(2026, 10, 2, 5).getTime(); const W0 = h.Plan._eff(MON, cfg, ctx);
  const d = W0.items.findIndex(it => it.bike);
  h.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { bike: 0 } }));
  const W1 = h.Plan._eff(MON, cfg, ctx);
  assert.equal(W1.items[d].bike, null, "séance retirée"); assert.ok(W1.items[d].bikeOff);
  same(W1.items.filter((_, i) => i !== d).map(it => it.bike && it.bike.t), W0.items.filter((_, i) => i !== d).map(it => it.bike && it.bike.t), "le reste de la semaine ne bouge pas");
  const ride = { id: 9912, n: "Sortie", t: "Ride", dt: new Date(2026, 10, 2 + d, 18), d: `2026-11-0${2 + d}T18:00:00`, mt: 3600, km: 30, np: 180, w: 170, te: 2.5, hr: 140 };
  const h2 = load({ acts: [ride] }); h2.store.set("planWk:2026-11-02", h.store.get("planWk:2026-11-02")); h2.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { bike: 0 } })); h2.clock.t = new Date(2026, 10, 2 + d, 21).getTime();
  const W2 = h2.Plan._eff(MON, cfg, ctx); assert.equal(W2.items[d].bike, null); assert.equal(W2.items[d].extra.length, 1, "sortie faite quand même : en plus");
  h.store.set("planOv:2026-11-02", JSON.stringify({})); assert.equal(h.Plan._eff(MON, cfg, ctx).items[d].bike.t, W0.items[d].bike.t, "remise");
  console.log("ok plan (séance vélo supprimée) : repos vélo, reste inchangé, sortie faite en plus, remise");
}
// ---- 10. séance vélo ajoutée un jour sans vélo (planOv[jour].bike = {}, 26/11/2026) : endurance 1 h par défaut, type changeable, jamais bloquée par R4
{
  const MON = new Date(2026, 10, 2), cfg = CFGS.cinq, ctx = { form: SIT.frais.form, ready: SIT.frais.ready, prev: PREV[0] };
  const h = load(); h.clock.t = new Date(2026, 10, 2, 5).getTime(); const W0 = h.Plan._eff(MON, cfg, ctx);
  const d = W0.items.findIndex(it => !it.bike); assert.ok(d >= 0, "un jour sans vélo");
  h.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { bike: {} } }));
  const b = h.Plan._eff(MON, cfg, ctx).items[d].bike; assert.ok(b && b.added && b.t === "end" && b.dur === 60);
  h.store.set("planOv:2026-11-02", JSON.stringify({ [d]: { bike: {}, t: "ss", dur: 90 } }));
  const b2 = h.Plan._eff(MON, cfg, ctx).items[d].bike; assert.equal(b2.t, "ss"); assert.equal(b2.dur, 90);
  same(h.Plan._eff(MON, cfg, ctx).items.filter((_, i) => i !== d).map(it => it.bike && it.bike.t), W0.items.filter((_, i) => i !== d).map(it => it.bike && it.bike.t), "le reste de la semaine ne bouge pas");
  // lendemain d'une grosse journée (R4) : la séance ajoutée reste telle quelle
  const dd = W0.items.findIndex((it, i) => i >= 1 && !it.bike); assert.ok(dd >= 1, "un jour sans vélo après lundi"); const prev = new Date(2026, 10, 1 + dd, 9);
  const big = { id: 9913, n: "Grosse sortie", t: "Ride", dt: prev, d: `2026-11-0${1 + dd}T09:00:00`, mt: 5 * 3600, km: 140, np: 180, w: 170, te: 3, hr: 140 };
  const h2 = load({ acts: [big] }); h2.clock.t = new Date(2026, 10, 1 + dd, 20).getTime();
  h2.store.set("planOv:2026-11-02", JSON.stringify({ [dd]: { bike: {}, t: "ss" } }));
  const b3 = h2.Plan._eff(MON, cfg, ctx).items[dd].bike; assert.equal(b3.t, "ss", "R4 ne bloque pas une séance ajoutée"); assert.ok(!b3.rest);
  console.log("ok plan (séance vélo ajoutée) : par défaut, type changeable, reste inchangé, pas de repos imposé");
}
// ---- 11. courses proposées par le Plan (runPlan, 14/12/2026 : « les CAP ne se mettent pas sur la semaine en fonction de ma forme ») :
// sorties du palier et séance clé placées chaque jour selon la forme du matin, le vélo prévu ou fait, la muscu, et ce qui est déjà couru
{
  const MON = new Date(2026, 11, 14), MK = "2026-12-14", LAD = [[25, 25, 30], [25, 30, 35], [30, 30, 40], [25, 25, 30], [25, 25, 30, 40], [25, 30, 35, 45]];
  let id = 9500; const run = (dt, min, n = "Footing") => ({ id: id++, n, t: "running", dt, d: `${ymd(dt)}T${pad(dt.getHours())}:00:00`, mt: min * 60, m: min * 60 / 360 * 1000, km: min / 6, te: 2.5, hr: 140 });
  // reprise suivie à la lettre du 2 novembre au 13 décembre (palier 1 à 6 réussis) : semaine du 14 décembre = palier 7, séance clé seuil
  const hist = LAD.flatMap((L, w) => L.map((m, i) => run(new Date(2026, 10, 2 + 7 * w + [0, 2, 4, 6][i], 12), m)));
  const H = (acts = [], at = [0, 8]) => { const h = load({ acts: [...hist, ...acts], course: COURSE }); vm.runInContext(read("../reprise.js"), h.ctx); h.ctx.Reprise = h.win.Reprise;
    h.store.set("runThrPace", "266"); h.store.set("planSince", '"2026-10-01"'); h.clock.t = new Date(2026, 11, 14 + at[0], at[1]).getTime(); return h; };
  const ctxP = (o = {}) => ({ ...SIT.frais, prev: PREV[0], rc: null, noRuns: true, sugRuns: true, night: null, ...o });
  const eff = (h, cfg = CFGS.six, o) => h.Plan._eff(MON, cfg, ctxP(o));
  const sug = W => W.items.filter(it => it.run && it.run.sug);
  // la base : palier 7 (seuil), 4 sorties dont la séance clé, pas deux jours de course de suite
  const W0 = eff(H()), R0 = W0.runPlan;
  assert.ok(R0 && R0.L && R0.L.k === 6 && R0.split, "palier 7 de la reprise : " + JSON.stringify(R0 && R0.L));
  assert.equal(R0.key.base, "rthr"); assert.ok(R0.key.d != null, "séance clé placée");
  assert.equal(sug(W0).length + R0.unplaced.length, 4, "4 sorties : placées ou signalées");
  assert.equal(eff(H(), CFGS.six, { sugRuns: false }).runPlan, undefined, "sans sugRuns (tests du moteur vélo) : rien");
  // 1. forme du matin : récup < 45 ou VFC basse → pas de séance clé aujourd'hui ; récup < 35 → pas de course du tout
  for (const [o, re] of [[{ ready: { today: 40, last: 40, avg3: 50 } }, /récup à 40\/100/], [{ night: { hrv: 70, hrvLo: 87, hrvUp: 111 } }, /VFC à 70 ms, sous ta zone normale de 87 à 111 ms/]]) {
    const W = eff(H(), CFGS.cinq, o), R = W.runPlan;
    assert.notEqual(R.key.d, 0, "pas de séance clé ce matin"); assert.ok(R.gate.hard);
    assert.equal(R.todayNo, "pas de séance clé"); assert.match(R.todayWhy, re);
    if (W.items[0].run) { assert.equal(W.items[0].run.t, "rfoot"); assert.equal(W.items[0].run.dur, Math.min(...sug(W).filter(it => !it.run.key).map(it => it.run.dur)), "footing le plus court"); }
  }
  { const W = eff(H(), CFGS.cinq, { ready: { today: 30, last: 30, avg3: 40 } }), R = W.runPlan;
    assert.ok(!W.items[0].run, "récup à 30 : pas de course"); assert.equal(R.todayNo, "pas de course"); }
  { const R = eff(H(), CFGS.cinq, { ready: { today: 30, last: 30, avg3: 40 } }), R2 = eff(H([], [1, 8]), CFGS.cinq, { ready: { today: 30, last: 30, avg3: 40 } });
    assert.ok(R.runPlan.gate.rest && R2.runPlan.gate.rest); }
  // 2. lendemain d'une grosse journée (4 h 30 de vélo dimanche, le cas du 14/12/2026) : ni course lundi, ni séance dure mardi
  { const big = { id: 9900, n: "Grosse sortie", t: "Ride", dt: new Date(2026, 11, 13, 9), d: "2026-12-13T09:00:00", mt: 4.5 * 3600, km: 126, np: 185, w: 175, te: 3.5, hr: 140 };
    const W = eff(H([big]), CFGS.six), R = W.runPlan;
    assert.ok(!W.items[0].run, "pas de course lundi : " + JSON.stringify(W.items[0].run));
    assert.ok(R.key.d !== 0 && R.key.d !== 1, "séance clé ni lundi ni mardi : " + R.key.d);
    assert.equal(R.todayNo, "pas de séance clé"); assert.match(R.todayWhy, /lendemain d'une grosse journée/); }
  // 3. règles, sur 4 semaines types × 7 jours × matin et soir
  let n = 0;
  for (const [cn, cfg] of Object.entries(CFGS)) for (let d = 0; d < 7; d++) for (const hh of [8, 21]) {
    const W = eff(H([], [d, hh]), cfg), R = W.runPlan, from = d + (hh >= 20 ? 1 : 0), I = W.items;
    const dur = (b) => b && b.st !== "missed" && (["long", "grp"].includes(b.t) || b.rest);
    sug(W).forEach(it => { const x = it.day, r = it.run; n++;
      assert.ok(x >= from, `${cn} j${d} ${hh}h : rien avant ${from} (${x})`); assert.equal(r.st, "plan");
      assert.ok(!dur(I[x].bike), `${cn} j${d} ${hh}h : pas de course un jour de sortie longue, de groupe ou de repos (${x})`);
      if (r.key) { assert.ok(!R.hd.includes(x), `${cn} : séance clé un jour dur (${x}, ${R.hd})`);
        if (x > 0) assert.ok(!(I[x - 1].bike && I[x - 1].bike.st !== "missed" && ["long", "grp"].includes(I[x - 1].bike.t)) && !(I[x - 1].muscu && I[x - 1].muscu.s === "legs" && I[x - 1].muscu.st !== "missed"), `${cn} : séance clé le lendemain d'une grosse journée ou des jambes (${x})`); }
      if (R.split) assert.ok(!(I[x + 1] && I[x + 1].run && I[x + 1].run.sug), `${cn} j${d} : deux jours de course de suite (${x})`); });
  }
  assert.ok(n > 50, "assez de cas : " + n);
  // 4. « Pas ce jour-là » : la séance clé change de jour, le jour reste sans course ; « Rendre ce jour au plan »
  { const h = H(), kd = eff(h).runPlan.key.d; h.store.set("planOv:" + MK, JSON.stringify({ [kd]: { run: 0 } }));
    const W = eff(h); assert.ok(!W.items[kd].run && W.items[kd].runOff); assert.notEqual(W.runPlan.key.d, kd);
    h.store.set("planOv:" + MK, "{}"); assert.equal(eff(h).runPlan.key.d, kd); }
  // 5. ce qui est fait : une séance seuil faite lundi tient lieu de séance clé ; un footing fait compte une sortie
  { const W = eff(H([run(new Date(2026, 11, 14, 12), 40, "Seuil #1 3 × 4'")], [0, 21])), R = W.runPlan;
    assert.equal(R.key.act.d, 0); assert.ok(!sug(W).some(it => it.run.key), "plus de séance clé à placer"); assert.equal(R.doneN, 1);
    assert.equal(sug(W).length + R.unplaced.length, 3, "les 3 footings restent"); }
  { const W = eff(H([run(new Date(2026, 11, 14, 12), 30)], [0, 21])), R = W.runPlan;
    assert.ok(!R.key.act && R.key.d != null, "footing fait : la séance clé reste"); assert.equal(sug(W).length + R.unplaced.length, 3, "un footing compté"); }
  // 6. séance clé passée à la main : plus de séance clé, les footings restent
  { const h = H(); h.Plan._skip(MK, true); const W = eff(h); assert.equal(W.runPlan.key, null); assert.ok(W.runPlan.skipped);
    assert.ok(!sug(W).some(it => it.run.key)); }
  console.log(`ok plan (courses proposées) : palier, forme du matin, lendemain de grosse journée, ${n} sorties vérifiées, pas ce jour-là, séances faites, séance passée`);
}

// ---- 12. c'est la séance courue qui valide un palier, pas la séance prévue (22/12/2026 : une VO2max faite la semaine des côtes proposait de valider « Côtes #1 »)
{
  const MON = new Date(2026, 11, 14), MK = "2026-12-14", at = (d, h, n, min, id) => { const dt = new Date(2026, 11, 14 + d, h); return { id, n, t: "running", dt, d: `${ymd(dt)}T${pad(h)}:00:00`, mt: min * 60, m: min * 190, km: min * .19, te: 3, hr: 160 }; };
  const H = acts => { const h = load({ acts, course: COURSE }); h.store.set("runThrPace", "266"); h.store.set("planSince", '"2026-10-01"'); vm.runInContext(read("../reprise.js"), h.ctx); h.ctx.Reprise = h.win.Reprise; h.clock.t = new Date(2026, 11, 20, 21).getTime(); return h; };
  const hist = [[25, 25, 30], [25, 30, 35], [30, 30, 40], [25, 25, 30], [25, 25, 30, 40]].flatMap((L, w) => L.map((m, i) => { const dt = new Date(2026, 10, 2 + 7 * w + [0, 2, 4, 6][i], 12); return { id: 9800 + w * 10 + i, n: "Footing", t: "running", dt, d: `${ymd(dt)}T12:00:00`, mt: m * 60, m: m * 166, km: m * .166, te: 2, hr: 138 }; }));
  // le 7 décembre, rien : la semaine du 14 refait le même palier 6 (côtes)
  hist.push(...[[7, 25], [9, 30], [11, 20]].map(([d, m], i) => { const dt = new Date(2026, 11, d, 12); return { id: 9900 + i, n: "Footing", t: "running", dt, d: `${ymd(dt)}T12:00:00`, mt: m * 60, m: m * 166, km: m * .166, te: 2, hr: 138 }; }));
  const h = H([...hist, at(4, 12, "Rennes - VO2max #1 · 3×3' piste", 39, 9950)]), K = h.Plan._key, k = K.week(MON);
  assert.equal(k.base, "rhill", "séance prévue : côtes"); assert.equal(k.t, "rvo2", "séance courue : VO2max"); assert.equal(k.pk, 0); assert.match(k.w.title, /^VO2max #1/); assert.equal(k.swap, "Côtes");
  K.set(k.mon, k.t, "2026-12-18", true, k.pk); const pal = () => JSON.parse(h.store.get("palLog"));
  same(pal(), [{ d: "2026-12-18", t: "rvo2", k: 0, ok: true, v: 2 }], "palier de VO2max validé, aucun palier de côtes"); assert.equal(K.week(MON).t, "rvo2", "reste une VO2max une fois validée");
  // ancienne validation sous le mauvais type : réparée toute seule, une fois
  h.store.set("palLog", JSON.stringify([{ d: "2026-12-18", t: "rhill", k: 0, ok: true, v: 2 }])); h.store.set("keyLog", JSON.stringify([{ w: MK, t: "rhill", d: "2026-12-18", ok: true }]));
  K.fix(); same(pal(), [{ d: "2026-12-18", t: "rvo2", k: 0, ok: true, v: 2 }]); same(JSON.parse(h.store.get("keyLog")), [{ w: MK, t: "rvo2", d: "2026-12-18", ok: true }]);
  const before = h.store.get("palLog"); K.fix(); assert.equal(h.store.get("palLog"), before, "sans effet la seconde fois");
  assert.equal(K.name({ n: "Rennes Course à pied" }), null); same(K.name({ n: "Seuil #2 · 3×4'" }), { t: "rthr", k: 1 }); same(K.name({ n: "Côtes #1 · 6 × 10\"" }), { t: "rhill", k: 0 }); same(K.name({ n: "Séance test seuil" }), { t: "rtest", k: null });
  console.log("ok plan (palier validé) : la séance courue fait foi, anciennes validations réparées");
}
