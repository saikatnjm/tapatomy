// node --test test/   (no dependencies)
// Expected values were computed independently (Python re-implementation of each published formula)
// or taken from published scoring rules; growth z-scores are checked against WHO Anthro output.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CALCS, ckdEpi2021, cockcroftGault, schwartzBedside, mosteller, bmi, meldNa, news2, qtc, hollidaySegar, pregnancyDates, localToday } from "../src/calcs.js";
import { growth, percentile, muac } from "../src/growth.js";
const W = JSON.parse(fs.readFileSync(new URL("../data/who-growth.json", import.meta.url), "utf8"));

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);
const C = Object.fromEntries(CALCS.map((c) => [c.id, c]));

test("every calculator has bilingual text and at least one reference", () => {
  for (const c of CALCS) {
    assert.ok(c.title.en && c.title.bn && c.desc.en && c.desc.bn, c.id);
    assert.ok(c.refs.length >= 1, c.id);
    for (const i of c.inputs) assert.ok(i.label.en && i.label.bn, `${c.id}.${i.id}`);
  }
  assert.equal(new Set(CALCS.map((c) => c.id)).size, CALCS.length, "unique ids");
});

test("CKD-EPI 2021", () => {
  close(ckdEpi2021(1.0, 50, "m"), 91.69, 0.01, "male 50y Scr 1.0");
  close(ckdEpi2021(1.0, 50, "f"), 68.63, 0.01, "female 50y Scr 1.0");
  close(ckdEpi2021(0.6, 30, "f"), 123.76, 0.01, "female 30y Scr 0.6");
  close(ckdEpi2021(2.0, 70, "m"), 35.24, 0.01, "male 70y Scr 2.0");
  assert.match(C.egfr.calc({ scr: 2.0, age: 70, sex: "m" }).band.en, /^G3b/);
});

test("Cockcroft-Gault, Schwartz, BSA, BMI", () => {
  close(cockcroftGault(60, 70, 1.2, "m"), 64.81, 0.01, "CG male");
  close(cockcroftGault(60, 70, 1.2, "f"), 55.09, 0.01, "CG female");
  close(schwartzBedside(120, 0.5), 99.12, 0.01, "Schwartz");
  close(mosteller(170, 70), 1.818, 0.001, "Mosteller");
  close(bmi(70, 170), 24.22, 0.01, "BMI");
  assert.equal(C.bmi.calc({ wt: 70, ht: 170 }).extra[0].en.includes("increased risk"), true, "Asian cut-off 23");
});

test("MELD-Na (OPTN 2016 rules)", () => {
  assert.equal(meldNa(3, 1.8, 1.5, 130, false), 25);
  assert.equal(meldNa(1, 1, 1, 137, false), 6);
  assert.equal(meldNa(10, 3, 5, 120, false), 40, "creatinine capped at 4, Na floor 125, max 40");
  assert.equal(meldNa(3, 1.8, 0.8, 130, true), meldNa(3, 1.8, 4, 130, false), "dialysis sets Cr = 4");
});

test("NEWS2 bands (RCP 2017 chart)", () => {
  const normal = { rr: 16, scale: "1", spo2: 97, o2: "air", sbp: 120, hr: 70, avpu: "a", temp: 37 };
  assert.deepEqual(news2(normal), { total: 0, anyThree: false });
  assert.equal(news2({ ...normal, rr: 8 }).total, 3);
  assert.equal(news2({ ...normal, rr: 21 }).total, 2);
  assert.equal(news2({ ...normal, rr: 25 }).total, 3);
  assert.equal(news2({ ...normal, spo2: 93 }).total, 2);
  assert.equal(news2({ ...normal, o2: "o2" }).total, 2);
  assert.equal(news2({ ...normal, sbp: 100 }).total, 2);
  assert.equal(news2({ ...normal, sbp: 220 }).total, 3);
  assert.equal(news2({ ...normal, hr: 131 }).total, 3);
  assert.equal(news2({ ...normal, hr: 45 }).total, 1);
  assert.equal(news2({ ...normal, temp: 38.1 }).total, 1);
  assert.equal(news2({ ...normal, temp: 39.1 }).total, 2);
  assert.equal(news2({ ...normal, temp: 35.0 }).total, 3);
  assert.equal(news2({ ...normal, avpu: "cvpu" }).anyThree, true);
  // scale 2: 88–92 scores 0; ≥93 on oxygen scores 1–3, on air 0
  assert.equal(news2({ ...normal, scale: "2", spo2: 90 }).total, 0);
  assert.equal(news2({ ...normal, scale: "2", spo2: 97, o2: "air" }).total, 0);
  assert.equal(news2({ ...normal, scale: "2", spo2: 97, o2: "o2" }).total, 2 + 3);
  assert.equal(news2({ ...normal, scale: "2", spo2: 94, o2: "o2" }).total, 2 + 1);
  const hi = C.news2.calc({ ...normal, rr: 25, hr: 120, temp: 39.5 });
  assert.equal(hi.value, 7);
  assert.equal(hi.level, "bad");
});

