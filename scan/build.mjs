// Build the Tapatomy scan viewer into scan/dist/scan/ (served at /scan/ inside Tapatomy).
//   - bundle src/ui.js (with dicomParser) → scan.js, copy scan.css
//   - pre-render /scan/index.html with the explanation and how-to, so search engines and no-JS readers get it
// node scan/build.mjs            build
// node scan/build.mjs --serve    build + serve on :5193 for testing; synthetic test scans at /scan-fixtures/
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UI, CREDITS } from "./src/strings.js";
import { PH } from "./src/photostrings.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, "dist", "scan");
const SITE = "https://tapatomy.pages.dev";

fs.rmSync(path.join(ROOT, "dist"), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
await esbuild.build({
  entryPoints: [path.join(ROOT, "src/ui.js")], bundle: true, format: "esm", target: ["es2020"], minify: true,
  outfile: path.join(OUT, "scan.js"), legalComments: "eof", logLevel: "warning",
});
fs.copyFileSync(path.join(ROOT, "src/scan.css"), path.join(OUT, "scan.css"));

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const title = "Free DICOM viewer: open your CT, MRI or X-ray CD online, privately · Tapatomy";
const desc = "Open a hospital CT, MRI, X-ray or ultrasound CD (DICOM) on any phone or computer. Scroll slices, adjust contrast, measure in mm and save a picture. Or photograph an X-ray film to straighten, measure and label it. Nothing is uploaded. English, বাংলা and 5 more languages.";
const html = `<!doctype html>
<html lang="en" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}/scan/">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/scan/">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script>document.documentElement.dataset.theme = localStorage.getItem("theme") || "system";var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;</script>
<link rel="stylesheet" href="/scan/scan.css">
<link rel="stylesheet" href="/palette.css">
<script type="module" src="/scan/scan.js"></script>
<script type="application/ld+json">${JSON.stringify({
  "@context": "https://schema.org", "@type": "WebApplication", name: "Tapatomy scan viewer", url: `${SITE}/scan/`, applicationCategory: "MedicalApplication",
  operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, description: desc, inLanguage: ["en", "bn", "es", "pt", "fr", "ru", "tr"],
}).replace(/</g, "\\u003c")}</script>
</head>
<body>
<main class="wrap static">
<h1>${esc(UI.title.en)}</h1>
<p>${esc(UI.lead.en)}</p>
<p lang="bn">${esc(UI.title.bn)}। ${esc(UI.lead.bn)}</p>
<p><b>${esc(UI.privacy.en)}</b></p>
<h2>${esc(UI.howTitle.en)}</h2>
<ol>${UI.how.map((s) => `<li>${esc(s.en)}</li>`).join("")}</ol>
<h2>${esc(PH.pickTitle.en)}</h2>
<p>${esc(PH.pickLead.en)}</p>
<p>${esc(UI.notDx.en)}</p>
<p>${esc(UI.credits.en)}: ${CREDITS.map((c) => `<a href="/repos/r/${c.repo.replace("/", "--").toLowerCase()}/">${esc(c.repo)}</a> (${esc(c.licence)})`).join(", ")}</p>
<noscript><p>Turn on JavaScript to use the viewer.</p></noscript>
</main>
</body>
</html>
`;
fs.writeFileSync(path.join(OUT, "index.html"), html);
fs.writeFileSync(path.join(OUT, "urls.txt"), "/scan/\n");
fs.writeFileSync(path.join(OUT, "credits.json"), JSON.stringify(CREDITS.map((c) => ({ repo: c.repo, feature: "scan", url: "/scan/", what: c.what }))));
console.log(`scan: viewer → ${path.relative(process.cwd(), OUT)} (scan.js ${(fs.statSync(path.join(OUT, "scan.js")).size / 1024).toFixed(1)} KB)`);

if (process.argv.includes("--serve")) {
  const { writeFixtures } = await import("./test/make-dicom.mjs");
  const FIX = path.join(ROOT, "test", "fixtures");
  writeFixtures(FIX);
  const http = await import("node:http");
  const PUB = path.join(ROOT, "..", "public");
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    let base = PUB;
    if (p.startsWith("/scan/")) base = path.join(ROOT, "dist");
    if (p.startsWith("/scan-fixtures/")) { base = FIX; p = p.slice("/scan-fixtures".length); }
    const f = path.normalize(path.join(base, p));
    if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  }).listen(5193, () => console.log("serving http://localhost:5193/scan/"));
}
