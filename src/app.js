import { Viewer, LAYERS } from "./viewer.js";
import { loadManifest, loadLayer, loadTubes, loadDefs, tierBytes } from "./data.js";
import { t, getLang, setLang, loadLang, langReady } from "./i18n.js";
import { makeRound, layersFor, bestKey, toSpotter, getMissed, noteResult, makeReview, SECONDS, TRIES, ROUND, EXAM_N, EXAM_SECONDS } from "./quiz.js";
import { printSignature } from "./signature.js";
import { getCountry, setCountry, countryList, flag } from "../shared/country.js";

printSignature();

const $ = (id) => document.getElementById(id);
const LAYER_COLOR = { skin: "#d9a58a", muscle: "#c0544b", organ: "#c98a6b", brain: "#e8b3b8", artery: "#e04343", vein: "#4f74d9", nerve: "#e6b800", bone: "#c9b48c" };
const REGIONS = ["head_neck", "thorax", "abdomen_pelvis", "upper_limb", "lower_limb"];
const viewer = new Viewer($("view"));
window.tapatomy = { viewer }; // handy in the console (read-only use)
let data = null;
const byName = new Map();
const suppliedBy = new Map(); // nerve name -> muscles it supplies
let mode = "explore";
let lastExploreLayers = null;

// ---------- theme ----------
const THEMES = ["system", "dark", "light"];
function applyTheme() {
  viewer.setBackground();
  const th = document.documentElement.dataset.theme;
  const b = $("btn-theme");
  b.innerHTML = `<i class="ic ic-${th}"></i>` + (matchMedia("(max-width: 1400px)").matches ? `<span>${t().theme[th]}</span>` : "");
  b.title = t().theme[th];
  applyAccent();
}
// ---------- colour (accent) ----------
const ACCENTS = ["sunflower", "cherry", "blush", "peach", "mocha", "lavender", "iris", "graphite"];
function applyAccent() {
  const cur = ACCENTS.includes(document.documentElement.dataset.accent) ? document.documentElement.dataset.accent : "sunflower";
  const names = t().accents || {};
  for (const sw of $("accent-wrap").querySelectorAll("[data-a]")) {
    sw.setAttribute("aria-checked", String(sw.dataset.a === cur));
    sw.setAttribute("aria-label", names[sw.dataset.a] || sw.dataset.a);
    sw.title = names[sw.dataset.a] || sw.dataset.a;
    sw.tabIndex = sw.dataset.a === cur ? 0 : -1;
  }
  $("accent-wrap").setAttribute("aria-label", t().menuColor || "Colour");
}
$("accent-wrap").addEventListener("click", (e) => {
  const sw = e.target.closest("[data-a]");
  if (!sw) return;
  e.stopPropagation();
  if (sw.dataset.a === "sunflower") { delete document.documentElement.dataset.accent; localStorage.removeItem("accent"); }
  else { document.documentElement.dataset.accent = sw.dataset.a; localStorage.setItem("accent", sw.dataset.a); }
  applyAccent();
});
$("accent-wrap").addEventListener("keydown", (e) => {
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const list = [...$("accent-wrap").querySelectorAll("[data-a]")];
  const i = (list.indexOf(document.activeElement) + d + list.length) % list.length;
  list[i].click(); list[i].focus();
});
$("btn-theme").onclick = () => {
  const cur = document.documentElement.dataset.theme;
  const next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
  document.documentElement.dataset.theme = next;
  localStorage.setItem("theme", next);
  applyTheme();
};
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
matchMedia("(max-width: 1400px)").addEventListener("change", applyTheme);

// ---------- phone menu ----------
function closeMenu() {
  $("tools").classList.remove("open");
  $("btn-more").setAttribute("aria-expanded", "false");
}
$("btn-more").onclick = (e) => {
  e.stopPropagation();
  const open = $("tools").classList.toggle("open");
  $("btn-more").setAttribute("aria-expanded", String(open));
};
document.addEventListener("click", (e) => { if (!e.composedPath().includes($("tools"))) closeMenu(); });
addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !$("tools").classList.contains("open")) return;
  closeMenu();
  $("btn-more").focus();
});
// labels shown in front of each item inside the phone menu
function labelMenu() {
  const s = t();
  $("btn-level").dataset.label = s.menuLevel;
  $("lang-wrap").dataset.label = s.menuLang;
  $("btn-theme").dataset.label = s.menuTheme;
  $("qual-wrap").dataset.label = s.menuQuality;
  $("btn-sex").dataset.label = s.menuBody;
  $("accent-wrap").dataset.label = s.menuColor;
  $("country-wrap").dataset.label = s.menuCountry;
}

// ---------- country: picks local formats in the tools (vaccine schedule, coins, lab units); language stays separate
function renderCountry() {
  const c = getCountry(), sel = $("sel-country");
  sel.replaceChildren(...countryList(getLang()).map(({ code, name }) => {
    const o = document.createElement("option");
    o.value = code; o.textContent = `${flag(code)} ${name}`; o.selected = code === c;
    return o;
  }));
  if (!c) { const o = new Option(`🌐 ${t().countryAny}`, "", true, true); sel.prepend(o); }
  $("country-flag").textContent = flag(c);
  sel.setAttribute("aria-label", t().menuCountry);
}
$("sel-country").onchange = (e) => { setCountry(e.target.value); renderCountry(); toast(t().countrySet); };

// ---------- body: male / female (female organs: HuBMAP HRA, added on the same skeleton and muscles) ----------
let sex = localStorage.getItem("sex") === "f" ? "f" : "m";
const fitsSex = (s) => !s.sex || s.sex === sex;
let sexedLayers = new Set(); // mesh layers that hold structures of only one sex
function renderSex() {
  const b = $("btn-sex");
  b.innerHTML = `<span class="sex-ic" aria-hidden="true">${sex === "f" ? "♀" : "♂"}</span><span>${t().sexName[sex]}</span>`;
  b.title = `${t().menuBody}: ${t().sexName[sex]}`;
  b.setAttribute("aria-label", b.title);
}
let sexGen = 0;
/** Switch the body; reloads only the layers that differ. show: open organs so the change is visible. */
async function setSex(next, show = false) {
  if (next === sex) return;
  sex = next;
  localStorage.setItem("sex", sex);
  renderSex();
  const gen = ++sexGen;
  if (data && viewer.selected != null && !fitsSex(data.structures[viewer.selected])) { viewer.select(null); hideInfo(); }
  if (!data) return;
  await Promise.all([...loading.values()].map((p) => p.catch(() => {})));
  if (gen !== sexGen) return;
  const tier = tierOf(quality());
  for (const l of [...loaded]) {
    if (!data.files.includes(l) || !sexedLayers.has(l)) continue;
    try {
      const got = await loadLayer("/data", data, l, tier, sex);
      if (gen !== sexGen) return;
      viewer.removeBatches(l, "mesh");
      viewer.addBatch(got, "mesh", l);
      layerTier.set(l, tier);
    } catch (e) { console.error(e); toast(t().loadFail); break; }
  }
  if (tubeList.length) addTubes();
  if (show && sex === "f") {
    if (viewer.state.organ === "off") viewer.state.organ = "on";
    if (viewer.state.muscle === "on") viewer.state.muscle = "ghost";
    if (viewer.state.skin === "off") viewer.state.skin = "ghost";
    viewer.applyLayers(viewer.marks);
    renderLayers();
    await Promise.all(["organ", "skin"].map((l) => ensureLayer(l)));
  }
  if (show) toast(sex === "f" ? t().femaleNote : t().sexName.m);
  viewer.paint();
}
$("btn-sex").onclick = () => { closeMenu(); setSex(sex === "f" ? "m" : "f", true); };

