// node --test wound/test/  (run with: taskset -c 0,1 nice -n 19)
import test from "node:test";
import assert from "node:assert/strict";
import { polygonArea, perimeter, lengthWidth, ellipseArea, mmPerPxFromCircle, mmPerPxFromLine, measure, cleanStroke, simplifyClosed, pctChange, toCSV, convexHull } from "../src/geom.js";
import { grow, traceOuter, outlineFromMask } from "../src/edge.js";
import { COINS, coinById } from "../src/coins.js";
import { UI, LANGS } from "../src/strings.js";

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} ≉ ${b} (±${tol})`);
const circle = (cx, cy, r, n) => Array.from({ length: n }, (_, i) => ({ x: cx + r * Math.cos((2 * Math.PI * i) / n), y: cy + r * Math.sin((2 * Math.PI * i) / n) }));
const rot = (pts, a, c = { x: 0, y: 0 }) => pts.map((p) => ({ x: c.x + (p.x - c.x) * Math.cos(a) - (p.y - c.y) * Math.sin(a), y: c.y + (p.x - c.x) * Math.sin(a) + (p.y - c.y) * Math.cos(a) }));

test("shoelace area: square, triangle, both windings", () => {
  const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  assert.equal(polygonArea(sq), 100);
  assert.equal(polygonArea(sq.slice().reverse()), 100);
  assert.equal(polygonArea([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }]), 6);
  // L-shape (concave): 3×3 minus 2×2 = 5
  assert.equal(polygonArea([{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 3 }, { x: 0, y: 3 }]), 5);
  close(polygonArea(circle(0, 0, 50, 720)), Math.PI * 2500, 2500 * 0.001, "720-gon ≈ circle");
});

test("perimeter: square and circle", () => {
  assert.equal(perimeter([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]), 40);
  close(perimeter(circle(5, 5, 20, 1000)), 2 * Math.PI * 20, 0.01);
});

test("length × width: axis-aligned and rotated rectangle, ellipse", () => {
  const rect = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 10 }, { x: 0, y: 10 }];
  // longest distance in a rectangle is the diagonal; width is perpendicular extent to it
  let lw = lengthWidth(rect);
  close(lw.length, Math.hypot(40, 10), 1e-9);
  close(lw.width, (2 * 40 * 10) / Math.hypot(40, 10), 1e-9, "rectangle width across the diagonal");
  // ellipse 30 × 12 semi-axes, rotated 37°: L = 60, W = 24
  const ell = rot(Array.from({ length: 2000 }, (_, i) => ({ x: 30 * Math.cos((2 * Math.PI * i) / 2000), y: 12 * Math.sin((2 * Math.PI * i) / 2000) })), (37 * Math.PI) / 180);
  lw = lengthWidth(ell);
  close(lw.length, 60, 0.01); close(lw.width, 24, 0.01);
  // the drawn width line really is perpendicular to the length line and as long as the width
  const ux = lw.b.x - lw.a.x, uy = lw.b.y - lw.a.y, vx = lw.w2.x - lw.w1.x, vy = lw.w2.y - lw.w1.y;
  close((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy)), 0, 1e-9, "perpendicular");
  close(Math.hypot(vx, vy), lw.width, 1e-9);
  assert.equal(convexHull(ell).length <= ell.length, true);
});

test("ellipse estimate: L×W×π/4, and the rectangle is 4/π larger", () => {
  close(ellipseArea(4, 2), 2 * Math.PI, 1e-12);
  close((4 * 2) / ellipseArea(4, 2), 4 / Math.PI, 1e-12);
  close(4 / Math.PI - 1, 0.2732, 0.0001, "the '27%' in the note");
});

test("calibration maths", () => {
  close(mmPerPxFromCircle(24, 120), 0.1, 1e-12); // 240 px across a 24 mm coin = 10 px/mm
  close(mmPerPxFromLine(50, { x: 0, y: 0 }, { x: 300, y: 400 }), 0.1, 1e-12);
  assert.equal(mmPerPxFromCircle(24, 0), 0);
  assert.equal(mmPerPxFromLine(10, { x: 1, y: 1 }, { x: 1, y: 1 }), 0);
  // a 100×50 px rectangle at 0.1 mm/px is 10 × 5 mm = 0.5 cm²
  const m = measure([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }], 0.1);
  close(m.area, 0.5, 1e-12); close(m.perimeter, 3, 1e-12);
});

test("freehand clean-up keeps the area of a wobbly circle within 1%", () => {
  let s = 3; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5);
  const raw = Array.from({ length: 400 }, (_, i) => { const a = (2 * Math.PI * i) / 400, r = 100 + rnd() * 1.5; return { x: 200 + r * Math.cos(a), y: 200 + r * Math.sin(a) }; });
  const p = cleanStroke(raw, 1);
  assert.ok(p.length >= 20 && p.length < 200, `points kept: ${p.length}`);
  close(polygonArea(p) / (Math.PI * 1e4), 1, 0.01);
  assert.equal(simplifyClosed([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], 0.1).length, 4);
});

test("magic edge: grow + trace finds a soft-edged oval within 2%", () => {
  const w = 300, h = 220, cx = 150, cy = 110, a = 90, b = 55, rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let inside = 0; // 4×4 supersampled coverage, like a real photo edge
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const u = x + (i + 0.5) / 4 - cx, v = y + (j + 0.5) / 4 - cy; if ((u / a) ** 2 + (v / b) ** 2 <= 1) inside++; }
    const t = inside / 16, o = (y * w + x) * 4;
    rgba[o] = 222 * (1 - t) + 165 * t; rgba[o + 1] = 168 * (1 - t) + 38 * t; rgba[o + 2] = 142 * (1 - t) + 44 * t; rgba[o + 3] = 255;
  }
  const mask = grow(rgba, w, h, cx, cy, 40);
  assert.ok(mask);
  const poly = traceOuter(mask, w, h);
  let count = 0; for (const m of mask) count += m;
  assert.equal(polygonArea(poly), count, "pixel-edge outline area = pixel count");
  const p = simplifyClosed(poly, 0.75);
  close(polygonArea(p) / (Math.PI * a * b), 1, 0.02);
  const o = outlineFromMask(mask, w, h);
  close(polygonArea(o) / (Math.PI * a * b), 1, 0.02, "smoothed outline area");
  const trueP = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); // Ramanujan
  close(perimeter(o) / trueP, 1, 0.03, "smoothed outline perimeter");
  assert.ok(o.length < 200, `outline points ${o.length}`);
  assert.equal(grow(rgba, w, h, 5, 5, 40, 0.3), null, "runaway region (background) is refused");
  assert.equal(grow(rgba, w, h, -1, 5), null);
});

test("trace of a region with a hole ignores the hole; single pixel = 1", () => {
  const w = 5, h = 5, m = new Uint8Array(25);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) m[y * 5 + x] = 1;
  m[12] = 0;
  assert.equal(polygonArea(traceOuter(m, w, h)), 25);
  const one = new Uint8Array(9); one[4] = 1;
  assert.equal(polygonArea(traceOuter(one, 3, 3)), 1);
});

test("percent change and CSV", () => {
  assert.equal(pctChange(10, 7.5), -25);
  assert.equal(pctChange(0, 5), null);
  const csv = toCSV([{ a: 'x,"y"', b: 1 }], [{ head: "a", get: (r) => r.a }, { head: "b", get: (r) => r.b }]);
  assert.equal(csv, 'a,b\r\n"x,""y""",1\r\n');
});

test("coin table: sane, sourced, unique, round coins only", () => {
  const ids = new Set();
  for (const c of COINS) {
    assert.ok(!ids.has(c.id), `duplicate ${c.id}`); ids.add(c.id);
    assert.ok(c.d >= 15 && c.d <= 35, `${c.id} diameter ${c.d}`);
    assert.ok(c.src && c.src.length > 5, `${c.id} has a source`);
    assert.ok(c.name.en);
  }
  // spot values from the issuers (ECB, US Mint, Royal Mint, Gazette of India 2019) and catalogues (BD)
  assert.equal(coinById("eur1").d, 23.25); assert.equal(coinById("eur2").d, 25.75);
  assert.equal(coinById("usq").d, 24.26); assert.equal(coinById("gbp10p").d, 24.5);
  assert.equal(coinById("inr1").d, 20); assert.equal(coinById("inr10").d, 27);
  assert.equal(coinById("bdt1").d, 21.5); assert.equal(coinById("bdt2").d, 24);
  assert.equal(coinById("bdt5"), undefined, "10-sided 5 taka left out");
});

test("every UI string exists in all 7 languages", () => {
  const langs = Object.keys(LANGS);
  const check = (o, k) => { for (const l of langs) assert.ok(o[l] && o[l].trim(), `${k}.${l} missing`); };
  for (const [k, v] of Object.entries(UI)) Array.isArray(v) ? v.forEach((x, i) => check(x, `${k}[${i}]`)) : check(v, k);
});

// ---------- burn %TBSA
import { AGES, AGE_VAR, REGIONS, regionPct, totalTbsa, handsFromAreas, tbsaFromHands, nextFraction, handPct } from "../src/burn.js";
import { REGION_NAMES } from "../src/strings.js";

test("Lund and Browder: every age column adds up to 100%", () => {
  const all = Object.fromEntries(REGIONS.map((r) => [r.id, 1]));
  AGES.forEach((_, i) => close(totalTbsa(all, i), 100, 1e-9, `age column ${AGES[i]}`));
  assert.equal(REGIONS.length, 33);
  assert.equal(new Set(REGIONS.map((r) => r.id)).size, REGIONS.length, "unique region ids");
});

test("Lund and Browder: chart values for head, thigh and lower leg", () => {
  // whole head (front + back) is 19% at birth and 7% in an adult; one whole thigh 5.5% → 9.5%; one whole lower leg 5% → 7%
  const whole = (kind, i) => 2 * regionPct(kind, i);
  assert.equal(whole("head", 0), 19); assert.equal(whole("head", 5), 7);
  assert.equal(whole("thigh", 0), 5.5); assert.equal(whole("thigh", 5), 9.5);
  assert.equal(whole("leg", 0), 5); assert.equal(whole("leg", 5), 7);
  assert.deepEqual(AGE_VAR.head, [9.5, 8.5, 6.5, 5.5, 4.5, 3.5]);
  // fixed regions: trunk 13 each side, each arm 2+1.5+1.25 per side = 9.5 total, genitals 1
  assert.equal(regionPct("trunk", 3), 13);
  assert.equal(2 * (regionPct("upperArm", 0) + regionPct("forearm", 0) + regionPct("hand", 0)), 9.5);
  assert.equal(regionPct("genitals", 2), 1);
});

test("burn total: halves, extras, cap at 100", () => {
  const sel = { "front-trunk": 1, "back-trunk": 0.5, "front-hand-r": 0.5 };
  close(totalTbsa(sel, 5), 13 + 6.5 + 0.625, 1e-12);
  close(totalTbsa(sel, 5, 2), 22.125, 1e-12);
  assert.equal(totalTbsa(Object.fromEntries(REGIONS.map((r) => [r.id, 1])), 5, 10), 100);
  assert.equal(nextFraction(0), 0.5); assert.equal(nextFraction(0.5), 1); assert.equal(nextFraction(1), 0);
});

test("hand photo helper: burn ÷ hand area × hand %, independent of scale", () => {
  const hand = polygonArea([{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 180 }, { x: 0, y: 180 }]);
  const burnA = 3.5 * hand;
  close(handsFromAreas(burnA, hand), 3.5, 1e-12);
  close(handsFromAreas(burnA * 4, hand * 4), 3.5, 1e-12, "same at any photo scale");
  assert.deepEqual(AGES.map((_, i) => handPct(i)), [1, 1, 1, 1, 0.8, 0.8], "1% children, 0.8% from 15 y");
  close(tbsaFromHands(3.5, handPct(0)), 3.5, 1e-12);
  close(tbsaFromHands(3.5, 0.8), 2.8, 1e-12);
  assert.equal(handsFromAreas(10, 0), 0);
});

test("region names exist in all 7 languages", () => {
  for (const r of REGIONS) assert.ok(REGION_NAMES[r.kind], r.kind);
  for (const [k, v] of Object.entries(REGION_NAMES)) for (const l of Object.keys(LANGS)) assert.ok(v[l], `${k}.${l}`);
});
