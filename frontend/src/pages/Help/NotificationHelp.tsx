// ============================================================
// Notification Help Page - Battery optimization guide per brand
// ============================================================

import { useState, useEffect } from 'react';
import './NotificationHelp.css';

interface BrandGuide {
  brand: string;
  emoji: string;
  steps: string[];
}

const BRAND_GUIDES: BrandGuide[] = [
  {
    brand: 'Samsung (OneUI)',
    emoji: '📱',
    steps: [
      'Open **Settings** → **Battery and device care** → **Battery**',
      'Tap **Background usage limits**',
      'Under "Sleeping apps", find **PMS** and **remove it** from the list',
      'Under "Never sleeping apps", tap **+ Add** and select **PMS**',
      'Go back to **Settings** → **Apps** → **PMS** → **Battery** → Select **"Unrestricted"**',
    ],
  },
  {
    brand: 'Xiaomi / MIUI / HyperOS',
    emoji: '🔶',
    steps: [
      'Open **Settings** → **Battery & performance**',
      'Tap **App battery saver** (or "Battery optimization")',
      'Find **PMS** (or your browser) → Select **"No restrictions"**',
      'Go to **Settings** → **Apps** → **Manage apps** → **PMS** → **Autostart** → **Enable**',
      'In the same menu, tap **Battery saver** → Select **"No restrictions"**',
    ],
  },
  {
    brand: 'Huawei / EMUI',
    emoji: '🔴',
    steps: [
      'Open **Settings** → **Battery** → **App launch**',
      'Find **PMS** (or your browser) and **toggle OFF** "Manage automatically"',
      'A popup appears - enable ALL three toggles: **Auto-launch**, **Secondary launch**, **Run in background**',
      'Go to **Settings** → **Apps** → **PMS** → **Battery** → **Unmonitored**',
    ],
  },
  {
    brand: 'Oppo / Realme / ColorOS',
    emoji: '🟢',
    steps: [
      'Open **Settings** → **Battery** → **More battery settings**',
      'Disable **"Optimize battery use"** for PMS',
      'Go to **Settings** → **Apps** → **PMS** → **Battery usage** → **Allow background activity**',
      'Also enable: **Settings** → **Apps** → **Auto-launch management** → Turn ON for PMS',
    ],
  },
  {
    brand: 'Google Pixel / Stock Android',
    emoji: '🔵',
    steps: [
      'Open **Settings** → **Apps** → **PMS** (or your browser)',
      'Tap **Battery** → Select **"Unrestricted"**',
      'That\'s it! Stock Android has minimal restrictions',
    ],
  },
  {
    brand: 'iPhone / iOS (Safari)',
    emoji: '🍎',
    steps: [
      'Open the PMS app in **Safari** (not Chrome)',
      'Tap the **Share button** (□↑) → **"Add to Home Screen"**',
      'Open the installed PMS app from your Home Screen',
      'Go to **Settings** → **Notifications** → **PMS** → Turn ON **Allow Notifications**',
      'Make sure **Focus mode** (Do Not Disturb) is not blocking the app',
    ],
  },
  {
    brand: 'Vivo / Funtouch OS',
    emoji: '🟡',
    steps: [
      'Open **Settings** → **Battery** → **High background power consumption**',
      'Enable PMS (or your browser)',
      'Go to **Settings** → **Apps** → **Autostart manager** → Turn ON for PMS',
      'Go to **i Manager** → **App manager** → **Autostart** → Enable PMS',
    ],
  },
];

export default function NotificationHelpPage() {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushPermission, setPushPermission] = useState('default');
  const [swRegistered, setSwRegistered] = useState(false);

  useEffect(() => {
    setPushSupported('PushManager' in window && 'serviceWorker' in navigator);
    setPushPermission(Notification?.permission || 'default');
    navigator.serviceWorker?.ready.then(() => setSwRegistered(true)).catch(() => {});
  }, []);

  const testNotification = async () => {
    if (Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      setPushPermission(perm);
      if (perm !== 'granted') return;
    }
    if (Notification.permission === 'granted') {
      const reg = await navigator.serviceWorker?.ready;
      reg?.showNotification('✅ PMS Test Notification', {
        body: 'If you see this, notifications are working correctly!',
        icon: '/pms-icon-512.png',
        tag: 'test-notification',
      } as any);
    }
  };

  const renderSteps = (text: string) => {
    return text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  };

  return (
    <div className="help-page animate-fade-in">
      <h1>🔔 Enable Notifications</h1>
      <p className="help-subtitle">
        Follow the guide for your phone brand to make sure you receive alerts even when the app is in the background.
      </p>

      {/* -- Test Section ---------------------------- */}
      <div className="help-test-section">
        <h3>Test Your Notifications</h3>
        <p>Click the button below to send a test notification to this device</p>
        <button className="btn btn-primary" onClick={testNotification}>
          🔔 Send Test Notification
        </button>
        <div className="help-status">
          <div className={`help-status-item ${pushSupported ? 'ok' : 'fail'}`}>
            {pushSupported ? '✓' : '✗'} Push API
          </div>
          <div className={`help-status-item ${swRegistered ? 'ok' : 'fail'}`}>
            {swRegistered ? '✓' : '✗'} Service Worker
          </div>
          <div className={`help-status-item ${pushPermission === 'granted' ? 'ok' : 'fail'}`}>
            {pushPermission === 'granted' ? '✓' : '✗'} Permission: {pushPermission}
          </div>
        </div>
      </div>

      {/* -- Brand Guides --------------------------- */}
      <div className="help-section" style={{ marginTop: '2rem' }}>
        <h2 style={{ fontSize: '1.1rem', marginBottom: '1rem' }}>📱 Battery Optimization by Brand</h2>
        <p className="help-subtitle" style={{ marginBottom: '1rem' }}>
          Most phones block background notifications to save battery. Click your phone brand below:
        </p>

        {BRAND_GUIDES.map(guide => (
          <div
            key={guide.brand}
            className={`help-brand-card ${expanded === guide.brand ? 'expanded' : ''}`}
            onClick={() => setExpanded(expanded === guide.brand ? null : guide.brand)}
          >
            <div className="help-brand-header">
              <div className="help-brand-title">
                <span className="help-brand-emoji">{guide.emoji}</span>
                {guide.brand}
              </div>
              <span className="help-brand-arrow">▶</span>
            </div>

            {expanded === guide.brand && (
              <div className="help-steps">
                {guide.steps.map((step, i) => (
                  <div key={i} className="help-step">
                    <span className="help-step-num">{i + 1}</span>
                    <span
                      className="help-step-text"
                      dangerouslySetInnerHTML={{ __html: renderSteps(step) }}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