// ---------- quality (the user chooses; Auto picks by device) ----------
const QUALS = ["auto", "light", "standard", "high", "ultra"];
let qualPick = QUALS.includes(localStorage.getItem("quality")) ? localStorage.getItem("quality") : "auto";
function autoQuality() {
  const c = navigator.connection;
  if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""))) return "light";
  const small = matchMedia("(max-width: 760px)").matches || (navigator.deviceMemory && navigator.deviceMemory < 4);
  return small ? "standard" : "high";
}
const quality = () => (qualPick === "auto" ? autoQuality() : qualPick);
const tierOf = (q) => ({ high: "h", ultra: "u" })[q] || null;
function renderQuality() {
  const s = t(), sel = $("sel-quality");
  const mb = (tier) => {
    if (!data || !tier) return "";
    const n = tierBytes(data, tier, data.files);
    return n ? ` · +${(n / 1048576).toFixed(1)} MB` : "";
  };
  sel.replaceChildren(...QUALS.map((q) => {
    const o = document.createElement("option");
    o.value = q;
    o.textContent = q === "auto" ? `${s.quality.auto} (${s.quality[autoQuality()]})` : s.quality[q] + mb(tierOf(q));
    o.selected = q === qualPick;
    return o;
  }));
  sel.title = s.qualityNote;
  sel.setAttribute("aria-label", s.menuQuality);
}
let qualGen = 0;
/** Apply the chosen quality: materials at once, then finer meshes / rounder tubes for every loaded layer. */
async function applyQuality() {
  const q = quality(), gen = ++qualGen;
  const prev = viewer.quality;
  viewer.setQuality(q);
  if (!data) return;
  await Promise.all([...loading.values()].map((p) => p.catch(() => {})));
  if (gen !== qualGen) return;
  const tier = tierOf(q);
  for (const l of [...loaded]) {
    if (!data.files.includes(l) || layerTier.get(l) === tier) continue;
    try {
      const got = await loadLayer("/data", data, l, tier, sex);
      if (gen !== qualGen) return;
      viewer.removeBatches(l, "mesh");
      viewer.addBatch(got, "mesh", l);
      layerTier.set(l, tier);
    } catch (e) { console.error(e); toast(t().loadFail); break; }
  }
  if (tubeList.length && (prev.seg !== viewer.quality.seg || prev.sub !== viewer.quality.sub)) addTubes();
  viewer.paint();
}
$("sel-quality").onchange = (e) => {
  qualPick = e.target.value;
  localStorage.setItem("quality", qualPick);
  renderQuality();
  applyQuality();
};

// ---------- Simple / Doctor level ----------
let lay = {}; // id -> [everyday name, plain sentence]
const isSimple = () => document.documentElement.classList.contains("simple");
const nm = (s) => (isSimple() && lay[s.id] ? lay[s.id][0] : s.name);
// loaded only when needed (Simple level or the first search), to keep the first visit light
let layReq = null;
function ensureLay() {
  return (layReq ||= fetch("/data/lay.json").then((r) => (r.ok ? r.json() : {})).then((j) => {
    lay = j;
    if (viewer.selected != null) showInfo(viewer.selected);
    if (!$("results").hidden) runSearch();
    if (isSimple()) viewer.onFrame && viewer.onFrame();
  }).catch(() => { layReq = null; }));
}
if (isSimple()) ensureLay();
function renderLevel() {
  const simple = isSimple();
  $("btn-level").textContent = simple ? t().levelSimple : t().levelDoctor;
  $("btn-level").title = t().levelTip(simple);
  $("btn-level").setAttribute("aria-pressed", String(simple));
}
function setLevel(simple) {
  if (simple) ensureLay();
  document.documentElement.classList.toggle("simple", simple);
  localStorage.setItem("level", simple ? "simple" : "doctor");
  $("who").hidden = true;
  applyLang(); // also re-renders a running question
  viewer.onFrame && viewer.onFrame();
}
$("btn-level").onclick = () => setLevel(!isSimple());
$("who-simple").onclick = () => setLevel(true);
$("who-doctor").onclick = () => setLevel(false);
$("who-close").onclick = () => setLevel(isSimple());
if (!localStorage.getItem("level")) $("who").hidden = false;
document.addEventListener("click", (e) => {
  const b = e.target.closest(".show-tech");
  if (!b) return;
  const tp = b.closest(".topic");
  tp.classList.add("show-tech", "open");
  const h = tp.querySelector(".lead");
  if (h) { h.tabIndex = -1; h.focus(); }
});

// ---------- language ----------
function applyLang() {
  const s = t();
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const v = s[el.dataset.i18n];
    if (typeof v === "string") el.textContent = v;
  });
  $("search").placeholder = isSimple() ? s.searchSimple : s.search;
  $("btn-lang").value = getLang();
  $("btn-reset").title = s.reset;
  renderLevel();
  labelMenu();
  renderSex();
  renderQuality();
  renderCountry();
  applyTheme();
  renderLayers();
  renderTopics();
  if (data) renderRegions();
  if (viewer.selected != null) showInfo(viewer.selected);
  if (round && !$("quiz-play").hidden) {
    renderQuestion(false);
    if (fbFn) $("q-feedback").textContent = fbFn();
  }
}
$("btn-lang").onchange = async (e) => {
  const l = e.target.value;
  try {
    await loadLang(l);
  } catch {
    e.target.value = getLang();
    return toast(t().langFail);
  }
  setLang(l);
  applyLang();
};
// a saved or browser language that is not built in: fetch it, then redraw
if (!langReady()) loadLang(getLang()).then(applyLang, () => {});

