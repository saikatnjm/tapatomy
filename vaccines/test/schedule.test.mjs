// taskset -c 0,1 nice -n 19 node --test vaccines/test/*.test.mjs   (from tapatomy/)
import test from "node:test";
import assert from "node:assert/strict";
import { SCHED, VACCINES, REFS, TD, addAge, plan, catchUp, nextTd, ageParts, daysBetween } from "../src/schedule.js";
import { LANGS, UI, VISIT, VACCINE, DISEASE, SIDE, SEO, tr } from "../src/strings.js";

const at = (s, id) => SCHED[s].visits.find((v) => v.id === id);
const keys = (v) => v.doses.map((d) => d.join("")).sort();
const count = (s, id) => SCHED[s].visits.flatMap((v) => v.doses).filter(([x]) => x === id).length;

test("Bangladesh EPI: BCG at birth; Penta/PCV/OPV 6-10-14 weeks; fIPV 6 and 14 weeks; MR 9 and 15 months; TCV with MR-2", () => {
  assert.deepEqual(keys(at("bd", "birth")), ["bcg0"]); // no OPV-0, no HepB birth dose in Bangladesh
  assert.deepEqual(keys(at("bd", "w6")), ["fipv1", "opv1", "pcv1", "penta1"]);
  assert.deepEqual(keys(at("bd", "w10")), ["opv2", "pcv2", "penta2"]);
  assert.deepEqual(keys(at("bd", "w14")), ["fipv2", "opv3", "pcv3", "penta3"]);
  assert.deepEqual(keys(at("bd", "m9")), ["mr1"]);
  assert.deepEqual(keys(at("bd", "m15")), ["mr2", "tcv0"]);
  assert.deepEqual(at("bd", "w14").age, { w: 14 }); // PCV3 at 14 weeks (not 18) since 2017
  assert.deepEqual(["penta", "pcv", "opv", "fipv", "mr", "bcg", "tcv", "rota", "hepb"].map((id) => count("bd", id)), [3, 3, 3, 2, 2, 1, 1, 0, 0]);
});

test("WHO schedule: HepB birth dose, rotavirus, IPV 14 weeks + 4 months, MCV 9 and 15–18 months, DTP boosters", () => {
  assert.deepEqual(keys(at("who", "birth")), ["bcg0", "hepb0"]);
  assert.deepEqual(keys(at("who", "w14")), ["ipv1", "opv3", "pcv3", "penta3"]);
  assert.deepEqual(at("who", "ipv2").age, { w: 14, m: 4 });
  assert.equal(addAge("2026-01-01", at("who", "ipv2").age), "2026-08-09"); // 14 weeks = 9 Apr, + 4 months
  assert.deepEqual(at("who", "m15_18").until, { m: 19 }); // window 15–18 months inclusive
  assert.deepEqual(["rota", "dtp", "td"].map((id) => count("who", id)), [2, 1, 2]); // DTP booster 12–23 months; Td/DT at 4–7 and 9–15 years
  assert.deepEqual(at("who", "ipv2").until, { m: 10 });
});

test("every visit, vaccine and disease has text in all 7 languages; every schedule cites real sources", () => {
  const langs = Object.keys(LANGS);
  const full = (o, what) => langs.forEach((l) => assert.ok(o && o[l], `${what} missing ${l}`));
  for (const s of Object.keys(SCHED)) {
    for (const v of SCHED[s].visits) { full(VISIT[v.id], `VISIT.${v.id}`); v.doses.forEach(([id]) => full(VACCINE[id], `VACCINE.${id}`)); }
    for (const r of [].concat(SCHED[s].ref)) assert.ok(REFS[r]?.url?.startsWith("https://"), `${s} ref ${r}`);
    full(UI.title[s], `title.${s}`); full(UI.sourceShort[s], `sourceShort.${s}`);
  }
  for (const [id, v] of Object.entries(VACCINES)) { full(VACCINE[id], `VACCINE.${id}`); v.protects.forEach((d) => full(DISEASE[d], `DISEASE.${d}`)); if (v.gapRef) assert.ok(REFS[v.gapRef]); if (v.maxRef) assert.ok(REFS[v.maxRef]); full(SIDE[id], `SIDE.${id}`); }
  for (const [q, a] of UI.help) { full(q, "help q"); full(a, "help a"); }
  for (const l of langs) assert.ok(SEO[l].title && SEO[l].desc && SEO[l].h1 && SEO[l].intro, `SEO ${l}`);
  assert.equal(tr(UI.age, "bn", { m: "৩", d: "২" }), "বয়স: ৩ মাস ২ দিন");
  assert.equal(tr(UI.today, "es", {}, { today: "x" }), "hoy");
  assert.equal(tr({ en: "Hello", bn: "হ্যালো" }, "fr", {}, { Hello: "Bonjour" }), "Bonjour"); // on-demand dictionary
  assert.equal(tr({ en: "Hello", bn: "হ্যালো" }, "fr", {}, {}), "Hello"); // falls back to English
});

