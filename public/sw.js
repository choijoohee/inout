self.addEventListener("push", (event) => {
  const { id, message } = event.data.json();
  event.waitUntil(
    Promise.all([
      self.registration.showNotification("inout · 근태 알림", {
        body: message,
        tag: id,
        icon: "/app-icon.svg",
      }),
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((tabs) => tabs.forEach((tab) => tab.postMessage("alerts"))),
    ]),
  );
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
