# Tapatomy medicine scanner (`/meds/`) and medicine guide

Photograph (or upload) a medicine strip, box or label. The text is read **on the device** with Tesseract.js, the generic name and strength are matched, and a card shows the drug class, uses, usual adult dose, children's-dose warning, pregnancy, kidney and liver advice, and key cautions. There is also a typed search. The interface is in 7 languages: en, bn, es, pt, fr, ru, tr.

For information only: it never replaces a prescription, a doctor or a pharmacist. It does not identify loose pills by colour or shape.

## Build, serve, test

```bash
node meds/build.mjs            # → meds/dist/meds/
node meds/build.mjs --serve    # http://localhost:5195/meds/ (launch config "tapatomy-meds"); fixtures at /meds-fixtures/
taskset -c 0,1 nice -n 19 node --test meds/test/meds.test.mjs
python3 -I meds/test/make-strips.py   # remake the synthetic strip photos in test/fixtures/ (made-up brands)
```

## Files

- `src/ui.js`: the page. It is pre-rendered for search engines by `build.mjs`, then replaced.
- `src/match.js`: the OCR-text → medicine matcher. It splits words from numbers, fixes 0/O and 1/l slips, compares 1–4 neighbouring words letters-only, and allows edit distance 0–3 depending on name length. Overlapping hits keep the best and longest name. Salt words such as "Calcium" in "Atorvastatin Calcium" are ignored. A combination product matches only if all of its parts are on the pack; if only some parts can be read, it is offered after the single medicine. The same file parses strengths ("500 mg", "5OO mg", "125 mg/5 ml", "40,000 IU", "400 mcg").
- `src/ocr.js`: loads Tesseract.js lazily, prepares the image (crop, rotate, scale, grayscale, contrast stretch, dark-on-light), and makes a second pass with inverted colours if nothing is found.
- `src/strings.js`: interface text. `src/terms.js`: every word on a card (class, uses, frequencies, notes, pregnancy, kidney/liver, cautions, dose amounts), in 7 languages.
- `data/drugs.mjs`: 111 generic medicines stored as codes only. `build.mjs` writes `data/drugs.json` (about 25 KB, 6 KB gzipped) plus one `data/terms-<lang>.json` per language, so a visitor downloads only their own language.

## Medicine guide (one page per generic)

Static pages built by `guide.mjs` (called from `build.mjs`), readable without JavaScript:

- `/meds/<id>/` in Bangla (the main language), `/meds/<lang>/<id>/` for en es pt fr ru tr; each with canonical, hreflang for all 7 and `x-default` → English.
- `/meds/guide/` and `/meds/<lang>/guide/`: index by use and A–Z, with a small inline search.
- Sections: uses (এর কাজ কি), how to take it (খাওয়ার নিয়ম), adult dose and the children's weight-based warning (from the card), side effects with "get help now" signs, who should not take it, pregnancy and breastfeeding, kidney and liver, interactions, missed dose, storage, FAQ, red flags, related medicines, sources. `MedicalWebPage` + `Drug` + `FAQPage` structured data.
- Text: the card (`data/drugs.mjs` + `src/terms.js`) plus `data/guide/<lang>/<section>.json` (sections = by-use groups). `rel` and `src` are only in the `en` files. `missed`/`store` = `null` means the standard text in `src/guide-strings.js`.
- The scanner card links to the guide ("পুরো গাইড পড়ুন"); `/meds/#<id>` still opens the card.
- All page URLs go to `dist/meds/urls.txt` for the sitemap. Tests: `test/guide.test.mjs`.
- Bangla uses the polite আপনি form everywhere (scanner too).

