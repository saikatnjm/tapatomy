// Tapatomy Calculators: renders the list page and each calculator page.
// Pages are pre-rendered by build.mjs (title, formula, references for search engines); this script adds the live form.
import { CALCS, CATS } from "./calcs.js";
import { GROWTH_META, growth, classify, muac, percentile, daysBetween, lmsAt } from "./growth.js";
import { printSignature } from "../../src/signature.js";

const ALL = [...CALCS, GROWTH_META];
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

// ---------- language (shares Tapatomy's "lang" key: bn → Bangla, anything else → English)
let lang = localStorage.getItem("lang") === "bn" ? "bn" : "en";
const L = (o) => (o == null ? "" : typeof o === "string" ? o : o[lang] ?? o.en);
const UI = {
  calcs: { en: "Calculators", bn: "ক্যালকুলেটর" },
  search: { en: "Search calculators…", bn: "ক্যালকুলেটর খুঁজুন…" },
  all: { en: "All calculators", bn: "সব ক্যালকুলেটর" },
  result: { en: "Result", bn: "ফলাফল" },
  fill: { en: "Fill in the fields to see the result.", bn: "ফলাফল দেখতে ঘরগুলো পূরণ করুন।" },
  how: { en: "How it's calculated", bn: "কীভাবে হিসাব হয়" },
  refs: { en: "References", bn: "রেফারেন্স" },
  reset: { en: "Clear", bn: "মুছুন" },
  optional: { en: "optional", bn: "ঐচ্ছিক" },
  disclaimer: { en: "Educational aid for health professionals. Check every result against your own clinical judgement and local guidelines.", bn: "স্বাস্থ্যকর্মীদের শেখার সহায়িকা। প্রতিটি ফলাফল নিজের ক্লিনিক্যাল বিবেচনা ও স্থানীয় গাইডলাইনের সাথে মিলিয়ে নিন।" },
  none: { en: "No calculator found.", bn: "কোনো ক্যালকুলেটর পাওয়া যায়নি।" },
  offline: { en: "Works offline after the first visit. Nothing you type leaves your phone.", bn: "একবার খোলার পর ইন্টারনেট ছাড়াও চলে। আপনি যা লেখেন তা ফোনের বাইরে যায় না।" },
  range: { en: "Outside the expected range", bn: "স্বাভাবিক সীমার বাইরে" },
  copy: { en: "Copy result", bn: "ফলাফল কপি" },
  copied: { en: "Copied", bn: "কপি হয়েছে" },
};
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const toBn = (s) => (lang === "bn" ? String(s).replace(/[0-9]/g, (d) => BN_DIGITS[d]) : String(s));
const parseNum = (s) => {
  if (s == null) return NaN;
  const x = String(s).trim().replace(/[০-৯]/g, (d) => BN_DIGITS.indexOf(d)).replace(",", ".");
  return x === "" ? NaN : Number(x);
};
const fmt = (x, dp) => (typeof x === "number" ? toBn(Number.isFinite(x) ? x.toFixed(dp) : "–") : toBn(x));

// ---------- theme (shares Tapatomy's "theme" key; System is the default)
const THEMES = ["system", "dark", "light"];
const THEME_ICON = { system: "◐", dark: "☾", light: "☀" };
function applyTheme(tn) {
  document.documentElement.dataset.theme = tn;
  const b = $("#btn-theme");
  if (b) { b.textContent = THEME_ICON[tn]; b.title = `Theme: ${tn}`; }
}

// ---------- shell
function header(back) {
  return h("header", { class: "top" },
    h("a", { class: "brand", href: "/", "aria-label": "Tapatomy home" }, h("span", { class: "dot" }), "Tapatomy"),
    h("a", { class: "crumb", href: "/calc/" }, back ? "← " + L(UI.all) : L(UI.calcs)),
    h("span", { class: "spacer" }),
    h("button", { class: "chip", id: "btn-lang", onclick: () => { lang = lang === "bn" ? "en" : "bn"; localStorage.setItem("lang", lang); render(); } }, lang === "bn" ? "English" : "বাংলা"),
    h("button", { class: "chip", id: "btn-theme", "aria-label": "Theme", onclick: () => {
      const cur = localStorage.getItem("theme") || "system";
      const next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
      localStorage.setItem("theme", next); applyTheme(next);
    } }, "◐"),
  );
}
function footer() {
  return h("footer", { class: "foot" },
    h("p", { class: "muted small" }, L(UI.disclaimer), " ", L(UI.offline)),
    h("p", { class: "links small" },
      h("a", { href: "/" }, "Tapatomy 3D"),
      h("a", { href: "/topics/" }, lang === "bn" ? "টপিক" : "Topics"),
      h("a", { href: "https://github.com/saikatnjm/tapatomy" }, "⭐ Star on GitHub"),
      h("a", { href: "https://buymeacoffee.com/njmsaikat" }, "☕ Buy me a coffee")));
}

