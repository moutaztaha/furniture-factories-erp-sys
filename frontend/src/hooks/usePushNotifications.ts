// ============================================================
// usePushNotifications - Subscribe to Web Push + auto-register
// ============================================================

import { useEffect, useRef } from 'react';
import api from '../api/client';
import { useAuthStore } from '../store/authStore';
import { useRuntimeSettingsStore } from '../store/runtimeSettingsStore';

// Convert VAPID URL-safe base64 to Uint8Array
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function usePushNotifications() {
  const { isAuthenticated } = useAuthStore();
  const pushEnabled = useRuntimeSettingsStore((state) => state.settings.notifications.pushEnabled);
  const runtimeLoaded = useRuntimeSettingsStore((state) => state.loaded);
  const subscribedRef = useRef(false);

  useEffect(() => {
    if (!isAuthenticated || !runtimeLoaded || !pushEnabled || subscribedRef.current) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;

    const subscribeToPush = async () => {
      try {
        // 1. Get VAPID public key from backend
        const { data: vapid } = await api.get('/push/vapid-key');
        if (!vapid.publicKey) return;

        // 2. Wait for service worker to be ready
        const registration = await navigator.serviceWorker.ready;

        // 3. Check if already subscribed
        let subscription = await registration.pushManager.getSubscription();

        if (!subscription) {
          // 4. Request permission
          const permission = await Notification.requestPermission();
          if (permission !== 'granted') return;

          // 5. Subscribe to push
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapid.publicKey) as any,
          });
        }

        // 6. Send subscription to backend
        const subJson = subscription.toJSON();
        await api.post('/push/subscribe', {
          endpoint: subJson.endpoint,
          keys: {
            p256dh: subJson.keys?.p256dh,
            auth: subJson.keys?.auth,
          },
        });

        subscribedRef.current = true;
        console.log('[Push] Subscribed successfully');
      } catch (err) {
        // Silently ignore push service errors (usually from local dev or incompatible browsers)
      }
    };

    // Register our custom push service worker alongside the PWA one
    navigator.serviceWorker.register('/sw-push.js', { scope: '/' })
      .then(() => subscribeToPush())
      .catch(() => subscribeToPush()); // try anyway with existing SW

    // Handle navigation messages from service worker
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'NAVIGATE' && event.data.url) {
        window.location.href = event.data.url;
      }
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);

    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage);
    };
  }, [isAuthenticated, pushEnabled, runtimeLoaded]);
}
