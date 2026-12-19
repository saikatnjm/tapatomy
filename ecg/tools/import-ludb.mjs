// Convert the Lobachevsky University Electrocardiography Database (LUDB, PhysioNet, ODC-By 1.0) into web data for /ecg/.
//   node ecg/tools/import-ludb.mjs <path to lobachevsky-university-electrocardiography-database-1.0.1>
// Writes ecg/data/index.json (labels + intervals measured from the cardiologists' marks) and ecg/data/rec/<id>.json
// (12 leads at 500 Hz in 5 µV steps, delta + zigzag varint, base64; wave marks per lead).
// Reads WFDB format-16 signals and MIT-format annotation files directly (no wfdb dependency).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeLead } from "../src/codec.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = process.argv[2];
const LEADS = ["i", "ii", "iii", "avr", "avl", "avf", "v1", "v2", "v3", "v4", "v5", "v6"];

/** Header: per-signal gain and baseline (ADC units per mV, ADC value of 0 mV). */
function readHeader(id) {
  const lines = fs.readFileSync(path.join(SRC, "data", `${id}.hea`), "utf8").split(/\r?\n/);
  const [, nsig, fs_, n] = lines[0].trim().split(/\s+/).map(Number);
  const sigs = [];
  for (let k = 1; k <= nsig; k++) {
    const p = lines[k].trim().split(/\s+/);
    if (p[1] !== "16") throw new Error(`${id}: format ${p[1]} not supported`);
    const m = p[2].match(/^([\d.]+)(?:\(([-\d]+)\))?/);
    sigs.push({ gain: Number(m[1]), baseline: m[2] != null ? Number(m[2]) : Number(p[4]), name: p[8].toLowerCase() });
  }
  return { nsig, fs: fs_, n, sigs };
}

/**
 * Format 16: little-endian int16, signals interleaved. Returns raw counts minus baseline, per lead.
 * The header gives every lead its own gain (equal to that lead's peak-to-peak count), which would scale each lead
 * to exactly 1 mV. The raw counts share one scale (III = II − I to within 1 count in all 200 records), so we keep
 * them and treat 1000 counts as about 1 mV: the absolute unit is not documented, heights are approximate.
 */
function readSignals(id, hd) {
  const buf = fs.readFileSync(path.join(SRC, "data", `${id}.dat`));
  const out = hd.sigs.map(() => new Int16Array(hd.n));
  for (let t = 0; t < hd.n; t++) for (let s = 0; s < hd.nsig; s++) {
    const adc = buf.readInt16LE((t * hd.nsig + s) * 2);
    out[s][t] = adc - hd.sigs[s].baseline;
  }
  return out;
}

/** MIT annotation format → [{ t, code }] (codes: 1 N = QRS peak, 24 p, 27 t, 39 "(" onset, 40 ")" offset). */
function readAnnotations(file) {
  const b = fs.readFileSync(file);
  const out = [];
  let t = 0, i = 0;
  while (i + 1 < b.length) {
    const w = b.readUInt16LE(i); i += 2;
    const code = w >> 10, len = w & 1023;
    if (code === 0 && len === 0) break; // end of file
    if (code === 59) { t += (b.readUInt16LE(i) << 16) | b.readUInt16LE(i + 2); i += 4; continue; } // SKIP
    if (code === 63) { i += len + (len & 1); continue; } // AUX string
    if (code >= 60) continue; // NUM, SUB, CHN
    t += len;
    out.push({ t, code });
  }
  return out;
}

/** "(" peak ")" triples → [kind, onset, peak, offset]; kind is "p", "qrs" or "t". */
function waves(anns) {
  const KIND = { 24: "p", 1: "qrs", 27: "t" };
  const out = [];
  for (let k = 0; k < anns.length; k++) {
    const kind = KIND[anns[k].code];
    if (!kind) continue;
    const on = anns[k - 1] && anns[k - 1].code === 39 ? anns[k - 1].t : null;
    const off = anns[k + 1] && anns[k + 1].code === 40 ? anns[k + 1].t : null;
    out.push([kind, on, anns[k].t, off]);
  }
  return out;
}

