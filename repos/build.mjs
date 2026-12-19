// Build Tapatomy "Open medical repos" into repos/dist/repos/ (served at /repos/ inside Tapatomy).
//   - bundle src/ui.js → repos.js, copy repos.css and data/repos.json
//   - pre-render the landing page in every language (/repos/ = English, /repos/<lang>/ for the rest, with hreflang)
//     and one page per repo (/repos/r/<owner>--<name>/) so search engines and no-JS readers get the content
// node repos/build.mjs            build
// node repos/build.mjs --serve    build + serve on :5192 for testing (with Tapatomy's public/ for icons)
// Refresh the data first with: node repos/tools/import.mjs
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LANGS, CATS, REUSE, REUSE_ORDER, UI, tr } from "./src/strings.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, "dist", "repos");
const SITE = "https://tapatomy.pages.dev";
const REPOS = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "repos.json"), "utf8"));

fs.rmSync(path.join(ROOT, "dist"), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
await esbuild.build({
  entryPoints: [path.join(ROOT, "src/ui.js")], bundle: true, format: "esm", target: ["es2020"], minify: true,
  outfile: path.join(OUT, "repos.js"), legalComments: "eof", logLevel: "warning",
});
fs.copyFileSync(path.join(ROOT, "src/repos.css"), path.join(OUT, "repos.css"));
fs.writeFileSync(path.join(OUT, "repos.json"), JSON.stringify(REPOS));

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const home = (l) => (l === "en" ? "/repos/" : `/repos/${l}/`);
const hreflang = () => Object.keys(LANGS).map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE}${home(l)}">`).join("\n") +
  `\n<link rel="alternate" hreflang="x-default" href="${SITE}/repos/">`;

function page({ url, lang = "en", title, desc, data, alt = "", body, jsonld }) {
  return `<!doctype html>
<html lang="${lang}" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${url}">
${alt}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${url}">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script>document.documentElement.dataset.theme = localStorage.getItem("theme") || "system";var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;</script>
<link rel="stylesheet" href="/repos/repos.css">
<link rel="stylesheet" href="/palette.css">
<script type="module" src="/repos/repos.js"></script>
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>` : ""}
</head>
<body ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(" ")}>
<main class="wrap static">
${body}
</main>
</body>
</html>
`;
}

const cats = Object.keys(CATS).filter((k) => REPOS.some((r) => r.cat === k));
const urls = [];

// landing page, one per language
for (const l of Object.keys(LANGS)) {
  const T = (o, v) => tr(o, l, v);
  const n = REPOS.length;
  const body = `<h1>${esc(T(UI.title))}</h1>
<p>${esc(T(UI.intro, { n }))}</p>
<p>${Object.entries(LANGS).map(([k, name]) => (k === l ? `<b>${esc(name)}</b>` : `<a href="${home(k)}" hreflang="${k}">${esc(name)}</a>`)).join(" · ")}</p>
<h2>${esc(T(UI.legend))}</h2>
<dl>${REUSE_ORDER.map((k) => `<dt>${esc(T(REUSE[k].label))}</dt><dd>${esc(T(REUSE[k].means))}</dd>`).join("")}</dl>
${cats.map((c) => `<h2>${CATS[c].icon} ${esc(T(CATS[c]))}</h2>
<ul>${REPOS.filter((r) => r.cat === c).map((r) => `<li><a href="/repos/r/${r.id}/">${esc(r.repo)}</a> (★ ${r.stars}, ${esc(T(REUSE[r.reuse].label))}) — <span lang="en">${esc(r.about)}</span></li>`).join("")}</ul>`).join("\n")}
<p><small>${esc(T(UI.disclaimer))}</small></p>`;
  const dir = path.join(OUT, l === "en" ? "" : l);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), page({
    url: home(l), lang: l, title: `${T(UI.section)}: ${n} · Tapatomy`, desc: T(UI.intro, { n }).slice(0, 300),
    data: { page: "home", ...(l === "en" ? {} : { lang: l }) }, alt: hreflang(), body,
    jsonld: { "@context": "https://schema.org", "@type": "CollectionPage", name: T(UI.section), description: T(UI.intro, { n }), url: SITE + home(l), inLanguage: l,
      isPartOf: { "@type": "WebSite", name: "Tapatomy", url: SITE + "/" } },
  }));
  urls.push(home(l));
}

// one page per repo (English; the script translates the interface into the saved language)
for (const r of REPOS) {
  const [owner, name] = r.repo.split("/");
  const reuse = REUSE[r.reuse];
  const same = REPOS.filter((x) => x.cat === r.cat && x.id !== r.id).slice(0, 6);
  const body = `<p><a href="/repos/">← ${esc(UI.all.en)}</a> · ${CATS[r.cat].icon} ${esc(CATS[r.cat].en)}</p>
