"use strict";
// Comportement d'application au doigt, chargé dans <head> : ni zoom, ni sélection de texte, ni menu d'appui long du navigateur.
// Le reste est dans theme.css (touch-action, user-select, champs à 16 px : en dessous, l'iPhone zoome quand on y touche).
// Les cartes Leaflet gardent leur pincement ; les champs de saisie gardent sélection, copier et coller.
(() => {
const free = t => !!(t && t.closest && t.closest(".leaflet-container")), field = t => !!(t && t.closest && t.closest("input, textarea, [contenteditable]"));
const no = e => { if (e.cancelable) e.preventDefault(); };
// iOS ignore user-scalable=no dans Safari : on bloque le pincement (le double toucher l'est par touch-action)
["gesturestart", "gesturechange", "gestureend"].forEach(n => document.addEventListener(n, e => { if (!free(e.target)) no(e); }, { passive: false }));
document.addEventListener("touchmove", e => { if (e.touches.length > 1 && !free(e.target)) no(e); }, { passive: false });
addEventListener("wheel", e => { if (e.ctrlKey && !free(e.target)) no(e); }, { passive: false });   // pincement du pavé tactile (Mac)
document.addEventListener("selectstart", e => { if (!field(e.target)) no(e); });
document.addEventListener("dragstart", e => { if (!field(e.target)) no(e); });
document.addEventListener("contextmenu", e => { if (!field(e.target) && matchMedia("(pointer: coarse)").matches) no(e); });
})();
