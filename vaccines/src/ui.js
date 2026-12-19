// Tapatomy vaccine schedule: due dates from a birth date, ticks kept on this device, printable card, .ics reminders.
// build.mjs pre-renders a landing page per language for search engines; this script replaces its body with the app.
// Views: ?view= (child) · ?view=women (HPV, Td) · ?view=info (what each vaccine does, side effects, sources)
import { SCHED, VACCINES, TD, REFS, plan, nextTd, ageParts, catchUp, addAge, SCHEDULE_CHECKED } from "./schedule.js";
import { LANGS, UI, VISIT, VACCINE, DISEASE, SIDE, tr } from "./strings.js";
import { makeIcs } from "./ics.js";
import { getCountry } from "../../shared/country.js";
import { printSignature } from "../../src/signature.js";

const $ = (s, el = document) => el.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else if (k === "checked") el.checked = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : String(k));
  return el;
};

// ---------- language and theme (Tapatomy's shared "lang" / "theme" keys)
const pageLang = document.documentElement.dataset.page; // the landing page's own language (set by build.mjs)
const pickLang = () => {
  const saved = localStorage.getItem("lang");
  if (LANGS[saved]) return saved;
  if (LANGS[pageLang]) return pageLang;
  for (const l of navigator.languages || [navigator.language || ""]) { const c = String(l).toLowerCase().slice(0, 2); if (LANGS[c]) return c; }
  return "bn";
};
let lang = pickLang();
let DICT = {};
const T = (o, vars) => tr(o, lang, vars, DICT);
async function loadLang(l) {
  DICT = {};
  if (l === "en" || l === "bn") return;
  try { const r = await fetch(`/vaccines/lang/${l}.json`); if (r.ok) DICT = await r.json(); } catch { /* offline and not cached: English */ }
}
const BN = "০১২৩৪৫৬৭৮৯";
const n2 = (s) => (lang === "bn" ? String(s).replace(/[0-9]/g, (d) => BN[d]) : String(s));
const THEMES = ["system", "dark", "light"];
const THEME_ICON = { system: "◐", dark: "☾", light: "☀" };
function applyTheme(tn) {
  document.documentElement.dataset.theme = tn;
  const b = $("#btn-theme");
  if (b) { b.textContent = THEME_ICON[tn]; b.title = `${T(UI.theme)}: ${tn}`; }
}
const locale = (l) => (l === "bn" ? "bn-BD" : l);
const fmtL = (iso, l) => new Date(iso + "T00:00:00Z").toLocaleDateString(locale(l), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fmt = (iso) => fmtL(iso, lang);
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ---------- saved data (this device only)
const KEY = "vaccines";
// national schedule for the visitor's country (menu setting, else detected); WHO's where we have none yet
const national = () => Object.keys(SCHED).find((k) => SCHED[k].cc && SCHED[k].cc === getCountry()) || (lang === "bn" && !getCountry() ? "bd" : "");
const fresh = () => ({ kids: [], active: 0, td: ["", "", "", "", ""], sched: national() || "who" });
const load = () => { try { return Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return fresh(); } };
let D = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { /* private mode: keeps working for this visit */ } };
const kid = () => D.kids[D.active] || null;
let editing = false;

// ---------- routing (stays on the landing page's own path)
const view = () => new URLSearchParams(location.search).get("view") || "";
function go(v) { history.pushState(null, "", v ? `${location.pathname}?view=${v}` : location.pathname); render(); scrollTo(0, 0); }
addEventListener("popstate", () => render());

