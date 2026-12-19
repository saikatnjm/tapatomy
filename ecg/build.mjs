// Build the Tapatomy ECG trainer into ecg/dist/ecg/ (served at /ecg/ inside Tapatomy).
//   - bundle src/ui.js → ecg.js and src/photo.js → photo.js (the ECG photo reader, loaded on demand), copy ecg.css and the LUDB data (data/index.json, data/rec/*.json)
//   - pre-render /ecg/index.html with the explanation, the list of ECGs and the credit, for search engines and no-JS readers
// node ecg/build.mjs            build
// node ecg/build.mjs --serve    build + serve on :5194 for testing
// The data comes from tools/import-ludb.mjs (run once; ecg/data is committed).
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UI, FIND, GUIDE, TEACH } from "./src/strings.js";
import { labelKeys } from "./src/ecg.js";
import { PH } from "./src/photo-strings.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, "dist", "ecg");
const SITE = "https://tapatomy.pages.dev";

fs.rmSync(path.join(ROOT, "dist"), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
// two files: ecg.js (the trainer) and photo.js (the photo reader, loaded by ecg.js only when ?view=photo opens)
await esbuild.build({
  entryPoints: { ecg: path.join(ROOT, "src/ui.js"), photo: path.join(ROOT, "src/photo.js") }, bundle: true, format: "esm", target: ["es2020"], minify: true,
  outdir: OUT, external: ["/ecg/photo.js"], legalComments: "eof", logLevel: "warning",
});
fs.copyFileSync(path.join(ROOT, "src/ecg.css"), path.join(OUT, "ecg.css"));
fs.cpSync(path.join(ROOT, "data"), path.join(OUT, "data"), { recursive: true });
const INDEX = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "index.json"), "utf8"));

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const title = "ECG trainer: learn to read 200 real 12-lead ECGs, free · Tapatomy";
const desc = "Practise ECG interpretation on 200 real 12-lead ECGs with cardiologists' reports and P/QRS/T marks: atrial fibrillation, flutter, AV block, bundle branch block, STEMI, LVH and more. Calipers, a quiz and a how-to-read guide. English, বাংলা and 5 more languages.";
const html = `<!doctype html>
<html lang="en" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}/ecg/">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/ecg/">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script>document.documentElement.dataset.theme = localStorage.getItem("theme") || "system";var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;</script>
<link rel="stylesheet" href="/ecg/ecg.css">
<link rel="stylesheet" href="/palette.css">
<script type="module" src="/ecg/ecg.js"></script>
<script type="application/ld+json">${JSON.stringify({
  "@context": "https://schema.org", "@type": "LearningResource", name: "Tapatomy ECG trainer", url: `${SITE}/ecg/`, learningResourceType: ["quiz", "practice"],
  educationalLevel: "medical students, nurses, doctors", isAccessibleForFree: true, description: desc, inLanguage: ["en", "bn", "es", "pt", "fr", "ru", "tr"],
  isBasedOn: { "@type": "Dataset", name: "Lobachevsky University Electrocardiography Database (LUDB) 1.0.1", url: "https://physionet.org/content/ludb/1.0.1/", license: "https://opendatacommons.org/licenses/by/1-0/" },
}).replace(/</g, "\\u003c")}</script>
</head>
<body>
<main class="wrap static">
<h1>${esc(UI.title.en)}</h1>
<p>${esc(UI.lead.en)}</p>
<p lang="bn">${esc(UI.title.bn)}। ${esc(UI.lead.bn)}</p>
<h2>${esc(UI.guide.en)}</h2>
<ol>${GUIDE.map((g) => `<li><b>${esc(g.h.en)}</b>: ${esc(g.p.en)}</li>`).join("")}</ol>
<h2>${esc(PH.title.en)}</h2>
<p>${esc(PH.lead.en)} ${esc(PH.private.en.replace(/^\S+ /, ""))} <a href="/ecg/?view=photo">${esc(UI.photo.en)}</a></p>
<h2>${esc(UI.why.en)}</h2>
<dl>${Object.keys(TEACH).map((k) => `<dt>${esc(FIND[k].en)}</dt><dd>${esc(TEACH[k].en)}</dd>`).join("")}</dl>
<h2>${esc(UI.library.en)}</h2>
<ul>${INDEX.map((e) => { const k = labelKeys(e); return `<li><a href="/ecg/?id=${e.id}">ECG #${e.id}</a>: ${esc([...k.rhythm, ...k.findings].map((x) => FIND[x].en).join(", "))}</li>`; }).join("")}</ul>
<p>${esc(UI.notDx.en)}</p>
<p><a href="/about/">${esc(UI.about.en)}</a></p>
<noscript><p>Turn on JavaScript to see the ECGs.</p></noscript>
</main>
</body>
</html>
`;
fs.writeFileSync(path.join(OUT, "index.html"), html);
fs.writeFileSync(path.join(OUT, "urls.txt"), "/ecg/\n");
const kb = (f) => (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(1);
console.log(`ecg: ${INDEX.length} ECGs → ${path.relative(process.cwd(), OUT)} (ecg.js ${kb("ecg.js")} KB, photo.js ${kb("photo.js")} KB)`);

if (process.argv.includes("--serve")) {
  const http = await import("node:http");
  const PUB = path.join(ROOT, "..", "public");
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const base = p.startsWith("/ecg/") ? path.join(ROOT, "dist") : PUB;
    const f = path.normalize(path.join(base, p));
    if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  }).listen(5194, () => console.log("serving http://localhost:5194/ecg/"));
}
