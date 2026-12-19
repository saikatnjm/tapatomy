// Lab explainer engine: parsing, unit conversion, classification, red flags. Pure functions, no DOM (unit-tested).
//
// Report data model (what the app saves, and what a future photo/OCR reader should hand over):
//   { v: 1, profile: { sex: "m"|"f", age: number|null, preg: bool },
//     items: [{ id, val: "12.5", u: 0, range: "13-17", q: "pos", src: "manual"|"ocr", conf?: 0..1 }] }
//   val/range are the raw strings as printed (any digits, "1,50,000", "13 - 17", "< 200"); u = index into test.units;
//   q = option value for qualitative tests. normalizeReport() validates anything coming from storage or OCR.
import { BYID, BAND, denguePattern } from "./tests.js";

const BN = "০১২৩৪৫৬৭৮৯";
const latin = (s) => String(s ?? "").replace(/[০-৯]/g, (d) => BN.indexOf(d)).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));

/** One number as people type it: Bangla digits, Indian/Western thousands ("1,50,000", "4,500"), decimal comma ("12,5"). */
export function parseNum(s) {
  let x = latin(s).trim().replace(/\s+/g, "");
  if (!x) return NaN;
  if (x.includes(".")) x = x.replace(/,/g, "");
  else if (/^\d{1,3}(,\d{2,3})*,\d{3}$/.test(x)) x = x.replace(/,/g, ""); // thousands groups
  else x = x.replace(",", ".");
  if (!/^[-+]?\d*\.?\d+$/.test(x)) return NaN;
  return Number(x);
}

const NUMRE = "(\\d[\\d,]*(?:\\.\\d+)?)";
/** A reference range as printed: "13-17", "13 – 17", "13 to 17", "<200", "≤ 40", "up to 40", ">40", "≥ 50". → [lo, hi] (null side = open). */
export function parseRange(s) {
  const x = latin(s).toLowerCase().replace(/[–—−~]/g, "-").replace(/\s+/g, " ").trim();
  if (!x) return null;
  let m = x.match(new RegExp(`^${NUMRE} ?(?:-|to|থেকে|a|à|até|до|ile) ?${NUMRE}`));
  if (m) { const lo = parseNum(m[1]), hi = parseNum(m[2]); return Number.isFinite(lo) && Number.isFinite(hi) ? [Math.min(lo, hi), Math.max(lo, hi)] : null; }
  m = x.match(new RegExp(`^(?:<=?|≤|up ?to|upto|less than|below|পর্যন্ত|hasta|até|jusqu'à|до) ?${NUMRE}`)) || x.match(new RegExp(`^${NUMRE} ?(?:পর্যন্ত|এর নিচে)`));
  if (m) { const hi = parseNum(m[1]); return Number.isFinite(hi) ? [null, hi] : null; }
  m = x.match(new RegExp(`^(?:>=?|≥|more than|above|over|at least) ?${NUMRE}`)) || x.match(new RegExp(`^${NUMRE} ?(?:\\+|or more|এর বেশি)`));
  if (m) { const lo = parseNum(m[1]); return Number.isFinite(lo) ? [lo, null] : null; }
  return null;
}

/** A result value. Microscopy counts may be printed as a range ("8-10 /HPF") or "plenty": take the higher end. */
export function parseValue(test, s) {
  const n = parseNum(s);
  if (Number.isFinite(n)) return n;
  if (test.units?.[0]?.u === "/HPF") {
    if (/plenty|numerous|full|many|tnc|প্রচুর|অসংখ্য/i.test(String(s))) return 100;
    const r = parseRange(s);
    if (r && r[1] != null) return r[1];
  }
  return NaN;
}

export const toBase = (test, x, u = 0) => { const k = test.units[u] || test.units[0]; return x * k.f + (k.o || 0); };
export const fromBase = (test, x, u = 0) => { const k = test.units[u] || test.units[0]; return (x - (k.o || 0)) / k.f; };

