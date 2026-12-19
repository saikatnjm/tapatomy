// taskset -c 0,1 nice -n 19 node --test meds/test/meds.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { DRUGS } from "../data/drugs.mjs";
import * as TERMS from "../src/terms.js";
import { UI, LANGS } from "../src/strings.js";
import { buildIndex, findMedicines, parseStrengths, search, editDistance, tokenize } from "../src/match.js";

const LANG_KEYS = Object.keys(LANGS);
const ix = buildIndex(DRUGS);
const top = (t) => findMedicines(t, ix)[0]?.id;

test("every drug is complete and every code has text", () => {
  const ids = new Set();
  for (const d of DRUGS) {
    assert.ok(/^[a-z0-9-]+$/.test(d.id), d.id);
    assert.ok(!ids.has(d.id), "duplicate " + d.id);
    ids.add(d.id);
    assert.ok(d.n && d.c && d.u.length && d.d.length && d.p && d.r && d.l && Array.isArray(d.x), d.id);
    assert.ok(TERMS.CLASS[d.c], `${d.id} class ${d.c}`);
    for (const u of d.u) assert.ok(TERMS.USE[u], `${d.id} use ${u}`);
    assert.ok(TERMS.PREG[d.p], `${d.id} preg ${d.p}`);
    assert.ok(TERMS.ORGAN[d.r] && TERMS.ORGAN[d.l], `${d.id} organ`);
    for (const x of d.x) assert.ok(TERMS.WARN[x], `${d.id} warn ${x}`);
    assert.equal(new Set(d.x).size, d.x.length, `${d.id} repeats a caution`);
    for (const l of d.d) {
      assert.ok(TERMS.FREQ[l.f], `${d.id} freq ${l.f}`);
      for (const o of l.o || []) assert.ok(TERMS.NOTE[o], `${d.id} note ${o}`);
      if (l.for) assert.ok(d.u.includes(l.for), `${d.id} dose for ${l.for} is not in its uses`);
      for (const a of [l.a, l.m].filter(Boolean)) {
        const words = a.replace(/\b(mg|g|ml|IU|mcg|kg)\b/g, "");
        if (/[a-z]{2,}/i.test(words)) assert.ok(TERMS.AMT[a], `${d.id} amount needs AMT text: ${a}`);
      }
    }
  }
});

test("no unused terms (every word on a card is checked)", () => {
  const used = { CLASS: new Set(), USE: new Set(), FREQ: new Set(), NOTE: new Set(), PREG: new Set(), ORGAN: new Set(), WARN: new Set(), AMT: new Set() };
  for (const d of DRUGS) {
    used.CLASS.add(d.c); d.u.forEach((u) => used.USE.add(u)); used.PREG.add(d.p); used.ORGAN.add(d.r); used.ORGAN.add(d.l); d.x.forEach((x) => used.WARN.add(x));
    for (const l of d.d) { used.FREQ.add(l.f); (l.o || []).forEach((o) => used.NOTE.add(o)); used.AMT.add(l.a); if (l.m) used.AMT.add(l.m); }
  }
  for (const g of Object.keys(used)) for (const k of Object.keys(TERMS[g])) assert.ok(used[g].has(k), `${g}.${k} is not used`);
});

test("all terms and interface strings exist in all 7 languages", () => {
  for (const g of ["CLASS", "USE", "FREQ", "NOTE", "PREG", "ORGAN", "WARN", "AMT"]) {
    for (const [k, v] of Object.entries(TERMS[g])) for (const l of LANG_KEYS) assert.ok(typeof v[l] === "string" && v[l].trim(), `${g}.${k}.${l}`);
  }
  const walk = (o, path) => {
    if (Array.isArray(o)) return o.forEach((x, i) => walk(x, `${path}[${i}]`));
    if ("en" in o) { if (path === "UI.machine") return; for (const l of LANG_KEYS) assert.ok(o[l], `${path}.${l}`); return; }
    for (const [k, v] of Object.entries(o)) walk(v, `${path}.${k}`);
  };
  walk(UI, "UI");
});

test("placeholders survive translation", () => {
  const check = (v, where) => {
    const want = [...(v.en.match(/\{\w+\}/g) || [])].sort().join();
    for (const l of LANG_KEYS) if (v[l]) assert.equal([...(v[l].match(/\{\w+\}/g) || [])].sort().join(), want, `${where}.${l}`);
  };
  for (const [k, v] of Object.entries(UI)) if (v && v.en !== undefined) check(v, k);
});

test("safety text is present", () => {
  assert.match(UI.safety.en, /information only/i);
  assert.match(UI.safety.en, /doctor or pharmacist/i);
  assert.match(UI.childNote.en, /weight/i);
  assert.match(UI.noPills.en, /colour or shape/i);
});

