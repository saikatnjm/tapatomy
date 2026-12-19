// Lab tests for the Tapatomy report explainer. Pure data + small pure functions (no DOM), so everything is unit-tested.
// The range printed on the person's OWN report always wins; `ref` is only a cited fallback ("typical range").
// Everything is stored in a canonical ("base") unit: units[0]. Other units convert as base = value × f + (o || 0).
//
// Test fields:
//   id, panels[], name{en,bn}, aka (search words, incl. Bangla and "Banglish"), kind: "num" (default) | "qual"
//   units [{u, f, o?, dp}]       dp = decimals to show typical ranges in that unit
//   ref(p) → [lo, hi] | null     p = {sex: "m"|"f", age: years|NaN, preg: bool}; null side = no limit; null = no fallback
//   bands [{min, key, lvl}]      fixed decision cut-offs (diabetes, lipids, eGFR, vitamin D), highest first; key → BAND
//   flags(v, p) → [{lvl: "urgent"|"soon", text}]   values that need a doctor today ("urgent") or soon ("soon")
//   what, low, high, doctor, note: {en, bn}         plain-language explanations
//   src: keys of SOURCES
//   options (qual tests): [{v, label, st: "normal"|"low"|"high"|"border"}]
// Data model for a report (also what a future photo/OCR reader should produce): see engine.js `Report`.
//
// Reviewed on 2026-12-19 by a separate reviewer model (Fable) against the cited sources; all 31 findings applied
// (see labs/FACTCHECK.md). A clinician's sign-off is still recommended before each content change goes live.
// snap: decimals the base value is rounded to before comparing (published cut-offs are rounded pairs, 126 mg/dL = 7.0).
// band.alt {unitIndex: cut-off in that unit}: published cut-off when the value was typed in another unit (lipids in mmol/L).
// bandsPreg: bands used instead in pregnancy. refU {unitIndex: (p) → range in that unit}: fallback when typed in that unit.

const t = (en, bn) => ({ en, bn });
const adult = (p) => !(p.age < 18);
const F = (lvl, text) => ({ lvl, text });
const today = (en, bn) => F("urgent", t(en, bn));
const soon = (en, bn) => F("soon", t(en, bn));
const LOW_SUGAR = soon("Lower than usual. If you take diabetes medicine this is low sugar: eat or drink something sweet when it happens and tell your doctor. If you take none and feel well, a value just under 3.9 is often normal.",
  "স্বাভাবিকের চেয়ে কম। ডায়াবেটিসের ওষুধ খেলে এটি সুগার কমে যাওয়া: এমন হলে মিষ্টি কিছু খান বা পান করুন আর ডাক্তারকে জানান। কোনো ওষুধ না খেলে আর ভালো থাকলে ৩.৯-এর সামান্য নিচে থাকা প্রায়ই স্বাভাবিক।");
const VLOW_SUGAR = today("Very low sugar. If you feel shaky, sweaty, confused or drowsy now, take sugar or a sweet drink at once and get help. Tell your doctor today.",
  "সুগার অনেক কম। এখন কাঁপুনি, ঘাম, বিভ্রান্তি বা ঘুমঘুম লাগলে সঙ্গে সঙ্গে চিনি বা মিষ্টি শরবত খান এবং সাহায্য নিন। আজই ডাক্তারকে জানান।");
// gestational diabetes cut-offs (WHO 2013), used instead of the usual bands when "pregnant" is ticked
const GDM_FAST = [{ min: 7.0, key: "dmPreg", lvl: "high" }, { min: 5.1, key: "gdm", lvl: "high" }];
const GDM_2H = [{ min: 11.1, key: "dmPreg", lvl: "high" }, { min: 8.5, key: "gdm", lvl: "high" }];

// shared unit lists (canonical first)
const U_CELLS = [{ u: "/cumm (/µL)", f: 1, dp: 0 }, { u: "×10⁹/L (×10³/µL)", f: 1000, dp: 1 }];
const U_GLU = [{ u: "mmol/L", f: 1, dp: 1 }, { u: "mg/dL", f: 1 / 18, dp: 0 }]; // ×18, the factor ADA/WHO cut-offs use (126 mg/dL = 7.0 mmol/L)
const U_CHOL = [{ u: "mg/dL", f: 1, dp: 0 }, { u: "mmol/L", f: 38.67, dp: 2 }];
const U_TG = [{ u: "mg/dL", f: 1, dp: 0 }, { u: "mmol/L", f: 88.57, dp: 2 }];
const U_GDL = [{ u: "g/dL", f: 1, dp: 1 }, { u: "g/L", f: 0.1, dp: 0 }];
const U_MMOL = [{ u: "mmol/L (mEq/L)", f: 1, dp: 1 }];
const U_IU = [{ u: "U/L (IU/L)", f: 1, dp: 0 }];
const U_HPF = [{ u: "/HPF", f: 1, dp: 0 }];

// qualitative result scales
const NEG = (st = "normal") => ({ v: "neg", label: t("Negative / Nil", "নেগেটিভ / নেই"), st });
const POS = { v: "pos", label: t("Positive", "পজিটিভ"), st: "high" };
const EQV = { v: "eqv", label: t("Equivocal / borderline", "অস্পষ্ট / বর্ডারলাইন"), st: "border" };
const PLUS = (max) => [NEG(), { v: "tr", label: t("Trace", "ট্রেস"), st: "border" },
  ...["1+", "2+", "3+", "4+"].slice(0, max).map((v) => ({ v, label: t(v, v.replace("1", "১").replace("2", "২").replace("3", "৩").replace("4", "৪")), st: "high" }))];

export const PANELS = [
  { id: "cbc", name: t("CBC (blood count)", "সিবিসি (রক্তের কাউন্ট)") },
  { id: "kidney", name: t("Kidney", "কিডনি") },
  { id: "lft", name: t("Liver (LFT)", "লিভার (এলএফটি)") },
  { id: "sugar", name: t("Sugar / HbA1c", "সুগার / এইচবিএ১সি") },
  { id: "lipid", name: t("Lipid profile", "লিপিড প্রোফাইল") },
  { id: "thyroid", name: t("Thyroid", "থাইরয়েড") },
  { id: "elec", name: t("Electrolytes", "ইলেকট্রোলাইট") },
  { id: "urine", name: t("Urine R/E", "প্রস্রাব আর/ই") },
  { id: "dengue", name: t("Dengue", "ডেঙ্গু"), order: ["ns1", "igm", "igg", "plt", "pcv", "wbc"] },
  { id: "other", name: t("CRP, ESR, ferritin, vitamin D, uric acid", "সিআরপি, ইএসআর, ফেরিটিন, ভিটামিন ডি, ইউরিক এসিড") },
];

