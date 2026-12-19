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

/** Decode one layer's meshes into s.meshes; returns the structures that got geometry. */
export async function loadLayer(base, man, layer) {
  if (!man.files.includes(layer)) return [];
  const bin = await fetchBytes(`${base}/mesh-${layer}.${man.v}.bin`);
  const { lo, span } = man;
  const sx = span[0] / 65535, sy = span[1] / 65535, sz = span[2] / 65535;
  const got = [];
  for (const s of man.structures) {
    if (s.layer !== layer) continue;
    for (const p of s.parts) {
      if (p.kind !== "mesh") continue;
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