test("date maths: weeks, month ends, leap years, year rollover", () => {
  assert.equal(addAge("2026-01-01", { w: 6 }), "2026-02-12");
  assert.equal(addAge("2026-01-01", { d: 0 }), "2026-01-01");
  assert.equal(addAge("2026-01-31", { m: 1 }), "2026-02-28");
  assert.equal(addAge("2028-01-31", { m: 1 }), "2028-02-29"); // leap year
  assert.equal(addAge("2026-05-31", { m: 9 }), "2027-02-28"); // 9 months from 31 May
  assert.equal(addAge("2027-05-31", { m: 9 }), "2028-02-29");
  assert.equal(addAge("2026-08-31", { m: 15 }), "2027-11-30");
  assert.equal(addAge("2028-02-29", { y: 1 }), "2029-02-28");
  assert.equal(addAge("2026-12-20", { w: 6 }), "2027-01-31"); // across the new year
  assert.equal(addAge("2026-03-15", { m: 15 }), "2027-06-15");
  assert.equal(daysBetween("2026-12-01", "2026-12-19"), 18);
  assert.equal(daysBetween("2026-12-19", "2026-12-01"), -18);
});

test("due dates for a real birth date (Bangladesh EPI)", () => {
  const p = plan("bd", "2026-10-31", "2026-10-31");
  assert.deepEqual(p.map((v) => [v.id, v.due]), [["birth", "2026-10-31"], ["w6", "2026-12-12"], ["w10", "2027-01-09"], ["w14", "2027-02-06"], ["m9", "2027-07-31"], ["m15", "2028-01-31"]]);
  assert.equal(p[0].status, "due"); // BCG due today at birth
});

test("statuses: done, due now, overdue after 4 weeks, coming soon, later", () => {
  const given = { bcg0: "2026-09-02", penta1: "2026-10-13", pcv1: "2026-10-13", opv1: "2026-10-13", fipv1: "2026-10-13" };
  const s = Object.fromEntries(plan("bd", "2026-09-01", "2026-12-19", given).map((v) => [v.id, v.status]));
  assert.deepEqual(s, { birth: "done", w6: "done", w10: "late", w14: "due", m9: "later", m15: "later" }); // w10 due 10 Nov (39 days ago), w14 due 8 Dec (11 days)
  // boundaries: day 28 after the due date is still "due", day 29 is "late"; 14 days ahead is "soon", 15 is "later"
  const w6 = (today) => plan("bd", "2026-01-01", today).find((v) => v.id === "w6").status; // due 2026-02-12
  assert.equal(w6("2026-03-12"), "due");
  assert.equal(w6("2026-03-13"), "late");
  assert.equal(w6("2026-01-29"), "soon");
  assert.equal(w6("2026-01-28"), "later");
  assert.equal(w6("2026-02-12"), "due");
  // partly ticked visit stays open and counts ticks
  const part = plan("bd", "2026-09-01", "2026-12-19", { penta2: "2026-11-10" }).find((v) => v.id === "w10");
  assert.equal(part.ticked, 1); assert.equal(part.status, "late");
  // windows: WHO MCV2 at 15–18 months is not overdue until 19 months
  const mcv2 = (today) => plan("who", "2025-01-15", today).find((v) => v.id === "m15_18").status;
  assert.equal(mcv2("2026-05-10"), "due"); // 15 months 25 days
  assert.equal(mcv2("2026-08-14"), "due"); // last day of month 18
  assert.equal(mcv2("2026-08-15"), "late"); // 19 months
});

