// "Show me" viva game: pick N structures, ask the player to tap each one.

export const ROUND = 10;
export const SECONDS = 25;
export const TRIES = 2;
// Spotter exam: like the practical exam, a fixed number of stations, a minute each, no feedback until the end.
export const EXAM_N = 20;
export const EXAM_SECONDS = 60;

const TOPIC_LAYERS = {
  bone: ["bone"], muscle: ["muscle"], nerve: ["nerve"], vessel: ["artery", "vein"],
  organ: ["organ", "brain"],
  mixed: ["bone", "muscle", "nerve", "artery", "vein", "organ", "brain"],
  supply: ["muscle"],
};

/** Which layers to show for a question. */
export function layersFor(q) {
  const layer = q.type === "supply" ? "nerve" : q.s.layer;
  const v = { skin: "off", muscle: "off", organ: "off", brain: "off", artery: "off", vein: "off", nerve: "off", bone: "on" };
  if (layer === "muscle") v.muscle = "on";
  if (layer === "organ" || layer === "brain") { v.bone = "ghost"; v.organ = "on"; v.brain = "on"; }
  if (layer === "nerve") { v.muscle = "ghost"; v.nerve = "on"; }
  if (layer === "artery" || layer === "vein") { v.muscle = "ghost"; v.artery = "on"; v.vein = "on"; }
  return v;
}

