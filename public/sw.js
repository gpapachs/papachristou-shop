// Service worker του Ψητοπωλείου Παπαχρήστου: ειδοποιήσεις push + σελίδα χωρίς σύνδεση.
const OFFLINE = "/offline.html";
const CACHE = "pp-v1";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icons/icon-192.png"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Μόνο για πλοήγηση: αν δεν υπάρχει ίντερνετ, δείξε τη σελίδα «χωρίς σύνδεση». Τίποτε άλλο δεν αποθηκεύεται.
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: "Ψητοπωλείο Παπαχρήστου", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Ψητοπωλείο Παπαχρήστου", {
    body: d.body || "",
    icon: "/icons/admin-icon-192.png",
    badge: "/icons/icon-192.png",
    tag: d.tag || undefined,
    renotify: true,
    requireInteraction: /^order/.test(d.tag || ""),
    vibrate: [300, 120, 300, 120, 600],
    data: { url: d.url || "/admin" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/admin", self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const path = new URL(url).pathname;
    for (const c of all) {
      if (new URL(c.url).pathname === path && "focus" in c) { try { await c.navigate(url); } catch (err) {} return c.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
