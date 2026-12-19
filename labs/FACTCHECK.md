# Fact-check: labs/src/tests.js

- **Date:** 2026-12-19
- **Reviewer:** Fable (independent reviewer model; not a clinician — a doctor should still sign off before release)
- **File reviewed:** `labs/src/tests.js` (all 52 tests, `BAND`, `SOURCES`, `denguePattern`, `DENGUE`, `DENGUE_INFO`), read together with `labs/src/engine.js` to see how ranges, bands and flags are actually applied.
- **What was checked:** every fallback range and its sex/age/pregnancy variants, every band cut-off, every red-flag threshold and level, every unit-conversion factor, every English and Bangla statement (meaning, natural wording, Bangla digits), every citation and URL, the dengue pattern logic, and missing or harmful safety advice.
- **How sources were checked:**
  - *Opened and read on 2026-12-19:* Bangladesh DGHS National Guideline for Clinical Management of Dengue, 5th edition 2025 (full PDF); UK Kidney Association hyperkalaemia guideline (July 2026 update, full PDF); ABIM Laboratory Test Reference Ranges, January 2026 (full PDF); CDC dengue testing page; WHO haemoglobin 2024 landing page plus a search summary of its cut-off table; PubMed records for Miller 1983 and the European Urinalysis Guidelines.
  - *URL resolution only (HTTP status):* all other `SOURCES` URLs. Publisher sites that answered 403 to an automated client (NEJM, AHA, OUP, Wiley, SAGE, BMJ, National Academies, diabetesjournals.org, cdc.gov) redirected to the correct article and are treated as working.
  - *From the reviewer's own knowledge, not re-read today:* ADA 2025, WHO 2006/2011 diabetes, WHO 2013 hyperglycaemia in pregnancy, WHO 2020 ferritin thresholds, KDIGO 2024, CKD-EPI 2021, NCEP ATP III, ESC/EAS 2019, ACG 2017, NICE NG145, ATA 2017, European hyponatraemia 2014, ACR 2020, IOM 2011, Endocrine Society 2024, WHO 2009/2012 dengue. Findings that rest only on these are marked **(not re-read)**.

**Totals: 31 findings — 3 error, 13 should-fix, 15 minor.**

Nothing in the file tells a patient to do something dangerous. The errors are one boundary bug that misclassifies the commonest diabetes cut-off when typed in mg/dL, one Bangla sentence that says the wrong thing, and missing pregnancy cut-offs for sugar.

---

## Findings

### Errors

#### E1. `fbs`, `ppbs`, `rbs` — mg/dL values on a cut-off are misclassified (conversion factor + exact comparison)
- **What is wrong:** `U_GLU` converts mg/dL with `f: 1/18.016`, and `engine.js` compares the unrounded result with the mmol/L cut-offs (`v >= b.min`, `v < 3.9`). The guideline cut-offs are published as rounded pairs (126 mg/dL = 7.0 mmol/L), so values typed in mg/dL land just under the mmol/L number:

  | Typed (mg/dL) | Base (mmol/L) | App shows now | Should show |
  |---|---|---|---|
  | FBS 126 | 6.9938 | `ifg` (prediabetes) | `diabetes` |
  | 2-h 140 | 7.7709 | no band, "normal" | `igt` |
  | FBS/RBS 70 | 3.8854 | "soon" low-sugar flag | normal (ADA level 1 is **below** 70) |
  | FBS/RBS 300 | 16.6519 | no flag | "urgent" (≥ 16.7) |
  | FBS 109 | 6.0502 | status "high" (above 6.0) but no band | normal |
  | 2-h 139 | 7.7154 | status "high" (above 7.7) but no band | normal |

  The repo's own unit test (`assert.equal(toBase("fbs", 126, 1), 7)`) cannot pass with this factor.
- **Fix (mechanical):** for the three glucose tests, compare a value rounded to 1 decimal in mmol/L. In `evaluate()`, after `const base = toBase(test, x, u);` add `const cmp = test.snap != null ? Math.round(base * 10 ** test.snap) / 10 ** test.snap : base;` and use `cmp` for the range test, `pickBand` and `test.flags`. Add `snap: 1` to `fbs`, `ppbs`, `rbs`. Checked results: 54→3.0 (no urgent flag, correct: level 2 is below 54), 70→3.9, 100→5.6, 110→6.1, 125→6.9, 126→7.0, 139→7.7, 140→7.8, 199→11.0, 200→11.1, 300→16.7. The one remaining edge is 109 mg/dL → 6.1 (`ifg`), which is inside the rounding of the WHO pair 6.1 mmol/L = 110 mg/dL and is prediabetes under ADA anyway.
  Do **not** apply `snap` to HbA1c (47 mmol/mol = 6.45 % would round up into the diabetes band; see M1).
- **Source:** ADA Standards of Care 2025, section 2, Table 2.1/2.2 (FPG ≥ 126 mg/dL = 7.0 mmol/L; 2-h PG ≥ 200 = 11.1; IGT 140–199 = 7.8–11.0) and section 6 (level 1 < 70 mg/dL = 3.9 mmol/L; level 2 < 54 = 3.0) **(not re-read)** — https://doi.org/10.2337/dc25-S002 , https://doi.org/10.2337/dc25-S006

#### E2. `tsh.high` (Bangla) — says the opposite test is raised
- **What is wrong:** English: "Slightly high values (up to 10) with a normal FT4 are often just rechecked". Bangla: "FT4 স্বাভাবিক থেকে সামান্য বেশি (১০ পর্যন্ত) হলে…" reads as "if **FT4** is slightly above normal (up to 10)". The number 10 belongs to TSH.
- **Corrected Bangla (second sentence only):**
  `FT4 স্বাভাবিক থাকলে আর TSH সামান্য বেশি (১০ পর্যন্ত) হলে প্রায়ই কয়েক মাস পরে শুধু আবার পরীক্ষা করা হয়।`
- **English:** unchanged.
- **Source:** NICE NG145, recommendations 1.5.2–1.5.5 (subclinical hypothyroidism; TSH 10 mIU/L threshold) **(not re-read)** — https://www.nice.org.uk/guidance/ng145

