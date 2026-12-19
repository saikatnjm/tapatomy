// Tapatomy scan viewer: open a hospital CD (DICOM) in the browser. Everything stays on the device.
// build.mjs pre-renders /scan/ for search engines; this script replaces it with the live viewer.
import { readHeader, framePixels, groupSeries, toRGBA, defaultWindow, distanceMm, supported, tsName, CT_PRESETS } from "./dicom.js";
import { LANGS, UI, CREDITS, tr } from "./strings.js";
import { printSignature } from "../../src/signature.js";
import { isImageFile, addPhotos, photoActive, photoPick, photoView, photoMounted, photoFlash } from "./photo.js";
import { PH } from "./photostrings.js";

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

// ---------- state
let SERIES = []; // from groupSeries: { h, items: [{ file, name, h }], frames: [{ it, f }] }
let cur = 0; // series index
let tool = "scroll";
let showName = false; // patient name off by default, so saved pictures can be shared safely
let playing = null;
let status = ""; // loading / error text on the landing page
const view = new Map(); // series key → { i, win, invert, zoom, px, py, preset, line }
const vs = () => view.get(SERIES[cur].key);

// ---------- reading files (headers first, pixels only when a slice is shown)
const HEAD_BYTES = 256 * 1024;
// photos / image files of films and screens go to the photo viewer (photo.js)
const photoEnv = () => ({ h, T, n2, render, openImages });
async function openImages(files) {
  status = T(PH.opening, { n: n2(files.length) });
  if (!photoActive()) render();
  const bad = await addPhotos(files, photoEnv());
  status = bad.length ? T(PH.decodeFail, { names: bad.slice(0, 3).join(", ") }) : "";
  render();
}
async function loadFiles(files) {
  const imgs = [...files].filter(isImageFile);
  if (imgs.length && imgs.length === files.length) return openImages(imgs);
  files = [...files].filter((f) => f.size > 132 && !/\.(jpe?g|png|gif|pdf|html?|txt|exe|inf|ini|xml|js|css|ico|dll|bmp)$/i.test(f.name));
  status = T(UI.loading, { n: n2(files.length) });
  render();
  const items = [];
  let done = 0;
  const one = async (file) => {
    try {
      let hd = readHeader(new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer()), { untilPixels: true });
      if (!hd && file.size > HEAD_BYTES) hd = readHeader(new Uint8Array(await file.arrayBuffer()), { untilPixels: true });
      if (hd) { delete hd.ds; items.push({ file, name: file.webkitRelativePath || file.name, h: hd }); }
    } catch { /* not DICOM */ }
    if (++done % 25 === 0) { const p = $("#status"); if (p) p.textContent = `${T(UI.loading, { n: n2(files.length) })} ${n2(Math.round((done / files.length) * 100))}%`; }
  };
  for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map(one));
  if (!items.length) { if (imgs.length) return openImages(imgs); status = T(UI.noImages); render(); return; }
  SERIES = groupSeries(items);
  view.clear();
  for (const s of SERIES) view.set(s.key, { i: Math.floor(s.frames.length / 2), win: null, invert: false, zoom: 1, px: 0, py: 0, preset: "", line: null });
  cur = SERIES.findIndex((s) => s.frames.length > 1);
  if (cur < 0) cur = 0;
  status = "";
  render();
}

