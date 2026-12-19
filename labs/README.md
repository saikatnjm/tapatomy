# Tapatomy lab report explainer (`/labs/`)

A patient types the values from their lab report and the **range printed on their own report**. For each value they see low / in range / high, a plain-language explanation (what it measures, common reasons, when to see a doctor) and the sources. A typical adult range is used only when no range is typed, and it is labelled as such. Values stay on the device: sessionStorage by default, localStorage only after "Keep on this phone", and "Delete" wipes both.

- 52 tests in 10 panels: CBC (+ESR, ferritin), kidney (creatinine with CKD-EPI 2021 eGFR, urea, BUN, uric acid), electrolytes, LFT, sugar/HbA1c, lipids, thyroid, urine R/E, dengue NS1/IgM/IgG, plus CRP and vitamin D.
- Red flags ("see a doctor today" / "soon") for values such as K ≥ 6, Hb < 7, platelets < 20,000, Na < 125 or > 155, and ALT ≥ 10 × the upper limit; the absolute neutrophil count is worked out from WBC × neutrophil %.
- A dengue section with serology patterns, WHO and Bangladesh warning signs (including signs in children), home care and the season.
- 7 languages: the interface is translated inline. The content is English + Bangla in `src/tests.js`; es/pt/fr/ru/tr come from `i18n/<lang>.json` (machine-translated and checked, keyed by the English text).

## Files
- `src/tests.js`: the data. Units, typical ranges, bands, flags, texts and sources. **Every number and statement was fact-checked; see `FACTCHECK.md`.**
- `src/engine.js`: pure logic (parsing "1,50,000" and "১২.৫", ranges, units, classification, eGFR, ANC, report model).
- `src/ui.js`, `src/labs.css`, `src/strings.js`: the app.
- `build.mjs`: writes `dist/labs/`, with the app plus a static page per test, per panel and per language (`/labs/<id>/`, `/labs/<lang>/<id>/`, with hreflang) and `urls.txt`.
- `tools/strings.mjs`: extracts content keys for translation (`--check` verifies the language files).
- `test/tests.test.mjs`: unit tests.

## Commands (2 cores, low priority)
```bash
taskset -c 0,1 nice -n 19 node labs/build.mjs          # build
taskset -c 0,1 nice -n 19 node labs/build.mjs --serve  # + serve http://localhost:5198/labs/
taskset -c 0,1 nice -n 19 node --test labs/test/tests.test.mjs
taskset -c 0,1 nice -n 19 node labs/tools/strings.mjs --check
```

## Report data model (ready for a photo / OCR reader)
```js
{ v: 1, profile: { sex: "m"|"f", age: 34|null, preg: false },
  items: [{ id: "hb", val: "11.2", u: 0, range: "12-15", q: "", src: "manual"|"ocr", conf: 0.92 }] }
```
`val` and `range` are the raw strings as printed. `u` is the index into `test.units`, and `q` is the option for qualitative tests (`"pos"`, `"2+"`…). An OCR step can produce this object; `normalizeReport()` validates it and drops unknown tests or junk.
