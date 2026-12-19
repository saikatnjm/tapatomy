// Adds the female structures to public/data (run after pack_body.mjs and pack_tiers.mjs; safe to run again).
//   node tools/pack_female.mjs FEMALE_EXPORT.json [public/data]
// FEMALE_EXPORT.json comes from tools/export_female.py (HuBMAP HRA female reference organs, CC BY 4.0).
// - tags male-only structures sex:"m" (hidden in female mode) and female ones sex:"f" (hidden in male mode)
// - writes mesh-female.bin: one meshopt part per female structure, quantised in its own box (man.fq), which the
//   app downloads only in female mode
// - adds definitions (defs.json.gz) from content/female.json and refreshes the data version (man.v)
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path"; import crypto from "node:crypto";
import { MeshoptEncoder } from "meshoptimizer";
await MeshoptEncoder.ready;

const [IN, D = "public/data"] = process.argv.slice(2);
if (!IN) throw new Error("usage: node tools/pack_female.mjs FEMALE_EXPORT.json [public/data]");
const exp = JSON.parse(fs.readFileSync(IN, "utf8"));
const text = JSON.parse(fs.readFileSync("content/female.json", "utf8"));
const man = JSON.parse(fs.readFileSync(path.join(D, "body.json"), "utf8"));
const defsFile = path.join(D, "defs.json.gz");
const defs = JSON.parse(zlib.gunzipSync(fs.readFileSync(defsFile)).toString("utf8"));

// Structures of the male model that a female body does not have (or has in another shape and place).
const MALE_ONLY = ["Corpus cavernosum of penis", "Corpus spongiosum of penis", "Glans penis", "Testis", "Epididymis", "Prostate",
  "Seminal gland", "Ductus deferens", "Ejaculatory duct", "Urethra", "Urinary bladder", "Urogenital region", "Anal region",
  "Deep artery of penis", "Dorsal artery of penis", "Deep dorsal vein of penis", "Superficial dorsal veins of penis",
  "Left testicular artery", "Right testicular artery", "Left testicular vein", "Right testicular vein"];

// idempotent: drop what an earlier run added
const old = new Set(man.structures.filter((s) => s.sex === "f").map((s) => String(s.id)));
man.structures = man.structures.filter((s) => s.sex !== "f");
for (const id of old) delete defs[id];
for (const s of man.structures) delete s.sex;
const byName = new Map(man.structures.map((s) => [s.name, s]));
for (const n of MALE_ONLY) {
  const s = byName.get(n);
  if (!s) throw new Error(`male-only structure not found: ${n}`);
  s.sex = "m";
}

// one shared box for the female file
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (const e of Object.values(exp)) for (const v of e.v) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], v[j]); hi[j] = Math.max(hi[j], v[j]); }
const span = hi.map((h, j) => h - lo[j] || 1e-6);
man.fq = { lo, span };

let id = Math.max(...man.structures.map((s) => s.id)) + 1;
const chunks = []; let off = 0;
for (const [name, e] of Object.entries(exp)) {
  const t = text[name];
  if (!t) throw new Error(`no text for ${name} in content/female.json`);
  const vc = e.v.length;
  const q = new Uint16Array(vc * 4);
  for (let k = 0; k < vc; k++) for (let j = 0; j < 3; j++) q[k * 4 + j] = Math.round(((e.v[k][j] - lo[j]) / span[j]) * 65535);
  const idx = new Uint32Array(e.f.flat());
  const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, true);
  const np = new Uint16Array(unique * 4);
  for (let k = 0; k < vc; k++) {
    const r = remap[k];
    if (r === 0xffffffff) continue;
    np[r * 4] = q[k * 4]; np[r * 4 + 1] = q[k * 4 + 1]; np[r * 4 + 2] = q[k * 4 + 2];
  }
  const ev = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(np.buffer), unique, 8);
  const ei = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, 4);
  const part = { kind: "mesh", f: "female", v: [off, unique, ev.length], i: [off + ev.length, idx.length, ei.length], h: null, u: null };
  chunks.push(ev, ei); off += ev.length + ei.length;
  man.structures.push({ id, name, layer: e.layer, region: t.region, mirror: e.mirror, group: t.group, sex: "f", parts: [part] });
  defs[id] = { t: t.t };
  console.log(`${id} ${name} [${e.layer}${e.mirror ? ",mirror" : ""}] ${idx.length / 3} tris`);
  id++;
}
const gz = zlib.gzipSync(Buffer.concat(chunks.map((u) => Buffer.from(u))), { level: 9 });
fs.writeFileSync(path.join(D, "mesh-female.bin"), gz);
fs.writeFileSync(defsFile, zlib.gzipSync(JSON.stringify(defs), { level: 9 }));
man.femaleBytes = gz.length;

// the data version covers every mesh file (same rule as pack_tiers.mjs)
const hash = crypto.createHash("sha256");
for (const f of fs.readdirSync(D).sort()) if (/\.bin$/.test(f)) hash.update(fs.readFileSync(path.join(D, f)));
man.v = hash.digest("hex").slice(0, 10);
fs.writeFileSync(path.join(D, "body.json"), JSON.stringify(man));
console.log(`mesh-female.bin ${(gz.length / 1024).toFixed(0)} KB, ${MALE_ONLY.length} male-only structures tagged, data v ${man.v}`);
