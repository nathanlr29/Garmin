// Ouverture hors ligne : le réseau d'abord (toujours la dernière version), la copie gardée s'il ne répond pas en 3 s ou pas du tout.
// Seuls les fichiers du site sont gardés (jamais la synchro, la météo ni les cartes). Les réponses en erreur ne sont jamais gardées.
const C = "bw-1", WAIT = 3000;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(L => Promise.all(L.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || /\/(sw\.js|data\/poi\/)/.test(u.pathname)) return;
  const key = u.origin + u.pathname;   // sans les paramètres (montre.json?t=…)
  e.respondWith((async () => {
    const c = await caches.open(C);
    const net = fetch(r).then(x => { if (x.ok && x.status === 200) c.put(key, x.clone()); return x; });
    net.catch(() => {});
    const old = await c.match(key); if (!old) return net;
    return Promise.race([net.catch(() => old), new Promise(ok => setTimeout(() => ok(old.clone()), WAIT))]);
  })());
});