export const TESTS = [
  // ------------------------------------------------------------------ CBC
  {
    id: "hb", panels: ["cbc"], name: t("Haemoglobin (Hb)", "হিমোগ্লোবিন (Hb)"), aka: "hb hgb hemoglobin haemoglobin rokto roktoshollota anemia anaemia হিমোগ্লোবিন রক্ত রক্তস্বল্পতা",
    units: U_GDL,
    // WHO 2024 anaemia cut-offs give only a lower limit; the upper limit is a common lab value.
    ref: (p) => {
      if (p.preg) return [11, null];
      if (p.age < 0.5) return null;
      if (p.age < 2) return [10.5, null];
      if (p.age < 5) return [11, null];
      if (p.age < 12) return [11.5, null];
      if (p.age < 15) return [12, null];
      return p.sex === "f" ? [12, 15.5] : [13, 17.5];
    },
    flags: (v) => v < 7 ? [today("Very low haemoglobin. Please see a doctor today.", "হিমোগ্লোবিন অনেক কম। আজই ডাক্তার দেখান।")]
      : v < 8 ? [soon("Quite low haemoglobin. See a doctor within a few days.", "হিমোগ্লোবিন বেশ কম। কয়েক দিনের মধ্যে ডাক্তার দেখান।")] : [],
    what: t("Haemoglobin is the protein in red blood cells that carries oxygen. It is the main number used to check for anaemia.",
      "হিমোগ্লোবিন লোহিত রক্তকণিকার ভেতরের প্রোটিন, যা সারা শরীরে অক্সিজেন বয়ে নেয়। রক্তস্বল্পতা (অ্যানিমিয়া) আছে কি না, তা মূলত এই সংখ্যা দেখেই বোঝা হয়।"),
    low: t("Low haemoglobin means anaemia, which can cause tiredness, breathlessness and pale skin. Common causes: iron deficiency (heavy periods, pregnancy, worms, a poor diet, slow bleeding from the stomach or gut), vitamin B12 or folate deficiency, thalassaemia trait, and long-term kidney or other illness.",
      "হিমোগ্লোবিন কম মানে রক্তস্বল্পতা; এতে ক্লান্তি, শ্বাসকষ্ট, ফ্যাকাশে ভাব হতে পারে। সাধারণ কারণ: আয়রনের ঘাটতি (মাসিকে বেশি রক্ত যাওয়া, গর্ভাবস্থা, কৃমি, খাবারে আয়রন কম, পাকস্থলী বা অন্ত্র থেকে ধীরে রক্ত যাওয়া), ভিটামিন বি১২ বা ফোলেটের ঘাটতি, থ্যালাসেমিয়া বাহক হওয়া, আর দীর্ঘমেয়াদি কিডনি বা অন্য অসুখ।"),
    high: t("High haemoglobin is less common. It can come from dehydration, smoking, living at high altitude, long-term lung or heart disease, or rarely a bone-marrow condition.",
      "হিমোগ্লোবিন বেশি হওয়া কম দেখা যায়। পানিশূন্যতা, ধূমপান, উঁচু পাহাড়ি এলাকায় থাকা, দীর্ঘদিনের ফুসফুস বা হৃদ্‌রোগ, কিংবা কদাচিৎ অস্থিমজ্জার কোনো রোগে এমন হতে পারে।"),
    doctor: t("See a doctor to find the cause of anaemia. Do not start iron tablets on your own if thalassaemia runs in your family. Get help the same day if you are breathless at rest, have chest pain, faint, or pass black stools.",
      "রক্তস্বল্পতার কারণ খুঁজতে ডাক্তার দেখান। পরিবারে থ্যালাসেমিয়া থাকলে নিজে থেকে আয়রন ট্যাবলেট শুরু করবেন না। বিশ্রামেও শ্বাসকষ্ট, বুকে ব্যথা, অজ্ঞান হয়ে যাওয়া বা কালো পায়খানা হলে সেদিনই ডাক্তারের সাহায্য নিন।"),
    note: t("In the middle three months of pregnancy (second trimester) WHO uses 10.5 g/dL as the lower limit.", "গর্ভাবস্থার মাঝের তিন মাসে (দ্বিতীয় ট্রাইমেস্টার) WHO নিম্নসীমা ১০.৫ g/dL ধরে।"),
    src: ["WHO_HB", "LAB"],
  },
  {
    id: "rbc", panels: ["cbc"], name: t("Red cell count (RBC)", "লোহিত কণিকা (RBC)"), aka: "rbc red cell count erythrocyte লোহিত কণিকা",
    units: [{ u: "million/µL (×10¹²/L)", f: 1, dp: 1 }],
    ref: (p) => (adult(p) ? (p.sex === "f" ? [3.8, 5.2] : [4.5, 5.9]) : null),
    what: t("The number of red blood cells. It is read together with haemoglobin and MCV.", "লোহিত রক্তকণিকার সংখ্যা। হিমোগ্লোবিন ও MCV-র সঙ্গে মিলিয়ে পড়া হয়।"),
    low: t("Usually goes with anaemia (see haemoglobin).", "সাধারণত রক্তস্বল্পতার সঙ্গে কমে (হিমোগ্লোবিন দেখুন)।"),
    high: t("Can come from dehydration, smoking or lung disease. A high count with low MCV and normal or near-normal haemoglobin is typical of thalassaemia trait.",
      "পানিশূন্যতা, ধূমপান বা ফুসফুসের রোগে বাড়তে পারে। সংখ্যা বেশি অথচ MCV কম আর হিমোগ্লোবিন স্বাভাবিক বা প্রায় স্বাভাবিক — এটি থ্যালাসেমিয়া বাহকের সাধারণ চিত্র।"),
    doctor: t("Discuss it with your doctor together with the rest of the blood count.", "পুরো রক্তের কাউন্টের সঙ্গে মিলিয়ে ডাক্তারের সঙ্গে আলোচনা করুন।"),
    src: ["LAB"],
  },
  {
    id: "pcv", panels: ["cbc", "dengue"], name: t("PCV / Haematocrit (HCT)", "পিসিভি / হেমাটোক্রিট (HCT)"), aka: "pcv hct haematocrit hematocrit packed cell volume পিসিভি হেমাটোক্রিট",
    units: [{ u: "%", f: 1, dp: 0 }],
    ref: (p) => (adult(p) ? (p.sex === "f" ? [36, 46] : [40, 52]) : null),
    what: t("The share of the blood made up of red cells. In dengue, a rising PCV is watched because it can mean fluid is leaking out of the blood vessels.",
      "রক্তের কত অংশ লোহিত কণিকা, তার হিসাব। ডেঙ্গুতে পিসিভি বাড়ছে কি না খেয়াল রাখা হয়, কারণ এতে বোঝা যায় রক্তনালি থেকে তরল বেরিয়ে যাচ্ছে কি না।"),
    low: t("Usually goes with anaemia (see haemoglobin).", "সাধারণত রক্তস্বল্পতার সঙ্গে কমে (হিমোগ্লোবিন দেখুন)।"),
    high: t("Often from dehydration. In dengue, a PCV that rises while platelets fall is a warning sign that needs a doctor the same day.",
      "প্রায়ই পানিশূন্যতায় বাড়ে। ডেঙ্গুতে প্লাটিলেট কমার সঙ্গে পিসিভি বাড়তে থাকলে এটি বিপদচিহ্ন — সেদিনই ডাক্তার দেখান।"),
    doctor: t("If you have dengue, compare each PCV with your earlier ones: a rise of about a fifth (20 %) or more needs a doctor today.",
      "ডেঙ্গু হলে প্রতিটি পিসিভি আগেরটার সঙ্গে মিলিয়ে দেখুন: প্রায় এক-পঞ্চমাংশ (২০%) বা বেশি বাড়লে আজই ডাক্তার দেখান।"),
    src: ["WHO_DENGUE", "BD_DENGUE", "LAB"],
  },
  {
    id: "mcv", panels: ["cbc"], name: t("MCV (red cell size)", "MCV (লোহিত কণিকার আকার)"), aka: "mcv mean corpuscular volume",
    units: [{ u: "fL", f: 1, dp: 0 }],
    ref: (p) => (adult(p) ? [80, 100] : null),
    what: t("The average size of the red cells. It helps find the cause of anaemia.", "লোহিত কণিকার গড় আকার। রক্তস্বল্পতার কারণ খুঁজতে কাজে লাগে।"),
    low: t("Small red cells: most often iron deficiency or thalassaemia trait (very common in Bangladesh).", "ছোট লোহিত কণিকা: সবচেয়ে বেশি হয় আয়রনের ঘাটতি বা থ্যালাসেমিয়া বাহক হলে (বাংলাদেশে খুবই সাধারণ)।"),
    high: t("Large red cells: vitamin B12 or folate deficiency, alcohol, liver or thyroid problems, or some medicines.", "বড় লোহিত কণিকা: ভিটামিন বি১২ বা ফোলেটের ঘাটতি, মদ, লিভার বা থাইরয়েডের সমস্যা, কিংবা কিছু ওষুধ।"),
    doctor: t("If MCV is low, a doctor may check ferritin or haemoglobin electrophoresis before giving iron.", "MCV কম হলে আয়রন দেওয়ার আগে ডাক্তার ফেরিটিন বা হিমোগ্লোবিন ইলেকট্রোফোরেসিস করাতে পারেন।"),
    src: ["LAB"],
  },
  {
    id: "mch", panels: ["cbc"], name: t("MCH", "MCH"), aka: "mch mean corpuscular haemoglobin",
    units: [{ u: "pg", f: 1, dp: 0 }],
    ref: (p) => (adult(p) ? [27, 33] : null),
    what: t("The average amount of haemoglobin in each red cell. It usually moves with MCV.", "প্রতিটি লোহিত কণিকায় গড়ে কতটা হিমোগ্লোবিন। সাধারণত MCV-র সঙ্গে ওঠানামা করে।"),
    low: t("Pale red cells: usually iron deficiency or thalassaemia trait.", "ফ্যাকাশে লোহিত কণিকা: সাধারণত আয়রনের ঘাটতি বা থ্যালাসেমিয়া বাহক।"),
    high: t("Usually goes with large red cells (high MCV).", "সাধারণত বড় লোহিত কণিকার (MCV বেশি) সঙ্গে দেখা যায়।"),
    doctor: t("Read it together with haemoglobin and MCV.", "হিমোগ্লোবিন ও MCV-র সঙ্গে মিলিয়ে পড়ুন।"),
    src: ["LAB"],
  },
  {
    id: "mchc", panels: ["cbc"], name: t("MCHC", "MCHC"), aka: "mchc",
    units: U_GDL,
    ref: (p) => (adult(p) ? [32, 36] : null),
    what: t("How concentrated the haemoglobin is inside the red cells.", "লোহিত কণিকার ভেতরে হিমোগ্লোবিন কতটা ঘন।"),
    low: t("Often goes with iron deficiency.", "প্রায়ই আয়রনের ঘাটতির সঙ্গে কমে।"),
    high: t("Uncommon. Can be a sample problem or a rare red-cell condition (spherocytosis).", "কম দেখা যায়। নমুনার সমস্যা বা লোহিত কণিকার একটি বিরল রোগ (স্ফেরোসাইটোসিস) হতে পারে।"),
    doctor: t("Read it together with the rest of the blood count.", "রক্তের বাকি কাউন্টের সঙ্গে মিলিয়ে পড়ুন।"),
    src: ["LAB"],
  },
  {
    id: "rdw", panels: ["cbc"], name: t("RDW", "RDW"), aka: "rdw rdw-cv red cell distribution width",
    units: [{ u: "%", f: 1, dp: 1 }],
    ref: (p) => (adult(p) ? [null, 14.5] : null),
    what: t("How much the red cells vary in size.", "লোহিত কণিকাগুলোর আকারে কতটা পার্থক্য।"),
    low: t("A low RDW has no known meaning.", "RDW কম হওয়ার আলাদা কোনো তাৎপর্য নেই।"),
    high: t("Mixed sizes: often early iron deficiency, or a mix of causes of anaemia.", "আকারে মিশ্র: প্রায়ই শুরুর দিকের আয়রনের ঘাটতি, বা একাধিক কারণে রক্তস্বল্পতা।"),
    doctor: t("Read it together with haemoglobin and MCV.", "হিমোগ্লোবিন ও MCV-র সঙ্গে মিলিয়ে পড়ুন।"),
    src: ["LAB"],
  },
  {
    id: "wbc", panels: ["cbc", "dengue"], name: t("White cells (WBC / TC)", "শ্বেত কণিকা (WBC / TC)"), aka: "wbc tc total count white cell leucocyte leukocyte শ্বেত কণিকা টিসি",
    units: U_CELLS,
    ref: (p) => (adult(p) ? [4000, 11000] : null),
    flags: (v, p) => v > 30000 && !(p.age < 1) ? [today("Very high white cell count. Please see a doctor today.", "শ্বেত কণিকা অনেক বেশি। আজই ডাক্তার দেখান।")]
      : v < 2000 ? [today("Very low white cell count. See a doctor today, and at once if you have a fever.", "শ্বেত কণিকা অনেক কম। আজই ডাক্তার দেখান, জ্বর থাকলে সঙ্গে সঙ্গে।")] : [],
    what: t("White blood cells fight infection. The total count (TC) is read together with the differential count (DC: neutrophils, lymphocytes…).",
      "শ্বেত রক্তকণিকা সংক্রমণের সঙ্গে লড়ে। মোট সংখ্যা (TC) পড়া হয় ডিফারেনশিয়াল কাউন্টের (DC: নিউট্রোফিল, লিম্ফোসাইট…) সঙ্গে মিলিয়ে।"),
    low: t("Common for a few days in viral fevers such as dengue; also with some medicines, severe infection, or bone-marrow problems.",
      "ডেঙ্গুর মতো ভাইরাস জ্বরে কয়েক দিন কম থাকা সাধারণ; কিছু ওষুধ, মারাত্মক সংক্রমণ বা অস্থিমজ্জার সমস্যায়ও কমে।"),
    high: t("Usually the body fighting a bacterial infection or inflammation; also after steroid medicines, stress or in pregnancy. Very high counts need a doctor to rule out a blood disorder.",
      "সাধারণত শরীর ব্যাকটেরিয়ার সংক্রমণ বা প্রদাহের সঙ্গে লড়ছে; স্টেরয়েড ওষুধ, শারীরিক বা মানসিক চাপ বা গর্ভাবস্থায়ও বাড়ে। অনেক বেশি হলে রক্তের রোগ আছে কি না ডাক্তার দেখবেন।"),
    doctor: t("See a doctor if you have a fever with a low count, or if a high count comes with fever, weight loss or night sweats.",
      "কাউন্ট কম অথচ জ্বর, কিংবা কাউন্ট বেশি সঙ্গে জ্বর, ওজন কমা বা রাতে ঘাম হলে ডাক্তার দেখান।"),
    src: ["LAB"],
  },
  {
    id: "neut", panels: ["cbc"], name: t("Neutrophils", "নিউট্রোফিল"), aka: "neutrophil neutrophils polymorph poly pmn নিউট্রোফিল",
    units: [{ u: "%", f: 1, dp: 0 }],
    ref: (p) => (adult(p) ? [40, 75] : null),
    what: t("The white cells that fight bacteria; usually the largest share of the white cells. The absolute number (shown when you also enter WBC) matters more than the percentage.",
      "যে শ্বেত কণিকা ব্যাকটেরিয়ার সঙ্গে লড়ে; সাধারণত শ্বেত কণিকার সবচেয়ে বড় অংশ। শতাংশের চেয়ে আসল সংখ্যা বেশি জরুরি (WBC-ও লিখলে দেখানো হয়)।"),
    low: t("Common in viral infections such as dengue; also with some medicines. A very low absolute count raises the risk of serious infection.",
      "ডেঙ্গুর মতো ভাইরাস সংক্রমণে কমা সাধারণ; কিছু ওষুধেও কমে। আসল সংখ্যা খুব কম হলে মারাত্মক সংক্রমণের ঝুঁকি বাড়ে।"),
    high: t("Usually a bacterial infection, inflammation, steroids or stress.", "সাধারণত ব্যাকটেরিয়ার সংক্রমণ, প্রদাহ, স্টেরয়েড বা শারীরিক বা মানসিক চাপ।"),
    doctor: t("Fever with a very low neutrophil count (below 500 /cumm) is an emergency: go to hospital at once.", "নিউট্রোফিল খুব কম (৫০০ /cumm-এর নিচে) সঙ্গে জ্বর হলে এটি জরুরি অবস্থা: সঙ্গে সঙ্গে হাসপাতালে যান।"),
    src: ["LAB"],
  },
  {
    id: "lymph", panels: ["cbc"], name: t("Lymphocytes", "লিম্ফোসাইট"), aka: "lymphocyte lymphocytes lympho লিম্ফোসাইট",
    units: [{ u: "%", f: 1, dp: 0 }],
    ref: (p) => (adult(p) ? [20, 45] : null),
    what: t("White cells that fight viruses and make antibodies.", "যে শ্বেত কণিকা ভাইরাসের সঙ্গে লড়ে আর অ্যান্টিবডি তৈরি করে।"),
    low: t("Can happen with stress, steroids, some infections or other illness.", "শারীরিক বা মানসিক চাপ, স্টেরয়েড, কিছু সংক্রমণ বা অন্য অসুখে কমতে পারে।"),
    high: t("Common in viral infections (including dengue as it settles), and in tuberculosis. A persistently high count in an older adult needs a doctor's review.",
      "ভাইরাস সংক্রমণে (ডেঙ্গু সেরে ওঠার সময়ও) এবং যক্ষ্মায় বাড়া সাধারণ। বয়স্ক মানুষের বারবার বেশি থাকলে ডাক্তার দেখান।"),
    doctor: t("Read it with the total WBC count; the percentage alone rarely means much.", "মোট WBC-র সঙ্গে মিলিয়ে পড়ুন; শুধু শতাংশ দেখে বেশি কিছু বোঝা যায় না।"),
    src: ["LAB"],
  },
  {
    id: "eos", panels: ["cbc"], name: t("Eosinophils", "ইওসিনোফিল"), aka: "eosinophil eosinophils eosino ইওসিনোফিল",
    units: [{ u: "%", f: 1, dp: 0 }],
    ref: (p) => (adult(p) ? [null, 6] : null),
    what: t("White cells involved in allergy and in fighting worms.", "যে শ্বেত কণিকা অ্যালার্জি আর কৃমির বিরুদ্ধে কাজ করে।"),
    low: t("A low eosinophil count is usually not a concern.", "ইওসিনোফিল কম সাধারণত চিন্তার কিছু নয়।"),
    high: t("Common with allergy, asthma, eczema and worm infections. Very high counts with cough and wheeze can be tropical eosinophilia.",
      "অ্যালার্জি, হাঁপানি, একজিমা আর কৃমিতে বাড়া সাধারণ। কাশি ও শ্বাসে শাঁ শাঁ শব্দের সঙ্গে খুব বেশি হলে ট্রপিক্যাল ইওসিনোফিলিয়া হতে পারে।"),
    doctor: t("See a doctor if it stays high or you have a cough, wheeze or itchy rash.", "বেশি থেকেই গেলে, বা কাশি, শাঁ শাঁ শব্দ বা চুলকানির র‍্যাশ থাকলে ডাক্তার দেখান।"),
    src: ["LAB"],
  },
  {
    id: "mono", panels: ["cbc"], name: t("Monocytes", "মনোসাইট"), aka: "monocyte monocytes মনোসাইট",
    units: [{ u: "%", f: 1, dp: 0 }],
    ref: (p) => (adult(p) ? [null, 10] : null),
    what: t("White cells that clean up damaged cells and germs.", "যে শ্বেত কণিকা জীবাণু আর নষ্ট কোষ পরিষ্কার করে।"),
    low: t("A low monocyte count alone is rarely important.", "শুধু মনোসাইট কম হলে সাধারণত গুরুত্ব কম।"),
    high: t("Seen while recovering from infections, and in long-lasting infections such as tuberculosis.", "সংক্রমণ থেকে সেরে ওঠার সময় এবং যক্ষ্মার মতো দীর্ঘ সংক্রমণে দেখা যায়।"),
    doctor: t("Read it with the rest of the blood count.", "রক্তের বাকি কাউন্টের সঙ্গে মিলিয়ে পড়ুন।"),
    src: ["LAB"],
  },
  {
    id: "plt", panels: ["cbc", "dengue"], name: t("Platelets", "প্লাটিলেট"), aka: "platelet platelets plt thrombocyte প্লাটিলেট অণুচক্রিকা",
    units: [...U_CELLS, { u: "lakh/cumm", f: 100000, dp: 1 }],
    ref: (p) => [150000, 450000],
    flags: (v) => v < 20000 ? [today("Very low platelets. Go to a hospital today, at once if there is any bleeding.", "প্লাটিলেট অনেক কম। আজই হাসপাতালে যান, কোনো রক্তপাত থাকলে সঙ্গে সঙ্গে।")]
      : v < 50000 ? [soon("Low platelets. See a doctor today or tomorrow; go at once if you see bleeding or any dengue warning sign.", "প্লাটিলেট কম। আজ-কালের মধ্যে ডাক্তার দেখান; রক্তপাত বা ডেঙ্গুর কোনো বিপদচিহ্ন দেখলে সঙ্গে সঙ্গে যান।")]
      : v < 100000 ? [soon("Below 1 lakh. If you have dengue, your doctor should follow you daily.", "১ লাখের নিচে। ডেঙ্গু হলে ডাক্তার প্রতিদিন আপনার অবস্থা দেখবেন।")] : [],
    what: t("Platelets are tiny cells that help blood clot. In dengue the count is checked daily for a few days.",
      "প্লাটিলেট রক্ত জমাট বাঁধতে সাহায্য করে এমন ক্ষুদ্র কণিকা। ডেঙ্গুতে কয়েক দিন প্রতিদিন এই সংখ্যা দেখা হয়।"),
    low: t("In dengue, platelets usually fall around days 3–7 of fever and recover on their own. Other causes: other viral infections, some medicines, and liver or bone-marrow problems. How you feel matters more than the number: watch for warning signs.",
      "ডেঙ্গুতে সাধারণত জ্বরের ৩–৭ দিনের মধ্যে প্লাটিলেট কমে, পরে নিজে থেকেই বাড়ে। অন্য কারণ: অন্য ভাইরাস সংক্রমণ, কিছু ওষুধ, লিভার বা অস্থিমজ্জার সমস্যা। সংখ্যার চেয়ে আপনার অবস্থা বেশি জরুরি: বিপদচিহ্ন খেয়াল রাখুন।"),
    high: t("Often temporary after an infection, bleeding or surgery, or with iron deficiency. If it stays high, a doctor will look for the cause.",
      "সংক্রমণ, রক্তক্ষরণ বা অপারেশনের পরে, কিংবা আয়রনের ঘাটতিতে প্রায়ই সাময়িক বাড়ে। বেশি থেকেই গেলে ডাক্তার কারণ খুঁজবেন।"),
    doctor: t("Do not press for a platelet transfusion or rely on 'platelet-raising' remedies such as papaya-leaf juice; in dengue, platelets are rarely needed, and fluids and watching for warning signs matter most.",
      "প্লাটিলেট দেওয়ার জন্য জোর করবেন না, পেঁপে পাতার রসের মতো 'প্লাটিলেট বাড়ানোর' টোটকার ওপরও ভরসা করবেন না; ডেঙ্গুতে প্লাটিলেট দেওয়ার দরকার খুব কমই হয়, সবচেয়ে জরুরি পর্যাপ্ত তরল আর বিপদচিহ্ন খেয়াল রাখা।"),
    src: ["WHO_DENGUE", "BD_DENGUE", "LAB"],
  },
  {
    id: "esr", panels: ["cbc", "other"], name: t("ESR", "ইএসআর (ESR)"), aka: "esr sed rate erythrocyte sedimentation ইএসআর",
    units: [{ u: "mm in 1st hour", f: 1, dp: 0 }],
    // Westergren upper limit by age (Miller 1983): men age/2, women (age+10)/2; adult default 15 / 20.
    ref: (p) => (!adult(p) || p.preg ? null : [0, Math.max(p.sex === "f" ? 20 : 15, p.age >= 18 ? Math.round(p.sex === "f" ? (p.age + 10) / 2 : p.age / 2) : 0)]),
    flags: (v) => (v >= 100 ? [soon("Very high ESR. See a doctor soon to find the cause.", "ইএসআর অনেক বেশি। কারণ খুঁজতে শিগগির ডাক্তার দেখান।")] : []),
    what: t("A general, non-specific sign of inflammation in the body. It rises slowly with age and is higher in women.",
      "শরীরে প্রদাহ আছে কি না তার একটি সাধারণ, অনির্দিষ্ট সংকেত। বয়সের সঙ্গে ধীরে বাড়ে, নারীদের একটু বেশি থাকে।"),
    low: t("A low ESR is not a concern.", "ইএসআর কম হওয়া চিন্তার কিছু নয়।"),
    high: t("Infection (including tuberculosis), inflammation such as arthritis, anaemia, pregnancy, kidney disease, and some cancers can raise it. A slightly high ESR alone is common and often means little.",
      "সংক্রমণ (যক্ষ্মাসহ), বাতের মতো প্রদাহ, রক্তস্বল্পতা, গর্ভাবস্থা, কিডনি রোগ এবং কিছু ক্যানসারে বাড়তে পারে। শুধু সামান্য বেশি হওয়া সাধারণ, প্রায়ই তেমন কিছু বোঝায় না।"),
    doctor: t("See a doctor if it is high with fever, weight loss, night sweats, long cough or joint pain.", "জ্বর, ওজন কমা, রাতে ঘাম, দীর্ঘ কাশি বা গিঁটে ব্যথার সঙ্গে বেশি হলে ডাক্তার দেখান।"),
    src: ["ESR_AGE", "LAB"],
  },

  // ------------------------------------------------------------------ Kidney
  {
    id: "creat", panels: ["kidney"], name: t("Creatinine", "ক্রিয়েটিনিন"), aka: "creatinine creat s.creatinine serum creatinine kidney ক্রিয়েটিনিন কিডনি",
    units: [{ u: "mg/dL", f: 1, dp: 1 }, { u: "µmol/L", f: 1 / 88.42, dp: 0 }],
    ref: (p) => (!adult(p) || p.preg ? null : p.sex === "f" ? [0.5, 1.1] : [0.7, 1.3]),
    flags: (v) => (v >= 3 ? [today("Much higher than normal. Please see a doctor today.", "স্বাভাবিকের অনেক বেশি। আজই ডাক্তার দেখান।")] : []),
    what: t("A waste product from muscles that the kidneys filter out. With your age and sex it gives the eGFR, the best everyday measure of kidney function.",
      "পেশি থেকে তৈরি একটি বর্জ্য, যা কিডনি ছেঁকে বের করে দেয়। বয়স ও লিঙ্গের সঙ্গে মিলিয়ে এ থেকে eGFR পাওয়া যায় — কিডনি কতটা কাজ করছে তার সবচেয়ে কাজের মাপ।"),
    low: t("Usually not a problem: it often just means less muscle (older age, low body weight) or pregnancy.", "সাধারণত সমস্যা নয়: প্রায়ই শুধু পেশি কম (বেশি বয়স, কম ওজন) বা গর্ভাবস্থা বোঝায়।"),
    high: t("The kidneys may be filtering less. A single high value can come from dehydration, a large meat meal, heavy exercise or some medicines (such as painkillers like diclofenac or ibuprofen). Diabetes and high blood pressure are the commonest long-term causes.",
      "কিডনির ছাঁকনি কম কাজ করতে পারে। পানিশূন্যতা, বেশি মাংস খাওয়া, ভারী ব্যায়াম বা কিছু ওষুধে (যেমন ডাইক্লোফেনাক, আইবুপ্রোফেনের মতো ব্যথার ওষুধ) একবার বেশি আসতে পারে। দীর্ঘমেয়াদি কারণের মধ্যে ডায়াবেটিস আর উচ্চ রক্তচাপ সবচেয়ে সাধারণ।"),
    doctor: t("A doctor usually repeats a high value and checks urine for protein. Avoid painkillers such as diclofenac and ibuprofen until you have seen one. Go the same day if you are passing very little urine, or have swelling or breathlessness.",
      "বেশি এলে ডাক্তার সাধারণত আবার পরীক্ষা করান আর প্রস্রাবে প্রোটিন দেখেন। ডাক্তার দেখানোর আগ পর্যন্ত ডাইক্লোফেনাক, আইবুপ্রোফেনের মতো ব্যথার ওষুধ খাবেন না। প্রস্রাব খুব কম হলে, শরীর ফুলে গেলে বা শ্বাসকষ্ট হলে সেদিনই যান।"),
    note: t("In pregnancy creatinine is normally lower (about 0.4–0.8 mg/dL, 35–70 µmol/L); a value above about 0.9 mg/dL (80 µmol/L) should be shown to your doctor.", "গর্ভাবস্থায় ক্রিয়েটিনিন স্বাভাবিকভাবেই কম থাকে (প্রায় ০.৪–০.৮ mg/dL, ৩৫–৭০ µmol/L); প্রায় ০.৯ mg/dL (৮০ µmol/L)-এর বেশি হলে ডাক্তারকে দেখান।"),
    src: ["KDIGO", "CKDEPI", "LAB"],
  },
  {
    id: "egfr", panels: ["kidney"], name: t("eGFR (kidney filtering)", "eGFR (কিডনির ছাঁকনি)"), aka: "egfr gfr kidney function ckd",
    units: [{ u: "mL/min/1.73m²", f: 1, dp: 0 }],
    ref: (p) => [90, null],
    bands: [
      { min: 90, key: "g1", lvl: "normal" }, { min: 60, key: "g2", lvl: "border" }, { min: 45, key: "g3a", lvl: "low" },
      { min: 30, key: "g3b", lvl: "low" }, { min: 15, key: "g4", lvl: "low" }, { min: -Infinity, key: "g5", lvl: "low" },
    ],
    bandDecides: true,
    flags: (v) => v < 15 ? [today("Very low kidney filtering. Please see a doctor today if this is new.", "কিডনির ছাঁকনি অনেক কম। নতুন হলে আজই ডাক্তার দেখান।")]
      : v < 30 ? [soon("Low kidney filtering. See a doctor (ideally a kidney specialist) soon.", "কিডনির ছাঁকনি কম। শিগগির ডাক্তার (সম্ভব হলে কিডনি বিশেষজ্ঞ) দেখান।")] : [],
    what: t("Estimated glomerular filtration rate: roughly what percentage of normal filtering your kidneys do. It is worked out from creatinine, age and sex. This app works it out with the CKD-EPI 2021 equation (adults only); your lab may use another equation, so its number can differ a little. It is not reliable in pregnancy or when kidney function is changing quickly.",
      "আনুমানিক গ্লোমেরুলার ফিল্ট্রেশন রেট: মোটামুটি কিডনি স্বাভাবিকের কত শতাংশ ছাঁকছে। ক্রিয়েটিনিন, বয়স আর লিঙ্গ থেকে হিসাব করা হয়। এই অ্যাপ CKD-EPI ২০২১ সূত্রে হিসাব করে (শুধু প্রাপ্তবয়স্কদের জন্য); আপনার ল্যাব অন্য সূত্র ব্যবহার করলে সংখ্যা একটু আলাদা হতে পারে। গর্ভাবস্থায় বা কিডনির অবস্থা দ্রুত বদলাতে থাকলে এটি নির্ভরযোগ্য নয়।"),
    low: t("Below 60 for more than 3 months means chronic kidney disease. 60–89 is common with age and is not kidney disease on its own unless there is protein in the urine or another kidney problem.",
      "৩ মাসের বেশি ৬০-এর নিচে থাকলে দীর্ঘমেয়াদি কিডনি রোগ (CKD) বোঝায়। ৬০–৮৯ বয়সের সঙ্গে সাধারণ, প্রস্রাবে প্রোটিন বা অন্য কিডনি সমস্যা না থাকলে এটি একা কিডনি রোগ নয়।"),
    high: t("A high eGFR is not a concern.", "eGFR বেশি হওয়া চিন্তার কিছু নয়।"),
    doctor: t("If eGFR is below 60, see a doctor to check blood pressure, sugar and urine protein and to review your medicines. Many medicine doses depend on eGFR.",
      "eGFR ৬০-এর নিচে হলে রক্তচাপ, সুগার, প্রস্রাবে প্রোটিন দেখা আর ওষুধ মিলিয়ে নিতে ডাক্তার দেখান। অনেক ওষুধের ডোজ eGFR-এর ওপর নির্ভর করে।"),
    src: ["KDIGO", "CKDEPI"],
  },
  {
    id: "urea", panels: ["kidney"], name: t("Urea (blood urea)", "ইউরিয়া (ব্লাড ইউরিয়া)"), aka: "urea blood urea serum urea ইউরিয়া",
    units: [{ u: "mg/dL", f: 1, dp: 0 }, { u: "mmol/L", f: 6.006, dp: 1 }],
    ref: (p) => (adult(p) ? [15, 45] : null),
    what: t("A waste product from protein breakdown, removed by the kidneys. It changes more with diet and fluids than creatinine does.",
      "প্রোটিন ভাঙার বর্জ্য, কিডনি বের করে দেয়। ক্রিয়েটিনিনের চেয়ে খাবার আর পানি খাওয়ার সঙ্গে বেশি ওঠানামা করে।"),
    low: t("Usually not a problem: a low-protein diet, pregnancy, or rarely liver disease.", "সাধারণত সমস্যা নয়: কম প্রোটিনের খাবার, গর্ভাবস্থা, বা কদাচিৎ লিভারের রোগ।"),
    high: t("Dehydration, a high-protein diet, bleeding in the stomach or gut, steroid medicines, or reduced kidney function.", "পানিশূন্যতা, বেশি প্রোটিনের খাবার, পাকস্থলী বা অন্ত্রে রক্তক্ষরণ, স্টেরয়েড ওষুধ, বা কিডনি কম কাজ করা।"),
    doctor: t("Read it together with creatinine and eGFR.", "ক্রিয়েটিনিন ও eGFR-এর সঙ্গে মিলিয়ে পড়ুন।"),
    src: ["LAB"],
  },
  {
    id: "bun", panels: ["kidney"], name: t("BUN (urea nitrogen)", "BUN (ইউরিয়া নাইট্রোজেন)"), aka: "bun blood urea nitrogen",
    units: [{ u: "mg/dL", f: 1, dp: 0 }, { u: "mmol/L", f: 2.801, dp: 1 }],
    ref: (p) => (adult(p) ? [7, 20] : null),
    what: t("The same waste as urea, measured as its nitrogen: BUN × 2.14 ≈ urea in mg/dL.", "ইউরিয়ার একই বর্জ্য, শুধু তার নাইট্রোজেন মাপা হয়: BUN × ২.১৪ ≈ ইউরিয়া (mg/dL)।"),
    low: t("Usually not a problem.", "সাধারণত সমস্যা নয়।"),
    high: t("Dehydration, a high-protein diet, bleeding in the gut, or reduced kidney function.", "পানিশূন্যতা, বেশি প্রোটিনের খাবার, অন্ত্রে রক্তক্ষরণ, বা কিডনি কম কাজ করা।"),
    doctor: t("Read it together with creatinine and eGFR.", "ক্রিয়েটিনিন ও eGFR-এর সঙ্গে মিলিয়ে পড়ুন।"),
    src: ["LAB"],
  },
  {
    id: "uric", panels: ["kidney", "other"], name: t("Uric acid", "ইউরিক এসিড"), aka: "uric acid urate gout বাত ইউরিক এসিড",
    units: [{ u: "mg/dL", f: 1, dp: 1 }, { u: "µmol/L", f: 1 / 59.48, dp: 0 }],
    ref: (p) => (adult(p) ? (p.sex === "f" ? [2.4, 6.0] : [3.4, 7.0]) : null),
    what: t("A waste product from the breakdown of purines (found in red meat, organ meat, some fish and seafood, and made by the body). Too much can form crystals in joints (gout) or kidney stones.",
      "পিউরিন ভাঙার বর্জ্য (লাল মাংস, কলিজা-গুর্দা, কিছু মাছ ও সামুদ্রিক খাবারে থাকে, শরীরও বানায়)। বেশি হলে গিঁটে দানা জমে গেঁটেবাত (গাউট) বা কিডনিতে পাথর হতে পারে।"),
    low: t("Usually not a concern.", "সাধারণত চিন্তার কিছু নয়।"),
    high: t("Common, and most people with a high level never get gout. Causes: excess weight, alcohol (especially beer), sugary drinks, red and organ meat, kidney disease, and water tablets (diuretics).",
      "বেশি হওয়া সাধারণ, আর বেশির ভাগ মানুষেরই কখনো গেঁটেবাত হয় না। কারণ: বাড়তি ওজন, মদ (বিশেষ করে বিয়ার), চিনিযুক্ত পানীয়, লাল মাংস ও কলিজা-গুর্দা, কিডনি রোগ, প্রস্রাব বাড়ানোর ওষুধ (ডাইইউরেটিক)।"),
    doctor: t("A high level without symptoms usually needs only lifestyle changes. See a doctor for a hot, swollen, very painful joint, or kidney-stone pain.",
      "লক্ষণ ছাড়া শুধু বেশি হলে সাধারণত জীবনযাপন বদলালেই চলে। কোনো গিঁট গরম, ফোলা আর খুব ব্যথা হলে, বা কিডনির পাথরের ব্যথা হলে ডাক্তার দেখান।"),
    src: ["ACR_GOUT", "LAB"],
  },

  // ------------------------------------------------------------------ Electrolytes
  {
    id: "na", panels: ["elec"], name: t("Sodium (Na⁺)", "সোডিয়াম (Na⁺)"), aka: "sodium na natrium সোডিয়াম লবণ",
    units: U_MMOL,
    ref: (p) => [135, 145],
    flags: (v) => (v < 125 || v > 155 ? [today("Sodium is far outside the usual range. Please see a doctor today, at once if there is confusion, drowsiness or fits.", "সোডিয়াম স্বাভাবিক সীমা থেকে অনেক দূরে। আজই ডাক্তার দেখান; বিভ্রান্তি, ঘুমঘুম ভাব বা খিঁচুনি হলে সঙ্গে সঙ্গে।")]
      : v < 130 || v > 150 ? [soon("Sodium is clearly outside the usual range. See a doctor within a day or two; the same day if you have vomiting, headache, confusion or drowsiness.", "সোডিয়াম স্বাভাবিক সীমার বেশ বাইরে। এক-দুই দিনের মধ্যে ডাক্তার দেখান; বমি, মাথাব্যথা, বিভ্রান্তি বা ঘুমঘুম ভাব থাকলে সেদিনই।")] : []),
    what: t("The main salt in the blood. It controls the body's water balance.", "রক্তের প্রধান লবণ। শরীরের পানির ভারসাম্য নিয়ন্ত্রণ করে।"),
    low: t("Often from vomiting or diarrhoea, water tablets, drinking a lot of plain water while sick, heart, liver or kidney disease, or some medicines (for example some antidepressants and epilepsy medicines). Mild cases often have no symptoms; severe ones cause confusion.",
      "প্রায়ই বমি বা ডায়রিয়া, প্রস্রাব বাড়ানোর ওষুধ, অসুস্থ অবস্থায় শুধু অনেক পানি খাওয়া, হার্ট-লিভার-কিডনির রোগ, বা কিছু ওষুধে (যেমন কিছু বিষণ্ণতা ও মৃগীর ওষুধ) কমে। হালকা হলে প্রায়ই লক্ষণ থাকে না; বেশি কমলে বিভ্রান্তি হয়।"),
    high: t("Usually dehydration: not drinking enough, fever, diarrhoea, or very high blood sugar.", "সাধারণত পানিশূন্যতা: কম পানি খাওয়া, জ্বর, ডায়রিয়া, বা খুব বেশি সুগার।"),
    doctor: t("Do not correct sodium on your own by eating salt or drinking lots of water: fast changes can be harmful. Discuss any result outside the range with a doctor.",
      "নিজে থেকে লবণ খেয়ে বা অনেক পানি খেয়ে সোডিয়াম ঠিক করতে যাবেন না: দ্রুত ওঠানামা ক্ষতিকর। সীমার বাইরে হলে ডাক্তারের সঙ্গে কথা বলুন।"),
    src: ["HYPONA", "LAB"],
  },
  {
    id: "k", panels: ["elec"], name: t("Potassium (K⁺)", "পটাশিয়াম (K⁺)"), aka: "potassium k kalium পটাশিয়াম",
    units: U_MMOL,
    ref: (p) => [3.5, 5.1],
    flags: (v) => v >= 6.5 ? [today("Very high potassium can disturb the heartbeat even if you feel well. Go to a hospital emergency department now. (If the lab says the sample was haemolysed, still have it repeated today.)", "পটাশিয়াম অনেক বেশি; ভালো লাগলেও হৃৎস্পন্দনে সমস্যা হতে পারে। এখনই হাসপাতালের জরুরি বিভাগে যান। (ল্যাব নমুনা হিমোলাইজড বললেও আজই আবার পরীক্ষা করান।)")]
      : v >= 6 ? [today("High potassium can affect the heartbeat. Please contact a doctor today, or go to an emergency department now if you feel weak, unwell or have palpitations.", "পটাশিয়াম বেশি হলে হৃৎস্পন্দনে প্রভাব পড়তে পারে। আজই ডাক্তারের সঙ্গে যোগাযোগ করুন; দুর্বল লাগলে, খারাপ লাগলে বা বুক ধড়ফড় করলে এখনই জরুরি বিভাগে যান।")]
      : v < 2.5 ? [today("Very low potassium can affect the heart and muscles. Please see a doctor today.", "পটাশিয়াম অনেক কম; হৃৎপিণ্ড ও পেশিতে প্রভাব পড়তে পারে। আজই ডাক্তার দেখান।")]
      : v < 3 || v >= 5.5 ? [soon("Outside the safe range. See a doctor soon (within a day or two).", "নিরাপদ সীমার বাইরে। শিগগির (এক-দুই দিনের মধ্যে) ডাক্তার দেখান।")] : [],
    what: t("A salt that keeps the heart and muscles working normally. Both high and low levels matter.", "একটি লবণ, যা হৃৎপিণ্ড ও পেশি ঠিকমতো চালাতে দরকার। বেশি আর কম দুটোই গুরুত্বপূর্ণ।"),
    low: t("Often from vomiting, diarrhoea or water tablets (diuretics). Can cause weakness, cramps and an irregular heartbeat.", "প্রায়ই বমি, ডায়রিয়া বা প্রস্রাব বাড়ানোর ওষুধে কমে। দুর্বলতা, পেশিতে টান আর অনিয়মিত হৃৎস্পন্দন হতে পারে।"),
    high: t("Kidney disease and some blood-pressure medicines (such as ACE inhibitors, ARBs, spironolactone) are common causes. A falsely high result is also common if the blood sample was shaken or delayed (haemolysed), so a repeat test is often done.",
      "কিডনি রোগ আর কিছু রক্তচাপের ওষুধ (যেমন ACE ইনহিবিটর, ARB, স্পাইরোনোল্যাকটোন) সাধারণ কারণ। রক্তের নমুনা ঝাঁকানো বা দেরি হলে (হিমোলাইসিস) ভুল করে বেশি আসাও সাধারণ, তাই প্রায়ই আবার পরীক্ষা করা হয়।"),
    doctor: t("Never start or stop potassium supplements or heart and blood-pressure medicines on your own because of one result.", "একটি রিপোর্ট দেখে নিজে থেকে পটাশিয়াম সাপ্লিমেন্ট বা হার্ট-রক্তচাপের ওষুধ শুরু বা বন্ধ করবেন না।"),
    src: ["UKKA_K", "LAB"],
  },
  {
    id: "cl", panels: ["elec"], name: t("Chloride (Cl⁻)", "ক্লোরাইড (Cl⁻)"), aka: "chloride cl ক্লোরাইড",
    units: U_MMOL,
    ref: (p) => [98, 107],
    what: t("A salt that moves with sodium and helps keep the blood's acid balance.", "একটি লবণ, যা সোডিয়ামের সঙ্গে ওঠানামা করে আর রক্তের অম্ল-ক্ষার ভারসাম্য রাখে।"),
    low: t("Usually from vomiting or water tablets; read it with sodium and bicarbonate.", "সাধারণত বমি বা প্রস্রাব বাড়ানোর ওষুধে কমে; সোডিয়াম আর বাইকার্বনেটের সঙ্গে পড়ুন।"),
    high: t("Usually from dehydration or diarrhoea, or a lot of saline drip.", "সাধারণত পানিশূন্যতা, ডায়রিয়া, বা অনেক স্যালাইনে বাড়ে।"),
    doctor: t("Read it with sodium and bicarbonate; on its own it rarely needs action.", "সোডিয়াম আর বাইকার্বনেটের সঙ্গে পড়ুন; একা খুব কমই কিছু করতে হয়।"),
    src: ["LAB"],
  },
  {
    id: "hco3", panels: ["elec"], name: t("Bicarbonate (HCO₃⁻ / TCO₂)", "বাইকার্বনেট (HCO₃⁻ / TCO₂)"), aka: "bicarbonate hco3 tco2 total co2 বাইকার্বনেট",
    units: U_MMOL,
    ref: (p) => [22, 29],
    what: t("Shows the acid–base balance of the blood.", "রক্তের অম্ল-ক্ষার ভারসাম্য দেখায়।"),
    low: t("The blood may be too acidic: diarrhoea, kidney disease, uncontrolled diabetes (ketoacidosis) or severe illness.", "রক্ত বেশি অম্লীয় হতে পারে: ডায়রিয়া, কিডনি রোগ, অনিয়ন্ত্রিত ডায়াবেটিস (কিটোঅ্যাসিডোসিস) বা মারাত্মক অসুখ।"),
    high: t("Often from vomiting, water tablets or long-term lung disease.", "প্রায়ই বমি, প্রস্রাব বাড়ানোর ওষুধ বা দীর্ঘমেয়াদি ফুসফুসের রোগে বাড়ে।"),
    doctor: t("A low value with high sugar, vomiting or fast breathing needs a doctor the same day.", "বাইকার্বনেট কম, আর সঙ্গে সুগার বেশি, বমি বা দ্রুত শ্বাস থাকলে সেদিনই ডাক্তার দেখান।"),
    src: ["LAB"],
  },

  // ------------------------------------------------------------------ Liver
  {
    id: "alt", panels: ["lft"], name: t("SGPT / ALT", "এসজিপিটি / ALT"), aka: "sgpt alt alanine aminotransferase liver লিভার এসজিপিটি",
    units: U_IU,
    ref: (p) => (adult(p) ? [null, p.sex === "f" ? 33 : 41] : null),
    flags: (v, p, r) => (r && r[1] && v >= 10 * r[1] ? [today("Much higher than normal (10 times the upper limit or more). Please see a doctor today.", "স্বাভাবিকের অনেক বেশি (ঊর্ধ্বসীমার ১০ গুণ বা তার বেশি)। আজই ডাক্তার দেখান।")]
      : r && r[1] && v >= 5 * r[1] ? [soon("Well above normal (5 times the upper limit or more). See a doctor soon.", "স্বাভাবিকের বেশ বেশি (ঊর্ধ্বসীমার ৫ গুণ বা তার বেশি)। শিগগির ডাক্তার দেখান।")] : []),
    what: t("An enzyme mainly inside liver cells. When liver cells are irritated or damaged, it leaks into the blood.", "মূলত লিভারের কোষের ভেতরের একটি এনজাইম। লিভারের কোষ ক্ষতিগ্রস্ত হলে রক্তে বেরিয়ে আসে।"),
    low: t("A low ALT is not a concern.", "ALT কম হওয়া চিন্তার কিছু নয়।"),
    high: t("The commonest cause is fatty liver (linked to weight, diabetes and diet). Others: viral hepatitis (A, B, C, E — 'jaundice'), alcohol, some medicines and herbal remedies, too much paracetamol, and muscle injury. Slightly high values are common.",
      "সবচেয়ে সাধারণ কারণ ফ্যাটি লিভার (ওজন, ডায়াবেটিস আর খাবারের সঙ্গে সম্পর্কিত)। অন্য কারণ: ভাইরাল হেপাটাইটিস (এ, বি, সি, ই — 'জন্ডিস'), মদ, কিছু ওষুধ ও কবিরাজি/ভেষজ, অতিরিক্ত প্যারাসিটামল, আর পেশিতে আঘাত। সামান্য বেশি হওয়া সাধারণ।"),
    doctor: t("See a doctor if it stays high on a repeat test or comes with yellow eyes, dark urine, vomiting or belly pain. Ask about tests for hepatitis B and C.",
      "আবার পরীক্ষায়ও বেশি থাকলে, বা চোখ হলুদ, গাঢ় প্রস্রাব, বমি বা পেটে ব্যথা থাকলে ডাক্তার দেখান। হেপাটাইটিস বি ও সি পরীক্ষার কথা জিজ্ঞেস করুন।"),
    src: ["ACG_LFT", "LAB"],
  },
  {
    id: "ast", panels: ["lft"], name: t("SGOT / AST", "এসজিওটি / AST"), aka: "sgot ast aspartate aminotransferase এসজিওটি",
    units: U_IU,
    ref: (p) => (adult(p) ? [null, p.sex === "f" ? 32 : 40] : null),
    flags: (v, p, r) => (r && r[1] && v >= 10 * r[1] ? [today("Much higher than normal (10 times the upper limit or more). Please see a doctor today.", "স্বাভাবিকের অনেক বেশি (ঊর্ধ্বসীমার ১০ গুণ বা তার বেশি)। আজই ডাক্তার দেখান।")] : []),
    what: t("An enzyme in the liver, but also in muscle and heart. It is read together with ALT.", "লিভারে থাকা একটি এনজাইম, তবে পেশি আর হৃৎপিণ্ডেও থাকে। ALT-এর সঙ্গে মিলিয়ে পড়া হয়।"),
    low: t("A low AST is not a concern.", "AST কম হওয়া চিন্তার কিছু নয়।"),
    high: t("Same causes as a high ALT, plus muscle injury or heavy exercise. AST clearly higher than ALT (about twice) can point to alcohol-related liver disease. In dengue, AST often rises more than ALT.",
      "ALT বেশির মতো একই কারণ, সঙ্গে পেশিতে আঘাত বা ভারী ব্যায়াম। AST যদি ALT-এর প্রায় দ্বিগুণ হয়, তা মদজনিত লিভার রোগের দিকে ইঙ্গিত করতে পারে। ডেঙ্গুতে প্রায়ই AST, ALT-এর চেয়ে বেশি বাড়ে।"),
    doctor: t("Read it with ALT; see a doctor if either stays high.", "ALT-এর সঙ্গে পড়ুন; কোনোটি বেশি থেকে গেলে ডাক্তার দেখান।"),
    src: ["ACG_LFT", "LAB"],
  },
  {
    id: "alp", panels: ["lft"], name: t("Alkaline phosphatase (ALP)", "অ্যালকালাইন ফসফাটেজ (ALP)"), aka: "alp alkaline phosphatase",
    units: U_IU,
    ref: (p) => (adult(p) && !p.preg ? [40, 130] : null),
    what: t("An enzyme from the bile ducts and bones. It is naturally higher in growing children and in late pregnancy.", "পিত্তনালি আর হাড় থেকে আসা একটি এনজাইম। বাড়ন্ত শিশু আর গর্ভাবস্থার শেষ দিকে স্বাভাবিকভাবেই বেশি থাকে।"),
    low: t("Rarely important.", "খুব কমই গুরুত্বপূর্ণ।"),
    high: t("Blocked or inflamed bile ducts (for example gallstones), some liver diseases, or bone causes such as vitamin D deficiency, healing fractures or bone disease. A GGT test helps tell liver from bone.",
      "পিত্তনালি বন্ধ বা প্রদাহ (যেমন পিত্তথলির পাথর), কিছু লিভার রোগ, বা হাড়ের কারণ — ভিটামিন ডি-র ঘাটতি, ভাঙা হাড় জোড়া লাগা বা হাড়ের রোগ। লিভার না হাড়, তা বুঝতে GGT সাহায্য করে।"),
    doctor: t("See a doctor if it stays high, especially with itching, yellow eyes, pale stools or bone pain.", "বেশি থেকে গেলে ডাক্তার দেখান, বিশেষ করে চুলকানি, চোখ হলুদ, ফ্যাকাশে পায়খানা বা হাড়ে ব্যথা থাকলে।"),
    src: ["ACG_LFT", "LAB"],
  },
  {
    id: "ggt", panels: ["lft"], name: t("GGT (gamma-GT)", "জিজিটি (GGT)"), aka: "ggt gamma gt ggtp gamma glutamyl",
    units: U_IU,
    ref: (p) => (adult(p) ? [null, p.sex === "f" ? 40 : 60] : null),
    what: t("A liver and bile-duct enzyme. It helps show whether a high ALP comes from the liver.", "লিভার আর পিত্তনালির একটি এনজাইম। ALP বেশি হলে তা লিভার থেকে কি না বুঝতে সাহায্য করে।"),
    low: t("A low GGT is not a concern.", "GGT কম হওয়া চিন্তার কিছু নয়।"),
    high: t("Alcohol, fatty liver, bile-duct problems and some medicines (such as some epilepsy medicines).", "মদ, ফ্যাটি লিভার, পিত্তনালির সমস্যা আর কিছু ওষুধ (যেমন কিছু মৃগীর ওষুধ)।"),
    doctor: t("Read it with ALP and ALT.", "ALP ও ALT-এর সঙ্গে মিলিয়ে পড়ুন।"),
    src: ["ACG_LFT", "LAB"],
  },
  {
    id: "tbil", panels: ["lft"], name: t("Bilirubin (total)", "বিলিরুবিন (টোটাল)"), aka: "bilirubin total bilirubin s.bilirubin jaundice জন্ডিস বিলিরুবিন",
    units: [{ u: "mg/dL", f: 1, dp: 1 }, { u: "µmol/L", f: 1 / 17.1, dp: 0 }],
    ref: (p) => (adult(p) ? [0.2, 1.2] : null),
    flags: (v) => (v >= 3 ? [soon("Clearly raised bilirubin (jaundice). See a doctor soon; the same day if you have fever, confusion, belly pain or vomiting.", "বিলিরুবিন স্পষ্টভাবে বেশি (জন্ডিস)। শিগগির ডাক্তার দেখান; জ্বর, বিভ্রান্তি, পেটে ব্যথা বা বমি থাকলে সেদিনই।")] : []),
    what: t("A yellow pigment made when old red cells are broken down; the liver clears it into bile. High levels cause jaundice (yellow eyes and skin).",
      "পুরোনো লোহিত কণিকা ভাঙলে তৈরি হলুদ রঞ্জক; লিভার একে পিত্তে বের করে দেয়। বেশি হলে জন্ডিস হয় (চোখ ও ত্বক হলুদ)।"),
    low: t("A low bilirubin is not a concern.", "বিলিরুবিন কম হওয়া চিন্তার কিছু নয়।"),
    high: t("Hepatitis (often hepatitis E or A in Bangladesh), blocked bile ducts (stones), fast breakdown of red cells, or Gilbert's syndrome — a harmless, common condition where bilirubin rises a little when fasting or unwell.",
      "হেপাটাইটিস (বাংলাদেশে প্রায়ই হেপাটাইটিস ই বা এ), পিত্তনালি বন্ধ (পাথর), দ্রুত লোহিত কণিকা ভাঙা, অথবা গিলবার্ট সিনড্রোম — একটি নিরীহ, সাধারণ অবস্থা যেখানে না খেয়ে থাকলে বা অসুস্থ হলে বিলিরুবিন একটু বাড়ে।"),
    doctor: t("Jaundice in pregnancy, in a newborn, or with confusion, bleeding or high fever needs a doctor the same day.", "গর্ভাবস্থায় বা নবজাতকের জন্ডিস, কিংবা জন্ডিসের সঙ্গে বিভ্রান্তি, রক্তপাত বা উচ্চ জ্বর হলে সেদিনই ডাক্তার দেখান।"),
    src: ["ACG_LFT", "LAB"],
  },
  {
    id: "dbil", panels: ["lft"], name: t("Bilirubin (direct / conjugated)", "বিলিরুবিন (ডাইরেক্ট)"), aka: "direct bilirubin conjugated",
    units: [{ u: "mg/dL", f: 1, dp: 1 }, { u: "µmol/L", f: 1 / 17.1, dp: 0 }],
    ref: (p) => (adult(p) ? [null, 0.3] : null),
    what: t("The part of bilirubin the liver has already processed.", "বিলিরুবিনের যে অংশ লিভার ইতিমধ্যে প্রক্রিয়া করেছে।"),
    low: t("Not a concern.", "চিন্তার কিছু নয়।"),
    high: t("Points to a liver or bile-duct cause (hepatitis, stones) rather than red-cell breakdown.", "লোহিত কণিকা ভাঙার চেয়ে লিভার বা পিত্তনালির কারণের (হেপাটাইটিস, পাথর) দিকে ইঙ্গিত করে।"),
    doctor: t("Read it with total bilirubin, ALT and ALP.", "টোটাল বিলিরুবিন, ALT ও ALP-র সঙ্গে মিলিয়ে পড়ুন।"),
    src: ["ACG_LFT", "LAB"],
  },
  {
    id: "alb", panels: ["lft", "kidney"], name: t("Albumin", "অ্যালবুমিন"), aka: "albumin s.albumin protein অ্যালবুমিন",
    units: U_GDL,
    ref: (p) => (adult(p) ? [3.5, 5.0] : null),
    flags: (v) => (v < 2.5 ? [soon("Low albumin. See a doctor soon to find the cause.", "অ্যালবুমিন কম। কারণ খুঁজতে শিগগির ডাক্তার দেখান।")] : []),
    what: t("The main protein in blood, made by the liver. It shows nutrition and long-term liver and kidney health.", "রক্তের প্রধান প্রোটিন, লিভারে তৈরি হয়। পুষ্টি আর দীর্ঘমেয়াদি লিভার-কিডনির অবস্থা বোঝায়।"),
    low: t("Long-term liver disease, protein loss through the kidneys (nephrotic syndrome), poor nutrition, or any serious illness or infection.", "দীর্ঘমেয়াদি লিভার রোগ, কিডনি দিয়ে প্রোটিন বেরিয়ে যাওয়া (নেফ্রোটিক সিনড্রোম), অপুষ্টি, বা যেকোনো মারাত্মক অসুখ বা সংক্রমণ।"),
    high: t("Usually just dehydration.", "সাধারণত শুধু পানিশূন্যতা।"),
    doctor: t("See a doctor if it is low, especially with swelling of the legs, face or belly.", "কম হলে ডাক্তার দেখান, বিশেষ করে পা, মুখ বা পেট ফুলে থাকলে।"),
    src: ["LAB"],
  },
  {
    id: "tp", panels: ["lft"], name: t("Total protein", "টোটাল প্রোটিন"), aka: "total protein",
    units: U_GDL,
    ref: (p) => (adult(p) ? [6.0, 8.3] : null),
    what: t("Albumin plus globulins (antibodies and other proteins).", "অ্যালবুমিন আর গ্লোবিউলিন (অ্যান্টিবডি ও অন্যান্য প্রোটিন) মিলিয়ে।"),
    low: t("Same causes as low albumin.", "অ্যালবুমিন কমার মতোই কারণ।"),
    high: t("Dehydration, long-term infection or inflammation; rarely a blood condition (myeloma) in older adults.", "পানিশূন্যতা, দীর্ঘ সংক্রমণ বা প্রদাহ; বয়স্কদের কদাচিৎ রক্তের একটি রোগ (মায়েলোমা)।"),
    doctor: t("Read it with albumin.", "অ্যালবুমিনের সঙ্গে মিলিয়ে পড়ুন।"),
    src: ["LAB"],
  },

  // ------------------------------------------------------------------ Sugar
  {
    id: "fbs", panels: ["sugar"], name: t("Fasting blood sugar (FBS)", "খালি পেটে সুগার (FBS)"), aka: "fbs fasting blood sugar glucose fpg diabetes sugar suger খালি পেটে ডায়াবেটিস সুগার",
    units: U_GLU,
    snap: 1,
    ref: (p) => (p.preg ? [null, 5.0] : [3.9, 6.0]),
    bands: [{ min: 7.0, key: "diabetes", lvl: "high" }, { min: 6.1, key: "ifg", lvl: "border" }],
    bandsPreg: GDM_FAST,
    flags: (v) => v < 3.0 ? [VLOW_SUGAR]
      : v < 3.9 ? [LOW_SUGAR]
      : v >= 16.7 ? [today("Very high sugar. See a doctor today, at once if there is vomiting, drowsiness or fast breathing.", "সুগার অনেক বেশি। আজই ডাক্তার দেখান; বমি, ঘুমঘুম ভাব বা দ্রুত শ্বাস হলে সঙ্গে সঙ্গে।")] : [],
    what: t("Blood glucose after at least 8 hours without food. It is one of the standard tests for diabetes.", "অন্তত ৮ ঘণ্টা না খেয়ে থাকার পর রক্তের গ্লুকোজ। ডায়াবেটিস নির্ণয়ের স্বীকৃত (স্ট্যান্ডার্ড) পরীক্ষাগুলোর একটি।"),
    low: t("Low sugar (hypoglycaemia) is most often caused by diabetes medicines (especially insulin or sulfonylureas such as gliclazide) or a missed meal.", "সুগার কম (হাইপোগ্লাইসেমিয়া) সবচেয়ে বেশি হয় ডায়াবেটিসের ওষুধে (বিশেষ করে ইনসুলিন বা গ্লিক্লাজাইডের মতো সালফোনাইলইউরিয়া) বা খাবার বাদ দিলে।"),
    high: t("Above normal. Depending on how high, it can mean prediabetes or diabetes; one test alone is not a diagnosis.", "স্বাভাবিকের বেশি। কতটা বেশি তার ওপর নির্ভর করে প্রি-ডায়াবেটিস বা ডায়াবেটিস বোঝাতে পারে; একটি টেস্টে নির্ণয় হয় না।"),
    doctor: t("If it is in the diabetes or borderline range, see a doctor to confirm with a repeat test or HbA1c.", "ডায়াবেটিস বা বর্ডারলাইন সীমায় হলে আবার পরীক্ষা বা HbA1c দিয়ে নিশ্চিত হতে ডাক্তার দেখান।"),
    note: t("WHO calls 6.1–6.9 mmol/L (110–125 mg/dL) impaired fasting glucose; the ADA starts this range at 5.6 mmol/L (100 mg/dL).", "WHO ৬.১–৬.৯ mmol/L (১১০–১২৫ mg/dL)-কে ইমপেয়ার্ড ফাস্টিং গ্লুকোজ বলে; ADA এই সীমা ৫.৬ mmol/L (১০০ mg/dL) থেকে ধরে।"),
    src: ["WHO_DM", "ADA", "WHO_GDM"],
  },
  {
    id: "ppbs", panels: ["sugar"], name: t("2 hours after glucose / meal (OGTT / 2hABF)", "গ্লুকোজ / নাশতার ২ ঘণ্টা পর (OGTT / 2hABF)"), aka: "ogtt 2 hour abf after breakfast pp ppbs postprandial 2hr sugar নাশতার পর",
    units: U_GLU,
    snap: 1,
    ref: (p) => [null, p.preg ? 8.4 : 7.7],
    bands: [{ min: 11.1, key: "dm2h", lvl: "high" }, { min: 7.8, key: "igt", lvl: "border" }],
    bandsPreg: GDM_2H,
    flags: (v) => v >= 16.7 ? [today("Very high sugar. See a doctor today.", "সুগার অনেক বেশি। আজই ডাক্তার দেখান।")] : v < 3.0 ? [VLOW_SUGAR] : [],
    what: t("Glucose 2 hours after drinking 75 g glucose (the OGTT). Many labs in Bangladesh also measure 2 hours after breakfast (ABF); that is useful for follow-up but is not the standard test for diagnosing diabetes.",
      "৭৫ গ্রাম গ্লুকোজ খাওয়ার ২ ঘণ্টা পরের সুগার (OGTT)। বাংলাদেশে অনেক ল্যাব নাশতার ২ ঘণ্টা পরেও (ABF) মাপে; এটি ফলো-আপে কাজের, তবে ডায়াবেটিস নির্ণয়ের স্বীকৃত (স্ট্যান্ডার্ড) পরীক্ষা নয়।"),
    low: t("Low sugar after a meal can happen with diabetes medicines; tell your doctor.", "খাবারের পরে সুগার কম ডায়াবেটিসের ওষুধে হতে পারে; ডাক্তারকে জানান।"),
    high: t("Above normal: after the 75 g test, 7.8–11.0 mmol/L is impaired glucose tolerance (prediabetes) and 11.1 or more is in the diabetes range.", "স্বাভাবিকের বেশি: ৭৫ গ্রামের টেস্টে ৭.৮–১১.০ mmol/L হলে ইমপেয়ার্ড গ্লুকোজ টলারেন্স (প্রি-ডায়াবেটিস), আর ১১.১ বা বেশি হলে ডায়াবেটিসের সীমায়।"),
    doctor: t("See a doctor to confirm a high result.", "বেশি এলে নিশ্চিত হতে ডাক্তার দেখান।"),
    src: ["WHO_DM", "ADA", "WHO_GDM"],
  },
  {
    id: "rbs", panels: ["sugar"], name: t("Random blood sugar (RBS)", "যেকোনো সময়ের সুগার (RBS)"), aka: "rbs random blood sugar glucose cbg sugar suger র‍্যান্ডম সুগার",
    units: U_GLU,
    snap: 1,
    ref: (p) => [3.9, 7.8],
    bands: [{ min: 11.1, key: "dmSymptoms", lvl: "high" }],
    flags: (v) => v < 3.0 ? [VLOW_SUGAR]
      : v < 3.9 ? [LOW_SUGAR]
      : v >= 16.7 ? [today("Very high sugar. See a doctor today, at once if there is vomiting, drowsiness or fast breathing.", "সুগার অনেক বেশি। আজই ডাক্তার দেখান; বমি, ঘুমঘুম ভাব বা দ্রুত শ্বাস হলে সঙ্গে সঙ্গে।")] : [],
    what: t("Blood glucose at any time of day, whatever you last ate.", "দিনের যেকোনো সময়ের রক্তের গ্লুকোজ, শেষ কখন খেয়েছেন তা যা-ই হোক।"),
    low: t("Low sugar (hypoglycaemia): eat or drink something sweet now, and tell your doctor, especially if you take diabetes medicine.", "সুগার কম (হাইপোগ্লাইসেমিয়া): এখনই মিষ্টি কিছু খান বা পান করুন, আর ডাক্তারকে জানান, বিশেষ করে ডায়াবেটিসের ওষুধ খেলে।"),
    high: t("Higher than usual. A random value alone cannot diagnose prediabetes; a fasting test or HbA1c is needed.", "স্বাভাবিকের চেয়ে বেশি। শুধু র‍্যান্ডম সুগার দিয়ে প্রি-ডায়াবেটিস নির্ণয় হয় না; খালি পেটের টেস্ট বা HbA1c লাগে।"),
    doctor: t("See a doctor if it is high, especially with thirst, passing a lot of urine or weight loss.", "বেশি হলে ডাক্তার দেখান, বিশেষ করে পিপাসা, বেশি প্রস্রাব বা ওজন কমা থাকলে।"),
    src: ["WHO_DM", "ADA"],
  },
  {
    id: "hba1c", panels: ["sugar"], name: t("HbA1c (3-month average sugar)", "HbA1c (৩ মাসের গড় সুগার)"), aka: "hba1c a1c glycated haemoglobin glycosylated hba1c koto hole valo ডায়াবেটিস গড় সুগার",
    units: [{ u: "%", f: 1, dp: 1 }, { u: "mmol/mol", f: 0.09148, o: 2.152, dp: 0 }],
    ref: (p) => [null, 5.6],
    bands: [{ min: 6.5, key: "diabetes", lvl: "high" }, { min: 5.7, key: "prediabetes", lvl: "border" }],
    what: t("The share of haemoglobin with sugar stuck to it. It reflects your average blood sugar over about the last 2–3 months, so no fasting is needed.",
      "হিমোগ্লোবিনের কত অংশে সুগার লেগে আছে। এটি গত প্রায় ২–৩ মাসের গড় সুগার বোঝায়, তাই খালি পেটে থাকতে হয় না।"),
    low: t("A low HbA1c is usually not a concern; it can read falsely low after blood loss or transfusion, or with some anaemias.", "HbA1c কম সাধারণত চিন্তার কিছু নয়; রক্তক্ষরণ, রক্ত নেওয়ার পরে বা কিছু রক্তস্বল্পতায় ভুল করে কম আসতে পারে।"),
    high: t("Above normal. 5.7–6.4 % is the prediabetes range and 6.5 % or more is the diabetes range (confirmed with a repeat test). In someone with diabetes, it shows how well sugar has been controlled.",
      "স্বাভাবিকের বেশি। ৫.৭–৬.৪% প্রি-ডায়াবেটিসের সীমা আর ৬.৫% বা বেশি ডায়াবেটিসের সীমা (আবার পরীক্ষা করে নিশ্চিত করা হয়)। ডায়াবেটিস থাকলে এটি দেখায় সুগার কতটা নিয়ন্ত্রণে ছিল।"),
    doctor: t("If you already have diabetes, many adults aim for below 7 %, but your doctor sets your own target. Thalassaemia trait, anaemia, kidney disease and pregnancy can make HbA1c less reliable.",
      "আগে থেকেই ডায়াবেটিস থাকলে অনেক প্রাপ্তবয়স্কের লক্ষ্য ৭%-এর নিচে, তবে আপনার লক্ষ্য ডাক্তার ঠিক করবেন। থ্যালাসেমিয়া বাহক, রক্তস্বল্পতা, কিডনি রোগ আর গর্ভাবস্থায় HbA1c কম নির্ভরযোগ্য হতে পারে।"),
    note: t("In pregnancy HbA1c is not used to diagnose gestational diabetes; a 75 g glucose test (OGTT) is used.", "গর্ভাবস্থায় গর্ভকালীন ডায়াবেটিস নির্ণয়ে HbA1c ব্যবহার করা হয় না; ৭৫ গ্রাম গ্লুকোজের টেস্ট (OGTT) করা হয়।"),
    src: ["ADA", "WHO_DM"],
  },

  // ------------------------------------------------------------------ Lipids
  {
    id: "tc", panels: ["lipid"], name: t("Total cholesterol", "টোটাল কোলেস্টেরল"), aka: "total cholesterol cholesterol tc lipid কোলেস্টেরল চর্বি",
    units: U_CHOL,
    ref: (p) => [null, 199],
    bands: [{ min: 240, key: "high", lvl: "high", alt: { 1: 6.2 } }, { min: 200, key: "borderline", lvl: "border", alt: { 1: 5.2 } }],
    what: t("All the cholesterol in the blood. LDL and HDL tell more about heart risk than the total.", "রক্তের সব কোলেস্টেরল মিলিয়ে। হার্টের ঝুঁকি বুঝতে মোটের চেয়ে LDL আর HDL বেশি কাজের।"),
    low: t("A low total cholesterol is usually not a concern.", "টোটাল কোলেস্টেরল কম সাধারণত চিন্তার কিছু নয়।"),
    high: t("Diet, weight, inactivity and family genes; also an underactive thyroid, diabetes and kidney disease.", "খাবার, ওজন, কম নড়াচড়া আর পারিবারিক জিন; থাইরয়েড কম কাজ করা, ডায়াবেটিস ও কিডনি রোগেও বাড়ে।"),
    doctor: t("Cholesterol treatment depends on your overall heart risk (age, blood pressure, diabetes, smoking), not on one number. Discuss it with your doctor.", "কোলেস্টেরলের চিকিৎসা একটি সংখ্যার ওপর নয়, আপনার সার্বিক হার্টের ঝুঁকির (বয়স, রক্তচাপ, ডায়াবেটিস, ধূমপান) ওপর নির্ভর করে। ডাক্তারের সঙ্গে আলোচনা করুন।"),
    src: ["NCEP"],
  },
  {
    id: "ldl", panels: ["lipid"], name: t("LDL (\"bad\" cholesterol)", "LDL (\"খারাপ\" কোলেস্টেরল)"), aka: "ldl bad cholesterol low density lipoprotein",
    units: U_CHOL,
    ref: (p) => [null, 129],
    bands: [{ min: 190, key: "veryHigh", lvl: "high", alt: { 1: 4.9 } }, { min: 160, key: "high", lvl: "high", alt: { 1: 4.1 } }, { min: 130, key: "borderline", lvl: "border", alt: { 1: 3.4 } }, { min: 100, key: "nearOptimal", lvl: "normal", alt: { 1: 2.6 } }],
    flags: (v, p, r, band) => (band?.key === "veryHigh" ? [soon("Very high LDL. See a doctor: this level often needs medicine and a check for inherited high cholesterol.", "LDL অনেক বেশি। ডাক্তার দেখান: এই মাত্রায় প্রায়ই ওষুধ লাগে, আর বংশগত উচ্চ কোলেস্টেরল আছে কি না দেখা দরকার।")] : []),
    what: t("The cholesterol that builds up in artery walls. Lower is better for the heart.", "যে কোলেস্টেরল ধমনির দেয়ালে জমে। হার্টের জন্য যত কম তত ভালো।"),
    low: t("A low LDL is good.", "LDL কম হওয়া ভালো।"),
    high: t("Above the usual target. People with diabetes, heart disease, stroke or kidney disease usually need it much lower (often below 70 or 55 mg/dL); your doctor sets the target.",
      "সাধারণ লক্ষ্যের বেশি। ডায়াবেটিস, হৃদ্‌রোগ, স্ট্রোক বা কিডনি রোগ থাকলে সাধারণত আরও অনেক কম রাখতে হয় (প্রায়ই ৭০ বা ৫৫ mg/dL-এর নিচে); লক্ষ্য ডাক্তার ঠিক করবেন।"),
    doctor: t("Discuss your LDL target with your doctor.", "আপনার LDL-এর লক্ষ্য ডাক্তারের সঙ্গে ঠিক করুন।"),
    src: ["NCEP", "ESC_LIPID"],
  },
  {
    id: "hdl", panels: ["lipid"], name: t("HDL (\"good\" cholesterol)", "HDL (\"ভালো\" কোলেস্টেরল)"), aka: "hdl good cholesterol high density lipoprotein",
    units: U_CHOL,
    ref: (p) => [p.sex === "f" ? 50 : 40, null],
    refU: { 1: (p) => [p.sex === "f" ? 1.3 : 1.0, null] },
    what: t("Cholesterol that is carried away from the arteries. Higher is generally better.", "যে কোলেস্টেরল ধমনি থেকে সরিয়ে নেওয়া হয়। সাধারণত বেশি হওয়াই ভালো।"),
    low: t("Low HDL is a heart risk factor; common with smoking, inactivity, excess weight, high triglycerides and diabetes.", "HDL কম হৃদ্‌রোগের ঝুঁকি; ধূমপান, কম নড়াচড়া, বাড়তি ওজন, ট্রাইগ্লিসারাইড বেশি আর ডায়াবেটিসে সাধারণ।"),
    high: t("A high HDL is usually good.", "HDL বেশি সাধারণত ভালো।"),
    doctor: t("Exercise, stopping smoking and losing weight raise HDL.", "ব্যায়াম, ধূমপান ছাড়া আর ওজন কমালে HDL বাড়ে।"),
    src: ["NCEP"],
  },
  {
    id: "tg", panels: ["lipid"], name: t("Triglycerides (TG)", "ট্রাইগ্লিসারাইড (TG)"), aka: "triglyceride triglycerides tg ট্রাইগ্লিসারাইড",
    units: U_TG,
    ref: (p) => [null, 149],
    bands: [{ min: 1000, key: "tgSevere", lvl: "high", alt: { 1: 11.3 } }, { min: 500, key: "veryHigh", lvl: "high", alt: { 1: 5.6 } }, { min: 200, key: "high", lvl: "high", alt: { 1: 2.3 } }, { min: 150, key: "borderline", lvl: "border", alt: { 1: 1.7 } }],
    flags: (v, p, r, band) => (band?.key === "tgSevere" ? [today("Very high triglycerides can inflame the pancreas. See a doctor today, at once if you have belly pain.", "ট্রাইগ্লিসারাইড অনেক বেশি; অগ্ন্যাশয়ে প্রদাহ হতে পারে। আজই ডাক্তার দেখান, পেটে ব্যথা থাকলে সঙ্গে সঙ্গে।")]
      : band?.key === "veryHigh" ? [soon("Very high triglycerides. See a doctor soon.", "ট্রাইগ্লিসারাইড অনেক বেশি। শিগগির ডাক্তার দেখান।")] : []),
    what: t("Fat in the blood that rises after meals.", "রক্তের চর্বি, খাবারের পরে বাড়ে।"),
    low: t("A low triglyceride level is not a concern.", "ট্রাইগ্লিসারাইড কম চিন্তার কিছু নয়।"),
    high: t("Often linked to sugar, sweets, refined rice and flour, alcohol, excess weight and uncontrolled diabetes. A non-fasting test reads higher.", "প্রায়ই চিনি, মিষ্টি, সাদা ভাত-ময়দা, মদ, বাড়তি ওজন আর অনিয়ন্ত্রিত ডায়াবেটিসের সঙ্গে সম্পর্কিত। খালি পেটে না করলে বেশি আসে।"),
    doctor: t("Above 500 mg/dL (5.6 mmol/L) needs a doctor to lower the risk of pancreatitis.", "৫০০ mg/dL (৫.৬ mmol/L)-এর বেশি হলে প্যানক্রিয়াটাইটিসের ঝুঁকি কমাতে ডাক্তার দেখান।"),
    src: ["NCEP"],
  },

  // ------------------------------------------------------------------ Thyroid
  {
    id: "tsh", panels: ["thyroid"], name: t("TSH (thyroid)", "TSH (থাইরয়েড)"), aka: "tsh thyroid stimulating hormone thyroid থাইরয়েড",
    units: [{ u: "mIU/L (µIU/mL)", f: 1, dp: 2 }],
    ref: (p) => (adult(p) && !p.preg ? [0.4, 4.0] : null),
    flags: (v) => (v >= 10 ? [soon("Clearly high TSH. See a doctor soon; treatment is usually offered at this level.", "TSH স্পষ্টভাবে বেশি। শিগগির ডাক্তার দেখান; এই মাত্রায় সাধারণত চিকিৎসা দেওয়া হয়।")]
      : v < 0.1 ? [soon("Very low TSH. See a doctor soon, sooner if you have a racing heart or are losing weight.", "TSH অনেক কম। শিগগির ডাক্তার দেখান; বুক ধড়ফড় বা ওজন কমতে থাকলে আরও আগে।")] : []),
    what: t("A hormone from the pituitary gland that tells the thyroid how hard to work. It moves the opposite way to thyroid hormone.", "পিটুইটারি গ্রন্থির একটি হরমোন, যা থাইরয়েডকে কতটা কাজ করতে হবে তা বলে দেয়। থাইরয়েড হরমোনের উল্টো দিকে ওঠানামা করে।"),
    low: t("Usually an overactive thyroid (hyperthyroidism), or too high a dose of thyroid tablets. Recent illness can lower it briefly. FT4 and FT3 tell more.", "সাধারণত থাইরয়েড বেশি কাজ করছে (হাইপারথাইরয়েডিজম), বা থাইরয়েডের ওষুধের ডোজ বেশি। সাম্প্রতিক অসুখেও কিছুদিন কম থাকতে পারে। FT4 ও FT3-তে আরও জানা যায়।"),
    high: t("Usually an underactive thyroid (hypothyroidism), or too low a dose of thyroid tablets. Slightly high values (up to 10) with a normal FT4 are often just rechecked after a few months.",
      "সাধারণত থাইরয়েড কম কাজ করছে (হাইপোথাইরয়েডিজম), বা থাইরয়েডের ওষুধের ডোজ কম। FT4 স্বাভাবিক থাকলে আর TSH সামান্য বেশি (১০ পর্যন্ত) হলে প্রায়ই কয়েক মাস পরে শুধু আবার পরীক্ষা করা হয়।"),
    doctor: t("Take levothyroxine (thyroxine) tablets on an empty stomach and keep the same timing before a repeat test. If you are pregnant or planning pregnancy, see a doctor about any abnormal TSH: pregnancy uses different ranges.",
      "থাইরক্সিন (লেভোথাইরক্সিন) ওষুধ খালি পেটে খান, আর আবার পরীক্ষার আগে একই সময় মেনে চলুন। গর্ভবতী হলে বা গর্ভধারণের পরিকল্পনা থাকলে TSH অস্বাভাবিক এলে ডাক্তার দেখান: গর্ভাবস্থায় সীমা আলাদা।"),
    src: ["NICE_THY", "ATA_PREG", "LAB"],
  },
  {
    id: "ft4", panels: ["thyroid"], name: t("Free T4 (FT4)", "ফ্রি T4 (FT4)"), aka: "ft4 free t4 thyroxine",
    units: [{ u: "ng/dL", f: 1, dp: 1 }, { u: "pmol/L", f: 1 / 12.87, dp: 0 }],
    ref: (p) => (adult(p) && !p.preg ? [0.8, 1.8] : null),
    what: t("The main thyroid hormone in the blood. It is read together with TSH.", "রক্তের প্রধান থাইরয়েড হরমোন। TSH-এর সঙ্গে মিলিয়ে পড়া হয়।"),
    low: t("With a high TSH, it means an underactive thyroid.", "TSH বেশির সঙ্গে কম হলে থাইরয়েড কম কাজ করছে বোঝায়।"),
    high: t("With a low TSH, it means an overactive thyroid; it can also read high if you took a thyroid tablet just before the test.", "TSH কমের সঙ্গে বেশি হলে থাইরয়েড বেশি কাজ করছে বোঝায়; পরীক্ষার ঠিক আগে থাইরয়েডের ওষুধ খেলেও বেশি আসতে পারে।"),
    doctor: t("Discuss it with your doctor together with TSH.", "TSH-এর সঙ্গে মিলিয়ে ডাক্তারের সঙ্গে আলোচনা করুন।"),
    src: ["NICE_THY", "LAB"],
  },

  // ------------------------------------------------------------------ Urine R/E
  {
    id: "u_prot", panels: ["urine"], kind: "qual", name: t("Urine protein (albumin)", "প্রস্রাবে প্রোটিন (অ্যালবুমিন)"), aka: "urine protein albumin proteinuria urine re প্রস্রাবে প্রোটিন",
    options: PLUS(4),
    flags: (v) => (["2+", "3+", "4+"].includes(v) ? [soon("Clear protein in the urine. See a doctor soon; go the same day if you are pregnant and also have headache, swelling or high blood pressure.", "প্রস্রাবে স্পষ্ট প্রোটিন। শিগগির ডাক্তার দেখান; গর্ভবতী হলে আর মাথাব্যথা, শরীর ফোলা বা উচ্চ রক্তচাপ থাকলে সেদিনই।")] : []),
    what: t("Healthy kidneys keep protein in the blood, so urine should show none or only a trace.", "সুস্থ কিডনি প্রোটিন রক্তে ধরে রাখে, তাই প্রস্রাবে প্রোটিন থাকে না বা খুব সামান্য থাকে।"),
    high: t("A little can come with fever, heavy exercise or a urine infection and then go away. Protein that stays is an early sign of kidney damage, often from diabetes or high blood pressure. In pregnancy it can be a sign of pre-eclampsia.",
      "জ্বর, ভারী ব্যায়াম বা প্রস্রাবের সংক্রমণে সামান্য আসতে পারে, পরে চলে যায়। বারবার থাকলে কিডনির ক্ষতির প্রাথমিক লক্ষণ, প্রায়ই ডায়াবেটিস বা উচ্চ রক্তচাপ থেকে। গর্ভাবস্থায় এটি প্রি-এক্লাম্পসিয়ার লক্ষণ হতে পারে।"),
    doctor: t("A doctor usually repeats the test and may check urine albumin-creatinine ratio (ACR) and eGFR.", "ডাক্তার সাধারণত আবার পরীক্ষা করান, আর প্রস্রাবের অ্যালবুমিন-ক্রিয়েটিনিন রেশিও (ACR) ও eGFR দেখতে পারেন।"),
    src: ["KDIGO", "URINE"],
  },
  {
    id: "u_sugar", panels: ["urine"], kind: "qual", name: t("Urine sugar (glucose)", "প্রস্রাবে সুগার (গ্লুকোজ)"), aka: "urine sugar glucose glycosuria প্রস্রাবে সুগার",
    options: PLUS(4),
    what: t("Sugar spills into urine when blood sugar is high (usually above about 10 mmol/L, 180 mg/dL).", "রক্তে সুগার বেশি হলে (সাধারণত প্রায় ১০ mmol/L বা ১৮০ mg/dL-এর বেশি) প্রস্রাবে সুগার চলে আসে।"),
    high: t("Usually high blood sugar (diabetes). Some diabetes medicines (SGLT2 inhibitors such as empagliflozin or dapagliflozin) cause sugar in urine on purpose. Pregnancy can also cause a little.",
      "সাধারণত রক্তে সুগার বেশি (ডায়াবেটিস)। কিছু ডায়াবেটিসের ওষুধ (এমপাগ্লিফ্লোজিন বা ড্যাপাগ্লিফ্লোজিনের মতো SGLT2 ইনহিবিটর) ইচ্ছাকৃতভাবেই প্রস্রাবে সুগার আনে। গর্ভাবস্থায়ও সামান্য আসতে পারে।"),
    doctor: t("Urine sugar cannot diagnose diabetes: check blood sugar or HbA1c with a doctor.", "প্রস্রাবের সুগার দিয়ে ডায়াবেটিস নির্ণয় হয় না: ডাক্তারের পরামর্শে রক্তের সুগার বা HbA1c পরীক্ষা করুন।"),
    src: ["URINE", "ADA"],
  },
  {
    id: "u_ket", panels: ["urine"], kind: "qual", name: t("Urine ketones", "প্রস্রাবে কিটোন"), aka: "ketone ketones acetone urine ketone কিটোন",
    options: PLUS(3),
    flags: (v) => (["2+", "3+"].includes(v) ? [soon("Ketones in the urine. If you have diabetes, or high sugar with vomiting, belly pain or fast breathing, see a doctor today.", "প্রস্রাবে কিটোন। ডায়াবেটিস থাকলে, বা সুগার বেশির সঙ্গে বমি, পেটে ব্যথা বা দ্রুত শ্বাস হলে আজই ডাক্তার দেখান।")] : []),
    what: t("Ketones appear when the body burns fat for energy instead of sugar.", "শরীর সুগারের বদলে চর্বি পুড়িয়ে শক্তি নিলে কিটোন দেখা দেয়।"),
    high: t("Common with fasting, vomiting, low-carbohydrate diets and in pregnancy with poor eating. With high blood sugar, it can be a sign of diabetic ketoacidosis, which is an emergency.",
      "রোজা বা উপবাস, বমি, কম শর্করার ডায়েট আর গর্ভাবস্থায় কম খাওয়ায় সাধারণ। রক্তে সুগার বেশি থাকলে এটি ডায়াবেটিক কিটোঅ্যাসিডোসিসের লক্ষণ হতে পারে, যা জরুরি অবস্থা।"),
    doctor: t("Ketones with high sugar need a doctor the same day.", "সুগার বেশির সঙ্গে কিটোন থাকলে সেদিনই ডাক্তার দেখান।"),
    src: ["URINE", "ADA"],
  },
  {
    id: "u_pus", panels: ["urine"], name: t("Pus cells (WBC in urine)", "পাস সেল (প্রস্রাবে শ্বেত কণিকা)"), aka: "pus cell pus cells urine wbc leucocyte uti infection পাস সেল প্রস্রাবের ইনফেকশন",
    units: U_HPF,
    ref: (p) => [0, 5],
    what: t("White cells seen under the microscope in urine, counted per high-power field (HPF).", "মাইক্রোস্কোপে প্রস্রাবে দেখা শ্বেত কণিকা, প্রতি হাই-পাওয়ার ফিল্ডে (HPF) গোনা হয়।"),
    low: t("None or a few is normal.", "একদম না থাকা বা অল্প থাকা স্বাভাবিক।"),
    high: t("Usually a urine infection, especially with burning, frequent urination or fever. A sample contaminated from the skin (common in women) can also show pus cells, so a clean midstream sample matters.",
      "সাধারণত প্রস্রাবের সংক্রমণ, বিশেষ করে জ্বালাপোড়া, ঘন ঘন প্রস্রাব বা জ্বর থাকলে। ত্বক থেকে নমুনা দূষিত হলেও (নারীদের সাধারণ) পাস সেল আসতে পারে, তাই পরিষ্কার করে প্রস্রাবের মাঝের ধারা দেওয়া জরুরি।"),
    doctor: t("See a doctor if you have symptoms; a urine culture shows which antibiotic works. Fever, back pain or vomiting with a urine infection needs a doctor the same day.",
      "লক্ষণ থাকলে ডাক্তার দেখান; ইউরিন কালচারে বোঝা যায় কোন অ্যান্টিবায়োটিক কাজ করবে। প্রস্রাবের সংক্রমণে জ্বর, কোমরে ব্যথা বা বমি হলে সেদিনই ডাক্তার দেখান।"),
    note: t("If the report shows a range like \"8–10\", type the higher number.", "রিপোর্টে \"৮–১০\" এমন থাকলে বড় সংখ্যাটা লিখুন।"),
    src: ["URINE"],
  },
  {
    id: "u_rbc", panels: ["urine"], name: t("Red cells in urine (RBC)", "প্রস্রাবে লোহিত কণিকা (RBC)"), aka: "urine rbc red cells urine blood haematuria hematuria",
    units: U_HPF,
    ref: (p) => [0, 2],
    what: t("Red blood cells in urine under the microscope, per high-power field (HPF).", "মাইক্রোস্কোপে প্রস্রাবে লোহিত কণিকা, প্রতি হাই-পাওয়ার ফিল্ডে (HPF)।"),
    low: t("None or very few is normal.", "একদম না থাকা বা খুব অল্প থাকা স্বাভাবিক।"),
    high: t("Common with a period (menstrual blood in the sample), urine infection, kidney stones or heavy exercise. Persistent blood in the urine, especially over age 40, needs a doctor to check the kidneys and bladder.",
      "মাসিকের সময় (নমুনায় মাসিকের রক্ত), প্রস্রাবের সংক্রমণ, কিডনিতে পাথর বা ভারী ব্যায়ামে সাধারণ। বারবার প্রস্রাবে রক্ত থাকলে, বিশেষ করে ৪০ বছরের বেশি বয়সে, কিডনি আর মূত্রথলি দেখতে ডাক্তার দেখান।"),
    doctor: t("Repeat the test away from a period. Visible blood in the urine always needs a doctor.", "মাসিক ছাড়া অন্য সময় আবার পরীক্ষা করুন। প্রস্রাবে চোখে দেখা রক্ত গেলে সবসময় ডাক্তার দেখান।"),
    note: t("If the report shows a range like \"2–4\", type the higher number.", "রিপোর্টে \"২–৪\" এমন থাকলে বড় সংখ্যাটা লিখুন।"),
    src: ["URINE"],
  },

  // ------------------------------------------------------------------ Dengue
  {
    id: "ns1", panels: ["dengue"], kind: "qual", name: t("Dengue NS1 antigen", "ডেঙ্গু NS1 অ্যান্টিজেন"), aka: "ns1 dengue antigen ডেঙ্গু এনএস১",
    options: [NEG(), POS, EQV],
    what: t("A piece of the dengue virus found in blood in about the first 5 days of fever (sometimes up to 7).", "ডেঙ্গু ভাইরাসের একটি অংশ, জ্বরের প্রথম প্রায় ৫ দিনে (কখনো ৭ দিন পর্যন্ত) রক্তে পাওয়া যায়।"),
    high: t("Positive means a current dengue infection.", "পজিটিভ মানে এখন ডেঙ্গু সংক্রমণ চলছে।"),
    low: t("Negative makes dengue less likely, but a test done after about day 5, or in a second infection, can miss it.", "নেগেটিভ হলে ডেঙ্গুর সম্ভাবনা কম, তবে প্রায় ৫ দিনের পরে বা দ্বিতীয়বার ডেঙ্গুতে টেস্ট করলে ধরা না-ও পড়তে পারে।"),
    doctor: t("See the dengue section below for what to watch.", "কী খেয়াল রাখবেন, নিচের ডেঙ্গু অংশে দেখুন।"),
    src: ["WHO_DENGUE", "BD_DENGUE", "CDC_DENGUE"],
  },
  {
    id: "igm", panels: ["dengue"], kind: "qual", name: t("Dengue IgM antibody", "ডেঙ্গু IgM অ্যান্টিবডি"), aka: "igm dengue antibody ডেঙ্গু আইজিএম",
    options: [NEG(), POS, EQV],
    what: t("An early antibody the body makes against dengue, usually from about day 5 of illness, lasting 2–3 months.", "ডেঙ্গুর বিরুদ্ধে শরীরের প্রথম দিকের অ্যান্টিবডি, সাধারণত অসুখের প্রায় ৫ম দিন থেকে আসে, ২–৩ মাস থাকে।"),
    high: t("Positive suggests a recent dengue infection. Rarely another related virus gives a positive result.", "পজিটিভ মানে সাম্প্রতিক ডেঙ্গু সংক্রমণের সম্ভাবনা। কদাচিৎ কাছাকাছি অন্য ভাইরাসেও পজিটিভ আসতে পারে।"),
    low: t("Negative early in the illness does not rule dengue out.", "অসুখের শুরুতে নেগেটিভ হলেও ডেঙ্গু বাদ দেওয়া যায় না।"),
    doctor: t("See the dengue section below for what to watch.", "কী খেয়াল রাখবেন, নিচের ডেঙ্গু অংশে দেখুন।"),
    src: ["WHO_DENGUE", "BD_DENGUE", "CDC_DENGUE"],
  },
  {
    id: "igg", panels: ["dengue"], kind: "qual", name: t("Dengue IgG antibody", "ডেঙ্গু IgG অ্যান্টিবডি"), aka: "igg dengue antibody ডেঙ্গু আইজিজি",
    options: [NEG(), POS, EQV],
    what: t("A later antibody that can stay for years after dengue. It rises early and high in a second dengue infection.", "পরের দিকের অ্যান্টিবডি, ডেঙ্গুর পরে বহু বছর থাকতে পারে। দ্বিতীয়বার ডেঙ্গুতে শুরুতেই অনেক বেশি বাড়ে।"),
    high: t("Positive alone usually means dengue in the past. With NS1 or IgM positive, it suggests a second infection.", "শুধু এটি পজিটিভ হলে সাধারণত আগে ডেঙ্গু হয়েছিল। NS1 বা IgM পজিটিভের সঙ্গে হলে দ্বিতীয়বার সংক্রমণের ইঙ্গিত।"),
    low: t("Negative usually means no past dengue that the test can detect.", "নেগেটিভ সাধারণত বোঝায় আগে ডেঙ্গু হয়নি (যতটা টেস্টে ধরা পড়ে)।"),
    doctor: t("See the dengue section below for what to watch.", "কী খেয়াল রাখবেন, নিচের ডেঙ্গু অংশে দেখুন।"),
    src: ["WHO_DENGUE", "BD_DENGUE", "CDC_DENGUE"],
  },

  // ------------------------------------------------------------------ Other
  {
    id: "crp", panels: ["other"], name: t("CRP (C-reactive protein)", "সিআরপি (CRP)"), aka: "crp c reactive protein inflammation সিআরপি",
    units: [{ u: "mg/L", f: 1, dp: 0 }, { u: "mg/dL", f: 10, dp: 1 }],
    ref: (p) => [null, 5],
    flags: (v) => (v >= 100 ? [soon("High CRP: often a significant infection. See a doctor today if you feel unwell or have a fever.", "CRP বেশ বেশি: প্রায়ই উল্লেখযোগ্য সংক্রমণ। অসুস্থ লাগলে বা জ্বর থাকলে আজই ডাক্তার দেখান।")] : []),
    what: t("A protein the liver makes quickly during infection or inflammation. It rises within hours and falls as you get better.", "সংক্রমণ বা প্রদাহের সময় লিভার দ্রুত তৈরি করে এমন প্রোটিন। কয়েক ঘণ্টায় বাড়ে, সেরে উঠলে কমে।"),
    low: t("A low CRP is normal.", "CRP কম স্বাভাবিক।"),
    high: t("Infection (bacterial infections often push it high; viral ones, including dengue, usually less), injury, surgery, or inflammatory diseases such as arthritis. Small rises are common with excess weight and smoking.",
      "সংক্রমণ (ব্যাকটেরিয়ার সংক্রমণে প্রায়ই অনেক বাড়ে; ডেঙ্গুসহ ভাইরাসে সাধারণত কম), আঘাত, অপারেশন, বা বাতের মতো প্রদাহজনিত রোগ। বাড়তি ওজন আর ধূমপানে সামান্য বাড়া সাধারণ।"),
    doctor: t("CRP shows that there is inflammation, not where. Your doctor reads it with your symptoms.", "CRP বলে প্রদাহ আছে, কোথায় তা নয়। ডাক্তার আপনার লক্ষণের সঙ্গে মিলিয়ে পড়বেন।"),
    note: t("hs-CRP (high-sensitivity) for heart risk uses a different scale (below 1 mg/L low risk, above 3 mg/L higher risk).", "হার্টের ঝুঁকির জন্য hs-CRP অন্য মাপে পড়া হয় (১ mg/L-এর নিচে কম ঝুঁকি, ৩ mg/L-এর বেশি বেশি ঝুঁকি)।"),
    src: ["LAB"],
  },
  {
    id: "ferritin", panels: ["other", "cbc"], name: t("Ferritin (iron stores)", "ফেরিটিন (আয়রনের মজুত)"), aka: "ferritin iron store ফেরিটিন আয়রন",
    units: [{ u: "ng/mL (µg/L)", f: 1, dp: 0 }],
    ref: (p) => (p.age < 5 ? [12, null] : adult(p) ? (p.sex === "f" ? [15, 150] : [30, 400]) : [15, null]),
    flags: (v) => (v >= 1000 ? [soon("Very high ferritin. See a doctor soon to find the cause.", "ফেরিটিন অনেক বেশি। কারণ খুঁজতে শিগগির ডাক্তার দেখান।")] : []),
    what: t("Shows how much iron the body has stored. It is the best single blood test for iron deficiency.", "শরীরে কতটা আয়রন জমা আছে তা দেখায়। আয়রনের ঘাটতি বোঝার সবচেয়ে ভালো একক রক্ত পরীক্ষা।"),
    low: t("Iron stores are low (iron deficiency): from heavy periods, pregnancy, worms, a diet low in iron, or slow blood loss from the gut.", "আয়রনের মজুত কম (আয়রনের ঘাটতি): মাসিকে বেশি রক্ত যাওয়া, গর্ভাবস্থা, কৃমি, খাবারে আয়রন কম, বা অন্ত্র থেকে ধীরে রক্ত যাওয়া।"),
    high: t("Ferritin also rises with infection, inflammation, fatty liver, alcohol and kidney disease, so a normal or high value does not always rule out iron deficiency. Iron overload (for example in thalassaemia with many transfusions) also raises it.",
      "সংক্রমণ, প্রদাহ, ফ্যাটি লিভার, মদ আর কিডনি রোগেও ফেরিটিন বাড়ে, তাই স্বাভাবিক বা বেশি হলেও সবসময় আয়রনের ঘাটতি বাদ দেওয়া যায় না। বেশি আয়রন জমলেও (যেমন অনেকবার রক্ত নেওয়া থ্যালাসেমিয়া রোগীর) বাড়ে।"),
    doctor: t("If it is low, a doctor will look for the cause and advise iron. Do not take iron for a high ferritin.", "কম হলে ডাক্তার কারণ খুঁজবেন আর আয়রনের পরামর্শ দেবেন। ফেরিটিন বেশি হলে আয়রন খাবেন না।"),
    note: t("WHO: below 15 µg/L in adults (below 12 in children under 5) means iron deficiency; with infection or inflammation, below 70 µg/L (30 in young children) may still mean low iron. Many doctors treat a value below 30 as low iron.",
      "WHO: প্রাপ্তবয়স্কদের ১৫ µg/L-এর নিচে (৫ বছরের কম শিশুর ১২-এর নিচে) মানে আয়রনের ঘাটতি; সংক্রমণ বা প্রদাহ থাকলে ৭০ µg/L-এর নিচেও (ছোট শিশুর ৩০) আয়রন কম হতে পারে। অনেক ডাক্তার ৩০-এর নিচে হলেই আয়রন কম ধরেন।"),
    src: ["WHO_FERRITIN", "LAB"],
  },
  {
    id: "vitd", panels: ["other"], name: t("Vitamin D (25-OH)", "ভিটামিন ডি (25-OH)"), aka: "vitamin d vit d 25 oh 25-hydroxy cholecalciferol ভিটামিন ডি",
    units: [{ u: "ng/mL", f: 1, dp: 0 }, { u: "nmol/L", f: 1 / 2.496, dp: 0 }],
    ref: (p) => [20, 50],
    bands: [{ min: 100, key: "vdVeryHigh", lvl: "high" }, { min: 50, key: "vdHigh", lvl: "high" }, { min: 20, key: "vdOk", lvl: "normal" }, { min: 12, key: "vdInsuff", lvl: "border" }, { min: -Infinity, key: "vdDef", lvl: "low" }],
    bandDecides: true,
    what: t("Shows your vitamin D level, which the body makes from sunlight and needs for strong bones and muscles.", "ভিটামিন ডি-র মাত্রা দেখায়; শরীর রোদ থেকে এটি তৈরি করে, শক্ত হাড় আর পেশির জন্য দরকার।"),
    low: t("Very common in Bangladesh and South Asia, even with plenty of sun (covered skin, indoor work, darker skin). Below 12 ng/mL (30 nmol/L) is deficiency and can weaken bones.",
      "বাংলাদেশ আর দক্ষিণ এশিয়ায় খুবই সাধারণ, রোদ থাকলেও (শরীর-ঢাকা পোশাক, ঘরের ভেতরে কাজ, গাঢ় ত্বক)। ১২ ng/mL (৩০ nmol/L)-এর নিচে ঘাটতি, হাড় দুর্বল হতে পারে।"),
    high: t("Usually from taking high-dose supplements. Very high levels (above 100–150 ng/mL) can raise calcium and harm the kidneys.", "সাধারণত বেশি ডোজের সাপ্লিমেন্ট খেলে। খুব বেশি হলে (১০০–১৫০ ng/mL-এর বেশি) ক্যালসিয়াম বেড়ে কিডনির ক্ষতি হতে পারে।"),
    doctor: t("Ask a doctor before taking high-dose vitamin D (such as 40,000 IU capsules); regular daily doses are usually enough.", "বেশি ডোজের ভিটামিন ডি (যেমন ৪০,০০০ IU ক্যাপসুল) খাওয়ার আগে ডাক্তারকে জিজ্ঞেস করুন; সাধারণত নিয়মিত দৈনিক ডোজই যথেষ্ট।"),
    note: t("Experts disagree on the ideal level: the US Institute of Medicine treats 20 ng/mL (50 nmol/L) as enough for most people; some labs print 30 ng/mL as the lower limit.", "আদর্শ মাত্রা নিয়ে বিশেষজ্ঞদের মতভেদ আছে: যুক্তরাষ্ট্রের ইনস্টিটিউট অব মেডিসিন বেশির ভাগ মানুষের জন্য ২০ ng/mL (৫০ nmol/L)-কে যথেষ্ট ধরে; কিছু ল্যাব নিম্নসীমা ৩০ ng/mL লেখে।"),
    src: ["IOM_VITD", "ENDO_VITD"],
  },
];

