"use strict";
// Bilan de séance (vélo et course à pied ; fenêtre ouverte depuis le Plan ou les dernières sorties) et carte « Progression » de l'onglet Plan.
// Détail seconde par seconde : data/streams/<id>.json, produit par la mise à jour Garmin pour les 6 dernières semaines.
(() => {
const B = { idx: null, cache: {}, wx: {}, prog: 0 };
const pad = n => String(n).padStart(2, "0");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI;
const hms = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${pad(m)}` : `${m} min${s < 600 && s % 60 ? ` ${pad(s % 60)} s` : ""}`; };
const pct = v => `${nf(v * 100)} %`;
const LS = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } } };
const PZ = [[.55, "Z1 récup", "var(--z1)"], [.75, "Z2 endurance", "var(--z2)"], [.9, "Z3 tempo", "var(--z3)"], [1.05, "Z4 seuil", "var(--z4)"], [1.2, "Z5 VO2max", "var(--z5)"], [1.5, "Z6 anaérobie", "var(--z6)"], [99, "Z7 sprint", "var(--z7)"]];   // couleurs MyWhoosh / Zwift
const HZC = ["var(--z1)", "var(--z2)", "var(--z3)", "var(--z4)", "var(--z5)"];
const HZN = ["Z1 récup", "Z2 endurance", "Z3 tempo", "Z4 seuil", "Z5 VO2max"];
const HZL = ["zone 1 (récup)", "zone 2 (endurance)", "zone 3 (tempo)", "zone 4 (seuil)", "zone 5 (VO2max)"];

// ------------------------------------------------------------------ Données
async function getIndex() {
  if (!B.idx) { try { const r = await fetch("data/streams/index.json", { cache: "no-cache" }); B.idx = r.ok ? await r.json() : {}; } catch (e) { B.idx = {}; } }
  return B.idx;
}
async function stream(id) {
  if (id in B.cache) return B.cache[id];
  const ix = await getIndex();
  if (!ix[id] || !ix[id].ok) return (B.cache[id] = null);
  try { const r = await fetch(`data/streams/${id}.json`); B.cache[id] = r.ok ? await r.json() : null; } catch (e) { B.cache[id] = null; }
  return B.cache[id];
}
const prof = () => (window.Recup && Recup.data && Recup.data.profile) || {};
const ftpNow = () => (window.Plan && Plan.ftp && Plan.ftp()) || prof().ftp || 250;
const hrMax = () => (prof().hrZones && prof().hrZones.max) || 190;
const kgNow = () => +LS.get("bwWeight", 0) || 0;

// ------------------------------------------------------------------ Calculs sur le détail
function rollNP(P, dt) {
  const w = Math.max(1, Math.round(30 / dt)), v = P.map(x => x || 0); if (v.length < w) return null;
  let s = 0, acc = 0, n = 0; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= w) s -= v[i - w]; if (i >= w - 1) { acc += (s / w) ** 4; n++; } }
  return n ? Math.pow(acc / n, .25) : null;
}
function moving(st, i) { const p = st.p ? st.p[i] : null, v = st.v ? st.v[i] : null, c = st.c ? st.c[i] : null; return (p != null && p > 0) || (v != null && v > 15) || (c != null && c > 0); }
function analyze(a, st) {
  const dt = st.dt, n = st.n, ftp = ftpNow(), hm = hrMax(), out = { dt, n, ftp };
  const mv = Array.from({ length: n }, (_, i) => moving(st, i));
  out.moving = mv.filter(Boolean).length * dt;
  if (st.p && st.p.some(x => x > 0)) {
    const P = st.p.map((x, i) => mv[i] ? (x || 0) : null).filter(x => x != null);
    out.avgP = P.reduce((s, x) => s + x, 0) / Math.max(1, P.length);
    out.np = rollNP(st.p.filter((_, i) => mv[i]), dt) || out.avgP;
    out.IF = out.np / ftp; out.tss = out.moving / 3600 * out.IF ** 2 * 100;
    out.pz = PZ.map(() => 0); st.p.forEach((x, i) => { if (!mv[i] || x == null) return; out.pz[PZ.findIndex(z => x / ftp < z[0])] += dt; });
    out.work = st.p.reduce((s, x) => s + (x || 0) * dt, 0) / 1000;
  }
  if (st.h && st.h.some(x => x > 0)) {
    const H = st.h.filter((x, i) => x > 0 && mv[i]);
    out.avgH = H.reduce((s, x) => s + x, 0) / Math.max(1, H.length); out.maxH = Math.max(...H);
    out.t90 = st.h.filter(x => x >= .9 * hm).length * dt;
    const fl = prof().hrZones && prof().hrZones.floors;
    if (fl && fl.every(v => v != null)) { out.hz = [0, 0, 0, 0, 0]; st.h.forEach((x, i) => { if (!x || !mv[i]) return; let z = 0; for (let k = 1; k < 5; k++) if (x >= fl[k]) z = k; out.hz[z] += dt; }); }
    if (out.np) out.ef = out.np / out.avgH;
  }
  // dérive cardiaque (découplage puissance/cardio) : on retire les 10 premières minutes, puis 1re moitié vs 2de moitié
  if (st.p && st.h) {
    const idx = []; for (let i = Math.ceil(600 / dt); i < n; i++) if (mv[i] && st.p[i] != null && st.h[i] > 0) idx.push(i);
    if (idx.length * dt >= 1800) {
      const half = Math.floor(idx.length / 2), ef = arr => arr.reduce((s, i) => s + st.p[i], 0) / arr.reduce((s, i) => s + st.h[i], 0);
      const e1 = ef(idx.slice(0, half)), e2 = ef(idx.slice(half));
      const pp = idx.map(i => st.p[i]), avg = pp.reduce((s, x) => s + x, 0) / pp.length, np = rollNP(pp, dt) || avg;
      const med = pp.slice().sort((a, b) => a - b)[Math.floor(pp.length / 2)], near = pp.filter(x => Math.abs(x - med) <= .15 * med).length / pp.length;
      out.dec = (e1 - e2) / e1 * 100; out.vi = np / avg; out.steady = out.vi <= 1.06 && near >= .7 && np / ftp >= .5 && np / ftp <= .88;  // séance régulière, pas du fractionné
    }
  }
  return out;
}

// ------------------------------------------------------------------ Course à pied
// Rien de propre au vélo ici : ni vent, ni profil Coggan, ni % FTP, ni conformité au plan (la course entre dans le plan à l'étape 5).
const isRun = a => !!(window.Charge && Charge.RUN_TYPES.has(a.t));
const runIndoor = a => a.t === "treadmill_running" || a.t === "virtual_run";
const RUN_MIN_KMH = 3;          // en dessous de 3 km/h on est à l'arrêt : exclu des moyennes, des zones et de l'axe d'allure
// zones d'allure autour de l'allure seuil : bornes hautes en fraction de la VITESSE seuil (< 78 %, 78-88, 88-95, 95-102, > 102 %)
const RUN_ZONES = [[.78, "Z1 récup", "var(--z1)"], [.88, "Z2 endurance", "var(--z2)"], [.95, "Z3 tempo", "var(--z3)"], [1.02, "Z4 seuil", "var(--z4)"], [99, "Z5 VO2max", "var(--z5)"]];
const RUN_DEC_SKIP = 600;       // découplage allure/FC : on retire les 10 premières minutes…
const RUN_DEC_MIN = 1200;       // …et il faut au moins 20 minutes ensuite
const RUN_CADENCE_LOW = 160;    // pas/min : en dessous, le bilan le signale
const paceTxt = sec => { if (!isFinite(sec) || sec <= 0) return "–"; let m = Math.floor(sec / 60), s = Math.round(sec % 60); if (s === 60) { m++; s = 0; } return `${m}:${pad(s)}`; };
const runMoving = (st, i) => st.v != null && st.v[i] != null && st.v[i] / 10 >= RUN_MIN_KMH;
function runZoneOf(kmh, thrPace) { const r = kmh / (3600 / thrPace); return RUN_ZONES.findIndex(z => r < z[0]); }
// allure moyenne en mouvement d'une activité (s/km)
const runPace = a => a.km > 0 && a.mt > 0 ? a.mt / a.km : null;
function analyzeRun(st, thrPace) {
  const dt = st.dt, n = st.n, mv = Array.from({ length: n }, (_, i) => runMoving(st, i)), out = { dt, n };
  out.moving = mv.filter(Boolean).length * dt;
  const mean = k => { if (!st[k]) return null; const v = st[k].filter((x, i) => x != null && x > 0 && mv[i]); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  out.avgKmh = st.v ? mean("v") / 10 : null;
  out.avgH = mean("h"); if (out.avgH != null) out.maxH = Math.max(...st.h.filter((x, i) => x > 0 && mv[i]));
  out.cad = mean("c"); out.sl = mean("sl"); out.gct = mean("gct"); out.vo = mean("vo");
  if (out.avgKmh && out.avgH) out.ef = out.avgKmh / 3.6 * 60 / out.avgH;   // mètres par battement
  if (thrPace && st.v) { out.rz = RUN_ZONES.map(() => 0); st.v.forEach((x, i) => { if (mv[i]) out.rz[runZoneOf(x / 10, thrPace)] += dt; }); }
  // découplage allure/cardio : 1re moitié vs 2de moitié de la séance, comme le découplage puissance/cardio du vélo
  if (st.v && st.h) {
    const idx = []; for (let i = Math.ceil(RUN_DEC_SKIP / dt); i < n; i++) if (mv[i] && st.h[i] > 0) idx.push(i);
    if (idx.length * dt >= RUN_DEC_MIN) {
      const half = Math.floor(idx.length / 2), ef = arr => arr.reduce((s, i) => s + st.v[i], 0) / arr.reduce((s, i) => s + st.h[i], 0);
      const e1 = ef(idx.slice(0, half)), e2 = ef(idx.slice(half));
      const vv = idx.map(i => st.v[i]), med = vv.slice().sort((a, b) => a - b)[Math.floor(vv.length / 2)], near = vv.filter(x => Math.abs(x - med) <= .15 * med).length / vv.length;
      out.dec = (e1 - e2) / e1 * 100; out.steady = near >= .7;   // allure régulière, pas du fractionné
    }
  }
  return out;
}
function runInfo(a) {  // charge, intensité par rapport à l'allure seuil
  const tss = Charge.tssOf(a), p = Charge.params(), h = a.mt / 3600;
  return { tss, thr: p.runPace, IF: tss > 0 && h > 0 ? Math.sqrt(tss / h / 100) : null };
}
function tilesRun(a, an) {
  const t = (l, v, s) => `<div class="tile"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s || "&nbsp;"}</div></div>`, L = [], ri = runInfo(a);
  L.push(t("Durée", hms(a.mt), a.et > a.mt + 120 ? `${hms(a.et)} au total` : ""));
  L.push(t("Distance", `${nf(a.km, 1)}<small> km</small>`, runIndoor(a) ? "tapis" : ""));
  if (runPace(a)) L.push(t("Allure moyenne", `${paceTxt(runPace(a))}<small> /km</small>`, "en mouvement"));
  L.push(t("Dénivelé", `${nf(a.el)}<small> m</small>`, "positif"));
  if (ri.tss > 0) L.push(t("Charge", `${nf(ri.tss)}<small> rTSS</small>`, ri.thr ? `IF ${nf(ri.IF, 2)} · seuil ${paceTxt(ri.thr)} /km` : "estimée à la FC, sans allure seuil"));
  const hr = an && an.avgH ? an.avgH : a.hr; if (hr > 0) L.push(t("Cardio", `${nf(hr)}<small> bpm</small>`, an && an.maxH ? `max ${nf(an.maxH)} bpm` : ""));
  if (a.te > 0) L.push(t("Effet aérobie", nf(a.te, 1), a.tl ? `charge Garmin ${a.tl}` : ""));
  if (an && an.cad) L.push(t("Cadence", `${nf(an.cad)}<small> pas/min</small>`, ""));
  if (an && an.sl) L.push(t("Longueur de pas", `${nf(an.sl)}<small> cm</small>`, ""));
  if (an && an.gct) L.push(t("Contact au sol", `${nf(an.gct)}<small> ms</small>`, ""));
  if (an && an.vo) L.push(t("Oscillation verticale", `${nf(an.vo, 1)}<small> cm</small>`, ""));
  if (a.w > 0) L.push(t("Puissance Garmin", `${nf(a.w)}<small> W</small>`, "à titre d'info, hors charge"));
  return `<div class="tiles bm-tiles">${L.join("")}</div>`;
}
function verdictRun(a, an) {
  const L = [], ri = runInfo(a), hr = an && an.avgH ? an.avgH : a.hr, Z = a.hz || (an && an.hz), zi = Z && Z.some(x => x > 0) ? Z.indexOf(Math.max(...Z)) : -1;
  L.push(`${hms(a.mt)} à <b>${paceTxt(runPace(a))} /km</b> de moyenne${hr ? `, cardio moyen ${nf(hr)} bpm` : ""}${zi >= 0 ? `, surtout en ${HZL[zi]}` : ""}.`);
  if (ri.tss > 0) L.push(ri.thr && ri.IF ? `Intensité <b>${nf(ri.IF * 100)} %</b> de ton allure seuil (${paceTxt(ri.thr)} /km) : charge <b>≈ ${nf(ri.tss)} rTSS</b>.` : `Charge <b>≈ ${nf(ri.tss)} rTSS</b>, estimée à la fréquence cardiaque (pas d'allure seuil connue).`);
  const more = [];
  if (an && an.dec != null && an.steady) more.push(`Découplage allure/cardio ${nf(an.dec, 1)} % sur ${hms(an.moving)} : ${an.dec < 5 ? "endurance solide (moins de 5 %)" : an.dec < 8 ? "correct, la fatigue se fait sentir en fin de séance" : "élevé : manque d'endurance de base, chaleur ou hydratation"}.`);
  if (an && an.cad && an.cad < RUN_CADENCE_LOW) more.push(`Cadence moyenne de ${nf(an.cad)} pas/min, sous les ${RUN_CADENCE_LOW} pas/min.`);
  L.push(...more);
  if (an && an.rz && L.length < 4) { const tot = an.rz.reduce((s, x) => s + x, 0), easy = (an.rz[0] + an.rz[1]) / Math.max(1, tot); if (tot >= 300) L.push(`${pct(easy)} du temps sous 88 % de ta vitesse seuil (zones d'allure 1-2), ${pct((an.rz[3] + an.rz[4]) / Math.max(1, tot))} à 95 % ou plus.`); }
  return `<div class="bm-verdict">${L.slice(0, 4).map(x => `<p>${x}</p>`).join("")}</div>`;
}
function zonesRunHtml(a, an) {
  const bar = (Z, names, cols, title) => { const tot = Z.reduce((s, x) => s + x, 0) || 1;
    return `<section class="bm-sec"><h4>${title}</h4><div class="bm-zbar">${Z.map((x, i) => x ? `<div style="width:${x / tot * 100}%;background:${cols[i]}" title="${names[i]} : ${hms(x)}"></div>` : "").join("")}</div>
    <div class="bm-zleg">${Z.map((x, i) => x >= 30 ? `<span><i style="background:${cols[i]}"></i>${names[i]} <b>${hms(x)}</b> ${nf(x / tot * 100)} %</span>` : "").join("")}</div></section>`; };
  let h = "";
  if (a.hz && a.hz.some(x => x > 0)) h += bar(a.hz, HZN, HZC, "Zones cardio <small>calcul Garmin</small>");
  else if (an && an.hz) h += bar(an.hz, HZN, HZC, "Zones cardio");
  const thr = Charge.params().runPace;
  if (an && an.rz && thr && an.rz.some(x => x > 0)) h += bar(an.rz, RUN_ZONES.map(z => z[1]), RUN_ZONES.map(z => z[2]), `Zones d'allure <small>autour de ton allure seuil ${paceTxt(thr)} /km · vitesse brute, sans correction du dénivelé</small>`);
  return h;
}
function enduRunHtml(an) {
  if (!an || (an.ef == null && an.dec == null)) return "";
  return `<section class="bm-sec"><h4>Endurance</h4><p class="bm-p">${an.ef != null ? `Efficacité : <b>${nf(an.ef, 2)} m par battement</b> (vitesse moyenne ÷ cardio moyen). Plus elle monte d'une sortie facile à l'autre, plus tu avances loin au même cardio.` : ""}${an.dec != null ? ` Découplage allure/cardio : <b>${nf(an.dec, 1)} %</b>${an.steady ? "" : " (allure irrégulière : à prendre avec des pincettes)"}.` : ""}</p></section>`;
}
function chartRun(box, st, thrPace) {
  if (!box) return;
  const W = Math.max(300, box.clientWidth || 600), H = 220, m = { l: 40, r: 34, t: 10, b: 22 }, iw = W - m.l - m.r, ih = H - m.t - m.b, n = st.n, dt = st.dt;
  const smooth = (arr, w) => { if (!arr || w <= 1) return arr; return arr.map((v, i) => { if (v == null) return null; let s_ = 0, c = 0; for (let k = Math.max(0, i - w + 1); k <= i; k++) if (arr[k] != null) { s_ += arr[k]; c++; } return c ? s_ / c : null; }); };
  // allure lissée sur 30 s (on moyenne la vitesse, pas l'allure) ; à l'arrêt (< 3 km/h) : pas de point
  const sp = st.v ? smooth(st.v.map(x => x != null && x / 10 >= RUN_MIN_KMH ? x / 10 : null), Math.max(1, Math.round(30 / dt))) : null;
  const pc = sp ? sp.map(v => v != null && v > 0 ? 3600 / v : null) : null;
  const vals = pc ? pc.filter(v => v != null).sort((a, b) => a - b) : [];
  let lo = vals.length ? vals[Math.floor(vals.length * .02)] : 240, hi = vals.length ? vals[Math.min(vals.length - 1, Math.floor(vals.length * .98))] : 360;
  lo = Math.floor(lo / 15) * 15; hi = Math.ceil(hi / 15) * 15; if (hi - lo < 60) { hi = lo + 60; }
  const x = i => m.l + i / Math.max(1, n - 1) * iw, y = p => m.t + (clamp(p, lo, hi) - lo) / (hi - lo) * ih;   // axe inversé : le plus rapide en haut
  const HR = st.h ? smooth(st.h.map(v => v > 0 ? v : null), Math.round(15 / dt)) : null, H2 = HR ? HR.filter(v => v > 0) : [];
  const hLo = H2.length ? Math.min(...H2) - 5 : 0, hHi = H2.length ? Math.max(...H2) + 5 : 1, yh = v => m.t + ih - (v - hLo) / (hHi - hLo) * ih;
  const A = st.a ? st.a.filter(v => v != null) : [], aLo = A.length ? Math.min(...A) : 0, aHi = A.length ? Math.max(...A) : 1, ya = v => m.t + ih - (v - aLo) / Math.max(10, aHi - aLo) * ih * .3;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Déroulé de la séance"><g class="axis">`;
  const tStep = n * dt > 3 * 3600 ? 3600 : n * dt > 3600 ? 1800 : 600;
  for (let t = 0; t <= n * dt; t += tStep) s += `<text x="${x(t / dt)}" y="${H - 5}" text-anchor="middle">${t >= 3600 ? `${Math.floor(t / 3600)} h${t % 3600 ? pad(t % 3600 / 60) : ""}` : `${t / 60}′`}</text>`;
  const step = hi - lo > 240 ? 60 : hi - lo > 120 ? 30 : 15;
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) s += `<line class="gridline" x1="${m.l}" x2="${W - m.r}" y1="${y(p)}" y2="${y(p)}"/><text x="${m.l - 5}" y="${y(p) + 4}" text-anchor="end">${paceTxt(p)}</text>`;
  if (H2.length) [hLo + 5, (hLo + hHi) / 2, hHi - 5].forEach(v => s += `<text x="${W - m.r + 5}" y="${yh(v) + 4}" fill="var(--hr)">${Math.round(v)}</text>`);
  s += "</g>";
  if (A.length) { let d = "", pen = false; st.a.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + ya(v).toFixed(1); pen = true; });
    s += `<path d="M${x(0)},${m.t + ih}${d.replace(/^M/, "L").replace(/M/g, "L")}L${x(n - 1)},${m.t + ih}Z" fill="var(--muted)" opacity=".18"/>`; }
  if (thrPace && thrPace >= lo && thrPace <= hi) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(thrPace)}" y2="${y(thrPace)}" stroke="var(--ink)" stroke-dasharray="4 3" opacity=".5"/>`;
  if (pc) { let d = "", pen = false; pc.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); pen = true; }); s += `<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-linejoin="round" opacity=".95"/>`; }
  if (H2.length) { let d = "", pen = false; HR.forEach((v, i) => { if (!v) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + yh(v).toFixed(1); pen = true; }); s += `<path d="${d}" fill="none" stroke="var(--hr)" stroke-width="1.6" stroke-linejoin="round"/>`; }
  s += `<line id="bmCur" y1="${m.t}" y2="${m.t + ih}" stroke="var(--muted)" opacity="0"/><rect x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent" id="bmHit"/></svg>`;
  box.innerHTML = s + `<div class="legend bm-leg"><span><i style="background:var(--accent)"></i>allure (min/km, plus rapide en haut)</span>${H2.length ? `<span><i style="background:var(--hr)"></i>cardio (bpm)</span>` : ""}${A.length ? `<span><i style="background:var(--muted);opacity:.4"></i>altitude (${Math.round(aLo)}–${Math.round(aHi)} m)</span>` : ""}${thrPace && thrPace >= lo && thrPace <= hi ? `<span><i style="background:repeating-linear-gradient(90deg,var(--ink) 0 3px,transparent 3px 6px)"></i>seuil ${paceTxt(thrPace)}</span>` : ""}</div>`;
  const svg = box.querySelector("svg"), cur = box.querySelector("#bmCur"), hit = box.querySelector("#bmHit");
  const mv = e => { const r = svg.getBoundingClientRect(), i = clamp(Math.round(((e.clientX - r.left) * W / r.width - m.l) / iw * (n - 1)), 0, n - 1);
    cur.setAttribute("x1", x(i)); cur.setAttribute("x2", x(i)); cur.setAttribute("opacity", .6);
    const t = i * dt; showTip(e, `<b>${t >= 3600 ? `${Math.floor(t / 3600)} h ${pad(Math.floor(t % 3600 / 60))}` : `${Math.floor(t / 60)} min ${pad(t % 60)}`}</b>${pc && pc[i] != null ? `<br>${paceTxt(pc[i])} /km` : ""}${st.h && st.h[i] ? `<br>${st.h[i]} bpm` : ""}${st.a && st.a[i] != null ? `<br>${st.a[i]} m` : ""}${st.c && st.c[i] ? `<br>${st.c[i]} pas/min` : ""}`); };
  hit.addEventListener("pointermove", mv); hit.addEventListener("pointerdown", mv); hit.addEventListener("pointerleave", () => { hideTip(); cur.setAttribute("opacity", 0); });
}
function headerRun(a) {
  return `<header class="bm-head"><div><div class="bm-k">${B.fresh === a.id ? "Nouvelle séance · " : ""}Bilan de séance · course à pied</div><h3 id="bmTitle">${esc(a.n)}</h3>
    <div class="bm-sub">${a.dt.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à ${pad(a.dt.getHours())} h ${pad(a.dt.getMinutes())} · ${runIndoor(a) ? "tapis" : "dehors"}</div></div>
    <button class="bm-x" data-bmclose aria-label="Fermer">✕</button></header>`;
}
// séance seuil : allure seuil estimée d'après les blocs, proposée en un clic (course.js, demande de Nathan du 29/11/2026)
function thrRunHtml(a, st) {
  const e = st && !runIndoor(a) && window.Course && Course.blockEst ? Course.blockEst(st) : null;   // tapis : vitesse peu fiable
  return e ? `<section class="bm-sec"><h4>Allure seuil <small>d'après tes blocs</small></h4><p class="bm-p">${Course.blockLine(e, a)}</p></section>` : "";
}
async function openRun(a, body) {
  body.innerHTML = headerRun(a) + `<p class="note">Analyse en cours…</p>`;
  const st = await stream(a.id), thr = Charge.params().runPace, an = st ? analyzeRun(st, thr) : null;
  body.innerHTML = headerRun(a) + tilesRun(a, an) + verdictRun(a, an) + aiTop(a) + (st ? `<section class="bm-sec"><h4>Déroulé <small>allure${st.h ? ", cardio" : ""}${st.a ? " et altitude" : ""}</small></h4><div id="bmChart"></div></section>` : "")
    + zonesRunHtml(a, an) + enduRunHtml(an) + thrRunHtml(a, st) + (!st ? `<p class="note">${noStreamWhy(a)}</p>` : "")
    + aiEnd(a) + `<div class="bm-foot"><a href="https://connect.garmin.com/modern/activity/${a.id}" target="_blank" rel="noopener">Voir sur Garmin Connect ↗</a><button class="btn2" data-bmclose>Fermer</button></div>`;
  aiBind(a, body, st);
  if (window.Course && Course.bindUse) Course.bindUse(body);
  if (st) chartRun(document.getElementById("bmChart"), st, thr);
  aiAuto(a, body);
}