test("edit distance", () => {
  assert.equal(editDistance("paracetamol", "paracetamol"), 0);
  assert.equal(editDistance("metforrnin", "metformin"), 2);
  assert.equal(editDistance("ab", "ba"), 1);
  assert.ok(editDistance("omeprazole", "levofloxacin", 3) > 3);
});

test("tokenize fixes OCR digit slips and splits names from numbers", () => {
  assert.deepEqual(tokenize("Paracetam0l500mg"), ["paracetamol", "mg"]);
  assert.equal(top("Amlodip1ne 5mg"), "amlodipine");
});

test("strengths", () => {
  const L = (t) => parseStrengths(t).map((s) => s.label);
  assert.deepEqual(L("Paracetamol 500 mg"), ["500 mg"]);
  assert.deepEqual(L("Paracetamol 5OOmg"), ["500 mg"]);
  assert.deepEqual(L("500mg + 125mg"), ["500 mg", "125 mg"]);
  assert.deepEqual(L("125 mg/5 ml suspension"), ["125 mg/5 ml"]);
  assert.deepEqual(L("Vitamin D3 40,000 IU"), ["40,000 IU"]);
  assert.deepEqual(L("Levothyroxine 50 mcg, 100 µg"), ["50 mcg", "100 mcg"]);
  assert.deepEqual(L("Clonazepam 0.5 mg"), ["0.5 mg"]);
  assert.deepEqual(L("Clonazepam 0,5 mg"), ["0.5 mg"]);
  assert.deepEqual(L("Bisoprolol 2.5mg"), ["2.5 mg"]);
  assert.deepEqual(L("1 g"), ["1 g"]);
  assert.deepEqual(L("Batch 2025 exp 12/27"), []);
});

test("finds medicines in strip text", () => {
  assert.equal(top("Napa® Paracetamol BP 500 mg Tablet"), "paracetamol");
  assert.equal(top("Napa Extra Paracetam0l 5OOmg + Caffeine 65 mg"), "paracetamol-caffeine");
  assert.equal(top("Esomeprazole Magnesium Trihydrate 20 mg"), "esomeprazole");
  assert.equal(top("Omeprazole 20 mg capsule"), "omeprazole");
  assert.equal(top("Atorvastatin Calcium USP 10 mg"), "atorvastatin");
  assert.equal(findMedicines("Atorvastatin Calcium 10 mg", ix).length, 1, "salt word is not read as calcium");
  assert.equal(top("Amoxicillin 500 mg & Clavulanic Acid 125 mg"), "co-amoxiclav");
  assert.equal(top("Calcium Carbonate 500 mg + Vitamin D3 200 IU"), "calcium-d3");
  assert.equal(top("Metforrnin Hydrochloride 500mg"), "metformin");
  assert.equal(top("Levocetirizine Dihydrochloride 5 mg"), "levocetirizine");
  assert.equal(top("Cetirizine 10 mg"), "cetirizine");
  assert.equal(top("Ciproflaxacin 500 mg"), "ciprofloxacin");
  assert.equal(top("Amlo dipine 5mg"), "amlodipine");
  assert.equal(top("Desloratadine 5 mg"), "desloratadine");
  assert.equal(top("Sulfamethoxazole 800 mg Trimethoprim 160 mg"), "co-trimoxazole");
  assert.equal(top("Frusemide 40 mg"), "furosemide");
  assert.equal(top("ORS Oral Rehydration Salts"), "ors");
  assert.deepEqual(findMedicines("Lorem ipsum dolor sit amet, Beximco Pharmaceuticals Ltd, Dhaka", ix), []);
  const r = findMedicines("Paracetamol 500 mg", ix)[0];
  assert.deepEqual(r.strengths.map((s) => s.label), ["500 mg"]);
});

test("every generic name finds itself, also with one letter wrong", () => {
  for (const d of DRUGS) {
    if (d.k) continue;
    assert.equal(top(`${d.n} 10 mg`), d.id, d.n);
    const n = d.n.replace(/ .*/, "");
    if (n.length >= 8) {
      const typo = n.slice(0, 4) + (n[4] === "x" ? "y" : "x") + n.slice(5) + d.n.slice(n.length);
      assert.equal(top(typo), d.id, typo);
    }
  }
});

test("typed search", () => {
  assert.equal(search("para", ix)[0], "paracetamol");
  assert.equal(search("Metfromin", ix)[0], "metformin");
  assert.equal(search("amoxiclav", ix)[0], "co-amoxiclav");
  assert.ok(search("vitamin d", ix).includes("cholecalciferol"));
  assert.deepEqual(search("a", ix), []);
});

test("a half-read combination is offered after the single medicine", () => {
  const r = findMedicines("Feverex Plus Paracetamol 500 mg + Eafe 65 mg", ix).map((m) => m.id);
  assert.deepEqual(r.slice(0, 2), ["paracetamol", "paracetamol-caffeine"]);
  assert.deepEqual(findMedicines("Paracetamol 500 mg tablet", ix).map((m) => m.id), ["paracetamol"]);
});
