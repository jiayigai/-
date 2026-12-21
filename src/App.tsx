import React, { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  CheckSquare,
  Cloud,
  CloudOff,
  Coffee,
  Grid2x2,
  Home,
  LogIn,
  Menu,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WorkbenchProvider, useWorkbench } from './context/WorkbenchContext';
import type { NavPageId } from './types/workbench';
import { HomeView } from './views/HomeView';
import { MemosView } from './views/MemosView';
import { MarketWatchView } from './views/MarketWatchView';
import { TasksView } from './views/TasksView';
import { QuadrantsView } from './views/QuadrantsView';
import { CalendarView } from './views/CalendarView';
import { SummaryView } from './views/SummaryView';
import { ScoreView } from './views/ScoreView';
import { MicroBreakView } from './views/MicroBreakView';
import { ShoppingView } from './views/ShoppingView';
import { SettingsView } from './views/SettingsView';
import { QuickSearchModal } from './components/QuickSearchModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { ModalShell } from './components/Modals';
import { DesktopPet } from './components/DesktopPet';
import { GeminiCommandModal } from './components/GeminiCommandAssistant';
import { MarketMiniWidget } from './components/MarketMiniWidget';

interface NavItemDef {
  id: NavPageId;
  label: string;
  shortLabel: string;
  icon: React.ElementType;
}

const NAV_ITEMS: NavItemDef[] = [
  { id: 'home', label: '今日首页', shortLabel: '首页', icon: Home },
  { id: 'market', label: '看盘监控', shortLabel: '看盘', icon: TrendingUp },
  { id: 'tasks', label: '待办清单', shortLabel: '待办', icon: CheckSquare },
  { id: 'quadrants', label: '四象限', shortLabel: '象限', icon: Grid2x2 },
  { id: 'calendar', label: '日历规划', shortLabel: '日历', icon: Calendar },
  { id: 'summary', label: '阶段总结', shortLabel: '总结', icon: BarChart3 },
  { id: 'score', label: '习惯打分', shortLabel: '打分', icon: Award },
  { id: 'micro', label: '碎片微休', shortLabel: '微休', icon: Coffee },
  { id: 'shopping', label: '购物清单', shortLabel: '清单', icon: ShoppingBag },
  { id: 'settings', label: '同步设置', shortLabel: '设置', icon: Settings },
];

const MOBILE_PRIMARY_IDS: NavPageId[] = ['home', 'market', 'tasks', 'score'];

