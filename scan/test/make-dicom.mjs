// Write small synthetic DICOM files for tests (no real patient data anywhere).
// node scan/test/make-dicom.mjs <out-dir>   → a CT phantom series (24 slices, shuffled names), a CR (MONOCHROME1),
//                                            an RGB ultrasound frame, a big-endian MR, a multi-frame file and a DICOMDIR.
import fs from "node:fs";
import path from "node:path";

const VR_LONG = new Set(["OB", "OW", "OF", "SQ", "UT", "UN"]);
const pad = (s, vr) => { let b = Buffer.from(String(s), "latin1"); if (b.length % 2) b = Buffer.concat([b, Buffer.from(vr === "UI" ? "\0" : " ")]); return b; };

/** One element in explicit VR (little or big endian). */
function el(tag, vr, value, be = false) {
  const [g, e] = [parseInt(tag.slice(0, 4), 16), parseInt(tag.slice(4), 16)];
  let data;
  if (Buffer.isBuffer(value)) data = value;
  else if (vr === "US") { data = Buffer.alloc(2); be ? data.writeUInt16BE(value) : data.writeUInt16LE(value); }
  else if (vr === "UL") { data = Buffer.alloc(4); be ? data.writeUInt32BE(value) : data.writeUInt32LE(value); }
  else data = pad(value, vr);
  const head = Buffer.alloc(VR_LONG.has(vr) ? 12 : 8);
  const w16 = (v, o) => (be ? head.writeUInt16BE(v, o) : head.writeUInt16LE(v, o));
  w16(g, 0); w16(e, 2); head.write(vr, 4, "latin1");
  if (VR_LONG.has(vr)) (be ? head.writeUInt32BE(data.length, 8) : head.writeUInt32LE(data.length, 8));
  else w16(data.length, 6);
  return Buffer.concat([head, data]);
}

/** File meta (always explicit little endian) + dataset in the given transfer syntax. */
export function dicomFile(elements, { ts = "1.2.840.10008.1.2.1", sopClass = "1.2.840.10008.5.1.4.1.1.2", sop = "1.2.3.4" } = {}) {
  const be = ts === "1.2.840.10008.1.2.2";
  const metaBody = Buffer.concat([
    el("00020001", "OB", Buffer.from([0, 1])),
    el("00020002", "UI", sopClass),
    el("00020003", "UI", sop),
    el("00020010", "UI", ts),
  ]);
  const meta = Buffer.concat([el("00020000", "UL", metaBody.length), metaBody]);
  const sorted = [...elements].sort((a, b) => a[0].localeCompare(b[0]));
  const body = Buffer.concat(sorted.map(([t, vr, v]) => el(t, vr, v, be)));
  return Buffer.concat([Buffer.alloc(128), Buffer.from("DICM"), meta, body]);
}

const common = (o) => [
  ["00080016", "UI", o.sopClass || "1.2.840.10008.5.1.4.1.1.2"],
  ["00080018", "UI", o.sop],
  ["00080020", "DA", "20261201"],
  ["00080060", "CS", o.modality],
  ["0008103E", "LO", o.seriesDesc],
  ["00081030", "LO", "TEST STUDY"],
  ["00100010", "PN", "TEST^PATIENT"],
  ["00100020", "LO", "ID0001"],
  ["0020000D", "UI", "1.2.826.0.1.3680043.10.999.1"],
  ["0020000E", "UI", o.series],
  ["00200011", "IS", String(o.seriesNo)],
];

/** CT phantom: a water disc (0 HU) with a bone ring (1000 HU) and an air hole (-1000 HU) that moves with z. */
function ctSlice(z, n, rows = 64, cols = 64) {
  const px = Buffer.alloc(rows * cols * 2);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const r = Math.hypot(x - cols / 2, y - rows / 2);
    let hu = -1000;
    if (r < 26) hu = 0;
    if (r >= 22 && r < 26) hu = 1000;
    if (Math.hypot(x - (20 + z), y - 32) < 4) hu = -1000;
    px.writeInt16LE(hu + 1024, (y * cols + x) * 2); // stored = HU + 1024 (intercept -1024)
  }
  return px;
}