// ---------- shell
function header() {
  return h("header", { class: "top no-print" },
    h("a", { class: "brand", href: "/", "aria-label": "Tapatomy home" }, h("span", { class: "dot" }), h("span", { class: "name" }, "Tapatomy")),
    h("a", { class: "crumb", href: location.pathname, onclick: (e) => { e.preventDefault(); go(""); } }, "💉 ", T(UI.section)),
    h("span", { class: "spacer" }),
    h("select", { class: "chip", id: "sel-lang", "aria-label": T(UI.language), onchange: async (e) => { lang = e.target.value; localStorage.setItem("lang", lang); await loadLang(lang); render(); } },
      Object.entries(LANGS).map(([k, name]) => h("option", { value: k, selected: k === lang }, name))),
    h("button", { class: "chip", id: "btn-theme", "aria-label": T(UI.theme), onclick: () => {
      const c = localStorage.getItem("theme") || "system";
      const next = THEMES[(THEMES.indexOf(c) + 1) % THEMES.length];
      localStorage.setItem("theme", next); applyTheme(next);
    } }, "◐"));
}
function tabs() {
  const v = view();
  const tab = (id, label) => h("a", { href: id ? `?view=${id}` : location.pathname, class: v === id ? "on" : "", "aria-current": v === id ? "page" : null, onclick: (e) => { e.preventDefault(); go(id); } }, label);
  return h("nav", { class: "tabs no-print" }, tab("", T(UI.tabs.child)), tab("women", T(UI.tabs.women)), tab("info", T(UI.tabs.info)));
}
function footer() {
  return h("footer", { class: "foot no-print" },
    h("p", { class: "muted small" }, T(UI.notDx), " ", T(UI.privacy)),
    T(UI.machine) ? h("p", { class: "muted small" }, T(UI.machine)) : null,
    h("p", { class: "links small" },
      h("a", { href: "/calc/growth/" }, T(UI.growth)),
      h("a", { href: "/about/" }, T(UI.about)),
      h("a", { href: "https://buymeacoffee.com/njmsaikat" }, "☕ Buy me a coffee")));
}
const schedSwitch = (onchange) => h("div", { class: "seg", role: "radiogroup", "aria-label": T(UI.schedule) },
  [...new Set([national() || "bd", D.sched, "who"])].filter((s) => SCHED[s]).map((s) => h("button", { type: "button", role: "radio", "aria-checked": String(D.sched === s), class: D.sched === s ? "on" : "", onclick: () => { D.sched = s; save(); onchange?.(); render(); } }, T(UI.sched[s]))));

// ---------- child view
function birthForm(main, existing) {
  const name = h("input", { type: "text", id: "kid-name", maxlength: 40, value: existing?.name || "", autocomplete: "off", placeholder: T(UI.namePh) });
  const birth = h("input", { type: "date", id: "kid-birth", required: true, min: "2000-01-01", max: todayISO(), value: existing?.birth || "" });
  const form = h("form", { class: "card form no-print", onsubmit: (e) => {
    e.preventDefault();
    if (!birth.value || birth.value > todayISO()) { birth.focus(); return; }
    if (existing) { existing.name = name.value.trim(); existing.birth = birth.value; }
    else { D.kids.push({ name: name.value.trim(), birth: birth.value, given: {} }); D.active = D.kids.length - 1; }
    editing = false; save(); render();
  } },
    h("label", { class: "big" }, h("span", {}, T(UI.birth)), birth),
    h("label", {}, h("span", {}, T(UI.name)), name),
    h("div", { class: "field" }, h("span", {}, T(UI.schedule)), schedSwitch()),
    h("div", { class: "row" },
      h("button", { class: "btn wide", type: "submit" }, existing ? T(UI.saveBtn) : T(UI.show)),
      existing || D.kids.length ? h("button", { class: "chip", type: "button", onclick: () => { editing = false; if (D.active >= D.kids.length) D.active = 0; render(); } }, T(UI.cancel)) : null),
  );
  main.append(form);
  if (!existing) setTimeout(() => birth.focus(), 0);
}

function rel(diff) {
  if (diff === 0) return T(UI.today);
  return diff > 0 ? T(UI.inDays, { n: n2(diff) }) : T(UI.daysAgo, { n: n2(-diff) });
}
const doseName = (id, n, l = lang) => `${tr(VACCINE[id], l, {}, DICT)}${n && !VACCINES[id].booster ? ` ${l === "bn" ? String(n).replace(/[0-9]/g, (d) => BN[d]) : n}` : ""}`;

