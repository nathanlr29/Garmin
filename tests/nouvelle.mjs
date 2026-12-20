// Nouvelle séance : bilan ouvert tout seul après la synchro (freshPick de bilan.js). node tests/nouvelle.mjs
import fs from "fs"; import vm from "vm"; import assert from "assert";
const read = f => fs.readFileSync(new URL(f, import.meta.url), "utf8");
const Charge = { RUN_TYPES: new Set(["running"]) }, win = { Charge }, ctx = { window: win, Charge, document: { addEventListener() {}, getElementById() { return null; } }, S: { all: [] }, RIDE_TYPES: new Set(["VirtualRide", "road_biking"]), console,
  localStorage: { getItem: () => null }, nf: v => String(v), esc: s => s, pad: n => String(n).padStart(2, "0"), hideTip() {}, showTip() {} };
vm.createContext(ctx); vm.runInContext(read("../bilan.js"), ctx);
const pick = win.Bilan._fresh;
const A = (d, t, mt = 3600) => ({ id: +d.replace(/\D/g, ""), d, t, mt, dt: new Date(d) });
const now = new Date("2026-12-20T20:00:00").getTime();
const all = [A("2026-12-18T18:00:00", "running"), A("2026-12-19T18:00:00", "VirtualRide"), A("2026-12-20T07:00:00", "strength_training"), A("2026-12-20T18:00:00", "running", 300)];
// premier passage : rien ne s'ouvre, la dernière séance éligible est notée (muscu et séance de 5 min ignorées)
let r = pick(all, null, now); assert.equal(r.a, null); assert.equal(r.seen, "2026-12-19T18:00:00");
// rien de neuf
r = pick(all, r.seen, now); assert.equal(r.a, null);
// une course arrive : son bilan s'ouvre
const all2 = [...all, A("2026-12-20T18:30:00", "running")];
r = pick(all2, "2026-12-19T18:00:00", now); assert.equal(r.a.d, "2026-12-20T18:30:00"); assert.equal(r.seen, "2026-12-20T18:30:00"); assert.equal(r.more, 0);
// deux séances d'un coup : la plus récente, l'autre comptée
r = pick(all2, "2026-12-18T18:00:00", now); assert.equal(r.a.t, "running"); assert.equal(r.more, 1);
// séance vieille de plus de 2 jours (appareil pas ouvert depuis) : notée, pas ouverte
r = pick(all2, "2026-12-18T18:00:00", new Date("2026-12-24T12:00:00").getTime()); assert.equal(r.a, null); assert.equal(r.seen, "2026-12-20T18:30:00");
console.log("nouvelle séance : tous les tests passent");
