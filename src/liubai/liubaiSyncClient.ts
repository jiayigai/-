import type { LiubaiState } from '../types/liubai';

export interface LiubaiBackupMeta {
  id: string;
  createdAt: string;
  reason: string;
  totalPool: number;
  longTermCount: number;
  coolingCount: number;
}

export interface LiubaiSyncStatusResponse {
  ok: boolean;
  configured: boolean;
  viaEnv: boolean;
  hasState: boolean;
  revision: number;
  updatedAt: string | null;
}

export interface LiubaiLoginResponse {
  ok: boolean;
  token: string;
  hasState: boolean;
  revision: number;
  updatedAt: string | null;
  connectedDevices: number;
}

export interface LiubaiServerStateResponse {
  ok: boolean;
  hasState: boolean;
  revision: number;
  updatedAt: string | null;
  state: LiubaiState | null;
  backups: LiubaiBackupMeta[];
  connectedDevices: number;
}

export interface LiubaiObsidianSyncResult {
  ok: boolean;
  syncedAt: string;
  file: string;
  usingFallbackDir: boolean;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `请求失败 (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchLiubaiStatus(): Promise<LiubaiSyncStatusResponse> {
  const res = await fetch('/api/liubai/status', { cache: 'no-store' });
  return parseJson<LiubaiSyncStatusResponse>(res);
}

export async function setupLiubaiPassphrase(passphrase: string): Promise<{ ok: boolean; token: string }> {
  const res = await fetch('/api/liubai/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  });
  return parseJson<{ ok: boolean; token: string }>(res);
}

export async function loginLiubaiSync(passphrase: string): Promise<LiubaiLoginResponse> {
  const res = await fetch('/api/liubai/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  });
  return parseJson<LiubaiLoginResponse>(res);
}

export async function fetchLiubaiServerState(token: string): Promise<LiubaiServerStateResponse> {
  const res = await fetch('/api/liubai/state', {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson<LiubaiServerStateResponse>(res);
}

export async function pushLiubaiServerState(
  token: string,
  state: LiubaiState,
  clientId: string,
  options?: { forceBackup?: boolean; backupReason?: string },
): Promise<{ ok: boolean; revision: number; updatedAt: string; backups: LiubaiBackupMeta[] }> {
  const res = await fetch('/api/liubai/state', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      state,
      clientId,
      forceBackup: Boolean(options?.forceBackup),
      backupReason: options?.backupReason,
    }),
  });
  return parseJson(res);
}

export async function createLiubaiServerBackup(
  token: string,
  reason: string,
): Promise<{ ok: boolean; backup: LiubaiBackupMeta; backups: LiubaiBackupMeta[] }> {
  const res = await fetch('/api/liubai/backups/create', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ reason }),
  });
  return parseJson(res);
}

export async function restoreLiubaiServerBackup(
  token: string,
  backupId: string,
): Promise<{
  ok: boolean;
  revision: number;
  updatedAt: string;
  state: LiubaiState;
  backups: LiubaiBackupMeta[];
}> {
  const res = await fetch(`/api/liubai/backups/${encodeURIComponent(backupId)}/restore`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJson(res);
}

export async function syncLiubaiObsidianServer(
  token: string,
  state: LiubaiState,
): Promise<LiubaiObsidianSyncResult> {
  const res = await fetch('/api/liubai/obsidian-sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ state }),
  });
  return parseJson<LiubaiObsidianSyncResult>(res);
}

export function buildLiubaiWebSocketUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/liubai`;
}