export function writeFixtures(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  const put = (name, buf) => { fs.writeFileSync(path.join(dir, name), buf); files.push(name); };

  // CT, 24 slices; file names are shuffled so sorting must use Image Position
  const order = [...Array(24).keys()].sort((a, b) => ((a * 7) % 24) - ((b * 7) % 24));
  order.forEach((z, i) => {
    const sop = `1.2.826.0.1.3680043.10.999.2.${z + 1}`;
    put(`IM${String(i).padStart(4, "0")}`, dicomFile([
      ...common({ sop, modality: "CT", seriesDesc: "PHANTOM AXIAL", series: "1.2.826.0.1.3680043.10.999.2", seriesNo: 2 }),
      ["00180050", "DS", "5"],
      ["00200013", "IS", String(24 - z)], // instance numbers deliberately reversed against position
      ["00200032", "DS", `-32\\-32\\${z * 5}`],
      ["00200037", "DS", "1\\0\\0\\0\\1\\0"],
      ["00280002", "US", 1], ["00280004", "CS", "MONOCHROME2"],
      ["00280010", "US", 64], ["00280011", "US", 64],
      ["00280030", "DS", "0.5\\0.5"],
      ["00280100", "US", 16], ["00280101", "US", 12], ["00280102", "US", 11], ["00280103", "US", 0],
      ["00281050", "DS", "40"], ["00281051", "DS", "400"],
      ["00281052", "DS", "-1024"], ["00281053", "DS", "1"],
      ["7FE00010", "OW", ctSlice(z, 24)],
    ], { sop }));
  });

  // CR chest, MONOCHROME1 (white = low value), 8-bit, no window tags
  {
    const px = Buffer.alloc(48 * 40);
    for (let i = 0; i < px.length; i++) px[i] = (i % 48) * 5;
    const sop = "1.2.826.0.1.3680043.10.999.3.1";
    put("CR0001.dcm", dicomFile([
      ...common({ sop, sopClass: "1.2.840.10008.5.1.4.1.1.1", modality: "CR", seriesDesc: "CHEST PA", series: "1.2.826.0.1.3680043.10.999.3", seriesNo: 3 }),
      ["00280002", "US", 1], ["00280004", "CS", "MONOCHROME1"],
      ["00280010", "US", 40], ["00280011", "US", 48],
      ["00280100", "US", 8], ["00280101", "US", 8], ["00280102", "US", 7], ["00280103", "US", 0],
      ["7FE00010", "OB", px],
    ], { sop, sopClass: "1.2.840.10008.5.1.4.1.1.1" }));
  }

  // RGB ultrasound, planar configuration 1 (all reds, then greens, then blues)
  {
    const n = 32 * 32, px = Buffer.alloc(n * 3);
    for (let i = 0; i < n; i++) { px[i] = 200; px[n + i] = 50; px[2 * n + i] = 10; }
    const sop = "1.2.826.0.1.3680043.10.999.4.1";
    put("US0001", dicomFile([
      ...common({ sop, sopClass: "1.2.840.10008.5.1.4.1.1.6.1", modality: "US", seriesDesc: "ABDOMEN US", series: "1.2.826.0.1.3680043.10.999.4", seriesNo: 4 }),
      ["00280002", "US", 3], ["00280004", "CS", "RGB"], ["00280006", "US", 1],
      ["00280010", "US", 32], ["00280011", "US", 32],
      ["00280100", "US", 8], ["00280101", "US", 8], ["00280102", "US", 7], ["00280103", "US", 0],
      ["7FE00010", "OB", px],
    ], { sop, sopClass: "1.2.840.10008.5.1.4.1.1.6.1" }));
  }

  // MR in explicit VR big endian, signed 16-bit
  {
    const px = Buffer.alloc(16 * 16 * 2);
    for (let i = 0; i < 256; i++) px.writeInt16BE(i - 100, i * 2);
    const sop = "1.2.826.0.1.3680043.10.999.5.1";
    put("MR_BE", dicomFile([
      ...common({ sop, sopClass: "1.2.840.10008.5.1.4.1.1.4", modality: "MR", seriesDesc: "T1 BIG ENDIAN", series: "1.2.826.0.1.3680043.10.999.5", seriesNo: 5 }),
      ["00280002", "US", 1], ["00280004", "CS", "MONOCHROME2"],
      ["00280010", "US", 16], ["00280011", "US", 16],
      ["00280100", "US", 16], ["00280101", "US", 16], ["00280102", "US", 15], ["00280103", "US", 1],
      ["7FE00010", "OW", px],
    ], { ts: "1.2.840.10008.1.2.2", sop, sopClass: "1.2.840.10008.5.1.4.1.1.4" }));
  }

  // multi-frame XA, 5 frames of 8-bit
  {
    const fr = 5, px = Buffer.alloc(20 * 20 * fr);
    for (let f = 0; f < fr; f++) for (let i = 0; i < 400; i++) px[f * 400 + i] = f * 50;
    const sop = "1.2.826.0.1.3680043.10.999.6.1";
    put("XA_MULTI", dicomFile([
      ...common({ sop, sopClass: "1.2.840.10008.5.1.4.1.1.12.1", modality: "XA", seriesDesc: "CINE", series: "1.2.826.0.1.3680043.10.999.6", seriesNo: 6 }),
      ["00280002", "US", 1], ["00280004", "CS", "MONOCHROME2"], ["00280008", "IS", String(fr)],
      ["00280010", "US", 20], ["00280011", "US", 20],
      ["00280100", "US", 8], ["00280101", "US", 8], ["00280102", "US", 7], ["00280103", "US", 0],
      ["7FE00010", "OB", px],
    ], { sop, sopClass: "1.2.840.10008.5.1.4.1.1.12.1" }));
  }

  // DICOMDIR and a non-DICOM file, both must be skipped
  put("DICOMDIR", dicomFile([["00041130", "CS", "TESTCD"]], { sopClass: "1.2.840.10008.1.3.10", sop: "1.2.826.0.1.3680043.10.999.9" }));
  put("README.TXT", Buffer.from("Not a DICOM file\n"));
  return files;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const out = process.argv[2] || "scan/test/fixtures";
  console.log(`${writeFixtures(out).length} files → ${out}`);
}
