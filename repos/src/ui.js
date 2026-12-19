// Tapatomy "Open medical repos": the landing/directory page and one page per repo.
// build.mjs pre-renders every page (for search engines and no-JS readers); this script replaces it with the live UI.
// The page tells us what it is: <body data-page="home|repo" data-repo="<id>" data-lang="<lang for /repos/<lang>/>">.
import { LANGS, CATS, REUSE, REUSE_ORDER, UI, tr } from "./strings.js";
import { printSignature } from "../../src/signature.js";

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

// ---------- language: a /repos/<lang>/ page sets it; otherwise Tapatomy's saved "lang", then the browser's
const page = document.body.dataset;
const pickLang = () => {
  if (LANGS[page.lang]) return page.lang;
  const saved = localStorage.getItem("lang");
  if (LANGS[saved]) return saved;
  for (const l of navigator.languages || [navigator.language || ""]) { const c = String(l).toLowerCase().slice(0, 2); if (LANGS[c]) return c; }
  return "en";
};
let lang = pickLang();
if (page.lang) localStorage.setItem("lang", lang);
const T = (o, vars) => tr(o, lang, vars);
const BN = "০১২৩৪৫৬৭৮৯";
const num = (n) => {
  const s = Number(n).toLocaleString(lang === "bn" ? "en-IN" : lang);
  return lang === "bn" ? s.replace(/[0-9]/g, (d) => BN[d]) : s;
};
const date = (iso) => {
  if (!iso) return "–";
  try { return new Date(iso + "T00:00:00Z").toLocaleDateString(lang === "bn" ? "bn-BD" : lang, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }); } catch { return iso; }
};

// ---------- theme (Tapatomy's "theme" key; System is the default)
const THEMES = ["system", "dark", "light"];
const THEME_ICON = { system: "◐", dark: "☾", light: "☀" };
function applyTheme(tn) {
  document.documentElement.dataset.theme = tn;
  const b = $("#btn-theme");
  if (b) { b.textContent = THEME_ICON[tn]; b.title = `${T(UI.theme)}: ${tn}`; }
}

// ---------- data
let REPOS = [];
const byId = new Map();
const badge = (r) => h("span", { class: `badge ${REUSE[r.reuse].tone}`, title: T(REUSE[r.reuse].means) }, T(REUSE[r.reuse].label));
const repoUrl = (r) => `/repos/r/${r.id}/`;

// ---------- shell
function header(isRepo) {
  return h("header", { class: "top" },
    h("a", { class: "brand", href: "/", "aria-label": "Tapatomy home" }, h("span", { class: "dot" }), h("span", { class: "name" }, "Tapatomy")),
    h("a", { class: "crumb", href: lang === "en" ? "/repos/" : `/repos/${lang}/` }, isRepo ? "← " + T(UI.all) : T(UI.section)),
    h("span", { class: "spacer" }),
    h("select", { class: "chip", id: "sel-lang", "aria-label": T(UI.language), onchange: (e) => {
      lang = e.target.value; localStorage.setItem("lang", lang);
      // a language landing page moves to its own URL; a repo page re-renders in place
      if (page.page === "home") location.href = lang === "en" ? "/repos/" + location.search : `/repos/${lang}/` + location.search;
      else render();
    } }, Object.entries(LANGS).map(([k, name]) => h("option", { value: k, selected: k === lang }, name))),
    h("button", { class: "chip", id: "btn-theme", "aria-label": T(UI.theme), onclick: () => {
      const cur = localStorage.getItem("theme") || "system";
      const next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
      localStorage.setItem("theme", next); applyTheme(next);
    } }, "◐"));
}
function footer() {
  return h("footer", { class: "foot" },
    h("p", { class: "muted small" }, T(UI.disclaimer)),
    T(UI.enOnly) ? h("p", { class: "muted small" }, T(UI.enOnly), " ", T(UI.machine)) : null,
    h("p", { class: "links small" },
      h("a", { href: "/" }, "Tapatomy 3D"),
      h("a", { href: "/topics/" }, T(UI.topics)),
      h("a", { href: "/calc/" }, T(UI.calcs)),
      h("a", { href: "https://github.com/saikatnjm/tapatomy" }, "⭐ Star on GitHub"),
      h("a", { href: "https://buymeacoffee.com/njmsaikat" }, "☕ Buy me a coffee")));
}