// Séance prévue vs réalisée : on cale le profil prévu sur la puissance (décalage de départ), puis on mesure chaque effort
function compliance(st, plan) {
  if (!plan || !plan.w || !st.p) return null;
  const dt = st.dt, ftp = plan.ftp || ftpNow(), steps = plan.w.steps, T = [], marks = [];
  let t = 0; steps.forEach((s, k) => { marks.push({ k, s, t0: t, t1: t + s.d }); t += s.d; });
  for (let i = 0, j = 0; i * dt < t; i++) { const tc = i * dt + dt / 2; while (j < marks.length - 1 && marks[j].t1 <= tc) j++; const s = marks[j].s; T.push(s.free ? null : ((s.lo + s.hi) / 2) * ftp); }
  const P = st.p.map(x => x || 0);
  let best = { off: 0, sc: -Infinity };
  for (let off = 0; off <= Math.min(180, P.length - 10); off++) {  // jusqu'à 15 min de décalage avec des pas de 5 s
    let sp = 0, st2 = 0, stt = 0, sp2 = 0, nn = 0;
    for (let i = 0; i < T.length && i + off < P.length; i++) { if (T[i] == null) continue; const p = P[i + off]; sp += p; st2 += T[i]; stt += T[i] * T[i]; sp2 += p * T[i]; nn++; }
    if (nn < 20) continue;
    const cov = sp2 / nn - sp / nn * st2 / nn, vt = stt / nn - (st2 / nn) ** 2, sc = vt > 0 ? cov / Math.sqrt(vt) : 0;
    if (sc > best.sc) best = { off, sc };
  }
  const shift = best.off * dt, rows = [];
  marks.forEach(m => { const s = m.s; if (!(s.free || s.lo >= .85) || /^(Activation|Ouverture)/.test(s.label)) return;
    const trim = s.d >= 120 ? Math.min(30, s.d * .1) : 0, a0 = Math.floor((m.t0 + shift + trim) / dt), a1 = Math.ceil((m.t1 + shift - trim) / dt);
    const seg = P.slice(a0, Math.max(a0 + 1, a1)), H = st.h ? st.h.slice(a0, a1).filter(x => x > 0) : [];
    if (!seg.length || a0 >= P.length) { rows.push({ s, miss: true }); return; }
    const avg = seg.reduce((x, y) => x + y, 0) / seg.length, tgt = s.free ? null : (s.lo + s.hi) / 2 * ftp;
    rows.push({ s, avg, tgt, ratio: tgt ? avg / tgt : null, hr: H.length ? Math.max(...H) : null, t0: m.t0 + shift }); });
  // regroupement des efforts identiques consécutifs (séries de 30/15, intervalles)
  const groups = []; rows.forEach(r => { const g = groups[groups.length - 1];
    if (g && !r.s.free && !g.free && g.d === r.s.d && Math.abs(g.lo - r.s.lo) < .001 && r.s.label.split(" ")[0] === g.label.split(" ")[0] && !(r.s.label.startsWith("Série") && r.s.label.split("·")[0] !== g.label.split("·")[0])) { g.rows.push(r); return; }
    groups.push({ d: r.s.d, lo: r.s.lo, free: !!r.s.free, label: r.s.label, rows: [r] }); });
  const scored = rows.filter(r => r.ratio != null);
  const inT = scored.filter(r => r.ratio >= .95 && r.ratio <= 1.1).length;
  return { shift, groups, n: scored.length, inT, mean: scored.length ? scored.reduce((s, r) => s + r.ratio, 0) / scored.length : null, missed: rows.filter(r => r.miss).length };
}

