// Tapatomy lab report explainer: type values from a report, see low / in range / high with a plain-language meaning.
// The range printed on the person's own report wins; a cited typical adult range is only a fallback.
// Privacy: values stay on the device. sessionStorage by default (gone when the tab closes); localStorage only when the
// person switches on "Keep on this phone". "Delete" wipes both.
// Pages (pre-rendered by build.mjs) mount the app into #app and keep their static article below it.
import { PANELS, TESTS, BYID, SOURCES, DENGUE, DENGUE_INFO, panelTests, isDengueSeason } from "./tests.js";
import { evaluate, derived, normalizeReport, sortResults, search, typical, rangeText, fmtIn, parseRange } from "./engine.js";
import { LANGS, UI, tr } from "./strings.js";
import { printSignature } from "../../src/signature.js";

const $ = (s, el = document) => el.querySelector(s);
// replaceChildren() would print null and arrays as text: flatten and drop empties first
const put = (el, ...kids) => el.replaceChildren(...kids.flat(3).filter((k) => k != null && k !== false && k !== ""));
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(3)) if (k != null && k !== false && k !== "") el.append(k.nodeType ? k : String(k));
  return el;
};

// ---------- language: saved choice, else the page's language, else the browser's
const body = document.body;
const pickLang = () => {
  const saved = localStorage.getItem("lang");
  if (LANGS[saved]) return saved;
  if (LANGS[body.dataset.lang] && body.dataset.lang !== "en") return body.dataset.lang;
  for (const l of navigator.languages || [navigator.language || ""]) { const c = String(l).toLowerCase().slice(0, 2); if (LANGS[c]) return c; }
  return "bn";
};
let lang = pickLang();
let DICT = {};
async function loadLang(l) {
  DICT = {};
  if (l === "en" || l === "bn") return;
  try { const r = await fetch(`/labs/lang/${l}.json`); if (r.ok) DICT = await r.json(); } catch { /* offline, not cached: English */ }
}
const T = (o, vars) => tr(o, lang, DICT, vars);
const BN = "০১২৩৪৫৬৭৮৯";
const n2 = (s) => (lang === "bn" ? String(s).replace(/[0-9]/g, (d) => BN[d]) : String(s).replace(/[০-৯]/g, (d) => BN.indexOf(d)));
const pageUrl = (id) => (lang === "en" ? `/labs/${id}/` : `/labs/${lang}/${id}/`);

// ---------- theme (shares Tapatomy's "theme" key; System is the default)
const THEMES = ["system", "dark", "light"];
const THEME_ICON = { system: "◐", dark: "☾", light: "☀" };
function applyTheme(tn) {
  document.documentElement.dataset.theme = tn;
  const b = $("#btn-theme");
  if (b) { b.textContent = THEME_ICON[tn]; b.title = `${T(UI.theme)}: ${tn}`; }
}

// ---------- state
const KEY = "labs.report";
const keep = () => localStorage.getItem("labs.keep") === "1";
function load() {
  let raw = null;
  try { raw = JSON.parse((keep() ? localStorage : sessionStorage).getItem(KEY) || "null"); } catch { /* ignore */ }
  return normalizeReport(raw);
}
let S = load();
function save() {
  const json = JSON.stringify(S);
  if (keep()) { localStorage.setItem(KEY, json); sessionStorage.removeItem(KEY); } else { sessionStorage.setItem(KEY, json); localStorage.removeItem(KEY); }
}
const item = (id) => S.items.find((x) => x.id === id);
function addTests(ids) {
  for (const id of ids) if (BYID[id] && !item(id)) S.items.push({ id, val: "", u: 0, range: "", q: "", src: "manual" });
  save();
}
// A test or panel page puts its own tests at the top of the list.
function toFront(ids) {
  addTests(ids);
  S.items = [...ids.map(item).filter(Boolean), ...S.items.filter((x) => !ids.includes(x.id))];
  save();
}
if (body.dataset.page === "test") toFront([body.dataset.id]);
if (body.dataset.page === "panel") toFront(panelTests(body.dataset.id));

