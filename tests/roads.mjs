// Test de la carte « Routes parcourues » (roads.js) : node tests/roads.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const read = f => readFileSync(new URL(f, import.meta.url), "utf8");
const ctx = { window: {}, document: {} };
vm.createContext(ctx); vm.runInContext(read("../roads.js"), ctx);
const R = ctx.window.Roads, NOW = new Date(2026, 11, 19).getTime(), DAY = 864e5;

// décodage du format compressé de explore.json (même calcul que pack() de fetch_garmin.py)
assert.equal(JSON.stringify(R._unpack([481000, -16000, 3, 2])), JSON.stringify([[48.1, -1.6], [48.1003, -1.5998]]));

// activités dehors : vélo hors home trainer, course, marche ; jamais la muscu ni MyWhoosh
assert.ok(R._isOut({ t: "Ride", tr: 0, n: "Sortie" }));
assert.ok(!R._isOut({ t: "Ride", tr: 1, n: "" }));
assert.ok(!R._isOut({ t: "Ride", tr: 0, n: "MyWhoosh - Endurance" }));
assert.ok(R._isOut({ t: "walking", tk: "walking" }));
assert.ok(!R._isOut({ t: "strength_training", tk: "strength_training" }));

// km de routes différentes : une route refaite ne compte qu'une fois, un aller vers l'est en plus compte
const line = (lat, lo0, lo1, n = 40) => Array.from({ length: n + 1 }, (_, i) => [lat, lo0 + (lo1 - lo0) * i / n]);
const L = [{ dt: NOW - 60 * DAY, pts: line(48.1, -1.7, -1.6) }, { dt: NOW - 10 * DAY, pts: line(48.1, -1.7, -1.6) }, { dt: NOW - 5 * DAY, pts: line(48.1, -1.6, -1.5) }];
const s = R._stats(L, NOW), km = 0.1 * 111.32 * Math.cos(48.1 * Math.PI / 180);   // ≈ 7,4 km par tronçon de 0,1°
assert.ok(Math.abs(s.uniq - 2 * km) < .5, "deux tronçons différents : " + s.uniq);
assert.ok(Math.abs(s.tot - 3 * km) < .5, "trois passages : " + s.tot);
assert.equal(L[1].nkm, 0, "la route refaite n'apporte rien");
assert.ok(L[1].nw.every(x => !x) && L[2].nw.slice(2).every(Boolean), "tronçons nouveaux repérés");
assert.equal(s.nRecent, 2); assert.ok(Math.abs(s.newRecent - km) < .5, "nouveau ces 30 jours : le tronçon est");

// phrase-réponse : chiffre, repère (part des km), découvertes récentes, reste à récupérer
const a = R._answer(s, "bike", new Date(2026, 9, 1), 30);
assert.match(a, /km de routes différentes<\/b> à vélo depuis octobre 2026/);
assert.match(a, /6[67] % de routes différentes/);
assert.match(a, /encore 30 tracés à récupérer en entier, à la prochaine mise à jour/);
assert.match(R._answer({ uniq: 0 }, "run", new Date(), 12), /12 activités dehors à récupérer/);
console.log("roads : ok");
