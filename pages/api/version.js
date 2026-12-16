// Ποια έκδοση τρέχει τώρα στον server — για να ειδοποιούνται οι ανοιχτές οθόνες (POS/ταμείο) ότι βγήκε νέα.
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.json({ commit: (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) });
}
