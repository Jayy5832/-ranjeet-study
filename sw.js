// पुराना page cache नहीं होता: हमेशा internet से नया load होता है
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    "<meta charset=utf-8><meta name=viewport content=width=device-width><h2>Internet नहीं है</h2><p>Internet चालू करके दोबारा खोलें।</p>",
    { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