test("QTc", () => {
  const q = qtc(400, 75);
  close(q.bazett, 447.2, 0.1, "Bazett");
  close(q.fridericia, 430.9, 0.1, "Fridericia");
});

test("point scores", () => {
  assert.equal(C.gcs.calc({ e: "4", vb: "5", m: "6" }).value, 15);
  assert.equal(C.gcs.calc({ e: "1", vb: "1", m: "1" }).value, 3);
  assert.equal(C.gcs.calc({ e: "2", vb: "2", m: "4" }).level, "bad");
  assert.equal(C.qsofa.calc({ rr: true, sbp: true }).value, 2);
  const all = Object.fromEntries(C.chadsvasc.inputs.filter((i) => i.type === "chk").map((i) => [i.id, true]));
  assert.equal(C.chadsvasc.calc({ ...all, age: "75" }).value, 9, "CHA2DS2-VASc max 9");
  assert.equal(C.chadsvasc.calc({ fem: true, age: "<65" }).level, "ok", "female sex alone = low risk");
  const hb = Object.fromEntries(C.hasbled.inputs.map((i) => [i.id, true]));
  assert.equal(C.hasbled.calc(hb).value, 9);
  assert.equal(C.wellsdvt.calc({ ca: true, alt: true }).value, -1);
  assert.equal(C.wellspe.calc({ hr: true, prev: true, hae: true }).value, 4);
  assert.equal(C.wellspe.calc({ dvt: true, hr: true }).level, "warn");
  assert.equal(C.childpugh.calc({ bili: "1", alb: "1", inr: "1", asc: "1", enc: "1" }).value, 5);
  assert.equal(C.childpugh.calc({ bili: "3", alb: "3", inr: "3", asc: "3", enc: "3" }).band.en.startsWith("Class C"), true);
  assert.equal(C.apgar.calc({ a: "1", p: "2", g: "2", ac: "2", rsp: "2" }).value, 9);
});

test("CURB-65 / CRB-65", () => {
  assert.equal(C.curb65.calc({ c: true, urea: 8, rr: true }).value, 3);
  assert.equal(C.curb65.calc({ c: true, urea: 7, rr: true }).value, 2, "urea must be > 7");
  const crb = C.curb65.calc({ age: true, urea: NaN });
  assert.equal(crb.value, 1);
  assert.match(crb.unit, /CRB-65/);
});

test("lab corrections", () => {
  close(C.corrca.calc({ ca: 8.0, alb: 2.0 }).value, 9.6, 1e-9, "corrected Ca");
  close(C.corrna.calc({ na: 130, glu: 600 }).value, 142, 1e-9, "Hillier");
  close(C.aniongap.calc({ na: 140, cl: 100, hco3: 24, alb: 2.0 }).value, 21, 1e-9, "corrected AG");
  close(C.aniongap.calc({ na: 140, cl: 100, hco3: 24, alb: NaN }).value, 16, 1e-9, "AG without albumin");
});

test("fluids", () => {
  assert.deepEqual(hollidaySegar(8), { day: 800, hr: 32 });
  assert.deepEqual(hollidaySegar(15), { day: 1250, hr: 50 });
  assert.deepEqual(hollidaySegar(30), { day: 1700, hr: 70 });
  close(C.drip.calc({ vol: 1000, hrs: 8, df: "20" }).value, 41.67, 0.01, "drip");
  assert.equal(C.parkland.calc({ wt: 70, tbsa: 30, since: NaN }).value, 8400);
});

test("pregnancy dates", () => {
  assert.deepEqual(pregnancyDates("2026-01-01", 28, "2026-03-12"), { edd: "2026-10-08", gaWeeks: 10, gaDays: 0, totalDays: 70 });
  assert.equal(pregnancyDates("2026-01-01", 35, "2026-03-12").edd, "2026-10-15", "longer cycle shifts EDD later");
});