// ---------- list page
function listPage() {
  const q = h("input", { type: "search", class: "search", placeholder: L(UI.search), "aria-label": L(UI.search), autocomplete: "off" });
  const box = h("div", { class: "cats" });
  const draw = () => {
    const term = q.value.trim().toLowerCase();
    box.replaceChildren();
    let n = 0;
    for (const [cat, name] of Object.entries(CATS)) {
      const items = ALL.filter((c) => c.cat === cat && (!term || [c.title.en, c.title.bn, c.desc.en, c.desc.bn, c.id].join(" ").toLowerCase().includes(term)));
      if (!items.length) continue;
      n += items.length;
      box.append(h("section", { class: "cat" }, h("h2", {}, L(name)),
        h("div", { class: "cards" }, items.map((c) => h("a", { class: "card", href: `/calc/${c.id}/` }, h("strong", {}, L(c.title)), h("span", { class: "muted small" }, L(c.desc)))))));
    }
    if (!n) box.append(h("p", { class: "muted" }, L(UI.none)));
  };
  q.addEventListener("input", draw);
  draw();
  return [h("h1", {}, lang === "bn" ? "ক্লিনিক্যাল ক্যালকুলেটর" : "Clinical calculators"),
    h("p", { class: "muted lead" }, lang === "bn" ? `${toBn(ALL.length)}টি ক্যালকুলেটর, প্রতিটির সাথে মূল সূত্র ও রেফারেন্স।` : `${ALL.length} calculators, each with its formula and original reference.`),
    q, box];
}

// ---------- calculator page
function field(c, i, vals, onChange) {
  const id = `f-${i.id}`;
  const label = h("label", { for: id }, L(i.label), i.optional ? h("span", { class: "muted small" }, ` (${L(UI.optional)})`) : null);
  if (i.type === "chk") {
    return h("label", { class: "check" }, h("input", { type: "checkbox", id, checked: vals[i.id], onchange: (e) => { vals[i.id] = e.target.checked; onChange(); } }),
      h("span", {}, L(i.label)), i.pts ? h("span", { class: "pts" }, toBn((i.pts > 0 ? "+" : "") + i.pts)) : null);
  }
  if (i.type === "sel") {
    if (vals[i.id] == null) vals[i.id] = i.options[0].v;
    const s = h("select", { id, onchange: (e) => { vals[i.id] = e.target.value; onChange(); } }, i.options.map((o) => h("option", { value: o.v, selected: vals[i.id] === o.v }, L(o.label))));
    return h("div", { class: "field" }, label, s);
  }
  if (i.type === "date") {
    return h("div", { class: "field" }, label, h("input", { type: "date", id, value: vals[i.id] || "", oninput: (e) => { vals[i.id] = e.target.value; onChange(); } }));
  }
  // number with optional unit selector
  const units = i.units;
  if (units && vals[`${i.id}__u`] == null) vals[`${i.id}__u`] = 0;
  const inp = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder: i.def != null ? toBn(i.def) : "", value: vals[`${i.id}__raw`] ?? "",
    oninput: (e) => { vals[`${i.id}__raw`] = e.target.value; onChange(); } });
  const unit = units
    ? h("select", { class: "unit", "aria-label": "Unit", onchange: (e) => { vals[`${i.id}__u`] = +e.target.value; onChange(); } }, units.map((u, k) => h("option", { value: k, selected: vals[`${i.id}__u`] === k }, u.u)))
    : h("span", { class: "unit muted" }, L(i.unit));
  return h("div", { class: "field" }, label, h("div", { class: "num" }, inp, unit), h("span", { class: "warn-msg small", id: `${id}-w` }));
}

