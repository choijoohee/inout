import assert from "node:assert/strict";
import { createDemo, call } from "./demo.mjs";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
const db = await createDemo();
try {
  await db.exec(
    "create role service_role; alter table auth.users add column raw_app_meta_data jsonb;update attendance.options set mock=false,code=repeat('1',64),config=config||'{\"office\":\"\"}';",
  );
  await db.exec(readFileSync("supabase/access.sql", "utf8"));
  async function join(id, token) {
    const uid = randomUUID();
    await db.query(
      "insert into auth.users(id,email,raw_app_meta_data) values($1,$2,$3)",
      [
        uid,
        id + "@inout.invalid",
        JSON.stringify({
          invite_digest: token,
          display_name: id,
          terms: "2.0",
          gps: true,
        }),
      ],
    );
    return uid;
  }
  const boss = await join("boss", "1".repeat(64));
  const invite = (uid) =>
    db.transaction(async (t) => {
      await t.query("select set_config('test.uid',$1,true)", [uid]);
      await t.exec("set local role authenticated");
      return (await t.query("select public.inout_invite() as code")).rows[0]
        .code;
    });
  await assert.rejects(invite(boss));
  const cfg = {
    office: "부산",
    lat: 35.12,
    lng: 129.11,
    contact: "담당",
    company: "회사",
    mail: "staff@example.org",
    days: 90,
    edit: true,
    fallback: true,
  };
  const result = await call(db, boss, "config", cfg);
  const token = createHash("sha256")
    .update(await invite(boss))
    .digest("hex");
  const staff = await join("staff", token);
  await assert.rejects(join("reuse", token));
  await assert.rejects(invite(staff));
  assert.equal((await call(db, staff, "read")).cfg.lat, undefined);
  await call(db, boss, "approveUser", { id: staff });
  const p = {
    office: cfg.office,
    kind: "in",
    mode: "gps",
    revision: result.cfg.revision,
  };
  await assert.rejects(call(db, staff, "record", { ...p, mock: true }));
  await assert.rejects(call(db, staff, "record", { ...p, revision: 0 }));
  await call(db, staff, "record", p);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(
    (await call(db, staff, "record", { ...p, kind: "out" })).logs.length,
    2,
  );
  console.log(
    "PASS · initial admin, site setup, invite, approval, mock and stale site rejection, in/out",
  );
} finally {
  await db.close();
}
