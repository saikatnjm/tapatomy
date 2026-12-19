// Clinical calculators: pure functions + metadata. No DOM here, so every formula can be unit-tested.
// Each calculator: { id, cat, title{en,bn}, desc{en,bn}, inputs[], calc(values) -> result, formula, refs[] }
// Input types: num (with optional units [{u, f}] where canonical = value * f), sel (options), chk (points when ticked).
// Result: { value, unit, dp, band{en,bn}, level: "ok"|"warn"|"bad"|"info", extra?: [{en,bn}] }

const t = (en, bn) => ({ en, bn });
const num = (id, label, unit, min, max, extra = {}) => ({ id, type: "num", label, unit, min, max, ...extra });
const sel = (id, label, options) => ({ id, type: "sel", label, options });
const opt = (v, en, bn, pts) => ({ v, label: t(en, bn), pts });
const chk = (id, en, bn, pts) => ({ id, type: "chk", label: t(en, bn), pts });
const sexSel = sel("sex", t("Sex", "লিঙ্গ"), [opt("m", "Male", "পুরুষ"), opt("f", "Female", "নারী")]);
const ageIn = (min = 18, max = 120) => num("age", t("Age", "বয়স"), t("years", "বছর"), min, max);
const wtIn = num("wt", t("Weight", "ওজন"), t("kg", "কেজি"), 0.3, 350);
const htIn = num("ht", t("Height", "উচ্চতা"), t("cm", "সেমি"), 30, 250);

// unit factors: canonical unit first
const CREAT = [{ u: "mg/dL", f: 1 }, { u: "µmol/L", f: 1 / 88.4 }];
const BILI = [{ u: "mg/dL", f: 1 }, { u: "µmol/L", f: 1 / 17.1 }];
const ALB = [{ u: "g/dL", f: 1 }, { u: "g/L", f: 0.1 }];
const GLU = [{ u: "mg/dL", f: 1 }, { u: "mmol/L", f: 18.016 }];
const CA = [{ u: "mg/dL", f: 1 }, { u: "mmol/L", f: 4.008 }];
const UREA = [{ u: "mg/dL (urea)", f: 1 / 6.006 }, { u: "mg/dL (BUN)", f: 1 / 2.801 }, { u: "mmol/L (urea)", f: 1 }]; // BD labs report urea in mg/dL

const sum = (v, inputs) =>
  inputs.reduce((s, i) => s + (i.type === "chk" ? (v[i.id] ? i.pts : 0) : i.type === "sel" ? (i.options.find((o) => o.v === v[i.id])?.pts ?? 0) : 0), 0);

const r = (value, unit, dp, band, level, extra) => ({ value, unit, dp, band, level, extra });

export const CATS = {
  general: t("Body size & vitals", "শরীরের মাপ ও ভাইটালস"),
  renal: t("Kidney", "কিডনি"),
  critical: t("Emergency & critical care", "ইমার্জেন্সি ও ক্রিটিক্যাল কেয়ার"),
  cardio: t("Heart & clots", "হার্ট ও রক্ত জমাট"),
  liver: t("Liver", "লিভার"),
  lab: t("Lab corrections", "ল্যাব কারেকশন"),
  fluids: t("Fluids & drips", "ফ্লুইড ও ড্রিপ"),
  obs: t("Pregnancy & newborn", "গর্ভাবস্থা ও নবজাতক"),
  child: t("Child growth", "শিশুর বৃদ্ধি"),
};

// ---------------------------------------------------------------- formulas (exported for tests)
export function ckdEpi2021(scr, age, sex) {
  const f = sex === "f";
  const k = f ? 0.7 : 0.9, a = f ? -0.241 : -0.302;
  return 142 * Math.min(scr / k, 1) ** a * Math.max(scr / k, 1) ** -1.2 * 0.9938 ** age * (f ? 1.012 : 1);
}
export const cockcroftGault = (age, wt, scr, sex) => ((140 - age) * wt) / (72 * scr) * (sex === "f" ? 0.85 : 1);
export const schwartzBedside = (ht, scr) => (0.413 * ht) / scr;
export const mosteller = (ht, wt) => Math.sqrt((ht * wt) / 3600);
export const bmi = (wt, htCm) => wt / (htCm / 100) ** 2;

export function meldNa(bili, inr, cr, na, dialysis) {
  // OPTN/UNOS (Jan 2016) implementation of MELD(Na), Kim et al NEJM 2008
  const b = Math.max(bili, 1), i = Math.max(inr, 1);
  let c = Math.max(cr, 1);
  if (dialysis || c > 4) c = 4;
  const n = Math.min(Math.max(na, 125), 137);
  let m = Math.round((0.957 * Math.log(c) + 0.378 * Math.log(b) + 1.12 * Math.log(i) + 0.643) * 10) / 10 * 10;
  m = Math.round(m * 1e6) / 1e6;
  if (m > 11) m = m + 1.32 * (137 - n) - 0.033 * m * (137 - n);
  return Math.min(Math.max(Math.round(m), 6), 40);
}

const NEWS = {
  rr: (x) => (x <= 8 ? 3 : x <= 11 ? 1 : x <= 20 ? 0 : x <= 24 ? 2 : 3),
  spo2s1: (x) => (x <= 91 ? 3 : x <= 93 ? 2 : x <= 95 ? 1 : 0),
  spo2s2: (x, o2) => (x <= 83 ? 3 : x <= 85 ? 2 : x <= 87 ? 1 : x <= 92 ? 0 : !o2 ? 0 : x <= 94 ? 1 : x <= 96 ? 2 : 3),
  sbp: (x) => (x <= 90 ? 3 : x <= 100 ? 2 : x <= 110 ? 1 : x <= 219 ? 0 : 3),
  hr: (x) => (x <= 40 ? 3 : x <= 50 ? 1 : x <= 90 ? 0 : x <= 110 ? 1 : x <= 130 ? 2 : 3),
  temp: (x) => (x <= 35 ? 3 : x <= 36 ? 1 : x <= 38 ? 0 : x <= 39 ? 1 : 2),
};
export function news2(v) {
  const o2 = v.o2 === "o2";
  const parts = [
    NEWS.rr(v.rr),
    v.scale === "2" ? NEWS.spo2s2(v.spo2, o2) : NEWS.spo2s1(v.spo2),
    o2 ? 2 : 0,
    NEWS.sbp(v.sbp),
    NEWS.hr(v.hr),
    v.avpu === "a" ? 0 : 3,
    NEWS.temp(v.temp),
  ];
  return { total: parts.reduce((a, b) => a + b, 0), anyThree: parts.some((p) => p === 3) };
}

export function qtc(qt, hr) {
  const rr = 60 / hr;
  return { bazett: qt / Math.sqrt(rr), fridericia: qt / Math.cbrt(rr) };
}

export function hollidaySegar(wt) {
  const day = wt <= 10 ? 100 * wt : wt <= 20 ? 1000 + 50 * (wt - 10) : 1500 + 20 * (wt - 20);
  const hr = wt <= 10 ? 4 * wt : wt <= 20 ? 40 + 2 * (wt - 10) : 60 + (wt - 20);
  return { day, hr };
}

const DAY = 86400000;
/** Today as YYYY-MM-DD in the user's own time zone (not UTC: Bangladesh is UTC+6). */
export const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export function pregnancyDates(lmpISO, cycle = 28, todayISO) {
  const lmp = new Date(lmpISO + "T00:00:00Z");
  const today = new Date((todayISO || localToday()) + "T00:00:00Z");
  const edd = new Date(lmp.getTime() + (280 + (cycle - 28)) * DAY);
  const gaDays = Math.round((today - lmp) / DAY) - (cycle - 28);
  return { edd: edd.toISOString().slice(0, 10), gaWeeks: Math.floor(gaDays / 7), gaDays: gaDays % 7, totalDays: gaDays };
}

// ---------------------------------------------------------------- calculators
const REF = {
  inker: { text: "Inker LA et al. New creatinine- and cystatin C–based equations to estimate GFR without race. N Engl J Med 2021;385:1737–49.", url: "https://doi.org/10.1056/NEJMoa2102953" },
  kdigo: { text: "KDIGO 2024 Clinical Practice Guideline for the Evaluation and Management of CKD. Kidney Int 2024;105(4S):S117–S314.", url: "https://doi.org/10.1016/j.kint.2023.10.018" },
};