function readValues(c, vals) {
  const v = {};
  let missing = false;
  for (const i of c.inputs) {
    if (i.type === "chk") v[i.id] = !!vals[i.id];
    else if (i.type === "sel") v[i.id] = vals[i.id] ?? i.options[0].v;
    else if (i.type === "date") { v[i.id] = vals[i.id]; if (!v[i.id]) missing = true; }
    else {
      let x = parseNum(vals[`${i.id}__raw`]);
      if (Number.isNaN(x) && i.def != null) x = i.def;
      const w = document.getElementById(`f-${i.id}-w`);
      if (i.units) x = x * i.units[vals[`${i.id}__u`] ?? 0].f;
      const canonMin = i.min, canonMax = i.max;
      if (w) w.textContent = !Number.isNaN(x) && (x < canonMin || x > canonMax) ? L(UI.range) : "";
      if (Number.isNaN(x) && !i.optional) missing = true;
      v[i.id] = x;
    }
  }
  return { v, missing };
}

function resultCard(res) {
  const unit = L(res.unit);
  return [
    h("div", { class: "big" }, h("span", { class: "value" }, fmt(res.value, res.dp)), unit ? h("span", { class: "unit muted" }, " " + unit) : null),
    h("p", { class: "band" }, L(res.band)),
    res.extra ? h("ul", { class: "extra" }, res.extra.map((e) => h("li", {}, L(e)))) : null,
  ];
}

function refsBlock(c) {
  return h("section", { class: "refs" },
    h("details", {}, h("summary", {}, L(UI.how)), h("p", { class: "formula" }, c.formula)),
    h("h2", {}, L(UI.refs)),
    h("ol", {}, c.refs.map((r) => h("li", { class: "small" }, r.text, " ", r.url ? h("a", { href: r.url, rel: "noopener", target: "_blank" }, "↗") : null))));
}

function calcPage(c) {
  const vals = {};
  const out = h("section", { class: "result", "aria-live": "polite" });
  const update = () => {
    const { v, missing } = readValues(c, vals);
    out.className = "result";
    if (missing) { out.replaceChildren(h("p", { class: "muted" }, L(UI.fill))); return; }
    let res;
    try { res = c.calc(v); } catch { res = null; }
    if (!res || (typeof res.value === "number" && !Number.isFinite(res.value))) {
      out.replaceChildren(h("p", { class: "muted" }, res ? L(res.band) : L(UI.fill)));
      return;
    }
    out.classList.add(`lvl-${res.level}`);
    const copyBtn = h("button", { class: "chip copy", onclick: () => {
      const txt = `${L(c.title)}: ${fmt(res.value, res.dp)} ${L(res.unit)} — ${L(res.band)}`;
      navigator.clipboard?.writeText(txt).then(() => { copyBtn.textContent = L(UI.copied); setTimeout(() => (copyBtn.textContent = L(UI.copy)), 1500); });
    } }, L(UI.copy));
    out.replaceChildren(h("h2", { class: "small muted" }, L(UI.result)), ...resultCard(res), copyBtn);
  };
  const form = h("form", { class: "form", onsubmit: (e) => e.preventDefault() }, c.inputs.map((i) => field(c, i, vals, update)),
    h("button", { type: "reset", class: "chip", onclick: () => { for (const k of Object.keys(vals)) delete vals[k]; setTimeout(() => { render(); }, 0); } }, L(UI.reset)));
  update();
  return [h("h1", {}, L(c.title)), h("p", { class: "muted lead" }, L(c.desc)), h("div", { class: "work" }, form, out), refsBlock(c)];
}

// ---------- growth page
let TABLES = null;
async function tables() {
  if (!TABLES) TABLES = await fetch("/calc/who-growth.json").then((r) => r.json());
  return TABLES;
}
const IND = {
  waz: { en: "Weight-for-age", bn: "বয়স অনুযায়ী ওজন" },
  haz: { en: "Length/height-for-age", bn: "বয়স অনুযায়ী দৈর্ঘ্য/উচ্চতা" },
  whz: { en: "Weight-for-length/height", bn: "দৈর্ঘ্য/উচ্চতা অনুযায়ী ওজন" },
  baz: { en: "BMI-for-age", bn: "বয়স অনুযায়ী BMI" },
};

