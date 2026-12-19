// Find medicine names and strengths in OCR text from a strip, box or label.
// OCR makes letter mistakes (0/O, 1/l, rn/m), splits words and joins them to numbers, so names are compared
// letters-only with an edit distance that grows with the name's length, over runs of 1–4 neighbouring words.

const SALT_WORDS = "hydrochloride hcl sodium potassium calcium magnesium maleate besylate besilate fumarate hemifumarate trihydrate dihydrate monohydrate hyclate tartrate succinate mesilate mesylate sulphate sulfate phosphate oxalate medoxomil axetil dihydrochloride bisulfate bisulphate".split(" ");

/** letters only, lowercase: the key that names are compared on */
export const key = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");

/** Damerau–Levenshtein (optimal string alignment) distance, or max+1 once it is clearly over max */
export function editDistance(a, b, max = 99) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const n = b.length;
  let pp = null, p = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + cost);
      if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
      c[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    pp = p; p = c;
  }
  return p[n];
}

/** how many letter mistakes a name of this length may have and still count */
export const allowed = (len) => (len <= 4 ? 0 : len <= 6 ? 1 : len <= 10 ? 2 : 3);

// ---------- strengths: "500 mg", "5OO mg", "0.5mg", "250 mg/5 ml", "40,000 IU", "400 mcg", "1 g", "2%"
const UNIT = "(mg|mcg|µg|ug|g|gm|ml|iu|i\\.u\\.|%)";
export function parseStrengths(text) {
  // fix the commonest OCR slips inside numbers: O/o → 0 and l/I → 1 when they sit between digits or before a unit
  let t = String(text).replace(/(\d),(\d{3})(?!\d)/g, "$1$2"); // 40,000 IU
  for (let prev = ""; prev !== t;) {
    prev = t;
    t = t.replace(/(?<=\d)[oO](?=[\doO]*\s*(?:mg|mcg|g|ml|iu)\b)/gi, "0") // 5OO mg
      .replace(/(?<=\d)[oO](?=[\doO]*\b)/g, "0")
      .replace(/(?<=\b\d*)[oO](?=\d)/g, "0")
      .replace(/(?<=\d)[lI](?=\d)/g, "1");
  }
  t = t.replace(/(\d)\s*[.·]\s*(\d)/g, "$1.$2").replace(/(\d),(\d)/g, "$1.$2");
  const re = new RegExp(`(\\d+(?:\\.\\d+)?(?:,\\d{3})*)\\s*${UNIT}(?:\\s*(?:\\/|per)\\s*(\\d+(?:\\.\\d+)?)?\\s*(ml|g|tab(?:let)?|cap(?:sule)?|puff|dose|sachet))?(?![a-z])`, "gi");
  const out = [];
  const seen = new Set();
  for (const m of t.matchAll(re)) {
    let value = m[1].replace(/,(?=\d{3}\b)/g, "");
    let unit = m[2].toLowerCase().replace(/\./g, "");
    if (unit === "µg" || unit === "ug") unit = "mcg";
    if (unit === "gm") unit = "g";
    if (unit === "iu") unit = "IU";
    const num = Number(value.replace(/,/g, ""));
    if (!Number.isFinite(num) || num <= 0) continue;
    if (unit === "%" && num > 100) continue;
    let label = unit === "%" ? `${trimNum(num)}%` : `${trimNum(num)} ${unit}`;
    if (m[4]) label += `/${m[3] ? trimNum(Number(m[3])) + " " : ""}${m[4].toLowerCase().replace(/^tab(let)?$/, "tablet").replace(/^cap(sule)?$/, "capsule")}`;
    if (seen.has(label)) continue;
    seen.add(label);
    out.push({ value: num, unit, label, index: m.index });
  }
  return out;
}
const trimNum = (n) => (Number.isInteger(n) && n >= 10000 ? n.toLocaleString("en-US") : String(n));

// ---------- tokens
/** split OCR text into words, separating letters from numbers ("Paracetamol500mg" → paracetamol, 500mg) */
export function tokenize(text) {
  const out = [];
  const DIGIT_AS_LETTER = { 0: "o", 1: "l", 5: "s" };
  for (let w of String(text).split(/[^A-Za-z0-9]+/)) {
    // a stray digit inside a word is an OCR slip: Paracetam0l, Amlodip1ne
    w = w.replace(/(?<=[A-Za-z])[015](?=[A-Za-z])/g, (d) => DIGIT_AS_LETTER[d]);
    for (const part of w.split(/(?<=[A-Za-z]{3})(?=\d)|(?<=\d)(?=[A-Za-z]{4})/)) {
      const k = key(part);
      if (k.length >= 2) out.push(k);
    }
  }
  return out;
}

// ---------- index
/** names to compare: every generic name, other spelling and salt form, with the drug it points to */
export function buildIndex(drugs) {
  const names = [];
  const add = (id, s, kind) => {
    const k = key(s);
    if (k.length >= 3 && !names.some((x) => x.id === id && x.k === k)) names.push({ id, k, kind });
  };
  for (const d of drugs) {
    if (!d.k) add(d.id, d.n, "name");
    for (const a of d.a || []) add(d.id, a, "alias");
  }
  const parts = drugs.filter((d) => d.k).map((d) => ({ id: d.id, parts: d.k.map((p) => p.split("|").map(key)) }));
  return { names, parts, byId: new Map(drugs.map((d) => [d.id, d])) };
}

