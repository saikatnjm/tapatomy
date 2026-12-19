// Build the Tapatomy medicine scanner into meds/dist/meds/ (served at /meds/ inside Tapatomy).
//   - bundle src/ui.js → meds.js (small: the text reader is NOT in it), copy meds.css
//   - data/drugs.json (all cards, codes only) + data/terms-<lang>.json (the words, one file per language)
//   - ocr/: Tesseract.js worker, its LSTM-only WebAssembly engines and the English model, loaded only when a photo is read
//   - pre-render /meds/ with the explanation and the list of medicines, for search engines and no-JS readers
// node meds/build.mjs            build
// node meds/build.mjs --serve    build + serve on :5195 for testing; sample strip pictures at /meds-fixtures/
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UI, CREDITS, LANGS } from "./src/strings.js";
import * as TERMS from "./src/terms.js";
import { DRUGS } from "./data/drugs.mjs";
import { buildGuide } from "./guide.mjs";
import { guideUrl } from "./src/guide-strings.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const NM = path.join(ROOT, "..", "node_modules");
const OUT = path.join(ROOT, "dist", "meds");
const SITE = "https://tapatomy.pages.dev";

fs.rmSync(path.join(ROOT, "dist"), { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "data"), { recursive: true });
fs.mkdirSync(path.join(OUT, "ocr"), { recursive: true });
await esbuild.build({
  entryPoints: [path.join(ROOT, "src/ui.js")], bundle: true, format: "esm", target: ["es2020"], minify: true,
  outfile: path.join(OUT, "meds.js"), legalComments: "eof", logLevel: "warning",
});
fs.copyFileSync(path.join(ROOT, "src/meds.css"), path.join(OUT, "meds.css"));
fs.copyFileSync(path.join(ROOT, "src/guide.css"), path.join(OUT, "guide.css"));

// ---------- data
fs.writeFileSync(path.join(OUT, "data", "drugs.json"), JSON.stringify(DRUGS));
for (const l of Object.keys(LANGS)) {
  const t = {};
  for (const g of ["CLASS", "USE", "FREQ", "NOTE", "PREG", "ORGAN", "WARN", "AMT"]) {
    t[g] = {};
    for (const [k, v] of Object.entries(TERMS[g])) t[g][k] = v[l] || v.en;
  }
  fs.writeFileSync(path.join(OUT, "data", `terms-${l}.json`), JSON.stringify(t));
}

// ---------- text reader (Apache-2.0), self-hosted: no CDN
const OCR = [
  ["tesseract.js/dist/tesseract.esm.min.js", "tesseract.esm.min.js"],
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
  ["tesseract.js/LICENSE.md", "LICENSE-tesseract.js.md"],
  ["tesseract.js-core/LICENSE", "LICENSE-tesseract-core.txt"],
];
for (const [from, to] of OCR) {
  const f = path.join(NM, from);
  if (!fs.existsSync(f)) { if (/LICENSE/.test(to)) continue; throw new Error("missing " + from + " (run npm install)"); }
  fs.copyFileSync(f, path.join(OUT, "ocr", to));
}

// ---------- pre-rendered page
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const en = (g, k) => TERMS[g][k].en;
const title = "Medicine strip scanner: what is this medicine? · Tapatomy";
const desc = "Take a photo of a medicine strip or box: the generic name and strength are read on your phone, and you see what it is for, the usual adult dose and key cautions. Nothing is uploaded. English, বাংলা and 5 more languages.";
const list = [...DRUGS].sort((a, b) => a.n.localeCompare(b.n));
const html = `<!doctype html>
<html lang="en" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}/meds/">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/meds/">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script>document.documentElement.dataset.theme = localStorage.getItem("theme") || "system";var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;</script>
<link rel="stylesheet" href="/meds/meds.css">
<link rel="stylesheet" href="/palette.css">
<link rel="preload" href="/meds/data/drugs.json" as="fetch" crossorigin>
<script type="module" src="/meds/meds.js"></script>
<script type="application/ld+json">${JSON.stringify({
  "@context": "https://schema.org", "@type": "WebApplication", name: "Tapatomy medicine scanner", url: `${SITE}/meds/`, applicationCategory: "MedicalApplication",
  operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, description: desc, inLanguage: Object.keys(LANGS),
}).replace(/</g, "\\u003c")}</script>
</head>
<body>
<main class="wrap static">
<h1>${esc(UI.title.en)}</h1>
<p>${esc(UI.lead.en)}</p>
${UI.title.bn ? `<p lang="bn">${esc(UI.title.bn)}। ${esc(UI.lead.bn)}</p>` : ""}
<p><b>${esc(UI.privacy.en)}</b></p>
<p>${esc(UI.safety.en)}</p>
<h2>${esc(UI.howTitle.en)}</h2>
<ol>${UI.how.map((s) => `<li>${esc(s.en)}</li>`).join("")}</ol>
<h2>${esc(UI.listTitle.en)}</h2>
<ul class="static-list">${list.map((d) => `<li><a href="${guideUrl("en", d.id)}">${esc(d.n)}</a> (<a href="${guideUrl("bn", d.id)}" lang="bn">বাংলা</a>): ${esc(en("CLASS", d.c))}. ${esc(d.u.map((u) => en("USE", u)).join("; "))}.</li>`).join("")}</ul>
<p><a href="/meds/guide/" lang="bn">ওষুধ গাইড (বাংলা)</a> · <a href="/meds/en/guide/">Medicine guide A–Z</a></p>
<p>${esc(UI.sourcesText.en.replace("{n}", DRUGS.length))}</p>
<noscript><p>Turn on JavaScript to use the scanner. The list above works without it.</p></noscript>
</main>
</body>
</html>
`;
fs.writeFileSync(path.join(OUT, "index.html"), html);
const guide = buildGuide({ root: ROOT, out: OUT, drugs: DRUGS });
fs.writeFileSync(path.join(OUT, "urls.txt"), ["/meds/", ...guide.urls].join("\n") + "\n");
fs.writeFileSync(path.join(OUT, "credits.json"), JSON.stringify(CREDITS.map((c) => ({ repo: c.repo, feature: "meds", url: "/meds/", what: c.what }))));
const kb = (f) => (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(1);
console.log(`meds: scanner → ${path.relative(process.cwd(), OUT)} (meds.js ${kb("meds.js")} KB, drugs.json ${kb("data/drugs.json")} KB, ${DRUGS.length} medicines); guide: ${guide.urls.length} pages for ${guide.ids.length} medicines`);

if (process.argv.includes("--serve")) {
  const FIX = path.join(ROOT, "test", "fixtures");
  const http = await import("node:http");
  const PUB = path.join(ROOT, "..", "public");
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webmanifest": "application/manifest+json", ".gz": "application/gzip" };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    let base = PUB;
    if (p.startsWith("/meds/")) base = path.join(ROOT, "dist");
    if (p.startsWith("/meds-fixtures/")) { base = FIX; p = p.slice("/meds-fixtures".length); }
    if (p === "/src/signature.js") base = path.join(ROOT, "..");
    const f = path.normalize(path.join(base, p));
    if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  }).listen(5195, () => console.log("serving http://localhost:5195/meds/"));
}
