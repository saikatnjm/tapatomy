// node --test scan/test/dicom.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeFixtures } from "./make-dicom.mjs";
import { readHeader, framePixels, groupSeries, toRGBA, defaultWindow, distanceMm, supported, CT_PRESETS, personName, dicomDate } from "../src/dicom.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scan-test-"));
const names = writeFixtures(dir);
const load = (n, opts) => readHeader(new Uint8Array(fs.readFileSync(path.join(dir, n))), opts);
const items = names.map((n) => ({ name: n, h: load(n) })).filter((x) => x.h);

test("skips DICOMDIR and non-DICOM files", () => {
  assert.equal(load("DICOMDIR"), null);
  assert.equal(load("README.TXT"), null);
  assert.equal(items.length, names.length - 2);
});

test("header fields", () => {
  const h = items.find((x) => x.h.series.modality === "CT").h;
  assert.equal(h.patient.name, "TEST PATIENT");
  assert.equal(h.study.date, "2026-12-01");
  assert.deepEqual([h.rows, h.cols, h.bitsAllocated, h.bitsStored], [64, 64, 16, 12]);
  assert.deepEqual(h.window, { c: 40, w: 400 });
  assert.equal(h.intercept, -1024);
  assert.deepEqual(h.spacing, { row: 0.5, col: 0.5 });
  assert.ok(supported(h));
  assert.equal(personName("DOE^JOHN^^^"), "DOE JOHN");
  assert.equal(dicomDate("19800131"), "1980-01-31");
});

test("header-only read (first 4 KB) still gives the series data", () => {
  const buf = fs.readFileSync(path.join(dir, "IM0000"));
  const h = readHeader(new Uint8Array(buf.subarray(0, 4096)), { untilPixels: true });
  assert.ok(h);
  assert.equal(h.series.modality, "CT");
  assert.equal(h.rows, 64);
});

test("groups into series and sorts CT by position, not by name or instance number", () => {
  const series = groupSeries(items);
  assert.deepEqual(series.map((s) => s.h.series.modality), ["CT", "CR", "US", "MR", "XA"]);
  const ct = series[0];
  assert.equal(ct.frames.length, 24);
  const z = ct.items.map((x) => x.h.position[2]);
  assert.deepEqual(z, [...z].sort((a, b) => a - b));
  assert.equal(z[0], 0);
  const xa = series.find((s) => s.h.series.modality === "XA");
  assert.equal(xa.frames.length, 5); // multi-frame → one entry per frame
});

test("CT pixels: rescale gives Hounsfield units, window maps them to grey", () => {
  const h = items.find((x) => x.h.series.modality === "CT").h;
  const { kind, data } = framePixels(h);
  assert.equal(kind, "raw");
  const hu = (x, y) => data[y * 64 + x] * h.slope + h.intercept;
  assert.equal(hu(32, 32), 0); // water at the centre
  assert.equal(hu(32, 32 + 24), 1000); // bone ring
  assert.equal(hu(1, 1), -1000); // air outside
  const rgba = toRGBA(h, data, CT_PRESETS.brain); // c 40, w 80: 0 HU → about 0.5 - 40/79 of the range
  const g = (x, y) => rgba[(y * 64 + x) * 4];
  assert.equal(g(1, 1), 0);
  assert.equal(g(32, 56), 255);
  assert.equal(g(32, 32), Math.round(((0 - 39.5) / 79 + 0.5) * 255));
  const inv = toRGBA(h, data, CT_PRESETS.brain, true);
  assert.equal(inv[(1 * 64 + 1) * 4], 255);
});

test("MONOCHROME1 is shown inverted; no window tag → full range", () => {
  const h = items.find((x) => x.h.series.modality === "CR").h;
  const { data } = framePixels(h);
  const win = defaultWindow(h, data);
  assert.equal(win.w, 235);
  const rgba = toRGBA(h, data, win);
  assert.equal(rgba[0], 255); // lowest value → white in MONOCHROME1
  assert.equal(rgba[47 * 4], 0); // highest value → black
});

test("RGB planar configuration 1 is interleaved", () => {
  const h = items.find((x) => x.h.series.modality === "US").h;
  const { data } = framePixels(h);
  assert.deepEqual([...data.slice(0, 6)], [200, 50, 10, 200, 50, 10]);
  const rgba = toRGBA(h, data, { c: 128, w: 256 });
  assert.deepEqual([...rgba.slice(0, 4)], [200, 50, 10, 255]);
});

test("big endian signed MR reads correctly", () => {
  const h = items.find((x) => x.h.series.modality === "MR").h;
  const { data } = framePixels(h);
  assert.ok(data instanceof Int16Array);
  assert.equal(data[0], -100);
  assert.equal(data[255], 155);
});

test("multi-frame: each frame has its own pixels", () => {
  const h = items.find((x) => x.h.series.modality === "XA").h;
  assert.equal(h.frames, 5);
  assert.equal(framePixels(h, 0).data[0], 0);
  assert.equal(framePixels(h, 4).data[0], 200);
});

test("distance uses pixel spacing", () => {
  const h = items.find((x) => x.h.series.modality === "CT").h;
  assert.equal(distanceMm(h, { x: 0, y: 0 }, { x: 30, y: 40 }), 25);
  assert.equal(distanceMm(items.find((x) => x.h.series.modality === "US").h, { x: 0, y: 0 }, { x: 1, y: 1 }), null);
});

test("bare implicit-VR dataset without preamble (old CDs) still opens", () => {
  const els = [["00080060", Buffer.from("CT")], ["00280002", u16(1)], ["00280004", Buffer.from("MONOCHROME2 ")], ["00280010", u16(4)], ["00280011", u16(4)],
    ["00280100", u16(16)], ["00280101", u16(16)], ["00280103", u16(0)], ["7FE00010", Buffer.from(new Uint16Array(16).map((_, i) => i * 10).buffer)]];
  const buf = Buffer.concat(els.map(([t, v]) => { const hd = Buffer.alloc(8); hd.writeUInt16LE(parseInt(t.slice(0, 4), 16), 0); hd.writeUInt16LE(parseInt(t.slice(4), 16), 2); hd.writeUInt32LE(v.length, 4); return Buffer.concat([hd, v]); }));
  const h = readHeader(new Uint8Array(buf));
  assert.ok(h);
  assert.equal(h.series.modality, "CT");
  assert.equal(framePixels(h).data[15], 150);
  assert.equal(readHeader(new Uint8Array(Buffer.alloc(400, 7))), null); // random bytes are not an image
});
function u16(v) { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b; }
