// node tests/app.mjs : phrases de l'accueil (app.js), graphiques (graphes.js) et actions du menu d'une séance (Plan.act de plan.js)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = f => readFileSync(new URL(f, import.meta.url), "utf8");
const win = { Charge: { ymd: d => d.toISOString().slice(0, 10) } }, ctx = vm.createContext({ window: win, console, nf: (n, d = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d }) });
vm.runInContext(read("../graphes.js"), ctx); vm.runInContext(read("../app.js"), ctx);
const T = win.AccueilSay, G = win.Graphes;

// ---- consigne du jour
const x = (name, when = "", hard = false) => ({ name, when, hard });
assert.equal(T.headline({ tone: "good", left: [x("seuil", "à midi", true), x("endurance", "ce soir")], done: 0 }), "Feu vert. Seuil à midi, endurance ce soir.");
assert.equal(T.headline({ tone: "good", left: [x("footing", "ce matin"), x("VO2max", "ce matin", true)], done: 0 }), "Feu vert. Footing et VO2max ce matin.", "même moment : dit une fois");
assert.equal(T.headline({ tone: "bad", left: [x("seuil", "à midi", true)], done: 0 }), "Lève le pied. Seuil à midi.");
assert.equal(T.headline({ tone: "bad", left: [x("endurance", "ce soir")], done: 0 }), "Reste facile. Endurance ce soir.");
assert.equal(T.headline({ tone: "mid", left: [x("sweet spot", "ce soir", true)], done: 0 }), "À la sensation. Sweet spot ce soir.");
assert.equal(T.headline({ tone: "good", left: [], done: 2 }), "C'est fait. Place à la récup.");
assert.equal(T.headline({ tone: "good", left: [], done: 0 }), "Repos aujourd'hui.");
assert.equal(T.headline({ tone: "good", left: [x("endurance")], done: 0, late: true }), "Il reste une séance. Endurance.");

// ---- titres des séances, sans numéro de palier ni apostrophe de minutes
assert.equal(T.title({ title: "Seuil #1 · 3 × 4'" }), "Seuil, 3 × 4 min");
assert.equal(T.title({ title: "VO2max #1 · 2 × 10 × 30/15" }), "VO2max, 2 × 10 × 30/15");
assert.equal(T.title({ title: "Sortie longue 3 h au cardio" }), "Sortie longue 3 h");
assert.equal(T.title({ title: "Endurance 1 h" }, { rest: true }), "Repos");

// ---- nuit, compte à rebours, semaine, niveau
assert.equal(T.night({ sl: 29206, hrv: 92, lo: 87, hi: 111 }), "Nuit de 8 h 07 et VFC dans ta zone.");
assert.match(T.night({ sl: 20000, hrv: 70, lo: 87, hi: 111 }), /VFC sous ta zone/);
assert.match(T.night(null), /pas encore arrivée/);
assert.equal(T.until("Le test FTP", 8), "Le test FTP est dans huit jours."); assert.equal(T.until("Le test FTP", 0), "Le test FTP est aujourd'hui."); assert.equal(T.until("Le test FTP", 14), "");
assert.equal(T.day("2026-12-23", "2026-12-22"), "demain"); assert.equal(T.day("2026-12-27", "2026-12-22"), "dimanche"); assert.equal(T.day("2026-12-21", "2026-12-22"), "hier");
assert.equal(T.week({ total: 450, avg: 440, deload: true, today: "2026-12-22", next: { name: "VO2max", k: "2026-12-23" } }), "Semaine allégée. VO2max demain.");
assert.match(T.week({ total: 700, avg: 440, today: "2026-12-22", next: null }), /^Grosse semaine\./);
assert.equal(T.level({ cur: 66.4, word: "en baisse", v30: { delta: -6.2 } }), "Tu es à 66, −6 en un mois."); assert.equal(T.level({ cur: 66.4, word: "stable", v30: { delta: .4 } }), "Tu tiens 66, stable depuis un mois."); assert.equal(T.level({ cur: 71, word: "en hausse", v30: { delta: 5 } }), "Tu montes à 71, +5 en un mois.");

// ---- typographie : espaces insécables et apostrophes, jamais dans les balises
assert.equal(T.nb('<b title="l\'eau 3 km">l\'eau : 3 km</b>'), '<b title="l\'eau 3 km">l’eau\u00a0: 3\u00a0km</b>');
assert.equal(T.nb("le 24 nov.. Puis"), "le 24 nov. Puis", "abréviation en fin de phrase : un seul point");
assert.equal(T.hm(5400), "1 h 30"); assert.equal(T.hm(3600), "1 h"); assert.equal(T.hm(2700), "45 min"); assert.equal(T.pace(239.6), "4:00");

// ---- graphiques : zones, profils, repères
assert.deepEqual([.5, .67, .83, 1, 1.15].map(v => G.zone(v)), [1, 2, 3, 4, 5]); assert.deepEqual([.7, .8, .9, .98, 1.06].map(v => G.zone(v, true)), [1, 2, 3, 4, 5]);
const run = G.stepsOf({ steps: [{ d: 600, v: .8 }, { d: 840, n: 3, on: 240, v: .98 }, { d: 300, v: .8 }] }, true);
assert.equal(run.reduce((a, s) => a + s[0], 0), 1740, "blocs répétés dépliés, durée conservée"); assert.equal(run.filter(s => s[1] === .98).length, 3);
assert.equal(G.stepsOf({ steps: [{ d: 1200, lo: 1, hi: 1, free: true }] }, false)[0][1], 1.05);
const N = G.nice(63, 98); assert.ok(N.length >= 2 && N.length <= 5 && N.every(v => v >= 63 && v <= 98)); assert.equal(G.sg(-3.4), "−3"); assert.equal(G.sg(.2), "0"); assert.equal(G.dm("2026-12-01"), "1er déc.");
console.log("ok app : consigne, titres, nuit, semaine, niveau, typographie, zones et profils");
