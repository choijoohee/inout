import assert from "node:assert/strict";
import { call, createDemo, employee, admin } from "./demo.mjs";
import { shiftHours } from "./src/shiftHours.js";
const adjusted = (slot, units, hours = "09:00–18:00") =>
  shiftHours(hours, [{ slot, units }]);
assert.deepEqual(adjusted(0, 2), ["14:00–18:00"]);
assert.deepEqual(adjusted(2, 2), ["09:00–13:00"]);
assert.deepEqual(adjusted(0, 1), ["11:00–18:00"]);
assert.deepEqual(adjusted(3, 1), ["09:00–16:00"]);
assert.deepEqual(adjusted(0, 4), []);
assert.deepEqual(adjusted(0, 2, "10:00–14:00"), ["12:00–14:00"]);
assert.deepEqual(adjusted(1, 1), ["09:00–11:00", "14:00–18:00"]);
assert.deepEqual(
  shiftHours("09:00–18:00", [
    { slot: 0, units: 1 },
    { slot: 3, units: 1 },
  ]),
  ["11:00–16:00"],
);
for (const [parts, expected] of [
  [[], "09:00–17:00"],
  [[{ slot: 0, units: 2 }], "13:00–17:00"],
  [[{ slot: 2, units: 2 }], "09:00–13:00"],
  [[{ slot: 0, units: 1 }], "11:00–17:00"],
  [[{ slot: 3, units: 1 }], "09:00–15:00"],
])
  assert.deepEqual(shiftHours("09:00–18:00", parts, false), [expected]);
assert.deepEqual(shiftHours("10:00–14:00", [], false), ["10:00–14:00"]);
const db = await createDemo();
try {
  const save = (op, day, start = "09:00") =>
    call(db, employee, "schedule." + op, {
      day,
      start,
      end: "18:00",
      owner: admin,
    });
  const read = async (day) =>
    (await call(db, admin, "schedule.read", { day })).find(
      (x) => x.id === employee,
    );
  const { monday, previous } = (await db.query(
    "select d::text monday, (d-1)::text previous from (select date_trunc('week', statement_timestamp() at time zone 'Asia/Seoul')::date d) t"
  )).rows[0];
  await read(previous);
  for (const op of ["day", "reset", "week"]) {
    await assert.rejects(save(op, previous), /이전 주 일정/);
    await save(op, monday);
  }
  await db.query("delete from attendance.schedules where owner=$1 and day=$2 and weekly", [employee, monday]);
  await save("week", "2054-12-30");
  await save("day", "2054-12-31", "10:00");
  assert.equal((await read("2054-12-28")).days["2054-12-31"], "10:00–18:00");
  assert.equal((await read("2054-12-27")).base, null);
  assert.deepEqual((await read("2055-01-04")).days, {});
  assert.equal((await read("2055-01-04")).base, "09:00–18:00");
  await save("week", "2055-01-04", "08:00");
  assert.equal((await read("2055-02-01")).base, "08:00–18:00");
  assert.equal((await read("2054-12-31")).base, "09:00–18:00");
  assert.deepEqual((await save("reset", "2054-12-31"))[0].days, {});
  await assert.rejects(save("week", "2055-01-04", "19:00"), /종료/);
  await db.exec(`insert into attendance.leave_requests(owner,day,units,slot,state,reason)
    values ('${admin}','2054-12-28',4,0,'approved','private'),
           ('${admin}','2054-12-29',2,0,'cancel',null),
           ('${admin}','2054-12-30',4,0,'pending',null),
           ('${admin}','2054-12-31',4,0,'cancelled',null),
           ('${admin}','2055-01-04',4,0,'approved',null)`);
  const colleague = (await save("read", "2054-12-28")).find(
    (x) => x.id === admin,
  );
  assert.deepEqual(colleague.leave, { "2054-12-28": 4, "2054-12-29": 2 });
  assert.deepEqual(colleague.leaveSlots, {
    "2054-12-28": [{ slot: 0, units: 4 }],
    "2054-12-29": [{ slot: 0, units: 2 }],
  });
  assert.ok(!JSON.stringify(colleague).includes("private"));
  assert.equal((await read("2055-02-01")).lunch, true);
  const config = {
    day: "2055-02-02",
    start: "09:00",
    end: "18:00",
    lunch: false,
  };
  await call(db, employee, "schedule.week", config);
  assert.equal((await read("2055-02-09")).lunch, false);
  await call(db, employee, "schedule.day", { ...config, lunch: true });
  const changed = await read(config.day);
  assert.equal(changed.lunch, false);
  assert.equal(changed.dailyLunch[config.day], true);
  assert.equal(changed.base, "09:00–18:00");
  await save("reset", config.day);
  assert.deepEqual((await read(config.day)).dailyLunch, {});
  const pending = (
    await db.query("select id from attendance.people where role='pending'")
  ).rows[0];
  await assert.rejects(
    call(db, pending.id, "schedule.read", { day: "2055-01-04" }),
    /승인/,
  );
} finally {
  await db.close();
}
