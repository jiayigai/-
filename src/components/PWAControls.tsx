import React, { useState } from 'react';
import { Check, Copy, Download, Laptop, Smartphone, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { ModalShell } from './Modals';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isEdge, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return compact ? null : (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-secondary)]">
        <Check className="w-3.5 h-3.5" /> 已作为桌面 / 主屏应用运行
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact
            ? 'w-full min-h-[36px] px-3 py-2 border border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
            : 'min-h-[38px] px-4 py-2 text-white bg-[var(--accent)] hover:opacity-90'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>{isInstallable ? '一键安装到桌面 / 主屏' : '安装为独立应用'}</span>
      </button>

      {showGuide && (
        <ModalShell title="安装「拾光工作台」到桌面或手机" onClose={() => setShowGuide(false)}>
          <div className="space-y-4">
            {isInIframe && (
              <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--surface)] p-3.5 text-xs text-[var(--ink)] leading-relaxed">
                当前正处于内嵌预览窗口，浏览器无法在预览框内直接安装。请点击预览区右上角「在新标签页打开」，或复制网址到独立浏览器打开后再安装。
              </div>
            )}

            {isIOS ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                  <Smartphone className="w-4 h-4 text-[var(--accent-deep)]" /> iPhone / iPad（Safari）
                </div>
                <ol className="space-y-1.5 text-xs text-[var(--soft-ink)] leading-relaxed list-decimal pl-5">
                  <li>使用系统自带 Safari 打开当前页面。</li>
                  <li>点击屏幕底部的「分享」图标（方框带向上箭头）。</li>
                  <li>向上滑动菜单并选择「添加到主屏幕」，点右上角「添加」即可。</li>
                </ol>
              </div>
            ) : isAndroid ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                  <Smartphone className="w-4 h-4 text-[var(--accent-deep)]" /> Android（Chrome / Edge）
                </div>
                <ol className="space-y-1.5 text-xs text-[var(--soft-ink)] leading-relaxed list-decimal pl-5">
                  <li>点击浏览器右上角或底部的菜单按钮（⋮ 或 ⋯）。</li>
                  <li>选择「安装应用」或「添加到主屏幕」。</li>
                  <li>确认后桌面会生成独立图标，支持离线打开与全屏运行。</li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                    <Laptop className="w-4 h-4 text-[var(--accent-deep)]" />
                    {isEdge ? 'Microsoft Edge 桌面安装步骤' : 'Chrome / Edge 桌面安装步骤'}
                  </div>
                  {isEdge ? (
                    <ol className="space-y-1.5 text-xs text-[var(--soft-ink)] leading-relaxed list-decimal pl-5">
                      <li>点击 Edge 浏览器右上角「⋯」（设置及其他）。</li>
                      <li>将鼠标移至「应用」→ 点击「将此站点作为应用安装」（或点击地址栏右侧的应用安装图标）。</li>
                      <li>在弹窗中点击「安装」，可勾选「固定到任务栏 / 创建桌面快捷方式」。</li>
                    </ol>
                  ) : (
                    <ol className="space-y-1.5 text-xs text-[var(--soft-ink)] leading-relaxed list-decimal pl-5">
                      <li>点击浏览器地址栏最右侧的「安装」图标；若未显示，请点右上角「⋮」。</li>
                      <li>选择「投放、保存和分享」→「将页面作为应用安装」（Edge 为「应用」→「将此站点作为应用安装」）。</li>
                      <li>确认后桌面会生成独立窗口快捷方式，支持离线编辑。</li>
                    </ol>
                  )}
                </div>

                <div className="border-t border-[var(--line)] pt-3 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                    <Smartphone className="w-4 h-4 text-[var(--accent-secondary)]" /> 手机端同步安装
                  </div>
                  <p className="text-xs text-[var(--soft-ink)] leading-relaxed">
                    复制下方链接发送到手机浏览器打开：iPhone 用 Safari 点「分享 → 添加到主屏幕」，Android 用 Chrome/Edge 点菜单「安装应用」，登录同一 Google 账号即可实时同步。
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
              <span className="text-[11px] font-mono-num text-[var(--muted)] truncate flex-1">
                {typeof window !== 'undefined' ? window.location.origin : ''}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="px-2.5 py-1 rounded-md border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1 shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[var(--accent-secondary)]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? '已复制' : '复制网址'}
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90"
              >
                知道了
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-20 md:bottom-5 left-4 z-40 inline-flex items-center gap-2 rounded-lg border border-[var(--line-strong)] bg-[var(--surface-strong)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5 text-[var(--accent-deep)]" />
      <span>离线模式 · 修改已缓存，联网后自动同步</span>
    </div>
  );
};
