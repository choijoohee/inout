import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5197 },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  if (process.env.OFFLINE_MAP)
    await page.route("https://**/*", (route) => route.abort());
  page.on("pageerror", (e) => console.error(e.message));
  const click = (text) => page.getByText(text, { exact: true }).first().click();
  await page.goto(server.resolvedUrls.local[0] + "?local-demo");
  const role = async (boss) => {
    await page.evaluate((v) => (sessionStorage.boss = v), boss);
    await page.reload();
    await page.locator("nav").waitFor();
  };
  await role("yes");
  await click("관리자");
  const menu = page.locator(".admin-menu");
  for (const [tab, heading] of [["직원", "직원 관리"], ["기록", "처리 이력"], ["설정", "승인 정책"], ["휴가", "휴가 설정"]]) {
    await menu.getByText(tab, { exact: true }).click();
    await page.getByRole("heading", { name: heading }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  await page.getByLabel("반반차 · 0.25일").check();
  await click("휴가 유형 저장");
  await page.getByText("휴가 유형을 저장했습니다.").waitFor();
  await page.locator("input[name=amount]").fill("1");
  await click("부여량 저장");
  await page.getByText(/신청 가능 1일 ·/).waitFor();
  await role("no");
  assert.equal(await page.locator(".leave").count(), 0);
  assert.equal(await page.locator(".records .head span").count(), 5);
  assert.equal(await page.locator(".records .grid button").count(), 0);
  await click("출퇴근");
  await page.getByText("근태 정정 신청").waitFor();
  await page.locator(".records .head").getByText("정정").waitFor();
  assert.equal(await page.getByText("근태 신청 내역").count(), 0);
  await click("휴가");
  await page.getByText(/내 휴가 신청 내역/).waitFor();
  await page.getByRole("button", { name: "오전 전반" }).waitFor();
  assert.equal(await page.getByRole("button", { name: /오전 후반|오후 전반/ }).count(), 0);
  await click("오후 후반");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.locator(".leave-form").getByText("신청 후 잔여 0.75일").waitFor();
  const date = page.locator('.leave-form input[type="date"]');
  const appliedDate = await date.inputValue();
  await click("반반차 신청");
  await page.getByText("휴가 신청이 정상적으로 접수되었습니다.").waitFor();
  assert.equal(await date.inputValue(), "");
  const duplicate = page.getByText("이미 신청한 구간과 겹칩니다.");
  assert.equal(await duplicate.count(), 0);
  await date.fill(appliedDate);
  assert.equal(await duplicate.count(), 0);
  await click("오후 후반");
  await duplicate.waitFor();
  assert(await page.getByRole("button", { name: "반반차 신청" }).isDisabled());
  await page.getByText(/내 휴가 · 신청 가능 0.75일/).waitFor();
  await role("yes");
  await click("관리자");
  const reject = page.locator(".leave article").getByRole("button", { name: "반려" });
  const dialogs = [];
  const responses = ["", "   "];
  const handleDialog = async dialog => {
    dialogs.push([dialog.type(), dialog.message()]);
    if (dialog.type() === "alert") await dialog.accept();
    else if (responses.length) await dialog.accept(responses.shift());
    else await dialog.dismiss();
  };
  page.on("dialog", handleDialog);
  await reject.click();
  page.off("dialog", handleDialog);
  const ask = ["prompt", "반려 사유를 입력하세요."];
  const warning = ["alert", "반려 사유를 입력해야 합니다."];
  assert.deepEqual(dialogs, [ask, warning, ask, warning, ask]);
  await page.getByText("휴가 승인 대기 · 1").waitFor();
  await page.locator(".leave article button").first().click();
  await page.getByText("휴가 승인 대기 · 0").waitFor();
  await role("no");
  await click("휴가");
  await page.getByText(/내 휴가 · 신청 가능 0.75일/).waitFor();
  await page.locator("nav button").nth(1).click();
  await page.getByText("반반차 · 오후 후반").waitFor();
  console.log("PASS · mobile quarter leave");
} finally {
  await browser?.close();
  await server.close();
}
