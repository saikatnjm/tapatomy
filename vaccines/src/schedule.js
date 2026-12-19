// Vaccine schedules (Bangladesh EPI and WHO-recommended) and the date maths. No DOM.
// Every age and interval carries a `ref` into REFS; see the notes beside each entry.

export const SCHEDULE_CHECKED = "2026-12-19";

// Sources. Shown on the Sources card and the landing pages. DGHS/EPI pages were unreachable on 2026-12-19, so the
// Bangladesh schedule is cited from the data Bangladesh reports to WHO, plus DGHS's 2026 TCV directive as reported.
export const REFS = {
  whoBgd: { text: "WHO Immunization Data portal: vaccination schedule for Bangladesh (official schedule reported by the Government of Bangladesh, 2025 data). BCG at birth; Penta, bOPV, PCV10 at 6, 10, 14 weeks; fIPV at 6 and 14 weeks; MR at 9 and 15 months; HPV 1 dose at 10 years; Td for women 15–49.", url: "https://immunizationdata.who.int/global/wiise-detail-page/vaccination-schedule-for-bangladesh?ISO_3_CODE=BGD&TARGETPOP_GENERAL=" },
  whoFact: { text: "WHO Bangladesh. Bangladesh EPI factsheet 2024 (20 August 2024): schedule and milestones (fIPV from November 2017; Td replaced TT in 2019).", url: "https://www.who.int/bangladesh/about-us/publications/i/item/bangladesh-epi-factsheet-2024" },
  tcv: { text: "DGHS EPI directive of 13 July 2026: one dose of typhoid conjugate vaccine (TCV) at 15 months with MR-2, routine from 1 August 2026 (reported by Dhaka Tribune, The Business Standard, Prothom Alo, July 2026; bdnews24 gives the age as 15–24 months).", url: "https://www.dhakatribune.com/bangladesh/health/415247/govt-to-add-typhoid-vaccine-to-epi-from-1-august" },
  tcvCampaign: { text: "WHO SEARO. TCV introduction in Bangladesh: nationwide campaign for children 9 months to under 15 years, October–November 2025 (25 February 2026).", url: "https://www.who.int/southeastasia/news-room/item/25-02-2026-tcv-introduction-in-bangladesh-october-november-2025" },
  hpv: { text: "Gavi. National HPV vaccine programme goes routine in Bangladesh (4 February 2025): one dose for girls in class 5 and out-of-school girls aged 10.", url: "https://www.gavi.org/vaccineswork/national-hpv-vaccine-programme-goes-routine-bangladesh-can-boast-93-coverage-rate" },
  whoTable1: { text: "WHO. Table 1: Summary of WHO position papers – Recommendations for routine immunization (updated 1 December 2025).", url: "https://www.who.int/publications/m/item/table-1-who-recommendations-for-routine-immunization" },
  whoTable2: { text: "WHO. Table 2: Summary of WHO position papers – Recommended routine immunizations for children (updated 1 December 2025): ages, number of doses, minimum intervals, boosters.", url: "https://www.who.int/publications/m/item/table-2-summary-of-who-position-papers-recommended-routine-immunizations-for-children" },
  whoTable3: { text: "WHO. Table 3: Recommendations for interrupted or delayed routine immunization (updated 1 December 2025): resume without restarting; rotavirus not after 24 months; BCG for unvaccinated older children in high-TB settings.", url: "https://www.who.int/publications/m/item/table-3-recommendations-for-interrupted-or-delayed-routine-immunization-summary-of-who-position-papers" },
  whoMeasles: { text: "WHO. Measles vaccines: WHO position paper (Weekly Epidemiological Record 2017;92:205–227): fever and rash after vaccination.", url: "https://www.who.int/publications/i/item/who-wer9217-205-227" },
  cdcSide: { text: "US CDC. Possible side effects from vaccines (31 July 2024).", url: "https://www.cdc.gov/vaccines/basics/possible-side-effects.html" },
};


