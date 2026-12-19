// Compact ECG lead encoding: µV samples → first differences → zigzag → LEB128 varint → base64.
// At 500 Hz most differences fit in one byte, so a 10 s lead is about 6 KB instead of 10 KB raw.

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function encodeLead(samples) {
  const bytes = [];
  let prev = 0;
  for (const v of samples) {
    const d = v - prev; prev = v;
    let z = d >= 0 ? d * 2 : -d * 2 - 1; // zigzag
    while (z >= 0x80) { bytes.push((z & 0x7f) | 0x80); z = Math.floor(z / 128); }
    bytes.push(z);
  }
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64[n & 63] : "=");
  }
  return s;
}

const REV = new Int16Array(128).fill(-1);
for (let i = 0; i < 64; i++) REV[B64.charCodeAt(i)] = i;

export function decodeLead(str, n) {
  const len = str.length, pad = str.endsWith("==") ? 2 : str.endsWith("=") ? 1 : 0;
  const bytes = new Uint8Array((len / 4) * 3 - pad);
  for (let i = 0, j = 0; i < len; i += 4) {
    const v = (REV[str.charCodeAt(i)] << 18) | (REV[str.charCodeAt(i + 1)] << 12) | ((REV[str.charCodeAt(i + 2)] & 63) << 6) | (REV[str.charCodeAt(i + 3)] & 63);
    if (j < bytes.length) bytes[j++] = (v >> 16) & 255;
    if (j < bytes.length) bytes[j++] = (v >> 8) & 255;
    if (j < bytes.length) bytes[j++] = v & 255;
  }
  const out = new Int16Array(n);
  let k = 0, prev = 0;
  for (let i = 0; i < bytes.length && k < n;) {
    let z = 0, mul = 1, b;
    do { b = bytes[i++]; z += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80);
    prev += z & 1 ? -(z + 1) / 2 : z / 2;
    out[k++] = prev;
  }
  return out;
}
