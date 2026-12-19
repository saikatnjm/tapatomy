// "Magic edge": grow a region from a tapped point by colour similarity, then trace its outer edge.
import { resample, smoothClosed, simplifyClosed } from "./geom.js";

// Deliberately simple (no AI): a flood fill on RGB distance plus pixel-edge tracing. Works on plain arrays.

// rgba: Uint8ClampedArray (w*h*4). Returns a Uint8Array mask (1 = inside) or null if the region is tiny or runs away.
export function grow(rgba, w, h, sx, sy, tol = 40, maxFrac = 0.6) {
  sx = Math.round(sx); sy = Math.round(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null;
  // seed colour: mean of a 5×5 patch, so one noisy pixel does not decide
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = sy - 2; y <= sy + 2; y++) for (let x = sx - 2; x <= sx + 2; x++) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = (y * w + x) * 4; r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
  }
  r /= n; g /= n; b /= n;
  const t2 = tol * tol;
  // weighted RGB distance (rough perceptual weights); cheap and good enough for a red wound bed on skin
  const near = (i) => { const dr = rgba[i] - r, dg = rgba[i + 1] - g, db = rgba[i + 2] - b; return 2 * dr * dr + 4 * dg * dg + 3 * db * db <= 9 * t2; };
  const mask = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0, count = 0;
  const limit = Math.floor(w * h * maxFrac);
  const s0 = sy * w + sx;
  if (!near(s0 * 4)) return null;
  mask[s0] = 1; stack[top++] = s0;
  while (top) {
    const p = stack[--top];
    if (++count > limit) return null;
    const x = p % w, y = (p - x) / w;
    if (x > 0 && !mask[p - 1] && near((p - 1) * 4)) { mask[p - 1] = 1; stack[top++] = p - 1; }
    if (x < w - 1 && !mask[p + 1] && near((p + 1) * 4)) { mask[p + 1] = 1; stack[top++] = p + 1; }
    if (y > 0 && !mask[p - w] && near((p - w) * 4)) { mask[p - w] = 1; stack[top++] = p - w; }
    if (y < h - 1 && !mask[p + w] && near((p + w) * 4)) { mask[p + w] = 1; stack[top++] = p + w; }
  }
  return count >= 30 ? mask : null;
}

// Follow the outer edge of a 4-connected region along pixel borders (inside kept on the right).
// The polygon's shoelace area equals the region's pixel count (holes are ignored, i.e. filled).
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; // right, down, left, up (screen y points down)
export function traceOuter(mask, w, h) {
  let start = -1;
  for (let i = 0; i < w * h; i++) if (mask[i]) { start = i; break; }
  if (start < 0) return [];
  const sx = start % w, sy = (start - sx) / w;
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  // pixels ahead-left / ahead-right of a corner (x, y) when heading d
  const ahead = (x, y, d) => {
    switch (d) {
      case 0: return [at(x, y - 1), at(x, y)];
      case 1: return [at(x, y), at(x - 1, y)];
      case 2: return [at(x - 1, y), at(x - 1, y - 1)];
      default: return [at(x - 1, y - 1), at(x, y - 1)];
    }
  };
  const out = [];
  let x = sx, y = sy, d = 0, guard = 4 * (w + 1) * (h + 1);
  do {
    x += DX[d]; y += DY[d];
    const [L, R] = ahead(x, y, d);
    const nd = L && R ? (d + 3) % 4 : R ? d : (d + 1) % 4;
    if (nd !== d) out.push({ x, y });
    d = nd;
  } while ((x !== sx || y !== sy || d !== 0) && --guard > 0);
  return out;
}

// mask → a smooth outline: the pixel staircase is resampled and lightly smoothed so the perimeter is not inflated
export function outlineFromMask(mask, w, h) {
  const poly = traceOuter(mask, w, h);
  if (poly.length < 4) return [];
  return simplifyClosed(smoothClosed(resample(poly.concat([poly[0]]), 1.5).slice(0, -1), 2), 0.5);
}
