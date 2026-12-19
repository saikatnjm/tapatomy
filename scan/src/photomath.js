// Pure maths for the photo/film viewer: no DOM, so node tests can run it.
// Points are { x, y } in image pixels of the current (straightened) image.

export const MAX_SIDE = 2500; // shared rule for Tapatomy camera tools

/** Size to downscale a w×h photo to so its long side is at most max (never upscales). */
export function fitSize(w, h, max = MAX_SIDE) {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), scale: s };
}

export const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

/** Solve the n×n linear system A·x = b (Gaussian elimination with partial pivoting). */
function solve(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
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

/** Homography (3×3, row-major, h[8] = 1) that maps the 4 points src[i] onto dst[i]. null if degenerate. */
export function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solve(A, b);
  return h ? [...h, 1] : null;
}

export function applyH(H, p) {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
}

/** Is the quad [tl, tr, br, bl] convex and non-degenerate (all turns the same way)? */
export function convexQuad(q) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1e-6) return false;
    if (sign && Math.sign(z) !== sign) return false;
    sign = Math.sign(z);
  }
  return true;
}

/** Output size for straightening quad [tl, tr, br, bl]: the longer of each pair of opposite edges, capped at max. */
export function quadSize(q, max = MAX_SIDE) {
  const w = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  const h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  return fitSize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), max);
}

/**
 * Perspective-correct: warp the quad [tl, tr, br, bl] of an RGBA image (sw×sh) to a dw×dh rectangle.
 * Inverse mapping with bilinear sampling. Returns a new Uint8ClampedArray of dw*dh*4.
 */
export function warp(src, sw, sh, quad, dw, dh) {
  const H = homography([{ x: 0, y: 0 }, { x: dw, y: 0 }, { x: dw, y: dh }, { x: 0, y: dh }], quad);
  const out = new Uint8ClampedArray(dw * dh * 4);
  if (!H) return out;
  for (let y = 0; y < dh; y++) {
    const yy = y + 0.5;
    for (let x = 0; x < dw; x++) {
      const xx = x + 0.5;
      const w = H[6] * xx + H[7] * yy + H[8];
      let sx = (H[0] * xx + H[1] * yy + H[2]) / w - 0.5, sy = (H[3] * xx + H[4] * yy + H[5]) / w - 0.5;
      sx = Math.min(sw - 1, Math.max(0, sx)); sy = Math.min(sh - 1, Math.max(0, sy));
      const x0 = sx | 0, y0 = sy | 0, x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
      const fx = sx - x0, fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4, i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
      const o = (y * dw + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = src[i00 + c] + (src[i10 + c] - src[i00 + c]) * fx;
        const bot = src[i01 + c] + (src[i11 + c] - src[i01 + c]) * fx;
        out[o + c] = top + (bot - top) * fy;
      }
    }
  }
  return out;
}

/** Where point p of a w×h image lands after rotating the image 90° clockwise (new size h×w). */
export const rotCW = (p, w, h) => ({ x: h - p.y, y: p.x });
/** …after a left-right mirror. */
export const flipX = (p, w) => ({ x: w - p.x, y: p.y });

// ---------- measuring

/** mm per image pixel from a line of lenPx pixels drawn over a known length of mm. null if not usable. */
export function calibrate(lenPx, mm) {
  if (!(lenPx >= 5) || !(mm > 0) || !Number.isFinite(mm)) return null;
  return mm / lenPx;
}
/** Length of segment a→b: mm when calibrated (mmPerPx), otherwise pixels. */
export function length(a, b, mmPerPx) {
  const px = dist(a, b);
  return mmPerPx ? { v: px * mmPerPx, unit: "mm" } : { v: px, unit: "px" };
}
/** Angle between two lines (a1→a2 and b1→b2) in degrees, 0–90 (the acute angle, as for a Cobb angle). */
export function lineAngle(a1, a2, b1, b2) {
  const t1 = Math.atan2(a2.y - a1.y, a2.x - a1.x), t2 = Math.atan2(b2.y - b1.y, b2.x - b1.x);
  let d = Math.abs(t1 - t2) * 180 / Math.PI % 180;
  if (d > 90) d = 180 - d;
  return d;
}
/** Ratio of the first length to the second (same units cancel, so no calibration is needed). */
export function ratio(a1, a2, b1, b2) {
  const d = dist(b1, b2);
  return d > 0 ? dist(a1, a2) / d : null;
}

// ---------- brightness / contrast (window and level on 0–255 values)

export const DEFAULT_WIN = { c: 127.5, w: 255 }; // identity: 0→0, 255→255
/** 256-entry lookup table for a window {c, w}, optionally inverted. */
export function lut(win, invert = false) {
  const t = new Uint8ClampedArray(256);
  const lo = win.c - win.w / 2;
  for (let v = 0; v < 256; v++) {
    const o = ((v - lo) / win.w) * 255;
    t[v] = invert ? 255 - o : o;
  }
  return t;
}

/** Apply LUT, optional grayscale and optional sharpen to RGBA pixels (w×h). Returns a new array. */
export function adjust(px, w, h, { win = DEFAULT_WIN, invert = false, gray = false, sharpen = false } = {}) {
  const t = lut(win, invert);
  const out = new Uint8ClampedArray(px.length);
  for (let i = 0; i < px.length; i += 4) {
    if (gray) {
      const y = t[(px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8];
      out[i] = out[i + 1] = out[i + 2] = y;
    } else { out[i] = t[px[i]]; out[i + 1] = t[px[i + 1]]; out[i + 2] = t[px[i + 2]]; }
    out[i + 3] = 255;
  }
  if (!sharpen || w < 3 || h < 3) return out;
  // light unsharp mask: centre 5, edge neighbours −1
  const s = new Uint8ClampedArray(out);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = 5 * out[i + c] - out[i + c - 4] - out[i + c + 4] - out[i + c - w * 4] - out[i + c + w * 4];
        s[i + c] = out[i + c] + (v - out[i + c]) * 0.6;
      }
    }
  }
  return s;
}
