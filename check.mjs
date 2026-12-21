import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1300, height: 970 } });
  p.on("pageerror", (e) => console.log(e.message));
  await p.goto("http://localhost:5173/?local-demo");
  p.setDefaultTimeout(6000);
  const click = (t) => p.getByText(t, { exact: true }).first().click();
  await p.waitForTimeout(1800);
  console.log((await p.locator("body").innerText()).slice(0, 200));
  await p.screenshot({ path: "/tmp/inout.png" });
  await p.setViewportSize({ width: 390, height: 850 });
  await p.screenshot({ path: "/tmp/inout-sm.png" });
  await click("모의 인증");
  await p.locator("select").selectOption("201");
  await click("모의 인증 사용");
  await click("출근하기");
  await p.locator("textarea").fill("현장 테스트");
  await click("승인 요청");
  await p.locator(".avatar").click();
  await click("관리자 화면으로 전환");
  await click("관리자");
  await click("처리");
  await click("처리 확정");
  await p.locator(".avatar").click();
  await click("직원 화면으로 전환");
  await click("퇴근하기");
  await p.getByText("퇴근 완료", { exact: true }).first().waitFor();
  await click("모의 인증");
  p.once("dialog", (d) => d.accept());
  await click("로컬 체험 초기화");
  await p
    .locator(".punch")
    .getByText("출근하기")
    .or(p.getByText("출근하기"))
    .first()
    .waitFor();
  await click("모의 인증");
  await click("실제 위치 사용");
  await click("출근하기");
  await click("위치 이용 동의");
  await p.context().grantPermissions(["geolocation"]);
  await p
    .context()
    .setGeolocation({ latitude: 37.5665123, longitude: 126.9781234 });
  let bodies = [];
  p.on("request", (r) => bodies.push(r.postData() || ""));
  await click("출근하기");
  await p.getByText("퇴근하기", { exact: true }).waitFor();
  if (bodies.some((x) => /37.5665123|126.9781234|latitude|longitude/.test(x)))
    throw Error("coord");
  await click("실제 위치");
  p.once("dialog", (d) => d.accept());
  await click("로컬 체험 초기화");
  await p.waitForTimeout(600);
  console.log("gps check ok");
  p.on("response", (r) => {
    if (r.url().includes("inout_notice")) console.log("notice", r.status());
  });
  await p.goto("http://localhost:5173/?cloud");
  await click("초대 코드로 회원가입");
  await click("가입하기");
  await click("개인정보 처리방침과 동의서 보기");
  await p.getByText("개인위치정보 이용 동의", { exact: true }).waitFor();
  console.log("browser OK");
} finally {
  await browser.close();
}
