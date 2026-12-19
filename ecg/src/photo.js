// ECG photo reader: photograph or upload a paper ECG, straighten it (4 corners → homography), find the grid,
// then measure with calipers. Built as its own file (/ecg/photo.js) and loaded only when the view opens.
// Everything happens in this tab: the image is never uploaded or stored.
import { homography, project, flatSize, warp, rotate90, detectGrid, pxToMs, pxToMv, results, flag, RANGES } from "./photo-math.js";
import { PH } from "./photo-strings.js";

// Kept while the tab is open, so switching language or tabs does not lose the work. Never saved.
const st = {
  step: 1, src: null, quad: null, flat: null, grid: null, manual: false, man: null,
  speed: 25, gain: 10, item: "rr", cal: {}, touched: {}, mode: "photo", thr: 120, sample: false,
};
const ITEMS = ["rr", "pr", "qrs", "qt", "mv"];
const DEFAULT_MS = { rr: 800, pr: 160, qrs: 100, qt: 400 };

// ---------- images
const canvasOf = (img) => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; c.getContext("2d").putImageData(new ImageData(img.data, img.width, img.height), 0, 0); return c; };
const pixels = (c) => c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);

/** File → canvas, at most 2500 px on the long side (photos are often 4000+ px; this keeps everything quick). */
async function loadFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async"; img.src = url;
    await img.decode();
    const k = Math.min(1, 2500 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

/** A sample "photo": a library ECG drawn on paper, then "shot" at an angle (a true perspective) under uneven light. */
async function makeSample(ctx) {
  const rec = await ctx.loadRec(1);
  const px = 7, o = { layout: "4", marks: false, gain: 10, speed: 25 };
  const { w, h } = ctx.paperSize(rec, o);
  const pc = document.createElement("canvas");
  pc.width = Math.round(w * px); pc.height = Math.round(h * px);
  ctx.drawECG(pc.getContext("2d"), rec, rec.v, o, px);
  const page = pixels(pc), PW = page.width, PH_ = page.height, M = 45; // white margin around the grid, in page pixels
  const W = 2200, H = 1500, quad = [[190, 230], [1985, 330], [1930, 1170], [235, 1300]];
  const toPage = homography(quad, [[0, 0], [PW - 1, 0], [PW - 1, PH_ - 1], [0, PH_ - 1]]);
  const out = new Uint8ClampedArray(W * H * 4), d = page.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = project(toPage, x, y), i = (y * W + x) * 4;
    const light = 1.02 - 0.3 * (x / W) * (0.4 + 0.6 * y / H);
    let r = 93, g = 83, b = 72; // desk
    if (u >= -M && v >= -M && u < PW + M && v < PH_ + M) {
      r = 251; g = 250; b = 247;
      if (u >= 0 && v >= 0 && u < PW - 1 && v < PH_ - 1) {
        const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, j = (y0 * PW + x0) * 4, k = j + PW * 4;
        const mix = (c) => (d[j + c] * (1 - fx) + d[j + 4 + c] * fx) * (1 - fy) + (d[k + c] * (1 - fx) + d[k + 4 + c] * fx) * fy;
        r = mix(0); g = mix(1); b = mix(2);
      }
    }
    const n = (((x * 7919 + y * 104729) % 97) / 97 - 0.5) * 10; // sensor grain
    out[i] = r * light + n; out[i + 1] = g * light + n; out[i + 2] = b * light * 0.97 + n; out[i + 3] = 255;
  }
  return { canvas: canvasOf({ data: out, width: W, height: H }), quad };
}

/** View modes for faint traces: "contrast" stretches levels; "trace" keeps only dark, uncoloured ink (the coloured grid drops out). */
function processed(mode, thr) {
  const c = st.flat.canvas;
  if (mode === "photo") return c;
  const key = `${mode}:${thr}`;
  if (st.flat.cache?.key === key) return st.flat.cache.c;
  const src = st.flat.px, d = new Uint8ClampedArray(src.data);
  if (mode === "contrast") {
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) hist[(d[i] + d[i + 1] + d[i + 2]) / 3 | 0]++;
    const n = d.length / 4; let lo = 0, hi = 255, acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.01) { lo = v; break; } }
    acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.02) { hi = v; break; } }
    const k = 255 / Math.max(10, hi - lo);
    for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) { const v = Math.max(0, (d[i + j] - lo) * k) / 255; d[i + j] = 255 * v ** 1.6; }
  } else {
    // ink is dark in every channel; the red/pink/orange grid is bright in at least one
    for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i], d[i + 1], d[i + 2]); d[i] = d[i + 1] = d[i + 2] = m < thr ? 0 : 255; }
  }
  const out = canvasOf({ data: d, width: src.width, height: src.height });
  st.flat.cache = { key, c: out };
  return out;
}