// ---------- shell
function header() {
  return h("header", { class: "top" },
    h("a", { class: "brand", href: "/", "aria-label": "Tapatomy home" }, h("span", { class: "dot" }), h("span", { class: "name" }, "Tapatomy")),
    h("a", { class: "crumb", href: lang === "en" ? "/labs/" : `/labs/${lang}/` }, T(UI.section)),
    h("span", { class: "spacer" }),
    h("select", { class: "chip", id: "sel-lang", "aria-label": T(UI.language), onchange: async (e) => { lang = e.target.value; localStorage.setItem("lang", lang); await loadLang(lang); render(); } },
      Object.entries(LANGS).map(([k, name]) => { const o = h("option", { value: k }, name); o.selected = k === lang; return o; })),
    h("button", { class: "chip", id: "btn-theme", "aria-label": T(UI.theme), onclick: () => {
      const cur = localStorage.getItem("theme") || "system";
      const next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
      localStorage.setItem("theme", next); applyTheme(next);
    } }, "◐"));
}
function footer() {
  return h("footer", { class: "foot" },
    h("p", { class: "muted small" }, T(UI.notDx), " ", T(UI.privacy), " ", T(UI.offline)),
    T(UI.machine) ? h("p", { class: "muted small" }, T(UI.machine)) : null,
    h("p", { class: "links small" },
      h("a", { href: "/" }, "Tapatomy 3D"),
      h("a", { href: "/calc/" }, T(UI.calcs)),
      h("a", { href: "/about/" }, T(UI.about)),
      h("a", { href: "https://buymeacoffee.com/njmsaikat" }, "☕ Buy me a coffee")));
}

// ---------- profile row
function profileRow() {
  const p = S.profile;
  const seg = (v, label) => h("button", { type: "button", class: `seg ${p.sex === v ? "on" : ""}`, "aria-pressed": String(p.sex === v),
    onclick: () => { p.sex = v; if (v === "m") p.preg = false; save(); render(); } }, T(label));
  return h("div", { class: "prof" },
    h("div", { class: "segs", role: "group" }, seg("f", UI.female), seg("m", UI.male)),
    h("label", { class: "agebox" }, h("span", { class: "muted small" }, T(UI.age)),
      h("input", { type: "text", inputmode: "numeric", maxlength: 3, value: p.age ?? "", "aria-label": T(UI.age),
        oninput: (e) => { const a = parseInt(String(e.target.value).replace(/[০-৯]/g, (d) => BN.indexOf(d)), 10); p.age = a >= 0 && a <= 120 ? a : null; save(); refresh(); } })),
    p.sex === "f" ? h("button", { type: "button", class: `chip ${p.preg ? "on" : ""}`, "aria-pressed": String(p.preg), onclick: () => { p.preg = !p.preg; save(); render(); } }, T(UI.pregnant)) : null);
}

// ---------- search + panels
function finder() {
  const list = h("ul", { class: "sugg", role: "listbox", hidden: true });
  const q = h("input", { type: "search", class: "search", placeholder: T(UI.search), "aria-label": T(UI.search), autocomplete: "off", enterkeyhint: "search" });
  const pick = (id) => { addTests([id]); q.value = ""; list.hidden = true; render(); focusRow(id); };
  q.addEventListener("input", () => {
    const ids = search(q.value, (t) => T(t.name)).slice(0, 7);
    put(list, ids.map((id) => h("li", {}, h("button", { type: "button", onclick: () => pick(id) }, T(BYID[id].name), item(id) ? " ✓" : ""))));
    list.hidden = !ids.length;
  });
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") { const b = $("button", list); if (b) { e.preventDefault(); b.click(); } } });
  const season = isDengueSeason(new Date().getMonth() + 1);
  const chips = h("div", { class: "panels", role: "group", "aria-label": T(UI.panels) },
    PANELS.map((pn) => {
      const ids = panelTests(pn.id);
      const on = ids.every((id) => item(id));
      return h("button", { type: "button", class: `chip ${on ? "on" : ""} ${pn.id === "dengue" && season ? "season" : ""}`, "aria-pressed": String(on),
        onclick: () => { addTests(ids); render(); focusRow(ids[0]); } }, T(pn.name));
    }));
  return h("div", { class: "finder" }, h("div", { class: "sbox" }, q, list), chips);
}
function focusRow(id) {
  const el = document.getElementById(`v-${id}`);
  if (el) { el.closest(".row").scrollIntoView({ block: "nearest", behavior: "smooth" }); el.focus({ preventScroll: true }); }
}

