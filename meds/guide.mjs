// Medicine guide: one static page per generic medicine and language, built from the scanner cards
// (data/drugs.mjs + src/terms.js) plus the patient-guide text in data/guide/<lang>/<section>.json.
//   /meds/<id>/          Bangla (main language)      /meds/<lang>/<id>/     en es pt fr ru tr
//   /meds/guide/         Bangla index (A–Z, by use, search)     /meds/<lang>/guide/
// Pages need no JavaScript to read; a few lines of inline script only open a section from #anchor, switch the
// theme and filter the index list.
import fs from "node:fs";
import path from "node:path";
import { UI, LANGS } from "./src/strings.js";
import * as TERMS from "./src/terms.js";
import { G, GROUPS, SOURCES, GUIDE_LANGS, guideUrl } from "./src/guide-strings.js";

export const REVIEWED = "2026-12-19";
export const SECTIONS = Object.keys(GROUPS);
export const RESERVED = new Set(["guide", "data", "ocr", ...Object.keys(LANGS)]);
const SITE = "https://tapatomy.pages.dev";

/** Reads data/guide/<lang>/<section>.json → { lang: { id: entry } } and { id: section }. */
export function loadGuide(root) {
  const dir = path.join(root, "data", "guide");
  const text = {}, section = {};
  for (const l of GUIDE_LANGS) {
    text[l] = {};
    for (const s of SECTIONS) {
      const f = path.join(dir, l, `${s}.json`);
      if (!fs.existsSync(f)) continue;
      for (const [id, e] of Object.entries(JSON.parse(fs.readFileSync(f, "utf8")))) {
        text[l][id] = e;
        if (l === "en") section[id] = s;
      }
    }
  }
  return { text, section };
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const BN = "০১২৩৪৫৬৭৮৯";
// Bangla digits in Bangla text, but not inside codes such as H2, COX-2, B12, D3
const bnDigits = (s) => String(s).replace(/(?<![A-Za-z0-9-])\d[\d.,]*(?![A-Za-z0-9])/g, (m) => m.replace(/\d/g, (d) => BN[d]));
const DECIMAL_COMMA = new Set(["es", "pt", "fr", "ru", "tr"]);

export function buildGuide({ root, out, drugs }) {
  const { text, section } = loadGuide(root);
  const byId = Object.fromEntries(drugs.map((d) => [d.id, d]));
  const ids = drugs.map((d) => d.id).filter((id) => text.en[id] && text.bn[id]);
  const langsOf = (id) => GUIDE_LANGS.filter((l) => text[l][id]);
  const urls = [];

  for (const l of GUIDE_LANGS) {
    const t = (o, vars = {}) => {
      let s = (o && (o[l] ?? o.en)) || "";
      for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
      return s;
    };
    const num = (s) => (l === "bn" ? bnDigits(s) : s);
    const dz = (s) => num(DECIMAL_COMMA.has(l) ? String(s).replace(/(\d)\.(\d)/g, "$1,$2") : s);
    const term = (g, k) => (TERMS[g][k] && (TERMS[g][k][l] || TERMS[g][k].en)) || k;
    const nameOf = (id) => (text[l][id] && text[l][id].name) || byId[id].n;
    const label = (id) => { const loc = nameOf(id), en = byId[id].n; return loc === en ? en : `${loc} (${en})`; };
    const E = (s) => esc(num(s));
    const list = (items, cls = "") => `<ul${cls ? ` class="${cls}"` : ""}>${items.map((x) => `<li>${E(x)}</li>`).join("")}</ul>`;
    const machine = t(G.machine);

    const doseLine = (x) => {
      const amt = (TERMS.AMT[x.a] && (TERMS.AMT[x.a][l] || TERMS.AMT[x.a].en)) || x.a;
      const bits = [dz(amt), num(term("FREQ", x.f))];
      for (const o of x.o || []) bits.push(num(term("NOTE", o)));
      if (x.days) bits.push(num(t(UI.forDays, { n: x.days })));
      if (x.upto) bits.push(num(t(UI.upToDays, { n: x.upto })));
      if (x.m) bits.push(num(t(UI.max, { v: dz((TERMS.AMT[x.m] && (TERMS.AMT[x.m][l] || TERMS.AMT[x.m].en)) || x.m) })));
      return `<li>${x.for ? `<b>${E(t(UI.doseFor, { u: term("USE", x.for) }))}</b> ` : ""}${esc(bits.filter(Boolean).join(", "))}</li>`;
    };

    const head = ({ url, title, desc, alts, ld }) => `<!doctype html>
<html lang="${l}" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${url}">
${alts}
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:locale" content="${l}">
<meta name="theme-color" content="#0f1720">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<script>document.documentElement.dataset.theme=localStorage.getItem("theme")||"system";var a=localStorage.getItem("accent");if(a)document.documentElement.dataset.accent=a;</script>
<link rel="stylesheet" href="/meds/guide.css">
<link rel="stylesheet" href="/palette.css">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>
<body>`;
    const alternates = (langs, id) => langs.map((x) => `<link rel="alternate" hreflang="${x}" href="${SITE}${guideUrl(x, id)}">`).join("\n") +
      (langs.includes("en") ? `\n<link rel="alternate" hreflang="x-default" href="${SITE}${guideUrl("en", id)}">` : "");
    const topbar = (langs, id) => `<header class="top">
<a class="brand" href="/"><span class="dot"></span><span class="name">Tapatomy</span></a>
<a class="crumb" href="${guideUrl(l)}">${esc(t(G.section))}</a>
<span class="spacer"></span>
<details class="langs"><summary class="chip" aria-label="${esc(t(UI.language))}">${esc(LANGS[l])}</summary><div class="menu">${langs.map((x) => x === l ? `<b>${esc(LANGS[x])}</b>` : `<a href="${guideUrl(x, id)}" hreflang="${x}" lang="${x}">${esc(LANGS[x])}</a>`).join("")}</div></details>
<button class="chip" id="btn-theme" type="button" aria-label="${esc(t(UI.theme))}">◐</button>
</header>`;
    const foot = `<footer class="foot">
<p class="muted small">${E(t(G.safety))}</p>${machine ? `\n<p class="muted small">${esc(machine)}</p>` : ""}
<p class="links small"><a href="/">Tapatomy 3D</a><a href="/meds/">📷 ${esc(t(UI.section))}</a><a href="${guideUrl(l)}">${esc(t(G.section))}</a><a href="/calc/">${esc(t(UI.calcs))}</a><a href="/about/">${esc(t(UI.about))}</a><a href="https://buymeacoffee.com/njmsaikat">☕ Buy me a coffee</a></p>
</footer>
<script>(function(){var T=["system","dark","light"],I={system:"◐",dark:"☾",light:"☀"},b=document.getElementById("btn-theme");function s(v){document.documentElement.dataset.theme=v;b.textContent=I[v];}s(localStorage.getItem("theme")||"system");b.onclick=function(){var v=T[(T.indexOf(localStorage.getItem("theme")||"system")+1)%3];localStorage.setItem("theme",v);s(v);};function o(){var e=location.hash&&document.getElementById(location.hash.slice(1));if(e&&e.tagName==="DETAILS")e.open=true;}addEventListener("hashchange",o);o();})();</script>`;

    // ---------- one page per medicine
    for (const id of ids) {
      const g = text[l][id];
      if (!g) continue;
      const d = byId[id], en = text.en[id];
      const n = nameOf(id), full = label(id);
      const url = guideUrl(l, id);
      const title = `${t(G.title, { n: full })} · Tapatomy`;
      const lead = g.what;
      const desc = `${lead} ${t(G.descTail)}`.slice(0, 300);
      const pregText = `${term("PREG", d.p)} ${g.bf}`;
      const qa = [
        [t(G.what, { n }), `${g.what} ${d.u.map((u) => term("USE", u)).join("; ")}.`],
        [t(G.qTake, { n }), g.take.join(" ")],
        [t(G.qSe, { n }), g.se.join("; ") + "."],
        [t(G.preg, { n }), pregText],
        ...(g.faq || []).map((f) => [f.q, f.a]),
      ];
      const ld = { "@context": "https://schema.org", "@graph": [
        { "@type": "MedicalWebPage", "@id": `${SITE}${url}`, url: `${SITE}${url}`, name: title, inLanguage: l, lastReviewed: REVIEWED, audience: { "@type": "PeopleAudience", audienceType: "Patient" },
          isPartOf: { "@type": "WebSite", name: "Tapatomy", url: `${SITE}/` }, license: "https://creativecommons.org/licenses/by/4.0/",
          about: { "@type": "Drug", name: n, nonProprietaryName: d.n, ...(d.a ? { alternateName: d.a } : {}), drugClass: { "@type": "DrugClass", name: term("CLASS", d.c) },
            ...(d.k ? { activeIngredient: d.k.map((p) => p.split("|")[0]).join(", ") } : {}) } },
        { "@type": "FAQPage", mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: num(q), acceptedAnswer: { "@type": "Answer", text: num(a) } })) },
      ] };
      const sec = (sid, heading, body, open = false, cls = "") => `<details class="sec${cls ? " " + cls : ""}" id="${sid}"${open ? " open" : ""}><summary><h2>${E(heading)}</h2></summary><div class="body">${body}</div></details>`;
      const missed = g.missed || t(G.missedStd);
      const store = g.store || t(G.storeStd);
      const rel = (en.rel || []).filter((r) => byId[r] && text[l][r]);
      const src = (en.src || []).filter((s) => SOURCES[s]);
      const toc = [["what", t(G.tocWhat)], ["take", t(G.take)], ["dose", t(G.dose)], ["se", t(G.se)], ["avoid", t(G.avoid)], ["preg", t(G.pregL)]];
      const banglish = l === "bn" ? `<p class="kw muted small" lang="en">${esc(d.n)} er kaj ki · ${esc(d.n.toLowerCase())} khawar niyom · side effects · ${esc(d.n)} uses and dose</p>` : "";
      const body = `<main class="wrap guide">
<p class="crumbs small"><a href="${guideUrl(l)}">${esc(t(G.section))}</a> › <a href="${guideUrl(l)}#${section[id]}">${esc(t(GROUPS[section[id]]))}</a></p>
<h1>${E(t(G.title, { n: full }))}</h1>
<p class="cls">${E(term("CLASS", d.c))}${d.k ? ` · ${esc(t(G.combo))}: ${esc(d.k.map((p) => p.split("|")[0]).join(" + "))}` : ""}</p>
<p class="lead">${E(lead)}</p>
${banglish}
<p class="safety">⚠️ ${E(t(G.safety))}</p>
<nav class="toc" aria-label="${esc(t(G.contents))}">${toc.map(([a, s]) => `<a href="#${a}">${E(s)}</a>`).join("")}</nav>
${sec("what", t(G.what, { n }), list(d.u.map((u) => term("USE", u))), true)}
${sec("take", t(G.take), list(g.take) + `<p class="muted small">${E(t(G.noStop))}</p>`, true)}
${sec("dose", t(G.dose), `<ul>${d.d.map(doseLine).join("")}</ul><p class="muted small">${E(t(UI.doseNote))}</p><p class="warn"><b>${E(t(UI.children))}:</b> ${E(t(UI.childNote))}</p>`, true)}
${sec("se", t(G.se), `<p class="lab">${E(t(G.seCommon))}</p>${list(g.se)}<div class="alert"><p class="lab">🚨 ${E(t(G.serious))}</p>${list(g.serious)}</div>`, true)}
${sec("avoid", t(G.avoid), `<p class="lab">${E(t(G.avoidLead))}</p>${list(g.avoid)}${d.x.length ? `<p class="lab">${E(t(G.cautions))}</p>${list(d.x.map((x) => term("WARN", x)))}` : ""}`)}
${sec("preg", t(G.preg, { n }), `<p><b>${E(t(G.pregL))}:</b> ${E(term("PREG", d.p))}</p><p><b>${E(t(G.bfL))}:</b> ${E(g.bf)}</p>`)}
${sec("organ", t(G.organ), `<p><b>${E(t(G.kidney))}:</b> ${E(term("ORGAN", d.r))}</p><p><b>${E(t(G.liver))}:</b> ${E(term("ORGAN", d.l))}</p>`)}
${sec("ix", t(G.ix), g.ix.length ? `<p class="lab">${E(t(G.ixLead))}</p>${list(g.ix)}` : `<p>${E(t(G.ixNone))}</p>`)}
${sec("missed", t(G.missed), `<p>${E(missed)}</p>`)}
${sec("store", t(G.store), `<p>${E(store)}</p>`)}
${g.faq && g.faq.length ? sec("faq", t(G.faq), g.faq.map((f) => `<h3>${E(f.q)}</h3><p>${E(f.a)}</p>`).join("")) : ""}
<section class="urgent"><h2>🚑 ${E(t(G.urgent))}:</h2>${list(G.urgentList.map((x) => t(x)))}</section>
<p class="muted small">${E(t(G.brandHint))}</p>
${rel.length ? `<h2 class="h-rel">${E(t(G.related))}</h2><p class="rel">${rel.map((r) => `<a class="pill" href="${guideUrl(l, r)}">${E(label(r))}</a>`).join("")}</p>` : ""}
<p class="scanlink"><a class="pill" href="/meds/#${id}">📷 ${esc(t(G.scan))}</a> <a class="pill" href="${guideUrl(l)}">📖 ${esc(t(G.section))}</a></p>
<section class="src small muted"><h2>${E(t(G.sources))}</h2><p>${src.map((s) => `<a href="${SOURCES[s].url}" rel="noopener">${esc(SOURCES[s].name)}</a>`).join(" · ")}</p><p>${E(t(G.checked, { d: REVIEWED }))}</p></section>
</main>`;
      const dir = path.join(out, "..", url);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "index.html"), `${head({ url, title, desc, alts: alternates(langsOf(id), id), ld })}\n${topbar(langsOf(id), id)}\n${body}\n${foot}\n</body>\n</html>\n`);
      urls.push(url);
    }

    // ---------- index
    const mine = ids.filter((id) => text[l][id]);
    if (!mine.length) continue;
    const url = guideUrl(l);
    const keys = (id) => [byId[id].n, ...(byId[id].a || []), ...(byId[id].k || []).flatMap((p) => p.split("|")), ...GUIDE_LANGS.map((x) => text[x][id] && text[x][id].name)].filter(Boolean).join(" ").toLowerCase().normalize("NFD");
    const item = (id) => `<li data-k="${esc(keys(id))}"><a href="${guideUrl(l, id)}"><b>${E(label(id))}</b></a><span class="muted small">${E(term("CLASS", byId[id].c))}</span></li>`;
    const az = [...mine].sort((a, b) => byId[a].n.localeCompare(byId[b].n));
    const letters = [...new Set(az.map((id) => byId[id].n[0].toUpperCase()))];
    const title = `${t(G.ixTitle)} · Tapatomy`;
    const desc = t(G.ixLeadText, { c: mine.length });
    const ld = { "@context": "https://schema.org", "@type": "CollectionPage", name: t(G.ixTitle), url: `${SITE}${url}`, inLanguage: l, description: desc,
      hasPart: mine.map((id) => ({ "@type": "MedicalWebPage", name: label(id), url: `${SITE}${guideUrl(l, id)}` })) };
    const body = `<main class="wrap guide index">
<h1>${E(t(G.ixTitle))}</h1>
<p class="lead">${E(desc)}</p>
<p class="safety">⚠️ ${E(t(G.safety))}</p>
<div class="searchrow"><span class="glass" aria-hidden="true">⌕</span><input type="search" id="q" class="search" placeholder="${esc(t(G.searchPh))}" aria-label="${esc(t(G.searchPh))}" autocomplete="off" spellcheck="false"></div>
<p id="none" class="muted" hidden>${E(t(G.none))}</p>
<p class="scanlink"><a class="pill" href="/meds/">📷 ${esc(t(G.scan))}</a></p>
<h2>${E(t(G.byUse))}</h2>
<nav class="toc">${SECTIONS.filter((s) => mine.some((id) => section[id] === s)).map((s) => `<a href="#${s}">${E(t(GROUPS[s]))}</a>`).join("")}</nav>
${SECTIONS.filter((s) => mine.some((id) => section[id] === s)).map((s) => `<details class="sec grp" id="${s}" open><summary><h3>${E(t(GROUPS[s]))}</h3></summary><ul class="meds">${mine.filter((id) => section[id] === s).map(item).join("")}</ul></details>`).join("\n")}
<h2 id="az">${E(t(G.az))}</h2>
<nav class="letters">${letters.map((c) => `<a href="#l-${c}">${c}</a>`).join("")}</nav>
${letters.map((c) => `<h3 class="letter" id="l-${c}">${c}</h3><ul class="meds">${az.filter((id) => byId[id].n[0].toUpperCase() === c).map(item).join("")}</ul>`).join("\n")}
</main>
<script>(function(){var q=document.getElementById("q"),n=document.getElementById("none");q.oninput=function(){var v=q.value.trim().toLowerCase().normalize("NFD"),any=false;document.querySelectorAll("li[data-k]").forEach(function(li){var ok=!v||li.dataset.k.indexOf(v)>=0;li.hidden=!ok;if(ok)any=true;});document.querySelectorAll("details.grp").forEach(function(d){if(v)d.open=true;});document.querySelectorAll("h3.letter").forEach(function(h){var u=h.nextElementSibling;h.hidden=!u.querySelector("li:not([hidden])");});n.hidden=any;};})();</script>`;
    const dir = path.join(out, "..", url);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), `${head({ url, title, desc, alts: alternates(GUIDE_LANGS.filter((x) => ids.some((id) => text[x][id])), null), ld })}\n${topbar(GUIDE_LANGS.filter((x) => ids.some((id) => text[x][id])), null)}\n${body}\n${foot}\n</body>\n</html>\n`);
    urls.push(url);
  }
  return { urls, ids, text, section };
}