// Vaccines: id → diseases (keys into DISEASE in strings.js), and the series rules used for catch-up hints.
// gap: minimum interval after the previous dose of the same vaccine; maxAge: last age a dose may be started.
// Both only where the cited source states them; otherwise the app says "ask your EPI centre or doctor".
export const VACCINES = {
  bcg: { protects: ["tb"] }, // no upper age: WHO still gives it to unvaccinated older children in high-TB settings
  hepb: { protects: ["hepb"], within: { h: 24 } }, // WHO: birth dose as soon as possible, within 24 hours
  penta: { protects: ["diph", "pert", "tet", "hepb", "hib"], gap: { w: 4 }, gapRef: "whoTable2" },
  opv: { protects: ["polio"], gap: { w: 4 }, gapRef: "whoTable2" },
  pcv: { protects: ["pneumo"], gap: { w: 4 }, gapRef: "whoTable2" },
  fipv: { protects: ["polio"] },
  ipv: { protects: ["polio"], gap: { m: 4 }, gapRef: "whoTable2" },
  rota: { protects: ["rota"], gap: { w: 4 }, gapRef: "whoTable2", maxAge: { m: 24 }, maxRef: "whoTable3" },
  mr: { protects: ["measles", "rubella"], gap: { w: 4 }, gapRef: "whoTable2" },
  tcv: { protects: ["typhoid"] },
  dtp: { protects: ["diph", "pert", "tet"], booster: true }, // booster: dose number is internal only, not shown
  td: { protects: ["tet", "diph"], booster: true },
  hpv: { protects: ["cervical"] },
};

// Visits. age: { d | w | m | y } from birth; until: end of the recommended window (overdue only after it).
export const SCHED = {
  bd: {
    cc: "BD", // national schedule for this country (shared/country.js code)
    ref: ["whoBgd", "whoFact", "tcv"],
    visits: [
      { id: "birth", age: { d: 0 }, doses: [["bcg", 0]] },
      { id: "w6", age: { w: 6 }, doses: [["penta", 1], ["pcv", 1], ["opv", 1], ["fipv", 1]] },
      { id: "w10", age: { w: 10 }, doses: [["penta", 2], ["pcv", 2], ["opv", 2]] },
      { id: "w14", age: { w: 14 }, doses: [["penta", 3], ["pcv", 3], ["opv", 3], ["fipv", 2]] },
      { id: "m9", age: { m: 9 }, doses: [["mr", 1]] },
      { id: "m15", age: { m: 15 }, doses: [["mr", 2], ["tcv", 0]] },
    ],
  },
  who: {
    ref: ["whoTable1", "whoTable2"],
    note: true,
    visits: [
      { id: "birth", age: { d: 0 }, doses: [["bcg", 0], ["hepb", 0]] },
      { id: "w6", age: { w: 6 }, doses: [["penta", 1], ["pcv", 1], ["opv", 1], ["rota", 1]] },
      { id: "w10", age: { w: 10 }, doses: [["penta", 2], ["pcv", 2], ["opv", 2], ["rota", 2]] },
      { id: "w14", age: { w: 14 }, doses: [["penta", 3], ["pcv", 3], ["opv", 3], ["ipv", 1]] },
      { id: "ipv2", age: { w: 14, m: 4 }, until: { m: 10 }, doses: [["ipv", 2]] }, // IPV2 at least 4 months after IPV1 at 14 weeks; WHO example gives it with MCV1 at 9 months
      { id: "m9", age: { m: 9 }, doses: [["mr", 1]] }, // MCV1 at 9 months (12 months where measles is rare)
      { id: "m15_18", age: { m: 15 }, until: { m: 19 }, doses: [["mr", 2]] }, // MCV2 at 15–18 months
      { id: "m12_23", age: { m: 12 }, until: { m: 24 }, doses: [["dtp", 4]] },
      { id: "y4_7", age: { y: 4 }, until: { y: 8 }, doses: [["td", 5]] }, // Td/DT-containing booster
      { id: "y9_15", age: { y: 9 }, until: { y: 16 }, doses: [["td", 6]] },
    ],
  },
};

