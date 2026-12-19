// ECG photo reader maths, without the DOM: perspective correction, grid-pitch detection, interval maths.
// Images here are { data: RGBA Uint8ClampedArray, width, height } (an ImageData or anything shaped like one).

/** Solve A·x = b (n×n, Gaussian elimination with partial pivoting). Returns null if singular. */
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

/**
 * Homography (3×3, row-major, h[8] = 1) that maps the 4 points `from` onto the 4 points `to`.
 * Points are [x, y] pairs. Returns null when three points are on one line.
 */
export function homography(from, to) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solve(A, b);
  return h && [...h, 1];
}

/** Apply a homography to a point. */
export function project(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/**
 * Size of the flat rectangle for a quad (corners in order top-left, top-right, bottom-right, bottom-left):
 * the mean of opposite edge lengths, scaled so the long side is at most maxSide.
 */
export function flatSize(quad, maxSide = 2400) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let w = (d(quad[0], quad[1]) + d(quad[3], quad[2])) / 2, h = (d(quad[0], quad[3]) + d(quad[1], quad[2])) / 2;
  const k = Math.min(1, maxSide / Math.max(w, h));
  return { w: Math.max(2, Math.round(w * k)), h: Math.max(2, Math.round(h * k)) };
}

/** Perspective-correct the quad of `src` into a flat W×H image (bilinear sampling). Returns { data, width, height }. */
export function warp(src, quad, W, H) {
  const M = homography([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], quad); // output pixel → source point
  const out = new Uint8ClampedArray(W * H * 4), s = src.data, sw = src.width, sh = src.height;
  for (let y = 0; y < H; y++) {
    // the projective map along one output row: numerators and denominator change linearly with x
    let nx = M[1] * y + M[2], ny = M[4] * y + M[5], nw = M[7] * y + M[8];
    for (let x = 0, o = y * W * 4; x < W; x++, o += 4, nx += M[0], ny += M[3], nw += M[6]) {
      const fx = Math.min(sw - 1.001, Math.max(0, nx / nw)), fy = Math.min(sh - 1.001, Math.max(0, ny / nw));
      const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
      const i = (y0 * sw + x0) * 4, j = i + sw * 4;
      for (let c = 0; c < 3; c++) {
        const top = s[i + c] + (s[i + 4 + c] - s[i + c]) * ax, bot = s[j + c] + (s[j + 4 + c] - s[j + c]) * ax;
        out[o + c] = top + (bot - top) * ay;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, width: W, height: H };
}

/** Rotate an image 90° clockwise. */
export function rotate90(src) {
  const { width: w, height: h, data } = src, out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, j = (x * h + (h - 1 - y)) * 4;
    out[j] = data[i]; out[j + 1] = data[i + 1]; out[j + 2] = data[i + 2]; out[j + 3] = data[i + 3];
  }
  return { data: out, width: h, height: w };
}

// ---------- grid pitch

/** Remove slow trends (uneven light) with a moving average of width win, then centre on 0. */
function detrend(p, win) {
  const n = p.length, out = new Float64Array(n), c = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) c[i + 1] = c[i] + p[i];
  const r = Math.max(1, win >> 1);
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - r), b = Math.min(n, i + r + 1); out[i] = p[i] - (c[b] - c[a]) / (b - a); }
  return out;
}

/** Normalised autocorrelation up to maxLag (A[0] = 1). */
function autocorr(x, maxLag) {
  const n = x.length, A = new Float64Array(maxLag + 1);
  let e = 0;
  for (let i = 0; i < n; i++) e += x[i] * x[i];
  if (!e) return A;
  for (let l = 0; l <= maxLag; l++) {
    let s = 0;
    for (let i = 0; i + l < n; i++) s += x[i] * x[i + l];
    A[l] = (s / (n - l)) / (e / n);
  }
  return A;
}
const at = (A, l) => { const i = Math.floor(l), f = l - i; return i + 1 < A.length ? A[i] * (1 - f) + A[i + 1] * f : A[A.length - 1] ?? 0; };

/** Highest point of A within ±r of lag l, refined with a parabola. */
function peakNear(A, l, r) {
  let best = -1, bi = -1;
  for (let i = Math.max(1, Math.floor(l - r)); i <= Math.min(A.length - 2, Math.ceil(l + r)); i++) if (A[i] > best) { best = A[i]; bi = i; }
  if (bi < 1) return { lag: l, v: at(A, l) };
  const a = A[bi - 1], b = A[bi], c = A[bi + 1], d = a - 2 * b + c;
  return { lag: bi + (d < 0 ? (a - c) / (2 * d) : 0), v: b };
}