// ---------- layers ----------
function renderLayers() {
  const box = $("layers");
  box.innerHTML = "";
  box.title = t().layerHint;
  for (const l of LAYERS) {
    const b = document.createElement("button");
    b.className = "layer";
    b.dataset.mode = viewer.state[l];
    b.style.setProperty("--c", LAYER_COLOR[l]);
    b.innerHTML = `<i></i>${t().layers[l]}`;
    b.setAttribute("aria-pressed", viewer.state[l] === "off" ? "false" : viewer.state[l] === "on" ? "true" : "mixed");
    b.setAttribute("aria-label", `${t().layers[l]}: ${t().layerMode[viewer.state[l]]}`);
    if (loading.has(l)) b.classList.add("busy");
    b.onclick = () => {
      const order = ["on", "ghost", "off"];
      viewer.setLayer(l, order[(order.indexOf(viewer.state[l]) + 1) % 3]);
      if (viewer.state[l] !== "off") ensureLayer(l);
      renderLayers();
    };
    box.append(b);
  }
}
function setLayers(states) {
  for (const l of LAYERS) viewer.state[l] = states[l];
  viewer.applyLayers(viewer.marks);
  renderLayers();
}

// ---------- body regions ----------
function renderRegions() {
  const sel = $("region");
  const cur = viewer.region || "";
  sel.innerHTML = `<option value="">${t().regions.all}</option>` + REGIONS.map((r) => `<option value="${r}">${t().regions[r]}</option>`).join("");
  sel.value = cur;
}
$("region").onchange = () => {
  const r = $("region").value || null;
  leaveTopic();
  // inner layers come with the regions that need them
  // inner layers come with the regions that need them; muscle turns see-through so organs show
  const inner = r === "thorax" || r === "abdomen_pelvis";
  viewer.state.organ = inner ? "on" : "off";
  viewer.state.muscle = inner ? "ghost" : "on";
  if (r === "head_neck") viewer.state.brain = "on";
  for (const l of ["organ", "brain"]) if (viewer.state[l] !== "off") ensureLayer(l);
  renderLayers();
  viewer.setRegion(r);
  viewer.computeHome(r);
  viewer.resetView();
};

// ---------- info card ----------
function groupText(s) {
  const g = (s.group || []).filter((x) => !/system|Bonus|^Regions/i.test(x));
  return g.length ? `${t().partOf}: ${g.slice(0, 2).join(" › ")}` : "";
}
let techFor = null; // Simple level: the structure whose medical details were asked for
function showInfo(id) {
  const s = data && data.structures[id];
  if (!s) return hideInfo();
  $("info-layer").innerHTML = `<i style="--c:${LAYER_COLOR[s.layer]}"></i>${t().layers[s.layer]}`;
  $("info-name").textContent = nm(s);
  if (nm(s) !== s.name) {
    const tn = document.createElement("small");
    tn.className = "tech-name";
    tn.textContent = `${t().medicalName}: ${s.name}`;
    $("info-name").append(tn);
  }
  $("info-group").textContent = isSimple() ? "" : groupText(s);
  $("btn-isolate").textContent = viewer.isolated === id ? t().unisolate : t().isolate;
  // nerve supply (muscle) or muscles supplied (nerve), each a tappable chip
  const sup = $("info-supply");
  sup.innerHTML = "";
  const chips = (label, list, cls) => {
    if (!list.length) return;
    const b = document.createElement("b");
    b.textContent = label + ":";
    sup.append(b);
    const MAX = 4;
    list.forEach((x, i) => {
      const c = document.createElement("button");
      c.className = cls;
      c.textContent = x.name;
      c.onclick = () => (x.id != null ? selectStructure(x.id, true) : null);
      c.disabled = x.id == null;
      if (i >= MAX) c.hidden = true;
      sup.append(c);
    });
    if (list.length > MAX) {
      const more = document.createElement("button");
      more.className = "more";
      more.textContent = `+${list.length - MAX}`;
      more.onclick = () => {
        sup.querySelectorAll("button[hidden]").forEach((b) => (b.hidden = false));
        more.remove();
      };
      sup.append(more);
    }
  };
  if (s.nerves) chips(t().nerveSupply, s.nerves.map((n) => ({ name: n, id: byName.get(n)?.id })), "");
  if (s.layer === "nerve") chips(t().supplies, (suppliedBy.get(s.name) || []).map((m) => ({ name: m.name, id: m.id })), "m");
  const tps = $("info-topics");
  tps.innerHTML = "";
  const mine = topicsOf.get(s.id) || [];
  if (mine.length) {
    const b = document.createElement("b");
    b.textContent = t().clinical + ":";
    tps.append(b);
    for (const tp of mine.slice(0, 4)) {
      const a = document.createElement("a");
      a.className = "tchip";
      a.href = `/${tp.s}/`;
      a.textContent = getLang() === "bn" && tp.b ? tp.b : tp.n;
      tps.append(a);
    }
  }
  const rel = $("info-related");
  rel.innerHTML = "";
  const kids = data.structures.filter((x) => fitsSex(x) && (x.group || [])[0] === s.name).slice(0, 8);
  const related = kids.length ? kids : data.structures
    .filter((x) => x.id !== s.id && fitsSex(x) && x.layer === s.layer && (x.group || [])[0] === (s.group || [])[0])
    .slice(0, 6);
  if (related.length) {
    const b = document.createElement("b");
    b.textContent = (kids.length ? t().includes : t().related) + ":";
    rel.append(b);
    for (const x of related) {
      const a = document.createElement("a");
      a.href = `/a/${x.slug}/`;
      a.textContent = nm(x);
      a.onclick = (e) => {
        e.preventDefault();
        selectStructure(x.id, true);
      };
      rel.append(a);
    }
  }
  const def = $("info-def");
  def.textContent = "";
  if (techFor !== id) techFor = null;
  $("info").classList.toggle("tech", techFor === id);
  if (isSimple() && lay[id]) {
    // plain sentence first; the encyclopedia text and nerve supply stay one tap away
    const p = document.createElement("span");
    p.className = "plain-def";
    p.textContent = lay[id][1];
    def.append(p);
    if (techFor !== id) {
      const more = document.createElement("button");
      more.className = "linkish";
      more.textContent = t().showTech;
      more.onclick = () => {
        techFor = id;
        showInfo(id);
        $("info-def").focus();
      };
      def.append(more);
      $("info").hidden = false;
      document.body.classList.add("info-open");
      return;
    }
  }
  $("info").hidden = false;
  document.body.classList.add("info-open");
  loadDefs("/data", data && data.v).then((defs) => {
    if (viewer.selected !== id) return;
    const d = defs[id];
    if (!d) return;
    const span = document.createElement("span");
    span.textContent = (d.of ? t().defOf(d.of) : "") + d.t + " ";
    def.append(span);
    if (d.u) {
      const a = document.createElement("a");
      a.href = d.u;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = t().readMore + " ↗";
      def.append(a);
    }
  }).catch(() => {}); // offline before the definitions were cached: the card still works
}
function hideInfo() {
  $("info").hidden = true;
  document.body.classList.remove("info-open");
}
$("info-close").onclick = () => {
  viewer.select(null);
  hideInfo();
  setHash("");
};
$("btn-isolate").onclick = () => {
  viewer.isolate(viewer.selected);
  if (viewer.isolated != null) viewer.focus(viewer.isolated);
  showInfo(viewer.selected);
};
$("btn-reset").onclick = () => {
  const ic = $("btn-reset").firstElementChild;
  ic.classList.remove("turn"); void ic.offsetWidth; ic.classList.add("turn");
  viewer.isolated = null;
  leaveTopic();
  viewer.select(null);
  hideInfo();
  viewer.computeHome(viewer.region);
  viewer.resetView();
  setHash("");
};

