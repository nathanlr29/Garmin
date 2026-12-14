// Test des séances clés course (seances.js) : node tests/seances.mjs
// Allures de Daniels, échelles de paliers, volume borné par les km de la semaine, durée tenue, version montre (spec, .fit, empreinte),
// envoi vers la collection `montre` (seulement ce qui change, jamais le passé), état côté Garmin, carte.
process.env.TZ = "Europe/Paris";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const read = f => readFileSync(new URL(f, import.meta.url), "utf8");
const near = (x, y, e, m) => assert.ok(Math.abs(x - y) <= e, `${m} : ${x} ≠ ${y} (± ${e})`);
const ctx = { window: {}, addEventListener() {}, TextEncoder, localStorage: (() => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; })() };
vm.createContext(ctx); vm.runInContext(read("../fitcourse.js"), ctx); vm.runInContext(read("../seances.js"), ctx);
const S = ctx.window.Seances, X = S._;
ctx.FitCourse = ctx.window.FitCourse;

// ------------------------------------------------------------------ 1. Allures (tables de Daniels)
// VDOT d'un 10 km en 43:35 ≈ 47 ; tables : seuil 4:28-4:29, I 4:07-4:08 /km
const P = S.paces(S.source({ races: { "10k": 2615, "5k": 1229 }, lt: { pace: 252 } }));
near(P.V, 47.0, .1, "VDOT 10 km 43:35"); near(P.T, 268, 2, "seuil"); near(P.I, 247, 2, "I"); near(P.k10, 2615, 2, "le 10 km prédit retrouve le chrono");
assert.ok(P.E[0] < P.E[1] && P.E[0] > P.HM && P.HM > P.T && P.T > P.I && P.I > P.VV, "footing > semi > seuil > I > vVO2max");
near(X.vdot(5000, 20 * 60), 49.8, .2, "VDOT d'un 5 km en 20:00 (table : 49,8)");
assert.equal(P.src.how, "10k", "le 10 km prédit d'abord (pas le 5 km, pas le seuil Garmin)");
assert.match(P.src.txt, /10 km prédit par Garmin \(43:35\)/);
// réglage à la main : c'est l'allure seuil
const Po = S.paces(S.source({ own: 255, races: { "10k": 2615 } })); near(Po.T, 255, 1, "allure seuil réglée"); assert.equal(Po.src.how, "own");
// repli : 5 km, puis seuil Garmin, puis repli ; valeurs absurdes ignorées
assert.equal(S.source({ races: { "10k": 99, "5k": 1229 } }).how, "5k");
assert.equal(S.source({ races: {}, lt: { pace: 252 } }).how, "lt"); near(S.paces(S.source({ lt: { pace: 252 } })).T, 252, 1, "seuil Garmin");
assert.equal(S.source({ fallback: 1 }).how, "fallback"); near(S.paces(S.source({})).T, 300, 1, "repli 5:00");

// ------------------------------------------------------------------ 2. Échelles
for (const [t, L] of Object.entries(S.LADDERS)) {
  assert.ok(L.length >= 7, t);
  const work = s => (s.sets || 1) * s.n * s.on;
  // VO2max : long en côte et 30/15 en alternance, chacun progresse de son côté
  L.forEach((s, k) => { const prev = t === "rvo2" ? L.slice(0, k).filter(x => !x.hill === !s.hill).pop() : L[k - 1];
    if (prev) assert.ok(work(s) >= work(prev) || s.on > prev.on, `${t} #${k + 1} : jamais moins de travail, sauf blocs plus longs`); });
}
assert.equal(S.stepL("rthr", 0), "#1 · 3 × 4' sous le seuil"); assert.equal(S.LADDERS.rthr.length, 10); assert.ok(S.LADDERS.rthr.slice(0, 7).every((s, k) => s.on === 240 && s.off === 60 && s.n === 3 + k), "seuil court : 4 min, on ajoute des répétitions");
assert.equal(JSON.stringify(S.LADDERS.rthr.slice(7).map(s => [s.n, s.on, s.off])), "[[5,360,60],[4,480,60],[3,600,60]]", "puis on allonge : 5 × 6', 4 × 8', 3 × 10'");
assert.equal(S.stepL("rthr", 9), "#10 · 3 × 10' sous le seuil"); assert.equal(S.stepL("rvo2", 0), "#1 · 4 × 3' en côte"); assert.equal(S.stepL("rvo2", 1), "#2 · 3 × 10 × 30/15");
assert.ok(S.LADDERS.rvo2.every((s, k) => !!s.hill === (k % 2 === 0)), "VO2max : côte longue et 30/15 en alternance, côte d'abord"); assert.equal(S.stepL("rhill", 0), "#1 · 6 × 10\" en côte");

