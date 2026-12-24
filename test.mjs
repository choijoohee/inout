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
  await staff("record", {
    kind: "in",
    mode: "gps",
    mock: false,
    office: data.cfg.office,
  });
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
