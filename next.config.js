// Η έκδοση διαβάζεται από το package.json (η ΜΟΝΗ γραμμή που αλλάζεις όταν βγάζεις νέα έκδοση).
// Το Vercel δίνει αυτόματα τον κωδικό του commit που χτίστηκε, ώστε να βλέπεις
// ακριβώς ποια έκδοση τρέχει live και να τον ταιριάζεις με τη λίστα Deployments.
const pkg = require("./package.json");

const APP_LINKS = [
  ["/kratiseis", "https://kratiseis.psitopoleiopapachristou.gr/"],
  ["/esoda", "https://kratiseis.psitopoleiopapachristou.gr/esoda-exoda/"],
  ["/kostologisi", "https://kostologisi.psitopoleiopapachristou.gr/"],
  ["/paraggelies", "https://paraggelies.psitopoleiopapachristou.gr/"],
  ["/haccp", "https://haccp.psitopoleiopapachristou.gr/"],
];

module.exports = {
  // Σύντομοι σύνδεσμοι: psitopoleiopapachristou.gr/kratiseis κ.λπ. → οι εφαρμογές του καταστήματος
  async redirects() {
    return APP_LINKS.map(([source, destination]) => ({ source, destination, permanent: false }));
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_APP_COMMIT: (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7),
  },
};
