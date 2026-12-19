// node --test labs/test/   (no dependencies; run with: taskset -c 0,1 nice -n 19 node --test labs/test/)
// Covers: number/range parsing as printed on Bangladeshi reports, unit conversions, classification with the person's
// own range vs the typical fallback, fixed cut-offs (diabetes, lipids, eGFR), red-flag thresholds, derived values,
// the dengue serology patterns, the report data model, and that every text exists in English and Bangla.
import test from "node:test";
import assert from "node:assert/strict";
import { TESTS, BYID, PANELS, BAND, SOURCES, DENGUE, DENGUE_INFO, panelTests, denguePattern } from "../src/tests.js";
import { parseNum, parseRange, parseValue, toBase, fromBase, evaluate, derived, ckdEpi2021, normalizeReport, sortResults, search, typical, rangeText } from "../src/engine.js";
import { UI, LANGS, keyOf, tr } from "../src/strings.js";

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);
const ev = (id, val, extra = {}, p = { sex: "m", age: 40 }) => evaluate(id, { val: String(val), ...extra }, p);
const lvls = (r) => r.flags.map((f) => f.lvl);

test("numbers as people type them", () => {
  assert.equal(parseNum("12.5"), 12.5);
  assert.equal(parseNum("১২.৫"), 12.5);
  assert.equal(parseNum("1,50,000"), 150000); // Indian grouping
  assert.equal(parseNum("১,৫০,০০০"), 150000);
  assert.equal(parseNum("4,500"), 4500);
  assert.equal(parseNum("150,000.5"), 150000.5);
  assert.equal(parseNum("12,5"), 12.5); // decimal comma (es/pt/fr/ru/tr)
  assert.ok(Number.isNaN(parseNum("")));
  assert.ok(Number.isNaN(parseNum("abc")));
});

test("reference ranges as printed", () => {
  assert.deepEqual(parseRange("13-17"), [13, 17]);
  assert.deepEqual(parseRange("13 – 17"), [13, 17]);
  assert.deepEqual(parseRange("0.7 to 1.3"), [0.7, 1.3]);
  assert.deepEqual(parseRange("১,৫০,০০০ - ৪,৫০,০০০"), [150000, 450000]);
  assert.deepEqual(parseRange("<200"), [null, 200]);
  assert.deepEqual(parseRange("<=40"), [null, 40]);
  assert.deepEqual(parseRange("up to 40"), [null, 40]);
  assert.deepEqual(parseRange(">40"), [40, null]);
  assert.deepEqual(parseRange(">= 50"), [50, null]);
  assert.deepEqual(parseRange("17-13"), [13, 17]);
  assert.equal(parseRange(""), null);
  assert.equal(parseRange("normal"), null);
});

test("microscopy counts printed as ranges take the higher end", () => {
  assert.equal(parseValue(BYID.u_pus, "8-10"), 10);
  assert.equal(parseValue(BYID.u_pus, "plenty"), 100);
  assert.equal(parseValue(BYID.u_pus, "2"), 2);
  assert.equal(ev("u_pus", "8-10").status, "high");
  assert.equal(ev("u_pus", "2-4").status, "normal");
});

