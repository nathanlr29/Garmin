"use strict";
// Graphiques de l'accueil (app.js), en SVG, sans dépendance : courbes, barres, profil de séance, tableau de forme, hypnogramme, carte des routes.
// Lecture au doigt (scrub), la même partout :
//   - glisser de côté lit la courbe, glisser vers le haut ou le bas fait défiler la page (touch-action: pan-y) : jamais les deux à la fois ;
//   - un toucher bref montre la valeur et la laisse 2,5 s ; un doigt posé 110 ms la montre sans bouger ; la souris la suit au survol ;
//   - flèches gauche / droite au clavier.
// Couleurs : variables de app.css (elles suivent l'apparence sans redessiner).
(() => {
const MO = ["janv.", "févr.", "mars", "avril", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dt = k => { const [a, b, c] = String(k).slice(0, 10).split("-"); return new Date(+a, b - 1, +c); };
const dm = k => { const d = dt(k); return `${d.getDate() === 1 ? "1er" : d.getDate()} ${MO[d.getMonth()]}`; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const path = p => "M" + p.map(q => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L");
const sg = n => { const r = Math.round(n); return (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r); };
let uid = 0;

// redessine quand la largeur change (rotation du téléphone, fenêtre) ; s'arrête quand l'élément quitte la page
function watch(el, f) {
  let w = 0;
  const ro = new ResizeObserver(() => { if (!el.isConnected) return ro.disconnect(); if (el.clientWidth && el.clientWidth !== w) { w = el.clientWidth; f(); } });
  ro.observe(el);
}
// étiquette d'axe des mois : au 1er du mois si les points sont quotidiens, sinon au changement de mois
const monthTick = keys => (k, i) => i && dt(k).getMonth() !== dt(keys[i - 1]).getMonth() ? MO[dt(k).getMonth()] : "";
function span(vals, pad = .1) { const v = vals.filter(x => x != null && isFinite(x)); if (!v.length) return [0, 1]; const a = Math.min(...v), b = Math.max(...v), p = (b - a) * pad || Math.abs(b) * pad || 1; return [a - p, b + p]; }
// repères ronds dans l'intervalle (3 ou 4 au plus)
function nice(a, b, n = 3) { const r = (b - a) / n, p = 10 ** Math.floor(Math.log10(r || 1)), f = r / p, s = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, o = []; for (let v = Math.ceil(a / s) * s; v <= b + 1e-9; v += s) o.push(+v.toFixed(6)); return o; }

// ------------------------------------------------------------------ Lecture au doigt
// o = { n, at(x en px) → indice, show(i), hide() }
function scrub(el, o) {
  const X = e => { const r = el.getBoundingClientRect(); return (e.clientX - r.left) * (el.clientWidth / (r.width || 1)); };
  let id = null, on = false, sx = 0, hold = 0, off = 0, cur = null;
  const show = e => { cur = clamp(o.at(typeof e === "number" ? e : X(e)), 0, o.n - 1); on = true; el.classList.add("live"); o.show(cur); };
  const hide = () => { clearTimeout(hold); clearTimeout(off); on = false; el.classList.remove("live"); o.hide(); };
  el.classList.add("scrub"); el.tabIndex = 0;
  el.onpointerdown = e => {
    if (e.pointerType === "mouse") return show(e);
    if (id != null) return;
    id = e.pointerId; sx = e.clientX; clearTimeout(off); clearTimeout(hold);
    hold = setTimeout(() => { if (id != null && !on) show(e); }, 110);
  };
  el.onpointermove = e => {
    if (e.pointerType === "mouse") return show(e);
    if (e.pointerId !== id) return;
    if (!on && Math.abs(e.clientX - sx) < 5) return;
    show(e);
  };
  el.onpointerup = e => { if (e.pointerId !== id) return; id = null; clearTimeout(hold); if (!on) show(e); off = setTimeout(hide, 2500); };
  el.onpointercancel = e => { if (e.pointerId === id) id = null; hide(); };   // le navigateur a pris la main : c'était un défilement
  el.onpointerleave = e => { if (e.pointerType === "mouse") hide(); };
  el.onkeydown = e => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); cur = clamp((cur ?? o.n - 1) + (on ? d : 0), 0, o.n - 1); on = true; o.show(cur); };
  el.onblur = hide;
}
// bulle de lecture, au-dessus du graphique, jamais sous le doigt
function tipAt(el, html, x) {
  const t = el.querySelector(".gtip"), W = el.clientWidth; t.hidden = false; t.innerHTML = html;
  t.style.left = clamp(x - t.offsetWidth / 2, 0, Math.max(0, W - t.offsetWidth)) + "px";
}

// ------------------------------------------------------------------ Courbe
// o = { x: [clés AAAA-MM-JJ ou autres], l: [{ n, c, v, w, fill, dots, dash, end, f, dy, o, zs }], y: [min, max], g: [repères], f, h, pr (marge droite), inv,
//       band: [bas[], haut[]], ref: [{ v, t }], mk: [{ i, v, t, a, dy }], tick(k, i), xt(k, i), tap(i), t }
function line(el, o) {
  const n = o.x.length; if (!n) return;
  const f = o.f || (v => Math.round(v)), all = o.l.flatMap(s => s.v), [a, b] = o.y || span(all.concat((o.ref || []).map(r => r.v)));
  const draw = () => {
    const W = el.clientWidth; if (!W) return;
    const H = o.h || 190, L = 2, R = o.pr ?? 44, T = 18, B = 22, id = "g" + (++uid);
    const X = i => L + (n > 1 ? i / (n - 1) : .5) * (W - L - R), Y = v => { const t = clamp((v - a) / (b - a || 1), -.05, 1.05); return T + (o.inv ? t : 1 - t) * (H - T - B); };
    let g = "", tx = "";
    (o.g || nice(a, b)).forEach(v => { g += `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="gr"/>`; if (o.lab !== 0) tx += `<text x="${L}" y="${(Y(v) - 4).toFixed(1)}" class="tx ax">${(o.fa || f)(v)}</text>`; });
    if (o.band) { const p = []; o.x.forEach((_, i) => o.band[0][i] != null && p.push([X(i), Y(o.band[1][i])])); for (let i = n - 1; i >= 0; i--) if (o.band[0][i] != null) p.push([X(i), Y(o.band[0][i])]); if (p.length) g += `<path d="${path(p)}Z" class="bd"/>`; }
    (o.ref || []).forEach(r => g += `<line x1="${L}" x2="${W - R}" y1="${Y(r.v).toFixed(1)}" y2="${Y(r.v).toFixed(1)}" class="rf"/><text x="${r.l ? L : W - R}" y="${(Y(r.v) - 5).toFixed(1)}" class="tx ax"${r.l ? "" : ' text-anchor="end"'}>${r.t}</text>`);
    o.l.forEach((s0, k) => {
      const s = { ...s0 }, seg = [], p = []; let c = null;
      if (s.zs) {   // couleur par paliers (zones d'intensité)
        let q = "", lo = a; const u = v => clamp((v - a) / (b - a), 0, 1);
        s.zs.concat([[b, s.zl]]).forEach(z => { q += `<stop offset="${u(lo)}" stop-color="${z[1]}"/><stop offset="${u(z[0])}" stop-color="${z[1]}"/>`; lo = z[0]; });
        g += `<linearGradient id="${id}z${k}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${Y(a)}" y2="${Y(b)}">${q}</linearGradient>`; s.c = `url(#${id}z${k})`;
      }
      s.v.forEach((v, i) => { if (v == null) { if (o.gaps) c = null; return; } const q = [X(i), Y(v)]; p.push(q); if (!c) seg.push(c = []); c.push(q); });
      if (!p.length) return;
      if (s.fill) {
        if (!s.zs) g += `<linearGradient id="${id}f${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.c}" stop-opacity=".42"/><stop offset="1" stop-color="${s.c}" stop-opacity="0"/></linearGradient>`;
        seg.forEach(q => g += `<path d="${path(q)}L${q[q.length - 1][0].toFixed(1)} ${H - B}L${q[0][0].toFixed(1)} ${H - B}Z" fill="${s.zs ? s.c : `url(#${id}f${k})`}"${s.zs ? ' fill-opacity=".5"' : ""}/>`);
      }
      if (s.dots) s.v.forEach((v, i) => { if (v != null) g += `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${s.r || 2.4}" fill="${s.dc ? s.dc(v, i) : s.c}"/>`; });
      else seg.forEach(q => g += `<path d="${path(q)}" fill="none" stroke="${s.c}" stroke-width="${s.w || 2.2}" stroke-linejoin="round" stroke-linecap="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}${s.o ? ` opacity="${s.o}"` : ""}/>`);
      const q = p[p.length - 1];
      if (s.end !== 0) g += `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="4.5" fill="${s.c}" class="rg"/><text x="${(q[0] + 9).toFixed(1)}" y="${(q[1] + 5 + (s.dy || 0)).toFixed(1)}" class="en">${(s.f || f)(s.v.filter(v => v != null).pop())}</text>`;
    });
    (o.mk || []).forEach(m => { const x = X(m.i), y = Y(m.v); g += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" class="mk"/><text x="${(x + (m.a === "end" ? -8 : m.a === "middle" ? 0 : 8)).toFixed(1)}" y="${(y + (m.dy ?? 4)).toFixed(1)}" class="tx s" text-anchor="${m.a || "start"}">${m.t}</text>`; });
    let last = -99; const tick = o.tick || monthTick(o.x);
    o.x.forEach((k, i) => { const t = tick(k, i); if (t && X(i) - last > 46 && X(i) < W - R - 4) { last = X(i); g += `<text x="${X(i).toFixed(1)}" y="${H - 4}" class="tx">${t}</text>`; } });
    el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(o.t || "")}">${g}${tx}<g class="cur" visibility="hidden"><line y1="${T}" y2="${H - B}"/>${o.l.map(s => `<circle r="4.5" fill="${s.zs ? "var(--ink)" : s.c}" class="rg"/>`).join("")}</g></svg><div class="gtip" hidden></div>`;
    const c = el.querySelector(".cur"), cl = c.firstChild, cs = [...c.querySelectorAll("circle")];
    scrub(el, {
      n, at: x => Math.round((x - L) / (W - L - R) * (n - 1)),
      show(i) {
        c.setAttribute("visibility", "visible"); cl.setAttribute("x1", X(i)); cl.setAttribute("x2", X(i));
        o.l.forEach((s, k) => { const v = s.v[i]; cs[k].setAttribute("visibility", v == null ? "hidden" : "inherit"); if (v != null) { cs[k].setAttribute("cx", X(i)); cs[k].setAttribute("cy", Y(v)); } });
        tipAt(el, `<b>${o.xt ? o.xt(o.x[i], i) : dm(o.x[i])}</b>` + o.l.map(s => s.v[i] == null ? "" : `<span><i style="background:${s.zs ? "var(--acc)" : s.c}"></i>${s.n} ${(s.f || f)(s.v[i])}</span>`).join("") + (o.more ? o.more(i) || "" : ""), X(i));
      },
      hide() { c.setAttribute("visibility", "hidden"); el.querySelector(".gtip").hidden = true; },
    });
  };
  el.clientWidth ? draw() : 0; watch(el, draw);
}

// ------------------------------------------------------------------ Barres empilées
// o = { b: [{ k (nom complet), t (étiquette), v (valeur affichée), on, s: [[valeur, couleur, prévu, nom]] }], h, f, max, ref, reft, tap(i) }
function bars(el, o) {
  const n = o.b.length; if (!n) return;
  const f = o.f || (v => Math.round(v)), tot = b => b.s.reduce((x, q) => x + q[0], 0);
  const draw = () => {
    const W = el.clientWidth; if (!W) return;
    const H = o.h || 150, B = 22, T = 20, g = n > 12 ? 3 : 8, w = (W - g * (n - 1)) / n, mx = o.max || Math.max(...o.b.map(tot), o.ref || 0) || 1, U = v => v / mx * (H - B - T);
    let h = "";
    if (o.ref) h += `<line x1="0" x2="${W}" y1="${(H - B - U(o.ref)).toFixed(1)}" y2="${(H - B - U(o.ref)).toFixed(1)}" class="rf"/>`;
    o.b.forEach((b, i) => {
      const x = i * (w + g); let y = H - B; h += `<g data-i="${i}">`;
      b.s.forEach(q => { if (!(q[0] > 0)) return; const k = Math.max(2, U(q[0])); y -= k;
        h += `<rect x="${(x + .75).toFixed(1)}" y="${(y + .75).toFixed(1)}" width="${Math.max(1, w - 1.5).toFixed(1)}" height="${Math.max(1, k - 2.5).toFixed(1)}" rx="${Math.min(5, w / 3).toFixed(1)}" fill="${q[1]}"${q[2] ? ` fill-opacity=".28" stroke="${q[1]}" stroke-width="1.5"` : ""}/>`; });
      if (b.v != null && b.v !== "") h += `<text x="${(x + w / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" class="tx s">${b.v}</text>`;
      if (b.t) h += `<text x="${clamp(x + w / 2, 14, W - 14).toFixed(1)}" y="${H - 4}" text-anchor="middle" class="tx${b.on ? " on" : ""}">${b.t}</text>`;
      h += "</g>";
    });
    el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(o.t || "")}">${h}</svg><div class="gtip" hidden></div>`;
    const G = [...el.querySelectorAll("g[data-i]")];
    scrub(el, {
      n, at: x => Math.floor(x / (w + g)),
      show(i) { G.forEach((q, j) => q.classList.toggle("dim", j !== i)); const b = o.b[i];
        tipAt(el, `<b>${b.k}</b>` + (b.s.filter(q => q[0] > 0 && q[3]).map(q => `<span><i style="background:${q[1]}"></i>${q[3]} ${f(q[0])}${q[2] ? " prévu" : ""}</span>`).join("") || `<span>${tot(b) > 0 ? f(tot(b)) : o.none || "rien"}</span>`) + (b.x || ""), i * (w + g) + w / 2); },
      hide() { G.forEach(q => q.classList.remove("dim")); el.querySelector(".gtip").hidden = true; },
    });
  };
  el.clientWidth ? draw() : 0; watch(el, draw);
}

// petite courbe sans lecture (tendance d'une ligne)
function spark(el, v, c) {
  watch(el, () => {
    const W = el.clientWidth, H = el.clientHeight || 34, b = Math.max(...v), a = Math.min(...v), p = v.map((q, i) => [1 + i / (v.length - 1) * (W - 6), 3 + (1 - (q - a) / (b - a || 1)) * (H - 6)]), L = p[p.length - 1];
    el.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true"><path d="${path(p)}L${L[0]} ${H}L1 ${H}Z" fill="${c}" fill-opacity=".2"/><path d="${path(p)}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/><circle cx="${L[0]}" cy="${L[1]}" r="3" fill="${c}"/></svg>`;
  });
}

// ------------------------------------------------------------------ Profil d'une séance : st = [[secondes, début, fin]] en part de la FTP (ou de la vitesse seuil)
const zone = (v, run) => 1 + (run ? [.78, .88, .95, 1.02] : [.56, .76, .88, 1.05]).filter(z => v >= z).length;
const zcol = (v, run) => `var(--z${zone(v, run)})`;
function stepsOf(w, run) {
  const o = [];
  (w && w.steps || []).forEach(s => {
    if (run) { if (s.n > 1) { const off = (s.d - s.n * s.on) / (s.n - 1); for (let i = 0; i < s.n; i++) { o.push([s.on, s.v, s.v]); if (i < s.n - 1 && off > 0) o.push([off, .7, .7]); } } else o.push([s.d, s.v, s.v]); }
    else o.push(s.free ? [s.d, 1.05, 1.05] : [s.d, s.lo, s.hi]);
  });
  return o;
}
function prof(st, W, H, run) {
  if (W < 100) {   // vignette : les intervalles très courts d'un même bloc font un seul bloc
    const o = [];
    st.forEach(q => { const l = o[o.length - 1], b = q[0] <= 60 && !run; if (b && l && l.b) { l[0] += q[0]; l[1] = l[2] = Math.max(l[1], q[1], q[2]); } else { const m = [...q]; m.b = b; o.push(m); } }); st = o;
  }
  const T = st.reduce((a, s) => a + s[0], 0) || 1; let x = 0;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" aria-hidden="true">` + st.map(s => {
    const w = s[0] / T * W, y = v => H - Math.min(1, v / 1.25) * H, r = `<path d="M${x.toFixed(2)} ${H}V${y(s[1]).toFixed(1)}L${(x + w - Math.min(.8, w / 4)).toFixed(2)} ${y(s[2]).toFixed(1)}V${H}Z" fill="${zcol(Math.max(s[1], s[2]), run)}"/>`; x += w; return r;
  }).join("") + "</svg>";
}
// profil en grand, lisible au doigt : f(part) → texte de la cible
function bigProf(el, st, run, f) {
  const T = st.reduce((a, s) => a + s[0], 0), ends = []; let t = 0; st.forEach(s => ends.push(t += s[0]));
  watch(el, () => {
    const W = el.clientWidth, H = 120; el.innerHTML = prof(st, W, H, run) + `<svg class="bpc" width="${W}" height="${H}" aria-hidden="true"><line y1="0" y2="${H}" visibility="hidden"/></svg><div class="gtip" hidden></div>`;
    const l = el.querySelector(".bpc line");
    scrub(el, { n: 1000, at: x => Math.round(x / W * 999),
      show(i) { const s = i / 999 * T, k = Math.max(0, ends.findIndex(e => s <= e)), q = st[k], x = i / 999 * W, m = Math.round(q[0] / 60); l.setAttribute("x1", x); l.setAttribute("x2", x); l.setAttribute("visibility", "visible");
        tipAt(el, `<b>${Math.floor(s / 60)} min</b><span>${f(q)}</span><span>${q[0] < 60 ? Math.round(q[0]) + " s" : m + " min"}</span>`, x); },
      hide() { l.setAttribute("visibility", "hidden"); el.querySelector(".gtip").hidden = true; } });
  });
}
// jauge : ta valeur dans ta normale (lo-hi) sur une échelle a-b
const rng = (v, lo, hi, a, b, bad) => { const p = x => clamp((x - a) / (b - a) * 100, 1, 99); return `<span class="rng${bad ? " bad" : ""}"><i style="left:${p(lo)}%;right:${100 - p(hi)}%"></i><b style="left:${p(v)}%"></b></span>`; };

// ------------------------------------------------------------------ Tableau de forme : passé, ce matin, projection
// past / next = [{ k, ctl, atl, tsb }] (valeurs du matin) ; mark = { k, t } (test FTP) ; say(i, point, futur) met à jour les chiffres d'en-tête
function pmc(el, past, next, mark, say) {
  const A = past.concat(next), n = A.length, t0 = past.length - 1, ti = mark ? A.findIndex(p => p.k === mark.k) : -1;
  if (!past.length) return;
  watch(el, () => {
    const W = el.clientWidth, H = el.clientHeight || 270, bh = 54, B = 20, T = 26, base = H - B - bh - 8, w = W / n, X = i => (i + .5) * w;
    const hi = Math.max(...A.map(a => Math.max(a.ctl, a.atl))) + 3, lo = Math.max(0, Math.min(...A.map(a => Math.min(a.ctl, a.atl))) - 14), Y = v => T + (1 - (v - lo) / (hi - lo)) * (base - T), zy = H - B - bh * .6, u = ++uid;
    const C = A.map((a, i) => [X(i), Y(a.ctl)]), F = A.map((a, i) => [X(i), Y(a.atl)]), cut = t0 + 1;
    let g = `<defs><linearGradient id="pa${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--acc)" stop-opacity=".62"/><stop offset=".55" stop-color="var(--acc)" stop-opacity=".22"/><stop offset="1" stop-color="var(--acc)" stop-opacity="0"/></linearGradient><pattern id="ph${u}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.6" height="6" fill="var(--acc)" fill-opacity=".34"/></pattern></defs>`;
    nice(lo + 14, hi - 4, 2).forEach(v => g += `<line x1="0" x2="${W}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="gr"/><text x="6" y="${(Y(v) - 4).toFixed(1)}" class="tx">${v}</text>`);
    g += `<path d="${path(C.slice(0, cut))}L${X(t0)} ${base}L${X(0)} ${base}Z" fill="url(#pa${u})"/>`;
    if (next.length) g += `<path d="${path(C.slice(t0))}L${X(n - 1)} ${base}L${X(t0)} ${base}Z" fill="url(#ph${u})"/><path d="${path(F.slice(t0))}" fill="none" stroke="var(--fat)" stroke-width="1.3" stroke-dasharray="2 4" opacity=".8"/>`;
    g += `<path d="${path(F.slice(0, cut))}" fill="none" stroke="var(--fat)" stroke-width="1.3" opacity=".7"/><path d="${path(C.slice(0, cut))}" fill="none" stroke="var(--acc)" stroke-width="3" stroke-linejoin="round"/>`;
    if (next.length) g += `<path d="${path(C.slice(t0))}" fill="none" stroke="var(--acc)" stroke-width="2.4" stroke-dasharray="4 5"/>`;
    A.forEach((a, i) => { const h = Math.min(bh * .58, Math.abs(a.tsb) / 34 * bh * .58); g += `<rect x="${(X(i) - w / 2 + .5).toFixed(1)}" y="${(a.tsb >= 0 ? zy - h : zy).toFixed(1)}" width="${Math.max(1, w - 1).toFixed(1)}" height="${Math.max(1.2, h).toFixed(1)}" rx=".8" fill="${a.tsb >= 0 ? "var(--fre)" : "var(--fat)"}" fill-opacity="${i > t0 ? .4 : .95}"/>`; });
    g += `<line x1="0" x2="${W}" y1="${zy}" y2="${zy}" class="gr"/>`;
    if (ti >= 0) { const x = X(ti), bw = 78; g += `<line x1="${x}" x2="${x}" y1="${T - 6}" y2="${H - B}" stroke="var(--ink)" stroke-opacity=".55"/><g transform="translate(${clamp(x - bw / 2, 0, W - bw - 2)} 0)"><rect width="${bw}" height="22" rx="11" fill="var(--ink)"/><text x="${bw / 2}" y="15.500" text-anchor="middle" class="flag">${mark.t}</text></g>`; }
    A.forEach((a, i) => { if (a.k.slice(8) === "01" && X(i) < W - 30) g += `<text x="${X(i).toFixed(1)}" y="${H - 3}" class="tx">${MO[+a.k.slice(5, 7) - 1]}</text>`; });
    el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Niveau, fatigue et fraîcheur : ${past.length} jours passés et ${next.length} jours prévus">${g}<g class="pc"><line y1="${T - 6}" y2="${H - B}" stroke="var(--ink)" stroke-opacity=".7"/><circle r="6" fill="var(--ink)" stroke="var(--sh)" stroke-width="3"/></g></svg>`;
    const l = el.querySelector(".pc line"), c = el.querySelector(".pc circle");
    const put = i => { l.setAttribute("x1", X(i)); l.setAttribute("x2", X(i)); l.setAttribute("visibility", i === t0 ? "hidden" : "visible"); c.setAttribute("cx", X(i)); c.setAttribute("cy", Y(A[i].ctl)); say(A[i], i > t0 ? 1 : i === t0 ? 0 : -1); };
    put(t0); scrub(el, { n, at: x => Math.floor(x / w), show: put, hide: () => put(t0) });
  });
}

// ------------------------------------------------------------------ Phases de la nuit : hyp = [[début ISO, minutes, phase]]
const PH = { awake: ["Éveil", 0, "var(--wa)"], rem: ["Paradoxal", 1, "var(--ph-rem)"], light: ["Léger", 2, "var(--ph-light)"], deep: ["Profond", 3, "var(--ph-deep)"] };
function hypno(el, hyp, clock) {
  const P = s => { const [d, t] = s.split("T"), [y, m, j] = d.split("-").map(Number), [h, mi] = t.split(":").map(Number); return new Date(y, m - 1, j, h, mi).getTime(); };
  const t0 = P(hyp[0][0]), z = hyp[hyp.length - 1], t1 = P(z[0]) + z[1] * 6e4;
  watch(el, () => {
    const W = el.clientWidth, L = 72, H = 142, X = t => L + (t - t0) / (t1 - t0) * (W - L); let g = "";
    Object.values(PH).forEach(p => g += `<text x="0" y="${p[1] * 30 + 19}" class="tx">${p[0]}</text>`);
    hyp.forEach(h => { const a = X(P(h[0])), b = X(P(h[0]) + h[1] * 6e4), p = PH[h[2]]; if (p) g += `<rect x="${a.toFixed(1)}" y="${p[1] * 30 + 3}" width="${Math.max(1.5, b - a - .6).toFixed(1)}" height="24" rx="4" fill="${p[2]}"/>`; });
    const h0 = new Date(t0); h0.setMinutes(0, 0, 0); for (let t = +h0 + 36e5; t < t1; t += 36e5) if (new Date(t).getHours() % 2 === 0 && X(t) < W - 20) g += `<text x="${X(t).toFixed(1)}" y="${H - 4}" class="tx" text-anchor="middle">${new Date(t).getHours()} h</text>`;
    el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Phases de la nuit">${g}<g class="cur" visibility="hidden"><line y1="0" y2="122"/></g></svg><div class="gtip" hidden></div>`;
    const c = el.querySelector(".cur"), l = c.firstChild, N = Math.round((t1 - t0) / 6e4);
    scrub(el, { n: N, at: x => Math.round((x - L) / (W - L) * N), show(i) { const t = t0 + i * 6e4, h = hyp.find(q => t >= P(q[0]) && t < P(q[0]) + q[1] * 6e4) || z; c.setAttribute("visibility", "visible"); l.setAttribute("x1", X(t)); l.setAttribute("x2", X(t));
      tipAt(el, `<b>${clock(new Date(t))}</b><span><i style="background:${PH[h[2]][2]}"></i>${PH[h[2]][0]}, ${h[1]} min</span>`, X(t)); }, hide() { c.setAttribute("visibility", "hidden"); el.querySelector(".gtip").hidden = true; } });
  });
}

// ------------------------------------------------------------------ Carte des routes, sans fond de carte (canevas) : tr = [{ p: [[lat, lon]], foot }] ; hot = tracé mis en avant
function routes(el, tr, hot) {
  const col = v => getComputedStyle(el).getPropertyValue(v).trim();
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const px = Math.min(2, devicePixelRatio || 1), cv = document.createElement("canvas"); cv.width = W * px; cv.height = H * px; cv.style.cssText = `width:${W}px;height:${H}px;display:block`; cv.setAttribute("aria-hidden", "true");
    const kx = Math.cos(48.1 * Math.PI / 180), Q = (a, x) => a[Math.floor(x * (a.length - 1))];
    let B;
    if (hot) { const la = hot.map(p => p[0]), lo = hot.map(p => p[1]); B = [Math.min(...la), Math.min(...lo), Math.max(...la), Math.max(...lo)]; }
    else { const m = tr.map(t => t.p[t.p.length >> 1]), la = m.map(p => p[0]).sort((a, b) => a - b), lo = m.map(p => p[1]).sort((a, b) => a - b); B = [Q(la, .06), Q(lo, .06), Q(la, .94), Q(lo, .94)]; }   // zone habituelle, sans les sorties lointaines
    const k = Math.min((W - 40) / ((B[3] - B[1]) * kx || .01), (H - 40) / (B[2] - B[0] || .01)), cx = (B[1] + B[3]) / 2, cy = (B[0] + B[2]) / 2, X = p => W / 2 + (p[1] - cx) * kx * k, Y = p => H / 2 - (p[0] - cy) * k;
    const g = cv.getContext("2d"); g.scale(px, px); g.lineJoin = g.lineCap = "round";
    const stroke = (p, c, w, a) => { g.strokeStyle = c; g.lineWidth = w; g.globalAlpha = a; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(X(q), Y(q)) : g.moveTo(X(q), Y(q))); g.stroke(); };
    tr.forEach(t => stroke(t.p, col(hot ? "--mut" : t.foot ? "--r" : "--b"), hot ? .7 : 1, hot ? .2 : t.foot ? .45 : .32));
    if (hot) stroke(hot, col("--acc"), 3.6, 1);
    el.replaceChildren(cv);
  };
  watch(el, draw); el._draw = draw;   // redessinée au changement d'apparence (les couleurs d'un canevas ne suivent pas les variables)
}

window.Graphes = { line, bars, spark, prof, bigProf, stepsOf, rng, pmc, hypno, routes, scrub, watch, zcol, zone, nice, span, monthTick, dm, dt, sg, esc, MO };
})();
