import assert from "node:assert/strict";
import { createNaverMapsLoader } from "./src/naver-maps.js";
const core = { Map: class {}, Circle: class {}, Marker: class {} };
function fake() {
  const win = { dispatchEvent() {} };
  const scripts = [];
  const doc = {
    createElement: () => ({
      remove() {
        this.removed = true;
      },
    }),
    head: {
      append(script) {
        scripts.push(script);
      },
    },
  };
  return { win, doc, scripts };
}
{
  const { win, doc, scripts } = fake();
  const load = createNaverMapsLoader("fake-public-id", win, doc);
  const first = load();
  assert.equal(load(), first);
  assert.match(
    scripts[0].src,
    /submodules=geocoder&callback=inoutNaverMapsReady/,
  );
  let completed = false;
  first.then(() => {
    completed = true;
  });
  win.naver = { maps: { ...core } };
  scripts[0].onload();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(completed, false);
  win.naver.maps.Service = { geocode() {}, reverseGeocode() {} };
  win.inoutNaverMapsReady();
  assert.equal(await first, win.naver.maps);
  assert.equal(await load(), win.naver.maps);
  assert.equal(scripts.length, 1);
}
{
  const { win, doc, scripts } = fake();
  const load = createNaverMapsLoader("fake-public-id", win, doc);
  const first = load();
  scripts[0].onerror();
  await assert.rejects(first, /연결에 실패/);
  const second = load();
  assert.equal(scripts.length, 2);
  win.navermap_authFailure();
  await assert.rejects(second, /인증에 실패/);
}
console.log(
  "PASS · delayed NAVER geocoder readiness, callback, retry and auth failure",
);
