// DICOM reading, series sorting and grey-level windowing for the Tapatomy scan viewer.
// Pure functions (no DOM), so they run in Node tests too. Parsing uses dicomParser (MIT, Chris Hafey / Cornerstone).
import dicomParser from "dicom-parser";

export const TS = {
  IMPLICIT_LE: "1.2.840.10008.1.2",
  EXPLICIT_LE: "1.2.840.10008.1.2.1",
  DEFLATED_LE: "1.2.840.10008.1.2.1.99",
  EXPLICIT_BE: "1.2.840.10008.1.2.2",
  JPEG_BASELINE: "1.2.840.10008.1.2.4.50",
};
const UNCOMPRESSED = new Set([TS.IMPLICIT_LE, TS.EXPLICIT_LE, TS.EXPLICIT_BE]);
// Names for the compressed formats we cannot decode yet, so the message can say which one a CD uses.
const TS_NAMES = {
  "1.2.840.10008.1.2.4.51": "JPEG Extended (12-bit)",
  "1.2.840.10008.1.2.4.57": "JPEG Lossless",
  "1.2.840.10008.1.2.4.70": "JPEG Lossless (SV1)",
  "1.2.840.10008.1.2.4.80": "JPEG-LS Lossless",
  "1.2.840.10008.1.2.4.81": "JPEG-LS",
  "1.2.840.10008.1.2.4.90": "JPEG 2000 Lossless",
  "1.2.840.10008.1.2.4.91": "JPEG 2000",
  "1.2.840.10008.1.2.5": "RLE Lossless",
  [TS.DEFLATED_LE]: "Deflated",
};
export const tsName = (uid) => TS_NAMES[uid] || uid;
const DICOMDIR_CLASS = "1.2.840.10008.1.3.10";

const num = (ds, tag, i = 0) => { const v = ds.string(tag); if (v == null || v === "") return undefined; const n = Number(v.split("\\")[i]); return Number.isFinite(n) ? n : undefined; };
const nums = (ds, tag) => { const v = ds.string(tag); return v ? v.split("\\").map(Number).filter(Number.isFinite) : []; };
const str = (ds, tag) => (ds.string(tag) || "").trim();
const us = (ds, tag, d) => (ds.elements[tag] ? ds.uint16(tag) : d);

/** "DOE^JOHN^^^" → "DOE JOHN" */
export const personName = (s) => String(s || "").split("^").filter(Boolean).join(" ").trim();
/** "20261219" → "2026-12-19" */
export const dicomDate = (s) => (/^\d{8}$/.test(s || "") ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s || "");

/**
 * Parse a DICOM file (or its first part, when untilPixels is true) into a plain description.
 * Returns null for files that are not DICOM images (DICOMDIR, reports, other files on the CD).
 */
export function readHeader(bytes, { untilPixels = false } = {}) {
  let ds;
  // old CDs sometimes hold bare datasets without the 128-byte preamble and "DICM": read those as implicit little endian
  const part10 = bytes.length > 132 && bytes[128] === 68 && bytes[129] === 73 && bytes[130] === 67 && bytes[131] === 77;
  const opts = { ...(untilPixels ? { untilTag: "x7fe00010" } : {}), ...(part10 ? {} : { TransferSyntaxUID: TS.IMPLICIT_LE }) };
  try {
    ds = dicomParser.parseDicom(bytes, opts);
  } catch (e) {
    // a cut-off header still gives us what came before the cut
    if (e && e.dataSet && untilPixels) ds = e.dataSet;
    else return null;
  }
  if (str(ds, "x00020002") === DICOMDIR_CLASS || str(ds, "x00080016") === DICOMDIR_CLASS) return null;
  const rows = us(ds, "x00280010"), cols = us(ds, "x00280011");
  if (!rows || !cols) return null; // not an image (structured report, presentation state…)
  if (!part10 && !ds.elements.x7fe00010 && !untilPixels) return null;
  if (!part10 && !ds.elements.x00080060 && !ds.elements.x00080016) return null; // random bytes that happened to parse
  const ipp = nums(ds, "x00200032");
  const iop = nums(ds, "x00200037");
  const ps = nums(ds, "x00280030");
  return {
    ds,
    ts: str(ds, "x00020010") || TS.IMPLICIT_LE,
    patient: { name: personName(ds.string("x00100010")), id: str(ds, "x00100020"), birth: dicomDate(str(ds, "x00100030")), sex: str(ds, "x00100040") },
    study: { uid: str(ds, "x0020000d"), date: dicomDate(str(ds, "x00080020")), desc: str(ds, "x00081030"), institution: str(ds, "x00080080") },
    series: { uid: str(ds, "x0020000e") || "unknown", number: num(ds, "x00200011"), desc: str(ds, "x0008103e"), modality: str(ds, "x00080060"), bodyPart: str(ds, "x00180015") },
    instance: num(ds, "x00200013"),
    position: ipp.length === 3 ? ipp : null,
    orientation: iop.length === 6 ? iop : null,
    rows, cols,
    frames: num(ds, "x00280008") || 1,
    bitsAllocated: us(ds, "x00280100", 16),
    bitsStored: us(ds, "x00280101", 16),
    signed: us(ds, "x00280103", 0) === 1,
    samples: us(ds, "x00280002", 1),
    planar: us(ds, "x00280006", 0),
    photometric: str(ds, "x00280004") || "MONOCHROME2",
    slope: num(ds, "x00281053") ?? 1,
    intercept: num(ds, "x00281052") ?? 0,
    window: num(ds, "x00281050") != null && num(ds, "x00281051") ? { c: num(ds, "x00281050"), w: num(ds, "x00281051") } : null,
    spacing: ps.length === 2 ? { row: ps[0], col: ps[1] } : null, // mm between rows, between columns
    thickness: num(ds, "x00180050"),
  };
}

