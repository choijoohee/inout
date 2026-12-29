import assert from "node:assert/strict";
import { webkit, chromium } from "playwright";
import { createServer } from "vite";
const server = await createServer({server:{host:"127.0.0.1",port:5197}});
try {
  await server.listen();
  for (const engine of [webkit, chromium]) {
    const browser = await engine.launch(engine === chromium ? {channel:"chrome"} : {});
    try {
      const page = await browser.newPage({isMobile:true,hasTouch:true,locale:"ko-KR"});
      await page.route("https://**/*", route => route.abort());
      await page.goto(server.resolvedUrls.local[0]+"?local-demo");
      await page.evaluate(()=>sessionStorage.boss="yes");
      await page.reload();
      await page.locator("nav").getByText("관리자").click();
      await page.locator(".admin-menu").getByText("휴가").click();
      await page.getByLabel("연차 · 1일").check();
      await page.getByText("휴가 유형 저장").click();
      await page.getByText("휴가 유형을 저장했습니다.").waitFor();
      for (const tab of ["근무시간","휴가"]) {
        await page.locator("nav").getByText(tab,{exact:true}).click();
        const fields = page.locator(".schedule form input[type=time], .schedule select, .leave-form input");
        await fields.first().waitFor({timeout:5000});
        for (const width of [320,375,390,430,440,768,820,1280]) {
          await page.setViewportSize({width,height:844});
          const sizes = await fields.evaluateAll(inputs => inputs.map(input => {
            const rect = input.getBoundingClientRect();
            const label = input.parentElement.getBoundingClientRect();
            const form = input.closest("form,.leave-form").getBoundingClientRect();
            return [rect.width,Math.abs(rect.left-label.left),Math.abs(rect.right-label.right),rect.right-form.right,input.scrollWidth-input.clientWidth,document.documentElement.scrollWidth-innerWidth];
          }));
          assert.equal(sizes.length, tab === "근무시간" ? 3 : 1);
          assert.ok(sizes.every(([size, ...overflow]) => size > 0 && overflow.every(n => n <= 1)),
            JSON.stringify({engine: engine.name(), tab, width, sizes}));
        }
      }
    } finally { await browser.close(); }
  }
} finally { await server.close(); }
