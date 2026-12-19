// node --test scan/test/photo.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { fitSize, homography, applyH, convexQuad, quadSize, warp, rotCW, flipX, calibrate, length, lineAngle, ratio, lut, adjust, DEFAULT_WIN } from "../src/photomath.js";

const P = (x, y) => ({ x, y });
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("downscale keeps aspect and never upscales", () => {
  assert.deepEqual(fitSize(4000, 3000), { w: 2500, h: 1875, scale: 0.625 });
  assert.deepEqual(fitSize(1200, 900), { w: 1200, h: 900, scale: 1 });
  assert.equal(fitSize(3024, 4032).h, 2500);
});

test("homography maps the 4 corners exactly and keeps lines straight", () => {
  const src = [P(0, 0), P(100, 0), P(100, 50), P(0, 50)];
  const dst = [P(12, 7), P(190, 30), P(170, 160), P(20, 140)];
  const H = homography(src, dst);
  src.forEach((p, i) => { const q = applyH(H, p); near(q.x, dst[i].x, 1e-6); near(q.y, dst[i].y, 1e-6); });
  // the midpoint of a straight edge stays on the mapped edge (collinear)
  const a = applyH(H, P(0, 0)), b = applyH(H, P(100, 0)), m = applyH(H, P(50, 0));
  near((b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x), 0, 1e-6);
  // identity
  const I = homography(src, src);
  near(applyH(I, P(33, 21)).x, 33); near(applyH(I, P(33, 21)).y, 21);
  // degenerate (three points on a line) gives null
  assert.equal(homography([P(0, 0), P(1, 0), P(2, 0), P(3, 0)], dst), null);
});

test("convex quad check and straightened size", () => {
  assert.ok(convexQuad([P(0, 0), P(10, 0), P(10, 10), P(0, 10)]));
  assert.ok(!convexQuad([P(0, 0), P(10, 10), P(10, 0), P(0, 10)])); // crossed corners
  assert.deepEqual(quadSize([P(0, 0), P(200, 10), P(190, 110), P(5, 100)]).w, 200);
  assert.equal(quadSize([P(0, 0), P(8000, 0), P(8000, 4000), P(0, 4000)]).w, 2500);
});

test("warp straightens a tilted square back to a square", () => {
  // 40×40 image: white square with corners at a perspective-tilted quad on black
  const W = 40, src = new Uint8ClampedArray(W * W * 4);
  const quad = [P(8, 6), P(32, 10), P(30, 34), P(6, 30)];
  const H = homography([P(0, 0), P(1, 0), P(1, 1), P(0, 1)], quad);
  const Hi = homography(quad, [P(0, 0), P(1, 0), P(1, 1), P(0, 1)]);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = applyH(Hi, P(x + 0.5, y + 0.5));
    const v = u.x > 0 && u.x < 1 && u.y > 0 && u.y < 1 ? (u.x < 0.5 ? 255 : 100) : 0; // left half bright, right half grey
    src.set([v, v, v, 255], (y * W + x) * 4);
  }
  assert.ok(H);
  const out = warp(src, W, W, quad, 20, 20);
  const at = (x, y) => out[(y * 20 + x) * 4];
  assert.ok(at(4, 10) > 200, "left half bright");
  assert.ok(at(15, 10) > 70 && at(15, 10) < 130, "right half grey");
  assert.ok(at(10, 2) > 60 && at(10, 17) > 60, "no black border left inside");
});

test("rotate and flip move points with the image", () => {
  assert.deepEqual(rotCW(P(10, 2), 100, 50), P(48, 10));
  // four turns come back to the start
  let p = P(13, 7), w = 100, h = 50;
  for (let i = 0; i < 4; i++) { p = rotCW(p, w, h); [w, h] = [h, w]; }
  assert.deepEqual(p, P(13, 7));
  assert.deepEqual(flipX(P(10, 5), 100), P(90, 5));
});

test("calibration: known length gives mm per pixel; lengths use it, else pixels", () => {
  const k = calibrate(200, 50); // a 50 mm scale bar drawn over 200 px
  near(k, 0.25);
  assert.deepEqual(length(P(0, 0), P(300, 400), k), { v: 125, unit: "mm" });
  assert.deepEqual(length(P(0, 0), P(300, 400), null), { v: 500, unit: "px" });
  assert.equal(calibrate(200, 0), null);
  assert.equal(calibrate(2, 10), null); // line too short to trust
  assert.equal(calibrate(200, NaN), null);
});

test("two-line angle is the acute angle, direction does not matter", () => {
  near(lineAngle(P(0, 0), P(10, 0), P(0, 0), P(0, 10)), 90);
  near(lineAngle(P(0, 0), P(10, 0), P(0, 0), P(10, 10)), 45);
  near(lineAngle(P(10, 0), P(0, 0), P(0, 0), P(10, 10)), 45); // reversed line
  near(lineAngle(P(0, 0), P(10, 0), P(0, 0), P(-10, 10)), 45); // 135° → 45°
  near(lineAngle(P(0, 0), P(10, 0), P(5, 5), P(15, 5)), 0); // parallel
  const t = Math.tan(20 * Math.PI / 180) * 100; // Cobb-style: endplates tilted +12° and −8°
  near(lineAngle(P(0, 0), P(100, Math.tan(12 * Math.PI / 180) * 100), P(0, 0), P(100, -Math.tan(8 * Math.PI / 180) * 100)), 20, 1e-9);
  assert.ok(t > 0);
});

test("ratio of two lengths (e.g. cardiothoracic)", () => {
  near(ratio(P(0, 0), P(140, 0), P(0, 0), P(300, 0)), 140 / 300);
  near(ratio(P(0, 0), P(3, 4), P(0, 0), P(0, 10)), 0.5);
  assert.equal(ratio(P(0, 0), P(1, 1), P(2, 2), P(2, 2)), null);
});

test("window/level lookup and pixel adjustments", () => {
  const id = lut(DEFAULT_WIN);
  assert.equal(id[0], 0); assert.equal(id[128], 128); assert.equal(id[255], 255);
  const narrow = lut({ c: 100, w: 50 });
  assert.equal(narrow[70], 0); assert.equal(narrow[130], 255); near(narrow[100], 128, 1);
  assert.equal(lut(DEFAULT_WIN, true)[0], 255);
  const px = new Uint8ClampedArray([200, 100, 50, 255]);
  const g = adjust(px, 1, 1, { gray: true });
  assert.equal(g[0], g[1]); assert.equal(g[1], g[2]); near(g[0], (200 * 77 + 100 * 150 + 50 * 29) >> 8, 0.5);
  assert.deepEqual([...adjust(px, 1, 1, { invert: true })], [55, 155, 205, 255]);
  // sharpen raises a bright dot against its neighbours, keeps flat areas flat
  const W = 5, img = new Uint8ClampedArray(W * W * 4).fill(100);
  img.set([150, 150, 150], (2 * W + 2) * 4);
  const s = adjust(img, W, W, { sharpen: true });
  assert.ok(s[(2 * W + 2) * 4] > 150);
  assert.equal(s[(0 * W + 0) * 4], 100);
});
