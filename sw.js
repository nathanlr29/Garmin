// Désactive le cache hors ligne de la version du 22/12/2026 (annulée le même jour) sur les appareils qui l'ont ouverte :
// efface ses copies puis se retire. Plus aucune page ne l'enregistre. Ne pas supprimer ce fichier : sans lui, l'ancien cache resterait actif.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(L => Promise.all(L.map(k => caches.delete(k)))).then(() => self.clients.claim()).then(() => self.registration.unregister())));