// ---------- a zoomable, pannable canvas with draggable handles
/**
 * box: element to fill. opts.image() → canvas; opts.overlay(g, S) draws in screen space (S(x, y) → [sx, sy]);
 * opts.hit(sx, sy, S) → handle or null; opts.drag(handle, ix, iy) moves it (image coords); opts.loupe: show a magnifier while dragging.
 */
function viewer(box, opts) {
  const cv = document.createElement("canvas");
  cv.className = "ph-canvas";
  cv.style.touchAction = "none";
  box.append(cv);
  let s = 1, tx = 0, ty = 0, cw = 0, chh = 0, dpr = 1, drag = null, last = null;
  const pts = new Map();
  let pinch = null;
  const S = (x, y) => [x * s + tx, y * s + ty];
  const I = (x, y) => [(x - tx) / s, (y - ty) / s];
  function fit() {
    const im = opts.image();
    s = Math.min(cw / im.width, chh / im.height) * 0.96;
    tx = (cw - im.width * s) / 2; ty = (chh - im.height * s) / 2;
  }
  function size() {
    dpr = Math.min(2, devicePixelRatio || 1);
    const w = box.clientWidth, hh = box.clientHeight;
    if (!w || !hh) return false;
    const first = !cw;
    if (cw && w !== cw) { const k = w / cw; s *= k; tx *= k; ty *= k; }
    cw = w; chh = hh;
    cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
    cv.style.width = w + "px"; cv.style.height = hh + "px";
    if (first) fit();
    return true;
  }
  function paint() {
    if (!cw && !size()) return;
    const g = cv.getContext("2d"), im = opts.image();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#2b2f36"; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(dpr * s, 0, 0, dpr * s, dpr * tx, dpr * ty);
    g.imageSmoothingEnabled = s < 2.5;
    g.drawImage(im, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    opts.overlay?.(g, S, { w: cw, h: chh, s });
    if (drag && opts.loupe && last) {
      // magnifier in the corner away from the finger
      const R = 62, Z = Math.max(3, s * 3), [ix, iy] = I(last.x, last.y);
      const lx = last.x < cw / 2 ? cw - R - 10 : R + 10, ly = R + 10;
      g.save(); g.beginPath(); g.arc(lx, ly, R, 0, 7); g.clip();
      g.fillStyle = "#2b2f36"; g.fillRect(lx - R, ly - R, 2 * R, 2 * R);
      g.imageSmoothingEnabled = false;
      g.drawImage(im, ix - R / Z, iy - R / Z, 2 * R / Z, 2 * R / Z, lx - R, ly - R, 2 * R, 2 * R);
      g.strokeStyle = "#ff2d55"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(lx - 14, ly); g.lineTo(lx + 14, ly); g.moveTo(lx, ly - 14); g.lineTo(lx, ly + 14); g.stroke();
      g.restore();
      g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(lx, ly, R, 0, 7); g.stroke();
    }
  }
  const zoomAt = (k, x, y) => {
    const im = opts.image(), min = Math.min(cw / im.width, chh / im.height) * 0.5, ns = Math.min(30, Math.max(min, s * k));
    tx = x - (x - tx) * (ns / s); ty = y - (y - ty) * (ns / s); s = ns;
  };
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    const p = pos(e); pts.set(e.pointerId, p); last = p;
    if (pts.size === 2) {
      drag = null;
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    } else if (pts.size === 1) {
      const hnd = opts.hit?.(p.x, p.y, S, e.pointerType);
      drag = hnd ? { hnd, off: hnd.off || [0, 0] } : { pan: true };
    }
    paint();
  });
  cv.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) {
      if (e.pointerType === "mouse") cv.style.cursor = opts.hit?.(pos(e).x, pos(e).y, S, "mouse") ? "grab" : "default";
      return;
    }
    const p = pos(e), prev = pts.get(e.pointerId); pts.set(e.pointerId, p); last = p;
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      zoomAt(d / pinch.d, m.x, m.y); tx += m.x - pinch.m.x; ty += m.y - pinch.m.y;
      pinch = { d, m };
    } else if (drag?.pan) { tx += p.x - prev.x; ty += p.y - prev.y; }
    else if (drag) { const [ix, iy] = I(p.x, p.y); opts.drag(drag.hnd, ix, iy); }
    paint();
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!pts.size) { const was = drag && !drag.pan; drag = null; if (was) opts.done?.(); }
    paint();
  };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", (e) => { e.preventDefault(); const p = pos(e); zoomAt(Math.exp(-e.deltaY * 0.0015), p.x, p.y); paint(); }, { passive: false });
  let rz; const ro = new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(() => { if (size()) paint(); }, 60); });
  ro.observe(box);
  return {
    paint, fit: () => { fit(); paint(); },
    zoom: (k) => { zoomAt(k, cw / 2, chh / 2); paint(); },
    view: () => { const [x0, y0] = I(0, 0), [x1, y1] = I(cw, chh); return { x0, y0, x1, y1, s }; },
    focus: (ix, iy, ns) => { s = ns; tx = cw / 2 - ix * s; ty = chh / 2 - iy * s; paint(); },
  };
}

