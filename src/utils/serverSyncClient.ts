import type { WorkbenchState } from '../types/workbench';
import { buildApiUrl, buildWsUrl } from './serverEndpoint';

export interface ServerBackupMeta {
  id: string;
  createdAt: string;
  reason: string;
  taskCount: number;
  shoppingCount: number;
  scoreDays: number;
}

export interface ServerSyncStatusResponse {
  ok: boolean;
  configured: boolean;
  viaEnv: boolean;
  hasState: boolean;
  revision: number;
  updatedAt: string | null;
}

export interface ServerStateResponse {
  ok: boolean;
  hasState: boolean;
  revision: number;
  updatedAt: string | null;
  state: Partial<WorkbenchState> | null;
  backups: ServerBackupMeta[];
  connectedDevices: number;
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const DEFAULT_SYNC_TIMEOUT_MS = 12_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_SYNC_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('连接同步服务器超时，请检查服务器网络或地址后重试');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchServerSyncStatus(): Promise<ServerSyncStatusResponse | null> {
  try {
    const res = await fetchWithTimeout(
      buildApiUrl('/api/sync/status'),
      {
        method: 'GET',
        cache: 'no-store',
      },
      6_000,
    );
    if (!res.ok) return null;
    const data = await parseJsonSafe(res);
    if (data.ok !== true) return null;
    return {
      ok: true,
      configured: Boolean(data.configured),
      viaEnv: Boolean(data.viaEnv),
      hasState: Boolean(data.hasState),
      revision: Number(data.revision) || 0,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
    };
  } catch {
    return null;
  }
}

export async function setupServerSyncPassphrase(passphrase: string): Promise<{ token: string }> {
  const res = await fetchWithTimeout(buildApiUrl('/api/sync/setup'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || typeof data.token !== 'string') {
    throw new Error(typeof data.error === 'string' ? data.error : '初始化同步口令失败');
  }
  return { token: data.token };
}

export async function loginServerSync(passphrase: string): Promise<{
  token: string;
  hasState: boolean;
  revision: number;
  updatedAt: string | null;
  connectedDevices: number;
}> {
  const res = await fetchWithTimeout(buildApiUrl('/api/sync/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || typeof data.token !== 'string') {
    throw new Error(typeof data.error === 'string' ? data.error : '同步口令验证失败');
  }
  return {
    token: data.token,
    hasState: Boolean(data.hasState),
    revision: Number(data.revision) || 0,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
    connectedDevices: Number(data.connectedDevices) || 1,
  };
}

export async function fetchServerState(token: string): Promise<ServerStateResponse> {
  const res = await fetchWithTimeout(
    buildApiUrl('/api/sync/state'),
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    },
    15_000,
  );
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : '读取服务器数据失败');
  }
  return {
    ok: true,
    hasState: Boolean(data.hasState),
    revision: Number(data.revision) || 0,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
    state: (data.state as Partial<WorkbenchState> | null) || null,
    backups: Array.isArray(data.backups) ? (data.backups as ServerBackupMeta[]) : [],
    connectedDevices: Number(data.connectedDevices) || 1,
  };
}

export async function pushServerState(
  token: string,
  state: WorkbenchState,
  clientId: string,
  options?: { forceBackup?: boolean; backupReason?: string },
): Promise<{ revision: number; updatedAt: string; backups: ServerBackupMeta[] }> {
  const res = await fetchWithTimeout(
    buildApiUrl('/api/sync/state'),
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        state,
        clientId,
        forceBackup: options?.forceBackup,
        backupReason: options?.backupReason,
      }),
    },
    15_000,
  );
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : '同步至服务器失败');
  }
  return {
    revision: Number(data.revision) || 1,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
    backups: Array.isArray(data.backups) ? (data.backups as ServerBackupMeta[]) : [],
  };
}

export async function createServerSnapshotApi(
  token: string,
  reason?: string,
): Promise<{ backups: ServerBackupMeta[] }> {
  const res = await fetchWithTimeout(buildApiUrl('/api/sync/backups/create'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ reason }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : '创建服务器快照失败');
  }
  return {
    backups: Array.isArray(data.backups) ? (data.backups as ServerBackupMeta[]) : [],
  };
}

export async function restoreServerSnapshotApi(
  token: string,
  backupId: string,
): Promise<{ revision: number; updatedAt: string; state: Partial<WorkbenchState>; backups: ServerBackupMeta[] }> {
  const res = await fetchWithTimeout(
    buildApiUrl(`/api/sync/backups/${encodeURIComponent(backupId)}/restore`),
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    15_000,
  );
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.state) {
    throw new Error(typeof data.error === 'string' ? data.error : '恢复服务器快照失败');
  }
  return {
    revision: Number(data.revision) || 1,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
    state: data.state as Partial<WorkbenchState>,
    backups: Array.isArray(data.backups) ? (data.backups as ServerBackupMeta[]) : [],
  };
}

export function buildSyncWebSocketUrl(): string {
  return buildWsUrl('/ws/sync');
}