export const CALCS = [
  // ---------------- general
  {
    id: "bmi", cat: "general",
    title: t("BMI (Body Mass Index)", "বিএমআই (বডি মাস ইনডেক্স)"),
    desc: t("Weight for height, with WHO and Asian cut-offs.", "উচ্চতা অনুযায়ী ওজন ঠিক আছে কিনা, WHO ও এশীয় কাট-অফ সহ।"),
    inputs: [wtIn, htIn],
    calc(v) {
      const x = bmi(v.wt, v.ht);
      const who = x < 18.5 ? t("Underweight", "কম ওজন") : x < 25 ? t("Normal range", "স্বাভাবিক") : x < 30 ? t("Overweight (pre-obese)", "অতিরিক্ত ওজন") : t("Obese", "স্থূলতা");
      const asia = x < 23 ? t("below the Asian action point (23)", "এশীয় অ্যাকশন পয়েন্ট (২৩)-এর নিচে") : x < 27.5 ? t("Asian cut-off: increased risk (≥23)", "এশীয় কাট-অফ: ঝুঁকি বেশি (≥২৩)") : t("Asian cut-off: high risk (≥27.5)", "এশীয় কাট-অফ: উচ্চ ঝুঁকি (≥২৭.৫)");
      return r(x, "kg/m²", 1, who, x < 18.5 || x >= 25 ? "warn" : "ok", [asia]);
    },
    formula: "BMI = weight (kg) ÷ height (m)²",
    refs: [
      { text: "WHO. Obesity: preventing and managing the global epidemic. WHO Technical Report Series 894, 2000.", url: "https://iris.who.int/handle/10665/42330" },
      { text: "WHO Expert Consultation. Appropriate body-mass index for Asian populations… Lancet 2004;363:157–63.", url: "https://doi.org/10.1016/S0140-6736(03)15268-3" },
    ],
  },
  {
    id: "bsa", cat: "general",
    title: t("Body Surface Area (Mosteller)", "বডি সারফেস এরিয়া (মস্টেলার)"),
    desc: t("Used for chemotherapy and some drug doses.", "কেমোথেরাপি ও কিছু ওষুধের ডোজে লাগে।"),
    inputs: [htIn, wtIn],
    calc: (v) => r(mosteller(v.ht, v.wt), "m²", 2, t("Body surface area", "শরীরের উপরিতলের ক্ষেত্রফল"), "info"),
    formula: "BSA (m²) = √(height cm × weight kg ÷ 3600)",
    refs: [{ text: "Mosteller RD. Simplified calculation of body-surface area. N Engl J Med 1987;317:1098.", url: "https://doi.org/10.1056/NEJM198710223171717" }],
  },
  {
    id: "map", cat: "general",
    title: t("Mean Arterial Pressure (MAP)", "মিন আর্টেরিয়াল প্রেশার (MAP)"),
    desc: t("Average pressure driving blood to the organs.", "অঙ্গগুলোতে রক্ত পৌঁছানোর গড় চাপ।"),
    inputs: [num("sbp", t("Systolic BP", "সিস্টোলিক প্রেশার"), t("mmHg", "mmHg"), 40, 300), num("dbp", t("Diastolic BP", "ডায়াস্টোলিক প্রেশার"), t("mmHg", "mmHg"), 20, 200)],
    check: (v) => (v.sbp <= v.dbp ? t("Systolic must be higher than diastolic. Check the values.", "সিস্টোলিক ডায়াস্টোলিকের চেয়ে বেশি হতে হবে। মানগুলো দেখে নিন।") : null),
    calc(v) {
      const x = v.dbp + (v.sbp - v.dbp) / 3;
      return r(x, "mmHg", 0, x < 65 ? t("Below 65 mmHg: the usual minimum target in septic shock", "৬৫ mmHg-এর নিচে: সেপটিক শকে সাধারণ ন্যূনতম লক্ষ্যের নিচে") : t("Estimated MAP", "আনুমানিক MAP"), x < 65 ? "bad" : "ok");
    },
    formula: "MAP ≈ DBP + (SBP − DBP) ÷ 3",
    refs: [{ text: "Evans L et al. Surviving Sepsis Campaign: international guidelines 2021 (initial MAP target 65 mmHg). Crit Care Med 2021;49:e1063–e1143.", url: "https://doi.org/10.1097/CCM.0000000000005337" }],
  },
  {
    id: "qtc", cat: "cardio",
    title: t("QTc (corrected QT)", "QTc (কারেক্টেড QT)"),
    desc: t("Corrects the QT interval for heart rate (Bazett and Fridericia).", "হার্ট রেট অনুযায়ী QT ইন্টারভাল ঠিক করে (বাজেট ও ফ্রিডেরিসিয়া)।"),
    inputs: [num("qt", t("QT interval", "QT ইন্টারভাল"), t("ms", "ms"), 200, 800), num("hr", t("Heart rate", "হার্ট রেট"), t("beats/min", "বিট/মিনিট"), 20, 250), sexSel],
    calc(v) {
      const q = qtc(v.qt, v.hr);
      const lim = v.sex === "f" ? 460 : 450;
      const x = q.fridericia;
      const band = x >= 500 ? t("≥500 ms: high risk of torsades", "≥৫০০ ms: টর্সাডের উচ্চ ঝুঁকি") : x >= lim ? t(`Prolonged (≥ ${lim} ms)`, `দীর্ঘ (≥ ${lim} ms)`) : t("Not prolonged", "দীর্ঘ নয়");
      return r(x, "ms (Fridericia)", 0, band, x >= 500 ? "bad" : x >= lim ? "warn" : "ok", [t(`Bazett: ${Math.round(q.bazett)} ms`, `বাজেট: ${Math.round(q.bazett)} ms`), t("Unreliable with a wide QRS (bundle branch block, paced rhythm) or atrial fibrillation. This does not assess a short QT.", "QRS চওড়া হলে (বান্ডল ব্রাঞ্চ ব্লক, পেসড রিদম) বা অ্যাট্রিয়াল ফিব্রিলেশনে নির্ভরযোগ্য নয়। ছোট QT এখানে যাচাই হয় না।")]);
    },
    formula: "RR = 60 ÷ HR (s). Fridericia: QT ÷ ∛RR. Bazett: QT ÷ √RR. Bazett over-corrects at high heart rates.",
    refs: [
      { text: "Rautaharju PM et al. AHA/ACCF/HRS recommendations for the standardization and interpretation of the ECG, part IV: ST segment, T and U waves, and the QT interval. Circulation 2009;119:e241–50 (prolonged QTc ≥450 ms men, ≥460 ms women).", url: "https://doi.org/10.1161/CIRCULATIONAHA.108.191096" },
      { text: "Bazett HC. An analysis of the time-relations of electrocardiograms. Heart 1920;7:353–70. Fridericia LS. Acta Med Scand 1920;53:469–86.", url: "" },
    ],
  },

  // ---------------- renal
  {
    id: "egfr", cat: "renal",
    title: t("eGFR (CKD-EPI 2021)", "eGFR (CKD-EPI 2021)"),
    desc: t("Kidney function from serum creatinine, adults. Race-free equation.", "সিরাম ক্রিয়েটিনিন থেকে কিডনির কাজ, প্রাপ্তবয়স্কদের জন্য। জাতিভেদহীন সূত্র।"),
    inputs: [num("scr", t("Serum creatinine", "সিরাম ক্রিয়েটিনিন"), null, 0.1, 30, { units: CREAT }), ageIn(), sexSel],
    calc(v) {
      const x = Math.round(ckdEpi2021(v.scr, v.age, v.sex));
      const g = x >= 90 ? ["G1", t("Normal or high", "স্বাভাবিক বা বেশি"), "ok"] : x >= 60 ? ["G2", t("Mildly decreased", "সামান্য কম"), "ok"] : x >= 45 ? ["G3a", t("Mildly to moderately decreased", "সামান্য থেকে মাঝারি কম"), "warn"] : x >= 30 ? ["G3b", t("Moderately to severely decreased", "মাঝারি থেকে বেশ কম"), "warn"] : x >= 15 ? ["G4", t("Severely decreased", "অনেক কম"), "bad"] : ["G5", t("Kidney failure", "কিডনি বিকল"), "bad"];
      return r(x, "mL/min/1.73 m²", 0, t(`${g[0]}: ${g[1].en}`, `${g[0]}: ${g[1].bn}`), g[2], [x >= 60 ? t("A G1–G2 result counts as CKD only with other kidney damage markers (e.g. albuminuria).", "G1–G2 হলে অন্য কিডনি-ক্ষতির চিহ্ন (যেমন অ্যালবুমিনুরিয়া) থাকলে তবেই CKD বলা যায়।") : t("CKD needs the abnormality for more than 3 months (KDIGO 2024). One low result is not a diagnosis.", "CKD বলতে অস্বাভাবিকতা ৩ মাসের বেশি থাকতে হয় (KDIGO ২০২৪)। একবারের কম ফলাফলে রোগ নির্ণয় হয় না।"), t("Needs a stable creatinine: not valid in acute kidney injury or while creatinine is changing.", "ক্রিয়েটিনিন স্থির থাকতে হবে: হঠাৎ কিডনি বিকল (AKI) বা ক্রিয়েটিনিন বদলাতে থাকলে এই হিসাব খাটে না।")]);
    },
    formula: "eGFR = 142 × min(Scr/κ, 1)^α × max(Scr/κ, 1)^−1.200 × 0.9938^age × 1.012 [female]; κ = 0.7 (F) / 0.9 (M); α = −0.241 (F) / −0.302 (M); Scr in mg/dL",
    refs: [REF.inker, REF.kdigo],
  },
  {
    id: "crcl", cat: "renal",
    title: t("Creatinine clearance (Cockcroft-Gault)", "ক্রিয়েটিনিন ক্লিয়ারেন্স (ককক্রফট-গল্ট)"),
    desc: t("Still used for many drug-dose adjustments.", "অনেক ওষুধের ডোজ ঠিক করতে এখনো এটাই ব্যবহার হয়।"),
    inputs: [ageIn(), wtIn, num("scr", t("Serum creatinine", "সিরাম ক্রিয়েটিনিন"), null, 0.1, 30, { units: CREAT }), sexSel],
    calc(v) {
      const x = cockcroftGault(v.age, v.wt, v.scr, v.sex);
      return r(x, "mL/min", 0, x < 30 ? t("Below 30 mL/min: many drugs need dose change", "৩০-এর নিচে: অনেক ওষুধের ডোজ বদলাতে হয়") : x < 60 ? t("30–59 mL/min: check renal dosing", "৩০–৫৯: কিডনি অনুযায়ী ডোজ দেখে নিন") : t("60 mL/min or more", "৬০ বা তার বেশি"), x < 30 ? "bad" : x < 60 ? "warn" : "ok", [t("Uses actual body weight. In obesity many references use ideal or adjusted weight.", "এখানে আসল ওজন ধরা হয়েছে। স্থূলতায় অনেক রেফারেন্স আদর্শ বা অ্যাডজাস্টেড ওজন নেয়।"), t("Needs a stable creatinine: not valid in acute kidney injury or while creatinine is changing.", "ক্রিয়েটিনিন স্থির থাকতে হবে: হঠাৎ কিডনি বিকল (AKI) বা ক্রিয়েটিনিন বদলাতে থাকলে এই হিসাব খাটে না।")]);
    },
    formula: "CrCl = (140 − age) × weight (kg) ÷ (72 × Scr mg/dL) × 0.85 if female",
    refs: [{ text: "Cockcroft DW, Gault MH. Prediction of creatinine clearance from serum creatinine. Nephron 1976;16:31–41.", url: "https://doi.org/10.1159/000180580" }],
  },
  {
    id: "schwartz", cat: "renal",
    title: t("Child eGFR (bedside Schwartz)", "শিশুর eGFR (বেডসাইড শোয়ার্জ)"),
    desc: t("Children 1–16 years, enzymatic creatinine.", "১–১৬ বছরের শিশু, এনজাইমেটিক ক্রিয়েটিনিন।"),
    inputs: [num("ht", t("Height", "উচ্চতা"), t("cm", "সেমি"), 40, 200), num("scr", t("Serum creatinine", "সিরাম ক্রিয়েটিনিন"), null, 0.05, 20, { units: CREAT })],
    calc(v) {
      const x = schwartzBedside(v.ht, v.scr);
      return r(x, "mL/min/1.73 m²", 0, x < 60 ? t("Below 60: reduced", "৬০-এর নিচে: কম") : x < 90 ? t("60–89: mildly reduced", "৬০–৮৯: সামান্য কম") : t("90 or more", "৯০ বা তার বেশি"), x < 60 ? "bad" : x < 90 ? "warn" : "ok", [t("Under 2 years, normal GFR is lower and these bands do not apply.", "২ বছরের কম বয়সে স্বাভাবিক GFR কম থাকে, তাই এই ভাগগুলো খাটে না।"), t("Needs a stable creatinine: not valid in acute kidney injury or while creatinine is changing.", "ক্রিয়েটিনিন স্থির থাকতে হবে: হঠাৎ কিডনি বিকল (AKI) বা ক্রিয়েটিনিন বদলাতে থাকলে এই হিসাব খাটে না।")]);
    },
    formula: "eGFR = 0.413 × height (cm) ÷ Scr (mg/dL)",
    refs: [{ text: "Schwartz GJ et al. New equations to estimate GFR in children with CKD. J Am Soc Nephrol 2009;20:629–37.", url: "https://doi.org/10.1681/ASN.2008030287" }],
  },

  // ---------------- critical
  {
    id: "gcs", cat: "critical",
    title: t("Glasgow Coma Scale (GCS)", "গ্লাসগো কোমা স্কেল (GCS)"),
    desc: t("Level of consciousness: eyes, verbal, motor.", "জ্ঞানের মাত্রা: চোখ, কথা, নড়াচড়া।"),
    inputs: [
      sel("e", t("Eye opening", "চোখ খোলা"), [opt("4", "4 · Spontaneous", "৪ · নিজে থেকে", 4), opt("3", "3 · To sound", "৩ · ডাকলে", 3), opt("2", "2 · To pressure", "২ · চাপ দিলে", 2), opt("1", "1 · None", "১ · একেবারে না", 1)]),
      sel("vb", t("Verbal response", "কথার উত্তর"), [opt("5", "5 · Orientated", "৫ · সব ঠিকঠাক বলে", 5), opt("4", "4 · Confused", "৪ · এলোমেলো", 4), opt("3", "3 · Words", "৩ · শুধু শব্দ", 3), opt("2", "2 · Sounds", "২ · শুধু আওয়াজ", 2), opt("1", "1 · None", "১ · কিছুই না", 1)]),
      sel("m", t("Motor response", "নড়াচড়া"), [opt("6", "6 · Obeys commands", "৬ · কথামতো নড়ে", 6), opt("5", "5 · Localising", "৫ · ব্যথার জায়গায় হাত নেয়", 5), opt("4", "4 · Normal flexion", "৪ · স্বাভাবিক ফ্লেক্সন", 4), opt("3", "3 · Abnormal flexion", "৩ · অস্বাভাবিক ফ্লেক্সন", 3), opt("2", "2 · Extension", "২ · এক্সটেনশন", 2), opt("1", "1 · None", "১ · কিছুই না", 1)]),
    ],
    calc(v) {
      const x = sum(v, this.inputs);
      return r(x, "/ 15", 0, x <= 8 ? t("≤8: severe (coma; protect the airway)", "≤৮: গুরুতর (কোমা; শ্বাসনালী রক্ষা করুন)") : x <= 12 ? t("9–12: moderate", "৯–১২: মাঝারি") : t("13–15: mild", "১৩–১৫: হালকা"), x <= 8 ? "bad" : x <= 12 ? "warn" : "ok", [t(`E${v.e} V${v.vb} M${v.m}. Always report the three parts, not just the total.`, `E${v.e} V${v.vb} M${v.m}। শুধু মোট নয়, তিনটি অংশই লিখুন।`)]);
    },
    formula: "GCS = E (1–4) + V (1–5) + M (1–6). Head-injury severity: 13–15 mild, 9–12 moderate, 3–8 severe.",
    refs: [
      { text: "Teasdale G, Jennett B. Assessment of coma and impaired consciousness: a practical scale. Lancet 1974;2:81–4.", url: "https://doi.org/10.1016/S0140-6736(74)91639-0" },
      { text: "Glasgow Coma Scale official site (current wording of each level).", url: "https://www.glasgowcomascale.org/" },
    ],
  },
  {
    id: "qsofa", cat: "critical",
    title: t("qSOFA", "qSOFA"),
    desc: t("Quick bedside flag for poor outcome in suspected infection.", "সংক্রমণ সন্দেহ হলে খারাপ পরিণতির ঝুঁকি দ্রুত দেখার উপায়।"),
    inputs: [chk("rr", "Respiratory rate ≥ 22/min", "শ্বাসের হার ≥ ২২/মিনিট", 1), chk("ment", "Altered mentation (GCS < 15)", "মানসিক অবস্থা বদলেছে (GCS < ১৫)", 1), chk("sbp", "Systolic BP ≤ 100 mmHg", "সিস্টোলিক প্রেশার ≤ ১০০ mmHg", 1)],
    calc(v) {
      const x = sum(v, this.inputs);
      return r(x, "/ 3", 0, x >= 2 ? t("≥2: higher risk of poor outcome. Assess for organ dysfunction (full SOFA).", "≥২: খারাপ পরিণতির ঝুঁকি বেশি। অঙ্গ বিকলতা দেখুন (পূর্ণ SOFA)।") : t("<2: does not rule out sepsis", "<২: তবু সেপসিস বাদ দেওয়া যায় না"), x >= 2 ? "bad" : "ok", [t("Surviving Sepsis 2021 advises against using qSOFA alone as a screening tool.", "সারভাইভিং সেপসিস ২০২১: শুধু qSOFA দিয়ে স্ক্রিনিং না করার পরামর্শ।")]);
    },
    formula: "1 point each: RR ≥ 22, altered mentation, SBP ≤ 100. Positive if ≥ 2.",
    refs: [
      { text: "Singer M et al. The Third International Consensus Definitions for Sepsis and Septic Shock (Sepsis-3). JAMA 2016;315:801–10.", url: "https://doi.org/10.1001/jama.2016.0287" },
      { text: "Seymour CW et al. Assessment of clinical criteria for sepsis. JAMA 2016;315:762–74.", url: "https://doi.org/10.1001/jama.2016.0288" },
    ],
  },
  {
    id: "news2", cat: "critical",
    title: t("NEWS2 (National Early Warning Score 2)", "NEWS2 (ন্যাশনাল আর্লি ওয়ার্নিং স্কোর ২)"),
    desc: t("Detects a deteriorating adult patient from routine vital signs.", "সাধারণ ভাইটাল সাইন দেখে প্রাপ্তবয়স্ক রোগীর অবস্থা খারাপ হচ্ছে কিনা ধরে।"),
    inputs: [
      num("rr", t("Respiratory rate", "শ্বাসের হার"), t("/min", "/মিনিট"), 0, 80),
      sel("scale", t("SpO₂ scale", "SpO₂ স্কেল"), [opt("1", "Scale 1 (most patients)", "স্কেল ১ (বেশিরভাগ রোগী)"), opt("2", "Scale 2 (target 88–92%, e.g. hypercapnic COPD)", "স্কেল ২ (লক্ষ্য ৮৮–৯২%, যেমন হাইপারক্যাপনিক COPD)")]),
      num("spo2", t("SpO₂", "SpO₂"), t("%", "%"), 50, 100),
      sel("o2", t("Air or oxygen?", "বাতাস না অক্সিজেন?"), [opt("air", "Room air", "সাধারণ বাতাস"), opt("o2", "On oxygen", "অক্সিজেনে")]),
      num("sbp", t("Systolic BP", "সিস্টোলিক প্রেশার"), t("mmHg", "mmHg"), 30, 300),
      num("hr", t("Pulse", "পালস"), t("beats/min", "বিট/মিনিট"), 10, 250),
      sel("avpu", t("Consciousness", "চেতনা"), [opt("a", "Alert", "সজাগ"), opt("cvpu", "New confusion, or responds to Voice / Pain / Unresponsive", "নতুন বিভ্রান্তি, বা শুধু ডাকে / ব্যথায় সাড়া / সাড়া নেই")]),
      num("temp", t("Temperature", "তাপমাত্রা"), t("°C", "°C"), 25, 45, { step: 0.1 }),
    ],
    calc(v) {
      const { total: x, anyThree } = news2(v);
      const band = x >= 7 ? t("7 or more: HIGH. Emergency response, continuous monitoring.", "৭ বা বেশি: উচ্চ ঝুঁকি। জরুরি সাড়া, সবসময় মনিটর।") : x >= 5 ? t("5–6: MEDIUM. Urgent response by a clinician.", "৫–৬: মাঝারি ঝুঁকি। দ্রুত ডাক্তারের দেখা দরকার।") : anyThree ? t("Score 3 in one parameter: LOW–MEDIUM. Urgent ward-based response.", "কোনো একটিতে ৩: নিম্ন-মাঝারি ঝুঁকি। ওয়ার্ডে দ্রুত দেখা দরকার।") : x >= 1 ? t("1–4: LOW. Ward-based response; observations at least every 4–6 hours.", "১–৪: নিম্ন ঝুঁকি। ওয়ার্ডে দেখা; অন্তত ৪–৬ ঘণ্টা পর পর ভাইটাল।") : t("0: LOW. Routine monitoring, at least every 12 hours.", "০: নিম্ন ঝুঁকি। নিয়মিত মনিটর, অন্তত ১২ ঘণ্টা পর পর।");
      return r(x, "", 0, band, x >= 7 ? "bad" : x >= 5 || anyThree ? "warn" : "ok", [...(x >= 5 ? [t("A score of 5 or more: think sepsis (RCP 2017).", "স্কোর ৫ বা বেশি: সেপসিস ভাবুন (RCP ২০১৭)।")] : []), t("Not for under-16s or pregnancy.", "১৬ বছরের কম বয়সী ও গর্ভবতীদের জন্য নয়।")]);
    },
    formula: "Sum of 7 parameter scores (RCP NEWS2 chart). Use SpO₂ scale 2 only for patients with a prescribed target of 88–92%.",
    refs: [{ text: "Royal College of Physicians. National Early Warning Score (NEWS) 2: Standardising the assessment of acute-illness severity in the NHS. London: RCP, 2017.", url: "https://www.rcp.ac.uk/improving-care/resources/national-early-warning-score-news-2/" }],
  },
  {
    id: "curb65", cat: "critical",
    title: t("CURB-65 (pneumonia severity)", "CURB-65 (নিউমোনিয়ার তীব্রতা)"),
    desc: t("Community-acquired pneumonia: where to treat.", "কমিউনিটি থেকে হওয়া নিউমোনিয়া: কোথায় চিকিৎসা করবেন।"),
    inputs: [
      chk("c", "Confusion (new)", "নতুন বিভ্রান্তি", 1),
      num("urea", t("Urea / BUN (leave blank if not done = CRB-65)", "ইউরিয়া / BUN (না করা হলে ফাঁকা রাখুন = CRB-65)"), null, 0, 200, { units: UREA, optional: true }),
      chk("rr", "Respiratory rate ≥ 30/min", "শ্বাসের হার ≥ ৩০/মিনিট", 1),
      chk("bp", "SBP < 90 or DBP ≤ 60 mmHg", "সিস্টোলিক < ৯০ বা ডায়াস্টোলিক ≤ ৬০ mmHg", 1),
      chk("age", "Age ≥ 65", "বয়স ≥ ৬৫", 1),
    ],
    calc(v) {
      const crb = v.urea == null || Number.isNaN(v.urea);
      const x = sum(v, this.inputs) + (!crb && v.urea > 7 ? 1 : 0);
      const name = crb ? "CRB-65" : "CURB-65";
      const band = crb
        ? (x === 0 ? t("0: low risk, usually home treatment", "০: কম ঝুঁকি, সাধারণত বাড়িতে চিকিৎসা") : x <= 2 ? t("1–2: increased risk, consider hospital referral", "১–২: ঝুঁকি বেশি, হাসপাতালে পাঠানো বিবেচনা করুন") : t("3–4: high risk, urgent hospital admission", "৩–৪: উচ্চ ঝুঁকি, দ্রুত হাসপাতালে ভর্তি"))
        : (x <= 1 ? t("0–1: low severity, consider home treatment", "০–১: কম তীব্রতা, বাড়িতে চিকিৎসা বিবেচনা করুন") : x === 2 ? t("2: moderate, consider hospital treatment", "২: মাঝারি, হাসপাতালে চিকিৎসা বিবেচনা করুন") : t("3–5: severe, hospital; assess for ICU (especially 4–5)", "৩–৫: গুরুতর, হাসপাতালে; ICU বিবেচনা (বিশেষ করে ৪–৫)"));
      const lvl = crb ? (x === 0 ? "ok" : x <= 2 ? "warn" : "bad") : x <= 1 ? "ok" : x === 2 ? "warn" : "bad";
      return r(x, crb ? "/ 4 (CRB-65)" : "/ 5", 0, band, lvl, [t(`${name}. Urea point = urea > 7 mmol/L (urea > 42 mg/dL, BUN > 19.6 mg/dL).`, `${name}। ইউরিয়া পয়েন্ট = ইউরিয়া > ৭ mmol/L (ইউরিয়া > ৪২ mg/dL, BUN > ১৯.৬ mg/dL)।`)]);
    },
    formula: "1 point each: Confusion, Urea > 7 mmol/L, RR ≥ 30, SBP < 90 or DBP ≤ 60, age ≥ 65.",
    refs: [
      { text: "Lim WS et al. Defining community acquired pneumonia severity on presentation to hospital: an international derivation and validation study. Thorax 2003;58:377–82.", url: "https://doi.org/10.1136/thorax.58.5.377" },
      { text: "NICE guideline NG250. Pneumonia: diagnosis and management (2025).", url: "https://www.nice.org.uk/guidance/ng250" },
    ],
  },

  // ---------------- cardio
  {
    id: "chadsvasc", cat: "cardio",
    title: t("CHA₂DS₂-VASc (stroke risk in AF)", "CHA₂DS₂-VASc (AF-এ স্ট্রোকের ঝুঁকি)"),
    desc: t("Atrial fibrillation: who needs an anticoagulant.", "অ্যাট্রিয়াল ফিব্রিলেশন: কার অ্যান্টিকোয়াগুলেন্ট লাগবে।"),
    inputs: [
      chk("chf", "Congestive heart failure / LV dysfunction", "হার্ট ফেইলিওর / LV দুর্বলতা", 1),
      chk("htn", "Hypertension", "উচ্চ রক্তচাপ", 1),
      sel("age", t("Age", "বয়স"), [opt("<65", "Under 65", "৬৫-এর নিচে", 0), opt("65", "65–74", "৬৫–৭৪", 1), opt("75", "75 or older", "৭৫ বা বেশি", 2)]),
      chk("dm", "Diabetes", "ডায়াবেটিস", 1),
      chk("stroke", "Prior stroke / TIA / thromboembolism", "আগে স্ট্রোক / TIA / থ্রম্বোএমবোলিজম", 2),
      chk("vasc", "Vascular disease (MI, PAD, aortic plaque)", "রক্তনালীর রোগ (MI, PAD, অ্যাওর্টিক প্লাক)", 1),
      chk("fem", "Female sex", "নারী", 1),
    ],
    calc(v) {
      const x = sum(v, this.inputs);
      const nonSex = x - (v.fem ? 1 : 0);
      const band = nonSex >= 2 ? t("Oral anticoagulation recommended (unless contraindicated)", "মুখে খাওয়ার অ্যান্টিকোয়াগুলেন্ট সুপারিশ করা হয় (নিষেধ না থাকলে)") : nonSex === 1 ? t("Oral anticoagulation should be considered", "অ্যান্টিকোয়াগুলেন্ট বিবেচনা করা উচিত") : t("Low risk: anticoagulation not indicated on this score", "কম ঝুঁকি: এই স্কোরে অ্যান্টিকোয়াগুলেন্ট লাগে না");
      return r(x, "/ 9", 0, band, nonSex >= 2 ? "bad" : nonSex === 1 ? "warn" : "ok", [t(`CHA₂DS₂-VA (without sex, ESC 2024): ${nonSex}. ESC 2024 uses this score; female sex is a risk modifier, not a point.`, `CHA₂DS₂-VA (লিঙ্গ ছাড়া, ESC ২০২৪): ${nonSex}। ESC ২০২৪ এই স্কোরটিই ব্যবহার করে; নারী লিঙ্গ ঝুঁকি-পরিবর্তক, আলাদা পয়েন্ট নয়।`), t("Not for AF with moderate–severe mitral stenosis or a mechanical valve (anticoagulate with warfarin regardless of score). Hypertrophic cardiomyopathy and cardiac amyloidosis: anticoagulate regardless of score (ESC 2024).", "মাঝারি–তীব্র মাইট্রাল স্টেনোসিস (যেমন রিউম্যাটিক) বা মেকানিক্যাল ভালভে এই স্কোর খাটে না — স্কোর যা-ই হোক ওয়ারফারিন লাগে। হাইপারট্রফিক কার্ডিওমায়োপ্যাথি ও কার্ডিয়াক অ্যামাইলয়ডোসিসেও স্কোর ছাড়াই অ্যান্টিকোয়াগুলেশন (ESC ২০২৪)।")]);
    },
    formula: "C 1, H 1, A₂ (≥75) 2, D 1, S₂ (stroke/TIA/TE) 2, V 1, A (65–74) 1, Sc (female) 1. Advice above follows ESC 2024 thresholds on CHA₂DS₂-VA (≥2 recommend, 1 consider).",
    refs: [
      { text: "Lip GYH et al. Refining clinical risk stratification for predicting stroke and thromboembolism in AF… the Euro Heart Survey. Chest 2010;137:263–72.", url: "https://doi.org/10.1378/chest.09-1584" },
      { text: "Van Gelder IC et al. 2024 ESC Guidelines for the management of atrial fibrillation. Eur Heart J 2024;45:3314–414.", url: "https://doi.org/10.1093/eurheartj/ehae176" },
    ],
  },
  {
    id: "hasbled", cat: "cardio",
    title: t("HAS-BLED (bleeding risk on anticoagulation)", "HAS-BLED (অ্যান্টিকোয়াগুলেন্টে রক্তপাতের ঝুঁকি)"),
    desc: t("Flags bleeding risk factors to fix. Not a reason by itself to stop anticoagulation.", "কোন রক্তপাতের ঝুঁকি ঠিক করা যায় তা দেখায়। শুধু এ কারণে অ্যান্টিকোয়াগুলেন্ট বন্ধ নয়।"),
    inputs: [
      chk("h", "Uncontrolled hypertension (SBP > 160)", "অনিয়ন্ত্রিত উচ্চ রক্তচাপ (সিস্টোলিক > ১৬০)", 1),
      chk("renal", "Abnormal renal function (dialysis, transplant, Cr ≥ 2.26 mg/dL / 200 µmol/L)", "কিডনির সমস্যা (ডায়ালাইসিস, ট্রান্সপ্লান্ট, Cr ≥ ২.২৬ mg/dL)", 1),
      chk("liver", "Abnormal liver function (cirrhosis, or bilirubin > 2× normal together with AST/ALT/ALP > 3× normal)", "লিভারের সমস্যা (সিরোসিস, বা বিলিরুবিন > ২× এবং সাথে AST/ALT/ALP > ৩×)", 1),
      chk("s", "Stroke history", "আগে স্ট্রোক", 1),
      chk("b", "Bleeding history or predisposition (e.g. anaemia)", "আগে রক্তপাত বা প্রবণতা (যেমন রক্তস্বল্পতা)", 1),
      chk("l", "Labile INR (time in range < 60%; only if on warfarin)", "অস্থির INR (TTR < ৬০%; শুধু ওয়ারফারিনে থাকলে)", 1),
      chk("e", "Elderly (> 65 years)", "বয়স > ৬৫", 1),
      chk("drugs", "Drugs: antiplatelet or NSAID", "ওষুধ: অ্যান্টিপ্লেটলেট বা NSAID", 1),
      chk("alc", "Alcohol ≥ 8 drinks/week", "সপ্তাহে ≥ ৮ ড্রিংক অ্যালকোহল", 1),
    ],
    calc(v) {
      const x = sum(v, this.inputs);
      return r(x, "/ 9", 0, x >= 3 ? t("≥3: high bleeding risk. Correct modifiable factors, review more often.", "≥৩: রক্তপাতের উচ্চ ঝুঁকি। বদলানো যায় এমন কারণ ঠিক করুন, ঘন ঘন দেখুন।") : t("0–2: lower bleeding risk", "০–২: রক্তপাতের ঝুঁকি কম"), x >= 3 ? "warn" : "ok");
    },
    formula: "1 point each (renal and liver count separately; drugs and alcohol count separately).",
    refs: [{ text: "Pisters R et al. A novel user-friendly score (HAS-BLED) to assess 1-year risk of major bleeding in patients with AF. Chest 2010;138:1093–100.", url: "https://doi.org/10.1378/chest.10-0134" }],
  },
  {
    id: "wellsdvt", cat: "cardio",
    title: t("Wells score for DVT", "DVT-এর জন্য ওয়েলস স্কোর"),
    desc: t("Pre-test probability of deep vein thrombosis.", "ডিপ ভেইন থ্রম্বোসিসের সম্ভাবনা।"),
    inputs: [
      chk("ca", "Active cancer (treatment within 6 months or palliative)", "সক্রিয় ক্যানসার (৬ মাসের মধ্যে চিকিৎসা বা প্যালিয়েটিভ)", 1),
      chk("par", "Paralysis, paresis or recent plaster cast of the leg", "পা অবশ/দুর্বল বা সম্প্রতি প্লাস্টার", 1),
      chk("bed", "Bedridden ≥ 3 days or major surgery within 12 weeks", "≥ ৩ দিন শয্যাশায়ী বা ১২ সপ্তাহের মধ্যে বড় অপারেশন", 1),
      chk("tend", "Localised tenderness along deep veins", "গভীর শিরা বরাবর চাপ দিলে ব্যথা", 1),
      chk("leg", "Entire leg swollen", "পুরো পা ফোলা", 1),
      chk("calf", "Calf swelling ≥ 3 cm more than the other leg", "অন্য পায়ের চেয়ে কাফ ≥ ৩ সেমি বেশি ফোলা", 1),
      chk("pit", "Pitting oedema confined to the symptomatic leg", "শুধু আক্রান্ত পায়ে পিটিং ইডিমা", 1),
      chk("coll", "Collateral superficial veins (non-varicose)", "পাশের উপরের শিরা ফুলে ওঠা (ভেরিকোস নয়)", 1),
      chk("prev", "Previously documented DVT", "আগে DVT হয়েছিল", 1),
      chk("alt", "Alternative diagnosis at least as likely as DVT (−2)", "DVT-এর মতোই সম্ভাব্য অন্য রোগ (−২)", -2),
    ],
    calc(v) {
      const x = sum(v, this.inputs);
      return r(x, "", 0, x >= 2 ? t("≥2: DVT likely. Proximal leg ultrasound.", "≥২: DVT সম্ভাব্য। পায়ের আল্ট্রাসাউন্ড।") : t("<2: DVT unlikely. D-dimer; if positive, ultrasound.", "<২: DVT-এর সম্ভাবনা কম। ডি-ডাইমার; পজিটিভ হলে আল্ট্রাসাউন্ড।"), x >= 2 ? "warn" : "ok");
    },
    formula: "1 point per item, −2 if an alternative diagnosis is at least as likely. Two-level: ≥2 likely, <2 unlikely.",
    refs: [
      { text: "Wells PS et al. Evaluation of D-dimer in the diagnosis of suspected deep-vein thrombosis. N Engl J Med 2003;349:1227–35.", url: "https://doi.org/10.1056/NEJMoa023153" },
      { text: "NICE guideline NG158. Venous thromboembolic diseases: diagnosis, management and thrombophilia testing (2020, updated 2023).", url: "https://www.nice.org.uk/guidance/ng158" },
    ],
  },
  {
    id: "wellspe", cat: "cardio",
    title: t("Wells score for PE", "PE-এর জন্য ওয়েলস স্কোর"),
    desc: t("Pre-test probability of pulmonary embolism.", "পালমোনারি এমবোলিজমের সম্ভাবনা।"),
    inputs: [
      chk("dvt", "Clinical signs of DVT", "DVT-এর লক্ষণ", 3),
      chk("likely", "PE is the most likely diagnosis", "PE-ই সবচেয়ে সম্ভাব্য রোগ", 3),
      chk("hr", "Heart rate > 100/min", "হার্ট রেট > ১০০/মিনিট", 1.5),
      chk("imm", "Immobilised ≥ 3 days or surgery within 4 weeks", "≥ ৩ দিন নড়াচড়াহীন বা ৪ সপ্তাহের মধ্যে অপারেশন", 1.5),
      chk("prev", "Previous DVT or PE", "আগে DVT বা PE", 1.5),
      chk("hae", "Haemoptysis", "কাশির সাথে রক্ত", 1),
      chk("ca", "Malignancy (treatment within 6 months or palliative)", "ক্যানসার (৬ মাসের মধ্যে চিকিৎসা বা প্যালিয়েটিভ)", 1),
    ],
    calc(v) {
      const x = sum(v, this.inputs);
      return r(x, "", 1, x > 4 ? t(">4: PE likely. CT pulmonary angiogram.", ">৪: PE সম্ভাব্য। CT পালমোনারি অ্যাঞ্জিওগ্রাম।") : t("≤4: PE unlikely. D-dimer; if positive, CTPA.", "≤৪: PE-এর সম্ভাবনা কম। ডি-ডাইমার; পজিটিভ হলে CTPA।"), x > 4 ? "warn" : "ok");
    },
    formula: "DVT signs 3, PE most likely 3, HR > 100 1.5, immobilisation/surgery 1.5, previous VTE 1.5, haemoptysis 1, cancer 1. >4 likely.",
    refs: [
      { text: "Wells PS et al. Derivation of a simple clinical model to categorize patients' probability of pulmonary embolism. Thromb Haemost 2000;83:416–20.", url: "https://pubmed.ncbi.nlm.nih.gov/10744147/" },
      { text: "NICE guideline NG158 (2020, updated 2023).", url: "https://www.nice.org.uk/guidance/ng158" },
    ],
  },

  // ---------------- liver
  {
    id: "childpugh", cat: "liver",
    title: t("Child-Pugh score", "চাইল্ড-পিউ স্কোর"),
    desc: t("Severity of chronic liver disease / cirrhosis.", "দীর্ঘমেয়াদি লিভার রোগ / সিরোসিসের তীব্রতা।"),
    inputs: [
      sel("bili", t("Bilirubin", "বিলিরুবিন"), [opt("1", "< 2 mg/dL (< 34 µmol/L)", "< ২ mg/dL (< ৩৪ µmol/L)", 1), opt("2", "2–3 mg/dL (34–50 µmol/L)", "২–৩ mg/dL (৩৪–৫০ µmol/L)", 2), opt("3", "> 3 mg/dL (> 50 µmol/L)", "> ৩ mg/dL (> ৫০ µmol/L)", 3)]),
      sel("alb", t("Albumin", "অ্যালবুমিন"), [opt("1", "> 3.5 g/dL (> 35 g/L)", "> ৩.৫ g/dL", 1), opt("2", "2.8–3.5 g/dL (28–35 g/L)", "২.৮–৩.৫ g/dL", 2), opt("3", "< 2.8 g/dL (< 28 g/L)", "< ২.৮ g/dL", 3)]),
      sel("inr", t("INR", "INR"), [opt("1", "< 1.7", "< ১.৭", 1), opt("2", "1.7–2.3", "১.৭–২.৩", 2), opt("3", "> 2.3", "> ২.৩", 3)]),
      sel("asc", t("Ascites", "অ্যাসাইটিস (পেটে পানি)"), [opt("1", "None", "নেই", 1), opt("2", "Mild / controlled with diuretics", "হালকা / ডাইইউরেটিকে নিয়ন্ত্রিত", 2), opt("3", "Moderate–severe / refractory", "মাঝারি–তীব্র / নিয়ন্ত্রণহীন", 3)]),
      sel("enc", t("Hepatic encephalopathy", "হেপাটিক এনকেফালোপ্যাথি"), [opt("1", "None", "নেই", 1), opt("2", "Grade 1–2 (or controlled)", "গ্রেড ১–২ (বা নিয়ন্ত্রিত)", 2), opt("3", "Grade 3–4 (or refractory)", "গ্রেড ৩–৪ (বা নিয়ন্ত্রণহীন)", 3)]),
    ],
    calc(v) {
      const x = sum(v, this.inputs);
      return r(x, "/ 15", 0, x <= 6 ? t("Class A (5–6): well-compensated", "ক্লাস A (৫–৬): ভালোভাবে সামলানো") : x <= 9 ? t("Class B (7–9): significant functional compromise", "ক্লাস B (৭–৯): কাজ অনেকটা কমে গেছে") : t("Class C (10–15): decompensated", "ক্লাস C (১০–১৫): ডিকম্পেনসেটেড"), x <= 6 ? "ok" : x <= 9 ? "warn" : "bad", [t("In primary biliary cholangitis (PBC) or primary sclerosing cholangitis (PSC), bilirubin bands are < 4, 4–10 and > 10 mg/dL.", "প্রাইমারি বিলিয়ারি কোলাঞ্জাইটিস (PBC) বা প্রাইমারি স্ক্লেরোজিং কোলাঞ্জাইটিসে (PSC) বিলিরুবিনের ভাগ < ৪, ৪–১০ ও > ১০ mg/dL।")]);
    },
    formula: "5 items × 1–3 points. A 5–6, B 7–9, C 10–15.",
    refs: [{ text: "Pugh RNH et al. Transection of the oesophagus for bleeding oesophageal varices. Br J Surg 1973;60:646–9.", url: "https://doi.org/10.1002/bjs.1800600817" }],
  },
  {
    id: "meldna", cat: "liver",
    title: t("MELD-Na", "MELD-Na"),
    desc: t("End-stage liver disease severity (90-day mortality).", "শেষ পর্যায়ের লিভার রোগের তীব্রতা (৯০ দিনের মৃত্যুঝুঁকি)।"),
    inputs: [
      num("bili", t("Bilirubin", "বিলিরুবিন"), null, 0.1, 80, { units: BILI }),
      num("inr", t("INR", "INR"), null, 0.5, 20, { step: 0.01 }),
      num("cr", t("Creatinine", "ক্রিয়েটিনিন"), null, 0.1, 20, { units: CREAT }),
      num("na", t("Sodium", "সোডিয়াম"), t("mmol/L", "mmol/L"), 100, 180),
      sel("dial", t("Dialysis ≥ 2× in the last week (or CVVHD ≥ 24 h)?", "গত সপ্তাহে ≥ ২ বার ডায়ালাইসিস (বা CVVHD ≥ ২৪ ঘণ্টা)?"), [opt("no", "No", "না"), opt("yes", "Yes", "হ্যাঁ")]),
    ],
    calc(v) {
      const x = meldNa(v.bili, v.inr, v.cr, v.na, v.dial === "yes");
      return r(x, "/ 40", 0, x >= 30 ? t("≥30: very high short-term mortality", "≥৩০: স্বল্পমেয়াদি মৃত্যুঝুঁকি খুব বেশি") : x >= 20 ? t("20–29: high", "২০–২৯: বেশি") : x >= 10 ? t("10–19: moderate", "১০–১৯: মাঝারি") : t("<10: lower", "<১০: কম"), x >= 20 ? "bad" : x >= 10 ? "warn" : "ok", [t("US transplant allocation switched to MELD 3.0 in 2023. This is the classic MELD-Na.", "২০২৩ থেকে যুক্তরাষ্ট্রে ট্রান্সপ্লান্টে MELD 3.0 ব্যবহার হয়। এটি পুরনো MELD-Na।"), t("For age 12 and over. Under 12, PELD is used.", "১২ বছর বা তার বেশি বয়সের জন্য। ১২-র কম হলে PELD ব্যবহার হয়।")]);
    },
    formula: "MELD(i) = 0.957·ln(Cr) + 0.378·ln(bili) + 1.120·ln(INR) + 0.643, rounded to 0.1, × 10 (values < 1 set to 1; Cr max 4, or 4 on dialysis). If MELD(i) > 11: MELD-Na = MELD(i) + 1.32·(137 − Na) − 0.033·MELD(i)·(137 − Na), Na limited to 125–137.",
    refs: [
      { text: "Kim WR et al. Hyponatremia and mortality among patients on the liver-transplant waiting list. N Engl J Med 2008;359:1018–26.", url: "https://doi.org/10.1056/NEJMoa0801209" },
      { text: "OPTN Policies, Policy 9: Allocation of Livers and Liver-Intestines (MELD(Na) calculation in force January 2016 – July 2023).", url: "https://optn.transplant.hrsa.gov/policies-bylaws/policies/" },
    ],
  },

  // ---------------- lab
  {
    id: "corrca", cat: "lab",
    title: t("Corrected calcium (for albumin)", "কারেক্টেড ক্যালসিয়াম (অ্যালবুমিন অনুযায়ী)"),
    desc: t("Adjusts total calcium when albumin is low.", "অ্যালবুমিন কম থাকলে মোট ক্যালসিয়াম ঠিক করে।"),
    inputs: [num("ca", t("Total calcium", "মোট ক্যালসিয়াম"), null, 1, 20, { units: CA, step: 0.01 }), num("alb", t("Albumin", "অ্যালবুমিন"), null, 0.5, 6, { units: ALB, step: 0.1 })],
    calc(v) {
      const x = v.ca + 0.8 * (4 - v.alb);
      return r(x, "mg/dL", 2, x < 8.5 ? t("Low (usual range ~8.5–10.5 mg/dL)", "কম (সাধারণ সীমা ~৮.৫–১০.৫ mg/dL)") : x > 10.5 ? t("High (usual range ~8.5–10.5 mg/dL)", "বেশি (সাধারণ সীমা ~৮.৫–১০.৫ mg/dL)") : t("Within usual range", "সাধারণ সীমার মধ্যে"), x < 8.5 || x > 10.5 ? "warn" : "ok", [t(`= ${(x / 4.008).toFixed(2)} mmol/L. Measure ionised calcium if it matters (critically ill, CKD).`, `= ${(x / 4.008).toFixed(2)} mmol/L। গুরুত্বপূর্ণ হলে (গুরুতর অসুস্থ, CKD) আয়নাইজড ক্যালসিয়াম মাপুন।`)]);
    },
    formula: "Corrected Ca (mg/dL) = measured Ca + 0.8 × (4.0 − albumin g/dL). SI: Ca (mmol/L) + 0.02 × (40 − albumin g/L).",
    refs: [{ text: "Formula modified from Payne RB et al. Interpretation of serum calcium in patients with abnormal serum proteins. BMJ 1973;4:643–6 (original factor 1.0 mg/dL per g/dL; 0.8 is the widely used later convention).", url: "https://doi.org/10.1136/bmj.4.5893.643" }],
  },
  {
    id: "corrna", cat: "lab",
    title: t("Corrected sodium (hyperglycaemia)", "কারেক্টেড সোডিয়াম (হাইপারগ্লাইসেমিয়ায়)"),
    desc: t("True sodium when blood glucose is very high (DKA/HHS).", "রক্তে গ্লুকোজ খুব বেশি হলে আসল সোডিয়াম (DKA/HHS)।"),
    inputs: [num("na", t("Measured sodium", "মাপা সোডিয়াম"), t("mmol/L", "mmol/L"), 90, 200), num("glu", t("Glucose", "গ্লুকোজ"), null, 1, 3000, { units: GLU, step: 0.1 })],
    calc(v) {
      const d = Math.max(v.glu - 100, 0) / 100;
      const h = v.na + 2.4 * d, k = v.na + 1.6 * d;
      return r(h, "mmol/L (Hillier 2.4)", 1, h > 145 ? t("High corrected sodium", "কারেক্টেড সোডিয়াম বেশি") : h < 135 ? t("Low corrected sodium", "কারেক্টেড সোডিয়াম কম") : t("Normal corrected sodium (135–145)", "কারেক্টেড সোডিয়াম স্বাভাবিক (১৩৫–১৪৫)"), h > 145 || h < 135 ? "warn" : "ok", [t(`Katz factor 1.6: ${k.toFixed(1)} mmol/L`, `কাটজ ফ্যাক্টর ১.৬: ${k.toFixed(1)} mmol/L`)]);
    },
    formula: "Corrected Na = Na + 2.4 × (glucose mg/dL − 100) ÷ 100 (Hillier). Katz: factor 1.6. Glucose mmol/L × 18 = mg/dL.",
    refs: [
      { text: "Hillier TA et al. Hyponatremia: evaluating the correction factor for hyperglycemia. Am J Med 1999;106:399–403.", url: "https://doi.org/10.1016/S0002-9343(99)00055-8" },
      { text: "Katz MA. Hyperglycemia-induced hyponatremia: calculation of expected serum sodium depression. N Engl J Med 1973;289:843–4.", url: "https://doi.org/10.1056/NEJM197310182891607" },
    ],
  },
  {
    id: "aniongap", cat: "lab",
    title: t("Anion gap (with albumin correction)", "অ্যানায়ন গ্যাপ (অ্যালবুমিন কারেকশন সহ)"),
    desc: t("For metabolic acidosis work-up.", "মেটাবলিক অ্যাসিডোসিস খোঁজার জন্য।"),
    inputs: [
      num("na", t("Sodium", "সোডিয়াম"), t("mmol/L", "mmol/L"), 90, 200),
      num("cl", t("Chloride", "ক্লোরাইড"), t("mmol/L", "mmol/L"), 50, 160),
      num("hco3", t("Bicarbonate", "বাইকার্বনেট"), t("mmol/L", "mmol/L"), 1, 60),
      num("alb", t("Albumin (optional)", "অ্যালবুমিন (ঐচ্ছিক)"), null, 0.5, 6, { units: ALB, step: 0.1, optional: true }),
    ],
    calc(v) {
      const ag = v.na - (v.cl + v.hco3);
      const hasAlb = v.alb != null && !Number.isNaN(v.alb);
      const x = hasAlb ? ag + 2.5 * (4 - v.alb) : ag;
      return r(x, "mmol/L", 1, x > 12 ? t("Raised: consider a high anion gap acidosis (check your lab's reference range)", "বেশি: হাই অ্যানায়ন গ্যাপ অ্যাসিডোসিস ভাবুন (নিজের ল্যাবের রেফারেন্স দেখুন)") : t("Not raised (typical range about 8–12 without K⁺; lab-specific)", "বেশি নয় (K⁺ ছাড়া সাধারণত ৮–১২; ল্যাব অনুযায়ী ভিন্ন)"), x > 12 ? "warn" : "ok", hasAlb ? [t(`Uncorrected gap: ${ag.toFixed(1)} mmol/L`, `কারেকশন ছাড়া: ${ag.toFixed(1)} mmol/L`)] : undefined);
    },
    formula: "AG = Na − (Cl + HCO₃). Albumin-corrected AG = AG + 2.5 × (4.0 − albumin g/dL).",
    refs: [{ text: "Figge J, Jabor A, Kazda A, Fencl V. Anion gap and hypoalbuminemia. Crit Care Med 1998;26:1807–10.", url: "https://doi.org/10.1097/00003246-199811000-00019" }],
  },

  // ---------------- fluids
  {
    id: "drip", cat: "fluids",
    title: t("IV drip rate", "আইভি ড্রিপ রেট"),
    desc: t("Drops per minute and mL per hour.", "মিনিটে কত ফোঁটা এবং ঘণ্টায় কত mL।"),
    inputs: [
      num("vol", t("Volume to give", "কত দিতে হবে"), t("mL", "mL"), 1, 10000),
      num("hrs", t("Over how many hours", "কত ঘণ্টায়"), t("hours", "ঘণ্টা"), 0.1, 72, { step: 0.1 }),
      sel("df", t("Drip set (drop factor)", "ড্রিপ সেট (ড্রপ ফ্যাক্টর)"), [opt("20", "20 drops/mL (standard adult set)", "২০ ফোঁটা/mL (সাধারণ বড়দের সেট)"), opt("15", "15 drops/mL", "১৫ ফোঁটা/mL"), opt("10", "10 drops/mL", "১০ ফোঁটা/mL"), opt("60", "60 drops/mL (micro / paediatric)", "৬০ ফোঁটা/mL (মাইক্রো / শিশুদের)")]),
    ],
    calc(v) {
      const mlh = v.vol / v.hrs;
      const gtt = (v.vol * Number(v.df)) / (v.hrs * 60);
      return r(gtt, t("drops/min", "ফোঁটা/মিনিট"), 0, t(`${mlh.toFixed(1)} mL/hour`, `ঘণ্টায় ${mlh.toFixed(1)} mL`), "info", [t("Check the drop factor printed on your giving-set packet.", "স্যালাইন সেটের প্যাকেটে লেখা ড্রপ ফ্যাক্টর মিলিয়ে নিন।")]);
    },
    formula: "drops/min = volume (mL) × drop factor (drops/mL) ÷ time (min); mL/h = volume ÷ hours",
    refs: [{ text: "Standard infusion arithmetic (see any nursing pharmacology text, e.g. WHO Model Formulary / national nursing curricula).", url: "" }],
  },
  {
    id: "maint", cat: "fluids",
    title: t("Maintenance fluids (Holliday-Segar, 4-2-1)", "মেইনটেন্যান্স ফ্লুইড (হলিডে-সেগার, ৪-২-১)"),
    desc: t("Daily and hourly maintenance volume by weight.", "ওজন অনুযায়ী দিনে ও ঘণ্টায় মেইনটেন্যান্স পরিমাণ।"),
    inputs: [num("wt", t("Weight", "ওজন"), t("kg", "কেজি"), 0.5, 200, { step: 0.1 })],
    calc(v) {
      const { day, hr } = hollidaySegar(v.wt);
      const ex = [];
      if (v.wt > 40) ex.push(t(`If this is an adult: NICE CG174 suggests 25–30 mL/kg/day (${Math.round(25 * v.wt)}–${Math.round(30 * v.wt)} mL/day); the 4-2-1 rule overestimates in adults.`, `প্রাপ্তবয়স্ক হলে: NICE CG174 অনুযায়ী ২৫–৩০ mL/কেজি/দিন (${Math.round(25 * v.wt)}–${Math.round(30 * v.wt)} mL/দিন); বড়দের ক্ষেত্রে ৪-২-১ নিয়ম বেশি দেখায়।`), t("Children and young people: NICE NG29 rarely gives more than 2,500 mL/day (males) or 2,000 mL/day (females).", "শিশু ও কিশোর: NICE NG29 অনুযায়ী সাধারণত দিনে ২,৫০০ mL (ছেলে) বা ২,০০০ mL (মেয়ে)-এর বেশি নয়।"));
      return r(hr, t("mL/hour", "mL/ঘণ্টা"), 0, t(`${Math.round(day)} mL per 24 hours`, `২৪ ঘণ্টায় ${Math.round(day)} mL`), v.wt > 40 ? "warn" : "info", [...ex, t("Not for newborns under 28 days (they need day-of-life rates). ", "২৮ দিনের কম নবজাতকের জন্য নয় (তাদের জন্মের দিন অনুযায়ী হিসাব)। "), t("Use isotonic fluid (e.g. 0.9% saline with dextrose or balanced solution) for maintenance in children (AAP 2018, NICE NG29). Adjust for deficit, losses, renal/heart disease, and neonates.", "শিশুদের মেইনটেন্যান্সে আইসোটোনিক ফ্লুইড দিন (AAP ২০১৮, NICE NG29)। ঘাটতি, ক্ষতি, কিডনি/হার্টের রোগ ও নবজাতকের জন্য আলাদা হিসাব।")]);
    },
    formula: "Per day: 100 mL/kg for the first 10 kg + 50 mL/kg for the next 10 kg + 20 mL/kg above 20 kg. Per hour: 4 / 2 / 1 mL/kg.",
    refs: [
      { text: "Holliday MA, Segar WE. The maintenance need for water in parenteral fluid therapy. Pediatrics 1957;19:823–32.", url: "https://pubmed.ncbi.nlm.nih.gov/13431307/" },
      { text: "NICE guideline CG174. Intravenous fluid therapy in adults in hospital (2013, updated 2017).", url: "https://www.nice.org.uk/guidance/cg174" },
      { text: "NICE guideline NG29. Intravenous fluid therapy in children and young people in hospital (2015, updated 2020).", url: "https://www.nice.org.uk/guidance/ng29" },
      { text: "Feld LG et al. Clinical Practice Guideline: Maintenance Intravenous Fluids in Children. Pediatrics 2018;142:e20183083.", url: "https://doi.org/10.1542/peds.2018-3083" },
    ],
  },
  {
    id: "parkland", cat: "fluids",
    title: t("Burns fluid (Parkland)", "পোড়া রোগীর ফ্লুইড (পার্কল্যান্ড)"),
    desc: t("First-24-hour crystalloid estimate for burns.", "পোড়ার প্রথম ২৪ ঘণ্টার ফ্লুইডের (রিঙ্গার্স ল্যাকটেট) আনুমানিক হিসাব।"),
    inputs: [wtIn, num("tbsa", t("Burn area (partial + full thickness)", "পোড়ার এলাকা (পার্শিয়াল + ফুল থিকনেস)"), t("% TBSA", "% TBSA"), 1, 100), num("since", t("Hours since the burn", "পোড়ার পর কত ঘণ্টা"), t("hours", "ঘণ্টা"), 0, 24, { optional: true })],
    calc(v) {
      const total = 4 * v.wt * v.tbsa;
      const since = Number.isNaN(v.since) || v.since == null ? 0 : v.since;
      const first = total / 2;
      const left8 = Math.max(8 - since, 0);
      const rate1 = left8 >= 2 ? first / left8 : null;
      const ex = [t(`First half: ${Math.round(first)} mL by hour 8 after the burn${rate1 ? ` (≈ ${Math.round(rate1)} mL/h now, minus any fluid already given)` : ""}. Second half over the next 16 h (≈ ${Math.round(first / 16)} mL/h).`, `প্রথম অর্ধেক: পোড়ার ৮ ঘণ্টার মধ্যে ${Math.round(first)} mL${rate1 ? ` (এখন ≈ ${Math.round(rate1)} mL/ঘণ্টা, আগে যা দেওয়া হয়েছে তা বাদ দিয়ে)` : ""}। বাকি অর্ধেক পরের ১৬ ঘণ্টায় (≈ ${Math.round(first / 16)} mL/ঘণ্টা)।`), t("Ringer's lactate. Titrate to urine output (adults 0.5 mL/kg/h). Many centres now start at 2 mL/kg/%TBSA in adults (ATLS 10th edition; ABA ABLS). High-voltage electrical burns: start at 4 mL/kg/%TBSA.", "রিঙ্গার্স ল্যাকটেট। প্রস্রাবের পরিমাণ দেখে ঠিক করুন (বড়দের ০.৫ mL/কেজি/ঘণ্টা)। অনেক কেন্দ্র এখন বড়দের ২ mL/কেজি/%TBSA দিয়ে শুরু করে (ATLS ১০ম সংস্করণ; ABA ABLS)। হাই-ভোল্টেজ বৈদ্যুতিক পোড়ায় ৪ mL/কেজি/%TBSA দিয়ে শুরু।")];
      if (since > 6) ex.unshift(t("Late presentation: do not try to 'catch up' the first-half volume quickly. Subtract fluid already given, titrate to urine output and haemodynamics, and get burns specialist advice.", "দেরিতে আসা রোগী: প্রথম অর্ধেকের ঘাটতি তাড়াহুড়ো করে পূরণ করবেন না। আগে দেওয়া ফ্লুইড বাদ দিন, প্রস্রাব ও রক্তচাপ দেখে ঠিক করুন, বার্ন বিশেষজ্ঞের পরামর্শ নিন।"));
      ex.push(t("Children: ABA starts at 3 mL/kg/%TBSA; add maintenance fluid with dextrose; urine target 1 mL/kg/h under 30 kg.", "শিশু: ABA অনুযায়ী ৩ mL/কেজি/%TBSA দিয়ে শুরু; সাথে ডেক্সট্রোজসহ মেইনটেন্যান্স ফ্লুইড; ৩০ কেজির নিচে প্রস্রাবের লক্ষ্য ১ mL/কেজি/ঘণ্টা।"));
      if (v.tbsa < 20) ex.unshift(t("Formal resuscitation is usually for ≥ 20% TBSA in adults (≥ 10–15% in children).", "সাধারণত বড়দের ≥ ২০% (শিশুদের ≥ ১০–১৫%) পোড়ায় ফর্মাল রিসাসিটেশন লাগে।"));
      return r(total, t("mL in 24 h", "mL ২৪ ঘণ্টায়"), 0, t("Starting estimate only", "শুধু শুরুর আনুমানিক হিসাব"), "info", ex);
    },
    formula: "Total (mL) = 4 × weight (kg) × %TBSA; half in the first 8 h from the time of burn, half over the next 16 h. Do not count superficial (1st-degree) burns.",
    refs: [
      { text: "Baxter CR, Shires T. Physiological response to crystalloid resuscitation of severe burns. Ann N Y Acad Sci 1968;150:874–94.", url: "https://doi.org/10.1111/j.1749-6632.1968.tb14738.x" },
      { text: "Pham TN, Cancio LC, Gibran NS. American Burn Association practice guidelines: burn shock resuscitation. J Burn Care Res 2008;29:257–66.", url: "https://doi.org/10.1097/BCR.0b013e31815f3876" },
      { text: "American College of Surgeons. Advanced Trauma Life Support (ATLS), 10th edition, 2018: thermal injuries (2 mL/kg/%TBSA in adults, 3 in children, 4 for electrical burns).", url: "" },
    ],
  },

  // ---------------- obstetrics / newborn
  {
    id: "edd", cat: "obs",
    title: t("Due date & gestational age (from LMP)", "ডেলিভারির সম্ভাব্য তারিখ ও গর্ভকাল (LMP থেকে)"),
    desc: t("Naegele's rule with cycle-length adjustment.", "নেগেলের নিয়ম, মাসিক চক্রের দৈর্ঘ্য অনুযায়ী।"),
    inputs: [{ id: "lmp", type: "date", label: t("First day of last menstrual period", "শেষ মাসিকের প্রথম দিন") }, num("cycle", t("Usual cycle length", "সাধারণ চক্রের দৈর্ঘ্য"), t("days", "দিন"), 21, 45, { def: 28 })],
    calc(v) {
      const p = pregnancyDates(v.lmp, v.cycle || 28);
      if (p.totalDays < 0) return r(NaN, "", 0, t("Too early to date: the LMP date (adjusted for cycle length) is after today. Check the date.", "এখনো হিসাবের সময় হয়নি: চক্র অনুযায়ী ঠিক করা LMP আজকের পরে পড়ছে। তারিখটি দেখে নিন।"), "bad");
      if (p.gaWeeks >= 44) return r(NaN, "", 0, t("More than 44 weeks since the LMP: check the date.", "LMP থেকে ৪৪ সপ্তাহের বেশি: তারিখটি দেখে নিন।"), "bad");
      const tri = p.gaWeeks < 14 ? t("1st trimester", "প্রথম ত্রৈমাসিক") : p.gaWeeks < 28 ? t("2nd trimester", "দ্বিতীয় ত্রৈমাসিক") : t("3rd trimester", "তৃতীয় ত্রৈমাসিক");
      return r(`${p.gaWeeks}w ${p.gaDays}d`, "", 0, tri, p.gaWeeks >= 42 ? "bad" : p.gaWeeks >= 41 ? "warn" : "info", [t(`Estimated due date: ${p.edd}`, `সম্ভাব্য ডেলিভারির তারিখ: ${p.edd}`), t("A first-trimester ultrasound (CRL) is more accurate; redate if it differs by more than 5–7 days (ACOG).", "প্রথম ত্রৈমাসিকের আল্ট্রাসাউন্ড (CRL) বেশি নির্ভুল; ৫–৭ দিনের বেশি পার্থক্য হলে তারিখ বদলান (ACOG)।")]);
    },
    formula: "EDD = LMP + 280 days + (cycle length − 28). GA = today − LMP − (cycle length − 28).",
    refs: [{ text: "ACOG Committee Opinion No. 700: Methods for estimating the due date. Obstet Gynecol 2017;129:e150–4.", url: "https://doi.org/10.1097/AOG.0000000000002046" }],
  },
  {
    id: "apgar", cat: "obs",
    title: t("APGAR score", "অ্যাপগার স্কোর"),
    desc: t("Newborn condition at 1 and 5 minutes.", "জন্মের ১ ও ৫ মিনিটে নবজাতকের অবস্থা।"),
    inputs: [
      sel("a", t("Appearance (colour)", "গায়ের রং"), [opt("0", "0 · Blue or pale all over", "০ · পুরো শরীর নীল বা ফ্যাকাশে", 0), opt("1", "1 · Pink body, blue hands/feet", "১ · শরীর গোলাপি, হাত-পা নীল", 1), opt("2", "2 · Pink all over", "২ · পুরো শরীর গোলাপি", 2)]),
      sel("p", t("Pulse", "পালস"), [opt("0", "0 · Absent", "০ · নেই", 0), opt("1", "1 · Below 100/min", "১ · ১০০/মিনিটের নিচে", 1), opt("2", "2 · 100/min or more", "২ · ১০০/মিনিট বা বেশি", 2)]),
      sel("g", t("Grimace (reflex irritability)", "মুখ ভেংচি (রিফ্লেক্স)"), [opt("0", "0 · No response", "০ · কোনো সাড়া নেই", 0), opt("1", "1 · Grimace", "১ · মুখ কুঁচকায়", 1), opt("2", "2 · Cry, cough or sneeze", "২ · কাঁদে, কাশে বা হাঁচি দেয়", 2)]),
      sel("ac", t("Activity (muscle tone)", "নড়াচড়া (পেশির টান)"), [opt("0", "0 · Limp", "০ · নিস্তেজ", 0), opt("1", "1 · Some flexion", "১ · একটু ভাঁজ করে", 1), opt("2", "2 · Active motion", "২ · সক্রিয়ভাবে নড়ে", 2)]),
      sel("rsp", t("Respiration", "শ্বাস"), [opt("0", "0 · Absent", "০ · নেই", 0), opt("1", "1 · Slow, irregular, weak cry", "১ · ধীর, অনিয়মিত, দুর্বল কান্না", 1), opt("2", "2 · Good, crying", "২ · ভালো, জোরে কাঁদে", 2)]),
    ],
    calc(v) {
      const x = sum(v, this.inputs);
      return r(x, "/ 10", 0, x >= 7 ? t("7–10: reassuring", "৭–১০: আশ্বস্তকর") : x >= 4 ? t("4–6: moderately abnormal", "৪–৬: মাঝারি অস্বাভাবিক") : t("0–3: low", "০–৩: কম"), x >= 7 ? "ok" : x >= 4 ? "warn" : "bad", [t("Do not wait for the 1-minute APGAR to start resuscitation.", "রিসাসিটেশন শুরু করতে ১ মিনিটের অ্যাপগারের জন্য অপেক্ষা করবেন না।")]);
    },
    formula: "5 signs × 0–2 points.",
    refs: [
      { text: "Apgar V. A proposal for a new method of evaluation of the newborn infant. Curr Res Anesth Analg 1953;32:260–7.", url: "https://pubmed.ncbi.nlm.nih.gov/13083014/" },
      { text: "AAP Committee on Fetus and Newborn & ACOG. The Apgar Score. Pediatrics 2015;136:819–22.", url: "https://doi.org/10.1542/peds.2015-2651" },
    ],
  },
];