#### E3. `fbs`, `ppbs`, `hba1c` — pregnancy is ignored; a pregnant woman with gestational diabetes is shown "normal"
- **What is wrong:** `ref` and `bands` do not use `p.preg`. With "pregnant" ticked, a fasting 5.1–6.0 mmol/L (92–108 mg/dL) and a 2-h OGTT 8.5–11.0 show as normal or only "prediabetes". Under the WHO criteria these mean gestational diabetes, which is common in Bangladesh and needs treatment.
- **Fix:**
  - `fbs.ref`: `(p) => (p.preg ? [null, 5.0] : [3.9, 6.0])`
  - `ppbs.ref`: `(p) => [null, p.preg ? 8.4 : 7.7]`
  - Add pregnancy bands, used instead of the normal ones when `p.preg` (e.g. `bandsPreg`): `fbs`: `[{ min: 7.0, key: "dmPreg", lvl: "high" }, { min: 5.1, key: "gdm", lvl: "high" }]`; `ppbs`: `[{ min: 11.1, key: "dmPreg", lvl: "high" }, { min: 8.5, key: "gdm", lvl: "high" }]`.
  - New `BAND` texts:
    - `gdm` EN: `In pregnancy this is in the gestational diabetes range (fasting 5.1 mmol/L / 92 mg/dL or more, or 8.5 mmol/L / 153 mg/dL or more 2 hours after 75 g glucose). Please show this to your doctor or antenatal clinic within a few days.`
    - `gdm` BN: `গর্ভাবস্থায় এটি গর্ভকালীন ডায়াবেটিসের সীমায় পড়ে (খালি পেটে ৫.১ mmol/L / ৯২ mg/dL বা বেশি, অথবা ৭৫ গ্রাম গ্লুকোজের ২ ঘণ্টা পরে ৮.৫ mmol/L / ১৫৩ mg/dL বা বেশি)। কয়েক দিনের মধ্যে ডাক্তার বা গর্ভকালীন সেবাকেন্দ্রে এই রিপোর্ট দেখান।`
    - `dmPreg` EN: `In pregnancy this is in the diabetes range. Please see your doctor or antenatal clinic in the next day or two.`
    - `dmPreg` BN: `গর্ভাবস্থায় এটি ডায়াবেটিসের সীমায় পড়ে। এক-দুই দিনের মধ্যে ডাক্তার বা গর্ভকালীন সেবাকেন্দ্রে দেখান।`
  - `hba1c.note` (new) EN: `In pregnancy HbA1c is not used to diagnose gestational diabetes; a 75 g glucose test (OGTT) is used.` BN: `গর্ভাবস্থায় গর্ভকালীন ডায়াবেটিস নির্ণয়ে HbA1c ব্যবহার করা হয় না; ৭৫ গ্রাম গ্লুকোজের টেস্ট (OGTT) করা হয়।`
  - New `SOURCES` entry `WHO_GDM`: `WHO (2013). Diagnostic criteria and classification of hyperglycaemia first detected in pregnancy.` — https://www.who.int/publications/i/item/WHO-NMH-MND-13.2 (URL resolves, 200). Add it to `src` of `fbs` and `ppbs`.
- **Source:** WHO 2013 (fasting 5.1–6.9 mmol/L, 1-h ≥ 10.0, 2-h 8.5–11.0 = gestational diabetes; fasting ≥ 7.0 or 2-h ≥ 11.1 = diabetes in pregnancy) **(not re-read)**; ADA 2025 section 2 uses the same one-step numbers.

### Should-fix

#### S1. `SOURCES.BD_DENGUE` — placeholder URL; a newer edition exists
- **What is wrong:** URL is the DGHS home page; text says "latest edition" and the title has changed (no longer "Dengue Syndrome").
- **Corrected text:** `DGHS Bangladesh, Communicable Disease Control (CDC). National Guideline for Clinical Management of Dengue, 5th edition, 2025.`
- **Corrected URL (DGHS "ডেঙ্গু গাইডলাইন/ম্যানুয়াল" page, lists the PDF; 200):** https://dghs.gov.bd/pages/static-pages/6922e05c933eb65569e26afe
- **Direct PDF (200, 6.6 MB, read in full for this review):** https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-dghs/2024/12/ced4790ce65d4052bbab9d804ad6e1fd.pdf
- Note: the PDF's imprint page says "5th Edition, 2025" and also carries a leftover "Printed in May 2020" line; the file was created 2025-06-16. Prefer the DGHS page URL because the storage link may move. The same page also links the Bangla "পকেট গাইডলাইন ফর ডেঙ্গু কেস ম্যানেজমেন্ট ২০২৩".

#### S2. `SOURCES.UKKA_K` — URL returns 404; guideline was updated in July 2026
- **Corrected text:** `UK Kidney Association. Clinical Practice Guidelines: Treatment of Acute Hyperkalaemia in Adults (October 2023, updated July 2026).`
- **Corrected URL (200):** https://www.ukkidney.org/wp-content/uploads/drupal-archive/documents/FINAL%20VERSION%20-%20UKKA%20CLINICAL%20PRACTICE%20GUIDELINE%20-%20MANAGEMENT%20OF%20HYPERKALAEMIA%20IN%20ADULTS%20-%20UPDATED%20JULY%202026_0.pdf
- The severity bands the app uses are unchanged in the update (mild 5.5–5.9, moderate 6.0–6.4, severe ≥ 6.5).

#### S3. `SOURCES.LAB` — URL returns 404; the Merck page no longer lists values
- **What is wrong:** the old "blood-tests-normal-values" page is gone. Its replacement ("Laboratory Reference Ranges") lists only panels and drug levels and points to the ABIM table.
- **Corrected text:** `Typical adult reference intervals as printed by common laboratories (e.g. American Board of Internal Medicine, Laboratory Test Reference Ranges, January 2026). Ranges vary by lab and method: always prefer the range printed on your own report.`
- **Corrected URL (200):** https://www.abim.org/media/e2wdwdqu/laboratory-reference-ranges.pdf — or, if a stable landing page is preferred, https://www.merckmanuals.com/professional/resources/normal-laboratory-values/laboratory-reference-ranges (200; links to the ABIM PDF).

