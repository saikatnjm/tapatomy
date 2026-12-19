// Build the Tapatomy wound measure into wound/dist/wound/ (served at /wound/ inside Tapatomy).
//   - bundle src/ui.js → wound.js, copy wound.css
//   - pre-render /wound/index.html with the explanation, warnings and coin sizes, for search engines and no-JS readers
// node wound/build.mjs            build
// node wound/build.mjs --serve    build + serve on :5197; synthetic test photos at /wound-fixtures/
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UI } from "./src/strings.js";
import { AGES, AGE_VAR } from "./src/burn.js";
import { COINS } from "./src/coins.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, "dist", "wound");
const SITE = "https://tapatomy.pages.dev";

fs.rmSync(path.join(ROOT, "dist"), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
await esbuild.build({
  entryPoints: [path.join(ROOT, "src/ui.js")], bundle: true, format: "esm", target: ["es2020"], minify: true,
  outfile: path.join(OUT, "wound.js"), legalComments: "eof", logLevel: "warning",
});
fs.copyFileSync(path.join(ROOT, "src/wound.css"), path.join(OUT, "wound.css"));

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const title = "Wound measure and burn %TBSA: wound area in cm² from a phone photo, Lund and Browder chart · Tapatomy";
const desc = "Photograph a wound with a coin or ruler beside it, trace the edge and get the area in cm², length × width and perimeter. Track healing between visits. Burn %TBSA by Lund and Browder chart or the patient's hand. Runs on your phone; the photo is never uploaded. English, বাংলা and 5 more languages.";
const html = `<!doctype html>
<html lang="en" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}/wound/">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/wound/">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script>document.documentElement.dataset.theme = localStorage.getItem("theme") || "system";var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;</script>
<link rel="stylesheet" href="/wound/wound.css">
<link rel="stylesheet" href="/palette.css">
<script type="module" src="/wound/wound.js"></script>
<script type="application/ld+json">${JSON.stringify({
  "@context": "https://schema.org", "@type": "WebApplication", name: "Tapatomy wound measure", url: `${SITE}/wound/`, applicationCategory: "MedicalApplication",
  operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, description: desc, inLanguage: ["en", "bn", "es", "pt", "fr", "ru", "tr"],
}).replace(/</g, "\\u003c")}</script>
</head>
<body>
<main class="static">
<h1>${esc(UI.title.en)}</h1>
<p>${esc(UI.lead.en)}</p>
<p lang="bn">${esc(UI.title.bn)}। ${esc(UI.lead.bn)}</p>
<p><b>${esc(UI.privacy.en)}</b></p>
<h2>${esc(UI.howTitle.en)}</h2>
<ol>${UI.how.map((s) => `<li>${esc(s.en)}</li>`).join("")}</ol>
<h2>${esc(UI.warnTitle.en)}</h2>
<ul>${UI.warns.map((s) => `<li>${esc(s.en)}</li>`).join("")}</ul>
<p>${esc(UI.rectNote.en)}</p>
<h2>Reference coin sizes</h2>
<ul>${COINS.map((c) => `<li>${esc(c.name.en)}: ${c.d} mm (${esc(c.src)})</li>`).join("")}</ul>
<p>${esc(UI.catalogue.en)}</p>
<h2>${esc(UI.burnTitle.en)}</h2>
<p>${esc(UI.burnLead.en)}</p>
<table><thead><tr><th>Age</th>${AGES.map((_, i) => `<th>${esc(UI.ages[i].en)}</th>`).join("")}</tr></thead><tbody>
${[["Head (whole)", "head"], ["One thigh (whole)", "thigh"], ["One lower leg (whole)", "leg"]].map(([n, k]) => `<tr><td>${n}</td>${AGE_VAR[k].map((v) => `<td>${v * 2}%</td>`).join("")}</tr>`).join("\n")}
</tbody></table>
<p>${esc(UI.handRule.en)}</p>
<ul>${UI.burnWarns.map((s) => `<li>${esc(s.en)}</li>`).join("")}</ul>
<p>${esc(UI.chartSrc.en)} ${esc(UI.referSrc.en)}</p>
<p>${esc(UI.notDx.en)} ${esc(UI.burnNotDx.en)}</p>
<noscript><p>Turn on JavaScript to use the wound measure.</p></noscript>
</main>
</body>
</html>
`;
fs.writeFileSync(path.join(OUT, "index.html"), html);
fs.writeFileSync(path.join(OUT, "urls.txt"), "/wound/\n");
console.log(`wound: measure → ${path.relative(process.cwd(), OUT)} (wound.js ${(fs.statSync(path.join(OUT, "wound.js")).size / 1024).toFixed(1)} KB)`);

if (process.argv.includes("--serve")) {
  const { writeFixtures } = await import("./test/make-image.mjs");
  const FIX = path.join(ROOT, "test", "fixtures");
  writeFixtures(FIX);
  const http = await import("node:http");
  const PUB = path.join(ROOT, "..", "public");
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    let base = PUB;
    if (p.startsWith("/wound/")) base = path.join(ROOT, "dist");
    if (p.startsWith("/wound-fixtures/")) { base = FIX; p = p.slice("/wound-fixtures".length); }
    const f = path.normalize(path.join(base, p));
    if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  }).listen(5197, () => console.log("serving http://localhost:5197/wound/"));
}
