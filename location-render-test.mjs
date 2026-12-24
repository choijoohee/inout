import { transformWithOxc } from "vite";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import assert from "node:assert/strict";
const file = "src/LocationHelp.jsx";
const { code } = await transformWithOxc(readFileSync(file, "utf8"), file, {
  lang: "jsx",
});
const esm = code.replace(
  /from "([^"]+)"/g,
  (_, id) => 'from "' + import.meta.resolve(id) + '"',
);
const { default: Help } = await import(
  "data:text/javascript;base64," + Buffer.from(esm).toString("base64")
);
globalThis.location = { origin: "https://example.invalid" };
globalThis.window = { matchMedia: () => ({ matches: false }) };
Object.defineProperty(navigator, "standalone", { value: true });
Object.defineProperty(navigator, "userAgent", { value: "iPhone" });
for (const issue of [1, 2, 3, "accuracy", "hidden", "unsupported"]) {
  const html = renderToStaticMarkup(
    createElement(Help, { issue, meters: 350, onFallback: () => {} }),
  );
  assert.match(html, /출퇴근 인증 재시도/);
  assert.match(html, /Safari용 주소 복사/);
  assert.match(html, /위치 인증 없이 대체 등록/);
  if (issue === "accuracy") assert.match(html, /350m/);
}
console.log("PASS · iPhone standalone location help, all six outcomes");

for (const issue of ["guide", 1]) {
  const html = renderToStaticMarkup(createElement(Help, { issue }));
  for (const text of [
    issue === "guide" ? "위치 권한 설정 안내" : "위치 권한 확인 방법",
    "위치 권한만 확인",
    "앱을 사용하는 동안",
    "정확한 위치",
    "페이지 메뉴",
    "출퇴근도 기록하지 않습니다",
  ])
    assert.ok(html.includes(text), text);
  if (issue === "guide") {
    assert.doesNotMatch(html, /인증 재시도|대체 등록/);
    assert.match(html, /Android/);
    assert.match(html, /정확한 위치 사용도 활성화/);
  }
}