test("WHO growth z-scores match WHO Anthro reference output (498 children)", () => {
  const lines = fs.readFileSync(new URL("./fixtures/who-anthro-survey_z_st.csv", import.meta.url), "utf8").trim().split(/\r?\n/);
  const head = lines[0].split(",");
  const col = (row, n) => row[head.indexOf(n)];
  let checked = 0, worst = 0;
  for (const line of lines.slice(1)) {
    const row = line.split(",");
    if (col(row, "oedema") === "y") continue;
    const ageDays = Number(col(row, "_agedays"));
    if (!(ageDays >= 0) || ageDays > 1826) continue;
    const g = growth(W, { sex: col(row, "GENDER") === "1" ? "m" : "f", ageDays, wt: Number(col(row, "WEIGHT")), ht: Number(col(row, "HEIGHT")), measured: col(row, "measure") === "h" ? "standing" : "lying" });
    for (const [mine, theirs] of [["waz", "_ZWEI"], ["haz", "_ZLEN"], ["whz", "_ZWFL"], ["baz", "_ZBMI"]]) {
      const ref = col(row, theirs);
      if (ref === "" || g[mine] == null) continue;
      const d = Math.abs(g[mine] - Number(ref));
      worst = Math.max(worst, d);
      assert.ok(d <= 0.011, `child ${col(row, "id")} ${mine}: ${g[mine].toFixed(3)} vs WHO Anthro ${ref}`);
      checked++;
    }
  }
  assert.ok(checked > 1000, `checked ${checked}`);
  console.log(`  growth: ${checked} z-scores checked, worst difference ${worst.toFixed(3)} SD`);
});

test("percentile and MUAC", () => {
  close(percentile(0), 50, 1e-6, "z0");
  close(percentile(-2), 2.275, 0.001, "z-2");
  close(percentile(1.645), 95, 0.01, "z1.645");
  assert.equal(muac(110, 24)[1], "bad");
  assert.equal(muac(120, 24)[1], "warn");
  assert.equal(muac(130, 24)[1], "ok");
});

test("review fixes (Fable fact-check 2026-12-19)", () => {
  // QTc limit is inclusive (AHA 2009: ≥450 men, ≥460 women); HR 60 → RR 1 s → QTc = QT
  assert.equal(C.qtc.calc({ qt: 450, hr: 60, sex: "m" }).level, "warn");
  assert.equal(C.qtc.calc({ qt: 459, hr: 60, sex: "f" }).level, "ok");
  // eGFR stage follows the displayed (rounded) value
  const e = C.egfr.calc({ scr: 1.0, age: 50, sex: "m" });
  assert.equal(e.value, 92);
  // NEWS2 total 0 → routine 12-hourly monitoring
  assert.match(C.news2.calc({ rr: 16, scale: "1", spo2: 97, o2: "air", sbp: 120, hr: 70, avpu: "a", temp: 37 }).band.en, /12 hours/);
  // Parkland late presentation: no huge catch-up rate
  const p = C.parkland.calc({ wt: 70, tbsa: 40, since: 7.9 });
  assert.ok(!p.extra.some((x) => /mL\/h now/.test(x.en)), "no first-half rate when < 2 h remain");
  assert.ok(p.extra.some((x) => /Late presentation/.test(x.en)));
  // CURB-65 urea default unit is mg/dL urea (BD labs): 40 mg/dL urea = 6.7 mmol/L → no point
  const units = C.curb65.inputs.find((i) => i.id === "urea").units;
  assert.equal(units[0].u, "mg/dL (urea)");
  assert.equal(C.curb65.calc({ urea: 40 * units[0].f }).value, 0);
  assert.equal(C.curb65.calc({ urea: 45 * units[0].f }).value, 1);
  // CHA2DS2-VASc always shows the valve caveat
  assert.ok(C.chadsvasc.calc({ age: "<65" }).extra.some((x) => /mitral stenosis/.test(x.en)));
});

test("fact-check fixes: input checks and caveats", () => {
  const byId = Object.fromEntries(CALCS.map((c) => [c.id, c]));
  // MAP refuses systolic ≤ diastolic
  assert.ok(byId.map.check({ sbp: 60, dbp: 90 }));
  assert.equal(byId.map.check({ sbp: 120, dbp: 80 }), null);
  // EDD refuses an LMP more than 44 weeks ago
  const old = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
  assert.ok(Number.isNaN(byId.edd.calc({ lmp: old, cycle: 28 }).value));
  // local date is a plain YYYY-MM-DD
  assert.match(localToday(), /^\d{4}-\d{2}-\d{2}$/);
  // eGFR below 60 carries the 3-month and stable-creatinine notes
  const e = byId.egfr.calc({ scr: 2, age: 60, sex: "m" });
  assert.equal(e.extra.length, 2);
  assert.match(e.extra[0].en, /3 months/);
  // every input has a range, so the UI can block impossible values
  for (const c of CALCS) for (const i of c.inputs) if (i.type === "num") assert.ok(i.min < i.max, `${c.id}.${i.id}`);
});

test("every other-language file covers every text, with the same number placeholders", async () => {
  const { execFileSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  execFileSync(process.execPath, [fileURLToPath(new URL("../tools/strings.mjs", import.meta.url)), "--check"], { stdio: "pipe" });
});
