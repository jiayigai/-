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

export function isMixedContentUrl(url: string): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol !== 'https:') return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:') return false;
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return false;
    return true;
  } catch {
    return false;
  }
}

export function buildApiUrl(apiPath: string): string {
  const pathStr = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base = getSyncServerBaseUrl();
  return base ? `${base}${pathStr}` : pathStr;
}

async function fetchWithAbortTimeout(url: string, init: RequestInit | undefined, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: init?.signal ?? controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches stateless backend endpoints (market quotes, AI parsing) safely across
 * HTTPS preview hosts, self-hosted HTTP servers, and Capacitor native apps.
 * Prevents HTTPS -> HTTP mixed-content blocking when a user saved an HTTP sync server URL.
 */
export async function fetchApiWithFallback(
  apiPath: string,
  init?: RequestInit,
  options?: { preferSameOrigin?: boolean; timeoutMs?: number },
): Promise<Response> {
  const pathStr = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const timeoutMs = options?.timeoutMs ?? 30_000;

  if (isCapacitorNative()) {
    return fetchWithAbortTimeout(buildApiUrl(pathStr), init, timeoutMs);
  }

  const base = getSyncServerBaseUrl();
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const externalUrl =
    base && base !== currentOrigin && !isMixedContentUrl(base) ? `${base}${pathStr}` : '';

  const candidates = options?.preferSameOrigin
    ? [pathStr, ...(externalUrl ? [externalUrl] : [])]
    : [...(externalUrl ? [externalUrl] : []), pathStr];

  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const url = candidates[i];
    const hasNext = i < candidates.length - 1;
    try {
      const res = await fetchWithAbortTimeout(url, init, timeoutMs);
      if (res.ok || !hasNext || (res.status !== 404 && res.status !== 502 && res.status !== 503 && res.status !== 504)) {
        return res;
      }
      lastResponse = res;
    } catch (err) {
      lastError = err;
      if (!hasNext) break;
    }
  }

  if (lastResponse) return lastResponse;
  if (lastError instanceof DOMException && lastError.name === 'AbortError') {
    throw new Error('请求超时，请检查网络连接后重试');
  }
  throw lastError instanceof Error ? lastError : new Error('网络连接失败，请稍后重试');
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