// ------------------------------------------------------------------ 3. Séances : durée, palier, volume
const B = (t, d, o = {}) => S.build(t, d, { P, ...o });
for (const t of ["rthr", "rvo2", "rhill", "rstrides", "rtempo"]) for (const d of [30, 35, 40, 45, 50, 60, 75, 90]) for (const k of [0, 2, 4, 6]) {
  const w = B(t, d, { k, wkKm: 30 }), sum = w.steps.reduce((a, s) => a + s.d, 0);
  const over = sum > d * 60 + 1;   // palier trop long même au minimum de répétitions : plus long que prévu, et la séance le dit
  assert.ok(over ? /trop courte : même réduite/.test(w.cut) : Math.abs(sum - d * 60) <= 1, `${t} ${d} min #${k + 1} : lignes = durée (${sum})`);
  if (!JSON.stringify(w.spec).includes('"s":0')) assert.ok(Math.abs(X.total(w.spec.steps) - sum) <= 1, `${t} ${d} min : montre = lignes (${X.total(w.spec.steps)})`);
  if (d >= 40 && t !== "rhill") assert.ok(!over, `${t} ${d} min #${k + 1} : tient dans la durée`);
  assert.ok(w.spec.name.length <= 31 && w.title && w.goal && w.km > 3, t);
  w.spec.steps.forEach(st => (st.rep ? st.steps : [st]).forEach(x => assert.ok(new TextEncoder().encode(x.n).length <= 16, `nom de pas court (montre) : ${x.n}`)));
}
let w = B("rthr", 40, { k: 1 });
assert.equal(w.title, "Seuil #2 · 4 × 4'"); assert.equal(w.cut, null);
const ST = P.HM; assert.ok(ST >= P.T + 4 && ST <= P.T + 12, "sous le seuil : allure semi, 4 à 12 s/km plus lente que le seuil");
const rep = w.steps.find(s => s.n); assert.equal(rep.pace, ST); assert.equal(rep.plo, ST - 6); assert.equal(rep.phi, ST + 6);
assert.deepEqual(JSON.parse(JSON.stringify(w.spec.steps[1].steps[0].p)), [ST - 6, ST + 6], "fourchette envoyée à la montre");
// sous le seuil : 15 % des km de la semaine ; 15 km par semaine → 2,7 km au plus (plancher) → 3 × 4' au lieu de 4 × 4'
w = B("rthr", 40, { k: 1, wkKm: 15 }); assert.equal(w.title, "Seuil #2 · 3 × 4'"); assert.match(w.cut, /sous le seuil limité à 15 % de tes km .*3 répétitions au lieu de 4/);
w = B("rthr", 40, { k: 1, wkKm: 25 }); assert.equal(w.title, "Seuil #2 · 4 × 4'", "25 km : 3,75 km sous le seuil, palier complet");
w = B("rthr", 40, { k: 1, wkKm: 40 }); assert.equal(w.title, "Seuil #2 · 4 × 4'", "40 km : palier complet");
// séance trop courte : moins de répétitions, jamais sous le minimum
w = B("rthr", 25, { k: 6 }); assert.equal(w.steps.find(s => s.n).n, 3, "minimum gardé (3 × 4')"); assert.match(w.cut, /trop courte : même réduite à 3 répétitions, elle dure 29 min/);
w = B("rhill", 45, { k: 4 }); assert.match(w.cut, /trop courte .*il demande 50 min.*7 répétitions au lieu de 8/);
// VO2max : côte = effort sans allure, récup au bouton Lap (redescente) ; 30/15 à plat : vitesse VO2max, 3 séries et une récup entre elles
w = B("rvo2", 50, { k: 2 }); const hr = w.steps.find(s => s.n); assert.equal(hr.pace, null); assert.equal(w.spec.steps[0].s, 0, "échauffement jusqu'à la côte");
assert.equal(w.spec.steps[1].steps[1].s, 0, "récup = redescente, Lap en bas"); assert.match(w.title, /côte/); assert.match(w.goal, /Helgerud/);
w = B("rvo2", 50, { k: 1 }); assert.equal(w.steps.find(s => s.n).pace, P.VV); assert.equal(w.steps.filter(s => s.n).length, 3); assert.ok(w.steps.some(s => /entre les séries/.test(s.label)));
// séance test : 3 efforts au bouton Lap, 2 récups de 30 min ; vitesse critique par la droite distance-temps
w = B("rtest", 120); assert.equal(w.spec.steps.filter(x => x.t === "interval").map(x => x.s).join(), "0,0,0"); assert.equal(w.spec.steps.filter(x => x.t === "recovery" && x.s === 1800).length, 2);
assert.ok(w.spec.name.length <= 31 && /Galbraith/.test(w.goal));
{ const cs = 1000 / 250, dp = 150, tm = S.TEST.dists.map(m => Math.round((m - dp) / cs)), r = S.csFromTest(tm);
  near(r.cs, cs, .01, "vitesse critique retrouvée"); near(r.dp, dp, 5, "D' retrouvé"); near(r.pace, Math.round(250 / .935), 1, "seuil = vitesse critique − 6,5 %");
  assert.ok(S.csFromTest([tm[0], null, tm[2]]), "2 temps suffisent"); assert.equal(S.csFromTest([tm[0], null, null]), null); assert.equal(S.csFromTest([600, 600, 600]), null, "temps incohérents"); }
