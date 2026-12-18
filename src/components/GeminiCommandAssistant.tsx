import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import type { NavPageId } from '../types/workbench';
import {
  compressImageFile,
  executeWorkbenchAiActions,
  sendWorkbenchAiCommand,
  type AttachedImage,
  type ExecutedActionSummary,
} from '../utils/aiCommandClient';
import { uid } from '../utils/defaults';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export interface AssistantTurn {
  id: string;
  userText: string;
  imagePreviews: string[];
  reply: string;
  executed: ExecutedActionSummary[];
  error?: string;
  createdAt: string;
}

const MAX_ATTACHED_IMAGES = 4;

const EXAMPLE_PROMPTS = [
  '明天上午 9:30 开会讨论方案，加入日程',
  '把买牛奶、牛油果和抽纸加入购物清单',
  '记一条备忘：周末去取干洗衣服',
  '帮我看看今天还有哪些未完成的待办？',
];

function useGeminiCommandRunner() {
  const {
    state,
    addShoppingItem,
    toggleShoppingItem,
    deleteShoppingItem,
    saveTask,
    toggleTask,
    softDeleteTask,
    saveEvent,
    addMemo,
    deleteMemo,
    setPage,
    getServerAuthHeaders,
    toast,
  } = useWorkbench();

  const [input, setInput] = useState('');
  const [images, setImages] = useState<AttachedImage[]>([]);
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore stop errors on unmount
      }
    };
  }, []);

  const addFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (list.length === 0) {
        toast('请选择图片文件（JPG / PNG / WebP）');
        return;
      }

      const remaining = MAX_ATTACHED_IMAGES - images.length;
      if (remaining <= 0) {
        toast(`单次最多添加 ${MAX_ATTACHED_IMAGES} 张图片`);
        return;
      }

      const picked = list.slice(0, remaining);
      if (list.length > remaining) {
        toast(`已添加前 ${remaining} 张图片（单次上限 ${MAX_ATTACHED_IMAGES} 张）`);
      }

      const next: AttachedImage[] = [];
      for (const file of picked) {
        try {
          const compressed = await compressImageFile(file);
          next.push(compressed);
        } catch (err) {
          toast(err instanceof Error ? err.message : '图片处理失败');
        }
      }
      if (next.length > 0) {
        setImages((prev) => [...prev, ...next].slice(0, MAX_ATTACHED_IMAGES));
      }
    },
    [images.length, toast],
  );

  const removeImage = useCallback((id: string) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
  }, []);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) pastedFiles.push(file);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        void addFiles(pastedFiles);
      }
    },
    [addFiles],
  );

  const toggleVoice = useCallback(() => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast('当前浏览器暂不支持语音听写，可直接用系统输入法语音或打字');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'zh-CN';
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (ev) => {
        const parts: string[] = [];
        for (let i = 0; i < ev.results.length; i += 1) {
          const text = ev.results[i]?.[0]?.transcript;
          if (text) parts.push(text);
        }
        const spoken = parts.join('').trim();
        if (spoken) {
          setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
        }
      };
      rec.onerror = (ev) => {
        setListening(false);
        if (ev.error === 'not-allowed') {
          toast('请允许麦克风权限后再使用语音输入');
        } else if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
          toast('语音识别未成功，请重试');
        }
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      toast('无法启动语音识别，请尝试使用系统键盘语音输入');
    }
  }, [listening, toast]);

  const submit = useCallback(
    async (overrideText?: string): Promise<AssistantTurn | null> => {
      const textToSend = (overrideText !== undefined ? overrideText : input).trim();
      const imagesToSend = overrideText !== undefined ? [] : images;
      if ((!textToSend && imagesToSend.length === 0) || sending) return null;

      if (listening) {
        try {
          recognitionRef.current?.stop();
        } catch {
          // ignore
        }
        setListening(false);
      }

      setSending(true);
      const previewUrls = imagesToSend.map((img) => img.previewUrl);

      try {
        const res = await sendWorkbenchAiCommand({
          text: textToSend,
          images: imagesToSend,
          state,
          authHeaders: getServerAuthHeaders(),
        });

        const executed = executeWorkbenchAiActions(res.actions, {
          state,
          addShoppingItem,
          toggleShoppingItem,
          deleteShoppingItem,
          saveTask,
          toggleTask,
          softDeleteTask,
          saveEvent,
          addMemo,
          deleteMemo,
          setPage,
        });

        setInput('');
        setImages([]);

        const appliedCount = executed.filter((x) => !x.skipped).length;
        if (appliedCount > 0) {
          toast(`AI 已完成 ${appliedCount} 项工作台操作`);
        }

        return {
          id: uid(),
          userText: textToSend || `（发送了 ${imagesToSend.length} 张图片）`,
          imagePreviews: previewUrls,
          reply: res.reply,
          executed,
          createdAt: new Date().toISOString(),
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : '指令执行失败，请稍后重试';
        toast(message);
        return {
          id: uid(),
          userText: textToSend || `（发送了 ${imagesToSend.length} 张图片）`,
          imagePreviews: previewUrls,
          reply: '',
          executed: [],
          error: message,
          createdAt: new Date().toISOString(),
        };
      } finally {
        setSending(false);
      }
    },
    [
      addMemo,
      addShoppingItem,
      deleteMemo,
      deleteShoppingItem,
      getServerAuthHeaders,
      images,
      input,
      listening,
      saveEvent,
      saveTask,
      sending,
      setPage,
      softDeleteTask,
      state,
      toast,
      toggleShoppingItem,
      toggleTask,
    ],
  );

  return {
    input,
    setInput,
    images,
    addFiles,
    removeImage,
    handlePaste,
    sending,
    listening,
    speechSupported,
    toggleVoice,
    dragOver,
    setDragOver,
    submit,
    setPage,
  };
}

