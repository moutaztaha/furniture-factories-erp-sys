// ============================================================
// Notification Helpers - Tab flash, Vibration, OS Notifications
// ============================================================

const originalTitle = document.title;
let flashInterval: ReturnType<typeof setInterval> | null = null;

/**
 * Flash the browser tab title to draw attention.
 * Alternates between a custom message and the original title.
 */
export function flashTabTitle(message: string, count?: number) {
  stopFlashTabTitle();
  const prefix = count && count > 0 ? `(${count}) ` : '';
  let show = true;
  flashInterval = setInterval(() => {
    document.title = show ? `${prefix}${message}` : originalTitle;
    show = !show;
  }, 1000);

  // Auto-stop when user focuses the tab
  const stopOnFocus = () => {
    stopFlashTabTitle();
    window.removeEventListener('focus', stopOnFocus);
  };
  window.addEventListener('focus', stopOnFocus);
}

/** Stop flashing and restore original title */
export function stopFlashTabTitle() {
  if (flashInterval) {
    clearInterval(flashInterval);
    flashInterval = null;
    document.title = originalTitle;
  }
}

/**
 * Vibrate the device (mobile only).
 * pattern: array of vibrate/pause durations in ms.
 */
export function vibrateDevice(pattern: number[] = [200, 100, 200, 100, 300]) {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {}
}

/** Strong vibration for nudge/bell */
export function vibrateNudge() {
  vibrateDevice([300, 150, 300, 150, 300, 150, 500]);
}

/** Light vibration for message */
export function vibrateMessage() {
  vibrateDevice([100, 50, 100]);
}

/**
 * Request notification permission from the user.
 * Returns true if granted.
 */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const result = await Notification.requestPermission();
  return result === 'granted';
}

/**
 * Show a native OS notification.
 * Works even when the browser tab is in the background.
 */
export function showOSNotification(
  title: string,
  options?: { body?: string; icon?: string; tag?: string; onClick?: () => void }
) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  try {
    const notification = new Notification(title, {
      body: options?.body,
      icon: options?.icon || '/pms-icon-512.png',
      tag: options?.tag,
      requireInteraction: true,
      silent: false,
    } as any);

    if (options?.onClick) {
      notification.onclick = () => {
        window.focus();
        options.onClick!();
        notification.close();
      };
    }

    // Auto-close after 10 seconds
    setTimeout(() => notification.close(), 10000);
  } catch {}
}
