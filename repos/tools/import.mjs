// Import the medical open-source list (medical-oss-atlas/repos.csv + repos-more.csv) into repos/data/repos.json.
// node repos/tools/import.mjs [path/to/medical-oss-atlas]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATS } from "../src/strings.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = process.argv[2] || path.resolve(ROOT, "../../medical-oss-atlas");

/** RFC 4180 CSV → array of objects keyed by the header row. */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((k, i) => [k.trim(), (r[i] ?? "").trim()])));
}

// category name in the CSV → our short key
// match on the part before " (" so "Medical imaging (DICOM, …)" variants still land in the right topic
const base = (s) => s.split(" (")[0].trim().toLowerCase();
const CAT_KEY = Object.fromEntries(Object.entries(CATS).map(([k, v]) => [base(v.csv), k]));
const REUSE = new Set(["OK", "OK-SA", "CHECK", "NC", "ND", "REG", "NONE"]);

const seen = new Set();
const out = [];
for (const f of ["repos.csv", "repos-more.csv"]) {
  const p = path.join(SRC, f);
  if (!fs.existsSync(p)) continue;
  let n = 0;
  for (const r of parseCsv(fs.readFileSync(p, "utf8"))) {
    const cat = CAT_KEY[base(r.category)];
    if (!cat) throw new Error(`${f}: unknown category "${r.category}" (${r.repo}); add it to CATS in src/strings.js`);
    if (!REUSE.has(r.reuse)) throw new Error(`${f}: bad reuse flag "${r.reuse}" (${r.repo})`);
    if (!/^[\w.-]+\/[\w.-]+$/.test(r.repo)) throw new Error(`${f}: bad repo name "${r.repo}"`);
    const key = r.repo.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: r.repo.replace("/", "--").toLowerCase(),
      repo: r.repo,
      cat,
      stars: Number(r.stars) || 0,
      pushed: r.last_push || "",
      lic: r.licence_github || "none",
      reuse: r.reuse,
      note: r.licence_note || "",
      about: r.contains || "",
      format: r.format || "",
      mb: Number(r.repo_size_mb) || 0,
      archived: /^true$/i.test(r.archived),
    });
    n++;
  }
  console.log(`${f}: ${n} repos`);
}
// Tapatomy features built on these repos (repos/data/used.json): credited on each repo's page.
// A repo Tapatomy uses that is not in the list yet comes in from the entry's "add" block.
const used = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "used.json"), "utf8"));
for (const u of used) {
  let r = out.find((x) => x.repo.toLowerCase() === u.repo.toLowerCase());
  if (!r) {
    if (!u.add) throw new Error(`used.json: ${u.repo} is not in the list and has no "add" block`);
    if (!CATS[u.add.cat] || !REUSE.has(u.add.reuse)) throw new Error(`used.json: bad cat/reuse for ${u.repo}`);
    r = { id: u.repo.replace("/", "--").toLowerCase(), repo: u.repo, cat: u.add.cat, stars: u.add.stars || 0, pushed: u.add.pushed || "", lic: u.add.lic, reuse: u.add.reuse,
      note: u.add.note || "", about: u.add.about, format: u.add.format || "", mb: 0, archived: false };
    out.push(r);
    seen.add(u.repo.toLowerCase());
  }
  (r.used ||= []).push({ feature: u.feature, url: u.url, what: u.what });
}
out.sort((a, b) => b.stars - a.stars);
fs.writeFileSync(path.join(ROOT, "data", "repos.json"), JSON.stringify(out, null, 0) + "\n");
console.log(`repos.json: ${out.length} repos, ${out.filter((r) => r.used).length} used in Tapatomy`);
