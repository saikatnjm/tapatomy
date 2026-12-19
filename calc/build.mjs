// Build Tapatomy Calculators into calc/dist/calc/ (served at /calc/ inside Tapatomy).
//   - bundle src/ui.js → calc.js, copy calc.css + WHO growth tables
//   - pre-render one page per calculator (title, description, formula, references) so search engines can index it
// node calc/build.mjs            build
// node calc/build.mjs --serve    build + serve calc/dist on :5191 for testing
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CALCS, CATS } from "./src/calcs.js";
import { GROWTH_META } from "./src/growth.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, "dist", "calc");
const SITE = "https://tapatomy.pages.dev";
const ALL = [...CALCS, GROWTH_META];

fs.rmSync(path.join(ROOT, "dist"), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
await esbuild.build({
  entryPoints: [path.join(ROOT, "src/ui.js")], bundle: true, format: "esm", target: ["es2020"], minify: true,
  outfile: path.join(OUT, "calc.js"), legalComments: "eof", logLevel: "warning",
});
fs.copyFileSync(path.join(ROOT, "src/calc.css"), path.join(OUT, "calc.css"));
fs.copyFileSync(path.join(ROOT, "data/who-growth.json"), path.join(OUT, "who-growth.json"));
// other-language dictionaries (en and bn are built into calc.js), minified
fs.mkdirSync(path.join(OUT, "lang"), { recursive: true });
for (const f of fs.readdirSync(path.join(ROOT, "i18n")).filter((f) => /^[a-z]{2}\.json$/.test(f)))
  fs.writeFileSync(path.join(OUT, "lang", f), JSON.stringify(JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", f), "utf8"))));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function page({ url, title, desc, calcId, body }) {
  return `<!doctype html>
<html lang="en" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script>document.documentElement.dataset.theme = localStorage.getItem("theme") || "system";var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;</script>
<link rel="stylesheet" href="/calc/calc.css">
<link rel="stylesheet" href="/palette.css">
<script type="module" src="/calc/calc.js"></script>
</head>
<body${calcId ? ` data-calc="${esc(calcId)}"` : ""}>
<main class="wrap static">
${body}
</main>
</body>
</html>
`;
}

const refsHtml = (c) => `<h2>How it's calculated</h2><p class="formula">${esc(c.formula)}</p><h2>References</h2><ol>${c.refs.map((r) => `<li>${esc(r.text)}${r.url ? ` <a href="${esc(r.url)}">${esc(r.url)}</a>` : ""}</li>`).join("")}</ol>`;

// list page
const listBody = `<h1>Clinical calculators</h1><p>Free offline clinical calculators in English, Bangla (বাংলা), Spanish, Portuguese, French, Russian and Turkish. Each one shows its formula and original reference.</p>
${Object.entries(CATS).map(([cat, name]) => {
  const items = ALL.filter((c) => c.cat === cat);
  return items.length ? `<h2>${esc(name.en)} · ${esc(name.bn)}</h2><ul>${items.map((c) => `<li><a href="/calc/${c.id}/">${esc(c.title.en)}</a> — ${esc(c.desc.en)}</li>`).join("")}</ul>` : "";
}).join("\n")}`;
fs.writeFileSync(path.join(OUT, "index.html"), page({ url: "/calc/", title: "Clinical calculators (eGFR, GCS, NEWS2, CURB-65, CHA₂DS₂-VASc, WHO growth) · Tapatomy", desc: `${ALL.length} free offline clinical calculators in 7 languages with formulas and original references: eGFR, GCS, NEWS2, CURB-65, CHA₂DS₂-VASc, MELD-Na, WHO child growth z-scores and more.`, body: listBody }));

for (const c of ALL) {
  const dir = path.join(OUT, c.id);
  fs.mkdirSync(dir, { recursive: true });
  const title = `${c.title.en} calculator · ${c.title.bn} · Tapatomy`;
  const body = `<p><a href="/calc/">← All calculators</a></p><h1>${esc(c.title.en)}</h1><p lang="bn">${esc(c.title.bn)}</p><p>${esc(c.desc.en)}</p><p lang="bn">${esc(c.desc.bn)}</p>${refsHtml(c)}<noscript><p>Turn on JavaScript to use the calculator.</p></noscript>`;
  fs.writeFileSync(path.join(dir, "index.html"), page({ url: `/calc/${c.id}/`, title, desc: `${c.desc.en} Free, offline, in 7 languages, with formula and references.`, calcId: c.id, body }));
}
fs.writeFileSync(path.join(OUT, "urls.txt"), ["/calc/", ...ALL.map((c) => `/calc/${c.id}/`)].join("\n") + "\n");
console.log(`calc: ${ALL.length} calculators → ${path.relative(process.cwd(), OUT)}`);

if (process.argv.includes("--serve")) {
  const http = await import("node:http");
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/") { res.writeHead(302, { location: "/calc/" }); return res.end(); }
    let f = path.join(ROOT, "dist", p);
    if (!f.startsWith(path.join(ROOT, "dist"))) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  }).listen(5191, () => console.log("calc preview: http://localhost:5191/calc/"));
}
