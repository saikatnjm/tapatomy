// Print Blender-frame bounding boxes (metres) of structures whose name matches a pattern.
// Usage: node tools/bbox.mjs "regex" [public/data]
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path";
import { MeshoptDecoder } from "meshoptimizer";
await MeshoptDecoder.ready;
const re = new RegExp(process.argv[2] || ".", "i"), D = process.argv[3] || "public/data";
const man = JSON.parse(fs.readFileSync(path.join(D, "body.json"), "utf8"));
const cache = {};
const bin = (f) => (cache[f] ||= zlib.gunzipSync(fs.readFileSync(path.join(D, f))));
for (const s of man.structures) {
  if (!re.test(s.name)) continue;
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; let nv = 0;
  for (const p of s.parts) {
    if (p.kind !== "mesh") continue;
    const b = bin(`mesh-${p.f || s.layer}.bin`);
    const { lo, span } = p.f === "female" ? man.fq : man;
    const raw = new Uint8Array(p.v[1] * 8);
    MeshoptDecoder.decodeVertexBuffer(raw, p.v[1], 8, b.subarray(p.v[0], p.v[0] + p.v[2]));
    const q = new Uint16Array(raw.buffer);
    for (let k = 0; k < p.v[1]; k++) for (let j = 0; j < 3; j++) { const x = lo[j] + q[k * 4 + j] * span[j] / 65535; mn[j] = Math.min(mn[j], x); mx[j] = Math.max(mx[j], x); }
    nv += p.v[1];
  }
  if (nv) console.log(`${s.name} [${s.layer}${s.mirror ? ",mirror" : ""}] lo ${mn.map((x) => x.toFixed(3))} hi ${mx.map((x) => x.toFixed(3))}`);
}
