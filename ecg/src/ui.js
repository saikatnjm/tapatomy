// Tapatomy ECG trainer: a library of 200 real 12-lead ECGs (LUDB) with the cardiologists' labels and wave marks,
// calipers, and a quiz. build.mjs pre-renders /ecg/ for search engines; this script replaces it with the app.
// Views (in the URL): /ecg/ library · ?f=<finding> filtered · ?id=<n> one ECG · ?view=quiz · ?view=guide · ?view=photo (photo reader)
import { decodeLead } from "./codec.js";
import { labelKeys, walls, FILTERS, has, makeQuestion, caliper } from "./ecg.js";
import { drawECG, paperSize, toPaper } from "./paper.js";
import { LANGS, UI, FIND, AXIS, TEACH, GUIDE, tr } from "./strings.js";
import { printSignature } from "../../src/signature.js";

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
const THEMES = ["system", "dark", "light"];
const THEME_ICON = { system: "◐", dark: "☾", light: "☀" };
function applyTheme(tn) {
  document.documentElement.dataset.theme = tn;
  const b = $("#btn-theme");
  if (b) { b.textContent = THEME_ICON[tn]; b.title = `${T(UI.theme)}: ${tn}`; }
}

// ---------- data
let INDEX = null;
const recCache = new Map();
async function loadIndex() {
  if (!INDEX) INDEX = await (await fetch("/ecg/data/index.json")).json();
  return INDEX;
}
async function loadRec(id) {
  if (!recCache.has(id)) {
    const r = await (await fetch(`/ecg/data/rec/${id}.json`)).json();
    r.v = Object.fromEntries(r.leads.map((l, k) => [l, decodeLead(r.sig[k], r.n)]));
    recCache.set(id, r);
    if (recCache.size > 12) recCache.delete(recCache.keys().next().value);
  }
  return recCache.get(id);
}

// ---------- settings (kept between visits)
const S = Object.assign({ layout: "4", marks: false, gain: 10, speed: 25 }, JSON.parse(localStorage.getItem("ecgView") || "{}"));
if (![5, 10, 20].includes(S.gain)) S.gain = 10;
const saveS = () => localStorage.setItem("ecgView", JSON.stringify(S));
const score = Object.assign({ s: 0, n: 0 }, JSON.parse(localStorage.getItem("ecgQuiz") || "{}"));
const saveScore = () => localStorage.setItem("ecgQuiz", JSON.stringify(score));

// ---------- routing
const route = () => {
  const q = new URLSearchParams(location.search);
  return { id: Number(q.get("id")) || null, view: q.get("view") || "", f: q.get("f") || "" };
};
function go(params) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  history.pushState(null, "", `/ecg/${q.toString() ? "?" + q : ""}`);
  render();
  scrollTo(0, 0);
}
addEventListener("popstate", () => render());
const link = (params, ...kids) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const href = `/ecg/${q.toString() ? "?" + q : ""}`;
  return h("a", { href, onclick: (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(params); } }, ...kids);
};

// ---------- small pieces
const who = (e) => [e.sex === "M" ? T(UI.male) : e.sex === "F" ? T(UI.female) : "", e.age ? T(UI.years, { n: n2(e.age) }) : ""].filter(Boolean).join(", ");
const names = (e) => { const k = labelKeys(e); return [...k.rhythm, ...k.findings]; };
function tags(e, max = 99) {
  const ks = names(e);
  return h("span", { class: "tags" }, ks.slice(0, max).map((k) => h("span", { class: `tag ${["sr"].includes(k) ? "ok" : ""}` }, T(FIND[k]))), ks.length > max ? h("span", { class: "tag more" }, `+${n2(ks.length - max)}`) : null);
}

