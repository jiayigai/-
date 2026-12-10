import React, { useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  FileText,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { ModalShell } from '../components/Modals';
import { useLiubai, type LiubaiSyncMode } from './LiubaiContext';
import { formatCurrency } from '../utils/liubai';

interface LiubaiSyncModalProps {
  open: boolean;
  onClose: () => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '尚未同步';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const LiubaiSyncModal: React.FC<LiubaiSyncModalProps> = ({ open, onClose }) => {
  const {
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
    exportJson,
    importLiubaiJson,
    downloadMarkdown,
    downloadMasterNote,
    resetLiubai,
    toast,
  } = useLiubai();

  const [passphrase, setPassphrase] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [syncMode, setSyncMode] = useState<LiubaiSyncMode>('merge');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [restoreConfirmId, setRestoreConfirmId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const isConnected = syncStatus === 'connected' || syncStatus === 'reconnecting';

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmed = passphrase.trim();
    if (trimmed.length < 6) {
      setLocalError('同步口令至少需要 6 位字符');
      return;
    }
    if (trimmed !== confirmPass.trim()) {
      setLocalError('两次输入的口令不一致');
      return;
    }
    setBusy(true);
    try {
      await setupPassphrase(trimmed);
      setPassphrase('');
      setConfirmPass('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '设置口令失败');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!passphrase.trim()) {
      setLocalError('请输入同步口令');
      return;
    }
    setBusy(true);
    try {
      await connectSync(passphrase.trim(), syncMode);
      setPassphrase('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '连接失败');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        importLiubaiJson(parsed);
      } catch {
        toast('无法解析 JSON 文件');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleObsidianSync = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await syncObsidian();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '写入 Obsidian 失败');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBackup = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await createBackup('手动创建留白快照');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '创建快照失败');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (id: string) => {
    setBusy(true);
    setLocalError(null);
    try {
      await restoreBackup(id);
      setRestoreConfirmId(null);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '恢复快照失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title="多端同步 · 备份与 Obsidian" onClose={onClose}>
      <div className="space-y-5">
        {/* Section 1: Server Real-Time Sync */}
        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isConnected ? (
                <Cloud className="w-4 h-4 text-[var(--accent)]" />
              ) : (
                <CloudOff className="w-4 h-4 text-[var(--muted)]" />
              )}
              <h3 className="text-sm font-semibold text-[var(--ink)]">独立服务器实时同步</h3>
            </div>
            <span className="text-xs font-mono-num text-[var(--muted)]">
              {syncStatus === 'connected' && `在线 · ${Math.max(1, connectedDevices)} 台设备 · v${syncRevision}`}
              {syncStatus === 'reconnecting' && '正在重连...'}
              {syncStatus === 'locked' && '未连接'}
              {syncStatus === 'unconfigured' && '待初始化口令'}
              {syncStatus === 'unavailable' && '离线本地模式'}
              {syncStatus === 'checking' && '检查中...'}
            </span>
          </div>

          <p className="text-xs text-[var(--muted)] leading-relaxed">
            数据独立存放在服务器 <code className="font-mono-num">data/liubai.json</code>，与「拾光工作台」完全隔离。
            {serverViaEnv && ' 已自动读取服务器环境变量同步口令。'}
          </p>

          {(localError || syncError) && (
            <div className="px-3 py-2 rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/8 text-xs text-[var(--danger)]">
              {localError || syncError}
            </div>
          )}

          {syncStatus === 'unconfigured' && (
            <form onSubmit={handleSetup} className="space-y-2.5 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="设置留白同步口令（至少 6 位）"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                />
                <input
                  type="password"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  placeholder="再次确认口令"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 disabled:opacity-60"
              >
                {busy ? '正在初始化...' : '初始化口令并开启多端同步'}
              </button>
            </form>
          )}

          {(syncStatus === 'locked' || syncStatus === 'error') && (
            <form onSubmit={handleLogin} className="space-y-2.5 pt-1">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Lock className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="输入服务器同步口令"
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 disabled:opacity-60 shrink-0"
                >
                  {busy ? '连接中...' : '连接同步'}
                </button>
              </div>
              {serverHasState && (
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {(
                    [
                      ['merge', '智能合并（推荐）'],
                      ['pull', '以服务器为准'],
                      ['push', '以本机为准'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSyncMode(key)}
                      className={`py-1.5 px-2 rounded-lg border text-center transition-colors ${
                        syncMode === key
                          ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent-deep)] font-medium'
                          : 'border-[var(--line)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </form>
          )}

          {isConnected && (
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--soft-ink)]">
                <span>上次同步：{formatDateTime(lastSyncedAt)}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void pushNow()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    立即同步
                  </button>
                  <button
                    type="button"
                    onClick={disconnectSync}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--muted)] hover:text-[var(--danger)]"
                  >
                    断开连接
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Section 2: Server Snapshots (when connected) */}
        {isConnected && (
          <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="text-sm font-semibold text-[var(--ink)]">服务器历史快照</h3>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleCreateBackup}
                className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
              >
                + 立即备份快照
              </button>
            </div>
            {backups.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">暂无历史快照，每次重要修改或每 30 分钟将自动留存备份。</p>
            ) : (
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {backups.slice(0, 8).map((bk) => (
                  <div
                    key={bk.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--ink)] truncate">{bk.reason}</div>
                      <div className="text-[11px] text-[var(--muted)] font-mono-num">
                        {formatDateTime(bk.createdAt)} · 资金池 {formatCurrency(bk.totalPool)} · {bk.longTermCount} 长期物
                      </div>
                    </div>
                    {restoreConfirmId === bk.id ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRestore(bk.id)}
                          className="px-2 py-1 rounded bg-[var(--accent)] text-white text-[11px]"
                        >
                          确认恢复
                        </button>
                        <button
                          type="button"
                          onClick={() => setRestoreConfirmId(null)}
                          className="px-2 py-1 rounded border border-[var(--line)] text-[11px] text-[var(--muted)]"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRestoreConfirmId(bk.id)}
                        className="px-2.5 py-1 rounded-lg border border-[var(--line)] text-[11px] text-[var(--soft-ink)] hover:text-[var(--ink)] shrink-0"
                      >
                        恢复
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Section 3: Obsidian & Local JSON Backup */}
        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-sm font-semibold text-[var(--ink)]">Obsidian 总纲领与本地备份</h3>
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            一键写入服务器 Obsidian 库时，将同步更新 <code className="font-mono-num">00-人生总纲领.md</code>（身体健康 · 良好习惯 · 自我提升 · 人生体验）与 <code className="font-mono-num">留白/00-留白与资产定力.md</code>，不会覆盖你在总纲领里手写的随笔。
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {isConnected && (
              <button
                type="button"
                disabled={busy}
                onClick={handleObsidianSync}
                className="sm:col-span-2 flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 disabled:opacity-60"
              >
                <FileText className="w-3.5 h-3.5" />
                同步写入服务器 Obsidian 库（总纲领 + 留白）
              </button>
            )}
            <button
              type="button"
              onClick={downloadMasterNote}
              className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              <Download className="w-3.5 h-3.5" />
              导出总纲领 (.md)
            </button>
            <button
              type="button"
              onClick={downloadMarkdown}
              className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              <Download className="w-3.5 h-3.5" />
              导出留白资产 (.md)
            </button>
            <button
              type="button"
              onClick={exportJson}
              className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              <Download className="w-3.5 h-3.5" />
              导出 JSON 备份
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              <Upload className="w-3.5 h-3.5" />
              导入 JSON 备份
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          <div className="pt-2 border-t border-[var(--line)] flex items-center justify-between">
            <span className="text-[11px] text-[var(--muted)]">需要重新开账时可重置为空白账本</span>
            {confirmReset ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    resetLiubai();
                    setConfirmReset(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--danger)] text-white text-xs"
                >
                  确认清空重置
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1 rounded-lg border border-[var(--line)] text-xs text-[var(--muted)]"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--danger)]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                重置账本
              </button>
            )}
          </div>
        </section>
      </div>
    </ModalShell>
  );
};