<h1>${esc(owner)}/${esc(name)}</h1>
<p>${esc(r.about)}</p>
<p><a href="https://github.com/${esc(r.repo)}" rel="noopener">${esc(UI.open.en)}</a></p>
${r.used ? `<h2>${esc(UI.usedBy.en)}</h2><ul>${r.used.map((u) => `<li><a href="${esc(u.url)}">${esc(u.feature.en)}</a> — ${esc(u.what.en)}</li>`).join("")}</ul>` : ""}
<h2>${esc(UI.reuse.en)}</h2>
<p><b>${esc(reuse.label.en)}</b> — ${esc(reuse.means.en)}</p>
${r.note ? `<p>${esc(UI.note.en)}: ${esc(r.note)}</p>` : ""}
<table>
${r.stars ? `<tr><td>${esc(UI.stars.en)}</td><td>${r.stars}</td></tr>` : ""}
<tr><td>${esc(UI.updated.en)}</td><td>${esc(r.pushed)}</td></tr>
<tr><td>${esc(UI.licence.en)}</td><td>${esc(r.lic)}</td></tr>
${r.format ? `<tr><td>${esc(UI.format.en)}</td><td>${esc(r.format)}</td></tr>` : ""}
${r.mb ? `<tr><td>${esc(UI.size.en)}</td><td>${r.mb} MB</td></tr>` : ""}
${r.archived ? `<tr><td colspan="2">${esc(UI.archived.en)}</td></tr>` : ""}
</table>
${same.length ? `<h2>${esc(UI.more.en)}</h2><ul>${same.map((x) => `<li><a href="/repos/r/${x.id}/">${esc(x.repo)}</a> — ${esc(x.about)}</li>`).join("")}</ul>` : ""}`;
  const dir = path.join(OUT, "r", r.id);
  fs.mkdirSync(dir, { recursive: true });
  const url = `/repos/r/${r.id}/`;
  fs.writeFileSync(path.join(dir, "index.html"), page({
    url, title: `${r.repo}: ${r.about.slice(0, 70)} · Tapatomy`,
    desc: `${r.about} Licence: ${r.lic} (${reuse.label.en}).${r.stars ? ` ${r.stars} GitHub stars.` : ""}${r.used ? ` Used in Tapatomy: ${r.used.map((u) => u.feature.en).join(", ")}.` : ""}`.slice(0, 300),
    data: { page: "repo", repo: r.id }, body,
    jsonld: { "@context": "https://schema.org", "@type": "SoftwareSourceCode", name: r.repo, description: r.about, codeRepository: `https://github.com/${r.repo}`,
      ...(r.lic && !["none", "NOASSERTION"].includes(r.lic) ? { license: `https://spdx.org/licenses/${r.lic}.html` } : {}), url: SITE + url },
  }));
  urls.push(url);
}
fs.writeFileSync(path.join(OUT, "urls.txt"), urls.join("\n") + "\n");
console.log(`repos: ${REPOS.length} repos, ${Object.keys(LANGS).length} landing languages → ${path.relative(process.cwd(), OUT)}`);

if (process.argv.includes("--serve")) {
  const http = await import("node:http");
  const PUB = path.join(ROOT, "..", "public");
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const base = p.startsWith("/repos/") ? path.join(ROOT, "dist") : PUB;
    const f = path.normalize(path.join(base, p));
    if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  }).listen(5192, () => console.log("serving http://localhost:5192/repos/"));
}