/** Is this transfer syntax one we can show? JPEG baseline is decoded by the browser itself. */
export function supported(h) {
  if (UNCOMPRESSED.has(h.ts)) return true;
  return h.ts === TS.JPEG_BASELINE && h.bitsAllocated === 8;
}

/**
 * Pixel data of one frame.
 * Uncompressed → { kind: "raw", data: typed array of stored values (grey) or RGB bytes }.
 * JPEG baseline → { kind: "jpeg", bytes: Uint8Array } for the browser to decode.
 */
export function framePixels(h, frame = 0) {
  const el = h.ds.elements.x7fe00010;
  if (!el) throw new Error("no pixel data");
  const buf = h.ds.byteArray;
  if (h.ts === TS.JPEG_BASELINE) {
    const bytes = el.encapsulatedPixelData
      ? (el.basicOffsetTable && el.basicOffsetTable.length
        ? dicomParser.readEncapsulatedImageFrame(h.ds, el, frame)
        : dicomParser.readEncapsulatedPixelDataFromFragments(h.ds, el, frame, h.frames === 1 ? el.fragments.length : 1))
      : new Uint8Array(buf.buffer, buf.byteOffset + el.dataOffset, el.length);
    return { kind: "jpeg", bytes };
  }
  if (!supported(h)) throw new Error(`unsupported transfer syntax ${tsName(h.ts)}`);
  const per = h.rows * h.cols * h.samples;
  const bytesPer = h.bitsAllocated <= 8 ? 1 : 2;
  const start = buf.byteOffset + el.dataOffset + frame * per * bytesPer;
  if (el.dataOffset + (frame + 1) * per * bytesPer > buf.length) throw new Error("pixel data is shorter than the image size");
  if (h.bitsAllocated === 1) throw new Error("1-bit images are not supported");
  if (bytesPer === 1) {
    let data = new Uint8Array(buf.buffer.slice(start, start + per));
    if (h.samples === 3 && h.planar === 1) data = interleave(data, h.rows * h.cols);
    return { kind: "raw", data };
  }
  // 16-bit: copy (alignment), swap bytes for big endian, mask unused high bits, sign-extend
  const copy = new Uint8Array(buf.buffer.slice(start, start + per * 2));
  if (h.ts === TS.EXPLICIT_BE) for (let i = 0; i < copy.length; i += 2) { const t = copy[i]; copy[i] = copy[i + 1]; copy[i + 1] = t; }
  const u = new Uint16Array(copy.buffer);
  if (h.bitsStored < 16) {
    const mask = (1 << h.bitsStored) - 1, sign = 1 << (h.bitsStored - 1);
    if (h.signed) { const out = new Int16Array(u.length); for (let i = 0; i < u.length; i++) { const v = u[i] & mask; out[i] = v & sign ? v - (mask + 1) : v; } return { kind: "raw", data: out }; }
    for (let i = 0; i < u.length; i++) u[i] &= mask;
    return { kind: "raw", data: u };
  }
  return { kind: "raw", data: h.signed ? new Int16Array(copy.buffer) : u };
}
function interleave(planar, n) {
  const out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) { out[i * 3] = planar[i]; out[i * 3 + 1] = planar[n + i]; out[i * 3 + 2] = planar[2 * n + i]; }
  return out;
}

