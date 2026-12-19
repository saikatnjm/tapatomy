// taskset -c 0,1 nice -n 19 node --test meds/test/
// The medicine guide: data completeness, Bangla register, slugs, page generation, hreflang, required sections.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DRUGS } from "../data/drugs.mjs";
import { buildGuide, loadGuide, RESERVED, SECTIONS } from "../guide.mjs";
import { G, GROUPS, SOURCES, GUIDE_LANGS, guideUrl, READ_GUIDE, ALL_GUIDES } from "../src/guide-strings.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { text, section } = loadGuide(ROOT);
const ids = new Set(DRUGS.map((d) => d.id));
const LIST = { take: [2, 5], se: [2, 7], serious: [1, 6], avoid: [1, 6], ix: [0, 6] };

test("every medicine has a guide entry in every language", () => {
  for (const d of DRUGS) for (const l of GUIDE_LANGS) assert.ok(text[l][d.id], `${l}/${d.id} missing`);
  for (const l of GUIDE_LANGS) for (const id of Object.keys(text[l])) assert.ok(ids.has(id), `${l}: unknown id ${id}`);
});

test("guide entries are complete and the languages agree", () => {
  for (const [id, en] of Object.entries(text.en)) {
    assert.ok(SECTIONS.includes(section[id]), `${id} section`);
    assert.ok(Array.isArray(en.rel) && en.rel.length <= 4, `${id} rel`);
    for (const r of en.rel) assert.ok(ids.has(r) && r !== id, `${id} rel ${r}`);
    assert.ok(en.src.length && en.src.every((s) => SOURCES[s]), `${id} src`);
    for (const l of GUIDE_LANGS) {
      const g = text[l][id];
      if (!g) continue;
      const w = `${l}/${id}`;
      for (const f of ["name", "what", "bf"]) assert.ok(typeof g[f] === "string" && g[f].trim(), `${w} ${f}`);
      for (const [f, [lo, hi]] of Object.entries(LIST)) {
        assert.ok(Array.isArray(g[f]) && g[f].length >= lo && g[f].length <= hi, `${w} ${f} has ${g[f] && g[f].length}`);
        assert.equal(g[f].length, en[f].length, `${w} ${f}: different number of items than en`);
        for (const x of g[f]) assert.ok(typeof x === "string" && x.trim(), `${w} ${f} empty item`);
      }
      for (const f of ["missed", "store"]) {
        assert.ok(g[f] === null || (typeof g[f] === "string" && g[f].trim()), `${w} ${f}`);
        assert.equal(g[f] === null, en[f] === null, `${w} ${f}: null in one language only`);
      }
      assert.equal((g.faq || []).length, (en.faq || []).length, `${w} faq count`);
      for (const f of g.faq || []) assert.ok(f.q && f.a, `${w} faq`);
      // dose numbers belong to the card only
      assert.ok(!/\d\s*(mg|mcg|ml|g)(?!\p{L})/iu.test(g.take.join(" ")), `${w} take has a dose amount`);
    }
  }
});