// ---------- entry rows
const statusPill = (res) => (res?.status ? h("span", { class: `pill ${res.status}` }, T(UI.status[res.status])) : null);
function entryRow(it) {
  const test = BYID[it.id];
  const p = S.profile;
  const pill = h("span", { class: "pillbox" });
  const setPill = () => { const res = evaluate(it.id, it, p); put(pill, statusPill(res)); };
  const rm = h("button", { type: "button", class: "x", "aria-label": `${T(UI.remove)}: ${T(test.name)}`, onclick: () => { S.items = S.items.filter((x) => x !== it); save(); render(); } }, "×");
  const head = h("div", { class: "rh" }, h("b", {}, T(test.name)), pill, rm);
  let inputs, hint = null;
  if (test.kind === "qual") {
    inputs = h("div", { class: "qopts", role: "group", "aria-label": T(test.name) },
      test.options.map((o) => h("button", { type: "button", id: o === test.options[0] ? `v-${it.id}` : null, class: `chip ${it.q === o.v ? "on" : ""}`, "aria-pressed": String(it.q === o.v),
        onclick: (e) => { it.q = it.q === o.v ? "" : o.v; save(); for (const b of e.target.parentNode.children) b.classList.toggle("on", false); if (it.q) e.target.classList.add("on"); setPill(); refresh(); } }, T(o.label))));
  } else {
    const own = parseRange(it.range) || [null, null];
    const fmt = (x) => (x == null ? "" : String(x));
    const lo = h("input", { type: "text", inputmode: "decimal", class: "rng", placeholder: "–", value: fmt(own[0]), "aria-label": `${T(UI.range)} min` });
    const hi = h("input", { type: "text", inputmode: "decimal", class: "rng", placeholder: "–", value: fmt(own[1]), "aria-label": `${T(UI.range)} max` });
    const setRange = () => { const a = lo.value.trim(), b = hi.value.trim(); it.range = a && b ? `${a}-${b}` : b ? `<=${b}` : a ? `>=${a}` : ""; };
    const val = h("input", { type: "text", inputmode: "decimal", id: `v-${it.id}`, class: "val", value: it.val, autocomplete: "off", "aria-label": `${T(test.name)}: ${T(UI.value)}` });
    const unit = test.units.length > 1
      ? h("select", { class: "unit", "aria-label": T(UI.unit) }, test.units.map((u, i) => { const o = h("option", { value: i }, u.u); o.selected = i === it.u; return o; }))
      : h("span", { class: "unit fixed" }, test.units[0].u);
    const typ = typical(test, p);
    const hintEl = h("p", { class: "hint muted small" });
    const setHint = () => { hintEl.textContent = typ ? n2(`${T(UI.typical)}: ${rangeText(test, typ, it.u)} ${test.units[it.u].u}`) : T(UI.noTypical); };
    const onInput = () => { it.val = val.value; setRange(); save(); setPill(); refresh(); };
    val.addEventListener("input", onInput); lo.addEventListener("input", onInput); hi.addEventListener("input", onInput);
    if (unit.tagName === "SELECT") unit.addEventListener("change", () => { it.u = +unit.value; save(); setPill(); setHint(); refresh(); });
    setHint(); hint = hintEl;
    inputs = h("div", { class: "ri" },
      h("label", { class: "f" }, h("span", {}, T(UI.value)), val),
      h("label", { class: "f" }, h("span", {}, T(UI.unit)), unit),
      h("div", { class: "f rr" }, h("span", {}, T(UI.range)), h("div", { class: "pair" }, lo, h("i", {}, "–"), hi)));
  }
  setPill();
  return h("div", { class: "row" }, head, inputs, hint, test.note && test.units?.[0]?.u === "/HPF" ? h("p", { class: "hint muted small" }, T(test.note)) : null);
}

