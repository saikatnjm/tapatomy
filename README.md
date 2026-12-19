# Tapatomy

[![Code: MIT](https://img.shields.io/badge/code-MIT-blue)](LICENSE) [![Data: CC BY-SA 4.0](https://img.shields.io/badge/3D%20data-CC%20BY--SA%204.0-lightgrey)](CREDITS.md) [![Live](https://img.shields.io/badge/live-tapatomy.pages.dev-f5c518)](https://tapatomy.pages.dev)

**Live: [tapatomy.pages.dev](https://tapatomy.pages.dev)** · [Credits](CREDITS.md) · [Contributing](CONTRIBUTING.md) · [Report a medical mistake](https://github.com/saikatnjm/tapatomy/issues/new?template=content-error.yml)

Free, very light, interactive 3D anatomy of the **whole human body** in the browser. Peel it layer by layer (skin, muscles, organs, brain & senses, arteries, veins, nerves, bones), pick a region, tap any structure to see its name, nerve supply and a short definition. **Topics** show clinical and exam anatomy on the 3D body: nerve injuries (the injured nerve in teal, the paralysed muscles in red), regions and their contents, exam lists, and procedure anatomy. Test yourself with **Show me**, a viva-style quiz with a daily challenge and hard mode. English and Bangla UI.

## How light it is

Loading is staged so a phone shows the body quickly and downloads only what it needs:

| Step | What | Size (gzip) |
|---|---|---|
| App | code, Three.js, decoder | ~166 KB |
| 1 | manifest + skeleton | ~50 KB + 250 KB |
| 2 | muscles, then all nerves and vessels | 280 KB + 65 KB |
| on demand | organs 160 KB, brain & senses 250 KB, skin 75 KB, definitions 100 KB | only when used |

Everything renders with one batched draw per layer, and frames are drawn only when something changes (good for battery).

## Run

```bash
npm install
npm run dev      # http://localhost:5178, rebuilds on change
npm run build    # production build in dist/
```

## How the 3D data is made

1. `tools/export_body.py` runs inside Blender 4.5 (headless) on the Z-Anatomy `Startup.blend`. It takes the right side and the midline of every system (the browser mirrors the right side to make the left) and writes meshes (quantized, decimated), nerve/vessel centre-lines with radius, the innervation of each muscle, and short definitions.
2. `tools/pack_body.mjs` fixes regions with real bounding boxes, simplifies and compresses meshes with meshoptimizer into one file per layer, thins the centre-lines, checks every definition is about its own structure (drops it otherwise), and stamps a data version used in file URLs.

```bash
blender -b Startup.blend --python tools/export_body.py -- out
node tools/pack_body.mjs out public/data content/defs-fixes.json
```

## Content

- `content/topics-*.json` (except `topics-plain.json`): 81 topic pages (written for this project and fact-checked against StatPearls/NCBI, TeachMeAnatomy, Kenhub and Radiopaedia). Structure names must match the 3D model; the build warns about any that don't.

- Quality tiers: `public/data/mesh-<layer>.bin` is the light base set; `mesh-<layer>-h.bin` (High) and `-u.bin` (Ultra) are finer versions downloaded only when the user picks that quality. Rebuild them with `CAPX=16 blender -b Startup.blend --python tools/export_body.py -- DIR`, then `node tools/pack_tiers.mjs DIR public/data`, then `node tools/check_tiers.mjs`.
- Female body: `mesh-female.bin` holds the female organs from the [HuBMAP Human Reference Atlas](https://humanatlas.io) (CC BY 4.0), fitted to the male pelvis and chest. Download the female GLBs, then `blender -b --factory-startup --python tools/export_female.py -- GLB_DIR female.json` and `node tools/pack_female.mjs female.json public/data`. Run it again after every `pack_body`/`pack_tiers`. It also tags male-only structures `sex:"m"`; texts and everyday names are in `content/female.json`.
- `repos/`: the Open medical repos directory served at `/repos/` (own build, see `repos/build.mjs`).
- `calc/`: 26 clinical calculators served at `/calc/`, with their own build and tests (`node --test calc/test/calcs.test.mjs`). English and Bangla text is inline in `calc/src/`; the other five languages are in `calc/i18n/<lang>.json`, keyed by the English text with numbers replaced by `{0}`, `{1}`… After changing any calculator text run `node calc/tools/strings.mjs` (writes `calc/i18n/keys.json`), translate the new keys, then `node calc/tools/strings.mjs --check`.
- `content/data-fixes.json`: corrections to the exported 3D data, applied by `build.mjs` to `dist/data/body.json`: wrong body regions, nerve supply (all 139 muscles checked against Gray's, Snell and BD Chaurasia; 50 corrected), misleading names, and definitions to drop (`"def": null`).
- Quiz: "Find it" (tap), "Name it" (spotter, 4 choices) and "Exam" (20 stations, 60 s each, marks only at the end). Wrong choices never include a parent or branch of the right nerve.

## Simple and Doctor levels, languages

- **Simple** (for everyone) shows everyday names and a plain sentence from `content/lay-names.json` (built to `data/lay.json`, loaded only when Simple mode or search is used). Topic pages show a plain summary from `content/topics-plain.json` first, with the medical details one tap away. **Doctor** shows the full medical text.
- UI languages: English and Bangla are inside `app.js`; Spanish, Portuguese, French, Russian and Turkish live in `src/lang/*.js` and are built to `dist/lang/` (about 2 KB gzipped each), fetched only when picked. Missing strings fall back to English. Structure names stay in English/Latin, as in exams.
- Every medical text file (topics, plain summaries, everyday names, definition fixes) has had an independent fact-check against StatPearls, Radiopaedia, Kenhub, TeachMeAnatomy and NHS pages. Keep doing that for any new content.

## Pages, offline and updates

- `/<topic>/` (e.g. `/wrist-drop/`): one page per topic, with FAQ structured data. `/topics/` lists them.
- `/a/<slug>/` (e.g. `/a/median-nerve/`): one indexable page per structure, generated at build time with its title, description, nerve supply, definition and related links already in the HTML. The 3D app then takes over on the same page. `/a/` lists all structures; `sitemap.xml` and `robots.txt` are generated too.
- `/#daily` starts today's challenge (the same questions for everyone on the same UTC day).
- **Offline**: a service worker caches the app and first-screen data on the first visit; other layers are cached the first time they are used.
- **Updates are the user's choice**: a new version waits until the user taps **Update now** in the prompt, which shows the notes from `public/changelog.json`. "Check for updates" in the menu looks on demand. Nothing updates by itself. Add a changelog entry and bump `package.json` for each release.
- `npm run build -- --preview` serves the production build on :5178 to test this.

## Open source, credits and licences

- **Code**: [MIT](LICENSE).
- **3D data** (`public/data/`): derived from [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) (CC BY-SA 4.0), based on [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/) © DBCLS (CC BY 4.0); female organs from the [HuBMAP Human Reference Atlas](https://humanatlas.io) (CC BY 4.0). The processed data is shared under **CC BY-SA 4.0**.
- **Texts**: definitions from Wikipedia via Z-Anatomy (CC BY-SA 3.0); topics and plain-language texts written for Tapatomy (CC BY-SA 4.0).
- Full list with datasets and libraries: [CREDITS.md](CREDITS.md). On the website, credits live on the About page (`/about/`) so the main screen stays clean.
- Help is welcome: see [CONTRIBUTING.md](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).

For learning only. Not for diagnosis.
