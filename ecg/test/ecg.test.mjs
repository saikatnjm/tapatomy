// Tests for the ECG trainer data and logic.  node --test ecg/test/ecg.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeLead, decodeLead } from "../src/codec.js";
import { labelKeys, makeQuestion, caliper, FILTERS, QUIZ_RHYTHMS, QUIZ_FINDINGS } from "../src/ecg.js";
import { FIND, TEACH, AXIS, UI, LANGS } from "../src/strings.js";
import { intervals } from "../tools/import-ludb.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const INDEX = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "index.json"), "utf8"));

test("codec round-trips any samples, including big jumps and odd lengths", () => {
  for (const n of [1, 2, 3, 4, 5000]) {
    const a = Int16Array.from({ length: n }, (_, i) => Math.round(Math.sin(i / 7) * 400 + (i % 97 === 0 ? 6000 : 0) - 3000));
    assert.deepEqual(decodeLead(encodeLead(a), n), a);
  }
});

test("every record decodes to 12 leads of 5000 samples in a sane range", () => {
  for (const { id } of INDEX) {
    const r = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "rec", `${id}.json`), "utf8"));
    assert.equal(r.leads.length, 12);
    assert.equal(r.fs, 500);
    for (const s of r.sig) {
      const v = decodeLead(s, r.n);
      assert.equal(v.length, 5000);
      const mv = Math.max(...v.map(Math.abs)) * r.unit / 1000;
      assert.ok(mv < 12 && mv > 0.05, `record ${id}: ${mv} mV`);
    }
  }
});

test("Einthoven holds in the stored data (III = II − I, aVR = −(I + II)/2), so lead heights are comparable", () => {
  for (const id of [1, 73, 111, 200]) {
    const r = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "rec", `${id}.json`), "utf8"));
    const L = Object.fromEntries(r.leads.map((l, k) => [l, decodeLead(r.sig[k], r.n)]));
    let e3 = 0, eR = 0;
    for (let t = 0; t < r.n; t++) {
      e3 = Math.max(e3, Math.abs(L.iii[t] - (L.ii[t] - L.i[t])));
      eR = Math.max(eR, Math.abs(L.avr[t] + (L.i[t] + L.ii[t]) / 2));
    }
    // each lead is rounded to 5-count steps: allow 2 steps
    assert.ok(e3 <= 2 && eR <= 2, `record ${id}: III ${e3}, aVR ${eR} steps`);
  }
});

test("all 200 ECGs have a rhythm key and every LUDB label maps to a known finding", () => {
  assert.equal(INDEX.length, 200);
  const unknown = [];
  for (const e of INDEX) {
    const k = labelKeys(e);
    assert.ok(k.rhythm.length >= 1 || e.rhythm.includes("Aberrant conduction"), `record ${e.id} has no rhythm`);
    for (const x of [...k.rhythm, ...k.findings]) if (!FIND[x]) unknown.push(x);
    for (const a of e.axis) assert.ok(AXIS[a], `axis "${a}"`);
  }
  assert.deepEqual(unknown, []);
});

test("README counts: 15 AF, 10 first-degree AV block, 5 complete AV block, 4 LBBB, 4 RBBB", () => {
  const n = (k) => INDEX.filter((e) => { const x = labelKeys(e); return x.rhythm.includes(k) || x.findings.includes(k); }).length;
  assert.equal(n("af"), 15);
  assert.equal(n("avb1"), 10);
  assert.equal(n("avb3"), 5);
  assert.equal(n("lbbb"), 4);
  assert.equal(n("rbbb"), 4);
});

test("measured intervals agree with the labels", () => {
  const med = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s[s.length >> 1]; };
  const by = (k) => INDEX.filter((e) => labelKeys(e).rhythm.includes(k) || labelKeys(e).findings.includes(k)).map((e) => e.m);
  assert.ok(by("sb").every((m) => m.hr < 62), "sinus bradycardia under ~60");
  assert.ok(by("st").every((m) => m.hr > 88), "sinus tachycardia: LUDB cardiologists labelled rates of 90/min and up");
  assert.ok(med(by("avb1").map((m) => m.pr)) > 200, "first-degree AV block: PR over 200 ms");
  assert.ok(med(by("lbbb").map((m) => m.qrs)) >= 120, "LBBB: QRS 120 ms or more");
  assert.ok(med(by("af").map((m) => m.rrCv)) > med(by("sr").map((m) => m.rrCv)) * 3, "AF is irregular");
});

test("interval maths on a synthetic beat train", () => {
  const fs = 500, w = [];
  for (let b = 0; b < 6; b++) { const o = b * 400; w.push(["p", o + 10, o + 30, o + 50], ["qrs", o + 90, o + 100, o + 135], ["t", o + 200, o + 240, o + 290]); }
  const m = intervals(w, fs);
  assert.equal(m.hr, 75); // RR 800 ms
  assert.equal(m.pr, 160); // 80 samples
  assert.equal(m.qrs, 90); // 45 samples
  assert.equal(m.qt, 400); // 200 samples
  assert.equal(m.qtc, Math.round(400 / Math.sqrt(0.8)));
});

test("quiz questions have exactly one right option that the ECG really has", () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 400; i++) {
    const kind = i % 2 ? "rhythm" : "finding";
    const q = makeQuestion(INDEX, kind, rand);
    assert.ok(q);
    const k = labelKeys(INDEX.find((e) => e.id === q.id));
    const has = (x) => k.rhythm.includes(x) || k.findings.includes(x);
    assert.ok(has(q.answer));
    assert.equal(q.options.filter(has).length, 1, `question ${JSON.stringify(q)}`);
    assert.equal(new Set(q.options).size, q.options.length);
    assert.ok(q.options.every((o) => (kind === "rhythm" ? QUIZ_RHYTHMS : QUIZ_FINDINGS).includes(o)));
  }
});

test("calipers: 1 big square (5 mm at 25 mm/s) = 200 ms = 300/min", () => {
  assert.deepEqual(caliper({ t: 1, v: 0 }, { t: 1.2, v: 1 }), { ms: 200, mv: 1, rate: 300 });
});

test("every finding, filter and UI string exists in all 7 languages", () => {
  for (const o of [...Object.values(FIND), ...Object.values(AXIS)]) for (const l of Object.keys(LANGS)) assert.ok(o[l], `${o.en} missing ${l}`);
  for (const k of FILTERS) assert.ok(FIND[k]);
  for (const [k, o] of Object.entries(UI)) if (!["credits", "enOnly", "machine"].includes(k)) for (const l of Object.keys(LANGS)) assert.ok(o[l], `UI.${k} missing ${l}`);
  for (const o of Object.values(TEACH)) assert.ok(o.en && o.bn);
});
