// Tapatomy medicine scanner: photograph a strip, read the text on the device, show the medicine's card.
// build.mjs pre-renders /meds/ for search engines; this script replaces it with the live scanner.
import { LANGS, UI, tr } from "./strings.js";
import { buildIndex, findMedicines, search, parseStrengths } from "./match.js";
import { prepare, readText, getWorker } from "./ocr.js";
import { printSignature } from "../../src/signature.js";
import { READ_GUIDE, ALL_GUIDES, guideUrl } from "./guide-strings.js";

const $ = (s, el = document) => el.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : String(k));
  return el;
};

// ---------- language and theme (Tapatomy's shared "lang" / "theme" keys)
const pickLang = () => {
  const saved = localStorage.getItem("lang");
  if (LANGS[saved]) return saved;
  for (const l of navigator.languages || [navigator.language || ""]) { const c = String(l).toLowerCase().slice(0, 2); if (LANGS[c]) return c; }
  return "en";
};
let lang = pickLang();
const T = (o, vars) => tr(o, lang, vars);
const BN = "০১২৩৪৫৬৭৮৯";
const n2 = (s) => (lang === "bn" ? String(s).replace(/[0-9]/g, (d) => BN[d]) : String(s));
// doses: decimal comma where the language uses one ("3,125 mg"), so "3.125 mg" is never read as 3125 mg
const dz = (s) => n2(["es", "pt", "fr", "ru", "tr"].includes(lang) ? String(s).replace(/(\d)\.(\d)/g, "$1,$2") : s);
const THEMES = ["system", "dark", "light"];
const THEME_ICON = { system: "◐", dark: "☾", light: "☀" };
function applyTheme(tn) {
  document.documentElement.dataset.theme = tn;
  const b = $("#btn-theme");
  if (b) { b.textContent = THEME_ICON[tn]; b.title = `${T(UI.theme)}: ${tn}`; }
}

// ---------- data (small JSON, fetched once and kept by the service worker)
const OCR_MB = "4.4"; // tesseract core (~1.5 MB gzipped) + English model (~2.9 MB)
let DRUGS = [], INDEX = null, TERMS = null;
const termCache = {};
async function loadTerms(l) {
  if (!termCache[l]) termCache[l] = fetch(`/meds/data/terms-${l}.json`).then((r) => r.json());
  return termCache[l];
}
const term = (group, code) => (TERMS && TERMS[group] && TERMS[group][code]) || code;
const byId = (id) => DRUGS.find((d) => d.id === id);

// ---------- state
let src = null; // the chosen photo, rotated, as a canvas (long side ≤ 2400 px)
let crop = null; // { x, y, w, h } as fractions of src
let status = "", busy = false;
let result = null; // { text, matches }
let query = "";

