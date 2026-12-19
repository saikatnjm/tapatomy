// ECG trainer logic without the DOM: LUDB wording → finding keys, filters, quiz questions, caliper maths.

const RHYTHM = {
  "sinus rhythm": "sr", "sinus bradycardia": "sb", "sinus tachycardia": "st", "sinus arrhythmia": "sa", "irregular sinus rhythm": "isr",
  "atrial fibrillation": "af", "atrial flutter, typical": "afl", "wandering atrial pacemaker": "wap",
};
const CONDUCTION = {
  "i degree av block": "avb1", "iii degree av-block": "avb3", "complete right bundle branch block": "rbbb", "incomplete right bundle branch block": "irbbb",
  "complete left bundle branch block": "lbbb", "incomplete left bundle branch block": "ilbbb", "left anterior hemiblock": "lafb",
  "non-specific intravintricular conduction delay": "ivcd", "sinoatrial blockade, undefined": "sab",
};
const HYPER = {
  "left ventricular hypertrophy": "lvh", "right ventricular hypertrophy": "rvh", "left atrial hypertrophy": "lae", "right atrial hypertrophy": "rae",
  "right atrial overload": "rao", "left ventricular overload": "lvo", "left atrial overload": "lao",
};

/** One LUDB index entry → { rhythm: [keys], findings: [keys] } (findings sorted, no duplicates). */
export function labelKeys(e) {
  const rhythm = (e.rhythm || []).map((s) => RHYTHM[s.toLowerCase()]).filter(Boolean);
  const f = new Set();
  for (const s of e.conduction || []) { const k = CONDUCTION[s.toLowerCase()]; if (k) f.add(k); }
  for (const s of e.ectopic || []) { if (/^ventricular extrasystole/i.test(s)) f.add("pvc"); else if (/^atrial extrasystole/i.test(s)) f.add("pac"); }
  // "Pacemaker presence, undefined" only says a device is there, not that this strip is paced
  for (const s of e.pacing || []) f.add(/pacing|p-synchrony/i.test(s) ? "paced" : "pm");
  if (f.has("paced")) f.delete("pm");
  for (const s of e.ischemia || []) {
    if (/^stemi/i.test(s)) f.add("stemi");
    else if (/^ischemia/i.test(s)) f.add("isch");
    else if (/^scar/i.test(s)) f.add("scar");
    else if (/^undefined ischemia/i.test(s)) f.add("ischUndef");
  }
  for (const s of e.hypertrophy || []) { const k = HYPER[s.toLowerCase()]; if (k) f.add(k); }
  if ((e.repol || []).length) f.add("nsst");
  if ((e.other || []).some((s) => /early repolari[sz]ation/i.test(s))) f.add("erp");
  return { rhythm, findings: [...f].sort() };
}

/** Walls named for a family of labels, e.g. walls(e.ischemia, /^stemi/i) → ["anterior wall", "septal"]. */
export const walls = (list, re) => (list || []).filter((s) => re.test(s)).map((s) => s.split(":")[1]?.trim()).filter(Boolean);

// What the library filter chips offer, in order.
export const FILTERS = ["sr", "sb", "st", "sa", "af", "afl", "avb1", "avb3", "rbbb", "irbbb", "lbbb", "lafb", "pvc", "pac", "paced", "stemi", "lvh", "erp"];
export const has = (e, key) => { const k = labelKeys(e); return k.rhythm.includes(key) || k.findings.includes(key); };

// Quiz: rhythm questions use these rhythms; finding questions use findings that are clear on a 10 s ECG.
// no "st": LUDB labels sinus tachycardia from 90/min (Russian convention), the page teaches above 100/min
export const QUIZ_RHYTHMS = ["sr", "sb", "sa", "af", "afl"];
export const QUIZ_FINDINGS = ["avb1", "avb3", "rbbb", "lbbb", "lafb", "pvc", "paced", "stemi"];

/**
 * Make one question. kind "rhythm" or "finding"; rand() gives [0, 1).
 * Distractors never include something the ECG also has, so exactly one option is right.
 */
export function makeQuestion(index, kind, rand = Math.random) {
  const pool = kind === "rhythm" ? QUIZ_RHYTHMS : QUIZ_FINDINGS;
  const cases = index.filter((e) => {
    const k = labelKeys(e);
    const hits = pool.filter((p) => (kind === "rhythm" ? k.rhythm : k.findings).includes(p));
    if (hits.length !== 1) return false;
    // a paced or AV-dissociated ECG makes a poor "rhythm" question
    if (kind === "rhythm" && (k.findings.includes("paced") || k.findings.includes("avb3"))) return false;
    return true;
  });
  if (!cases.length) return null;
  const e = cases[Math.floor(rand() * cases.length)];
  const k = labelKeys(e);
  const answer = pool.find((p) => (kind === "rhythm" ? k.rhythm : k.findings).includes(p));
  const others = pool.filter((p) => p !== answer && !k.rhythm.includes(p) && !k.findings.includes(p));
  const pick = [];
  while (pick.length < 3 && others.length) pick.push(others.splice(Math.floor(rand() * others.length), 1)[0]);
  const options = [answer, ...pick];
  for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
  return { id: e.id, kind, answer, options };
}

/** Calipers: time (ms), voltage (mV) and rate (/min) between two points given in seconds and mV. */
export function caliper(a, b) {
  const ms = Math.abs(b.t - a.t) * 1000;
  return { ms: Math.round(ms), mv: Math.round((b.v - a.v) * 100) / 100, rate: ms > 0 ? Math.round(60000 / ms) : null };
}