function growthChart(W, sex, ageDays, wt) {
  // weight-for-age curves −3, −2, 0, +2, +3 SD with the child's point
  const tab = W[`wfa_${sex}`];
  const maxD = Math.min(1826, Math.max(365, Math.ceil((ageDays + 90) / 365) * 365));
  const lines = [-3, -2, 0, 2, 3].map((z) => {
    const pts = [];
    for (let d = 0; d <= maxD; d += 15) { const [Lm, M, S] = lmsAt(tab, d); pts.push([d, M * (1 + Lm * S * z) ** (1 / Lm)]); }
    return { z, pts };
  });
  const maxW = Math.ceil(Math.max(lines[4].pts.at(-1)[1], wt || 0) + 1);
  const X = (d) => 34 + (d / maxD) * 300, Y = (w) => 190 - (w / maxW) * 175;
  const svg = (tag, a) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
  const root = svg("svg", { viewBox: "0 0 345 215", class: "chart", role: "img", "aria-label": L(IND.waz) });
  for (let w = 0; w <= maxW; w += maxW > 20 ? 5 : 2) { root.append(svg("line", { x1: 34, x2: 334, y1: Y(w), y2: Y(w), class: "grid" })); const tx = svg("text", { x: 28, y: Y(w) + 3, class: "ax", "text-anchor": "end" }); tx.textContent = toBn(w); root.append(tx); }
  for (let y = 0; y <= maxD / 365; y++) { const tx = svg("text", { x: X(y * 365), y: 205, class: "ax", "text-anchor": "middle" }); tx.textContent = toBn(y) + (lang === "bn" ? " বছর" : "y"); root.append(tx); }
  for (const { z, pts } of lines) root.append(svg("polyline", { points: pts.map(([d, w]) => `${X(d).toFixed(1)},${Y(w).toFixed(1)}`).join(" "), class: `sd sd${z}` }));
  if (wt) root.append(svg("circle", { cx: X(ageDays), cy: Y(wt), r: 5, class: "me" }));
  const cap = h("p", { class: "small muted" }, (lang === "bn" ? "বয়স অনুযায়ী ওজন (কেজি)। লাইন: −৩, −২, ০ (মধ্যমা), +২, +৩ SD। " : "Weight-for-age (kg). Lines: −3, −2, 0 (median), +2, +3 SD. ") + (sex === "m" ? (lang === "bn" ? "ছেলে" : "Boys") : lang === "bn" ? "মেয়ে" : "Girls"));
  return h("figure", { class: "fig" }, root, cap);
}