### How the guide text was written and checked (2026-12-19)
1. Written in English and Bangla from BNF, EMC SmPC/leaflets, NHS medicines A–Z, FDA labels, LactMed, WHO and FSRH (contraception).
2. Each section independently fact-checked by Fable against those references; errors fixed and unverifiable claims deleted (about 160 changes in total).
3. Translated from the checked English into es, pt, fr, ru, tr (AI-assisted; the pages say so), then the safety-critical parts (serious effects, interactions, missed doses, breastfeeding, all contraception text) checked again by Fable.
4. Six generics added with cards and guides: zinc sulfate, levonorgestrel (emergency pill), ethinylestradiol + levonorgestrel (combined pill), norethisterone, nifedipine (modified-release), mirtazapine — cards fact-checked by Fable too.

Known limits: a 30 mcg levonorgestrel mini-pill would match the emergency-pill card, and norethisterone inside HRT/combined pills matches the 5 mg card; the scanner shows the card it found, so the typed search and the pack leaflet remain the check.

## Download size

- First page: HTML + `meds.js` (72 KB, 21 KB gzipped, with the interface in all 7 languages) + `meds.css` + `drugs.json` (6 KB gzipped) + one terms file (≤11 KB gzipped): about 40 KB gzipped.
- Text reader, fetched only when the first photo is read and then cached (Tesseract keeps the model in IndexedDB):
  - `ocr/tesseract.esm.min.js` (63 KB) and `ocr/worker.min.js` (111 KB).
  - One of `ocr/tesseract-core-{,simd-,relaxedsimd-}lstm.wasm.js`, chosen by the device (3.9 MB, ~1.5 MB gzipped). These are the LSTM-only builds, which are smaller.
  - `ocr/eng.traineddata.gz` (2.9 MB, English `best_int` model).
  - About 4.4 MB in total over the wire.

## Data sources and licences

| What | Source | Licence |
|---|---|---|
| Medicine cards (`data/drugs.mjs`, `src/terms.js`) | Written for Tapatomy from standard references (BNF, EMC/FDA product labels, WHO and NICE guidance). Independently fact-checked by Fable on 2026-12-19, with fixes applied. Uses whose dose could not be shown correctly were dropped. | CC BY 4.0 (Tapatomy) |
| OCR library | [tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0 and tesseract.js-core | Apache-2.0 |
| OCR engine and English model | [Tesseract](https://github.com/tesseract-ocr/tesseract) / tessdata (`eng` 4.0.0 best_int, via the `@tesseract.js-data/eng` npm package) | Apache-2.0 |

### Why there are no brand names

Bangladeshi brand → generic lists checked on 2026-12-19:

- [bd-medicine-scraper](https://github.com/ahmedshahriar/bd-medicine-scraper) and its Kaggle dataset ("Assorted Medicine Dataset of Bangladesh"). The code is Apache-2.0, but the data was scraped from medex.com.bd. The [MedEx terms of use](https://medex.com.bd/terms-of-use) forbid both reproducing its content and extracting data with bots.
- [ArnobBot/Medicine-Dataset-of-Bangladesh](https://huggingface.co/datasets/ArnobBot/Medicine-Dataset-of-Bangladesh) on Hugging Face is tagged "MIT". It has the same file layout as the MedEx scrape and states no source, so the tag cannot be trusted.
- [Mendeley "Medicinal Products in Bangladesh"](https://data.mendeley.com/datasets/zhtvkny53n/1) is CC BY 4.0 but does not say where its data came from. It is probably derived from the same site.
- The DGDA registered-drug value set ([BD Core FHIR IG](https://fhir.dghs.gov.bd/core/ValueSet-dgda-registered-drugs.html)) has no downloadable expansion or open licence.

So the scanner matches **generic names only**. BD strips print the generic name under the brand name. If a properly licensed brand list appears, for example from DGDA, it can be added as `data/brands.json` mapping brand → drug id, and `buildIndex` can index it as aliases.

## Adding or changing a medicine

1. Add a card to `data/drugs.mjs` using existing codes where possible.
2. New codes go in `src/terms.js` with all 7 languages.
3. Run the tests. They fail on missing codes, unused codes, missing translations or dose amounts without text.
4. Have every new or changed medical fact independently checked before it ships.