function header(r) {
  return h("header", { class: "top" },
    h("a", { class: "brand", href: "/", "aria-label": "Tapatomy home" }, h("span", { class: "dot" }), h("span", { class: "name" }, "Tapatomy")),
    link({}, T(UI.section)),
    h("span", { class: "spacer" }),
    h("select", { class: "chip", id: "sel-lang", "aria-label": T(UI.language), onchange: (e) => { lang = e.target.value; localStorage.setItem("lang", lang); render(); } },
      Object.entries(LANGS).map(([k, name]) => h("option", { value: k, selected: k === lang }, name))),
    h("button", { class: "chip", id: "btn-theme", "aria-label": T(UI.theme), onclick: () => {
      const c = localStorage.getItem("theme") || "system";
      const next = THEMES[(THEMES.indexOf(c) + 1) % THEMES.length];
      localStorage.setItem("theme", next); applyTheme(next);
    } }, "◐"));
}
function tabs(r) {
  const cur = ["quiz", "guide", "photo"].includes(r.view) ? r.view : "lib";
  return h("nav", { class: "tabs" },
    link({}, h("span", { class: cur === "lib" ? "on" : "" }, T(UI.library))),
    link({ view: "quiz" }, h("span", { class: cur === "quiz" ? "on" : "" }, T(UI.quiz))),
    link({ view: "guide" }, h("span", { class: cur === "guide" ? "on" : "" }, T(UI.guide))),
    link({ view: "photo" }, h("span", { class: cur === "photo" ? "on" : "" }, "📷 ", T(UI.photo))));
}
function footer(r = {}) {
  return h("footer", { class: "foot" },
    r.view === "photo" ? null : h("p", { class: "muted small" }, T(UI.notDx)), // the photo reader has its own measurement-aid note
    T(UI.machine) ? h("p", { class: "muted small" }, T(UI.machine)) : null,
    // dataset credits (LUDB, PhysioNet, ODC-By) live on /about/ and in CREDITS.md
    h("p", { class: "links small" },
      h("a", { href: "/" }, "Tapatomy 3D"),
      h("a", { href: "/topics/" }, T(UI.topics)),
      h("a", { href: "/calc/" }, T(UI.calcs)),
      h("a", { href: "/scan/" }, T(UI.scan)),
      h("a", { href: "/repos/" }, T(UI.repos)),
      h("a", { href: "/about/" }, T(UI.about)),
      h("a", { href: "https://buymeacoffee.com/njmsaikat" }, "☕ Buy me a coffee")));
}

// ---------- the ECG paper (canvas + calipers)
let calOn = !matchMedia("(pointer: coarse)").matches;
function paper(rec, { allowMarks = true } = {}) {
  const box = h("div", { class: "paper-box" });
  const cv = h("canvas", { class: "paper", "aria-label": T(UI.calipers), role: "img" });
  const readout = h("div", { class: "caliper", hidden: true });
  box.append(cv, readout);
  let base = null, px = 4, cal = null;
  const opts = () => ({ layout: S.layout, marks: allowMarks && S.marks, gain: S.gain, speed: S.speed });
  function draw() {
    const o = opts();
    const { w, h: hmm } = paperSize(rec, o);
    const avail = Math.max(280, box.clientWidth || box.parentElement?.clientWidth || 900);
    px = Math.max(S.speed === 50 ? 2.2 : 2.6, avail / w); // too small to read below this: scroll sideways instead
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = Math.round(w * px), H = Math.round(hmm * px);
    base = document.createElement("canvas");
    base.width = W * dpr; base.height = H * dpr;
    const g = base.getContext("2d"); g.scale(dpr, dpr);
    drawECG(g, rec, rec.v, o, px);
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
    paint();
  }
  function paint() {
    const g = cv.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(base, 0, 0);
    if (!cal) { readout.hidden = true; return; }
    const dpr = cv.width / parseFloat(cv.style.width);
    g.scale(dpr, dpr);
    g.strokeStyle = "#2563eb"; g.fillStyle = "#2563eb"; g.lineWidth = 2;
    g.beginPath();
    for (const p of [cal.a, cal.b]) { g.moveTo(p.x, p.y - 14); g.lineTo(p.x, p.y + 14); }
    g.moveTo(cal.a.x, cal.a.y); g.lineTo(cal.b.x, cal.b.y);
    g.stroke();
    const o = opts(), m = caliper(toPaper(cal.a.x, cal.a.y, o, px), toPaper(cal.b.x, cal.b.y, o, px));
    readout.hidden = false;
    readout.textContent = `${n2(m.ms)} ms${m.rate && m.ms >= 200 ? ` · ${n2(m.rate)}/min` : ""}`; // no mV: LUDB does not document its millivolt scale
  }
  const pt = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  // calipers on by default with a mouse, off on touch screens so a finger can scroll the paper sideways
  cv.addEventListener("pointerdown", (e) => { if (!calOn) return; cv.setPointerCapture(e.pointerId); cal = { a: pt(e), b: pt(e) }; paint(); });
  cv.addEventListener("pointermove", (e) => { if (cal && cv.hasPointerCapture(e.pointerId)) { cal.b = pt(e); paint(); } });
  cv.addEventListener("pointerup", () => { if (cal && Math.abs(cal.a.x - cal.b.x) < 3 && Math.abs(cal.a.y - cal.b.y) < 3) { cal = null; paint(); } });
  const setTouch = () => { cv.style.touchAction = calOn ? "none" : "auto"; };
  setTouch();
  let rz; new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(draw, 120); }).observe(box);
  return { el: box, redraw: () => { cal = null; draw(); }, touch: setTouch };
}

