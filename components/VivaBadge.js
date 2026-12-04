// Σήμα «πληρωμή μέσω viva.com» (απαιτείται από τη Viva στις οθόνες πληρωμής)
export default function VivaBadge({ lang, small }) {
  return (
    <span className={"viva-badge" + (small ? " sm" : "")} aria-label="viva.com">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.5 8 11 4.6-1.5 8-6 8-11V5z" fill="currentColor" opacity=".22"/><path d="M8.5 12.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
      <span>{lang === "en" ? "Secure payment by" : "Ασφαλής πληρωμή από"}</span>
      <b className="viva-word">viva<span>.com</span></b>
    </span>
  );
}