function childView(main) {
  const k = kid();
  if (!k || editing) {
    main.append(h("section", { class: "hero no-print" }, h("h1", {}, T(UI.title[D.sched])), h("p", { class: "lead" }, T(UI.lead))));
    if (D.kids.length) main.append(tabs());
    birthForm(main, editing ? k : null);
    return;
  }
  main.append(tabs());
  const today = todayISO();
  const p = plan(D.sched, k.birth, today, k.given);
  const age = ageParts(k.birth, today);
  const nextV = p.find((v) => v.status !== "done");

  // child picker (scrolls inside itself, never the page)
  if (D.kids.length > 1) main.append(h("div", { class: "kids no-print" },
    D.kids.map((c, i) => h("button", { class: `chip ${i === D.active ? "on" : ""}`, onclick: () => { D.active = i; save(); render(); } }, c.name || T(UI.child, { n: n2(i + 1) })))));

  main.append(h("section", { class: "card summary no-print" },
    h("div", { class: "who" },
      h("div", {}, h("h1", {}, k.name || T(UI.child, { n: n2(D.active + 1) })),
        h("p", { class: "muted small" }, fmt(k.birth), " · ", T(UI.age, { m: n2(age.months), d: n2(age.days) }))),
      h("button", { class: "icon", "aria-label": T(UI.edit), title: T(UI.edit), onclick: () => { editing = true; render(); } }, "✎")),
    nextV ? h("p", { class: `next ${nextV.status}` }, h("b", {}, T(UI.next), ": "), T(VISIT[nextV.id]), " · ", fmt(nextV.due), h("span", { class: "rel" }, " (", rel(nextV.diff), ")"))
      : h("p", { class: "next done" }, T(UI.allDone)),
    h("div", { class: "acts" },
      h("button", { class: "btn", onclick: () => printCard() }, "🖨 ", T(UI.card)),
      h("button", { class: "btn ghost", onclick: () => downloadIcs(k, p, today) }, "📅 ", T(UI.remind)),
      h("button", { class: "btn ghost", onclick: () => { D.active = D.kids.length; editing = false; render(); } }, "+ ", T(UI.addShort))),
    h("div", { class: "seg-row" }, schedSwitch())));

  main.append(h("ol", { class: "visits no-print" }, p.map((v) => visitItem(k, v, today))));
  main.append(h("p", { class: "muted small src no-print" }, T(UI.sourceShort[D.sched], { date: fmt(SCHEDULE_CHECKED) }), " ", h("a", { href: "?view=info#sources", onclick: (e) => { e.preventDefault(); go("info"); setTimeout(() => $("#sources")?.scrollIntoView(), 0); } }, T(UI.sources))));
  main.append(h("p", { class: "no-print" }, h("button", { class: "chip danger", onclick: () => { if (confirm(T(UI.removeAsk))) { D.kids.splice(D.active, 1); D.active = 0; save(); render(); } } }, T(UI.remove))));
  main.append(cardPrint(k, p));
}

function visitItem(k, v, today) {
  const hint = v.status === "late" || v.status === "due" ? catchUp(D.sched, v, k.birth, today, k.given) : [];
  const head = h(v.status === "done" ? "summary" : "div", { class: "vhead" },
    h("b", {}, T(VISIT[v.id])),
    h("span", { class: "muted date" }, fmt(v.due)),
    h("span", { class: `badge ${v.status}` }, T(UI.status[v.status])));
  const body = [h("ul", { class: "doses" }, v.doses.map(([id, n]) => {
      const key = `${id}${n}`;
      const got = k.given[key];
      return h("li", { class: got ? "got" : "" },
        h("label", { class: "dose" },
          h("input", { type: "checkbox", checked: !!got, onchange: (e) => { if (e.target.checked) k.given[key] = v.due < today ? v.due : today; else delete k.given[key]; save(); render(); } }),
          h("span", { class: "dn" }, doseName(id, n))),
        got ? h("input", { type: "date", class: "given-date", value: got, min: k.birth, max: today, "aria-label": `${T(UI.given)}: ${doseName(id, n)}`, onchange: (e) => { if (e.target.value) { k.given[key] = e.target.value; save(); } } }) : null);
    })),
    hint.length ? h("div", { class: "catch" }, hint.map((x) => h("p", {}, T(UI.catch[x.kind], { dose: doseName(x.id, x.n), date: x.date ? fmt(x.date) : "", age: x.age ? T(UI.monthsN, { n: n2(x.age.m) }) : "" })))) : null,
    h("details", { class: "more" }, h("summary", {}, T(UI.protects)),
      h("p", { class: "small" }, [...new Set(v.doses.flatMap(([id]) => VACCINES[id].protects))].map((d) => T(DISEASE[d])).join(", ")))];
  // finished visits fold to one line; tap to see or change the dates
  return h("li", { class: `visit ${v.status}` }, v.status === "done" ? h("details", { class: "fold" }, head, ...body) : [head, ...body]);
}