function controls(p, allowMarks = true) {
  const seg = (label, key, values, show) => h("label", { class: "ctl" }, h("span", { class: "muted small" }, label),
    h("select", { class: "chip", onchange: (e) => { S[key] = isNaN(e.target.value) ? e.target.value : Number(e.target.value); saveS(); p.redraw(); } },
      values.map((v) => h("option", { value: v, selected: S[key] == v }, show(v)))));
  return h("div", { class: "controls" },
    seg(T(UI.layout), "layout", ["4", "12"], (v) => (v === "4" ? T(UI.layout4) : T(UI.layout12))),
    seg(T(UI.gain), "gain", [5, 10, 20], (v) => `×${n2(v / 10)}`),
    seg(T(UI.speed), "speed", [25, 50], (v) => `${n2(v)} mm/s`),
    allowMarks ? h("label", { class: "check" }, h("input", { type: "checkbox", checked: S.marks, onchange: (e) => { S.marks = e.target.checked; saveS(); p.redraw(); } }),
      T(UI.marks), h("span", { class: "legend" }, h("i", { class: "lp" }, "P"), h("i", { class: "lq" }, "QRS"), h("i", { class: "lt" }, "T"))) : null,
    h("button", { class: `chip ${calOn ? "on" : ""}`, "aria-pressed": String(calOn), onclick: (e) => { calOn = !calOn; e.currentTarget.classList.toggle("on", calOn); e.currentTarget.setAttribute("aria-pressed", String(calOn)); p.touch(); } }, "📏 ", T(UI.calipers)));
}

// ---------- views
function library(main, r) {
  const list = r.f ? INDEX.filter((e) => has(e, r.f)) : INDEX;
  main.append(
    h("section", { class: "hero" }, h("h1", {}, T(UI.title)), h("p", { class: "lead" }, T(UI.lead))),
    tabs(r),
    h("div", { class: "filters", role: "toolbar" },
      link({}, h("span", { class: `chip ${r.f ? "" : "on"}` }, `${T(UI.all)} · ${n2(INDEX.length)}`)),
      FILTERS.map((k) => { const n = INDEX.filter((e) => has(e, k)).length; return n ? link({ f: k }, h("span", { class: `chip ${r.f === k ? "on" : ""}` }, `${T(FIND[k])} · ${n2(n)}`)) : null; })),
    r.f && TEACH[r.f] ? h("p", { class: "teach" }, h("b", {}, T(UI.why), ": "), T(TEACH[r.f]), lang !== "en" && lang !== "bn" ? h("span", { class: "muted small" }, " ", T(UI.enOnly)) : null) : null,
    h("p", { class: "muted small" }, T(UI.cases, { n: n2(list.length) })),
    h("ul", { class: "cases" }, list.map((e) => h("li", {}, link({ id: e.id, f: r.f },
      h("b", {}, T(UI.ecgN, { n: n2(e.id) })), h("span", { class: "muted small" }, " ", who(e)),
      e.m.hr ? h("span", { class: "muted small" }, ` · ${n2(e.m.hr)}/min`) : null,
      h("br"), tags(e, 4))))));
}

function measuredBox(e) {
  const m = e.m;
  const row = (k, v, unit) => (v == null ? null : h("div", {}, h("dt", {}, k), h("dd", {}, `${n2(v)} ${unit}`)));
  return h("section", { class: "card" }, h("h2", {}, "⏱ ", T(UI.measured)),
    h("dl", { class: "facts" },
      row(T(UI.rate), m.hr, "/min" + (m.rrCv != null && m.rrCv > 10 ? ` (${T(UI.irregular)})` : "")),
      row("PR", m.pr, "ms"), row("QRS", m.qrs, "ms"), row("QT", m.qt, "ms"), row("QTc (Bazett)", m.qtc, "ms")));
}