interface ImagePreviewStripProps {
  images: AttachedImage[];
  onRemove: (id: string) => void;
}

const ImagePreviewStrip: React.FC<ImagePreviewStripProps> = ({ images, onRemove }) => {
  if (images.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {images.map((img) => (
        <div
          key={img.id}
          className="relative group w-14 h-14 rounded-lg overflow-hidden border border-[var(--line)] bg-[var(--surface-subtle)] shrink-0"
        >
          <img src={img.previewUrl} alt={img.name} className="w-full h-full object-cover" />
          <button
            type="button"
            onClick={() => onRemove(img.id)}
            aria-label={`移除图片 ${img.name}`}
            className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black/85"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      ))}
    </div>
  );
};

interface ExecutedChipsProps {
  executed: ExecutedActionSummary[];
  onNavigate: (page: NavPageId) => void;
}

const ExecutedChips: React.FC<ExecutedChipsProps> = ({ executed, onNavigate }) => {
  if (executed.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 pt-1.5">
      {executed.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onNavigate(item.page)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition-colors text-left ${
            item.skipped
              ? 'border-[var(--line)] bg-[var(--surface-subtle)] text-[var(--muted)]'
              : 'border-[var(--accent)]/35 bg-[var(--accent)]/8 text-[var(--ink)] hover:border-[var(--accent)]'
          }`}
        >
          <CheckCircle2
            className={`w-3.5 h-3.5 shrink-0 ${
              item.skipped ? 'text-[var(--muted)]' : 'text-[var(--accent-deep)]'
            }`}
          />
          <span className="font-medium">{item.label}</span>
          <span className="text-[var(--soft-ink)] max-w-[180px] truncate">{item.detail}</span>
          <ArrowRight className="w-3 h-3 text-[var(--muted)] shrink-0" />
        </button>
      ))}
    </div>
  );
};

export interface GeminiCommandBarProps {
  onOpenModal?: () => void;
}

export const GeminiCommandBar: React.FC<GeminiCommandBarProps> = ({ onOpenModal }) => {
  const runner = useGeminiCommandRunner();
  const [lastTurn, setLastTurn] = useState<AssistantTurn | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const turn = await runner.submit();
    if (turn) setLastTurn(turn);
  };

  return (
    <section
      aria-label="Gemini 智能工作台指令栏"
      onDragOver={(e) => {
        e.preventDefault();
        runner.setDragOver(true);
      }}
      onDragLeave={() => runner.setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        runner.setDragOver(false);
        if (e.dataTransfer?.files?.length) {
          void runner.addFiles(e.dataTransfer.files);
        }
      }}
      className={`no-print rounded-2xl border transition-colors bg-[var(--surface-strong)] p-3.5 sm:p-4 shadow-xs ${
        runner.dragOver
          ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/20'
          : 'border-[var(--line)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-[var(--accent)]/12 text-[var(--accent-deep)] inline-flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-semibold text-[var(--ink)] truncate">
            AI 快捷管家 · 文字 / 语音 / 识图
          </span>
          <span className="hidden sm:inline text-[11px] text-[var(--muted)] truncate">
            可直接粘贴截图或拍照，自动录入待办、日程、备忘录与购物清单
          </span>
        </div>
        {onOpenModal && (
          <button
            type="button"
            onClick={onOpenModal}
            className="text-[11px] text-[var(--muted)] hover:text-[var(--accent-deep)] inline-flex items-center gap-1 shrink-0 px-2 py-1 rounded-lg hover:bg-[var(--surface-subtle)]"
          >
            <Maximize2 className="w-3 h-3" /> 展开对话
          </button>
        )}
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2">
        <ImagePreviewStrip images={runner.images} onRemove={runner.removeImage} />

        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void runner.addFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={runner.sending || runner.images.length >= MAX_ATTACHED_IMAGES}
            title="添加图片或拍照识别（最多 4 张，也支持 Ctrl+V 粘贴截图）"
            aria-label="添加图片"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--soft-ink)] hover:text-[var(--accent-deep)] hover:border-[var(--accent)]/50 inline-flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
          >
            <ImagePlus className="w-4 h-4" />
          </button>

          <textarea
            rows={1}
            value={runner.input}
            onChange={(e) => runner.setInput(e.target.value)}
            onPaste={runner.handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={
              runner.images.length > 0
                ? '补充说明（可留空，直接发送将自动识别图片内容并归类）…'
                : '例：明天9点开会加日程 / 把图里食材加购物清单 / 记备忘…'
            }
            disabled={runner.sending}
            className="flex-1 min-h-[40px] max-h-28 resize-none rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs sm:text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] leading-relaxed"
          />

          {runner.speechSupported && (
            <button
              type="button"
              onClick={runner.toggleVoice}
              disabled={runner.sending}
              title={runner.listening ? '停止语音输入' : '语音输入'}
              aria-label={runner.listening ? '停止语音输入' : '语音输入'}
              className={`min-h-[40px] min-w-[40px] rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors ${
                runner.listening
                  ? 'border-[var(--danger)] bg-[var(--danger)]/10 text-[var(--danger)] animate-pulse'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--soft-ink)] hover:text-[var(--accent-deep)] hover:border-[var(--accent)]/50'
              }`}
            >
              {runner.listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

          <button
            type="submit"
            disabled={runner.sending || (!runner.input.trim() && runner.images.length === 0)}
            aria-label="发送指令"
            className="min-h-[40px] px-3.5 rounded-xl bg-[var(--accent)] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-45 shrink-0 transition-opacity"
          >
            {runner.sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowUp className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">{runner.sending ? '处理中' : '发送'}</span>
          </button>
        </div>
      </form>

      {lastTurn && (
        <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-xs space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              {lastTurn.error ? (
                <p className="text-[var(--danger)] leading-relaxed">{lastTurn.error}</p>
              ) : (
                <p className="text-[var(--ink)] leading-relaxed whitespace-pre-wrap">{lastTurn.reply}</p>
              )}
              <ExecutedChips executed={lastTurn.executed} onNavigate={runner.setPage} />
            </div>
            <button
              type="button"
              onClick={() => setLastTurn(null)}
              aria-label="收起回复"
              className="p-1 rounded-md text-[var(--muted)] hover:bg-[var(--surface-subtle)] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export interface GeminiCommandModalProps {
  open: boolean;
  onClose: () => void;
}

export const GeminiCommandModal: React.FC<GeminiCommandModalProps> = ({ open, onClose }) => {
  const runner = useGeminiCommandRunner();
  const [history, setHistory] = useState<AssistantTurn[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => textareaRef.current?.focus(), 60);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history, runner.sending]);

  if (!open) return null;

  const handleSubmit = async (overrideText?: string) => {
    const turn = await runner.submit(overrideText);
    if (turn) {
      setHistory((prev) => [...prev, turn]);
    }
  };

  const handleJump = (page: NavPageId) => {
    runner.setPage(page);
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="拾光 AI 管家"
        onDragOver={(e) => {
          e.preventDefault();
          runner.setDragOver(true);
        }}
        onDragLeave={() => runner.setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          runner.setDragOver(false);
          if (e.dataTransfer?.files?.length) {
            void runner.addFiles(e.dataTransfer.files);
          }
        }}
        className={`w-full sm:max-w-xl h-[86dvh] sm:h-[78dvh] max-h-[720px] rounded-t-2xl sm:rounded-2xl border bg-[var(--surface-strong)] shadow-2xl flex flex-col overflow-hidden ${
          runner.dragOver ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25' : 'border-[var(--line)]'
        }`}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[var(--accent)]/12 text-[var(--accent-deep)] inline-flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-serif-display text-sm sm:text-base font-bold text-[var(--ink)] truncate">
                拾光 AI 管家
              </h2>
              <p className="text-[11px] text-[var(--muted)] truncate">
                支持文字、语音与上传/粘贴图片，直接操作工作台
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setHistory([])}
                title="清空对话记录"
                aria-label="清空对话记录"
                className="p-2 rounded-lg text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭 AI 管家"
              className="p-2 rounded-lg text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Conversation Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {history.length === 0 ? (
            <div className="space-y-4 py-3">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-1.5">
                <div className="text-xs font-semibold text-[var(--ink)]">你可以这样指挥我：</div>
                <p className="text-xs text-[var(--soft-ink)] leading-relaxed">
                  打字、语音，或者直接<strong className="text-[var(--ink)]">拍照/传图/粘贴截图</strong>
                  （如采购小票、聊天日程截图、菜谱、手写笔记），我会自动提取并写入对应的购物清单、日程、四象限待办或永久备忘录。
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {EXAMPLE_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={runner.sending}
                    onClick={() => void handleSubmit(prompt)}
                    className="text-left rounded-xl border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--accent)]/60 hover:bg-[var(--surface-subtle)] px-3 py-2.5 text-xs text-[var(--soft-ink)] hover:text-[var(--ink)] transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            history.map((turn) => (
              <div key={turn.id} className="space-y-2.5">
                {/* User bubble */}
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[var(--accent)] text-white px-3.5 py-2.5 text-xs sm:text-sm space-y-2">
                    {turn.imagePreviews.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {turn.imagePreviews.map((url, i) => (
                          <img
                            key={`${turn.id}_img_${i}`}
                            src={url}
                            alt={`附件图片 ${i + 1}`}
                            className="w-20 h-20 rounded-lg object-cover border border-white/25"
                          />
                        ))}
                      </div>
                    )}
                    <p className="leading-relaxed whitespace-pre-wrap break-words">{turn.userText}</p>
                  </div>
                </div>

                {/* Assistant bubble */}
                <div className="flex justify-start">
                  <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-xs sm:text-sm space-y-1.5">
                    {turn.error ? (
                      <p className="text-[var(--danger)] leading-relaxed">{turn.error}</p>
                    ) : (
                      <p className="text-[var(--ink)] leading-relaxed whitespace-pre-wrap break-words">
                        {turn.reply}
                      </p>
                    )}
                    <ExecutedChips executed={turn.executed} onNavigate={handleJump} />
                  </div>
                </div>
              </div>
            ))
          )}

          {runner.sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-md border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--muted)] inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-deep)]" />
                正在理解内容并同步工作台…
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
          className="px-4 py-3 pb-safe border-t border-[var(--line)] bg-[var(--surface)] space-y-2 shrink-0"
        >
          <ImagePreviewStrip images={runner.images} onRemove={runner.removeImage} />

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void runner.addFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={runner.sending || runner.images.length >= MAX_ATTACHED_IMAGES}
              title="上传图片或拍照（最多 4 张，支持粘贴截图）"
              aria-label="添加图片"
              className="min-h-[42px] min-w-[42px] rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)] hover:text-[var(--accent-deep)] hover:border-[var(--accent)]/50 inline-flex items-center justify-center shrink-0 disabled:opacity-50"
            >
              <ImagePlus className="w-4 h-4" />
            </button>

            <textarea
              ref={textareaRef}
              rows={2}
              value={runner.input}
              onChange={(e) => runner.setInput(e.target.value)}
              onPaste={runner.handlePaste}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder={
                runner.images.length > 0
                  ? '可补充要求（或直接发送自动识别图片内容）…'
                  : '输入指令，或直接粘贴/上传图片（最多 4 张）…'
              }
              disabled={runner.sending}
              className="flex-1 min-h-[42px] max-h-32 resize-none rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-xs sm:text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] leading-relaxed"
            />

            {runner.speechSupported && (
              <button
                type="button"
                onClick={runner.toggleVoice}
                disabled={runner.sending}
                title={runner.listening ? '停止语音输入' : '语音输入'}
                aria-label={runner.listening ? '停止语音输入' : '语音输入'}
                className={`min-h-[42px] min-w-[42px] rounded-xl border inline-flex items-center justify-center shrink-0 ${
                  runner.listening
                    ? 'border-[var(--danger)] bg-[var(--danger)]/10 text-[var(--danger)] animate-pulse'
                    : 'border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)] hover:text-[var(--accent-deep)] hover:border-[var(--accent)]/50'
                }`}
              >
                {runner.listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}

            <button
              type="submit"
              disabled={runner.sending || (!runner.input.trim() && runner.images.length === 0)}
              aria-label="发送"
              className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-45 shrink-0"
            >
              {runner.sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowUp className="w-4 h-4" />
              )}
              <span>发送</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
