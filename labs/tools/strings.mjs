// Collect every content text of the lab explainer (tests.js) as dictionary keys for es/pt/fr/ru/tr (see keyOf).
// Interface text (strings.js UI) is translated inline and is not collected. Flag texts are made inside functions, so
// each test's flags() is probed over a wide range of values.
//   node labs/tools/strings.mjs          write labs/i18n/keys.json  ({ key: { en, bn } })
//   node labs/tools/strings.mjs --check  exit 1 if a language file misses a key or breaks a {n} placeholder
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TESTS, PANELS, BAND, DENGUE, DENGUE_INFO } from "../src/tests.js";
import { LANGS, PANEL_SEO, keyOf } from "../src/strings.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const keys = new Map();
const add = (o) => { if (o && typeof o.en === "string" && /[A-Za-z]/.test(o.en)) { const k = keyOf(o.en); if (!keys.has(k)) keys.set(k, { en: o.en, bn: o.bn }); } };
function walk(x, seen = new Set()) {
  if (!x || typeof x !== "object" || seen.has(x)) return;
  seen.add(x);
  if (typeof x.en === "string") return add(x);
  for (const v of Object.values(x)) walk(v, seen);
}

walk(PANELS); walk(BAND); walk(DENGUE); walk(DENGUE_INFO);
walk(Object.fromEntries(Object.entries(PANEL_SEO).map(([k, v]) => [k, { en: v.en, bn: v.bn }])));
const grid = [];
for (let e = -3; e <= 6; e += 0.01) grid.push(10 ** e);
for (const t of TESTS) {
  walk({ ...t, ref: undefined, flags: undefined, src: undefined });
  if (!t.flags) continue;
  const vals = t.kind === "qual" ? t.options.map((o) => o.v) : grid;
  for (const p of [{ sex: "m", age: 40 }, { sex: "f", age: 30, preg: true }])
    for (const v of vals) for (const f of t.flags(v, p, t.ref ? t.ref(p) : null)) add(f.text);
}

const out = Object.fromEntries([...keys].sort((a, b) => a[0].localeCompare(b[0])));
const DIR = path.join(ROOT, "i18n");
if (process.argv.includes("--check")) {
  let bad = 0;
  for (const l of Object.keys(LANGS).filter((l) => l !== "en" && l !== "bn")) {
    const f = path.join(DIR, `${l}.json`);
    const d = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
    const miss = Object.keys(out).filter((k) => !d[k]);
    const ph = Object.keys(out).filter((k) => d[k] && (k.match(/\{\d+\}/g) || []).sort().join() !== (d[k].match(/\{\d+\}/g) || []).sort().join());
    if (miss.length || ph.length) bad++;
    console.log(`${l}: ${Object.keys(out).length - miss.length}/${Object.keys(out).length}${miss.length ? ` missing e.g. ${JSON.stringify(miss.slice(0, 3))}` : ""}${ph.length ? ` placeholder mismatch ${JSON.stringify(ph.slice(0, 3))}` : ""}`);
  }
  process.exit(bad ? 1 : 0);
}
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, "keys.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`${keys.size} keys → labs/i18n/keys.json`);
