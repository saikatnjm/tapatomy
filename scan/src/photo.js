// Photo / image viewer for X-ray, CT and MRI films and screens: straighten, contrast, measure, label, save.
// Plain canvas, no AI. Every pixel stays on this device. ui.js decides when to show it (photoActive()).
import { fitSize, convexQuad, quadSize, warp, rotCW, flipX, calibrate, length, lineAngle, ratio, adjust, DEFAULT_WIN, dist } from "./photomath.js";
import { PH } from "./photostrings.js";
import { UI } from "./strings.js";

let E; // env from ui.js: { h, T, n2, render }
const PHOTOS = []; // { name, orig, base, prev, v, win, invert, gray, sharpen, marks, zoom, px, py, quad }
let cur = 0;
let tool = "move", mSub = "len", aSub = "arrow";
let pendingCal = null; // the ruler mark waiting for its mm
let info = false; // CTR note open
let noteShut = sessionStorage.getItem("pvNote") === "1";
let busy = "";
let cv = null, g = null, ro = null;
const dpr = () => window.devicePixelRatio || 1;

export const isImageFile = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i.test(f.name);
export const photoActive = () => PHOTOS.length > 0;

// ---------- opening
async function decode(file) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch {
    src = await new Promise((res, rej) => {
      const im = new Image(), u = URL.createObjectURL(file);
      im.onload = () => { res(im); URL.revokeObjectURL(u); };
      im.onerror = () => { rej(new Error("decode")); URL.revokeObjectURL(u); };
      im.src = u;
    });
  }
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  if (!w0 || !h0) throw new Error("decode");
  const { w, h } = fitSize(w0, h0);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d");
  x.imageSmoothingQuality = "high";
  x.drawImage(src, 0, 0, w, h);
  if (src.close) src.close();
  return c;
}
/** Open image files (adds to the open set). Returns names that could not be read. */
export async function addPhotos(files, env) {
  E = env;
  const bad = [];
  busy = E.T(PH.opening, { n: E.n2(files.length) });
  if (PHOTOS.length) paintBusy();
  const first = PHOTOS.length;
  for (const f of files) {
    try {
      const base = await decode(f);
      PHOTOS.push({ name: f.name || "image", orig: base, base, prev: null, v: 1, win: { ...DEFAULT_WIN }, invert: false, gray: true, sharpen: false, marks: [], zoom: 1, px: 0, py: 0, quad: null });
    } catch { bad.push(f.name || "?"); }
  }
  busy = "";
  if (PHOTOS.length > first) { cur = first; tool = "move"; }
  return bad;
}
export function closePhotos() { PHOTOS.length = 0; cur = 0; pendingCal = null; }

// ---------- processed pixels (contrast, invert, gray, sharpen); a small copy while dragging, full size after
const it = () => PHOTOS[cur];
const key = (p) => [p.v, p.win.c, p.win.w, p.invert, p.gray, p.sharpen].join();
const cacheFull = { p: null, k: "", c: document.createElement("canvas") };
const cacheSmall = { p: null, k: "", c: document.createElement("canvas") };
let fullTimer = 0;
function process(src, out) {
  const w = src.width, h = src.height, p = it();
  const id = src.getContext("2d").getImageData(0, 0, w, h);
  out.width = w; out.height = h;
  const o = out.getContext("2d");
  const r = o.createImageData(w, h);
  r.data.set(adjust(id.data, w, h, p));
  o.putImageData(r, 0, 0);
}
function smallBase(p) {
  if (p.small && p.smallV === p.v) return p.small;
  const { w, h } = fitSize(p.base.width, p.base.height, 1100);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(p.base, 0, 0, w, h);
  p.small = c; p.smallV = p.v;
  return c;
}
function fullNow() {
  const p = it(), k = key(p);
  if (cacheFull.p !== p || cacheFull.k !== k) { process(p.base, cacheFull.c); cacheFull.p = p; cacheFull.k = k; }
  return cacheFull.c;
}
function shown(dragging) {
  const p = it(), k = key(p);
  if (cacheFull.p === p && cacheFull.k === k) return cacheFull.c;
  if (cacheSmall.p !== p || cacheSmall.k !== k) { process(smallBase(p), cacheSmall.c); cacheSmall.p = p; cacheSmall.k = k; }
  clearTimeout(fullTimer);
  if (!dragging) fullTimer = setTimeout(() => { fullNow(); paint(); }, 150);
  return cacheSmall.c;
}

