import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { call, createDemo, employee, admin } from "./demo.mjs";
import {
  workRadius,
  validPoint,
  withinWorkRadius,
} from "./src/worksite-config.js";
const db = await createDemo();
try {
  await db.exec(
    "update attendance.options set config=config-'radius'-'address'",
  );
  await db.exec(
    readFileSync("supabase/migrations/20261225020000_worksite_map.sql", "utf8"),
  );
  const initial = (await call(db, admin, "read")).cfg;
  assert.equal(initial.radius, 200);
  const changed = {
    ...initial,
    radius: 350,
    address: "서울특별시 중구 세종대로 110",
  };
  await call(db, admin, "config", changed);
  const cfg = (await call(db, employee, "read")).cfg;
  assert.equal(cfg.radius, 350);
  assert.equal(cfg.address, changed.address);
  assert.equal(cfg.revision, initial.revision + 1);
  for (const invalid of [0, 5001, 12.5, "100", null])
    await assert.rejects(
      call(db, admin, "config", { ...changed, radius: invalid }),
    );
  await assert.rejects(call(db, employee, "config", changed));
  const { radius, address, ...oldPayload } = changed;
  await call(db, admin, "config", oldPayload);
  assert.equal((await call(db, employee, "read")).cfg.radius, 350);
  assert.equal(workRadius({}), 200);
  assert.equal(workRadius(cfg), 350);
  assert.equal(withinWorkRadius(350, cfg), true);
  assert.equal(withinWorkRadius(351, cfg), false);
  assert.equal(withinWorkRadius(NaN, cfg), false);
  assert.equal(withinWorkRadius(201, {}), false);
  assert.equal(validPoint({ lat: "", lng: "" }), false);
  assert.equal(validPoint({ lat: "37.5", lng: "127" }), true);
  console.log(
    "PASS · workplace migration, radius/address persistence, validation and authorization",
  );
} finally {
  await db.close();
}