// ------------------------------------------------------------------ Vent subi (sorties dehors)
const PHY = { cda: .34, crr: .006, bike: 9.5, eta: .97, g: 9.81 };
function powerAt(v, M, gr, vw, rho) { const th = Math.atan(gr), va = v + vw; return (M * PHY.g * (PHY.crr * Math.cos(th) + Math.sin(th)) * v + .5 * rho * PHY.cda * va * Math.abs(va) * v) / PHY.eta; }
function speedFor(P, M, gr, vw, rho) { let lo = .3, hi = 25; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (powerAt(m, M, gr, vw, rho) > P) hi = m; else lo = m; } return (lo + hi) / 2; }
function brg(a, b) { const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0])), x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1])); return (deg(Math.atan2(y, x)) + 360) % 360; }
async function windFor(st) {
  if (!st.g || !st.v) return null;
  const pts = st.g.filter(p => p && p.length === 2); if (pts.length < 20) return null;
  const lat = pts.reduce((s, p) => s + p[0], 0) / pts.length, lon = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const t0 = new Date(st.t0), t1 = new Date(t0.getTime() + st.n * st.dt * 1000), d0 = t0.toISOString().slice(0, 10), d1 = t1.toISOString().slice(0, 10);
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${d0},${d1}`;
  if (!B.wx[key]) B.wx[key] = (async () => {
    const q = `latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=wind_speed_10m,wind_direction_10m,temperature_2m&start_date=${d0}&end_date=${d1}&timezone=GMT`;
    for (const host of ["https://api.open-meteo.com/v1/forecast", "https://archive-api.open-meteo.com/v1/archive"]) {
      try { const r = await fetch(`${host}?${q}`); if (!r.ok) continue; const j = await r.json(); if (j.hourly && j.hourly.wind_speed_10m && j.hourly.wind_speed_10m.some(v => v != null)) return j.hourly; } catch (e) {}
    }
    return null; })();
  const h = await B.wx[key]; if (!h) return null;
  const hourIdx = new Map(h.time.map((t, i) => [t, i]));
  const at = ms => { const d = new Date(ms), k = d.toISOString().slice(0, 13) + ":00", i = hourIdx.get(k); if (i == null) return null; const j = Math.min(h.time.length - 1, i + 1), f = d.getUTCMinutes() / 60;
    const u = q => h.wind_speed_10m[q] * Math.sin(rad(h.wind_direction_10m[q])), v = q => h.wind_speed_10m[q] * Math.cos(rad(h.wind_direction_10m[q]));
    const U = u(i) + (u(j) - u(i)) * f, V = v(i) + (v(j) - v(i)) * f; return { ws: Math.hypot(U, V), wd: (deg(Math.atan2(U, V)) + 360) % 360, temp: h.temperature_2m[i] }; };
  const M = (kgNow() || 75) + PHY.bike, seg = [];
  let face = 0, dos = 0, cote = 0, calme = 0, headSum = 0, tt = 0, wsSum = 0, pSum = 0, p4 = 0;
  for (let i = 0; i < st.n - 1; i++) {
    const g1 = st.g[i], g2 = st.g[i + 1], v = st.v[i]; if (!g1 || !g2 || !v || v < 80) continue;  // à l'arrêt ou sans position
    const w = at(new Date(st.t0).getTime() + i * st.dt * 1000); if (!w) continue;
    const b = brg(g1, g2), head = w.ws * Math.cos(rad(w.wd - b)), vs = v / 36;  // m/s
    const gr = st.a && st.a[i] != null && st.a[i + 1] != null ? clamp((st.a[i + 1] - st.a[i]) / Math.max(1, vs * st.dt), -.12, .12) : 0;
    const rho = 1.225 * 288.15 / (273.15 + (w.temp ?? 15)), P = Math.max(0, powerAt(vs, M, gr, head / 3.6 * .75, rho));
    seg.push({ d: vs * st.dt, gr, head, rho });
    const c = w.ws < 8 ? "calme" : head > w.ws * .5 ? "face" : head < -w.ws * .5 ? "dos" : "cote";
    if (c === "face") face += st.dt; else if (c === "dos") dos += st.dt; else if (c === "cote") cote += st.dt; else calme += st.dt;
    headSum += head * st.dt; wsSum += w.ws * st.dt; tt += st.dt; pSum += P * st.dt; p4 += P ** 4 * st.dt;
  }
  if (tt < 600) return null;
  // coût du vent : même parcours à puissance constante (ta moyenne estimée), avec puis sans le vent
  const avgP = pSum / tt, Pc = Math.max(80, avgP); let tW = 0, t0w = 0;
  seg.forEach(q => { tW += q.d / speedFor(Pc, M, q.gr, q.head / 3.6 * .75, q.rho); t0w += q.d / speedFor(Pc, M, q.gr, 0, q.rho); });
  return { face: face / tt, dos: dos / tt, cote: cote / tt, calme: calme / tt, head: headSum / tt, ws: wsSum / tt, cost: tW - t0w, avgP, np: Math.pow(p4 / tt, .25), M, Pc };
}

// ------------------------------------------------------------------ Fenêtre de bilan
function ensureModal() {
  let m = document.getElementById("bmBack");
  if (m) return m;
  m = document.createElement("div"); m.id = "bmBack"; m.className = "bm-back"; m.hidden = true;
  m.innerHTML = `<div class="bm" role="dialog" aria-modal="true" aria-labelledby="bmTitle"><div id="bmBody"></div></div>`;
  document.body.appendChild(m);
  m.addEventListener("click", e => { if (e.target === m || e.target.closest("[data-bmclose]")) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !m.hidden) close(); });
  return m;
}
function close() { B.fresh = null; const m = document.getElementById("bmBack"); if (m) { m.hidden = true; document.documentElement.classList.remove("bm-open"); } hideTip(); }
async function open(id) {
  const a = (S.all || []).find(x => x.id === id); if (!a) return;
  const m = ensureModal(); m.hidden = false; document.documentElement.classList.add("bm-open");
  const body = document.getElementById("bmBody");
  if (isRun(a)) return openRun(a, body);
  body.innerHTML = header(a) + `<p class="note">Analyse en cours…</p>`;
  const st = await stream(id);
  const plan = window.Plan && Plan.plannedFor ? Plan.plannedFor(a.d.slice(0, 10), "bike") : null;
  const an = st ? analyze(a, st) : null;
  const co = st && plan && st.p && plan.place === "mw" && isIndoor(a) ? compliance(st, plan) : null;
  const blk = st ? blocks(st, ftpNow()) : [];
  body.innerHTML = header(a) + tiles(a, an) + verdict(a, an, co, plan) + aiTop(a) + (st ? `<section class="bm-sec"><h4>Déroulé <small>${st.p ? "puissance" : "vitesse"}${st.h ? " et cardio" : ""}${co ? " · en pointillés : le prévu" : ""}</small></h4><div id="bmChart"></div></section>` : "")
    + blocksHtml(blk) + (co ? planTable(co) : "") + zonesHtml(a, an) + enduHtml(an) + (!isIndoor(a) && st && st.g ? `<section class="bm-sec" id="bmWind"><h4>Vent subi</h4><p class="note">Récupération de la météo du jour…</p></section>` : "")
    + (!st ? `<p class="note">${noStreamWhy(a)}</p>` : "")
    + aiEnd(a) + `<div class="bm-foot"><a href="https://connect.garmin.com/modern/activity/${a.id}" target="_blank" rel="noopener">Voir sur Garmin Connect ↗</a><button class="btn2" data-bmclose>Fermer</button></div>`;
  aiBind(a, body, st);
  if (st) chart(document.getElementById("bmChart"), st, co ? { plan, shift: co.shift } : null, blk);
  if (!isIndoor(a) && st && st.g) { const w = await windFor(st).catch(() => null), box = document.getElementById("bmWind"); if (box) box.innerHTML = windHtml(a, w); }
  aiAuto(a, body);
}
// ------------------------------------------------------------------ Commentaire de l'entraîneur (IA, Gemini par l'Apps Script de synchro)
// À la demande seulement (bouton), jamais automatique. Refonte du 13/11/2026 : l'IA complète le bilan au lieu de le redire.
// Envoyé (IA.full) : le sujet (séance située par rapport à maintenant : « faite aujourd'hui à 18 h 22 ») ; ce que le bilan affiche
// (tuiles, constat, zones, prévu / réalisé), sans le nom de la sortie (il peut contenir un lieu) ; ce qu'il n'affiche pas (déroulé
// par tranches, séances comparables, nuit d'avant, séances du même jour et des 3 jours d'avant : IA.sessionExtra) ; puis les données
// générales. Gardé sur l'appareil (aiNote:<id>, 40 au plus) avec sa date ; un commentaire d'avant la refonte (sans v) n'est plus montré.
const K_AI = "aiNote:", AI_NOTE_V = 2;
function aiHtml(a) {
  if (!window.Sync || !Sync.configured || !Sync.configured()) return "";
  let c = LS.get(K_AI + a.id, null); if (!c || c.v !== AI_NOTE_V || !c.t) c = null;
  const txt = c ? (window.IA && IA.html ? IA.html(c.t) : `<p>${esc(c.t)}</p>`) : "";
  return `<section class="bm-sec" id="bmAi"><h4>Commentaire de l'entraîneur <small>IA (Gemini) : ce que le bilan ne dit pas${c && window.IA && IA.stamp ? ` · demandé ${IA.stamp(c.at)}` : ""}</small></h4>
    ${c ? `<div class="bm-p iatx">${txt}</div><button class="btn2" data-ai="1">Redemander</button>` : `<button class="btn2" data-ai="1">Demander un commentaire</button>`}<p class="note" id="bmAiMsg">${c && c.old ? esc(c.old) : ""}</p></section>`;
}
// texte du bilan affiché : libellés, valeurs et paragraphes séparés (le clone n'est pas affiché, textContent n'a pas de retours à la ligne)
function aiPage(body) {
  const box = body.cloneNode(true);
  box.querySelectorAll(".bm-head, #bmChart, .bm-foot, #bmAi, svg, .bm-zbar, .bm-leg").forEach(e => e.remove());   // l'en-tête porte le nom de la sortie
  box.querySelectorAll("*").forEach(e => e.append(" "));
  box.querySelectorAll(".tile .l").forEach(e => e.append(" : "));
  box.querySelectorAll(".tile .s").forEach(e => { const t = e.textContent.trim(); e.textContent = t ? ` (${t})` : ""; });
  box.querySelectorAll(".bm-zleg span").forEach(e => e.append(" ; "));
  box.querySelectorAll("h4").forEach(e => e.append(" : "));
  box.querySelectorAll(".tile, p, h4, li, tr, .bm-zleg").forEach(e => e.append("\n"));
  box.querySelectorAll("td, th").forEach(e => e.append(" | "));
  return box.textContent.replace(/[ \t\u00a0]+/g, " ").replace(/ ([.,)])/g, "$1").replace(/\( /g, "(").replace(/ *\n[\s]*/g, "\n").replace(/ : :/g, " :").replace(/[;|:] *\n/g, "\n").trim().slice(0, 4200);
}
function aiCtx(a, body, st) {
  const page = aiPage(body);
  if (!window.IA || !IA.full) return page;
  return IA.full({ kind: "seance", about: IA.sessionAbout(a), page, extra: IA.sessionExtra(a, st), focus: a.id });
}
// Nouvelle séance (pop-up après la synchro, demande de Nathan du 20/12/2026) : le commentaire est placé sous le constat et demandé
// tout seul, une fois le bilan complet (vent compris) ; un commentaire déjà gardé pour cette séance n'est pas redemandé.
const aiTop = a => B.fresh === a.id ? aiHtml(a) : "", aiEnd = a => B.fresh === a.id ? "" : aiHtml(a);
function aiAuto(a, body) {
  if (B.fresh !== a.id) return;
  const c = LS.get(K_AI + a.id, null), btn = body.querySelector("#bmAi [data-ai]");
  if (btn && !(c && c.v === AI_NOTE_V && c.t)) btn.click();
}
function aiBind(a, body, st) {
  const sec = body.querySelector("#bmAi"); if (!sec) return;
  sec.querySelector("[data-ai]").onclick = async e => {
    const btn = e.currentTarget, msg = sec.querySelector("#bmAiMsg");
    btn.disabled = true; msg.textContent = "L'entraîneur lit ton bilan…";
    if (window.IA) await IA.ready();
    const ctx = aiCtx(a, body, st);
    try {
      const j = await Sync.ai({ kind: "seance", ctx });
      try { localStorage.setItem(K_AI + a.id, JSON.stringify({ t: j.text, at: Date.now(), m: j.model, v: AI_NOTE_V, old: window.IA && IA.stale ? IA.stale(j) : "" }));
        const ks = Object.keys(localStorage).filter(k => k.startsWith(K_AI)).sort((x, y) => (LS.get(x, {}).at || 0) - (LS.get(y, {}).at || 0)); ks.slice(0, Math.max(0, ks.length - 40)).forEach(k => localStorage.removeItem(k)); } catch (err) {}
      sec.outerHTML = aiHtml(a); aiBind(a, body, st);
    } catch (err) { msg.textContent = "Commentaire indisponible : " + err.message + "."; btn.disabled = false; }
  };
}
function noStreamWhy(a) {
  const days = (Date.now() - a.dt) / 864e5;
  return days > 42 ? "Le détail seconde par seconde n'est gardé que pour les sorties des 6 dernières semaines : bilan limité au résumé Garmin." : "Le détail de cette séance arrive au prochain passage de la mise à jour Garmin (toutes les heures).";
}
function header(a) {
  const T = window.Plan && Plan.TYPES, pl = window.Plan && Plan.plannedFor ? Plan.plannedFor(a.d.slice(0, 10), "bike") : null;
  return `<header class="bm-head"><div><div class="bm-k">${B.fresh === a.id ? "Nouvelle séance · " : ""}Bilan de séance${pl ? ` · prévu : <span class="bm-badge" style="--tc:${T[pl.t].c}">${T[pl.t].l}</span>` : ""}</div><h3 id="bmTitle">${esc(a.n)}</h3>
    <div class="bm-sub">${a.dt.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à ${pad(a.dt.getHours())} h ${pad(a.dt.getMinutes())} · ${isIndoor(a) ? "home trainer" : "dehors"}</div></div>
    <button class="bm-x" data-bmclose aria-label="Fermer">✕</button></header>`;
}
function tiles(a, an) {
  const t = (l, v, s) => `<div class="tile"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s || "&nbsp;"}</div></div>`, L = [];
  L.push(t("Durée", hms(an ? an.moving : a.mt), a.et > a.mt + 120 ? `${hms(a.et)} au total` : ""));
  if (!isIndoor(a) || a.km > 1) L.push(t("Distance", `${nf(a.km, 1)}<small> km</small>`, isIndoor(a) ? "virtuelle" : `${nf(a.km / Math.max(1, a.mt) * 3600, 1)} km/h · ${nf(a.el)} m D+`));
  const np = an && an.np ? an.np : a.np, ap = an && an.avgP ? an.avgP : a.w;
  if (ap > 0) L.push(t("Puissance", `${nf(ap)}<small> W</small>`, np ? `normalisée ${nf(np)} W` : ""));
  const ftp = ftpNow(), IF = np ? np / ftp : null;
  if (IF) L.push(t("Intensité", `${nf(IF * 100)}<small> % FTP</small>`, `≈ ${nf(an && an.tss ? an.tss : a.mt / 3600 * IF * IF * 100)} TSS`));
  const hr = an && an.avgH ? an.avgH : a.hr; if (hr > 0) L.push(t("Cardio", `${nf(hr)}<small> bpm</small>`, an && an.maxH ? `max ${nf(an.maxH)} bpm` : ""));
  if (a.te > 0) L.push(t("Effet aérobie", nf(a.te, 1), a.tl ? `charge Garmin ${a.tl}` : ""));
  return `<div class="tiles bm-tiles">${L.join("")}</div>`;
}
function verdict(a, an, co, plan) {
  const T = window.Plan && Plan.TYPES, L = [], hm = hrMax();
  if (co && co.n) {
    const m = co.mean, ok = co.inT / co.n;
    L.push(`<b>${ok >= .8 && m >= .95 ? "Séance réussie" : m >= .9 ? "Séance presque complète" : "Séance en dessous du prévu"}</b> : ${co.inT}/${co.n} effort${co.n > 1 ? "s" : ""} dans la cible, ${pct(m)} de la puissance visée en moyenne${co.missed ? `, ${co.missed} non réalisé${co.missed > 1 ? "s" : ""} (séance écourtée)` : ""}.`);
  } else if (plan) L.push(`Prévu ce jour-là : <b>${esc(plan.w.title)}</b>${plan.place === "out" ? " (dehors, au cardio)" : ""}.`);
  if (an && an.t90 >= 60 && plan && /^vo2|^test/.test(plan.t)) L.push(`${hms(an.t90)} au-dessus de 90 % de ta FC max (${Math.round(.9 * hm)} bpm) : ${an.t90 >= 600 ? "très bon stimulus VO2max" : an.t90 >= 300 ? "bon stimulus VO2max" : "un peu court pour un vrai travail VO2max, le cœur monte avec retard sur les efforts courts"}.`);
  else if (an && an.t90 >= 300) L.push(`${hms(an.t90)} au-dessus de 90 % de ta FC max.`);
  if (an && an.pz) { const easy = (an.pz[0] + an.pz[1]) / Math.max(1, an.pz.reduce((s, x) => s + x, 0));
    if (plan && (plan.t === "end" || plan.t === "rec") && easy < .75) L.push(`Pour une séance ${plan.t === "rec" ? "de récupération" : "d'endurance"}, seulement ${pct(easy)} du temps en zones 1-2 : ${plan.t === "rec" ? "trop appuyé pour bien récupérer" : "garde ces jours vraiment faciles pour réussir les séances dures"}.`);
    else if (!plan && easy >= .85 && an.moving >= 2400) L.push(`Endurance bien dosée : ${pct(easy)} du temps en zones 1-2.`); }
  if (an && an.dec != null && an.steady) L.push(`Dérive cardiaque ${nf(an.dec, 1)} % sur ${hms(an.moving)} : ${an.dec < 5 ? "endurance solide (moins de 5 %)" : an.dec < 8 ? "correcte, la fatigue se fait sentir en fin de séance" : "élevée : manque d'endurance de base, chaleur ou hydratation"}.`);
  if (!isIndoor(a)) {
    const mvT = an ? an.moving : a.mt, sp = a.km / Math.max(1, a.mt) * 3600, hr = an && an.avgH ? an.avgH : a.hr;
    const Z = an && an.hz ? an.hz : a.hz, zi = Z ? Z.indexOf(Math.max(...Z)) : -1;
    L.unshift(`${hms(mvT)} à <b>${nf(sp, 1)} km/h</b> de moyenne${hr ? `, cardio moyen ${nf(hr)} bpm` : ""}${zi >= 0 ? `, surtout en ${HZL[zi]}` : ""}${plan && plan.place === "out" ? ` · prévu : ${esc(plan.w.title)}` : ""}.`);
  }
  if (!L.length) L.push("Séance sur home trainer.");
  return `<div class="bm-verdict">${L.map(x => `<p>${x}</p>`).join("")}</div>`;
}
function planTable(co) {
  const rows = co.groups.map(g => { const R = g.rows.filter(r => !r.miss), n = g.rows.length;
    if (!R.length) return `<tr><td>${n > 1 ? `${n} × ` : ""}${hms(g.d)}</td><td>${esc(g.label.split(" ")[0])}</td><td colspan="2" class="bm-ko">non réalisé</td></tr>`;
    const avg = R.reduce((s, r) => s + r.avg, 0) / R.length, tgt = R[0].tgt, hr = R.map(r => r.hr).filter(Boolean);
    const ratio = tgt ? avg / tgt : null, cls = ratio == null ? "" : ratio >= .95 && ratio <= 1.1 ? "bm-ok" : ratio >= .9 ? "bm-mid" : "bm-ko";
    const name = g.free ? g.label.replace(/^[A-Z ]+:\s*/, "") : g.label.replace(/ · \d+\/\d+$/, "").replace(/\s\d+\/\d+$/, "");
    const extra = g.free && g.d >= 1100 ? ` → FTP estimée <b>${nf(avg * .95)} W</b>` : "";
    return `<tr><td>${n > 1 ? `${n} × ` : ""}${hms(g.d)}</td><td>${esc(name)}</td><td class="${cls}"><b>${nf(avg)} W</b>${tgt ? `<small>visé ${nf(tgt)} W · ${pct(ratio)}</small>` : `<small>effort libre${extra}</small>`}</td><td>${hr.length ? `${Math.max(...hr)} bpm<small>FC max</small>` : ""}</td></tr>`; }).join("");
  return `<section class="bm-sec"><h4>Prévu et réalisé <small>${co.shift ? `séance lancée ${hms(co.shift)} après le début de l'enregistrement` : "efforts mesurés sans les premières secondes de montée en puissance"}</small></h4><table class="bm-tab"><tbody>${rows}</tbody></table></section>`;
}
function zonesHtml(a, an) {
  let Z = null, names, cols, title;
  if (an && an.pz) { Z = an.pz; names = PZ.map(z => z[1]); cols = PZ.map(z => z[2]); title = `Zones de puissance <small>FTP ${ftpNow()} W</small>`; }
  else if (an && an.hz) { Z = an.hz; names = HZN; cols = HZC; title = "Zones cardio"; }
  else if (a.pz) { Z = a.pz; names = PZ.map(z => z[1]); cols = PZ.map(z => z[2]); title = "Zones de puissance <small>calcul Garmin</small>"; }
  else if (a.hz) { Z = a.hz; names = HZN; cols = HZC; title = "Zones cardio <small>calcul Garmin</small>"; }
  if (!Z) return "";
  const tot = Z.reduce((s, x) => s + x, 0) || 1;
  return `<section class="bm-sec"><h4>${title}</h4><div class="bm-zbar">${Z.map((x, i) => x ? `<div style="width:${x / tot * 100}%;background:${cols[i]}" title="${names[i]} : ${hms(x)}"></div>` : "").join("")}</div>
    <div class="bm-zleg">${Z.map((x, i) => x >= 30 ? `<span><i style="background:${cols[i]}"></i>${names[i]} <b>${hms(x)}</b> ${nf(x / tot * 100)} %</span>` : "").join("")}</div></section>`;
}
function enduHtml(an) {
  if (!an || an.ef == null) return "";
  return `<section class="bm-sec"><h4>Moteur aérobie</h4><p class="bm-p">Efficacité : <b>${nf(an.ef, 2)} W par battement</b> (puissance normalisée ÷ cardio moyen). Plus elle monte d'une séance d'endurance à l'autre, plus tu pousses de watts au même cardio.${an.dec != null ? ` Dérive cardiaque : <b>${nf(an.dec, 1)} %</b>${an.steady ? "" : " (séance fractionnée : à prendre avec des pincettes)"}.` : ""}</p></section>`;
}
function windHtml(a, w) {
  if (!w) return `<h4>Vent subi</h4><p class="note">Météo du jour indisponible pour cette sortie.</p>`;
  const cost = w.cost, c = Math.abs(cost) >= 60;
  return `<h4>Vent subi <small>${nf(w.ws)} km/h en moyenne sur ton parcours</small></h4>
    <div class="bm-zbar"><div style="width:${w.face * 100}%;background:var(--bad)"></div><div style="width:${w.cote * 100}%;background:var(--warn)"></div><div style="width:${w.dos * 100}%;background:var(--good)"></div><div style="width:${w.calme * 100}%;background:var(--z1)"></div></div>
    <div class="bm-zleg"><span><i style="background:var(--bad)"></i>face <b>${pct(w.face)}</b></span><span><i style="background:var(--warn)"></i>côté <b>${pct(w.cote)}</b></span><span><i style="background:var(--good)"></i>dos <b>${pct(w.dos)}</b></span>${w.calme > .02 ? `<span><i style="background:var(--z1)"></i>faible <b>${pct(w.calme)}</b></span>` : ""}</div>
    <p class="bm-p">${c ? `À puissance égale (≈ ${nf(w.Pc)} W), le vent ${cost > 0 ? "t'a coûté" : "t'a fait gagner"} <b>environ ${hms(Math.abs(cost))}</b> sur ce parcours par rapport à une journée sans vent.` : "Le vent n'a quasiment rien changé à ton temps sur ce parcours."} Puissance estimée : <b>≈ ${nf(w.avgP)} W</b> de moyenne.</p>
    <p class="note">Estimation sans capteur de puissance : vent à 10 m au centre du parcours, modèle physique (${nf(w.M - PHY.bike)} kg + vélo). En groupe, l'abri fausse le calcul.</p>`;
}
// ------------------------------------------------------------------ Blocs durs repérés et comparés (design v2, 10/11/2026)
// Un bloc = puissance moyenne sur 60 s (centrée) ≥ 85 % de la FTP, trous de 45 s au plus comblés, 2 min au moins.
// Un 30/15 à 115 % / 50 % fait ~93 % de moyenne : une série entière compte pour un bloc. Dérive = coût cardiaque par watt du dernier bloc contre le premier.
const BLK = { win: 60, thr: .85, gap: 45, min: 120, max: 12, flat: 3 };
function blocks(st, ftp) {
  if (!st || !st.p || !(ftp > 0)) return [];
  const dt = st.dt || 1, n = st.n || st.p.length, P = st.p.map(x => x || 0), h = Math.max(1, Math.round(BLK.win / dt / 2)), cs = [0];
  for (let i = 0; i < n; i++) cs.push(cs[i] + P[i]);
  const on = Array.from({ length: n }, (_, i) => { const a = Math.max(0, i - h), b = Math.min(n, i + h + 1); return (cs[b] - cs[a]) / (b - a) >= BLK.thr * ftp; });
  const seg = []; let i = 0;
  while (i < n) { if (!on[i]) { i++; continue; } let j = i; while (j < n && on[j]) j++; seg.push([i, j]); i = j; }
  const merged = []; seg.forEach(sg => { const L = merged[merged.length - 1]; if (L && (sg[0] - L[1]) * dt <= BLK.gap) L[1] = sg[1]; else merged.push(sg.slice()); });
  // bords recalés sur la puissance réelle (moyenne 10 s) : la moyenne de 60 s rogne ou déborde de ~30 s à chaque bout
  const w10 = Math.max(1, Math.round(10 / dt)), T = BLK.thr * ftp, avg = (a, b) => { a = Math.max(0, a); b = Math.min(n, b); return b > a ? (cs[b] - cs[a]) / (b - a) : 0; };
  merged.forEach(sg => { let [a, b] = sg;
    while (a > 0 && avg(a - 1, a - 1 + w10) >= T) a--; while (a < b - w10 && avg(a, a + w10) < T) a++;
    while (b < n && avg(b + 1 - w10, b + 1) >= T) b++; while (b > a + w10 && avg(b - w10, b) < T) b--;
    sg[0] = a; sg[1] = b; });
  return merged.filter(([a, b]) => (b - a) * dt >= BLK.min).slice(0, BLK.max).map(([a, b]) => {
    const p = P.slice(a, b), hr = st.h ? st.h.slice(a, b).filter(v => v > 0) : [];
    return { i0: a, i1: b, t: a * dt, d: (b - a) * dt, w: p.reduce((x, y) => x + y, 0) / p.length, h: hr.length ? hr.reduce((x, y) => x + y, 0) / hr.length : null, hmax: hr.length ? Math.max(...hr) : null };
  });
}
function blocksAnswer(B0) {
  // on compare les blocs du corps de séance : à ±6 % de la puissance médiane (un bout d'échauffement ou un sprint final n'entre pas)
  const med = B0.map(b => b.w).sort((a, b) => a - b)[Math.floor((B0.length - 1) / 2)], B = B0.filter(b => Math.abs(b.w / med - 1) <= .06);
  if (B.length < 2) return "";
  const f = B[0], l = B[B.length - 1], wr = Math.abs(l.w - f.w) / f.w * 100;
  const same = wr < 3 ? (Math.round(f.w) === Math.round(l.w) ? `${B.length} blocs réguliers à ${nf(f.w)} W` : `${B.length} blocs réguliers, ${nf(f.w)} puis ${nf(l.w)} W`) : `${B.length} blocs, de ${nf(f.w)} à ${nf(l.w)} W`;
  if (!(f.h && l.h)) return same + ".";
  const drift = ((l.h / l.w) / (f.h / f.w) - 1) * 100, dh = l.h - f.h;
  if (Math.abs(drift) < BLK.flat) return `${same}, et le cœur ${Math.abs(dh) < .5 ? "identique" : `${dh > 0 ? "+" : "−"}${nf(Math.abs(dh))} bpm`} sur le dernier : pas de dérive.`;
  return drift > 0 ? `${same} : le dernier a coûté ${nf(drift)} % de cardio de plus par watt que le premier, la fatigue est montée.`
    : `${same} : le cœur est ${nf(-drift)} % plus bas par watt sur le dernier, aucune dérive.`;
}
function blocksHtml(B) {
  if (B.length < 2 || !blocksAnswer(B)) return "";
  const rows = B.map((b, k) => `<tr><td><span class="bm-bn">${k + 1}</span></td><td>${hms(b.d)}</td><td><b>${nf(b.w)} W</b></td><td>${b.h ? nf(b.h) : "–"}</td><td>${b.hmax ? nf(b.hmax) : "–"}</td></tr>`).join("");
  return `<section class="bm-sec"><h4>Blocs durs <small>repérés tout seuls, numérotés sur le graphe</small></h4><p class="bm-p">${blocksAnswer(B)}</p>
    <table class="bm-tab bm-blk"><thead><tr><th>bloc</th><th>durée</th><th>puissance</th><th>cardio moy.</th><th>cardio max</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="meth"><span>moyenne 60 s ≥ ${Math.round(BLK.thr * 100)} % de FTP (${nf(ftpNow())} W), 2 min au moins</span><span>n = ${B.length}</span></div></section>`;
}
function chart(box, st, cmp, blk) {
  if (!box) return;
  const W = Math.max(300, box.clientWidth || 600), H = 200, m = { l: 34, r: 34, t: 10, b: 22 }, iw = W - m.l - m.r, ih = H - m.t - m.b, n = st.n, dt = st.dt;
  const smooth = (arr, w) => { if (!arr || w <= 1) return arr; return arr.map((v, i) => { if (v == null) return null; let s_ = 0, c = 0; for (let k = Math.max(0, i - w + 1); k <= i; k++) if (arr[k] != null) { s_ += arr[k]; c++; } return c ? s_ / c : null; }); };
  const isP = !!(st.p && st.p.some(x => x > 0));
  const main = isP ? smooth(st.p, Math.round(20 / dt)) : st.v ? smooth(st.v.map(x => x == null ? null : x / 10), Math.round(60 / dt)) : null;
  const HR = st.h ? smooth(st.h.map(v => v > 0 ? v : null), Math.round(15 / dt)) : null;
  const maxV = main ? Math.max(...main.filter(x => x != null)) * 1.08 || 1 : 1;
  const x = i => m.l + i / Math.max(1, n - 1) * iw, y = v => m.t + ih - v / maxV * ih;
  const H2 = HR ? HR.filter(v => v > 0) : [], hLo = H2.length ? Math.min(...H2) - 5 : 0, hHi = H2.length ? Math.max(...H2) + 5 : 1, yh = v => m.t + ih - (v - hLo) / (hHi - hLo) * ih;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Déroulé de la séance"><g class="axis">`;
  const tStep = n * dt > 3 * 3600 ? 3600 : n * dt > 3600 ? 1800 : 600;
  for (let t = 0; t <= n * dt; t += tStep) s += `<text x="${x(t / dt)}" y="${H - 5}" text-anchor="middle">${t >= 3600 ? `${Math.floor(t / 3600)} h${t % 3600 ? pad(t % 3600 / 60) : ""}` : `${t / 60}′`}</text>`;
  if (main) [.25, .5, .75, 1].forEach(f => { const v = Math.round(maxV * f / 10) * 10; s += `<line class="gridline" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 5}" y="${y(v) + 4}" text-anchor="end">${v}</text>`; });
  if (H2.length) [hLo + 5, (hLo + hHi) / 2, hHi - 5].forEach(v => s += `<text x="${W - m.r + 5}" y="${yh(v) + 4}" fill="var(--hr)">${Math.round(v)}</text>`);
  s += "</g>";
  if (main) { let d = "", pen = false; main.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1); pen = true; });
    // puissance : aire colorée par zone, comme le graphe de séance de MyWhoosh / Zwift (bandes nettes, pas de fondu)
    let fill = "var(--accent)", defs = "";
    if (isP) { const ftp = ftpNow(), zc = v => (PZ.find(z => v / ftp < z[0]) || PZ[PZ.length - 1])[2]; let stops = "", prev = null;
      main.forEach((v, i) => { const c = v == null ? prev : zc(v); if (c !== prev) { const o = (i / Math.max(1, n - 1) * 100).toFixed(2); if (prev) stops += `<stop offset="${o}%" stop-color="${prev}"/>`; stops += `<stop offset="${o}%" stop-color="${c}"/>`; prev = c; } });
      stops += `<stop offset="100%" stop-color="${prev}"/>`;
      defs = `<defs><linearGradient id="bmZ" gradientUnits="userSpaceOnUse" x1="${m.l}" x2="${W - m.r}" y1="0" y2="0">${stops}</linearGradient></defs>`; fill = "url(#bmZ)"; }
    s += `${defs}<path d="M${x(0)},${y(0)}${d.replace(/^M/, "L").replace(/M/g, "L")}L${x(n - 1)},${y(0)}Z" fill="${fill}" opacity="${isP ? .62 : .28}"/><path d="${d}" fill="none" stroke="${isP ? "var(--ink)" : "var(--accent)"}" stroke-width="1" opacity="${isP ? .45 : .9}"/>`; }
  if (cmp && isP) { let t = cmp.shift, d = ""; cmp.plan.w.steps.forEach(stp => { const a = stp.free ? null : stp.lo * cmp.plan.ftp, b = stp.free ? null : stp.hi * cmp.plan.ftp;
      if (a != null) d += `M${x(t / dt).toFixed(1)},${y(a).toFixed(1)}L${x((t + stp.d) / dt).toFixed(1)},${y(b).toFixed(1)}`; t += stp.d; });
    s += `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="4 3" opacity=".75"/>`; }
  if (H2.length) { let d = "", pen = false; HR.forEach((v, i) => { if (!v) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + yh(v).toFixed(1); pen = true; }); s += `<path d="${d}" fill="none" stroke="var(--hr)" stroke-width="1.8" stroke-linejoin="round"/>`; }
  if (blk && blk.length >= 2) blk.forEach((b, k) => { const xa = x(b.i0), xb = x(b.i1 - 1), xc = (xa + xb) / 2;
    s += `<line x1="${xa.toFixed(1)}" x2="${xb.toFixed(1)}" y1="${m.t + 2}" y2="${m.t + 2}" stroke="var(--ink)" stroke-width="1.5"/><circle cx="${xc.toFixed(1)}" cy="${m.t + 2}" r="7" fill="var(--ink)"/><text x="${xc.toFixed(1)}" y="${m.t + 5.5}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--card)">${k + 1}</text>`; });
  s += `<line id="bmCur" y1="${m.t}" y2="${m.t + ih}" stroke="var(--muted)" opacity="0"/><rect x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent" id="bmHit"/></svg>`;
  box.innerHTML = s + `<div class="legend bm-leg"><span><i style="background:${isP ? "linear-gradient(90deg,var(--z2) 0 33%,var(--z4) 33% 66%,var(--z6) 66%)" : "var(--accent)"}"></i>${isP ? "puissance (W), couleur de la zone" : "vitesse (km/h)"}</span>${H2.length ? `<span><i style="background:var(--hr)"></i>cardio (bpm)</span>` : ""}${cmp && isP ? `<span><i style="background:repeating-linear-gradient(90deg,var(--ink) 0 3px,transparent 3px 6px)"></i>prévu</span>` : ""}</div>`;
  const svg = box.querySelector("svg"), cur = box.querySelector("#bmCur"), hit = box.querySelector("#bmHit");
  const mv = e => { const r = svg.getBoundingClientRect(), i = clamp(Math.round(((e.clientX - r.left) * W / r.width - m.l) / iw * (n - 1)), 0, n - 1);
    cur.setAttribute("x1", x(i)); cur.setAttribute("x2", x(i)); cur.setAttribute("opacity", .6);
    const t = i * dt; showTip(e, `<b>${t >= 3600 ? `${Math.floor(t / 3600)} h ${pad(Math.floor(t % 3600 / 60))}` : `${Math.floor(t / 60)} min ${pad(t % 60)}`}</b>${st.p && st.p[i] != null ? `<br>${st.p[i]} W` : ""}${st.h && st.h[i] ? `<br>${st.h[i]} bpm` : ""}${st.v && st.v[i] != null ? `<br>${nf(st.v[i] / 10, 1)} km/h` : ""}`); };
  hit.addEventListener("pointermove", mv); hit.addEventListener("pointerdown", mv); hit.addEventListener("pointerleave", () => { hideTip(); cur.setAttribute("opacity", 0); });
}