test("unit conversions", () => {
  const T = BYID;
  close(toBase(T.fbs, 126, 1), 7.0, 0.001, "glucose 126 mg/dL → mmol/L");
  close(fromBase(T.fbs, 7.0, 1), 126, 0.001, "glucose 7.0 mmol/L → mg/dL");
  close(toBase(T.creat, 88.42, 1), 1.0, 1e-9, "creatinine µmol/L");
  close(toBase(T.hba1c, 48, 1), 6.54, 0.02, "HbA1c 48 mmol/mol ≈ 6.5 %");
  close(toBase(T.hba1c, 42, 1), 5.99, 0.02, "HbA1c 42 mmol/mol ≈ 6.0 %");
  close(fromBase(T.hba1c, 6.5, 1), 47.5, 0.1, "6.5 % → mmol/mol");
  assert.equal(toBase(T.plt, 1.5, 2), 150000); // lakh → /cumm
  assert.equal(toBase(T.plt, 150, 1), 150000); // ×10⁹/L → /cumm
  close(toBase(T.tc, 5.17, 1), 200, 0.1, "cholesterol mmol/L");
  close(toBase(T.tg, 1.69, 1), 149.7, 0.1, "triglycerides mmol/L");
  close(toBase(T.urea, 5, 1), 30.03, 0.01, "urea mmol/L → mg/dL");
  close(toBase(T.bun, 5, 1), 14.0, 0.01, "BUN mmol/L → mg/dL");
  close(toBase(T.tbil, 17.1, 1), 1.0, 1e-9, "bilirubin µmol/L");
  close(toBase(T.uric, 416, 1), 6.99, 0.01, "uric acid µmol/L");
  close(toBase(T.vitd, 50, 1), 20.03, 0.01, "vitamin D nmol/L");
  close(toBase(T.ft4, 12.87, 1), 1.0, 1e-9, "FT4 pmol/L");
  assert.equal(toBase(T.hb, 120, 1), 12); // g/L
  assert.equal(toBase(T.crp, 1.2, 1), 12); // mg/dL → mg/L
});

test("the person's own range wins over the typical fallback, in their unit", () => {
  assert.equal(ev("alt", 45).status, "high");
  assert.equal(ev("alt", 45).from, "typical");
  const own = ev("alt", 45, { range: "<=50" });
  assert.equal(own.status, "normal");
  assert.equal(own.from, "report");
  assert.equal(ev("tsh", 4.2, { range: "0.27-4.2" }).status, "normal");
  // range typed in the same unit as the value (µmol/L)
  assert.equal(ev("creat", 120, { u: 1, range: "62-106" }).status, "high");
  assert.equal(ev("creat", 100, { u: 1, range: "62-106" }).status, "normal");
  // platelets in lakh with a lakh range
  assert.equal(ev("plt", 1.2, { u: 2, range: "1.5-4.5" }).status, "low");
});

test("typical ranges depend on sex, age and pregnancy; children get no adult fallback", () => {
  assert.equal(ev("hb", 12.5, {}, { sex: "m", age: 30 }).status, "low");
  assert.equal(ev("hb", 12.5, {}, { sex: "f", age: 30 }).status, "normal");
  assert.equal(ev("hb", 11.5, {}, { sex: "f", age: 30, preg: true }).status, "normal");
  assert.equal(ev("hb", 11.2, {}, { sex: "m", age: 3 }).status, "normal"); // WHO 24–59 months ≥ 11
  assert.equal(ev("hb", 11.2, {}, { sex: "m", age: 8 }).status, "low"); // WHO 5–11 y ≥ 11.5
  assert.equal(ev("creat", 0.5, {}, { sex: "m", age: 8 }).from, null); // no adult range for a child
  assert.equal(ev("creat", 0.5, {}, { sex: "m", age: 8 }).status, null);
  assert.equal(ev("creat", 0.5, { range: "0.3-0.7" }, { sex: "m", age: 8 }).status, "normal");
  assert.deepEqual(typical(BYID.esr, { sex: "f", age: 60 }), [0, 35]); // (age + 10) / 2
  assert.deepEqual(typical(BYID.esr, { sex: "m", age: 20 }), [0, 15]);
  assert.equal(typical(BYID.tsh, { sex: "f", age: 28, preg: true }), null); // pregnancy ranges differ
  assert.equal(rangeText(BYID.plt, typical(BYID.plt, {}), 2), "1.5–4.5");
});