test("catch-up hints only from stated rules", () => {
  const birth = "2026-01-01", today = "2026-05-20";
  const w10 = plan("bd", birth, today).find((v) => v.id === "w10");
  // previous dose given 2 weeks ago: WHO minimum interval 4 weeks
  const h1 = catchUp("bd", w10, birth, today, { penta1: "2026-05-06", pcv1: "2026-05-06", opv1: "2026-05-06" });
  assert.deepEqual(h1.filter((x) => x.kind === "wait").map((x) => [x.id, x.date]), [["penta", "2026-06-03"], ["pcv", "2026-06-03"], ["opv", "2026-06-03"]]);
  assert.equal(h1.at(-1).kind, "ask"); // w10 is overdue
  // previous dose never given: one hint for the visit
  const h2 = catchUp("bd", w10, birth, today, {});
  assert.deepEqual(h2.map((x) => x.kind), ["prev", "ask"]);
  // a visit that is due (not overdue) gets no "ask" line
  const w14 = plan("bd", birth, "2026-04-12").find((v) => v.id === "w14");
  assert.equal(w14.status, "due");
  assert.deepEqual(catchUp("bd", w14, birth, "2026-04-12", { penta2: "2026-03-12", pcv2: "2026-03-12", opv2: "2026-03-12", fipv1: "2026-02-12" }), []);
  // BCG has no upper age (WHO Table 3): an older unvaccinated child gets "ask", not "too old"
  const bcg = plan("bd", "2024-01-01", "2026-01-02").find((v) => v.id === "birth");
  assert.deepEqual(catchUp("bd", bcg, "2024-01-01", "2026-01-02", {}).map((x) => x.kind), ["ask"]);
  // HepB birth dose (WHO schedule): a missed birth dose points to the doctor
  const wb = plan("who", "2026-01-01", "2026-03-01").find((v) => v.id === "birth");
  assert.deepEqual(catchUp("who", wb, "2026-01-01", "2026-03-01", { bcg0: "2026-01-01" }).map((x) => x.kind), ["within", "ask"]);
  // rotavirus not after 24 months (WHO Table 3)
  const rota = plan("who", "2024-01-01", "2026-01-02").find((v) => v.id === "w10");
  assert.ok(catchUp("who", rota, "2024-01-01", "2026-01-02", { rota1: "2024-02-12" }).some((x) => x.kind === "tooOld" && x.id === "rota"));
});

test("Td for women: 4 weeks, 6 months, 1 year, 1 year after the previous dose", () => {
  assert.deepEqual(nextTd(["", "", "", "", ""]), { n: 1, earliest: null });
  assert.deepEqual(nextTd(["2026-01-31", "", "", "", ""]), { n: 2, earliest: "2026-02-28" });
  assert.deepEqual(nextTd(["2026-01-01", "2026-02-01", "", "", ""]), { n: 3, earliest: "2026-08-01" });
  assert.deepEqual(nextTd(["2026-01-01", "2026-02-01", "2026-08-31", "", ""]), { n: 4, earliest: "2027-08-31" });
  assert.equal(nextTd(["2020-01-01", "2020-02-01", "2020-08-01", "2021-08-01", "2022-08-01"]), null);
  assert.deepEqual(TD.map((d) => d.after), [null, { w: 4 }, { m: 6 }, { y: 1 }, { y: 1 }]);
});

test("age in months and days", () => {
  assert.deepEqual(ageParts("2026-09-01", "2026-12-19"), { months: 3, days: 18 });
  assert.deepEqual(ageParts("2026-01-31", "2026-02-28"), { months: 1, days: 0 });
  assert.deepEqual(ageParts("2026-12-19", "2026-12-19"), { months: 0, days: 0 });
});
