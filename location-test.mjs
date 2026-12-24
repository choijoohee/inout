import assert from "node:assert/strict";
import { locate } from "./src/location.js";
globalThis.window = { isSecureContext: true };
globalThis.document = { hidden: false };
let samples = [],
  calls = 0;
Object.defineProperty(navigator, "geolocation", {
  value: {
    getCurrentPosition(success, fail, options) {
      calls++;
      assert.equal(options.maximumAge, 0);
      assert.equal(options.enableHighAccuracy, true);
      const accuracy = samples.shift();
      if (accuracy < 0) return fail({ code: -accuracy });
      success({ coords: { accuracy, latitude: 37, longitude: 127 } });
    },
  },
});
const timer = globalThis.setTimeout;
try {
  globalThis.setTimeout = (fn) => queueMicrotask(fn);
  samples = [-1];
  await assert.rejects(locate(), { code: 1 });
  assert.equal(calls, 1);
  samples = [600, -2, 300, 20];
  assert.equal((await locate()).accuracy, 20);
  assert.equal(calls, 5);
  samples = [600, 501, 400, 500];
  await assert.rejects(locate(), { code: "accuracy", meters: 400 });
  for (const error of [2, 3]) {
    samples = Array(4).fill(-error);
    await assert.rejects(locate(), { code: error });
  }
  samples = [200];
  assert.equal((await locate()).accuracy, 200);
  document.hidden = true;
  await assert.rejects(locate(), { code: "hidden" });
  console.log(
    "PASS · geolocation permission, accuracy, recovery, timeout, foreground",
  );
} finally {
  globalThis.setTimeout = timer;
}
