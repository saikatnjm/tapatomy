// Tests for the ECG photo reader maths.  node --test ecg/test/photo.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { homography, project, warp, flatSize, rotate90, detectGrid, profilePitch, pxToMs, pxToMv, bazett, fridericia, results, flag } from "../src/photo-math.js";
import { PH } from "../src/photo-strings.js";
import { LANGS } from "../src/strings.js";

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} vs ${b} (±${tol})`);

test("homography maps the 4 corners exactly and keeps straight lines straight", () => {
  const from = [[0, 0], [999, 0], [999, 699], [0, 699]];
  const to = [[103, 57], [911, 22], [960, 640], [80, 700]];
  const H = homography(from, to);
  from.forEach((p, i) => { const q = project(H, ...p); close(q[0], to[i][0], 1e-6); close(q[1], to[i][1], 1e-6); });
  // midpoint of an edge lands on the image edge (a line), even if not at its middle
  const [mx, my] = project(H, 500, 0), t = (mx - 103) / (911 - 103);
  close(my, 57 + t * (22 - 57), 1e-6, "on the top edge");
  assert.equal(homography([[0, 0], [1, 1], [2, 2], [0, 5]], to), null, "three corners on one line");
});

test("warp undoes a perspective photo of a chequerboard", () => {
  // source: 400×300 photo; a 200×100 chequer of 20 px cells seen at an angle
  const W = 200, Hh = 100, quad = [[60, 40], [330, 70], [310, 260], [80, 230]];
  const toPhoto = homography([[0, 0], [W - 1, 0], [W - 1, Hh - 1], [0, Hh - 1]], quad);
  const fromPhoto = homography(quad, [[0, 0], [W - 1, 0], [W - 1, Hh - 1], [0, Hh - 1]]);
  const src = { width: 400, height: 300, data: new Uint8ClampedArray(400 * 300 * 4) };
  for (let y = 0; y < 300; y++) for (let x = 0; x < 400; x++) {
    const [u, v] = project(fromPhoto, x, y), i = (y * 400 + x) * 4;
    const on = u >= 0 && v >= 0 && u < W && v < Hh && ((Math.floor(u / 20) + Math.floor(v / 20)) % 2 === 0);
    src.data[i] = src.data[i + 1] = src.data[i + 2] = on ? 0 : 255; src.data[i + 3] = 255;
  }
  assert.ok(toPhoto);
  const out = warp(src, quad, W, Hh);
  let wrong = 0, n = 0;
  for (let y = 3; y < Hh - 3; y++) for (let x = 3; x < W - 3; x++) {
    if (x % 20 < 3 || x % 20 > 17 || y % 20 < 3 || y % 20 > 17) continue; // skip cell edges (blurred by sampling)
    const want = (Math.floor(x / 20) + Math.floor(y / 20)) % 2 === 0 ? 0 : 255;
    n++; if (Math.abs(out.data[(y * W + x) * 4] - want) > 60) wrong++;
  }
  assert.ok(wrong / n < 0.01, `${wrong}/${n} cells wrong`);
  assert.deepEqual(flatSize(quad, 10000), { w: Math.round((Math.hypot(270, 30) + Math.hypot(230, 30)) / 2), h: Math.round((Math.hypot(20, 190) + Math.hypot(20, 190)) / 2) });
});

test("rotate90 turns the image clockwise", () => {
  const src = { width: 3, height: 2, data: new Uint8ClampedArray(24) };
  src.data[0] = 9; // top-left pixel
  const r = rotate90(src);
  assert.equal(r.width, 2); assert.equal(r.height, 3);
  assert.equal(r.data[(0 * 2 + 1) * 4], 9, "top-left goes to top-right");
});

/** Synthetic photo of ECG paper: pink background, faint 1 mm lines, darker 5 mm lines, a black trace, light falloff, noise. */
function paper(w, h, pxmm, { small = true, grey = false, seed = 3, offset = 2.3 } = {}) {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const data = new Uint8ClampedArray(w * h * 4);
  const lineAt = (v, pitch, width) => { const d = ((v - offset) % pitch + pitch) % pitch; return Math.min(d, pitch - d) < width / 2; };
  for (let y = 0; y < h; y++) {
    // a heartbeat-like trace through the middle row
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, light = 0.75 + 0.25 * (1 - x / w) * (1 - 0.5 * y / h);
      let r = 255, g = 246, b = 242;
      if (small && (lineAt(x, pxmm, 1) || lineAt(y, pxmm, 1))) { r = 246; g = 200; b = 200; }
      if (lineAt(x, 5 * pxmm, 1.6) || lineAt(y, 5 * pxmm, 1.6)) { r = 232; g = 140; b = 140; }
      if (grey) { const m = (r + g + b) / 3; r = g = b = m; }
      const t = x / (25 * pxmm); // 1 s per 25 mm
      const beat = ((t % 0.8) + 0.8) % 0.8;
      const yTrace = h / 2 - (beat > 0.3 && beat < 0.34 ? 12 * pxmm * (1 - Math.abs(beat - 0.32) / 0.02) : Math.sin(t * 9) * pxmm * 0.6);
      if (Math.abs(y - yTrace) < Math.max(1, pxmm * 0.25)) { r = g = b = 20; }
      const n = (rnd() - 0.5) * 30;
      data[i] = r * light + n; data[i + 1] = g * light + n; data[i + 2] = b * light + n; data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

test("grid pitch: finds 1 mm on synthetic pink paper at several sizes", () => {
  for (const pxmm of [4.3, 6, 7.9, 10.4]) {
    const g = detectGrid(paper(Math.round(250 * pxmm), Math.round(80 * pxmm), pxmm));
    close(g.mmX, pxmm, pxmm * 0.02, `x at ${pxmm} px/mm`);
    close(g.mmY, pxmm, pxmm * 0.02, `y at ${pxmm} px/mm`);
    assert.ok(g.score > 0.2, `score ${g.score}`);
  }
});

test("grid pitch: only the 5 mm squares visible (blurry photo) still gives px per mm", () => {
  const pxmm = 3.1;
  const g = detectGrid(paper(Math.round(250 * pxmm), Math.round(100 * pxmm), pxmm, { small: false }));
  close(g.mmX, pxmm, pxmm * 0.03, "x");
  close(g.mmY, pxmm, pxmm * 0.03, "y");
});

test("grid pitch: grey photocopy works through darkness", () => {
  const pxmm = 5.5;
  const g = detectGrid(paper(1300, 450, pxmm, { grey: true }));
  close(g.mmX, pxmm, pxmm * 0.02, "x");
});

test("grid pitch: plain noise is not called a grid", () => {
  let s = 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const r = profilePitch(Array.from({ length: 1200 }, () => rnd()));
  assert.ok(r.score < 0.2, `score ${r.score}`);
});

test("interval maths: 25 mm/s and 10 mm/mV", () => {
  const cal = { mmX: 8, mmY: 8, speed: 25, gain: 10 };
  close(pxToMs(5 * 8, cal), 200, 1e-9, "1 big box = 200 ms");
  close(pxToMs(25 * 8, cal), 1000, 1e-9, "5 big boxes = 1 s");
  close(pxToMs(5 * 8, { ...cal, speed: 50 }), 100, 1e-9, "at 50 mm/s a big box is 100 ms");
  close(pxToMv(10 * 8, cal), 1, 1e-9, "10 mm = 1 mV");
  close(pxToMv(10 * 8, { ...cal, gain: 5 }), 2, 1e-9, "half gain: 10 mm = 2 mV");
  close(bazett(400, 1000), 400, 1e-9); close(fridericia(400, 1000), 400, 1e-9);
  close(bazett(360, 640), 450, 1e-9, "QT 360 at RR 640: Bazett 450");
  close(fridericia(360, 640), 360 / 0.8618, 0.5, "Fridericia");
  const r = results({ rr: 800, pr: 160, qrs: 90, qt: 400, mv: 1.234 });
  assert.deepEqual(r, { rate: 75, rr: 800, pr: 160, qrs: 90, qt: 400, qtcB: 447, qtcF: 431, mv: 1.23 });
  assert.equal(results({ qt: 400 }).qtcB, null, "no QTc without RR");
  assert.equal(flag("pr", 220), "high"); assert.equal(flag("rate", 75), "ok"); assert.equal(flag("rate", 48), "low"); assert.equal(flag("qrs", null), null);
  assert.equal(flag("qrs", 110), "ok"); assert.equal(flag("qrs", 115), "high");
  assert.equal(flag("qtc", 449), "ok"); assert.equal(flag("qtc", 450), "men"); assert.equal(flag("qtc", 459), "men"); assert.equal(flag("qtc", 460), "high"); assert.equal(flag("qtc", 340), "low");
});

test("every photo reader string exists in all 7 languages", () => {
  for (const [k, o] of Object.entries(PH)) for (const l of Object.keys(LANGS)) assert.ok(o[l], `PH.${k} missing ${l}`);
});

test("grid phase: finds where the thick lines are", () => {
  const pxmm = 6.2, g = detectGrid(paper(1500, 500, pxmm, { offset: 11 }));
  const d = (((g.x0 - 11) % (5 * pxmm)) + 5 * pxmm) % (5 * pxmm);
  assert.ok(Math.min(d, 5 * pxmm - d) < 1, `x0 ${g.x0}`);
});
