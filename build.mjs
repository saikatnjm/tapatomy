// Build Tapatomy into dist/:
//   - bundle src/app.js (tree-shaken Three.js + meshopt decoder)
//   - copy public/
//   - generate one indexable page per structure (/a/<slug>/), per topic (/<slug>/), indexes (/a/, /topics/), sitemap.xml, robots.txt
//   - stamp the service worker with a content-hash version (a new version waits for the user's OK)
//
// node build.mjs            production build
// node build.mjs --serve    dev server with rebuild on change (no service worker)
// node build.mjs --preview  production build served on :5178 (to test offline + updates)
import * as esbuild from "esbuild";
import fs from "node:fs";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";

const SITE = "https://tapatomy.pages.dev";
const serve = process.argv.includes("--serve");
const preview = process.argv.includes("--preview");
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));

fs.rmSync("dist", { recursive: true, force: true });
fs.cpSync("public", "dist", { recursive: true });
// clinical calculators (calc/, own build) served at /calc/
execFileSync(process.execPath, ["calc/build.mjs"], { stdio: "inherit" });
fs.cpSync("calc/dist/calc", "dist/calc", { recursive: true });
// open medical repos directory (repos/, own build) served at /repos/
execFileSync(process.execPath, ["repos/build.mjs"], { stdio: "inherit" });
fs.cpSync("repos/dist/repos", "dist/repos", { recursive: true });
// private DICOM scan viewer (scan/, own build) served at /scan/
execFileSync(process.execPath, ["scan/build.mjs"], { stdio: "inherit" });
fs.cpSync("scan/dist/scan", "dist/scan", { recursive: true });
// ECG trainer (ecg/, own build, 200 LUDB records) served at /ecg/
execFileSync(process.execPath, ["ecg/build.mjs"], { stdio: "inherit" });
fs.cpSync("ecg/dist/ecg", "dist/ecg", { recursive: true });
// medicine strip scanner (meds/, own build; OCR is lazy-loaded from /meds/ocr/) served at /meds/
execFileSync(process.execPath, ["meds/build.mjs"], { stdio: "inherit" });
fs.cpSync("meds/dist/meds", "dist/meds", { recursive: true });
// children's vaccine schedule (vaccines/, own build) served at /vaccines/ (Bangla) and /vaccines/<lang>/
execFileSync(process.execPath, ["vaccines/build.mjs"], { stdio: "inherit" });
fs.cpSync("vaccines/dist/vaccines", "dist/vaccines", { recursive: true });
// wound area + burn %TBSA (wound/, own build) served at /wound/
execFileSync(process.execPath, ["wound/build.mjs"], { stdio: "inherit" });
fs.cpSync("wound/dist/wound", "dist/wound", { recursive: true });
// lab report explainer (labs/, own build) served at /labs/ and /labs/<lang>/
execFileSync(process.execPath, ["labs/build.mjs"], { stdio: "inherit" });
fs.cpSync("labs/dist/labs", "dist/labs", { recursive: true });

/** Everyday names: content/lay-names.json plus the female structures' entries in content/female.json. */
function layNames() {
  const lay = fs.existsSync("content/lay-names.json") ? JSON.parse(fs.readFileSync("content/lay-names.json", "utf8")) : {};
  const fem = fs.existsSync("content/female.json") ? JSON.parse(fs.readFileSync("content/female.json", "utf8")) : {};
  for (const [n, v] of Object.entries(fem)) if (!n.startsWith("_") && v.lay) lay[n] = { lay: v.lay, plain: v.plain };
  return lay;
}