// ---------- vaccine card: Bangla + English, print only (the browser's print dialog also saves a PDF)
function cardPrint(k, p) {
  const both = (o) => [h("span", { lang: "bn" }, tr(o, "bn")), h("br"), h("span", { class: "en", lang: "en" }, tr(o, "en"))];
  const rows = p.flatMap((v) => v.doses.map(([id, n], i) => h("tr", {},
    i === 0 ? h("th", { rowspan: v.doses.length }, both(VISIT[v.id])) : null,
    h("td", {}, h("span", { lang: "bn" }, doseName(id, n, "bn")), h("br"), h("span", { class: "en" }, doseName(id, n, "en"))),
    h("td", {}, fmtL(v.due, "en")),
    h("td", { class: "given" }, k.given[`${id}${n}`] ? fmtL(k.given[`${id}${n}`], "en") : ""))));
  return h("section", { class: "print-card", "aria-hidden": "true" },
    h("h2", {}, both(UI.cardTitle)),
    h("p", {}, h("b", {}, "নাম / Name: "), k.name || "________________", "   ", h("b", {}, "জন্মতারিখ / Date of birth: "), fmtL(k.birth, "en")),
    h("p", { class: "small" }, tr(UI.title[D.sched], "bn"), " / ", tr(UI.title[D.sched], "en")),
    h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "বয়স / Age"), h("th", {}, "টিকা / Vaccine"), h("th", {}, "নির্ধারিত তারিখ / Due"), h("th", {}, "দেওয়ার তারিখ / Given"))), h("tbody", {}, rows)),
    h("p", { class: "small" }, tr(UI.sourceShort[D.sched], "bn", { date: SCHEDULE_CHECKED }), h("br"), tr(UI.sourceShort[D.sched], "en", { date: SCHEDULE_CHECKED }), h("br"), "tapatomy.pages.dev/vaccines/ · ", tr(UI.cardNote, "bn"), " / ", tr(UI.cardNote, "en")));
}
function printCard() { document.body.classList.add("printing"); print(); setTimeout(() => document.body.classList.remove("printing"), 500); }