export const BYID = Object.fromEntries(TESTS.map((x) => [x.id, x]));
export const panelTests = (pid) => PANELS.find((p) => p.id === pid)?.order || TESTS.filter((x) => x.panels.includes(pid)).map((x) => x.id);

// fixed decision cut-offs: what each band means (shown on the result card)
export const BAND = {
  diabetes: t("In the diabetes range. One test is not enough to diagnose: a doctor confirms with a repeat test (unless there are clear symptoms).", "ডায়াবেটিসের সীমায়। একটি টেস্টে নির্ণয় হয় না: ডাক্তার আরেকবার পরীক্ষা করে নিশ্চিত করবেন (স্পষ্ট লক্ষণ না থাকলে)।"),
  dmSymptoms: t("High enough to mean diabetes if you also have symptoms (thirst, passing a lot of urine, weight loss); otherwise a doctor confirms with a fasting test or HbA1c.", "সঙ্গে লক্ষণ থাকলে (পিপাসা, বেশি প্রস্রাব, ওজন কমা) এটি ডায়াবেটিস বোঝায়; না থাকলে ডাক্তার খালি পেটের টেস্ট বা HbA1c দিয়ে নিশ্চিত করবেন।"),
  prediabetes: t("Prediabetes range: not diabetes, but a warning. Losing a little weight, walking daily and eating fewer sweets and less white rice can bring it back to normal. Recheck in about a year.", "প্রি-ডায়াবেটিসের সীমা: ডায়াবেটিস নয়, তবে সতর্কসংকেত। একটু ওজন কমানো, প্রতিদিন হাঁটা, মিষ্টি আর সাদা ভাত কম খেলে স্বাভাবিকে ফেরা যায়। প্রায় এক বছর পরে আবার পরীক্ষা করুন।"),
  ifg: t("Impaired fasting glucose (prediabetes): not diabetes, but a warning. Weight loss, daily walking and fewer sweets help. Recheck in about a year.", "ইমপেয়ার্ড ফাস্টিং গ্লুকোজ (প্রি-ডায়াবেটিস): ডায়াবেটিস নয়, তবে সতর্কসংকেত। ওজন কমানো, প্রতিদিন হাঁটা আর মিষ্টি কম খাওয়া সাহায্য করে। প্রায় এক বছর পরে আবার পরীক্ষা করুন।"),
  igt: t("Impaired glucose tolerance (prediabetes) if this was the 75 g glucose test.", "৭৫ গ্রাম গ্লুকোজের টেস্ট হলে এটি ইমপেয়ার্ড গ্লুকোজ টলারেন্স (প্রি-ডায়াবেটিস)।"),
  borderline: t("Borderline high.", "বর্ডারলাইন (সীমার একটু ওপরে)।"),
  dm2h: t("In the diabetes range if this was the 75 g glucose test (OGTT). After an ordinary meal, 11.1 mmol/L (200 mg/dL) or more also points to diabetes, but a doctor confirms it with a fasting test, an OGTT or HbA1c.", "৭৫ গ্রাম গ্লুকোজের টেস্ট (OGTT) হলে এটি ডায়াবেটিসের সীমায়। সাধারণ খাবারের পরে ১১.১ mmol/L (২০০ mg/dL) বা বেশি হলেও ডায়াবেটিসের ইঙ্গিত দেয়, তবে ডাক্তার খালি পেটের টেস্ট, OGTT বা HbA1c দিয়ে নিশ্চিত করবেন।"),
  gdm: t("In pregnancy this is in the gestational diabetes range (fasting 5.1 mmol/L / 92 mg/dL or more, or 8.5 mmol/L / 153 mg/dL or more 2 hours after 75 g glucose). Please show this to your doctor or antenatal clinic within a few days.", "গর্ভাবস্থায় এটি গর্ভকালীন ডায়াবেটিসের সীমায় পড়ে (খালি পেটে ৫.১ mmol/L / ৯২ mg/dL বা বেশি, অথবা ৭৫ গ্রাম গ্লুকোজের ২ ঘণ্টা পরে ৮.৫ mmol/L / ১৫৩ mg/dL বা বেশি)। কয়েক দিনের মধ্যে ডাক্তার বা গর্ভকালীন সেবাকেন্দ্রে এই রিপোর্ট দেখান।"),
  dmPreg: t("In pregnancy this is in the diabetes range. Please see your doctor or antenatal clinic in the next day or two.", "গর্ভাবস্থায় এটি ডায়াবেটিসের সীমায় পড়ে। এক-দুই দিনের মধ্যে ডাক্তার বা গর্ভকালীন সেবাকেন্দ্রে দেখান।"),
  tgSevere: t("Severely high.", "মারাত্মক বেশি।"),
  nearOptimal: t("Near optimal: fine for most people, but above target if you have diabetes or heart disease.", "প্রায় আদর্শ: বেশির ভাগের জন্য ঠিক আছে, তবে ডায়াবেটিস বা হৃদ্‌রোগ থাকলে লক্ষ্যের বেশি।"),
  high: t("High.", "বেশি।"),
  veryHigh: t("Very high.", "অনেক বেশি।"),
  g1: t("Normal or high kidney filtering (KDIGO G1).", "কিডনির ছাঁকনি স্বাভাবিক বা বেশি (KDIGO G1)।"),
  g2: t("Mildly decreased (G2): common with age; kidney disease only if there is also protein in the urine or another kidney problem.", "সামান্য কম (G2): বয়সের সঙ্গে সাধারণ; প্রস্রাবে প্রোটিন বা অন্য কিডনি সমস্যা থাকলে তবেই কিডনি রোগ।"),
  g3a: t("Mildly to moderately decreased (G3a). If it stays this low for 3 months, it is chronic kidney disease.", "সামান্য থেকে মাঝারি কম (G3a)। ৩ মাস এমন থাকলে দীর্ঘমেয়াদি কিডনি রোগ।"),
  g3b: t("Moderately to severely decreased (G3b).", "মাঝারি থেকে বেশ কম (G3b)।"),
  g4: t("Severely decreased (G4).", "অনেক কম (G4)।"),
  g5: t("Kidney failure range (G5).", "কিডনি বিকলের সীমা (G5)।"),
  vdDef: t("Deficient (below 12 ng/mL, 30 nmol/L).", "ঘাটতি (১২ ng/mL বা ৩০ nmol/L-এর নিচে)।"),
  vdInsuff: t("Possibly not enough (12–19 ng/mL, 30–49 nmol/L).", "সম্ভবত যথেষ্ট নয় (১২–১৯ ng/mL, ৩০–৪৯ nmol/L)।"),
  vdOk: t("Enough for most people (20 ng/mL, 50 nmol/L or more).", "বেশির ভাগ মানুষের জন্য যথেষ্ট (২০ ng/mL, ৫০ nmol/L বা বেশি)।"),
  vdHigh: t("Higher than needed (above 50 ng/mL, 125 nmol/L); ask a doctor about your supplement dose.", "দরকারের চেয়ে বেশি (৫০ ng/mL বা ১২৫ nmol/L-এর বেশি); সাপ্লিমেন্টের ডোজ নিয়ে ডাক্তারকে জিজ্ঞেস করুন।"),
  vdVeryHigh: t("Very high (100 ng/mL, 250 nmol/L or more). Stop high-dose vitamin D until you have spoken to a doctor; calcium may need checking.", "অনেক বেশি (১০০ ng/mL বা ২৫০ nmol/L বা তার বেশি)। ডাক্তারের সঙ্গে কথা না বলা পর্যন্ত বেশি ডোজের ভিটামিন ডি বন্ধ রাখুন; ক্যালসিয়াম পরীক্ষা লাগতে পারে।"),
};