// ------------------------------------------------------------------ Carte « Progression » (onglet Plan)
// Profil de puissance de Coggan (hommes, W/kg) : de « débutant » à « classe mondiale »
const COG = { "5": [10.17, 24.04], "60": [5.64, 11.5], "300": [2.33, 7.6], "1200": [1.86, 6.4] };
const COGL = ["débutant", "moyen", "correct", "bon", "très bon", "excellent", "exceptionnel", "classe mondiale"];
// Repères de lecture de la carte (aucun calcul de sélection ici : mêmes séances qu'avant)
const PG = { win: 42 * 864e5, near: .02, efFlat: .02, dec: 5, decGood: .6, decMid: .3 };
const nb = s => s.replace(/(\d) (W|%|bpm)/g, "$1\u00a0$2").replace(/ × /g, "\u00a0×\u00a0");   // pas de retour à la ligne entre un nombre et son unité
const pgDate = t => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
// 1. séances retenues pour la FTP estimée (meilleur 20 min × 95 %, au moins 80 % de la FTP, 4 mois)
function ftpPts(R, ftp, now) { const cut = now - 120 * 864e5; return R.filter(a => a.dt.getTime() >= cut && a.pc && a.pc["1200"] && a.pc["1200"] * .95 >= .8 * ftp).map(a => ({ t: a.dt.getTime(), v: a.pc["1200"] * .95, a })); }
// 2. séances régulières pour l'efficacité aérobie (home trainer, intensité modérée)
function efPts(R, ftp, now) { const cut = now - 120 * 864e5; return R.filter(a => a.dt.getTime() >= cut && isIndoor(a) && a.np > 0 && a.w > 0 && a.hr > 0 && a.mt >= 1800 && a.np / a.w <= 1.07 && a.np / ftp >= .5 && a.np / ftp <= .85).map(a => ({ t: a.dt.getTime(), v: a.np / a.hr, a })); }
// meilleur effort des 6 dernières semaines à l'instant t (null s'il n'y en a pas)
function bestAt(P, t, win = PG.win) { let b = null; P.forEach(p => { if (p.t <= t && p.t > t - win && (!b || p.v > b.v)) b = p; }); return b; }
// courbe en marches du meilleur sur 6 semaines : [t, v | null] à chaque séance et à chaque sortie de fenêtre
function bestSteps(P, now, win = PG.win) {
  const T = [...new Set(P.flatMap(p => [p.t, p.t + win]).filter(t => t <= now).concat(P.length ? [now] : []))].sort((a, b) => a - b);
  return T.map(t => { const b = bestAt(P, t, win); return [t, b ? b.v : null]; });
}
const lastHist = h => h && h.length ? h[h.length - 1][1] : null;
// phrase-réponse de la FTP estimée
function ftpAnswer({ best, ftp, garmin, goal }) {
  let s;
  if (!best) s = `Aucun effort de 20 min soutenu ces 6 dernières semaines : rien ne vient confirmer ta FTP de travail (${nf(ftp)} W), le test de 20 min la mesurera.`;
  else {
    const d = best.v - ftp, head = `Ton meilleur effort de 20 min des 6 dernières semaines vaut <b>${nf(best.v)} W</b> (${nf(best.v / .95)} W × 95 %)`;
    s = Math.abs(d) <= PG.near * ftp ? `${head}, au niveau de ta FTP de travail (${nf(ftp)} W) : tes séances la confirment.`
      : d > 0 ? `${head}, ${nf(d)} W au-dessus de ta FTP de travail (${nf(ftp)} W) : elle est sans doute sous-estimée, un test de 20 min la confirmerait.`
      : `${head}, ${nf(-d)} W sous ta FTP de travail (${nf(ftp)} W) : tes séances ne sont pas des efforts à fond, c'est un plancher ; le test de 20 min donne la vraie valeur.`;
  }
  const g = [];
  if (garmin && Math.round(garmin) !== Math.round(ftp)) g.push(`Garmin l'estime à ${nf(garmin)} W`);
  if (goal) g.push(ftp >= goal ? `objectif ${nf(goal)} W atteint` : `objectif ${nf(goal)} W : encore ${nf(goal - ftp)} W à gagner`);
  return nb(g.length ? `${s} ${g.join(" ; ").replace(/^./, c => c.toUpperCase())}.` : s);
}
// tendance de l'efficacité : moyenne des 4 dernières semaines contre les 4 précédentes
function efTrend(P, now) {
  const w4 = now - 28 * 864e5, a1 = P.filter(p => p.t >= w4), a0 = P.filter(p => p.t < w4 && p.t >= w4 - 28 * 864e5), m = A => A.reduce((s, p) => s + p.v, 0) / A.length;
  if (!a1.length || !a0.length) return null;
  return { m1: m(a1), m0: m(a0), n1: a1.length, n0: a0.length, pct: m(a1) / m(a0) - 1 };
}
function efAnswer(tr, P) {
  if (!tr) { const S2 = P.slice().sort((a, b) => a.t - b.t), l = S2[S2.length - 1], avg = P.reduce((s, p) => s + p.v, 0) / P.length;
    return nb(`Ta dernière séance régulière : <b>${nf(l.v, 2)} W par battement</b> (moyenne de tes séances : ${nf(avg, 2)}). La tendance apparaîtra avec quelques semaines de séances.`); }
  const v = `(${nf(tr.m1, 2)} contre ${nf(tr.m0, 2)} W par battement)`, p = nf(Math.abs(tr.pct) * 100, 1);
  return nb(tr.pct >= PG.efFlat ? `À cardio égal, tu pousses <b>${p} % de watts en plus</b> que les 4 semaines d'avant ${v} : ton moteur aérobie progresse.`
    : tr.pct <= -PG.efFlat ? `À cardio égal, tu pousses <b>${p} % de watts en moins</b> que les 4 semaines d'avant ${v} : fatigue, chaleur ou séances plus intenses ?`
    : `À cardio égal, tu pousses autant de watts que les 4 semaines d'avant ${v} : moteur aérobie stable.`);
}
// endurance de base : part des séances sous 5 % de dérive
function decAnswer(rows) {
  const n = rows.length, k = rows.filter(r => r.dec < PG.dec).length; if (!n) return "";
  const head = k === n ? `${n > 1 ? `Tes <b>${n} dernières séances</b> régulières sont toutes` : "Ta dernière séance régulière est"} sous ${PG.dec} % de dérive cardiaque`
    : `<b>${k} séance${k > 1 ? "s" : ""} sur ${n}</b> sous ${PG.dec} % de dérive cardiaque`;
  const f = k / n;
  return nb(head + (f >= PG.decGood ? " : ta base aérobie tient." : f >= PG.decMid ? " : ta base tient sur une partie des séances, pas encore toutes." : " : le cardio monte en fin de séance, les sorties longues en zone 2 renforceront ta base."));
}
// profil de coureur : type et points fort / faible (sc = position 0-1 sur l'échelle de Coggan, 4 durées)
function profileType(sc) {
  if (["5", "60", "300", "1200"].some(k => sc[k] == null)) return null;
  const sp = (sc["5"] + sc["60"]) / 2, en = (sc["300"] + sc["1200"]) / 2, diff = sp - en;
  const type = diff > .12 ? "plutôt puncheur / sprinteur" : diff < -.12 ? "plutôt rouleur / diesel" : "polyvalent";
  const K = Object.keys(sc), weak = K.reduce((a, b) => sc[b] < sc[a] ? b : a), strong = K.reduce((a, b) => sc[b] > sc[a] ? b : a);
  return { type, weak, strong };
}
async function progress(el, opt = {}) {
  if (!el) return;
  const seq = ++B.prog, ftp = opt.ftp || ftpNow(), now = Date.now(), R = (S.all || []).filter(a => RIDE_TYPES.has(a.t));
  const pts = ftpPts(R, ftp, now), ef = efPts(R, ftp, now);
  // 3. profil de coureur sur 90 jours
  const c90 = now - 90 * 864e5, best = {}; R.filter(a => a.dt.getTime() >= c90 && a.pc).forEach(a => ["5", "60", "300", "1200"].forEach(k => { const v = a.pc[k]; if (v && (!best[k] || v > best[k].v)) best[k] = { v, a }; }));
  const kg = kgNow(), goal = opt.goal || { ftp: 300 }, hist = (opt.profile && opt.profile.ftpHist) || prof().ftpHist;
  const bNow = bestAt(pts, now), tr = ef.length >= 2 ? efTrend(ef, now) : null;
  let html = `<div class="pg-grid">`;
  html += `<div class="pg-box"><h4>FTP estimée <small>tes efforts de 20 min × 95 %</small></h4><p class="pg-ans">${ftpAnswer({ best: bNow, ftp, garmin: lastHist(hist), goal: goal.ftp })}</p>${pts.length ? `<div id="pgFtp"></div>` : `<p class="note">Pas encore d'effort soutenu de 20 min (au moins 80 % de ta FTP) ces 4 derniers mois.</p>`}</div>`;
  html += `<div class="pg-box"><h4>Watts par battement de cœur <small>séances régulières en home trainer</small></h4>${ef.length >= 2 ? `<p class="pg-ans">${efAnswer(tr, ef)}</p><div id="pgEf"></div><p class="note">Puissance ÷ cardio moyen sur tes séances d'endurance, tempo et sweet spot : plus c'est haut, mieux c'est (plus de watts pour le même cardio).</p>` : `<p class="note">Il faut au moins 2 séances régulières sur MyWhoosh (endurance, tempo, sweet spot) pour suivre ta progression.</p>`}</div>`;
  html += `<div class="pg-box pg-wide"><h4>Profil de coureur <small>meilleures valeurs des 90 derniers jours${kg ? ` · ${nf(kg, 1)} kg` : ""}</small></h4>${profileHtml(best, kg)}</div>`;
  html += `<div class="pg-box pg-wide"><h4>Endurance de base <small>dérive cardiaque des dernières séances régulières</small></h4><div id="pgDec"><p class="note">Analyse des séances…</p></div></div></div>`;
  if (seq !== B.prog) return;
  el.innerHTML = html;
  if (pts.length) dots(document.getElementById("pgFtp"), pts, { unit: "W", axis: "W", d: 0, goal: goal.ftp, ref: ftp, hist, best: true, cur: bNow,
    tip: p => `<b>${pgDate(p.t)}</b> · ${esc(p.a.n)}<br>meilleures 20 min : ${nf(p.v / .95)} W<br>× 95 % = <b>${nf(p.v)} W</b>, ${p.v >= ftp ? `${nf(p.v - ftp)} W au-dessus` : `${nf(ftp - p.v)} W sous`} ta FTP de travail (${nf(ftp)} W)` });
  if (ef.length >= 2) dots(document.getElementById("pgEf"), ef, { unit: "W par battement", axis: "W/batt.", d: 2, trend: true,
    tip: p => `<b>${pgDate(p.t)}</b> · ${esc(p.a.n)}<br><b>${nf(p.v, 2)} W par battement</b><br>${nf(p.a.np)} W ÷ ${nf(p.a.hr)} bpm de cardio moyen` });
  // dérive cardiaque : les 6 dernières séances régulières de 45 min et plus qui ont leur détail
  const cand = R.filter(a => a.mt >= 2700 && a.np > 0 && a.hr > 0 && (now - a.dt) <= 42 * 864e5).slice(-12).reverse(), rows = [];
  for (const a of cand) { if (rows.length >= 6) break; const st = await stream(a.id); if (seq !== B.prog) return; if (!st) continue; const an = analyze(a, st); if (an.dec != null && an.steady) rows.push({ a, an }); }
  const box = document.getElementById("pgDec"); if (!box) return;
  box.innerHTML = rows.length ? `<p class="pg-ans">${decAnswer(rows.map(r => ({ dec: r.an.dec })))}</p><table class="bm-tab">${rows.map(({ a, an }) => `<tr><td>${pgDate(a.dt.getTime())}</td><td><button class="lnk" data-pgb="${a.id}">${esc(a.n)}</button></td><td class="${an.dec < 5 ? "bm-ok" : an.dec < 8 ? "bm-mid" : "bm-ko"}"><b>${nf(an.dec, 1)} %</b><small>${hms(an.moving)} · ${nf(an.np)} W</small></td></tr>`).join("")}</table><p class="note">Dérive cardiaque : hausse du cardio entre la 1re et la 2de moitié d'une séance à effort égal. Moins de 5 % (vert) : ta base aérobie tient l'effort ; 5 à 8 % : correct ; au-delà : à travailler.</p>`
    : `<p class="note">Pas encore de séance régulière de 45 min ou plus avec son détail (endurance, tempo, sweet spot sur MyWhoosh).</p>`;
  box.querySelectorAll("[data-pgb]").forEach(b => b.onclick = () => open(+b.dataset.pgb));
}
function profileHtml(best, kg) {
  const L = [["5", "Sprint", "5 s"], ["60", "Anaérobie", "1 min"], ["300", "VO2max", "5 min"], ["1200", "Seuil", "20 min"]];
  if (!L.some(([k]) => best[k])) return `<p class="note">Pas encore de puissances maximales mesurées sur 90 jours.</p>`;
  const sc = {};
  const rows = L.map(([k, nm, d]) => { const b = best[k]; if (!b) return `<div class="pf-row"><span>${nm} <small>${d}</small></span><div class="pf-bar"></div><span class="pf-v">–</span></div>`;
    const v = k === "1200" ? b.v * .95 : b.v, wkg = kg ? v / kg : null, f = wkg ? clamp((wkg - COG[k][0]) / (COG[k][1] - COG[k][0]), 0, 1) : null; if (f != null) sc[k] = f;
    return `<div class="pf-row"><span>${nm} <small>${d}${k === "1200" ? " ×\u00a095\u00a0%" : ""}</small></span><div class="pf-bar">${f != null ? `<div style="width:${Math.max(3, f * 100)}%"></div>` : ""}</div><span class="pf-v"><b>${nf(v)} W</b>${wkg ? `<small>${nf(wkg, 2)} W/kg · ${COGL[Math.min(7, Math.floor(f * 8))]}</small>` : ""}</span></div>`; }).join("");
  let txt = "";
  const pt = profileType(sc);
  if (pt) {
    const names = { "5": "le sprint", "60": "l'effort d'une minute", "300": "la VO2max (5 min)", "1200": "le seuil (20 min)" }, weak = pt.weak;
    txt = `<p class="pg-ans">Profil <b>${pt.type}</b> : point fort ${names[pt.strong]}, point faible ${names[weak]}.${weak === "5" || weak === "60" ? " Attention : tes meilleures valeurs courtes viennent surtout de séances en ERG, sans vrai sprint ; le test court (sprint, 1 min, 5 min) les mesurera vraiment." : weak === "1200" || weak === "300" ? " C'est justement ce que travaillent tes blocs seuil et VO2max." : ""}</p>`;
  } else if (!kg) txt = `<p class="pg-ans">Indique ton poids (carte « Tes performances ») pour situer chaque valeur sur l'échelle de Coggan.</p>`;
  return `${txt}<div class="pf">${rows}</div><p class="note">Échelle : tableau de profil de puissance de Coggan (hommes), du débutant à la classe mondiale.</p>`;
}
// étiquettes au bout des lignes, dans la marge de droite, écartées pour ne pas se chevaucher
function spreadLabels(L, top, bot, gap = 13) {
  const S2 = L.slice().sort((a, b) => a.y - b.y);
  S2.forEach((l, i) => { l.ly = Math.max(l.y, i ? S2[i - 1].ly + gap : top); });
  for (let i = S2.length - 1; i >= 0; i--) { const lim = i === S2.length - 1 ? bot : S2[i + 1].ly - gap; if (S2[i].ly > lim) S2[i].ly = lim; }
  return S2;
}
function dots(box, P, o) {
  if (!box) return;
  const W = Math.max(280, box.clientWidth || 400), H = 180, m = { l: 40, r: 92, t: 18, b: 22 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const t0 = Math.min(...P.map(p => p.t)), t1 = Math.max(Date.now(), ...P.map(p => p.t));
  const H2 = o.hist && o.hist.length ? o.hist.map(([d, v]) => [new Date(d).getTime(), v]).filter(([t]) => t >= t0 - 60 * 864e5) : [];
  const vals = P.map(p => p.v).concat(o.goal ? [o.goal] : [], o.ref ? [o.ref] : [], H2.map(h => h[1])), lo0 = Math.min(...vals), hi0 = Math.max(...vals), padv = (hi0 - lo0) * .15 || hi0 * .05, lo = lo0 - padv, hi = hi0 + padv;
  const x = t => m.l + (t - t0) / Math.max(1, t1 - t0) * iw, y = v => m.t + ih - (v - lo) / (hi - lo) * ih, f = v => v.toFixed(1), xe = W - m.r;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.unit)} séance par séance"><g class="axis">`;
  const tk = niceTicks(hi - lo, 4)[1] || 1; for (let v = Math.ceil(lo / tk) * tk; v <= hi; v += tk) s += `<line class="gridline" x1="${m.l}" x2="${xe}" y1="${f(y(v))}" y2="${f(y(v))}"/><text x="${m.l - 5}" y="${f(y(v) + 4)}" text-anchor="end">${nf(v, o.d)}</text>`;
  if (o.axis) s += `<text x="${m.l - 5}" y="${m.t - 6}" text-anchor="end">${esc(o.axis)}</text>`;
  const d0 = new Date(t0); for (let k = 1; k < 14; k++) { const fm = new Date(d0.getFullYear(), d0.getMonth() + k, 1); if (fm.getTime() > t1) break; s += `<text x="${f(x(fm.getTime()))}" y="${H - 5}" text-anchor="middle">${MONTHS[fm.getMonth()]}</text>`; }
  s += "</g>";
  const L = [];   // étiquettes de bout de ligne : {y, txt, val, col, b}
  if (o.goal) { s += `<line x1="${m.l}" x2="${xe}" y1="${f(y(o.goal))}" y2="${f(y(o.goal))}" stroke="var(--accent)" stroke-dasharray="5 4"/>`; L.push({ y: y(o.goal), txt: "objectif", val: `${nf(o.goal)} W`, col: "var(--accent-ink)" }); }
  if (o.ref) { s += `<line x1="${m.l}" x2="${xe}" y1="${f(y(o.ref))}" y2="${f(y(o.ref))}" stroke="var(--ink)" stroke-opacity=".55" stroke-dasharray="2 3"/>`; L.push({ y: y(o.ref), txt: "travail", val: `${nf(o.ref)} W`, col: "var(--ink)" }); }
  if (H2.length) { let d = ""; H2.forEach(([t, v], i) => { const xx = f(x(Math.max(t, t0))); d += (i ? `L${xx},${f(y(H2[i - 1][1]))}L` : "M") + `${xx},${f(y(v))}`; }); const lv = H2[H2.length - 1][1]; d += `L${f(xe)},${f(y(lv))}`;
    s += `<path d="${d}" fill="none" stroke="var(--muted)" stroke-width="1.5"/>`; L.push({ y: y(lv), txt: "Garmin", val: `${nf(lv)} W`, col: "var(--muted)" }); }
  if (o.best && P.length) { const st = bestSteps(P, t1); let d = "", prev = null, end = null;
    st.forEach(([t, v]) => { if (v == null) { if (prev != null) { d += `L${f(x(t))},${f(y(prev))}`; end = [t, prev]; } prev = null; return; }
      d += prev == null ? `M${f(x(t))},${f(y(v))}` : `L${f(x(t))},${f(y(prev))}L${f(x(t))},${f(y(v))}`; prev = v; end = [t, v]; });
    s += `<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.2"/>`;
    if (o.cur) L.push({ y: y(o.cur.v), txt: "20 min", val: `${nf(o.cur.v)} W`, col: "var(--accent-ink)", b: 1 });
    else if (end) s += `<text x="${f(x(end[0]))}" y="${f(y(end[1]) + 15)}" text-anchor="end" font-size="11" fill="var(--muted)">plus rien depuis 6 sem.</text>`; }
  if (o.trend && P.length >= 3) { const S2 = P.slice().sort((a, b) => a.t - b.t); let d = "", lv = null;
    S2.forEach((p, i) => { const w = S2.filter(q => q.t <= p.t && q.t > p.t - 28 * 864e5); lv = w.reduce((s2, q) => s2 + q.v, 0) / w.length; d += (i ? "L" : "M") + f(x(p.t)) + "," + f(y(lv)); });
    d += `L${f(xe)},${f(y(lv))}`; s += `<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.2"/>`; L.push({ y: y(lv), txt: "moy. 4 sem.", val: nf(lv, o.d), col: "var(--accent-ink)", b: 1 }); }
  P.forEach((p, i) => { const c = o.cur && p === o.cur;
    s += `<circle cx="${f(x(p.t))}" cy="${f(y(p.v))}" r="${c ? 6 : 4}" fill="var(--accent)" fill-opacity="${c ? 1 : o.cur ? .45 : .75}" stroke="var(--card)" stroke-width="1.5" data-i="${i}" style="cursor:pointer"/>`; });
  spreadLabels(L, m.t + 4, m.t + ih + 4).forEach(l => s += `<text x="${xe + 6}" y="${f(l.ly + 4)}" font-size="11.5" fill="${l.col}">${esc(l.txt)} <tspan font-weight="700">${esc(l.val)}</tspan></text>`);
  box.innerHTML = s + "</svg>";
  const svg = box.querySelector("svg");
  svg.addEventListener("pointermove", e => { const c = e.target.closest("circle[data-i]"); if (!c) return hideTip(); const p = P[+c.dataset.i]; showTip(e, o.tip ? o.tip(p) : `<b>${pgDate(p.t)}</b> · ${esc(p.a.n)}<br>${nf(p.v, o.d)} ${o.unit}`); });
  svg.addEventListener("pointerleave", hideTip);
  svg.addEventListener("click", e => { const c = e.target.closest("circle[data-i]"); if (c) open(P[+c.dataset.i].a.id); });
}

