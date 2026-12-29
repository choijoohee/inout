import vm from "node:vm";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const listeners = {},
  logs = [],
  messages = [];
const show = Promise.withResolvers();
const self = {
  addEventListener: (type, handler) => (listeners[type] = handler),
  registration: { showNotification: () => show.promise },
  clients: {
    matchAll: async () => {
      throw Error("window unavailable");
    },
  },
};
vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
  self,
  console: { info: (_, entry) => logs.push(entry), warn() {} },
  // IndexedDB is deliberately unavailable here.
});
function send(id) {
  let work;
  listeners.push({
    data: { json: () => ({ id, message: "private" }) },
    waitUntil: (p) => (work = p),
  });
  return work;
}
const first = send("1");
assert.equal(logs.length, 0);
show.resolve();
await first;
assert(logs[0].displayed);
assert(!JSON.stringify(logs).includes("private"));
self.clients.matchAll = async () => [
  {
    postMessage() {
      throw Error("closed tab");
    },
  },
  { postMessage: (m) => messages.push(m) },
];
await send("2");
assert.deepEqual(messages, ["alerts"]);
self.registration.showNotification = async () => {
  throw new TypeError("denied");
};
await assert.rejects(send("3"), /denied/);
assert.equal(logs[2].error, "TypeError");
assert(logs[2].failed);
assert.equal(logs[2].displayed, undefined);
console.log(
  "PASS · failed window lookup, closed tab, unavailable IndexedDB, display failure",
);
