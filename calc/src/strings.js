// Interface text for the calculators. English and Bangla live here; other languages come from
// calc/i18n/<lang>.json, keyed by the English text with every number replaced by {0}, {1}, …
// (see keyOf). tools/strings.mjs collects every key, so a new string here must be re-extracted.

export const LANGS = { en: "English", bn: "বাংলা", es: "Español", pt: "Português", fr: "Français", ru: "Русский", tr: "Türkçe" };

const NUM = /\d+(?:[.,]\d+)*/g;
/** English text → dictionary key: each number becomes a numbered placeholder. */
export const keyOf = (s) => { let i = 0; return String(s).replace(NUM, () => `{${i++}}`); };
/** Translate one {en, bn} text with a dictionary for another language; English when it has no entry. */
export function translate(o, dict) {
  const tr = dict[keyOf(o.en)];
  if (!tr) return o.en;
  const nums = String(o.en).match(NUM) || [];
  return tr.replace(/\{(\d+)\}/g, (_, k) => nums[k] ?? "");
}

export const UI = {
  calcs: { en: "Calculators", bn: "ক্যালকুলেটর" },
  title: { en: "Clinical calculators", bn: "ক্লিনিক্যাল ক্যালকুলেটর" },
  search: { en: "Search calculators…", bn: "ক্যালকুলেটর খুঁজুন…" },
  all: { en: "All calculators", bn: "সব ক্যালকুলেটর" },
  result: { en: "Result", bn: "ফলাফল" },
  fill: { en: "Fill in the fields to see the result.", bn: "ফলাফল দেখতে ঘরগুলো পূরণ করুন।" },
  how: { en: "How it's calculated", bn: "কীভাবে হিসাব হয়" },
  refs: { en: "References", bn: "রেফারেন্স" },
  reset: { en: "Clear", bn: "মুছুন" },
  optional: { en: "optional", bn: "ঐচ্ছিক" },
  disclaimer: { en: "Educational aid for health professionals. Check every result against your own clinical judgement and local guidelines.", bn: "স্বাস্থ্যকর্মীদের শেখার সহায়িকা। প্রতিটি ফলাফল নিজের ক্লিনিক্যাল বিবেচনা ও স্থানীয় গাইডলাইনের সাথে মিলিয়ে নিন।" },
  none: { en: "No calculator found.", bn: "কোনো ক্যালকুলেটর পাওয়া যায়নি।" },
  offline: { en: "Works offline after the first visit. Nothing you type leaves your phone.", bn: "একবার খোলার পর ইন্টারনেট ছাড়াও চলে। আপনি যা লেখেন তা ফোনের বাইরে যায় না।" },
  range: { en: "Outside the expected range. Check the value.", bn: "প্রত্যাশিত সীমার বাইরে। মানটি আবার দেখুন।" },
  fixInput: { en: "Check the highlighted value: it is outside the range this calculator accepts.", bn: "চিহ্নিত মানটি দেখুন: এটি এই ক্যালকুলেটরের গ্রহণযোগ্য সীমার বাইরে।" },
  copy: { en: "Copy result", bn: "ফলাফল কপি" },
  copied: { en: "Copied", bn: "কপি হয়েছে" },
  topics: { en: "Topics", bn: "টপিক" },
  about: { en: "About", bn: "পরিচিতি" },
  language: { en: "Language", bn: "ভাষা" },
  unit: { en: "Unit", bn: "একক" },
  theme: { en: "Theme", bn: "থিম" },
  machine: { en: "Machine translation, checked for medical terms. The English text is the reference.", bn: "" },
  count: (n) => ({ en: `${n} calculators, each with its formula and original reference.`, bn: `${n}টি ক্যালকুলেটর, প্রতিটির সাথে মূল সূত্র ও রেফারেন্স।` }),
};