let selectToken = 0;
async function selectStructure(id, fly = false) {
  const my = ++selectToken;
  if (id == null) {
    viewer.select(null);
    hideInfo();
    setHash("");
    return;
  }
  const s = data.structures[id];
  if (!fitsSex(s)) await setSex(s.sex);
  if (my !== selectToken) return;
  if (!viewer.byId.has(id)) {
    toast(t().loadingLayer);
    await ensureLayer(s.layer);
    if (my !== selectToken || mode !== "explore" || !viewer.byId.has(id)) return; // superseded meanwhile
  }
  if (viewer.region && s.region !== viewer.region) {
    viewer.setRegion(null);
    renderRegions();
  }
  if (topicOn) collapseTopic();
  // inner structures would be hidden: make the covering layers see-through
  if (s.layer === "organ" || s.layer === "brain") {
    for (const l of ["skin", "muscle"]) if (viewer.state[l] === "on") viewer.state[l] = "ghost";
    renderLayers();
  }
  if (viewer.state[s.layer] === "off") {
    viewer.state[s.layer] = "on";
    renderLayers();
  }
  viewer.select(id);
  showInfo(id);
  if (fly) viewer.focus(id);
  setHash(s.slug);
}

// ---------- deep links: #median-nerve ----------
// Each structure has its own indexable page at /a/<slug>/; the app keeps the address bar in step.
function setHash(slug) {
  if (topicOn) return; // keep the topic's own URL
  const path = slug === "daily" ? "/#daily" : slug ? `/a/${slug}/` : "/";
  if (location.pathname + location.hash !== path) history.replaceState(null, "", path);
}
function openFromHash() {
  const slug = decodeURIComponent(location.hash.slice(1)) || window.__START || "";
  window.__START = "";
  if (!slug || !data) return;
  if (slug === "daily") return startQuiz("mixed", true);
  const s = data.structures.find((x) => x.slug === slug);
  if (s) selectStructure(s.id, true);
}
addEventListener("hashchange", openFromHash);

// ---------- search ----------
let hits = [], cursor = -1;
function runSearch() {
  const q = $("search").value.trim().toLowerCase();
  const ul = $("results");
  if (!data) return;
  if (!q) {
    // empty box: suggest popular topics
    const POPULAR = ["brachial-plexus", "cranial-nerves", "wrist-drop", "carpal-tunnel-syndrome", "circle-of-willis", "im-injection-sites"];
    hits = POPULAR.map((sl) => topics.find((tp) => tp.s === sl)).filter(Boolean).map((tp) => ({ topic: tp, name: getLang() === "bn" && tp.b ? tp.b : tp.n }));
    cursor = -1;
    if (!hits.length) return (ul.hidden = true);
    ul.innerHTML = `<li class="muted small">${t().popular}</li>` + hits.map((h, i) => `<li role="option" data-i="${i}" class="is-topic"><span>${esc(h.name)}</span><small>${t().topicsShort}</small></li>`).join("");
    ul.hidden = false;
    return;
  }
  const words = q.split(/\s+/);
  const th = topics
    .filter((tp) => words.every((w) => (tp.n + " " + tp.b + " " + tp.s.replace(/-/g, " ")).toLowerCase().includes(w)))
    .slice(0, 3)
    .map((tp) => ({ topic: tp, name: getLang() === "bn" && tp.b ? tp.b : tp.n }));
  hits = data.structures
    .filter((s) => s.layer !== "context" && fitsSex(s) && (s.layer !== "skin" || q.length > 2))
    .map((s) => ({ s, n: s.name.toLowerCase(), l: lay[s.id] ? lay[s.id][0].toLowerCase() : "" }))
    .filter(({ n, l }) => words.every((w) => n.includes(w) || l.includes(w)))
    .map((x) => (x.l && words.every((w) => x.l.includes(w)) ? { ...x, n: x.l } : x))
    .sort((a, b) => (a.n.startsWith(q) ? 0 : 1) - (b.n.startsWith(q) ? 0 : 1) || a.n.length - b.n.length)
    .slice(0, 12 - th.length)
    .map((x) => x.s);
  hits = [...th, ...hits];
  cursor = hits.length ? 0 : -1;
  ul.innerHTML = hits.length
    ? hits.map((s, i) => `<li role="option" data-i="${i}" aria-selected="${i === cursor}"${s.topic ? ' class="is-topic"' : ""}><span>${esc(s.topic ? s.name : nm(s))}${!s.topic && nm(s) !== s.name ? ` <small>${esc(s.name)}</small>` : ""}</span><small>${s.topic ? t().topicsShort : t().layers[s.layer]}</small></li>`).join("")
    : `<li class="muted">${t().noResults}</li>`;
  ul.hidden = false;
}
function choose(i) {
  const s = hits[i];
  if (!s) return;
  $("results").hidden = true;
  $("search").value = "";
  $("search").blur();
  if (s.topic) return (location.href = `/${s.topic.s}/`);
  selectStructure(s.id, true);
}
$("search").addEventListener("input", runSearch);
// screen readers: keep the combobox state in step with the list
new MutationObserver(() => $("search").setAttribute("aria-expanded", String(!$("results").hidden))).observe($("results"), { attributes: true, attributeFilter: ["hidden"] });
$("search").addEventListener("focus", () => { ensureLay(); runSearch(); });
$("search").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    cursor = Math.max(0, Math.min(hits.length - 1, cursor + (e.key === "ArrowDown" ? 1 : -1)));
    const opts = [...$("results").querySelectorAll("li[data-i]")];
    opts.forEach((li) => {
      const on = +li.dataset.i === cursor;
      li.setAttribute("aria-selected", on);
      li.id = on ? "opt-active" : "";
      if (on) li.scrollIntoView({ block: "nearest" });
    });
    $("search").setAttribute("aria-activedescendant", cursor >= 0 ? "opt-active" : "");
  } else if (e.key === "Enter") choose(cursor);
  else if (e.key === "Escape") $("results").hidden = true;
});
$("results").addEventListener("pointerdown", (e) => {
  const li = e.target.closest("li[data-i]");
  if (li) {
    e.preventDefault();
    choose(+li.dataset.i);
  }
});
$("search").addEventListener("blur", () => setTimeout(() => ($("results").hidden = true), 150));