test("diabetes cut-offs (WHO / ADA) apply whatever range the lab prints", () => {
  assert.equal(ev("fbs", 7.0).band.key, "diabetes");
  assert.equal(ev("fbs", 126, { u: 1 }).band.key, "diabetes");
  assert.equal(ev("fbs", 6.3).band.key, "ifg");
  assert.equal(ev("fbs", 6.3).status, "border");
  assert.equal(ev("fbs", 5.2).status, "normal");
  assert.equal(ev("fbs", 7.4, { range: "3.5-8" }).band.key, "diabetes");
  assert.equal(ev("fbs", 7.4, { range: "3.5-8" }).status, "high");
  assert.equal(ev("ppbs", 8.0).band.key, "igt");
  assert.equal(ev("ppbs", 11.1).band.key, "dm2h");
  assert.equal(ev("rbs", 12).band.key, "dmSymptoms");
  assert.equal(ev("hba1c", 6.5).band.key, "diabetes");
  assert.equal(ev("hba1c", 5.7).band.key, "prediabetes");
  assert.equal(ev("hba1c", 5.6).band, null);
  assert.equal(ev("hba1c", 48, { u: 1 }).band.key, "diabetes");
});

test("lipid, eGFR and vitamin D categories", () => {
  assert.equal(ev("ldl", 165).band.key, "high");
  assert.equal(ev("ldl", 120).band.key, "nearOptimal");
  assert.equal(ev("ldl", 120).status, "normal");
  assert.equal(ev("tg", 210).band.key, "high");
  assert.equal(ev("hdl", 45, {}, { sex: "f", age: 40 }).status, "low");
  assert.equal(ev("hdl", 45, {}, { sex: "m", age: 40 }).status, "normal");
  assert.equal(ev("egfr", 95).band.key, "g1");
  assert.equal(ev("egfr", 72).band.key, "g2");
  assert.equal(ev("egfr", 72).status, "border");
  assert.equal(ev("egfr", 50).band.key, "g3a");
  assert.equal(ev("egfr", 35).band.key, "g3b");
  assert.equal(ev("egfr", 20).band.key, "g4");
  assert.equal(ev("egfr", 10).band.key, "g5");
  assert.equal(ev("vitd", 10).band.key, "vdDef");
  assert.equal(ev("vitd", 15).band.key, "vdInsuff");
  assert.equal(ev("vitd", 25).band.key, "vdOk");
  assert.equal(ev("vitd", 40).status, "normal"); // bands decide
  assert.equal(ev("vitd", 60).band.key, "vdHigh");
  assert.equal(ev("vitd", 120).band.key, "vdVeryHigh");
  assert.equal(ev("vitd", 75, { u: 1 }).band.key, "vdOk"); // 75 nmol/L ≈ 30 ng/mL
});

test("red flags: values that need a doctor today", () => {
  assert.deepEqual(lvls(ev("hb", 6.8)), ["urgent"]);
  assert.deepEqual(lvls(ev("hb", 7.5)), ["soon"]);
  assert.deepEqual(lvls(ev("hb", 9)), []);
  assert.deepEqual(lvls(ev("k", 6.0)), ["urgent"]);
  assert.deepEqual(lvls(ev("k", 5.6)), ["soon"]);
  assert.deepEqual(lvls(ev("k", 5.0)), []);
  assert.deepEqual(lvls(ev("k", 2.4)), ["urgent"]);
  assert.deepEqual(lvls(ev("k", 2.8)), ["soon"]);
  assert.deepEqual(lvls(ev("na", 124)), ["urgent"]);
  assert.deepEqual(lvls(ev("na", 156)), ["urgent"]);
  assert.deepEqual(lvls(ev("na", 132)), []);
  assert.deepEqual(lvls(ev("plt", 15000)), ["urgent"]);
  assert.deepEqual(lvls(ev("plt", 0.4, { u: 2 })), ["soon"]); // 40,000
  assert.deepEqual(lvls(ev("plt", 90, { u: 1 })), ["soon"]); // 90,000
  assert.deepEqual(lvls(ev("plt", 160000)), []);
  assert.deepEqual(lvls(ev("wbc", 1500)), ["urgent"]);
  assert.deepEqual(lvls(ev("wbc", 35, { u: 1 })), ["urgent"]);
  assert.deepEqual(lvls(ev("fbs", 2.8)), ["urgent"]);
  assert.deepEqual(lvls(ev("fbs", 60, { u: 1 })), ["soon"]); // 60 mg/dL ≈ 3.3 mmol/L
  assert.deepEqual(lvls(ev("rbs", 320, { u: 1 })), ["urgent"]); // ≈ 17.8 mmol/L
  assert.deepEqual(lvls(ev("alt", 420)), ["urgent"]); // ≥ 10 × ULN (41)
  assert.deepEqual(lvls(ev("alt", 220)), ["soon"]); // ≥ 5 × ULN
  assert.deepEqual(lvls(ev("alt", 220, { range: "<=50" })), []); // multiples use the report's own limit
  assert.deepEqual(lvls(ev("creat", 3.2)), ["urgent"]);
  assert.deepEqual(lvls(ev("egfr", 12)), ["urgent"]);
  assert.deepEqual(lvls(ev("tg", 1100)), ["urgent"]);
  assert.deepEqual(lvls(ev("tsh", 12)), ["soon"]);
  assert.deepEqual(lvls(evaluate("u_prot", { q: "2+" }, {})), ["soon"]);
  assert.equal(evaluate("u_prot", { q: "neg" }, {}).status, "normal");
  assert.equal(evaluate("u_prot", { q: "tr" }, {}).status, "border");
});