export const GROWTH_UI = {
  waz: { en: "Weight-for-age", bn: "বয়স অনুযায়ী ওজন" },
  haz: { en: "Length/height-for-age", bn: "বয়স অনুযায়ী দৈর্ঘ্য/উচ্চতা" },
  whz: { en: "Weight-for-length/height", bn: "দৈর্ঘ্য/উচ্চতা অনুযায়ী ওজন" },
  baz: { en: "BMI-for-age", bn: "বয়স অনুযায়ী BMI" },
  years: (n) => ({ en: `${n}y`, bn: `${n} বছর` }),
  caption: { en: "Weight-for-age (kg). Lines: −3, −2, 0 (median), +2, +3 SD.", bn: "বয়স অনুযায়ী ওজন (কেজি)। লাইন: −৩, −২, ০ (মধ্যমা), +২, +৩ SD।" },
  boys: { en: "Boys", bn: "ছেলে" },
  girls: { en: "Girls", bn: "মেয়ে" },
  over5: { en: "This calculator covers 0–5 years (WHO Child Growth Standards).", bn: "এই হিসাব ০–৫ বছরের শিশুদের জন্য (WHO Child Growth Standards)।" },
  age: (y, m, d) => ({ en: `Age: ${y} y ${m} m (${d} days)`, bn: `বয়স: ${y} বছর ${m} মাস (${d} দিন)` }),
  pct: { en: "pct", bn: "পার্সেন্টাইল" },
  oedemaSam: { en: "Bilateral pitting oedema = severe acute malnutrition (SAM) regardless of z-scores. Weight-based z-scores are unreliable.", bn: "দুই পায়ে পিটিং ইডিমা = মারাত্মক তীব্র অপুষ্টি (SAM), z-স্কোর যা-ই হোক। ওজনভিত্তিক z-স্কোর ভুল দেখাতে পারে।" },
  addStand: { en: "Under 2 years measured standing: 0.7 cm added.", bn: "২ বছরের কম, দাঁড়িয়ে মাপা: +০.৭ সেমি যোগ করা হয়েছে।" },
  subLying: { en: "2 years or older measured lying: 0.7 cm subtracted.", bn: "২ বছর বা বেশি, শুইয়ে মাপা: ০.৭ সেমি বাদ দেওয়া হয়েছে।" },
  preterm: { en: "Born preterm? Use corrected age (age minus weeks born early) until about 24 months.", bn: "সময়ের আগে জন্ম? প্রায় ২৪ মাস পর্যন্ত সংশোধিত বয়স (বয়স থেকে যত সপ্তাহ আগে জন্ম তা বাদ) ব্যবহার করুন।" },
  implausible: { en: "Implausible: check the measurement", bn: "অসম্ভাব্য মান: মাপটি আবার দেখুন" },
  sex: { en: "Sex", bn: "লিঙ্গ" },
  boy: { en: "Boy", bn: "ছেলে" },
  girl: { en: "Girl", bn: "মেয়ে" },
  dob: { en: "Date of birth", bn: "জন্ম তারিখ" },
  visit: { en: "Date measured", bn: "মাপার তারিখ" },
  wt: { en: "Weight", bn: "ওজন" },
  kg: { en: "kg", bn: "কেজি" },
  ht: { en: "Length / height", bn: "দৈর্ঘ্য / উচ্চতা" },
  cm: { en: "cm", bn: "সেমি" },
  measured: { en: "Measured", bn: "কীভাবে মাপা" },
  lying: { en: "Lying down (length)", bn: "শুইয়ে (দৈর্ঘ্য)" },
  standing: { en: "Standing (height)", bn: "দাঁড়িয়ে (উচ্চতা)" },
  muac: { en: "MUAC (optional)", bn: "MUAC (ঐচ্ছিক)" },
  mm: { en: "mm", bn: "মিমি" },
  oedema: { en: "Bilateral pitting oedema", bn: "দুই পায়ে পিটিং ইডিমা আছে" },
};
