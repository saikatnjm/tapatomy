// Draw a 12-lead ECG on standard paper (1 mm small squares, 5 mm big squares) on a canvas.
// Layout "4": the usual 3 rows × 4 columns of 2.5 s each, plus a 10 s lead II rhythm strip. Layout "12": every lead for 10 s.

export const LEAD_NAMES = { i: "I", ii: "II", iii: "III", avr: "aVR", avl: "aVL", avf: "aVF", v1: "V1", v2: "V2", v3: "V3", v4: "V4", v5: "V5", v6: "V6" };
const GRID_4 = [["i", "avr", "v1", "v4"], ["ii", "avl", "v2", "v5"], ["iii", "avf", "v3", "v6"]];
const CAL_MM = 3; // left margin. No 1 mV calibration pulse: LUDB does not document its millivolt scale

/** Size of the drawing in mm for a layout, speed (mm/s) and gain (mm per 1000 counts, about mm/mV). */
export function paperSize(rec, { layout, speed, gain }) {
  const secs = rec.n / rec.fs;
  const rowMm = Math.max(20, 2.6 * gain); // about ±1.3 units of room per row; bigger waves may overlap, as on paper
  const rows = layout === "12" ? 12 : 4;
  return { w: CAL_MM + secs * speed + 3, h: rows * rowMm + 4, rowMm, secs };
}

/** Rows to draw: each row has segments { lead, t0, t1 } in seconds and a baseline y (mm). */
export function rows(rec, opts) {
  const { rowMm, secs } = paperSize(rec, opts);
  const out = [];
  if (opts.layout === "12") rec.leads.forEach((lead, r) => out.push({ y: (r + 0.5) * rowMm + 2, segs: [{ lead, t0: 0, t1: secs }] }));
  else {
    const col = secs / 4;
    GRID_4.forEach((leads, r) => out.push({ y: (r + 0.5) * rowMm + 2, segs: leads.map((lead, c) => ({ lead, t0: c * col, t1: (c + 1) * col })) }));
    out.push({ y: 3.5 * rowMm + 2, segs: [{ lead: "ii", t0: 0, t1: secs }] });
  }
  return out;
}

/** Median of a lead, used to centre a wandering baseline on its row. */
function centre(sig) {
  const s = Array.from(sig).sort((a, b) => a - b);
  return s[s.length >> 1];
}

const MARK = { p: "rgba(37, 99, 235, .16)", qrs: "rgba(234, 88, 12, .18)", t: "rgba(22, 163, 74, .16)" };

/**
 * Draw. sig: { lead: Int16Array of µV }, px: pixels per mm. showMarks shades the cardiologists' P / QRS / T marks.
 */
export function drawECG(g, rec, sig, opts, px) {
  const { w, h } = paperSize(rec, opts);
  const W = Math.round(w * px), H = Math.round(h * px);
  g.save();
  g.fillStyle = "#fff8f6";
  g.fillRect(0, 0, W, H);
  // grid: small squares only when they are at least 3 px apart
  const line = (x0, y0, x1, y1) => { g.moveTo(x0, y0); g.lineTo(x1, y1); };
  if (px >= 3) {
    g.beginPath(); g.strokeStyle = "rgba(239, 125, 125, .28)"; g.lineWidth = 1;
    for (let x = 0; x <= w; x += 1) line(Math.round(x * px) + 0.5, 0, Math.round(x * px) + 0.5, H);
    for (let y = 0; y <= h; y += 1) line(0, Math.round(y * px) + 0.5, W, Math.round(y * px) + 0.5);
    g.stroke();
  }
  g.beginPath(); g.strokeStyle = "rgba(220, 70, 70, .5)"; g.lineWidth = 1;
  for (let x = 0; x <= w; x += 5) line(Math.round(x * px) + 0.5, 0, Math.round(x * px) + 0.5, H);
  for (let y = 0; y <= h; y += 5) line(0, Math.round(y * px) + 0.5, W, Math.round(y * px) + 0.5);
  g.stroke();

  const mmPerS = opts.speed, mmPerMv = opts.gain, uv = rec.unit || 1, half = paperSize(rec, opts).rowMm / 2 - 0.5;
  const X = (t) => (CAL_MM + t * mmPerS) * px;
  const base = {};
  for (const l of rec.leads) base[l] = centre(sig[l]);
  for (const row of rows(rec, opts)) {
    const Y = (v, l) => (row.y - ((v - base[l]) * uv / 1000) * mmPerMv) * px;
    for (const s of row.segs) {
      const a = Math.floor(s.t0 * rec.fs), b = Math.min(rec.n - 1, Math.ceil(s.t1 * rec.fs));
      if (opts.marks) {
        for (const [kind, on, , off] of rec.marks[s.lead] || []) {
          if (on == null || off == null || off < a || on > b) continue;
          g.fillStyle = MARK[kind];
          g.fillRect(X(Math.max(on, a) / rec.fs), (row.y - half) * px, (Math.min(off, b) - Math.max(on, a)) / rec.fs * mmPerS * px, half * 2 * px);
        }
      }
      // trace
      g.beginPath(); g.strokeStyle = "#111"; g.lineWidth = Math.max(1, px * 0.22); g.lineJoin = "round";
      const v = sig[s.lead];
      const step = Math.max(1, Math.floor(rec.fs / (mmPerS * px * 2))); // about 2 samples per pixel
      for (let i = a; i <= b; i += step) {
        // keep peaks when thinning: use the sample farthest from the baseline in this step
        let k = i;
        for (let j = i + 1; j < Math.min(i + step, b + 1); j++) if (Math.abs(v[j] - base[s.lead]) > Math.abs(v[k] - base[s.lead])) k = j;
        const x = X(i / rec.fs), y = Y(v[k], s.lead);
        if (i === a) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      // lead name, and a small separator tick between columns
      g.fillStyle = "#111"; g.font = `600 ${Math.max(11, 3.2 * px)}px system-ui, sans-serif`; g.textBaseline = "bottom";
      g.fillText(LEAD_NAMES[s.lead], X(s.t0) + 1.2 * px, (row.y - mmPerMv * 0.75) * px);
      if (s.t0 > 0) { g.beginPath(); g.moveTo(X(s.t0), (row.y - 2.5) * px); g.lineTo(X(s.t0), (row.y + 2.5) * px); g.stroke(); }
    }
  }
  g.restore();
  return { W, H };
}

/** Screen point → time (s) and voltage (mV) on the paper, relative to the left edge of the traces. */
export function toPaper(x, y, opts, px) {
  return { t: (x / px - CAL_MM) / opts.speed, v: -(y / px) / opts.gain };
}