// côtes : pas d'allure (effort), échauffement jusqu'au bouton Lap ; lignes droites sans cible
w = B("rhill", 40, { k: 0 }); assert.equal(w.spec.steps[0].s, 0); assert.equal(w.spec.steps[1].steps[0].p, null); assert.match(w.goal, /périostite/);
assert.equal(B("rstrides", 40).spec.steps[1].rep, 6);
assert.equal(S.build("rfoot", 40, { P }), null, "footing : pas une séance clé");

// ------------------------------------------------------------------ 4. Montre : .fit, empreinte, fichier de test du workflow
const fit = S.fit(B("rthr", 40, { k: 1 }).spec, Date.UTC(2026, 10, 23));
assert.equal(String.fromCharCode(...fit.slice(8, 12)), ".FIT");
assert.equal(ctx.FitCourse._crc(fit.subarray(0, fit.length - 2)), fit[fit.length - 2] | fit[fit.length - 1] << 8, "CRC du fichier");
assert.equal(S.fileName(B("rthr", 40, { k: 1 }).spec, "2026-11-26"), "2026-11-26_Seuil-2-4x4.fit");
assert.equal(S.fileName(B("rhill", 40).spec), "Cotes-1-6x10.fit");
// tests/fixtures/montre_seances.json (lu par tests/test_garmin.py) : même contenu et même empreinte que seances.js aujourd'hui
const FX = JSON.parse(read("fixtures/montre_seances.json")), P10 = S.paces(S.source({ races: { "10k": 2615 } }));
[["rthr", 40, 1], ["rvo2", 50, 2], ["rhill", 40, 0], ["rvo2", 50, 1], ["rtest", 120, 0]].forEach(([t, d, k], i) => {
  const v = S.build(t, d, { P: P10, k, wkKm: 40 }).spec;
  assert.equal(JSON.stringify({ ...v, sig: S.sig(v) }), JSON.stringify(FX[i]), `fixture ${t} à jour (sinon : la régénérer)`); });

