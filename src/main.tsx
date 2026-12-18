import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import LiubaiApp from './liubai/LiubaiApp.tsx';
import { isCapacitorNative } from './utils/serverEndpoint';
import './index.css';

if (typeof window !== 'undefined' && !isCapacitorNative() && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    // Clear any previously registered dev service worker so preview immediately shows new updates
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => undefined);
  } else {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloadedForUpdate = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloadedForUpdate) {
        reloadedForUpdate = true;
        window.location.reload();
      }
    });
    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          void registration.update().catch(() => undefined);
        }
      },
    });
  }
}

const isLiubaiRoute =
  typeof window !== 'undefined' &&
  ((window as unknown as { __APP_MODE__?: string }).__APP_MODE__ === 'liubai' ||
    window.location.pathname === '/liubai' ||
    window.location.pathname.startsWith('/liubai/') ||
    new URLSearchParams(window.location.search).get('app') === 'liubai');

if (isLiubaiRoute && typeof document !== 'undefined') {
  document.title = '留白 · 反消费主义与资产定力';

  const setLink = (rel: string, href: string) => {
    let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!el) {
      el = document.createElement('link');
      el.rel = rel;
      document.head.appendChild(el);
    }
    el.href = href;
  };

  setLink('icon', '/liubai-icon.svg');
  setLink('apple-touch-icon', '/liubai-icon.svg');
  setLink('manifest', '/liubai-manifest.json');

  let themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!themeMeta) {
    themeMeta = document.createElement('meta');
    themeMeta.name = 'theme-color';
    document.head.appendChild(themeMeta);
  }
  themeMeta.content = '#2d5a4c';
}

createRoot(document.getElementById('root')!).render(isLiubaiRoute ? <LiubaiApp /> : <App />);
