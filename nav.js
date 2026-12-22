"use strict";
// Navigation par onglets. Les onglets sont décrits par une liste de données (TABS) :
//   id       identifiant (hash #id, clé "tab" du localStorage, data-tab du bouton)
//   label    texte du bouton
//   title    titre de la page (texte ou fonction)
//   open     appelée à chaque affichage de l'onglet (les modules sont chargés plus tard : accès paresseux)
//   panel    id de l'élément de l'onglet (par défaut = id ; il est créé s'il n'existe pas)
//   night    thème sombre de la page (et theme-color) tant que l'onglet est ouvert
//   controls true = affiche la barre de choix de l'année / du sport et « mis à jour »
//   aliases  anciens hash qui mènent à cet onglet
//   icon     tracés SVG (24 × 24, trait) de l'icône, affichée dans la barre d'onglets du bas sur mobile
// Ajouter ou renommer un onglet = une ligne dans TABS. Chargé avant recup.js (qui lance le premier Nav.apply).
(() => {
const $ = id => document.getElementById(id);
const TABS = [
  { id: "synthese", label: "Synthèse", title: "Ma forme", open: () => window.Synthese?.open(),
    icon: '<path d="M3.8 17A9 9 0 1 1 20.2 17"/><path d="M12 13.3l4.3-4.6"/><circle cx="12" cy="13.3" r="1.3"/>' },
  { id: "activites", label: "Activités", aliases: ["velo"], title: "Mes activités", panel: "app", controls: true, open: () => { if (S.all.length) render(); },
    icon: '<path d="M5 19v-6M10 19V6M15 19v-9M20 19v-4"/>' },
  { id: "recup", label: "Récup", title: "Ma récupération", night: true, open: () => window.Recup?.open(),
    icon: '<path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z"/>' },
  { id: "plan", label: "Plan", title: "Mon plan", open: () => window.Plan?.open(),
    icon: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>' },
  { id: "sortie", label: "Sortie", title: "Planifier une sortie", open: () => window.Sortie?.open(),
    icon: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8"/>' },
];
const COLOR = { day: "#ffffff", night: "#141416" };   // barre d'état (theme-color) = fond de la barre du haut : blanc le jour, gris nuit sur l'onglet Récup et en thème sombre
const find = h => TABS.find(t => t.id === h || (t.aliases || []).includes(h));
const panelOf = t => $(t.panel || t.id);

function current() { return find(location.hash.slice(1)) || find(store.get("tab")) || TABS[0]; }  // #plan= ou #sync= : pas un onglet, on garde le dernier
const curTab = () => current().id;
function setTab(id) { store.set("tab", id); history.replaceState(null, "", "#" + id); apply(); }
function apply() {
  const t = current();
  document.documentElement.classList.toggle("night", !!t.night);
  TABS.forEach(x => { panelOf(x).hidden = x !== t; });
  document.querySelector(".controls").hidden = !t.controls;
  $("updated").hidden = !t.controls;
  $("title").textContent = typeof t.title === "function" ? t.title() : t.title;
  document.querySelectorAll("#tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === t.id)));
  paintBar(t);
  t.open();
}
function mount() {
  const nav = document.createElement("nav");
  nav.className = "tabs"; nav.id = "tabs"; nav.setAttribute("role", "tablist"); nav.setAttribute("aria-label", "Onglets");
  nav.innerHTML = TABS.map(t => `<button role="tab" data-tab="${t.id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${t.icon || ""}</svg><span>${t.label}</span></button>`).join("");
  document.querySelector(".appbar-in").appendChild(nav);   // ordinateur : dans la barre du haut ; mobile : fixée en bas (theme.css)
  nav.onclick = e => {
    const b = e.target.closest("[data-tab]"); if (!b) return;
    if (find(b.dataset.tab) === current()) {   // onglet déjà ouvert : retour en haut, sans tout redessiner
      window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      return;
    }
    setTab(b.dataset.tab);
  };
  let prev = null;
  const first = TABS.map(panelOf).find(Boolean);   // un onglet sans élément (Synthèse) se place avant le premier panneau existant
  TABS.forEach(t => {
    let el = panelOf(t);
    if (!el) { el = document.createElement("main"); el.id = t.panel || t.id; el.hidden = true; if (prev) prev.after(el); else first.before(el); }
    prev = el;
  });
}

// thème : auto (celui du téléphone), clair ou sombre (clé « theme », posée dans <head> avant le premier affichage)
const THEMES = [["auto", "Automatique"], ["light", "Clair"], ["dark", "Sombre"]];
const themeGet = () => { const v = store.get("theme"); return v === "light" || v === "dark" ? v : "auto"; };
const isDark = () => { const v = themeGet(); return v === "dark" || (v === "auto" && matchMedia("(prefers-color-scheme: dark)").matches); };
function themeSet(v) {
  if (v === "auto") { try { localStorage.removeItem("theme"); } catch (e) {} delete document.documentElement.dataset.theme; }
  else { store.set("theme", v); document.documentElement.dataset.theme = v; }
  paintBar(current());
}
function paintBar(t) {   // barre d'état du téléphone = fond de la barre du haut
  const c = t.night || isDark() ? COLOR.night : COLOR.day;
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute("content", c));
}
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => paintBar(current()));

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
const foldReset = () => { try { Object.keys(localStorage).filter(k => k.startsWith(FOLD)).forEach(k => localStorage.removeItem(k)); } catch (e) {} };
// toute carte repliable ajoutée à la page est branchée d'elle-même (les onglets redessinent leur contenu à chaque ouverture)
new MutationObserver(ms => { if (ms.some(m => m.addedNodes.length)) foldBind(); }).observe(document.body, { childList: true, subtree: true });

// ------------------------------------------------------------------ Réglages (un seul endroit : thème, synchronisation, affichage)
function settingsOpen() {
  let m = $("setBack");
  if (!m) {
    m = document.createElement("div"); m.id = "setBack"; m.className = "bm-back"; m.hidden = true;
    m.innerHTML = '<div class="bm setbm" role="dialog" aria-modal="true" aria-labelledby="setTitle"><div id="setIn"></div></div>';
    document.body.appendChild(m);
    const close = () => { m.hidden = true; document.documentElement.classList.remove("bm-open"); };
    m.addEventListener("click", e => { if (e.target === m || e.target.closest("[data-setclose]")) close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !m.hidden) close(); });
  }
  const draw = () => {
    const SY = window.Sync, th = themeGet(), u = typeof S !== "undefined" && S.meta && S.meta.updated_at ? new Date(S.meta.updated_at) : null;
    $("setIn").innerHTML = `<header class="bm-head"><div><div class="bm-k">Breizh Watts</div><h3 id="setTitle">Réglages</h3>
        <div class="bm-sub">Propres à cet appareil, sauf la synchronisation qui les partage.</div></div><button class="bm-x" data-setclose aria-label="Fermer">✕</button></header>
      <section class="setsec"><h4>Thème</h4><div class="chips" role="group" aria-label="Thème">${THEMES.map(([v, l]) => `<button class="chip" data-theme-set="${v}" aria-pressed="${v === th}">${l}</button>`).join("")}</div>
        <p class="note">Automatique suit le réglage du téléphone. L'onglet Récup reste toujours en mode nuit.</p></section>
      <section class="setsec"><h4>Synchronisation entre appareils ${SY ? SY.dot() : ""}</h4>
        <p class="note">Plan, graissage de chaîne, allure seuil, séances pour la montre et entraîneur IA passent par ta Google Sheet privée.</p>${SY ? SY.settingsHtml() : "<p class=\"note\">Indisponible.</p>"}</section>
      <section class="setsec"><h4>Affichage</h4><p class="note">Les cartes de détail se replient d'un toucher sur leur titre ; chaque appareil garde ton choix.</p>
        <div class="syncbtns"><button class="btn" id="setFold">Tout replier comme au départ</button>${window.Recap ? '<a class="btn" href="#recap" data-setclose>Revoir le récap du mois</a>' : ""}${window.Annee ? `<a class="btn" href="#annee" data-setclose>Revoir ton année ${Annee.yearOf(new Date())}</a>` : ""}</div></section>
      <section class="setsec"><h4>Données</h4><p class="note">${u ? `Garmin lu le ${u.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} à ${u.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}, puis toutes les heures.` : "Pas encore de données Garmin."}</p></section>`;
    $("setIn").querySelectorAll("[data-theme-set]").forEach(b => b.onclick = () => { themeSet(b.dataset.themeSet); draw(); });
    $("setFold").onclick = () => { foldReset(); $("setFold").textContent = "C'est fait : rouvre l'onglet"; document.querySelectorAll("[data-fbound]").forEach(c => { delete c.dataset.fbound; c.querySelector(":scope > h2 > .fold-btn")?.remove(); }); foldBind(); };
    if (SY) SY.bindSettings($("setIn"), draw);
  };
  draw(); m.hidden = false; document.documentElement.classList.add("bm-open");
}
function mountSettings() {
  const b = document.createElement("button"); b.id = "setBtn"; b.type = "button"; b.className = "setbtn"; b.setAttribute("aria-label", "Réglages");
  b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  b.onclick = settingsOpen;
  document.querySelector(".appbar-in").appendChild(b);
}

window.Nav = { TABS, curTab, setTab, apply, fold: foldBind, settings: settingsOpen, isDark };
mount();
mountSettings();
addEventListener("hashchange", apply);
})();