/** Format a base-unit value in unit u, rounded to that unit's decimals. */
export function fmtIn(test, x, u = 0) {
  if (x == null || !Number.isFinite(x)) return "";
  const k = test.units[u] || test.units[0];
  const v = fromBase(test, x, u);
  const s = v.toFixed(k.dp ?? 1);
  return Math.abs(v) >= 10000 ? Number(s).toLocaleString("en-IN") : s;
}
export function rangeText(test, r, u = 0) {
  if (!r) return "";
  const [lo, hi] = r;
  if (lo == null) return `≤ ${fmtIn(test, hi, u)}`;
  if (hi == null) return `≥ ${fmtIn(test, lo, u)}`;
  return `${fmtIn(test, lo, u)}–${fmtIn(test, hi, u)}`;
}

const prof = (p = {}) => ({ sex: p.sex === "f" ? "f" : "m", age: Number.isFinite(+p.age) && p.age !== "" && p.age != null ? +p.age : NaN, preg: !!p.preg && p.sex === "f" });
export const typical = (test, p) => (test.ref ? test.ref(prof(p)) : null);

/** CKD-EPI 2021 (race-free) creatinine equation; scr in mg/dL. Adults only. */
export function ckdEpi2021(scr, age, sex) {
  const f = sex === "f";
  const k = f ? 0.7 : 0.9, a = f ? -0.241 : -0.302;
  return 142 * Math.min(scr / k, 1) ** a * Math.max(scr / k, 1) ** -1.2 * 0.9938 ** age * (f ? 1.012 : 1);
}

// bands for this person; a cut-off published in the unit the value was typed in (band.alt) is used as printed
const bandsFor = (test, p) => (p.preg && test.bandsPreg) || test.bands || [];
const pickBand = (test, p, v, x, u) => bandsFor(test, p).find((b) => (b.alt?.[u] != null ? x >= b.alt[u] : v >= b.min)) || null;
const SEV = { urgent: 5, soon: 4, high: 3, low: 3, border: 2, normal: 1 };

/**
 * Judge one entry. Returns null when nothing usable was typed, else
 * { status: "low"|"normal"|"high"|"border", base, range, from: "report"|"typical"|null, band, flags[], sev }.
 * The report's own range (in the unit the value was typed in) always wins over the typical fallback.
 */
export function evaluate(id, entry = {}, profile = {}) {
  const test = BYID[id];
  if (!test) return null;
  const p = prof(profile);
  if (test.kind === "qual") {
    const o = test.options.find((x) => x.v === entry.q);
    if (!o) return null;
    const flags = test.flags ? test.flags(o.v, p) : [];
    const status = o.st;
    return { status, option: o, flags, sev: Math.max(SEV[status], ...flags.map((f) => SEV[f.lvl])) };
  }
  const u = Math.min(Math.max(0, entry.u | 0), test.units.length - 1);
  const x = parseValue(test, entry.val);
  if (!Number.isFinite(x)) return null;
  const raw = toBase(test, x, u);
  // published cut-offs are rounded pairs (126 mg/dL = 7.0 mmol/L): compare at the published precision
  const base = test.snap != null ? Math.round(raw * 10 ** test.snap) / 10 ** test.snap : raw;
  let range = null, from = null;
  const own = parseRange(entry.range);
  if (own) { range = own.map((y) => (y == null ? null : toBase(test, y, u))); from = "report"; }
  else {
    const ru = u > 0 && test.refU?.[u];
    range = ru ? ru(p).map((y) => (y == null ? null : toBase(test, y, u))) : typical(test, p);
    from = range ? "typical" : null;
  }
  let status = "normal";
  if (range) {
    if (range[0] != null && base < range[0] - 1e-9) status = "low";
    else if (range[1] != null && base > range[1] + 1e-9) status = "high";
  } else status = null;
  const band = pickBand(test, p, base, x, u);
  // a typical-range "high" just under the first fixed cut-off (e.g. HbA1c 5.63 %) is not called high
  if (!band && from === "typical" && status === "high" && bandsFor(test, p).length && !(test.bandDecides)) status = "normal";
  if (band) {
    if (test.bandDecides) status = band.lvl;
    else if (band.lvl === "high" && status !== "high") status = "high";
    else if (band.lvl === "border") status = "border"; // e.g. prediabetes: more precise than "above the range"
  }
  const flags = test.flags ? test.flags(base, p, range, band) : [];
  if (status == null && !band && !flags.length) status = null;
  const sev = Math.max(status ? SEV[status] : 0, ...flags.map((f) => SEV[f.lvl]));
  return { status, base, u, range, from, band: band ? { ...band, text: BAND[band.key] } : null, flags, sev };
}