const median = (a) => { const s = a.filter((x) => x != null && Number.isFinite(x)).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

/** Intervals from the marks in one lead (ms). PR = P onset → QRS onset of the same beat; QT = QRS onset → T offset. */
export function intervals(w, fs) {
  const ms = (x) => (x == null ? null : Math.round((x * 1000) / fs));
  const qrs = w.filter((x) => x[0] === "qrs");
  const rr = qrs.slice(1).map((q, k) => q[2] - qrs[k][2]);
  const pr = [], qd = [], qt = [];
  for (const q of qrs) {
    if (q[1] != null && q[3] != null) qd.push(q[3] - q[1]);
    const p = w.filter((x) => x[0] === "p" && x[1] != null && x[2] < q[2] && q[2] - x[2] < 0.4 * fs).pop();
    if (p && q[1] != null) pr.push(q[1] - p[1]);
    const t = w.find((x) => x[0] === "t" && x[3] != null && x[2] > q[2] && x[2] - q[2] < 0.7 * fs);
    if (t && q[1] != null) qt.push(t[3] - q[1]);
  }
  const rrMs = median(rr) != null ? (median(rr) * 1000) / fs : null;
  const qtMs = ms(median(qt));
  return {
    beats: qrs.length,
    hr: rrMs ? Math.round(60000 / rrMs) : null,
    rrMs: rrMs ? Math.round(rrMs) : null,
    rrCv: rr.length > 2 ? Math.round((Math.sqrt(rr.reduce((a, x) => a + (x - rr.reduce((s, y) => s + y, 0) / rr.length) ** 2, 0) / rr.length) / (rr.reduce((s, y) => s + y, 0) / rr.length)) * 100) : null,
    pr: ms(median(pr)),
    qrs: ms(median(qd)),
    qt: qtMs,
    qtc: qtMs && rrMs ? Math.round(qtMs / Math.sqrt(rrMs / 1000)) : null, // Bazett
  };
}

// labels from ludb.csv (one cell may hold several lines)
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((k, i) => [k.trim(), (r[i] || "").split("\n").map((s) => s.trim()).filter(Boolean)])));
}
const COLS = { conduction: "Conduction abnormalities", ectopic: "Extrasystolies", hypertrophy: "Hypertrophies", pacing: "Cardiac pacing", ischemia: "Ischemia", repol: "Non-specific repolarization abnormalities", other: "Other states" };

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  if (!SRC || !fs.existsSync(path.join(SRC, "ludb.csv"))) { console.error("usage: node ecg/tools/import-ludb.mjs <LUDB folder>"); process.exit(1); }
  const rows = parseCsv(fs.readFileSync(path.join(SRC, "ludb.csv"), "utf8"));
  fs.rmSync(path.join(ROOT, "data"), { recursive: true, force: true });
  fs.mkdirSync(path.join(ROOT, "data", "rec"), { recursive: true });
  const index = [];
  let bytes = 0;
  for (const r of rows) {
    const id = Number(r.ID[0]);
    const hd = readHeader(id);
    if (hd.sigs.map((s) => s.name).join() !== LEADS.join()) throw new Error(`${id}: unexpected lead order`);
    const sig = readSignals(id, hd);
    const marks = {};
    for (const lead of LEADS) {
      const f = path.join(SRC, "data", `${id}.${lead}`);
      marks[lead] = fs.existsSync(f) ? waves(readAnnotations(f)) : [];
    }
    // 5-count steps (about 5 µV = 0.05 mm at 10 mm/mV): invisible on paper, and it halves the size
    const UNIT = 5;
    const rec = { id, fs: hd.fs, n: hd.n, unit: UNIT, leads: LEADS, sig: sig.map((s) => encodeLead(s.map((v) => Math.round(v / UNIT)))), marks };
    const json = JSON.stringify(rec);
    bytes += json.length;
    fs.writeFileSync(path.join(ROOT, "data", "rec", `${id}.json`), json);
    const labels = Object.fromEntries(Object.entries(COLS).map(([k, col]) => [k, r[col] || []]).filter(([, v]) => v.length));
    index.push({
      id, sex: r.Sex[0], age: Number(r.Age[0]) || null,
      rhythm: r.Rhythms,
      axis: (r["Electric axis of the heart"] || []).map((s) => s.replace(/^Electric axis of the heart:\s*/i, "")),
      ...labels,
      m: intervals(marks.ii, hd.fs), // measured in lead II
    });
  }
  fs.writeFileSync(path.join(ROOT, "data", "index.json"), JSON.stringify(index));
  console.log(`LUDB: ${index.length} ECGs → ecg/data (records ${(bytes / 1048576).toFixed(1)} MB, avg ${(bytes / index.length / 1024).toFixed(0)} KB)`);
}
