import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5197 },
});
let browser;
try {
  await server.listen();
  const mini = !!process.env.MINI;
  browser = mini
    ? await webkit.launch()
    : await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: mini,
    hasTouch: mini,
  });
  page.setDefaultTimeout(5000);
  if (process.env.OFFLINE_MAP)
    await page.route("https://**/*", (route) => route.abort());
  page.on("pageerror", (e) => console.error(e.message));
  const click = (text) => page.getByText(text, { exact: true }).first().click();
  await page.goto(server.resolvedUrls.local[0] + "?local-demo");
  let adminView = false;
  const role = async (boss) => {
    adminView = boss === "yes";
    await page.evaluate((v) => (sessionStorage.boss = v), boss);
    await page.reload();
    await page.locator("nav").waitFor();
  };
  await page.route("**/demo-api", async (route) => {
    const { action, p } = route.request().postDataJSON();
    if (!action.startsWith("schedule.")) return route.continue();
    const response = await route.fetch();
    const rows = await response.json();
    if (adminView) {
      assert.deepEqual(rows.map(row => row.name), ["이현우", "김민지"]);
    } else if (Array.isArray(rows)) {
      assert.ok(rows.every((row) => row.name !== "이현우"));
      rows.push({ id: "fixture", name: "동료", days: {} });
      const tue = new Date(Date.parse(p.day) + 86400000)
        .toISOString()
        .slice(0, 10);
      rows[1].base = "09:00–18:00";
      rows[1].leave = { [p.day]: 4, [tue]: 2 };
      rows[1].leaveSlots = { [tue]: [{ slot: 0, units: 2 }] };
    }
    await route.fulfill({ response, json: rows });
  });
  await click("근무시간");
  await page
    .locator(".daily-list")
    .getByText("휴가", { exact: true })
    .waitFor();
  await page
    .locator(".daily-list")
    .getByText("14:00–18:00", { exact: true })
    .waitFor();
  await page.locator(".schedule select").waitFor();
  assert.doesNotMatch(
    await page.locator(".schedule select").textContent(),
    /하루만/,
  );
  for (const width of [320, 360, 768, 1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    const layout = await page.locator(".schedule form").evaluate((form) => {
      const bounds = form.getBoundingClientRect();
      const fields = [...form.querySelectorAll("input[type=time]")].map((el) =>
        el.getBoundingClientRect(),
      );
      return {
        fits: fields.every(
          (f) =>
            f.left >= bounds.left - 1 &&
            f.right <= bounds.right + 1 &&
            f.right <= innerWidth,
        ),
        stacked: fields[0].bottom <= fields[1].top,
        narrow: bounds.width <= 360,
      };
    });
    if (width === 375) assert.ok(layout.stacked);
    assert.ok(layout.fits, String(width));
    assert.equal(layout.stacked, layout.narrow);
  }
  assert.ok(await page.locator("[name=start]").isEnabled());
  await click("‹ 이전 주");
  const scope = page.locator(".schedule select");
  await scope.selectOption("week");
  assert.ok(await page.locator("[name=start]").isDisabled());
  await scope.selectOption({ index: 1 });
  const alerts = [];
  page.on("dialog", async (dialog) => {
    alerts.push([dialog.type(), dialog.message()]);
    await dialog.accept();
  });
  await click("저장");
  assert.deepEqual(alerts, [["alert", "이전 주 일정은 수정할 수 없습니다."]]);
  await click("다음 주 ›");
  await scope.waitFor();
  await click("다음 주 ›");
  const lunch = page.getByRole("checkbox", { name: "점심시간 사용" });
  await lunch.uncheck();
  await page
    .locator(".schedule output")
    .getByText("근무 예정 09:00–17:00")
    .waitFor();
  await click("저장");
  await page.locator(".daily-list").getByText("09:00–17:00").first().waitFor();
  await page.reload();
  await click("근무시간");
  await click("다음 주 ›");
  await page.locator(".daily-list").getByText("09:00–17:00").first().waitFor();
  assert.equal(await lunch.isChecked(), false);
  await lunch.check();
  await click("저장");
  const list = page.locator(".daily-list");
  await list.getByText("09:00–18:00").first().waitFor();
  assert.equal(await list.locator("section").count(), 5);
  assert.equal(await list.locator("section").first().locator("li").count(), 2);
  assert.ok(await page.locator(".weekgrid").isHidden());
  await page.locator(".schedule select").selectOption({ index: 1 });
  await page.locator("[name=start]").fill("10:00");
  await click("저장");
  await list.locator(".special").waitFor();
  await role("yes");
  await click("근무시간");
  await click("다음 주 ›");
  await page.locator(".schedule form").waitFor();
  assert.match(await list.textContent(), /이현우/);
  assert.equal(await list.locator(".special").innerText(), "10:00–18:00");
  await click("다음 주 ›");
  await list.getByText("09:00–18:00", { exact: true }).first().waitFor();
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.ok(await list.isHidden());
  assert.ok(await page.locator(".weekgrid").isVisible());
  assert.equal(await page.locator(".weekgrid thead th").count(), 6);
  assert.doesNotMatch(await list.textContent(), /\([토일]\)/);
  assert.equal(await list.locator(".special").count(), 0);
} finally {
  await browser?.close();
  await server.close();
}