// citations shown on every test page; url = where to read it
export const SOURCES = {
  WHO_HB: { text: "WHO (2024). Guideline on haemoglobin cutoffs to define anaemia in individuals and populations.", url: "https://www.who.int/publications/i/item/9789240088542" },
  WHO_DM: { text: "WHO/IDF (2006). Definition and diagnosis of diabetes mellitus and intermediate hyperglycaemia; WHO (2011). Use of glycated haemoglobin (HbA1c) in the diagnosis of diabetes mellitus (https://www.who.int/publications/i/item/use-of-glycated-haemoglobin-(-hba1c)-in-diagnosis-of-diabetes-mellitus).", url: "https://www.who.int/publications/i/item/definition-and-diagnosis-of-diabetes-mellitus-and-intermediate-hyperglycaemia" },
  ADA: { text: "American Diabetes Association. Standards of Care in Diabetes—2025, sections 2 (diagnosis) and 6 (glycaemic goals, hypoglycaemia). Diabetes Care 48(Suppl 1).", url: "https://diabetesjournals.org/care/issue/48/Supplement_1" },
  WHO_GDM: { text: "WHO (2013). Diagnostic criteria and classification of hyperglycaemia first detected in pregnancy.", url: "https://www.who.int/publications/i/item/WHO-NMH-MND-13.2" },
  KDIGO: { text: "KDIGO 2024 Clinical Practice Guideline for the Evaluation and Management of Chronic Kidney Disease. Kidney Int 2024;105(4S):S117-S314.", url: "https://doi.org/10.1016/j.kint.2023.10.018" },
  CKDEPI: { text: "Inker LA et al. New creatinine- and cystatin C-based equations to estimate GFR without race (CKD-EPI 2021). N Engl J Med 2021;385:1737-49.", url: "https://doi.org/10.1056/NEJMoa2102953" },
  NCEP: { text: "NCEP Adult Treatment Panel III final report (2002): LDL, HDL, total cholesterol and triglyceride categories. Circulation 2002;106(25):3143-421.", url: "https://doi.org/10.1161/circ.106.25.3143" },
  ESC_LIPID: { text: "Mach F et al. 2019 ESC/EAS Guidelines for the management of dyslipidaemias. Eur Heart J 2020;41:111-88.", url: "https://doi.org/10.1093/eurheartj/ehz455" },
  ACG_LFT: { text: "Kwo PY et al. ACG Clinical Guideline: Evaluation of Abnormal Liver Chemistries. Am J Gastroenterol 2017;112:18-35.", url: "https://doi.org/10.1038/ajg.2016.517" },
  NICE_THY: { text: "NICE guideline NG145 (2019, last updated 2023). Thyroid disease: assessment and management.", url: "https://www.nice.org.uk/guidance/ng145" },
  ATA_PREG: { text: "Alexander EK et al. 2017 ATA Guidelines for the diagnosis and management of thyroid disease during pregnancy and the postpartum. Thyroid 2017;27:315-89.", url: "https://doi.org/10.1089/thy.2016.0457" },
  UKKA_K: { text: "UK Kidney Association. Clinical Practice Guidelines: Treatment of Acute Hyperkalaemia in Adults (October 2023, updated July 2026).", url: "https://www.ukkidney.org/wp-content/uploads/drupal-archive/documents/FINAL%20VERSION%20-%20UKKA%20CLINICAL%20PRACTICE%20GUIDELINE%20-%20MANAGEMENT%20OF%20HYPERKALAEMIA%20IN%20ADULTS%20-%20UPDATED%20JULY%202026_0.pdf" },
  HYPONA: { text: "Spasovski G et al. Clinical practice guideline on diagnosis and treatment of hyponatraemia. Eur J Endocrinol 2014;170:G1-47.", url: "https://doi.org/10.1530/EJE-13-1020" },
  ACR_GOUT: { text: "FitzGerald JD et al. 2020 American College of Rheumatology Guideline for the Management of Gout. Arthritis Care Res 2020;72:744-60.", url: "https://doi.org/10.1002/acr.24180" },
  WHO_FERRITIN: { text: "WHO (2020). Guideline on use of ferritin concentrations to assess iron status in individuals and populations.", url: "https://www.who.int/publications/i/item/9789240000124" },
  IOM_VITD: { text: "Institute of Medicine (2011). Dietary Reference Intakes for Calcium and Vitamin D.", url: "https://doi.org/10.17226/13050" },
  ENDO_VITD: { text: "Demay MB et al. Vitamin D for the Prevention of Disease: An Endocrine Society Clinical Practice Guideline. J Clin Endocrinol Metab 2024;109:1907-47.", url: "https://doi.org/10.1210/clinem/dgae290" },
  ESR_AGE: { text: "Miller A, Green M, Robinson D. Simple rule for calculating normal erythrocyte sedimentation rate. Br Med J (Clin Res Ed) 1983;286:266.", url: "https://doi.org/10.1136/bmj.286.6361.266" },
  URINE: { text: "European Confederation of Laboratory Medicine. European Urinalysis Guidelines. Scand J Clin Lab Invest 2000;60 Suppl 231:1-86.", url: "https://pubmed.ncbi.nlm.nih.gov/12647764/" },
  WHO_DENGUE: { text: "WHO (2009). Dengue: guidelines for diagnosis, treatment, prevention and control; WHO (2012). Handbook for clinical management of dengue (https://www.who.int/publications/i/item/9789241504713); WHO (2025). Guidelines for clinical management of arboviral diseases (https://www.who.int/publications/i/item/9789240111110).", url: "https://www.who.int/publications/i/item/9789241547871" },
  BD_DENGUE: { text: "DGHS Bangladesh, Communicable Disease Control (CDC). National Guideline for Clinical Management of Dengue, 5th edition, 2025.", url: "https://dghs.gov.bd/pages/static-pages/6922e05c933eb65569e26afe" },
  CDC_DENGUE: { text: "CDC. Dengue: Testing guidance for clinicians (NS1, IgM, PCR).", url: "https://www.cdc.gov/dengue/hcp/diagnosis-testing/index.html" },
  LAB: { text: "Typical adult reference intervals as printed by common laboratories (e.g. American Board of Internal Medicine, Laboratory Test Reference Ranges, January 2026). Ranges vary by lab and method: always prefer the range printed on your own report.", url: "https://www.abim.org/media/e2wdwdqu/laboratory-reference-ranges.pdf" },
};

