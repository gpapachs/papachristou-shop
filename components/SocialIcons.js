import { SOCIAL_KINDS } from "../lib/site";

// Στρογγυλά εικονίδια (Facebook, Google, Tripadvisor, Instagram, Box, Wolt, e-food, TikTok).
// Οι σύνδεσμοι, η σειρά, τα χρώματα και ποια φαίνονται αλλάζουν από το διαχειριστικό
// → Ιστοσελίδα → «Εικονίδια & σύνδεσμοι».

export function Glyph({ kind }) {
  switch (kind) {
    case "facebook":
      return <path d="M27.5 50V35h-5v-6h5v-4.5c0-5 3-7.8 7.5-7.8 2.2 0 4 .2 4.5.2v5.2h-3.1c-2.4 0-2.9 1.2-2.9 2.9V29h5.8l-.8 6h-5V50z" fill="#fff" />;
    case "google":
      return <text x="32" y="44" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="30" fill="#fff">G</text>;
    case "tripadvisor":
      return (
        <g fill="none" stroke="#fff" strokeWidth="3.2">
          <circle cx="22.5" cy="35" r="7" /><circle cx="41.5" cy="35" r="7" />
          <path d="M14 26.5c10-6 26-6 36 0" strokeLinecap="round" />
          <circle cx="22.5" cy="35" r="1.6" fill="#fff" stroke="none" /><circle cx="41.5" cy="35" r="1.6" fill="#fff" stroke="none" />
        </g>
      );
    case "instagram":
      return (
        <g fill="none" stroke="#fff" strokeWidth="3.4">
          <rect x="18" y="18" width="28" height="28" rx="8" /><circle cx="32" cy="32" r="6.6" />
          <circle cx="40.3" cy="23.7" r="1.4" fill="#fff" stroke="none" />
        </g>
      );
    case "box":
      return (
        <g>
          <rect x="18" y="19" width="28" height="26" rx="2" fill="none" stroke="#fff" strokeWidth="2.6" />
          <text x="32" y="30.5" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="8.5" letterSpacing="2" fill="#fff">BOX</text>
          <path d="M23 38h8" stroke="#fff" strokeWidth="2.6" />
        </g>
      );
    case "wolt":
      return <text x="32" y="38.5" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="800" fontStyle="italic" fontSize="15.5" fill="#fff">Wolt</text>;
    case "efood":
      return (
        <g fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round">
          <path d="M44.5 25.5a14 14 0 1 0 0 13" />
          <path d="M39 28.5a7.5 7.5 0 1 0 0 7" />
          <path d="M33 32h12" />
        </g>
      );
    case "tiktok":
      return <path d="M35 17h5c.4 4 3 6.8 7 7.2v5c-2.7 0-5-.8-7-2.2V38a9.5 9.5 0 1 1-9.5-9.5c.6 0 1 0 1.5.1v5.2a4.4 4.4 0 1 0 3 4.2z" fill="#fff" />;
    default:
      return <text x="32" y="40" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="20" fill="#fff">★</text>;
  }
}

export function SocialIcon({ link, size = 44 }) {
  const meta = SOCIAL_KINDS[link.kind] || {};
  const color = link.color || meta.color || "#777";
  return (
    <a className="soc-i" href={link.url} target="_blank" rel="noreferrer" title={link.label || meta.label} aria-label={link.label || meta.label} style={{ width: size, height: size }}>
      {link.image ? (
        <img src={link.image} alt="" width={size} height={size} />
      ) : (
        <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
          <circle cx="32" cy="32" r="32" fill={color} />
          <Glyph kind={link.kind} />
        </svg>
      )}
    </a>
  );
}

export default function SocialIcons({ site, size = 44, className = "" }) {
  const links = ((site && site.links) || []).filter((l) => l.on !== false && l.url);
  if (!links.length) return null;
  return (
    <div className={"soc " + className}>
      {links.map((l, i) => <SocialIcon key={(l.kind || "x") + i} link={l} size={size} />)}
    </div>
  );
}