// ---------- result cards
function explain(test, open) {
  const src = test.src.map((k) => SOURCES[k]).filter(Boolean);
  const blk = (label, o) => (o ? h("div", { class: "blk" }, h("h4", {}, T(label)), h("p", {}, T(o))) : null);
  return h("details", { class: "more", open: open || null },
    h("summary", {}, T(UI.more)),
    blk(UI.what, test.what), blk(UI.whyLow, test.low), blk(UI.whyHigh, test.high), blk(UI.doctor, test.doctor),
    test.note ? h("p", { class: "muted small" }, T(test.note)) : null,
    h("h4", {}, T(UI.sources)),
    h("ol", { class: "src small" }, src.map((s) => h("li", {}, s.text, " ", h("a", { href: s.url, rel: "noopener", target: "_blank" }, "↗")))),
    h("p", { class: "small" }, h("a", { href: pageUrl(test.id) }, T(UI.readMore), " →")));
}
function flagList(flags) {
  return flags.map((f) => h("p", { class: `flag ${f.lvl}` }, h("strong", {}, f.lvl === "urgent" ? "⚠ " : "● ", T(f.lvl === "urgent" ? UI.urgent : UI.soon), ": "), T(f.text)));
}
function resultCard(it, res, der) {
  const test = BYID[it.id];
  const st = res.status || "none";
  const valText = test.kind === "qual" ? T(res.option.label) : `${n2(it.val.trim())} ${test.units[res.u].u}`;
  const meaning = test.kind === "qual"
    ? (res.option.v === "neg" ? test.low : res.status === "normal" ? null : test.high)
    : res.status === "low" ? test.low : res.status === "high" || res.status === "border" ? (res.band ? null : test.high) : null;
  const extra = [];
  if (it.id === "creat") {
    if (der.egfr) {
      const e = der.egfr.eval;
      extra.push(h("p", { class: `extra ${e.status}` }, h("strong", {}, T(UI.egfr), ": ", n2(Math.round(der.egfr.value))), " mL/min/1.73m² · ", T(e.band.text)));
      extra.push(...flagList(e.flags));
    } else if (!(S.profile.age >= 18)) extra.push(h("p", { class: "muted small" }, T(UI.egfrNeedAge)));
  }
  if (it.id === "neut" && der.anc) {
    const a = der.anc;
    extra.push(h("p", { class: `extra ${a.lvl ? "low" : "normal"}` }, h("strong", {}, T(UI.anc), ": ", n2(Math.round(a.value).toLocaleString("en-IN"))), " /cumm"));
    if (a.lvl === "urgent") extra.push(...flagList([{ lvl: "urgent", text: UI.ancLow }]));
    else if (a.lvl === "soon") extra.push(...flagList([{ lvl: "soon", text: UI.ancSoon }]));
    else if (a.lvl === "low") extra.push(h("p", { class: "muted small" }, T(UI.ancMild)));
  }
  const rangeNote = test.kind === "qual" ? null
    : res.from === "report" ? T(UI.usedReport)
    : res.from === "typical" ? n2(T(UI.usedTypical, { r: `${rangeText(test, res.range, res.u)} ${test.units[res.u].u}` }))
    : T(UI.usedNone);
  return h("article", { class: `res st-${st}` },
    h("header", {}, h("b", {}, T(test.name)), h("span", { class: "v" }, valText), statusPill(res)),
    flagList(res.flags),
    res.band ? h("p", { class: "band" }, T(res.band.text)) : null,
    meaning ? h("p", { class: "clamp", onclick: (e) => e.currentTarget.classList.toggle("open") }, T(meaning)) : null,
    extra,
    rangeNote ? h("p", { class: "muted small" }, rangeNote) : null,
    explain(test, false));
}
function dengueCard(der) {
  const pat = der.dengue ? DENGUE[der.dengue] : null;
  const D = DENGUE_INFO;
  const list = (a) => h("ul", {}, a.map((x) => h("li", {}, T(x))));
  return h("article", { class: `res dengue st-${pat ? pat.lvl : "none"}` },
    h("header", {}, h("b", {}, T(UI.dengueResult)), isDengueSeason(new Date().getMonth() + 1) ? h("span", { class: "pill season" }, T(UI.dengueSeason)) : null),
    pat ? h("p", {}, T(pat.text)) : h("p", { class: "muted small" }, T(UI.typeValues)),
    h("div", { class: "warnbox" }, h("h4", {}, "⚠ ", T(D.warnTitle)), list(D.warn), h("h4", {}, T(D.childTitle)), list(D.child)),
    h("details", { class: "more" }, h("summary", {}, T(UI.more)),
      h("p", {}, T(D.timing)), h("p", {}, T(D.critical)), h("p", {}, T(D.care)), h("p", {}, T(D.highRisk)), h("p", { class: "muted small" }, T(D.season)),
      h("h4", {}, T(UI.sources)), h("ol", { class: "src small" }, ["WHO_DENGUE", "BD_DENGUE", "CDC_DENGUE"].map((k) => h("li", {}, SOURCES[k].text, " ", h("a", { href: SOURCES[k].url, rel: "noopener", target: "_blank" }, "↗")))),
      h("p", { class: "small" }, h("a", { href: pageUrl("dengue") }, T(UI.readMore), " →"))));
}