#### S4. `k.flags` — severe hyperkalaemia (≥ 6.5) gets the same message as 6.0
- **What is wrong:** at ≥ 6.5 mmol/L the guideline recommends admission for immediate assessment whatever the symptoms; the app says "contact a doctor today, or go to an emergency department now if you feel weak…".
- **Fix:** add a first tier `v >= 6.5`:
  - EN: `Very high potassium can disturb the heartbeat even if you feel well. Go to a hospital emergency department now. (If the lab says the sample was haemolysed, still have it repeated today.)`
  - BN: `পটাশিয়াম অনেক বেশি; ভালো লাগলেও হৃৎস্পন্দনে সমস্যা হতে পারে। এখনই হাসপাতালের জরুরি বিভাগে যান। (ল্যাব নমুনা হিমোলাইজড বললেও আজই আবার পরীক্ষা করান।)`
  - Keep the existing text for 6.0–6.4.
- **Source:** UKKA guideline 1.2.3 and 4.1 ("severe hyperkalaemia (K+ ≥ 6.5 mmol/l) detected in the community are admitted for immediate assessment"); 1.2.2 (6.0–6.4: repeat within 1 day); 1.2.1 (5.5–5.9: repeat within 3 days) — URL in S2. The existing ≥ 6.0 "urgent" and 5.5–5.9 "soon (within a day or two)" tiers match these.

#### S5. `na.flags` — no flag for moderate hyponatraemia (125–129) or sodium 150–155
- **What is wrong:** 126 mmol/L shows only as "low" with no advice on timing.
- **Fix:** after the urgent tier add `v < 130 || v > 150` → "soon":
  - EN: `Sodium is clearly outside the usual range. See a doctor within a day or two; the same day if you have vomiting, headache, confusion or drowsiness.`
  - BN: `সোডিয়াম স্বাভাবিক সীমার বেশ বাইরে। এক-দুই দিনের মধ্যে ডাক্তার দেখান; বমি, মাথাব্যথা, বিভ্রান্তি বা ঘুমঘুম ভাব থাকলে সেদিনই।`
- **Source:** Spasovski 2014: mild 130–135, moderate 125–129, profound < 125 mmol/L **(not re-read)** — https://doi.org/10.1530/EJE-13-1020

#### S6. `ppbs` — the `diabetes` band is shown for a post-breakfast value
- **What is wrong:** the test covers both OGTT and "2hABF". `igt` is correctly conditional ("if this was the 75 g glucose test"), but ≥ 11.1 uses the generic `diabetes` text. A 2-hour post-meal value is not a diagnostic test.
- **Fix:** change the band key to `dm2h` and add:
  - EN: `In the diabetes range if this was the 75 g glucose test (OGTT). After an ordinary meal, 11.1 mmol/L (200 mg/dL) or more also points to diabetes, but a doctor confirms it with a fasting test, an OGTT or HbA1c.`
  - BN: `৭৫ গ্রাম গ্লুকোজের টেস্ট (OGTT) হলে এটি ডায়াবেটিসের সীমায়। সাধারণ খাবারের পরে ১১.১ mmol/L (২০০ mg/dL) বা বেশি হলেও ডায়াবেটিসের ইঙ্গিত দেয়, তবে ডাক্তার খালি পেটের টেস্ট, OGTT বা HbA1c দিয়ে নিশ্চিত করবেন।`
- **Source:** ADA 2025 section 2; WHO 2006 **(not re-read)**.

#### S7. `egfr.what` — "Labs here use the CKD-EPI 2021 equation" is unsupported, and the Bangla says something different
- **What is wrong:** English reads as "laboratories in Bangladesh use CKD-EPI 2021" (many print MDRD or CKD-EPI 2009). Bangla says "here … is used", i.e. this app. `engine.js` does use CKD-EPI 2021, for adults only.
- **Corrected last sentence:**
  - EN: `This app works it out with the CKD-EPI 2021 equation (adults only); your lab may use another equation, so its number can differ a little. It is not reliable in pregnancy or when kidney function is changing quickly.`
  - BN: `এই অ্যাপ CKD-EPI ২০২১ সূত্রে হিসাব করে (শুধু প্রাপ্তবয়স্কদের জন্য); আপনার ল্যাব অন্য সূত্র ব্যবহার করলে সংখ্যা একটু আলাদা হতে পারে। গর্ভাবস্থায় বা কিডনির অবস্থা দ্রুত বদলাতে থাকলে এটি নির্ভরযোগ্য নয়।`
- Also in `engine.js derived()`: skip the calculated eGFR when `p.preg`.
- **Source:** Inker 2021 (equation developed in non-pregnant adults); KDIGO 2024 section 1.2 **(not re-read)**. Equation constants in `engine.js` (142, κ 0.7/0.9, α −0.241/−0.302, −1.200, 0.9938^age, ×1.012 female) are correct.

#### S8. `DENGUE.iggOnly` — "not the cause of a fever now" is too reassuring
- **What is wrong:** in a second dengue infection IgG rises early and high while IgM can be low or absent, and NS1 is less sensitive. IgG alone, with NS1/IgM negative or not done, does not exclude current dengue. The card is also coloured "normal".
- **Corrected text:**
  - EN: `Only IgG positive: usually this shows dengue (or a related virus) in the past. On its own it cannot show whether today's fever is dengue, and it does not rule it out: in a second infection IgG can rise early while IgM stays low. If you have a fever, see a doctor and watch for the warning signs.`
  - BN: `শুধু IgG পজিটিভ: সাধারণত আগে ডেঙ্গু (বা কাছাকাছি কোনো ভাইরাস) হয়েছিল বোঝায়। শুধু এটি দেখে বলা যায় না এখনকার জ্বর ডেঙ্গু কি না, আবার বাদও দেওয়া যায় না: দ্বিতীয়বার ডেঙ্গুতে IgG শুরুতেই বাড়তে পারে অথচ IgM কম থাকে। জ্বর থাকলে ডাক্তার দেখান আর বিপদচিহ্ন খেয়াল রাখুন।`
  - Change `lvl` from `"normal"` to `"border"`.
