// Loads the compact whole-body data produced by tools/export_body.py + tools/pack_body.mjs.
//   body.json         manifest: structures (layer, region, mirror, group, nerve supply, parts)
//   mesh-<layer>.bin  gzip(meshopt) vertex/index buffers for one layer, loaded when needed
//   tube.bin          gzip(delta16) centre-lines + radius for nerves and vessels
import { MeshoptDecoder } from "meshoptimizer/decoder";
import { gunzipSync } from "fflate";

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  let buf = new Uint8Array(await res.arrayBuffer());
  // Gunzip unless the server already removed the gzip layer (Content-Encoding).
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    if (typeof DecompressionStream === "function") {
      const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
      buf = new Uint8Array(await new Response(stream).arrayBuffer());
    } else {
      buf = gunzipSync(buf); // older browsers (e.g. iOS < 16.4)
    }
  }
  return buf;
}

/** Blender (Z-up, metres) -> Three.js (Y-up). */
function toThree(out, o, x, y, z) {
  out[o] = x;
  out[o + 1] = z;
  out[o + 2] = -y;
}

export async function loadManifest(base) {
  const [man] = await Promise.all([fetch(`${base}/body.json`).then((r) => r.json()), MeshoptDecoder.ready]);
  for (const s of man.structures) {
    s.slug = slugify(s.name);
    s.meshes = [];
    s.tubes = [];
  }
  // slugs must be unique (a few names repeat across layers)
  const seen = new Map();
  for (const s of man.structures) {
    const n = seen.get(s.slug) || 0;
    seen.set(s.slug, n + 1);
    if (n) s.slug += `-${s.layer}`;
  }
  return man;
}

const binCache = new Map();
function layerBin(base, man, name) {
  const url = `${base}/mesh-${name}.${man.v}.bin`;
  if (!binCache.has(url)) binCache.set(url, fetchBytes(url).catch((e) => { binCache.delete(url); throw e; }));
  return binCache.get(url);
}
/** Download size in bytes of a quality tier ("h" | "u") for the given layers (for the settings screen). */
export const tierBytes = (man, tier, layers) => layers.reduce((n, l) => n + ((man.tiers && man.tiers[tier] && man.tiers[tier][l]) || 0), 0);

/**
 * Decode one layer's meshes into s.meshes; returns the structures that got geometry.
 * tier: null for the light base set, "h" (high) or "u" (ultra). Parts with no finer version use the base.
 * sex: "m" or "f". Structures tagged for the other sex are skipped; female parts live in mesh-female.bin
 * (own quantisation box man.fq), fetched only when a female structure is needed.
 */
export async function loadLayer(base, man, layer, tier = null, sex = "m") {
  if (!man.files.includes(layer)) return [];
  const useTier = tier && man.tiers && man.tiers[tier] && man.tiers[tier][layer];
  const fits = (s) => s.layer === layer && (!s.sex || s.sex === sex);
  const extra = new Set();
  for (const s of man.structures) if (fits(s)) for (const p of s.parts) if (p.kind === "mesh" && p.f && p.f !== layer) extra.add(p.f);
  const [baseBin, tierBin, ...more] = await Promise.all([layerBin(base, man, layer), useTier ? layerBin(base, man, `${layer}-${tier}`) : null,
    ...[...extra].map((f) => layerBin(base, man, f))]);
  const other = new Map([...extra].map((f, k) => [f, more[k]]));
  const got = [];
  for (const s of man.structures) {
    if (s.layer !== layer) continue;
    s.meshes = [];
    if (!fits(s)) continue;
    for (const p0 of s.parts) {
      if (p0.kind !== "mesh") continue;
      const fine = useTier && p0[tier];
      const own = p0.f && p0.f !== layer;
      const p = fine || p0, bin = fine ? tierBin : own ? other.get(p0.f) : baseBin;
      const { lo, span } = own && p0.f === "female" && man.fq ? man.fq : man;
      const sx = span[0] / 65535, sy = span[1] / 65535, sz = span[2] / 65535;
      const [voff, vcount, vlen] = p.v;
      const [ioff, icount, ilen] = p.i;
      const vraw = new Uint8Array(vcount * 8);
      MeshoptDecoder.decodeVertexBuffer(vraw, vcount, 8, bin.subarray(voff, voff + vlen));
      const q = new Uint16Array(vraw.buffer);
      const pos = new Float32Array(vcount * 3);
      for (let k = 0; k < vcount; k++) {
        toThree(pos, k * 3, lo[0] + q[k * 4] * sx, lo[1] + q[k * 4 + 1] * sy, lo[2] + q[k * 4 + 2] * sz);
      }
      const iraw = new Uint8Array(icount * 4);
      MeshoptDecoder.decodeIndexBuffer(iraw, icount, 4, bin.subarray(ioff, ioff + ilen));
      const i32 = new Uint32Array(iraw.buffer);
      s.meshes.push({ position: pos, index: vcount < 65536 ? Uint16Array.from(i32) : i32 });
    }
    if (s.meshes.length) got.push(s);
  }
  return got;
}

/** Decode all centre-lines (nerves, vessels, tube-like organs) into s.tubes. */
export async function loadTubes(base, man) {
  const bin = await fetchBytes(`${base}/tube.${man.v}.bin`);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const { lo, span } = man;
  const sx = span[0] / 65535, sy = span[1] / 65535, sz = span[2] / 65535;
  const got = [];
  for (const s of man.structures) {
    for (const p of s.parts) {
      if (p.kind !== "tube") continue;
      const [off, count] = p.p;
      const pts = new Float32Array(count * 3);
      const rad = new Float32Array(count);
      let a = 0, b = 0, c = 0;
      for (let k = 0; k < count; k++) {
        const o = off + k * 8;
        a = (a + dv.getUint16(o, true)) & 0xffff;
        b = (b + dv.getUint16(o + 2, true)) & 0xffff;
        c = (c + dv.getUint16(o + 4, true)) & 0xffff;
        toThree(pts, k * 3, lo[0] + a * sx, lo[1] + b * sy, lo[2] + c * sz);
        rad[k] = dv.getUint16(o + 6, true) / 100000;
      }
      s.tubes.push({ points: pts, radius: rad });
    }
    if (s.tubes.length) got.push(s);
  }
  return got;
}

let defsPromise = null;
/** Definitions are loaded on first use only (keeps the first load light). */
export function loadDefs(base, v = 0) {
  defsPromise ||= fetchBytes(`${base}/defs.${v}.json.gz`)
    .then((b) => JSON.parse(new TextDecoder().decode(b)))
    .catch(() => ({}));
  return defsPromise;
}

export function slugify(name) {
  return name.toLowerCase().replace(/[()]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
