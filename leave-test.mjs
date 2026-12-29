import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { call, createDemo, employee, admin } from "./demo.mjs";
const db = await createDemo();
const staff = (a, p) => call(db, employee, "leave." + a, p);
const boss = (a, p) => call(db, admin, "leave." + a, p);
const apply = (units, slot) =>
  staff("apply", { units, slot, day: "2099-01-01" });
try {
  // Simulate the previous deployment, then upgrade it in place.
  const old = readFileSync(
    "supabase/migrations/20261229040000_leave.sql",
    "utf8",
  );
  await db.exec(
    old
      .slice(
        old.indexOf("create function attendance.with_leave"),
        old.indexOf("revoke all on function attendance.with_leave"),
      )
      .replace("create function", "create or replace function"),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261229050000_leave_settings_where.sql",
      "utf8",
    ),
  );
  const definition = await db.query(
    "select prosrc from pg_proc where oid='attendance.with_leave(text,jsonb)'::regprocedure",
  );
  assert.match(
    definition.rows[0].prosrc,
    /update leave_settings set enabled=allowed where id=1;/i,
  );
  const grant = { owner: employee, units: 4, previous: 0 };
  await assert.rejects(staff("grant", grant), /권한/);
  await assert.rejects(staff("settings", { enabled: [4] }), /권한/);
  await boss("grant", grant);
  await assert.rejects(apply(1, 0), /허용/);
  await boss("settings", { enabled: [1] });
  await assert.rejects(apply(2, 0), /허용/);
  const { id } = (await apply(1, 0)).leave.items[0];
  await boss("settings", { enabled: [1, 2, 4] });
  await assert.rejects(apply(2, 0), /겹/);
  await assert.rejects(apply(2, 1), /구간/);
  await assert.rejects(apply(1, 1), /구간/);
  await assert.rejects(apply(1, 2), /구간/);
  await apply(1, 3);
  await assert.rejects(apply(2, 2), /겹/);
  await staff("apply", { units: 2, slot: 2, day: "2099-01-03" });
  await assert.rejects(
    staff("apply", { units: 1, slot: 0, day: "2099-01-02" }),
    /잔액/,
  );
  await assert.rejects(
    boss("grant", { ...grant, previous: 4, units: 3 }),
    /적게/,
  );
  await boss("settings", { enabled: [] });
  await assert.rejects(staff("change", { id, op: "accept" }), /처리/);
  await boss("change", { id, op: "accept" });
  await staff("change", { id, op: "cancel" });
  await boss("change", { id, op: "accept" });
  await boss("settings", { enabled: [1] });
  await apply(1, 0);
  console.log("휴가 권한·구간·잔액·취소 검증 완료");
} finally {
  await db.close();
}
