// Παραλαβές: πάντα από το δίκτυο (χρειάζεται myDATA online). Υπάρχει μόνο για να εγκαθίσταται ως εφαρμογή.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