/** every run of 1–4 neighbouring words, joined without spaces, with where it starts and ends */
function phrases(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    let s = "";
    for (let j = i; j < Math.min(tokens.length, i + 4); j++) {
      s += tokens[j];
      out.push({ s, i, j: j + 1 });
    }
  }
  return out;
}

function bestHits(ph, keys) {
  // for each name key, its closest phrase
  const hits = [];
  for (const nm of keys) {
    const L = nm.k.length;
    const max = allowed(L);
    let best = null;
    for (const p of ph) {
      if (Math.abs(p.s.length - L) > max) continue;
      if (max === 0 ? p.s !== nm.k : p.s[0] !== nm.k[0] && p.s[1] !== nm.k[1]) continue; // short names must be exact; long ones must start nearly right
      const d = max === 0 ? 0 : editDistance(p.s, nm.k, max);
      if (d > max) continue;
      if (!best || d < best.d || (d === best.d && p.j - p.i < best.j - best.i)) best = { ...nm, d, i: p.i, j: p.j, score: 1 - d / L };
    }
    if (best) hits.push(best);
  }
  return hits;
}

/**
 * Find medicines in OCR text. Returns [{ id, score, strengths }] best first.
 * Overlapping matches keep the closest, longest name (so "Esomeprazole" is not also read as "Omeprazole",
 * and the "Calcium" in "Atorvastatin Calcium" is not read as a calcium supplement).
 */
export function findMedicines(text, index) {
  const tokens = tokenize(text);
  if (!tokens.length) return [];
  const ph = phrases(tokens);
  let hits = bestHits(ph, index.names);
  hits.sort((a, b) => b.score - a.score || b.k.length - a.k.length);
  const kept = [];
  for (const h of hits) if (!kept.some((k) => h.i < k.j && k.i < h.j && k.id !== h.id)) kept.push(h);
  // "Atorvastatin Calcium", "Esomeprazole Magnesium": a salt word right after a medicine name is part of that name
  for (let n = kept.length - 1; n >= 0; n--) {
    const h = kept[n];
    if (h.j - h.i === 1 && SALT_WORDS.includes(tokens[h.i]) && kept.some((k) => k !== h && k.j === h.i)) kept.splice(n, 1);
  }
  // combination products: every part must be on the pack
  const partKeys = [];
  for (const c of index.parts) c.parts.forEach((alts, pi) => alts.forEach((k) => partKeys.push({ id: c.id, pi, k })));
  const partHits = bestHits(ph, partKeys);
  const combos = [];
  for (const c of index.parts) {
    const found = c.parts.map((_, pi) => partHits.filter((h) => h.id === c.id && h.pi === pi).sort((a, b) => b.score - a.score)[0]);
    if (found.every(Boolean)) combos.push({ id: c.id, score: Math.min(...found.map((f) => f.score)) + 0.01, i: Math.min(...found.map((f) => f.i)), j: Math.max(...found.map((f) => f.j)), parts: found });
  }
  // a combination with only some parts readable, on a pack that prints one strength per part: offer it as a possibility
  const strengths = parseStrengths(text);
  for (const c of index.parts) {
    const found = c.parts.map((_, pi) => partHits.find((h) => h.id === c.id && h.pi === pi)).filter(Boolean);
    if (found.length && found.length < c.parts.length && strengths.filter((s) => s.unit !== "%").length >= c.parts.length)
      combos.push({ id: c.id, score: 0.6, i: Math.min(...found.map((f) => f.i)), j: Math.max(...found.map((f) => f.j)), parts: [], partial: true });
  }
  const byId = new Map();
  for (const h of [...combos, ...kept]) {
    const prev = byId.get(h.id);
    if (!prev || h.score > prev.score) byId.set(h.id, { id: h.id, score: h.score, i: h.i, j: h.j });
  }
  // a single medicine that is only a part of a combination found on the same pack is shown after it, not instead
  for (const c of combos.filter((x) => !x.partial)) for (const p of c.parts) for (const [id, v] of byId) if (id !== c.id && v.i >= c.i && v.j <= c.j && index.byId.get(id) && !index.byId.get(id).k) v.score -= 0.2;
  return [...byId.values()].sort((a, b) => b.score - a.score).map((r) => ({ ...r, strengths }));
}

/** typed search: prefix and fuzzy matches on names and other spellings */
export function search(q, index, limit = 8) {
  const k = key(q);
  if (k.length < 2) return [];
  const scored = new Map();
  const put = (id, s) => { if (!scored.has(id) || scored.get(id) < s) scored.set(id, s); };
  const names = [...index.names, ...index.parts.flatMap((c) => c.parts.flat().map((p) => ({ id: c.id, k: p })))];
  for (const n of names) {
    if (n.k === k) put(n.id, 3);
    else if (n.k.startsWith(k)) put(n.id, 2 + k.length / n.k.length);
    else if (n.k.includes(k) && k.length >= 3) put(n.id, 1.5);
    else if (k.length >= 4) {
      const head = n.k.slice(0, Math.max(k.length, 4));
      const d = editDistance(k, head, 2);
      if (d <= (k.length >= 7 ? 2 : 1)) put(n.id, 1 - d / 10);
    }
  }
  return [...scored.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
}