// decoded slices, newest last; whole files are re-read from disk when needed (File objects are cheap to keep)
const cache = new Map();
const CACHE_MAX = 48;
async function slice(s, idx) {
  const { it, f } = s.frames[idx];
  const key = `${it.name}#${f}`;
  if (cache.has(key)) { const v = cache.get(key); cache.delete(key); cache.set(key, v); return v; }
  const hd = readHeader(new Uint8Array(await it.file.arrayBuffer()));
  if (!hd) throw new Error("unreadable");
  if (!supported(hd)) { const e = new Error("unsupported"); e.ts = tsName(hd.ts); throw e; }
  const px = framePixels(hd, f);
  let data = px.data;
  if (px.kind === "jpeg") {
    const bmp = await createImageBitmap(new Blob([px.bytes], { type: "image/jpeg" }));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext("2d");
    g.drawImage(bmp, 0, 0);
    const rgba = g.getImageData(0, 0, bmp.width, bmp.height).data;
    data = new Uint8Array(hd.rows * hd.cols * hd.samples);
    for (let i = 0, n = hd.rows * hd.cols; i < n; i++) {
      if (hd.samples === 3) { data[i * 3] = rgba[i * 4]; data[i * 3 + 1] = rgba[i * 4 + 1]; data[i * 3 + 2] = rgba[i * 4 + 2]; }
      else data[i] = rgba[i * 4];
    }
    hd.photometric = hd.samples === 3 ? "RGB" : hd.photometric; // the browser already converted YBR to RGB
  }
  delete hd.ds;
  const v = { h: hd, data, win: defaultWindow(hd, data) };
  cache.set(key, v);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return v;
}

// ---------- drawing
const img = document.createElement("canvas"); // the slice at its own pixel size
let canvas, ctx, current = null; // current = { h, data, win } on screen
let drawToken = 0;
async function showSlice() {
  const s = SERIES[cur], st = vs();
  const token = ++drawToken;
  const msg = $("#msg");
  try {
    const v = await slice(s, st.i);
    if (token !== drawToken) return; // a newer request won
    current = v;
    if (!st.win) st.win = { ...v.win };
    if (msg) msg.textContent = "";
    paint();
    // read ahead one slice in each direction so scrolling stays smooth
    for (const j of [st.i + 1, st.i - 1]) if (j >= 0 && j < s.frames.length) slice(s, j).catch(() => {});
  } catch (e) {
    if (token !== drawToken) return;
    current = null;
    paint();
    if (msg) msg.textContent = e.ts ? T(UI.unsupported, { ts: e.ts }) : T(UI.readFail);
  }
  updateBar();
}

function geometry() {
  const { h: hd } = current;
  const st = vs();
  const aspect = hd.spacing && hd.spacing.col ? hd.spacing.row / hd.spacing.col : 1; // tall pixels stay tall
  const W = canvas.width, H = canvas.height;
  const fit = Math.min(W / hd.cols, H / (hd.rows * aspect));
  const sc = fit * st.zoom;
  return { sc, sy: sc * aspect, x0: (W - hd.cols * sc) / 2 + st.px * devicePixelRatio, y0: (H - hd.rows * sc * aspect) / 2 + st.py * devicePixelRatio };
}
const toImage = (cx, cy) => { const g = geometry(); return { x: (cx * devicePixelRatio - g.x0) / g.sc, y: (cy * devicePixelRatio - g.y0) / g.sy }; };