// ------------------------------------------------------------------ 5. Envoi vers la Sheet : une séance par semaine, seulement ce qui change
// semaine utile = dimanche pas encore passé et lundi dans les 8 jours ; empreinte = séance + jours conseillés + faite
const today = "2026-11-24", spec1 = B("rthr", 40, { k: 1 }).spec;
const wv = (mon, days, done = false) => ({ mon, days, done, ...spec1, sig: S.sig(spec1) });
const cur = wv("2026-11-23", ["2026-11-25", "2026-11-27"]), nxt = wv("2026-11-30", ["2026-12-01"]);
let d = X.diff({ "2026-11-23": cur, "2026-11-30": nxt }, { "2026-11-23": X.fp(cur), "2026-11-16": "x", "2026-12-07": "y", "2026-11-30": "z" }, today, 5);
assert.equal(JSON.stringify(d), JSON.stringify([{ id: "key:2026-11-30", ts: 5, v: nxt }]), "seule la semaine suivante a changé ; ni le passé ni au-delà");
d = X.diff({}, { "2026-11-23": X.fp(cur) }, today, 5); assert.equal(JSON.stringify(d), JSON.stringify([{ id: "key:2026-11-23", ts: 5, v: null }]), "plus de séance clé cette semaine : null");
assert.equal(X.diff({ "2026-11-23": wv("2026-11-23", ["2026-11-27"]) }, { "2026-11-23": X.fp(cur) }, today).length, 1, "jours conseillés changés : renvoyée");
assert.equal(X.diff({ "2026-11-23": wv("2026-11-23", cur.days, true) }, { "2026-11-23": X.fp(cur) }, today).length, 1, "faite : renvoyée (le workflow la fige)");
assert.equal(X.diff({ "2026-11-23": cur }, null, today).length, 0, "Sheet jamais lue sur cet appareil : on attend");
assert.ok(X.inWin("2027-10-25", "2027-10-31"), "dimanche du passage à l'heure d'hiver : la semaine est encore utile");
assert.ok(X.inWin("2026-11-23", today) && X.inWin("2026-11-30", today) && !X.inWin("2026-12-07", "2026-11-24") && !X.inWin("2026-11-16", today));
// course structurée ajoutée à la main (own:<jour>) : envoyée tant que son jour n'est pas passé, retirée = null
const own = { mon: "2026-11-29", days: ["2026-11-29"], done: false, ...spec1, sig: S.sig(spec1) };
d = X.diff({ "own:2026-11-29": own }, { "own:2026-11-20": "x" }, today, 5);
assert.equal(JSON.stringify(d), JSON.stringify([{ id: "own:2026-11-29", ts: 5, v: own }]), "course ajoutée à la main : envoyée, une course passée jamais touchée");
assert.equal(JSON.stringify(X.diff({}, { "own:2026-11-29": X.fp(own) }, today, 5)), JSON.stringify([{ id: "own:2026-11-29", ts: 5, v: null }]), "course retirée : null");
assert.ok(X.useful("own:2026-11-24", today) && !X.useful("own:2026-11-23", today) && !X.useful("own:2026-12-02", today), "fenêtre d'une course ajoutée : de son jour à 8 jours");
assert.equal(cur.sig, S.sig(spec1), "l'empreinte ne porte que sur la séance : changer de jour ne recrée pas la séance chez Garmin");