- **Source:** BD guideline 2025 §4.1.1.2 ("In secondary dengue infection higher levels of anti-dengue IgG and lower levels of anti-dengue IgM are detected"); CDC ("may detect antibodies from dengue infections or other flavivirus infections that occurred in the past") — https://www.cdc.gov/dengue/hcp/diagnosis-testing/index.html

#### S9. `DENGUE_INFO.care` — no paracetamol limit; blood-thinner users not covered
- **What is wrong:** "use only paracetamol" without a ceiling. The national guideline sets a lower maximum than the pack (the liver is often affected in dengue). It also says to prefer fluids with electrolytes over plain water alone. The "do not take aspirin" line could lead someone on daily aspirin, clopidogrel or warfarin to stop it, or keep it, without asking.
- **Corrected text:**
  - EN: `At home: rest and drink plenty, about 2.5 litres a day for an adult, mostly fluids with salts (ORS, coconut water, soup, rice water, fruit juice) rather than plain water alone. For fever and pain use only paracetamol: adults no more than 3 g in 24 hours (6 tablets of 500 mg); children by weight as the doctor advises. Do not take ibuprofen, aspirin, diclofenac or other painkillers like them, or steroids, and avoid injections into muscle. If you take aspirin, clopidogrel or warfarin every day, ask your doctor today what to do; do not decide on your own. Check platelets and PCV as your doctor advises.`
  - BN: `বাড়িতে: বিশ্রাম নিন আর প্রচুর তরল পান করুন — প্রাপ্তবয়স্কের দিনে প্রায় আড়াই লিটার, শুধু পানি নয়, বেশির ভাগটা লবণযুক্ত তরল (ওরস্যালাইন, ডাবের পানি, স্যুপ, ভাতের মাড়, ফলের রস)। জ্বর ও ব্যথায় শুধু প্যারাসিটামল খান: প্রাপ্তবয়স্ক ২৪ ঘণ্টায় ৩ গ্রামের বেশি নয় (৫০০ মি.গ্রা.-র ৬টি ট্যাবলেট); শিশুকে ওজন অনুযায়ী, ডাক্তারের পরামর্শমতো। আইবুপ্রোফেন, অ্যাসপিরিন, ডাইক্লোফেনাক বা এ ধরনের ব্যথার ওষুধ কিংবা স্টেরয়েড খাবেন না, মাংসপেশিতে ইনজেকশন নেবেন না। প্রতিদিন অ্যাসপিরিন, ক্লোপিডোগ্রেল বা ওয়ারফারিন খেলে কী করবেন তা আজই ডাক্তারকে জিজ্ঞেস করুন; নিজে সিদ্ধান্ত নেবেন না। ডাক্তারের পরামর্শমতো প্লাটিলেট আর পিসিভি পরীক্ষা করান।`
- **Source:** BD guideline 2025, "Home management of patients": "Do not exceed 3 gm/day of paracetamol. (60mg/kg/24hrs in child)"; oral fluid "around 2400 ml for 24 hours … ORS, green coconut water, other fruit juices or soup which has electrolytes rather than plain water"; "Avoid all NSAIDS (including COX-2 inhibitors) and steroids"; "Temporally withhold warfarin, aspirin, clopidogrel … Take expert opinion". URL in S1.

#### S10. `vitd` — values 50–99 ng/mL show status "high" next to the band text "Enough for most people"
- **What is wrong:** `ref` upper limit is 50 but the `vdOk` band runs up to 100, so the card contradicts itself.
- **Fix:** bands → `[{ min: 100, key: "vdVeryHigh", lvl: "high" }, { min: 50, key: "vdHigh", lvl: "high" }, { min: 20, key: "vdOk", lvl: "normal" }, { min: 12, key: "vdInsuff", lvl: "border" }, { min: -Infinity, key: "vdDef", lvl: "low" }]`
  - `vdHigh` EN: `Higher than needed (above 50 ng/mL, 125 nmol/L); ask a doctor about your supplement dose.` BN: `দরকারের চেয়ে বেশি (৫০ ng/mL বা ১২৫ nmol/L-এর বেশি); সাপ্লিমেন্টের ডোজ নিয়ে ডাক্তারকে জিজ্ঞেস করুন।`
  - `vdVeryHigh` EN: `Very high (100 ng/mL, 250 nmol/L or more). Stop high-dose vitamin D until you have spoken to a doctor; calcium may need checking.` BN: `অনেক বেশি (১০০ ng/mL বা ২৫০ nmol/L বা তার বেশি)। ডাক্তারের সঙ্গে কথা না বলা পর্যন্ত বেশি ডোজের ভিটামিন ডি বন্ধ রাখুন; ক্যালসিয়াম পরীক্ষা লাগতে পারে।`
- **Source:** IOM 2011 (levels above 125 nmol/L / 50 ng/mL are a reason for concern) **(not re-read)** — https://doi.org/10.17226/13050