test("fact-check fixes (labs/FACTCHECK.md)", () => {
  // E1: glucose typed in mg/dL lands on the published cut-offs
  assert.equal(ev("fbs", 126, { u: 1 }).band.key, "diabetes");
  assert.equal(ev("ppbs", 140, { u: 1 }).band.key, "igt");
  assert.deepEqual(lvls(ev("fbs", 70, { u: 1 })), []);
  assert.deepEqual(lvls(ev("rbs", 300, { u: 1 })), ["urgent"]);
  assert.equal(ev("fbs", 108, { u: 1 }).status, "normal");
  // E3: gestational diabetes cut-offs in pregnancy (WHO 2013)
  const preg = { sex: "f", age: 28, preg: true };
  assert.equal(ev("fbs", 5.3, {}, preg).band.key, "gdm");
  assert.equal(ev("fbs", 5.3, {}, preg).status, "high");
  assert.equal(ev("fbs", 7.2, {}, preg).band.key, "dmPreg");
  assert.equal(ev("ppbs", 9.0, {}, preg).band.key, "gdm");
  assert.equal(ev("fbs", 4.6, {}, preg).status, "normal");
  // S4, S5: potassium ≥ 6.5 and moderate sodium
  assert.match(ev("k", 6.6).flags[0].text.en, /emergency department now/);
  assert.deepEqual(lvls(ev("na", 127)), ["soon"]);
  assert.deepEqual(lvls(ev("na", 152)), ["soon"]);
  // S7, S12: no adult creatinine range and no calculated eGFR in pregnancy
  assert.equal(ev("creat", 1.0, {}, preg).status, null);
  assert.equal(derived({ creat: { val: "1.0" } }, preg).egfr, undefined);
  // S8, M8: IgG-only is not reassuring; equivocal IgG counts
  assert.equal(DENGUE.iggOnly.lvl, "border");
  assert.equal(denguePattern({ igg: "eqv" }), "equivocal");
  assert.equal(denguePattern({ ns1: "neg", igg: "eqv" }), "allNeg");
  // S11: lipids typed in mmol/L use the published mmol/L cut-offs
  assert.equal(ev("ldl", 4.9, { u: 1 }).band.key, "veryHigh");
  assert.deepEqual(lvls(ev("ldl", 4.9, { u: 1 })), ["soon"]);
  assert.equal(ev("ldl", 4.1, { u: 1 }).band.key, "high");
  assert.equal(ev("tc", 6.2, { u: 1 }).band.key, "high");
  assert.deepEqual(lvls(ev("tg", 5.6, { u: 1 })), ["soon"]);
  assert.deepEqual(lvls(ev("tg", 11.3, { u: 1 })), ["urgent"]);
  assert.equal(ev("hdl", 1.0, { u: 1 }).status, "normal");
  assert.equal(ev("hdl", 0.9, { u: 1 }).status, "low");
  // M1: just above the typical limit but below the first cut-off is not "high"
  assert.equal(ev("hba1c", 38, { u: 1 }).status, "normal");
  // M4, M5, M6
  assert.equal(ev("eos", 0).status, "normal");
  assert.equal(ev("esr", 40, {}, preg).status, null);
  assert.deepEqual(lvls(ev("wbc", 32000, {}, { sex: "m", age: 0.01 })), []);
});

