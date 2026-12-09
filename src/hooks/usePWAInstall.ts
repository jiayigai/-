import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Capture install events at module load time so React mount timing never misses them
let capturedPrompt: BeforeInstallPromptEvent | null = null;
let installedFlag =
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true);

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturedPrompt = e as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    installedFlag = true;
    capturedPrompt = null;
    notify();
  });
}

export function usePWAInstall() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const onChange = () => setTick((n) => n + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const ua = typeof window !== 'undefined' ? window.navigator.userAgent.toLowerCase() : '';
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isEdge = /edg\//.test(ua);
  const isAndroid = /android/.test(ua);
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const install = async () => {
    if (!capturedPrompt) return false;
    await capturedPrompt.prompt();
    const { outcome } = await capturedPrompt.userChoice;
    if (outcome === 'accepted') {
      installedFlag = true;
      capturedPrompt = null;
      notify();
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(capturedPrompt),
    isInstalled: installedFlag,
    isIOS,
    isEdge,
    isAndroid,
    isInIframe,
    install,
  };
}
