// WHO Child Growth Standards (2006), 0–5 years: z-scores by the LMS method.
// Tables (data/who-growth.json, loaded on demand): daily LMS by age, 0.1 cm LMS by length/height.
// Each table: { x0, step, v: [[L, M, S], ...] }.

const t = (en, bn) => ({ en, bn });

export function lmsAt(table, x) {
  if (!table) return null;
  const pos = (x - table.x0) / table.step;
  const n = table.v.length;
  if (pos < -1e-9 || pos > n - 1 + 1e-9) return null;
  const i = Math.min(Math.floor(pos + 1e-9), n - 2), f = Math.max(0, Math.min(1, pos - i));
  const a = table.v[i], b = table.v[i + 1];
  return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])];
}

const atZ = (L, M, S, z) => M * (1 + L * S * z) ** (1 / L);

// restricted = WHO adjustment beyond ±3 SD (used for weight-based indicators, not for length/height)
export function zscore(y, lms, restricted) {
  const [L, M, S] = lms;
  let z = Math.abs(L) < 1e-9 ? Math.log(y / M) / S : ((y / M) ** L - 1) / (L * S);
  if (restricted && z > 3) {
    const sd3 = atZ(L, M, S, 3), sd23 = sd3 - atZ(L, M, S, 2);
    z = 3 + (y - sd3) / sd23;
  } else if (restricted && z < -3) {
    const sd3 = atZ(L, M, S, -3), sd23 = atZ(L, M, S, -2) - sd3;
    z = -3 + (y - sd3) / sd23;
  }
  return z;
}

export function percentile(z) {
  // Abramowitz–Stegun 7.1.26 normal CDF approximation (error < 1.5e-7)
  const x = Math.abs(z) / Math.SQRT2, k = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * k - 1.453152027) * k) + 1.421413741) * k - 0.284496736) * k + 0.254829592) * k * Math.exp(-x * x);
  return 50 * (1 + Math.sign(z) * erf);
}

export const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);

// Main entry. W = tables; sex "m"|"f", ageDays (integer), wt kg, ht = length/height cm, measured "lying"|"standing"
export function growth(W, { sex, ageDays, wt, ht, measured }) {
  const under2 = ageDays < 731; // WHO: length (lying) below 731 days, height (standing) from 731 days
  const has = (x) => x != null && !Number.isNaN(x);
  if (!(ageDays >= 0) || ageDays > 1826) return { error: "age" };
  let h = ht;
  if (has(h)) {
    if (under2 && measured === "standing") h += 0.7;
    if (!under2 && measured === "lying") h -= 0.7;
  }
  const out = { adjHeight: h };
  if (has(wt)) { const l = lmsAt(W[`wfa_${sex}`], ageDays); if (l) out.waz = zscore(wt, l, true); }
  if (has(h)) { const l = lmsAt(W[`lhfa_${sex}`], ageDays); if (l) out.haz = zscore(h, l, false); }
  if (has(wt) && has(h)) {
    const l = lmsAt(W[(under2 ? "wfl_" : "wfh_") + sex], h);
    if (l) out.whz = zscore(wt, l, true);
    const b = wt / (h / 100) ** 2;
    const lb = lmsAt(W[`bfa_${sex}`], ageDays);
    if (lb) { out.baz = zscore(b, lb, true); out.bmi = b; }
  }
  return out;
}

