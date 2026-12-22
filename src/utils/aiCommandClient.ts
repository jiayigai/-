import type {
  AccentKey,
  CalendarEvent,
  NavPageId,
  PriorityLevel,
  QuadrantKey,
  TaskItem,
  WorkbenchState,
} from '../types/workbench';
import { SHOPPING_CATS, today, uid, weekday } from './defaults';
import { fetchApiWithFallback } from './serverEndpoint';

export interface AttachedImage {
  id: string;
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  data: string; // raw base64 without data: prefix
  previewUrl: string;
}

export interface WorkbenchAiAction {
  type:
    | 'add_shopping'
    | 'complete_shopping'
    | 'delete_shopping'
    | 'add_task'
    | 'complete_task'
    | 'delete_task'
    | 'add_event'
    | 'add_memo'
    | 'delete_memo'
    | 'navigate';
  title?: string;
  name?: string;
  content?: string;
  query?: string;
  category?: string;
  note?: string;
  starred?: boolean;
  due?: string;
  date?: string;
  time?: string;
  start?: string;
  end?: string;
  quadrant?: QuadrantKey;
  priority?: PriorityLevel;
  color?: AccentKey;
  page?: NavPageId;
}

export interface ExecutedActionSummary {
  id: string;
  label: string;
  detail: string;
  page: NavPageId;
  skipped?: boolean;
}

export interface AiCommandResponse {
  reply: string;
  actions: WorkbenchAiAction[];
}

const VALID_PAGES = new Set<NavPageId>([
  'home',
  'memos',
  'market',
  'tasks',
  'quadrants',
  'calendar',
  'summary',
  'score',
  'micro',
  'shopping',
  'settings',
]);

const VALID_QUADRANTS = new Set<QuadrantKey>(['q1', 'q2', 'q3', 'q4']);
const VALID_PRIORITIES = new Set<PriorityLevel>(['high', 'medium', 'low']);
const VALID_COLORS = new Set<AccentKey>(['rose', 'sage', 'lavender', 'sand']);
const VALID_SHOPPING_CATS = new Set<string>(SHOPPING_CATS);

const MAX_EDGE = 1280;
const JPEG_QUALITY = 0.82;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败，请更换为 JPG/PNG/WebP 图片'));
    img.src = src;
  });
}

export async function compressImageFile(file: File): Promise<AttachedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('仅支持上传图片文件');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('单张图片不能超过 20MB');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const origW = img.naturalWidth || img.width || 1;
  const origH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, MAX_EDGE / Math.max(origW, origH));
  const targetW = Math.max(1, Math.round(origW * scale));
  const targetH = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器不支持图片处理');
  }

  // Fill white background before JPEG encoding so transparent PNGs remain legible
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const compressedDataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const commaIdx = compressedDataUrl.indexOf(',');
  const base64 = commaIdx !== -1 ? compressedDataUrl.slice(commaIdx + 1) : '';
  if (!base64) {
    throw new Error('图片压缩失败');
  }

  return {
    id: uid(),
    name: file.name || '图片',
    mimeType: 'image/jpeg',
    data: base64,
    previewUrl: compressedDataUrl,
  };
}

function buildContextSummary(state: WorkbenchState) {
  const todayStr = today();
  const activeTasks = state.tasks
    .filter((t) => !t.deleted && !t.done)
    .slice(0, 35)
    .map((t) => ({
      title: t.title,
      due: t.due,
      quadrant: t.quadrant,
      time: t.time,
    }));

  const pendingShopping = state.shoppingList
    .filter((s) => !s.done)
    .slice(0, 55)
    .map((s) => ({
      name: s.name,
      category: s.category,
    }));

  const recentMemos = (state.memos || []).slice(0, 25).map((m, idx) => ({
    index: idx + 1,
    content: m.content,
  }));

  const upcomingEvents = state.events
    .filter((e) => e.date >= todayStr)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .slice(0, 25)
    .map((e) => ({
      title: e.title,
      date: e.date,
      start: e.start,
      end: e.end,
    }));

  return {
    today: todayStr,
    weekday: weekday(todayStr),
    activeTasks,
    pendingShopping,
    recentMemos,
    upcomingEvents,
  };
}