function paint(target = ctx, forSave = false) {
  if (!target) return;
  const c = target.canvas;
  target.setTransform(1, 0, 0, 1, 0, 0);
  target.fillStyle = "#000";
  target.fillRect(0, 0, c.width, c.height);
  const st = SERIES.length ? vs() : null;
  if (!current || !st || !st.win) return; // nothing decoded yet for this series
  const { h: hd, data } = current;
  img.width = hd.cols; img.height = hd.rows;
  const g2 = img.getContext("2d");
  const id = g2.createImageData(hd.cols, hd.rows);
  toRGBA(hd, data, st.win, st.invert, id.data);
  g2.putImageData(id, 0, 0);
  const g = geometry();
  target.imageSmoothingEnabled = g.sc < 3; // big zoom: show real pixels
  target.drawImage(img, g.x0, g.y0, hd.cols * g.sc, hd.rows * g.sy);
  // measurement
  if (st.line) {
    const a = { x: g.x0 + st.line.a.x * g.sc, y: g.y0 + st.line.a.y * g.sy }, b = { x: g.x0 + st.line.b.x * g.sc, y: g.y0 + st.line.b.y * g.sy };
    target.strokeStyle = "#facc15"; target.lineWidth = 2 * devicePixelRatio;
    target.beginPath(); target.moveTo(a.x, a.y); target.lineTo(b.x, b.y); target.stroke();
    const mm = distanceMm(hd, st.line.a, st.line.b);
    if (mm != null) label(target, `${n2(mm.toFixed(1))} mm`, b.x + 8 * devicePixelRatio, b.y, "#facc15");
  }
  // corner text
  const s = SERIES[cur];
  const f = 13 * devicePixelRatio, pad = 8 * devicePixelRatio;
  const tl = [showName && s.h.patient.name, [s.h.series.modality, s.h.series.desc].filter(Boolean).join(" · ")].filter(Boolean);
  const tr2 = [s.h.study.date && n2(s.h.study.date), showName && s.h.study.institution].filter(Boolean);
  const bl = [`${T(UI.slice)} ${n2(st.i + 1)}/${n2(s.frames.length)}`, hd.thickness ? `${n2(hd.thickness)} mm` : ""].filter(Boolean);
  const br = hd.samples === 1 ? [`W ${n2(Math.round(st.win.w))}  L ${n2(Math.round(st.win.c))}`] : [];
  target.font = `${f}px system-ui, "Noto Sans Bengali", sans-serif`;
  target.textBaseline = "top";
  tl.forEach((t, i) => label(target, t, pad, pad + i * f * 1.3));
  tr2.forEach((t, i) => label(target, t, c.width - pad, pad + i * f * 1.3, "#fff", "right"));
  bl.forEach((t, i) => label(target, t, pad, c.height - pad - (bl.length - i) * f * 1.3));
  br.forEach((t, i) => label(target, t, c.width - pad, c.height - pad - (br.length - i) * f * 1.3, "#fff", "right"));
  if (forSave) label(target, "tapatomy.pages.dev/scan · not for diagnosis", c.width / 2, c.height - pad - f * 1.3, "rgba(255,255,255,.7)", "center");
}
function label(g, text, x, y, color = "#fff", align = "left") {
  g.textAlign = align;
  g.lineWidth = 3 * devicePixelRatio; g.strokeStyle = "rgba(0,0,0,.8)"; g.strokeText(text, x, y);
  g.fillStyle = color; g.fillText(text, x, y);
}
function resize() {
  if (!canvas) return;
  const r = canvas.parentElement.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(r.width * devicePixelRatio));
  canvas.height = Math.max(1, Math.round(r.height * devicePixelRatio));
  paint();
}