test("CKD-EPI 2021 eGFR from creatinine (values from the published equation)", () => {
  close(ckdEpi2021(1.0, 50, "m"), 91.69, 0.01, "male 50y Scr 1.0");
  close(ckdEpi2021(1.0, 50, "f"), 68.63, 0.01, "female 50y Scr 1.0");
  close(ckdEpi2021(0.6, 30, "f"), 123.76, 0.01, "female 30y Scr 0.6");
  close(ckdEpi2021(2.0, 70, "m"), 35.24, 0.01, "male 70y Scr 2.0");
  const d = derived({ creat: { val: "177", u: 1 } }, { sex: "m", age: 70 }); // 177 µmol/L ≈ 2.0 mg/dL
  close(d.egfr.value, 35.2, 0.2, "derived eGFR");
  assert.equal(d.egfr.eval.band.key, "g3b");
  assert.equal(derived({ creat: { val: "1.0" } }, { sex: "m", age: 12 }).egfr, undefined); // adults only
});

test("absolute neutrophil count and dengue serology", () => {
  const d = derived({ wbc: { val: "2000" }, neut: { val: "20" } }, {});
  assert.equal(d.anc.value, 400);
  assert.equal(d.anc.lvl, "urgent");
  assert.equal(derived({ wbc: { val: "6.0", u: 1 }, neut: { val: "60" } }, {}).anc.lvl, null);
  assert.equal(denguePattern({ ns1: "pos" }), "ns1Pos");
  assert.equal(denguePattern({ ns1: "pos", igg: "pos" }), "ns1PosIggPos");
  assert.equal(denguePattern({ igm: "pos" }), "igmPos");
  assert.equal(denguePattern({ igm: "pos", igg: "pos" }), "igmIggPos");
  assert.equal(denguePattern({ igg: "pos" }), "iggOnly");
  assert.equal(denguePattern({ ns1: "neg", igm: "neg" }), "allNeg");
  assert.equal(denguePattern({ ns1: "eqv" }), "equivocal");
  assert.equal(denguePattern({}), null);
  assert.equal(derived({ ns1: { q: "pos" } }, {}).dengue, "ns1Pos");
});

test("report data model: storage/OCR input is validated", () => {
  const r = normalizeReport({ profile: { sex: "f", age: "34", preg: true }, items: [
    { id: "hb", val: "11.2", u: 9, range: "12-15", src: "ocr", conf: 0.8 }, { id: "hb", val: "dupe" }, { id: "nope", val: "1" },
    { id: "ns1", q: "pos" }, { id: "igm", q: "maybe" },
  ] });
  assert.deepEqual(r.profile, { sex: "f", age: 34, preg: true });
  assert.equal(r.items.length, 3);
  assert.equal(r.items[0].u, 1); // clamped to a real unit
  assert.equal(r.items[0].src, "ocr");
  assert.equal(r.items[0].conf, 0.8);
  assert.equal(r.items[1].q, "pos");
  assert.equal(r.items[2].q, "");
  assert.deepEqual(normalizeReport(null), { v: 1, profile: { sex: "m", age: null, preg: false }, items: [] });
  assert.equal(normalizeReport({ profile: { sex: "m", preg: true } }).profile.preg, false);
});

