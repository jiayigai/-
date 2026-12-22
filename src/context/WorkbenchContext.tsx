import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type {
  AccentKey,
  CalendarEvent,
  DailySheetData,
  DayPlanData,
  HabitScoreState,
  LongPlan,
  MemoItem,
  MicroBreakState,
  NavPageId,
  PetEvent,
  PetMood,
  PlanItem,
  ScoreAchievement,
  ScoreRecord,
  ShoppingItem,
  TaskItem,
  TaskProgressStep,
  WorkbenchSettings,
  WorkbenchState,
} from '../types/workbench';
import {
  addDays,
  blankDailySheet,
  blankState,
  calcDayScore,
  calcTodoBonusFromRecord,
  createFootCareLongPlan,
  DEFAULT_SCORE_REWARDS,
  DEFAULT_SCORE_WEIGHTS,
  defaultShoppingList,
  emptyDayPlan,
  emptyScoreRecord,
  evalFreqHygiene,
  evalLongPlanRoutine,
  evalTodoBonusForDate,
  extractWorkbenchBackup,
  FREQ_HYGIENE_RULES,
  fromISO,
  getTaskCompletedDate,
  getTaskDragDays,
  iso,
  loadAutoBackups,
  loadLocalState,
  mergeWorkbenchStates,
  normalizeDailySheet,
  normalizeHabitScore,
  normalizeLongPlanRoutines,
  normalizeMicroBreak,
  normalizeScoreRecord,
  normalizeState,
  normalizeTaskProgress,
  planCovers,
  saveAutoBackup,
  saveLocalState,
  seedState,
  today,
  uid,
  type LocalBackupSnapshot,
} from '../utils/defaults';
import {
  buildSyncWebSocketUrl,
  createServerSnapshotApi,
  fetchServerState,
  fetchServerSyncStatus,
  loginServerSync,
  pushServerState,
  restoreServerSnapshotApi,
  setupServerSyncPassphrase,
  type ServerBackupMeta,
} from '../utils/serverSyncClient';
import { getSyncServerBaseUrl, saveSyncServerUrl } from '../utils/serverEndpoint';
import {
  mergeObsidianPullIntoState,
  type ObsidianMergeStats,
  type ObsidianPullPayload,
} from '../utils/obsidianMarkdown';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'error';
export type ServerSyncState =
  | 'checking'
  | 'unavailable'
  | 'unconfigured'
  | 'locked'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface ToastItem {
  id: string;
  message: string;
}

export interface CloudMergePrompt {
  uid: string;
  reason: 'first-sync' | 'cloud-smaller';
  cloudTaskCount: number;
  cloudShoppingCount: number;
  cloudScoreDays: number;
  cloudMemoCount: number;
  localTaskCount: number;
  localShoppingCount: number;
  localScoreDays: number;
  localMemoCount: number;
}

interface WorkbenchContextValue {
  state: WorkbenchState;
  page: NavPageId;
  setPage: (p: NavPageId) => void;
  user: User | null;
  authReady: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  isOnline: boolean;
  toasts: ToastItem[];
  toast: (message: string) => void;
  petEvent: PetEvent | null;
  triggerPet: (mood: PetMood, message?: string, delta?: number) => void;
  quickSearchOpen: boolean;
  setQuickSearchOpen: (open: boolean) => void;
  cloudMergePrompt: CloudMergePrompt | null;
  resolvingMerge: boolean;
  mergeProgress: string | null;
  resolveCloudMerge: (choice: 'cloud' | 'merge') => Promise<void>;
  cancelCloudMerge: () => void;
  dismissCloudMergePrompt: () => void;
  signInGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  syncNow: () => Promise<void>;
  pushAllLocalToCloud: () => Promise<void>;

  // Self-Hosted Real-Time Server Sync (WebSocket + REST)
  serverSyncState: ServerSyncState;
  serverSyncAvailable: boolean;
  serverSyncConfigured: boolean;
  serverSyncViaEnv: boolean;
  serverSyncConnected: boolean;
  serverSyncError: string | null;
  serverConnectedDevices: number;
  serverRevision: number;
  serverBackups: ServerBackupMeta[];
  syncServerUrl: string;
  hasPendingServerChanges: boolean;
  updateSyncServerUrl: (rawUrl: string) => Promise<boolean>;
  refreshServerSyncStatus: () => Promise<void>;
  setupServerPassphrase: (passphrase: string) => Promise<boolean>;
  connectServerSync: (passphrase: string, mode?: 'merge' | 'pull' | 'push') => Promise<boolean>;
  disconnectServerSync: () => void;
  pushToSelfHostedServer: (forceBackup?: boolean, backupReason?: string) => Promise<void>;
  createServerBackup: (reason?: string) => Promise<void>;
  restoreServerBackup: (backupId: string) => Promise<void>;
  getServerAuthHeaders: () => Record<string, string>;

  // Daily Sheet & Weekly Goal
  updateDailySheet: (date: string, updater: (sheet: DailySheetData) => DailySheetData, immediate?: boolean) => void;
  updateWeeklyGoal: (weekStart: string, value: string) => void;

  // Persistent Memos (only removed when explicitly deleted)
  addMemo: (content: string) => MemoItem | null;
  updateMemo: (id: string, content: string) => void;
  deleteMemo: (id: string) => void;

  // Day Plans (Morning / Afternoon / Evening)
  updateDayPlan: (date: string, updater: (plan: DayPlanData) => DayPlanData) => void;

  // Tasks
  saveTask: (task: TaskItem) => void;
  toggleTask: (id: string) => void;
  setTaskProgress: (id: string, step: TaskProgressStep) => void;
  toggleSubtask: (taskId: string, subId: string) => void;
  softDeleteTask: (id: string) => void;
  restoreTask: (id: string) => void;
  deleteTaskForever: (id: string) => void;
  emptyTaskTrash: () => void;
  moveTaskQuadrant: (id: string, quadrant: TaskItem['quadrant']) => void;

  // Events
  saveEvent: (ev: CalendarEvent) => void;
  deleteEvent: (id: string) => void;

  // Long Plans
  saveLongPlan: (plan: LongPlan) => void;
  deleteLongPlan: (id: string) => void;
  toggleMilestone: (planId: string, milestoneId: string) => void;
  pushMilestoneToToday: (planId: string, milestoneId: string) => void;
  toggleLongPlanRoutine: (planId: string, routineId: string, dateStr?: string) => void;

  // Habit Score v2.1 & Achievements
  mutateScoreRecord: (dateStr: string, mutator: (rec: ScoreRecord) => void) => void;
  syncTodoBonusForDate: (dateStr: string) => { changed: boolean; prevTotal: number; nextTotal: number };
  updateScoreConfig: (updater: (hs: HabitScoreState) => HabitScoreState) => void;
  importHabitScoreJson: (raw: unknown) => void;
  claimAchievement: (id: string) => void;
  addCustomAchievement: (ach: Omit<ScoreAchievement, 'id' | 'claimedAt' | 'custom'>) => void;
  stepCustomAchievement: (id: string, delta: number) => void;
  deleteAchievement: (id: string) => void;
  mergeDefaultRewards: () => void;

  // Micro-Break
  updateMicroBreak: (updater: (mb: MicroBreakState) => MicroBreakState, debounce?: boolean) => void;

  // Shopping List
  addShoppingItem: (item: Omit<ShoppingItem, 'id' | 'done'>) => void;
  toggleShoppingItem: (id: string) => void;
  toggleShoppingStar: (id: string) => void;
  deleteShoppingItem: (id: string) => void;
  clearDoneShopping: () => void;
  mergeDefaultShopping: () => void;

  // Settings & Full Backup
  updateSettings: (patch: Partial<WorkbenchSettings>) => void;
  importFullBackup: (raw: unknown, mode?: 'merge' | 'replace') => Promise<void>;
  applyObsidianPull: (payload: ObsidianPullPayload) => Promise<ObsidianMergeStats>;
  localBackups: LocalBackupSnapshot[];
  createLocalSnapshot: (reason?: string) => void;
  restoreLocalBackup: (backupId: string) => Promise<void>;
  resetToBlank: () => Promise<void>;
  resetToSeed: () => Promise<void>;
}

const SYNCED_UID_KEY = 'morandi-synced-uid-v2';
const DIRTY_DOCS_KEY = 'shiguang-dirty-docs-v1';
const SERVER_DIRTY_KEY = 'shiguang-server-dirty-v1';
const SHOPPING_SEED_20261212_KEY = 'shiguang-shopping-seed-20261212';
const SHOPPING_SEED_20261217_KEY = 'shiguang-shopping-seed-20261217';

function loadPersistedDirtyDocs(): Set<string> {
  try {
    const raw = localStorage.getItem(DIRTY_DOCS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((k): k is string => typeof k === 'string' && k.length > 0));
  } catch {
    return new Set();
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage = '云端响应超时'): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(timeoutMessage) as Error & { code?: string };
      err.code = 'deadline-exceeded';
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

const REQUESTED_SHOPPING_ADDITIONS: Array<{ name: string; category: string; note: string; starred: boolean }> = [
  { name: '哑铃', category: '其他', note: '力量健身器材', starred: true },
  { name: '德训鞋', category: '其他', note: '日常百搭鞋履', starred: false },
  { name: '支撑跑鞋', category: '其他', note: '运动装备', starred: true },
  { name: '鞋子收纳袋', category: '日用护理与健康事项', note: '鞋履收纳防尘', starred: false },
  { name: '除臭喷雾', category: '日用护理与健康事项', note: '鞋履除味护理', starred: false },
  { name: '发膜', category: '日用护理与健康事项', note: '头发护理', starred: false },
];

const REQUESTED_SHOPPING_ADDITIONS_20261217: Array<{ name: string; category: string; note: string; starred: boolean }> = [
  { name: '紫菜', category: '食材', note: '干货罐头与乳品', starred: false },
  { name: '龙口粉丝', category: '食材', note: '主食杂粮与粉丝', starred: false },
  { name: '银耳木耳', category: '食材', note: '干货菌菇', starred: false },
  { name: '蓬松干发喷雾', category: '日用护理与健康事项', note: '头发护理', starred: false },
  { name: '榉木碗自制', category: '厨房用品与调料', note: '自制餐具', starred: false },
  { name: '冷冻巴沙鱼柳', category: '食材', note: '冷冻肉类与海鲜', starred: false },
  { name: '黑鱼片', category: '食材', note: '冷冻肉类与海鲜', starred: false },
];

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

const clampStr = (val: unknown, max: number) => String(val ?? '').slice(0, max);

const sanitizeDocId = (raw: string, maxLen = 120) =>
  String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, maxLen) || `doc_${Date.now()}`;

function stripUndefined<T>(val: T): T {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.filter((v) => v !== undefined).map((v) => stripUndefined(v)) as unknown as T;
  }
  const proto = Object.getPrototypeOf(val);
  // Preserve Firestore FieldValue sentinels / Date / class instances untouched
  if (proto !== Object.prototype && proto !== null) {
    return val;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefined(v);
    }
  }
  return out as T;
}

function formatSyncError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  if (code.includes('deadline-exceeded') || msg.includes('超时')) {
    return '连接 Google 云端超时（可能受当前网络环境影响），本机数据已安全保存，建议使用「自有服务器实时同步」或稍后重试';
  }
  if (code.includes('permission-denied') || msg.includes('permission-denied')) {
    return '云端权限或数据格式校验未通过，请点击「上传本机全部数据」自动修复重试';
  }
  if (code.includes('unavailable') || msg.includes('offline') || msg.includes('network')) {
    return '手机网络与云端连接受阻（可能需检查代理或网络），数据已安全保存在本机';
  }
  if (code.includes('resource-exhausted') || msg.includes('Quota exceeded')) {
    return '云端今日免费同步额度已达上限，数据已保存在本机，次日自动恢复';
  }
  if (code.includes('unauthenticated')) {
    return '登录状态已过期，请退出后重新登录 Google 账号';
  }
  return msg ? `同步遇阻：${msg.slice(0, 90)}` : '同步遇阻，请检查网络后重试';
}

const ACCENT_THEMES: Record<AccentKey, { primary: string; deep: string; secondary: string }> = {
  rose: { primary: '#b78f8b', deep: '#966e6a', secondary: '#8f9e85' },
  sage: { primary: '#899a83', deep: '#6b7c65', secondary: '#b59d8a' },
  lavender: { primary: '#9994ad', deep: '#7a758f', secondary: '#8ca096' },
  sand: { primary: '#b89f79', deep: '#947c58', secondary: '#97a087' },
};

