// Collect every text the calculators can show, as dictionary keys (see keyOf in src/strings.js).
// Result texts are made inside calc(), so each calculator is run over many random inputs.
//   node calc/tools/strings.mjs          write calc/i18n/keys.json
//   node calc/tools/strings.mjs --check  exit 1 if any language file misses a key or breaks a placeholder
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CALCS, CATS } from "../src/calcs.js";
import { GROWTH_META, classify, muac } from "../src/growth.js";
import { UI, GROWTH_UI, LANGS, keyOf } from "../src/strings.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const keys = new Map(); // key -> {en, bn}
const add = (o) => { if (o && typeof o.en === "string" && o.en.trim() && /[A-Za-z]/.test(o.en)) { const k = keyOf(o.en); if (!keys.has(k)) keys.set(k, { en: o.en, bn: o.bn }); } };
function walk(x, seen = new Set()) {
  if (!x || typeof x !== "object" || seen.has(x)) return;
  seen.add(x);
  if (typeof x.en === "string") add(x);
  for (const [k, v] of Object.entries(x)) if (k !== "refs" && k !== "formula") walk(v, seen);
}

walk(CATS); walk(UI); walk(GROWTH_UI); add(UI.refs); // walk() skips "refs" keys (reference lists)
for (const f of [UI.count, GROWTH_UI.years, GROWTH_UI.age]) add(f(1, 2, 3));
for (const c of [...CALCS, GROWTH_META]) walk({ ...c, calc: undefined });

// run each calculator over random inputs
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const date = () => new Date(Date.UTC(2026, 0, 1) - Math.floor(rnd() * 330) * 864e5).toISOString().slice(0, 10);
for (const c of CALCS) {
  for (let n = 0; n < 4000; n++) {
    const v = {};
    for (const i of c.inputs) {
      if (i.type === "chk") v[i.id] = rnd() < 0.5;
      else if (i.type === "sel") v[i.id] = pick(i.options).v;
      else if (i.type === "date") v[i.id] = date();
      else v[i.id] = i.optional && rnd() < 0.2 ? NaN : pick([i.min, i.max, i.min + rnd() * (i.max - i.min), i.min + rnd() * rnd() * (i.max - i.min)]);
    }
    let res;
    try { res = c.calc(v); } catch { continue; }
    if (!res) continue;
    walk(res);
  }
}
for (const k of ["waz", "haz", "whz", "baz"]) for (let z = -6; z <= 6; z += 0.05) walk(classify(k, z));
for (let mm = 50; mm <= 250; mm += 1) for (const mo of [3, 8, 24, 70]) walk(muac(mm, mo));

const out = Object.fromEntries([...keys].sort((a, b) => a[0].localeCompare(b[0])));
const DIR = path.join(ROOT, "i18n");
if (process.argv.includes("--check")) {
  let bad = 0;
  for (const l of Object.keys(LANGS).filter((l) => l !== "en" && l !== "bn")) {
    const f = path.join(DIR, `${l}.json`);
    const d = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
    const miss = Object.keys(out).filter((k) => !d[k]);
    const ph = Object.keys(out).filter((k) => d[k] && (k.match(/\{\d+\}/g) || []).sort().join() !== (d[k].match(/\{\d+\}/g) || []).sort().join());
    const extra = Object.keys(d).filter((k) => !(k in out));
    if (miss.length || ph.length) bad++;
    console.log(`${l}: ${Object.keys(out).length - miss.length}/${Object.keys(out).length}${miss.length ? ` missing e.g. ${JSON.stringify(miss.slice(0, 3))}` : ""}${ph.length ? ` placeholder mismatch ${JSON.stringify(ph.slice(0, 3))}` : ""}${extra.length ? ` (${extra.length} unused)` : ""}`);
  }
  process.exit(bad ? 1 : 0);
}
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, "keys.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`${keys.size} keys → calc/i18n/keys.json`);