/** Core viva material: main named structures, not small branches, variants or individual phalanges. */
const MINOR = /^\(|branch|digital|communicating|perforating|nutrient|recurrent|collateral|phalanx|venae comitantes|nodes|intercostal|musculophrenic|cervical|costocervical|segment|gyr|sulc|lobule|tributar|\(BV\)|part of|head of|belly|fibres|fibers|layer|vertebra [ctl]\d|ring|insertion|origin|aponeuros|raphe|septum|bundle|lamina|plexus of|horn|commissure|fascicul|venous plexus|sinus of|outline/i;
export function isCore(name) {
  return !MINOR.test(name);
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function hash(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Build a round. daily=true gives everyone the same questions on the same (UTC) day. */
export function makeRound(structures, topic, daily = false, hard = false, region = null, noSupply = false, n = ROUND) {
  if (region) structures = structures.filter((s) => s.region === region);
  const layers = TOPIC_LAYERS[topic] || TOPIC_LAYERS.mixed;
  const ok = (s) => hard || isCore(s.name);
  const nerveId = new Map(structures.filter((s) => s.layer === "nerve").map((s) => [s.name, s.id]));
  // Nerve-supply questions: muscles whose supplying nerve exists in the model.
  const supplyPool = structures
    .filter((s) => s.layer === "muscle" && ok(s) && (s.nerves || []).some((n) => nerveId.has(n)))
    .map((s) => ({ type: "supply", s, answers: s.nerves.filter((n) => nerveId.has(n)).map((n) => nerveId.get(n)) }));
  const find = (s) => ({ type: "find", s, answers: [s.id] });
  if (topic === "supply") {
    const rand = daily ? rng(hash("tapatomy-" + todayKey())) : Math.random;
    const copy = supplyPool.slice(), picked = [];
    while (picked.length < n && copy.length) picked.push(copy.splice(Math.floor(rand() * copy.length), 1)[0]);
    return { topic, daily, hard, questions: picked, index: 0, correct: 0, results: [] };
  }
  const pool = structures.filter((s) => layers.includes(s.layer) && ok(s));
  const rand = daily ? rng(hash("tapatomy-" + todayKey())) : Math.random;
  const picked = [];
  if (topic === "mixed") {
    // Balanced round: nerves and muscles most (viva favourites), then bones and vessels.
    const order = ["nerve", "muscle", "bone", "supply", "organ", "artery", "nerve", "vein", "bone", "muscle", "supply", "brain"]
      .map((l) => (noSupply && l === "supply" ? "organ" : l));
    const by = { supply: supplyPool.slice() };
    for (const s of pool) (by[s.layer] ||= []).push(find(s));
    const used = new Set();
    // go round the order again for longer rounds (exam), until full or nothing is left
    for (let grew = true; grew && picked.length < n; ) {
      grew = false;
      for (const l of order) {
        const list = (by[l] || []).filter((q) => !used.has(q.s.id));
        if (!list.length) continue;
        const q = list[Math.floor(rand() * list.length)];
        used.add(q.s.id);
        picked.push(q);
        grew = true;
        if (picked.length === n) break;
      }
    }
  } else {
    const copy = pool.slice();
    while (picked.length < n && copy.length) picked.push(find(copy.splice(Math.floor(rand() * copy.length), 1)[0]));
  }
  return { topic, daily, hard, questions: picked, index: 0, correct: 0, results: [] };
}

export function bestKey(round) {
  return round.daily ? `best-daily-${todayKey()}` : `best-${round.topic}${round.hard ? "-hard" : ""}${round.exam ? "-exam" : round.spotter ? "-name" : ""}`;
}


/**
 * Spotter ("Name it") mode: turn find/supply questions into 4-option questions.
 * Distractors come from the same layer, preferring the same body region, so they are plausible.
 */
export function toSpotter(round, structures, label = (s) => s.name, fallback = structures, rand = Math.random) {
  const byId = new Map(structures.map((s) => [s.id, s]));
  const core = structures.filter((s) => isCore(s.name));
  // plausible nerve answers: nerves that actually supply a muscle
  const motor = new Set(structures.flatMap((s) => s.nerves || []));
  const motorNerves = structures.filter((s) => s.layer === "nerve" && motor.has(s.name));
  for (const q of round.questions) {
    const target = q.type === "supply" ? byId.get(q.answers[0]) : q.s;
    const same = q.type === "supply" ? motorNerves : core.filter((x) => x.layer === target.layer);
    const avoid = new Set([target.name, ...q.answers.map((id) => byId.get(id)?.name)]);
    // a parent or a branch of a right answer is not really wrong (e.g. sciatic for tibialis anterior): never offer it
    const right = [target, ...q.answers.map((id) => byId.get(id)).filter(Boolean)];
    for (const r of right) for (const g of r.group || []) avoid.add(g);
    const rightNames = new Set(right.map((r) => r.name));
    for (const x of structures) if ((x.group || []).some((g) => rightNames.has(g))) avoid.add(x.name);
    // options must differ by the name the user sees (everyday names can repeat)
    const seen = new Set([target, ...q.answers.map((id) => byId.get(id)).filter(Boolean)].map(label));
    const wrong = [];
    const take = (list) => {
      const copy = list.filter((x) => !avoid.has(x.name));
      while (wrong.length < 3 && copy.length) {
        const x = copy.splice(Math.floor(rand() * copy.length), 1)[0];
        if (seen.has(label(x))) continue;
        seen.add(label(x));
        wrong.push(x);
      }
    };
    take(same.filter((x) => x.region === target.region));
    take(same);
    take(fallback.filter((x) => x.layer === target.layer && isCore(x.name)));
    const opts = [target, ...wrong];
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    q.mcq = true;
    q.options = opts.map((o) => o.id);
    if (q.type === "find") q.type = "name";
  }
  round.spotter = true;
  return round;
}

/** Missed structures are remembered by name (ids can change between data versions). */
const MISSED = "missed-v1";
export function getMissed() {
  try { return JSON.parse(localStorage.getItem(MISSED)) || []; } catch { return []; }
}
export function noteResult(name, ok) {
  const list = getMissed().filter((n) => n !== name);
  if (!ok) list.unshift(name);
  localStorage.setItem(MISSED, JSON.stringify(list.slice(0, 200)));
}
/** A round made of past mistakes (most recent first). */
export function makeReview(structures) {
  const byName = new Map(structures.map((s) => [s.name, s]));
  const qs = getMissed().map((n) => byName.get(n)).filter(Boolean).slice(0, ROUND).map((s) => ({ type: "find", s, answers: [s.id] }));
  return { topic: "review", daily: false, hard: false, questions: qs, index: 0, correct: 0, results: [] };
}
