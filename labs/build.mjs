// Build the Tapatomy lab report explainer into labs/dist/labs/ (served at /labs/ inside Tapatomy).
//   - bundle src/ui.js → labs.js (en + bn built in), copy labs.css, minify lang/<l>.json for es/pt/fr/ru/tr
//   - pre-render static pages for search engines and no-JS readers, in all 7 languages:
//       /labs/ (index), /labs/<panel>/, /labs/<test>/            English
//       /labs/<lang>/, /labs/<lang>/<panel>/, /labs/<lang>/<test>/  bn es pt fr ru tr
//     each with hreflang alternates, the cited sources and the live app mounted above the article
//   - urls.txt (for the sitemap)
// node labs/build.mjs            build
// node labs/build.mjs --serve    build + serve on :5198 (labs/dist for /labs/, public/ for the rest)
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LANGS, UI, PANEL_SEO, tr } from "./src/strings.js";
import { PANELS, TESTS, BAND, SOURCES, DENGUE, DENGUE_INFO, panelTests } from "./src/tests.js";
import { typical, rangeText, fmtIn } from "./src/engine.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, "dist", "labs");
const SITE = "https://tapatomy.pages.dev";
const L = Object.keys(LANGS);

fs.rmSync(path.join(ROOT, "dist"), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
await esbuild.build({
  entryPoints: [path.join(ROOT, "src/ui.js")], bundle: true, format: "esm", target: ["es2020"], minify: true, charset: "utf8",
  outfile: path.join(OUT, "labs.js"), legalComments: "eof", logLevel: "warning",
});
fs.copyFileSync(path.join(ROOT, "src/labs.css"), path.join(OUT, "labs.css"));
const DICTS = { en: {}, bn: {} };
fs.mkdirSync(path.join(OUT, "lang"), { recursive: true });
for (const l of L.filter((l) => l !== "en" && l !== "bn")) {
  const f = path.join(ROOT, "i18n", `${l}.json`);
  DICTS[l] = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  fs.writeFileSync(path.join(OUT, "lang", `${l}.json`), JSON.stringify(DICTS[l]));
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const BN = "০১২৩৪৫৬৭৮৯";
const urlOf = (l, id) => (l === "en" ? `/labs/${id ? `${id}/` : ""}` : `/labs/${l}/${id ? `${id}/` : ""}`);
const urls = [];

function page({ l, id, kind, title, desc, article, ld }) {
  const T = (o, v) => tr(o, l, DICTS[l], v);
  const url = urlOf(l, id);
  urls.push(url);
  const alts = L.map((x) => `<link rel="alternate" hreflang="${x}" href="${SITE}${urlOf(x, id)}">`).join("\n") + `\n<link rel="alternate" hreflang="x-default" href="${SITE}${urlOf("en", id)}">`;
  const html = `<!doctype html>
<html lang="${l}" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${url}">
${alts}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${url}">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script>document.documentElement.dataset.theme = localStorage.getItem("theme") || "system";var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;</script>
<link rel="stylesheet" href="/labs/labs.css">
<link rel="stylesheet" href="/palette.css">
<script type="module" src="/labs/labs.js"></script>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>
<body data-page="${kind}"${id ? ` data-id="${esc(id)}"` : ""} data-lang="${l}">
<header class="top"><a class="brand" href="/"><span class="dot"></span><span class="name">Tapatomy</span></a><a class="crumb" href="${urlOf(l)}">${esc(T(UI.section))}</a></header>
<main class="wrap">
<div id="app"><noscript><p>${esc(T(UI.typeValues))} (JavaScript)</p></noscript></div>
<article class="static" lang="${l}">
${article}
<p class="small muted">${esc(T(UI.notDx))}</p>
</article>
</main>
<footer class="foot"><p class="small muted">${esc(T(UI.notDx))} ${esc(T(UI.privacy))}</p>${T(UI.machine) ? `<p class="small muted">${esc(T(UI.machine))}</p>` : ""}<p class="links small"><a href="/">Tapatomy 3D</a><a href="/calc/">${esc(T(UI.calcs))}</a><a href="/about/">${esc(T(UI.about))}</a><a href="https://buymeacoffee.com/njmsaikat">☕ Buy me a coffee</a></p></footer>
</body>
</html>
`;
  const dir = path.join(OUT, url.replace(/^\/labs\//, ""));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
}

function sourcesHtml(T, keys) {
  return `<h2>${esc(T(UI.sources))}</h2><ol class="small">${keys.map((k) => SOURCES[k]).filter(Boolean).map((s) => `<li>${esc(s.text)} <a href="${esc(s.url)}" rel="noopener">${esc(s.url)}</a></li>`).join("")}</ol>`;
}

function rangesHtml(l, T, t) {
  if (t.kind === "qual") return `<h2>${esc(T(UI.results1))}</h2><ul>${t.options.map((o) => `<li>${esc(T(o.label))}</li>`).join("")}</ul>`;
  const m = typical(t, { sex: "m", age: 40 }), f = typical(t, { sex: "f", age: 40 });
  const same = JSON.stringify(m) === JSON.stringify(f);
  const rows = (same ? [["", m]] : [[T(UI.forMen), m], [T(UI.forWomen), f]]).filter(([, r]) => r);
  const nb = (s) => (l === "bn" ? String(s).replace(/[0-9]/g, (d) => BN[d]) : s);
  let html = "";
  if (rows.length) {
    html += `<h2>${esc(T(UI.typicalTable))}</h2><table><thead><tr>${same ? "" : "<th></th>"}${t.units.map((u) => `<th>${esc(u.u)}</th>`).join("")}</tr></thead><tbody>${
      rows.map(([lab, r]) => `<tr>${same ? "" : `<th>${esc(lab)}</th>`}${t.units.map((u, i) => `<td>${esc(nb(rangeText(t, r, i)))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  if (t.bands?.length) {
    const lim = (b, i) => (Number.isFinite(b.min) ? `≥ ${fmtIn(t, b.min, 0)}` : `< ${fmtIn(t, t.bands[i - 1].min, 0)}`);
    html += `<ul>${t.bands.map((b, i) => `<li><b>${esc(nb(`${lim(b, i)} ${t.units[0].u}`))}</b>: ${esc(T(BAND[b.key]))}</li>`).join("")}</ul>`;
  }
  return html;
}

function testArticle(l, t) {
  const T = (o, v) => tr(o, l, DICTS[l], v);
  const name = T(t.name);
  const panels = PANELS.filter((p) => t.panels.includes(p.id));
  return `<h1>${esc(T(UI.pgTest, { name }))}</h1>
${l !== "en" ? `<p class="alt">${esc(t.name.en)}</p>` : ""}
<p>${esc(T(t.what))}</p>
${rangesHtml(l, T, t)}
${t.low ? `<h2>${esc(T(UI.whyLow))}</h2><p>${esc(T(t.low))}</p>` : ""}
${t.high ? `<h2>${esc(T(UI.whyHigh))}</h2><p>${esc(T(t.high))}</p>` : ""}
${t.doctor ? `<h2>${esc(T(UI.doctor))}</h2><p>${esc(T(t.doctor))}</p>` : ""}
${t.note ? `<p class="small">${esc(T(t.note))}</p>` : ""}
${sourcesHtml(T, t.src)}
<p>${panels.map((p) => `<a href="${urlOf(l, p.id)}">${esc(T(p.name))}</a>`).join(" · ")} · <a href="${urlOf(l)}">${esc(T(UI.allTests))}</a></p>`;
}

function dengueHtml(l) {
  const T = (o, v) => tr(o, l, DICTS[l], v);
  const D = DENGUE_INFO;
  return `<h2>${esc(T(D.title))}</h2><p>${esc(T(D.timing))}</p>
<h3>${esc(T(UI.results1))}</h3><ul>${Object.values(DENGUE).map((d) => `<li>${esc(T(d.text))}</li>`).join("")}</ul>
<h3>${esc(T(D.warnTitle))}</h3><ul>${D.warn.map((x) => `<li>${esc(T(x))}</li>`).join("")}</ul>
<h3>${esc(T(D.childTitle))}</h3><ul>${D.child.map((x) => `<li>${esc(T(x))}</li>`).join("")}</ul>
<p>${esc(T(D.critical))}</p><p>${esc(T(D.care))}</p><p>${esc(T(D.highRisk))}</p><p>${esc(T(D.season))}</p>`;
}

function panelArticle(l, p) {
  const T = (o, v) => tr(o, l, DICTS[l], v);
  const ids = panelTests(p.id);
  const src = [...new Set(ids.flatMap((id) => TESTS.find((t) => t.id === id).src))];
  return `<h1>${esc(T(UI.pgPanel, { name: T(PANEL_SEO[p.id] || p.name) }))}</h1>
<p>${esc(T(UI.pgDesc))}</p>
<h2>${esc(T(UI.testsIn))}</h2>
<ul>${ids.map((id) => { const t = TESTS.find((x) => x.id === id); return `<li><a href="${urlOf(l, id)}">${esc(T(t.name))}</a> — ${esc(T(t.what))}</li>`; }).join("")}</ul>
${p.id === "dengue" ? dengueHtml(l) : ""}
${sourcesHtml(T, src)}
<p><a href="${urlOf(l)}">${esc(T(UI.allTests))}</a></p>`;
}

function indexArticle(l) {
  const T = (o, v) => tr(o, l, DICTS[l], v);
  return `<h1>${esc(T(UI.pgIndex))}</h1><p>${esc(T(UI.pgDesc))}</p>
${PANELS.map((p) => `<h2><a href="${urlOf(l, p.id)}">${esc(T(p.name))}</a></h2><ul class="tests">${panelTests(p.id).map((id) => `<li><a href="${urlOf(l, id)}">${esc(T(TESTS.find((t) => t.id === id).name))}</a></li>`).join("")}</ul>`).join("\n")}
<p class="small">${Object.entries(LANGS).map(([k, n]) => `<a href="${urlOf(k)}" hreflang="${k}">${esc(n)}</a>`).join(" · ")}</p>`;
}

const clip = (s, n = 155) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : s);
for (const l of L) {
  const T = (o, v) => tr(o, l, DICTS[l], v);
  const app = { "@context": "https://schema.org", "@type": "WebApplication", name: "Tapatomy lab report explainer", url: `${SITE}${urlOf(l)}`, applicationCategory: "HealthApplication", operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, inLanguage: l };
  page({ l, id: "", kind: "index", title: `${T(UI.pgIndex)} · Tapatomy`, desc: T(UI.pgDesc), article: indexArticle(l), ld: { ...app, description: T(UI.pgDesc) } });
  for (const p of PANELS) {
    const name = T(PANEL_SEO[p.id] || p.name);
    const title = `${T(UI.pgPanel, { name })}${l === "bn" ? ` (${(PANEL_SEO[p.id] || p.name).en} report in Bangla)` : ""} · Tapatomy`;
    page({ l, id: p.id, kind: "panel", title, desc: clip(`${T(UI.pgDesc)}`), article: panelArticle(l, p),
      ld: { "@context": "https://schema.org", "@type": "MedicalWebPage", name: title, inLanguage: l, about: { "@type": "MedicalTest", name: p.name.en }, lastReviewed: "2026-12-19" } });
  }
  for (const t of TESTS) {
    const name = T(t.name);
    const title = `${T(UI.pgTest, { name })}${l === "bn" ? ` | ${t.name.en} normal range in Bangla` : ""} · Tapatomy`;
    page({ l, id: t.id, kind: "test", title, desc: clip(`${T(t.what)} ${T(UI.pgDesc)}`), article: testArticle(l, t),
      ld: { "@context": "https://schema.org", "@type": "MedicalWebPage", name: title, inLanguage: l, lastReviewed: "2026-12-19",
        about: { "@type": "MedicalTest", name: t.name.en, description: t.what.en }, citation: t.src.map((k) => SOURCES[k]?.url).filter(Boolean) } });
  }
}
fs.writeFileSync(path.join(OUT, "urls.txt"), urls.join("\n") + "\n");
const kb = (f) => (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(1);
console.log(`labs: ${TESTS.length} tests, ${PANELS.length} panels, ${urls.length} pages → ${path.relative(process.cwd(), OUT)} (labs.js ${kb("labs.js")} KB, labs.css ${kb("labs.css")} KB)`);

if (process.argv.includes("--serve")) {
  const http = await import("node:http");
  const PUB = path.join(ROOT, "..", "public");
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/") { res.writeHead(302, { location: "/labs/" }); return res.end(); }
    if (p.endsWith("/")) p += "index.html";
    const base = p.startsWith("/labs/") ? path.join(ROOT, "dist") : PUB;
    const f = path.normalize(path.join(base, p));
    if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  }).listen(5198, () => console.log("serving http://localhost:5198/labs/"));
}