function reportBox(e) {
  const k = labelKeys(e);
  const original = [...e.rhythm, ...e.axis.map((a) => `Electric axis: ${a}`), ...["conduction", "ectopic", "hypertrophy", "pacing", "ischemia", "repol", "other"].flatMap((c) => e[c] || [])];
  const where = (key) => {
    const re = { stemi: /^stemi/i, isch: /^ischemia/i, scar: /^scar/i, ischUndef: /^undefined ischemia/i, nsst: /./ }[key];
    if (!re) return null;
    const w = walls(key === "nsst" ? e.repol : e.ischemia, re);
    return w.length ? h("span", { class: "muted small" }, ` — ${w.join(", ")}`) : null;
  };
  const teach = [...k.rhythm, ...k.findings].filter((x) => TEACH[x]);
  return h("section", { class: "card" }, h("h2", {}, "🩺 ", T(UI.report)),
    h("ul", { class: "report" },
      [...k.rhythm, ...k.findings].map((x) => h("li", {}, T(FIND[x]), where(x))),
      e.axis.map((a) => h("li", {}, AXIS[a] ? T(AXIS[a]) : a))),
    teach.length ? h("div", { class: "teach-list" }, h("h3", {}, T(UI.why)),
      teach.map((x) => h("p", {}, h("b", {}, T(FIND[x]), ": "), T(TEACH[x]))),
      lang !== "en" && lang !== "bn" ? h("p", { class: "muted small" }, T(UI.enOnly)) : null) : null,
    h("details", {}, h("summary", { class: "muted small" }, T(UI.original)), h("ul", { class: "small" }, original.map((s) => h("li", {}, s)))));
}

async function caseView(main, r) {
  const e = INDEX.find((x) => x.id === r.id);
  if (!e) { go({}); return; }
  const list = r.f ? INDEX.filter((x) => has(x, r.f)) : INDEX;
  const i = list.indexOf(e);
  const nav = h("div", { class: "pager" },
    i > 0 ? link({ id: list[i - 1].id, f: r.f }, h("span", { class: "chip" }, "← ", T(UI.prev))) : h("span"),
    r.f ? link({ f: r.f }, h("span", { class: "chip" }, T(FIND[r.f]), " · ", n2(i + 1), " / ", n2(list.length))) : h("span", { class: "muted small" }, n2(i + 1), " / ", n2(list.length)),
    i < list.length - 1 ? link({ id: list[i + 1].id, f: r.f }, h("span", { class: "chip" }, T(UI.next), " →")) : h("span"));
  const head = h("div", { class: "case-head" }, h("h1", {}, T(UI.ecgN, { n: n2(e.id) }), " ", h("span", { class: "muted who" }, who(e))), tags(e));
  const slot = h("div", { class: "paper-slot" }, h("p", { class: "muted" }, "…"));
  main.append(tabs(r), nav, head, slot, h("div", { class: "two" }, reportBox(e), measuredBox(e)));
  document.title = `${T(UI.ecgN, { n: e.id })}: ${names(e).map((k) => T(FIND[k])).join(", ")} · Tapatomy`;
  const rec = await loadRec(e.id);
  if (route().id !== e.id) return; // moved on while loading
  const p = paper(rec);
  slot.replaceChildren(controls(p), p.el, h("p", { class: "scaled muted small" }, "⚠ ", T(UI.scaled)));
  p.redraw();
}