export async function sendWorkbenchAiCommand(params: {
  text: string;
  images: AttachedImage[];
  state: WorkbenchState;
  authHeaders: Record<string, string>;
}): Promise<AiCommandResponse> {
  const res = await fetchApiWithFallback(
    '/api/ai/workbench-command',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...params.authHeaders,
      },
      body: JSON.stringify({
        text: params.text.trim(),
        images: params.images.map((img) => ({
          mimeType: img.mimeType,
          data: img.data,
        })),
        context: buildContextSummary(params.state),
      }),
    },
    { preferSameOrigin: true, timeoutMs: 50_000 },
  );

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    reply?: string;
    actions?: WorkbenchAiAction[];
    error?: string;
  };

  if (!res.ok) {
    throw new Error(payload.error || `请求失败 (${res.status})`);
  }

  return {
    reply: typeof payload.reply === 'string' ? payload.reply : '已处理完成。',
    actions: Array.isArray(payload.actions) ? payload.actions : [],
  };
}

function addOneHour(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return '10:00';
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  const endH = Math.min(23, h + 1);
  return `${String(endH).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function normalizeTime(raw: string | undefined, fallback = ''): string {
  if (!raw) return fallback;
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallback;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function normalizeDate(raw: string | undefined, fallback: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function fuzzyMatch(haystack: string, needle: string): boolean {
  const h = haystack.trim().toLowerCase();
  const n = needle.trim().toLowerCase();
  if (!h || !n) return false;
  return h.includes(n) || n.includes(h);
}

export interface WorkbenchActionHandlers {
  state: WorkbenchState;
  addShoppingItem: (item: { name: string; category: string; note: string; starred: boolean }) => void;
  toggleShoppingItem: (id: string) => void;
  deleteShoppingItem: (id: string) => void;
  saveTask: (task: TaskItem) => void;
  toggleTask: (id: string) => void;
  softDeleteTask: (id: string) => void;
  saveEvent: (ev: CalendarEvent) => void;
  addMemo: (content: string) => unknown;
  deleteMemo: (id: string) => void;
  setPage: (p: NavPageId) => void;
}

export function executeWorkbenchAiActions(
  actions: WorkbenchAiAction[],
  handlers: WorkbenchActionHandlers,
): ExecutedActionSummary[] {
  const results: ExecutedActionSummary[] = [];
  const todayStr = today();
  const existingShoppingNames = new Set(
    handlers.state.shoppingList.map((s) => s.name.trim().toLowerCase()),
  );

  for (const act of actions) {
    switch (act.type) {
      case 'add_shopping': {
        const name = (act.name || act.title || '').trim();
        if (!name) break;
        const key = name.toLowerCase();
        if (existingShoppingNames.has(key)) {
          results.push({
            id: uid(),
            label: '购物清单（已存在）',
            detail: name,
            page: 'shopping',
            skipped: true,
          });
          break;
        }
        const category = act.category && VALID_SHOPPING_CATS.has(act.category) ? act.category : '其他';
        handlers.addShoppingItem({
          name,
          category,
          note: (act.note || '').trim(),
          starred: Boolean(act.starred),
        });
        existingShoppingNames.add(key);
        results.push({
          id: uid(),
          label: '加入购物清单',
          detail: `${name} · ${category}`,
          page: 'shopping',
        });
        break;
      }

      case 'complete_shopping': {
        const q = (act.query || act.name || act.title || '').trim();
        if (!q) break;
        const match = handlers.state.shoppingList.find((s) => !s.done && fuzzyMatch(s.name, q));
        if (match) {
          handlers.toggleShoppingItem(match.id);
          results.push({
            id: uid(),
            label: '标记已购',
            detail: match.name,
            page: 'shopping',
          });
        }
        break;
      }

      case 'delete_shopping': {
        const q = (act.query || act.name || act.title || '').trim();
        if (!q) break;
        const match = handlers.state.shoppingList.find((s) => fuzzyMatch(s.name, q));
        if (match) {
          handlers.deleteShoppingItem(match.id);
          results.push({
            id: uid(),
            label: '删除购物项',
            detail: match.name,
            page: 'shopping',
          });
        }
        break;
      }

      case 'add_task': {
        const title = (act.title || act.name || act.content || '').trim();
        if (!title) break;
        const quadrant: QuadrantKey =
          act.quadrant && VALID_QUADRANTS.has(act.quadrant) ? act.quadrant : 'q2';
        const priority: PriorityLevel =
          act.priority && VALID_PRIORITIES.has(act.priority)
            ? act.priority
            : quadrant === 'q1'
              ? 'high'
              : 'medium';
        const due = normalizeDate(act.due || act.date, todayStr);
        const time = normalizeTime(act.time || act.start, '');

        const newTask: TaskItem = {
          id: uid(),
          title,
          note: (act.note || '').trim(),
          due,
          time,
          priority,
          tags: ['AI助手'],
          repeat: 'none',
          quadrant,
          done: false,
          completedAt: null,
          createdAt: new Date().toISOString(),
          deleted: false,
          deletedAt: null,
          subtasks: [],
          focusMinutes: 0,
        };
        handlers.saveTask(newTask);
        const qLabelMap: Record<QuadrantKey, string> = {
          q1: '第一象限',
          q2: '第二象限',
          q3: '第三象限',
          q4: '第四象限',
        };
        results.push({
          id: uid(),
          label: `新增待办 · ${qLabelMap[quadrant]}`,
          detail: `${title}（${due}${time ? ` ${time}` : ''}）`,
          page: 'quadrants',
        });
        break;
      }

      case 'complete_task': {
        const q = (act.query || act.title || '').trim();
        if (!q) break;
        const match = handlers.state.tasks.find((t) => !t.deleted && !t.done && fuzzyMatch(t.title, q));
        if (match) {
          handlers.toggleTask(match.id);
          results.push({
            id: uid(),
            label: '完成待办（已归档回收站）',
            detail: match.title,
            page: 'tasks',
          });
        }
        break;
      }

      case 'delete_task': {
        const q = (act.query || act.title || '').trim();
        if (!q) break;
        const match = handlers.state.tasks.find((t) => !t.deleted && fuzzyMatch(t.title, q));
        if (match) {
          handlers.softDeleteTask(match.id);
          results.push({
            id: uid(),
            label: '移入回收站',
            detail: match.title,
            page: 'tasks',
          });
        }
        break;
      }

      case 'add_event': {
        const title = (act.title || act.name || act.content || '').trim();
        if (!title) break;
        const date = normalizeDate(act.date || act.due, todayStr);
        const start = normalizeTime(act.start || act.time, '09:00');
        const end = normalizeTime(act.end, addOneHour(start));
        const color: AccentKey = act.color && VALID_COLORS.has(act.color) ? act.color : 'sage';
        handlers.saveEvent({
          id: uid(),
          title,
          date,
          start,
          end,
          note: (act.note || '').trim(),
          color,
        });
        results.push({
          id: uid(),
          label: '加入日程',
          detail: `${date} ${start}-${end} ${title}`,
          page: 'calendar',
        });
        break;
      }

      case 'add_memo': {
        const content = (act.content || act.title || act.note || '').trim();
        if (!content) break;
        handlers.addMemo(content);
        results.push({
          id: uid(),
          label: '记录备忘录',
          detail: content.length > 36 ? `${content.slice(0, 36)}…` : content,
          page: 'memos',
        });
        break;
      }

      case 'delete_memo': {
        const q = (act.query || act.content || '').trim();
        if (!q) break;
        const match = (handlers.state.memos || []).find((m) => fuzzyMatch(m.content, q));
        if (match) {
          handlers.deleteMemo(match.id);
          results.push({
            id: uid(),
            label: '删除备忘录',
            detail: match.content.length > 30 ? `${match.content.slice(0, 30)}…` : match.content,
            page: 'memos',
          });
        }
        break;
      }

      case 'navigate': {
        if (act.page && VALID_PAGES.has(act.page)) {
          handlers.setPage(act.page);
          results.push({
            id: uid(),
            label: '已跳转页面',
            detail: act.page,
            page: act.page,
          });
        }
        break;
      }
    }
  }

  return results;
}