// ---------- floating label while a structure is selected ----------
viewer.onFrame = () => {
  const tag = $("tag");
  const id = mode === "explore" ? viewer.selected : null;
  if (id == null) return (tag.hidden = true);
  const p = viewer.screenPos(id);
  if (!p || p.behind) return (tag.hidden = true);
  tag.textContent = nm(viewer.byId.get(id).s);
  tag.style.left = p.x + "px";
  tag.style.top = p.y + "px";
  tag.hidden = false;
};

// ---------- hover (desktop) ----------
let hoverId = null, hoverX = 0, hoverY = 0;
viewer.onHover = (id, x, y) => {
  hoverId = mode === "explore" && id != null && id !== viewer.selected ? id : null;
  hoverX = x;
  hoverY = y;
  const h = $("hover");
  if (hoverId == null) return (h.hidden = true);
  h.textContent = nm(viewer.byId.get(hoverId).s);
  h.style.left = x + "px";
  h.style.top = y + "px";
  h.hidden = false;
};
$("view").style.cursor = "grab";

// ---------- taps ----------
viewer.onPick = (id) => {
  if (mode === "quiz") return quizTap(id);
  selectStructure(id);
};

// ---------- modes ----------
function setMode(m) {
  const prev = mode;
  mode = m;
  if (m === "quiz") leaveTopic();
  $("tab-explore").setAttribute("aria-selected", m === "explore");
  $("tab-quiz").setAttribute("aria-selected", m === "quiz");
  $("tab-explore").tabIndex = m === "explore" ? 0 : -1; // roving tabindex: Tab reaches only the active tab
  $("tab-quiz").tabIndex = m === "quiz" ? 0 : -1;
  $("explore-ui").hidden = m !== "explore";
  $("quiz-ui").hidden = m !== "quiz";
  hideInfo();
  viewer.isolated = null;
  viewer.select(null);
  if (m === "quiz") {
    stopTimer();
    round = null;
    if (prev !== "quiz") lastExploreLayers = { ...viewer.state };
    showSetup();
  } else {
    stopTimer();
    round = null;
    viewer.setFocusSet(null);
    viewer.showXray(null);
    viewer.applyLayers({});
    if (lastExploreLayers) setLayers(lastExploreLayers);
    setHash("");
  }
  viewer.invalidate();
}
$("tab-explore").onclick = () => setMode("explore");
$("tab-quiz").onclick = () => setMode("quiz");
// keyboard: arrow keys move between the two tabs (ARIA tabs pattern)
for (const id of ["tab-explore", "tab-quiz"]) {
  $(id).addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = id === "tab-explore" ? "tab-quiz" : "tab-explore";
    $(next).focus();
    setMode(next === "tab-quiz" ? "quiz" : "explore");
  });
}

// ---------- quiz ----------
let round = null, topic = "mixed", timer = null, left = 0, tries = 0, answered = false;

function renderTopics() {
  const box = $("topics");
  box.innerHTML = "";
  for (const k of ["mixed", "supply", "bone", "muscle", "nerve", "vessel", "organ"]) {
    if (k === "supply" && isSimple()) continue;
    const b = document.createElement("button");
    b.textContent = t().topics[k];
    b.setAttribute("aria-pressed", k === topic);
    b.onclick = () => {
      topic = k;
      renderTopics();
    };
    box.append(b);
  }
}
const QKINDS = ["find", "name", "exam"]; // tap it, spotter (pick the name), timed spotter exam
let qkind = localStorage.getItem("qkind") || "find";
if (!QKINDS.includes(qkind)) qkind = "find";
function renderQKind() {
  for (const k of QKINDS) {
    $("qm-" + k).setAttribute("aria-checked", qkind === k);
    $("qm-" + k).tabIndex = qkind === k ? 0 : -1;
  }
}
$("qmode").addEventListener("keydown", (e) => {
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const k = QKINDS[(QKINDS.indexOf(qkind) + d + QKINDS.length) % QKINDS.length];
  $("qm-" + k).click();
  $("qm-" + k).focus();
});
for (const k of QKINDS) $("qm-" + k).onclick = () => {
  qkind = k;
  localStorage.setItem("qkind", k);
  renderQKind();
};
function renderReview() {
  const n = data ? getMissed().filter((x) => byName.has(x)).length : 0;
  $("btn-review").hidden = !n;
  $("btn-review").textContent = t().reviewBtn(n);
}
$("btn-review").onclick = () => startQuiz("review", false);
function showSetup() {
  viewer.setFocusSet(null);
  viewer.showXray(null);
  viewer.applyLayers({});
  renderQKind();
  renderReview();
  $("quiz-setup").hidden = false;
  $("quiz-play").hidden = true;
  $("quiz-end").hidden = true;
  $("layers").hidden = false;
}
$("btn-daily").onclick = () => startQuiz("mixed", true);
$("btn-practice").onclick = () => startQuiz(topic, false);
$("btn-again").onclick = () => showSetup();

let startToken = 0;
async function startQuiz(tp, daily) {
  if (!data) return toast(t().loading);
  if (isSimple()) await ensureLay();
  if (mode !== "quiz") setMode("quiz");
  const token = ++startToken;
  if ((daily || tp === "review") && viewer.region) {
    // the daily round is the same for everyone, over the whole body
    viewer.setRegion(null);
    renderRegions();
  }
  leaveTopic();
  // Built from every structure (so the daily round is the same for everyone), then the layers it needs are loaded.
  // Simple level: only structures that have an everyday name
  // (the daily round stays identical for everyone, so it always uses the full list)
  const simple = isSimple() && !daily;
  const body = data.structures.filter(fitsSex); // only what this body has
  const pool = simple && Object.keys(lay).length ? body.filter((s) => lay[s.id]) : body;
  const exam = qkind === "exam" && !daily && tp !== "review";
  const r = tp === "review" ? makeReview(body)
    : makeRound(pool, simple && tp === "supply" ? "mixed" : tp, daily, !daily && !simple && $("hard").checked, daily ? null : viewer.region, simple, exam ? EXAM_N : ROUND);
  if (!r.questions.length) return showSetup();
  if ((qkind === "name" || qkind === "exam") && !daily) toSpotter(r, pool, nm, body);
  r.exam = exam;
  const need = new Set();
  for (const q of r.questions) {
    need.add(q.s.layer);
    for (const id of q.answers) need.add(data.structures[id].layer);
  }
  if ([...need].some((l) => !loaded.has(l))) toast(t().loadingLayer);
  await Promise.all([...need].map((l) => ensureLayer(l)));
  if (token !== startToken || mode !== "quiz") return; // left or restarted while loading
  r.questions = r.questions.filter((q) => viewer.byId.has(q.s.id) && q.answers.every((id) => viewer.byId.has(id)));
  if (r.spotter) for (const q of r.questions) q.options = q.options.filter((id) => viewer.byId.has(id) || q.answers.includes(id) || id === q.s.id);
  if (!r.questions.length) return showSetup();
  round = r;
  $("quiz-setup").hidden = true;
  $("quiz-end").hidden = true;
  $("quiz-play").hidden = false;
  $("layers").hidden = true;
  if (daily) setHash("daily");
  renderQuestion(true);
}