/** Values worked out from others: eGFR from creatinine, absolute neutrophil count from WBC × neutrophil %. */
export function derived(entries, profile = {}) {
  const p = prof(profile);
  const out = {};
  const cr = evaluate("creat", entries.creat, p);
  if (cr && p.age >= 18 && !p.preg && cr.base > 0) {
    const e = ckdEpi2021(cr.base, p.age, p.sex);
    out.egfr = { value: e, eval: evaluate("egfr", { val: String(Math.round(e)) }, p) };
  }
  const w = evaluate("wbc", entries.wbc, p), n = evaluate("neut", entries.neut, p);
  if (w && n && n.base >= 0 && n.base <= 100) {
    const anc = (w.base * n.base) / 100;
    const lvl = anc < 500 ? "urgent" : anc < 1000 ? "soon" : anc < 1500 ? "low" : null;
    out.anc = { value: anc, lvl };
  }
  const pat = denguePattern({ ns1: entries.ns1?.q, igm: entries.igm?.q, igg: entries.igg?.q });
  if (pat) out.dengue = pat;
  return out;
}

/** Validate a saved or OCR-produced report; drops unknown tests and junk. */
export function normalizeReport(r) {
  const o = r && typeof r === "object" ? r : {};
  const pr = o.profile || {};
  const profile = { sex: pr.sex === "f" ? "f" : "m", age: Number.isFinite(+pr.age) && pr.age !== "" && pr.age != null ? +pr.age : null, preg: !!pr.preg && pr.sex === "f" };
  const items = [];
  const seen = new Set();
  for (const it of Array.isArray(o.items) ? o.items : []) {
    if (!it || !BYID[it.id] || seen.has(it.id)) continue;
    seen.add(it.id);
    const t = BYID[it.id];
    items.push({
      id: it.id, val: String(it.val ?? "").slice(0, 24), u: t.units ? Math.min(Math.max(0, it.u | 0), t.units.length - 1) : 0,
      range: String(it.range ?? "").slice(0, 40), q: t.kind === "qual" && t.options.some((x) => x.v === it.q) ? it.q : "",
      src: it.src === "ocr" ? "ocr" : "manual", ...(Number.isFinite(it.conf) ? { conf: it.conf } : {}),
    });
  }
  return { v: 1, profile, items };
}

/** Results sorted for the list: most important first, then in the order added. */
export function sortResults(rows) {
  return rows.map((r, i) => ({ r, i })).sort((a, b) => (b.r.res?.sev ?? 0) - (a.r.res?.sev ?? 0) || a.i - b.i).map((x) => x.r);
}

/** Search tests by name, abbreviation or alias, in any language text given. */
export function search(q, names = () => "") {
  const s = latin(q).toLowerCase().trim();
  if (!s) return [];
  const words = s.split(/\s+/);
  return Object.values(BYID).map((t) => {
    const hay = `${t.id} ${t.name.en} ${t.name.bn} ${t.aka || ""} ${names(t)}`.toLowerCase();
    const score = words.every((w) => hay.includes(w)) ? (hay.startsWith(s) || t.id === s ? 3 : ` ${hay}`.includes(` ${s}`) ? 2 : 1) : 0;
    return { t, score };
  }).filter((x) => x.score).sort((a, b) => b.score - a.score).map((x) => x.t.id);
}
