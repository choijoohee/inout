import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 750 } });
  page.setDefaultTimeout(10000);
  await page.route("**/demo-api", (route) =>
    route.fulfill({
      json: {
        me: { role: "member", id: 1, name: "테스트", gps: true },
        mock: true,
        cfg: { office: "테스트", fallback: true },
      },
    }),
  );
  await page.addInitScript(() => {
    let code = 2;
    navigator.geolocation.getCurrentPosition = (_, fail) => fail({ code });
    window.switchError = () => {
      code = 3;
    };
  });
  await page.goto("http://localhost:5173/?local-demo");
  const click = (t) => page.getByText(t, { exact: true }).first().click();
  await click("위치 권한");
  await click("위치 권한만 확인");
  await page.getByText(/현재 위치를 찾을 수 없습니다/).waitFor();
  await click("확인");
  await click("모의 인증");
  await click("실제 위치 사용");
  await click("출근하기");
  await page.getByText(/현재 위치를 찾을 수 없습니다/).waitFor();
  await page.evaluate(() => window.switchError());
  await click("출퇴근 인증 재시도");
  await page.getByText(/시간이 초과/).waitFor();
  await click("위치 인증 없이 대체 등록");
  await page.locator("textarea").waitFor();
  console.log("직원 위치 오류, 시간 초과, 대체 등록 OK");
} finally {
  await browser.close();
}