test("Bangla uses the polite আপনি form", () => {
  const informal = /(^|[\s(“"'])(তুমি|তোমার|তোমাকে|তোমায়|খাও|করো|জানাও|দেখাও|রাখো|খাবে না|করবে না|চলো)(?=[\s,।;:!?)”"']|$)/;
  const all = (o) => (typeof o === "string" ? [o] : Array.isArray(o) ? o.flatMap(all) : o && typeof o === "object" ? Object.values(o).flatMap(all) : []);
  for (const [id, g] of Object.entries(text.bn)) for (const s of all(g)) assert.ok(!informal.test(s), `bn/${id}: ${s}`);
  for (const v of all(Object.values(G).map((x) => (Array.isArray(x) ? x.map((y) => y.bn) : x.bn)))) assert.ok(!informal.test(v), v);
});

test("all guide interface strings exist in all 7 languages", () => {
  const check = (o, w) => { for (const l of GUIDE_LANGS) assert.ok(typeof o[l] === "string" && (o[l].trim() || w === "machine"), `${w}.${l}`); };
  for (const [k, v] of Object.entries(G)) (Array.isArray(v) ? v : [v]).forEach((x, i) => check(x, Array.isArray(v) ? `${k}[${i}]` : k));
  for (const [k, v] of Object.entries(GROUPS)) check(v, `GROUPS.${k}`);
  check(READ_GUIDE, "READ_GUIDE"); check(ALL_GUIDES, "ALL_GUIDES");
  for (const [k, v] of Object.entries(G)) if (!Array.isArray(v)) {
    const want = [...(v.en.match(/\{\w+\}/g) || [])].sort().join();
    for (const l of GUIDE_LANGS) assert.equal([...(v[l].match(/\{\w+\}/g) || [])].sort().join(), want, `${k}.${l} placeholders`);
  }
});

test("slugs and URLs", () => {
  for (const d of DRUGS) {
    assert.ok(!RESERVED.has(d.id), `${d.id} clashes with a reserved path`);
    assert.equal(guideUrl("bn", d.id), `/meds/${d.id}/`);
    assert.equal(guideUrl("en", d.id), `/meds/en/${d.id}/`);
  }
  assert.equal(guideUrl("bn"), "/meds/guide/");
  assert.equal(guideUrl("tr"), "/meds/tr/guide/");
});

test("pages are generated with canonical, hreflang, sections and structured data", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "meds-guide-"));
  const OUT = path.join(out, "meds");
  const { urls, ids: built } = buildGuide({ root: ROOT, out: OUT, drugs: DRUGS });
  assert.equal(built.length, DRUGS.length);
  assert.equal(new Set(urls).size, urls.length, "duplicate URLs");
  assert.equal(urls.length, DRUGS.length * GUIDE_LANGS.length + GUIDE_LANGS.length);
  const read = (u) => fs.readFileSync(path.join(out, u, "index.html"), "utf8");
  for (const d of DRUGS) for (const l of GUIDE_LANGS) {
    const u = guideUrl(l, d.id), html = read(u);
    assert.match(html, new RegExp(`<html lang="${l}"`));
    assert.ok(html.includes(`<link rel="canonical" href="https://tapatomy.pages.dev${u}">`), `${u} canonical`);
    for (const x of GUIDE_LANGS) assert.ok(html.includes(`hreflang="${x}" href="https://tapatomy.pages.dev${guideUrl(x, d.id)}"`), `${u} hreflang ${x}`);
    assert.ok(html.includes(`hreflang="x-default" href="https://tapatomy.pages.dev${guideUrl("en", d.id)}"`), `${u} x-default`);
    for (const s of ["what", "take", "dose", "se", "avoid", "preg", "organ", "ix", "missed", "store"]) assert.ok(html.includes(`id="${s}"`), `${u} section ${s}`);
    assert.ok(html.includes(G.safety[l].replace(/&/g, "&amp;").replace(/'/g, "'").slice(0, 12)) || l === "bn", `${u} safety`);
    assert.ok(html.includes('class="urgent"'), `${u} red flags`);
    assert.ok(html.includes("https://buymeacoffee.com/njmsaikat") && html.includes('href="/about/"') && !/github\.com/.test(html), `${u} footer`);
    assert.ok(html.includes('href="/palette.css"'), `${u} palette`);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    const faq = ld["@graph"].find((x) => x["@type"] === "FAQPage");
    assert.ok(faq.mainEntity.length >= 4, `${u} FAQ`);
    assert.equal(ld["@graph"][0].about["@type"], "Drug");
    assert.ok(!/<script[^>]+src=/.test(html), `${u} loads no script file`);
    assert.ok(html.length < 40000, `${u} is ${html.length} bytes`);
    const desc = html.match(/<meta name="description" content="([^"]*)"/)[1];
    assert.ok(desc.length > 50, `${u} description`);
  }
  const bn = read("/meds/paracetamol/");
  assert.match(bn, /এর কাজ কি/);
  assert.match(bn, /খাওয়ার নিয়ম/);
  assert.match(bn, /পার্শ্বপ্রতিক্রিয়া/);
  assert.match(bn, /গর্ভাবস্থায়/);
  assert.match(bn, /er kaj ki/);
  for (const l of GUIDE_LANGS) {
    const ix = read(guideUrl(l));
    for (const d of DRUGS) assert.ok(ix.includes(`href="${guideUrl(l, d.id)}"`), `${l} index lists ${d.id}`);
    assert.ok(ix.includes('id="q"'), `${l} index search`);
  }
  fs.rmSync(out, { recursive: true, force: true });
});
