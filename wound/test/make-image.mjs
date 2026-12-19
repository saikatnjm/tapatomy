// Synthetic test photo: "skin" with a grey coin (known diameter) and a red oval wound (known area).
// Scale: 10 px per mm. Coin: 2 taka, 24 mm → 240 px across. Wound: ellipse, semi-axes 180 × 110 px, turned 30°.
// Truth: area = π·18·11 mm² = 6.220 cm²; length 3.6 cm; width 2.2 cm.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

export const TRUTH = {
  w: 1200, h: 900, pxPerMm: 10,
  coin: { id: "bdt2", cx: 300, cy: 450, r: 120 },
  wound: { cx: 780, cy: 450, a: 180, b: 110, rot: Math.PI / 6 },
};
TRUTH.areaCm2 = (Math.PI * TRUTH.wound.a * TRUTH.wound.b) / (TRUTH.pxPerMm * 10) ** 2;
TRUTH.lengthCm = (2 * TRUTH.wound.a) / (TRUTH.pxPerMm * 10);
TRUTH.widthCm = (2 * TRUTH.wound.b) / (TRUTH.pxPerMm * 10);

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function encodePNG(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = ihdr[11] = ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

export function makePhoto() {
  const { w, h, coin, wound } = TRUTH;
  const rgb = Buffer.alloc(w * h * 3);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const cos = Math.cos(wound.rot), sin = Math.sin(wound.rot);
  const inWound = (x, y) => { const dx = x - wound.cx, dy = y - wound.cy; const u = dx * cos + dy * sin, v = -dx * sin + dy * cos; return (u / wound.a) ** 2 + (v / wound.b) ** 2 <= 1; };
  const inCoin = (x, y) => (x - coin.cx) ** 2 + (y - coin.cy) ** 2 <= coin.r ** 2;
  const S = 4; // 4×4 supersampling for soft, realistic edges
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const px = x + (i + 0.5) / S, py = y + (j + 0.5) / S;
      if (inWound(px, py)) { r += 165; g += 38; b += 44; }
      else if (inCoin(px, py)) { r += 186; g += 186; b += 180; }
      else { r += 222; g += 168; b += 142; }
    }
    const n = (rnd() - 0.5) * 14, o = (y * w + x) * 3;
    rgb[o] = Math.max(0, Math.min(255, r / (S * S) + n));
    rgb[o + 1] = Math.max(0, Math.min(255, g / (S * S) + n));
    rgb[o + 2] = Math.max(0, Math.min(255, b / (S * S) + n));
  }
  return encodePNG(w, h, rgb);
}

export function writeFixtures(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, "coin-and-oval.png");
  if (!fs.existsSync(f)) fs.writeFileSync(f, makePhoto());
  fs.writeFileSync(path.join(dir, "truth.json"), JSON.stringify(TRUTH, null, 1));
}
