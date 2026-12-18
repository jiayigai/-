import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  CheckCircle2,
  FolderOpen,
  FolderSync,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import {
  fetchObsidianStatus,
  loadObsidianFolderPrefs,
  parseLocalObsidianDirectoryFiles,
  pullFromServerObsidian,
  pushToServerObsidian,
  saveObsidianFolderPrefs,
  type ObsidianFolderPrefs,
  type ObsidianServerStatus,
} from '../utils/obsidianSyncClient';

export const ObsidianSyncCard: React.FC = () => {
  const { state, serverSyncConnected, getServerAuthHeaders, applyObsidianPull, toast } = useWorkbench();

  const [prefs, setPrefs] = useState<ObsidianFolderPrefs>(() => loadObsidianFolderPrefs());
  const [status, setStatus] = useState<ObsidianServerStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [localImporting, setLocalImporting] = useState(false);
  const [lastMessage, setLastMessage] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const localDirInputRef = useRef<HTMLInputElement | null>(null);

  const loadStatus = useCallback(
    async (targetPrefs: ObsidianFolderPrefs) => {
      if (!serverSyncConnected) {
        setStatus(null);
        return;
      }
      setChecking(true);
      setErrorMsg('');
      try {
        const res = await fetchObsidianStatus(getServerAuthHeaders(), targetPrefs);
        setStatus(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '读取 Obsidian 仓库状态失败');
      } finally {
        setChecking(false);
      }
    },
    [getServerAuthHeaders, serverSyncConnected],
  );

  useEffect(() => {
    if (serverSyncConnected) {
      void loadStatus(prefs);
    } else {
      setStatus(null);
    }
  }, [serverSyncConnected, loadStatus, prefs]);

  const handleSaveFolderNames = () => {
    const saved = saveObsidianFolderPrefs(prefs);
    setPrefs(saved);
    toast(`已保存 Obsidian 同步目录：${saved.workbenchDir} / ${saved.longPlansDir}`);
    if (serverSyncConnected) {
      void loadStatus(saved);
    }
  };

  const handleServerPull = async () => {
    if (!serverSyncConnected) {
      toast('请先在上方连接「自有服务器实时同步」后再拉取服务器上的 Obsidian 仓库');
      return;
    }
    const saved = saveObsidianFolderPrefs(prefs);
    setPrefs(saved);
    setPulling(true);
    setErrorMsg('');
    setLastMessage('');
    try {
      const payload = await pullFromServerObsidian(getServerAuthHeaders(), saved);
      const scannedTotal = payload.scannedWorkbenchFiles.length + payload.scannedLongPlanFiles.length;
      if (scannedTotal === 0) {
        setLastMessage(
          `未在「${saved.workbenchDir}」或「${saved.longPlansDir}」中找到 .md 文件。可以先点「推送工作台到 Obsidian」自动生成标准模板文件。`,
        );
        toast('未扫描到 Markdown 文件');
      } else {
        const stats = await applyObsidianPull(payload);
        const summary = [
          `扫描 ${payload.scannedWorkbenchFiles.length} 个工作台文件、${payload.scannedLongPlanFiles.length} 个长期计划文件`,
          `长期计划 +${stats.longPlansAdded}/更新${stats.longPlansUpdated}`,
          `待办 +${stats.tasksAdded}/更新${stats.tasksUpdated}`,
          `备忘 +${stats.memosAdded}`,
          `购物 +${stats.shoppingAdded}/更新${stats.shoppingUpdated}`,
          `日程 +${stats.eventsAdded}`,
        ].join(' · ');
        setLastMessage(summary);
      }
      void loadStatus(saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '从 Obsidian 拉取更新失败';
      setErrorMsg(msg);
      toast(msg);
    } finally {
      setPulling(false);
    }
  };

  const handleServerPush = async () => {
    if (!serverSyncConnected) {
      toast('请先在上方连接「自有服务器实时同步」后再推送到服务器 Obsidian 仓库');
      return;
    }
    const saved = saveObsidianFolderPrefs(prefs);
    setPrefs(saved);
    setPushing(true);
    setErrorMsg('');
    setLastMessage('');
    try {
      const res = await pushToServerObsidian(getServerAuthHeaders(), state, saved);
      const msg = `已写入 ${res.writtenFiles.length} 个 Markdown 文件到「${res.workbenchDir}」与「${res.longPlansDir}」`;
      setLastMessage(msg);
      toast(msg);
      void loadStatus(saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '推送到 Obsidian 失败';
      setErrorMsg(msg);
      toast(msg);
    } finally {
      setPushing(false);
    }
  };

  const handleLocalDirSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const saved = saveObsidianFolderPrefs(prefs);
    setPrefs(saved);
    setLocalImporting(true);
    setErrorMsg('');
    setLastMessage('');
    try {
      const payload = await parseLocalObsidianDirectoryFiles(files, saved);
      const scannedTotal = payload.scannedWorkbenchFiles.length + payload.scannedLongPlanFiles.length;
      if (scannedTotal === 0) {
        const msg = `所选文件夹下未找到名为「${saved.workbenchDir}」或「${saved.longPlansDir}」的目录（或其中暂无 .md 文件）`;
        setErrorMsg(msg);
        toast(msg);
        return;
      }
      const stats = await applyObsidianPull(payload);
      setLastMessage(
        `本机导入完成：扫描 ${payload.scannedWorkbenchFiles.length} 个工作台文件、${payload.scannedLongPlanFiles.length} 个长期计划文件（长期计划 +${stats.longPlansAdded}/更新${stats.longPlansUpdated} · 待办 +${stats.tasksAdded}/更新${stats.tasksUpdated} · 备忘 +${stats.memosAdded} · 购物 +${stats.shoppingAdded} · 日程 +${stats.eventsAdded}）`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '解析本机 Obsidian 文件夹失败';
      setErrorMsg(msg);
      toast(msg);
    } finally {
      setLocalImporting(false);
      e.target.value = '';
    }
  };

  return (
    <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center shrink-0">
            <FolderSync className="w-5 h-5 text-[var(--accent-deep)]" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">
                Obsidian 仓库联动（工作台 &amp; 长期计划）
              </h2>
              {status && (
                <span className="text-[11px] font-medium text-[var(--accent-secondary)] tabular-nums">
                  ● 已检测 {status.workbenchFiles.length + status.longPlanFiles.length} 篇笔记
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--soft-ink)] mt-0.5 leading-relaxed">
              根据 Obsidian 仓库中的「{prefs.workbenchDir}」与「{prefs.longPlansDir}」两个文件夹，双向拉取或写回待办、备忘录、购物清单、日程与长期计划里程碑。
            </p>
          </div>
        </div>

        {serverSyncConnected && (
          <button
            type="button"
            disabled={checking}
            onClick={() => void loadStatus(prefs)}
            className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs text-[var(--soft-ink)] hover:text-[var(--ink)] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} /> 重新扫描
          </button>
        )}
      </div>

      {/* Folder Name Config */}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5 items-end">
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-[var(--muted)]">工作台文件夹名</span>
          <input
            type="text"
            value={prefs.workbenchDir}
            onChange={(e) => setPrefs((p) => ({ ...p, workbenchDir: e.target.value }))}
            placeholder="工作台"
            className="w-full min-h-[38px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-[var(--muted)]">长期计划文件夹名</span>
          <input
            type="text"
            value={prefs.longPlansDir}
            onChange={(e) => setPrefs((p) => ({ ...p, longPlansDir: e.target.value }))}
            placeholder="长期计划"
            className="w-full min-h-[38px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </label>
        <button
          type="button"
          onClick={handleSaveFolderNames}
          className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
        >
          保存目录名
        </button>
      </div>

      {/* Server Vault Status & Actions */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[var(--ink)]">
            方式一：直连服务器 Obsidian 仓库（手机与电脑通用）
          </div>
          {status && (
            <span className="text-[11px] text-[var(--muted)] tabular-nums">
              {status.workbenchDir}：{status.workbenchFiles.length} 篇 · {status.longPlansDir}：
              {status.longPlanFiles.length} 篇
            </span>
          )}
        </div>

        {!serverSyncConnected ? (
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            请先在上方「自有服务器实时同步」连接你的服务器（默认读取服务器上的{' '}
            <code className="font-mono-num text-[11px]">OBSIDIAN_VAULT_DIR</code> 或{' '}
            <code className="font-mono-num text-[11px]">/www/obsidian-vault</code>）。
          </p>
        ) : (
          <>
            {status?.usingFallbackDir && (
              <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                当前服务器未检测到 <code className="font-mono-num">/www/obsidian-vault</code>，正使用内置导出目录{' '}
                <code className="font-mono-num">./data/obsidian-export</code>。可在服务器{' '}
                <code className="font-mono-num">.env</code> 中设置{' '}
                <code className="font-mono-num">OBSIDIAN_VAULT_DIR=你的仓库路径</code> 指向你的同步仓库。
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pulling || pushing}
                onClick={() => void handleServerPull()}
                className="min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {pulling ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                )}
                从 Obsidian 拉取更新
              </button>
              <button
                type="button"
                disabled={pulling || pushing}
                onClick={() => void handleServerPush()}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {pushing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                )}
                推送工作台到 Obsidian
              </button>
            </div>
          </>
        )}
      </div>

      {/* Local Computer Vault Folder Import */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0 flex-1">
          <div className="text-xs font-semibold text-[var(--ink)]">
            方式二：直接选择电脑本地 Obsidian 仓库文件夹导入
          </div>
          <p className="text-[11px] text-[var(--muted)] leading-relaxed">
            无需配置服务器路径，直接选中你的 Obsidian 仓库根目录，自动识别其中的「{prefs.workbenchDir}」与「
            {prefs.longPlansDir}」并合并更新。
          </p>
        </div>
        <div>
          <input
            ref={localDirInputRef}
            type="file"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={(e) => void handleLocalDirSelected(e)}
          />
          <button
            type="button"
            disabled={localImporting}
            onClick={() => localDirInputRef.current?.click()}
            className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            {localImporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5 text-[var(--accent-deep)]" />
            )}
            选择本地 Obsidian 文件夹
          </button>
        </div>
      </div>

      {/* Result & Error Feedback */}
      {lastMessage && (
        <div className="rounded-lg border border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary)]/8 px-3 py-2 text-xs text-[var(--ink)] flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-[var(--accent-secondary)] shrink-0 mt-0.5" />
          <span className="leading-relaxed">{lastMessage}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/8 px-3 py-2 text-xs text-[var(--danger)] leading-relaxed">
          {errorMsg}
        </div>
      )}

      {/* Compact Mapping Rule Reference */}
      <details className="text-xs text-[var(--soft-ink)]">
        <summary className="cursor-pointer select-none inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--ink)]">
          <BookOpen className="w-3.5 h-3.5" /> 查看 Markdown 识别规则与目录结构
        </summary>
        <div className="mt-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 space-y-1.5 text-[11px] leading-relaxed">
          <p>
            <strong className="text-[var(--ink)]">1. 「{prefs.longPlansDir}/」文件夹：</strong>
            每篇 <code className="font-mono-num">.md</code> 文件自动映射为一个长期计划（文件名或一级标题为计划名，
            <code className="font-mono-num">2026-12-01 ~ 2027-03-01</code> 识别起止日期，
            <code className="font-mono-num">- [ ]</code> / <code className="font-mono-num">- [x]</code> 同步为里程碑；推送时保留你写在同步标记外的全部个人笔记）。
          </p>
          <p>
            <strong className="text-[var(--ink)]">2. 「{prefs.workbenchDir}/」文件夹：</strong>
            按文件名或标题自动识别 <strong>待办与四象限</strong>（<code className="font-mono-num">- [ ] 任务 📅 2026-12-18</code>）、
            <strong>购物清单</strong>（按分类标题 + <code className="font-mono-num">- [ ] 物品</code>）、
            <strong>备忘录</strong>（<code className="font-mono-num">1. 内容</code>）与
            <strong>日程规划</strong>（<code className="font-mono-num">- 2026-12-18 09:30-10:30 标题</code>）。
          </p>
        </div>
      </details>
    </section>
  );
};