// corrections to the exported 3D data (wrong regions, nerve supply, names): content/data-fixes.json
{
  const man = JSON.parse(fs.readFileSync("public/data/body.json", "utf8"));
  const fixes = JSON.parse(fs.readFileSync("content/data-fixes.json", "utf8"));
  const byN = new Map(man.structures.map((s) => [s.name, s]));
  const renamed = new Map();
  for (const [n, f] of Object.entries(fixes)) {
    if (n.startsWith("_")) continue;
    const s = byN.get(n);
    if (!s) { console.warn("data-fixes: unknown structure", n); continue; }
    if (f.region) s.region = f.region;
    if (f.nerves) { if (f.nerves.length) s.nerves = f.nerves; else delete s.nerves; }
    if (f.name) { renamed.set(s.name, f.name); s.name = f.name; }
  }
  for (const s of man.structures) {
    if (s.group) s.group = s.group.map((g) => renamed.get(g) || g);
    if (s.nerves) s.nerves = s.nerves.map((g) => renamed.get(g) || g);
  }
  fs.writeFileSync("dist/data/body.json", JSON.stringify(man));
  // "def": null drops a definition that described the wrong structure
  const drop = Object.entries(fixes).filter(([n, f]) => f.def === null && byN.has(n)).map(([n]) => String(byN.get(n).id));
  if (drop.length) {
    const defs = JSON.parse(zlib.gunzipSync(fs.readFileSync("dist/data/defs.json.gz")).toString("utf8"));
    for (const id of drop) delete defs[id];
    fs.writeFileSync("dist/data/defs.json.gz", zlib.gzipSync(JSON.stringify(defs), { level: 9 }));
  }
}

const options = {
  entryPoints: ["src/app.js"],
  bundle: true,
  format: "esm",
  target: ["es2020"],
  minify: !serve,
  sourcemap: serve,
  outfile: "dist/app.js",
  legalComments: "eof",
  logLevel: serve ? "info" : "warning",
  define: { __DEV__: JSON.stringify(serve), __VERSION__: JSON.stringify(pkg.version) },
};

// ---------- pages ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (n) => n.toLowerCase().replace(/[()]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const LAYER = { bone: "Bone", muscle: "Muscle", organ: "Organ", brain: "Brain & senses", artery: "Artery", vein: "Vein", nerve: "Nerve", skin: "Surface region" };
const LAYER_PLURAL = { bone: "Bones", muscle: "Muscles", organ: "Organs", brain: "Brain, eye & ear", artery: "Arteries", vein: "Veins", nerve: "Nerves", skin: "Surface regions" };
const COLOR = { skin: "#d9a58a", muscle: "#c0544b", organ: "#c98a6b", brain: "#e8b3b8", artery: "#e04343", vein: "#4f74d9", nerve: "#e6b800", bone: "#c9b48c" };
const REGION = { head_neck: "Head & neck", thorax: "Thorax", abdomen_pelvis: "Abdomen & pelvis", upper_limb: "Upper limb", lower_limb: "Lower limb" };
const KIND = { injury: "Nerve injury", procedure: "Procedure anatomy", region: "Region & contents", list: "Exam list" };
const KIND_PLURAL = { injury: "Nerve injuries", procedure: "Procedure anatomy", region: "Regions, spaces & systems", list: "Exam lists" };
const FOOT = `<footer class="foot"><span class="muted small">For learning only. Not for diagnosis.</span><span class="links"><a href="/topics/">Topics</a><a href="/a/">All structures</a><a href="/about/">About</a><a href="https://buymeacoffee.com/njmsaikat">☕ Buy me a coffee</a></span></footer>`;

function titleFor(s) {
  const what = {
    nerve: "3D course, branches & muscles supplied",
    muscle: "3D anatomy & nerve supply",
    organ: "3D anatomy, position & relations",
    brain: "3D anatomy",
    artery: "3D course & branches",
    vein: "3D course & drainage",
    bone: "3D bone anatomy",
    skin: "surface anatomy in 3D",
  }[s.layer];
  return `${s.name}: ${what} | Tapatomy`;
}

/** Topic pages are written by hand (content/*.json); names must match the 3D model. */
function loadTopics(byName) {
  const topics = [];
  for (const f of fs.existsSync("content") ? fs.readdirSync("content").filter((f) => /^topics-.*\.json$/.test(f) && f !== "topics-plain.json").sort() : []) {
    for (const t of JSON.parse(fs.readFileSync(`content/${f}`, "utf8"))) {
      for (const k of ["highlight", "affected", "context"]) {
        const ok = (t[k] || []).filter((n) => byName.has(n));
        const bad = (t[k] || []).filter((n) => !byName.has(n));
        if (bad.length) console.warn(`topic ${t.slug}: unknown ${k} ${bad.join(", ")}`);
        t[k] = ok;
      }
      topics.push(t);
    }
  }
  const slugs = new Set(topics.map((t) => t.slug));
  for (const t of topics) t.related = (t.related || []).filter((r) => slugs.has(r) && r !== t.slug);
  return topics;
}

const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