#### S11. Lipids typed in mmol/L — published mmol/L cut-offs fall just under the mg/dL ones
- **What is wrong:** base unit is mg/dL. The standard mmol/L equivalents convert to slightly less than the mg/dL cut-off: LDL 4.9 mmol/L → 189.5 (no "very high" band, **no familial-hypercholesterolaemia flag**), LDL 4.1 → 158.5 (borderline instead of high), total cholesterol 6.2 → 239.8 (borderline instead of high), triglycerides 5.6 → 496 (the app's own `doctor` text equates 500 mg/dL with 5.6 mmol/L).
- **Fix:** when the value was typed in mmol/L, compare in mmol/L with these cut-offs (add e.g. `mm` to each band and use it when `u === 1`): total cholesterol 5.2 / 6.2; LDL 2.6 / 3.4 / 4.1 / 4.9 (flag at 4.9); triglycerides 1.7 / 2.3 / 5.6 (flags at 5.6 and 11.3); HDL fallback 1.0 (men) / 1.3 (women).
- **Source:** NCEP ATP III final report, classification tables give both units (LDL ≥ 190 mg/dL = 4.9 mmol/L etc.); ESC/EAS 2019 (LDL-C > 4.9 mmol/L (190 mg/dL) → consider familial hypercholesterolaemia) **(not re-read)** — https://doi.org/10.1161/circ.106.25.3143 , https://doi.org/10.1093/eurheartj/ehz455

#### S12. `creat.ref` — in pregnancy the non-pregnant range hides a raised value
- **What is wrong:** creatinine falls in pregnancy (usually 0.4–0.8 mg/dL). With "pregnant" ticked, 1.0 mg/dL shows "normal", though it is clearly raised for pregnancy.
- **Fix:** `ref: (p) => (!adult(p) || p.preg ? null : p.sex === "f" ? [0.5, 1.1] : [0.7, 1.3])` and add `note`:
  - EN: `In pregnancy creatinine is normally lower (about 0.4–0.8 mg/dL, 35–70 µmol/L); a value above about 0.9 mg/dL (80 µmol/L) should be shown to your doctor.`
  - BN: `গর্ভাবস্থায় ক্রিয়েটিনিন স্বাভাবিকভাবেই কম থাকে (প্রায় ০.৪–০.৮ mg/dL, ৩৫–৭০ µmol/L); প্রায় ০.৯ mg/dL (৮০ µmol/L)-এর বেশি হলে ডাক্তারকে দেখান।`
- **Source:** standard obstetric reference intervals (e.g. Abbassi-Ghanavati M et al. Obstet Gynecol 2009;114:1326-31, https://doi.org/10.1097/AOG.0b013e3181c2bde8) **(not re-read; a clinician should confirm the exact wording)**.

#### S13. `SOURCES.WHO_DENGUE` — add the 2025 WHO guideline and the handbook URL
- **What is wrong:** WHO published a new clinical guideline in July 2025; the entry cites two documents with one URL.
- **Corrected text:** `WHO (2009). Dengue: guidelines for diagnosis, treatment, prevention and control; WHO (2012). Handbook for clinical management of dengue; WHO (2025). WHO guidelines for clinical management of arboviral diseases: dengue, chikungunya, Zika and yellow fever.`
- **URLs (all 200):** 2009 https://www.who.int/publications/i/item/9789241547871 · 2012 https://www.who.int/publications/i/item/9789241504713 · 2025 https://www.who.int/publications/i/item/9789240111110
- The `SOURCES` shape allows one `url`; either split into `WHO_DENGUE`, `WHO_DENGUE_HB`, `WHO_ARBO` or keep the 2009 URL. The 2025 document was **not read** for this review, so do not attribute specific statements to it yet.

### Minor

#### M1. `hba1c` (and any banded test) — typical upper limit and first band leave a gap
- 38 mmol/mol converts to 5.63 %, which is above `ref` 5.6 but below the 5.7 band: status "high" with no explanation. **Fix (engine):** when the range is the typical fallback and the test has bands, do not set "high" for a value below the lowest band `min`. (With E1's `snap`, the same gap at FBS 6.0–6.1 and 2-h 7.7–7.8 disappears too.)

#### M2. `fbs.flags` / `rbs.flags` — 3.0–3.9 "eat something sweet" for people not on diabetes medicine; "now" for an old report
- A fasting 3.6–3.8 mmol/L is common and harmless in a healthy adult; the ADA levels are for people with diabetes. Corrected "soon" text:
  - EN: `Lower than usual. If you take diabetes medicine this is low sugar: eat or drink something sweet when it happens and tell your doctor. If you take none and feel well, a value just under 3.9 is often normal.`
  - BN: `স্বাভাবিকের চেয়ে কম। ডায়াবেটিসের ওষুধ খেলে এটি সুগার কমে যাওয়া: এমন হলে মিষ্টি কিছু খান বা পান করুন আর ডাক্তারকে জানান। কোনো ওষুধ না খেলে আর ভালো থাকলে ৩.৯-এর সামান্য নিচে থাকা প্রায়ই স্বাভাবিক।`
- Urgent (< 3.0) text, to fit a result read hours later: EN `Very low sugar. If you feel shaky, sweaty, confused or drowsy now, take sugar or a sweet drink at once and get help. Tell your doctor today.` BN `সুগার অনেক কম। এখন কাঁপুনি, ঘাম, বিভ্রান্তি বা ঘুমঘুম লাগলে সঙ্গে সঙ্গে চিনি বা মিষ্টি শরবত খান এবং সাহায্য নিন। আজই ডাক্তারকে জানান।`
- Source: ADA 2025 section 6 (levels apply to people with diabetes) **(not re-read)**.

#### M3. `hb.ref` — pregnancy cut-off is 10.5 g/dL in the second trimester
- The app uses 11.0 for all of pregnancy (correct for trimesters 1 and 3). Add `hb.note`: EN `In the middle three months of pregnancy (second trimester) WHO uses 10.5 g/dL as the lower limit.` BN `গর্ভাবস্থার মাঝের তিন মাসে (দ্বিতীয় ট্রাইমেস্টার) WHO নিম্নসীমা ১০.৫ g/dL ধরে।`
- Source: WHO 2024 — https://www.who.int/publications/i/item/9789240088542

#### M4. `eos`, `mono`, `rdw` — lower limits flag normal results as "low"
- 0 % eosinophils and 0–1 % monocytes are within the cited reference (ABIM: eosinophils 0–3 %, monocytes 0–6 %, RDW 9.0–14.5 %), and the app's own text says low values mean nothing. **Fix:** `eos` → `[null, 6]`, `mono` → `[null, 10]`, `rdw` → `[null, 14.5]`. Source: ABIM table (URL in S3).

#### M5. `esr.ref` — applies the non-pregnant limit in pregnancy
- ESR is normally raised in pregnancy (the `high` text says so). **Fix:** return `null` when `p.preg`.

#### M6. `wbc.flags` — "> 30,000 urgent" also fires for newborns
- A newborn's normal count reaches about 30,000 /µL. **Fix:** apply the high flag only when `!(p.age < 1)`.

#### M7. `ferritin.ref` — male lower limit 30 conflicts with the WHO note (15) shown on the same card
- Either `[15, 400]` for men, or keep 30 and extend the note: EN `… Many doctors treat a value below 30 as low iron.` BN `… অনেক ডাক্তার ৩০-এর নিচে হলেই আয়রন কম ধরেন।` Source: WHO 2020 (< 15 µg/L in adults; < 70 with inflammation) **(not re-read)**.

#### M8. `denguePattern()` — IgG "equivocal" is ignored
- `{igg: "eqv"}` alone returns `null`; `{ns1: "neg", igg: "eqv"}` returns `allNeg`. **Fix:** change the third line to `if (ns1 === "eqv" || igm === "eqv" || (igg === "eqv" && ns1 !== "neg" && igm !== "neg")) return "equivocal";`. All other branches are correct (NS1 positive outranks everything; IgM positive next; all-negative last).

#### M9. `ns1.what`, `DENGUE.ns1Pos`, `igm.high`, `igg.high` — small accuracy notes
- NS1 "first 5 days" matches the Bangladesh guideline ("up to day 5"; may turn negative from day 4–5). CDC says the first 7 days. Optional: "about the first 5 days of fever (sometimes up to 7)" / "জ্বরের প্রথম প্রায় ৫ দিনে (কখনো ৭ দিন পর্যন্ত)".
- IgM/IgG can cross-react with related viruses (Japanese encephalitis and its vaccine, Zika). Optional addition to `igm.high`: EN `Rarely another related virus gives a positive result.` BN `কদাচিৎ কাছাকাছি অন্য ভাইরাসেও পজিটিভ আসতে পারে।` Source: CDC page ("Cross reactivity is a limitation of dengue serological tests").

#### M10. `DENGUE_INFO.highRisk` — Bangla "শিশু" (any child) for English "infant"; list is shorter than the national one
- EN: `See a doctor early (even without warning signs) if you are pregnant, the patient is a baby under 1 year or aged over 65, you have diabetes, high blood pressure, kidney, heart or liver disease, thalassaemia or another blood disorder, take blood thinners or steroids, are very overweight, or live alone or far from a hospital.`
- BN: `গর্ভবতী হলে, রোগী ১ বছরের কম বয়সী শিশু বা ৬৫ বছরের বেশি বয়সী হলে, ডায়াবেটিস, উচ্চ রক্তচাপ, কিডনি, হার্ট বা লিভারের রোগ, থ্যালাসেমিয়া বা রক্তের অন্য রোগ থাকলে, রক্ত পাতলা করার ওষুধ বা স্টেরয়েড খেলে, অনেক মোটা হলে, কিংবা একা বা হাসপাতাল থেকে দূরে থাকলে বিপদচিহ্ন না থাকলেও আগেভাগে ডাক্তার দেখান।`
- Source: BD guideline 2025, outpatient assessment list (pregnant, elderly, obesity, anticoagulants, diabetes, hypertension, chronic renal failure, liver disease, IHD, haemoglobinopathies, age < 1 or > 65, living alone / poor access).

#### M11. `DENGUE_INFO.season` — "peaking from about July to November" is a season, not a peak
- EN: `Dengue season in Bangladesh: cases rise with the monsoon from about June or July, are usually highest from August to October, and can continue into November or December.`
- BN: `বাংলাদেশে ডেঙ্গুর মৌসুম: বর্ষার সঙ্গে প্রায় জুন-জুলাই থেকে রোগী বাড়ে, সাধারণত আগস্ট থেকে অক্টোবরে সবচেয়ে বেশি থাকে, আর নভেম্বর-ডিসেম্বর পর্যন্ত চলতে পারে।`
- `isDengueSeason` (June–November) is reasonable. Source: DGHS dengue press-release series (https://dghs.gov.bd); not a single citable document.

#### M12. `plt.doctor` — "Do not take platelet transfusions on your own" (nobody can); name the common remedy
- EN: `Do not press for a platelet transfusion or rely on 'platelet-raising' remedies such as papaya-leaf juice; in dengue, platelets are rarely needed, and fluids and watching for warning signs matter most.`
- BN: `প্লাটিলেট দেওয়ার জন্য জোর করবেন না, পেঁপে পাতার রসের মতো 'প্লাটিলেট বাড়ানোর' টোটকার ওপরও ভরসা করবেন না; ডেঙ্গুতে প্লাটিলেট দেওয়ার দরকার খুব কমই হয়, সবচেয়ে জরুরি পর্যাপ্ত তরল আর বিপদচিহ্ন খেয়াল রাখা।`
- Source: BD guideline 2025 §5.6 ("there is very limited role of platelet transfusion").

#### M13. Bangla wording (meaning is right, phrasing is not natural or is ambiguous)
| Where | Now | Suggested |
|---|---|---|
| `vitd.low` | `ঢাকা ত্বক` (reads like "Dhaka skin") | `শরীর-ঢাকা পোশাক` |
| `fbs.what`, `ppbs.what` | `মানক পরীক্ষা` | `স্বীকৃত (স্ট্যান্ডার্ড) পরীক্ষা` |
| `BAND.borderline` | `সীমারেখায় বেশি।` | `বর্ডারলাইন (সীমার একটু ওপরে)।` |
| `fbs.doctor` | `ডায়াবেটিস বা সীমারেখার মধ্যে হলে` | `ডায়াবেটিস বা বর্ডারলাইন সীমায় হলে` |
| `wbc.high`, `neut.high`, `lymph.low` | `মানসিক চাপ` (English "stress" here is mainly physical) | `শারীরিক বা মানসিক চাপ` |
| `uric.high` | `অনেকেরই কখনো গেঁটেবাত হয় না` (English: "most people") | `বেশির ভাগ মানুষেরই কখনো গেঁটেবাত হয় না` |
| `DENGUE_INFO.care` | `মাংসে ইনজেকশন` | `মাংসপেশিতে ইনজেকশন` (already in S9 text) |
| `hco3.doctor` | `কম, সঙ্গে সুগার বেশি, বমি…` | `বাইকার্বনেট কম, আর সঙ্গে সুগার বেশি, বমি বা দ্রুত শ্বাস থাকলে সেদিনই ডাক্তার দেখান।` |
| `u_pus.high` | `মাঝখানের পরিষ্কার প্রস্রাব` | `পরিষ্কার করে প্রস্রাবের মাঝের ধারা` |
| `rbc.high` | `হিমোগ্লোবিন প্রায় স্বাভাবিক` (English: "normal or near-normal") | `হিমোগ্লোবিন স্বাভাবিক বা প্রায় স্বাভাবিক` |
| `tsh.doctor` | `থাইরয়েডের ওষুধ খালি পেটে খান` (true for levothyroxine only) | `থাইরক্সিন (লেভোথাইরক্সিন) ওষুধ খালি পেটে খান`; EN `Take levothyroxine (thyroxine) tablets on an empty stomach…` |

All Bangla digits were compared with the English numbers and match everywhere.

#### M14. Citation details
- `ADA`: correct. Optional: link the sections directly — https://doi.org/10.2337/dc25-S002 (section 2, S27–S49) and https://doi.org/10.2337/dc25-S006 (section 6, S128–S145). The 2026 edition (Diabetes Care 49, Suppl 1) is out; the diagnostic and hypoglycaemia numbers used here are the long-standing ones, but the 2026 text was not checked.
- `KDIGO`: add pages and DOI — `Kidney Int 2024;105(4S):S117–S314`, https://doi.org/10.1016/j.kint.2023.10.018 (resolves).
- `URINE`: correct (PubMed 12647764: European Confederation of Laboratory Medicine, Scand J Clin Lab Invest Suppl 2000;231:1–86). Add the pages `:1-86`.
- `WHO_DM`: the URL is the 2006 document only. The 2011 HbA1c document is at https://www.who.int/publications/i/item/use-of-glycated-haemoglobin-(-hba1c)-in-diagnosis-of-diabetes-mellitus (200).
- `ESR_AGE`: correct; the journal's full name at the time is `Br Med J (Clin Res Ed)`.
- `NCEP`: correct; full form `Circulation 2002;106(25):3143–421`.
- `NICE_THY`: correct; add `(2019, last updated 2023)`.

#### M15. Not medical, but it blocks the checks this file claims
- `ui.js` and `test/tests.test.mjs` import `GROUPS`, `judge`, `toBase`, `dengue`, `DENGUE_WARNING` from `tests.js`, and the tests use ids and band keys (`ogtt2`, `borderline`, `diabetesIfSymptoms`) that no longer exist there. The unit tests therefore cannot run against this file, which is how E1 got through.
- The header comment in `tests.js` says every statement "was fact-checked … see labs/FACTCHECK.md". Until the errors above are fixed, reword it to "reviewed on 2026-12-19; open findings in labs/FACTCHECK.md".

---

## Checked and found correct

**Unit conversions (all factors):** cells ×10⁹/L ×1000 and lakh ×100,000; glucose 18.016 (the factor is right; the comparison is the problem, E1); cholesterol 38.67; triglycerides 88.57; g/L ×0.1; creatinine 88.42; urea 6.006; BUN 2.801 and "BUN × 2.14 ≈ urea"; uric acid 59.48; bilirubin 17.1; HbA1c `% = 0.09148 × mmol/mol + 2.152` (48 → 6.54 %, 39 → 5.72 %); FT4 12.87; CRP mg/dL ×10; vitamin D 2.496.

**Fallback ranges** (against ABIM January 2026 unless stated): Hb upper limits 15.5 / 17.5; RBC; PCV 36–46 / 40–52; MCV 80–100; MCH 27–33; MCHC 32–36; WBC 4,000–11,000; neutrophils 40–75 %; lymphocytes 20–45 %; platelets 150,000–450,000; ESR 0–20 / 0–15; creatinine 0.5–1.1 / 0.7–1.3 (non-pregnant); urea 15–45 and BUN 7–20; uric acid; sodium 135–145; potassium 3.5–5.1; chloride 98–107; bicarbonate 22–29; ALT ≤ 33 / 41 and AST ≤ 32 / 40 (IFCC method limits; ACG's lower "healthy" limits are a different concept and the fallback label "typical range" is fair); ALP 40–130 with no fallback in pregnancy or childhood; GGT ≤ 40 / 60; bilirubin 0.2–1.2 and direct ≤ 0.3; albumin 3.5–5.0; total protein 6.0–8.3; TSH 0.4–4.0 with no fallback in pregnancy; FT4 0.8–1.8; CRP ≤ 5 mg/L; hs-CRP 1 / 3 mg/L; urine pus cells 0–5 and red cells 0–2 per HPF.

**WHO 2024 haemoglobin:** 6–23 months 10.5; 24–59 months 11.0; 5–11 years 11.5; 12–14 years 12.0; women 12.0; men 13.0; pregnancy 11.0 (trimesters 1 and 3); no fallback under 6 months. Flags < 7 urgent and < 8 soon fit the WHO "severe" bands (< 7 young children and pregnancy; < 8 others).

**ESR:** Miller rule (men age/2, women (age+10)/2) and its citation.

**Diabetes:** WHO fasting ≥ 7.0 and IFG 6.1–6.9; the ADA 5.6 note; 2-h ≥ 11.1 and IGT 7.8–11.0; random ≥ 11.1 with symptoms; HbA1c ≥ 6.5 % and 5.7–6.4 %; "many adults aim for below 7 %"; hypoglycaemia levels 3.9 and 3.0 mmol/L; yearly recheck in prediabetes; urine glucose threshold about 10 mmol/L; SGLT2 statement; ketone texts.

**Kidney:** KDIGO G1–G5 boundaries (90, 60, 45, 30, 15) and labels; "below 60 for more than 3 months"; G2 is not CKD without another marker; flags < 30 soon and < 15 urgent; CKD-EPI 2021 citation and equation; NSAID advice.

**Lipids (in mg/dL):** all NCEP ATP III categories for total cholesterol, LDL, HDL and triglycerides; HDL < 50 for women; ESC targets < 70 and < 55; triglyceride flags 500 and 1,000.

**Liver:** ALT flags at 5× and 10× the upper limit; AST:ALT about 2 in alcohol-related disease; AST above ALT in dengue; hepatitis A and E as common causes in Bangladesh; Gilbert's syndrome; GGT to separate liver from bone ALP; ACG citation.

**Thyroid:** TSH ≥ 10 "treatment usually offered"; < 0.1 flag; pregnancy note; NICE and ATA citations.

**Electrolytes:** sodium < 125 or > 155 urgent; "do not correct on your own"; potassium ≥ 6.0 urgent, 5.5–5.9 and < 3.0 soon, < 2.5 urgent; haemolysis as a cause of a falsely high result; hyponatraemia citation.

**Other:** uric acid texts and ACR citation (no drug treatment for symptom-free high uric acid); ferritin WHO thresholds 15 / 12 / 70 / 30 and "do not take iron for a high ferritin"; vitamin D 12 and 20 ng/mL bands, the IOM/Endocrine Society note and both citations; neutrophil "< 500 with fever is an emergency" (and the engine's absolute-count tiers 500 / 1,000 / 1,500); iron-with-thalassaemia caution.

**Dengue:** NS1 up to day 5 and IgM from about day 5 (Bangladesh guideline 2025); IgM lasting 2–3 months; second infection carries higher risk; critical phase around days 3–7 at defervescence, lasting up to 48 hours; "feeling better as the fever drops does not mean the danger is over" (guideline: "Settling of fever is not a sign of recovery"); warning-sign list (belly pain, vomiting, bleeding, lethargy/restlessness, cold clammy hands and feet, reduced urine for 4–6 hours, breathing difficulty, rising PCV with falling platelets); PCV rise of 20 %; platelets below 100,000 as the point for daily follow-up; no NSAIDs, no intramuscular injections; child signs. "Vomiting 3 or more times a day" is stricter than the guideline's definition (≥ 3 in 1 hour or ≥ 4 in 6 hours) and errs on the safe side.

**Citations confirmed correct as written:** WHO_HB, CKDEPI, NCEP, ESC_LIPID, ACG_LFT, NICE_THY, ATA_PREG, HYPONA, ACR_GOUT, WHO_FERRITIN, IOM_VITD, ENDO_VITD, ESR_AGE, URINE, CDC_DENGUE (page is now titled "Clinical Testing Guidance for Dengue"), ADA, KDIGO.

## Not verified

- The 2025 WHO arboviral guideline, the ADA 2026 Standards and the 2023 Bangla pocket guideline were located but not read.
- Items marked **(not re-read)** rest on the reviewer's knowledge of those guidelines, not on a fresh reading today.
- S12 (creatinine in pregnancy) uses a general obstetric reference, not one of the listed guidelines.
- Only English and Bangla were reviewed; the other five languages live in `strings.js` and were not part of this check.

---

## Fixes applied (2026-12-19, lab-explainer session)

All 31 findings were applied to `labs/src/tests.js` and `labs/src/engine.js`. Regression tests are in `labs/test/tests.test.mjs` ("fact-check fixes"), and all tests pass.

- **E1:** `snap: 1` on `fbs`, `ppbs` and `rbs` (the base value is rounded to 0.1 mmol/L before comparing; HbA1c is not snapped). The mg/dL factor is now 1/18, so 126 mg/dL = 7.0 mmol/L exactly.
- **E2:** the `tsh.high` Bangla sentence is replaced.
- **E3:** `bandsPreg` (WHO 2013 `gdm` and `dmPreg`) on `fbs` and `ppbs`; the pregnancy `ref` is ≤ 5.0 fasting and ≤ 8.4 at 2 h; added the `hba1c.note` and the `WHO_GDM` source.
- **S1–S3, S13, M14:** `BD_DENGUE`, `UKKA_K`, `LAB`, `WHO_DENGUE`, `KDIGO`, `URINE`, `ESR_AGE`, `NCEP`, `NICE_THY` and `WHO_DM` updated as proposed. The 2012 handbook and 2025 WHO URLs are written into the `WHO_DENGUE` text; no statement is attributed to the 2025 guideline.
- **S4:** potassium ≥ 6.5 now says "go to the emergency department now". **S5:** sodium < 130 or > 150 gets a "soon" flag.
- **S6:** the `dm2h` band replaces `diabetes` for the 2-hour test. **S7:** the `egfr.what` wording is changed, and no calculated eGFR is shown in pregnancy.
- **S8:** `iggOnly` uses the new text and is now `border`. **S9:** `DENGUE_INFO.care` gives the paracetamol ceiling, fluids with salts, no steroids, and says to ask a doctor about blood thinners.
- **S10:** vitamin D bands now go to 50 (`vdHigh`) and 100 (`vdVeryHigh`). **S11:** lipid bands carry mmol/L cut-offs (`band.alt`); the LDL and TG flags follow the band, and HDL has an mmol/L fallback (`refU`).
- **S12:** no adult creatinine fallback in pregnancy; added a pregnancy note.
- **M1:** with the typical fallback, a value just above the limit but below the first fixed cut-off is not called high.
- **M2:** new low-sugar texts. **M3:** added the `hb` second-trimester note. **M4:** no lower limit for eos, mono and RDW. **M5:** no ESR fallback in pregnancy. **M6:** no WBC > 30,000 flag under age 1. **M7:** added the ferritin "below 30" line. **M8:** equivocal IgG is handled. **M9:** NS1 "sometimes up to 7" and IgM cross-reactivity added. **M10–M13:** texts replaced as proposed.
- **M15:** obsolete. The old test file was replaced during the rewrite, and the header comment is reworded.

The new Bangla text uses the আপনি form (checked with `tools/bn_apni.py`). A clinician's sign-off is still recommended.
