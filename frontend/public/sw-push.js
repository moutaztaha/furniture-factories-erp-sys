// ============================================================
// Custom Service Worker — Push notification handler
// ============================================================

// Handle Push Events
self.addEventListener('push', function(event) {
  if (!event.data) return;

  var payload;
  try {
    payload = event.data.json();
  } catch (e) {
    payload = { title: 'PMS', body: event.data.text() };
  }

  var options = {
    body: payload.body,
    icon: payload.icon || '/pms-icon-512.png',
    badge: '/pms-icon-512.png',
    tag: payload.tag || 'pms-notification',
    data: { url: payload.url || '/' },
    vibrate: [200, 100, 200],
    requireInteraction: true,
  };

  event.waitUntil(
    self.registration.showNotification(payload.title, options)
  );
});

// Handle Notification Click
self.addEventListener('notificationclick', function(event) {
  event.notification.close();

  var url = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'NAVIGATE', url: url });
          return;
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
