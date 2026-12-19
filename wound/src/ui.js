// Tapatomy wound measure: two tools on one page, everything on the device, nothing uploaded.
//   Wound area: photo → scale (coin / ruler) → outline → area in cm², L × W, perimeter; saved visits with % change.
//   Burn %TBSA: Lund and Browder body map, plus a hand-photo helper (burn area ÷ the patient's hand area).
// build.mjs pre-renders /wound/ for search engines; this script replaces it with the live tool.
import { measure, cleanStroke, mmPerPxFromCircle, mmPerPxFromLine, pctChange, toCSV, dist, polygonArea } from "./geom.js";
import { grow, outlineFromMask } from "./edge.js";
import { coinsFor, myCoins, coinById } from "./coins.js";
import { getCountry } from "../../shared/country.js";
import { REGIONS, AGES, regionPct, totalTbsa, handsFromAreas, tbsaFromHands, handPct, nextFraction } from "./burn.js";
import { LANGS, UI, REGION_NAMES, CSV_HEAD, tr } from "./strings.js";
import { printSignature } from "../../src/signature.js";

const $ = (s, el = document) => el.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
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
const num = (v, d = 1) => n2(Number(v).toLocaleString(lang === "bn" ? "en" : lang, { minimumFractionDigits: d, maximumFractionDigits: d }));
const pctTxt = (v) => num(v, Number.isInteger(v) ? 0 : 1);
const THEMES = ["system", "dark", "light"];
const THEME_ICON = { system: "◐", dark: "☾", light: "☀" };
function applyTheme(tn) {
  document.documentElement.dataset.theme = tn;
  const b = $("#btn-theme");
  if (b) { b.textContent = THEME_ICON[tn]; b.title = `${T(UI.theme)}: ${tn}`; }
}

// ---------- state
let tool = location.hash === "#burn" ? "burn" : "wound";
let flow = "wound"; // wound: ref → trace → result · palm: hand → trace → result
let phase = "home";
let src = null; // the photo, as a canvas at most MAX_SIDE on its long side
let work = null; // small copy for the magic edge: { w, h, k, data }
const MAX_SIDE = 2400, WORK_SIDE = 900;
const view = { s: 1, ox: 0, oy: 0 }; // screen = image × s + o (CSS px)
const savedRef = JSON.parse(localStorage.getItem("woundRef") || "null") || {};
// default reference: a coin from the visitor's country if we list one, else a ruler (works everywhere)
const defRef = () => myCoins(getCountry())[0]?.id || "ruler";
const ref = { kind: savedRef.kind || defRef(), mm: savedRef.mm || 10, c: null, r: 0, a: null, b: null };
let outline = [], handOutline = [], burnOutline = [];
const undoStack = [];
let mode = "draw"; // draw | points | magic
let tol = 40;
let note = "";
let savedId = null;
// burn map: kept only in memory (it is about one patient, right now)
const burn = { age: 5, sel: {}, extra: 0 };

const isLine = () => ref.kind === "ruler";
const refMm = () => { const c = coinById(ref.kind); return c ? c.d : Number(ref.mm) || 0; };
function mmPerPx() {
  const mm = refMm();
  if (!(mm > 0)) return 0;
  return isLine() ? mmPerPxFromLine(mm, ref.a, ref.b) : mmPerPxFromCircle(mm, ref.r);
}
function refName() {
  const c = coinById(ref.kind);
  if (c) return `${T(c.name)} ${c.d} mm`;
  return `${isLine() ? T(UI.ruler) : T(UI.customCircle)} ${refMm()} mm`;
}

// ---------- saved wound measurements (localStorage, this device only)
const LOG_KEY = "woundLog";
const loadLog = () => { try { return JSON.parse(localStorage.getItem(LOG_KEY) || "[]"); } catch { return []; } };
const saveLog = (l) => localStorage.setItem(LOG_KEY, JSON.stringify(l));