// ---------- directory (landing) page. Filters live in the URL so a filtered view can be shared.
const state = { q: "", cat: "", reuse: "", sort: "stars", live: false, used: false };
function readQuery() {
  const p = new URLSearchParams(location.search);
  state.q = p.get("q") || "";
  state.cat = CATS[p.get("cat")] ? p.get("cat") : "";
  state.reuse = REUSE[p.get("reuse")] ? p.get("reuse") : "";
  state.sort = ["stars", "recent", "name"].includes(p.get("sort")) ? p.get("sort") : "stars";
  state.live = p.get("live") === "1";
  state.used = p.get("used") === "1";
}
function writeQuery() {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.cat) p.set("cat", state.cat);
  if (state.reuse) p.set("reuse", state.reuse);
  if (state.sort !== "stars") p.set("sort", state.sort);
  if (state.live) p.set("live", "1");
  if (state.used) p.set("used", "1");
  const qs = p.toString();
  history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
}
const haystack = (r) => `${r.repo} ${r.about} ${r.format} ${r.lic} ${r.note} ${CATS[r.cat].en} ${T(CATS[r.cat])}`.toLowerCase();
function filtered() {
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  const out = REPOS.filter((r) => (!state.cat || r.cat === state.cat) && (!state.reuse || r.reuse === state.reuse) &&
    (!state.live || !r.archived) && (!state.used || r.used) && words.every((w) => r._hay.includes(w)));
  if (state.sort === "recent") out.sort((a, b) => b.pushed.localeCompare(a.pushed));
  else if (state.sort === "name") out.sort((a, b) => a.repo.localeCompare(b.repo));
  else if (words.length) {
    // with a search, repos whose own name or description has the words come before topic-only matches
    const score = (r) => { const t = `${r.repo} ${r.about}`.toLowerCase(); return words.filter((w) => t.includes(w)).length; };
    out.sort((a, b) => score(b) - score(a) || b.stars - a.stars);
  }
  return out; // otherwise REPOS is already sorted by stars
}
function card(r) {
  const [owner, name] = r.repo.split("/");
  return h("a", { class: "card repo", href: repoUrl(r) },
    h("span", { class: "rname" }, h("span", { class: "owner" }, owner + "/"), h("b", {}, name)),
    h("span", { class: "about", lang: "en" }, r.about),
    h("span", { class: "meta" }, badge(r), r.used ? h("span", { class: "badge used" }, "✓ " + T(UI.usedBadge)) : null, r.stars ? h("span", { class: "muted" }, `★ ${num(r.stars)}`) : null, h("span", { class: "muted" }, CATS[r.cat].icon + " " + T(CATS[r.cat])),
      r.archived ? h("span", { class: "badge info" }, "archived") : null));
}

