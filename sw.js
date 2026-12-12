// Gør appen installerbar, brugbar uden net (viser sidst hentede data) og viser notifikationer.
// Altid netværk først, så du får de nyeste tal, når der er forbindelse.
const CACHE = "aktievagt-v4";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "index.html", "app.js", "style.css", "marked.min.js", "purify.min.js", "manifest.webmanifest"])));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  // Kun appens egne filer gemmes. Kald til Saxo og GitHub (med adgangsnøgler) går direkte og gemmes aldrig.
  if (url.origin !== self.location.origin) return;
  const noegle = url.pathname.endsWith("data.enc.json") ? new Request(url.origin + url.pathname) : e.request;
  e.respondWith(
    fetch(new Request(e.request, { cache: "no-cache" }))
      .then((svar) => {
        if (svar.ok) {
          const kopi = svar.clone();
          caches.open(CACHE).then((c) => c.put(noegle, kopi));
        }
        return svar;
      })
      .catch(() => caches.match(noegle))
  );
});

// Notifikationer fra Aktievagt (indholdet er krypteret undervejs og dekrypteres af browseren)
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { tekst: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.titel || "Aktievagt", {
    body: d.tekst || "",
    icon: "ikon-192.png",
    badge: "badge-96.png",
    tag: d.tag || "aktievagt",
    renotify: true,
    data: { url: d.url || "./" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const maal = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((vinduer) => {
    for (const v of vinduer) {
      if (v.url.startsWith(self.registration.scope)) {
        v.postMessage({ type: "aabn", url: maal });
        return v.focus();
      }
    }
    return self.clients.openWindow(maal);
  }));
});