// ---------- reading a photo
async function choose(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); return; }
  src = toCanvas(img, 0);
  URL.revokeObjectURL(url);
  crop = null; result = null;
  render();
  scanNow();
}
function toCanvas(img, rot) {
  const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
  const s = Math.min(1, 2400 / Math.max(sw, sh));
  const w = Math.round(sw * s), hh = Math.round(sh * s);
  const c = document.createElement("canvas");
  const turned = rot % 180 !== 0;
  c.width = turned ? hh : w; c.height = turned ? w : hh;
  const g = c.getContext("2d");
  g.translate(c.width / 2, c.height / 2); g.rotate((rot * Math.PI) / 180);
  g.drawImage(img, -w / 2, -hh / 2, w, hh);
  return c;
}
const setStatus = (s) => { status = s; const p = $("#status"); if (p) p.textContent = s; };
const firstRun = () => !localStorage.getItem("medsOcrReady");
async function scanNow() {
  if (!src || busy) return;
  busy = true; result = null;
  render();
  const onProgress = ({ stage, p }) => {
    if (stage === "load") setStatus(T(UI.ocrLoading, { p: n2(Math.round(p * 100)) }));
    else if (stage === "init") setStatus(T(UI.ocrInit));
    else if (stage === "read") setStatus(T(UI.ocrReading, { p: n2(Math.round(p * 100)) }));
  };
  try {
    setStatus(firstRun() ? T(UI.ocrSize, { mb: n2(OCR_MB) }) : T(UI.ocrInit));
    await getWorker(onProgress);
    localStorage.setItem("medsOcrReady", "1");
    let text = await readText(prepare(src, { crop }), onProgress);
    let matches = findMedicines(text, INDEX);
    if (!matches.length) {
      setStatus(T(UI.ocrRetry));
      const t2 = await readText(prepare(src, { crop, invert: true }), onProgress);
      const m2 = findMedicines(t2, INDEX);
      if (m2.length) { text = t2; matches = m2; }
    }
    result = { text, matches };
    status = "";
  } catch (e) {
    console.error(e);
    status = T(UI.ocrFail);
  }
  busy = false;
  render();
  const r = $("#result");
  if (r) r.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- crop box on the preview
function attachCrop(cv) {
  let start = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  cv.addEventListener("pointerdown", (e) => { if (busy) return; start = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
  cv.addEventListener("pointermove", (e) => {
    if (!start) return;
    const p = pos(e);
    crop = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
    drawPreview();
  });
  const end = () => {
    if (!start) return;
    start = null;
    if (crop && (crop.w < 0.04 || crop.h < 0.03)) crop = null; // a tap, not a box
    drawPreview();
    const b = $("#btn-whole"); if (b) b.hidden = !crop;
  };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);
}
function drawPreview() {
  const cv = $("#preview");
  if (!cv || !src) return;
  const g = cv.getContext("2d");
  g.drawImage(src, 0, 0, cv.width, cv.height);
  if (crop) {
    const x = crop.x * cv.width, y = crop.y * cv.height, w = crop.w * cv.width, hh = crop.h * cv.height;
    g.fillStyle = "rgba(0,0,0,.45)";
    g.fillRect(0, 0, cv.width, y); g.fillRect(0, y + hh, cv.width, cv.height - y - hh);
    g.fillRect(0, y, x, hh); g.fillRect(x + w, y, cv.width - x - w, hh);
    g.strokeStyle = "#facc15"; g.lineWidth = Math.max(2, cv.width / 300);
    g.strokeRect(x, y, w, hh);
  }
}

// ---------- the medicine card
function doseLine(l) {
  const amt = (TERMS.AMT && TERMS.AMT[l.a]) || l.a;
  const bits = [dz(amt), term("FREQ", l.f)];
  for (const o of l.o || []) bits.push(term("NOTE", o));
  if (l.days) bits.push(T(UI.forDays, { n: n2(l.days) }));
  if (l.upto) bits.push(T(UI.upToDays, { n: n2(l.upto) }));
  if (l.m) bits.push(T(UI.max, { v: dz((TERMS.AMT && TERMS.AMT[l.m]) || l.m) }));
  return h("li", {}, l.for ? h("b", {}, T(UI.doseFor, { u: term("USE", l.for) }), " ") : null, bits.filter(Boolean).join(", "));
}
function card(d, strengths = [], main = true) {
  const row = (label, body, cls = "") => h("div", { class: "row " + cls }, h("h3", {}, label), body);
  return h("article", { class: "card" + (main ? " main" : ""), id: "m-" + d.id },
    h("header", { class: "card-head" },
      h("h2", {}, d.n),
      h("p", { class: "cls" }, term("CLASS", d.c)),
      d.k ? h("p", { class: "muted small" }, T(UI.combo), ": ", d.k.map((p) => p.split("|")[0]).join(" + ")) : null,
      strengths.length ? h("p", { class: "strength" }, T(UI.strengthOnPack), ": ", h("b", {}, n2(strengths.map((s) => s.label).join(" + ")))) : null),
    row(T(UI.usedFor), h("ul", {}, d.u.map((u) => h("li", {}, term("USE", u))))),
    row(T(UI.dose), h("div", {}, h("ul", {}, d.d.map(doseLine)), h("p", { class: "muted small" }, T(UI.doseNote)))),
    row(T(UI.children), h("p", {}, T(UI.childNote)), "warn"),
    row(T(UI.pregnancy), h("p", {}, term("PREG", d.p))),
    h("div", { class: "pair" }, row(T(UI.kidney), h("p", {}, term("ORGAN", d.r))), row(T(UI.liver), h("p", {}, term("ORGAN", d.l)))),
    d.x.length ? row(T(UI.cautions), h("ul", { class: "cautions" }, d.x.map((x) => h("li", {}, term("WARN", x))))) : null,
    row(T(UI.brands), h("p", { class: "muted" }, T(UI.brandsNote))),
    h("p", { class: "guide-link" }, h("a", { class: "btn", href: guideUrl(lang, d.id) }, "📖 " + T(READ_GUIDE))),
    h("p", { class: "safety" }, "⚠️ " + T(UI.safety)));
}

// ---------- page
function header() {
  return h("header", { class: "top" },
    h("a", { class: "brand", href: "/" }, h("span", { class: "dot" }), h("span", { class: "name" }, "Tapatomy")),
    h("a", { class: "crumb", href: "/meds/" }, T(UI.section)),
    h("span", { class: "spacer" }),
    h("select", { id: "sel-lang", class: "chip", "aria-label": T(UI.language), onchange: async (e) => {
      lang = e.target.value; localStorage.setItem("lang", lang);
      TERMS = await loadTerms(lang); render();
    } }, Object.entries(LANGS).map(([k, v]) => { const o = h("option", { value: k }, v); if (k === lang) o.selected = true; return o; })),
    h("button", { class: "chip", id: "btn-theme", "aria-label": T(UI.theme), onclick: () => {
      const c = localStorage.getItem("theme") || "system";
      const next = THEMES[(THEMES.indexOf(c) + 1) % THEMES.length];
      localStorage.setItem("theme", next); applyTheme(next);
    } }, "◐"));
}
function footer() {
  return h("footer", { class: "foot" },
    h("p", { class: "muted small" }, T(UI.safety)),
    T(UI.machine) ? h("p", { class: "muted small" }, T(UI.machine)) : null,
    h("p", { class: "links small" },
      h("a", { href: "/" }, "Tapatomy 3D"),
      h("a", { href: "/topics/" }, T(UI.topics)),
      h("a", { href: "/calc/" }, T(UI.calcs)),
      h("a", { href: "/repos/" }, T(UI.repos)),
      h("a", { href: "/about/" }, T(UI.about)),
      h("a", { href: "https://buymeacoffee.com/njmsaikat" }, "☕ Buy me a coffee")));
}
function searchBox() {
  const list = h("div", { id: "search-results", class: "search-results" });
  const input = h("input", { type: "search", id: "q", class: "search", placeholder: T(UI.searchLabel), "aria-label": T(UI.searchLabel), autocomplete: "off", spellcheck: "false", value: query,
    oninput: (e) => { query = e.target.value; fillSearch(list); } });
  fillSearch(list);
  input.title = T(UI.searchHint);
  return h("section", { class: "searchbox" }, h("div", { class: "searchrow" }, h("span", { class: "glass", "aria-hidden": "true" }, "⌕"), input), list);
}
function fillSearch(list) {
  const ids = query.trim() ? search(query, INDEX) : [];
  list.replaceChildren(...(query.trim().length >= 2 && !ids.length ? [h("p", { class: "muted small" }, T(UI.noResults))] : []),
    ...ids.map((id) => { const d = byId(id); return h("a", { class: "hit", href: "#" + id }, h("b", {}, d.n), h("span", { class: "muted small" }, term("CLASS", d.c))); }));
}
function scanner() {
  const camera = h("input", { type: "file", id: "in-camera", accept: "image/*", capture: "environment", hidden: true, onchange: (e) => choose(e.target.files[0]) });
  const pick = h("input", { type: "file", id: "in-file", accept: "image/*", hidden: true, onchange: (e) => choose(e.target.files[0]) });
  const out = [];
  if (!src) {
    out.push(h("section", { class: "start" },
      h("button", { class: "btn huge", onclick: () => $("#in-camera").click() }, "📷 " + T(UI.takePhoto)),
      h("button", { class: "chip big", onclick: () => $("#in-file").click(), "aria-label": T(UI.upload), title: T(UI.upload) }, "🖼", h("span", { class: "lbl" }, " " + T(UI.upload))),
      camera, pick));
    if (firstRun()) out.push(h("p", { class: "muted small hint" }, T(UI.ocrSize, { mb: n2(OCR_MB) })));
  } else {
    const s = Math.min(1, 900 / src.width);
    const cv = h("canvas", { id: "preview", width: Math.round(src.width * s), height: Math.round(src.height * s), "aria-label": T(UI.cropHint) });
    out.push(h("section", { class: "shot" },
      h("div", { class: "frame" }, cv),
      h("p", { class: "muted small hint" }, T(UI.cropHint)),
      h("div", { class: "dock" },
        h("button", { class: "icon", disabled: busy, title: T(UI.newPhoto), "aria-label": T(UI.newPhoto), onclick: () => $("#in-camera").click() }, "📷"),
        h("button", { class: "icon", disabled: busy, title: T(UI.upload), "aria-label": T(UI.upload), onclick: () => $("#in-file").click() }, "🖼"),
        h("button", { class: "icon", disabled: busy, title: T(UI.rotate), "aria-label": T(UI.rotate), onclick: () => { src = toCanvas(src, 90); crop = null; render(); } }, "↻"),
        h("button", { class: "icon", id: "btn-whole", hidden: !crop, title: T(UI.wholePicture), "aria-label": T(UI.wholePicture), onclick: () => { crop = null; drawPreview(); $("#btn-whole").hidden = true; } }, "⤢"),
        h("span", { class: "spacer" }),
        h("button", { class: "btn", disabled: busy, onclick: scanNow }, "🔎 " + T(UI.readAgain))),
      camera, pick));
  }
  out.push(h("p", { id: "status", class: "status" + (busy ? " busy" : ""), "aria-live": "polite" }, status));
  return out;
}
function results() {
  if (!result) return null;
  const { text, matches } = result;
  const best = matches.filter((m) => m.score >= 0.6);
  const top = best[0];
  const rest = best.slice(1, 4);
  return h("section", { id: "result", class: "result" },
    top ? h("p", { class: "found" }, "✅ " + T(UI.found) + ": ", h("b", {}, byId(top.id).n), top.strengths.length ? " · " + n2(top.strengths.map((s) => s.label).join(" + ")) : "") : h("p", { class: "notfound" }, T(UI.notFound)),
    top ? card(byId(top.id), top.strengths) : null,
    rest.length ? h("div", { class: "also" }, h("h2", {}, T(UI.alsoFound)), rest.map((m) => h("details", { class: "mini" }, h("summary", {}, h("b", {}, byId(m.id).n), " · ", term("CLASS", byId(m.id).c)), card(byId(m.id), [], false)))) : null,
    h("details", { class: "ocrtext" }, h("summary", { class: "muted small" }, T(UI.ocrText)), h("pre", {}, text.trim() || "—")));
}
function hashCard() {
  const id = decodeURIComponent(location.hash.slice(1));
  const d = id && byId(id);
  if (!d) return null;
  return h("section", { id: "result", class: "result" }, card(d, parseStrengths(query)), h("p", {}, h("a", { href: "#", onclick: (e) => { e.preventDefault(); history.replaceState(null, "", location.pathname); render(); } }, "← " + T(UI.back))));
}
function render() {
  document.documentElement.lang = lang;
  const main = h("main", { class: "wrap" });
  const fromHash = hashCard();
  main.append(...[
    src || fromHash ? h("h1", { class: "small-title" }, T(UI.section)) : h("section", { class: "hero" }, h("h1", {}, T(UI.title)), h("p", { class: "lead" }, T(UI.lead))),
    h("p", { class: "privacy" }, "🔒 " + T(UI.privacy)),
    ...(fromHash ? [fromHash] : []),
    ...scanner(),
    fromHash ? null : results(),
    searchBox(),
    h("p", { class: "guide-all" }, h("a", { href: guideUrl(lang) }, "📖 " + T(ALL_GUIDES))),
    src || result || fromHash ? null : h("p", { class: "muted small" }, "⚠️ " + T(UI.safety)),
    h("details", { class: "more" }, h("summary", {}, "ⓘ " + T(UI.howTitle)),
      h("ol", { class: "how" }, UI.how.map((s) => h("li", {}, T(s)))),
      h("p", { class: "muted small" }, T(UI.noPills)),
      h("p", { class: "muted small" }, T(UI.allergy))),
    h("details", { class: "more" }, h("summary", {}, "ⓘ " + T(UI.sources)),
      h("p", { class: "muted small" }, T(UI.sourcesText, { n: n2(DRUGS.length) })),
      h("p", { class: "muted small" }, h("b", {}, T(UI.listTitle), ` (${n2(DRUGS.length)}): `),
        [...DRUGS].sort((a, b) => a.n.localeCompare(b.n)).flatMap((d, i) => [i ? " · " : "", h("a", { href: "#" + d.id }, d.n)])))].filter(Boolean));
  const active = document.activeElement && document.activeElement.id === "q";
  document.body.replaceChildren(header(), main, footer());
  applyTheme(localStorage.getItem("theme") || "system");
  const cv = $("#preview");
  if (cv) { attachCrop(cv); drawPreview(); }
  if (active) { const q = $("#q"); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}
addEventListener("hashchange", () => { render(); const r = $("#result"); if (r) r.scrollIntoView({ block: "start" }); });
// paste or drop a picture anywhere
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => { e.preventDefault(); const f = [...(e.dataTransfer.files || [])].find((x) => x.type.startsWith("image/")); if (f) choose(f); });
addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/")); if (f) choose(f); });

(async () => {
  const [drugs, terms] = await Promise.all([fetch("/meds/data/drugs.json").then((r) => r.json()), loadTerms(lang)]);
  DRUGS = drugs; TERMS = terms; INDEX = buildIndex(DRUGS);
  render();
  if (location.hash) { const r = $("#result"); if (r) r.scrollIntoView({ block: "start" }); }
  printSignature();
})();