/**
 * Period of a 1D grid profile (one value per column or row; bigger = more grid line).
 * Returns { pitch, score, kind } where pitch is in pixels, score 0..1 is how periodic it is, and
 * kind is "small" when the pitch is the 1 mm square (the 5th line is stronger), "big" for the 5 mm square,
 * "?" when that cannot be told from the profile alone.
 */
export function profilePitch(profile, { min = 2.5, max } = {}) {
  const n = profile.length;
  max = Math.min(max ?? n / 6, n / 3);
  if (n < 30 || max <= min) return { pitch: null, score: 0, kind: "?" };
  const x = detrend(profile, Math.max(15, Math.round(max * 2.2)));
  const L = Math.floor(n / 2);
  const A = autocorr(x, L);
  // comb score: a true period p makes A high at p, 2p, 3p, …
  let best = { p: 0, s: -Infinity };
  const score = (p) => { const K = Math.max(1, Math.min(8, Math.floor(L / p))); let s = 0; for (let k = 1; k <= K; k++) s += at(A, k * p); return s / K; };
  const cand = [];
  for (let p = min; p <= max; p += Math.max(0.05, p / 200)) { const s = score(p); cand.push([p, s]); if (s > best.s) best = { p, s }; }
  // a multiple of the true period scores as well as the period itself: take the smallest local peak that nearly matches the best
  let pick = best.p;
  for (let i = 1; i < cand.length - 1; i++) {
    const [p, s] = cand[i];
    if (p >= best.p) break;
    if (s >= cand[i - 1][1] && s >= cand[i + 1][1] && s >= best.s * 0.8 && Math.abs(best.p / p - Math.round(best.p / p)) < 0.08) { pick = p; break; }
  }
  // refine on the farthest harmonic that is still inside the autocorrelation
  const K = Math.max(1, Math.min(20, Math.floor((L - 2) / pick)));
  const far = peakNear(A, K * pick, Math.max(1.5, pick * 0.15));
  const pitch = far.lag / K;
  // 1 mm or 5 mm? With small squares visible, every 5th line is a thick one, so A(5p) stands out from A(1..4p)
  let kind = "?";
  if (5 * pitch < L - 2) {
    const five = peakNear(A, 5 * pitch, 1).v, rest = [1, 2, 3, 4].map((k) => peakNear(A, k * pitch, 1).v).reduce((a, b) => a + b) / 4;
    kind = five - rest > 0.12 * Math.max(0.05, five) && five > rest * 1.15 ? "small" : "big";
  }
  return { pitch, score: Math.max(0, Math.min(1, score(pitch))), kind };
}

/**
 * Grid pitch of a flat ECG image: pixels per mm across (x) and down (y).
 * Uses "redness" (pink/red/orange grid lines lower green more than red; the black trace does not), and falls back
 * to darkness for grey photocopies. Returns { mmX, mmY, score } (mm values null when no grid was found).
 */
export function detectGrid(img) {
  const { width: w, height: h, data } = img;
  const step = Math.max(1, Math.round(Math.max(w, h) / 1600)); // sample rows/columns on big images
  const red = [new Float64Array(w), new Float64Array(h)], dark = [new Float64Array(w), new Float64Array(h)];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    const rd = Math.max(0, r - (g + b) / 2), dk = 255 - (r + g + b) / 3;
    red[0][x] += rd; dark[0][x] += dk;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x += step) {
    const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    red[1][y] += Math.max(0, r - (g + b) / 2); dark[1][y] += 255 - (r + g + b) / 3;
  }
  const axis = (k) => {
    const n = k ? h : w, max = Math.max(12, n / 8);
    const a = profilePitch(red[k], { max }), b = profilePitch(dark[k], { max });
    return a.pitch && (a.score >= b.score * 0.7 || !b.pitch) ? { ...a, prof: red[k] } : { ...b, prof: dark[k] };
  };
  const X = axis(0), Y = axis(1);
  // Decide 1 mm vs 5 mm. Prefer what the profile says; otherwise use the other axis, then the paper size
  // (a 12-lead page is roughly 150–300 mm across the grid).
  const toMm = (r, other, n) => {
    if (!r.pitch) return null;
    let kind = r.kind;
    if (kind === "?" && other.pitch && other.kind !== "?") kind = Math.abs(other.pitch / r.pitch - 1) < 0.35 ? other.kind : Math.abs(other.pitch / r.pitch / 5 - 1) < 0.35 ? (other.kind === "small" ? "big" : "small") : "?";
    if (kind === "?") kind = n / r.pitch > 100 ? "small" : "big";
    return kind === "small" ? r.pitch : r.pitch / 5;
  };
  let mmX = toMm(X, Y, w), mmY = toMm(Y, X, h * 1.4);
  // both axes should agree to within a perspective error; if one is 5× off, trust the more periodic one
  if (mmX && mmY) {
    const q = mmX / mmY;
    if (Math.abs(q / 5 - 1) < 0.25) X.score >= Y.score ? (mmY *= 5) : (mmX /= 5);
    else if (Math.abs(q * 5 - 1) < 0.25) X.score >= Y.score ? (mmY /= 5) : (mmX *= 5);
  }
  return { mmX, mmY, score: Math.min(X.score, Y.score), x0: mmX && phase(X.prof, 5 * mmX), y0: mmY && phase(Y.prof, 5 * mmY) };
}

