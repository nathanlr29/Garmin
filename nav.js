"use strict";
// Outils ouverts par-dessus l'accueil (app.js) : l'accueil a trois écrans (Aujourd'hui, Semaine, Progrès) ; le détail complet
// (toutes les séances, nuit complète, plan complet, préparation d'une sortie) vit dans quatre « outils », un par adresse (#plan, #sortie…).
//   id       identifiant (hash #id)
//   title    titre de la page
//   open     appelée à chaque affichage (les modules sont chargés plus tard : accès paresseux)
//   panel    id de l'élément de l'outil (par défaut = id ; il est créé s'il n'existe pas)
//   controls true = affiche la barre de choix de l'année / du sport et « mis à jour »
//   aliases  anciens hash qui mènent à cet outil
// Nav.curTab() rend l'outil ouvert, ou "" sur l'accueil. L'historique du navigateur suit : le geste « retour » de l'iPhone ferme l'outil.
// Chargé avant recup.js (qui lance le premier Nav.apply).
(() => {
const $ = id => document.getElementById(id);
const TABS = [
  { id: "activites", aliases: ["velo"], title: "Tes séances", panel: "app", controls: true, open: () => { if (S.all.length) render(); } },
  { id: "recup", title: "Ta récupération", open: () => window.Recup?.open() },
  { id: "plan", title: "Ton plan", open: () => window.Plan?.open() },
  { id: "sortie", title: "Préparer une sortie", open: () => window.Sortie?.open() },
];
const find = h => TABS.find(t => t.id === h || (t.aliases || []).includes(h));
const panelOf = t => $(t.panel || t.id);
let cur = "", depth = 0;

const curTab = () => cur;
function apply() {
  const t = find(location.hash.slice(1)), was = cur;   // #plan= ou #sync= : pas un outil, on reste sur l'accueil
  cur = t ? t.id : "";
  const root = document.documentElement; root.classList.toggle("outil", !!t);
  TABS.forEach(x => { panelOf(x).hidden = x !== t; });
  document.querySelector(".controls").hidden = $("updated").hidden = !(t && t.controls);
  if (t) { $("title").textContent = t.title; if (was !== cur) window.scrollTo(0, 0); t.open(); }
  document.dispatchEvent(new CustomEvent("nav", { detail: { cur, was } }));
}
function setTab(id) { if (!find(id)) return close(); if (location.hash === "#" + id) return apply(); depth++; location.hash = id; }   // hashchange → apply
function close() {
  if (!cur) return;
  if (depth > 0) { depth--; return history.back(); }
  history.replaceState(null, "", location.pathname + location.search); apply();
}
function mount() {
  let prev = null;
  TABS.forEach(t => {
    let el = panelOf(t);
    if (!el) { el = document.createElement("main"); el.id = t.panel || t.id; el.hidden = true; prev.after(el); }
    prev = el;
  });
  $("navBack").onclick = close;
  addEventListener("keydown", e => { if (e.key === "Escape" && cur && !document.documentElement.classList.contains("bm-open")) close(); });
}

// ------------------------------------------------------------------ Apparence : auto (suit l'appareil), jour (claire, par défaut), noir, plein (orange)
// Clé « apparence », propre à l'appareil, posée dans <head> avant le premier affichage. data-ap porte l'apparence, data-theme clair ou sombre.
const APS = ["auto", "jour", "noir", "plein"], BAR = { jour: "#ececeb", noir: "#0a0908", plein: "#ff8326" };
const mq = matchMedia("(prefers-color-scheme: dark)");
const apGet = () => { const v = store.get("apparence"); return APS.includes(v) ? v : "jour"; };
const apReal = (v = apGet()) => v === "auto" ? (mq.matches ? "noir" : "jour") : v;
function apPaint() {
  const r = apReal(), h = document.documentElement; h.dataset.ap = r; h.dataset.theme = r === "jour" ? "light" : "dark";
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute("content", BAR[r]));
  document.dispatchEvent(new CustomEvent("apparence", { detail: r }));
}
function apSet(v) { store.set("apparence", APS.includes(v) ? v : "jour"); apPaint(); }
mq.addEventListener?.("change", () => { if (apGet() === "auto") apPaint(); });
const isDark = () => apReal() !== "jour";

// ------------------------------------------------------------------ Cartes repliables
// <section class="card" data-fold="clé"> : le titre (h2) et la phrase-réponse (.rans, .syans, .fold-keep) restent visibles,
// le reste se replie. Replié = mis en page mais invisible (hauteur nulle) : les graphes gardent leur largeur et n'ont pas à être redessinés.
// Fermée par défaut, ouverte avec data-fold-open ; le choix de Nathan est gardé par appareil (clé fold:<clé>, jamais synchronisée).
const FOLD = "fold:";
const CHEV = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function foldBind(root = document) {
  root.querySelectorAll("[data-fold]").forEach(card => {
    const h = card.querySelector(":scope > h2"); if (!h || h.querySelector(":scope > .fold-btn")) return;
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "fold-btn"; btn.innerHTML = CHEV; h.appendChild(btn);
    // carte redessinée (innerHTML) : le bouton revient, l'état et l'écouteur restent
    if (card.dataset.fbound) return foldSet(card, card.classList.contains("open"));
    card.dataset.fbound = "1"; card.classList.add("fold");
    const k = FOLD + card.dataset.fold, saved = store.get(k);
    foldSet(card, saved == null ? card.hasAttribute("data-fold-open") : saved === "1");
    card.addEventListener("click", e => {
      const head = e.target.closest(".fold > h2, .fold > .rans, .fold > .syans, .fold > .fold-keep");
      if (!head || head.parentElement !== card || (e.target.closest("a, input, select, label, button, summary, details") && !e.target.closest(".fold-btn"))) return;
      const o = !card.classList.contains("open"); foldSet(card, o); store.set(k, o ? "1" : "0");
      card.dispatchEvent(new CustomEvent("fold", { detail: o }));
    });
  });
}
function foldSet(card, o) {
  card.classList.toggle("open", o);
  const b = card.querySelector(":scope > h2 > .fold-btn"); if (!b) return;
  b.setAttribute("aria-expanded", String(o)); b.setAttribute("aria-label", o ? "Replier" : "Afficher le détail");
}
// toute carte repliable ajoutée à la page est branchée d'elle-même (les outils redessinent leur contenu à chaque ouverture)
new MutationObserver(ms => { if (ms.some(m => m.addedNodes.length)) foldBind(); }).observe(document.querySelector(".wrap"), { childList: true, subtree: true });

window.Nav = { TABS, curTab, setTab, close, apply, fold: foldBind, settings: () => window.Accueil?.open("set"), isDark, ap: apGet, apSet, apReal };
mount(); apPaint();
addEventListener("hashchange", apply);
})();
