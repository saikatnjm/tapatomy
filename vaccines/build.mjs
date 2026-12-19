// Build the Tapatomy vaccine schedule into vaccines/dist/vaccines/ (served at /vaccines/ inside Tapatomy).
//   - bundle src/ui.js → vaccines.js, copy vaccines.css
//   - pre-render one landing page per language (/vaccines/ is Bangla, /vaccines/en/ … /vaccines/tr/) with the
//     whole schedule, what each vaccine protects against and the sources, for search engines and no-JS readers
// node vaccines/build.mjs            build
// node vaccines/build.mjs --serve    build + serve on :5199 for testing (other paths come from ../public)
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LANGS, UI, VISIT, VACCINE, DISEASE, SIDE, SEO, tr } from "./src/strings.js";
import { SCHED, VACCINES, REFS, SCHEDULE_CHECKED } from "./src/schedule.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, "dist", "vaccines");
const SITE = "https://tapatomy.pages.dev";
const urlOf = (l) => (l === "bn" ? "/vaccines/" : `/vaccines/${l}/`);

fs.rmSync(path.join(ROOT, "dist"), { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
// English and Bangla go into vaccines.js; es/pt/fr/ru/tr become lang/<l>.json (English text → translation), fetched on demand.
const STR = await import("./src/strings.js");
const DATA = ["LANGS", "UI", "VISIT", "VACCINE", "DISEASE", "SIDE"];
const isText = (o) => o && typeof o === "object" && typeof o.en === "string" && typeof o.bn === "string";
const strip = (o) => (Array.isArray(o) ? o.map(strip) : isText(o) ? { en: o.en, bn: o.bn } : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, strip(v)])) : o);
const dicts = {};
const collect = (o) => {
  if (Array.isArray(o)) return o.forEach(collect);
  if (isText(o)) {
    for (const l of Object.keys(STR.LANGS).filter((l) => l !== "en" && l !== "bn")) {
      if (!o[l]) continue;
      const d = (dicts[l] ||= {});
      if (d[o.en] && d[o.en] !== o[l]) throw new Error(`strings: "${o.en}" has two ${l} translations`);
      d[o.en] = o[l];
    }
    return;
  }
  if (o && typeof o === "object") Object.values(o).forEach(collect);
};
DATA.filter((k) => k !== "LANGS").forEach((k) => collect(STR[k]));
const lite = DATA.map((k) => `export const ${k} = ${JSON.stringify(k === "LANGS" ? STR[k] : strip(STR[k]))};`).join("\n") + "\n" + STR.tr.toString().replace(/^function/, "export function") + "\n";
fs.mkdirSync(path.join(OUT, "lang"), { recursive: true });
for (const [l, d] of Object.entries(dicts)) fs.writeFileSync(path.join(OUT, "lang", `${l}.json`), JSON.stringify(d));
await esbuild.build({
  entryPoints: [path.join(ROOT, "src/ui.js")], bundle: true, format: "esm", target: ["es2020"], minify: true,
  outfile: path.join(OUT, "vaccines.js"), legalComments: "eof", logLevel: "warning",
  plugins: [{ name: "strings-lite", setup(b) {
    b.onResolve({ filter: /\/strings\.js$/ }, (a) => ({ path: path.join(a.resolveDir, a.path), namespace: "lite" }));
    b.onLoad({ filter: /.*/, namespace: "lite" }, () => ({ contents: lite, loader: "js" }));
  } }],
});
fs.copyFileSync(path.join(ROOT, "src/vaccines.css"), path.join(OUT, "vaccines.css"));

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (l, n) => (l === "bn" ? String(n).replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[d]) : String(n));
const dose = (l, id, n) => `${tr(VACCINE[id], l)}${n && !VACCINES[id].booster ? " " + num(l, n) : ""}`;
const table = (l, s) => `<table class="sched"><thead><tr><th>${esc(tr(UI.ageCol, l))}</th><th>${esc(tr(UI.vaccineCol, l))}</th></tr></thead><tbody>${SCHED[s].visits.map((v) =>
  `<tr><th>${esc(tr(VISIT[v.id], l))}</th><td>${v.doses.map(([id, n]) => esc(dose(l, id, n))).join(" · ")}</td></tr>`).join("")}</tbody></table>`;