function renderHome(main) {
  const cats = Object.keys(CATS).filter((k) => REPOS.some((r) => r.cat === k));
  const free = REPOS.filter((r) => r.reuse === "OK").length;
  const list = h("div", { class: "cards", id: "list" });
  const count = h("p", { class: "muted small", id: "count", "aria-live": "polite" });
  update = () => {
    writeQuery();
    const rows = filtered();
    count.textContent = T(UI.shown, { n: num(rows.length) });
    list.replaceChildren(...(rows.length ? rows.map(card) : [h("p", { class: "muted" }, T(UI.none))]));
    for (const b of main.querySelectorAll(".tile")) b.setAttribute("aria-pressed", String(b.dataset.cat === state.cat));
    for (const b of main.querySelectorAll(".rf")) b.setAttribute("aria-pressed", String(b.dataset.reuse === state.reuse));
  };
  const catSel = h("select", { class: "chip", "aria-label": T(UI.topic), onchange: (e) => { state.cat = e.target.value; update(); } },
    h("option", { value: "" }, T(UI.allCats)), cats.map((k) => h("option", { value: k, selected: k === state.cat }, `${CATS[k].icon} ${T(CATS[k])}`)));
  main.append(
    h("section", { class: "hero" },
      h("h1", {}, T(UI.title)),
      h("p", { class: "lead" }, T(UI.intro, { n: num(REPOS.length) })),
      h("div", { class: "stats" },
        h("div", {}, h("b", {}, num(REPOS.length)), h("span", {}, T(UI.statRepos))),
        h("div", {}, h("b", {}, num(cats.length)), h("span", {}, T(UI.statCats))),
        h("div", {}, h("b", {}, num(free)), h("span", {}, T(UI.statFree))))),
    REPOS.some((r) => r.used) ? h("section", { class: "used-box" },
      h("h2", {}, "🤝 " + T(UI.usedTitle)),
      h("p", { class: "muted small" }, T(UI.usedLead)),
      h("div", { class: "cards" }, REPOS.filter((r) => r.used).map((r) => h("div", { class: "card used-card" },
        h("a", { class: "rname", href: repoUrl(r) }, h("span", { class: "owner" }, r.repo.split("/")[0] + "/"), h("b", {}, r.repo.split("/")[1])),
        h("span", { class: "meta" }, badge(r)),
        r.used.map((u) => h("span", { class: "small" }, "→ ", h("a", { href: u.url }, T(u.feature)), ": ", T(u.what))))))) : null,
    h("h2", {}, T(UI.browse)),
    h("div", { class: "tiles" }, cats.map((k) => h("button", { class: "tile", "data-cat": k, onclick: () => {
      state.cat = state.cat === k ? "" : k; catSel.value = state.cat; update(); $("#find").scrollIntoView({ behavior: "smooth", block: "start" });
    } }, h("span", { class: "ic" }, CATS[k].icon), h("span", {}, T(CATS[k])), h("span", { class: "muted small" }, num(REPOS.filter((r) => r.cat === k).length))))),
    h("details", { class: "legend" }, h("summary", {}, T(UI.legend)),
      h("dl", {}, REUSE_ORDER.flatMap((k) => [h("dt", {}, h("button", { class: `badge ${REUSE[k].tone} rf`, "data-reuse": k, onclick: () => { state.reuse = state.reuse === k ? "" : k; reuseSel.value = state.reuse; update(); } }, T(REUSE[k].label))), h("dd", {}, T(REUSE[k].means))]))),
    h("div", { class: "find", id: "find" },
      h("input", { class: "search", type: "search", placeholder: T(UI.search), "aria-label": T(UI.search), value: state.q, oninput: (e) => { state.q = e.target.value; update(); } }),
      h("div", { class: "filters" },
        catSel,
        reuseSel,
        h("select", { class: "chip", "aria-label": "Sort", onchange: (e) => { state.sort = e.target.value; update(); } },
          [["stars", UI.sortStars], ["recent", UI.sortRecent], ["name", UI.sortName]].map(([v, l]) => h("option", { value: v, selected: v === state.sort }, T(l)))),
        h("label", { class: "chip check" }, h("input", { type: "checkbox", checked: state.used, onchange: (e) => { state.used = e.target.checked; update(); } }), "✓ " + T(UI.usedFilter)),
        h("label", { class: "chip check" }, h("input", { type: "checkbox", checked: state.live, onchange: (e) => { state.live = e.target.checked; update(); } }), T(UI.hideArchived))),
      count),
    list);
  update();
}
let reuseSel;
function makeReuseSel() {
  reuseSel = h("select", { class: "chip", "aria-label": T(UI.reuse), onchange: (e) => { state.reuse = e.target.value; update(); } },
    h("option", { value: "" }, T(UI.anyReuse)), REUSE_ORDER.map((k) => h("option", { value: k, selected: k === state.reuse }, T(REUSE[k].label))));
}

