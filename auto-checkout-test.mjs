import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createDemo, employee, call } from "./demo.mjs";

const db = await createDemo();
try {
  await db.exec(
    readFileSync(
      "supabase/migrations/20261229070000_auto_checkout.sql",
      "utf8",
    ).split("-- Hosted scheduler")[0],
  );
  await db.exec(`
    insert into attendance.logs(owner,day,kind,at,office,mode,mock)
    select '${employee}',current_date-n,'in',current_date-n+time '09:00','본사','gps',false
    from generate_series(0,4)n;
    insert into attendance.logs(owner,day,kind,at,office,mode,mock)
    values ('${employee}',current_date-3,'out',current_date-3+time '18:00','본사','gps',false);
    insert into attendance.requests(owner,day,kind,at,office,mode,mock,reason,state)
    values ('${employee}',current_date-2,'out',current_date-2+time '17:00','본사','edit',false,'정정','pending');
  `);
  const tick = "select attendance.auto_checkout(current_date-3);";
  await db.exec(tick + tick);
  const results = async () =>
    (
      await db.query(`
    select current_date-day as age, to_char(at,'HH24:MI:SS') as t, mode
    from attendance.logs where kind='out' and not mock order by age
  `)
    ).rows;
  assert.deepEqual(await results(), [
    { age: 1, t: "23:59:59", mode: "auto_checkout" },
    { age: 3, t: "18:00:00", mode: "gps" },
  ]);
  await db.exec("update attendance.requests set state='rejected';" + tick);
  assert.equal((await results())[1].mode, "auto_checkout");
  await db.exec(
    "delete from attendance.logs where not mock and day in(current_date,current_date-4); update attendance.people set gps=true",
  );
  await call(db, employee, "record", {
    kind: "in",
    mode: "gps",
    mock: false,
    office: "서울 본사",
  });
  console.log("PASS · midnight checkout and next check-in");
} finally {
  await db.close();
}