// ---------- photo
async function openFile(file) {
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    src = document.createElement("canvas");
    src.width = Math.round(bmp.width * k); src.height = Math.round(bmp.height * k);
    src.getContext("2d").drawImage(bmp, 0, 0, src.width, src.height);
    bmp.close?.();
  } catch {
    note = T(UI.badImage); src = null; phase = "home"; render(); return;
  }
  work = null; fitted = false; outline = []; handOutline = []; burnOutline = []; undoStack.length = 0;
  ref.c = null; ref.a = null; savedId = null; note = "";
  flow = tool === "burn" ? "palm" : "wound";
  phase = flow === "palm" ? "hand" : "ref";
  render();
}
function workImage() {
  if (work) return work;
  const k = Math.min(1, WORK_SIDE / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(src, 0, 0, c.width, c.height);
  work = { w: c.width, h: c.height, k, data: g.getImageData(0, 0, c.width, c.height).data };
  return work;
}

// ---------- canvas and view
let canvas, ctx, dpr = 1;
let fitted = false; // nothing is drawn or placed until the photo has been fitted to the stage
const toImg = (sx, sy) => ({ x: (sx - view.ox) / view.s, y: (sy - view.oy) / view.s });
const toScr = (p) => ({ x: p.x * view.s + view.ox, y: p.y * view.s + view.oy });
function fit() {
  if (!canvas || !src) return;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  view.s = Math.min(W / src.width, H / src.height);
  view.ox = (W - src.width * view.s) / 2; view.oy = (H - src.height * view.s) / 2;
  fitted = W > 0 && H > 0;
}
function resize() {
  if (!canvas) return;
  dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(canvas.clientWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr);
  draw();
}
function placeRef() {
  // put the circle / line in the middle of what is on screen
  const W = canvas.clientWidth, H = canvas.clientHeight;
  const mid = toImg(W / 2, H / 2), span = Math.min(W, H) / view.s;
  if (!ref.c) { ref.c = mid; ref.r = span * 0.12; }
  if (!ref.a) { ref.a = { x: mid.x - span * 0.2, y: mid.y }; ref.b = { x: mid.x + span * 0.2, y: mid.y }; }
}
function zoomAt(sx, sy, f) {
  const ns = Math.max(0.05, Math.min(40, view.s * f));
  const p = toImg(sx, sy);
  view.s = ns; view.ox = sx - p.x * ns; view.oy = sy - p.y * ns;
}

// ---------- drawing (bright overlays with a dark outline: they must show on skin and on a red wound bed)
const YEL = "#ffd400", CYAN = "#22d3ee", PINK = "#f472b6", BLUE = "#60a5fa", SHADOW = "rgba(0,0,0,.75)";
let liveStroke = null, loupe = null;
const tracing = () => phase === "hand" || phase === "trace";
function draw() {
  if (!ctx || !src || !fitted) return;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, view.ox, view.oy, src.width * view.s, src.height * view.s);
  ctx.lineJoin = ctx.lineCap = "round";
  const line = (pts, color, w, close) => {
    if (pts.length < 2) return;
    ctx.beginPath();
    pts.forEach((p, i) => { const q = toScr(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
    if (close) ctx.closePath();
    ctx.strokeStyle = SHADOW; ctx.lineWidth = w + 2.5; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
  };
  const dot = (p, color, r = 6) => {
    const q = toScr(p);
    ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = SHADOW; ctx.stroke();
  };
  const shape = (pts, color, fill) => {
    if (pts.length >= 3) {
      ctx.beginPath();
      pts.forEach((p, i) => { const q = toScr(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    }
    line(pts, color, 2.5, pts.length >= 3);
  };
  if (phase === "ref") {
    if (!ref.c || !ref.a) placeRef();
    if (isLine()) {
      line([ref.a, ref.b], CYAN, 2.5);
      for (const p of [ref.a, ref.b]) {
        const q = toScr(p);
        ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(q.x, q.y - 14); ctx.lineTo(q.x, q.y + 14); ctx.stroke();
        dot(p, CYAN, 7);
      }
    } else {
      const q = toScr(ref.c), r = ref.r * view.s;
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7);
      ctx.strokeStyle = SHADOW; ctx.lineWidth = 4.5; ctx.stroke();
      ctx.strokeStyle = CYAN; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "rgba(34,211,238,.12)"; ctx.fill();
      ctx.strokeStyle = CYAN; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(q.x - 8, q.y); ctx.lineTo(q.x + 8, q.y); ctx.moveTo(q.x, q.y - 8); ctx.lineTo(q.x, q.y + 8); ctx.stroke();
      dot({ x: ref.c.x + ref.r, y: ref.c.y }, CYAN, 11);
    }
  }
  if (tracing() || phase === "result") {
    const handNow = flow === "palm" && phase === "hand";
    if (flow === "palm" && !handNow) shape(handOutline, BLUE, "rgba(96,165,250,.18)");
    shape(outline, handNow ? BLUE : YEL, handNow ? "rgba(96,165,250,.18)" : "rgba(255,212,0,.16)");
    if (tracing()) outline.forEach((p, i) => dot(p, i === outline.length - 1 && mode === "points" ? "#fff" : handNow ? BLUE : YEL, outline.length > 60 ? 3.5 : 5));
    if (phase === "result" && flow === "wound" && outline.length >= 3) {
      const { lw } = measure(outline, 1);
      if (lw.a) { line([lw.a, lw.b], CYAN, 2); line([lw.w1, lw.w2], PINK, 2); }
    }
    if (liveStroke) line(liveStroke, "#fff", 2);
  }
  if (loupe) drawLoupe(W);
}
function drawLoupe(W) {
  // a finger hides the edge on a phone: show a 2.5× circle in the far top corner
  const R = 56, Z = 2.5, m = 10;
  const cx = loupe.x < W / 2 ? W - R - 64 : R + m, cy = R + m + 34; // clear of the step dots and zoom buttons
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
  ctx.fillStyle = "#000"; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  const sw = (2 * R) / Z;
  ctx.drawImage(canvas, (loupe.x - sw / 2) * dpr, (loupe.y - sw / 2) * dpr, sw * dpr, sw * dpr, cx - R, cy - R, 2 * R, 2 * R);
  ctx.restore();
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
  ctx.strokeStyle = "#f43f5e"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx - 8, cy); ctx.lineTo(cx + 8, cy); ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy + 8); ctx.stroke();
}

// ---------- touch / mouse
const ptrs = new Map();
let gesture = null;
const HIT = 26; // CSS px: thumb-sized grab radius
function nearestVertex(sx, sy) {
  let bi = -1, bd = HIT;
  outline.forEach((p, i) => { const q = toScr(p); const d = Math.hypot(q.x - sx, q.y - sy); if (d < bd) { bd = d; bi = i; } });
  return bi;
}
const pushUndo = () => { undoStack.push(outline.map((p) => ({ ...p }))); if (undoStack.length > 50) undoStack.shift(); };
function attachPointer() {
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.addEventListener("pointerdown", (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or lost pointer */ }
    const [sx, sy] = pos(e);
    ptrs.set(e.pointerId, { x: sx, y: sy });
    if (ptrs.size === 2) { // second finger: pinch / pan, drop whatever the first finger was doing
      const [p, q] = [...ptrs.values()];
      liveStroke = null; loupe = null;
      gesture = { kind: "pinch", d: Math.hypot(p.x - q.x, p.y - q.y), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
      draw(); return;
    }
    if (ptrs.size > 2) return;
    if (e.button === 1 || e.button === 2 || e.shiftKey || phase === "result") { gesture = { kind: "pan" }; return; }
    const ip = toImg(sx, sy);
    gesture = { kind: "none" };
    if (phase === "ref") {
      if (isLine()) {
        const da = dist(toScr(ref.a), { x: sx, y: sy }), db = dist(toScr(ref.b), { x: sx, y: sy });
        gesture = Math.min(da, db) < 44 ? { kind: "end", key: da < db ? "a" : "b" } : { kind: "moveRef", last: ip };
      } else {
        const hd = toScr({ x: ref.c.x + ref.r, y: ref.c.y });
        gesture = Math.hypot(hd.x - sx, hd.y - sy) < HIT + 6 ? { kind: "radius" } : { kind: "moveRef", last: ip };
      }
    } else if (tracing()) {
      const vi = nearestVertex(sx, sy);
      if (vi >= 0) gesture = { kind: "vertex", i: vi, x0: sx, y0: sy, moved: false }; // becomes a drag only once the finger moves
      else if (mode === "draw") { gesture = { kind: "stroke" }; liveStroke = [ip]; }
      else gesture = { kind: "tap", x0: sx, y0: sy, moved: false };
    }
    if (e.pointerType !== "mouse") loupe = { x: sx, y: sy };
    draw();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const [sx, sy] = pos(e);
    const prev = ptrs.get(e.pointerId);
    ptrs.set(e.pointerId, { x: sx, y: sy });
    if (!gesture) return;
    if (gesture.kind === "pinch" && ptrs.size >= 2) {
      const [p, q] = [...ptrs.values()];
      const d = Math.hypot(p.x - q.x, p.y - q.y), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
      view.ox += mx - gesture.mx; view.oy += my - gesture.my;
      if (gesture.d > 0) zoomAt(mx, my, d / gesture.d);
      Object.assign(gesture, { d, mx, my });
      draw(); return;
    }
    const ip = toImg(sx, sy);
    if (loupe) loupe = { x: sx, y: sy };
    switch (gesture.kind) {
      case "pan": view.ox += sx - prev.x; view.oy += sy - prev.y; break;
      case "end": ref[gesture.key] = ip; break;
      case "radius": ref.r = Math.max(2 / view.s, dist(ref.c, ip)); break;
      case "moveRef": {
        const dx = ip.x - gesture.last.x, dy = ip.y - gesture.last.y;
        if (isLine()) { ref.a = { x: ref.a.x + dx, y: ref.a.y + dy }; ref.b = { x: ref.b.x + dx, y: ref.b.y + dy }; }
        else ref.c = { x: ref.c.x + dx, y: ref.c.y + dy };
        gesture.last = ip; break;
      }
      case "vertex":
        if (!gesture.moved && Math.hypot(sx - gesture.x0, sy - gesture.y0) > 6) { gesture.moved = true; pushUndo(); }
        if (gesture.moved) outline[gesture.i] = ip;
        break;
      case "stroke": liveStroke.push(ip); break;
      case "tap": if (Math.hypot(sx - gesture.x0, sy - gesture.y0) > 8) gesture.moved = true; break;
    }
    draw();
    if (phase === "ref") updateScaleNote();
  });
  const end = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const [sx, sy] = pos(e);
    ptrs.delete(e.pointerId);
    if (gesture?.kind === "pinch") { if (ptrs.size === 0) gesture = null; return; }
    const g = gesture; gesture = null; loupe = null;
    if (!g || e.type === "pointercancel") { liveStroke = null; draw(); return; }
    if (g.kind === "stroke" && liveStroke) {
      const p = cleanStroke(liveStroke, 1 / view.s);
      liveStroke = null;
      if (p.length >= 3) { pushUndo(); outline = p; }
    } else if ((g.kind === "tap" || g.kind === "vertex") && !g.moved) {
      const ip = toImg(sx, sy);
      if (mode === "points") { pushUndo(); outline.push(ip); }
      else if (mode === "magic") magicAt(ip);
    }
    draw(); updateDock();
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const [sx, sy] = pos(e);
    zoomAt(sx, sy, Math.exp(-e.deltaY * 0.0015));
    draw();
  }, { passive: false });
}

function magicAt(ip) {
  const wk = workImage();
  // if the region runs away into the background, tighten the colour tolerance and try again
  let mask = null;
  for (const f of [1, 0.7, 0.5, 0.35]) { mask = grow(wk.data, wk.w, wk.h, ip.x * wk.k, ip.y * wk.k, tol * f); if (mask) break; }
  const p = mask ? outlineFromMask(mask, wk.w, wk.h).map((q) => ({ x: q.x / wk.k, y: q.y / wk.k })) : [];
  if (p.length < 3) { flash(T(UI.magicFail)); return; }
  pushUndo(); outline = p;
}
function flash(msg) {
  const el = $("#note");
  if (!el) return;
  el.textContent = msg; el.classList.add("show");
  clearTimeout(flash.t); flash.t = setTimeout(() => el.classList.remove("show"), 3200);
}

// ---------- page parts
function header() {
  return h("header", { class: "top" },
    h("a", { class: "brand", href: "/", "aria-label": "Tapatomy home" }, h("span", { class: "dot" }), h("span", { class: "name" }, "Tapatomy")),
    h("a", { class: "crumb", href: tool === "burn" ? "/wound/#burn" : "/wound/", onclick: (e) => { if (phase !== "home") { e.preventDefault(); goHome(); } } }, T(tool === "burn" ? UI.tabBurn : UI.section)),
    h("span", { class: "spacer" }),
    h("select", { class: "chip", id: "sel-lang", "aria-label": T(UI.language), onchange: (e) => { lang = e.target.value; localStorage.setItem("lang", lang); render(); } },
      Object.entries(LANGS).map(([k, name]) => h("option", { value: k, selected: k === lang }, name))),
    h("button", { class: "chip", id: "btn-theme", "aria-label": T(UI.theme), onclick: () => {
      const c = localStorage.getItem("theme") || "system";
      const next = THEMES[(THEMES.indexOf(c) + 1) % THEMES.length];
      localStorage.setItem("theme", next); applyTheme(next);
    } }, "◐"));
}
function footer() {
  return h("footer", { class: "foot" },
    h("p", { class: "muted small" }, T(tool === "burn" ? UI.burnNotDx : UI.notDx)),
    h("p", { class: "links small" },
      h("a", { href: "/" }, "Tapatomy 3D"),
      h("a", { href: "/calc/" }, T(UI.calcs)),
      h("a", { href: "/about/" }, T(UI.about)),
      h("a", { href: "https://buymeacoffee.com/njmsaikat" }, "☕ Buy me a coffee")));
}
const fileInputs = () => [
  h("input", { type: "file", id: "in-cam", accept: "image/*", capture: "environment", hidden: true, onchange: (e) => { openFile(e.target.files[0]); e.target.value = ""; } }),
  h("input", { type: "file", id: "in-file", accept: "image/*", hidden: true, onchange: (e) => { openFile(e.target.files[0]); e.target.value = ""; } }),
];
const goHome = () => { phase = "home"; src = null; work = null; render(); };
const privacyLine = () => h("p", { class: "privacy small" }, "🔒 ", T(UI.privacyShort));
function tabs() {
  const tab = (id, label, icon) => h("button", { class: `seg${tool === id ? " on" : ""}`, role: "tab", "aria-selected": String(tool === id), onclick: () => {
    if (tool === id) return;
    tool = id; history.replaceState(null, "", id === "burn" ? "#burn" : location.pathname); render();
  } }, h("span", { "aria-hidden": "true" }, icon), " ", T(label));
  return h("div", { class: "segs tabs", role: "tablist" }, tab("wound", UI.tabWound, "🩹"), tab("burn", UI.tabBurn, "🔥"));
}
const pickButtons = () => h("div", { class: "pick" },
  h("button", { class: "btn cam", onclick: () => $("#in-cam").click() }, h("span", { "aria-hidden": "true" }, "📷 "), T(UI.takePhoto)),
  h("button", { class: "chip big", onclick: () => $("#in-file").click() }, "🖼 ", T(UI.upload)));

function woundHome() {
  const main = h("main", { class: "wrap" });
  main.append(...[
    tabs(),
    h("section", { class: "hero" },
      h("h1", {}, T(UI.title)),
      h("p", { class: "lead" }, T(UI.lead)),
      pickButtons(),
      note ? h("p", { class: "status bad" }, note) : null,
      privacyLine()),
    h("details", { class: "card warn", open: !loadLog().length },
      h("summary", {}, "⚠ ", T(UI.warnTitle)),
      h("ul", {}, UI.warns.map((w) => h("li", {}, T(w)))),
      h("p", { class: "small muted" }, T(UI.galleryNote)),
      h("p", { class: "small muted" }, T(UI.notDx))),
    h("details", { class: "card" },
      h("summary", {}, "ⓘ ", T(UI.howTitle)),
      h("ol", {}, UI.how.map((s) => h("li", {}, T(s))))),
    historyView(),
    ...fileInputs()].filter(Boolean));
  return main;
}

// ---------- burn %TBSA: Lund and Browder body map
// Simple outline figure on a 100 × 220 grid; the back view is mirrored so the patient's right is on the viewer's right.
const SHAPES = {
  head: "M50 3c7 0 11 6 11 14s-4 14-11 14-11-6-11-14S43 3 50 3z",
  neck: "M44 30h12v8H44z",
  trunk: "M33 38h34l2 6v52l-2 10H33l-2-10V44z",
  genitals: "M44 106h12l-2 11h-8z",
  "buttock-r": "M33 106h17v13H35z", "buttock-l": "M50 106h17l-2 13H50z",
  "upperArm-r": "M21 40l11-2v38H23z", "upperArm-l": "M68 38l11 2-2 36h-9z",
  "forearm-r": "M23 77h9l-1 33h-9z", "forearm-l": "M68 77h9l1 33h-9z",
  "hand-r": "M21 111h10l1 14c0 3-3 5-6 5s-6-2-6-5z", "hand-l": "M69 111h10l1 14c0 3-3 5-6 5s-6-2-6-5z",
  "thigh-r": "M34 120h15l-1 45H35z", "thigh-l": "M51 120h15l-1 45H52z",
  "leg-r": "M35 166h13l-1 40h-10z", "leg-l": "M52 166h13l-2 40H53z",
  "foot-r": "M37 207h10l1 8h-14z", "foot-l": "M53 207h10l3 8H52z",
};
// on the front view the patient's right side is on the viewer's left
const shapeKey = (r) => (r.lr ? `${r.kind}-${r.face === "front" ? r.lr : r.lr === "r" ? "l" : "r"}` : r.kind);
const regionName = (r) => `${T(r.face === "front" ? UI.front : UI.backSide)}: ${T(REGION_NAMES[r.kind])}${r.lr ? ` (${T(REGION_NAMES[r.lr])})` : ""}`;
function bodyMap() {
  const ns = "http://www.w3.org/2000/svg";
  const el = (tag, at = {}) => { const e = document.createElementNS(ns, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const svg = el("svg", { viewBox: "0 0 220 236", class: "bodymap", role: "group", "aria-label": T(UI.burnTitle) });
  const defs = el("defs");
  const pat = el("pattern", { id: "half", width: 4, height: 4, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
  pat.append(el("rect", { width: 2, height: 4, class: "hatch" }));
  defs.append(pat); svg.append(defs);
  for (const [face, dx] of [["front", 5], ["back", 115]]) {
    const g = el("g", { transform: `translate(${dx} 0)` });
    for (const r of REGIONS.filter((x) => x.face === face)) {
      const f = burn.sel[r.id] || 0;
      const p = el("path", { d: SHAPES[shapeKey(r)], class: `rg${f === 1 ? " full" : f ? " half" : ""}`, tabindex: 0, role: "button",
        "aria-label": `${regionName(r)} · ${num(regionPct(r.kind, burn.age), 2)}%`, "aria-pressed": f ? "true" : "false", "data-id": r.id });
      const tap = () => { burn.sel[r.id] = nextFraction(burn.sel[r.id] || 0); refreshBurn(); };
      p.addEventListener("click", tap);
      p.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(); } });
      const t = el("title"); t.textContent = regionName(r); p.append(t);
      g.append(p);
    }
    const lab = el("text", { x: 50, y: 232, "text-anchor": "middle", class: "maplabel" });
    lab.textContent = T(face === "front" ? UI.front : UI.backSide);
    g.append(lab);
    svg.append(g);
  }
  return svg;
}
const burnTotal = () => totalTbsa(burn.sel, burn.age, burn.extra);
function refreshBurn() {
  $(".bodymap")?.replaceWith(bodyMap());
  const dock = $("#bar"); if (dock) dock.replaceWith(burnDock());
}
function burnDock() {
  const tot = burnTotal();
  return h("div", { class: "bar dock home-dock", id: "bar" },
    h("div", { class: "row tot-row" },
      h("div", { class: "grow tot-box" },
        h("span", { class: "muted small" }, T(UI.total), " "), h("output", { id: "out-tbsa", class: "tot" }, `${pctTxt(tot)}%`), h("span", { class: "muted small" }, " ", T(UI.tbsaUnit)),
        burn.extra > 0 ? h("div", { class: "small muted" }, `${T(UI.fromPhoto)}: ${pctTxt(burn.extra)}% `, h("button", { class: "linkbtn", "aria-label": T(UI.clearMap), onclick: () => { burn.extra = 0; refreshBurn(); } }, "✕")) : null),
      h("button", { class: "chip big icon48", "aria-label": T(UI.clearMap), title: T(UI.clearMap), disabled: !tot, onclick: () => { burn.sel = {}; burn.extra = 0; refreshBurn(); } }, "↺")),
    h("div", { class: "row actions" },
      h("button", { class: "chip big", onclick: () => $("#in-cam").click() }, "📷 ", T(UI.handPhoto)),
      h("span", { class: "grow" }),
      h("a", { class: `btn${tot ? "" : " off"}`, href: `/calc/parkland/?tbsa=${Math.round(tot * 10) / 10}`, "aria-disabled": tot ? null : "true" }, T(UI.fluids), " →")),
    privacyLine());
}
function burnHome() {
  const main = h("main", { class: "wrap burn" });
  main.append(...[
    tabs(),
    h("section", { class: "hero compact" },
      h("h1", {}, T(UI.burnTitle)),
      h("p", { class: "lead small" }, T(UI.burnLead)),
      h("label", { class: "row age" }, h("span", { class: "muted small" }, T(UI.age)),
        h("select", { class: "field grow", onchange: (e) => { burn.age = Number(e.target.value); refreshBurn(); } },
          AGES.map((_, i) => h("option", { value: i, selected: i === burn.age }, T(UI.ages[i]))))),
      bodyMap(),
      note ? h("p", { class: "status bad" }, note) : null),
    h("details", { class: "card warn" },
      h("summary", {}, "ⓘ ", T(UI.help)),
      h("ul", {}, [...UI.burnWarns, UI.smallPatch, UI.fluidsCheck].map((w) => h("li", {}, T(w)))),
      h("p", { class: "small" }, h("b", {}, "📷 ", T(UI.handPhoto), ": "), T(UI.palmHelp), " ", T(UI.handRule)),
      h("p", { class: "small" }, h("b", {}, T(UI.referTitle), ":")),
      h("ul", { class: "small" }, UI.refer.map((w) => h("li", {}, T(w)))),
      h("p", { class: "small muted" }, T(UI.referSrc), " ", T(UI.chartSrc)),
      h("p", { class: "small muted" }, T(UI.galleryNote))),
    ...fileInputs()].filter(Boolean));
  return main;
}

// ---------- history: list, chart, % change, CSV, delete
let histLabel = null;
function historyView() {
  const log = loadLog();
  if (!log.length) return null;
  const labels = [...new Set(log.map((e) => e.label || ""))];
  if (histLabel == null || (histLabel !== "*" && !labels.includes(histLabel))) histLabel = log[log.length - 1].label || "";
  const rows = (histLabel === "*" ? log : log.filter((e) => (e.label || "") === histLabel)).slice().sort((a, b) => a.t - b.t);
  const sec = h("section", { class: "card hist", id: "history" },
    h("div", { class: "hist-head" },
      h("h2", {}, T(UI.history)),
      h("select", { class: "chip", "aria-label": T(UI.label), onchange: (e) => { histLabel = e.target.value; sec.replaceWith(historyView()); } },
        labels.map((l) => h("option", { value: l, selected: l === histLabel }, l || T(UI.unlabelled))),
        h("option", { value: "*", selected: histLabel === "*" }, T(UI.all)))));
  if (histLabel !== "*" && rows.length >= 2) {
    const last = rows[rows.length - 1], prev = rows[rows.length - 2], first = rows[0];
    const pc = (v) => { const p = pctChange(v, last.area); if (p == null) return "–"; const r = Math.round(p); return r === 0 ? `${n2(0)}%` : `${r > 0 ? "+" : "−"}${num(Math.abs(r), 0)}%`; };
    sec.append(chart(rows), h("p", { class: "change" }, h("b", {}, T(UI.change), ": "), `${pc(prev.area)} ${T(UI.sinceLast)} · ${pc(first.area)} ${T(UI.sinceFirst)}`),
      h("p", { class: "small muted fine" }, T(UI.changeNote)));
  }
  const fmtDate = (t) => n2(new Date(t).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" }));
  sec.append(h("ul", { class: "log" }, rows.slice().reverse().map((e) => h("li", { class: e.id === savedId ? "new" : null },
    e.thumb ? h("img", { src: e.thumb, alt: "", width: 48, height: 48 }) : null,
    h("div", { class: "log-main" },
      h("b", {}, `${num(e.area, e.area < 10 ? 2 : 1)} cm²`), " ", h("span", { class: "muted" }, `${num(e.length)} × ${num(e.width)} cm`),
      h("div", { class: "small muted" }, [fmtDate(e.t), histLabel === "*" ? e.label : null, e.site].filter(Boolean).join(" · "))),
    h("button", { class: "icon", "aria-label": T(UI.del), title: T(UI.del), onclick: () => {
      if (!confirm(T(UI.confirmOne))) return;
      saveLog(loadLog().filter((x) => x.id !== e.id)); sec.replaceWith(historyView() || h("span"));
    } }, "✕")))));
  sec.append(
    h("div", { class: "row" },
      h("button", { class: "chip big", onclick: exportCsv }, "⬇ ", T(UI.exportCsv)),
      h("button", { class: "chip big danger", onclick: () => { if (confirm(T(UI.confirmDelete))) { localStorage.removeItem(LOG_KEY); render(); } } }, T(UI.deleteAll))),
    h("p", { class: "small muted fine" }, T(UI.historyNote)));
  return sec;
}
function chart(rows) {
  const W = 320, H = 96, P = 26;
  const t0 = rows[0].t, t1 = rows[rows.length - 1].t;
  const max = Math.max(...rows.map((r) => r.area)) * 1.1 || 1;
  const x = (t) => P + ((t - t0) / (t1 - t0 || 1)) * (W - 2 * P), y = (a) => H - 14 - (a / max) * (H - 28);
  const ns = "http://www.w3.org/2000/svg";
  const el = (tag, at) => { const e = document.createElementNS(ns, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": `${T(UI.area)} (cm²)` });
  svg.append(el("line", { x1: P, x2: W - P, y1: H - 14, y2: H - 14, class: "axis" }));
  svg.append(el("polyline", { points: rows.map((r) => `${x(r.t)},${y(r.area)}`).join(" "), class: "trend" }));
  for (const r of rows) svg.append(el("circle", { cx: x(r.t), cy: y(r.area), r: 3.5, class: "pt" }));
  const lab = (r, anchor) => { const t = el("text", { x: x(r.t), y: y(r.area) - 7, "text-anchor": anchor }); t.textContent = num(r.area, r.area < 10 ? 2 : 1); svg.append(t); };
  lab(rows[0], "start"); lab(rows[rows.length - 1], "end");
  return svg;
}
function exportCsv() {
  const log = loadLog().slice().sort((a, b) => a.t - b.t);
  const f = (v, d) => (v == null ? "" : Number(v).toFixed(d));
  const getters = [(e) => new Date(e.t).toISOString(), (e) => e.label, (e) => e.site, (e) => f(e.area, 2), (e) => f(e.length, 2), (e) => f(e.width, 2), (e) => f(e.perimeter, 2), (e) => f(e.ellipse, 2), (e) => e.ref];
  const csv = toCSV(log, CSV_HEAD.map((head, i) => ({ head, get: getters[i] })));
  const a = h("a", { href: URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })), download: `wound-measurements-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- measuring screens
const STEPS = () => (flow === "palm" ? [["hand", UI.stepHand], ["trace", UI.stepBurn], ["result", UI.stepResult]] : [["ref", UI.stepRef], ["trace", UI.stepTrace], ["result", UI.stepResult]]);
function goPhase(to) {
  if (to === phase) return;
  if (flow === "palm") {
    // the hand and the burn are two separate outlines; only the one being edited lives in `outline`
    if (phase === "hand") handOutline = outline; else burnOutline = outline;
    outline = to === "hand" ? handOutline : burnOutline;
    if (to === "hand" || phase === "hand") undoStack.length = 0;
  }
  phase = to; savedId = to === "result" ? savedId : null;
  updateDock(); draw();
}
function steps() {
  const st = STEPS(), i = st.findIndex(([p]) => p === phase);
  return h("ol", { class: "steps" }, st.map(([p, s], k) => h("li", { class: k === i ? "on" : k < i ? "done" : null },
    k < i ? h("button", { onclick: () => goPhase(p), "aria-label": T(s) }, h("span", {}, n2(k + 1)), h("b", {}, T(s))) : [h("span", {}, n2(k + 1)), h("b", {}, T(s))])));
}
function measureScreen() {
  return h("main", { class: "measure" },
    h("div", { class: "stage" },
      h("canvas", { id: "view", tabindex: 0, "aria-label": T(flow === "palm" ? UI.tabBurn : UI.section) }),
      steps(),
      h("div", { class: "zoom" },
        h("button", { class: "zb", "aria-label": "−", onclick: () => { zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1 / 1.5); draw(); } }, "−"),
        h("button", { class: "zb", "aria-label": "+", onclick: () => { zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1.5); draw(); } }, "+"),
        h("button", { class: "zb", "aria-label": T(UI.zoomFit), title: T(UI.zoomFit), onclick: () => { fit(); draw(); } }, "⤢")),
      h("p", { id: "note", class: "note", role: "status" })),
    h("div", { class: "bar dock", id: "bar" }),
    ...fileInputs());
}
function refSelect() {
  return h("select", { class: "field grow", id: "sel-ref", "aria-label": T(UI.reference), onchange: (e) => {
    ref.kind = e.target.value;
    localStorage.setItem("woundRef", JSON.stringify({ kind: ref.kind, mm: ref.mm }));
    updateDock(); draw();
  } },
  h("optgroup", { label: T(UI.coins) }, coinsFor(getCountry()).map((c) => h("option", { value: c.id, selected: ref.kind === c.id }, `${c.flag} ${T(c.name)} · ${n2(c.d)} mm`))),
  h("optgroup", { label: T(UI.other) },
    h("option", { value: "ruler", selected: ref.kind === "ruler" }, `📏 ${T(UI.ruler)}`),
    h("option", { value: "circle", selected: ref.kind === "circle" }, `⭕ ${T(UI.customCircle)}`)));
}
function updateScaleNote() {
  const el = $("#scale"); if (!el) return;
  const k = mmPerPx();
  el.textContent = k > 0 ? `${num(1 / k, 1)} px/mm` : "";
}
const backBtn = (onclick) => h("button", { class: "chip big icon48", "aria-label": T(UI.back), title: T(UI.back), onclick }, "←");
const nextBtn = (onclick) => h("button", { class: "btn", onclick }, T(UI.next), " →");
function traceDock(hint) {
  const seg = (m, label, icon) => h("button", { class: `seg${mode === m ? " on" : ""}`, "aria-pressed": String(mode === m), onclick: () => { mode = m; updateDock(); draw(); } }, h("span", { "aria-hidden": "true" }, icon), " ", T(label));
  const isHand = phase === "hand";
  return [
    h("div", { class: "segs" }, seg("draw", UI.draw, "✍"), seg("points", UI.points, "•"), seg("magic", UI.magic, "✨")),
    h("p", { class: "hint" }, hint || T(mode === "draw" ? UI.traceHint : mode === "points" ? UI.pointsHint : UI.magicHint)),
    mode === "magic" ? h("details", { class: "adv" }, h("summary", {}, "⚙ ", T(UI.options)),
      h("label", { class: "row small" }, T(UI.tolerance), h("input", { type: "range", min: 10, max: 90, value: tol, class: "grow", oninput: (e) => { tol = Number(e.target.value); } }))) : null,
    h("div", { class: "row actions" },
      backBtn(() => (flow === "palm" && isHand ? goHome() : goPhase(flow === "palm" ? "hand" : "ref"))),
      h("button", { class: "chip big", disabled: !undoStack.length, onclick: undo }, "↶ ", T(UI.undo)),
      h("button", { class: "chip big icon48", disabled: !outline.length, "aria-label": T(UI.clear), title: T(UI.clear), onclick: () => { pushUndo(); outline = []; draw(); updateDock(); } }, "✕"),
      h("span", { class: "grow" }),
      nextBtn(() => { if (outline.length < 3) { flash(T(UI.needThree)); return; } goPhase(isHand ? "trace" : "result"); })),
  ];
}
function updateDock() {
  const bar = $("#bar"); if (!bar || phase === "home") return;
  let kids = [];
  if (phase === "ref") {
    const coin = coinById(ref.kind);
    kids = [
      h("div", { class: "row" }, refSelect(),
        coin ? null : h("label", { class: "mm" }, h("input", { type: "number", inputmode: "decimal", min: "0.5", step: "0.5", class: "field", value: ref.mm, "aria-label": isLine() ? T(UI.lengthMm) : T(UI.diameterMm),
          oninput: (e) => { ref.mm = Number(e.target.value); localStorage.setItem("woundRef", JSON.stringify({ kind: ref.kind, mm: ref.mm })); updateScaleNote(); } }), " mm")),
      h("p", { class: "hint" }, isLine() ? T(UI.lineHint) : T(UI.circleHint)),
      coin?.note ? h("details", { class: "adv" }, h("summary", {}, "ⓘ ", T(UI.source)), h("p", { class: "small warnline" }, T(UI[coin.note])), h("p", { class: "small muted" }, `${coin.src}`)) : null,
      h("div", { class: "row actions" },
        backBtn(goHome),
        h("span", { class: "muted small grow center", id: "scale" }),
        nextBtn(() => { if (!(mmPerPx() > 0)) { flash(T(UI.needScale)); return; } goPhase("trace"); })),
    ];
  } else if (phase === "hand") kids = traceDock(T(UI.handHint));
  else if (phase === "trace") kids = traceDock(flow === "palm" ? T(UI.burnHint) : null);
  else if (phase === "result") kids = [flow === "palm" ? palmCard() : resultCard()];
  kids.push(privacyLine());
  bar.replaceChildren(...kids.filter(Boolean));
  bar.className = `bar dock ${phase}`;
  $(".steps")?.replaceWith(steps());
  if (phase === "ref") updateScaleNote();
  if (canvas && canvas.clientHeight && Math.abs(canvas.height - canvas.clientHeight * dpr) > 2) resize();
}
function undo() {
  if (!undoStack.length) return;
  outline = undoStack.pop(); draw(); updateDock();
}
function palmCard() {
  const hands = handsFromAreas(polygonArea(burnOutline.length ? burnOutline : outline), polygonArea(handOutline));
  const pct = tbsaFromHands(hands, handPct(burn.age));
  return h("div", { class: "result" },
    h("div", { class: "big-num" }, h("span", { class: "muted small" }, T(UI.hands, { n: num(hands, 1) })), h("output", { id: "out-palm" }, `≈ ${num(pct, 1)}`, h("small", {}, `% ${T(UI.tbsaUnit)}`))),
    h("p", { class: "hint" }, `✋ = ${num(handPct(burn.age), 1)}% · ${T(UI.age)}: ${T(UI.ages[burn.age])}`),
    h("p", { class: "hint" }, T(UI.addNote)),
    h("details", { class: "adv" }, h("summary", {}, "ⓘ ", T(UI.help)), h("p", { class: "small" }, T(UI.handRule)), h("p", { class: "small" }, T(UI.burnWarns[1]))),
    h("div", { class: "row actions" },
      backBtn(() => goPhase("trace")),
      h("span", { class: "grow" }),
      h("button", { class: "btn", onclick: () => { burn.extra = Math.round((burn.extra + pct) * 10) / 10; goHome(); } }, "+ ", T(UI.addToTotal))),
    h("p", { class: "small muted fine" }, T(UI.burnNotDx)));
}
function resultCard() {
  const m = measure(outline, mmPerPx());
  const a = (v) => num(v, v < 10 ? 2 : 1);
  const log = loadLog();
  const labels = [...new Set(log.map((e) => e.label).filter(Boolean))];
  const last = log.length ? log[log.length - 1] : {};
  const lab = h("input", { class: "field", id: "in-label", list: "labels", value: last.label || "", placeholder: T(UI.labelPh), maxlength: 60 });
  const site = h("input", { class: "field", id: "in-site", value: last.site || "", placeholder: T(UI.sitePh), maxlength: 60 });
  const pic = h("input", { type: "checkbox", id: "in-pic" });
  return h("div", { class: "result" },
    h("div", { class: "big-num" }, h("span", { class: "muted small" }, T(UI.area)), h("output", { id: "out-area" }, a(m.area), h("small", {}, " cm²"))),
    h("dl", { class: "nums" },
      h("div", {}, h("dt", {}, h("i", { class: "key k-len" }), T(UI.length)), h("dd", {}, `${num(m.length)} cm`)),
      h("div", {}, h("dt", {}, h("i", { class: "key k-wid" }), T(UI.width)), h("dd", {}, `${num(m.width)} cm`)),
      h("div", {}, h("dt", {}, T(UI.perimeter)), h("dd", {}, `${num(m.perimeter)} cm`)),
      h("div", {}, h("dt", {}, T(UI.ellipse)), h("dd", { id: "out-ell" }, `${a(m.ellipse)} cm²`)),
      h("div", {}, h("dt", {}, T(UI.rect)), h("dd", {}, `${a(m.rect)} cm²`))),
    h("details", { class: "adv" }, h("summary", {}, "ⓘ ", T(UI.help)),
      h("p", { class: "small" }, T(UI.rectNote)),
      h("p", { class: "small" }, T(UI.lwNote)),
      h("p", { class: "small muted" }, `${T(UI.refUsed)}: ${refName()}`)),
    h("div", { class: "row" }, h("label", { class: "grow lbl" }, h("span", { class: "small muted" }, T(UI.label)), lab), h("label", { class: "grow lbl" }, h("span", { class: "small muted" }, T(UI.site)), site)),
    h("details", { class: "adv" }, h("summary", {}, "⚙ ", T(UI.options)), h("label", { class: "check small" }, pic, " ", T(UI.savePic))),
    h("datalist", { id: "labels" }, labels.map((l) => h("option", { value: l }))),
    h("div", { class: "row actions" },
      backBtn(() => goPhase("trace")),
      h("button", { class: "chip big", onclick: () => $("#in-cam").click() }, "📷 ", T(UI.newPhoto)),
      h("span", { class: "grow" }),
      h("button", { class: "btn", id: "btn-save", disabled: !!savedId, onclick: () => {
        const e = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), label: lab.value.trim(), site: site.value.trim(),
          area: m.area, length: m.length, width: m.width, perimeter: m.perimeter, ellipse: m.ellipse, ref: refName() };
        if (pic.checked) e.thumb = thumbnail();
        const l = loadLog(); l.push(e);
        try { saveLog(l); } catch { delete e.thumb; l[l.length - 1] = e; saveLog(l); }
        savedId = e.id; histLabel = e.label;
        flash(T(UI.saved));
        updateDock();
      } }, savedId ? "✓" : T(UI.save))),
    savedId ? h("button", { class: "chip linkish", onclick: () => { goHome(); setTimeout(() => $("#history")?.scrollIntoView({ behavior: "smooth" }), 50); } }, T(UI.history), " →") : null,
    h("p", { class: "small muted fine" }, T(UI.notDx)));
}
function thumbnail() {
  // small square crop around the outline, with the outline on it
  const xs = outline.map((p) => p.x), ys = outline.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const side = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.3 + 4;
  const S = 120, k = S / side, c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d");
  g.drawImage(src, cx - side / 2, cy - side / 2, side, side, 0, 0, S, S);
  g.beginPath(); outline.forEach((p, i) => { const x = (p.x - cx + side / 2) * k, y = (p.y - cy + side / 2) * k; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.closePath(); g.strokeStyle = YEL; g.lineWidth = 2; g.stroke();
  return c.toDataURL("image/jpeg", 0.7);
}

// ---------- render
function render() {
  document.documentElement.lang = lang;
  const measuring = phase !== "home" && !!src;
  document.body.classList.toggle("measuring", measuring);
  document.body.classList.toggle("burn-home", !measuring && tool === "burn");
  if (!measuring) {
    phase = "home"; canvas = ctx = null;
    if (tool === "burn") document.body.replaceChildren(header(), burnHome(), footer(), burnDock());
    else document.body.replaceChildren(header(), woundHome(), footer());
  } else {
    document.body.replaceChildren(header(), measureScreen());
    canvas = $("#view"); ctx = canvas.getContext("2d");
    attachPointer();
    updateDock();
    resize(); fit(); if (flow === "wound") placeRef(); draw(); updateScaleNote();
  }
  applyTheme(localStorage.getItem("theme") || "system");
  note = "";
}

addEventListener("resize", () => { if (canvas) resize(); });
addEventListener("hashchange", () => { const t = location.hash === "#burn" ? "burn" : "wound"; if (t !== tool && phase === "home") { tool = t; render(); } });
addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "z" && tracing()) { e.preventDefault(); undo(); } });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => { e.preventDefault(); const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith("image/")); if (f) openFile(f); });

render();
printSignature();
