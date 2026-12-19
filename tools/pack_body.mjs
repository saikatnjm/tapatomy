// Pack the whole-body export into per-layer meshopt files so the browser can load layers in stages.
// Usage: node pack_body.mjs IN_DIR OUT_DIR [content/defs-fixes.json]
// OUT: body.json, mesh-<layer>.bin (gzip(meshopt)), tube.bin (gzip delta16), defs.json.gz
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import crypto from "node:crypto";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const [inDir, outDir] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

const man = JSON.parse(fs.readFileSync(path.join(inDir, "body.json"), "utf8"));
const raw = zlib.gunzipSync(fs.readFileSync(path.join(inDir, "mesh.dat")));
const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
const MAXTRI = { bone: 650, muscle: 400, organ: 800, brain: 450, skin: 250, artery: 400, vein: 400, nerve: 400 };

// ---- fix-ups that need real geometry: bounding boxes per structure (Blender coords, metres, Z up) ----
{
  const box = new Map();
  const grow = (s, x, y, z) => {
    let b = box.get(s.id);
    if (!b) box.set(s.id, (b = [x, y, z, x, y, z]));
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.min(b[2], z);
    b[3] = Math.max(b[3], x); b[4] = Math.max(b[4], y); b[5] = Math.max(b[5], z);
  };
  const traw0 = zlib.gunzipSync(fs.readFileSync(path.join(inDir, "tube.dat")));
  const tdv0 = new DataView(traw0.buffer, traw0.byteOffset, traw0.byteLength);
  const W = (q, i) => man.lo[i] + (q / 65535) * man.span[i];
  for (const s of man.structures) for (const p of s.parts) {
    let a = 0, b = 0, c = 0;
    if (p.kind === "mesh") {
      for (let k = 0; k < p.v[1]; k++) {
        a = (a + dv.getUint16(p.v[0] + k * 6, true)) & 0xffff; b = (b + dv.getUint16(p.v[0] + k * 6 + 2, true)) & 0xffff; c = (c + dv.getUint16(p.v[0] + k * 6 + 4, true)) & 0xffff;
        if (k % 7 === 0) grow(s, W(a, 0), W(b, 1), W(c, 2));
      }
    } else {
      for (let k = 0; k < p.p[1]; k++) {
        const o = p.p[0] + k * 8;
        a = (a + tdv0.getUint16(o, true)) & 0xffff; b = (b + tdv0.getUint16(o + 2, true)) & 0xffff; c = (c + tdv0.getUint16(o + 4, true)) & 0xffff;
        grow(s, W(a, 0), W(b, 1), W(c, 2));
      }
    }
  }
  const zTop = man.lo[2] + man.span[2];
  const H = zTop - man.lo[2];
  const byPos = (b) => {
    const cx = Math.abs((b[0] + b[3]) / 2), cz = (b[2] + b[5]) / 2, f = (cz - man.lo[2]) / H; // f: 0 feet .. 1 crown
    if (f > 0.84) return "head_neck";
    if (cx > 0.17 && f > 0.42) return "upper_limb";
    if (f < 0.48) return "lower_limb";
    return f > 0.66 ? "thorax" : "abdomen_pelvis";
  };
  let moved = 0;
  for (const s of man.structures) {
    if (s.layer === "artery" && /\bvenae?\b|\bcava\b|\bvein/i.test(s.name)) s.layer = "vein";
    const b = box.get(s.id);
    if (!b) continue;
    const midF = ((b[2] + b[5]) / 2 - man.lo[2]) / H;
    // named for the neck/head but lying mostly below the neck (e.g. back muscles "...cervicis")
    if (s.region === "head_neck" && midF < 0.8) { s.region = byPos(b); moved++; if (process.env.V) console.log("  moved", s.name, s.region); }
  }
  console.log("height", H.toFixed(3), "moved out of head_neck:", moved);
}