// Feedback is stored as a function so it can be re-rendered when the language changes.
let fbFn = null;
function setFb(fn, cls) {
  fbFn = fn;
  $("q-feedback").textContent = fn ? fn() : "";
  $("q-feedback").className = "feedback " + cls;
}
function current() {
  return round.questions[round.index];
}
/** Nerve-supply questions show the muscle in colour as the clue. */
function baseMarks() {
  const q = current();
  return q && q.type === "supply" ? { [q.s.id]: "hint" } : {};
}
function renderQuestion(fresh) {
  const q = current();
  const s = q.s;
  $("q-count").textContent = `${round.exam ? t().station : t().q} ${round.index + 1}/${round.questions.length}`;
  $("q-score").textContent = round.exam ? "" : `✓ ${round.correct}`;
  $("q-prompt").textContent = q.type === "name" ? t().promptName
    : q.type === "supply" ? (q.mcq ? t().promptSupplyName(nm(s)) : t().promptSupply(nm(s))) : t().prompt(nm(s));
  renderOptions(q, fresh);
  if (!fresh) return;
  setFb(null, "");
  $("btn-next").hidden = true;
  $("btn-skip").hidden = false;
  tries = 0;
  answered = false;
  for (const [l, m] of Object.entries(layersFor(q))) viewer.state[l] = m;
  viewer.showXray(null);
  viewer.applyLayers(baseMarks());
  // frame the body region the question is about (the whole body is too far away for small parts)
  viewer.computeHome(q.s.region);
  viewer.setFocusSet(q.type === "name" ? [s.id] : null);
  if (q.type === "name") {
    // spotter: light the structure up (the rest see-through) and bring it into view
    viewer.applyLayers({ [s.id]: "hi" });
    viewer.showXray(s.id);
    viewer.resetView(false);
    viewer.focus(s.id);
  } else if (q.mcq) {
    viewer.resetView(false);
    viewer.focus(s.id); // nerve-supply spotter: show the muscle up close
  } else viewer.resetView();
  startTimer();
}
function startTimer() {
  stopTimer();
  left = round.exam ? EXAM_SECONDS : SECONDS;
  tick();
  timer = setInterval(() => {
    left--;
    tick();
    if (left <= 0) finishQuestion(false, () => t().timeUp);
  }, 1000);
}
function tick() {
  $("q-time").textContent = `⏱ ${left}s`;
  $("q-time").classList.toggle("low", left <= (round && round.exam ? 10 : 5));
}
function stopTimer() {
  clearInterval(timer);
  timer = null;
}
function renderOptions(q, fresh) {
  const box = $("q-options");
  box.hidden = !q.mcq;
  if (!q.mcq) return (box.innerHTML = "");
  if (!fresh && box.childElementCount) return; // keep marks when only the language changed
  box.innerHTML = "";
  q.options.forEach((id, i) => {
    const b = document.createElement("button");
    b.dataset.id = id;
    b.innerHTML = `<kbd>${i + 1}</kbd>`;
    b.append(nm(data.structures[id]));
    b.onclick = () => chooseOption(id);
    box.append(b);
  });
}
function chooseOption(id) {
  if (!round || answered) return;
  const q = current();
  const ok = q.answers.includes(id) || (q.type === "name" && id === q.s.id);
  q.said = id;
  if (round.exam) {
    // exam: no right/wrong until the end, just show what was picked
    for (const b of $("q-options").children) if (+b.dataset.id === id) b.classList.add("picked");
  } else for (const b of $("q-options").children) if (+b.dataset.id === id && !ok) b.classList.add("bad");
  finishQuestion(ok, () => (ok ? t().correct : t().reveal));
}
// keys 1-4 answer a spotter question
addEventListener("keydown", (e) => {
  if (mode !== "quiz" || !round || answered || $("quiz-play").hidden) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const q = current();
  const n = +e.key;
  if (q && q.mcq && n >= 1 && n <= q.options.length && !e.target.closest("input")) chooseOption(q.options[n - 1]);
});
function quizTap(id) {
  if (!round || answered || $("quiz-play").hidden || id == null) return;
  if (current().mcq) return; // spotter questions are answered with the buttons
  const q = current();
  if (q.answers.includes(id)) return finishQuestion(true, () => t().correct);
  tries++;
  const wrong = viewer.byId.get(id).s;
  viewer.applyLayers({ ...baseMarks(), [id]: "bad" });
  const msg = () => (q.type === "supply" ? t().wrongSupply(wrong.name) : t().wrong(wrong.name));
  if (tries >= TRIES) return finishQuestion(false, () => msg().split(".")[0] + ". " + t().reveal);
  setFb(msg, "bad");
  setTimeout(() => round && !answered && viewer.applyLayers(baseMarks()), 900);
}
function finishQuestion(ok, msg) {
  if (answered) return;
  answered = true;
  stopTimer();
  const q = current();
  if (ok) round.correct++;
  if (q.type !== "supply") noteResult(q.s.name, ok);
  // the structure a result line shows again at the end (for nerve supply: the nerve)
  const showId = q.type === "supply" ? q.answers[0] : q.s.id;
  const said = q.said != null ? nm(data.structures[q.said]) : null;
  if (round.exam) {
    round.results.push({ name: q.type === "supply" ? `${nm(q.s)} → ${q.answers.map((a) => nm(viewer.byId.get(a).s)).join(", ")}` : nm(q.s), ok, id: showId, said });
    for (const b of $("q-options").children) b.disabled = true;
    const r = round;
    setTimeout(() => {
      if (round !== r || mode !== "quiz") return;
      nextQuestion();
    }, q.said != null ? 350 : 0);
    return;
  }
  for (const b of $("q-options").children) {
    const bid = +b.dataset.id;
    b.disabled = true;
    if (q.answers.includes(bid) || (q.type === "name" && bid === q.s.id)) b.classList.add("ok");
  }
  round.results.push({ name: q.type === "supply" ? `${nm(q.s)} → ${q.answers.map((a) => nm(viewer.byId.get(a).s)).join(", ")}` : nm(q.s), ok, id: showId, said });
  const marks = { ...baseMarks() };
  for (const a of q.answers) marks[a] = "ok";
  viewer.applyLayers(marks);
  viewer.showXray(q.answers[0]);
  if (!ok && q.type !== "supply") viewer.focus(q.s.id);
  const names = q.answers.map((x) => nm(viewer.byId.get(x).s)).join(" / ");
  setFb(() => (ok ? `${msg()} ${names}` : `${msg()} → ${names}`), ok ? "ok" : "bad");
  $("q-score").textContent = `✓ ${round.correct}`;
  $("btn-skip").hidden = true;
  $("btn-next").hidden = false;
  $("btn-next").focus();
}
$("btn-skip").onclick = () => finishQuestion(false, () => t().reveal);
function nextQuestion() {
  round.index++;
  if (round.index >= round.questions.length) return endRound();
  renderQuestion(true);
}
$("btn-next").onclick = nextQuestion;
function endRound() {
  stopTimer();
  const key = bestKey(round);
  const best = Math.max(+(localStorage.getItem(key) || 0), round.correct);
  localStorage.setItem(key, best);
  $("quiz-play").hidden = true;
  $("quiz-end").hidden = false;
  $("end-score").textContent = t().score(round.correct, round.questions.length);
  $("end-best").textContent = t().best(`${best}/${round.topic === "review" || round.exam ? round.questions.length : ROUND}`);
  $("end-list").innerHTML = round.results.map((r, i) => `<li class="${r.ok ? "ok" : "bad"}"><button class="linkish" data-i="${i}">${r.ok ? "✓" : "✗"} ${esc(r.name)}</button>${!r.ok && round.exam ? ` <small>${esc(r.said ? t().examSaid(r.said) : t().examNone)}</small>` : ""}</li>`).join("");
  $("end-tip").hidden = !round.results.length;
  viewer.setFocusSet(null);
  viewer.applyLayers({});
  viewer.showXray(null);
  viewer.computeHome(viewer.region);
}
// tap a result line to see that structure again
$("end-list").onclick = (e) => {
  const b = e.target.closest("button[data-i]");
  if (!b || !round) return;
  const r = round.results[+b.dataset.i];
  const s = data.structures[r.id];
  for (const [l, m] of Object.entries(layersFor({ type: "find", s }))) viewer.state[l] = m;
  viewer.setFocusSet(null);
  viewer.applyLayers({ [r.id]: r.ok ? "ok" : "hi" });
  viewer.showXray(r.id);
  viewer.computeHome(s.region);
  viewer.resetView(false);
  viewer.focus(r.id);
  for (const x of $("end-list").querySelectorAll("button")) x.toggleAttribute("aria-current", x === b);
};
$("btn-share").onclick = async () => {
  const topicName = t().topics[round.daily ? "mixed" : round.topic].toLowerCase();
  const text = t().shareText(round.correct, round.questions.length, topicName);
  const url = location.origin + location.pathname + (round.daily ? "#daily" : "");
  try {
    if (navigator.share) await navigator.share({ text, url });
    else {
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast(t().copied);
    }
  } catch {}
};
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (el.hidden = true), 1800);
}