function growthPage() {
  const c = GROWTH_META;
  const today = new Date().toISOString().slice(0, 10);
  const vals = { sex: "m", visit: today, measured: "lying", oed: false };
  const out = h("section", { class: "result", "aria-live": "polite" });
  const update = async () => {
    const W = await tables();
    const ageDays = vals.dob ? daysBetween(vals.dob, vals.visit || today) : NaN;
    const wt = parseNum(vals.wt), ht = parseNum(vals.ht), mu = parseNum(vals.muac);
    out.className = "result";
    if (!(ageDays >= 0)) { out.replaceChildren(h("p", { class: "muted" }, L(UI.fill))); return; }
    if (ageDays > 1826) { out.replaceChildren(h("p", { class: "muted" }, lang === "bn" ? "এই হিসাব ০–৫ বছরের শিশুদের জন্য (WHO Child Growth Standards)।" : "This calculator covers 0–5 years (WHO Child Growth Standards).")); return; }
    const g = growth(W, { sex: vals.sex, ageDays, wt, ht, measured: vals.measured });
    const months = Math.floor(ageDays / 30.4375);
    const ageTxt = lang === "bn" ? `বয়স: ${toBn(Math.floor(months / 12))} বছর ${toBn(months % 12)} মাস (${toBn(ageDays)} দিন)` : `Age: ${Math.floor(months / 12)} y ${months % 12} m (${ageDays} days)`;
    const rows = ["waz", "haz", "whz", "baz"].filter((k) => g[k] != null).map((k) => {
      const [band, lvl] = classify(k, g[k]);
      return h("tr", { class: `lvl-${lvl}` }, h("th", {}, L(IND[k])), h("td", { class: "z" }, fmt(g[k], 2)), h("td", { class: "small muted" }, fmt(percentile(g[k]), 1) + (lang === "bn" ? " পার্সেন্টাইল" : " pct")), h("td", {}, L(band)));
    });
    const notes = [];
    if (vals.oed) notes.push(h("li", { class: "lvl-bad" }, lang === "bn" ? "দুই পায়ে পিটিং ইডিমা = মারাত্মক তীব্র অপুষ্টি (SAM), z-স্কোর যা-ই হোক। ওজনভিত্তিক z-স্কোর ভুল দেখাতে পারে।" : "Bilateral pitting oedema = severe acute malnutrition (SAM) regardless of z-scores. Weight-based z-scores are unreliable."));
    if (!Number.isNaN(mu)) { const [b, lv] = muac(mu, ageDays / 30.4375); notes.push(h("li", { class: `lvl-${lv}` }, "MUAC: ", L(b))); }
    if (vals.measured === "standing" && ageDays < 731) notes.push(h("li", { class: "small muted" }, lang === "bn" ? "২ বছরের কম, দাঁড়িয়ে মাপা: +০.৭ সেমি যোগ করা হয়েছে।" : "Under 2 years measured standing: 0.7 cm added."));
    if (vals.measured === "lying" && ageDays >= 731) notes.push(h("li", { class: "small muted" }, lang === "bn" ? "২ বছর বা বেশি, শুইয়ে মাপা: ০.৭ সেমি বাদ দেওয়া হয়েছে।" : "2 years or older measured lying: 0.7 cm subtracted."));
    out.replaceChildren(
      h("h2", { class: "small muted" }, L(UI.result)), h("p", {}, ageTxt),
      rows.length ? h("table", { class: "ztab" }, h("tbody", {}, rows)) : h("p", { class: "muted" }, L(UI.fill)),
      notes.length ? h("ul", { class: "extra" }, notes) : null,
      !Number.isNaN(wt) ? growthChart(W, vals.sex, ageDays, wt) : null);
  };
  const F = (id, label, attrs = {}, unit) => h("div", { class: "field" }, h("label", { for: `g-${id}` }, L(label)),
    h("div", { class: "num" }, h("input", { id: `g-${id}`, type: "text", inputmode: "decimal", autocomplete: "off", oninput: (e) => { vals[id] = e.target.value; update(); }, ...attrs }), unit ? h("span", { class: "unit muted" }, L(unit)) : null));
  const S = (id, label, options) => h("div", { class: "field" }, h("label", { for: `g-${id}` }, L(label)),
    h("select", { id: `g-${id}`, onchange: (e) => { vals[id] = e.target.value; update(); } }, options.map(([v, en, bn]) => h("option", { value: v, selected: vals[id] === v }, lang === "bn" ? bn : en))));
  const D = (id, label) => h("div", { class: "field" }, h("label", { for: `g-${id}` }, L(label)), h("input", { id: `g-${id}`, type: "date", value: vals[id] || "", max: today, oninput: (e) => { vals[id] = e.target.value; update(); } }));
  const form = h("form", { class: "form", onsubmit: (e) => e.preventDefault() },
    S("sex", { en: "Sex", bn: "লিঙ্গ" }, [["m", "Boy", "ছেলে"], ["f", "Girl", "মেয়ে"]]),
    D("dob", { en: "Date of birth", bn: "জন্ম তারিখ" }),
    D("visit", { en: "Date measured", bn: "মাপার তারিখ" }),
    F("wt", { en: "Weight", bn: "ওজন" }, {}, { en: "kg", bn: "কেজি" }),
    F("ht", { en: "Length / height", bn: "দৈর্ঘ্য / উচ্চতা" }, {}, { en: "cm", bn: "সেমি" }),
    S("measured", { en: "Measured", bn: "কীভাবে মাপা" }, [["lying", "Lying down (length)", "শুইয়ে (দৈর্ঘ্য)"], ["standing", "Standing (height)", "দাঁড়িয়ে (উচ্চতা)"]]),
    F("muac", { en: "MUAC (optional)", bn: "MUAC (ঐচ্ছিক)" }, {}, { en: "mm", bn: "মিমি" }),
    h("label", { class: "check" }, h("input", { type: "checkbox", onchange: (e) => { vals.oed = e.target.checked; update(); } }), h("span", {}, lang === "bn" ? "দুই পায়ে পিটিং ইডিমা আছে" : "Bilateral pitting oedema")));
  update();
  return [h("h1", {}, L(c.title)), h("p", { class: "muted lead" }, L(c.desc)), h("div", { class: "work" }, form, out), refsBlock(c)];
}

// ---------- router
function render() {
  document.documentElement.lang = lang;
  const id = document.body.dataset.calc;
  const c = ALL.find((x) => x.id === id);
  const main = h("main", { class: "wrap" }, c ? (c.id === "growth" ? growthPage() : calcPage(c)) : listPage());
  document.body.replaceChildren(header(!!c), main, footer());
  applyTheme(localStorage.getItem("theme") || "system");
  if (c) document.title = `${L(c.title)} · Tapatomy`;
}

render();
printSignature();
