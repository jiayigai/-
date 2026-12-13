const SERVER_URL_STORAGE_KEY = 'shiguang-sync-server-url-v1';
export const DEFAULT_APK_SYNC_SERVER_URL = 'http://123.56.158.86:3000';

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      // fallback below
    }
  }
  return window.location.protocol === 'capacitor:' || window.location.protocol === 'ionic:';
}

export function normalizeServerBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return '';
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getSavedSyncServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = localStorage.getItem(SERVER_URL_STORAGE_KEY) || '';
    return normalizeServerBaseUrl(raw);
  } catch {
    return '';
  }
}

export function saveSyncServerUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    try {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    } catch {
      // ignore storage quota
    }
    return '';
  }
  const normalized = normalizeServerBaseUrl(trimmed);
  if (!normalized) return null;
  try {
    localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
  } catch {
    // ignore storage quota
  }
  return normalized;
}

export function getSyncServerBaseUrl(): string {
  const saved = getSavedSyncServerUrl();
  if (saved) return saved;
  if (isCapacitorNative()) return DEFAULT_APK_SYNC_SERVER_URL;
  return '';
}

export function buildApiUrl(apiPath: string): string {
  const pathStr = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base = getSyncServerBaseUrl();
  return base ? `${base}${pathStr}` : pathStr;
}

export function buildWsUrl(wsPath: string): string {
  const pathStr = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  const base = getSyncServerBaseUrl();
  if (base) {
    try {
      const u = new URL(base);
      const wsProto = u.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${u.host}${pathStr}`;
    } catch {
      // fallback below
    }
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${pathStr}`;
}