function page(l) {
  const url = urlOf(l);
  const seo = SEO[l];
  const ids = [...new Set([...SCHED.bd.visits, ...SCHED.who.visits].flatMap((v) => v.doses.map(([id]) => id)).concat(["hpv", "td"]))];
  const alt = Object.keys(LANGS).map((x) => `<link rel="alternate" hreflang="${x}" href="${SITE}${urlOf(x)}">`).join("\n") + `\n<link rel="alternate" hreflang="x-default" href="${SITE}/vaccines/en/">`;
  const faq = UI.help.map(([q, a]) => ({ "@type": "Question", name: tr(q, l), acceptedAnswer: { "@type": "Answer", text: tr(a, l) } }));
  const ld = [
    { "@context": "https://schema.org", "@type": "WebApplication", name: seo.title, url: SITE + url, applicationCategory: "HealthApplication", operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, description: seo.desc, inLanguage: l },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq, inLanguage: l },
  ];
  const order = l === "bn" || l === "en" ? ["bd", "who"] : ["who", "bd"];
  const body = `<h1>${esc(seo.h1)}</h1>
<p>${esc(seo.intro)}</p>
${order.map((s) => `<h2>${esc(tr(UI.title[s], l))}</h2>\n${table(l, s)}\n<p class="small">${esc(tr(UI.sourceShort[s], l, { date: SCHEDULE_CHECKED }))}</p>`).join("\n")}
<h2>${esc(tr(UI.hpvTitle, l))}</h2><p>${esc(tr(UI.hpvText.bd, l))}</p>
<h2>${esc(tr(UI.tdTitle, l))}</h2><p>${esc(tr(UI.tdText, l))}</p>
<h2>${esc(tr(UI.whatFor, l))}</h2>
<dl>${ids.map((id) => `<dt>${esc(tr(VACCINE[id], l))}</dt><dd>${esc(VACCINES[id].protects.map((d) => tr(DISEASE[d], l)).join(", "))}${SIDE[id] ? `. ${esc(tr(UI.mild, l))}: ${esc(tr(SIDE[id], l))}` : ""}</dd>`).join("")}</dl>
${UI.help.map(([q, a]) => `<h2>${esc(tr(q, l))}</h2><p>${esc(tr(a, l))}</p>`).join("\n")}
<h2>${esc(tr(UI.sources, l))}</h2>
<ol class="small">${Object.values(REFS).map((r) => `<li>${esc(r.text)}${r.url ? ` <a href="${esc(r.url)}">${esc(new URL(r.url).hostname)}</a>` : ""}</li>`).join("")}</ol>
<p class="small">${Object.entries(LANGS).map(([x, name]) => x === l ? `<b>${esc(name)}</b>` : `<a href="${urlOf(x)}" hreflang="${x}">${esc(name)}</a>`).join(" · ")}</p>
<noscript><p>${esc(tr(UI.noscript, l))}</p></noscript>`;
  return `<!doctype html>
<html lang="${l}" data-page="${l}" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(seo.title)}</title>
<meta name="description" content="${esc(seo.desc)}">
<link rel="canonical" href="${SITE}${url}">
${alt}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(seo.title)}">
<meta property="og:description" content="${esc(seo.desc)}">
<meta property="og:url" content="${SITE}${url}">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script>document.documentElement.dataset.theme = localStorage.getItem("theme") || "system";var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;</script>
<link rel="stylesheet" href="/vaccines/vaccines.css">
<link rel="stylesheet" href="/palette.css">
<script type="module" src="/vaccines/vaccines.js"></script>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>
<body>
<main class="wrap static">
${body}
</main>
</body>
</html>
`;
}

for (const l of Object.keys(LANGS)) {
  const dir = path.join(OUT, ...(l === "bn" ? [] : [l]));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), page(l));
}
fs.writeFileSync(path.join(OUT, "urls.txt"), Object.keys(LANGS).map(urlOf).join("\n") + "\n");
const kb = (f) => (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(1);
console.log(`vaccines: ${Object.keys(LANGS).length} pages → ${path.relative(process.cwd(), OUT)} (vaccines.js ${kb("vaccines.js")} KB, vaccines.css ${kb("vaccines.css")} KB)`);

if (process.argv.includes("--serve")) {
  const http = await import("node:http");
  const PUB = path.join(ROOT, "..", "public");
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".png": "image/png" };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/") { res.writeHead(302, { location: "/vaccines/" }); return res.end(); }
    if (p.endsWith("/")) p += "index.html";
    const base = p.startsWith("/vaccines/") ? path.join(ROOT, "dist") : PUB;
    const f = path.normalize(path.join(base, p));
    if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  }).listen(5199, () => console.log("serving http://localhost:5199/vaccines/"));
}