// ------------------------------------------------------------------ Branchements
// « Dernières sorties » (onglet Vélo) : un clic ouvre le bilan au lieu de Garmin Connect (lien gardé dans le bilan)
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("a.ride"); if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const id = +String(a.getAttribute("href") || "").split("/").pop(), act = (S.all || []).find(x => x.id === id);
  if (!act || !(RIDE_TYPES.has(act.t) || isRun(act))) return;
  e.preventDefault(); open(id);
}, true);
document.addEventListener("velo:loaded", () => { B.idx = null; B.cache = {}; freshCheck(); });

// ------------------------------------------------------------------ Nouvelle séance : bilan ouvert tout seul (demande de Nathan du 20/12/2026)
// À chaque lecture des données (chargement, retour sur la page, toutes les 5 min), la séance vélo ou course la plus récente
// arrivée depuis la dernière fois (clé bilanSeen = date de la dernière vue, par appareil) ouvre son bilan. Premier passage sur
// un appareil : rien ne s'ouvre, la date est seulement notée. Séance de plus de 2 jours, ou de moins de 15 min (bout d’enregistrement) : rien.
const K_SEEN = "bilanSeen", FRESH = { minS: 900, maxH: 48 };
const freshOk = a => (RIDE_TYPES.has(a.t) || isRun(a)) && a.mt >= FRESH.minS;
function freshPick(all, seen, now) {
  const L = all.filter(freshOk).sort((x, y) => x.d < y.d ? -1 : 1), last = L[L.length - 1];
  if (!last) return { seen, a: null };
  if (seen == null) return { seen: last.d, a: null };
  const nw = L.filter(a => a.d > seen);
  if (!nw.length) return { seen, a: null };
  const a = nw[nw.length - 1];
  return { seen: a.d, a: now - a.dt <= FRESH.maxH * 36e5 ? a : null, more: nw.length - 1 };
}
const busy = () => ["recap", "annee"].some(id => document.getElementById(id)) || ["bmBack", "iaBack"].some(id => { const m = document.getElementById(id); return m && !m.hidden; });
function freshCheck() {
  let seen = null; try { seen = localStorage.getItem(K_SEEN); } catch (e) { return; }
  const r = freshPick(S.all || [], seen, Date.now());
  if (r.seen !== seen) try { localStorage.setItem(K_SEEN, r.seen); } catch (e) {}
  if (!r.a) return;
  // attend la fin de l'animation du jour et d'une autre fenêtre, puis 0,6 s de calme (le récap du mois part 250 ms après l'animation)
  const go = (n = 0, calm = false) => n > 60 ? 0 : busy() ? setTimeout(() => go(document.getElementById("recap") || document.getElementById("annee") ? n : n + 1), 500) : !calm ? setTimeout(() => go(n + 1, true), 600) : (B.fresh = r.a.id, open(r.a.id));
  go();
}
window.Bilan = { open, close, progress, _fresh: freshPick, stream, _analyze: analyze, _blocks: { blocks, blocksAnswer, blocksHtml, BLK }, _compliance: compliance, _wind: windFor, _prog: { ftpPts, efPts, bestAt, bestSteps, ftpAnswer, efTrend, efAnswer, decAnswer, profileType, profileHtml, spreadLabels, PG }, _run: { paceTxt, pace: runPace, analyze: analyzeRun, zoneOf: runZoneOf, zones: RUN_ZONES, verdict: verdictRun, tiles: tilesRun } };
})();
