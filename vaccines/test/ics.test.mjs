// taskset -c 0,1 nice -n 19 node --test vaccines/test/*.test.mjs   (from tapatomy/)
import test from "node:test";
import assert from "node:assert/strict";
import { makeIcs, fold, icsEscape } from "../src/ics.js";

const NOW = new Date("2026-12-19T04:05:06.789Z");

test("ics: calendar with all-day events, two reminders, CRLF", () => {
  const s = makeIcs([{ uid: "2026-09-01-bd-w14@tapatomy.pages.dev", date: "2026-12-31", title: "💉 Rina: 14 weeks · Penta 3, PCV 3", description: "Take the card.\nhttps://tapatomy.pages.dev/vaccines/" }], NOW, "Vaccines: Rina");
  assert.ok(s.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
  assert.ok(s.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/[^\r]\n/.test(s), "every newline is CRLF");
  const unfolded = s.replace(/\r\n /g, "");
  assert.match(unfolded, /DTSTAMP:20261219T040506Z\r\n/);
  assert.match(unfolded, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n/); // year rollover
  assert.match(unfolded, /SUMMARY:💉 Rina: 14 weeks · Penta 3\\, PCV 3\r\n/);
  assert.match(unfolded, /DESCRIPTION:Take the card\.\\nhttps:/);
  assert.equal((s.match(/BEGIN:VALARM/g) || []).length, 2);
  assert.match(s, /TRIGGER:-PT15H/);
  assert.equal((s.match(/BEGIN:VEVENT/g) || []).length, (s.match(/END:VEVENT/g) || []).length);
});

test("ics: leap day and month end dates", () => {
  const s = makeIcs([{ uid: "a", date: "2028-02-29", title: "x" }, { uid: "b", date: "2027-02-28", title: "y" }], NOW);
  assert.match(s, /DTSTART;VALUE=DATE:20280229\r\nDTEND;VALUE=DATE:20280301/);
  assert.match(s, /DTSTART;VALUE=DATE:20270228\r\nDTEND;VALUE=DATE:20270301/);
});

test("ics: lines fold at 75 octets without breaking Bangla characters", () => {
  const long = "SUMMARY:" + "টিকা ".repeat(40);
  const f = fold(long);
  const enc = new TextEncoder();
  for (const line of f.split("\r\n")) assert.ok(enc.encode(line).length <= 75, `line too long: ${enc.encode(line).length}`);
  assert.equal(f.replace(/\r\n /g, ""), long);
  assert.ok(!f.includes("�"));
});

test("ics: text escaping", () => {
  assert.equal(icsEscape("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");
});