test("results sort the most important first", () => {
  const rows = [["alb", "4.0"], ["hb", "6.5"], ["alt", "60"], ["plt", "90000"]].map(([id, v]) => ({ id, res: ev(id, v) }));
  assert.deepEqual(sortResults(rows).map((r) => r.id), ["hb", "plt", "alt", "alb"]);
});

test("search finds tests by name, alias and Bangla", () => {
  assert.equal(search("sgpt")[0], "alt");
  assert.equal(search("creat")[0], "creat");
  assert.ok(search("ক্রিয়েটিনিন").includes("creat"));
  assert.ok(search("platelet").includes("plt"));
  assert.ok(search("hba1c").includes("hba1c"));
  assert.deepEqual(search(""), []);
});

test("every test is complete in English and Bangla, sourced, and consistent", () => {
  const ids = new Set();
  const both = (o, where) => assert.ok(o && o.en && o.bn, `${where} needs en and bn`);
  for (const t of TESTS) {
    assert.ok(!ids.has(t.id), `duplicate ${t.id}`); ids.add(t.id);
    both(t.name, `${t.id}.name`); both(t.what, `${t.id}.what`); both(t.doctor, `${t.id}.doctor`);
    for (const k of ["low", "high", "note"]) if (t[k]) both(t[k], `${t.id}.${k}`);
    assert.ok(t.low || t.high, `${t.id} explains low or high`);
    assert.ok(t.src.length && t.src.every((k) => SOURCES[k]), `${t.id} sources`);
    assert.ok(t.panels.every((p) => PANELS.some((x) => x.id === p)), `${t.id} panels`);
    if (t.kind === "qual") { assert.ok(t.options.length >= 2); for (const o of t.options) both(o.label, `${t.id} option`); }
    else {
      assert.ok(t.units.length && t.units[0].f === 1 && !t.units[0].o, `${t.id} base unit first`);
      for (const p of [{ sex: "m", age: 40 }, { sex: "f", age: 40 }, { sex: "f", age: 28, preg: true }, { sex: "m", age: 6 }]) {
        const r = typical(t, p);
        if (r) assert.ok(r.length === 2 && (r[0] == null || r[1] == null || r[0] < r[1]), `${t.id} range`);
      }
    }
    for (const b of t.bands || []) assert.ok(BAND[b.key]?.en && BAND[b.key]?.bn, `${t.id} band ${b.key}`);
    for (const v of [0.01, 1, 5, 50, 500, 50000]) for (const f of (t.flags ? t.flags(v, { sex: "m", age: 40 }, [0, 40]) : [])) both(f.text, `${t.id} flag`);
    if (t.kind === "qual" && t.flags) for (const o of t.options) for (const f of t.flags(o.v, {})) both(f.text, `${t.id} flag`);
  }
  for (const p of PANELS) { both(p.name, `panel ${p.id}`); assert.ok(panelTests(p.id).length, p.id); }
  for (const d of Object.values(DENGUE)) both(d.text, "dengue pattern");
  for (const [k, v] of Object.entries(DENGUE_INFO)) (Array.isArray(v) ? v : [v]).forEach((x) => both(x, `DENGUE_INFO.${k}`));
});

test("interface text exists in all 7 languages", () => {
  const walk = (o, path) => {
    if (o && typeof o.en === "string") { if (o.en) for (const l of Object.keys(LANGS)) assert.ok(o[l], `${path} ${l}`); return; }
    for (const [k, v] of Object.entries(o)) if (v && typeof v === "object") walk(v, `${path}.${k}`);
  };
  walk(UI, "UI");
  // dictionary lookup with numbers kept in place
  assert.equal(keyOf("Below 1 lakh at 3.5"), "Below {0} lakh at {1}");
  assert.equal(tr({ en: "Below 1 lakh." }, "es", { "Below {0} lakh.": "Menos de {0} lakh." }), "Menos de 1 lakh.");
  assert.equal(tr(UI.attention, "en", {}, { n: 3 }), "3 need attention");
});
