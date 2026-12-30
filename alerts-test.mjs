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
  await db.exec(
    readFileSync("supabase/migrations/20261229020000_push_ttl.sql", "utf8"),
  );
  await db.exec(
    readFileSync("supabase/migrations/20261230010000_leave_alerts.sql", "utf8"),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261230151128_push_preferences.sql",
      "utf8",
    ),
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
  const device = { ...fake, installation: crypto.randomUUID() };
  await rpc(admin, "subscribe", device);
  assert.equal((await rpc(admin, "unsubscribe", fake)).subscribed, false);
  assert.equal((await rpc(admin, "list", device)).pushEnabled, true);
  assert.equal((await rpc(employee, "list", device)).pushEnabled, false);
  assert.equal(
    (await rpc(admin, "list", { installation: crypto.randomUUID() }))
      .pushEnabled,
    false,
  );
  await rpc(admin, "unsubscribe", device);
  assert.equal((await rpc(admin, "list", device)).pushEnabled, false);
  await rpc(admin, "subscribe", fake);
  assert.equal(
    (await rpc(admin, "list", { ...fake, installation: crypto.randomUUID() }))
      .pushEnabled,
    true,
  );
  await assert.rejects(
    rpc(employee, "subscribe", {
      ...fake,
      endpoint: "https://example.org/test",
    }),
  );
  await call(db, employee, "gps", { gps: true });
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
    if (mode === "fallback")
      await call(db, employee, "record", {
        kind: "out",
        mode: "gps",
        office: d.cfg.office,
      });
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
  await rpc(admin, "test");
  await rpc(admin, "schedule", { start: "09:00", days: [1] });
  await db.exec(`
    select attendance.remind('2030-01-07 08:50+09');
    update attendance.alerts set created=now()-interval '2 minutes' where event like 'time:%';
    update attendance.dispatch set keys='{}';
  `);
  const {
    rows: [{ batch }],
  } = await db.query(
    "select attendance.deliver(secret::text,'take','{}') as batch from attendance.dispatch",
  );
  const ttl = batch.jobs.map((j) => j.ttl).sort((a, b) => a - b);
  assert.equal(ttl.length, 4);
  assert.equal(ttl[0], 300);
  assert(ttl[1] >= 475 && ttl[1] <= 480);
  assert.deepEqual(ttl.slice(2), [86400, 86400]);
  await rpc(admin, "unsubscribe", fake);
  assert.equal(
    (await db.query("select * from attendance.outbox")).rows.length,
    0,
  );
  await rpc(admin, "subscribe", fake);
  await rpc(employee, "subscribe", { ...fake, endpoint: fake.endpoint + "2" });
  await call(db, admin, "leave.settings", { enabled: [4] });
  await call(db, admin, "leave.grant", {
    owner: employee,
    previous: 0,
    units: 4,
  });
  const before = (await rpc(employee)).count;
  const { id } = (
    await call(db, employee, "leave.apply", {
      day: "2099-01-01",
      units: 4,
      slot: 0,
    })
  ).leave.items[0];
  const notice = (await rpc(admin)).items[0];
  assert.equal(notice.destination, "관리자");
  assert.match(notice.body, /김민지.*2099-01-01 연차/);
  assert.equal((await rpc(employee)).count, before);
  const change = (uid, op) =>
    call(db, uid, "leave.change", { id, op, reason: "검증" });
  await change(admin, "accept");
  const decision = (await rpc(employee)).items[0];
  assert.equal(decision.destination, "휴가");
  assert.match(decision.body, /연차 신청이 승인/);
  const deliveries = await db.query(
    "select attendance.deliver(secret::text,'take','{}') as batch from attendance.dispatch",
  );
  assert.deepEqual(deliveries.rows[0].batch.jobs.map((j) => j.message).sort(), [
    "새 휴가 관련 신청이 있습니다.",
    "휴가 신청 처리 결과를 확인해 주세요.",
  ]);
  for (const op of ["reject", "accept"]) {
    await change(employee, "cancel");
    assert.match((await rpc(admin)).items[0].body, /취소 신청/);
    await change(admin, op);
    assert.match(
      (await rpc(employee)).items[0].body,
      op === "reject" ? /취소 신청이 반려/ : /취소 신청이 승인/,
    );
  }
  assert.equal((await rpc(employee)).count, before + 3);
  console.log("PASS · leave notifications and push delivery queue");
  console.log(
    "PASS · signup, account approval, alternative, correction, decisions, recipient isolation, schedule, deduplication, subscription",
  );
} finally {
  await db.close();
}
