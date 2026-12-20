import React, { useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Cloud,
  CloudOff,
  Copy,
  Download,
  History,
  Lock,
  LogIn,
  LogOut,
  Moon,
  Radio,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import type { AccentKey } from '../types/workbench';
import { downloadFile, parseBackupJsonText, STORAGE_KEY, today } from '../utils/defaults';
import { DEFAULT_APK_SYNC_SERVER_URL, isCapacitorNative } from '../utils/serverEndpoint';
import { PWAInstallButton } from '../components/PWAControls';
import { ModalShell } from '../components/Modals';
import { ObsidianSyncCard } from '../components/ObsidianSyncCard';

const ACCENT_OPTIONS: Array<{ key: AccentKey; name: string; color: string }> = [
  { key: 'rose', name: '雾粉', color: '#b78f8b' },
  { key: 'sage', name: '鼠尾草绿', color: '#899a83' },
  { key: 'lavender', name: '灰紫', color: '#9994ad' },
  { key: 'sand', name: '燕麦砂', color: '#b89f79' },
];

export const SettingsView: React.FC = () => {
  const {
    state,
    user,
    syncStatus,
    syncError,
    pendingSyncCount,
    lastSyncedAt,
    isOnline,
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
    setupServerPassphrase,
    connectServerSync,
    disconnectServerSync,
    pushToSelfHostedServer,
    createServerBackup,
    restoreServerBackup,
    updateSettings,
    importFullBackup,
    localBackups,
    createLocalSnapshot,
    restoreLocalBackup,
    mergeDefaultShopping,
    resetToBlank,
    resetToSeed,
    toast,
  } = useWorkbench();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmAction, setConfirmAction] = useState<'blank' | 'seed' | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [serverPassphrase, setServerPassphrase] = useState('');
  const [serverPassphraseConfirm, setServerPassphraseConfirm] = useState('');
  const [serverConnectMode, setServerConnectMode] = useState<'merge' | 'pull' | 'push'>('merge');
  const [serverUrlDraft, setServerUrlDraft] = useState(syncServerUrl || DEFAULT_APK_SYNC_SERVER_URL);
  const [serverBusy, setServerBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const isNativeApp = isCapacitorNative();

  const storageInfo = useMemo(() => {
    const raw = localStorage.getItem(STORAGE_KEY) || '';
    const kb = (new Blob([raw]).size / 1024).toFixed(1);
    return {
      kb,
      tasks: state.tasks.filter((t) => !t.deleted).length,
      scoreDays: Object.keys(state.habitScore.records).length,
      longPlans: state.longPlans.length,
      shopping: state.shoppingList.length,
    };
  }, [state]);

  const syncLabel = useMemo(() => {
    if (!user) return '未登录 · 仅本机离线保存';
    if (!isOnline || syncStatus === 'offline') return '离线缓存中 · 联网后自动同步';
    if (syncStatus === 'syncing') return '正在同步至云端…';
    if (syncStatus === 'error') return '同步异常 · 已保存在本机';
    return '云端实时同步已连接';
  }, [user, isOnline, syncStatus]);

  const handleExport = () => {
    const jsonText = JSON.stringify(state, null, 2);
    downloadFile(jsonText, `shiguang-workbench-${today()}.json`);
    toast(`已导出备份（${storageInfo.tasks} 条待办、${storageInfo.shopping} 项清单、${storageInfo.scoreDays} 天打分）`);
  };

  const handleCopyBackup = async () => {
    const jsonText = JSON.stringify(state);
    try {
      await navigator.clipboard.writeText(jsonText);
      toast('完整备份文本已复制到剪贴板，可直接发到另一台设备粘贴导入');
    } catch {
      setPasteText(JSON.stringify(state, null, 2));
      setPasteModalOpen(true);
      toast('当前浏览器限制自动复制，已为你展开备份文本，请全选复制');
    }
  };

  const runImportText = async (text: string) => {
    let parsed: unknown;
    try {
      parsed = parseBackupJsonText(text);
    } catch {
      toast('JSON 解析失败：文件可能已损坏、被截断或不是 JSON 格式');
      return false;
    }
    setBusy(true);
    try {
      await importFullBackup(parsed, importMode);
      return true;
    } catch (err) {
      console.error('Import backup failed:', err);
      toast(err instanceof Error && err.message ? err.message : '导入失败：备份格式不兼容');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await runImportText(text);
    } catch (err) {
      console.error('Read backup file failed:', err);
      toast('读取文件失败，可尝试使用「复制/粘贴备份文本」导入');
    }
  };

  const handlePasteImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await runImportText(pasteText);
    if (ok) {
      setPasteModalOpen(false);
      setPasteText('');
    }
  };

  const handleConfirmReset = async () => {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction === 'blank') await resetToBlank();
      else await resetToSeed();
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Preferences &amp; Cloud Sync</p>
        <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[var(--ink)] mt-1">
          多端同步与设置
        </h1>
        <p className="text-xs text-[var(--muted)] mt-1">
          管理 Google 账号云端同步、PWA 跨平台安装、外观主题与完整数据迁移
        </p>
      </header>

      {/* 0. Self-Hosted Real-Time Server Sync Card */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center shrink-0">
              {serverSyncConnected ? (
                <Radio className="w-5 h-5 text-[var(--accent-secondary)]" />
              ) : (
                <Server className="w-5 h-5 text-[var(--accent-deep)]" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">
                  自有服务器实时同步（推荐）
                </h2>
                {serverSyncConnected && (
                  <span className="text-[11px] font-medium text-[var(--accent-secondary)] tabular-nums">
                    ● {serverSyncState === 'reconnecting' ? '正在重连…' : `实时已连 · ${serverConnectedDevices} 台设备在线`}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--soft-ink)] mt-0.5 leading-relaxed">
                直连您部署的个人服务器，通过 WebSocket 毫秒级双向同步手机与电脑，不依赖 Google 账号或海外网络。
              </p>
              {serverSyncConnected && (
                <p className="text-[11px] text-[var(--muted)] mt-1 tabular-nums">
                  服务器版本 #{serverRevision}
                  {lastSyncedAt ? ` · 最近同步 ${new Date(lastSyncedAt).toLocaleTimeString('zh-CN', { hour12: false })}` : ''}
                </p>
              )}
            </div>
          </div>

          {serverSyncConnected && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={serverBusy}
                onClick={async () => {
                  setServerBusy(true);
                  try {
                    await pushToSelfHostedServer(false);
                    toast('已立即同步到自有服务器');
                  } finally {
                    setServerBusy(false);
                  }
                }}
                className="min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${serverBusy ? 'animate-spin' : ''}`} /> 立即推送
              </button>
              <button
                type="button"
                disabled={serverBusy}
                onClick={async () => {
                  setServerBusy(true);
                  try {
                    await createServerBackup('手动创建服务器快照');
                  } finally {
                    setServerBusy(false);
                  }
                }}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> 创建服务器快照
              </button>
              <button
                type="button"
                onClick={disconnectServerSync}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> 断开连接
              </button>
            </div>
          )}
        </div>

        {/* Server Endpoint Configuration (for APK or cross-origin offline-first sync) */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setServerBusy(true);
            try {
              await updateSyncServerUrl(serverUrlDraft);
            } finally {
              setServerBusy(false);
            }
          }}
          className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 flex flex-wrap items-center gap-2"
        >
          <span className="text-xs font-medium text-[var(--soft-ink)] whitespace-nowrap">同步服务器地址</span>
          <input
            type="text"
            inputMode="url"
            value={serverUrlDraft}
            onChange={(e) => setServerUrlDraft(e.target.value)}
            placeholder={DEFAULT_APK_SYNC_SERVER_URL}
            className="flex-1 min-w-[200px] min-h-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-1.5 text-xs font-mono-num text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={serverBusy}
            className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] whitespace-nowrap disabled:opacity-50"
          >
            保存并检测
          </button>
          {typeof window !== 'undefined' &&
            window.location.protocol === 'https:' &&
            serverUrlDraft.trim().toLowerCase().startsWith('http://') && (
              <span className="w-full text-[11px] text-[var(--muted)]">
                提示：当前为 HTTPS 预览页，浏览器会拦截对纯 HTTP IP 的跨站请求；请直接在浏览器打开{' '}
                <span className="font-mono-num">{DEFAULT_APK_SYNC_SERVER_URL}</span> 或在安卓 APK 中连接。
              </span>
            )}
          {hasPendingServerChanges && (
            <span className="w-full text-[11px] text-[var(--accent-deep)]">
              本机有离线改动待同步，联网并解锁同步后将自动安全合并上传（备忘录、待办、日程、打分与清单离线均可正常使用）。
            </span>
          )}
        </form>

        {!serverSyncAvailable && serverSyncState !== 'checking' && (
          <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--muted)] leading-relaxed space-y-1">
            <p>
              当前处于离线状态或暂未连上同步服务器，所有备忘录、待办、日程、习惯打分与购物清单均已保存在本机，可照常离线打开编辑；恢复网络后将自动重连并同步。
            </p>
            {isNativeApp && (
              <p className="text-[var(--soft-ink)]">
                APK 连不上服务器时请确认：① 上方地址填的是 <span className="font-mono-num">http://123.56.158.86:3000</span>；② 服务器已拉取最新代码并重启（包含 APK 跨域放行）且防火墙已放行 3000 端口。
              </p>
            )}
          </div>
        )}

        {serverSyncAvailable && !serverSyncConnected && !serverSyncConfigured && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (serverPassphrase.trim().length < 8) {
                toast('同步口令至少需要 8 位字符');
                return;
              }
              if (serverPassphrase !== serverPassphraseConfirm) {
                toast('两次输入的同步口令不一致');
                return;
              }
              setServerBusy(true);
              try {
                const ok = await setupServerPassphrase(serverPassphrase.trim());
                if (ok) {
                  setServerPassphrase('');
                  setServerPassphraseConfirm('');
                }
              } finally {
                setServerBusy(false);
              }
            }}
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
              <Lock className="w-3.5 h-3.5 text-[var(--accent-deep)]" />
              <span>首次启用：设置您的个人同步口令</span>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              该口令以加盐哈希保存在服务器，仅用于保护您手机与电脑的多端同步（也可在服务器 <span className="font-mono-num">.env</span> 中通过 <span className="font-mono-num">SYNC_PASSPHRASE</span> 固定配置）。
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="password"
                autoComplete="new-password"
                value={serverPassphrase}
                onChange={(e) => setServerPassphrase(e.target.value)}
                placeholder="输入同步口令（至少 8 位）"
                className="min-h-[38px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
              <input
                type="password"
                autoComplete="new-password"
                value={serverPassphraseConfirm}
                onChange={(e) => setServerPassphraseConfirm(e.target.value)}
                placeholder="再次确认同步口令"
                className="min-h-[38px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={serverBusy || serverPassphrase.trim().length < 8}
                className="min-h-[38px] px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {serverBusy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                初始化口令并开启实时同步
              </button>
            </div>
          </form>
        )}

        {serverSyncAvailable && !serverSyncConnected && serverSyncConfigured && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!serverPassphrase.trim()) return;
              setServerBusy(true);
              try {
                const ok = await connectServerSync(serverPassphrase.trim(), serverConnectMode);
                if (ok) setServerPassphrase('');
              } finally {
                setServerBusy(false);
              }
            }}
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                <Lock className="w-3.5 h-3.5 text-[var(--accent-deep)]" />
                <span>验证同步口令连接服务器</span>
              </div>
              {serverSyncViaEnv && (
                <span className="text-[11px] text-[var(--muted)]">口令由服务器环境变量托管</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[var(--muted)]">首次对齐方式：</span>
              {(
                [
                  ['merge', '双向合并（推荐，不丢数据）'],
                  ['pull', '拉取服务器数据'],
                  ['push', '以本机覆盖服务器'],
                ] as const
              ).map(([modeKey, label]) => (
                <button
                  key={modeKey}
                  type="button"
                  onClick={() => setServerConnectMode(modeKey)}
                  className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                    serverConnectMode === modeKey
                      ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent-deep)]'
                      : 'border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                autoComplete="current-password"
                value={serverPassphrase}
                onChange={(e) => setServerPassphrase(e.target.value)}
                placeholder="输入服务器同步口令…"
                className="flex-1 min-w-[200px] min-h-[38px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={serverBusy || !serverPassphrase.trim()}
                className="min-h-[38px] px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {serverBusy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                连接并开启实时同步
              </button>
            </div>
          </form>
        )}

        {serverSyncError && (
          <div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/8 px-3.5 py-2.5 text-xs text-[var(--danger)] leading-relaxed">
            {serverSyncError}
          </div>
        )}

        {serverSyncConnected && serverBackups.length > 0 && (
          <div className="border-t border-[var(--line)] pt-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
              <History className="w-3.5 h-3.5 text-[var(--accent-deep)]" />
              <span>服务器自动历史快照（最近 {Math.min(serverBackups.length, 6)} 份，共 {serverBackups.length} 份）</span>
            </div>
            <div className="space-y-1.5">
              {serverBackups.slice(0, 6).map((bk) => (
                <div
                  key={bk.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--ink)] truncate">{bk.reason}</div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5 tabular-nums">
                      {new Date(bk.createdAt).toLocaleString('zh-CN', { hour12: false })} · {bk.taskCount} 条待办 ·{' '}
                      {bk.shoppingCount} 项清单 · {bk.scoreDays} 天打分
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={serverBusy}
                    onClick={async () => {
                      setServerBusy(true);
                      try {
                        await restoreServerBackup(bk.id);
                      } finally {
                        setServerBusy(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-md border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-50"
                  >
                    恢复此快照
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 0.5 Obsidian Vault Sync Card (工作台 & 长期计划) */}
      <ObsidianSyncCard />

      {/* 1. Google Cloud Sync Card */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center shrink-0">
              {user ? (
                user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || '用户头像'}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-xl object-cover"
                  />
                ) : (
                  <Cloud className="w-5 h-5 text-[var(--accent-secondary)]" />
                )
              ) : (
                <CloudOff className="w-5 h-5 text-[var(--muted)]" />
              )}
            </div>
            <div>
              <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">
                {user ? user.displayName || 'Google 云端账号' : '开启个人多端实时同步'}
              </h2>
              <p className="text-xs text-[var(--soft-ink)] mt-0.5">
                {user ? user.email : '登录 Google 账号后，手机、平板与电脑将通过 Firestore 实时双向同步'}
              </p>
              <p className="text-[11px] text-[var(--muted)] mt-1.5 tabular-nums">
                {syncLabel}
                {lastSyncedAt && user ? ` · 最近同步 ${new Date(lastSyncedAt).toLocaleTimeString('zh-CN', { hour12: false })}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user ? (
              <>
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={() => void syncNow()}
                  className="min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  {pendingSyncCount > 0 ? `立即同步 (${pendingSyncCount})` : '立即同步至云端'}
                </button>
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={() => void pushAllLocalToCloud()}
                  className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" /> 上传本机全部数据
                </button>
                <button
                  type="button"
                  onClick={() => void signOutGoogle()}
                  className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" /> 退出云端登录
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void signInGoogle()}
                className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <LogIn className="w-3.5 h-3.5" /> 使用 Google 账号登录同步
              </button>
            )}
          </div>
        </div>

        {user && syncStatus === 'error' && syncError && (
          <div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/8 px-3.5 py-2.5 text-xs text-[var(--danger)] leading-relaxed">
            {syncError}
          </div>
        )}

        {isNativeApp && !user && (
          <div className="rounded-lg border border-[var(--accent)]/35 bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--soft-ink)] leading-relaxed">
            提示：Android 打包 APK 内置浏览器会被 Google 拦截 OAuth 弹窗登录，手机 App 端请直接使用上方的「自有服务器实时同步」（地址填你的服务器 <span className="font-mono-num">http://123.56.158.86:3000</span> + 同步口令）即可毫秒级云同步。
          </div>
        )}

        <p className="text-xs text-[var(--muted)] leading-relaxed border-t border-[var(--line)] pt-3">
          同步机制：每次修改会立即写入本机缓存，并在约 0.4 秒后自动合并上传至 Firestore；若手机端曾离线记录或首次接入已有云端账号，点击「上传本机全部数据」可将本机所有任务、习惯打分、长期计划与清单安全合并到云端（不会清空云端已有记录）。
        </p>
      </section>

      {/* 2. PWA Offline Installation Card */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">跨平台 PWA 离线应用</h2>
          <p className="text-xs text-[var(--soft-ink)] leading-relaxed">
            支持安装至 Windows / macOS 桌面或 iOS / Android 主屏幕，脱离浏览器地址栏运行并在断网环境下正常编辑。
            当前网络状态：{isOnline ? '在线' : '离线'}。
          </p>
        </div>
        <PWAInstallButton />
      </section>

      {/* 3. Profile & Theme Preferences */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-5">
        <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">个人资料与莫兰迪主题</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">工作台称呼</label>
            <input
              value={state.settings.userName}
              maxLength={32}
              onChange={(e) => updateSettings({ userName: e.target.value })}
              placeholder="拾光者"
              className="w-full min-h-[40px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">默认专注时长（分钟）</label>
            <input
              type="number"
              min={5}
              max={120}
              value={state.settings.focusMinutes}
              onChange={(e) =>
                updateSettings({ focusMinutes: Math.max(5, Math.min(120, Number(e.target.value) || 25)) })
              }
              className="w-full min-h-[40px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-mono-num text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--line)] pt-4">
          <div>
            <p className="text-sm font-medium text-[var(--ink)]">深浅外观模式</p>
            <p className="text-xs text-[var(--muted)] mt-0.5">切换暖纸亮色或深夜低眩光深色模式，自动同步到所有设备</p>
          </div>
          <button
            type="button"
            onClick={() => updateSettings({ dark: !state.settings.dark })}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-2"
          >
            {state.settings.dark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            {state.settings.dark ? '深色模式' : '浅色模式'}
          </button>
        </div>

        <div className="border-t border-[var(--line)] pt-4 space-y-2.5">
          <p className="text-sm font-medium text-[var(--ink)]">主题色系</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {ACCENT_OPTIONS.map((opt) => {
              const active = state.settings.accent === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => updateSettings({ accent: opt.key })}
                  className={`min-h-[42px] px-3 py-2 rounded-lg border flex items-center gap-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--ink)] bg-[var(--surface-subtle)] text-[var(--ink)]'
                      : 'border-[var(--line)] bg-[var(--surface)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full shrink-0 border border-black/10"
                    style={{ backgroundColor: opt.color }}
                  />
                  <span>{opt.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Data Backup & Migration */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">数据备份、合并导入与恢复</h2>
            <p className="text-xs text-[var(--muted)] mt-1">
              默认采用「合并导入」，会保留当前设备与云端已有待办、购物清单与打分，不再误清空；导入前也会自动保存安全快照
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> 导出 JSON 备份
            </button>
            <button
              type="button"
              onClick={() => void handleCopyBackup()}
              className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" /> 复制备份文本
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" /> {importMode === 'merge' ? '合并导入 JSON' : '覆盖导入 JSON'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPasteText('');
                setPasteModalOpen(true);
              }}
              className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <ClipboardPaste className="w-3.5 h-3.5" /> 粘贴文本导入
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json,text/plain,*/*"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
          </div>
        </div>

        {/* Import Mode Selector + Quick Shopping Restore */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--muted)]">导入方式：</span>
            <button
              type="button"
              onClick={() => setImportMode('merge')}
              className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                importMode === 'merge'
                  ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent-deep)]'
                  : 'border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)]'
              }`}
            >
              合并导入（保留现有，推荐）
            </button>
            <button
              type="button"
              onClick={() => setImportMode('replace')}
              className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                importMode === 'replace'
                  ? 'border-[var(--danger)]/60 bg-[var(--danger)]/10 text-[var(--danger)]'
                  : 'border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)]'
              }`}
            >
              覆盖导入（完全替换）
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => mergeDefaultShopping()}
              className="px-2.5 py-1.5 rounded-md border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[var(--accent-deep)]" /> 补全内置购物清单
            </button>
            <button
              type="button"
              onClick={() => createLocalSnapshot('手动创建安全快照')}
              className="px-2.5 py-1.5 rounded-md border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> 创建本机快照
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 border-t border-[var(--line)] pt-4 text-xs">
          <div className="rounded-lg bg-[var(--surface)] border border-[var(--line)] p-3">
            <div className="text-[var(--muted)]">活跃待办</div>
            <div className="font-mono-num text-base font-semibold text-[var(--ink)] mt-1">{storageInfo.tasks}</div>
          </div>
          <div className="rounded-lg bg-[var(--surface)] border border-[var(--line)] p-3">
            <div className="text-[var(--muted)]">打分天数</div>
            <div className="font-mono-num text-base font-semibold text-[var(--ink)] mt-1">{storageInfo.scoreDays}</div>
          </div>
          <div className="rounded-lg bg-[var(--surface)] border border-[var(--line)] p-3">
            <div className="text-[var(--muted)]">长期计划</div>
            <div className="font-mono-num text-base font-semibold text-[var(--ink)] mt-1">{storageInfo.longPlans}</div>
          </div>
          <div className="rounded-lg bg-[var(--surface)] border border-[var(--line)] p-3">
            <div className="text-[var(--muted)]">购物清单</div>
            <div className="font-mono-num text-base font-semibold text-[var(--ink)] mt-1">{storageInfo.shopping}</div>
          </div>
          <div className="rounded-lg bg-[var(--surface)] border border-[var(--line)] p-3">
            <div className="text-[var(--muted)]">本地缓存</div>
            <div className="font-mono-num text-base font-semibold text-[var(--ink)] mt-1">{storageInfo.kb} KB</div>
          </div>
        </div>

        {/* Local Auto Safety Snapshots */}
        {localBackups.length > 0 && (
          <div className="border-t border-[var(--line)] pt-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
              <History className="w-3.5 h-3.5 text-[var(--accent-deep)]" />
              <span>本机自动安全快照（最近 {localBackups.length} 份）</span>
            </div>
            <div className="space-y-2">
              {localBackups.map((bk) => (
                <div
                  key={bk.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--ink)] truncate">{bk.reason}</div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5 tabular-nums">
                      {new Date(bk.createdAt).toLocaleString('zh-CN', { hour12: false })} · {bk.taskCount} 条待办 ·{' '}
                      {bk.shoppingCount} 项清单 · {bk.scoreDays} 天打分
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await restoreLocalBackup(bk.id);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-md border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-50"
                  >
                    恢复此快照
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 5. Reset Controls */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">重置工作台</h2>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            清空或恢复示例数据前建议先导出 JSON 备份；若已登录云端，操作将同步覆盖云端数据
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmAction('seed')}
            className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 恢复示例数据
          </button>
          <button
            type="button"
            onClick={() => setConfirmAction('blank')}
            className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--surface)] text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10 inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> 清空全部数据
          </button>
        </div>
      </section>

      {confirmAction && (
        <ModalShell
          title={confirmAction === 'blank' ? '确认清空全部数据？' : '确认恢复示例数据？'}
          onClose={() => !busy && setConfirmAction(null)}
        >
          <p className="text-sm text-[var(--soft-ink)] leading-relaxed mb-5">
            {confirmAction === 'blank'
              ? '此操作会清空所有待办、日程、长期计划、习惯打分记录与购物清单（若已登录 Google 账号，云端也会同步清空）。'
              : '此操作会用初始示例数据替换当前工作台内容（若已登录 Google 账号，云端也会同步替换）。'}
          </p>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmAction(null)}
              className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
            >
              取消
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmReset()}
              className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--danger)] hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              确认执行
            </button>
          </div>
        </ModalShell>
      )}
      {pasteModalOpen && (
        <ModalShell
          title={importMode === 'merge' ? '粘贴 JSON 备份文本（合并导入）' : '粘贴 JSON 备份文本（覆盖导入）'}
          onClose={() => !busy && setPasteModalOpen(false)}
        >
          <form onSubmit={(e) => void handlePasteImport(e)} className="space-y-3">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              {importMode === 'merge'
                ? '当前为「合并导入」模式：粘贴备份文本后，会将里面的待办、购物清单与打分记录合并进当前工作台，不会删除现有数据。'
                : '当前为「覆盖导入」模式：将用粘贴的备份完全替换当前工作台与云端数据（导入前会自动生成安全快照）。'}
            </p>
            <textarea
              rows={8}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder='在此粘贴完整的 JSON 备份文本（以 "{" 开头）…'
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs font-mono-num text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPasteModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy || !pasteText.trim()}
                className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                {importMode === 'merge' ? '确认合并导入' : '确认覆盖导入'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
};
