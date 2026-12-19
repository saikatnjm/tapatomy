// Builds a light tube mesh around a polyline with per-point radius (nerves & vessels).
// Uses parallel-transport frames so the tube does not twist.
import { BufferGeometry, BufferAttribute, Vector3 } from "three";

/** Catmull-Rom subdivision of a centre-line: `sub` extra points between each pair (smoother curves). */
function smooth(points, radius, sub) {
  const n = points.length / 3;
  if (sub < 1 || n < 3) return [points, radius];
  const m = (n - 1) * (sub + 1) + 1;
  const P = new Float32Array(m * 3), R = new Float32Array(m);
  const at = (i, k) => points[Math.min(n - 1, Math.max(0, i)) * 3 + k];
  let o = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s <= sub; s++) {
      const t = s / (sub + 1), t2 = t * t, t3 = t2 * t;
      for (let k = 0; k < 3; k++) {
        const p0 = at(i - 1, k), p1 = at(i, k), p2 = at(i + 1, k), p3 = at(i + 2, k);
        P[o * 3 + k] = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      }
      R[o++] = radius[i] + (radius[i + 1] - radius[i]) * t;
    }
  }
  P.set(points.subarray((n - 1) * 3), o * 3);
  R[o] = radius[n - 1];
  return [P, R];
}

/**
 * Tube around a polyline. seg: radial segments (6 is enough on phones); sub: smoothing points
 * added between centre-line points (0 = as stored).
 */
export function tubeGeometry(points0, radius0, minRadius = 0, seg = 6, sub = 0) {
  const SEG = seg;
  const [points, radius] = smooth(points0, radius0, sub);
  const n = points.length / 3;
  const P = [];
  for (let i = 0; i < n; i++) P.push(new Vector3(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]));
  // tangents
  const T = P.map((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
    const t = new Vector3().subVectors(b, a);
    return t.lengthSq() > 0 ? t.normalize() : new Vector3(0, 1, 0);
  });
  // initial normal: any vector perpendicular to the first tangent
  const N = [], B = [];
  let ref = Math.abs(T[0].y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  N[0] = new Vector3().crossVectors(T[0], ref).normalize();
  B[0] = new Vector3().crossVectors(T[0], N[0]);
  for (let i = 1; i < n; i++) {
    const axis = new Vector3().crossVectors(T[i - 1], T[i]);
    const nn = N[i - 1].clone();
    if (axis.lengthSq() > 1e-12) {
      const ang = Math.acos(Math.min(1, Math.max(-1, T[i - 1].dot(T[i]))));
      nn.applyAxisAngle(axis.normalize(), ang);
    }
    N[i] = nn;
    B[i] = new Vector3().crossVectors(T[i], nn);
  }

  const pos = new Float32Array((n * SEG + 2) * 3);
  const nor = new Float32Array((n * SEG + 2) * 3);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const r = Math.max(radius[i], minRadius);
    for (let j = 0; j < SEG; j++) {
      const a = (j / SEG) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = N[i].x * c + B[i].x * s, ny = N[i].y * c + B[i].y * s, nz = N[i].z * c + B[i].z * s;
      pos[v * 3] = P[i].x + nx * r; pos[v * 3 + 1] = P[i].y + ny * r; pos[v * 3 + 2] = P[i].z + nz * r;
      nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
      v++;
    }
  }
  // end caps (single centre vertex each)
  const capA = v, capB = v + 1;
  for (const [k, i, sgn] of [[capA, 0, -1], [capB, n - 1, 1]]) {
    pos.set([P[i].x, P[i].y, P[i].z], k * 3);
    nor.set([T[i].x * sgn, T[i].y * sgn, T[i].z * sgn], k * 3);
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < SEG; j++) {
      const a = i * SEG + j, b = i * SEG + ((j + 1) % SEG), c = a + SEG, d = b + SEG;
      idx.push(a, b, c, b, d, c); // outward-facing (normal = N side)
    }
  }
  for (let j = 0; j < SEG; j++) {
    idx.push(capA, (j + 1) % SEG, j);
    const base = (n - 1) * SEG;
    idx.push(capB, base + j, base + ((j + 1) % SEG));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("normal", new BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
