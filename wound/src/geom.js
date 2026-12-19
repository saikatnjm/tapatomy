// Plain geometry for the wound measure. Points are { x, y } in image pixels; no DOM here, so tests run in Node.

// Shoelace formula: area of a simple polygon (closed implicitly), always positive.
export function polygonArea(pts) {
  let s = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

export function perimeter(pts) {
  let s = 0;
  for (let i = 0, n = pts.length; i < n; i++) s += dist(pts[i], pts[(i + 1) % n]);
  return pts.length > 1 ? s : 0;
}

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Andrew's monotone chain; the longest axis always runs between two hull vertices.
export function convexHull(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

// Length = longest distance across (between any two outline points).
// Width = widest extent at right angles to that length line.
// Returns the endpoints too, so the app can draw both lines.
export function lengthWidth(pts) {
  const h = convexHull(pts);
  if (h.length < 2) return { length: 0, width: 0, a: null, b: null, w1: null, w2: null };
  let best = -1, a = h[0], b = h[0];
  for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) {
    const d = (h[i].x - h[j].x) ** 2 + (h[i].y - h[j].y) ** 2;
    if (d > best) { best = d; a = h[i]; b = h[j]; }
  }
  const length = Math.sqrt(best);
  const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length; // along the length
  const nx = -uy, ny = ux; // perpendicular
  let mn = Infinity, mx = -Infinity, pmn = h[0], pmx = h[0];
  for (const q of h) {
    const t = (q.x - a.x) * nx + (q.y - a.y) * ny;
    if (t < mn) { mn = t; pmn = q; }
    if (t > mx) { mx = t; pmx = q; }
  }
  const width = mx - mn;
  // the width line: drawn perpendicular to the length, through the middle of the two extreme points' projections on the length
  const s = (((pmn.x - a.x) * ux + (pmn.y - a.y) * uy) + ((pmx.x - a.x) * ux + (pmx.y - a.y) * uy)) / 2;
  const base = { x: a.x + ux * s, y: a.y + uy * s };
  const w1 = { x: base.x + nx * mn, y: base.y + ny * mn }, w2 = { x: base.x + nx * mx, y: base.y + ny * mx };
  return { length, width, a, b, w1, w2 };
}

// L × W × π/4: the area of an ellipse with those axes. The plain L × W rectangle is 4/π ≈ 1.27 × this.
export const ellipseArea = (L, W) => (L * W * Math.PI) / 4;

// ---------- calibration: millimetres per image pixel
export const mmPerPxFromCircle = (diameterMm, radiusPx) => (radiusPx > 0 ? diameterMm / (2 * radiusPx) : 0);
export const mmPerPxFromLine = (lengthMm, a, b) => { const d = dist(a, b); return d > 0 ? lengthMm / d : 0; };

// Everything the result card shows, in cm and cm², from an outline and a scale.
export function measure(pts, mmPerPx) {
  const k = mmPerPx / 10; // cm per px
  const lw = lengthWidth(pts);
  const area = polygonArea(pts) * k * k;
  const L = lw.length * k, W = lw.width * k;
  return { area, length: L, width: W, perimeter: perimeter(pts) * k, ellipse: ellipseArea(L, W), rect: L * W, lw };
}

// ---------- freehand clean-up
// even spacing along the stroke, so smoothing behaves the same at any finger speed
export function resample(pts, step) {
  if (pts.length < 2 || !(step > 0)) return pts.slice();
  const out = [{ ...pts[0] }];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1];
    const b = pts[i];
    let seg = dist(a, b);
    while (carry + seg >= step) {
      const t = (step - carry) / seg;
      const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      out.push(q);
      seg -= step - carry; carry = 0; a = q;
    }
    carry += seg;
  }
  return out;
}

// circular moving average (closed outline)
export function smoothClosed(pts, win = 2) {
  const n = pts.length;
  if (n < 5 || win < 1) return pts.slice();
  const out = [];
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0;
    for (let k = -win; k <= win; k++) { const q = pts[(i + k + n) % n]; x += q.x; y += q.y; }
    out.push({ x: x / (2 * win + 1), y: y / (2 * win + 1) });
  }
  return out;
}

// Ramer–Douglas–Peucker, iterative, for an open polyline
export function simplify(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const a = pts[i], b = pts[j];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1e-9;
    let md = -1, mi = -1;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((pts[k].x - a.x) * dy - (pts[k].y - a.y) * dx) / len;
      if (d > md) { md = d; mi = k; }
    }
    if (md > eps) { keep[mi] = 1; stack.push([i, mi], [mi, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}

// closed outline: split at the point farthest from the first, simplify both halves
export function simplifyClosed(pts, eps) {
  if (pts.length < 4) return pts.slice();
  let far = 0, fd = -1;
  for (let i = 1; i < pts.length; i++) { const d = dist(pts[0], pts[i]); if (d > fd) { fd = d; far = i; } }
  const a = simplify(pts.slice(0, far + 1), eps), b = simplify(pts.slice(far).concat([pts[0]]), eps);
  return a.slice(0, -1).concat(b.slice(0, -1));
}

// a finger stroke → a clean closed outline
export function cleanStroke(raw, pxPerScreenPx = 1) {
  const step = 2 * pxPerScreenPx;
  let p = resample(raw, step);
  if (p.length < 3) return p;
  p = smoothClosed(p, 2);
  p = simplifyClosed(p, 0.6 * pxPerScreenPx);
  return p.length >= 3 ? p : [];
}

// ---------- tracking
export const pctChange = (from, to) => (from > 0 ? ((to - from) / from) * 100 : null);

const csvCell = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCSV(rows, cols) {
  return [cols.map((c) => csvCell(c.head)).join(","), ...rows.map((r) => cols.map((c) => csvCell(c.get(r))).join(","))].join("\r\n") + "\r\n";
}
