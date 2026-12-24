import assert from "node:assert/strict";
import { shiftMonth, recordDates } from "./src/month.js";
assert.equal(shiftMonth("2026-12", 1), "2027-01");
assert.equal(shiftMonth("2027-01", -1), "2026-12");
assert.equal(shiftMonth("2026-03", -1), "2026-02");
assert.equal(shiftMonth("2026-01", 1), "2026-02");
const logs = [
  { day: "2026-12-25" },
  { day: "2026-11-30" },
  { day: "2026-12-25" },
];
const requests = [{ day: "2026-12-20" }, { day: "2027-01-01" }];
assert.deepEqual(recordDates(logs, requests, "2026-12"), [
  "2026-12-25",
  "2026-12-20",
]);
assert.deepEqual(recordDates(logs, requests, "2026-11"), ["2026-11-30"]);
assert.deepEqual(recordDates(logs, requests, "2027-02"), []);
assert.deepEqual(recordDates(logs, requests, null), [
  "2027-01-01",
  "2026-12-25",
  "2026-12-20",
  "2026-11-30",
]);
console.log(
  "PASS · month navigation across years, filtering, home recent records",
);
