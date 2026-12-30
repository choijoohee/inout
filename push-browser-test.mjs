import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";

const server = await createServer({
  plugins: [
    {
      name: "push-test",
      resolveId(id) {
        if (id === "/push-test.js") return id;
      },
      load(id) {
        if (id === "/push-test.js")
          return `
    import "/src/style.css";
    import React from "react";
    import {createRoot} from "react-dom/client";
    import Alerts from "/src/Alerts.jsx";
    const settingsHost = document.body.appendChild(document.createElement("div"));
    createRoot(document.getElementById("root")).render(React.createElement(Alerts,{settingsHost,me:{role:"member"}}));
  `;
      },
    },
  ],
  server: { host: "127.0.0.1", port: 5179, open: false },
});
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({ permissions: ["notifications"] });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => console.error(e));
  const cdp = await context.newCDPSession(page);
  let registrationId;
  cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
    for (const r of registrations)
      if (r.scopeURL === origin + "/") registrationId = r.registrationId;
  });
  await cdp.send("ServiceWorker.enable");
  const saving = Promise.withResolvers(),
    release = Promise.withResolvers();
  let reads = 0,
    count = 0;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/rest/v1/rpc/inout_alerts") {
      const { op } = route.request().postDataJSON();
      if (op === "schedule") {
        saving.resolve();
        await release.promise;
        count = 4;
      } else reads++;
      return route.fulfill({ json: { count, items: [], subscribed: true } });
    }
    if (url.pathname === "/src/main.jsx")
      return route.fulfill({
        contentType: "text/javascript",
        body: 'import "/push-test.js";',
      });
    if (url.origin !== origin) return route.abort();
    return route.continue();
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(origin);
  await page.locator(".alert-bell").click();
  await page.locator("dialog").getByRole("button", { name: "알림 설정" }).click();
  await page.getByText("출근 알림").click();
  assert(await page.getByLabel("출근 예정 시각").isEnabled());
  for (const height of [812, 560]) {
    await page.setViewportSize({ width: 375, height });
    await page.getByLabel("일요일").scrollIntoViewIfNeeded();
    assert(await page.locator(".alert-content").evaluate(el => el.scrollWidth <= el.clientWidth));
    const save = await page.getByText("알림 시간 저장").boundingBox();
    assert(save.y + save.height <= height);
  }
  await page.getByLabel("알림 목록으로").click();
  await page.getByRole("button", { name: "닫기" }).click();
  await page.getByText("알림 설정", { exact: true }).click();
  await page.getByText("알림 시간 저장").click();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await saving.promise;
  const before = reads;
  assert(registrationId);
  const push = (id) =>
    cdp.send("ServiceWorker.deliverPushMessage", {
      origin,
      registrationId,
      data: JSON.stringify({ id, message: "local " + id }),
    });
  await page.evaluate(() => {
    window.updates = 0;
    navigator.serviceWorker.addEventListener("message", () => window.updates++);
    window.renderTimer = setInterval(
      () => (document.title = String(performance.now())),
      10,
    );
  });
  // Force synchronous layout work while the save request is still in flight.
  const started = page.waitForEvent(
    "console",
    (m) => m.text() === "layout-start",
  );
  const blocked = page.evaluate(() => {
    const start = Date.now();
    console.log("layout-start");
    const el = document.createElement("div");
    document.body.append(el);
    while (Date.now() - start < 1000) {
      el.style.width = (el.offsetWidth % 200) + 1 + "px";
    }
    el.remove();
    return [start, Date.now()];
  });
  await started;
  await Promise.all(["one", "two", "three", "four"].map(push));
  const [start, end] = await blocked;
  await page.waitForFunction(() => window.updates === 4);
  assert.equal(reads, before);
  const tags = () =>
    page.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications())
        .map((n) => n.tag)
        .sort(),
    );
  assert.deepEqual(await tags(), ["four", "one", "three", "two"]);
  release.resolve();
  await page.getByText("알림 시간을 저장했습니다.").waitFor();
  await page
    .getByRole("button", { name: "알림 4건", includeHidden: true })
    .waitFor({ state: "attached" });
  assert.equal(reads, before + 1);
  await page.evaluate(() => clearInterval(window.renderTimer));
  const logs = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const r = indexedDB.open("inout-push");
        r.onsuccess = () => {
          const q = r.result
            .transaction("events")
            .objectStore("events")
            .getAll();
          q.onsuccess = () => resolve(q.result);
          q.onerror = () => reject(q.error);
        };
      }),
  );
  assert.equal(logs.length, 4);
  assert(logs.every((x) => x.displayed >= x.received));
  assert(
    logs.every((x) => x.received >= start && x.displayed <= end),
    JSON.stringify({ start, end, logs }),
  );
  console.log(
    "Display API completed during blocked layout (ms from start)",
    logs.map((x) => x.displayed - start),
  );
  console.log(
    "PASS Chrome: 4 concurrent pushes, 4 registered notifications, 4 traces, 1 deferred refresh during schedule save",
  );
} finally {
  await browser?.close();
  await server.close();
}