let resultsEl, barEl;
function refresh() {
  if (!resultsEl) return;
  const p = S.profile;
  const entries = Object.fromEntries(S.items.map((x) => [x.id, x]));
  const der = derived(entries, p);
  const rows = S.items.map((it) => ({ it, res: evaluate(it.id, it, p) })).filter((r) => r.res);
  if (der.egfr && !entries.egfr) { /* shown inside the creatinine card */ }
  const sorted = sortResults(rows);
  const need = sorted.filter((r) => r.res.sev >= 2).length;
  const hasDengue = S.items.some((x) => ["ns1", "igm", "igg"].includes(x.id));
  const cards = sorted.map((r) => resultCard(r.it, r.res, der));
  if (hasDengue) {
    const dc = dengueCard(der);
    const pos = der.dengue && DENGUE[der.dengue].lvl !== "normal" ? 0 : cards.length;
    cards.splice(pos, 0, dc);
  }
  put(resultsEl, 
    h("div", { class: "rhd" }, h("h2", {}, T(UI.results)), rows.length ? h("span", { class: `pill ${need ? "high" : "normal"}` }, need ? n2(T(UI.attention, { n: need })) : T(UI.allNormal)) : null),
    S.items.length && !rows.length && !hasDengue ? h("p", { class: "muted" }, T(UI.typeValues)) : null,
    !S.items.length ? h("p", { class: "muted" }, T(UI.start)) : null,
    cards,
    S.items.length ? h("div", { class: "acts" },
      h("label", { class: "keep" }, h("input", { type: "checkbox", checked: keep() || null, onchange: (e) => { localStorage.setItem("labs.keep", e.target.checked ? "1" : "0"); save(); } }),
        h("span", {}, T(UI.save), h("small", { class: "muted" }, " · ", T(UI.saveHint)))),
      h("button", { type: "button", class: "chip danger", onclick: () => {
        if (!confirm(T(UI.delAsk))) return;
        localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); localStorage.removeItem("labs.keep");
        S = normalizeReport(null); render();
      } }, "🗑 ", T(UI.del))) : null);
  if (barEl) {
    barEl.hidden = !rows.length;
    put(barEl, h("button", { type: "button", class: `bar-btn ${need ? "high" : ""}`, onclick: () => resultsEl.scrollIntoView({ behavior: "smooth" }) },
      T(UI.see), " · ", need ? n2(T(UI.attention, { n: need })) : T(UI.allNormal), " ↓"));
    syncBar();
  }
}

// ---------- page
let headerEl, footerEl;
function render() {
  document.documentElement.lang = lang;
  const app = $("#app");
  if (!app) return;
  resultsEl = h("section", { class: "results", id: "results", "aria-live": "polite" });
  barEl = h("div", { class: "bar", hidden: true });
  put(app, 
    h("div", { class: "hero" }, h("h1", {}, T(UI.title)), h("p", { class: "lead" }, T(UI.lead), " ", h("span", { class: "priv" }, "🔒 ", T(UI.privacy)))),
    profileRow(), finder(),
    h("div", { class: "work" }, h("section", { class: "entries", "aria-label": T(UI.section) }, S.items.map(entryRow)), resultsEl),
    barEl);
  const hd = header(), ft = footer();
  const oldHead = headerEl || $("header.top"), oldFoot = footerEl || $("footer.foot");
  oldHead ? oldHead.replaceWith(hd) : document.body.prepend(hd);
  oldFoot ? oldFoot.replaceWith(ft) : document.body.append(ft);
  headerEl = hd; footerEl = ft;
  applyTheme(localStorage.getItem("theme") || "system");
  if (body.dataset.page === "index") document.title = `${T(UI.title)} · Tapatomy`;
  refresh();
  syncBar();
  syncArticle();
}

// "See results" bar only while the results are below the screen (phones; hidden by CSS on wide screens)
function syncBar() {
  if (!barEl || !resultsEl) return;
  barEl.classList.toggle("off", resultsEl.getBoundingClientRect().top < innerHeight - 80);
}
addEventListener("scroll", syncBar, { passive: true });
addEventListener("resize", syncBar);

// The static article on a page is in its own language; once the app speaks another, hide it to avoid mixing.
function syncArticle() {
  const art = $("article.static");
  if (art) art.hidden = (body.dataset.lang || "en") !== lang;
}

loadLang(lang).then(render);
printSignature();
