import assert from "node:assert/strict";
import { observeMapFrame } from "./src/map-size.js";
const callbacks = new Map();
let next = 0;
globalThis.requestAnimationFrame = (fn) => {
  const id = ++next;
  callbacks.set(id, fn);
  return id;
};
globalThis.cancelAnimationFrame = (id) => callbacks.delete(id);
function tick() {
  for (const [id, fn] of [...callbacks]) {
    callbacks.delete(id);
    fn();
  }
}
let observer;
globalThis.ResizeObserver = class {
  constructor(fn) {
    this.fn = fn;
    observer = this;
  }
  observe(el) {
    this.observed = el;
  }
  disconnect() {
    this.dead = true;
  }
};
const frame = { clientWidth: 360, clientHeight: 280 };
const host = { clientWidth: 360, clientHeight: 280 };
const called = [];
const map = {
  setSize(size) {
    called.push(size);
    host.clientWidth = size.width;
    host.clientHeight = size.height;
  },
};
const maps = {
  Size: class {
    constructor(width, height) {
      this.width = width;
      this.height = height;
    }
  },
};
const stop = observeMapFrame(frame, host, map, maps);
assert.equal(observer.observed, frame);
observer.fn();
tick();
assert.equal(called.length, 0);
frame.clientWidth = 320;
observer.fn();
tick();
assert.equal(called.length, 1);
assert.equal(called[0].width, 320);
assert.equal(called[0].height, 280);
for (let i = 0; i < 10; i++) {
  observer.fn();
  tick();
}
assert.equal(called.length, 1);
frame.clientHeight = 0;
observer.fn();
tick();
assert.equal(called.length, 1);
stop();
assert.ok(observer.dead);
console.log(
  "PASS · stable map frame, responsive resizing, no recursive shrinking",
);
