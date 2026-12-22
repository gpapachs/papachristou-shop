// Η έκδοση διαβάζεται από το package.json (η ΜΟΝΗ γραμμή που αλλάζεις όταν βγάζεις νέα έκδοση).
// Το Vercel δίνει αυτόματα τον κωδικό του commit που χτίστηκε, ώστε να βλέπεις
// ακριβώς ποια έκδοση τρέχει live και να τον ταιριάζεις με τη λίστα Deployments.
const pkg = require("./package.json");

const APP_LINKS = [
  ["/kratiseis", "https://kratiseis.psitopoleiopapachristou.gr/"],
  ["/esoda", "https://esoda.psitopoleiopapachristou.gr/"],
  ["/kostologisi", "https://kostologisi.psitopoleiopapachristou.gr/"],
  ["/paraggelies", "https://paraggelies.psitopoleiopapachristou.gr/"],
  ["/haccp", "https://haccp.psitopoleiopapachristou.gr/"],
];

module.exports = {
  // Σύντομοι σύνδεσμοι: psitopoleiopapachristou.gr/kratiseis κ.λπ. → οι εφαρμογές του καταστήματος
  poweredByHeader: false,
  experimental: {
    // γραμματοσειρές Roboto για τα δελτία κουζίνας (εικόνα) + native βιβλιοθήκη resvg
    outputFileTracingIncludes: { "/api/pos-agent": ["./fonts/**"], "/api/admin/pos": ["./fonts/**"] },
    serverComponentsExternalPackages: ["@resvg/resvg-js"],
  },
  // Headers ασφαλείας σε όλες τις σελίδες
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self' https://*.vivapayments.com; object-src 'none'" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
      ],
    }, {
      // service worker: πάντα η τελευταία έκδοση
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }],
    }, {
      source: "/:file(manifest|admin|pos|tameio|online).webmanifest",
      headers: [{ key: "Content-Type", value: "application/manifest+json" }, { key: "Cache-Control", value: "public, max-age=3600" }],
    }, {
      // Παραλαβές: χρειάζεται την κάμερα για το QR του δελτίου αποστολής
      source: "/paralaves/:path*",
      headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" }],
    }, {
      source: "/",
      has: [{ type: "host", value: "paralaves.psitopoleiopapachristou.gr" }],
      headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" }, { key: "Cache-Control", value: "no-cache" }],
    }, {
      source: "/paralaves",
      headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" }, { key: "Cache-Control", value: "no-cache" }],
    }, {
      source: "/paralaves/sw.js",
      headers: [{ key: "Service-Worker-Allowed", value: "/" }, { key: "Cache-Control", value: "no-cache" }],
    }, {
      source: "/paralaves/manifest.webmanifest",
      headers: [{ key: "Content-Type", value: "application/manifest+json" }],
    }];
  },
  // esoda.psitopoleiopapachristou.gr → η εφαρμογή ΕΣΟΔΑ–ΕΞΟΔΑ (public/esoda), αυτόνομη εφαρμογή στο δικό της subdomain
  async rewrites() {
    const host = [{ type: "host", value: "esoda.psitopoleiopapachristou.gr" }];
    return {
      beforeFiles: [
        // admin.psitopoleiopapachristou.gr → διαχειριστικό ως ξεχωριστή εφαρμογή (δικό του origin, δεν μπερδεύεται με την εφαρμογή πελατών)
        { source: "/", has: [{ type: "host", value: "admin.psitopoleiopapachristou.gr" }], destination: "/admin" },
        // POS σε 3 subdomains: mobile = σερβιτόροι, tameio = ταμείο, pos = διαχειριστικό POS μόνο
        // stats.psitopoleiopapachristou.gr → μόνο στατιστικά POS + site (σύνδεση διαχειριστή)
        { source: "/", has: [{ type: "host", value: "stats.psitopoleiopapachristou.gr" }], destination: "/admin" },
        { source: "/", has: [{ type: "host", value: "mobile.psitopoleiopapachristou.gr" }], destination: "/pos" },
        { source: "/", has: [{ type: "host", value: "tameio.psitopoleiopapachristou.gr" }], destination: "/tameio" },
        { source: "/", has: [{ type: "host", value: "pos.psitopoleiopapachristou.gr" }], destination: "/admin" },
        // order.psitopoleiopapachristou.gr → online παραγγελίες πελατών (κατάλογος + καλάθι)
        { source: "/", has: [{ type: "host", value: "order.psitopoleiopapachristou.gr" }], destination: "/paraggelia" },
        // online.psitopoleiopapachristou.gr → εφαρμογή «Online παραγγελίες» (οθόνη παραγγελιών + διαθεσιμότητα)
        { source: "/", has: [{ type: "host", value: "online.psitopoleiopapachristou.gr" }], destination: "/online" },
        // Παραλαβές εμπορευμάτων (ψηφιακό δελτίο αποστολής) — εφαρμογή κινητού
        { source: "/paralaves", destination: "/paralaves/index.html" },
        // paralaves.psitopoleiopapachristou.gr → η ίδια εφαρμογή στο δικό της subdomain
        { source: "/", has: [{ type: "host", value: "paralaves.psitopoleiopapachristou.gr" }], destination: "/paralaves/index.html" },
        { source: "/", has: host, destination: "/esoda/index.html" },
        { source: "/:path((?!esoda/|api/).*)", has: host, destination: "/esoda/:path" },
      ],
    };
  },
  async redirects() {
    return [
      // το διαχειριστικό ζει πλέον στο δικό του subdomain (εγκαθίσταται ως ξεχωριστή εφαρμογή)
      { source: "/admin", has: [{ type: "host", value: "psitopoleiopapachristou.gr" }], destination: "https://admin.psitopoleiopapachristou.gr/", permanent: false },
      ...APP_LINKS.map(([source, destination]) => ({ source, destination, permanent: false })),
      { source: "/paralaves", has: [{ type: "host", value: "psitopoleiopapachristou.gr" }], destination: "https://paralaves.psitopoleiopapachristou.gr/", permanent: false },
      // παλιές διευθύνσεις του pos.* → τα νέα subdomains
      // παλιές διευθύνσεις του pos.* → τα νέα subdomains
      { source: "/pos", has: [{ type: "host", value: "pos.psitopoleiopapachristou.gr" }], destination: "https://mobile.psitopoleiopapachristou.gr/", permanent: false },
      { source: "/tameio", has: [{ type: "host", value: "pos.psitopoleiopapachristou.gr" }], destination: "https://tameio.psitopoleiopapachristou.gr/", permanent: false },
    ];
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_APP_COMMIT: (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7),
  },
};
