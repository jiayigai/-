import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { LiubaiState } from '../types/liubai';
import {
  buildLiubaiObsidianMarkdown,
  buildObsidianMasterNoteMarkdown,
  createInitialLiubaiState,
  isLiubaiBackupObject,
  mergeLiubaiStates,
  normalizeLiubaiState,
} from '../utils/liubai';
import { uid } from '../utils/defaults';
import {
  buildLiubaiWebSocketUrl,
  createLiubaiServerBackup,
  fetchLiubaiServerState,
  fetchLiubaiStatus,
  loginLiubaiSync,
  pushLiubaiServerState,
  restoreLiubaiServerBackup,
  setupLiubaiPassphrase,
  syncLiubaiObsidianServer,
  type LiubaiBackupMeta,
  type LiubaiObsidianSyncResult,
} from './liubaiSyncClient';

const STORAGE_KEY = 'liubai-standalone-v1';
const THEME_KEY = 'liubai-theme-v1';

export type LiubaiSyncStatus =
  | 'checking'
  | 'unavailable'
  | 'unconfigured'
  | 'locked'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type LiubaiSyncMode = 'merge' | 'pull' | 'push';

export interface LiubaiToast {
  id: string;
  message: string;
}

interface LiubaiContextValue {
  liubai: LiubaiState;
  darkMode: boolean;
  toggleDarkMode: () => void;
  updateLiubai: (updater: (prev: LiubaiState) => LiubaiState) => void;
  importLiubaiJson: (raw: unknown) => boolean;
  resetLiubai: () => void;
  downloadMarkdown: () => void;
  downloadMasterNote: () => void;
  exportJson: () => void;

  // Standalone server sync
  syncStatus: LiubaiSyncStatus;
  syncError: string | null;
  syncRevision: number;
  lastSyncedAt: string | null;
  connectedDevices: number;
  serverHasState: boolean;
  serverViaEnv: boolean;
  backups: LiubaiBackupMeta[];
  setupPassphrase: (passphrase: string) => Promise<void>;
  connectSync: (passphrase: string, mode?: LiubaiSyncMode) => Promise<void>;
  disconnectSync: () => void;
  pushNow: (reason?: string) => Promise<void>;
  createBackup: (reason?: string) => Promise<void>;
  restoreBackup: (backupId: string) => Promise<void>;
  syncObsidian: () => Promise<LiubaiObsidianSyncResult | null>;
  refreshSyncStatus: () => Promise<void>;

  toasts: LiubaiToast[];
  toast: (message: string) => void;
}

const LiubaiContext = createContext<LiubaiContextValue | null>(null);

function loadInitialState(): LiubaiState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialLiubaiState();
    const parsed = JSON.parse(raw);
    return normalizeLiubaiState(parsed);
  } catch {
    return createInitialLiubaiState();
  }
}

function loadInitialTheme(): boolean {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark';
  } catch {
    return false;
  }
}