export function classify(k, z) {
  if (z == null || Number.isNaN(z)) return null;
  if (k === "whz" || k === "baz") {
    if (k === "whz" && z < -3) return [t("Severe wasting (SAM)", "মারাত্মক কৃশতা (মারাত্মক তীব্র অপুষ্টি, SAM)"), "bad"];
    if (k === "whz" && z < -2) return [t("Wasting (MAM)", "কৃশতা (মাঝারি তীব্র অপুষ্টি, MAM)"), "warn"];
    if (z < -3) return [t("Severely wasted", "মারাত্মক কৃশ"), "bad"];
    if (z < -2) return [t("Wasted", "কৃশ"), "warn"];
    if (z > 3) return [t("Obese", "স্থূল"), "bad"];
    if (z > 2) return [t("Overweight", "অতিরিক্ত ওজন"), "warn"];
    if (z > 1) return [t("Possible risk of overweight", "অতিরিক্ত ওজনের ঝুঁকি থাকতে পারে"), "info"];
    return [t("Normal", "স্বাভাবিক"), "ok"];
  }
  if (k === "haz") {
    if (z < -3) return [t("Severely stunted", "তীব্র খর্বতা"), "bad"];
    if (z < -2) return [t("Stunted", "খর্বতা (বয়সের তুলনায় খাটো)"), "warn"];
    if (z > 3) return [t("Very tall (rarely a problem; check for endocrine causes)", "অনেক লম্বা (সাধারণত সমস্যা নয়; হরমোনের কারণ দেখুন)"), "info"];
    return [t("Normal", "স্বাভাবিক"), "ok"];
  }
  if (k === "waz") {
    if (z < -3) return [t("Severely underweight", "তীব্র কম ওজন"), "bad"];
    if (z < -2) return [t("Underweight", "কম ওজন"), "warn"];
    if (z > 1) return [t("Possible growth problem: check weight-for-length/height", "বৃদ্ধির সমস্যা থাকতে পারে: উচ্চতা অনুযায়ী ওজন দেখুন"), "info"];
    return [t("Normal", "স্বাভাবিক"), "ok"];
  }
  return null;
}

export function muac(mm, months) {
  if (months < 6 || months >= 60) return [t("MUAC cut-offs apply to children 6–59 months", "MUAC কাট-অফ ৬–৫৯ মাসের শিশুদের জন্য"), "info"];
  if (mm < 115) return [t("< 115 mm: severe acute malnutrition (SAM)", "< ১১৫ মিমি: মারাত্মক তীব্র অপুষ্টি (SAM)"), "bad"];
  if (mm < 125) return [t("115–124 mm: moderate acute malnutrition (MAM)", "১১৫–১২৪ মিমি: মাঝারি তীব্র অপুষ্টি (MAM)"), "warn"];
  return [t("≥ 125 mm: no acute malnutrition by MUAC", "≥ ১২৫ মিমি: MUAC অনুযায়ী SAM বা MAM নেই"), "ok"];
}

export const GROWTH_META = {
  id: "growth", cat: "child",
  title: t("Child growth z-scores (WHO, 0–5 years)", "শিশুর বৃদ্ধি z-স্কোর (WHO, ০–৫ বছর)"),
  desc: t("Weight, length/height and BMI against the WHO standards, with MUAC.", "ওজন, দৈর্ঘ্য/উচ্চতা ও BMI WHO মানদণ্ডের সাথে তুলনা, MUAC সহ।"),
  formula: "z = ((y/M)^L − 1) ÷ (L·S), using the WHO LMS values for the child's sex and age (or length/height). For weight-based indicators beyond ±3 SD the WHO restricted method is used. Children under 24 months are measured lying (length), older children standing (height); a 0.7 cm adjustment is applied when the other position was used. Daily LMS values by age and 0.1 cm values by length/height, as in WHO Anthro.",
  refs: [
    { text: "WHO Multicentre Growth Reference Study Group. WHO Child Growth Standards: length/height-for-age, weight-for-age, weight-for-length, weight-for-height and BMI-for-age. Methods and development. Geneva: WHO, 2006.", url: "https://www.who.int/publications/i/item/924154693X" },
    { text: "WHO & UNICEF. WHO child growth standards and the identification of severe acute malnutrition in infants and children: a joint statement. 2009.", url: "https://www.who.int/publications/i/item/9789241598163" },
    { text: "Daily LMS tables as distributed with WHO's anthro package (WorldHealthOrganization/anthro, data-raw/growthstandards).", url: "https://github.com/WorldHealthOrganization/anthro" },
  ],
};