// ---------- one repo
function renderRepo(main, r) {
  const [owner, name] = r.repo.split("/");
  const gh = `https://github.com/${r.repo}`;
  const same = REPOS.filter((x) => x.cat === r.cat && x.id !== r.id).slice(0, 6);
  const fact = (k, v) => [h("dt", {}, T(k)), h("dd", {}, v)];
  const copyBtn = h("button", { class: "chip", onclick: async () => {
    try { await navigator.clipboard.writeText(location.origin + repoUrl(r)); copyBtn.textContent = "✓ " + T(UI.copied); } catch { /* clipboard blocked */ }
  } }, T(UI.copy));
  main.append(
    h("article", { class: "repo-page" },
      h("p", { class: "muted small" }, CATS[r.cat].icon + " ", h("a", { href: `${lang === "en" ? "/repos/" : `/repos/${lang}/`}?cat=${r.cat}` }, T(CATS[r.cat]))),
      h("h1", {}, h("span", { class: "owner" }, owner + "/"), name),
      h("p", { class: "lead", lang: "en" }, r.about),
      h("div", { class: "meta" }, badge(r), r.archived ? h("span", { class: "badge info" }, T(UI.archived)) : null),
      h("div", { class: "actions" }, h("a", { class: "btn", href: gh, rel: "noopener" }, T(UI.open) + " ↗"), copyBtn),
      r.used ? h("section", { class: "used-box" },
        h("h2", {}, "🤝 " + T(UI.usedBy)),
        h("ul", {}, r.used.map((u) => h("li", {}, h("b", {}, T(u.feature)), " — ", T(u.what), " ", h("a", { href: u.url }, T(UI.openFeature) + " →"))))) : null,
      h("section", { class: `reuse-box ${REUSE[r.reuse].tone}` },
        h("h2", {}, T(UI.reuse)),
        h("p", {}, h("b", {}, T(REUSE[r.reuse].label)), " — ", T(REUSE[r.reuse].means)),
        r.note ? h("p", { class: "small" }, h("b", {}, T(UI.note) + ": "), h("span", { lang: "en" }, r.note)) : null),
      h("dl", { class: "facts" },
        fact(UI.topic, T(CATS[r.cat])),
        r.stars ? fact(UI.stars, num(r.stars)) : null,
        r.pushed ? fact(UI.updated, date(r.pushed)) : null,
        fact(UI.licence, r.lic),
        r.format ? fact(UI.format, h("span", { lang: "en" }, r.format)) : null,
        r.mb ? fact(UI.size, `${num(r.mb)} MB`) : null)),
    same.length ? h("h2", {}, T(UI.more)) : null,
    same.length ? h("div", { class: "cards" }, same.map(card)) : null);
}

// ---------- render
let update;
function render() {
  document.documentElement.lang = lang;
  const r = page.page === "repo" ? byId.get(page.repo) : null;
  const main = h("main", { class: "wrap" });
  makeReuseSel();
  if (r) { renderRepo(main, r); document.title = `${r.repo} · ${T(UI.section)} · Tapatomy`; }
  else renderHome(main);
  document.body.replaceChildren(header(!!r), main, footer());
  applyTheme(localStorage.getItem("theme") || "system");
}

readQuery();
fetch("/repos/repos.json").then((x) => x.json()).then((data) => {
  REPOS = data;
  for (const r of REPOS) { byId.set(r.id, r); Object.defineProperty(r, "_hay", { get() { return haystack(r); } }); }
  render();
}).catch(() => { /* offline and not cached: keep the pre-rendered page */ });
printSignature();