export const LiubaiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [liubai, setLiubai] = useState<LiubaiState>(() => loadInitialState());
  const [darkMode, setDarkMode] = useState<boolean>(() => loadInitialTheme());
  const [toasts, setToasts] = useState<LiubaiToast[]>([]);

  const [syncStatus, setSyncStatus] = useState<LiubaiSyncStatus>('checking');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncRevision, setSyncRevision] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [connectedDevices, setConnectedDevices] = useState(0);
  const [serverHasState, setServerHasState] = useState(false);
  const [serverViaEnv, setServerViaEnv] = useState(false);
  const [backups, setBackups] = useState<LiubaiBackupMeta[]>([]);

  // Security: Keep Bearer token strictly in memory (never localStorage/sessionStorage)
  const tokenRef = useRef<string | null>(null);
  const clientIdRef = useRef<string>(`lb_${uid()}`);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const pushTimerRef = useRef<number | null>(null);
  const suppressPushRef = useRef(false);
  const latestStateRef = useRef<LiubaiState>(liubai);
  const intentionalCloseRef = useRef(false);

  latestStateRef.current = liubai;

  const toast = useCallback((message: string) => {
    const id = `t_${uid()}`;
    setToasts((prev) => [...prev.slice(-2), { id, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3000);
  }, []);

  // Apply standalone theme class & dark class to root document
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('liubai-theme');
    root.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage quota errors
    }
    return () => {
      root.classList.remove('liubai-theme');
    };
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  // Persist to independent localStorage key
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(liubai));
    } catch {
      // ignore quota error
    }
  }, [liubai]);

  const refreshSyncStatus = useCallback(async () => {
    try {
      const status = await fetchLiubaiStatus();
      setServerHasState(status.hasState);
      setServerViaEnv(status.viaEnv);
      setSyncRevision(status.revision);
      setLastSyncedAt(status.updatedAt);
      if (!tokenRef.current) {
        setSyncStatus(status.configured ? 'locked' : 'unconfigured');
      }
      setSyncError(null);
    } catch {
      if (!tokenRef.current) {
        setSyncStatus('unavailable');
      }
    }
  }, []);

  useEffect(() => {
    void refreshSyncStatus();
  }, [refreshSyncStatus]);

  const closeSocket = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  }, []);

  const openWebSocket = useCallback(
    (token: string) => {
      closeSocket();
      intentionalCloseRef.current = false;

      let ws: WebSocket;
      try {
        ws = new WebSocket(buildLiubaiWebSocketUrl());
      } catch {
        setSyncStatus('error');
        setSyncError('无法建立实时连接，将使用手动保存');
        return;
      }

      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttemptRef.current = 0;
        ws.send(
          JSON.stringify({
            type: 'auth',
            token,
            clientId: clientIdRef.current,
          }),
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        if (msg.type === 'auth:ok') {
          setSyncStatus('connected');
          setSyncError(null);
          if (typeof msg.revision === 'number') setSyncRevision(msg.revision);
          if (typeof msg.updatedAt === 'string') setLastSyncedAt(msg.updatedAt);
          if (typeof msg.connectedDevices === 'number') setConnectedDevices(msg.connectedDevices);
          return;
        }
        if (msg.type === 'presence' && typeof msg.connectedDevices === 'number') {
          setConnectedDevices(msg.connectedDevices);
          return;
        }
        if (msg.type === 'state:ack') {
          if (typeof msg.revision === 'number') setSyncRevision(msg.revision);
          if (typeof msg.updatedAt === 'string') setLastSyncedAt(msg.updatedAt);
          setServerHasState(true);
          return;
        }
        if (msg.type === 'state:updated' && msg.state && typeof msg.state === 'object') {
          if (msg.sourceClientId === clientIdRef.current) return;
          suppressPushRef.current = true;
          setLiubai(normalizeLiubaiState(msg.state));
          if (typeof msg.revision === 'number') setSyncRevision(msg.revision);
          if (typeof msg.updatedAt === 'string') setLastSyncedAt(msg.updatedAt);
          setServerHasState(true);
          toast('已从其他设备同步最新数据');
          window.setTimeout(() => {
            suppressPushRef.current = false;
          }, 50);
        }
      };

      ws.onclose = (ev) => {
        wsRef.current = null;
        if (intentionalCloseRef.current || !tokenRef.current) return;
        if (ev.code === 4001) {
          tokenRef.current = null;
          setSyncStatus('locked');
          setSyncError('会话已过期，请重新输入同步口令');
          setConnectedDevices(0);
          return;
        }
        setSyncStatus('reconnecting');
        const delay = Math.min(15000, 1200 * Math.pow(1.6, reconnectAttemptRef.current));
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(() => {
          if (tokenRef.current) openWebSocket(tokenRef.current);
        }, delay);
      };

      ws.onerror = () => {
        // handled by onclose
      };
    },
    [closeSocket, toast],
  );

  // Clean up timers and WebSocket on unmount
  useEffect(() => {
    return () => {
      intentionalCloseRef.current = true;
      closeSocket();
      if (pushTimerRef.current !== null) window.clearTimeout(pushTimerRef.current);
    };
  }, [closeSocket]);

  const scheduleAutoPush = useCallback((nextState: LiubaiState) => {
    if (suppressPushRef.current || !tokenRef.current) return;
    if (pushTimerRef.current !== null) window.clearTimeout(pushTimerRef.current);
    pushTimerRef.current = window.setTimeout(() => {
      const token = tokenRef.current;
      if (!token) return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'state:push',
            clientId: clientIdRef.current,
            state: nextState,
          }),
        );
      } else {
        void pushLiubaiServerState(token, nextState, clientIdRef.current)
          .then((res) => {
            setSyncRevision(res.revision);
            setLastSyncedAt(res.updatedAt);
            setBackups(res.backups);
            setServerHasState(true);
          })
          .catch(() => {
            // silent retry on next change or reconnect
          });
      }
    }, 400);
  }, []);

  const updateLiubai = useCallback(
    (updater: (prev: LiubaiState) => LiubaiState) => {
      setLiubai((prev) => {
        const next = normalizeLiubaiState(updater(prev));
        scheduleAutoPush(next);
        return next;
      });
    },
    [scheduleAutoPush],
  );

  const setupPassphrase = useCallback(
    async (passphrase: string) => {
      setSyncStatus('connecting');
      setSyncError(null);
      try {
        const { token } = await setupLiubaiPassphrase(passphrase);
        tokenRef.current = token;
        const saved = await pushLiubaiServerState(token, latestStateRef.current, clientIdRef.current, {
          forceBackup: true,
          backupReason: '首次初始化留白同步',
        });
        setSyncRevision(saved.revision);
        setLastSyncedAt(saved.updatedAt);
        setBackups(saved.backups);
        setServerHasState(true);
        openWebSocket(token);
        toast('同步口令已设置并成功连上服务器');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '初始化同步口令失败';
        setSyncError(msg);
        setSyncStatus('unconfigured');
        throw err;
      }
    },
    [openWebSocket, toast],
  );

  const connectSync = useCallback(
    async (passphrase: string, mode: LiubaiSyncMode = 'merge') => {
      setSyncStatus('connecting');
      setSyncError(null);
      try {
        const loginRes = await loginLiubaiSync(passphrase);
        tokenRef.current = loginRes.token;
        const remote = await fetchLiubaiServerState(loginRes.token);
        setBackups(remote.backups);
        setConnectedDevices(remote.connectedDevices);

        let finalState = latestStateRef.current;
        if (remote.hasState && remote.state) {
          const remoteNorm = normalizeLiubaiState(remote.state);
          if (mode === 'pull') {
            finalState = remoteNorm;
          } else if (mode === 'merge') {
            finalState = mergeLiubaiStates(latestStateRef.current, remoteNorm);
          }
          suppressPushRef.current = true;
          setLiubai(finalState);
          window.setTimeout(() => {
            suppressPushRef.current = false;
          }, 50);
        }

        if (!remote.hasState || mode === 'push' || mode === 'merge') {
          const pushed = await pushLiubaiServerState(loginRes.token, finalState, clientIdRef.current, {
            forceBackup: mode === 'push',
            backupReason: mode === 'push' ? '本地覆盖服务器前备份' : undefined,
          });
          setSyncRevision(pushed.revision);
          setLastSyncedAt(pushed.updatedAt);
          setBackups(pushed.backups);
          setServerHasState(true);
        } else {
          setSyncRevision(remote.revision);
          setLastSyncedAt(remote.updatedAt);
          setServerHasState(remote.hasState);
        }

        openWebSocket(loginRes.token);
        toast('已连接服务器，开启多端实时同步');
      } catch (err) {
        tokenRef.current = null;
        const msg = err instanceof Error ? err.message : '连接服务器失败';
        setSyncError(msg);
        setSyncStatus('locked');
        throw err;
      }
    },
    [openWebSocket, toast],
  );

  const disconnectSync = useCallback(() => {
    intentionalCloseRef.current = true;
    tokenRef.current = null;
    closeSocket();
    setConnectedDevices(0);
    setSyncStatus('locked');
    toast('已断开多端同步，本地数据仍安全保留');
  }, [closeSocket, toast]);

  const pushNow = useCallback(
    async (reason?: string) => {
      const token = tokenRef.current;
      if (!token) {
        toast('请先连接服务器同步');
        return;
      }
      const res = await pushLiubaiServerState(token, latestStateRef.current, clientIdRef.current, {
        forceBackup: Boolean(reason),
        backupReason: reason,
      });
      setSyncRevision(res.revision);
      setLastSyncedAt(res.updatedAt);
      setBackups(res.backups);
      setServerHasState(true);
      toast('已立即同步至服务器');
    },
    [toast],
  );

  const createBackup = useCallback(
    async (reason = '手动留白快照') => {
      const token = tokenRef.current;
      if (!token) {
        toast('请先连接服务器后再创建快照');
        return;
      }
      await pushLiubaiServerState(token, latestStateRef.current, clientIdRef.current);
      const res = await createLiubaiServerBackup(token, reason);
      setBackups(res.backups);
      toast('服务器快照已保存');
    },
    [toast],
  );

  const restoreBackup = useCallback(
    async (backupId: string) => {
      const token = tokenRef.current;
      if (!token) return;
      const res = await restoreLiubaiServerBackup(token, backupId);
      suppressPushRef.current = true;
      setLiubai(normalizeLiubaiState(res.state));
      setSyncRevision(res.revision);
      setLastSyncedAt(res.updatedAt);
      setBackups(res.backups);
      window.setTimeout(() => {
        suppressPushRef.current = false;
      }, 50);
      toast('已恢复该时间点的留白数据');
    },
    [toast],
  );

  const syncObsidian = useCallback(async (): Promise<LiubaiObsidianSyncResult | null> => {
    const token = tokenRef.current;
    if (!token) {
      toast('请先输入口令连接服务器，或直接下载 Markdown 文件');
      return null;
    }
    const res = await syncLiubaiObsidianServer(token, latestStateRef.current);
    toast(
      res.usingFallbackDir
        ? `已导出至服务器目录（${res.file}）`
        : `已直接写入 Obsidian 笔记库（${res.file}）`,
    );
    return res;
  }, [toast]);

  const importLiubaiJson = useCallback(
    (raw: unknown): boolean => {
      const candidate =
        raw && typeof raw === 'object' && 'state' in raw
          ? (raw as { state: unknown }).state
          : raw;
      if (!isLiubaiBackupObject(candidate)) {
        toast('文件格式不匹配，请选择留白导出的 JSON 备份');
        return false;
      }
      const next = normalizeLiubaiState(candidate);
      setLiubai(next);
      scheduleAutoPush(next);
      toast('留白数据已成功导入');
      return true;
    },
    [scheduleAutoPush, toast],
  );

  const resetLiubai = useCallback(() => {
    const fresh = createInitialLiubaiState();
    setLiubai(fresh);
    scheduleAutoPush(fresh);
    toast('已重置为空白初始账本');
  }, [scheduleAutoPush, toast]);

  const downloadMarkdown = useCallback(() => {
    const md = buildLiubaiObsidianMarkdown(latestStateRef.current);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `00-留白与资产定力.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast('已下载留白 Obsidian 笔记');
  }, [toast]);

  const downloadMasterNote = useCallback(() => {
    const md = buildObsidianMasterNoteMarkdown(latestStateRef.current);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `00-人生总纲领.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast('已下载 Obsidian 四大纲领主页');
  }, [toast]);

  const exportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(latestStateRef.current, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `liubai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('已导出留白 JSON 备份');
  }, [toast]);

  return (
    <LiubaiContext.Provider
      value={{
        liubai,
        darkMode,
        toggleDarkMode,
        updateLiubai,
        importLiubaiJson,
        resetLiubai,
        downloadMarkdown,
        downloadMasterNote,
        exportJson,
        syncStatus,
        syncError,
        syncRevision,
        lastSyncedAt,
        connectedDevices,
        serverHasState,
        serverViaEnv,
        backups,
        setupPassphrase,
        connectSync,
        disconnectSync,
        pushNow,
        createBackup,
        restoreBackup,
        syncObsidian,
        refreshSyncStatus,
        toasts,
        toast,
      }}
    >
      {children}
    </LiubaiContext.Provider>
  );
};

export function useLiubai(): LiubaiContextValue {
  const ctx = useContext(LiubaiContext);
  if (!ctx) throw new Error('useLiubai must be used within LiubaiProvider');
  return ctx;
}