// ------------------------------------------------------------------ 6. État côté Garmin et carte
const spec = spec1, sg = S.sig(spec);
assert.equal(S.status("2026-11-23", spec).k, "nocfg", "sans synchro sur cet appareil");
ctx.window.Sync = { configured: () => true }; ctx.Sync = ctx.window.Sync;
assert.equal(S.status("2026-11-23", spec).k, "load");
ctx.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ v: 1, cfg: true, w: { "2026-11-23": { id: 1, sid: 2, s: sg, date: "2026-11-25" }, "2026-11-16": { id: 3, s: "x", date: "2026-11-18", done: 77 } } }) });
await S.loadState();
assert.equal(S.status("2026-11-23", spec).k, "ok"); assert.match(S.status("2026-11-23", spec).txt, /mercredi 25 novembre/);
assert.equal(S.status("2026-11-30", spec).k, "wait"); assert.equal(S.status("2026-11-16", spec).k, "done");
{ const w16 = { mon: "2026-11-16", w: B("rthr", 40, { k: 1 }), days: [], done: null };
  assert.match(X.answer({ key: w16 }), /faite ✓ en suivant ta montre \(mercredi 18 novembre\).*Dis si elle est réussie/, "faite sur la montre, sans validation sur le site");
  assert.match(X.answer({ key: { ...w16, done: { d: "2026-11-18", ok: true } } }), /faite ✓ : .*réussie/); }
// séance clé placée par le Plan (14/12/2026) : un jour (d), des jours de repli (days), la raison de « pas aujourd'hui » (why)
const W = B("rthr", 40, { k: 1 }), key = { mon: "2026-11-23", t: "rthr", base: "rthr", w: W, d: "2026-11-25", days: ["2026-11-25", "2026-11-27"], loose: false, avoid: "Jours durs de ta semaine : jeudi (seuil).", done: null, act: false, own: null, why: "pas de séance clé aujourd'hui : récup à 40/100", run: { d: "2026-11-23", label: "course de lundi, 6,1 km" } };
const card = o => S.cardHtml({ P, key, next: null, pal: { rthr: 1, rhill: 0, rvo2: 0 }, palDone: { rthr: new Set([0]) }, lt: { pace: 252 }, reprise: null, today: "2026-11-23", ...o });
let html = card({});
assert.match(html, /Séance clé mercredi : Seuil #2 · 4 × 4' à 4:35 \/km\. Pas de séance clé aujourd'hui : récup à 40\/100\. Si ce jour-là ne va pas : vendredi\./);
assert.match(html, /Sur ta montre comme séance du jour, mercredi 25 novembre/); assert.match(html, /data-open="2026-11-25:r"/, "lien vers le détail du jour");
assert.match(html, /Déjà faite sans la montre \(course de lundi, 6,1 km\) \? .*data-kdone="2026-11-23:2026-11-23:1"/);
assert.doesNotMatch(html, /<table/, "le détail de la séance est dans la semaine, plus dans la carte");
assert.match(html, /SYNC_LINK/); assert.ok(!/<script/i.test(html));
html = card({ key: { ...key, done: { d: "2026-11-25", ok: true } } });
assert.match(html, /Séance clé de la semaine faite ✓ : Seuil #2 · 4 × 4', réussie\./); assert.ok(!/data-kdone="[^"]*:1"/.test(html), "faite : plus de question"); assert.match(html, /Annuler/);
html = card({ key: { ...key, d: null, days: [] } }); assert.match(html, /Plus de jour d'ici dimanche sans enchaîner avec une séance dure/);
html = card({ key: { ...key, act: true } }); assert.match(html, /faite ✓ \(course de lundi, 6,1 km\).*Dis si elle est réussie/); assert.match(html, /<button class="btn2 primary" data-kdone="2026-11-23:2026-11-23:1">Réussie/);
html = card({ key: { ...key, t: "rstrides", down: "rthr", w: B("rstrides", 40, {}) } }); assert.match(html, /à la place de seuil : pas de jour sans séance dure à côté/);
assert.match(card({ key: { ...key, d: "2026-11-23", days: ["2026-11-23"] } }), /Séance clé aujourd'hui : Seuil #2/);
assert.match(X.answer({ key: null, reprise: { k: 3, light: true, nextKey: { k: 4, t: "rstrides" } } }), /palier 4 de ta reprise, semaine allégée\) : que des footings\. La prochaine arrive au palier 5 : lignes droites/);

console.log("ok seances : allures de Daniels, paliers, volume (Daniels), durées, .fit, empreinte partagée avec le workflow, envoi, état, carte");