// ---------- geometry: image pixels ↔ canvas pixels
function geo() {
  const p = it(), b = p.base, W = cv.width, H = cv.height;
  const fit = Math.min(W / b.width, H / b.height) * (tool === "crop" ? 0.84 : 0.98);
  const sc = fit * p.zoom;
  return { sc, x0: (W - b.width * sc) / 2 + p.px * dpr(), y0: (H - b.height * sc) / 2 + p.py * dpr(), W, H };
}
const toImg = (x, y, G = geo()) => ({ x: (x * dpr() - G.x0) / G.sc, y: (y * dpr() - G.y0) / G.sc });
const toScr = (q, G = geo()) => ({ x: G.x0 + q.x * G.sc, y: G.y0 + q.y * G.sc });
function placeAt(q, x, y) { // pan so that image point q sits under canvas css point (x, y)
  const p = it(), G = geo();
  p.px += (x * dpr() - (G.x0 + q.x * G.sc)) / dpr();
  p.py += (y * dpr() - (G.y0 + q.y * G.sc)) / dpr();
}
const clampZoom = (z) => Math.max(0.3, Math.min(25, z));

// ---------- drawing
const COL = { cal: "#22d3ee", len: "#facc15", ang: "#a3e635", ratio: "#fb923c", arrow: "#f43f5e", text: "#fff", hide: "#000" };
function txt(x, text, X, Y, u, color = "#fff", align = "left") {
  x.font = `600 ${13 * u}px system-ui, "Noto Sans Bengali", sans-serif`;
  x.textBaseline = "middle";
  const w = x.measureText(text).width, W = x.canvas.width, m = 4 * u; // keep labels inside the picture
  if (align === "left" && X + w > W - m) { X = W - m; align = "right"; }
  if (align === "center") X = Math.max(w / 2 + m, Math.min(W - w / 2 - m, X));
  if (align === "right" && X - w < m) { X = m; align = "left"; }
  x.textAlign = align;
  x.lineJoin = "round"; x.lineWidth = 3.5 * u; x.strokeStyle = "rgba(0,0,0,.85)"; x.strokeText(text, X, Y);
  x.fillStyle = color; x.fillText(text, X, Y);
}
function line(x, a, b, u, color) {
  x.strokeStyle = "rgba(0,0,0,.6)"; x.lineWidth = 4 * u; x.lineCap = "round";
  x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
  x.strokeStyle = color; x.lineWidth = 2 * u;
  x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
}
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
function mmPerPx(p) {
  const c = p.marks.find((m) => m.t === "cal" && m.mm);
  return c ? calibrate(dist(c.p[0], c.p[1]), c.mm) : null;
}
const fmt = (v, d) => E.n2(v.toFixed(d));
function lenLabel(p, a, b) {
  const L = length(a, b, mmPerPx(p));
  return L.unit === "mm" ? `${fmt(L.v, L.v < 100 ? 1 : 0)} mm` : `${fmt(L.v, 0)} px`;
}
/** Draw the marks with map (image→target) and unit u (line/text size). handles: draw endpoint dots. */
function drawMarks(x, p, map, u, handles) {
  const order = [...p.marks.filter((m) => m.t === "hide"), ...p.marks.filter((m) => m.t !== "hide")]; // black-outs under the labels
  for (const m of order) {
    const s = m.p.map(map), c = COL[m.t];
    if (m.t === "hide") {
      x.fillStyle = "#000";
      x.fillRect(Math.min(s[0].x, s[1].x), Math.min(s[0].y, s[1].y), Math.abs(s[1].x - s[0].x), Math.abs(s[1].y - s[0].y));
      if (handles) { x.strokeStyle = "#fff"; x.setLineDash([4 * u, 4 * u]); x.lineWidth = u; x.strokeRect(s[0].x, s[0].y, s[1].x - s[0].x, s[1].y - s[0].y); x.setLineDash([]); }
    } else if (m.t === "text") {
      txt(x, m.s, s[0].x, s[0].y, u * 1.25, "#fff", "center");
    } else if (m.t === "arrow") {
      line(x, s[0], s[1], u * 1.3, c);
      const ang = Math.atan2(s[1].y - s[0].y, s[1].x - s[0].x), L = 14 * u;
      x.fillStyle = c; x.beginPath(); x.moveTo(s[1].x, s[1].y);
      x.lineTo(s[1].x - L * Math.cos(ang - 0.45), s[1].y - L * Math.sin(ang - 0.45));
      x.lineTo(s[1].x - L * Math.cos(ang + 0.45), s[1].y - L * Math.sin(ang + 0.45)); x.closePath(); x.fill();
    } else {
      line(x, s[0], s[1], u, c);
      if (s[3]) line(x, s[2], s[3], u, c);
      const off = 10 * u;
      if (m.t === "cal") txt(x, m.mm ? `${E.n2(m.mm)} mm ✓` : "? mm", s[1].x + off, s[1].y, u, c);
      else if (m.t === "len") txt(x, lenLabel(p, m.p[0], m.p[1]), s[1].x + off, s[1].y, u, c);
      else if (m.t === "ang" && m.p[3]) { const d = lineAngle(...m.p); txt(x, `${fmt(d, 1)}° · ${fmt(180 - d, 1)}°`, s[3].x + off, s[3].y, u, c); } // acute and obtuse: Cobb > 90° or neck-shaft angles
      else if (m.t === "ratio") {
        const A = mid(s[0], s[1]); txt(x, "A", A.x, A.y - off, u, c, "center");
        if (m.p[3]) {
          const B = mid(s[2], s[3]); txt(x, "B", B.x, B.y - off, u, c, "center");
          const r = ratio(...m.p);
          if (r != null) txt(x, `A/B ${fmt(r, 2)}`, s[3].x + off, s[3].y, u, c);
        }
      }
    }
    if (handles && m.t !== "text") for (const q of s) { x.fillStyle = "rgba(255,255,255,.9)"; x.beginPath(); x.arc(q.x, q.y, 4 * u, 0, 7); x.fill(); }
  }
}
let loupe = null; // image point being dragged precisely
function paint(dragging = false) {
  if (!cv || !it()) return;
  const p = it(), G = geo(), u = dpr();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = "#000"; g.fillRect(0, 0, G.W, G.H);
  const src = shown(dragging);
  g.imageSmoothingEnabled = G.sc * (p.base.width / src.width) < 3;
  g.drawImage(src, G.x0, G.y0, p.base.width * G.sc, p.base.height * G.sc);
  drawMarks(g, p, (q) => toScr(q, G), u, tool === "measure" || tool === "mark");
  if (tool === "crop" && p.quad) {
    const s = p.quad.map((q) => toScr(q, G));
    g.save();
    g.fillStyle = "rgba(0,0,0,.5)"; g.beginPath(); g.rect(0, 0, G.W, G.H);
    g.moveTo(s[0].x, s[0].y); for (const q of s.slice(1).reverse()) g.lineTo(q.x, q.y); g.closePath(); g.fill("evenodd");
    g.strokeStyle = "#facc15"; g.lineWidth = 2 * u; g.beginPath(); s.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.closePath(); g.stroke();
    for (const q of s) { g.fillStyle = "rgba(250,204,21,.35)"; g.beginPath(); g.arc(q.x, q.y, 16 * u, 0, 7); g.fill(); g.fillStyle = "#facc15"; g.beginPath(); g.arc(q.x, q.y, 5 * u, 0, 7); g.fill(); }
    g.restore();
  }
  if (loupe) { // magnifier in the corner away from the finger, so the point under it can be placed exactly
    const R = 52 * u, Z = 3, f = toScr(loupe, G);
    const cx = f.x < G.W / 2 ? G.W - R - 10 * u : R + 10 * u, cy = R + 10 * u;
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
    g.fillStyle = "#000"; g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    g.drawImage(cv, f.x - R / Z, f.y - R / Z, (2 * R) / Z, (2 * R) / Z, cx - R, cy - R, 2 * R, 2 * R);
    g.strokeStyle = "#facc15"; g.lineWidth = u; g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    g.restore(); g.strokeStyle = "#fff"; g.lineWidth = 2 * u; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  }
}
function paintBusy() { const m = document.querySelector("#pv-busy"); if (m) m.textContent = busy; }

