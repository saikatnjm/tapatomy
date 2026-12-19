// Sanity check for quality tiers: every High/Ultra part must stay inside its structure's base box and have
// finer (not longer) edges than the base part. Catches scrambled indices or misplaced parts.
// Usage: node tools/check_tiers.mjs [public/data]
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path";
import { MeshoptDecoder } from "meshoptimizer";
await MeshoptDecoder.ready;
const D = process.argv[2] || "public/data";
const man = JSON.parse(fs.readFileSync(path.join(D, "body.json"), "utf8"));
const cache = {};
const bin = (f) => (cache[f] ||= zlib.gunzipSync(fs.readFileSync(path.join(D, f))));
function stat(file, p) {
  const b = bin(file);
  const vraw = new Uint8Array(p.v[1] * 8);
  MeshoptDecoder.decodeVertexBuffer(vraw, p.v[1], 8, b.subarray(p.v[0], p.v[0] + p.v[2]));
  const q = new Uint16Array(vraw.buffer);
  const iraw = new Uint8Array(p.i[1] * 4);
  MeshoptDecoder.decodeIndexBuffer(iraw, p.i[1], 4, b.subarray(p.i[0], p.i[0] + p.i[2]));
  const idx = new Uint32Array(iraw.buffer);
  const mn = [65535, 65535, 65535], mx = [0, 0, 0];
  for (let k = 0; k < p.v[1]; k++) for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], q[k * 4 + j]); mx[j] = Math.max(mx[j], q[k * 4 + j]); }
  let el = 0, bad = 0;
  for (let t = 0; t < idx.length; t += 3) {
    if (idx[t] >= p.v[1] || idx[t + 1] >= p.v[1] || idx[t + 2] >= p.v[1]) bad++;
    const a = idx[t] * 4, c = idx[t + 1] * 4;
    el += Math.hypot(q[a] - q[c], q[a + 1] - q[c + 1], q[a + 2] - q[c + 2]);
  }
  return { mn, mx, edge: el / (idx.length / 3), bad };
}
let n = 0, fail = 0;
for (const s of man.structures) for (const p of s.parts) {
  if (p.kind !== "mesh") continue;
  const base = stat(`mesh-${p.f || s.layer}.bin`, p);
  const span = Math.max(...base.mx.map((x, j) => x - base.mn[j]), 1);
  for (const tier of ["h", "u"]) {
    if (!p[tier]) continue;
    n++;
    const t = stat(`mesh-${s.layer}-${tier}.bin`, p[tier]);
    const off = Math.max(...t.mn.map((x, j) => Math.abs(x - base.mn[j])), ...t.mx.map((x, j) => Math.abs(x - base.mx[j])));
    if (t.bad || t.edge > base.edge * 1.2 || off > span * 0.15) { fail++; console.log("BAD", tier, s.name, { edge: [base.edge | 0, t.edge | 0], off, bad: t.bad }); }
  }
}
console.log(`${n} tier parts checked, ${fail} bad`);
process.exit(fail ? 1 : 0);