export const WorkbenchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<WorkbenchState>(() => loadLocalState());
  const [page, setPage] = useState<NavPageId>('home');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [petEvent, setPetEvent] = useState<PetEvent | null>(null);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [cloudMergePrompt, setCloudMergePrompt] = useState<CloudMergePrompt | null>(null);
  const [resolvingMerge, setResolvingMerge] = useState(false);
  const [mergeProgress, setMergeProgress] = useState<string | null>(null);
  const mergeCancelRef = useRef<{ cancelled: boolean } | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [currentDay, setCurrentDay] = useState<string>(() => today());
  const [localBackups, setLocalBackups] = useState<LocalBackupSnapshot[]>(() => loadAutoBackups());
  const [serverSyncState, setServerSyncState] = useState<ServerSyncState>('checking');
  const [serverSyncAvailable, setServerSyncAvailable] = useState(false);
  const [serverSyncConfigured, setServerSyncConfigured] = useState(false);
  const [serverSyncViaEnv, setServerSyncViaEnv] = useState(false);
  const [serverSyncError, setServerSyncError] = useState<string | null>(null);
  const [serverConnectedDevices, setServerConnectedDevices] = useState(0);
  const [serverRevision, setServerRevision] = useState(0);
  const [serverBackups, setServerBackups] = useState<ServerBackupMeta[]>([]);
  const [syncServerUrl, setSyncServerUrl] = useState<string>(() => getSyncServerBaseUrl());
  const [hasPendingServerChanges, setHasPendingServerChanges] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SERVER_DIRTY_KEY) === '1';
    } catch {
      return false;
    }
  });
  const isOnline = useOnlineStatus();

  const recordAutoBackup = useCallback((snapshotState: WorkbenchState, reason: string) => {
    const nextList = saveAutoBackup(snapshotState, reason);
    setLocalBackups(nextList);
  }, []);

  const stateRef = useRef(state);
  stateRef.current = state;
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  // Self-hosted sync refs (Bearer token strictly in React memory, never in localStorage/sessionStorage)
  const serverTokenRef = useRef<string | null>(null);
  const serverWsRef = useRef<WebSocket | null>(null);
  const serverReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverReconnectAttemptRef = useRef(0);
  const serverPushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRemoteServerUpdateRef = useRef(false);
  const serverClientIdRef = useRef<string>(`dev_${uid()}`);
  const scheduleServerPushRef = useRef<() => void>(() => undefined);
  const serverDirtyRef = useRef<boolean>(hasPendingServerChanges);
  const serverReconcilingRef = useRef<boolean>(false);
  const serverRevisionRef = useRef<number>(0);
  const serverSyncAvailableRef = useRef<boolean>(false);
  serverRevisionRef.current = serverRevision;
  serverSyncAvailableRef.current = serverSyncAvailable;

  const setServerDirtySafe = useCallback((dirty: boolean) => {
    serverDirtyRef.current = dirty;
    setHasPendingServerChanges(dirty);
    try {
      if (dirty) localStorage.setItem(SERVER_DIRTY_KEY, '1');
      else localStorage.removeItem(SERVER_DIRTY_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const serverSyncConnected = serverSyncState === 'connected' || serverSyncState === 'reconnecting';

  const getServerAuthHeaders = useCallback((): Record<string, string> => {
    const token = serverTokenRef.current;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  // Synchronous state update helper: eliminates React 19 deferred updater race conditions
  const commitLocalState = useCallback((updater: (prev: WorkbenchState) => WorkbenchState): WorkbenchState => {
    const next = updater(stateRef.current);
    stateRef.current = next;
    saveLocalState(next);
    setState(next);
    if (!isRemoteServerUpdateRef.current) {
      setServerDirtySafe(true);
      if (serverTokenRef.current) {
        scheduleServerPushRef.current();
      }
    }
    return next;
  }, [setServerDirtySafe]);

  // Track which sharded Firestore docs exist so updates use updateDoc (preserving immutable createdAt/ownerId)
  const existingDocsRef = useRef<Set<string>>(new Set());
  const cloudReadyRef = useRef(false);
  const setCloudReadySafe = useCallback((ready: boolean) => {
    cloudReadyRef.current = ready;
    setCloudReady(ready);
  }, []);

  // Keep currentDay fresh across midnight when mobile PWA stays open in background
  useEffect(() => {
    const checkDay = () => {
      const next = today();
      setCurrentDay((prev) => (prev === next ? prev : next));
    };
    const timer = window.setInterval(checkDay, 60000);
    const onVis = () => {
      if (document.visibilityState === 'visible') checkDay();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', checkDay);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', checkDay);
    };
  }, []);

  // Per-doc serialized write queue & debounced coalescing (eliminates rapid-click race & data loss)
  const docWriteChainRef = useRef<Map<string, Promise<void>>>(new Map());
  const pendingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingExecRef = useRef<Map<string, () => Promise<void>>>(new Map());
  const dirtyDocsRef = useRef<Set<string>>(loadPersistedDirtyDocs());
  const hygieneSyncedDayRef = useRef<string>('');
  const routineSyncedKeyRef = useRef<string>('');
  const eventSyncedKeyRef = useRef<string>('');

  const updatePendingBadge = useCallback(() => {
    setPendingSyncCount(dirtyDocsRef.current.size);
    try {
      if (dirtyDocsRef.current.size > 0) {
        localStorage.setItem(DIRTY_DOCS_KEY, JSON.stringify(Array.from(dirtyDocsRef.current).slice(0, 300)));
      } else {
        localStorage.removeItem(DIRTY_DOCS_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toast = useCallback((message: string) => {
    const id = uid();
    setToasts((prev) => [...prev.slice(-3), { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const triggerPet = useCallback((mood: PetMood, message?: string, delta?: number) => {
    const abs = Math.abs(delta || 0);
    const praiseLines = [
      abs > 0 ? `稳稳拿下 +${abs} 分！今天的你正在悄悄发光！` : '干得漂亮！状态稳稳在线！',
      abs > 0 ? `太自律了吧！+${abs} 分入账，继续保持这个节奏！` : '又完成一项，本宠为你鼓掌！',
      abs > 0 ? `小步复利 +${abs} 分，离理想目标又近一步！` : '执行力拉满，继续冲呀！',
      abs > 0 ? `漂亮！+${abs} 分到手，今晚奖励商店离你更近了！` : '节奏感极佳，保持住！',
    ];
    const angryLines = [
      abs > 0 ? `喂！刚攒的 ${abs} 分又溜走了，快把手机放下！` : '警报拉响！别再放纵啦！',
      abs > 0 ? `扣了 ${abs} 分！本宠真的生气了，立刻停下来深呼吸！` : '哼！这样下去连胜要断了！',
      abs > 0 ? `记小本本了（-${abs} 分）！下一项必须加倍扳回来！` : '快醒醒，别被即时多巴胺牵着鼻子走！',
      abs > 0 ? `呜哇 -${abs} 分！现在悬崖勒马还来得及！` : '本宠盯着你呢，赶紧回到正轨！',
    ];
    const pick = (arr: string[]) => arr[Math.floor(Math.random() * arr.length)];
    const finalMsg =
      message ||
      (mood === 'praise'
        ? pick(praiseLines)
        : mood === 'angry'
          ? pick(angryLines)
          : mood === 'celebrate'
            ? '高光时刻达成！原地转圈为你庆祝！'
            : '我在右下角陪着你呢，一起加油！');

    setPetEvent({
      id: uid(),
      mood,
      delta,
      message: finalMsg,
      timestamp: Date.now(),
    });
  }, []);

  // Apply theme & accent tokens to documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.dark) root.classList.add('dark');
    else root.classList.remove('dark');

    const pal = ACCENT_THEMES[state.settings.accent] || ACCENT_THEMES.rose;
    root.style.setProperty('--accent', pal.primary);
    root.style.setProperty('--accent-deep', pal.deep);
    root.style.setProperty('--accent-secondary', pal.secondary);
  }, [state.settings.dark, state.settings.accent]);

  // Reflect offline state in syncStatus
  useEffect(() => {
    if (!user) {
      setSyncStatus('local');
    } else if (!isOnline) {
      setSyncStatus('offline');
    } else if (syncStatus === 'offline') {
      setSyncStatus(dirtyDocsRef.current.size > 0 ? 'syncing' : 'synced');
    }
  }, [isOnline, user, syncStatus]);

  // Keyboard shortcut Ctrl/Cmd + K for Quick Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Core serialized upsert for a single Firestore document
  const executeUpsertNow = useCallback(
    (
      docKey: string,
      pathSegments: [string, ...string[]],
      buildPayloads: (uidStr: string) => { createData: Record<string, unknown>; updateData: Record<string, unknown> } | null,
    ): Promise<void> => {
      const prevChain = docWriteChainRef.current.get(docKey) || Promise.resolve();
      const nextChain = prevChain
        .catch(() => {})
        .then(async () => {
          const u = userRef.current;
          if (!u || !cloudReadyRef.current) return;
          const built = buildPayloads(u.uid);
          if (!built) return;
          const { createData, updateData } = built;
          const cleanCreate = stripUndefined(createData);
          const cleanUpdate = stripUndefined(updateData);
          const docRef = doc(db, ...pathSegments);
          const pathStr = pathSegments.join('/');
          setSyncStatus(navigator.onLine ? 'syncing' : 'offline');

          const doUpdate = async () => {
            await updateDoc(docRef, { ...cleanUpdate, updatedAt: serverTimestamp() });
            existingDocsRef.current.add(docKey);
          };

          const doCreate = async () => {
            await setDoc(docRef, {
              ...cleanCreate,
              ownerId: u.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            existingDocsRef.current.add(docKey);
          };

          try {
            if (existingDocsRef.current.has(docKey)) {
              try {
                await doUpdate();
              } catch (err: any) {
                if (err?.code === 'not-found') {
                  await doCreate();
                } else {
                  throw err;
                }
              }
            } else {
              try {
                await doCreate();
              } catch (err: any) {
                // If doc already existed on server (e.g. created on another device/tab), fall back to updateDoc
                if (err?.code === 'permission-denied' || err?.code === 'already-exists') {
                  await doUpdate();
                } else {
                  throw err;
                }
              }
            }

            if (!pendingTimersRef.current.has(docKey)) {
              dirtyDocsRef.current.delete(docKey);
              updatePendingBadge();
            }
            setSyncError(null);
            setLastSyncedAt(new Date().toISOString());
            setSyncStatus(navigator.onLine ? (dirtyDocsRef.current.size > 0 ? 'syncing' : 'synced') : 'offline');
          } catch (err) {
            setSyncStatus('error');
            setSyncError(formatSyncError(err));
            console.error(`Firestore sync error on ${pathStr}:`, err);
            toast('部分更改同步遇阻，已安全保存在本机，可点击「立即同步」重试');
          }
        });

      docWriteChainRef.current.set(docKey, nextChain);
      return nextChain;
    },
    [toast, updatePendingBadge],
  );

  // Coalesced debounced upsert: merges rapid clicks on the same doc into one clean serialized write
  const enqueueDocSync = useCallback(
    (
      docKey: string,
      pathSegments: [string, ...string[]],
      buildPayloads: (uidStr: string) => { createData: Record<string, unknown>; updateData: Record<string, unknown> } | null,
      debounceMs = 380,
    ) => {
      if (!userRef.current) return;

      dirtyDocsRef.current.add(docKey);
      updatePendingBadge();

      if (!cloudReadyRef.current) {
        setSyncStatus(navigator.onLine ? 'error' : 'offline');
        return;
      }

      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');

      const prevTimer = pendingTimersRef.current.get(docKey);
      if (prevTimer) clearTimeout(prevTimer);

      const runner = () => {
        pendingTimersRef.current.delete(docKey);
        pendingExecRef.current.delete(docKey);
        return executeUpsertNow(docKey, pathSegments, buildPayloads);
      };

      pendingExecRef.current.set(docKey, runner);

      if (debounceMs <= 0) {
        void runner();
      } else {
        const timer = setTimeout(() => {
          void runner();
        }, debounceMs);
        pendingTimersRef.current.set(docKey, timer);
      }
    },
    [executeUpsertNow, updatePendingBadge],
  );

  const deleteDocSafe = useCallback(
    async (docKey: string, pathSegments: [string, ...string[]]) => {
      const u = userRef.current;
      if (!u || !cloudReadyRef.current) return;
      const prevTimer = pendingTimersRef.current.get(docKey);
      if (prevTimer) clearTimeout(prevTimer);
      pendingTimersRef.current.delete(docKey);
      pendingExecRef.current.delete(docKey);
      dirtyDocsRef.current.delete(docKey);
      updatePendingBadge();

      const docRef = doc(db, ...pathSegments);
      const pathStr = pathSegments.join('/');
      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      try {
        await deleteDoc(docRef);
        existingDocsRef.current.delete(docKey);
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus(navigator.onLine ? 'synced' : 'offline');
      } catch (err) {
        setSyncStatus('error');
        setSyncError(formatSyncError(err));
        console.error(`Firestore delete error on ${pathStr}:`, err);
        toast('云端删除同步遇阻，请稍后重试');
      }
    },
    [toast, updatePendingBadge],
  );

  // Flush all debounced writes immediately (used on visibilitychange/pagehide and manual "立即同步")
  const flushPendingWrites = useCallback(async () => {
    const runners = Array.from(pendingExecRef.current.values());
    pendingTimersRef.current.forEach((timer) => clearTimeout(timer));
    pendingTimersRef.current.clear();
    pendingExecRef.current.clear();
    await Promise.all(runners.map((fn) => fn()));
    await Promise.all(Array.from(docWriteChainRef.current.values()));
  }, []);

  useEffect(() => {
    const handleHide = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingWrites();
      }
    };
    const handlePageHide = () => {
      void flushPendingWrites();
    };
    document.addEventListener('visibilitychange', handleHide);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleHide);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [flushPendingWrites]);

  // Sanitized payload builders matching firebase-blueprint.json & firestore.rules
  const buildUserProfilePayload = (s: WorkbenchState, ownerId: string) =>
    stripUndefined({
      ownerId,
      userName: clampStr(s.settings.userName || '拾光者', 40),
      dark: Boolean(s.settings.dark),
      accent: ['rose', 'sage', 'lavender', 'sand'].includes(s.settings.accent) ? s.settings.accent : 'rose',
      focusMinutes: Math.min(180, Math.max(5, Number(s.settings.focusMinutes) || 25)),
      weeklyGoals: Object.fromEntries(
        Object.entries(s.weeklyGoals || {})
          .slice(0, 200)
          .map(([k, v]) => [clampStr(k, 16), clampStr(v, 160)]),
      ),
    });

  const buildDailySheetPayload = (date: string, sheet: DailySheetData, ownerId: string) =>
    stripUndefined({
      ownerId,
      date,
      keyword: clampStr(sheet.keyword, 120),
      weather: clampStr(sheet.weather, 32),
      notes: clampStr(sheet.notes, 10000),
      top3: [0, 1, 2].map((i) => ({
        text: clampStr(sheet.top3?.[i]?.text || '', 120),
        done: Boolean(sheet.top3?.[i]?.done),
      })),
      review: {
        done: clampStr(sheet.review?.done || '', 200),
        missed: clampStr(sheet.review?.missed || '', 200),
        reason: clampStr(sheet.review?.reason || '', 200),
        improve: clampStr(sheet.review?.improve || '', 200),
      },
      tomorrow: [0, 1, 2, 3].map((i) => clampStr(sheet.tomorrow?.[i] || '', 120)),
      energy: Math.min(5, Math.max(0, Number(sheet.energy) || 0)),
      focus: Math.min(5, Math.max(0, Number(sheet.focus) || 0)),
      mood: clampStr(sheet.mood, 40),
      gratitude: clampStr(sheet.gratitude, 120),
    });

  const buildDayPlanPayload = (date: string, plan: DayPlanData, ownerId: string) => {
    const cleanItems = (arr: PlanItem[]) =>
      (arr || []).slice(0, 100).map((it) => ({
        id: clampStr(it.id || uid(), 128),
        title: clampStr(it.title, 200),
        done: Boolean(it.done),
        taskId: it.taskId ? clampStr(it.taskId, 128) : null,
      }));
    return stripUndefined({
      ownerId,
      date,
      morning: cleanItems(plan.morning),
      afternoon: cleanItems(plan.afternoon),
      evening: cleanItems(plan.evening),
    });
  };

  const buildTaskPayload = (task: TaskItem, ownerId: string) => {
    const cleanTitle = clampStr(String(task.title || '').trim() || '未命名任务', 200);
    const base: Record<string, unknown> = {
      ownerId,
      id: clampStr(task.id, 128),
      title: cleanTitle,
      note: clampStr(task.note, 4000),
      due: clampStr(task.due, 10),
      time: clampStr(task.time, 10),
      priority: ['high', 'medium', 'low'].includes(task.priority) ? task.priority : 'medium',
      tags: (task.tags || []).slice(0, 20).map((t) => clampStr(t, 40)),
      repeat: ['none', 'daily', 'weekly', 'monthly'].includes(task.repeat) ? task.repeat : 'none',
      quadrant: ['q1', 'q2', 'q3', 'q4'].includes(task.quadrant) ? task.quadrant : 'q2',
      done: Boolean(task.done),
      completedAt: task.completedAt ? clampStr(task.completedAt, 40) : null,
      deleted: Boolean(task.deleted),
      deletedAt: task.deletedAt ? clampStr(task.deletedAt, 40) : null,
      subtasks: (task.subtasks || []).slice(0, 50).map((s) => ({
        id: clampStr(s.id || uid(), 128),
        title: clampStr(s.title, 200),
        done: Boolean(s.done),
      })),
      focusMinutes: Math.max(0, Math.min(100000, Number(task.focusMinutes) || 0)),
    };
    const normalizedProg = normalizeTaskProgress(task.progress);
    if (normalizedProg !== undefined) base.progress = normalizedProg;
    if (task.recurrenceSourceId) base.recurrenceSourceId = clampStr(task.recurrenceSourceId, 128);
    if (task.recurrenceDate) base.recurrenceDate = clampStr(task.recurrenceDate, 10);
    if (task.rolledOverFrom && /^\d{4}-\d{2}-\d{2}$/.test(task.rolledOverFrom)) {
      base.rolledOverFrom = clampStr(task.rolledOverFrom, 10);
    }
    return stripUndefined(base);
  };

  const buildMemoPayload = (memo: MemoItem, ownerId: string) =>
    stripUndefined({
      ownerId,
      id: clampStr(memo.id, 128),
      content: clampStr(String(memo.content || '').trim() || '未命名备忘', 4000),
    });

  const buildEventPayload = (ev: CalendarEvent, ownerId: string) =>
    stripUndefined({
      ownerId,
      id: clampStr(ev.id, 128),
      title: clampStr(String(ev.title || '').trim() || '未命名日程', 160),
      date: ev.date,
      start: clampStr(ev.start, 10),
      end: clampStr(ev.end, 10),
      note: clampStr(ev.note, 2000),
      color: ['rose', 'sage', 'sand', 'lavender'].includes(ev.color) ? ev.color : 'rose',
    });

  const buildLongPlanPayload = (plan: LongPlan, ownerId: string) =>
    stripUndefined({
      ownerId,
      id: clampStr(plan.id, 128),
      title: clampStr(String(plan.title || '').trim() || '未命名计划', 120),
      start: plan.start,
      end: plan.end,
      note: clampStr(plan.note, 2000),
      color: ['rose', 'sage', 'sand', 'lavender'].includes(plan.color) ? plan.color : 'sage',
      milestones: (plan.milestones || []).slice(0, 100).map((m) => ({
        id: clampStr(m.id || `ms_${uid()}`, 128),
        title: clampStr(m.title, 160),
        done: Boolean(m.done),
      })),
      routines: normalizeLongPlanRoutines(plan.routines).slice(0, 50).map((r) => ({
        id: clampStr(r.id || `rt_${uid()}`, 128),
        title: clampStr(r.title, 120),
        cadence: r.cadence,
        ...(r.cadence === 'weekly_n' ? { targetCount: r.targetCount || 3 } : {}),
        ...(r.cadence === 'every_n_days' ? { intervalDays: r.intervalDays || 3 } : {}),
        logs: (r.logs || []).slice(-400),
        syncToTodo: Boolean(r.syncToTodo),
      })),
    });

  const buildScoreConfigPayload = (hs: HabitScoreState, ownerId: string) =>
    stripUndefined({
      ownerId,
      rate: Math.max(0.1, Math.min(100, Number(hs.rate) || 1)),
      rules: hs.rules || { version: 2, updatedAt: new Date().toISOString(), routineCap: 15, penaltyCap: 10, weights: DEFAULT_SCORE_WEIGHTS },
      rewards: (hs.rewards || []).slice(0, 200),
      redemptions: (hs.redemptions || []).slice(0, 500),
      achievements: (hs.achievements || []).slice(0, 100),
    });

  const buildScoreRecordPayload = (date: string, rec: ScoreRecord, ownerId: string) => {
    const hsRules = stateRef.current.habitScore.rules;
    const weights =
      rec.appliedWeights && typeof rec.appliedWeights === 'object'
        ? rec.appliedWeights
        : hsRules?.weights || DEFAULT_SCORE_WEIGHTS;
    const validMode = ['normal', 'duty', 'monday', 'sunday'].includes(rec.mode) ? rec.mode : 'normal';
    const safeRec: ScoreRecord = {
      ...rec,
      mode: validMode,
      routine: rec.routine && typeof rec.routine === 'object' ? rec.routine : emptyScoreRecord(date, hsRules).routine,
      growth: rec.growth && typeof rec.growth === 'object' ? rec.growth : emptyScoreRecord(date, hsRules).growth,
      mind: rec.mind && typeof rec.mind === 'object' ? rec.mind : emptyScoreRecord(date, hsRules).mind,
      bonus: rec.bonus && typeof rec.bonus === 'object' ? rec.bonus : emptyScoreRecord(date, hsRules).bonus,
      penalty: rec.penalty && typeof rec.penalty === 'object' ? rec.penalty : emptyScoreRecord(date, hsRules).penalty,
      ruleVersion: Math.max(1, Number(rec.ruleVersion) || 2),
      appliedWeights: weights,
    };
    const snapshot =
      safeRec.scoreSnapshot && typeof safeRec.scoreSnapshot === 'object'
        ? safeRec.scoreSnapshot
        : calcDayScore(safeRec, weights, hsRules, date, stateRef.current.habitScore.records);

    return stripUndefined({
      ownerId,
      date,
      mode: safeRec.mode,
      routine: safeRec.routine,
      growth: safeRec.growth,
      mind: safeRec.mind,
      bonus: safeRec.bonus,
      penalty: safeRec.penalty,
      ruleVersion: safeRec.ruleVersion,
      appliedWeights: safeRec.appliedWeights,
      scoreSnapshot: snapshot,
    });
  };

  const buildMicroBreakPayload = (mb: MicroBreakState, ownerId: string) =>
    stripUndefined({
      ownerId,
      minutes: Math.max(1, Math.min(60, Number(mb.minutes) || 6)),
      muted: Boolean(mb.muted),
      ieltsMode: mb.ieltsMode === 'silent' ? 'silent' : 'speak',
      doneDate: clampStr(mb.doneDate || today(), 10),
      doneCount: Math.max(0, Math.min(1000, Number(mb.doneCount) || 0)),
      notes: Object.fromEntries(
        Object.entries(mb.notes || {})
          .slice(0, 20)
          .map(([k, v]) => [clampStr(k, 32), clampStr(v, 4000)]),
      ),
      planTasks: (mb.planTasks || []).slice(0, 50),
    });

  const buildShoppingPayload = (item: ShoppingItem, ownerId: string) =>
    stripUndefined({
      ownerId,
      id: clampStr(item.id, 128),
      name: clampStr(String(item.name || '').trim() || '未命名物品', 120),
      category: clampStr(String(item.category || '').trim() || '其他', 60),
      note: clampStr(item.note, 200),
      starred: Boolean(item.starred),
      done: Boolean(item.done),
    });

  // Bulk upload full state to Firestore (bounded timeouts + chunked batches + parallel fallback + cancelable)
  const uploadFullStateToCloud = useCallback(
    async (
      targetState: WorkbenchState,
      uidStr: string,
      replaceExistingCollections = false,
      options?: {
        cancelToken?: { cancelled: boolean };
        onProgress?: (msg: string) => void;
      },
    ): Promise<{ total: number; failed: number; cancelled?: boolean }> => {
      const isCancelled = () => Boolean(options?.cancelToken?.cancelled);
      const report = (msg: string) => {
        if (!isCancelled()) options?.onProgress?.(msg);
      };

      if (!navigator.onLine) {
        const err = new Error('当前处于离线状态，无法连接云端') as Error & { code?: string };
        err.code = 'unavailable';
        throw err;
      }

      setSyncStatus('syncing');
      setSyncError(null);
      report('正在连接云端并校验账号资料…');

      const userRefDoc = doc(db, 'users', uidStr);
      const profileData = buildUserProfilePayload(targetState, uidStr);

      const rootSnap = await withTimeout(getDoc(userRefDoc), 12_000, '读取云端账号资料超时');
      if (isCancelled()) return { total: 0, failed: 0, cancelled: true };

      if (rootSnap.exists()) {
        const { ownerId: _o, ...updateFields } = profileData;
        await withTimeout(
          updateDoc(userRefDoc, { ...updateFields, updatedAt: serverTimestamp() }),
          12_000,
          '更新云端账号资料超时',
        );
      } else {
        await withTimeout(
          setDoc(userRefDoc, {
            ...profileData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          12_000,
          '初始化云端账号资料超时',
        );
      }
      existingDocsRef.current.add('profile');
      if (isCancelled()) return { total: 0, failed: 0, cancelled: true };

      type BulkOp =
        | { kind: 'delete'; key: string; ref: ReturnType<typeof doc> }
        | {
            kind: 'upsert';
            key: string;
            ref: ReturnType<typeof doc>;
            createData: Record<string, unknown>;
            updateData: Record<string, unknown>;
            isExisting: boolean;
          };

      const ops: BulkOp[] = [];
      const colNames = [
        'dailySheets',
        'dayPlans',
        'tasks',
        'events',
        'longPlans',
        'scoreRecords',
        'shoppingItems',
        'memos',
      ];

      report('正在比对云端已有记录…');
      // Inspect existing cloud docs (prefer fresh server state with bounded timeout so batch create/update matches server truth)
      const existingCloudRefs = new Map<string, ReturnType<typeof doc>>();
      const colSnaps = await withTimeout(
        Promise.all(
          colNames.map(async (colName) => {
            const q = query(collection(db, 'users', uidStr, colName), where('ownerId', '==', uidStr));
            try {
              return await withTimeout(getDocsFromServer(q), 8_000, `读取云端 ${colName} 超时`);
            } catch {
              return getDocs(q);
            }
          }),
        ),
        14_000,
        '读取云端数据清单超时',
      );
      if (isCancelled()) return { total: 0, failed: 0, cancelled: true };

      colSnaps.forEach((snap, idx) => {
        const colName = colNames[idx];
        snap.forEach((d) => {
          const key = `${colName}/${d.id}`;
          existingCloudRefs.set(key, d.ref);
          existingDocsRef.current.add(key);
        });
      });

      const [scSnap, mbSnap] = await withTimeout(
        Promise.all([
          getDoc(doc(db, 'users', uidStr, 'scoreConfig', 'main')),
          getDoc(doc(db, 'users', uidStr, 'microBreak', 'main')),
        ]),
        12_000,
        '读取云端配置超时',
      );
      if (isCancelled()) return { total: 0, failed: 0, cancelled: true };

      const scRef = doc(db, 'users', uidStr, 'scoreConfig', 'main');
      const scPayload = buildScoreConfigPayload(targetState.habitScore, uidStr);
      {
        const { ownerId: _o, ...upd } = scPayload;
        ops.push({
          kind: 'upsert',
          key: 'scoreConfig/main',
          ref: scRef,
          createData: scPayload,
          updateData: upd,
          isExisting: scSnap.exists(),
        });
      }

      const mbRef = doc(db, 'users', uidStr, 'microBreak', 'main');
      const mbPayload = buildMicroBreakPayload(targetState.microBreak, uidStr);
      {
        const { ownerId: _o, ...upd } = mbPayload;
        ops.push({
          kind: 'upsert',
          key: 'microBreak/main',
          ref: mbRef,
          createData: mbPayload,
          updateData: upd,
          isExisting: mbSnap.exists(),
        });
      }

      const targetKeys = new Set<string>(['scoreConfig/main', 'microBreak/main']);
      const queueDoc = (colName: string, docId: string, payload: Record<string, unknown>) => {
        const key = `${colName}/${docId}`;
        if (targetKeys.has(key)) return;
        targetKeys.add(key);
        const ref = doc(db, 'users', uidStr, colName, docId);
        const { ownerId: _o, id: _i, date: _d, ...upd } = payload;
        const isExisting = existingCloudRefs.has(key) || existingDocsRef.current.has(key);
        ops.push({
          kind: 'upsert',
          key,
          ref,
          createData: payload,
          updateData: upd,
          isExisting,
        });
      };

      Object.entries(targetState.daily).forEach(([date, sheet]) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          queueDoc('dailySheets', date, buildDailySheetPayload(date, sheet, uidStr));
        }
      });
      Object.entries(targetState.plans).forEach(([date, plan]) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          queueDoc('dayPlans', date, buildDayPlanPayload(date, plan, uidStr));
        }
      });
      targetState.tasks.forEach((t) => {
        const safeId = sanitizeDocId(t.id, 120);
        const taskForUpload = safeId === t.id ? t : { ...t, id: safeId };
        queueDoc('tasks', safeId, buildTaskPayload(taskForUpload, uidStr));
      });
      targetState.events.forEach((e) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(e.date)) {
          const safeId = sanitizeDocId(e.id, 120);
          const evForUpload = safeId === e.id ? e : { ...e, id: safeId };
          queueDoc('events', safeId, buildEventPayload(evForUpload, uidStr));
        }
      });
      targetState.longPlans.forEach((p) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(p.start) && /^\d{4}-\d{2}-\d{2}$/.test(p.end)) {
          const safeId = sanitizeDocId(p.id, 120);
          const planForUpload = safeId === p.id ? p : { ...p, id: safeId };
          queueDoc('longPlans', safeId, buildLongPlanPayload(planForUpload, uidStr));
        }
      });
      Object.entries(targetState.habitScore.records).forEach(([date, rec]) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          queueDoc('scoreRecords', date, buildScoreRecordPayload(date, rec, uidStr));
        }
      });
      targetState.shoppingList.forEach((item) => {
        const safeId = sanitizeDocId(item.id, 120);
        const itemForUpload = safeId === item.id ? item : { ...item, id: safeId };
        queueDoc('shoppingItems', safeId, buildShoppingPayload(itemForUpload, uidStr));
      });
      (targetState.memos || []).forEach((memo) => {
        if (!memo.content?.trim()) return;
        const safeId = sanitizeDocId(memo.id, 120);
        const memoForUpload = safeId === memo.id ? memo : { ...memo, id: safeId };
        queueDoc('memos', safeId, buildMemoPayload(memoForUpload, uidStr));
      });

      if (replaceExistingCollections) {
        existingCloudRefs.forEach((ref, key) => {
          if (!targetKeys.has(key)) {
            ops.push({ kind: 'delete', key, ref });
            existingDocsRef.current.delete(key);
          }
        });
      }

      let failed = 0;
      let processed = 0;
      let lastErr: unknown = null;
      const CHUNK_SIZE = 60;

      const commitSingleOp = async (op: BulkOp) => {
        if (op.kind === 'delete') {
          await withTimeout(deleteDoc(op.ref), 10_000, `删除 ${op.key} 超时`);
          existingDocsRef.current.delete(op.key);
          return;
        }
        if (op.isExisting) {
          try {
            await withTimeout(
              updateDoc(op.ref, { ...op.updateData, updatedAt: serverTimestamp() }),
              10_000,
              `更新 ${op.key} 超时`,
            );
          } catch (err: any) {
            if (err?.code === 'not-found') {
              await withTimeout(
                setDoc(op.ref, { ...op.createData, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }),
                10_000,
                `写入 ${op.key} 超时`,
              );
            } else {
              throw err;
            }
          }
          existingDocsRef.current.add(op.key);
        } else {
          try {
            await withTimeout(
              setDoc(op.ref, { ...op.createData, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }),
              10_000,
              `写入 ${op.key} 超时`,
            );
          } catch (err: any) {
            if (err?.code === 'permission-denied' || err?.code === 'already-exists') {
              await withTimeout(
                updateDoc(op.ref, { ...op.updateData, updatedAt: serverTimestamp() }),
                10_000,
                `更新 ${op.key} 超时`,
              );
            } else {
              throw err;
            }
          }
          existingDocsRef.current.add(op.key);
        }
      };

      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        if (isCancelled()) return { total: ops.length, failed, cancelled: true };
        const chunk = ops.slice(i, i + CHUNK_SIZE);
        report(`正在同步数据（${processed} / ${ops.length}）…`);
        try {
          const batch = writeBatch(db);
          chunk.forEach((op) => {
            if (op.kind === 'delete') {
              batch.delete(op.ref);
            } else if (op.isExisting) {
              batch.update(op.ref, { ...op.updateData, updatedAt: serverTimestamp() });
            } else {
              batch.set(op.ref, { ...op.createData, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
            }
          });
          await withTimeout(batch.commit(), 15_000, '批量写入云端超时');
          chunk.forEach((op) => {
            if (op.kind === 'upsert') existingDocsRef.current.add(op.key);
            else existingDocsRef.current.delete(op.key);
          });
          processed += chunk.length;
        } catch (batchErr: any) {
          // If the entire batch timed out due to network drop, abort immediately instead of retrying 60 docs one by one
          if (batchErr?.code === 'deadline-exceeded' || String(batchErr?.message || '').includes('超时')) {
            setSyncStatus('error');
            setSyncError(formatSyncError(batchErr));
            throw batchErr;
          }
          console.warn('Batch commit failed, falling back to bounded parallel upload:', batchErr);
          const PARALLEL = 6;
          let consecutiveTimeouts = 0;
          for (let j = 0; j < chunk.length; j += PARALLEL) {
            if (isCancelled()) return { total: ops.length, failed, cancelled: true };
            const wave = chunk.slice(j, j + PARALLEL);
            await Promise.all(
              wave.map(async (op) => {
                try {
                  await commitSingleOp(op);
                  consecutiveTimeouts = 0;
                } catch (docErr: any) {
                  failed += 1;
                  lastErr = docErr;
                  if (docErr?.code === 'deadline-exceeded') consecutiveTimeouts += 1;
                  console.error(`Per-doc upload failed for ${op.key}:`, docErr);
                } finally {
                  processed += 1;
                }
              }),
            );
            report(`正在逐项兼容写入（${processed} / ${ops.length}）…`);
            if (consecutiveTimeouts >= PARALLEL) {
              setSyncStatus('error');
              setSyncError(formatSyncError(lastErr));
              throw lastErr || new Error('连续写入云端超时');
            }
          }
        }
      }

      if (failed === 0) {
        dirtyDocsRef.current.clear();
        updatePendingBadge();
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
      } else if (failed < ops.length) {
        dirtyDocsRef.current.clear();
        updatePendingBadge();
        setSyncError(`已上传 ${ops.length - failed} 项，有 ${failed} 项未通过校验`);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('error');
      } else {
        setSyncStatus('error');
        setSyncError(formatSyncError(lastErr));
        throw lastErr || new Error('全量上传失败');
      }

      return { total: ops.length, failed };
    },
    [updatePendingBadge],
  );

  // Attach real-time onSnapshot listeners with dirty-doc protection
  const attachRealtimeListeners = useCallback((uidStr: string): Unsubscribe[] => {
    const unsubs: Unsubscribe[] = [];

    const onErr = (path: string) => (err: unknown) => {
      console.error(`Firestore listener error on ${path}:`, err);
      setSyncStatus('error');
      setSyncError(formatSyncError(err));
    };

    const markSynced = () => {
      setSyncError(null);
      setLastSyncedAt(new Date().toISOString());
      setSyncStatus(navigator.onLine ? (dirtyDocsRef.current.size > 0 ? 'syncing' : 'synced') : 'offline');
    };

    // 1. UserProfile
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uidStr),
        (snap) => {
          if (snap.exists()) {
            existingDocsRef.current.add('profile');
            if (dirtyDocsRef.current.has('profile')) return;
            const d = snap.data();
            commitLocalState((prev) => ({
              ...prev,
              settings: {
                userName: d.userName ?? prev.settings.userName,
                dark: typeof d.dark === 'boolean' ? d.dark : prev.settings.dark,
                accent: d.accent ?? prev.settings.accent,
                focusMinutes: Number(d.focusMinutes) || prev.settings.focusMinutes,
              },
              weeklyGoals: d.weeklyGoals && typeof d.weeklyGoals === 'object' ? d.weeklyGoals : prev.weeklyGoals,
            }));
            markSynced();
          }
        },
        onErr(`users/${uidStr}`),
      ),
    );

    // 2. DailySheets
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uidStr, 'dailySheets'), where('ownerId', '==', uidStr)),
        (snap) => {
          if (snap.metadata.fromCache && snap.empty && Object.keys(stateRef.current.daily).length > 0) {
            return;
          }
          commitLocalState((prev) => {
            const nextDaily: Record<string, DailySheetData> = {};
            snap.forEach((docSnap) => {
              const key = `dailySheets/${docSnap.id}`;
              existingDocsRef.current.add(key);
              nextDaily[docSnap.id] =
                dirtyDocsRef.current.has(key) && prev.daily[docSnap.id]
                  ? prev.daily[docSnap.id]
                  : normalizeDailySheet(docSnap.data());
            });
            // Keep any newly created dirty local daily sheets not yet on server
            Object.keys(prev.daily).forEach((d) => {
              if (dirtyDocsRef.current.has(`dailySheets/${d}`) && !nextDaily[d]) {
                nextDaily[d] = prev.daily[d];
              }
            });
            return { ...prev, daily: nextDaily };
          });
          markSynced();
        },
        onErr(`users/${uidStr}/dailySheets`),
      ),
    );

    // 3. DayPlans
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uidStr, 'dayPlans'), where('ownerId', '==', uidStr)),
        (snap) => {
          if (snap.metadata.fromCache && snap.empty && Object.keys(stateRef.current.plans).length > 0) {
            return;
          }
          commitLocalState((prev) => {
            const nextPlans: Record<string, DayPlanData> = {};
            snap.forEach((docSnap) => {
              const key = `dayPlans/${docSnap.id}`;
              existingDocsRef.current.add(key);
              if (dirtyDocsRef.current.has(key) && prev.plans[docSnap.id]) {
                nextPlans[docSnap.id] = prev.plans[docSnap.id];
              } else {
                const d = docSnap.data();
                nextPlans[docSnap.id] = {
                  morning: Array.isArray(d.morning) ? d.morning : [],
                  afternoon: Array.isArray(d.afternoon) ? d.afternoon : [],
                  evening: Array.isArray(d.evening) ? d.evening : [],
                };
              }
            });
            Object.keys(prev.plans).forEach((d) => {
              if (dirtyDocsRef.current.has(`dayPlans/${d}`) && !nextPlans[d]) {
                nextPlans[d] = prev.plans[d];
              }
            });
            return { ...prev, plans: nextPlans };
          });
          markSynced();
        },
        onErr(`users/${uidStr}/dayPlans`),
      ),
    );

    // 4. Tasks
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uidStr, 'tasks'), where('ownerId', '==', uidStr)),
        (snap) => {
          if (snap.metadata.fromCache && snap.empty && stateRef.current.tasks.length > 0) {
            return;
          }
          commitLocalState((prev) => {
            const prevMap = new Map(prev.tasks.map((t) => [t.id, t]));
            const nextTasks: TaskItem[] = [];
            const seen = new Set<string>();
            snap.forEach((docSnap) => {
              const key = `tasks/${docSnap.id}`;
              existingDocsRef.current.add(key);
              seen.add(docSnap.id);
              if (dirtyDocsRef.current.has(key) && prevMap.has(docSnap.id)) {
                nextTasks.push(prevMap.get(docSnap.id)!);
                return;
              }
              const d = docSnap.data();
              nextTasks.push({
                id: docSnap.id,
                title: String(d.title || ''),
                note: String(d.note || ''),
                due: String(d.due || ''),
                time: String(d.time || ''),
                priority: d.priority || 'medium',
                tags: Array.isArray(d.tags) ? d.tags : [],
                repeat: d.repeat || 'none',
                quadrant: d.quadrant || 'q2',
                done: Boolean(d.done),
                ...(normalizeTaskProgress(d.progress) !== undefined
                  ? { progress: normalizeTaskProgress(d.progress) }
                  : {}),
                completedAt: d.completedAt || null,
                createdAt: d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString(),
                deleted: Boolean(d.deleted),
                deletedAt: d.deletedAt || null,
                subtasks: Array.isArray(d.subtasks) ? d.subtasks : [],
                focusMinutes: Number(d.focusMinutes) || 0,
                ...(d.recurrenceSourceId ? { recurrenceSourceId: String(d.recurrenceSourceId) } : {}),
                ...(d.recurrenceDate ? { recurrenceDate: String(d.recurrenceDate) } : {}),
                ...(d.rolledOverFrom && /^\d{4}-\d{2}-\d{2}$/.test(String(d.rolledOverFrom))
                  ? { rolledOverFrom: String(d.rolledOverFrom) }
                  : {}),
              });
            });
            prev.tasks.forEach((t) => {
              if (!seen.has(t.id) && dirtyDocsRef.current.has(`tasks/${t.id}`)) {
                nextTasks.push(t);
              }
            });
            const prevActive = prev.tasks.filter((t) => !t.deleted).length;
            const nextActive = nextTasks.filter((t) => !t.deleted).length;
            if (prevActive > 0 && (nextActive === 0 || prevActive - nextActive >= 2)) {
              recordAutoBackup(prev, '云端待办变动前自动备份');
            }
            return { ...prev, tasks: nextTasks };
          });
          markSynced();
        },
        onErr(`users/${uidStr}/tasks`),
      ),
    );

    // 5. Events
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uidStr, 'events'), where('ownerId', '==', uidStr)),
        (snap) => {
          if (snap.metadata.fromCache && snap.empty && stateRef.current.events.length > 0) {
            return;
          }
          commitLocalState((prev) => {
            const nextEvents: CalendarEvent[] = [];
            snap.forEach((docSnap) => {
              existingDocsRef.current.add(`events/${docSnap.id}`);
              const d = docSnap.data();
              nextEvents.push({
                id: docSnap.id,
                title: String(d.title || ''),
                date: String(d.date || today()),
                start: String(d.start || ''),
                end: String(d.end || ''),
                note: String(d.note || ''),
                color: d.color || 'rose',
              });
            });
            return { ...prev, events: nextEvents };
          });
          markSynced();
        },
        onErr(`users/${uidStr}/events`),
      ),
    );

    // 6. LongPlans
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uidStr, 'longPlans'), where('ownerId', '==', uidStr)),
        (snap) => {
          if (snap.metadata.fromCache && snap.empty && stateRef.current.longPlans.length > 0) {
            return;
          }
          commitLocalState((prev) => {
            const prevMap = new Map(prev.longPlans.map((p) => [p.id, p]));
            const nextLong: LongPlan[] = [];
            const seen = new Set<string>();
            snap.forEach((docSnap) => {
              const key = `longPlans/${docSnap.id}`;
              existingDocsRef.current.add(key);
              seen.add(docSnap.id);
              if (dirtyDocsRef.current.has(key) && prevMap.has(docSnap.id)) {
                nextLong.push(prevMap.get(docSnap.id)!);
                return;
              }
              const d = docSnap.data();
              nextLong.push({
                id: docSnap.id,
                title: String(d.title || ''),
                start: String(d.start || today()),
                end: String(d.end || today()),
                note: String(d.note || ''),
                color: d.color || 'sage',
                milestones: Array.isArray(d.milestones) ? d.milestones : [],
                routines: normalizeLongPlanRoutines(d.routines),
              });
            });
            prev.longPlans.forEach((p) => {
              if (!seen.has(p.id) && dirtyDocsRef.current.has(`longPlans/${p.id}`)) {
                nextLong.push(p);
              }
            });
            return { ...prev, longPlans: nextLong };
          });
          markSynced();
        },
        onErr(`users/${uidStr}/longPlans`),
      ),
    );

    // 7. ScoreConfig
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uidStr, 'scoreConfig', 'main'),
        (snap) => {
          if (snap.exists()) {
            existingDocsRef.current.add('scoreConfig/main');
            if (dirtyDocsRef.current.has('scoreConfig/main')) return;
            const d = snap.data();
            commitLocalState((prev) => {
              const norm = normalizeHabitScore({
                rate: d.rate,
                rules: d.rules,
                rewards: d.rewards,
                redemptions: d.redemptions,
                achievements: d.achievements,
                records: prev.habitScore.records,
              });
              return { ...prev, habitScore: norm };
            });
            markSynced();
          }
        },
        onErr(`users/${uidStr}/scoreConfig/main`),
      ),
    );

    // 8. ScoreRecords (with dirty-doc echo protection!)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uidStr, 'scoreRecords'), where('ownerId', '==', uidStr)),
        (snap) => {
          if (snap.metadata.fromCache && snap.empty && Object.keys(stateRef.current.habitScore.records).length > 0) {
            return;
          }
          commitLocalState((prev) => {
            const nextRecords: Record<string, ScoreRecord> = {};
            const rules = prev.habitScore.rules;
            snap.forEach((docSnap) => {
              const key = `scoreRecords/${docSnap.id}`;
              existingDocsRef.current.add(key);
              if (dirtyDocsRef.current.has(key) && prev.habitScore.records[docSnap.id]) {
                nextRecords[docSnap.id] = prev.habitScore.records[docSnap.id];
              } else {
                nextRecords[docSnap.id] = normalizeScoreRecord(
                  docSnap.data(),
                  docSnap.id,
                  rules.weights,
                  rules,
                  nextRecords,
                );
              }
            });
            // Preserve newly created local dirty records not yet echoed from server
            Object.keys(prev.habitScore.records).forEach((dateId) => {
              if (dirtyDocsRef.current.has(`scoreRecords/${dateId}`) && !nextRecords[dateId]) {
                nextRecords[dateId] = prev.habitScore.records[dateId];
              }
            });
            const prevDays = Object.keys(prev.habitScore.records).length;
            const nextDays = Object.keys(nextRecords).length;
            if (prevDays > 0 && nextDays < prevDays) {
              recordAutoBackup(prev, '云端打分变动前自动备份');
            }
            return {
              ...prev,
              habitScore: { ...prev.habitScore, records: nextRecords },
            };
          });
          markSynced();
        },
        onErr(`users/${uidStr}/scoreRecords`),
      ),
    );

    // 9. MicroBreak
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uidStr, 'microBreak', 'main'),
        (snap) => {
          if (snap.exists()) {
            existingDocsRef.current.add('microBreak/main');
            if (dirtyDocsRef.current.has('microBreak/main')) return;
            commitLocalState((prev) => ({
              ...prev,
              microBreak: normalizeMicroBreak(snap.data()),
            }));
            markSynced();
          }
        },
        onErr(`users/${uidStr}/microBreak/main`),
      ),
    );

    // 10. ShoppingItems
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uidStr, 'shoppingItems'), where('ownerId', '==', uidStr)),
        (snap) => {
          if (snap.metadata.fromCache && snap.empty && stateRef.current.shoppingList.length > 0) {
            return;
          }
          commitLocalState((prev) => {
            const prevMap = new Map(prev.shoppingList.map((i) => [i.id, i]));
            const nextItems: ShoppingItem[] = [];
            const seen = new Set<string>();
            snap.forEach((docSnap) => {
              const key = `shoppingItems/${docSnap.id}`;
              existingDocsRef.current.add(key);
              seen.add(docSnap.id);
              if (dirtyDocsRef.current.has(key) && prevMap.has(docSnap.id)) {
                nextItems.push(prevMap.get(docSnap.id)!);
                return;
              }
              const d = docSnap.data();
              nextItems.push({
                id: docSnap.id,
                name: String(d.name || ''),
                category: String(d.category || '其他'),
                note: String(d.note || ''),
                starred: Boolean(d.starred),
                done: Boolean(d.done),
              });
            });
            prev.shoppingList.forEach((item) => {
              if (!seen.has(item.id) && dirtyDocsRef.current.has(`shoppingItems/${item.id}`)) {
                nextItems.push(item);
              }
            });
            if (prev.shoppingList.length > 0 && prev.shoppingList.length - nextItems.length >= 3) {
              recordAutoBackup(prev, '云端购物清单变动前自动备份');
            }
            return { ...prev, shoppingList: nextItems };
          });
          markSynced();
        },
        onErr(`users/${uidStr}/shoppingItems`),
      ),
    );

    // 11. Persistent Memos
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uidStr, 'memos'), where('ownerId', '==', uidStr)),
        (snap) => {
          if (snap.metadata.fromCache && snap.empty && (stateRef.current.memos || []).length > 0) {
            return;
          }
          commitLocalState((prev) => {
            const prevMap = new Map((prev.memos || []).map((m) => [m.id, m]));
            const nextMemos: MemoItem[] = [];
            const seen = new Set<string>();
            snap.forEach((docSnap) => {
              const key = `memos/${docSnap.id}`;
              existingDocsRef.current.add(key);
              seen.add(docSnap.id);
              if (dirtyDocsRef.current.has(key) && prevMap.has(docSnap.id)) {
                nextMemos.push(prevMap.get(docSnap.id)!);
                return;
              }
              const d = docSnap.data();
              const content = String(d.content || '').trim();
              if (!content) return;
              const createdAt = d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : new Date().toISOString();
              const updatedAt = d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : createdAt;
              nextMemos.push({
                id: docSnap.id,
                content,
                createdAt,
                updatedAt,
              });
            });
            (prev.memos || []).forEach((m) => {
              if (!seen.has(m.id) && dirtyDocsRef.current.has(`memos/${m.id}`)) {
                nextMemos.push(m);
              }
            });
            nextMemos.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
            if ((prev.memos || []).length > 0 && nextMemos.length < (prev.memos || []).length) {
              recordAutoBackup(prev, '云端备忘录变动前自动备份');
            }
            return { ...prev, memos: nextMemos };
          });
          markSynced();
        },
        onErr(`users/${uidStr}/memos`),
      ),
    );

    return unsubs;
  }, [commitLocalState, recordAutoBackup]);

  const unsubsRef = useRef<Unsubscribe[]>([]);

  const ensureRealtimeAttached = useCallback(
    (uidStr: string) => {
      localStorage.setItem(SYNCED_UID_KEY, uidStr);
      setCloudReadySafe(true);
      if (unsubsRef.current.length === 0) {
        unsubsRef.current = attachRealtimeListeners(uidStr);
      }
    },
    [attachRealtimeListeners, setCloudReadySafe],
  );

  // Full local -> cloud merge upload (preserves cloud-only records while pushing ALL local phone/web data up)
  const pushAllLocalToCloud = useCallback(async () => {
    const u = userRef.current;
    if (!u) {
      toast('请先登录 Google 账号以开启云端同步');
      return;
    }
    if (!navigator.onLine) {
      setSyncStatus('offline');
      toast('当前处于离线状态，恢复网络后再试');
      return;
    }
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      if (cloudReadyRef.current) {
        await flushPendingWrites();
      }
      const { total, failed } = await uploadFullStateToCloud(stateRef.current, u.uid, false);
      setCloudMergePrompt(null);
      ensureRealtimeAttached(u.uid);
      const nowTime = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      if (failed > 0) {
        toast(`已上传 ${total - failed}/${total} 项到云端（${failed} 项未通过校验）`);
      } else {
        toast(`本机全部数据已同步至云端（${nowTime}）`);
      }
    } catch (err) {
      setSyncStatus('error');
      const msg = formatSyncError(err);
      setSyncError(msg);
      console.error('pushAllLocalToCloud failed:', err);
      toast(msg);
    }
  }, [ensureRealtimeAttached, flushPendingWrites, toast, uploadFullStateToCloud]);

  // ========== SELF-HOSTED REAL-TIME SERVER SYNC (WebSocket + REST) ==========

  const closeServerSocketOnly = useCallback(() => {
    if (serverReconnectTimerRef.current) {
      clearTimeout(serverReconnectTimerRef.current);
      serverReconnectTimerRef.current = null;
    }
    if (serverWsRef.current) {
      try {
        serverWsRef.current.onclose = null;
        serverWsRef.current.onerror = null;
        serverWsRef.current.onmessage = null;
        serverWsRef.current.close();
      } catch {
        // ignore close errors
      }
      serverWsRef.current = null;
    }
  }, []);

  const applyRemoteServerState = useCallback(
    (incomingRaw: Partial<WorkbenchState>, nextRev: number, updatedAt: string | null) => {
      const normalized = normalizeState(incomingRaw);
      const prev = stateRef.current;
      const prevActive = prev.tasks.filter((t) => !t.deleted).length;
      const nextActive = normalized.tasks.filter((t) => !t.deleted).length;
      const prevDays = Object.keys(prev.habitScore.records).length;
      const nextDays = Object.keys(normalized.habitScore.records).length;

      if (
        (prevActive > 0 && (nextActive === 0 || prevActive - nextActive >= 2)) ||
        (prev.shoppingList.length > 0 && prev.shoppingList.length - normalized.shoppingList.length >= 3) ||
        (prevDays > 0 && nextDays < prevDays)
      ) {
        recordAutoBackup(prev, '服务器实时同步更新前自动快照');
      }

      isRemoteServerUpdateRef.current = true;
      try {
        commitLocalState(() => normalized);
      } finally {
        isRemoteServerUpdateRef.current = false;
      }
      setServerRevision(nextRev);
      setLastSyncedAt(updatedAt || new Date().toISOString());
    },
    [commitLocalState, recordAutoBackup],
  );

  const pushToSelfHostedServer = useCallback(
    async (forceBackup = false, backupReason?: string) => {
      const token = serverTokenRef.current;
      if (!token) return;
      if (!navigator.onLine) {
        setServerSyncError('当前处于离线状态，已保存在本机，联网后自动同步');
        return;
      }
      try {
        const res = await pushServerState(token, stateRef.current, serverClientIdRef.current, {
          forceBackup,
          backupReason,
        });
        setServerRevision(res.revision);
        setServerBackups(res.backups);
        setServerSyncError(null);
        setServerDirtySafe(false);
        setLastSyncedAt(res.updatedAt);
        if (!userRef.current) {
          setSyncStatus('synced');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '推送到服务器失败';
        setServerSyncError(msg);
        if (msg.includes('401') || msg.includes('过期') || msg.includes('未授权')) {
          serverTokenRef.current = null;
          closeServerSocketOnly();
          setServerSyncState('locked');
          toast('服务器同步会话已过期，请重新输入口令');
        } else {
          toast(msg);
        }
      }
    },
    [closeServerSocketOnly, setServerDirtySafe, toast],
  );

  const reconcileServerSyncNow = useCallback(
    async (silent = false) => {
      const token = serverTokenRef.current;
      if (!token || !navigator.onLine || serverReconcilingRef.current) return;
      serverReconcilingRef.current = true;
      const hadLocalDirty = serverDirtyRef.current;
      try {
        const remote = await fetchServerState(token);
        setServerBackups(remote.backups);
        setServerConnectedDevices(remote.connectedDevices);

        if (remote.hasState && remote.state) {
          const merged = mergeWorkbenchStates(stateRef.current, normalizeState(remote.state));
          isRemoteServerUpdateRef.current = true;
          try {
            commitLocalState(() => merged);
          } finally {
            isRemoteServerUpdateRef.current = false;
          }
          const pushed = await pushServerState(token, merged, serverClientIdRef.current);
          setServerRevision(pushed.revision);
          setServerBackups(pushed.backups);
          setLastSyncedAt(pushed.updatedAt);
        } else {
          const pushed = await pushServerState(token, stateRef.current, serverClientIdRef.current);
          setServerRevision(pushed.revision);
          setServerBackups(pushed.backups);
          setLastSyncedAt(pushed.updatedAt);
        }

        setServerDirtySafe(false);
        setServerSyncError(null);
        if (!userRef.current) setSyncStatus('synced');
        if (hadLocalDirty && !silent) {
          toast('网络已恢复，离线改动已自动合并同步至服务器');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '自动同步重试中';
        if (msg.includes('401') || msg.includes('过期') || msg.includes('未授权')) {
          serverTokenRef.current = null;
          closeServerSocketOnly();
          setServerSyncState('locked');
          setServerSyncError('服务器同步会话已过期，请重新验证口令');
        }
      } finally {
        serverReconcilingRef.current = false;
      }
    },
    [closeServerSocketOnly, commitLocalState, setServerDirtySafe, toast],
  );

  const openServerWebSocket = useCallback(
    (token: string) => {
      closeServerSocketOnly();
      if (!token) return;

      let ws: WebSocket;
      try {
        ws = new WebSocket(buildSyncWebSocketUrl());
      } catch (err) {
        console.error('WebSocket init failed:', err);
        setServerSyncState('error');
        setServerSyncError('浏览器无法建立 WebSocket 连接');
        return;
      }

      serverWsRef.current = ws;

      ws.onopen = () => {
        serverReconnectAttemptRef.current = 0;
        ws.send(
          JSON.stringify({
            type: 'auth',
            token,
            clientId: serverClientIdRef.current,
          }),
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data || '')) as Record<string, unknown>;
        } catch {
          return;
        }
        if (msg.type === 'auth:ok') {
          setServerSyncState('connected');
          setServerSyncError(null);
          setServerConnectedDevices(Number(msg.connectedDevices) || 1);
          const srvRev = Number(msg.revision) || 0;
          const prevKnownRev = serverRevisionRef.current;
          setServerRevision(srvRev);
          if (!userRef.current) {
            setSyncStatus('synced');
          }
          setLastSyncedAt(typeof msg.updatedAt === 'string' ? msg.updatedAt : new Date().toISOString());
          if (serverDirtyRef.current || (prevKnownRev > 0 && srvRev !== prevKnownRev)) {
            void reconcileServerSyncNow(false);
          }
          return;
        }
        if (msg.type === 'presence') {
          setServerConnectedDevices(Number(msg.connectedDevices) || 1);
          return;
        }
        if (msg.type === 'state:ack') {
          setServerRevision(Number(msg.revision) || 0);
          setLastSyncedAt(typeof msg.updatedAt === 'string' ? msg.updatedAt : new Date().toISOString());
          setServerSyncError(null);
          setServerDirtySafe(false);
          if (!userRef.current) setSyncStatus('synced');
          return;
        }
        if (msg.type === 'state:updated' && msg.state && typeof msg.state === 'object') {
          if (msg.sourceClientId === serverClientIdRef.current) return;
          applyRemoteServerState(
            msg.state as Partial<WorkbenchState>,
            Number(msg.revision) || 0,
            typeof msg.updatedAt === 'string' ? msg.updatedAt : null,
          );
          setServerDirtySafe(false);
          return;
        }
        if (msg.type === 'error' && typeof msg.message === 'string') {
          setServerSyncError(msg.message);
        }
      };

      ws.onerror = () => {
        // onclose will trigger reconnection cleanly
      };

      ws.onclose = (ev) => {
        serverWsRef.current = null;
        if (ev.code === 4001) {
          serverTokenRef.current = null;
          setServerSyncState('locked');
          setServerConnectedDevices(0);
          setServerSyncError('同步口令会话已失效，请重新验证');
          return;
        }
        if (!serverTokenRef.current) return;
        setServerSyncState('reconnecting');
        const delay = Math.min(15_000, 1000 * Math.pow(2, serverReconnectAttemptRef.current));
        serverReconnectAttemptRef.current += 1;
        serverReconnectTimerRef.current = setTimeout(() => {
          if (serverTokenRef.current && navigator.onLine) {
            openServerWebSocket(serverTokenRef.current);
          }
        }, delay);
      };
    },
    [applyRemoteServerState, closeServerSocketOnly, reconcileServerSyncNow, setServerDirtySafe],
  );

  // Wire debounced real-time push whenever commitLocalState runs
  scheduleServerPushRef.current = () => {
    if (!serverTokenRef.current) return;
    if (!navigator.onLine) {
      setServerSyncError('当前处于离线状态，已保存在本机，联网后自动同步');
      return;
    }
    if (serverPushTimerRef.current) clearTimeout(serverPushTimerRef.current);
    serverPushTimerRef.current = setTimeout(() => {
      serverPushTimerRef.current = null;
      const token = serverTokenRef.current;
      if (!token || !navigator.onLine) return;
      const ws = serverWsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type: 'state:push',
              clientId: serverClientIdRef.current,
              state: stateRef.current,
            }),
          );
          return;
        } catch {
          // fallback to HTTP PUT below
        }
      }
      void pushToSelfHostedServer(false);
    }, 350);
  };

  const refreshServerSyncStatus = useCallback(async () => {
    const info = await fetchServerSyncStatus();
    if (!info) {
      setServerSyncAvailable(false);
      if (!serverTokenRef.current) {
        setServerSyncState('unavailable');
      }
      return;
    }
    setServerSyncAvailable(true);
    setServerSyncConfigured(info.configured);
    setServerSyncViaEnv(info.viaEnv);
    setServerRevision(info.revision);
    if (!serverTokenRef.current) {
      setServerSyncState(info.configured ? 'locked' : 'unconfigured');
    }
  }, []);

  const updateSyncServerUrl = useCallback(
    async (rawUrl: string): Promise<boolean> => {
      const saved = saveSyncServerUrl(rawUrl);
      if (saved === null) {
        toast('服务器地址格式无效，请输入 http:// 或 https:// 开头的地址（或留空使用当前地址）');
        return false;
      }
      setSyncServerUrl(getSyncServerBaseUrl());
      serverTokenRef.current = null;
      closeServerSocketOnly();
      setServerConnectedDevices(0);
      setServerSyncState('checking');
      setServerSyncError(null);
      await refreshServerSyncStatus();
      toast('已更新同步服务器地址并重新检测连接');
      return true;
    },
    [closeServerSocketOnly, refreshServerSyncStatus, toast],
  );

  // Probe self-hosted server sync availability on mount
  useEffect(() => {
    void refreshServerSyncStatus();
    return () => {
      closeServerSocketOnly();
      if (serverPushTimerRef.current) clearTimeout(serverPushTimerRef.current);
    };
  }, [closeServerSocketOnly, refreshServerSyncStatus]);

  // Auto-discover server & reconcile offline edits whenever internet returns or app foregrounds
  useEffect(() => {
    const reconcile = () => {
      if (!navigator.onLine) return;
      if (!serverSyncAvailableRef.current) {
        void refreshServerSyncStatus();
      }
      const token = serverTokenRef.current;
      if (!token) return;
      const ws = serverWsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        openServerWebSocket(token);
      } else if (serverDirtyRef.current) {
        void reconcileServerSyncNow(false);
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') reconcile();
    };
    window.addEventListener('online', reconcile);
    document.addEventListener('visibilitychange', onVis);
    const retryTimer = window.setInterval(() => {
      if (!navigator.onLine) return;
      if (!serverSyncAvailableRef.current) {
        void refreshServerSyncStatus();
        return;
      }
      const token = serverTokenRef.current;
      if (!token) return;
      const ws = serverWsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        openServerWebSocket(token);
      } else if (serverDirtyRef.current) {
        void reconcileServerSyncNow(true);
      }
    }, 20_000);
    return () => {
      window.removeEventListener('online', reconcile);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(retryTimer);
    };
  }, [openServerWebSocket, reconcileServerSyncNow, refreshServerSyncStatus]);

  // Auto-rollover unfinished tasks from previous days to today with an alert exclamation marker
  useEffect(() => {
    const cur = stateRef.current;
    let movedCount = 0;
    const nextTasks = cur.tasks.map((task) => {
      if (
        !task.deleted &&
        !task.done &&
        !task.recurrenceSourceId &&
        task.due &&
        /^\d{4}-\d{2}-\d{2}$/.test(task.due) &&
        task.due < currentDay
      ) {
        movedCount += 1;
        return {
          ...task,
          due: currentDay,
          rolledOverFrom: task.rolledOverFrom || task.due,
        };
      }
      return task;
    });
    if (movedCount > 0) {
      commitLocalState((prev) => ({
        ...prev,
        tasks: nextTasks,
        meta: { updatedAt: new Date().toISOString() },
      }));
      toast(`已将 ${movedCount} 条未完成待办自动顺延至今天`);
    }
  }, [currentDay, commitLocalState, toast]);

  // One-time idempotent seed for requested shopping list items (no duplicates)
  useEffect(() => {
    try {
      if (localStorage.getItem(SHOPPING_SEED_20261212_KEY) === '1') return;
    } catch {
      // continue
    }
    const existingNames = new Set(
      stateRef.current.shoppingList.map((item) => item.name.trim().toLowerCase()),
    );
    const toAdd = REQUESTED_SHOPPING_ADDITIONS.filter(
      (item) => !existingNames.has(item.name.trim().toLowerCase()),
    );
    if (toAdd.length > 0) {
      commitLocalState((prev) => ({
        ...prev,
        shoppingList: [
          ...prev.shoppingList,
          ...toAdd.map((item) => ({
            id: `shop_${uid()}`,
            name: item.name,
            category: item.category,
            note: item.note,
            starred: item.starred,
            done: false,
          })),
        ],
        meta: { updatedAt: new Date().toISOString() },
      }));
    }
    try {
      localStorage.setItem(SHOPPING_SEED_20261212_KEY, '1');
    } catch {
      // ignore
    }
  }, [commitLocalState]);

  // One-time idempotent seed for 2026-12-17 requested shopping items (no duplicates)
  useEffect(() => {
    try {
      if (localStorage.getItem(SHOPPING_SEED_20261217_KEY) === '1') return;
    } catch {
      // continue
    }
    const existingNames = new Set(
      stateRef.current.shoppingList.map((item) => item.name.trim().toLowerCase()),
    );
    const toAdd = REQUESTED_SHOPPING_ADDITIONS_20261217.filter(
      (item) => !existingNames.has(item.name.trim().toLowerCase()),
    );
    if (toAdd.length > 0) {
      commitLocalState((prev) => ({
        ...prev,
        shoppingList: [
          ...prev.shoppingList,
          ...toAdd.map((item) => ({
            id: `shop_${uid()}`,
            name: item.name,
            category: item.category,
            note: item.note,
            starred: item.starred,
            done: false,
          })),
        ],
        meta: { updatedAt: new Date().toISOString() },
      }));
    }
    try {
      localStorage.setItem(SHOPPING_SEED_20261217_KEY, '1');
    } catch {
      // ignore
    }
  }, [commitLocalState]);

  // Auto-move any existing completed tasks into the recycle bin on load
  useEffect(() => {
    const cur = stateRef.current;
    const hasUnarchivedDone = cur.tasks.some((t) => t.done && !t.deleted);
    if (!hasUnarchivedDone) return;
    const nowIso = new Date().toISOString();
    commitLocalState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.done && !t.deleted
          ? { ...t, deleted: true, deletedAt: t.completedAt || nowIso }
          : t,
      ),
      meta: { updatedAt: nowIso },
    }));
  }, [commitLocalState]);

  const setupServerPassphrase = useCallback(
    async (passphrase: string): Promise<boolean> => {
      setServerSyncState('connecting');
      setServerSyncError(null);
      try {
        const { token } = await setupServerSyncPassphrase(passphrase);
        serverTokenRef.current = token;
        setServerSyncConfigured(true);
        const saved = await pushServerState(token, stateRef.current, serverClientIdRef.current, {
          forceBackup: true,
          backupReason: '首次初始化服务器同步',
        });
        setServerRevision(saved.revision);
        setServerBackups(saved.backups);
        setLastSyncedAt(saved.updatedAt);
        openServerWebSocket(token);
        toast('服务器同步口令已初始化，实时多端同步已开启');
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '初始化口令失败';
        setServerSyncError(msg);
        setServerSyncState('unconfigured');
        toast(msg);
        return false;
      }
    },
    [openServerWebSocket, toast],
  );

  const connectServerSync = useCallback(
    async (passphrase: string, mode: 'merge' | 'pull' | 'push' = 'merge'): Promise<boolean> => {
      setServerSyncState('connecting');
      setServerSyncError(null);
      try {
        const loginRes = await loginServerSync(passphrase);
        serverTokenRef.current = loginRes.token;

        const remote = await fetchServerState(loginRes.token);
        setServerBackups(remote.backups);
        setServerConnectedDevices(remote.connectedDevices);

        if (!remote.hasState || !remote.state) {
          const pushed = await pushServerState(loginRes.token, stateRef.current, serverClientIdRef.current, {
            forceBackup: true,
            backupReason: '首次上传本机数据至服务器',
          });
          setServerRevision(pushed.revision);
          setServerBackups(pushed.backups);
          setLastSyncedAt(pushed.updatedAt);
          toast('已连接服务器并上传本机工作台数据');
        } else if (mode === 'push') {
          const pushed = await pushServerState(loginRes.token, stateRef.current, serverClientIdRef.current, {
            forceBackup: true,
            backupReason: '以本机数据覆盖服务器前备份',
          });
          setServerRevision(pushed.revision);
          setServerBackups(pushed.backups);
          setLastSyncedAt(pushed.updatedAt);
          toast('已以本机数据同步至服务器');
        } else if (mode === 'pull') {
          recordAutoBackup(stateRef.current, '拉取服务器数据前自动快照');
          applyRemoteServerState(remote.state, remote.revision, remote.updatedAt);
          toast('已从服务器拉取最新工作台数据');
        } else {
          // Default non-destructive merge: union local + server without losing either device's data
          recordAutoBackup(stateRef.current, '与服务器双向合并前自动快照');
          const serverNorm = normalizeState(remote.state);
          const merged = mergeWorkbenchStates(stateRef.current, serverNorm);
          isRemoteServerUpdateRef.current = true;
          try {
            commitLocalState(() => merged);
          } finally {
            isRemoteServerUpdateRef.current = false;
          }
          const pushed = await pushServerState(loginRes.token, merged, serverClientIdRef.current);
          setServerRevision(pushed.revision);
          setServerBackups(pushed.backups);
          setLastSyncedAt(pushed.updatedAt);
          toast('已连接服务器并完成双向安全合并');
        }

        setServerDirtySafe(false);
        openServerWebSocket(loginRes.token);
        return true;
      } catch (err) {
        serverTokenRef.current = null;
        const msg = err instanceof Error ? err.message : '连接服务器失败';
        setServerSyncError(msg);
        setServerSyncState('locked');
        toast(msg);
        return false;
      }
    },
    [applyRemoteServerState, commitLocalState, openServerWebSocket, recordAutoBackup, setServerDirtySafe, toast],
  );

  const disconnectServerSync = useCallback(() => {
    serverTokenRef.current = null;
    closeServerSocketOnly();
    if (serverPushTimerRef.current) {
      clearTimeout(serverPushTimerRef.current);
      serverPushTimerRef.current = null;
    }
    setServerConnectedDevices(0);
    setServerSyncState(serverSyncConfigured ? 'locked' : 'unconfigured');
    if (!userRef.current) setSyncStatus('local');
    toast('已断开服务器实时同步，本机数据保留');
  }, [closeServerSocketOnly, serverSyncConfigured, toast]);

  const createServerBackup = useCallback(
    async (reason = '手动创建服务器快照') => {
      const token = serverTokenRef.current;
      if (!token) {
        toast('请先连接自有服务器同步');
        return;
      }
      try {
        const res = await createServerSnapshotApi(token, reason);
        setServerBackups(res.backups);
        toast('已在服务器创建安全快照');
      } catch (err) {
        toast(err instanceof Error ? err.message : '创建服务器快照失败');
      }
    },
    [toast],
  );

  const restoreServerBackup = useCallback(
    async (backupId: string) => {
      const token = serverTokenRef.current;
      if (!token) {
        toast('请先连接自有服务器同步');
        return;
      }
      try {
        recordAutoBackup(stateRef.current, '恢复服务器快照前本机备份');
        const res = await restoreServerSnapshotApi(token, backupId);
        applyRemoteServerState(res.state, res.revision, res.updatedAt);
        setServerBackups(res.backups);
        toast('已从服务器快照恢复并广播至所有在线设备');
      } catch (err) {
        toast(err instanceof Error ? err.message : '恢复服务器快照失败');
      }
    },
    [applyRemoteServerState, recordAutoBackup, toast],
  );

  // Manual "立即同步" trigger (supports self-hosted server AND Google Firebase cloud)
  const syncNow = useCallback(async () => {
    if (serverTokenRef.current) {
      await pushToSelfHostedServer(false);
      if (!userRef.current) {
        const nowTime = new Date().toLocaleTimeString('zh-CN', { hour12: false });
        toast(`已实时同步至自有服务器（${nowTime}）`);
        return;
      }
    }
    const u = userRef.current;
    if (!u) {
      toast('请先在「同步设置」连接自有服务器或登录 Google 账号');
      return;
    }
    if (!navigator.onLine) {
      setSyncStatus('offline');
      toast('当前处于离线状态，已保存在本机，恢复网络后自动上传');
      return;
    }

    // If cloud handshake hadn't completed, or there were failed/pending offline edits, do a full safe merge upload!
    if (!cloudReadyRef.current || syncStatus === 'error' || dirtyDocsRef.current.size > 0) {
      await pushAllLocalToCloud();
      return;
    }

    setSyncStatus('syncing');
    setSyncError(null);
    try {
      await flushPendingWrites();
      const cur = stateRef.current;
      const t = today();
      if (cur.habitScore.records[t]) {
        await executeUpsertNow(`scoreRecords/${t}`, ['users', u.uid, 'scoreRecords', t], (uidStr) => {
          const latest = stateRef.current.habitScore.records[t];
          if (!latest) return null;
          const payload = buildScoreRecordPayload(t, latest, uidStr);
          const { ownerId: _o, date: _d, ...upd } = payload;
          return { createData: payload, updateData: upd };
        });
      }
      if (cur.daily[t]) {
        await executeUpsertNow(`dailySheets/${t}`, ['users', u.uid, 'dailySheets', t], (uidStr) => {
          const latest = stateRef.current.daily[t];
          if (!latest) return null;
          const payload = buildDailySheetPayload(t, latest, uidStr);
          const { ownerId: _o, date: _d, ...upd } = payload;
          return { createData: payload, updateData: upd };
        });
      }
      if (cur.plans[t]) {
        await executeUpsertNow(`dayPlans/${t}`, ['users', u.uid, 'dayPlans', t], (uidStr) => {
          const latest = stateRef.current.plans[t];
          if (!latest) return null;
          const payload = buildDayPlanPayload(t, latest, uidStr);
          const { ownerId: _o, date: _d, ...upd } = payload;
          return { createData: payload, updateData: upd };
        });
      }
      await executeUpsertNow('scoreConfig/main', ['users', u.uid, 'scoreConfig', 'main'], (uidStr) => {
        const payload = buildScoreConfigPayload(stateRef.current.habitScore, uidStr);
        const { ownerId: _o, ...upd } = payload;
        return { createData: payload, updateData: upd };
      });
      await executeUpsertNow('microBreak/main', ['users', u.uid, 'microBreak', 'main'], (uidStr) => {
        const payload = buildMicroBreakPayload(stateRef.current.microBreak, uidStr);
        const { ownerId: _o, ...upd } = payload;
        return { createData: payload, updateData: upd };
      });
      // Ensure all local memos are persisted to cloud as well
      await Promise.all(
        (cur.memos || []).map((memo) => {
          if (!memo.content?.trim()) return Promise.resolve();
          const safeId = sanitizeDocId(memo.id, 120);
          return executeUpsertNow(`memos/${safeId}`, ['users', u.uid, 'memos', safeId], (uidStr) => {
            const latest = (stateRef.current.memos || []).find((m) => m.id === memo.id);
            if (!latest || !latest.content.trim()) return null;
            const payload = buildMemoPayload(
              safeId === latest.id ? latest : { ...latest, id: safeId },
              uidStr,
            );
            const { ownerId: _o, id: _i, ...upd } = payload;
            return { createData: payload, updateData: upd };
          });
        }),
      );
      const nowTime = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      toast(`已同步至云端（${nowTime}）`);
    } catch (err) {
      setSyncStatus('error');
      const msg = formatSyncError(err);
      setSyncError(msg);
      toast(msg);
    }
  }, [executeUpsertNow, flushPendingWrites, pushAllLocalToCloud, pushToSelfHostedServer, syncStatus, toast]);

  // Complete any pending mobile redirect sign-in on mount
  useEffect(() => {
    void getRedirectResult(auth).catch((err: any) => {
      if (err?.code && err.code !== 'auth/no-current-user') {
        console.error('Redirect sign-in result error:', err);
        toast('Google 登录重定向未完成，请重试');
      }
    });
  }, [toast]);

  // Auto-retry pending/errored sync when mobile device regains connectivity
  useEffect(() => {
    if (!isOnline || !user) return;
    if (cloudReadyRef.current && dirtyDocsRef.current.size > 0) {
      void pushAllLocalToCloud();
    }
  }, [isOnline, user, pushAllLocalToCloud]);

  // Auth listener & initial cloud handshake
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      unsubsRef.current.forEach((u) => u());
      unsubsRef.current = [];
      existingDocsRef.current.clear();
      const prevSyncedUid = localStorage.getItem(SYNCED_UID_KEY);
      if (!nextUser || (prevSyncedUid && prevSyncedUid !== nextUser.uid)) {
        dirtyDocsRef.current.clear();
        updatePendingBadge();
      }
      setCloudReadySafe(false);
      setSyncError(null);

      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setSyncStatus('local');
        setCloudMergePrompt(null);
        return;
      }

      setSyncStatus('syncing');
      try {
        const rootSnap = await withTimeout(
          getDoc(doc(db, 'users', nextUser.uid)),
          10_000,
          '连接云端账号超时',
        );

        if (!rootSnap.exists()) {
          await uploadFullStateToCloud(stateRef.current, nextUser.uid, false);
          ensureRealtimeAttached(nextUser.uid);
          toast('已连接云端并同步当前工作台数据');
        } else {
          const fetchSnap = async (colName: string) => {
            const q = query(collection(db, 'users', nextUser.uid, colName), where('ownerId', '==', nextUser.uid));
            if (navigator.onLine) {
              try {
                return await withTimeout(getDocsFromServer(q), 8_000, `读取云端 ${colName} 超时`);
              } catch {
                // Fallback to default cache/server read when server check is transiently unreachable
              }
            }
            return withTimeout(getDocs(q), 8_000, `读取 ${colName} 超时`);
          };

          const [tasksSnap, shoppingSnap, scoresSnap, memosSnap] = await Promise.all([
            fetchSnap('tasks'),
            fetchSnap('shoppingItems'),
            fetchSnap('scoreRecords'),
            fetchSnap('memos'),
          ]);

          const cloudActiveTasks = tasksSnap.docs.filter((d) => !d.data().deleted).length;
          const cloudShopping = shoppingSnap.size;
          const cloudScores = scoresSnap.size;
          const cloudMemos = memosSnap.size;

          const localActiveTasks = stateRef.current.tasks.filter((t) => !t.deleted).length;
          const localShopping = stateRef.current.shoppingList.length;
          const localScores = Object.keys(stateRef.current.habitScore.records).length;
          const localMemos = (stateRef.current.memos || []).length;

          const cloudSignificantlySmaller =
            (localActiveTasks > 0 && (cloudActiveTasks === 0 || localActiveTasks - cloudActiveTasks >= 2)) ||
            (localShopping > 0 && localShopping - cloudShopping >= 3) ||
            (localScores > 0 && cloudScores < localScores) ||
            (localMemos > 0 && cloudMemos < localMemos);

          if (prevSyncedUid !== nextUser.uid) {
            if (localScores > 0 || localActiveTasks > 0 || localShopping > 0 || localMemos > 0) {
              recordAutoBackup(stateRef.current, '首次同步云端前自动备份');
              setCloudMergePrompt({
                uid: nextUser.uid,
                reason: 'first-sync',
                cloudTaskCount: cloudActiveTasks,
                cloudShoppingCount: cloudShopping,
                cloudScoreDays: cloudScores,
                cloudMemoCount: cloudMemos,
                localTaskCount: localActiveTasks,
                localShoppingCount: localShopping,
                localScoreDays: localScores,
                localMemoCount: localMemos,
              });
            } else {
              ensureRealtimeAttached(nextUser.uid);
              toast('已从云端恢复实时同步');
            }
          } else if (cloudSignificantlySmaller) {
            // Protect local data (including memos) from being silently wiped when cloud has fewer items
            recordAutoBackup(stateRef.current, '检测到云端数据少于本机前自动备份');
            setCloudMergePrompt({
              uid: nextUser.uid,
              reason: 'cloud-smaller',
              cloudTaskCount: cloudActiveTasks,
              cloudShoppingCount: cloudShopping,
              cloudScoreDays: cloudScores,
              cloudMemoCount: cloudMemos,
              localTaskCount: localActiveTasks,
              localShoppingCount: localShopping,
              localScoreDays: localScores,
              localMemoCount: localMemos,
            });
          } else {
            ensureRealtimeAttached(nextUser.uid);
          }
        }
      } catch (err) {
        setSyncStatus('error');
        const msg = formatSyncError(err);
        setSyncError(msg);
        console.error('Cloud handshake error:', err);
        toast('连接云端超时或受阻，已保留本机数据；可在「设置」重试');
      }
    });

    return () => {
      unsubAuth();
      unsubsRef.current.forEach((u) => u());
      unsubsRef.current = [];
    };
  }, [ensureRealtimeAttached, recordAutoBackup, setCloudReadySafe, toast, updatePendingBadge, uploadFullStateToCloud]);

  const cancelCloudMerge = useCallback(() => {
    if (mergeCancelRef.current) {
      mergeCancelRef.current.cancelled = true;
      mergeCancelRef.current = null;
    }
    setResolvingMerge(false);
    setMergeProgress(null);
    setCloudMergePrompt(null);
    setSyncStatus('local');
    toast('已取消云端合并并保留本机全部数据，稍后可在「设置」中重试');
  }, [toast]);

  const resolveCloudMerge = useCallback(
    async (choice: 'cloud' | 'merge') => {
      if (!cloudMergePrompt || resolvingMerge) return;
      const uidStr = cloudMergePrompt.uid;
      const cancelToken = { cancelled: false };
      mergeCancelRef.current = cancelToken;
      setResolvingMerge(true);
      setMergeProgress(choice === 'merge' ? '正在准备合并本机与云端数据…' : '正在切换为云端数据…');
      setSyncError(null);
      try {
        if (choice === 'merge') {
          const { total, failed, cancelled } = await uploadFullStateToCloud(stateRef.current, uidStr, false, {
            cancelToken,
            onProgress: setMergeProgress,
          });
          if (cancelled || cancelToken.cancelled) return;
          if (failed > 0) {
            toast(`已合并 ${total - failed}/${total} 项至云端，其余可在设置页重试`);
          } else {
            toast('已将本机全部记录安全合并至云端');
          }
        } else {
          recordAutoBackup(stateRef.current, '切换为云端数据前自动备份');
          dirtyDocsRef.current.clear();
          updatePendingBadge();
          toast('已切换为云端实时数据（本机旧数据已存入安全快照）');
        }
        if (cancelToken.cancelled) return;
        setCloudMergePrompt(null);
        ensureRealtimeAttached(uidStr);
      } catch (err) {
        if (cancelToken.cancelled) return;
        setSyncStatus('error');
        const msg = formatSyncError(err);
        setSyncError(msg);
        console.error('resolveCloudMerge failed:', err);
        toast(msg);
      } finally {
        if (mergeCancelRef.current === cancelToken) {
          mergeCancelRef.current = null;
        }
        setResolvingMerge(false);
        setMergeProgress(null);
      }
    },
    [cloudMergePrompt, ensureRealtimeAttached, recordAutoBackup, resolvingMerge, toast, updatePendingBadge, uploadFullStateToCloud],
  );

  const dismissCloudMergePrompt = useCallback(() => {
    if (resolvingMerge) {
      cancelCloudMerge();
      return;
    }
    setCloudMergePrompt(null);
    setSyncStatus('local');
    toast('已暂留本机数据，未覆盖；需要同步时请在设置页点击「上传本机全部数据」');
  }, [cancelCloudMerge, resolvingMerge, toast]);

  const signInGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') return;
      if (
        err?.code === 'auth/popup-blocked' ||
        err?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          toast('正在跳转至 Google 登录页…');
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr) {
          console.error('Google redirect Sign-In failed:', redirErr);
        }
      }
      console.error('Google Sign-In failed:', err);
      toast('Google 登录未完成，请检查浏览器弹窗权限或切换系统浏览器后重试');
    }
  }, [toast]);

  const signOutGoogle = useCallback(async () => {
    try {
      await flushPendingWrites();
      await signOut(auth);
      localStorage.removeItem(SYNCED_UID_KEY);
      setCloudReadySafe(false);
      setSyncError(null);
      toast('已退出云端账号，本机数据保留');
    } catch (err) {
      console.error('Sign out failed:', err);
      toast('退出登录失败，请重试');
    }
  }, [flushPendingWrites, setCloudReadySafe, toast]);

  // ========== DOMAIN ACTIONS (all synchronous stateRef + serialized enqueueDocSync) ==========

  const updateDailySheet = useCallback(
    (date: string, updater: (sheet: DailySheetData) => DailySheetData, immediate = false) => {
      commitLocalState((prev) => {
        const cur = prev.daily[date] ? normalizeDailySheet(prev.daily[date]) : blankDailySheet();
        const nextSheet = updater(cur);
        return {
          ...prev,
          daily: { ...prev.daily, [date]: nextSheet },
          meta: { updatedAt: new Date().toISOString() },
        };
      });

      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `dailySheets/${date}`,
          ['users', u.uid, 'dailySheets', date],
          (uidStr) => {
            const latest = stateRef.current.daily[date];
            if (!latest) return null;
            const payload = buildDailySheetPayload(date, latest, uidStr);
            const { ownerId: _o, date: _d, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          immediate ? 0 : 450,
        );
      }
    },
    [commitLocalState, enqueueDocSync],
  );

  const updateWeeklyGoal = useCallback(
    (weekStart: string, value: string) => {
      commitLocalState((prev) => ({
        ...prev,
        weeklyGoals: { ...prev.weeklyGoals, [weekStart]: value },
        meta: { updatedAt: new Date().toISOString() },
      }));

      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          'profile',
          ['users', u.uid],
          (uidStr) => {
            const payload = buildUserProfilePayload(stateRef.current, uidStr);
            const { ownerId: _o, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          450,
        );
      }
    },
    [commitLocalState, enqueueDocSync],
  );

  const updateDayPlan = useCallback(
    (date: string, updater: (plan: DayPlanData) => DayPlanData) => {
      commitLocalState((prev) => {
        const cur = prev.plans[date] || emptyDayPlan();
        const nextPlan = updater({
          morning: [...cur.morning],
          afternoon: [...cur.afternoon],
          evening: [...cur.evening],
        });
        return {
          ...prev,
          plans: { ...prev.plans, [date]: nextPlan },
          meta: { updatedAt: new Date().toISOString() },
        };
      });

      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `dayPlans/${date}`,
          ['users', u.uid, 'dayPlans', date],
          (uidStr) => {
            const latest = stateRef.current.plans[date];
            if (!latest) return null;
            const payload = buildDayPlanPayload(date, latest, uidStr);
            const { ownerId: _o, date: _d, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          250,
        );
      }
    },
    [commitLocalState, enqueueDocSync],
  );

  const persistTask = useCallback(
    (taskId: string) => {
      const u = userRef.current;
      if (!u) return;
      enqueueDocSync(
        `tasks/${taskId}`,
        ['users', u.uid, 'tasks', taskId],
        (uidStr) => {
          const latest = stateRef.current.tasks.find((t) => t.id === taskId);
          if (!latest) return null;
          const payload = buildTaskPayload(latest, uidStr);
          const { ownerId: _o, id: _i, ...upd } = payload;
          return { createData: payload, updateData: upd };
        },
        120,
      );
    },
    [enqueueDocSync],
  );

  const saveTask = useCallback(
    (task: TaskItem) => {
      commitLocalState((prev) => {
        const exists = prev.tasks.some((t) => t.id === task.id);
        const nextTasks = exists
          ? prev.tasks.map((t) => (t.id === task.id ? task : t))
          : [task, ...prev.tasks];
        return { ...prev, tasks: nextTasks, meta: { updatedAt: new Date().toISOString() } };
      });
      persistTask(task.id);
    },
    [commitLocalState, persistTask],
  );

  const persistMemo = useCallback(
    (memoId: string, debounceMs = 200) => {
      const u = userRef.current;
      if (!u) return;
      enqueueDocSync(
        `memos/${memoId}`,
        ['users', u.uid, 'memos', memoId],
        (uidStr) => {
          const latest = (stateRef.current.memos || []).find((m) => m.id === memoId);
          if (!latest || !latest.content.trim()) return null;
          const payload = buildMemoPayload(latest, uidStr);
          const { ownerId: _o, id: _i, ...upd } = payload;
          return { createData: payload, updateData: upd };
        },
        debounceMs,
      );
    },
    [enqueueDocSync],
  );

  const addMemo = useCallback(
    (rawContent: string): MemoItem | null => {
      const content = rawContent.trim().slice(0, 4000);
      if (!content) return null;
      const nowIso = new Date().toISOString();
      const created: MemoItem = {
        id: `memo_${uid()}`,
        content,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      commitLocalState((prev) => ({
        ...prev,
        memos: [...(prev.memos || []), created],
        meta: { updatedAt: nowIso },
      }));
      persistMemo(created.id, 0);
      return created;
    },
    [commitLocalState, persistMemo],
  );

  const updateMemo = useCallback(
    (id: string, rawContent: string) => {
      const content = rawContent.trim().slice(0, 4000);
      if (!content) return;
      const nowIso = new Date().toISOString();
      commitLocalState((prev) => ({
        ...prev,
        memos: (prev.memos || []).map((m) => (m.id === id ? { ...m, content, updatedAt: nowIso } : m)),
        meta: { updatedAt: nowIso },
      }));
      persistMemo(id, 300);
    },
    [commitLocalState, persistMemo],
  );

  const deleteMemo = useCallback(
    (id: string) => {
      commitLocalState((prev) => ({
        ...prev,
        memos: (prev.memos || []).filter((m) => m.id !== id),
        meta: { updatedAt: new Date().toISOString() },
      }));
      const u = userRef.current;
      if (u) void deleteDocSafe(`memos/${id}`, ['users', u.uid, 'memos', id]);
      toast('备忘已删除');
    },
    [commitLocalState, deleteDocSafe, toast],
  );

  const syncTodoBonusForDate = useCallback(
    (dateStr: string): { changed: boolean; prevTotal: number; nextTotal: number } => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return { changed: false, prevTotal: 0, nextTotal: 0 };
      }
      const curState = stateRef.current;
      const hs = curState.habitScore;
      const existing = hs.records[dateStr];
      const activeWeights = { ...DEFAULT_SCORE_WEIGHTS, ...(existing?.appliedWeights || hs.rules.weights) };
      const ev = evalTodoBonusForDate(dateStr, curState.tasks, activeWeights);
      const prevBonus = existing?.bonus;
      const prevTodo = calcTodoBonusFromRecord(prevBonus, activeWeights);

      if (!existing && ev.totalPts === 0) {
        return { changed: false, prevTotal: 0, nextTotal: 0 };
      }

      const same =
        Boolean(existing) &&
        (Number(prevBonus?.todoDoneCount) || 0) === ev.doneCount &&
        Boolean(prevBonus?.todoAllDone) === ev.isAllDone &&
        (Number(prevBonus?.todoOverdue3Count) || 0) === ev.overdue3Count &&
        (Number(prevBonus?.todoOverdue7Count) || 0) === ev.overdue7Count;

      if (same) {
        return { changed: false, prevTotal: prevTodo.totalPts, nextTotal: ev.totalPts };
      }

      commitLocalState((prev) => {
        const curHs = prev.habitScore;
        const base: ScoreRecord = curHs.records[dateStr]
          ? JSON.parse(JSON.stringify(curHs.records[dateStr]))
          : emptyScoreRecord(dateStr, curHs.rules);
        base.bonus = {
          ...base.bonus,
          todoDoneCount: ev.doneCount,
          todoAllDone: ev.isAllDone,
          todoOverdue3Count: ev.overdue3Count,
          todoOverdue7Count: ev.overdue7Count,
        };
        const allWithCur = { ...curHs.records, [dateStr]: base };
        base.scoreSnapshot = calcDayScore(base, base.appliedWeights, curHs.rules, dateStr, allWithCur);
        return {
          ...prev,
          habitScore: {
            ...curHs,
            records: { ...curHs.records, [dateStr]: base },
          },
          meta: { updatedAt: new Date().toISOString() },
        };
      });

      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `scoreRecords/${dateStr}`,
          ['users', u.uid, 'scoreRecords', dateStr],
          (uidStr) => {
            const latest = stateRef.current.habitScore.records[dateStr];
            if (!latest) return null;
            const payload = buildScoreRecordPayload(dateStr, latest, uidStr);
            const { ownerId: _o, date: _d, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          380,
        );
      }

      return { changed: true, prevTotal: prevTodo.totalPts, nextTotal: ev.totalPts };
    },
    [commitLocalState, enqueueDocSync],
  );

  // Automatically keep today's todo completion bonuses in sync whenever tasks change
  useEffect(() => {
    if (!authReady || cloudMergePrompt) return;
    syncTodoBonusForDate(currentDay);
  }, [authReady, cloudMergePrompt, currentDay, state.tasks, syncTodoBonusForDate]);

  const toggleTask = useCallback(
    (id: string) => {
      const target = stateRef.current.tasks.find((t) => t.id === id);
      if (!target) return;
      const nextDone = !target.done;
      const nowIso = new Date().toISOString();
      const todayStr = today();
      const prevCompletedDate = target.done ? getTaskCompletedDate(target) : '';
      const activeWeights = {
        ...DEFAULT_SCORE_WEIGHTS,
        ...(stateRef.current.habitScore.records[todayStr]?.appliedWeights ||
          stateRef.current.habitScore.rules.weights),
      };
      const prevEval = evalTodoBonusForDate(todayStr, stateRef.current.tasks, activeWeights);

      const updatedTask: TaskItem = {
        ...target,
        done: nextDone,
        progress: nextDone ? 100 : target.progress === 100 ? 0 : target.progress ?? 0,
        completedAt: nextDone ? nowIso : null,
        // Automatically move completed tasks into the recycle bin; uncompleting restores them
        deleted: nextDone ? true : false,
        deletedAt: nextDone ? nowIso : null,
      };
      let spawnedTask: TaskItem | null = null;
      let syncedLongPlanId: string | null = null;

      commitLocalState((prev) => {
        let nextTasks = prev.tasks.map((t) => (t.id === id ? updatedTask : t));
        if (!target.done && nextDone && target.repeat && target.repeat !== 'none' && target.due) {
          let nextDue = target.due;
          if (target.repeat === 'daily') nextDue = addDays(target.due, 1);
          if (target.repeat === 'weekly') nextDue = addDays(target.due, 7);
          if (target.repeat === 'monthly') {
            const d = fromISO(target.due);
            d.setMonth(d.getMonth() + 1);
            nextDue = iso(d);
          }
          const srcId = target.recurrenceSourceId || target.id;
          const dup = nextTasks.some((t) => t.recurrenceSourceId === srcId && t.recurrenceDate === nextDue);
          if (!dup) {
            spawnedTask = {
              ...target,
              id: uid(),
              due: nextDue,
              done: false,
              progress: 0,
              completedAt: null,
              createdAt: nowIso,
              deleted: false,
              deletedAt: null,
              subtasks: target.subtasks.map((s) => ({ ...s, id: uid(), done: false })),
              recurrenceSourceId: srcId,
              recurrenceDate: nextDue,
            };
            nextTasks = [spawnedTask, ...nextTasks];
          }
        }

        // Bidirectional sync: if this task came from a LongPlan routine, update its logs for that date
        let nextLongPlans = prev.longPlans;
        if (target.recurrenceSourceId?.startsWith('lp_')) {
          const targetDate = target.recurrenceDate || target.due || today();
          nextLongPlans = prev.longPlans.map((plan) => {
            const routines = plan.routines || [];
            let matched = false;
            const updatedRoutines = routines.map((rt) => {
              if (`lp_${plan.id}_${rt.id}` !== target.recurrenceSourceId) return rt;
              matched = true;
              const logsSet = new Set(rt.logs || []);
              if (nextDone) logsSet.add(targetDate);
              else logsSet.delete(targetDate);
              return { ...rt, logs: Array.from(logsSet).sort() };
            });
            if (matched) {
              syncedLongPlanId = plan.id;
              return { ...plan, routines: updatedRoutines };
            }
            return plan;
          });
        }

        return { ...prev, tasks: nextTasks, longPlans: nextLongPlans, meta: { updatedAt: nowIso } };
      });

      persistTask(id);
      if (spawnedTask) persistTask((spawnedTask as TaskItem).id);
      if (syncedLongPlanId) {
        const u = userRef.current;
        const lpId = syncedLongPlanId;
        if (u) {
          enqueueDocSync(
            `longPlans/${lpId}`,
            ['users', u.uid, 'longPlans', lpId],
            (uidStr) => {
              const latest = stateRef.current.longPlans.find((p) => p.id === lpId);
              if (!latest) return null;
              const payload = buildLongPlanPayload(latest, uidStr);
              const { ownerId: _o, id: _i, ...upd } = payload;
              return { createData: payload, updateData: upd };
            },
            150,
          );
        }
      }

      // Immediately sync todo bonuses into Habit Score
      const syncRes = syncTodoBonusForDate(todayStr);
      if (!nextDone && prevCompletedDate && prevCompletedDate !== todayStr) {
        syncTodoBonusForDate(prevCompletedDate);
      }

      if (nextDone) {
        const nextEval = evalTodoBonusForDate(todayStr, stateRef.current.tasks, activeWeights);
        const bonusParts: string[] = [];
        const dragDays = getTaskDragDays(target, todayStr);
        if (dragDays >= 7) {
          bonusParts.push(`斩杀拖延 ${dragDays} 天待办 +${activeWeights.todoOverdue7}`);
        } else if (dragDays >= 3) {
          bonusParts.push(`攻克拖延 ${dragDays} 天待办 +${activeWeights.todoOverdue3}`);
        }
        if (nextEval.volumePts > prevEval.volumePts) {
          bonusParts.push(`完成 ${nextEval.doneCount} 件待办 +${nextEval.volumePts - prevEval.volumePts}`);
        }
        if (nextEval.isAllDone && !prevEval.isAllDone) {
          bonusParts.push(`今日待办 100% 全清 +${nextEval.allDonePts}`);
        }

        const gained = Math.max(0, syncRes.nextTotal - syncRes.prevTotal);
        if (bonusParts.length > 0 && gained > 0) {
          triggerPet(
            'celebrate',
            `太猛了！${bonusParts.join(' · ')}，习惯分额外 +${gained}！`,
            gained,
          );
          toast(`任务已完成！${bonusParts.join(' · ')}（共 +${gained} 分）`);
        } else {
          triggerPet('praise', `任务「${target.title.slice(0, 18)}」搞定！已收入回收站！`);
          toast('任务已完成，已自动移入回收站');
        }
      } else {
        toast('已恢复为进行中');
      }
    },
    [commitLocalState, enqueueDocSync, persistTask, syncTodoBonusForDate, toast, triggerPet],
  );

  const setTaskProgress = useCallback(
    (id: string, step: TaskProgressStep) => {
      const target = stateRef.current.tasks.find((t) => t.id === id);
      if (!target) return;
      if (step === 100) {
        if (!target.done) {
          toggleTask(id);
        }
        return;
      }
      const nextStep: TaskProgressStep =
        !target.done && target.progress === step ? 0 : step;
      const nowIso = new Date().toISOString();
      commitLocalState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id !== id
            ? t
            : {
                ...t,
                progress: nextStep,
                done: false,
                completedAt: null,
                deleted: false,
                deletedAt: null,
              },
        ),
        meta: { updatedAt: nowIso },
      }));
      persistTask(id);
      const labels: Record<number, string> = {
        0: '进度已重置为 0%',
        25: '已推进至 1/4（25%）',
        50: '已推进至 1/2（50%）',
        75: '已推进至 3/4（75%），胜利在望',
      };
      toast(labels[nextStep] || `进度已更新为 ${nextStep}%`);
    },
    [commitLocalState, persistTask, toast, toggleTask],
  );

  const toggleSubtask = useCallback(
    (taskId: string, subId: string) => {
      commitLocalState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id !== taskId
            ? t
            : { ...t, subtasks: t.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s)) },
        ),
        meta: { updatedAt: new Date().toISOString() },
      }));
      persistTask(taskId);
    },
    [commitLocalState, persistTask],
  );

  const softDeleteTask = useCallback(
    (id: string) => {
      commitLocalState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === id ? { ...t, deleted: true, deletedAt: new Date().toISOString() } : t)),
        meta: { updatedAt: new Date().toISOString() },
      }));
      persistTask(id);
      toast('已移入回收站');
    },
    [commitLocalState, persistTask, toast],
  );

  const restoreTask = useCallback(
    (id: string) => {
      commitLocalState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === id
            ? {
                ...t,
                deleted: false,
                deletedAt: null,
                done: false,
                progress: t.progress === 100 ? 0 : t.progress ?? 0,
                completedAt: null,
              }
            : t,
        ),
        meta: { updatedAt: new Date().toISOString() },
      }));
      persistTask(id);
      toast('任务已从回收站恢复为进行中');
    },
    [commitLocalState, persistTask, toast],
  );

  const deleteTaskForever = useCallback(
    (id: string) => {
      commitLocalState((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== id),
        meta: { updatedAt: new Date().toISOString() },
      }));
      const u = userRef.current;
      if (u) void deleteDocSafe(`tasks/${id}`, ['users', u.uid, 'tasks', id]);
      toast('已彻底删除');
    },
    [commitLocalState, deleteDocSafe, toast],
  );

  const emptyTaskTrash = useCallback(() => {
    const trashedIds = stateRef.current.tasks.filter((t) => t.deleted).map((t) => t.id);
    if (trashedIds.length === 0) return;
    const trashedSet = new Set(trashedIds);
    commitLocalState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => !trashedSet.has(t.id)),
      meta: { updatedAt: new Date().toISOString() },
    }));
    const u = userRef.current;
    if (u) {
      trashedIds.forEach((id) => {
        void deleteDocSafe(`tasks/${id}`, ['users', u.uid, 'tasks', id]);
      });
    }
    toast(`已清空回收站（${trashedIds.length} 条任务）`);
  }, [commitLocalState, deleteDocSafe, toast]);

  const moveTaskQuadrant = useCallback(
    (id: string, quadrant: TaskItem['quadrant']) => {
      commitLocalState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === id ? { ...t, quadrant } : t)),
        meta: { updatedAt: new Date().toISOString() },
      }));
      persistTask(id);
    },
    [commitLocalState, persistTask],
  );

  const buildSyncedEventTask = useCallback((ev: CalendarEvent, existing?: TaskItem): TaskItem => {
    const srcKey = `ev_${ev.id}`;
    const detId = sanitizeDocId(`evtask_${ev.id}`, 120);
    const timeLabel =
      ev.start && ev.end
        ? `日程时间：${ev.start}–${ev.end}`
        : ev.start
          ? `日程时间：${ev.start}`
          : ev.end
            ? `日程截止：${ev.end}`
            : '全天日程';
    const composedNote = ev.note ? `${timeLabel} · ${ev.note}` : timeLabel;
    const prevTags = existing?.tags || [];
    const mergedTags = prevTags.includes('日程') ? prevTags : ['日程', ...prevTags];
    if (existing) {
      return {
        ...existing,
        title: ev.title,
        note: composedNote,
        due: ev.date,
        time: ev.start || ev.end || '',
        tags: mergedTags,
        recurrenceSourceId: srcKey,
        recurrenceDate: ev.date,
      };
    }
    return {
      id: detId,
      title: ev.title,
      note: composedNote,
      due: ev.date,
      time: ev.start || ev.end || '',
      priority: 'medium',
      tags: ['日程'],
      repeat: 'none',
      quadrant: 'q2',
      done: false,
      completedAt: null,
      createdAt: new Date().toISOString(),
      deleted: false,
      deletedAt: null,
      subtasks: [],
      focusMinutes: 0,
      recurrenceSourceId: srcKey,
      recurrenceDate: ev.date,
    };
  }, []);

  const saveEvent = useCallback(
    (ev: CalendarEvent) => {
      let syncedTaskId: string | null = null;
      const srcKey = `ev_${ev.id}`;
      const detId = sanitizeDocId(`evtask_${ev.id}`, 120);
      const normTitle = ev.title.trim().toLowerCase();

      commitLocalState((prev) => {
        const exists = prev.events.some((e) => e.id === ev.id);
        const nextEvents = exists ? prev.events.map((e) => (e.id === ev.id ? ev : e)) : [...prev.events, ev];

        const linkedIdx = prev.tasks.findIndex((t) => t.id === detId || t.recurrenceSourceId === srcKey);
        let nextTasks = prev.tasks;
        if (linkedIdx !== -1) {
          const updatedTask = buildSyncedEventTask(ev, prev.tasks[linkedIdx]);
          syncedTaskId = updatedTask.id;
          nextTasks = prev.tasks.map((t, idx) => (idx === linkedIdx ? updatedTask : t));
        } else {
          const dupActive = prev.tasks.some(
            (t) => !t.deleted && t.due === ev.date && t.title.trim().toLowerCase() === normTitle,
          );
          if (!dupActive) {
            const createdTask = buildSyncedEventTask(ev);
            syncedTaskId = createdTask.id;
            nextTasks = [createdTask, ...prev.tasks];
          }
        }

        return { ...prev, events: nextEvents, tasks: nextTasks, meta: { updatedAt: new Date().toISOString() } };
      });
      if (syncedTaskId) {
        persistTask(syncedTaskId);
      }
      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `events/${ev.id}`,
          ['users', u.uid, 'events', ev.id],
          (uidStr) => {
            const latest = stateRef.current.events.find((e) => e.id === ev.id);
            if (!latest) return null;
            const payload = buildEventPayload(latest, uidStr);
            const { ownerId: _o, id: _i, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          0,
        );
      }
      toast(syncedTaskId ? '日程已保存并同步至待办' : '日程已保存');
    },
    [buildSyncedEventTask, commitLocalState, enqueueDocSync, persistTask, toast],
  );

  const deleteEvent = useCallback(
    (id: string) => {
      let removedTaskId: string | null = null;
      const srcKey = `ev_${id}`;
      const detId = sanitizeDocId(`evtask_${id}`, 120);
      const nowIso = new Date().toISOString();

      commitLocalState((prev) => {
        const nextTasks = prev.tasks.map((t) => {
          if (!t.deleted && (t.id === detId || t.recurrenceSourceId === srcKey)) {
            removedTaskId = t.id;
            return { ...t, deleted: true, deletedAt: nowIso };
          }
          return t;
        });
        return {
          ...prev,
          events: prev.events.filter((e) => e.id !== id),
          tasks: nextTasks,
          meta: { updatedAt: nowIso },
        };
      });
      if (removedTaskId) {
        persistTask(removedTaskId);
      }
      const u = userRef.current;
      if (u) void deleteDocSafe(`events/${id}`, ['users', u.uid, 'events', id]);
      toast('日程已删除');
    },
    [commitLocalState, deleteDocSafe, persistTask, toast],
  );

  const saveLongPlan = useCallback(
    (plan: LongPlan) => {
      commitLocalState((prev) => {
        const exists = prev.longPlans.some((p) => p.id === plan.id);
        const nextLong = exists ? prev.longPlans.map((p) => (p.id === plan.id ? plan : p)) : [...prev.longPlans, plan];
        return { ...prev, longPlans: nextLong, meta: { updatedAt: new Date().toISOString() } };
      });
      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `longPlans/${plan.id}`,
          ['users', u.uid, 'longPlans', plan.id],
          (uidStr) => {
            const latest = stateRef.current.longPlans.find((p) => p.id === plan.id);
            if (!latest) return null;
            const payload = buildLongPlanPayload(latest, uidStr);
            const { ownerId: _o, id: _i, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          0,
        );
      }
      toast('长期计划已保存');
    },
    [commitLocalState, enqueueDocSync, toast],
  );

  const deleteLongPlan = useCallback(
    (id: string) => {
      commitLocalState((prev) => ({
        ...prev,
        longPlans: prev.longPlans.filter((p) => p.id !== id),
        meta: { updatedAt: new Date().toISOString() },
      }));
      const u = userRef.current;
      if (u) void deleteDocSafe(`longPlans/${id}`, ['users', u.uid, 'longPlans', id]);
      toast('长期计划已删除');
    },
    [commitLocalState, deleteDocSafe, toast],
  );

  const toggleMilestone = useCallback(
    (planId: string, milestoneId: string) => {
      commitLocalState((prev) => ({
        ...prev,
        longPlans: prev.longPlans.map((p) =>
          p.id !== planId
            ? p
            : { ...p, milestones: p.milestones.map((m) => (m.id === milestoneId ? { ...m, done: !m.done } : m)) },
        ),
        meta: { updatedAt: new Date().toISOString() },
      }));
      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `longPlans/${planId}`,
          ['users', u.uid, 'longPlans', planId],
          (uidStr) => {
            const latest = stateRef.current.longPlans.find((p) => p.id === planId);
            if (!latest) return null;
            const payload = buildLongPlanPayload(latest, uidStr);
            const { ownerId: _o, id: _i, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          150,
        );
      }
    },
    [commitLocalState, enqueueDocSync],
  );

  const pushMilestoneToToday = useCallback(
    (planId: string, milestoneId: string) => {
      const plan = stateRef.current.longPlans.find((p) => p.id === planId);
      const ms = plan?.milestones.find((m) => m.id === milestoneId);
      if (!plan || !ms) return;
      const title = `[${plan.title}] ${ms.title}`;
      if (stateRef.current.tasks.some((t) => !t.deleted && !t.done && t.title === title)) {
        toast('该里程碑已在待办列表中');
        return;
      }
      const newTask: TaskItem = {
        id: uid(),
        title,
        note: `来自长期计划：${plan.title}`,
        due: today(),
        time: '',
        priority: 'high',
        tags: ['长期计划'],
        repeat: 'none',
        quadrant: 'q2',
        done: false,
        completedAt: null,
        createdAt: new Date().toISOString(),
        deleted: false,
        deletedAt: null,
        subtasks: [],
        focusMinutes: 0,
      };
      saveTask(newTask);
      toast(`已推入今日待办：${ms.title}`);
    },
    [saveTask, toast],
  );

  const toggleLongPlanRoutine = useCallback(
    (planId: string, routineId: string, dateStr = today()) => {
      let nowDone = false;
      let routineTitle = '';
      let matchedTaskId: string | null = null;

      commitLocalState((prev) => {
        const nextLongPlans = prev.longPlans.map((p) => {
          if (p.id !== planId) return p;
          return {
            ...p,
            routines: (p.routines || []).map((rt) => {
              if (rt.id !== routineId) return rt;
              routineTitle = rt.title;
              const logsSet = new Set(rt.logs || []);
              if (logsSet.has(dateStr)) {
                logsSet.delete(dateStr);
                nowDone = false;
              } else {
                logsSet.add(dateStr);
                nowDone = true;
              }
              return { ...rt, logs: Array.from(logsSet).sort() };
            }),
          };
        });

        // Bidirectional sync to corresponding today's task if it exists
        const srcKey = `lp_${planId}_${routineId}`;
        const nextTasks = prev.tasks.map((task) => {
          if (!task.deleted && task.recurrenceSourceId === srcKey && (task.recurrenceDate === dateStr || task.due === dateStr)) {
            matchedTaskId = task.id;
            return {
              ...task,
              done: nowDone,
              completedAt: nowDone ? new Date().toISOString() : null,
            };
          }
          return task;
        });

        return { ...prev, longPlans: nextLongPlans, tasks: nextTasks, meta: { updatedAt: new Date().toISOString() } };
      });

      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `longPlans/${planId}`,
          ['users', u.uid, 'longPlans', planId],
          (uidStr) => {
            const latest = stateRef.current.longPlans.find((p) => p.id === planId);
            if (!latest) return null;
            const payload = buildLongPlanPayload(latest, uidStr);
            const { ownerId: _o, id: _i, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          150,
        );
      }
      if (matchedTaskId) persistTask(matchedTaskId);
      if (nowDone && routineTitle) {
        triggerPet('praise', `长期计划打卡！「${routineTitle}」稳步推进中！`);
      }
    },
    [commitLocalState, enqueueDocSync, persistTask, triggerPet],
  );

  // One-time auto-write of the 足部护理 long plan for existing users (preserves existing logs, never re-adds if deleted later)
  useEffect(() => {
    if (!authReady || cloudMergePrompt) return;
    if (user && !cloudReady && isOnline && syncStatus !== 'error') return;
    const SENTINEL_KEY = 'shiguang-footcare-plan-v2';
    try {
      if (localStorage.getItem(SENTINEL_KEY) === '1') return;
      localStorage.setItem(SENTINEL_KEY, '1');
    } catch {
      return;
    }

    const template = createFootCareLongPlan(currentDay);
    const existing = stateRef.current.longPlans.find(
      (p) =>
        p.id === template.id ||
        p.title.trim() === '足部护理' ||
        p.title.trim() === '脚臭改善护理周期',
    );

    if (!existing) {
      saveLongPlan(template);
      return;
    }

    const existingLogsByTitle = new Map((existing.routines || []).map((r) => [r.title.trim(), r.logs || []]));
    const nextRoutines = (template.routines || []).map((rt) => ({
      ...rt,
      logs: existingLogsByTitle.get(rt.title.trim()) || [],
    }));
    saveLongPlan({
      ...existing,
      title: '足部护理',
      note: template.note,
      end: existing.end < currentDay ? template.end : existing.end,
      routines: nextRoutines,
    });
  }, [authReady, user, cloudReady, cloudMergePrompt, isOnline, syncStatus, currentDay, saveLongPlan]);

  // Automatic Long-Term Plan Multi-Frequency Routine -> Today's To-do (reactive across mobile/web & midnight)
  useEffect(() => {
    if (!authReady) return;
    if (cloudMergePrompt) return;
    // Wait only while actively handshaking online; run immediately once cloudReady OR offline/error fallback
    if (user && !cloudReady && isOnline && syncStatus !== 'error') return;

    const t = currentDay;
    const activePlans = state.longPlans.filter((p) => planCovers(p, t) && (p.routines?.length || 0) > 0);
    if (activePlans.length === 0) return;

    const fingerprint = `${t}|${cloudReady ? 1 : 0}|${activePlans
      .map((p) => `${p.id}:${(p.routines || []).map((r) => `${r.id}:${r.syncToTodo ? 1 : 0}:${r.cadence}:${r.targetCount || 0}:${r.intervalDays || 0}:${r.logs.length}`).join(',')}`)
      .join(';')}`;
    if (routineSyncedKeyRef.current === fingerprint) return;
    routineSyncedKeyRef.current = fingerprint;

    const createdTitles: string[] = [];
    activePlans.forEach((plan) => {
      (plan.routines || []).forEach((routine) => {
        if (!routine.syncToTodo) return;
        const ev = evalLongPlanRoutine(routine, t);
        if (!ev.dueToday) return;
        const srcKey = `lp_${plan.id}_${routine.id}`;
        const detId = sanitizeDocId(`lpr_${t}_${plan.id}_${routine.id}`, 120);
        const exists = stateRef.current.tasks.some(
          (task) =>
            !task.deleted &&
            (task.id === detId || (task.recurrenceSourceId === srcKey && (task.recurrenceDate === t || task.due === t))),
        );
        if (exists) return;

        const todoTask: TaskItem = {
          id: detId,
          title: `[${plan.title}] ${routine.title}`,
          note: `长期计划周期项（${ev.cadenceLabel}）· ${ev.progressText}。勾选此待办会自动同步长期计划记录。`,
          due: t,
          time: '',
          priority: 'medium',
          tags: ['长期计划'],
          repeat: 'none',
          quadrant: 'q2',
          done: false,
          completedAt: null,
          createdAt: new Date().toISOString(),
          deleted: false,
          deletedAt: null,
          subtasks: [],
          focusMinutes: 0,
          recurrenceSourceId: srcKey,
          recurrenceDate: t,
        };
        saveTask(todoTask);
        createdTitles.push(routine.title);
      });
    });

    if (createdTitles.length > 0) {
      toast(`长期计划今日项已同步至待办（${createdTitles.length} 项）`);
    }
  }, [authReady, user, cloudReady, cloudMergePrompt, isOnline, syncStatus, currentDay, state.longPlans, saveTask, toast]);

  // Automatic Calendar Events (today & upcoming) -> To-Do sync
  useEffect(() => {
    if (!authReady) return;
    if (cloudMergePrompt) return;
    if (user && !cloudReady && isOnline && syncStatus !== 'error') return;

    const t = currentDay;
    const upcomingEvents = state.events.filter((ev) => ev.date >= t);
    if (upcomingEvents.length === 0) return;

    const fingerprint = `${t}|${cloudReady ? 1 : 0}|${upcomingEvents
      .map((ev) => `${ev.id}:${ev.date}:${ev.start}:${ev.end}:${ev.title}`)
      .join(';')}`;
    if (eventSyncedKeyRef.current === fingerprint) return;
    eventSyncedKeyRef.current = fingerprint;

    upcomingEvents.forEach((ev) => {
      const srcKey = `ev_${ev.id}`;
      const detId = sanitizeDocId(`evtask_${ev.id}`, 120);
      const normTitle = ev.title.trim().toLowerCase();
      const exists = stateRef.current.tasks.some(
        (task) =>
          task.id === detId ||
          task.recurrenceSourceId === srcKey ||
          (!task.deleted && task.due === ev.date && task.title.trim().toLowerCase() === normTitle),
      );
      if (exists) return;
      saveTask(buildSyncedEventTask(ev));
    });
  }, [authReady, user, cloudReady, cloudMergePrompt, isOnline, syncStatus, currentDay, state.events, buildSyncedEventTask, saveTask]);

  // Automatic Hygiene Overdue Reminder -> Today's To-do (reactive across mobile/web & midnight, deterministic IDs)
  useEffect(() => {
    if (!authReady) return;
    if (cloudMergePrompt) return;
    if (user && !cloudReady && isOnline && syncStatus !== 'error') return;

    const t = currentDay;
    const records = state.habitScore.records;
    if (Object.keys(records).length === 0) return;

    const freq = evalFreqHygiene(t, records[t], records, state.habitScore.rules.weights);
    const fingerprint = `${t}|${cloudReady ? 1 : 0}|${FREQ_HYGIENE_RULES.map((r) => {
      const d = freq.details[r.field];
      return `${r.field}:${d?.needsReminder ? 1 : 0}:${d?.doneToday ? 1 : 0}:${d?.gap ?? 'n'}`;
    }).join(',')}`;
    if (hygieneSyncedDayRef.current === fingerprint) return;
    hygieneSyncedDayRef.current = fingerprint;

    const createdLabels: string[] = [];

    FREQ_HYGIENE_RULES.forEach((rule) => {
      const info = freq.details[rule.field];
      if (!info?.needsReminder) return;
      const prefix = `[周期卫生] ${rule.label}`;
      const detId = sanitizeDocId(`hygiene_${t}_${rule.field}`, 120);
      const alreadyExists = stateRef.current.tasks.some(
        (task) => !task.deleted && (task.id === detId || (task.due === t && task.title.startsWith(prefix))),
      );
      if (alreadyExists) return;

      const urgency =
        info.gap !== null && info.gap > rule.penaltyAfterDays
          ? `已超 ${info.gap} 天未做，今日补做止损`
          : `距上次已 ${info.gap} 天，明日即扣分`;
      const reminderTask: TaskItem = {
        id: detId,
        title: `${prefix}（${urgency}）`,
        note: `周期卫生自动提醒：${rule.desc}。在「习惯打分」勾选后会自动标为完成。`,
        due: t,
        time: '',
        priority: 'high',
        tags: ['周期卫生'],
        repeat: 'none',
        quadrant: 'q1',
        done: false,
        completedAt: null,
        createdAt: new Date().toISOString(),
        deleted: false,
        deletedAt: null,
        subtasks: [],
        focusMinutes: 0,
      };
      saveTask(reminderTask);
      createdLabels.push(rule.label);
    });

    if (createdLabels.length > 0) {
      toast(`周期卫生提醒：已将「${createdLabels.join('、')}」自动加入今日待办`);
    }
  }, [authReady, user, cloudReady, cloudMergePrompt, isOnline, syncStatus, currentDay, state.habitScore.records, state.habitScore.rules.weights, saveTask, toast]);

  // Fixed & serialized Habit Score mutation (zero race condition + auto-completes hygiene + drives desktop pet)
  const mutateScoreRecord = useCallback(
    (dateStr: string, mutator: (rec: ScoreRecord) => void) => {
      const prevRec = stateRef.current.habitScore.records[dateStr];
      const prevRules = stateRef.current.habitScore.rules;
      const prevSnap = prevRec
        ? prevRec.scoreSnapshot || calcDayScore(prevRec, prevRec.appliedWeights, prevRules, dateStr, stateRef.current.habitScore.records)
        : calcDayScore(emptyScoreRecord(dateStr, prevRules), prevRules.weights, prevRules, dateStr, stateRef.current.habitScore.records);

      const nextState = commitLocalState((prev) => {
        const hs = prev.habitScore;
        const base: ScoreRecord = hs.records[dateStr]
          ? JSON.parse(JSON.stringify(hs.records[dateStr]))
          : emptyScoreRecord(dateStr, hs.rules);
        mutator(base);
        const allWithCur = { ...hs.records, [dateStr]: base };
        base.scoreSnapshot = calcDayScore(base, base.appliedWeights, hs.rules, dateStr, allWithCur);
        return {
          ...prev,
          habitScore: {
            ...hs,
            records: { ...hs.records, [dateStr]: base },
          },
          meta: { updatedAt: new Date().toISOString() },
        };
      });

      const nextSnap = nextState.habitScore.records[dateStr]?.scoreSnapshot;
      if (nextSnap) {
        const penDiff = nextSnap.rawPenalty - prevSnap.rawPenalty;
        const netDiff = nextSnap.net - prevSnap.net;
        if (penDiff > 0) {
          triggerPet('angry', undefined, -penDiff);
        } else if (netDiff > 0) {
          triggerPet('praise', undefined, netDiff);
        }
      }

      // If user checked off a hygiene item for today, auto-complete its matching reminder todo
      if (dateStr === today()) {
        const rec = nextState.habitScore.records[dateStr];
        FREQ_HYGIENE_RULES.forEach((rule) => {
          if (rec?.routine?.[rule.field]) {
            const prefix = `[周期卫生] ${rule.label}`;
            const matching = stateRef.current.tasks.find(
              (task) => !task.deleted && !task.done && task.due === dateStr && task.title.startsWith(prefix),
            );
            if (matching) {
              commitLocalState((prev) => ({
                ...prev,
                tasks: prev.tasks.map((task) =>
                  task.id === matching.id
                    ? { ...task, done: true, completedAt: new Date().toISOString() }
                    : task,
                ),
              }));
              persistTask(matching.id);
            }
          }
        });
      }

      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `scoreRecords/${dateStr}`,
          ['users', u.uid, 'scoreRecords', dateStr],
          (uidStr) => {
            const latest = stateRef.current.habitScore.records[dateStr];
            if (!latest) return null;
            const payload = buildScoreRecordPayload(dateStr, latest, uidStr);
            const { ownerId: _o, date: _d, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          380,
        );
      }
    },
    [commitLocalState, enqueueDocSync, persistTask, triggerPet],
  );

  const updateScoreConfig = useCallback(
    (updater: (hs: HabitScoreState) => HabitScoreState) => {
      commitLocalState((prev) => ({
        ...prev,
        habitScore: updater(prev.habitScore),
        meta: { updatedAt: new Date().toISOString() },
      }));

      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          'scoreConfig/main',
          ['users', u.uid, 'scoreConfig', 'main'],
          (uidStr) => {
            const payload = buildScoreConfigPayload(stateRef.current.habitScore, uidStr);
            const { ownerId: _o, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          200,
        );
      }
    },
    [commitLocalState, enqueueDocSync],
  );

  const claimAchievement = useCallback(
    (id: string) => {
      const target = stateRef.current.habitScore.achievements.find((a) => a.id === id);
      if (!target || target.claimedAt) return;
      updateScoreConfig((hs) => ({
        ...hs,
        achievements: hs.achievements.map((a) =>
          a.id === id ? { ...a, claimedAt: new Date().toISOString() } : a,
        ),
      }));
      triggerPet('celebrate', `成就「${target.title}」达成！+${target.rewardPoints} 积分入袋，太强了！`, target.rewardPoints);
      toast(`已领取成就「${target.title}」+${target.rewardPoints} 积分！`);
    },
    [toast, triggerPet, updateScoreConfig],
  );

  const addCustomAchievement = useCallback(
    (ach: Omit<ScoreAchievement, 'id' | 'claimedAt' | 'custom'>) => {
      const created: ScoreAchievement = {
        ...ach,
        id: `ach_${uid()}`,
        claimedAt: null,
        custom: true,
        ...(ach.metric === 'custom' ? { manualProgress: 0 } : {}),
      };
      updateScoreConfig((hs) => ({
        ...hs,
        achievements: [created, ...hs.achievements],
      }));
      toast(`已新增成就任务「${created.title}」`);
    },
    [toast, updateScoreConfig],
  );

  const stepCustomAchievement = useCallback(
    (id: string, delta: number) => {
      updateScoreConfig((hs) => ({
        ...hs,
        achievements: hs.achievements.map((a) => {
          if (a.id !== id || a.metric !== 'custom') return a;
          const next = Math.max(0, (a.manualProgress || 0) + delta);
          return { ...a, manualProgress: next };
        }),
      }));
    },
    [updateScoreConfig],
  );

  const deleteAchievement = useCallback(
    (id: string) => {
      updateScoreConfig((hs) => ({
        ...hs,
        achievements: hs.achievements.filter((a) => a.id !== id),
      }));
      toast('已移除该成就任务');
    },
    [toast, updateScoreConfig],
  );

  const mergeDefaultRewards = useCallback(() => {
    const curNames = new Set(stateRef.current.habitScore.rewards.map((r) => r.name.trim()));
    const toAdd = DEFAULT_SCORE_REWARDS.filter((r) => !curNames.has(r.name.trim()));
    if (!toAdd.length) {
      toast('内置奖励已全部包含');
      return;
    }
    updateScoreConfig((hs) => ({
      ...hs,
      rewards: [...toAdd, ...hs.rewards],
    }));
    toast(`已补全 ${toAdd.length} 项新内置奖励`);
  }, [toast, updateScoreConfig]);

  const importHabitScoreJson = useCallback(
    (raw: unknown) => {
      const normalized = normalizeHabitScore(raw);
      commitLocalState((prev) => ({
        ...prev,
        habitScore: normalized,
        meta: { updatedAt: new Date().toISOString() },
      }));
      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          'scoreConfig/main',
          ['users', u.uid, 'scoreConfig', 'main'],
          (uidStr) => {
            const payload = buildScoreConfigPayload(stateRef.current.habitScore, uidStr);
            const { ownerId: _o, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          0,
        );
        Object.keys(normalized.records).forEach((dateStr) => {
          enqueueDocSync(
            `scoreRecords/${dateStr}`,
            ['users', u.uid, 'scoreRecords', dateStr],
            (uidStr) => {
              const latest = stateRef.current.habitScore.records[dateStr];
              if (!latest) return null;
              const rPayload = buildScoreRecordPayload(dateStr, latest, uidStr);
              const { ownerId: _ro, date: _rd, ...rUpd } = rPayload;
              return { createData: rPayload, updateData: rUpd };
            },
            0,
          );
        });
      }
      toast('打分数据已导入并冻结历史快照');
    },
    [commitLocalState, enqueueDocSync, toast],
  );

  const updateMicroBreak = useCallback(
    (updater: (mb: MicroBreakState) => MicroBreakState, debounce = false) => {
      commitLocalState((prev) => ({
        ...prev,
        microBreak: updater(prev.microBreak),
        meta: { updatedAt: new Date().toISOString() },
      }));

      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          'microBreak/main',
          ['users', u.uid, 'microBreak', 'main'],
          (uidStr) => {
            const payload = buildMicroBreakPayload(stateRef.current.microBreak, uidStr);
            const { ownerId: _o, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          debounce ? 500 : 100,
        );
      }
    },
    [commitLocalState, enqueueDocSync],
  );

  const addShoppingItem = useCallback(
    (item: Omit<ShoppingItem, 'id' | 'done'>) => {
      const name = item.name.trim();
      if (!name) return;
      const existing = stateRef.current.shoppingList.find(
        (x) => x.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (existing) {
        if (existing.done) {
          commitLocalState((prev) => ({
            ...prev,
            shoppingList: prev.shoppingList.map((x) => (x.id === existing.id ? { ...x, done: false } : x)),
          }));
          const u = userRef.current;
          if (u) {
            enqueueDocSync(
              `shoppingItems/${existing.id}`,
              ['users', u.uid, 'shoppingItems', existing.id],
              (uidStr) => {
                const latest = stateRef.current.shoppingList.find((x) => x.id === existing.id);
                if (!latest) return null;
                const payload = buildShoppingPayload(latest, uidStr);
                const { ownerId: _o, id: _i, ...upd } = payload;
                return { createData: payload, updateData: upd };
              },
              0,
            );
          }
          toast(`「${name}」已在清单中，已重新标为待买`);
        } else {
          toast(`「${name}」已在购物清单中`);
        }
        return;
      }

      const created: ShoppingItem = {
        id: `shop_${uid()}`,
        name,
        category: item.category || '其他',
        note: item.note.trim(),
        starred: item.starred,
        done: false,
      };
      commitLocalState((prev) => ({
        ...prev,
        shoppingList: [created, ...prev.shoppingList],
        meta: { updatedAt: new Date().toISOString() },
      }));
      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `shoppingItems/${created.id}`,
          ['users', u.uid, 'shoppingItems', created.id],
          (uidStr) => {
            const latest = stateRef.current.shoppingList.find((x) => x.id === created.id);
            if (!latest) return null;
            const payload = buildShoppingPayload(latest, uidStr);
            const { ownerId: _o, id: _i, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          0,
        );
      }
      toast(`已添加「${name}」到购物清单`);
    },
    [commitLocalState, enqueueDocSync, toast],
  );

  const toggleShoppingItem = useCallback(
    (id: string) => {
      commitLocalState((prev) => ({
        ...prev,
        shoppingList: prev.shoppingList.map((x) => (x.id === id ? { ...x, done: !x.done } : x)),
      }));
      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `shoppingItems/${id}`,
          ['users', u.uid, 'shoppingItems', id],
          (uidStr) => {
            const latest = stateRef.current.shoppingList.find((x) => x.id === id);
            if (!latest) return null;
            const payload = buildShoppingPayload(latest, uidStr);
            const { ownerId: _o, id: _i, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          150,
        );
      }
    },
    [commitLocalState, enqueueDocSync],
  );

  const toggleShoppingStar = useCallback(
    (id: string) => {
      commitLocalState((prev) => ({
        ...prev,
        shoppingList: prev.shoppingList.map((x) => (x.id === id ? { ...x, starred: !x.starred } : x)),
      }));
      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          `shoppingItems/${id}`,
          ['users', u.uid, 'shoppingItems', id],
          (uidStr) => {
            const latest = stateRef.current.shoppingList.find((x) => x.id === id);
            if (!latest) return null;
            const payload = buildShoppingPayload(latest, uidStr);
            const { ownerId: _o, id: _i, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          150,
        );
      }
    },
    [commitLocalState, enqueueDocSync],
  );

  const deleteShoppingItem = useCallback(
    (id: string) => {
      commitLocalState((prev) => ({
        ...prev,
        shoppingList: prev.shoppingList.filter((x) => x.id !== id),
      }));
      const u = userRef.current;
      if (u) void deleteDocSafe(`shoppingItems/${id}`, ['users', u.uid, 'shoppingItems', id]);
    },
    [commitLocalState, deleteDocSafe],
  );

  const clearDoneShopping = useCallback(() => {
    const doneIds = stateRef.current.shoppingList.filter((x) => x.done).map((x) => x.id);
    commitLocalState((prev) => ({
      ...prev,
      shoppingList: prev.shoppingList.filter((x) => !x.done),
    }));
    const u = userRef.current;
    if (u) {
      doneIds.forEach((id) => {
        void deleteDocSafe(`shoppingItems/${id}`, ['users', u.uid, 'shoppingItems', id]);
      });
    }
    toast('已清除已购项目');
  }, [commitLocalState, deleteDocSafe, toast]);

  const mergeDefaultShopping = useCallback(() => {
    const curNames = new Set(stateRef.current.shoppingList.map((x) => x.name.trim().toLowerCase()));
    const curIds = new Set(stateRef.current.shoppingList.map((x) => x.id));
    const toAdd = defaultShoppingList()
      .filter((def) => !curNames.has(def.name.trim().toLowerCase()))
      .map((def) => {
        if (!curIds.has(def.id)) {
          curIds.add(def.id);
          return def;
        }
        const safeId = `shop_${uid()}`;
        curIds.add(safeId);
        return { ...def, id: safeId };
      });
    if (!toAdd.length) {
      toast('默认清单项已全部存在');
      return;
    }
    commitLocalState((prev) => ({
      ...prev,
      shoppingList: [...prev.shoppingList, ...toAdd],
    }));
    const u = userRef.current;
    if (u) {
      toAdd.forEach((item) => {
        enqueueDocSync(
          `shoppingItems/${item.id}`,
          ['users', u.uid, 'shoppingItems', item.id],
          (uidStr) => {
            const latest = stateRef.current.shoppingList.find((x) => x.id === item.id);
            if (!latest) return null;
            const payload = buildShoppingPayload(latest, uidStr);
            const { ownerId: _o, id: _i, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          0,
        );
      });
    }
    toast(`已补全 ${toAdd.length} 项默认清单`);
  }, [commitLocalState, enqueueDocSync, toast]);

  const updateSettings = useCallback(
    (patch: Partial<WorkbenchSettings>) => {
      commitLocalState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
        meta: { updatedAt: new Date().toISOString() },
      }));
      const u = userRef.current;
      if (u) {
        enqueueDocSync(
          'profile',
          ['users', u.uid],
          (uidStr) => {
            const payload = buildUserProfilePayload(stateRef.current, uidStr);
            const { ownerId: _o, ...upd } = payload;
            return { createData: payload, updateData: upd };
          },
          250,
        );
      }
    },
    [commitLocalState, enqueueDocSync],
  );

  const replaceWholeStateSafe = useCallback(
    async (
      next: WorkbenchState,
      successLabel: string,
      options?: { replaceExistingCollections?: boolean; backupReason?: string },
    ) => {
      const replaceExisting = options?.replaceExistingCollections ?? true;
      if (options?.backupReason) {
        recordAutoBackup(stateRef.current, options.backupReason);
      }

      // Cancel stale pending debounced writes before replacing state
      pendingTimersRef.current.forEach((timer) => clearTimeout(timer));
      pendingTimersRef.current.clear();
      pendingExecRef.current.clear();
      dirtyDocsRef.current.clear();
      updatePendingBadge();

      commitLocalState(() => next);
      const u = userRef.current;
      if (!u) {
        toast(successLabel);
        return;
      }

      // Pause realtime listeners during bulk upload so intermediate snapshots NEVER overwrite newly imported data
      unsubsRef.current.forEach((fn) => fn());
      unsubsRef.current = [];
      setCloudReadySafe(false);

      try {
        const { failed } = await uploadFullStateToCloud(next, u.uid, replaceExisting);
        ensureRealtimeAttached(u.uid);
        if (failed > 0) {
          toast(`${successLabel}（云端有 ${failed} 项未通过校验，可在设置重试）`);
        } else {
          toast(`${successLabel}并已同步至云端`);
        }
      } catch (err) {
        // Keep newly imported local data safe instead of letting old cloud snapshots overwrite it
        setSyncStatus('error');
        const msg = formatSyncError(err);
        setSyncError(msg);
        console.error('replaceWholeStateSafe cloud sync failed:', err);
        toast(`${successLabel}（本机已保存，云端上传遇阻，请点击「上传本机全部数据」重试）`);
      }
    },
    [
      commitLocalState,
      ensureRealtimeAttached,
      recordAutoBackup,
      setCloudReadySafe,
      toast,
      updatePendingBadge,
      uploadFullStateToCloud,
    ],
  );

  const importFullBackup = useCallback(
    async (raw: unknown, mode: 'merge' | 'replace' = 'merge') => {
      const extracted = extractWorkbenchBackup(raw);
      if (!extracted) {
        throw new Error('备份文件格式无法识别，请确认是从拾光工作台导出的 JSON 文件');
      }

      const incomingNormalized = normalizeState({
        ...extracted,
        tasks: Array.isArray(extracted.tasks) ? extracted.tasks : [],
        shoppingList: Array.isArray(extracted.shoppingList)
          ? extracted.shoppingList
          : Array.isArray((extracted as any).shoppingItems)
            ? (extracted as any).shoppingItems
            : [],
        events: Array.isArray(extracted.events) ? extracted.events : [],
        longPlans: Array.isArray(extracted.longPlans) ? extracted.longPlans : [],
        daily: extracted.daily && typeof extracted.daily === 'object' ? extracted.daily : {},
        plans: extracted.plans && typeof extracted.plans === 'object' ? extracted.plans : {},
        habitScore: extracted.habitScore ? extracted.habitScore : undefined,
        microBreak: extracted.microBreak ? extracted.microBreak : undefined,
        settings: extracted.settings ? { ...stateRef.current.settings, ...extracted.settings } : stateRef.current.settings,
      });

      if (mode === 'merge') {
        const merged = mergeWorkbenchStates(stateRef.current, incomingNormalized);
        const activeTasks = merged.tasks.filter((t) => !t.deleted).length;
        const shopCount = merged.shoppingList.length;
        const scoreDays = Object.keys(merged.habitScore.records).length;
        await replaceWholeStateSafe(
          merged,
          `已合并导入，当前共 ${activeTasks} 条待办、${shopCount} 项清单、${scoreDays} 天打分`,
          { replaceExistingCollections: false, backupReason: '合并导入备份前自动快照' },
        );
        return;
      }

      // Replace mode: preserve missing modules if user imported a partial backup (e.g. only habitScore)
      const replaceInput: Partial<WorkbenchState> = {
        ...stateRef.current,
        ...extracted,
        tasks: Array.isArray(extracted.tasks) ? extracted.tasks : stateRef.current.tasks,
        shoppingList: Array.isArray(extracted.shoppingList)
          ? extracted.shoppingList
          : Array.isArray((extracted as any).shoppingItems)
            ? (extracted as any).shoppingItems
            : stateRef.current.shoppingList,
        events: Array.isArray(extracted.events) ? extracted.events : stateRef.current.events,
        longPlans: Array.isArray(extracted.longPlans) ? extracted.longPlans : stateRef.current.longPlans,
        daily: extracted.daily && typeof extracted.daily === 'object' ? extracted.daily : stateRef.current.daily,
        plans: extracted.plans && typeof extracted.plans === 'object' ? extracted.plans : stateRef.current.plans,
        habitScore: extracted.habitScore ? extracted.habitScore : stateRef.current.habitScore,
        microBreak: extracted.microBreak ? extracted.microBreak : stateRef.current.microBreak,
        settings: extracted.settings ? { ...stateRef.current.settings, ...extracted.settings } : stateRef.current.settings,
      };
      const next = normalizeState(replaceInput);
      const activeTasks = next.tasks.filter((t) => !t.deleted).length;
      const shopCount = next.shoppingList.length;
      const scoreDays = Object.keys(next.habitScore.records).length;
      await replaceWholeStateSafe(next, `已覆盖导入 ${activeTasks} 条待办、${shopCount} 项清单、${scoreDays} 天打分`, {
        replaceExistingCollections: true,
        backupReason: '覆盖导入备份前自动快照',
      });
    },
    [replaceWholeStateSafe],
  );

  const applyObsidianPull = useCallback(
    async (payload: ObsidianPullPayload): Promise<ObsidianMergeStats> => {
      const { nextState, stats } = mergeObsidianPullIntoState(stateRef.current, payload);
      const totalChanges =
        stats.longPlansAdded +
        stats.longPlansUpdated +
        stats.tasksAdded +
        stats.tasksUpdated +
        stats.memosAdded +
        stats.shoppingAdded +
        stats.shoppingUpdated +
        stats.eventsAdded;

      if (totalChanges === 0) {
        toast('已扫描 Obsidian 文件夹，当前内容已是最新，无需更新');
        return stats;
      }

      const parts: string[] = [];
      if (stats.longPlansAdded + stats.longPlansUpdated > 0) {
        parts.push(`长期计划 +${stats.longPlansAdded}/更新${stats.longPlansUpdated}`);
      }
      if (stats.tasksAdded + stats.tasksUpdated > 0) {
        parts.push(`待办 +${stats.tasksAdded}/更新${stats.tasksUpdated}`);
      }
      if (stats.memosAdded > 0) parts.push(`备忘录 +${stats.memosAdded}`);
      if (stats.shoppingAdded + stats.shoppingUpdated > 0) {
        parts.push(`购物清单 +${stats.shoppingAdded}/更新${stats.shoppingUpdated}`);
      }
      if (stats.eventsAdded > 0) parts.push(`日程 +${stats.eventsAdded}`);

      await replaceWholeStateSafe(nextState, `已从 Obsidian 同步更新：${parts.join('、')}`, {
        replaceExistingCollections: false,
        backupReason: '从 Obsidian 同步更新前自动快照',
      });
      return stats;
    },
    [replaceWholeStateSafe, toast],
  );

  const createLocalSnapshot = useCallback(
    (reason = '手动创建安全快照') => {
      recordAutoBackup(stateRef.current, reason);
      toast('已创建本机安全快照');
    },
    [recordAutoBackup, toast],
  );

  const restoreLocalBackup = useCallback(
    async (backupId: string) => {
      const target = loadAutoBackups().find((b) => b.id === backupId);
      if (!target) {
        toast('未找到该安全快照');
        return;
      }
      const next = normalizeState(target.state);
      await replaceWholeStateSafe(
        next,
        `已恢复快照（${target.taskCount} 条待办、${target.shoppingCount} 项清单、${target.scoreDays} 天打分）`,
        { replaceExistingCollections: false, backupReason: '恢复安全快照前自动备份' },
      );
    },
    [replaceWholeStateSafe, toast],
  );

  const resetToBlank = useCallback(async () => {
    await replaceWholeStateSafe(blankState(), '已清空全部数据，可以从零开始', {
      replaceExistingCollections: true,
      backupReason: '清空数据前自动备份',
    });
  }, [replaceWholeStateSafe]);

  const resetToSeed = useCallback(async () => {
    await replaceWholeStateSafe(seedState(), '已重置为清爽初始工作台', {
      replaceExistingCollections: true,
      backupReason: '恢复初始数据前自动备份',
    });
  }, [replaceWholeStateSafe]);

  const value = useMemo<WorkbenchContextValue>(
    () => ({
      state,
      page,
      setPage,
      user,
      authReady,
      syncStatus,
      syncError,
      pendingSyncCount,
      lastSyncedAt,
      isOnline,
      toasts,
      toast,
      petEvent,
      triggerPet,
      quickSearchOpen,
      setQuickSearchOpen,
      cloudMergePrompt,
      resolvingMerge,
      mergeProgress,
      resolveCloudMerge,
      cancelCloudMerge,
      dismissCloudMergePrompt,
      signInGoogle,
      signOutGoogle,
      syncNow,
      pushAllLocalToCloud,
      serverSyncState,
      serverSyncAvailable,
      serverSyncConfigured,
      serverSyncViaEnv,
      serverSyncConnected,
      serverSyncError,
      serverConnectedDevices,
      serverRevision,
      serverBackups,
      syncServerUrl,
      hasPendingServerChanges,
      updateSyncServerUrl,
      refreshServerSyncStatus,
      setupServerPassphrase,
      connectServerSync,
      disconnectServerSync,
      pushToSelfHostedServer,
      createServerBackup,
      restoreServerBackup,
      getServerAuthHeaders,
      updateDailySheet,
      updateWeeklyGoal,
      addMemo,
      updateMemo,
      deleteMemo,
      updateDayPlan,
      saveTask,
      toggleTask,
      setTaskProgress,
      toggleSubtask,
      softDeleteTask,
      restoreTask,
      deleteTaskForever,
      emptyTaskTrash,
      moveTaskQuadrant,
      saveEvent,
      deleteEvent,
      saveLongPlan,
      deleteLongPlan,
      toggleMilestone,
      pushMilestoneToToday,
      toggleLongPlanRoutine,
      mutateScoreRecord,
      syncTodoBonusForDate,
      updateScoreConfig,
      importHabitScoreJson,
      claimAchievement,
      addCustomAchievement,
      stepCustomAchievement,
      deleteAchievement,
      mergeDefaultRewards,
      updateMicroBreak,
      addShoppingItem,
      toggleShoppingItem,
      toggleShoppingStar,
      deleteShoppingItem,
      clearDoneShopping,
      mergeDefaultShopping,
      updateSettings,
      importFullBackup,
      applyObsidianPull,
      localBackups,
      createLocalSnapshot,
      restoreLocalBackup,
      resetToBlank,
      resetToSeed,
    }),
    [
      state,
      page,
      user,
      authReady,
      syncStatus,
      syncError,
      pendingSyncCount,
      lastSyncedAt,
      isOnline,
      toasts,
      toast,
      petEvent,
      triggerPet,
      quickSearchOpen,
      cloudMergePrompt,
      resolvingMerge,
      mergeProgress,
      resolveCloudMerge,
      cancelCloudMerge,
      dismissCloudMergePrompt,
      signInGoogle,
      signOutGoogle,
      syncNow,
      pushAllLocalToCloud,
      serverSyncState,
      serverSyncAvailable,
      serverSyncConfigured,
      serverSyncViaEnv,
      serverSyncConnected,
      serverSyncError,
      serverConnectedDevices,
      serverRevision,
      serverBackups,
      syncServerUrl,
      hasPendingServerChanges,
      updateSyncServerUrl,
      refreshServerSyncStatus,
      setupServerPassphrase,
      connectServerSync,
      disconnectServerSync,
      pushToSelfHostedServer,
      createServerBackup,
      restoreServerBackup,
      getServerAuthHeaders,
      updateDailySheet,
      updateWeeklyGoal,
      addMemo,
      updateMemo,
      deleteMemo,
      updateDayPlan,
      saveTask,
      toggleTask,
      setTaskProgress,
      toggleSubtask,
      softDeleteTask,
      restoreTask,
      deleteTaskForever,
      emptyTaskTrash,
      moveTaskQuadrant,
      saveEvent,
      deleteEvent,
      saveLongPlan,
      deleteLongPlan,
      toggleMilestone,
      pushMilestoneToToday,
      toggleLongPlanRoutine,
      mutateScoreRecord,
      syncTodoBonusForDate,
      updateScoreConfig,
      importHabitScoreJson,
      claimAchievement,
      addCustomAchievement,
      stepCustomAchievement,
      deleteAchievement,
      mergeDefaultRewards,
      updateMicroBreak,
      addShoppingItem,
      toggleShoppingItem,
      toggleShoppingStar,
      deleteShoppingItem,
      clearDoneShopping,
      mergeDefaultShopping,
      updateSettings,
      importFullBackup,
      applyObsidianPull,
      localBackups,
      createLocalSnapshot,
      restoreLocalBackup,
      resetToBlank,
      resetToSeed,
    ],
  );

  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
};

export function useWorkbench() {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) throw new Error('useWorkbench must be used inside WorkbenchProvider');
  return ctx;
}