// ---------- editing the image
function rotate() {
  const p = it(), w = p.base.width, h = p.base.height, c = document.createElement("canvas");
  c.width = h; c.height = w;
  const x = c.getContext("2d"); x.translate(h, 0); x.rotate(Math.PI / 2); x.drawImage(p.base, 0, 0);
  for (const m of p.marks) m.p = m.p.map((q) => rotCW(q, w, h));
  if (p.quad) p.quad = p.quad.map((q) => rotCW(q, w, h)).slice(-1).concat(p.quad.map((q) => rotCW(q, w, h)).slice(0, 3));
  setBase(p, c, false);
}
function flip() {
  const p = it(), w = p.base.width, c = document.createElement("canvas");
  c.width = w; c.height = p.base.height;
  const x = c.getContext("2d"); x.translate(w, 0); x.scale(-1, 1); x.drawImage(p.base, 0, 0);
  for (const m of p.marks) m.p = m.p.map((q) => flipX(q, w));
  if (p.quad) { const q = p.quad.map((a) => flipX(a, w)); p.quad = [q[1], q[0], q[3], q[2]]; }
  setBase(p, c, false);
}
function setBase(p, c, clear) {
  p.base = c; p.v++;
  if (clear) { p.marks = []; pendingCal = null; }
  p.zoom = 1; p.px = p.py = 0;
}
const fullQuad = (b) => [{ x: 0, y: 0 }, { x: b.width, y: 0 }, { x: b.width, y: b.height }, { x: 0, y: b.height }];
function applyCrop() {
  const p = it(), q = p.quad;
  if (!convexQuad(q)) { flash(E.T(PH.badQuad)); return; }
  const full = fullQuad(p.base);
  if (q.every((a, i) => dist(a, full[i]) < 1)) { tool = "contrast"; E.render(); return; }
  busy = E.T(PH.working); paintBusy();
  setTimeout(() => {
    const { w, h } = quadSize(q);
    const src = p.base.getContext("2d").getImageData(0, 0, p.base.width, p.base.height);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d"), id = x.createImageData(w, h);
    id.data.set(warp(src.data, p.base.width, p.base.height, q, w, h));
    x.putImageData(id, 0, 0);
    p.prev = { base: p.base, marks: p.marks };
    setBase(p, c, true);
    p.quad = null; busy = ""; tool = "contrast";
    E.render();
  }, 30);
}
function savePng() {
  const p = it(), b = p.base, out = document.createElement("canvas");
  const foot = Math.round(Math.max(18, b.width / 45));
  out.width = b.width; out.height = b.height + foot * 2;
  const x = out.getContext("2d");
  x.fillStyle = "#000"; x.fillRect(0, 0, out.width, out.height);
  x.drawImage(fullNow(), 0, 0);
  const u = Math.max(1, Math.max(b.width, b.height) / 550);
  drawMarks(x, p, (q) => q, u, false);
  const k = mmPerPx(p);
  txt(x, `tapatomy.pages.dev/scan · ${E.T(PH.saveFoot)}${k ? "" : " · px"}`, out.width / 2, b.height + foot, foot / 13 * 0.8, "rgba(255,255,255,.75)", "center");
  out.toBlob((bl) => {
    const a = E.h("a", { href: URL.createObjectURL(bl), download: `tapatomy-film-${cur + 1}.png` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, "image/png");
}
export function photoFlash(msg) { flash(msg); }
function flash(msg) {
  const m = document.querySelector("#pv-hint");
  if (!m) return;
  m.textContent = msg; m.classList.add("warn");
  setTimeout(() => { m.classList.remove("warn"); m.textContent = hint(); }, 2600);
}

// ---------- pointer
function attach() {
  const pts = new Map();
  let drag = null, pinch = null, lastTap = 0;
  const hitR = () => 24 * dpr();
  const nearest = (cands, x, y) => {
    let best = null, bd = hitR();
    for (const c of cands) { const s = toScr(c.q); const d = Math.hypot(s.x - x * dpr(), s.y - y * dpr()); if (d < bd) { bd = d; best = c; } }
    return best;
  };
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    const p = it();
    if (pts.size === 2) {
      if (drag && drag.made) { if (drag.i === 3) drag.m.p.length = 2; else p.marks.splice(p.marks.indexOf(drag.m), 1); } // a pinch was meant
      drag = null; loupe = null;
      const [a, b] = [...pts.values()], m = mid(a, b);
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: p.zoom, q: toImg(m.x, m.y) };
      paint(); return;
    }
    if (pts.size > 2) return;
    const x = e.offsetX, y = e.offsetY, q = toImg(x, y);
    if (tool === "crop") {
      const c = nearest(p.quad.map((a, i) => ({ q: a, i })), x, y);
      if (c) { drag = { kind: "corner", i: c.i }; loupe = p.quad[c.i]; paint(true); return; }
    }
    if (tool === "measure" || tool === "mark") {
      const c = nearest(p.marks.flatMap((m) => m.p.map((a, i) => ({ q: a, m, i }))), x, y);
      if (c) { drag = { kind: "point", m: c.m, i: c.i }; loupe = c.m.p[c.i]; paint(true); return; }
    }
    if (tool === "move") {
      const now = Date.now();
      if (now - lastTap < 300) { p.zoom = 1; p.px = p.py = 0; lastTap = 0; paint(); return; }
      lastTap = now;
      drag = { kind: "pan", x, y, px: p.px, py: p.py };
    } else if (tool === "contrast") drag = { kind: "win", x, y, win: { ...p.win } };
    else if (tool === "measure") {
      const last = p.marks[p.marks.length - 1];
      if ((mSub === "ang" || mSub === "ratio") && last && last.t === mSub && last.p.length === 2) { last.p.push({ ...q }, { ...q }); drag = { kind: "point", m: last, i: 3, made: true, start: { x, y } }; }
      else {
        if (mSub === "cal") { p.marks = p.marks.filter((m) => m.t !== "cal"); }
        const m = { t: mSub, p: [{ ...q }, { ...q }] };
        p.marks.push(m); drag = { kind: "point", m, i: 1, made: true, start: { x, y } };
      }
      loupe = drag.m.p[drag.i];
    } else if (tool === "mark") {
      if (aSub === "text") { drag = { kind: "text", q, x, y }; return; }
      const m = { t: aSub, p: [{ ...q }, { ...q }] };
      p.marks.push(m); drag = { kind: "point", m, i: 1, made: true, start: { x, y } };
      loupe = m.p[1];
    }
  });
  cv.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    const p = it();
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()], m = mid(a, b);
      p.zoom = clampZoom(pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
      placeAt(pinch.q, m.x, m.y);
      paint(true); return;
    }
    if (!drag) return;
    const x = e.offsetX, y = e.offsetY;
    if (drag.kind === "pan") { p.px = drag.px + x - drag.x; p.py = drag.py + y - drag.y; paint(true); }
    else if (drag.kind === "win") {
      p.win = { w: Math.max(4, Math.min(700, drag.win.w * Math.exp(-(x - drag.x) / 160))), c: drag.win.c + (y - drag.y) * 0.9 };
      paint(true);
    } else if (drag.kind === "corner") {
      const q = toImg(x, y);
      p.quad[drag.i] = { x: Math.max(0, Math.min(p.base.width, q.x)), y: Math.max(0, Math.min(p.base.height, q.y)) };
      loupe = p.quad[drag.i]; paint(true);
    } else if (drag.kind === "point") {
      drag.m.p[drag.i] = toImg(x, y);
      if (drag.m.t === "hide") drag.m.p[drag.i] = { x: Math.max(0, Math.min(p.base.width, drag.m.p[drag.i].x)), y: Math.max(0, Math.min(p.base.height, drag.m.p[drag.i].y)) };
      loupe = drag.m.p[drag.i]; paint(true);
    }
  });
  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size) return;
    const p = it(), d = drag;
    drag = null; loupe = null;
    if (d && d.kind === "text") {
      const s = prompt(E.T(PH.textPrompt), "");
      if (s && s.trim()) p.marks.push({ t: "text", p: [d.q], s: s.trim().slice(0, 60) });
    }
    if (d && d.made && d.start && Math.hypot(e.offsetX - d.start.x, e.offsetY - d.start.y) < 6) { // a tap, not a line
      if (d.i === 3) d.m.p.length = 2; else p.marks.splice(p.marks.indexOf(d.m), 1);
    } else if (d && d.made && d.m.t === "cal") { pendingCal = d.m; E.render(); return; }
    if (d && d.m && d.m.t === "cal" && !d.made) { E.render(); return; } // ruler moved: update the mm-per-pixel line
    paint();
    if (tool === "measure" || tool === "mark") updateSub();
  };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);
  cv.addEventListener("wheel", (e) => {
    e.preventDefault();
    const p = it(), q = toImg(e.offsetX, e.offsetY);
    p.zoom = clampZoom(p.zoom * Math.exp(-e.deltaY / 400));
    placeAt(q, e.offsetX, e.offsetY);
    paint(true);
    clearTimeout(fullTimer); fullTimer = setTimeout(() => { fullNow(); paint(); }, 200);
  }, { passive: false });
}