/** Smallest and largest modality value (after rescale), for a default window when the file gives none. */
export function valueRange(h, data) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < data.length; i++) { const v = data[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const a = lo * h.slope + h.intercept, b = hi * h.slope + h.intercept;
  return { min: Math.min(a, b), max: Math.max(a, b) };
}

/** Default window: the file's own, else the full value range. */
export function defaultWindow(h, data) {
  if (h.window && h.window.w > 0) return { ...h.window };
  const r = valueRange(h, data);
  return { c: (r.max + r.min) / 2, w: Math.max(1, r.max - r.min) };
}

/**
 * Grey values → RGBA bytes with a linear window (DICOM PS3.3 C.11.2.1.2, the standard "linear" function).
 * MONOCHROME1 is shown inverted, as the standard says; invert flips it again.
 */
export function toRGBA(h, data, win, invert = false, out = new Uint8ClampedArray(h.rows * h.cols * 4)) {
  const n = h.rows * h.cols;
  if (h.samples === 3) {
    for (let i = 0; i < n; i++) {
      const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
      out[i * 4] = invert ? 255 - r : r; out[i * 4 + 1] = invert ? 255 - g : g; out[i * 4 + 2] = invert ? 255 - b : b; out[i * 4 + 3] = 255;
    }
    return out;
  }
  const flip = (h.photometric === "MONOCHROME1") !== invert;
  // w = 1 is a pure threshold in the standard; a tiny width gives the same result without dividing by zero
  const c = win.c - 0.5, w = Math.max(1e-6, win.w - 1);
  const lo = c - w / 2, hi = c + w / 2;
  const map = (v) => { const m = v * h.slope + h.intercept; let y = m <= lo ? 0 : m > hi ? 255 : ((m - c) / w + 0.5) * 255; y = Math.round(y); return flip ? 255 - y : y; };
  for (let i = 0; i < n; i++) {
    const y = map(data[i]);
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = y; out[i * 4 + 3] = 255;
  }
  return out;
}

/** Window presets for CT, in Hounsfield units (common radiology defaults). */
export const CT_PRESETS = {
  brain: { c: 40, w: 80 },
  subdural: { c: 75, w: 215 },
  stroke: { c: 40, w: 40 },
  lung: { c: -600, w: 1500 },
  mediastinum: { c: 50, w: 350 },
  abdomen: { c: 50, w: 400 },
  liver: { c: 60, w: 160 },
  bone: { c: 400, w: 1800 },
};

/**
 * Group images into series and sort each one along the slice direction
 * (Image Position projected on the slice normal), falling back to Instance Number, then file name.
 */
export function groupSeries(items) {
  const map = new Map();
  for (const it of items) {
    const key = `${it.h.study.uid}|${it.h.series.uid}`;
    if (!map.has(key)) map.set(key, { key, h: it.h, items: [] });
    map.get(key).items.push(it);
  }
  const out = [...map.values()];
  for (const s of out) {
    const o = s.items.find((x) => x.h.orientation)?.h.orientation;
    const normal = o ? [o[1] * o[5] - o[2] * o[4], o[2] * o[3] - o[0] * o[5], o[0] * o[4] - o[1] * o[3]] : null;
    const along = (x) => (normal && x.h.position ? x.h.position[0] * normal[0] + x.h.position[1] * normal[1] + x.h.position[2] * normal[2] : null);
    s.items.sort((a, b) => {
      const pa = along(a), pb = along(b);
      if (pa != null && pb != null && pa !== pb) return pa - pb;
      if (a.h.instance != null && b.h.instance != null && a.h.instance !== b.h.instance) return a.h.instance - b.h.instance;
      return String(a.name).localeCompare(String(b.name), undefined, { numeric: true });
    });
    // one entry per frame, so multi-frame files scroll like a series
    s.frames = s.items.flatMap((it) => Array.from({ length: it.h.frames }, (_, f) => ({ it, f })));
  }
  out.sort((a, b) => (a.h.study.date || "").localeCompare(b.h.study.date || "") || (a.h.series.number ?? 1e9) - (b.h.series.number ?? 1e9));
  return out;
}

/** Distance in mm between two image points (column x, row y), using Pixel Spacing. */
export function distanceMm(h, a, b) {
  if (!h.spacing) return null;
  const dx = (b.x - a.x) * h.spacing.col, dy = (b.y - a.y) * h.spacing.row;
  return Math.hypot(dx, dy);
}
