import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { call, createDemo, employee, admin } from "./demo.mjs";
const db = await createDemo(),
  staff = (a, p) => call(db, employee, a, p),
  boss = (a, p) => call(db, admin, a, p);
try {
  let data = await boss("read");
  assert.equal((await staff("read")).users.length, 1);
  const pending = data.users.find((x) => x.role === "pending");
  assert.equal((await call(db, pending.id, "read")).logs, undefined);
  await boss("approveUser", { id: pending.id });
  assert.deepEqual((await call(db, pending.id, "read")).logs, []);
  await assert.rejects(staff("config", data.cfg));
  await assert.rejects(
    staff("record", {
      kind: "in",
      mode: "gps",
      mock: false,
      office: data.cfg.office,
    }),
  );
  await staff("gps", { gps: true });
  const yesterday = (await db.query("select (current_date-1)::text as day")).rows[0].day;
  const correction = { mode: "edit", day: yesterday, time: "09:00", reason: "누락" };
  const gps = { kind: "in", mode: "gps", office: data.cfg.office };
  const fallbackIn = { kind: "in", mode: "fallback", reason: "외근" };
  const gpsOut = { ...gps, kind: "out" };
  await assert.rejects(staff("record", gpsOut), /출근 시각/);
  for (const ok of [false, true]) {
    const start = (await staff("record", fallbackIn)).requests[0];
    await assert.rejects(staff("record", gps), /승인 대기/);
    const end = (await staff("record", gpsOut)).requests[0];
    assert.equal(end.state, "pending");
    await assert.rejects(staff("record", gpsOut), /승인 대기/);
    await assert.rejects(boss("decide", { id: end.id, ok: true }), /순서/);
    const result = await boss("decide", { id: start.id, ok });
    assert.equal(result.requests.find(r => r.id === end.id).state, ok ? "auto" : "rejected");
    assert.equal(result.logs.filter(l => !l.mock).length, ok ? 2 : 0);
  }
  await db.exec("delete from attendance.logs where not mock");
  // Upgrade a database with the previous guard triggers installed.
  for (const migration of ["20261229010000_prevent_repeat_checkin", "20261229030000_pending_attendance"]) {
    await db.exec(readFileSync(`supabase/migrations/${migration}.sql`, "utf8"));
  }
  const manualStart = (await staff("record", fallbackIn)).requests[0];
  const manualEnd = (await staff("record", { ...fallbackIn, kind: "out" })).requests[0];
  const approved = await boss("decide", { id: manualStart.id, ok: true });
  assert.equal(approved.requests.find(r => r.id === manualEnd.id).state, "pending");
  await boss("decide", { id: manualEnd.id, ok: true });
  await db.exec("delete from attendance.logs where not mock");
  const request = await staff("record", { ...correction, kind: "in" });
  await staff("record", gps);
  await boss("decide", { id: request.requests[0].id, ok: true });
  await db.exec("delete from attendance.logs where not mock and day=current_date");
  await assert.rejects(staff("record", gps), /퇴근 기록이 없습니다/);
  await assert.rejects(
    staff("record", { kind: "in", mode: "fallback", reason: "위치 오류" }),
    /퇴근 기록이 없습니다/,
  );
  const checkout = await staff("record", {
    ...correction, kind: "out", time: "18:00",
  });
  await staff("record", gps);
  await boss("decide", { id: checkout.requests[0].id, ok: true });
  for (let fallback of [true, false])
    for (let edit of [true, false]) {
      await db.exec(
        "delete from attendance.logs where day=current_date and mock",
      );
      await boss("config", { ...data.cfg, fallback, edit });
      let p = { kind: "in", mode: "fallback", mock: true, reason: "테스트" };
      let d = await staff("record", p);
      assert.equal(d.requests[0].state, fallback ? "pending" : "auto");
      await assert.rejects(staff("record", p));
      if (fallback) {
        await assert.rejects(
          staff("decide", { id: d.requests[0].id, ok: true }),
        );
        await boss("decide", { id: d.requests[0].id, ok: true });
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
      await staff("record", {
        kind: "out",
        mode: "gps",
        mock: true,
        office: data.cfg.office,
      });
      d = await staff("record", {
        ...p,
        mode: "edit",
        day: data.logs.at(-1).day,
        time: "08:30",
      });
      assert.equal(d.requests[0].state, edit ? "pending" : "auto");
      assert.ok(d.requests[0].old);
      if (edit)
        await boss("decide", { id: d.requests[0].id, ok: false, note: "반려" });
    }
  console.log(
    "PASS · roles, GPS consent, duplicate prevention, 4 approval combinations, history",
  );
} finally {
  await db.close();
}
