import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createDemo, call, admin, employee } from "./demo.mjs";
const db = await createDemo();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const base = process.argv[2] || "https://inout-gps-poc.vercel.app";
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    permissions: ["geolocation"],
    geolocation: { latitude: 35.155012, longitude: 129.055123, accuracy: 8 },
  });
  const p = await context.newPage();
  p.setDefaultTimeout(9000);
  p.on("pageerror", (e) => console.log(e.message));
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await p.goto(base + "/?gps");
  await p.getByText("직원 로그인").waitFor();
  await p.getByRole("button", { name: "로그인", exact: true }).waitFor();
  await click("초대 코드로 회원가입");
  await p.locator('input[name="code"]').waitFor();
  await p.getByText("개인정보 처리방침과 동의서 보기").click();
  await p.getByText("개인위치정보 이용 동의", { exact: true }).waitFor();
  console.log("Legacy trial URL closed, login, invitation and consent UI OK");
  // Inject an isolated local backend for the signed-in screens. No real credentials.
  let user = admin;
  await db.exec(
    'update attendance.options set mock=false,config=config||\'{"office":"","lat":null,"lng":null}\'',
  );
  await p.route("**/auth/v1/**", (route) =>
    route.fulfill({
      json: {
        access_token: "local-only",
        expires_in: 3600,
        refresh_token: "local-only",
        token_type: "bearer",
        user: { id: user },
      },
    }),
  );
  await p.route("**/rest/v1/rpc/inout", async (route) => {
    const { action, p: args } = route.request().postDataJSON();
    if (action === "record") assert(!("lat" in args || "lng" in args));
    await route.fulfill({ json: await call(db, user, action, args) });
  });
  await db.exec("create role service_role;");
  await db.exec(
    readFileSync(
      "supabase/migrations/20261224153715_attendance_alerts.sql",
      "utf8",
    ).split("-- Hosted scheduler")[0],
  );
  await p.route("**/rest/v1/rpc/inout_alerts", async (route) => {
    const { op, p: args } = route.request().postDataJSON();
    const json = await db.transaction(async (tx) => {
      await tx.query("select set_config('test.uid',$1,true)", [user]);
      await tx.exec("set local role authenticated");
      return (
        await tx.query("select public.inout_alerts($1,$2) as data", [
          op,
          JSON.stringify(args),
        ])
      ).rows[0].data;
    });
    await route.fulfill({ json });
  });
  await p.goto(base);
  await p.locator("[name=id]").fill("localstaff");
  await p.locator("[name=password]").fill("local-test-only");
  await click("로그인");
  await p.getByRole("button", { name: "알림 0건" }).click();
  await click("알림 설정");
  assert.equal(
    await p.getByText("테스트 알림 받기", { exact: true }).count(),
    0,
  );
  assert.equal(await p.locator(".week input").count(), 7);
  await p.getByRole("checkbox", { name: "토요일", exact: true }).check();
  await p.getByRole("checkbox", { name: "수요일", exact: true }).uncheck();
  assert.equal(
    await p.getByRole("checkbox", { name: "토요일", exact: true }).isChecked(),
    true,
  );
  assert.equal(
    await p.getByRole("checkbox", { name: "수요일", exact: true }).isChecked(),
    false,
  );
  await p.getByLabel("출근 알림", { exact: true }).check();
  await p.getByLabel("퇴근 알림", { exact: true }).check();
  await p.getByLabel("출근 예정 시각").fill("10:00");
  await click("알림 시간 저장");
  await p.getByText("알림 시간을 저장했습니다.").waitFor();
  await p.getByRole("button", { name: "닫기" }).click();
  await db.exec("select attendance.remind('2030-01-07 09:50+09')");
  await p.getByRole("button", { name: "알림 0건" }).click();
  await p.getByText(/출근 10분 전입니다/).waitFor();
  await click("모두 읽음");
  await p.getByText("모두 읽음").waitFor({ state: "hidden" });
  await p.getByRole("button", { name: "닫기" }).click();
  assert.equal(
    await p.evaluate(
      async () => !!(await navigator.serviceWorker.ready).active,
    ),
    true,
  );
  console.log(
    "Mobile alert preferences, reminder, read state and service worker OK",
  );
  await click("근무지 등록");
  await p.locator("[name=office]").fill("부산 사무실");
  await click("현재 위치로 좌표 채우기");
  await p.waitForFunction(
    () => document.querySelector("[name=lat]").value === "35.155012",
  );
  await click("설정 저장");
  await p.getByText("직원 초대 코드 발급").waitFor();
  assert.equal((await call(db, employee, "read")).cfg.lng, 129.055123);
  user = employee;
  await p.reload();
  await click("출근하기");
  await click("위치 이용 동의");
  await click("출근하기");
  await click("퇴근하기");
  await p.getByText("퇴근 완료", { exact: true }).first().waitFor();
  console.log(
    "Mobile UI with isolated DB: admin GPS setup and employee attendance OK",
  );
} finally {
  await browser.close();
  await db.close();
}