// ---------- interaction
function go(i) {
  const s = SERIES[cur], st = vs();
  const j = Math.max(0, Math.min(s.frames.length - 1, i));
  if (j === st.i) return;
  st.i = j;
  showSlice();
}
function resetView() {
  const st = vs();
  Object.assign(st, { zoom: 1, px: 0, py: 0, invert: false, line: null, preset: "", win: current ? { ...current.win } : null });
  paint(); updateBar();
}
function attachPointer() {
  const pts = new Map();
  let start = null, pinch = null, lastTap = 0;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: vs().zoom };
      start = null;
      return;
    }
    const now = Date.now();
    if (now - lastTap < 300) { resetView(); lastTap = 0; return; }
    lastTap = now;
    const st = vs();
    start = { x: e.offsetX, y: e.offsetY, i: st.i, win: st.win && { ...st.win }, zoom: st.zoom, px: st.px, py: st.py };
    if (tool === "measure" && current) {
      if (!current.h.spacing) { $("#msg").textContent = T(UI.noSpacing); }
      const p = toImage(e.offsetX, e.offsetY);
      st.line = { a: p, b: p };
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    const st = vs();
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()];
      st.zoom = Math.max(0.25, Math.min(20, pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
      paint();
      return;
    }
    if (!start || !current) return;
    const dx = e.offsetX - start.x, dy = e.offsetY - start.y;
    if (tool === "scroll") go(start.i + Math.round(dy / 8));
    else if (tool === "window" && current.h.samples === 1) {
      const range = Math.max(start.win.w, 50);
      st.win = { w: Math.max(1, start.win.w + dx * range / 300), c: start.win.c + dy * range / 300 };
      st.preset = "";
      paint(); updateBar();
    } else if (tool === "pan") { st.px = start.px + dx; st.py = start.py + dy; paint(); }
    else if (tool === "zoom") { st.zoom = Math.max(0.25, Math.min(20, start.zoom * Math.exp(-dy / 150))); paint(); }
    else if (tool === "measure" && st.line) { st.line.b = toImage(e.offsetX, e.offsetY); paint(); }
  });
  const end = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) start = null; };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (e.ctrlKey) { const st = vs(); st.zoom = Math.max(0.25, Math.min(20, st.zoom * Math.exp(-e.deltaY / 300))); paint(); }
    else go(vs().i + Math.sign(e.deltaY));
  }, { passive: false });
}
function onKey(e) {
  if (!SERIES.length || photoActive() || /input|select|textarea/i.test(e.target.tagName)) return;
  const st = vs(), n = SERIES[cur].frames.length;
  const k = { ArrowDown: 1, ArrowRight: 1, PageDown: 10, ArrowUp: -1, ArrowLeft: -1, PageUp: -10 }[e.key];
  if (k) { e.preventDefault(); go(st.i + k); }
  else if (e.key === "Home") go(0);
  else if (e.key === "End") go(n - 1);
  else if (e.key === " ") { e.preventDefault(); togglePlay(); }
}
function togglePlay() {
  if (playing) { clearInterval(playing); playing = null; }
  else playing = setInterval(() => { const s = SERIES[cur], st = vs(); st.i = (st.i + 1) % s.frames.length; showSlice(); }, 100);
  updateBar();
}
function savePicture() {
  if (!current) return;
  const out = document.createElement("canvas");
  out.width = canvas.width; out.height = canvas.height;
  paint(out.getContext("2d"), true);
  paint(); // the save pass used the shared image canvas; redraw the screen
  out.toBlob((b) => {
    const s = SERIES[cur];
    const a = h("a", { href: URL.createObjectURL(b), download: `tapatomy-${(s.h.series.modality || "scan").toLowerCase()}-${vs().i + 1}.png` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, "image/png");
}

// thumbnails: middle slice of each series, drawn after the list appears
async function thumbs() {
  for (const [k, s] of SERIES.entries()) {
    const c = document.querySelector(`canvas[data-thumb="${k}"]`);
    if (!c) continue;
    try {
      const v = await slice(s, Math.floor(s.frames.length / 2));
      const t = document.createElement("canvas");
      t.width = v.h.cols; t.height = v.h.rows;
      const id = t.getContext("2d").createImageData(v.h.cols, v.h.rows);
      toRGBA(v.h, v.data, v.win, false, id.data);
      t.getContext("2d").putImageData(id, 0, 0);
      const g = c.getContext("2d"), sc = Math.min(c.width / t.width, c.height / t.height);
      g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(t, (c.width - t.width * sc) / 2, (c.height - t.height * sc) / 2, t.width * sc, t.height * sc);
    } catch { /* unsupported series: keep the black box */ }
  }
}

// ---------- page
function header() {
  return h("header", { class: "top" },
    h("a", { class: "brand", href: "/", "aria-label": "Tapatomy home" }, h("span", { class: "dot" }), h("span", { class: "name" }, "Tapatomy")),
    h("a", { class: "crumb", href: "/scan/" }, T(UI.section)),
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
    h("p", { class: "muted small" }, T(UI.notDx), " ", T(UI.privacy)),
    T(UI.machine) ? h("p", { class: "muted small" }, T(UI.machine)) : null,
    h("p", { class: "muted small credits" }, T(UI.credits) + ": ",
      CREDITS.flatMap((c, i) => [i ? " · " : "", h("a", { href: `/repos/r/${c.repo.replace("/", "--").toLowerCase()}/` }, c.repo), ` (${c.licence}) — ${T(c.what)}`])),
    h("p", { class: "links small" },
      h("a", { href: "/" }, "Tapatomy 3D"),
      h("a", { href: "/topics/" }, T(UI.topics)),
      h("a", { href: "/calc/" }, T(UI.calcs)),
      h("a", { href: "/repos/" }, T(UI.repos)),
      h("a", { href: "/about/" }, T(UI.about)),
      h("a", { href: "https://buymeacoffee.com/njmsaikat" }, "☕ Buy me a coffee")));
}
function pickers() {
  const folder = h("input", { type: "file", id: "in-folder", hidden: true, webkitdirectory: true, directory: true, multiple: true, onchange: (e) => loadFiles(e.target.files) });
  const files = h("input", { type: "file", id: "in-files", hidden: true, multiple: true, onchange: (e) => loadFiles(e.target.files) });
  return [folder, files];
}
function landing(main) {
  const zone = h("section", { class: "drop", id: "drop" },
    h("div", { class: "pick" },
      h("button", { class: "btn", onclick: () => $("#in-folder").click() }, "📁 " + T(UI.pickFolder)),
      h("button", { class: "chip big", onclick: () => $("#in-files").click() }, T(UI.pickFiles))),
    h("p", { class: "muted" }, T(UI.drop)),
    h("p", { id: "status", class: "status", "aria-live": "polite" }, status),
    pickers());
  main.append(
    h("section", { class: "hero" }, h("h1", {}, T(UI.title)), h("p", { class: "lead" }, T(UI.lead)), h("p", { class: "privacy" }, "🔒 " + T(UI.privacy))),
    zone,
    photoPick(photoEnv()),
    h("h2", {}, T(UI.howTitle)),
    h("ol", { class: "how" }, UI.how.map((s) => h("li", {}, T(s)))),
    h("p", { class: "muted small" }, "⚠️ " + T(UI.notDx)));
}
function viewer(main) {
  const s = SERIES[cur];
  const list = h("aside", { class: "series" },
    h("div", { class: "series-head" }, h("b", {}, T(UI.series)), h("span", { class: "muted small" }, T(UI.found, { s: n2(SERIES.length), i: n2(SERIES.reduce((a, x) => a + x.frames.length, 0)) }))),
    h("div", { class: "series-list" }, SERIES.map((x, k) => h("button", { class: "ser" + (k === cur ? " on" : ""), "aria-pressed": String(k === cur), onclick: () => { if (playing) togglePlay(); cur = k; render(); } },
      h("canvas", { "data-thumb": k, width: 72, height: 72 }),
      h("span", {}, h("b", {}, [x.h.series.modality, x.h.series.number != null ? `#${n2(x.h.series.number)}` : ""].filter(Boolean).join(" ")), h("br"),
        h("span", { class: "small" }, x.h.series.desc || "—"), h("br"),
        h("span", { class: "muted small" }, T(UI.images, { n: n2(x.frames.length) })))))),
    h("button", { class: "chip", onclick: () => $("#in-folder").click() }, T(UI.openOther)), pickers());
  const toolBtn = (id, label, icon) => h("button", { class: "chip tool" + (tool === id ? " on" : ""), "aria-pressed": String(tool === id), onclick: () => { tool = id; render(); } }, icon + " " + T(label));
  const isCT = s.h.series.modality === "CT";
  const bar = h("div", { class: "toolbar" },
    toolBtn("scroll", UI.toolScroll, "↕"), toolBtn("window", UI.toolWindow, "◑"), toolBtn("pan", UI.toolPan, "✋"), toolBtn("zoom", UI.toolZoom, "🔍"), toolBtn("measure", UI.toolMeasure, "📏"),
    isCT ? h("select", { class: "chip", id: "preset", "aria-label": T(UI.preset), onchange: (e) => {
      const st = vs(); st.preset = e.target.value;
      st.win = st.preset ? { ...CT_PRESETS[st.preset] } : current ? { ...current.win } : st.win;
      paint(); updateBar();
    } }, h("option", { value: "" }, `${T(UI.preset)}: ${T(UI.presetFile)}`), Object.keys(CT_PRESETS).map((k) => h("option", { value: k }, T(UI.presets[k])))) : null,
    h("button", { class: "chip", onclick: () => { const st = vs(); st.invert = !st.invert; paint(); } }, "◐ " + T(UI.invert)),
    h("button", { class: "chip", onclick: resetView }, "↺ " + T(UI.reset)),
    s.frames.length > 1 ? h("button", { class: "chip", id: "btn-play", onclick: togglePlay }, playing ? "⏸ " + T(UI.pause) : "▶ " + T(UI.play)) : null,
    h("button", { class: "chip", onclick: savePicture }, "💾 " + T(UI.save)),
    h("label", { class: "chip check" }, h("input", { type: "checkbox", checked: showName, onchange: (e) => { showName = e.target.checked; paint(); } }), T(UI.showInfo)));
  const stage = h("div", { class: "stage" }, h("canvas", { id: "view", tabindex: "0", "aria-label": T(UI.section) }), h("p", { id: "msg", class: "msg", "aria-live": "polite" }));
  const slider = h("input", { type: "range", id: "slider", min: 0, max: Math.max(0, s.frames.length - 1), value: vs().i, "aria-label": T(UI.slice), oninput: (e) => go(Number(e.target.value)), disabled: s.frames.length < 2 });
  const details = h("details", { class: "info" }, h("summary", {}, T(UI.info)),
    h("dl", {},
      [[UI.patient, [s.h.patient.name, s.h.patient.sex, s.h.patient.birth].filter(Boolean).join(" · ")], [UI.date, s.h.study.date], [UI.modality, [s.h.series.modality, s.h.series.bodyPart, s.h.study.desc].filter(Boolean).join(" · ")],
        [UI.hospital, s.h.study.institution], [UI.size, `${s.h.cols} × ${s.h.rows}`], [UI.thickness, s.h.thickness ? `${s.h.thickness} mm` : ""]]
        .filter(([, v]) => v).flatMap(([k, v]) => [h("dt", {}, T(k)), h("dd", {}, n2(v))])));
  main.classList.add("wide");
  main.append(h("div", { class: "viewer" }, list, h("section", { class: "main" }, bar, stage, h("div", { class: "under" }, slider, h("span", { id: "pos", class: "muted small" })), h("p", { class: "muted small" }, T(UI.help)), details)));
}
function updateBar() {
  const st = SERIES.length && vs();
  if (!st) return;
  const sl = $("#slider"); if (sl) sl.value = st.i;
  const pos = $("#pos"); if (pos) pos.textContent = `${n2(st.i + 1)} / ${n2(SERIES[cur].frames.length)}`;
  const pr = $("#preset"); if (pr) pr.value = st.preset;
  const pb = $("#btn-play"); if (pb) pb.textContent = playing ? "⏸ " + T(UI.pause) : "▶ " + T(UI.play);
}

function render() {
  document.documentElement.lang = lang;
  const main = h("main", { class: "wrap" });
  const photo = photoActive();
  if (photo) photoView(main, photoEnv()); else if (SERIES.length) viewer(main); else landing(main);
  document.body.replaceChildren(header(), main, footer());
  if (photo) { canvas = ctx = null; current = null; applyTheme(localStorage.getItem("theme") || "system"); photoMounted(); if (status) { photoFlash(status); status = ""; } return; }
  applyTheme(localStorage.getItem("theme") || "system");
  canvas = $("#view");
  ctx = canvas ? canvas.getContext("2d") : null;
  current = null; // the image on screen belongs to the series shown before this render
  if (canvas) { attachPointer(); resize(); showSlice(); thumbs(); }
}

// drag and drop of files or whole folders, anywhere on the page
async function entriesToFiles(items) {
  const out = [];
  const walk = async (entry, path) => {
    if (entry.isFile) await new Promise((res) => entry.file((f) => { Object.defineProperty(f, "webkitRelativePath", { value: path + f.name }); out.push(f); res(); }, res));
    else if (entry.isDirectory) {
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise((res) => reader.readEntries(res, () => res([])));
        if (!batch.length) break;
        for (const e of batch) await walk(e, path + entry.name + "/");
      }
    }
  };
  for (const it of items) { const e = it.webkitGetAsEntry && it.webkitGetAsEntry(); if (e) await walk(e, ""); }
  return out;
}
addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragging"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
addEventListener("drop", async (e) => {
  e.preventDefault();
  document.body.classList.remove("dragging");
  const items = [...(e.dataTransfer.items || [])];
  const files = items.length && items[0].webkitGetAsEntry ? await entriesToFiles(items) : [...e.dataTransfer.files];
  if (files.length) loadFiles(files);
});
addEventListener("resize", resize);
addEventListener("keydown", onKey);

render();
printSignature();