// ---------- calendar file
function downloadIcs(k, p, today) {
  const who = k.name || T(UI.child, { n: n2(D.active + 1) });
  // every open visit; one already due or overdue gets its reminder tomorrow
  const up = p.filter((v) => v.status !== "done");
  if (!up.length) { alert(T(UI.noUpcoming)); return; }
  const tomorrow = addAge(today, { d: 1 });
  const events = up.map((v) => ({
    uid: `${k.birth}-${D.sched}-${v.id}@tapatomy.pages.dev`,
    date: v.due > today ? v.due : tomorrow,
    title: `💉 ${who}: ${T(VISIT[v.id])} · ${v.doses.filter(([id, n]) => !k.given[`${id}${n}`]).map(([id, n]) => doseName(id, n)).join(", ")}`,
    description: `${T(UI.icsNote)}\nhttps://tapatomy.pages.dev/vaccines/`,
  }));
  const blob = new Blob([makeIcs(events, new Date(), `${T(UI.section)}: ${who}`)], { type: "text/calendar;charset=utf-8" });
  const file = `vaccines-${(k.name || "child").replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.ics`;
  const a = h("a", { href: URL.createObjectURL(blob), download: file });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- girls and women: HPV and Td
function womenView(main) {
  main.append(tabs(),
    h("section", { class: "card" }, h("h2", {}, T(UI.hpvTitle)), h("p", {}, T(UI.hpvText[D.sched]))));
  const gaps = [null, T(UI.weeks4), T(UI.months6), T(UI.year1), T(UI.year1)];
  const nx = nextTd(D.td);
  const today = todayISO();
  main.append(h("section", { class: "card" }, h("h2", {}, T(UI.tdTitle)), h("p", {}, T(UI.tdText)),
    h("ol", { class: "td" }, TD.map((d, i) => h("li", {},
      h("label", { for: `td${i}` }, h("b", {}, T(UI.tdDose, { n: n2(d.n) })), h("span", { class: "muted small" }, " · ", i ? T(UI.tdGap, { gap: gaps[i] }) : T(UI.tdFirst))),
      h("input", { type: "date", id: `td${i}`, max: today, value: D.td[i] || "", disabled: i > 0 && !D.td[i - 1] && !D.td[i], onchange: (e) => { D.td[i] = e.target.value; if (!e.target.value) for (let j = i + 1; j < 5; j++) D.td[j] = ""; save(); render(); } })))),
    nx === null ? h("p", { class: "next done" }, T(UI.tdDone)) : nx.earliest ? h("p", { class: `next ${nx.earliest <= today ? "due" : "soon"}` }, T(UI.tdNext, { n: n2(nx.n), date: fmt(nx.earliest) })) : null,
    h("p", { class: "muted small" }, T(UI.protects), ": ", T(DISEASE.tet), ", ", T(DISEASE.diph))));
}

// ---------- what each vaccine does, side effects, when to see a doctor, sources
function infoView(main) {
  const ids = [...new Set(SCHED[D.sched].visits.flatMap((v) => v.doses.map(([id]) => id)).concat(["hpv", "td"]))];
  main.append(tabs(),
    h("section", { class: "card" }, h("h2", {}, T(UI.whatFor)),
      h("dl", { class: "vlist" }, ids.flatMap((id) => [h("dt", {}, T(VACCINE[id])), h("dd", {}, VACCINES[id].protects.map((d) => T(DISEASE[d])).join(", "), SIDE[id] ? h("span", { class: "muted small side" }, h("br"), T(UI.mild), ": ", T(SIDE[id])) : null)]))),
    ...UI.help.map(([q, a], i) => h("section", { class: `card${i === 3 ? " warn" : ""}` }, h("h2", {}, T(q)), h("p", {}, T(a)))),
    h("section", { class: "card" }, h("h2", {}, T(UI.title[D.sched])), schedSwitch(),
      h("table", { class: "sched" }, h("tbody", {}, SCHED[D.sched].visits.map((v) => h("tr", {}, h("th", {}, T(VISIT[v.id])), h("td", {}, v.doses.map(([id, n]) => doseName(id, n)).join(" · ")))))),
      SCHED[D.sched].note ? h("p", { class: "muted small" }, T(UI.schedNote[D.sched])) : null),
    h("section", { class: "card", id: "sources" }, h("h2", {}, T(UI.sources)),
      h("p", { class: "muted small" }, T(UI.checked, { date: fmt(SCHEDULE_CHECKED) })),
      h("ol", { class: "refs small" }, Object.values(REFS).map((r) => h("li", {}, r.text, r.url ? [" ", h("a", { href: r.url, rel: "noopener" }, new URL(r.url).hostname)] : null)))));
}

// ---------- render
function render() {
  document.documentElement.lang = lang;
  const main = h("main", { class: "wrap" });
  document.body.replaceChildren(header(), main, footer());
  applyTheme(localStorage.getItem("theme") || "system");
  document.title = `${T(UI.title[D.sched])} · Tapatomy`;
  const v = view();
  if (v === "women") womenView(main);
  else if (v === "info") infoView(main);
  else childView(main);
}

loadLang(lang).then(render);
printSignature();