// ---------- page
function hint() {
  if (busy) return busy;
  if (tool === "move") return E.T(PH.hMove);
  if (tool === "contrast") return E.T(PH.hContrast);
  if (tool === "crop") return E.T(PH.hCrop);
  if (tool === "measure") return E.T({ cal: PH.hCal, len: PH.hLen, ang: PH.hAng, ratio: PH.hRatio }[mSub]);
  if (tool === "mark") return E.T({ arrow: PH.hArrow, text: PH.hText, hide: PH.hHide }[aSub]);
  return E.T(PH.note);
}
function updateSub() {
  const s = document.querySelector("#pv-cal");
  if (s) s.textContent = calText();
}
function calText() {
  const p = it(), k = mmPerPx(p);
  return k ? E.T(PH.calOn, { k: E.n2((1 / k).toFixed(1)) }) : E.T(PH.calOff);
}
function subRow() {
  const { h, T } = E, p = it();
  const btn = (label, on, fn, cls = "") => h("button", { class: "chip" + (on ? " on" : "") + cls, "aria-pressed": on == null ? null : String(!!on), onclick: fn }, label);
  const re = () => E.render();
  if (tool === "move") return [
    btn("⤢ " + T(PH.fit), null, () => { p.zoom = 1; p.px = p.py = 0; paint(); }),
    document.fullscreenEnabled ? btn("⛶ " + T(PH.full), null, () => (document.fullscreenElement ? document.exitFullscreen() : document.querySelector(".pv").requestFullscreen())) : null,
    btn("➕ " + T(PH.add), null, () => document.querySelector("#pv-add").click()),
    btn("✕ " + T(PH.close), null, () => { closePhotos(); E.render(); }, " ghost"),
  ];
  if (tool === "contrast") return [
    btn("◐ " + T(UI.invert), p.invert, () => { p.invert = !p.invert; re(); }),
    btn("▦ " + T(PH.gray), p.gray, () => { p.gray = !p.gray; re(); }),
    btn("✦ " + T(PH.sharpen), p.sharpen, () => { p.sharpen = !p.sharpen; re(); }),
    btn("↺ " + T(UI.reset), null, () => { Object.assign(p, { win: { ...DEFAULT_WIN }, invert: false, gray: true, sharpen: false }); re(); }),
  ];
  if (tool === "crop") return [
    btn("✓ " + T(PH.apply), null, applyCrop, " primary"),
    btn("⟳ 90°", null, () => { rotate(); re(); }),
    btn("⇋ " + T(PH.flip), null, () => { flip(); re(); }),
    p.prev ? btn("↶ " + T(PH.undo), null, () => { setBase(p, p.prev.base, false); p.marks = p.prev.marks; p.prev = null; p.quad = fullQuad(p.base); re(); }) : null,
    p.base !== p.orig ? btn(T(PH.original), null, () => { p.prev = { base: p.base, marks: p.marks }; setBase(p, p.orig, true); p.quad = fullQuad(p.base); re(); }) : null,
  ];
  if (tool === "measure") {
    if (pendingCal) {
      const inp = h("input", { type: "number", inputmode: "decimal", min: "0.1", step: "any", id: "pv-mm", placeholder: "mm", "aria-label": T(PH.knownMm), value: pendingCal.mm || "" });
      const set = () => {
        const v = parseFloat(String(inp.value).replace(",", "."));
        if (!calibrate(dist(pendingCal.p[0], pendingCal.p[1]), v)) { inp.focus(); return; }
        pendingCal.mm = v; pendingCal = null; mSub = "len"; re();
      };
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") set(); });
      setTimeout(() => inp.focus(), 50);
      return [h("label", { class: "pv-mm" }, T(PH.knownMm), inp), btn("✓ " + T(PH.set), null, set, " primary"),
        btn("✕", null, () => { p.marks = p.marks.filter((m) => m !== pendingCal); pendingCal = null; re(); }, " ghost")];
    }
    const seg = (id, label) => btn(label, mSub === id, () => { mSub = id; info = false; re(); });
    return [
      seg("cal", "📐 " + T(PH.cal)), seg("len", "📏 " + T(PH.len)), seg("ang", "∠ " + T(PH.ang)), seg("ratio", "A/B " + T(PH.ratio)),
      btn("🗑", null, () => { p.marks = p.marks.filter((m) => !["len", "ang", "ratio"].includes(m.t)); re(); }, " ghost"),
    ];
  }
  if (tool === "mark") {
    const seg = (id, label) => btn(label, aSub === id, () => { aSub = id; re(); });
    return [seg("arrow", "↗ " + T(PH.arrow)), seg("text", "T " + T(PH.text)), seg("hide", "▬ " + T(PH.hide)),
      btn("↶", null, () => { const i = p.marks.map((m) => ["arrow", "text", "hide"].includes(m.t)).lastIndexOf(true); if (i >= 0) p.marks.splice(i, 1); re(); }, " ghost")];
  }
  return [];
}
function pickers() {
  const { h } = E;
  const on = (e) => { const f = [...e.target.files]; e.target.value = ""; if (f.length) E.openImages(f); };
  return [h("input", { type: "file", id: "pv-add", hidden: true, multiple: true, accept: "image/*", onchange: on }),
    h("input", { type: "file", id: "pv-cam", hidden: true, accept: "image/*", capture: "environment", onchange: on })];
}
/** Landing-page block: camera and image buttons (ui.js puts it under the CD picker). */
export function photoPick(env) {
  E = env;
  const { h, T } = E;
  return h("section", { class: "drop photo-pick" },
    h("h2", {}, "🩻 " + T(PH.pickTitle)),
    h("p", { class: "muted small" }, T(PH.pickLead)),
    h("div", { class: "pick" },
      h("button", { class: "btn", onclick: () => document.querySelector("#pv-cam").click() }, "📷 " + T(PH.camera)),
      h("button", { class: "chip big", onclick: () => document.querySelector("#pv-add").click() }, "🖼 " + T(PH.images))),
    pickers());
}
export function photoView(main, env) {
  E = env;
  const { h, T, n2 } = E, p = it();
  if (tool === "crop" && !p.quad) p.quad = fullQuad(p.base);
  const TOOLS = [["move", "✋", PH.tMove], ["contrast", "🌗", PH.tContrast], ["crop", "⬚", PH.tCrop], ["measure", "📏", PH.tMeasure], ["mark", "✏️", PH.tMark]];
  const bar = h("nav", { class: "pv-bar", "aria-label": T(PH.tools) },
    TOOLS.map(([id, icon, label]) => h("button", { class: "pv-t" + (tool === id ? " on" : ""), "aria-pressed": String(tool === id), onclick: () => {
      if (pendingCal && id !== "measure") { p.marks = p.marks.filter((m) => m !== pendingCal); pendingCal = null; }
      tool = id; E.render();
    } }, h("span", { class: "i", "aria-hidden": "true" }, icon), h("span", {}, T(label)))),
    h("button", { class: "pv-t save", onclick: savePng }, h("span", { class: "i", "aria-hidden": "true" }, "💾"), h("span", {}, T(PH.tSave))));
  const thumbs = PHOTOS.length > 1 ? h("div", { class: "pv-thumbs" }, PHOTOS.map((q, i) => {
    const c = h("canvas", { width: 44, height: 44, class: i === cur ? "on" : "", role: "button", tabindex: "0", "aria-label": `${i + 1}: ${q.name}`, onclick: () => { if (pendingCal) { p.marks = p.marks.filter((m) => m !== pendingCal); pendingCal = null; } cur = i; E.render(); } });
    const x = c.getContext("2d"), s = Math.min(44 / q.base.width, 44 / q.base.height);
    x.drawImage(q.base, (44 - q.base.width * s) / 2, (44 - q.base.height * s) / 2, q.base.width * s, q.base.height * s);
    return c;
  })) : null;
  const note = noteShut ? null : h("p", { class: "pv-note" }, "🔒 " + T(PH.note), h("button", { class: "x", "aria-label": T(PH.close), onclick: (e) => { noteShut = true; sessionStorage.setItem("pvNote", "1"); e.currentTarget.parentElement.remove(); } }, "✕"));
  const stage = h("div", { class: "pv-stage" },
    h("canvas", { id: "pview", "aria-label": T(PH.pickTitle) }),
    thumbs, note,
    h("p", { id: "pv-busy", class: "pv-busy", "aria-live": "polite" }, busy));
  const sub = h("div", { class: "pv-sub" }, subRow());
  const status = tool === "measure" && !pendingCal ? h("span", { id: "pv-cal", class: "pv-cal" + (mmPerPx(p) ? " ok" : "") }, calText()) : null;
  const infoKey = tool === "measure" && !pendingCal ? { ratio: [PH.ctrShort, PH.ctrNote], ang: [PH.cobbShort, PH.angNote] }[mSub] : null;
  const infoBox = infoKey && info ? h("p", { class: "pv-info" }, T(infoKey[1])) : null;
  const calBox = tool === "measure" && pendingCal ? h("p", { class: "pv-info" }, T(PH.calNote)) : null;
  const infoBtn = infoKey ? h("button", { class: "pv-ib" + (info ? " on" : ""), "aria-expanded": String(info), onclick: () => { info = !info; E.render(); } }, "ⓘ " + T(infoKey[0])) : null;
  main.classList.add("photo");
  main.append(h("div", { class: "pv" }, stage,
    h("div", { class: "pv-tools" },
      h("p", { id: "pv-hint", class: "pv-hint", "aria-live": "polite" }, hint(), status ? " · " : "", status, infoBtn ? " " : "", infoBtn),
      infoBox, calBox, sub, bar),
    pickers()));
  const zoomBy = (k) => { const r = cv.getBoundingClientRect(), q = toImg(r.width / 2, r.height / 2); p.zoom = clampZoom(p.zoom * k); placeAt(q, r.width / 2, r.height / 2); paint(); };
  main.querySelector(".pv-stage").append(
    h("div", { class: "pv-zoom" }, h("button", { "aria-label": T(PH.zoomOut), onclick: () => zoomBy(1 / 1.4) }, "−"), h("button", { "aria-label": T(PH.zoomIn), onclick: () => zoomBy(1.4) }, "+")),
    h("p", { class: "pv-priv" }, T(PH.private)));
}
/** Called by ui.js after the page is in the document. */
export function photoMounted() {
  cv = document.querySelector("#pview");
  if (!cv) { cv = null; return; }
  g = cv.getContext("2d");
  const top = document.querySelector(".top");
  if (top) document.documentElement.style.setProperty("--toph", top.offsetHeight + "px");
  attach();
  const fit = () => {
    const r = cv.parentElement.getBoundingClientRect();
    cv.width = Math.max(1, Math.round(r.width * dpr())); cv.height = Math.max(1, Math.round(r.height * dpr()));
    paint();
  };
  if (ro) ro.disconnect();
  ro = new ResizeObserver(fit);
  ro.observe(cv.parentElement);
  fit();
}
