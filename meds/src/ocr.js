// On-device text reading with Tesseract.js, self-hosted under /meds/ocr/ and loaded only when a picture is chosen.
// Nothing leaves the device: the worker, the WebAssembly engine and the English model are all served by Tapatomy.

const BASE = "/meds/ocr/";
let workerP = null;

/** start (once) the Tesseract worker; onProgress({ stage: "load"|"init", p: 0..1 }) */
export function getWorker(onProgress = () => {}) {
  if (workerP) return workerP;
  workerP = (async () => {
    const url = BASE + "tesseract.esm.min.js";
    const T = await import(/* webpackIgnore: true */ url);
    const createWorker = T.createWorker || T.default?.createWorker;
    const w = await createWorker("eng", 1 /* LSTM only: the small engine build */, {
      workerPath: BASE + "worker.min.js",
      corePath: BASE,
      langPath: BASE.replace(/\/$/, ""),
      workerBlobURL: false,
      gzip: true,
      logger: (m) => {
        if (/loading/.test(m.status)) onProgress({ stage: "load", p: m.progress || 0, what: m.status });
        else if (/initializ/.test(m.status)) onProgress({ stage: "init", p: m.progress || 0 });
        else if (/recogniz/.test(m.status)) onProgress({ stage: "read", p: m.progress || 0 });
      },
    });
    // a strip is a sparse label, not a page of prose
    await w.setParameters({ tessedit_pageseg_mode: "11", preserve_interword_spaces: "1" });
    return w;
  })();
  workerP.catch(() => { workerP = null; });
  return workerP;
}

/** read the text in a canvas */
export async function readText(canvas, onProgress) {
  const w = await getWorker(onProgress);
  const { data } = await w.recognize(canvas);
  return data.text || "";
}

/**
 * Prepare a photo for OCR: crop, rotate, scale so the long side is 1000–1800 px, grayscale, stretch the
 * contrast, and make the text dark on light (Tesseract reads that best). invert=true flips it once more,
 * for a second try on light text on dark foil.
 */
export function prepare(img, { crop = null, rot = 0, invert = false } = {}) {
  const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
  const c0 = crop ? { x: crop.x * sw, y: crop.y * sh, w: crop.w * sw, h: crop.h * sh } : { x: 0, y: 0, w: sw, h: sh };
  const long = Math.max(c0.w, c0.h);
  const scale = long > 1800 ? 1800 / long : long < 1000 ? Math.min(3, 1000 / long) : 1;
  const w = Math.max(1, Math.round(c0.w * scale)), h = Math.max(1, Math.round(c0.h * scale));
  const turned = rot % 180 !== 0;
  const cv = document.createElement("canvas");
  cv.width = turned ? h : w;
  cv.height = turned ? w : h;
  const g = cv.getContext("2d", { willReadFrequently: true });
  g.translate(cv.width / 2, cv.height / 2);
  g.rotate((rot * Math.PI) / 180);
  g.drawImage(img, c0.x, c0.y, c0.w, c0.h, -w / 2, -h / 2, w, h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const id = g.getImageData(0, 0, cv.width, cv.height);
  const px = id.data;
  const n = px.length / 4;
  const gray = new Uint8ClampedArray(n);
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const v = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000;
    gray[i] = v;
    hist[gray[i]]++;
  }
  // 2nd and 98th percentiles → 0 and 255
  const pct = (q) => { let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= q * n) return v; } return 255; };
  const lo = pct(0.02), hi = Math.max(lo + 1, pct(0.98));
  let sum = 0;
  for (let i = 0; i < n; i++) { const v = ((gray[i] - lo) * 255) / (hi - lo); gray[i] = v; sum += gray[i]; }
  // mostly dark picture → light text on dark: flip so the text is dark
  const flip = (sum / n < 110) !== invert;
  for (let i = 0; i < n; i++) {
    const v = flip ? 255 - gray[i] : gray[i];
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v;
    px[i * 4 + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  return cv;
}
