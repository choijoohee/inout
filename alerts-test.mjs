import { createDemo, call, employee, admin } from "./demo.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = await createDemo();
const rpc = (uid, op = "list", p = {}) =>
  db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid',$1,true)", [uid]);
    await tx.exec("set local role authenticated");
    return (
      await tx.query("select public.inout_alerts($1,$2) as d", [
        op,
        JSON.stringify(p),
      ])
    ).rows[0].d;
  });
try {
  await db.exec("create role service_role;");
  await db.exec(
    readFileSync(
      "supabase/migrations/20261224153715_attendance_alerts.sql",
      "utf8",
    ).split("-- Hosted scheduler")[0],
  );
  const pending = (await call(db, admin, "read")).users.find(
    (x) => x.role === "pending",
  ).id;
  await db.exec(
    "insert into auth.users values('10000000-0000-4000-8000-000000000007','example'); insert into attendance.people(id,email,name) values('10000000-0000-4000-8000-000000000007','test','가입자')",
  );
  assert.equal((await rpc(admin)).count, 1);
  await call(db, admin, "approveUser", { id: pending });
  assert.equal((await rpc(pending)).count, 1);
  assert.equal((await rpc(employee)).count, 0);
  const fake = {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    keys: { p256dh: "x".repeat(87), auth: "x".repeat(22) },
  };
  await rpc(admin, "subscribe", fake);
  await assert.rejects(
    rpc(employee, "subscribe", {
      ...fake,
      endpoint: "https://example.org/test",
    }),
  );
  for (const mode of ["fallback", "edit"]) {
    const day = (await call(db, employee, "read")).logs.at(-1).day;
    const d = await call(db, employee, "record", {
      kind: "in",
      mode,
      reason: "검증",
      day,
      time: "08:00",
    });
    await call(db, admin, "decide", { id: d.requests[0].id, ok: true });
  }
  assert.equal((await rpc(admin)).count, 3);
  assert.equal((await rpc(employee)).count, 2);
  assert.equal(
    (await db.query("select * from attendance.outbox")).rows.length,
    2,
  );
  assert.equal((await rpc(admin, "read", { id: "all" })).count, 0);
  assert.equal((await rpc(employee)).count, 2);
  const schedule = await rpc(employee, "schedule", {
    start: "09:00",
    end: "18:00",
    days: [1],
  });
  assert.equal(schedule.settings.start, "09:00");
  for (const t of [
    "2026-12-21 08:49",
    "2026-12-21 08:50",
    "2026-12-21 08:50",
    "2026-12-21 17:50",
    "2026-12-22 08:50",
  ])
    await db.query("select attendance.remind($1)", [t + "+09"]);
  assert.equal((await rpc(employee)).count, 4);
  await rpc(admin, "unsubscribe", fake);
  assert.equal(
    (await db.query("select * from attendance.outbox")).rows.length,
    0,
  );
  console.log(
    "PASS · signup, account approval, alternative, correction, decisions, recipient isolation, schedule, deduplication, subscription",
  );
} finally {
  await db.close();
}