/** Where the lines of period P sit in a profile: the offset 0 ≤ o < P with the most line along o, o + P, o + 2P… */
export function phase(prof, P) {
  let best = 0, bo = 0;
  for (let o = 0; o < P; o += 0.25) {
    let s = 0, n = 0;
    for (let x = o; x < prof.length - 1; x += P) { const i = Math.floor(x), f = x - i; s += prof[i] * (1 - f) + prof[i + 1] * f; n++; }
    if (n && s / n > best) { best = s / n; bo = o; }
  }
  return bo;
}

// ---------- intervals

/** Calibrated distance: px across → ms; px down → mV. cal = { mmX, mmY, speed (mm/s), gain (mm/mV) }. */
export const pxToMs = (px, cal) => (Math.abs(px) / cal.mmX / cal.speed) * 1000;
export const pxToMv = (px, cal) => Math.abs(px) / cal.mmY / cal.gain;
export const rateFromRR = (rr) => (rr > 0 ? 60000 / rr : null);
/** QTc in ms from QT and RR in ms. */
export const bazett = (qt, rr) => (qt > 0 && rr > 0 ? qt / Math.sqrt(rr / 1000) : null);
export const fridericia = (qt, rr) => (qt > 0 && rr > 0 ? qt / Math.cbrt(rr / 1000) : null);

/**
 * Usual adult resting ranges used to flag a number (not to interpret the ECG).
 * lo/hi inclusive; null = no bound. AHA/ACCF/HRS 2009 standardisation: QRS normal ≤ 110 ms (Surawicz, part III);
 * QTc prolonged ≥ 450 ms men, ≥ 460 ms women (Rautaharju, part IV); short QTc < 350 ms (Viskin 2009). Fact-checked 2026-12-19.
 */
export const RANGES = {
  rate: { lo: 60, hi: 100, unit: "/min" },
  pr: { lo: 120, hi: 200, unit: "ms" },
  qrs: { lo: null, hi: 110, unit: "ms" },
  qtc: { lo: 350, hi: 449, unit: "ms" }, // 450–459: above the limit for men only (sex unknown here); ≥ 460: above for both
};
/** "low" | "ok" | "high" | "men" (QTc 450–459) | null for a value against RANGES[key]. */
export function flag(key, v) {
  const r = RANGES[key];
  if (!r || v == null || !isFinite(v)) return null;
  if (r.lo != null && v < r.lo) return "low";
  if (key === "qtc" && v >= 450 && v < 460) return "men";
  if (r.hi != null && v > r.hi) return "high";
  return "ok";
}

/** Everything the results card shows, from caliper readings in ms (rr, pr, qrs, qt) and mv. */
export function results(m) {
  const rr = m.rr || null, qt = m.qt || null;
  const out = {
    rate: rr ? Math.round(rateFromRR(rr)) : null, rr: rr ? Math.round(rr) : null,
    pr: m.pr ? Math.round(m.pr) : null, qrs: m.qrs ? Math.round(m.qrs) : null, qt: qt ? Math.round(qt) : null,
    qtcB: qt && rr ? Math.round(bazett(qt, rr)) : null, qtcF: qt && rr ? Math.round(fridericia(qt, rr)) : null,
    mv: m.mv != null ? Math.round(m.mv * 100) / 100 : null,
  };
  return out;
}