// ---------- clinical / exam topics ----------
let topics = [];
const topicsOf = new Map(); // structure id -> topics that show it
let topicOn = null;
const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
fetch("/data/topics.json")
  .then((r) => r.json())
  .then((list) => {
    topics = list;
    for (const tp of list) for (const id of tp.i || []) (topicsOf.get(id) || topicsOf.set(id, []).get(id)).push(tp);
    if (viewer.selected != null) showInfo(viewer.selected);
  })
  .catch(() => {});

let topicSaved = null; // layer states before the topic view, restored when leaving it
// distinct, colour-blind-friendlier colours for highlighted sibling parts (segments, lobes…)
const PART_COLORS = [0x18c29c, 0xf59e0b, 0x3b82f6, 0xec4899, 0x8b5cf6, 0x84cc16, 0xf97316, 0x92400e, 0xeab308, 0x6366f1];
async function openTopic(T) {
  topicOn = T;
  // a whole organ shown as context would sit on top of its own highlighted parts: leave it out
  const parentOf = (id) => (data.structures[id].group || [])[0];
  const parents = new Set([...T.hi, ...T.bad].map(parentOf));
  T = { ...T, ctx: T.ctx.filter((id) => !parents.has(data.structures[id].name)) };
  topicOn = T;
  const ids = [...T.hi, ...T.bad, ...T.ctx];
  const need = new Set(ids.map((id) => data.structures[id].layer));
  await Promise.all([...need].map((l) => ensureLayer(l)));
  if (topicOn !== T || mode !== "explore") return; // left while loading
  topicSaved ||= { ...viewer.state };
  for (const l of LAYERS) viewer.state[l] = "off";
  viewer.state.bone = "on";
  if (["muscle", "nerve", "artery", "vein"].some((l) => need.has(l))) viewer.state.muscle = "on";
  if (need.has("organ")) viewer.state.organ = "on";
  if (need.has("brain")) viewer.state.brain = "on";
  const marks = {};
  for (const id of T.hi) marks[id] = "hi";
  for (const id of T.bad) marks[id] = "bad";
  // 3+ highlighted parts of the same parent: give each its own colour, matched in the names list
  const sib = new Map();
  for (const id of T.hi) (sib.get(parentOf(id)) || sib.set(parentOf(id), []).get(parentOf(id))).push(id);
  for (const list of sib.values()) {
    if (list.length < 3) continue;
    list.forEach((id, i) => {
      const c = PART_COLORS[i % PART_COLORS.length];
      marks[id] = c;
      document.querySelectorAll(`.topic [data-sel="${id}"]`).forEach((a) => a.style.setProperty("--c", "#" + c.toString(16).padStart(6, "0")));
    });
  }
  viewer.setRegion(T.region || null);
  renderRegions();
  viewer.setFocusSet(ids);
  viewer.applyLayers(marks);
  viewer.showXray(T.hi.filter((id) => data.structures[id].parts.some((p) => p.kind === "tube")));
  viewer.computeHome(T.region || null);
  viewer.resetView(false);
  viewer.fitIds([...T.hi, ...T.bad].length ? [...T.hi, ...T.bad] : ids);
  renderLayers();
}
function leaveTopic() {
  if (!topicOn) return;
  topicOn = null;
  if (topicSaved) {
    Object.assign(viewer.state, topicSaved);
    topicSaved = null;
    viewer.setRegion(null);
    renderRegions();
    renderLayers();
  }
  viewer.setFocusSet(null);
  viewer.applyLayers({});
  viewer.showXray(null);
  if ($("topic")) $("topic").hidden = true;
  document.body.classList.remove("has-topic");
}
function collapseTopic() {
  $("topic")?.classList.remove("open");
}
if ($("topic")) {
  const art = $("topic");
  document.body.classList.add("has-topic");
  $("topic-toggle").onclick = () => art.classList.toggle("open");
  art.querySelector(".lead").onclick = () => art.classList.add("open");
  // names in the article: show the structure in 3D without leaving the page
  art.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-sel]");
    if (!a || !data) return;
    e.preventDefault();
    const id = +a.dataset.sel;
    viewer.selected = id;
    viewer.paint();
    viewer.focus(id);
    collapseTopic();
  });
}

