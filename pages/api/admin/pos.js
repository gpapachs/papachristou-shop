import { isAuthed } from "../../../lib/auth";
import { db, getOrderSettings, saveOrderSettings } from "../../../lib/orders";
import { getMenu } from "../../../lib/store";
import { openOrderNotes } from "../../../lib/wrappPos";
import * as W from "../../../lib/wrappPos";
import { wrappIsStaging, wrappConfigured } from "../../../lib/wrapp";
import { extrasGroups, saveExtrasGroups, issuerOf, vatSummary, PROVIDER_DEFAULT, providerOf } from "../../../lib/pos";
import { ticketPng, PRINT_DEFAULTS } from "../../../lib/ticketRender";

// Back office του POS: εκτυπωτές & δρομολόγηση (ανά κατηγορία ή/και κωδικό είδους), ρυθμίσεις, έλεγχος ανοιχτών δελτίων.
export default async function handler(req, res) {
  if (!isAuthed(req)) return res.status(401).json({ error: "Μη εξουσιοδοτημένο." });
  res.setHeader("Cache-Control", "no-store");
  const s = await db();
  try {
    // Προεπισκόπηση δελτίου κουζίνας (PNG) με το τρέχον ή το προτεινόμενο πρότυπο
    const fiscalSample = async (kind) => {
      const cfg = await getOrderSettings(); const pos = cfg.pos || {};
      const lines = [
        { qty: 2, name: "Κοντοσούβλι Χοιρινό μερίδα", price_cents: 980, vat: 13 },
        { qty: 1, name: "Πράσινη σαλάτα με σύκο", price_cents: 900, vat: 13 },
        { qty: 2, name: "Μπύρα Άλφα 500 ml", price_cents: 450, vat: 24 },
      ];
      const total = lines.reduce((a, l) => a + l.qty * l.price_cents, 0);
      return { kind, body: {
        test: true, issuer: issuerOf(pos, cfg), provider: providerOf(pos),
        table: "Μ2", waiter: "Γιώργος", at: new Date().toISOString(), lines, vat: vatSummary(lines), total_cents: kind === "depa" ? undefined : total,
        payment: "card", card: "****1234", series: kind === "depa" ? "ΔΠΕ-ΔΟΚ" : "ΑΛΠ-ΔΟΚ", num: 1,
        mark: "400001234567890", uid: "A1B2C3D4E5F60718293A4B5C6D7E8F9012345678", auth: "9F8E7D6C5B4A39281706F5E4D3C2B1A0",
        qr: "https://www.wrapp.ai/receipt?mark=400001234567890", footer: pos.receipt_footer || "Ευχαριστούμε!",
      } };
    };
    if (req.method === "POST" && (req.body || {}).action === "fiscal_test") {
      const cfg = await getOrderSettings(); const pos = cfg.pos || {};
      const job = await fiscalSample(req.body.kind === "depa" ? "depa" : "receipt");
      const { data: prs } = await s.from("pos_printers").select("id,is_default,active").eq("active", true).order("sort");
      const pid = pos.receipt_printer || ((prs || []).find((p) => p.is_default) || (prs || [])[0] || {}).id;
      if (!pid) return res.status(400).json({ error: "Δεν υπάρχει εκτυπωτής." });
      await s.from("pos_print_jobs").insert({ printer_id: pid, kind: job.kind, title: "ΔΟΚΙΜΗ " + (job.kind === "depa" ? "ΔΕΠΑ" : "ΑΠΟΔΕΙΞΗΣ"), body: job.body });
      return res.json({ ok: true });
    }
    if (req.method === "POST" && (req.body || {}).action === "preview" && ["receipt", "depa"].includes(req.body.kind)) {
      const job = { ...(await fiscalSample(req.body.kind)), preview: true };
      const png = await ticketPng(job, req.body.print || {});
      res.setHeader("Content-Type", "image/png");
      return res.send(Buffer.from(png));
    }
    if (req.method === "POST" && (req.body || {}).action === "preview") {
      const tpl = req.body.print || {};
      const job = { kind: req.body.kind || "order", body: {
        table: "ΜΕΣΑ 2", waiter: "Γιώργος", round: 2, at: new Date().toISOString(), reason: req.body.kind === "cancel" ? "Λάθος καταχώρηση" : undefined,
        lines: req.body.kind === "cancel" ? [{ qty: 1, name: "Pepsi 330 ml", price_cents: 250 }] : [
          { qty: 2, name: "Κοντοσούβλι Χοιρινό μερίδα", extras: ["Τζατζίκι", "Χωρίς κρεμμύδι"], notes: "καλοψημένο", price_cents: 980 },
          { qty: 4, name: "Pepsi 330 ml", price_cents: 250 },
          { qty: 1, name: "Πράσινη σαλάτα με σύκο", price_cents: 900 },
        ] } };
      if (req.body.sample === "delivery") Object.assign(job.body, { table: "ΤΗΛ #12", otype: "ΔΙΑΝΟΜΗ · DELIVERY", round: null, customer: { type: "delivery", name: "Γιάννης Παπαδόπουλος", address: "Ασκληπιού 25", area: "Κέντρο", floor: "2ος · Παπαδόπουλος", phone: "6912345678", notes: "χωρίς σακούλα", pay: "cash" } });
      else if (req.body.sample === "parked") Object.assign(job.body, { table: "ΠΑΚΕΤΟ #7", otype: "ΣΕ ΑΝΑΜΟΝΗ · ΠΑΚΕΤΟ", note: "Κώστας 21:30", round: null, prices: true, total_cents: 3860, footnote: "Δεν αποτελεί απόδειξη" });
      else if (!req.body.sample) job.body.otype = "ΤΡΑΠΕΖΙ";
      const png = await ticketPng(job, tpl);
      res.setHeader("Content-Type", "image/png");
      return res.send(Buffer.from(png));
    }
    if (req.method === "GET") {
      const [pr, menu, cfg, jobs] = await Promise.all([
        s.from("pos_printers").select("*").order("sort").order("id"),
        getMenu(),
        getOrderSettings(),
        s.from("pos_print_jobs").select("id,printer_id,kind,title,status,error,created_at").order("id", { ascending: false }).limit(40),
      ]);
      const { data: ag } = await s.from("menu").select("data").eq("id", "pos_agent").maybeSingle();
      const { data: caps } = await s.from("pos_captures").select("id,at,src,listen,label,size,preview,raster,codepage").order("id", { ascending: false }).limit(10);
      let notes = null, notesErr = null;
      if (req.query.notes === "1") { try { notes = await openOrderNotes(); } catch (e) { notesErr = e.message; } }
      return res.json({
        issuer: issuerOf((cfg && cfg.pos) || {}, cfg || {}), provider: providerOf((cfg && cfg.pos) || {}),
        printers: pr.data || [],
        cats: (menu.categories || []).map((c) => ({ id: c.id, name: c.name })),
        items: (menu.products || []).map((p) => ({ id: p.id, name: p.name, cat: p.categoryId })),
        pos: cfg.pos || {},
        wrapp: { configured: wrappConfigured(), staging: !(cfg.pos || {}).live && wrappIsStaging(), env_staging: wrappIsStaging(), live_creds: W.liveCredsOk() },
        jobs: jobs.data || [],
        extras: await extrasGroups(),
        print: { ...PRINT_DEFAULTS, ...((cfg.pos || {}).print || {}) },
        agent: { key: (cfg.pos || {}).agent_key || null, seen: ag && ag.data && ag.data.seen, pcs: (ag && ag.data && ag.data.pcs) || {} },
        captures: caps || [],
        notes, notesErr,
      });
    }
    if (req.method === "POST") {
      const b = req.body || {};
      if (b.action === "save_printer") {
        const p = b.printer || {};
        const row = {
          name: String(p.name || "Εκτυπωτής").slice(0, 60),
          host: p.host ? String(p.host).trim().slice(0, 100) : null,
          port: Number(p.port) || 9100,
          categories: (p.categories || []).map(String),
          items: String(Array.isArray(p.items) ? p.items.join(",") : p.items || "").split(/[,\s]+/).map((x) => x.trim()).filter(Boolean),
          is_default: !!p.is_default,
          active: p.active !== false,
          sort: Number(p.sort) || 0,
          codepage: p.codepage === "iso8859-7" ? "iso8859-7" : "cp737",
          codepage_num: p.codepage_num ? Number(p.codepage_num) : null,
        };
        if (row.is_default) await s.from("pos_printers").update({ is_default: false }).neq("id", p.id || 0);
        const r = p.id ? await s.from("pos_printers").update(row).eq("id", p.id) : await s.from("pos_printers").insert(row);
        if (r.error) throw new Error(r.error.message);
        return res.json({ ok: true });
      }
      if (b.action === "delete_printer") {
        const { count } = await s.from("pos_printers").select("id", { count: "exact", head: true });
        if (count <= 1) throw new Error("Χρειάζεται τουλάχιστον ένας εκτυπωτής.");
        await s.from("pos_print_jobs").update({ printer_id: null }).eq("printer_id", b.id);
        await s.from("pos_printers").delete().eq("id", b.id);
        return res.json({ ok: true });
      }
      if (b.action === "test_print") {
        await s.from("pos_print_jobs").insert({ printer_id: b.id, kind: "test", title: "Δοκιμή εκτυπωτή", body: { lines: [{ name: "Δοκιμαστική εκτύπωση", qty: 1 }], at: new Date().toISOString() } });
        return res.json({ ok: true });
      }
      if (b.action === "save_print") {
        const cfg = await getOrderSettings();
        const pr = { ...PRINT_DEFAULTS, ...(b.print || {}) };
        for (const k of ["table_size", "header_size", "item_size", "extras_size", "notes_size", "item_gap", "copies", "feed"]) pr[k] = Math.max(0, Math.min(120, Number(pr[k]) || 0));
        pr.copies = Math.max(1, Math.min(3, pr.copies));
        await saveOrderSettings({ ...cfg, pos: { ...(cfg.pos || {}), print: pr } });
        return res.json({ ok: true, print: pr });
      }
      if (b.action === "save_extras") {
        return res.json({ ok: true, extras: await saveExtrasGroups(b.groups) });
      }
      if (b.action === "agent_key") {
        const crypto = await import("crypto");
        const cfg = await getOrderSettings();
        const pos = { ...(cfg.pos || {}), agent_key: crypto.randomBytes(24).toString("base64url") };
        await saveOrderSettings({ ...cfg, pos });
        return res.json({ ok: true });
      }
      if (b.action === "cancel_stale_notes") {
        const { cancelStaleNotes } = await import("../../../lib/pos");
        return res.json(await cancelStaleNotes({ name: "Διαχειριστής" }));
      }
      if (b.action === "diag_transfer") { // ΜΟΝΟ staging: δοκιμή μεταφοράς ΔΕΠΑ μεταξύ τραπεζιών της Wrapp
        if (!(await W.posStaging())) return res.status(400).json({ error: "Μόνο σε δοκιμαστικό περιβάλλον Wrapp." });
        const { wrappBooks } = await import("../../../lib/pos");
        const { book86 } = await wrappBooks();
        const ts = Date.now().toString(36).slice(-5), out = { steps: [] };
        const note = await W.issueOrderNote({ bookId: book86, tableName: "ΔΟΚΙΜΗ-Α-" + ts, items: [{ name: "Δοκιμή μεταφοράς", qty: 1, price: 0.1, vat: 13 }] });
        out.steps.push({ note: { mark: note.mark, table: note.table_id } });
        let where = note.table_id;
        try {
          const tB = await W.createOpenTable("ΔΟΚΙΜΗ-Β-" + ts);
          out.steps.push({ tableB: tB });
          const tr = await W.transferNotes(note.table_id, tB, [note.mark]);
          out.steps.push({ transfer: JSON.stringify(tr).slice(0, 400) });
          await new Promise((r) => setTimeout(r, 1200));
          const open = await W.openOrderNotes();
          const n = open.find((x) => String(x.mark) === String(note.mark));
          where = n ? n.table_id : where;
          out.result = { moved: !!n && String(n.table_id) === String(tB), now_on: n ? n.table_id : null, A: note.table_id, B: tB };
          try { await W.closeTable(String(where) === String(tB) ? note.table_id : tB); } catch (e) { out.steps.push({ closeOther: e.message }); }
        } catch (e) { out.error = e.message; }
        try { const cn = await W.cancelOrderNote({ bookId: book86, mark: note.mark, tableId: where }); out.steps.push({ cancelled: cn.mark }); } catch (e) { out.steps.push({ cancelErr: e.message }); }
        try { await W.closeTable(where); out.steps.push({ closed: where }); } catch (e) { out.steps.push({ closeErr: e.message }); }
        return res.json(out);
      }
      if (b.action === "diag_geo") { // δοκιμή εύρεσης διεύθυνσης διανομής
        const { data: t } = await s.from("pos_tickets").select("customer").eq("id", Number(b.id)).maybeSingle();
        const addr = String(b.q || (t && t.customer && t.customer.address) || "");
        const tries = [];
        for (const q of [addr + ", Τρίκαλα", addr]) {
          const url = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q, format: "json", limit: "1", countrycodes: "gr", "accept-language": "el" });
          try { const r = await fetch(url, { headers: { "User-Agent": "psitopoleiopapachristou.gr orders (info@psitopoleiopapachristou.gr)" } }); const j = r.ok ? await r.json() : null; tries.push({ status: r.status, hit: j && j[0] ? { lat: j[0].lat, lon: j[0].lon, name: String(j[0].display_name).slice(0, 80) } : null }); } catch (e) { tries.push({ err: e.message }); }
        }
        return res.json({ addr: b.show ? addr : undefined, len: addr.length, upper: addr === addr.toUpperCase(), tries });
      }
      if (b.action === "diag_deliv") { // διάγνωση διανομών: DeliveryMan
        const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
        const [{ data: carts }, { data: ts }] = await Promise.all([
          s.from("pos_carts").select("id,kind,ticket_id,customer,opened_at").neq("kind", "table"),
          s.from("pos_tickets").select("id,kind,customer,opened_at,status").neq("kind", "table").gte("opened_at", since).order("id", { ascending: false }).limit(20),
        ]);
        const strip = (cu) => cu && { type: cu.type, hasAddr: !!cu.address, area: !!cu.area, pay: cu.pay, dm: cu.dm };
        return res.json({ carts: (carts || []).map((c) => ({ id: c.id, kind: c.kind, t: c.ticket_id, at: c.opened_at, cu: strip(c.customer) })), tickets: (ts || []).map((t) => ({ id: t.id, kind: t.kind, st: t.status, at: t.opened_at, cu: strip(t.customer) })) });
      }
      if (b.action === "diag_open") { // διάγνωση: ανοιχτά καλάθια τραπεζιών με γύρους/δελτία
        const { data: carts } = await s.from("pos_carts").select("*").eq("kind", "table");
        const out = [];
        for (const c of carts || []) {
          const { data: rs } = c.ticket_id ? await s.from("pos_rounds").select("*").eq("ticket_id", c.ticket_id) : { data: [] };
          const { data: ev } = c.ticket_id ? await s.from("pos_events").select("kind,data,at,created_at").eq("ticket_id", c.ticket_id).order("id", { ascending: false }).limit(8) : { data: [] };
          out.push({ id: c.id, label: c.label, ticket_id: c.ticket_id, pending: c.pending, items: (c.items || []).map((l) => ({ k: l.k, n: l.name, st: l.status, q: l.qty, r: l.round_id, nf: l.nf, paid: l.paid_qty })), rounds: rs, events: ev });
        }
        return res.json({ out });
      }
      if (b.action === "delete_job") {
        await s.from("pos_print_jobs").delete().eq("id", b.id).neq("status", "printing");
        return res.json({ ok: true });
      }
      if (b.action === "clear_queue") { // σβήνει όσα περιμένουν ή απέτυχαν (όχι όσα τυπώνονται τώρα)
        const { error } = await s.from("pos_print_jobs").delete().in("status", b.errorsOnly ? ["error"] : ["queued", "error"]);
        if (error) throw new Error(error.message);
        return res.json({ ok: true });
      }
      if (b.action === "retry_job") {
        await s.from("pos_print_jobs").update({ status: "queued", error: null }).eq("id", b.id);
        return res.json({ ok: true });
      }
      if (b.action === "wrapp_invoice") { // διάγνωση: ακατέργαστη απάντηση Wrapp για ένα παραστατικό
        const { wrappCall } = await import("../../../lib/wrapp");
        const live = await W.posLive(true);
        try { return res.json({ live, raw: await wrappCall(`/invoices/${encodeURIComponent(String(b.id))}`, {}, live) }); } catch (e) { return res.json({ error: e.message }); }
      }
      if (b.action === "pos_devices") {
        try { return res.json({ devices: await W.posDevices() }); } catch (e) { return res.json({ devices: [], error: e.message }); }
      }
      if (b.action === "add_pos_device") {
        if (!b.terminal_id) return res.status(400).json({ error: "Λείπει το Terminal ID." });
        const d = await W.createPosDevice({ name: String(b.name || "Viva").slice(0, 60), pos_type: b.pos_type || "viva", terminal_id: String(b.terminal_id).trim(), merchant_id: String(b.merchant_id || "").trim() || undefined });
        return res.json({ ok: true, device: d });
      }
      if (b.action === "cancel_note_mark") { // ακύρωση συγκεκριμένου ανοιχτού ΔΕΠΑ του ταμείου (π.χ. διπλό από διακομμένη απόπειρα)
        const mark = String(b.mark || "").trim();
        const open = await W.openOrderNotes();
        const n = open.find((x) => String(x.mark) === mark);
        if (!n) return res.status(400).json({ error: "Το ΔΕΠΑ δεν είναι ανοιχτό στη Wrapp." });
        const t = (await W.listTables()).find((x) => String(x.id) === String(n.table_id));
        if (!t || !/^.+ #\d+(-[a-z0-9]{1,6})?$/i.test(t.name || "")) return res.status(400).json({ error: "Το ΔΕΠΑ δεν ανήκει σε τραπέζι του ταμείου." });
        const { wrappBooks } = await import("../../../lib/pos");
        const { book86 } = await wrappBooks();
        const cn = await W.cancelOrderNote({ bookId: book86, mark, tableId: n.table_id });
        let closedT = false;
        const still = (await W.openOrderNotes()).filter((x) => String(x.table_id) === String(n.table_id));
        if (!still.length) { try { await W.closeTable(n.table_id); closedT = true; } catch {} }
        return res.json({ ok: true, cancel_mark: cn.mark, cancel_num: cn.num, table: t.name, closed: closedT });
      }
      if (b.action === "cleanup_tables") {
        const { cleanupTables } = await import("../../../lib/pos");
        return res.json({ closed: await cleanupTables(true) });
      }
      if (b.action === "wrapp_tables") {
        try { return res.json({ tables: await W.listTables() }); } catch (e) { return res.json({ error: e.message }); }
      }
      if (b.action === "backfill_nums") {
        const { backfillNums } = await import("../../../lib/pos");
        return res.json(await backfillNums());
      }
      if (b.action === "golive_check") {
        const { goLiveCheck } = await import("../../../lib/posGoLive");
        return res.json(await goLiveCheck());
      }
      if (b.action === "golive_set") { // επιλογή μπλοκ/τερματικού του πραγματικού λογαριασμού
        const { LIVE_KEYS } = await import("../../../lib/posGoLive");
        const cfg = await getOrderSettings();
        const pos = cfg.pos || {};
        const allowed = [...Object.values(LIVE_KEYS), "card_device", "card_devices", "iris_terminal"];
        const lc = { ...(pos.live_cfg || {}) };
        for (const k of allowed) if (k in (b.set || {})) lc[k] = b.set[k] || null;
        await saveOrderSettings({ ...cfg, pos: { ...pos, live_cfg: lc } });
        return res.json({ ok: true, live_cfg: lc });
      }
      if (b.action === "golive_create_book") { // νέο μπλοκ στον ΠΡΑΓΜΑΤΙΚΟ λογαριασμό (μόνο με ρητό πάτημα)
        const { LIVE_KEYS } = await import("../../../lib/posGoLive");
        const t = String(b.type || "");
        if (!LIVE_KEYS[t]) return res.status(400).json({ error: "Άγνωστος τύπος." });
        const series = String(b.series || "").trim().toUpperCase().slice(0, 10);
        if (!/^[A-ZΑ-Ω0-9-]{1,10}$/.test(series)) return res.status(400).json({ error: "Σειρά: 1–10 κεφαλαία γράμματα/αριθμοί." });
        const { liveCall } = await import("../../../lib/wrappPos");
        const nb = await liveCall("/billing_books", { method: "POST", body: JSON.stringify({ name: String(b.name || "Ταμείο " + t).slice(0, 60), series, invoice_type_code: t, number: 0 }) });
        const id = nb && (nb.id || (nb.data && nb.data.id));
        if (id) {
          const cfg = await getOrderSettings();
          const pos = cfg.pos || {};
          await saveOrderSettings({ ...cfg, pos: { ...pos, live_cfg: { ...(pos.live_cfg || {}), [LIVE_KEYS[t]]: id } } });
        }
        return res.json({ ok: true, id });
      }
      if (b.action === "deliv_fee_apply") {
        const { applyDelivFee } = await import("../../../lib/pos");
        return res.status(200).json(await applyDelivFee({ name: "Διαχειριστής", dev: "admin", role: "manager" }));
      }
      if (b.action === "save_pos") {
        const cfg = await getOrderSettings();
        if (b.pos && b.pos.live === true && !(cfg.pos || {}).live) {
          const { goLiveCheck } = await import("../../../lib/posGoLive");
          const ck = await goLiveCheck();
          if (!ck.ready) return res.status(400).json({ error: "Δεν είναι έτοιμο για live: " + ck.items.filter((i) => i.level === "block").map((i) => i.text).join(" · ") });
        }
        if (b.pos && b.pos.fiscal && b.pos.fiscal !== ((cfg.pos || {}).fiscal || "wrapp")) {
          const { data: cs } = await s.from("pos_carts").select("items").eq("kind", "table");
          const n = (cs || []).filter((c) => (c.items || []).some((l) => l.status === "sent")).length;
          if (n) return res.status(400).json({ error: `Υπάρχουν ${n} ανοιχτά τραπέζια με ΔΕΠΑ στον τωρινό πάροχο — κλείσ' τα (ή κάνε Ζ) πριν αλλάξεις πάροχο.` });
        }
        const pos = { ...(cfg.pos || {}), ...(b.pos || {}) };
        await saveOrderSettings({ ...cfg, pos });
        return res.json({ ok: true, pos });
      }
      return res.status(400).json({ error: "Άγνωστη ενέργεια." });
    }
    return res.status(405).end();
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
}
