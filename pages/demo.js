import { useEffect, useState } from "react";
import SiteShell from "../components/SiteShell";
import { PageHead, PageTitle } from "../components/SiteSections";
import { siteProps } from "../lib/siteProps";

export const getServerSideProps = siteProps;

const LOOKS = [
  { id: "", name: "Πράσινο & ροζ (τωρινό)", desc: "Σκούρο πράσινο φόντο με ροζ λεπτομέρειες, όπως τα σουπλά.", sw: ["#22372A", "#1B2C21", "#C9908C", "#F3E9E2"] },
  { id: "paper", name: "Χαρτί (ανοιχτό)", desc: "Κρεμ φόντο, πράσινα γράμματα, πράσινο πλαϊνό μενού. Διαβάζεται εύκολα στον ήλιο.", sw: ["#F5EEE6", "#EBE0D4", "#22372A", "#9C5A55"] },
  { id: "karvouno", name: "Κάρβουνο & φωτιά", desc: "Σχεδόν μαύρο φόντο με πορτοκαλί της θράκας. Πιο δυναμικό, «ψητοπωλείο τη νύχτα».", sw: ["#151413", "#201D1B", "#D9773A", "#F2EAE3"] },
];

const FONTS = [
  { id: "", name: "Του λογότυπου (τωρινή)", desc: "Roboto Slab — ίδια ή σχεδόν ίδια με το «ΠΑΠΑΧΡΗΣΤΟΥ» του λογότυπου. Κείμενα σε Commissioner.", fam: "'Roboto Slab', serif", style: "normal" },
  { id: "fraunces", name: "Παλιά", desc: "Fraunces / Karla. Δεν έχουν ελληνικά, οπότε τα ελληνικά βγαίνουν με γραμματοσειρά του κινητού.", fam: "'Fraunces', serif", style: "italic" },
  { id: "classic", name: "Κλασική πλάγια", desc: "Literata πλάγια για τίτλους, Commissioner για κείμενο. Κομψή, «ταβέρνα με παράδοση».", fam: "'Literata', serif", style: "italic" },
  { id: "didot", name: "Ελληνική Didot", desc: "GFS Didot — κλασικά ελληνικά γράμματα, όπως σε παλιά βιβλία και ταμπέλες.", fam: "'GFS Didot', serif", style: "normal" },
  { id: "modern", name: "Μοντέρνα", desc: "Commissioner παντού — καθαρή, σύγχρονη, χωρίς πατούρες.", fam: "'Commissioner', sans-serif", style: "normal" },
];

function setPref(name, value) {
  if (value) document.cookie = `${name}=${value}; path=/; max-age=2592000; SameSite=Lax`;
  else document.cookie = `${name}=; path=/; max-age=0`;
  if (value) document.documentElement.dataset[name] = value;
  else delete document.documentElement.dataset[name];
}

export default function Demo({ site, lang }) {
  const [look, setLook] = useState("");
  const [font, setFont] = useState("");

  useEffect(() => {
    setLook(document.documentElement.dataset.look || "");
    setFont(document.documentElement.dataset.font || "");
  }, []);

  const pickLook = (v) => { setLook(v); setPref("look", v); };
  const pickFont = (v) => { setFont(v); setPref("font", v); };

  return (
    <SiteShell lang={lang} site={site}>
      <PageHead path="/demo" title="Demo εμφάνισης — Ψητοπωλείο Παπαχρήστου" desc="Δοκιμαστική σελίδα" />
      <PageTitle kicker="DEMO · ΜΟΝΟ ΓΙΑ ΣΕΝΑ" title="Δοκίμασε εμφάνιση & γραμματοσειρά" img="/site/souvles.jpg" />
      <div className="dm">
        <div className="dm-note">
          Διάλεξε χρώματα και γραμματοσειρά — αλλάζει αμέσως. Η επιλογή μένει <b>μόνο σε αυτή τη συσκευή</b>, οπότε μπορείς να πατήσεις
          στο μενού (Αρχική, Κατάλογος κ.λπ.) και να δεις όλο το site έτσι. Οι πελάτες συνεχίζουν να βλέπουν την τωρινή εμφάνιση μέχρι να μου πεις ποια κρατάμε.
        </div>

        <h2>Χρώματα</h2>
        <div className="dm-opts">
          {LOOKS.map((l) => (
            <button key={l.id || "base"} className={"dm-opt" + (look === l.id ? " on" : "")} onClick={() => pickLook(l.id)}>
              <b>{l.name}</b>
              <small>{l.desc}</small>
              <div className="dm-sw">{l.sw.map((c) => <i key={c} style={{ background: c }} />)}</div>
            </button>
          ))}
        </div>

        <h2>Γραμματοσειρά</h2>
        <div className="dm-opts">
          {FONTS.map((f) => (
            <button key={f.id || "base"} className={"dm-opt" + (font === f.id ? " on" : "")} onClick={() => pickFont(f.id)}>
              <b>{f.name}</b>
              <div className="dm-fs" style={{ fontFamily: f.fam, fontStyle: f.style }}>Κοντοσούβλι</div>
              <small>{f.desc}</small>
            </button>
          ))}
        </div>

        <h2>Έτσι φαίνεται</h2>
        <div className="dm-sample" style={{ background: "var(--forest)" }}>
          <h3>Στη σούβλα</h3>
          {[["Κοντοσούβλι χοιρινό", "9,80€"], ["Κοντοσούβλι πρόβειο", "11,80€"], ["Κοκορέτσι μερίδα", "10,80€"]].map(([n, p]) => (
            <div className="mn-item" key={n}>
              <div className="mn-body"><div className="mn-line"><span className="mn-name">{n}</span><span className="mn-dots" /><span className="mn-price">{p}</span></div></div>
            </div>
          ))}
          <div style={{ padding: "8px 18px 18px" }}>
            <p style={{ margin: "6px 0 14px", lineHeight: 1.7, opacity: 0.9 }}>
              Κάθε μέρα οι σούβλες μας ψήνονται αργά και σωστά, με εξαιρετικά κρέατα από ντόπιους παραγωγούς.
            </p>
            <div className="st-cta"><a className="st-btn st-btn-main" href="/katalogos">Δες τον κατάλογο</a><a className="st-btn" href="/">Αρχική</a></div>
          </div>
        </div>

        <p style={{ marginTop: 24 }}>
          <button className="st-btn" onClick={() => { pickLook(""); pickFont(""); }}>↺ Επαναφορά στην τωρινή εμφάνιση</button>
        </p>
      </div>
    </SiteShell>
  );
}
