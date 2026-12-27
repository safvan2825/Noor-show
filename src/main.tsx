import {Stage} from './stage/Stage';
import {HeritageMap} from './components/cinema/HeritageMap';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {OfflineIndicator} from './components/OfflineIndicator.tsx';
import './index.css';

const PWA_ASSET_EPOCH_KEY = 'ns26_pwa_asset_epoch';
const PWA_ASSET_EPOCH = '2026-12-17-responsive-pwa-v2';
const SW_RELOAD_GUARD_KEY = 'ns26_sw_controller_reloaded';

async function purgeLegacyStaticAssetCaches(): Promise<boolean> {
  if (typeof window === 'undefined' || !('caches' in window)) return false;
  try {
    const prevEpoch = window.localStorage.getItem(PWA_ASSET_EPOCH_KEY);
    if (prevEpoch === PWA_ASSET_EPOCH) return false;

    const cacheKeys = await window.caches.keys();
    await Promise.all(
      cacheKeys
        .filter(
          (key) =>
            key.startsWith('workbox-precache') ||
            key.startsWith('html-navigation-cache') ||
            key.includes('precache'),
        )
        .map((key) => window.caches.delete(key)),
    );
    window.localStorage.setItem(PWA_ASSET_EPOCH_KEY, PWA_ASSET_EPOCH);
    return cacheKeys.length > 0;
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    const hadExistingController = Boolean(navigator.serviceWorker.controller);
    let lastUpdateCheckAt = 0;

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateSW(true).catch(() => {});
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;

        const checkForUpdate = () => {
          const now = Date.now();
          if (now - lastUpdateCheckAt < 15_000) return;
          lastUpdateCheckAt = now;
          registration.update().catch(() => {});
        };

        purgeLegacyStaticAssetCaches().finally(() => {
          registration.update().catch(() => {});
        });

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkForUpdate();
        });
        window.addEventListener('focus', checkForUpdate);
        window.addEventListener('online', checkForUpdate);
      },
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadExistingController) return;
      try {
        if (window.sessionStorage.getItem(SW_RELOAD_GUARD_KEY) === '1') return;
        window.sessionStorage.setItem(SW_RELOAD_GUARD_KEY, '1');
      } catch {
        // Ignore restricted storage
      }
      window.location.reload();
    });
  } else {
    // Cleanly remove any previously registered dev service worker without reloading
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <>
    {location.pathname.replace(/\/$/,'')==='/stage' ? <Stage/> : ['/heritage', '/heritage/'].includes(location.pathname) ? <HeritageMap /> : <App />}
    <OfflineIndicator />
  </>,
);