function shell(tpl, { title, desc, canon, head, info, topic }) {
  // function replacers: "$&" or "$'" inside content must not be treated as patterns
  let html = tpl
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${esc(desc)}">`)
    .replace("<!--HEAD-->", () => `<link rel="canonical" href="${canon}">
<meta property="og:title" content="${esc(title.replace(/ \| Tapatomy$/, ""))}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canon}">
<meta property="og:type" content="article">
${head || ""}`);
  if (info) html = html.replace(/<!--INFO-->[\s\S]*<!--\/INFO-->/, () => info);
  if (topic) html = html.replace("<!--TOPIC-->", () => topic);
  return html;
}

function buildPages() {
  const tpl = fs.readFileSync("public/index.html", "utf8");
  const PLAIN = fs.existsSync("content/topics-plain.json") ? JSON.parse(fs.readFileSync("content/topics-plain.json", "utf8")) : {};
  const man = JSON.parse(fs.readFileSync("dist/data/body.json", "utf8"));
  const defs = JSON.parse(zlib.gunzipSync(fs.readFileSync("dist/data/defs.json.gz")).toString("utf8"));
  const list = man.structures;
  const seen = new Map();
  for (const s of list) {
    s.slug = slugify(s.name);
    if (!s.slug) throw new Error(`structure ${s.id} "${s.name}" has no usable slug`);
    const n = seen.get(s.slug) || 0;
    seen.set(s.slug, n + 1);
    if (n) s.slug += `-${s.layer}`;
  }
  const byName = new Map(list.map((s) => [s.name, s]));
  const LAYN = layNames();
  const layOf = (s) => { const v = LAYN[s.name]; return v && v.lay && v.plain && v.lay.toLowerCase() !== s.name.toLowerCase() ? v : null; };
  const suppliedBy = new Map();
  for (const s of list) for (const n of s.nerves || []) (suppliedBy.get(n) || suppliedBy.set(n, []).get(n)).push(s);
  const children = new Map();
  for (const s of list) if (s.group && s.group[0]) (children.get(s.group[0]) || children.set(s.group[0], []).get(s.group[0])).push(s);
  const link = (s) => `<a href="/a/${s.slug}/">${esc(s.name)}</a>`;
  const topics = loadTopics(byName);
  const topicsOf = new Map();
  for (const t of topics) for (const n of [...t.highlight, ...t.affected]) (topicsOf.get(n) || topicsOf.set(n, []).get(n)).push(t);
  const tlink = (t) => `<a class="tchip" href="/${t.slug}/">${esc(t.h1)}</a>`;

  const urls = [`${SITE}/`, `${SITE}/a/`, `${SITE}/topics/`];
  for (const u of fs.readFileSync("calc/dist/calc/urls.txt", "utf8").split("\n").filter(Boolean)) urls.push(`${SITE}${u}`);
  for (const u of fs.readFileSync("repos/dist/repos/urls.txt", "utf8").split("\n").filter(Boolean)) urls.push(`${SITE}${u}`);
  for (const u of fs.readFileSync("scan/dist/scan/urls.txt", "utf8").split("\n").filter(Boolean)) urls.push(`${SITE}${u}`);
  for (const u of fs.readFileSync("ecg/dist/ecg/urls.txt", "utf8").split("\n").filter(Boolean)) urls.push(`${SITE}${u}`);
  for (const u of fs.readFileSync("meds/dist/meds/urls.txt", "utf8").split("\n").filter(Boolean)) urls.push(`${SITE}${u}`);
  for (const f of ["vaccines/dist/vaccines/urls.txt", "wound/dist/wound/urls.txt", "labs/dist/labs/urls.txt"])
    for (const u of fs.readFileSync(f, "utf8").split("\n").filter(Boolean)) urls.push(u.startsWith("http") ? u : `${SITE}${u}`);
  // ---- one page per structure ----
  for (const s of list) {
    const d = defs[s.id];
    const L = layOf(s);
    const desc = L ? `${s.name} (${L.lay.toLowerCase()}) in 3D. ${L.plain}`.slice(0, 158).replace(/\s+\S*$/, "") + "…" : d ? d.t.slice(0, 155).replace(/\s+\S*$/, "") + "…" : `${s.name} in interactive 3D: tap, rotate and test yourself. Free, works on any phone.`;
    const canon = `${SITE}/a/${s.slug}/`;
    urls.push(canon);
    const group = (s.group || []).filter((x) => !/system|Bonus|^Regions of human/i.test(x)).slice(0, 2);
    const chips = [];
    if (s.nerves) chips.push(`<b>Nerve supply:</b>`, ...s.nerves.map((n) => (byName.get(n) ? link(byName.get(n)) : `<span>${esc(n)}</span>`)));
    if (suppliedBy.get(s.name)) chips.push(`<b>Supplies:</b>`, ...suppliedBy.get(s.name).map(link));
    const kids = (children.get(s.name) || []).slice(0, 12);
    const related = kids.length ? kids : list.filter((x) => x !== s && x.layer === s.layer && (x.group || [])[0] === (s.group || [])[0]).slice(0, 8);
    const tps = topicsOf.get(s.name) || [];
    const parent = group[0] && byName.get(group[0]);
    const info = `<div id="info" class="card info" data-ssr="${s.id}">
    <button id="info-close" class="x" aria-label="Close">×</button>
    <div id="info-layer" class="pill"><i style="--c:${COLOR[s.layer]}"></i>${LAYER[s.layer]} · ${REGION[s.region] || ""}</div>
    <h1 id="info-name">${esc(s.name)}</h1>
    <p id="info-group" class="muted">${group.length ? "Part of: " + (parent ? link(parent) + (group[1] ? " › " + esc(group[1]) : "") : esc(group.join(" › "))) : ""}</p>
    <div id="info-supply" class="supply">${chips.join(" ")}</div>
    ${L ? `<p class="muted small">Everyday name: <b>${esc(L.lay)}</b>. ${esc(L.plain)}</p>` : ""}
    <p id="info-def" class="def">${d ? esc(d.t) + (d.u ? ` <a href="${esc(d.u)}" target="_blank" rel="noopener">Read more on Wikipedia ↗</a>` : "") : ""}</p>
    <nav id="info-topics" class="related">${tps.length ? "<b>Clinical:</b> " + tps.map(tlink).join(" ") : ""}</nav>
    <nav id="info-related" class="related">${related.length ? `<b>${kids.length ? "Includes" : "Related"}:</b> ` + related.map(link).join(" ") : ""}</nav>
    <div class="row"><button id="btn-isolate" class="ghost-btn">Isolate</button></div>
  </div>`;
    const crumbs = ld({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Tapatomy", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: `${REGION[s.region] || "Body"} structures`, item: `${SITE}/a/#${s.region}` },
      { "@type": "ListItem", position: 3, name: s.name, item: canon }] });
    const html = shell(tpl, { title: titleFor(L && !s.name.toLowerCase().includes(L.lay.toLowerCase()) ? { ...s, name: `${s.name} (${L.lay})` } : s), desc, canon, info, head: `<script>window.__START=${JSON.stringify(s.slug).replace(/</g, "\\u003c")}</script>${crumbs}` });
    fs.mkdirSync(`dist/a/${s.slug}`, { recursive: true });
    fs.writeFileSync(`dist/a/${s.slug}/index.html`, html);
  }

  // ---- one page per clinical / exam topic ----
  for (const t of topics) {
    const canon = `${SITE}/${t.slug}/`;
    urls.push(canon);
    const names = (arr) => arr.map((n) => `<li><a href="/a/${byName.get(n).slug}/" data-sel="${byName.get(n).id}">${esc(n)}</a></li>`).join("");
    const legend = [
      t.highlight.length ? `<span class="lg hi">${t.kind === "injury" ? "Injured nerve" : "Highlighted"}</span>` : "",
      t.affected.length ? `<span class="lg bad">${t.kind === "injury" ? "Weak or paralysed" : "At risk"}</span>` : "",
    ].join("");
    const faqLd = ((t.faq || []).length ? ld({
      "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: t.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    }) : "") + ld({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Tapatomy", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Topics", item: `${SITE}/topics/` },
      { "@type": "ListItem", position: 3, name: t.h1, item: canon }] });
    const P = PLAIN[t.slug];
    const plainHtml = P ? `<section class="plain" lang="en">
    <h2>${esc(P.title)}</h2>
    <p>${esc(P.summary)}</p>
    <ul>${(P.points || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <button type="button" class="linkish show-tech" data-i18n="showTech">Show the medical details</button>
    </section>` : "";
    const article = `<article id="topic" class="card topic${P ? " has-plain" : ""}" data-slug="${t.slug}">
    <button id="topic-toggle" class="sheet-handle" aria-label="Expand or collapse"><span></span></button>
    <div class="pill">${esc(KIND[t.kind] || "Topic")} · ${esc(REGION[t.region] || "")}</div>
    <h1>${esc(t.h1)}</h1>
    ${t.bn ? `<p class="bn" lang="bn">${esc(t.bn.h1)}</p>` : ""}
    ${plainHtml}
    <p class="lead">${esc(t.summary)}</p>
    <div class="legend">${legend}</div>
    <div class="topic-body">
    ${t.highlight.length ? `<h2>${t.kind === "injury" ? "Nerve" : "In 3D"}</h2><ul class="names hi">${names(t.highlight)}</ul>` : ""}
    ${t.affected.length ? `<h2>${t.kind === "injury" ? "Muscles affected" : "Structures at risk"}</h2><ul class="names bad">${names(t.affected)}</ul>` : ""}
    ${(t.sections || []).map((sec) => `<h2>${esc(sec.h)}</h2><ul>${(sec.items || []).map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`).join("\n")}
    ${t.mnemonic ? `<div class="mnemonic"><b>Mnemonic</b> ${esc(t.mnemonic)}</div>` : ""}
    ${(t.faq || []).length ? `<h2>Questions students ask</h2>${t.faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}` : ""}
    ${t.related.length ? `<h2>Related topics</h2><nav class="related">${t.related.map((r) => tlink(topics.find((x) => x.slug === r))).join(" ")}</nav>` : ""}
    <p class="muted small">For learning only. Not medical advice or a procedural guide.</p>
    </div>
  </article>`;
    const data = { slug: t.slug, region: t.region, kind: t.kind,
      hi: t.highlight.map((n) => byName.get(n).id), bad: t.affected.map((n) => byName.get(n).id), ctx: t.context.map((n) => byName.get(n).id) };
    const html = shell(tpl, { title: `${t.title} | Tapatomy`.replace(/ \| Tapatomy \| Tapatomy$/, " | Tapatomy"), desc: t.description, canon,
      topic: article, head: `<script>window.__TOPIC=${JSON.stringify(data).replace(/</g, "\\u003c")}</script>${faqLd}` });
    fs.mkdirSync(`dist/${t.slug}`, { recursive: true });
    fs.writeFileSync(`dist/${t.slug}/index.html`, html);
  }
  // everyday names + one-line plain explanations for Simple mode: { id: [everyday name, plain text] }
  const LAY = layNames();
  const lay = {};
  for (const [n, v] of Object.entries(LAY)) {
    if (!byName.has(n)) console.warn("lay-names: unknown structure", n);
    else if (!v || typeof v.lay !== "string" || typeof v.plain !== "string" || !v.lay.trim()) console.warn("lay-names: incomplete entry", n);
    else lay[byName.get(n).id] = [v.lay.trim(), v.plain.trim()];
  }
  fs.writeFileSync("dist/data/lay.json", JSON.stringify(lay));
  // small list for in-app search
  fs.writeFileSync("dist/data/topics.json", JSON.stringify(topics.map((t) => ({ s: t.slug, n: t.h1, b: t.bn ? t.bn.h1 : "", k: t.kind, i: [...t.highlight, ...t.affected].map((n) => byName.get(n).id) }))));

  const page = (title, desc, canon, h1, intro, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canon}"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css">
<script>(function(){var t=localStorage.getItem("theme")||"system";document.documentElement.dataset.theme=t;var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;})();</script></head>
<body class="index"><header class="top"><a class="brand" href="/"><span class="dot"></span>Tapatomy</a><nav class="toplinks"><a href="/topics/">Topics</a><a href="/a/">All structures</a></nav></header>
<main class="index-main"><h1>${h1}</h1><p class="muted">${intro}</p>${body}</main>${FOOT}</body></html>`;

  // ---- /a/: every structure, by region then layer ----
  const regionSections = Object.entries(REGION).map(([r, rn]) => {
    const layers = Object.keys(LAYER).map((l) => {
      const items = list.filter((s) => s.region === r && s.layer === l).sort((a, b) => a.name.localeCompare(b.name));
      if (!items.length) return "";
      return `<details${l === "nerve" || l === "muscle" ? " open" : ""}><summary><i style="--c:${COLOR[l]}"></i>${LAYER_PLURAL[l]} <small>${items.length}</small></summary><ul>${items.map((s) => `<li>${link(s)}</li>`).join("")}</ul></details>`;
    }).join("");
    return `<section id="${r}"><h2>${rn}</h2>${layers}</section>`;
  });
  fs.mkdirSync("dist/a", { recursive: true });
  fs.writeFileSync("dist/a/index.html", page(
    `All ${list.length} structures of the human body in 3D | Tapatomy`,
    `Every structure of the human body in interactive 3D: nerves, muscles, organs, arteries, veins and bones, by region. Free, light, works on any phone.`,
    `${SITE}/a/`, `Human body in 3D: all ${list.length} structures`,
    `Grouped by body region. Open any one to see it in 3D, follow its course and check its nerve supply. Jump to: ${Object.entries(REGION).map(([r, n]) => `<a href="#${r}">${n}</a>`).join(" · ")}`,
    regionSections.join("")));

  // ---- /topics/: clinical and exam topics ----
  const kinds = Object.entries(KIND).map(([k, kn]) => {
    const items = topics.filter((t) => t.kind === k);
    if (!items.length) return "";
    return `<section><h2>${KIND_PLURAL[k]} <small>${items.length}</small></h2><ul class="topic-list">${items.map((t) => `<li><a href="/${t.slug}/"><b>${esc(t.h1)}</b><span>${esc(t.summary.split(/(?<=\.)\s/)[0])}</span></a></li>`).join("")}</ul></section>`;
  });
  fs.mkdirSync("dist/topics", { recursive: true });
  fs.writeFileSync("dist/topics/index.html", page(
    "Clinical anatomy topics in 3D: nerve injuries, exam lists, procedures | Tapatomy",
    "Wrist drop, claw hand, brachial plexus, cranial nerves, circle of Willis, IM injection sites and more, each shown on a 3D body. Free for MBBS students.",
    `${SITE}/topics/`, "Clinical & exam topics in 3D",
    "Each topic opens the 3D body with the right structures lit up: the injured nerve, the paralysed muscles, the contents of a space. Short notes, mnemonics and the questions examiners ask.",
    kinds.join("")));

  // ---- /about/: everything about the project (credits, licences, open source) lives here, not on the main screen ----
  const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
  fs.mkdirSync("dist/about", { recursive: true });
  fs.writeFileSync("dist/about/index.html", page(
    "About Tapatomy: free open-source 3D anatomy, credits and licences",
    "Tapatomy is a free, open-source 3D anatomy atlas for students, doctors and everyone. Where the 3D models and texts come from, and their licences.",
    `${SITE}/about/`, "About Tapatomy",
    "A free, light 3D atlas of the whole human body for medical students, doctors and everyone curious. It works on any phone, offline after the first visit, with no account and no ads.",
    `<section><h2>For learning only</h2><p>Tapatomy is a study aid. It is not for diagnosis or treatment. If something looks wrong, please ${ext("https://github.com/saikatnjm/tapatomy/issues/new?template=content-error.yml", "tell us")} and every report is checked against a textbook source.</p></section>
<section><h2>The body models</h2><p>The skeleton, muscles, organs, brain, vessels, nerves and skin are the ${ext("https://github.com/Z-Anatomy/Models-of-human-anatomy", "Z-Anatomy")} model of an adult man. The female body adds breasts, uterus, cervix, uterine tubes, ovaries and bladder from the ${ext("https://humanatlas.io", "HuBMAP Human Reference Atlas")}, fitted to the same skeleton; its bones, muscles, nerves and vessels stay those of the male model.</p></section>
<section><h2>Credits and licences</h2><ul>
<li>3D anatomy: ${ext("https://github.com/Z-Anatomy/Models-of-human-anatomy", "Z-Anatomy")}, ${ext("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0")}, based on ${ext("https://dbarchive.biosciencedbc.jp/en/bodyparts3d/", "BodyParts3D")} © DBCLS, ${ext("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}. Tapatomy's processed 3D data is shared under CC BY-SA 4.0.</li>
<li>Female organs: ${ext("https://humanatlas.io", "HuBMAP Human Reference Atlas")} (NIH Common Fund HuBMAP), ${ext("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}.</li>
<li>Definitions: Wikipedia via Z-Anatomy, ${ext("https://creativecommons.org/licenses/by-sa/3.0/", "CC BY-SA 3.0")}; each structure page links to its article.</li>
<li>Topics and plain-language texts: written for Tapatomy and fact-checked, CC BY-SA 4.0.</li>
<li>ECG trainer: ${ext("https://physionet.org/content/ludb/1.0.1/", "LUDB")} (Kalyakulina et al., IEEE Access 2020) via PhysioNet, ${ext("https://opendatacommons.org/licenses/by/1-0/", "ODC-By 1.0")}.</li>
<li>Medicine scanner cards: written for Tapatomy and fact-checked, CC BY 4.0. Generic names only; no brand list is used.</li>
<li>Vaccine schedule: Bangladesh EPI as reported to the ${ext("https://immunizationdata.who.int/global/wiise-detail-page/vaccination-schedule-for-bangladesh?ISO_3_CODE=BGD&TARGETPOP_GENERAL=", "WHO Immunization Data portal")}, ${ext("https://www.who.int/bangladesh/about-us/publications/i/item/bangladesh-epi-factsheet-2024", "WHO Bangladesh EPI factsheet 2024")}, the DGHS typhoid-vaccine directive of July 2026 (${ext("https://www.dhakatribune.com/bangladesh/health/415247/govt-to-add-typhoid-vaccine-to-epi-from-1-august", "news report")}), ${ext("https://www.gavi.org/vaccineswork/national-hpv-vaccine-programme-goes-routine-bangladesh-can-boast-93-coverage-rate", "Gavi")} (HPV) and ${ext("https://www.who.int/publications/m/item/table-1-who-recommendations-for-routine-immunization", "WHO routine immunization tables")}.</li>
<li>Lab report explainer: WHO haemoglobin (2024) and ferritin (2020) cut-offs, WHO/IDF and WHO HbA1c diabetes criteria, ADA Standards of Care 2025, KDIGO 2024 and CKD-EPI 2021, NCEP ATP III, ESC/EAS 2019, ACG 2017 liver chemistries, NICE NG145 and ATA 2017 thyroid, UK Kidney Association hyperkalaemia, European hyponatraemia guideline 2014, ACR 2020 gout, IOM 2011 and Endocrine Society 2024 vitamin D, Miller 1983 (ESR), European urinalysis guidelines 2000, WHO 2013 hyperglycaemia in pregnancy, WHO dengue guidance (2009, 2012, 2025), DGHS Bangladesh dengue guideline (5th ed. 2025), CDC dengue testing.</li>
<li>Wound and burn measure: Lund and Browder chart (Lund and Browder, Surg Gynecol Obstet 1944), American Burn Association referral guidelines, Rogers et al. 2010 (${ext("https://pubmed.ncbi.nlm.nih.gov/20663440", "length × width overestimate")}); coin sizes from the ${ext("https://www.ecb.europa.eu/euro/coins/common/html/index.en.html", "ECB")}, ${ext("https://www.usmint.gov/learn/coins-and-medals/circulating-coins/coin-specifications", "US Mint")} and ${ext("https://www.royalmint.com/discover/uk-coins/coin-design-and-specifications/ten-pence-coin/", "Royal Mint")}; taka coins from coin catalogues.</li>
<li>Software: three.js, meshoptimizer, fflate, dicom-parser (MIT) and Tesseract.js (Apache-2.0).</li>
</ul></section>
<section><h2>Open source</h2><p>Tapatomy's code is free under the MIT licence. Anyone can read it, reuse it or help improve it on ${ext("https://github.com/saikatnjm/tapatomy", "GitHub")}. ${ext("https://github.com/saikatnjm/tapatomy", "⭐ Star the project")} if it helps you.</p>
<p>For developers: <a href="/repos/">Open medical repos</a>, free medical code and data projects checked for reuse.</p></section>
<section><h2>Support</h2><p>Tapatomy is free and has no ads. If you want to help keep it running: ${ext("https://buymeacoffee.com/njmsaikat", "☕ Buy me a coffee")}.</p></section>`));
  urls.push(`${SITE}/about/`);

  fs.writeFileSync("dist/index.html", tpl.replace("<!--HEAD-->", `<link rel="canonical" href="${SITE}/">`));
  const today = new Date().toISOString().slice(0, 10);
  fs.writeFileSync("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join("\n")}\n</urlset>\n`);
  fs.writeFileSync("dist/robots.txt", `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
  return `${list.length} structure + ${topics.length} topic pages`;
}

/** Data files get the data version in their names, so a cached manifest can never be paired with newer mesh files. */
function versionData() {
  const man = JSON.parse(fs.readFileSync("dist/data/body.json", "utf8"));
  const v = man.v;
  for (const f of fs.readdirSync("dist/data")) {
    const m = f.match(/^(mesh-[a-z]+(?:-[hu])?|tube|defs)(\.bin|\.json\.gz)$/);
    if (m) fs.renameSync(`dist/data/${f}`, `dist/data/${m[1]}.${v}${m[2]}`);
  }
  return v;
}

function stampServiceWorker(v) {
  // Core = what the first screen needs. Other layers (organs, brain, skin) and definitions are cached when first used.
  const core = ["/", "/app.js", "/style.css", "/palette.css", "/icon.svg", "/icon-192.png", "/manifest.webmanifest", "/data/body.json", "/data/topics.json", "/calc/", "/calc/calc.js", "/calc/calc.css", "/repos/", "/repos/repos.js", "/repos/repos.css", "/repos/repos.json", "/scan/", "/scan/scan.js", "/scan/scan.css", "/ecg/", "/ecg/ecg.js", "/ecg/photo.js", "/ecg/ecg.css", "/ecg/data/index.json", "/meds/", "/meds/meds.js", "/meds/meds.css", "/meds/data/drugs.json", "/meds/guide.css", "/vaccines/", "/vaccines/vaccines.js", "/vaccines/vaccines.css", "/wound/", "/wound/wound.js", "/wound/wound.css", "/labs/", "/labs/labs.js", "/labs/labs.css",
    `/data/mesh-bone.${v}.bin`, `/data/mesh-muscle.${v}.bin`, `/data/mesh-artery.${v}.bin`, `/data/mesh-vein.${v}.bin`, `/data/tube.${v}.bin`];
  // hash every built file: any content change (e.g. a corrected topic page) gives a new version and update prompt
  const h = crypto.createHash("sha256");
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).forEach((e) => {
    const f = `${d}/${e.name}`;
    if (e.isDirectory()) walk(f);
    else if (f !== "dist/sw.js") h.update(f).update(fs.readFileSync(f));
  });
  walk("dist");
  const version = `${pkg.version}-${h.digest("hex").slice(0, 8)}`;
  const sw = fs.readFileSync("dist/sw.js", "utf8").replace("__VERSION__", version).replace("__ASSETS__", JSON.stringify(core));
  fs.writeFileSync("dist/sw.js", sw);
  return version;
}

/** Every built page loads /analytics.js (Cloudflare Web Analytics, plus Google Analytics after consent; off on localhost). */
function addAnalytics() {
  const tag = '<script defer src="/analytics.js"></script>';
  let n = 0;
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const f = `${d}/${e.name}`;
    if (e.isDirectory()) return walk(f);
    if (!f.endsWith(".html")) return;
    const html = fs.readFileSync(f, "utf8");
    if (html.includes(tag) || !html.includes("</head>")) return;
    fs.writeFileSync(f, html.replace("</head>", () => `${tag}\n</head>`));
    n++;
  });
  walk("dist");
  return n;
}

const pages = buildPages();
const dataV = versionData();
console.log(`analytics tag on ${addAnalytics()} pages`);
if (serve) {
  fs.rmSync("dist/sw.js");
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: "dist", port: 5178 });
  console.log(`Dev server: http://localhost:${port} (${pages} pages)`);
} else {
  await esbuild.build(options);
  // extra UI languages: one small module each, fetched only when picked
  if (fs.existsSync("src/lang")) {
    const langs = fs.readdirSync("src/lang").filter((f) => /^[a-z]{2}\.js$/.test(f)).map((f) => `src/lang/${f}`);
    if (langs.length) await esbuild.build({ entryPoints: langs, outdir: "dist/lang", format: "esm", minify: true, target: ["es2020"], logLevel: "warning" });
  }
  const v = stampServiceWorker(dataV);
  const kb = (f) => (fs.statSync(f).size / 1024).toFixed(1) + " KB";
  console.log(`app.js ${kb("dist/app.js")} · ${pages} · sw ${v}`);
  if (preview) {
    const ctx = await esbuild.context({ entryPoints: [], write: false });
    const { port } = await ctx.serve({ servedir: "dist", port: 5178 });
    console.log(`Preview (production): http://localhost:${port}`);
  }
}