const WorkbenchShell: React.FC = () => {
  const {
    state,
    page,
    setPage,
    user,
    syncStatus,
    syncError,
    pendingSyncCount,
    isOnline,
    toasts,
    setQuickSearchOpen,
    cloudMergePrompt,
    resolvingMerge,
    mergeProgress,
    resolveCloudMerge,
    cancelCloudMerge,
    dismissCloudMergePrompt,
    signInGoogle,
    syncNow,
    serverSyncConnected,
    serverSyncState,
    serverConnectedDevices,
  } = useWorkbench();

  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setAiAssistantOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeNavLabel =
    page === 'memos'
      ? '全屏备忘录'
      : NAV_ITEMS.find((n) => n.id === page)?.label || NAV_ITEMS[0].label;
  const mobilePrimary = NAV_ITEMS.filter((n) => MOBILE_PRIMARY_IDS.includes(n.id));
  const mobileSecondary = NAV_ITEMS.filter((n) => !MOBILE_PRIMARY_IDS.includes(n.id));

  const renderPage = () => {
    switch (page) {
      case 'home':
        return <HomeView onOpenAiAssistant={() => setAiAssistantOpen(true)} />;
      case 'memos':
        return <MemosView />;
      case 'market':
        return <MarketWatchView />;
      case 'tasks':
        return <TasksView />;
      case 'quadrants':
        return <QuadrantsView />;
      case 'calendar':
        return <CalendarView />;
      case 'summary':
        return <SummaryView />;
      case 'score':
        return <ScoreView />;
      case 'micro':
        return <MicroBreakView />;
      case 'shopping':
        return <ShoppingView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <HomeView />;
    }
  };

  const syncText = serverSyncConnected
    ? serverSyncState === 'reconnecting'
      ? '服务器重连中…'
      : `服务器已同步${serverConnectedDevices > 1 ? ` (${serverConnectedDevices}台)` : ''}`
    : !user
      ? '本地离线'
      : !isOnline || syncStatus === 'offline'
        ? '离线缓存'
        : syncStatus === 'syncing'
          ? pendingSyncCount > 0
            ? `同步中 (${pendingSyncCount})`
            : '同步中…'
          : syncStatus === 'error'
            ? '同步异常'
            : pendingSyncCount > 0
              ? `待同步 (${pendingSyncCount})`
              : '云端已同步';

  return (
    <div className="min-h-dvh flex flex-col md:flex-row bg-[var(--canvas)] text-[var(--ink)]">
      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden md:flex md:w-[228px] md:shrink-0 md:flex-col md:sticky md:top-0 md:h-dvh border-r border-[var(--line)] bg-[var(--surface)] px-3.5 py-5">
        {/* Brand */}
        <div className="px-2 pb-4 border-b border-[var(--line)]">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="拾光工作台" className="w-7 h-7 rounded-lg shrink-0" />
            <div className="min-w-0">
              <div className="font-serif-display text-base font-bold text-[var(--ink)] leading-tight truncate">
                拾光工作台
              </div>
              <div className="text-[11px] text-[var(--muted)] truncate">
                {state.settings.userName || '拾光者'} · 多端协同
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setQuickSearchOpen(true)}
            className="mt-3.5 w-full min-h-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--ink)] hover:border-[var(--line-strong)] flex items-center justify-between transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5" /> 快速检索
            </span>
            <span className="font-mono-num text-[10px]">⌘K</span>
          </button>

          <button
            type="button"
            onClick={() => setAiAssistantOpen(true)}
            className="mt-2 w-full min-h-[34px] rounded-lg border border-[var(--accent)]/35 bg-[var(--accent)]/8 px-2.5 py-1.5 text-xs font-medium text-[var(--accent-deep)] hover:border-[var(--accent)] hover:bg-[var(--accent)]/12 flex items-center justify-between transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> AI 管家 · 识图
            </span>
            <span className="font-mono-num text-[10px] opacity-80">⌘J</span>
          </button>
        </div>

        {/* 10 Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-3 space-y-0.5" aria-label="主导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={`w-full min-h-[38px] px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2.5 transition-colors ${
                  active
                    ? 'bg-[var(--surface-strong)] text-[var(--ink)] shadow-xs border border-[var(--line)]'
                    : 'text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--accent-deep)]' : 'text-[var(--muted)]'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Cloud Account & PWA Install */}
        <div className="pt-3 border-t border-[var(--line)] space-y-2">
          {serverSyncConnected ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage('settings')}
                className="flex-1 min-w-0 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-2 flex items-center gap-2 text-left hover:bg-[var(--surface-subtle)] transition-colors"
              >
                <Server className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[var(--ink)] truncate">自有服务器实时同步</div>
                  <div className="text-[10px] text-[var(--muted)] truncate">{syncText}</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void syncNow()}
                title="立即推送至服务器"
                aria-label="立即推送至服务器"
                className="min-h-[44px] min-w-[36px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] flex items-center justify-center text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] hover:text-[var(--accent-deep)] shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${serverSyncState === 'reconnecting' ? 'animate-spin' : ''}`} />
              </button>
            </div>
          ) : user ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage('settings')}
                className="flex-1 min-w-0 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-2 flex items-center gap-2 text-left hover:bg-[var(--surface-subtle)] transition-colors"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || '头像'}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <Cloud className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[var(--ink)] truncate">{user.displayName || '已登录'}</div>
                  <div className="text-[10px] text-[var(--muted)] truncate">{syncText}</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void syncNow()}
                title="立即同步至云端"
                aria-label="立即同步至云端"
                className="min-h-[44px] min-w-[36px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] flex items-center justify-center text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] hover:text-[var(--accent-deep)] shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPage('settings')}
              className="w-full min-h-[38px] rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 inline-flex items-center justify-center gap-1.5"
            >
              <Server className="w-3.5 h-3.5" /> 连接多端同步
            </button>
          )}
          <PWAInstallButton compact />
        </div>
      </aside>

      {/* Mobile Compact Sticky Top Bar (48px) */}
      <header className="no-print md:hidden sticky top-0 z-30 h-12 shrink-0 border-b border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-md px-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <img src="/icon.svg" alt="拾光工作台" className="w-6 h-6 rounded-md shrink-0" />
          <span className="font-serif-display text-sm font-bold text-[var(--ink)] truncate">
            {activeNavLabel}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setAiAssistantOpen(true)}
            aria-label="打开 AI 管家"
            title="AI 管家（文字/语音/识图）"
            className="min-h-[36px] px-2 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-deep)] bg-[var(--accent)]/10 hover:bg-[var(--accent)]/15"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI</span>
          </button>
          <button
            type="button"
            onClick={() => setQuickSearchOpen(true)}
            aria-label="快速搜索"
            className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
          >
            <Search className="w-4 h-4" />
          </button>
          {(serverSyncConnected || user) && (
            <button
              type="button"
              onClick={() => void syncNow()}
              aria-label="立即同步"
              title="立即同步"
              className={`min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] ${
                syncStatus === 'error' && !serverSyncConnected ? 'text-[var(--danger)]' : 'text-[var(--accent-deep)]'
              }`}
            >
              <RefreshCw
                className={`w-4 h-4 ${syncStatus === 'syncing' || serverSyncState === 'reconnecting' ? 'animate-spin' : ''}`}
              />
            </button>
          )}
          <button
            type="button"
            onClick={() => setPage('settings')}
            aria-label={syncText}
            title={syncText}
            className="min-h-[36px] px-2 rounded-lg inline-flex items-center gap-1 text-[11px] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
          >
            {serverSyncConnected ? (
              <Server className="w-4 h-4 text-[var(--accent-secondary)]" />
            ) : user && isOnline ? (
              <Cloud className={`w-4 h-4 ${syncStatus === 'error' ? 'text-[var(--danger)]' : 'text-[var(--accent-secondary)]'}`} />
            ) : (
              <CloudOff className="w-4 h-4 text-[var(--muted)]" />
            )}
            <span className="hidden xs:inline">{syncText}</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-9 py-5 sm:py-7 pb-24 md:pb-10">
        <div className="mx-auto max-w-6xl">{renderPage()}</div>
      </main>

      {/* Mobile Fixed Bottom Thumb Bar (<= 58px) */}
      <nav
        aria-label="移动端主导航"
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {mobilePrimary.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPage(item.id);
                  setMoreDrawerOpen(false);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-[var(--accent-deep)]' : 'text-[var(--muted)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreDrawerOpen((v) => !v)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              moreDrawerOpen || !MOBILE_PRIMARY_IDS.includes(page)
                ? 'text-[var(--accent-deep)]'
                : 'text-[var(--muted)]'
            }`}
          >
            {moreDrawerOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            <span>更多</span>
          </button>
        </div>
      </nav>

      {/* Mobile Slide-up Drawer for Remaining 6 Modules */}
      {moreDrawerOpen && (
        <div
          className="no-print md:hidden fixed inset-0 z-40 bg-black/35 backdrop-blur-xs flex items-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreDrawerOpen(false);
          }}
        >
          <div className="w-full rounded-t-2xl border-t border-[var(--line)] bg-[var(--surface-strong)] p-5 pb-safe space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="font-serif-display text-base font-bold text-[var(--ink)]">更多模块</span>
              <button
                type="button"
                onClick={() => setMoreDrawerOpen(false)}
                aria-label="关闭菜单"
                className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {mobileSecondary.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPage(item.id);
                      setMoreDrawerOpen(false);
                    }}
                    className={`min-h-[64px] rounded-xl border p-2.5 flex flex-col items-center justify-center gap-1.5 text-xs font-medium ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent-deep)]'
                        : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="pt-1 flex flex-col gap-2">
              {!user && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreDrawerOpen(false);
                    void signInGoogle();
                  }}
                  className="w-full min-h-[42px] rounded-lg bg-[var(--accent)] text-xs font-medium text-white inline-flex items-center justify-center gap-1.5"
                >
                  <LogIn className="w-3.5 h-3.5" /> 登录 Google 开启实时同步
                </button>
              )}
              <PWAInstallButton compact />
            </div>
          </div>
        </div>
      )}

      {/* Cloud Merge Conflict Prompt */}
      {cloudMergePrompt && (
        <ModalShell
          title={
            cloudMergePrompt.reason === 'cloud-smaller'
              ? '检测到云端数据少于本机（已暂停覆盖）'
              : '检测到云端已有同步数据'
          }
          onClose={() => dismissCloudMergePrompt()}
        >
          <div className="space-y-4">
            <p className="text-sm text-[var(--soft-ink)] leading-relaxed">
              {cloudMergePrompt.reason === 'cloud-smaller'
                ? '为防止更新或跨端同步导致本机待办、备忘录或购物清单丢失，已自动保存本机安全快照并暂停直接覆盖。建议将本机与云端数据安全合并：'
                : '当前 Google 账号在云端已有工作台数据，而本机浏览器也有未同步的本地记录。建议选择合并以完整保留两端数据：'}
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-1">
                <div className="font-semibold text-[var(--ink)]">云端数据</div>
                <div className="text-[var(--muted)] tabular-nums">
                  {cloudMergePrompt.cloudTaskCount} 条待办 · {cloudMergePrompt.cloudShoppingCount} 项清单
                </div>
                <div className="text-[var(--muted)] tabular-nums">
                  {cloudMergePrompt.cloudScoreDays} 天打分 · {cloudMergePrompt.cloudMemoCount} 条备忘
                </div>
              </div>
              <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--surface)] p-3 space-y-1">
                <div className="font-semibold text-[var(--ink)]">本机数据</div>
                <div className="text-[var(--ink)] tabular-nums">
                  {cloudMergePrompt.localTaskCount} 条待办 · {cloudMergePrompt.localShoppingCount} 项清单
                </div>
                <div className="text-[var(--muted)] tabular-nums">
                  {cloudMergePrompt.localScoreDays} 天打分 · {cloudMergePrompt.localMemoCount} 条备忘
                </div>
              </div>
            </div>
            {resolvingMerge && mergeProgress && (
              <div className="rounded-lg border border-[var(--accent)]/35 bg-[var(--surface)] px-3 py-2 text-xs text-[var(--soft-ink)] flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--accent-deep)] shrink-0" />
                <span>{mergeProgress}</span>
              </div>
            )}
            {!resolvingMerge && syncError && (
              <div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/8 px-3 py-2 text-xs text-[var(--danger)] leading-relaxed">
                {syncError}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              {resolvingMerge ? (
                <button
                  type="button"
                  onClick={cancelCloudMerge}
                  className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
                >
                  取消并保留本机数据
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={dismissCloudMergePrompt}
                    className="px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)]"
                  >
                    暂留本机
                  </button>
                  <button
                    type="button"
                    onClick={() => void resolveCloudMerge('cloud')}
                    className="px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
                  >
                    仅用云端覆盖本机
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={resolvingMerge}
                onClick={() => void resolveCloudMerge('merge')}
                className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {resolvingMerge && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                {resolvingMerge ? '合并同步中…' : '合并本机与云端（推荐）'}
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Quick Search, AI Assistant, Desktop Pet, Market Mini Window & Offline Indicator */}
      <QuickSearchModal />
      <GeminiCommandModal open={aiAssistantOpen} onClose={() => setAiAssistantOpen(false)} />
      <MarketMiniWidget />
      <DesktopPet />
      <OfflineIndicator />

      {/* Toast Stack (bottom-center to stay clear of floating DesktopPet) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="no-print fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-[var(--line-strong)] bg-[var(--ink)] text-[var(--surface-strong)] px-4 py-2.5 text-xs font-medium shadow-lg whitespace-nowrap"
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <WorkbenchProvider>
        <WorkbenchShell />
      </WorkbenchProvider>
    </ErrorBoundary>
  );
}