// ---------- boot: load in stages so the body appears fast ----------
const loaded = new Set();
const loading = new Map();
const layerTier = new Map(); // layer -> tier its batch was built from
let tubeList = []; // nerves and vessels (centre-lines kept, so tubes can be rebuilt at another quality)
function addTubes() {
  const byLayer = {};
  for (const s of tubeList) if (fitsSex(s)) (byLayer[s.layer] ||= []).push(s);
  for (const [l, list] of Object.entries(byLayer)) { viewer.removeBatches(l, "tube"); viewer.addBatch(list, "tube", l); }
  return byLayer;
}
/** Load one layer (meshes) on demand; returns when its batch is on screen. */
function ensureLayer(layer) {
  if (!data || loaded.has(layer)) return Promise.resolve();
  if (!loading.has(layer)) {
    const tier = tierOf(quality());
    loading.set(layer, loadLayer("/data", data, layer, tier, sex).then((got) => {
      performance.mark(`decoded:${layer}`);
      viewer.addBatch(got, "mesh", layer);
      layerTier.set(layer, tier);
      performance.mark(`built:${layer}`);
      loaded.add(layer);
      loading.delete(layer);
      renderLayers();
    }).catch((e) => {
      console.error(e);
      loading.delete(layer);
      renderLayers();
      toast(t().loadFail);
      if (swReg && swReg.waiting) offerUpdate(swReg.waiting);
    }));
    renderLayers();
  }
  return loading.get(layer);
}
viewer.setQuality(quality());
applyTheme();
applyLang();
loadManifest("/data")
  .then(async (m) => {
    data = m;
    renderQuality();
    for (const s of m.structures) {
      byName.set(s.name, s);
      for (const n of s.nerves || []) (suppliedBy.get(n) || suppliedBy.set(n, []).get(n)).push(s);
    }
    for (const s of m.structures) if (s.sex) for (const p of s.parts) if (p.kind === "mesh") sexedLayers.add(s.layer);
    renderRegions();
    // 1) skeleton first: the body shape appears quickly
    await ensureLayer("bone");
    viewer.computeHome();
    viewer.resetView(false);
    $("loading").hidden = true;
    // 2) muscles, then nerves and vessels (one file)
    await ensureLayer("muscle");
    tubeList = await loadTubes("/data", m);
    performance.mark("decoded:tubes");
    const byLayer = addTubes();
    performance.mark("built:tubes");
    for (const l of Object.keys(byLayer)) if (!m.files.includes(l)) loaded.add(l);
    // a few large vessels (pulmonary trunk, sinuses...) are meshes, not tubes: small files
    await Promise.all(["artery", "vein"].map((l) => ensureLayer(l)));
    renderLayers();
    if (mode === "explore") {
      if (window.__TOPIC) await openTopic(window.__TOPIC);
      else openFromHash();
    }
    // Organs, brain and skin load only when needed (region, search, layer chip or topic): keeps phones light.
  })
  .catch((e) => {
    console.error(e);
    $("loading").hidden = false;
    $("loading").querySelector("[data-i18n]").textContent = t().loadFail;
    $("loading").querySelector(".spin").hidden = true;
    if (swReg && swReg.waiting) offerUpdate(swReg.waiting); // a newer version may fix it
  });

// ---------- updates: the user decides (app rulebook) ----------
let swReg = null;
async function notes() {
  try {
    const list = await fetch("/changelog.json", { cache: "no-store" }).then((r) => r.json());
    return list[0];
  } catch {
    return null;
  }
}
async function offerUpdate(worker) {
  const n = await notes();
  $("upd-title").textContent = t().updTitle(n ? n.version : "");
  $("upd-notes").innerHTML = (n ? n.notes[getLang()] || n.notes.en : []).map((x) => `<li>${esc(x)}</li>`).join("");
  $("upd-yes").textContent = t().updYes;
  $("upd-later").textContent = t().updLater;
  $("update").hidden = false;
  $("upd-yes").onclick = () => {
    $("update").hidden = true;
    navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
    worker.postMessage("SKIP_WAITING");
  };
  $("upd-later").onclick = () => ($("update").hidden = true);
}
function watchWorker(reg) {
  if (reg.waiting && navigator.serviceWorker.controller) return offerUpdate(reg.waiting);
  reg.addEventListener("updatefound", () => {
    const w = reg.installing;
    w.addEventListener("statechange", () => {
      if (w.state !== "installed") return;
      if (navigator.serviceWorker.controller) offerUpdate(w);
      else toast(t().offlineReady);
    });
  });
}
$("btn-check").onclick = async () => {
  if (!swReg) return toast(t().upToDate);
  if (swReg.waiting) return offerUpdate(swReg.waiting); // chosen "Later" before: offer it again
  await swReg.update().catch(() => {});
  setTimeout(() => {
    if (swReg.waiting) offerUpdate(swReg.waiting);
    else if (!swReg.installing) toast(t().upToDate);
  }, 1500);
};
// No automatic background checks: the browser only looks for a new version when the page is opened,
// and nothing is applied until the user taps Update.
// ---------- install as an app (PWA): a small card, at most once a day, never once installed ----------
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let installEvt = null;
function showInstall(force = false) {
  if (isStandalone() || localStorage.getItem("installed")) return;
  if (!installEvt && !isIOS) return;
  const day = new Date().toDateString();
  if (!force && localStorage.getItem("installAsk") === day) return;
  localStorage.setItem("installAsk", day);
  const s = t();
  $("install-msg").textContent = installEvt ? s.installMsg : s.installIos;
  $("install-go").textContent = s.installGo;
  $("install-go").hidden = !installEvt;
  $("install").hidden = false;
  clearTimeout(showInstall.timer);
  showInstall.timer = setTimeout(hideInstall, 15000);
}
function hideInstall() { $("install").hidden = true; }
async function doInstall() {
  hideInstall();
  if (!installEvt) return showInstall(true); // iPhone/iPad: show the Share > Add to Home Screen hint
  installEvt.prompt();
  const { outcome } = await installEvt.userChoice;
  installEvt = null;
  $("btn-install").hidden = true;
  if (outcome === "accepted") localStorage.setItem("installed", "1");
}
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvt = e;
  $("btn-install").hidden = false;
  setTimeout(showInstall, 20000); // after the visitor has had a look around
});
addEventListener("appinstalled", () => { localStorage.setItem("installed", "1"); hideInstall(); $("btn-install").hidden = true; });
$("install-go").onclick = doInstall;
$("install-x").onclick = hideInstall;
$("btn-install").onclick = () => { closeMenu(); doInstall(); };
if (isIOS && !isStandalone() && !localStorage.getItem("installed")) { $("btn-install").hidden = false; setTimeout(showInstall, 20000); }

if ("serviceWorker" in navigator && !__DEV__) {
  navigator.serviceWorker.register("/sw.js").then((reg) => {
    swReg = reg;
    watchWorker(reg);
  });
}
