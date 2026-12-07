// Ανάγνωση ESC/POS που «έπιασε» ο εικονικός εκτυπωτής: κείμενο (με ελληνικές κωδικοσελίδες) + αν υπάρχουν εικόνες.
// Δεν «καταλαβαίνει» ακόμα την παραγγελία — δίνει το καθαρό κείμενο για να δούμε τη μορφή κάθε πλατφόρμας.

// CP737 (ελληνικά DOS) 0x80–0xFF
const CP737_HI =
  "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρσςτυφχψ" + // 0x80–0xAF
  "░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀" + // 0xB0–0xDF
  "ωάέήϊίόύϋώΆΈΉΊΌΎΏ±≥≤ΪΫ÷≈°∙·√ⁿ²■ ";                   // 0xE0–0xFF
function decodeCp737(bytes) {
  let s = "";
  for (const b of bytes) s += b < 0x80 ? String.fromCharCode(b) : CP737_HI[b - 0x80] || "?";
  return s;
}
const td = (enc) => { try { return new TextDecoder(enc, { fatal: false }); } catch (e) { return null; } };
const DEC = { "iso-8859-7": td("iso-8859-7"), "windows-1253": td("windows-1253"), "utf-8": td("utf-8") };
function decodeWith(cp, bytes) {
  if (cp === "cp737") return decodeCp737(bytes);
  const d = DEC[cp];
  return d ? d.decode(Uint8Array.from(bytes)) : decodeCp737(bytes);
}
// Epson ESC t n → κωδικοσελίδα
const ESC_T = { 14: "cp737", 15: "iso-8859-7", 47: "windows-1253", 51: "windows-1253", 38: "windows-1253", 41: "windows-1253" };

function looksUtf8(buf) {
  let multi = 0;
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b < 0x80) continue;
    const n = b >= 0xf0 ? 3 : b >= 0xe0 ? 2 : b >= 0xc0 ? 1 : -1;
    if (n < 0) return false;
    for (let k = 1; k <= n; k++) if ((buf[i + k] & 0xc0) !== 0x80) return false;
    i += n; multi++;
  }
  return multi > 0;
}

export function decodeEscPos(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  let cp = null, raster = false, i = 0;
  const lines = [];
  let cur = [];
  const flush = () => { lines.push(cur); cur = []; };
  while (i < b.length) {
    const c = b[i];
    if (c === 0x1b) { // ESC
      const n = b[i + 1];
      if (n === 0x74) { cp = ESC_T[b[i + 2]] || cp || "cp" + b[i + 2]; i += 3; continue; } // ESC t n
      if (n === 0x2a) { // ESC * m nL nH  (εικόνα γραμμής)
        const m = b[i + 2], w = b[i + 3] + b[i + 4] * 256; raster = true; i += 5 + w * (m >= 32 ? 3 : 1); continue;
      }
      if (n === 0x40) { i += 2; continue; }                                  // ESC @
      if ([0x21, 0x2d, 0x45, 0x47, 0x4d, 0x52, 0x61, 0x64, 0x4a, 0x33, 0x20, 0x56, 0x72, 0x7b, 0x63, 0x70].includes(n)) { i += n === 0x70 ? 5 : n === 0x63 ? 4 : 3; continue; }
      i += 2; continue;
    }
    if (c === 0x1d) { // GS
      const n = b[i + 1];
      if (n === 0x76 && b[i + 2] === 0x30) { // GS v 0 m xL xH yL yH data
        const x = b[i + 4] + b[i + 5] * 256, y = b[i + 6] + b[i + 7] * 256; raster = true; i += 8 + x * y; continue;
      }
      if (n === 0x28) { const len = b[i + 3] + b[i + 4] * 256; if (b[i + 2] === 0x4c) raster = true; i += 5 + len; continue; } // GS ( L / GS ( k
      if (n === 0x38 && b[i + 2] === 0x4c) { const len = b[i + 3] + b[i + 4] * 256 + b[i + 5] * 65536 + b[i + 6] * 16777216; raster = true; i += 7 + len; continue; }
      if (n === 0x56) { i += b[i + 2] >= 65 ? 4 : 3; flush(); lines.push(["---- κοπή ----"]); continue; }
      if (n === 0x6b) { const m = b[i + 2]; if (m <= 6) { let j = i + 3; while (j < b.length && b[j]) j++; i = j + 1; } else i += 4 + b[i + 3]; continue; } // barcode
      i += 3; continue;
    }
    if (c === 0x10 || c === 0x1c) { i += c === 0x10 ? 3 : 2; continue; } // DLE (κατάσταση) / FS
    if (c === 0x0a) { flush(); i++; continue; }
    if (c === 0x0d || c === 0x09 || c < 0x20) { if (c === 0x09) cur.push(0x20); i++; continue; }
    cur.push(c); i++;
  }
  if (cur.length) flush();
  const all = lines.filter((l) => typeof l[0] === "number" || l.length === 0);
  const raw = Buffer.from(all.flat());
  const enc = cp || (looksUtf8(raw) ? "utf-8" : "cp737");
  const text = lines.map((l) => (typeof l[0] === "string" ? l[0] : decodeWith(enc, l))).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { text, raster, codepage: enc, size: b.length };
}