let Q = null; // current quiz question { id, kind, answer, options, picked }
async function quiz(main, r) {
  if (!Q || Q.picked == null && !Q.shown) {
    const kind = Math.random() < 0.5 ? "rhythm" : "finding";
    Q = makeQuestion(INDEX, kind) || makeQuestion(INDEX, "rhythm");
  }
  Q.shown = true;
  const e = INDEX.find((x) => x.id === Q.id);
  const slot = h("div", { class: "paper-slot" }, h("p", { class: "muted" }, "…"));
  const opts = h("div", { class: "options" });
  const after = h("div", { class: "after" });
  const answer = (k) => {
    if (Q.picked != null) return;
    Q.picked = k; score.n++; if (k === Q.answer) score.s++; saveScore();
    showAnswer();
  };
  function showAnswer() {
    opts.querySelectorAll("button").forEach((b) => {
      b.disabled = true;
      if (b.dataset.k === Q.answer) b.classList.add("right");
      else if (b.dataset.k === Q.picked) b.classList.add("wrong");
    });
    $("#score").textContent = T(UI.score, { s: n2(score.s), n: n2(score.n) });
    after.replaceChildren(
      h("p", { class: Q.picked === Q.answer ? "verdict ok" : "verdict bad" }, Q.picked === Q.answer ? T(UI.correct) : T(UI.wrong, { a: T(FIND[Q.answer]) })),
      TEACH[Q.answer] ? h("p", { class: "teach" }, h("b", {}, T(UI.why), ": "), T(TEACH[Q.answer])) : null,
      h("p", { class: "muted small" }, T(UI.report), ": ", names(e).map((k) => T(FIND[k])).join(" · ")),
      h("div", { class: "pick" },
        h("button", { class: "btn", onclick: () => { Q = null; render(); scrollTo(0, 0); } }, T(UI.nextQ), " →"),
        link({ id: e.id }, h("span", { class: "chip big" }, T(UI.openCase)))));
  }
  for (const k of Q.options) opts.append(h("button", { class: "opt", "data-k": k, onclick: () => answer(k) }, T(FIND[k])));
  main.append(tabs(r),
    h("div", { class: "quiz-head" }, h("h1", {}, Q.kind === "rhythm" ? T(UI.qRhythm) : T(UI.qFinding)), h("span", { class: "chip", id: "score" }, T(UI.score, { s: n2(score.s), n: n2(score.n) }))),
    h("p", { class: "muted small" }, who(e)), slot, opts, after);
  if (Q.picked != null) showAnswer();
  const rec = await loadRec(e.id);
  if (route().view !== "quiz") return;
  const p = paper(rec, { allowMarks: false });
  slot.replaceChildren(controls(p, false), p.el, h("p", { class: "scaled muted small" }, "⚠ ", T(UI.scaled)));
  p.redraw();
}

// The photo reader is its own file (/ecg/photo.js), fetched only when this view opens.
const PHOTO_JS = "/ecg/photo.js";
async function photo(main, r) {
  const slot = h("div", {}, h("p", { class: "muted" }, "…"));
  main.append(slot);
  let mod;
  try { mod = await import(PHOTO_JS); } catch { slot.replaceChildren(h("p", { class: "status" }, "Could not load the photo reader. Check your connection and reload.")); return; }
  if (route().view !== "photo") return;
  main.replaceChildren();
  mod.photoView(main, { h, T, n2, tabs: tabs(r), loadRec, drawECG, paperSize });
}

function guide(main, r) {
  main.append(tabs(r), h("h1", {}, T(UI.guide)),
    lang !== "en" && lang !== "bn" ? h("p", { class: "muted small" }, T(UI.enOnly)) : null,
    h("ol", { class: "guide" }, GUIDE.map((g) => h("li", {}, h("h2", {}, T(g.h)), h("p", {}, T(g.p))))),
    h("h2", {}, T(UI.why)),
    h("dl", { class: "teach-all" }, Object.keys(TEACH).flatMap((k) => [h("dt", {}, link({ f: FILTERS.includes(k) ? k : "" }, T(FIND[k]))), h("dd", {}, T(TEACH[k]))])));
}

// ---------- render
async function render() {
  const r = route();
  document.documentElement.lang = lang;
  const main = h("main", { class: r.id || r.view === "quiz" || r.view === "photo" ? "wrap wide" : "wrap" });
  document.body.replaceChildren(header(r), main, footer(r));
  applyTheme(localStorage.getItem("theme") || "system");
  document.title = `${T(UI.section)}: ${T(UI.title)} · Tapatomy`;
  try { await loadIndex(); } catch { main.append(h("p", { class: "status" }, "Could not load the ECGs. Check your connection and reload.")); return; }
  if (r.view !== "quiz") Q = Q && Q.picked == null ? Q : null; // a fresh question after leaving an answered one
  if (r.view === "photo") { document.title = `${T(UI.photo)} · ${T(UI.section)} · Tapatomy`; await photo(main, r); return; }
  if (r.id) await caseView(main, r);
  else if (r.view === "quiz") await quiz(main, r);
  else if (r.view === "guide") guide(main, r);
  else library(main, r);
}

render();
printSignature();