// ---------- the view
// Compact, phone-first layout (the user's brief: "slick lean compact ui", "mobile friendly"):
// a one-line head with step dots, a one-line hint (ⓘ for more), the image filling the screen, and a sticky thumb dock.
// Advanced settings sit behind ⚙. See side-session note DESIGN-camera-tools.md.
let onResize = null;
export function photoView(main, ctx) {
  const { h, n2 } = ctx;
  const add = (...kids) => main.append(...kids.flat().filter((k) => k != null && k !== false));
  const T = (o, v) => ctx.T(o, v);
  const P = (k, v) => T(PH[k], v);
  const fmt = (v, d = 0) => n2(v.toFixed(d));
  const render = () => { main.replaceChildren(); photoView(main, ctx); };
  const go = (step) => { st.step = step; render(); };
  if (onResize) removeEventListener("resize", onResize);
  onResize = null;

  const dots = h("ol", { class: "ph-dots", "aria-label": P("title") }, [1, 2, 3, 4].map((k) => {
    const ok = k === 1 || (k === 2 && st.src) || (k === 3 && st.flat) || (k === 4 && st.flat && (st.grid?.mmX || st.manual));
    const lab = `${n2(k)}. ${P(`s${k}`)}`;
    const cls = `${st.step === k ? "on" : ""} ${k < st.step ? "done" : ""}`;
    return h("li", {}, ok && k !== st.step
      ? h("button", { class: cls, title: lab, "aria-label": lab, onclick: () => go(k) }, n2(k))
      : h("span", { class: cls, title: lab, "aria-current": st.step === k ? "step" : null }, n2(k)));
  }));
  const head = h("div", { class: "ph-head" }, h("h1", { class: st.step > 1 ? "ph-h1" : "" }, P("title")), dots,
    st.step > 1 ? h("span", { class: "ph-stepname" }, P(`s${st.step}`)) : null);
  add(ctx.tabs, head);
  // on a narrow screen the tab bar scrolls: keep this tab in sight
  requestAnimationFrame(() => { const t = ctx.tabs, on = t.querySelector(".on"); if (on) t.scrollLeft += Math.max(0, on.getBoundingClientRect().right - t.getBoundingClientRect().right + 8); });

  // ---- step 1: pick a photo
  if (st.step === 1 || !st.src) {
    const status = h("p", { class: "muted small", role: "status" });
    const reset = () => { st.quad = null; st.flat = null; st.grid = null; st.manual = false; st.man = null; st.cal = {}; st.touched = {}; };
    const take = async (file) => {
      if (!file) return;
      status.textContent = P("loading");
      try { st.src = await loadFile(file); reset(); st.sample = false; go(2); } catch { status.textContent = P("bad"); }
    };
    const cam = h("input", { type: "file", accept: "image/*", capture: "environment", hidden: true, onchange: (e) => take(e.target.files[0]) });
    const pick = h("input", { type: "file", accept: "image/*", hidden: true, id: "ph-file", onchange: (e) => take(e.target.files[0]) });
    const drop = h("div", { class: "ph-drop" },
      h("button", { class: "btn big", onclick: () => cam.click() }, P("camera")),
      h("button", { class: "btn big ghost", onclick: () => pick.click() }, P("upload")),
      h("button", { class: "linkish", onclick: async () => {
        status.textContent = P("loading");
        const s = await makeSample(ctx);
        st.src = s.canvas; reset(); st.quad = s.quad.map((p) => [...p]); st.sample = s.quad;
        go(2);
      } }, P("sample")),
      cam, pick, status);
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); take(e.dataTransfer.files[0]); });
    add(h("p", { class: "lead" }, P("lead")), h("p", { class: "ph-priv" }, P("privShort")), drop,
      h("details", { class: "ph-more" }, h("summary", {}, "ⓘ ", P("tipsS")), h("p", {}, P("tips")), h("p", {}, P("private"))),
      h("p", { class: "ph-disclaimer" }, "⚠ ", P("disclaimer")));
    return;
  }

  // ---- shared frame for steps 2–4: privacy line, hint (tap ⓘ for more), viewer, dock
  const more = h("div", { class: "ph-morebox", hidden: true });
  const hintText = h("span", { class: "ph-hint-text" });
  const hint = h("div", { class: "ph-hint" }, hintText,
    h("button", { class: "ph-i", "aria-label": P("help"), title: P("help"), onclick: () => { more.hidden = !more.hidden; } }, "ⓘ"));
  const box = h("div", { class: "ph-view" });
  const dock = h("div", { class: "ph-dock" });
  const iconBtn = (label, icon, onclick) => h("button", { class: "ph-ib", "aria-label": label, title: label, onclick }, icon);
  // the viewer takes what is left of the screen once head, hint and dock are placed; landscape photos do not get a tall empty band
  const size = (im) => {
    const top = document.querySelector(".top")?.offsetHeight || 0;
    const used = box.getBoundingClientRect().top - head.getBoundingClientRect().top;
    let hh = innerHeight - top - used - dock.offsetHeight - 14;
    if (im) hh = Math.min(hh, (box.clientWidth * im.height / im.width) * 1.08 + 8);
    box.style.height = `${Math.round(Math.max(240, hh))}px`;
  };
  const settle = (im) => {
    size(im);
    const top = document.querySelector(".top")?.offsetHeight || 0;
    scrollTo({ top: head.getBoundingClientRect().top + scrollY - top - 4 });
    onResize = () => size(im);
    addEventListener("resize", onResize);
  };
  const options = h("div", { class: "ph-pop", hidden: true });
  const toggleOptions = () => { options.hidden = !options.hidden; };
  const selects = () => [
    h("label", { class: "ctl" }, h("span", {}, P("speed")),
      h("select", { onchange: (e) => { st.speed = Number(e.target.value); update(); } }, [25, 50].map((v) => h("option", { value: v, selected: st.speed === v }, `${n2(v)} mm/s`)))),
    h("label", { class: "ctl" }, h("span", {}, P("gain")),
      h("select", { onchange: (e) => { st.gain = Number(e.target.value); update(); } }, [10, 5, 20].map((v) => h("option", { value: v, selected: st.gain === v }, `${n2(v)} mm/mV`)))),
    h("p", { class: "muted small" }, P("speedHelp")),
  ];
  let update = () => {};

  // ---- step 2: corners
  if (st.step === 2) {
    const im = st.src;
    const reset = () => { if (st.sample) { st.quad = st.sample.map((p) => [...p]); return; } const m = 0.08; st.quad = [[im.width * m, im.height * m], [im.width * (1 - m), im.height * m], [im.width * (1 - m), im.height * (1 - m)], [im.width * m, im.height * (1 - m)]]; };
    if (!st.quad) reset();
    hintText.textContent = P("hint2");
    more.append(h("p", {}, P("cornersHelp")), st.sample ? h("p", { class: "muted" }, P("sampleNote")) : null);
    const straighten = h("button", { class: "btn grow", onclick: () => {
      straighten.disabled = true; straighten.textContent = "…";
      setTimeout(() => {
        const { w, h: hh } = flatSize(st.quad, 2400), src = pixels(st.src);
        let out = warp(src, st.quad, w, hh), grid = detectGrid(out);
        // the corners alone cannot tell the page's true proportions: once the grid is known, redo the warp with square millimetres
        if (grid.mmX && grid.mmY && grid.score >= 0.2 && Math.abs(grid.mmY / grid.mmX - 1) > 0.015) {
          const h2 = Math.round(hh * grid.mmX / grid.mmY);
          if (h2 > 50 && h2 < 4000) { out = warp(src, st.quad, w, h2); grid = detectGrid(out); }
        }
        st.flat = { canvas: canvasOf(out), px: out };
        st.grid = grid; st.manual = !grid.mmX; st.man = null; st.cal = {}; st.touched = {};
        go(3);
      }, 30);
    } }, P("straighten"));
    dock.append(
      iconBtn(P("back"), "←", () => go(1)),
      iconBtn(P("rotate"), "↻", () => { st.src = canvasOf(rotate90(pixels(st.src))); st.quad = null; st.sample = false; render(); }),
      iconBtn(P("resetCorners"), "⟲", () => { reset(); v.paint(); }),
      straighten);
    add(h("p", { class: "ph-priv small" }, P("privShort")), hint, more, box, dock);
    settle(null);
    const v = viewer(box, {
      image: () => st.src, loupe: true,
      overlay: (g, S) => {
        const q = st.quad.map(([x, y]) => S(x, y));
        g.fillStyle = "rgba(37,99,235,.10)"; g.strokeStyle = "#2563eb"; g.lineWidth = 2;
        g.beginPath(); q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke();
        q.forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 14, 0, 7); g.fillStyle = "rgba(255,255,255,.4)"; g.fill(); g.lineWidth = 3; g.stroke(); g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fillStyle = "#2563eb"; g.fill(); });
      },
      hit: (x, y, S, type) => {
        let best = null, bd = type === "mouse" ? 18 : 36;
        st.quad.forEach((p, i) => { const [sx, sy] = S(...p), d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; best = { i }; } });
        return best;
      },
      drag: (hd, x, y) => { st.quad[hd.i] = [Math.max(0, Math.min(im.width - 1, x)), Math.max(0, Math.min(im.height - 1, y))]; },
    });
    zoomButtons(box, v);
    requestAnimationFrame(() => v.fit());
    return;
  }

  const im = st.flat.canvas;
  const mm = () => (st.manual ? { mmX: st.man.mmX, mmY: st.man.mmY } : { mmX: st.grid.mmX, mmY: st.grid.mmY });
  const cal = () => ({ ...mm(), speed: st.speed, gain: st.gain });
  const badge = h("div", { class: "ph-badge" });
  box.append(badge);

  // ---- step 3: grid
  if (st.step === 3) {
    if (!st.man) {
      // manual scale: blue pair across 25 mm left to right, pink pair across 25 mm top to bottom
      const gx = st.grid.mmX || im.width / 250, gy = st.grid.mmY || gx;
      st.man = { a: im.width * 0.3, b: im.width * 0.3 + 25 * gx, c: im.height * 0.25, d: im.height * 0.25 + 25 * gy, mmX: gx, mmY: gy };
    }
    const say = () => {
      hintText.replaceChildren(...[!st.grid.mmX && !st.manual ? P("notFound") : st.manual ? P("hint3m") : P("hint3"),
        !st.manual && st.grid.mmX && st.grid.score < 0.25 ? h("b", { class: "warn" }, " ", P("unsure")) : null].filter(Boolean));
      const c = mm();
      badge.textContent = st.manual
        ? P("span", { x: fmt(Math.abs(st.man.b - st.man.a)), y: fmt(Math.abs(st.man.d - st.man.c)) })
        : c.mmX ? `${n2(st.speed)} mm/s · ${n2(st.gain)} mm/mV` : "";
      more.replaceChildren(h("p", {}, st.manual ? P("manualHelp") : st.grid.mmX ? `${P("found", { x: fmt(st.grid.mmX, 2), y: fmt(st.grid.mmY, 2) })} ${P("gridHelp")}` : P("notFound")));
    };
    update = say;
    say();
    const seg = h("div", { class: "ph-seg", role: "radiogroup" },
      st.grid.mmX ? h("button", { class: st.manual ? "" : "on", role: "radio", "aria-checked": String(!st.manual), onclick: () => { st.manual = false; render(); } }, P("autoS")) : null,
      h("button", { class: st.manual ? "on" : "", role: "radio", "aria-checked": String(st.manual), onclick: () => { st.manual = true; render(); } }, P("manualS")));
    options.append(...selects());
    dock.append(options, iconBtn(P("back"), "←", () => go(2)), seg, iconBtn(P("options"), "⚙", toggleOptions),
      h("button", { class: "btn", onclick: () => go(4) }, P("next")));
    add(h("p", { class: "ph-priv small" }, P("privShort")), hint, more, box, dock);
    settle(null);
    const v = viewer(box, {
      image: () => im,
      overlay: (g, S, vp) => {
        if (st.manual) {
          const y = vp.h - 30, x = vp.w - 30;
          g.lineWidth = 2;
          g.strokeStyle = g.fillStyle = "#2563eb";
          for (const u of [st.man.a, st.man.b]) { const [sx] = S(u, 0); g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, vp.h); g.stroke(); g.beginPath(); g.arc(sx, y, 13, 0, 7); g.fill(); }
          g.strokeStyle = g.fillStyle = "#db2777";
          for (const u of [st.man.c, st.man.d]) { const [, sy] = S(0, u); g.beginPath(); g.moveTo(0, sy); g.lineTo(vp.w, sy); g.stroke(); g.beginPath(); g.arc(x, sy, 13, 0, 7); g.fill(); }
          return;
        }
        if (!st.grid.mmX) return;
        // the found 5 mm lines
        const { mmX, mmY } = st.grid, P5x = 5 * mmX, P5y = 5 * mmY;
        g.strokeStyle = "rgba(37,99,235,.8)"; g.lineWidth = 1.3; g.setLineDash([6, 4]);
        g.beginPath();
        for (let x = st.grid.x0; x < im.width; x += P5x) { const [sx] = S(x, 0); g.moveTo(sx, S(0, 0)[1]); g.lineTo(sx, S(0, im.height)[1]); }
        for (let y = st.grid.y0; y < im.height; y += P5y) { const [, sy] = S(0, y); g.moveTo(S(0, 0)[0], sy); g.lineTo(S(im.width, 0)[0], sy); }
        g.stroke(); g.setLineDash([]);
      },
      hit: (x, y, S, type) => {
        if (!st.manual) return null;
        let best = null, bd = type === "mouse" ? 10 : 28;
        for (const k of ["a", "b"]) { const d = Math.abs(S(st.man[k], 0)[0] - x); if (d < bd) { bd = d; best = { k }; } }
        for (const k of ["c", "d"]) { const d = Math.abs(S(0, st.man[k])[1] - y); if (d < bd) { bd = d; best = { k }; } }
        return best;
      },
      drag: (hd, x, y) => {
        const m = st.man;
        if (hd.k === "a" || hd.k === "b") m[hd.k] = Math.max(0, Math.min(im.width, x)); else m[hd.k] = Math.max(0, Math.min(im.height, y));
        m.mmX = Math.max(0.5, Math.abs(m.b - m.a) / 25); m.mmY = Math.max(0.5, Math.abs(m.d - m.c) / 25);
        say();
      },
    });
    zoomButtons(box, v);
    requestAnimationFrame(() => {
      v.fit();
      // zoom in on the middle so the lines can be checked against the grid
      const vw = v.view(); v.focus(im.width / 2, im.height / 2, vw.s * 2.2);
    });
    return;
  }

  // ---- step 4: measure
  const C = cal();
  const card = h("section", { class: "card ph-results" });
  const itemLabel = (k) => (k === "rr" ? "R–R" : k === "mv" ? "mV" : k.toUpperCase());
  const seg = h("div", { class: "ph-seg items", role: "radiogroup" }, ITEMS.map((k) =>
    h("button", { class: `${st.item === k ? "on" : ""} ${st.touched[k] ? "set" : ""}`, role: "radio", "aria-checked": String(st.item === k), "data-k": k,
      onclick: () => {
        st.item = k; place(k);
        seg.querySelectorAll("button").forEach((b) => { b.classList.toggle("on", b.dataset.k === k); b.setAttribute("aria-checked", String(b.dataset.k === k)); });
        update(); v.paint();
      } }, itemLabel(k))));
  const thrRow = h("label", { class: "ctl", hidden: st.mode !== "trace" }, h("span", {}, P("threshold")),
    h("input", { type: "range", min: 40, max: 220, value: st.thr, oninput: (e) => { st.thr = Number(e.target.value); v.paint(); } }));
  options.append(
    h("label", { class: "ctl" }, h("span", {}, P("view")),
      h("select", { onchange: (e) => { st.mode = e.target.value; thrRow.hidden = st.mode !== "trace"; v.paint(); } },
        [["photo", "vPhoto"], ["contrast", "vContrast"], ["trace", "vTrace"]].map(([k, s]) => h("option", { value: k, selected: st.mode === k }, P(s))))),
    thrRow, ...selects(),
    h("div", { class: "ph-row" }, h("button", { class: "chip", onclick: () => go(3) }, "← ", P("s3")), h("button", { class: "chip", onclick: () => go(1) }, "📷 ", P("newPhoto"))));
  dock.append(options, seg, iconBtn(P("options"), "⚙", toggleOptions));
  more.append(h("p", {}, P("measureHelp")));
  add(h("p", { class: "ph-priv small" }, P("privShort")), hint, more, box, dock, card,
    h("p", { class: "ph-disclaimer" }, "⚠ ", P("disclaimer")));
  settle(null);

  // where to put a caliper that has not been set yet: in the middle of what is on screen
  function place(k) {
    if (st.cal[k]) return;
    const vw = v.view(), c = cal();
    if (k === "mv") { const cy = (Math.max(0, vw.y0) + Math.min(im.height, vw.y1)) / 2, d = 10 * c.mmY * (c.gain / 10) / 2; st.cal[k] = { a: cy - d, b: cy + d }; return; }
    const cx = (Math.max(0, vw.x0) + Math.min(im.width, vw.x1)) / 2, d = (DEFAULT_MS[k] / 1000) * c.speed * c.mmX / 2;
    st.cal[k] = { a: cx - d, b: cx + d };
  }
  const value = (k, c = cal()) => { const m = st.cal[k]; if (!m) return null; return k === "mv" ? pxToMv(m.b - m.a, c) : pxToMs(m.b - m.a, c); };

  update = () => {
    const c = cal(), k = st.item, val = value(k, c);
    hintText.textContent = P({ rr: "tipRr", pr: "tipPr", qrs: "tipQrs", qt: "tipQt", mv: "tipMv" }[k]);
    badge.textContent = val == null ? "" : k === "mv" ? `${fmt(val, 2)} mV` : `${itemLabel(k)} ${fmt(val)} ms${k === "rr" ? ` · ${fmt(60000 / val)}/min` : ""}`;
    // results card from the calipers the user has actually moved
    const m = {}; for (const x of ITEMS) if (st.touched[x]) m[x] = value(x, c);
    const r = results(m);
    const usual = { rate: `${n2(RANGES.rate.lo)}–${n2(RANGES.rate.hi)}/min`, pr: `${n2(RANGES.pr.lo)}–${n2(RANGES.pr.hi)} ms`, qrs: P("qrsRange"), qtcB: P("qtcRange"), qtcF: P("qtcRange") };
    const FLAG = { high: () => "▲ " + P("high"), low: () => "▼ " + P("low"), men: () => "▲ " + P("qtcMen") };
    const row = (label, v, unit, key, fk) => {
      const f = v == null ? null : flag(fk ?? key, v);
      return h("tr", {}, h("th", {}, label),
        h("td", { class: v == null ? "muted small" : "num" }, v == null ? "—" : `${n2(v)} ${unit}`, f && FLAG[f] ? h("span", { class: "ph-flag" }, " ", FLAG[f]()) : null),
        h("td", { class: "muted small" }, usual[key] || ""));
    };
    const copy = h("button", { class: "chip", onclick: async (e) => {
      const lines = [P("title"), `${st.speed} mm/s, ${st.gain} mm/mV`,
        r.rate != null && `${P("rate")}: ${r.rate}/min (R–R ${r.rr} ms)`, r.pr != null && `PR: ${r.pr} ms`, r.qrs != null && `QRS: ${r.qrs} ms`, r.qt != null && `QT: ${r.qt} ms`,
        r.qtcB != null && `QTc Bazett: ${r.qtcB} ms`, r.qtcF != null && `QTc Fridericia: ${r.qtcF} ms`, r.mv != null && `${P("amp")}: ${r.mv} mV`, P("disclaimer")].filter(Boolean);
      try { await navigator.clipboard.writeText(lines.join("\n")); e.target.textContent = "✓ " + P("copied"); } catch { /* clipboard blocked */ }
    } }, "⧉ ", P("copy"));
    card.replaceChildren(h("div", { class: "ph-card-head" }, h("h2", {}, P("results")), copy),
      h("table", { class: "ph-table" },
        h("thead", {}, h("tr", {}, h("th"), h("th", {}, P("measured")), h("th", {}, P("usual")))),
        h("tbody", {},
          row(P("rate"), r.rate, "/min", "rate"), row("R–R", r.rr, "ms", "rr"), row("PR", r.pr, "ms", "pr"), row("QRS", r.qrs, "ms", "qrs"), row("QT", r.qt, "ms", "qt"),
          row("QTc Bazett", r.qtcB, "ms", "qtcB", "qtc"), row("QTc Fridericia", r.qtcF, "ms", "qtcF", "qtc"), row(P("amp"), r.mv, "mV", "mv"))),
      h("details", { class: "ph-more" }, h("summary", {}, "ⓘ ", P("help")), h("p", {}, P("rateNote")), h("p", {}, P("qtcNote"))));
  };

  const COL = { rr: "#2563eb", pr: "#7c3aed", qrs: "#ea580c", qt: "#16a34a", mv: "#db2777" };
  const v = viewer(box, {
    image: () => processed(st.mode, st.thr),
    overlay: (g, S, vp) => {
      // the other calipers faintly, the chosen one bold
      for (const k of ITEMS) {
        const m = st.cal[k]; if (!m || (k !== st.item && !st.touched[k])) continue;
        const on = k === st.item;
        g.strokeStyle = COL[k]; g.globalAlpha = on ? 1 : 0.35; g.lineWidth = on ? 2 : 1.2;
        g.beginPath();
        if (k === "mv") for (const y of [m.a, m.b]) { const [, sy] = S(0, y); g.moveTo(0, sy); g.lineTo(vp.w, sy); }
        else for (const x of [m.a, m.b]) { const [sx] = S(x, 0); g.moveTo(sx, 0); g.lineTo(sx, vp.h); }
        g.stroke();
        if (on) {
          g.fillStyle = COL[k]; g.strokeStyle = "#fff"; g.lineWidth = 2;
          const dot = (x, y) => { g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill(); g.stroke(); };
          if (k === "mv") for (const y of [m.a, m.b]) dot(vp.w - 30, S(0, y)[1]);
          else for (const x of [m.a, m.b]) dot(S(x, 0)[0], vp.h - 30);
        }
      }
      g.globalAlpha = 1;
    },
    hit: (x, y, S, type) => {
      const m = st.cal[st.item]; if (!m) return null;
      let best = null, bd = type === "mouse" ? 10 : 28;
      for (const e of ["a", "b"]) {
        const d = st.item === "mv" ? Math.abs(S(0, m[e])[1] - y) : Math.abs(S(m[e], 0)[0] - x);
        if (d < bd) { bd = d; best = { e }; }
      }
      return best;
    },
    drag: (hd, x, y) => {
      const m = st.cal[st.item];
      m[hd.e] = st.item === "mv" ? Math.max(0, Math.min(im.height, y)) : Math.max(0, Math.min(im.width, x));
      if (!st.touched[st.item]) { st.touched[st.item] = true; seg.querySelector(`[data-k="${st.item}"]`)?.classList.add("set"); }
      update();
    },
  });
  zoomButtons(box, v);
  update(); // fill the results card now; the calipers are placed once the canvas has a size
  requestAnimationFrame(() => {
    v.fit();
    // start zoomed on the left part of the page, about 4 s wide, where a beat or two fills the screen
    const vw = v.view(), want = Math.min(im.width, 4 * C.speed * C.mmX);
    if (want < im.width * 0.8) { const s = (vw.x1 - vw.x0) * vw.s / want; v.focus(want / 2, Math.min(im.height / 2, (vw.y1 - vw.y0) * vw.s / s / 2 + im.height * 0.02), s); }
    place(st.item); update(); v.paint();
  });
}

/** Round −, +, ⤢ buttons over the top-right corner of the viewer. */
function zoomButtons(box, v) {
  const b = (label, icon, fn) => { const el = document.createElement("button"); el.className = "ph-zb"; el.textContent = icon; el.title = label; el.setAttribute("aria-label", label); el.onclick = fn; return el; };
  const z = document.createElement("div");
  z.className = "ph-zoom";
  z.append(b("−", "−", () => v.zoom(1 / 1.5)), b("+", "+", () => v.zoom(1.5)), b("⤢", "⤢", () => v.fit()));
  box.append(z);
}
