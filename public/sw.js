// Keep a bounded device-local trace without notification text or subscriptions.
function trace(entry) {
  console.info("attendance-push", entry);
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("inout-push", 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore("events", { autoIncrement: true });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("events", "readwrite");
      const store = tx.objectStore("events");
      const add = store.add(entry);
      add.onsuccess = () => {
        if (add.result > 100)
          store.delete(IDBKeyRange.upperBound(add.result - 100));
      };
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  }).catch(() => console.warn("Push trace unavailable"));
}

async function refreshTabs() {
  const tabs = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  for (const tab of tabs) {
    try {
      tab.postMessage("alerts");
    } catch {
      console.warn("Could not refresh an alert tab");
    }
  }
}

async function display(event) {
  const received = Date.now();
  let id;
  try {
    const payload = event.data.json();
    id = payload.id;
    // A separate SVG icon load can stall behind main-thread layout in Chrome.
    await self.registration.showNotification("inout · 근태 알림", {
      body: payload.message,
      tag: id,
    });
  } catch (error) {
    await trace({ id, received, failed: Date.now(), error: error.name });
    throw error;
  }
  await Promise.all([
    trace({ id, received, displayed: Date.now() }),
    refreshTabs().catch(() => console.warn("Could not list alert tabs")),
  ]);
}

self.addEventListener("push", (event) => {
  event.waitUntil(display(event));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const tab = tabs.find(
        (t) => new URL(t.url).origin === self.location.origin,
      );
      if (tab) {
        await tab.focus();
        tab.postMessage("open-alerts");
      } else await self.clients.openWindow("/?alerts");
    })(),
  );
});
