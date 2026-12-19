// Burn size (%TBSA) by the Lund and Browder chart, plus the patient's-hand photo helper. No DOM: tests run in Node.
// Source: Lund CC, Browder NC. The estimation of areas of burns. Surg Gynecol Obstet 1944;79:352–8, as reproduced
// on the JTS (US Joint Trauma System) adult and paediatric Lund–Browder forms; checked by Fable 2026-12-19. Values are % of body surface for ONE side
// (front or back) of a region. Head, thigh and lower leg change with age; the rest are fixed.

// age columns of the chart: <1 y, 1–4 y, 5–9 y, 10–14 y, 15 y, adult
export const AGES = ["0", "1", "5", "10", "15", "adult"];
export const AGE_VAR = {
  head: [9.5, 8.5, 6.5, 5.5, 4.5, 3.5], // ½ of head ("A")
  thigh: [2.75, 3.25, 4, 4.25, 4.5, 4.75], // ½ of one thigh ("B")
  leg: [2.5, 2.5, 2.75, 3, 3.25, 3.5], // ½ of one lower leg ("C")
};
const FIXED = { neck: 1, trunk: 13, buttock: 2.5, genitals: 1, upperArm: 2, forearm: 1.5, hand: 1.25, foot: 1.75 };

// every tappable region: id, side (front/back), kind (looks up the % above), and body side for limbs
const LIMBS = ["upperArm", "forearm", "hand", "thigh", "leg", "foot"];
export const REGIONS = [];
for (const face of ["front", "back"]) {
  REGIONS.push({ id: `${face}-head`, face, kind: "head" }, { id: `${face}-neck`, face, kind: "neck" }, { id: `${face}-trunk`, face, kind: "trunk" });
  if (face === "front") REGIONS.push({ id: "front-genitals", face, kind: "genitals" });
  else REGIONS.push({ id: "back-buttock-r", face, kind: "buttock", lr: "r" }, { id: "back-buttock-l", face, kind: "buttock", lr: "l" });
  for (const kind of LIMBS) for (const lr of ["r", "l"]) REGIONS.push({ id: `${face}-${kind}-${lr}`, face, kind, lr });
}

export function regionPct(kind, ageIdx) {
  return AGE_VAR[kind] ? AGE_VAR[kind][ageIdx] : FIXED[kind];
}

// sel: { regionId: fraction (0, 0.5, 1) }; extra: % added from hand-photo estimates
export function totalTbsa(sel, ageIdx, extra = 0) {
  let t = 0;
  for (const r of REGIONS) t += regionPct(r.kind, ageIdx) * (sel[r.id] || 0);
  return Math.min(100, t + extra);
}

// Hand photo helper. The burn and the patient's own hand are traced in the same photo and plane, so the ratio
// needs no scale.
// Palm + fingers: ≈ 1% in children (Nagel & Schunk 1997: 0.94%, ages 1–13), ≈ 0.8% in adults (Rossiter 1996:
// 0.8% men, 0.7% women; less in obesity). So 1% for the child columns and 0.8% from the 15-year column up.
export const handPct = (ageIdx) => (ageIdx >= 4 ? 0.8 : 1);
export const handsFromAreas = (burnArea, handArea) => (handArea > 0 ? burnArea / handArea : 0);
export const tbsaFromHands = (hands, pct) => hands * pct;

// a tap cycles a region: none → half → whole → none
export const nextFraction = (f) => (f === 0.5 ? 1 : f === 1 ? 0 : 0.5);