// ---------------------------------------------------------------- Dengue section
// NS1 / IgM / IgG: each "pos" | "neg" | "eqv" | "" (not done) → which pattern.
export function denguePattern({ ns1 = "", igm = "", igg = "" } = {}) {
  if (ns1 === "pos") return igg === "pos" ? "ns1PosIggPos" : "ns1Pos";
  if (igm === "pos") return igg === "pos" ? "igmIggPos" : "igmPos";
  if (ns1 === "eqv" || igm === "eqv" || (igg === "eqv" && ns1 !== "neg" && igm !== "neg")) return "equivocal";
  if (igg === "pos") return "iggOnly";
  if (ns1 === "neg" || igm === "neg") return "allNeg";
  return null;
}
export const DENGUE = {
  ns1Pos: { lvl: "high", text: t("NS1 positive: a dengue infection now, usually picked up in the first 5 days of fever.", "NS1 পজিটিভ: এখন ডেঙ্গু সংক্রমণ চলছে, সাধারণত জ্বরের প্রথম ৫ দিনে ধরা পড়ে।") },
  ns1PosIggPos: { lvl: "high", text: t("NS1 and IgG positive: dengue now, and the IgG suggests you have probably had dengue before. A second dengue infection carries a higher risk of severe dengue: watch closely for the warning signs.", "NS1 ও IgG পজিটিভ: এখন ডেঙ্গু চলছে, আর IgG বলছে সম্ভবত আগেও ডেঙ্গু হয়েছিল। দ্বিতীয়বার ডেঙ্গুতে মারাত্মক হওয়ার ঝুঁকি বেশি: বিপদচিহ্ন খুব খেয়াল রাখুন।") },
  igmPos: { lvl: "high", text: t("IgM positive: a recent dengue infection is likely (IgM usually appears from about day 5 of illness).", "IgM পজিটিভ: সম্ভবত সাম্প্রতিক ডেঙ্গু সংক্রমণ (IgM সাধারণত অসুখের প্রায় ৫ম দিন থেকে দেখা দেয়)।") },
  igmIggPos: { lvl: "high", text: t("IgM and IgG positive: a recent dengue infection, possibly a second one. Watch closely for the warning signs.", "IgM ও IgG পজিটিভ: সাম্প্রতিক ডেঙ্গু সংক্রমণ, হয়তো দ্বিতীয়বার। বিপদচিহ্ন খুব খেয়াল রাখুন।") },
  equivocal: { lvl: "border", text: t("Equivocal (borderline) result: the test could not decide. A doctor may repeat it or test again a few days later.", "অস্পষ্ট (বর্ডারলাইন) ফল: টেস্টে নিশ্চিত হওয়া যায়নি। ডাক্তার আবার বা কয়েক দিন পরে পরীক্ষা করাতে পারেন।") },
  iggOnly: { lvl: "border", text: t("Only IgG positive: usually this shows dengue (or a related virus) in the past. On its own it cannot show whether today's fever is dengue, and it does not rule it out: in a second infection IgG can rise early while IgM stays low. If you have a fever, see a doctor and watch for the warning signs.", "শুধু IgG পজিটিভ: সাধারণত আগে ডেঙ্গু (বা কাছাকাছি কোনো ভাইরাস) হয়েছিল বোঝায়। শুধু এটি দেখে বলা যায় না এখনকার জ্বর ডেঙ্গু কি না, আবার বাদও দেওয়া যায় না: দ্বিতীয়বার ডেঙ্গুতে IgG শুরুতেই বাড়তে পারে অথচ IgM কম থাকে। জ্বর থাকলে ডাক্তার দেখান আর বিপদচিহ্ন খেয়াল রাখুন।") },
  allNeg: { lvl: "normal", text: t("Negative: dengue is less likely, but a test done too early or too late can miss it. If the fever goes on, see a doctor and keep watching for the warning signs.", "নেগেটিভ: ডেঙ্গুর সম্ভাবনা কম, তবে খুব আগে বা পরে টেস্ট করলে ধরা না-ও পড়তে পারে। জ্বর চলতে থাকলে ডাক্তার দেখান আর বিপদচিহ্ন খেয়াল রাখুন।") },
};
export const DENGUE_INFO = {
  title: t("Dengue: what the tests mean and what to watch", "ডেঙ্গু: টেস্টের মানে আর কী খেয়াল রাখবেন"),
  timing: t("Which test when: NS1 is best in the first 5 days of fever; IgM from about day 5; IgG shows past or second infection. A CBC is repeated (often daily) to follow platelets and PCV.",
    "কোন টেস্ট কখন: জ্বরের প্রথম ৫ দিনে NS1 সবচেয়ে ভালো; প্রায় ৫ম দিন থেকে IgM; IgG দেখায় আগের বা দ্বিতীয়বারের সংক্রমণ। প্লাটিলেট আর পিসিভি দেখতে সিবিসি বারবার (প্রায়ই প্রতিদিন) করা হয়।"),
  critical: t("The risky time is usually when the fever comes down, around days 3–7. Feeling better as the fever drops does not mean the danger is over: keep watching for 48 hours.",
    "ঝুঁকির সময় সাধারণত জ্বর কমার সময়, প্রায় ৩–৭ দিনে। জ্বর কমে ভালো লাগলেই বিপদ কেটে গেছে ভাববেন না: আরও ৪৮ ঘণ্টা খেয়াল রাখুন।"),
  warnTitle: t("Warning signs: go to hospital at once", "বিপদচিহ্ন: সঙ্গে সঙ্গে হাসপাতালে যান"),
  warn: [
    t("Belly pain or tenderness", "পেটে ব্যথা বা চাপ দিলে ব্যথা"),
    t("Vomiting again and again (3 or more times a day), or cannot drink", "বারবার বমি (দিনে ৩ বা বেশি বার), বা কিছু খেতে-পান করতে না পারা"),
    t("Bleeding from gums or nose, blood in vomit or stool, black stool, heavy periods", "মাড়ি বা নাক দিয়ে রক্ত, বমি বা পায়খানায় রক্ত, কালো পায়খানা, মাসিকে অতিরিক্ত রক্ত"),
    t("Very tired, restless, drowsy or confused", "খুব দুর্বল, অস্থির, ঘুমঘুম বা এলোমেলো লাগা"),
    t("Cold, clammy hands and feet, or passing little or no urine (none for 4–6 hours)", "হাত-পা ঠান্ডা ও ভেজা, বা প্রস্রাব খুব কম বা নেই (৪–৬ ঘণ্টা প্রস্রাব হয়নি)"),
    t("Fast or difficult breathing, or swelling of the belly", "দ্রুত বা কষ্ট করে শ্বাস, বা পেট ফুলে যাওয়া"),
    t("On the CBC: PCV rising while platelets fall fast", "সিবিসিতে: প্লাটিলেট দ্রুত কমার সঙ্গে পিসিভি বাড়তে থাকা"),
  ],
  childTitle: t("In children, also watch for", "শিশুর ক্ষেত্রে আরও খেয়াল রাখুন"),
  child: [
    t("Not drinking or breastfeeding, or vomiting everything", "পান না করা বা বুকের দুধ না খাওয়া, বা যা খায় সব বমি করা"),
    t("No urine for 4–6 hours (dry nappy)", "৪–৬ ঘণ্টা প্রস্রাব নেই (ডায়াপার শুকনো)"),
    t("Unusually sleepy, floppy or irritable", "অস্বাভাবিক ঘুমঘুম, নেতিয়ে পড়া বা খিটখিটে"),
    t("Cold hands and feet, mottled skin", "হাত-পা ঠান্ডা, ত্বকে ছোপ ছোপ দাগ"),
  ],
  care: t("At home: rest and drink plenty, about 2.5 litres a day for an adult, mostly fluids with salts (ORS, coconut water, soup, rice water, fruit juice) rather than plain water alone. For fever and pain use only paracetamol: adults no more than 3 g in 24 hours (6 tablets of 500 mg); children by weight as the doctor advises. Do not take ibuprofen, aspirin, diclofenac or other painkillers like them, or steroids, and avoid injections into muscle. If you take aspirin, clopidogrel or warfarin every day, ask your doctor today what to do; do not decide on your own. Check platelets and PCV as your doctor advises.",
    "বাড়িতে: বিশ্রাম নিন আর প্রচুর তরল পান করুন — প্রাপ্তবয়স্কের দিনে প্রায় আড়াই লিটার, শুধু পানি নয়, বেশির ভাগটা লবণযুক্ত তরল (ওরস্যালাইন, ডাবের পানি, স্যুপ, ভাতের মাড়, ফলের রস)। জ্বর ও ব্যথায় শুধু প্যারাসিটামল খান: প্রাপ্তবয়স্ক ২৪ ঘণ্টায় ৩ গ্রামের বেশি নয় (৫০০ মি.গ্রা.-র ৬টি ট্যাবলেট); শিশুকে ওজন অনুযায়ী, ডাক্তারের পরামর্শমতো। আইবুপ্রোফেন, অ্যাসপিরিন, ডাইক্লোফেনাক বা এ ধরনের ব্যথার ওষুধ কিংবা স্টেরয়েড খাবেন না, মাংসপেশিতে ইনজেকশন নেবেন না। প্রতিদিন অ্যাসপিরিন, ক্লোপিডোগ্রেল বা ওয়ারফারিন খেলে কী করবেন তা আজই ডাক্তারকে জিজ্ঞেস করুন; নিজে সিদ্ধান্ত নেবেন না। ডাক্তারের পরামর্শমতো প্লাটিলেট আর পিসিভি পরীক্ষা করান।"),
  highRisk: t("See a doctor early (even without warning signs) if you are pregnant, the patient is a baby under 1 year or aged over 65, you have diabetes, high blood pressure, kidney, heart or liver disease, thalassaemia or another blood disorder, take blood thinners or steroids, are very overweight, or live alone or far from a hospital.",
    "গর্ভবতী হলে, রোগী ১ বছরের কম বয়সী শিশু বা ৬৫ বছরের বেশি বয়সী হলে, ডায়াবেটিস, উচ্চ রক্তচাপ, কিডনি, হার্ট বা লিভারের রোগ, থ্যালাসেমিয়া বা রক্তের অন্য রোগ থাকলে, রক্ত পাতলা করার ওষুধ বা স্টেরয়েড খেলে, অনেক মোটা হলে, কিংবা একা বা হাসপাতাল থেকে দূরে থাকলে বিপদচিহ্ন না থাকলেও আগেভাগে ডাক্তার দেখান।"),
  season: t("Dengue season in Bangladesh: cases rise with the monsoon from about June or July, are usually highest from August to October, and can continue into November or December.",
    "বাংলাদেশে ডেঙ্গুর মৌসুম: বর্ষার সঙ্গে প্রায় জুন-জুলাই থেকে রোগী বাড়ে, সাধারণত আগস্ট থেকে অক্টোবরে সবচেয়ে বেশি থাকে, আর নভেম্বর-ডিসেম্বর পর্যন্ত চলতে পারে।"),
};
export const isDengueSeason = (month /* 1-12 */) => month >= 6 && month <= 11;