// Td for girls and women 15–49: minimum gap after the previous dose.
export const TD = [
  { n: 1, after: null },
  { n: 2, after: { w: 4 } },
  { n: 3, after: { m: 6 } },
  { n: 4, after: { y: 1 } },
  { n: 5, after: { y: 1 } },
];

/** Add an age/interval to an ISO date (UTC days, so time zones never shift a date). Month ends clamp: 31 Jan + 1 month = 28/29 Feb. */
export function addAge(iso, age) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (age.d) dt.setUTCDate(dt.getUTCDate() + age.d);
  if (age.w) dt.setUTCDate(dt.getUTCDate() + age.w * 7);
  if (age.m || age.y) {
    const months = (age.m || 0) + (age.y || 0) * 12;
    const day = dt.getUTCDate();
    dt.setUTCDate(1);
    dt.setUTCMonth(dt.getUTCMonth() + months);
    const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
    dt.setUTCDate(Math.min(day, last));
  }
  return dt.toISOString().slice(0, 10);
}

export const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

export const GRACE_DAYS = 28; // a point-age visit counts as "due now" for 4 weeks, then "overdue"

/**
 * Plan for one child: each visit with its due date and status against today and the doses already ticked.
 * status: "done" (all ticked) · "later" (> 14 days away) · "soon" (≤ 14 days) · "due" (date reached, inside the window)
 *         · "late" (past the window: 4 weeks after a point age, or after `until`).
 */
export function plan(schedId, birth, today, given = {}) {
  return SCHED[schedId].visits.map((v) => {
    const due = addAge(birth, v.age);
    const end = v.until ? addAge(addAge(birth, v.until), { d: -1 }) : addAge(due, { d: GRACE_DAYS });
    const ticked = v.doses.filter(([id, n]) => given[`${id}${n}`]);
    const diff = daysBetween(today, due);
    let status;
    if (ticked.length === v.doses.length) status = "done";
    else if (diff > 14) status = "later";
    else if (diff > 0) status = "soon";
    else if (today <= end) status = "due";
    else status = "late";
    return { ...v, due, end, diff, status, ticked: ticked.length };
  });
}

/**
 * Catch-up hints for a due/late visit, only from rules the sources state:
 *  - "wait": the previous dose of the same vaccine was given too recently; earliest date given.
 *  - "tooOld": WHO advises not to give this vaccine past this age (rotavirus: 24 months).
 *  - "within": a birth dose meant for the first 24 hours (hepatitis B): if missed, ask a doctor.
 *  - "prev": an earlier dose of the same series has not been ticked yet (one hint per visit).
 *  - "ask" (overdue visits): nothing stated for this case: ask the EPI centre or a doctor.
 */
export function catchUp(schedId, v, birth, today, given = {}) {
  const out = [];
  let prev = false;
  for (const [id, n] of v.doses) {
    if (given[`${id}${n}`]) continue;
    const vac = VACCINES[id];
    if (vac.within) { out.push({ kind: "within", id, n }); continue; }
    if (vac.maxAge && addAge(birth, vac.maxAge) <= today) { out.push({ kind: "tooOld", id, n, age: vac.maxAge }); continue; }
    const prevKey = n > 1 ? `${id}${n - 1}` : null;
    if (prevKey && vac.gap && given[prevKey]) {
      const earliest = addAge(given[prevKey], vac.gap);
      if (earliest > today) { out.push({ kind: "wait", id, n, date: earliest }); continue; }
    }
    if (prevKey && !given[prevKey]) prev = true;
  }
  if (prev) out.push({ kind: "prev" });
  if (v.status === "late") out.push({ kind: "ask" });
  return out;
}

/** Next Td dose date from the dates already given (null when all 5 are done). */
export function nextTd(dates) {
  const got = dates.filter(Boolean);
  if (got.length >= 5) return null;
  if (!got.length) return { n: 1, earliest: null };
  return { n: got.length + 1, earliest: addAge(got[got.length - 1], TD[got.length].after) };
}

/** Age in completed months and days. */
export function ageParts(birth, today) {
  let months = 0;
  while (addAge(birth, { m: months + 1 }) <= today) months++;
  return { months, days: daysBetween(addAge(birth, { m: months }), today) };
}
