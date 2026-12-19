// Add High ("h") and Ultra ("u") mesh tiers to an already packed body (public/data).
// The base set stays as it is (Light/Standard quality); a tier is only downloaded when the user picks it.
// Usage: node tools/pack_tiers.mjs HD_EXPORT_DIR public/data
//   HD_EXPORT_DIR: output of `CAPX=16 blender -b Startup.blend --python tools/export_body.py -- DIR`
// Writes mesh-<layer>-h.bin / mesh-<layer>-u.bin and, per mesh part, p.h / p.u = { v, i } in body.json.
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import crypto from "node:crypto";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const [hdDir, dataDir] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

// triangle budget per structure part, per tier (base budgets are in pack_body.mjs)
const BASE = { bone: 650, muscle: 400, organ: 800, brain: 450, skin: 250, artery: 400, vein: 400, nerve: 400 };
const TIER = { h: 4, u: 12 };

const man = JSON.parse(fs.readFileSync(path.join(dataDir, "body.json"), "utf8"));
const hd = JSON.parse(fs.readFileSync(path.join(hdDir, "body.json"), "utf8"));
const raw = zlib.gunzipSync(fs.readFileSync(path.join(hdDir, "mesh.dat")));
const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
const clean = (n) => n.replace(/[*'’]+$/, "").trim();
const hdBy = new Map();
for (const s of hd.structures) {
  const k = `${clean(s.name)}|${s.layer}`;
  if (!hdBy.has(k)) hdBy.set(k, s);
}

/** Decode one HD part to float positions (Blender coords) and indices. */
function decode(p) {
  const [voff, vc] = p.v, [ioff, ic] = p.i;
  const f = new Float32Array(vc * 3);
  let a = 0, b = 0, c = 0;
  for (let k = 0; k < vc; k++) {
    a = (a + dv.getUint16(voff + k * 6, true)) & 0xffff;
    b = (b + dv.getUint16(voff + k * 6 + 2, true)) & 0xffff;
    c = (c + dv.getUint16(voff + k * 6 + 4, true)) & 0xffff;
    f[k * 3] = hd.lo[0] + (a / 65535) * hd.span[0];
    f[k * 3 + 1] = hd.lo[1] + (b / 65535) * hd.span[1];
    f[k * 3 + 2] = hd.lo[2] + (c / 65535) * hd.span[2];
  }
  const idx = new Uint32Array(ic);
  let pi = 0;
  for (let k = 0; k < ic; k++) { pi = (pi + dv.getUint16(ioff + k * 2, true)) & 0xffff; idx[k] = pi; }
  return { f, idx, vc };
}

const files = {}; // `${layer}-${tier}` -> { chunks, off }
const stats = {};
let matched = 0, missing = 0;
for (const s of man.structures) {
  const meshParts = s.parts.filter((p) => p.kind === "mesh");
  if (!meshParts.length) continue;
  const h = hdBy.get(`${s.name}|${s.layer}`);
  const hparts = h ? h.parts.filter((p) => p.kind === "mesh") : [];
  if (hparts.length !== meshParts.length) { missing++; continue; }
  matched++;
  meshParts.forEach((p, n) => {
    const { f, idx: full, vc } = decode(hparts[n]);
    // re-quantise into the base manifest's box so the app decodes every tier the same way
    const q = new Uint16Array(vc * 4);
    for (let k = 0; k < vc; k++) for (let j = 0; j < 3; j++)
      q[k * 4 + j] = Math.max(0, Math.min(65535, Math.round(((f[k * 3 + j] - man.lo[j]) / man.span[j]) * 65535)));
    for (const [tier, mult] of Object.entries(TIER)) {
      let idx = full;
      const budget = (BASE[s.layer] || 800) * mult * 3;
      if (idx.length > budget) {
        const [simp] = MeshoptSimplifier.simplify(idx, f, 3, budget, 0.02, []);
        if (simp.length >= 3) idx = simp;
      }
      // a tier that is no better than the base is not worth a download: point it at the base part
      if (idx.length <= p.i[1] * 1.15) { p[tier] = null; continue; }
      if (idx === full) idx = full.slice(); // reorderMesh rewrites the array in place: never share it between tiers
      const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, true);
      const np = new Uint16Array(unique * 4);
      for (let k = 0; k < vc; k++) {
        const r = remap[k];
        if (r === 0xffffffff) continue;
        np[r * 4] = q[k * 4]; np[r * 4 + 1] = q[k * 4 + 1]; np[r * 4 + 2] = q[k * 4 + 2];
      }
      const ev = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(np.buffer), unique, 8);
      const ei = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(idx.buffer, idx.byteOffset, idx.byteLength), idx.length, 4);
      const F = (files[`${s.layer}-${tier}`] ||= { chunks: [], off: 0 });
      p[tier] = { v: [F.off, unique, ev.length], i: [F.off + ev.length, idx.length, ei.length] };
      F.chunks.push(ev, ei); F.off += ev.length + ei.length;
      const st = (stats[`${s.layer}-${tier}`] ||= { tris: 0 });
      st.tris += idx.length / 3;
    }
  });
}
for (const f of fs.readdirSync(dataDir)) if (/^mesh-[a-z]+-[hu]\.bin$/.test(f)) fs.rmSync(path.join(dataDir, f));
man.tiers = { h: {}, u: {} };
for (const [key, F] of Object.entries(files)) {
  const gz = zlib.gzipSync(Buffer.concat(F.chunks.map((u) => Buffer.from(u))), { level: 9 });
  fs.writeFileSync(path.join(dataDir, `mesh-${key}.bin`), gz);
  const [layer, tier] = key.split("-");
  man.tiers[tier][layer] = gz.length;
  stats[key].kb = Math.round(gz.length / 1024);
}
// the data version covers every mesh file
const hash = crypto.createHash("sha256");
for (const f of fs.readdirSync(dataDir).sort()) if (/\.bin$/.test(f)) hash.update(fs.readFileSync(path.join(dataDir, f)));
man.v = hash.digest("hex").slice(0, 10);
fs.writeFileSync(path.join(dataDir, "body.json"), JSON.stringify(man));
console.log("matched", matched, "no HD match", missing);
console.table(stats);
const sum = (t) => Object.values(man.tiers[t]).reduce((a, b) => a + b, 0) / 1048576;
console.log(`High ${sum("h").toFixed(1)} MB, Ultra ${sum("u").toFixed(1)} MB`);