// drop junk names (internal labels) and stray markers
for (const s of man.structures) s.name = s.name.replace(/[*'’]+$/, "").trim();
man.structures = man.structures.filter((s) => !/_/.test(s.name) && /[a-z]{3}/i.test(s.name));
const idMap = new Map(); // old id -> new id (ids are array positions in the app)
man.structures.forEach((s, i) => { idMap.set(String(s.id), i); s.id = i; });
const files = {}; // layer -> { chunks, off }
const stats = {};
for (const s of man.structures) {
  for (const p of s.parts) {
    if (p.kind !== "mesh") continue;
    const [voff, vc] = p.v, [ioff, ic] = p.i;
    const pos = new Uint16Array(vc * 3);
    let a = 0, b = 0, c = 0;
    for (let k = 0; k < vc; k++) {
      a = (a + dv.getUint16(voff + k * 6, true)) & 0xffff;
      b = (b + dv.getUint16(voff + k * 6 + 2, true)) & 0xffff;
      c = (c + dv.getUint16(voff + k * 6 + 4, true)) & 0xffff;
      pos[k * 3] = a; pos[k * 3 + 1] = b; pos[k * 3 + 2] = c;
    }
    let idx = new Uint32Array(ic);
    let pi = 0;
    for (let k = 0; k < ic; k++) { pi = (pi + dv.getUint16(ioff + k * 2, true)) & 0xffff; idx[k] = pi; }
    const f = new Float32Array(vc * 3);
    for (let k = 0; k < vc; k++) for (let j = 0; j < 3; j++) f[k * 3 + j] = man.lo[j] + (pos[k * 3 + j] / 65535) * man.span[j];
    const budget = (MAXTRI[s.layer] || 800) * 3;
    if (idx.length > budget) {
      const [simp] = MeshoptSimplifier.simplify(idx, f, 3, budget, 0.05, []);
      if (simp.length >= 3) idx = simp;
    }
    const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, true);
    const np = new Uint16Array(unique * 4);
    for (let k = 0; k < vc; k++) {
      const r = remap[k];
      if (r === 0xffffffff) continue;
      np[r * 4] = pos[k * 3]; np[r * 4 + 1] = pos[k * 3 + 1]; np[r * 4 + 2] = pos[k * 3 + 2];
    }
    const ev = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(np.buffer), unique, 8);
    const ei = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(idx.buffer, idx.byteOffset, idx.byteLength), idx.length, 4);
    const F = (files[s.layer] ||= { chunks: [], off: 0 });
    p.f = s.layer;
    p.v = [F.off, unique, ev.length]; F.chunks.push(ev); F.off += ev.length;
    p.i = [F.off, idx.length, ei.length]; F.chunks.push(ei); F.off += ei.length;
    const st = (stats[s.layer] ||= { tris: 0, verts: 0 });
    st.tris += idx.length / 3; st.verts += unique;
  }
}
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (/^mesh-.*\.bin$/.test(f)) fs.rmSync(path.join(outDir, f));
const sizes = {};
for (const [layer, F] of Object.entries(files)) {
  const bin = Buffer.concat(F.chunks.map((u) => Buffer.from(u)));
  const gz = zlib.gzipSync(bin, { level: 9 });
  fs.writeFileSync(path.join(outDir, `mesh-${layer}.bin`), gz);
  sizes[layer] = Math.round(gz.length / 1024) + " KB";
}
// Tubes: drop points that lie within TOL of the straight line between kept points (Douglas-Peucker).
const traw = zlib.gunzipSync(fs.readFileSync(path.join(inDir, "tube.dat")));
const tdv = new DataView(traw.buffer, traw.byteOffset, traw.byteLength);
const TOL = 0.0006 / Math.min(...man.span) * 65535; // ~0.6 mm in quantized units (conservative)
const tout = [];
let toff = 0, before = 0, after = 0;
for (const s of man.structures) for (const p of s.parts) {
  if (p.kind !== "tube") continue;
  const [off, n] = p.p;
  const P = [];
  let a = 0, b = 0, c = 0;
  for (let k = 0; k < n; k++) {
    const o = off + k * 8;
    a = (a + tdv.getUint16(o, true)) & 0xffff; b = (b + tdv.getUint16(o + 2, true)) & 0xffff; c = (c + tdv.getUint16(o + 4, true)) & 0xffff;
    P.push([a, b, c, tdv.getUint16(o + 6, true)]);
  }
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    if (j <= i + 1) continue;
    const A = P[i], B = P[j];
    const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
    let best = -1, bi = -1;
    for (let k = i + 1; k < j; k++) {
      const v = [P[k][0] - A[0], P[k][1] - A[1], P[k][2] - A[2]];
      const t = Math.max(0, Math.min(1, (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / L2));
      const e = (v[0] - t * d[0]) ** 2 + (v[1] - t * d[1]) ** 2 + (v[2] - t * d[2]) ** 2;
      // keep radius changes too
      const rr = Math.abs(P[k][3] - (A[3] + (B[3] - A[3]) * t)) > Math.max(8, A[3] * 0.25);
      const score = rr ? Infinity : e;
      if (score > best) { best = score; bi = k; }
    }
    if (best > TOL * TOL) { keep[bi] = 1; stack.push([i, bi], [bi, j]); }
  }
  const buf = [];
  let pa = 0, pb = 0, pc = 0, m = 0;
  for (let k = 0; k < n; k++) {
    if (!keep[k]) continue;
    const [x, y, z, r] = P[k];
    const rec = Buffer.alloc(8);
    rec.writeUInt16LE((x - pa) & 0xffff, 0); rec.writeUInt16LE((y - pb) & 0xffff, 2); rec.writeUInt16LE((z - pc) & 0xffff, 4); rec.writeUInt16LE(r, 6);
    pa = x; pb = y; pc = z; m++;
    buf.push(rec);
  }
  p.p = [toff, m];
  toff += m * 8;
  tout.push(...buf);
  before += n; after += m;
}
fs.writeFileSync(path.join(outDir, "tube.bin"), zlib.gzipSync(Buffer.concat(tout), { level: 9 }));
console.log("tube points", before, "->", after);
// Definitions: keep one only if it is clearly about its subject (medical site: no wrong text is better than wrong text).
{
  const defs = JSON.parse(fs.readFileSync(path.join(inDir, "defs.json"), "utf8"));
  const STOP = new Set("of the and muscle muscles bone bones nerve nerves artery arteries vein veins part region branch branches left right superior inferior lateral medial anterior posterior deep superficial head body proper common external internal major minor greater lesser long short".split(" "));
  for (const k of Object.keys(defs)) { const n = idMap.get(k); const v = defs[k]; delete defs[k]; if (n != null) defs["n" + n] = v; }
  for (const k of Object.keys(defs)) { defs[k.slice(1)] = defs[k]; delete defs[k]; }
  const byId = new Map(man.structures.map((s) => [String(s.id), s]));
  let dropped = 0;
  for (const [k, d] of Object.entries(defs)) {
    const s = byId.get(k);
    const subj = (d.of || (s && s.name) || "").toLowerCase();
    const txt = d.t.toLowerCase();
    const about = (name) => {
      const ws = (name.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !STOP.has(w)).sort((a, b) => b.length - a.length);
      return !ws[0] || new RegExp("\\b" + ws[0].slice(0, Math.max(6, ws[0].length - 3))).test(txt);
    };
    let ok = s && d.t.length >= 40 && !/^see:/i.test(d.t) && about(subj);
    // second chance: the text is about the parent (e.g. "Acromial part of deltoid" -> deltoid text)
    if (!ok && s && !d.of && d.t.length >= 40 && s.group && s.group[0] && about(s.group[0])) { d.of = s.group[0]; ok = true; }
    if (!ok) { delete defs[k]; dropped++; if (process.env.V) console.log("  def dropped:", s && s.name, "|", d.t.slice(0, 70)); }
    else d.t = d.t.replace(/\s*See:.*$/, "").replace(/^[A-Z ]{6,}\s+/, "");
  }
  // reviewed fixes (content/defs-fixes.json: structure name -> "drop" | { t: "corrected text" })
  const fixFile = process.argv[4];
  if (fixFile && fs.existsSync(fixFile)) {
    const fixes = JSON.parse(fs.readFileSync(fixFile, "utf8"));
    const idOf = new Map(man.structures.map((s) => [s.name, String(s.id)]));
    let n = 0;
    for (const [name, f] of Object.entries(fixes)) {
      const k = idOf.get(name);
      if (k == null) continue;
      if (f === "drop") delete defs[k];
      else if (defs[k]) defs[k] = { ...defs[k], t: f.t };
      else defs[k] = { t: f.t, u: "" };
      n++;
    }
    console.log("reviewed fixes applied", n);
  }
  console.log("defs kept", Object.keys(defs).length, "dropped", dropped);
  fs.writeFileSync(path.join(outDir, "defs.json.gz"), zlib.gzipSync(JSON.stringify(defs), { level: 9 }));
}
man.enc = "meshopt-v8-layered";
// data version: file URLs carry ?v= so a cached manifest and new mesh files can never mix
{
  const h = crypto.createHash("sha256");
  for (const f of fs.readdirSync(outDir).filter((f) => f.endsWith(".bin") || f.endsWith(".gz")).sort()) h.update(fs.readFileSync(path.join(outDir, f)));
  man.v = h.digest("hex").slice(0, 10);
}
man.files = Object.keys(files);
const json = JSON.stringify(man);
fs.writeFileSync(path.join(outDir, "body.json"), json);
console.log("mesh files", sizes, "stats", stats,
  "tube", Math.round(fs.statSync(path.join(outDir, "tube.bin")).size / 1024) + " KB",
  "json", Math.round(json.length / 1024) + " KB raw /", Math.round(zlib.gzipSync(json).length / 1024) + " KB gz",
  "defs", Math.round(fs.statSync(path.join(outDir, "defs.json.gz")).size / 1024) + " KB");
