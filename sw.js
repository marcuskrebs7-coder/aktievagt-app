// Gør appen installerbar og brugbar uden net (viser sidst hentede data).
// Altid netværk først, så du får de nyeste tal, når der er forbindelse.
const CACHE = "aktievagt-v1";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "index.html", "app.js", "style.css", "manifest.webmanifest"])));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const noegle = url.pathname.endsWith("data.enc.json") ? new Request(url.origin + url.pathname) : e.request;
  e.respondWith(
    fetch(e.request)
      .then((svar) => {
        if (svar.ok || svar.type === "opaque") {
          const kopi = svar.clone();
          caches.open(CACHE).then((c) => c.put(noegle, kopi));
        }
        return svar;
      })
      .catch(() => caches.match(noegle))
  );
});
