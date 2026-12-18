import type {
  AccentKey,
  CalendarEvent,
  LongPlan,
  MemoItem,
  Milestone,
  PriorityLevel,
  QuadrantKey,
  ShoppingItem,
  TaskItem,
  WorkbenchState,
} from '../types/workbench.ts';

const SHOPPING_CATS = ['厨房用品与调料', '食材', '玩具', '日用护理与健康事项', '其他'];

const QUADRANT_INFO: Record<QuadrantKey, { title: string; label: string }> = {
  q1: { title: '重要且紧急', label: '第一象限' },
  q2: { title: '重要不紧急', label: '第二象限' },
  q3: { title: '紧急不重要', label: '第三象限' },
  q4: { title: '不重要不紧急', label: '第四象限' },
};

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const today = () => iso(new Date());
const addDays = (value: string, amount: number) => {
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + amount);
  return iso(dt);
};

export interface ObsidianVirtualFile {
  folder: 'workbench' | 'longPlans';
  relativePath: string;
  fileName: string;
  content: string;
  updatedAt?: string;
}

export interface ParsedObsidianTask {
  title: string;
  done: boolean;
  quadrant: QuadrantKey;
  priority: PriorityLevel;
  due: string;
  time: string;
  tags: string[];
  note: string;
  sourceFile: string;
}

export interface ParsedObsidianShopping {
  name: string;
  category: string;
  note: string;
  starred: boolean;
  done: boolean;
  sourceFile: string;
}

export interface ParsedObsidianMemo {
  content: string;
  sourceFile: string;
}

export interface ParsedObsidianEvent {
  title: string;
  date: string;
  start: string;
  end: string;
  note: string;
  color: AccentKey;
  sourceFile: string;
}

export interface ParsedObsidianLongPlan {
  id?: string;
  title: string;
  start: string;
  end: string;
  note: string;
  color: AccentKey;
  milestones: Array<{ title: string; done: boolean }>;
  sourceFile: string;
}

export interface ObsidianPullPayload {
  tasks: ParsedObsidianTask[];
  shoppingList: ParsedObsidianShopping[];
  memos: ParsedObsidianMemo[];
  events: ParsedObsidianEvent[];
  longPlans: ParsedObsidianLongPlan[];
  scannedWorkbenchFiles: string[];
  scannedLongPlanFiles: string[];
}

export interface ObsidianMergeStats {
  longPlansAdded: number;
  longPlansUpdated: number;
  tasksAdded: number;
  tasksUpdated: number;
  memosAdded: number;
  shoppingAdded: number;
  shoppingUpdated: number;
  eventsAdded: number;
}

const VALID_COLORS = new Set<AccentKey>(['rose', 'sage', 'lavender', 'sand']);
const VALID_SHOPPING_CATS = new Set<string>(SHOPPING_CATS);
const AUTO_SYNC_START = '<!-- WORKBENCH_SYNC_START -->';
const AUTO_SYNC_END = '<!-- WORKBENCH_SYNC_END -->';

function parseFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { meta: {}, body: normalized };
  }
  const endIdx = normalized.indexOf('\n---', 4);
  if (endIdx === -1) {
    return { meta: {}, body: normalized };
  }
  const fmBlock = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 4).replace(/^\n+/, '');
  const meta: Record<string, string> = {};
  for (const line of fmBlock.split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line
      .slice(colonIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (key && val) meta[key] = val;
  }
  return { meta, body };
}

function detectQuadrantFromText(text: string): QuadrantKey | null {
  const s = text.toLowerCase();
  if (/第一象限|重要且紧急|\bq1\b/.test(s)) return 'q1';
  if (/第二象限|重要不紧急|\bq2\b/.test(s)) return 'q2';
  if (/第三象限|紧急不重要|\bq3\b/.test(s)) return 'q3';
  if (/第四象限|不重要不紧急|\bq4\b/.test(s)) return 'q4';
  return null;
}

function detectShoppingCategory(text: string): string | null {
  for (const cat of SHOPPING_CATS) {
    if (text.includes(cat)) return cat;
  }
  if (/厨房|调料|餐具/.test(text)) return '厨房用品与调料';
  if (/食材|生鲜|蔬菜|水果|零食|粮油/.test(text)) return '食材';
  if (/玩具/.test(text)) return '玩具';
  if (/日用|护理|健康|洗护|护肤/.test(text)) return '日用护理与健康事项';
  return null;
}

function stripBaseName(fileName: string): string {
  return fileName.replace(/\.md$/i, '').replace(/^\d+[-_\s.]+/, '').trim() || fileName.replace(/\.md$/i, '');
}

function addOneHour(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return '10:00';
  const h = Math.min(23, Math.max(0, Number(m[1]) + 1));
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

export function parseLongPlanMarkdown(file: ObsidianVirtualFile): ParsedObsidianLongPlan | null {
  const { meta, body } = parseFrontmatter(file.content);
  const lines = body.split('\n');

  let title = meta.title || '';
  if (!title) {
    const h1 = lines.find((l) => /^#\s+/.test(l.trim()));
    if (h1) {
      title = h1.trim().replace(/^#\s+/, '').trim();
    }
  }
  if (!title) {
    title = stripBaseName(file.fileName);
  }
  if (!title) return null;

  const todayStr = today();
  let start = /^\d{4}-\d{2}-\d{2}$/.test(meta.start || '') ? meta.start : '';
  let end = /^\d{4}-\d{2}-\d{2}$/.test(meta.end || '') ? meta.end : '';

  const milestones: Array<{ title: string; done: boolean }> = [];
  const noteLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === AUTO_SYNC_START || line === AUTO_SYNC_END) continue;
    if (/^#\s+/.test(line)) continue;

    // Extract inline date ranges e.g. 2026-12-01 ~ 2027-03-01 or 开始：2026-12-01
    const rangeMatch = /(\d{4}-\d{2}-\d{2})\s*(?:~|至|到|-|—)\s*(\d{4}-\d{2}-\d{2})/.exec(line);
    if (rangeMatch) {
      if (!start) start = rangeMatch[1];
      if (!end) end = rangeMatch[2];
      continue;
    }
    const startMatch = /(?:开始|起始|start)[：:]\s*(\d{4}-\d{2}-\d{2})/i.exec(line);
    if (startMatch && !start) {
      start = startMatch[1];
      continue;
    }
    const endMatch = /(?:结束|截止|目标日期|end)[：:]\s*(\d{4}-\d{2}-\d{2})/i.exec(line);
    if (endMatch && !end) {
      end = endMatch[1];
      continue;
    }

    const cbMatch = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(line);
    if (cbMatch) {
      const done = cbMatch[1].toLowerCase() === 'x';
      const msTitle = cbMatch[2].trim();
      if (msTitle) milestones.push({ title: msTitle, done });
      continue;
    }

    // Collect concise plain description lines (skip headings & metadata callouts)
    if (!/^#{2,6}\s+/.test(line) && !/^>\s*(?:更新|同步|由拾光)/.test(line)) {
      const cleaned = line.replace(/^>\s*/, '').trim();
      if (cleaned && noteLines.length < 6) {
        noteLines.push(cleaned);
      }
    }
  }

  if (!start) start = todayStr;
  if (!end || end < start) end = addDays(start, 90);

  const color: AccentKey = VALID_COLORS.has(meta.color as AccentKey) ? (meta.color as AccentKey) : 'sage';
  const note = (meta.note || noteLines.join(' ')).trim().slice(0, 400);

  return {
    id: meta.id || undefined,
    title,
    start,
    end,
    note,
    color,
    milestones,
    sourceFile: file.relativePath,
  };
}

type WorkbenchSectionKind = 'tasks' | 'shopping' | 'memos' | 'events';

function inferDefaultSectionFromFileName(fileName: string): WorkbenchSectionKind {
  const lower = fileName.toLowerCase();
  if (/购物|采购|买菜|shopping/.test(lower)) return 'shopping';
  if (/备忘|memo|随记|笔记|灵感/.test(lower)) return 'memos';
  if (/日程|日历|calendar|schedule/.test(lower)) return 'events';
  return 'tasks';
}

export function parseWorkbenchMarkdown(file: ObsidianVirtualFile): {
  tasks: ParsedObsidianTask[];
  shoppingList: ParsedObsidianShopping[];
  memos: ParsedObsidianMemo[];
  events: ParsedObsidianEvent[];
} {
  const { body } = parseFrontmatter(file.content);
  const lines = body.split('\n');
  const todayStr = today();

  // Skip auto-generated dashboard overview to avoid double-importing summary rows
  if (/00-工作台总览\.md$/i.test(file.fileName)) {
    return { tasks: [], shoppingList: [], memos: [], events: [] };
  }

  let section: WorkbenchSectionKind = inferDefaultSectionFromFileName(file.fileName);
  let currentQuadrant: QuadrantKey = 'q2';
  let currentShopCat = '其他';

  const tasks: ParsedObsidianTask[] = [];
  const shoppingList: ParsedObsidianShopping[] = [];
  const memos: ParsedObsidianMemo[] = [];
  const events: ParsedObsidianEvent[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === AUTO_SYNC_START || line === AUTO_SYNC_END) continue;

    // Heading switches context section / quadrant / category
    const headingMatch = /^#{1,6}\s+(.+)$/.exec(line);
    if (headingMatch) {
      const h = headingMatch[1].trim();
      if (/购物清单|采购清单|待购/.test(h)) {
        section = 'shopping';
      } else if (/备忘录|永久备忘|随手记/.test(h)) {
        section = 'memos';
      } else if (/日程|日历|时间安排/.test(h)) {
        section = 'events';
      } else if (/待办|任务|四象限/.test(h)) {
        section = 'tasks';
      }

      const q = detectQuadrantFromText(h);
      if (q) {
        section = 'tasks';
        currentQuadrant = q;
      }

      if (section === 'shopping') {
        const cat = detectShoppingCategory(h);
        if (cat) currentShopCat = cat;
      }
      continue;
    }

    if (/^>\s*/.test(line) || /^---+$/.test(line)) continue;

    // 1. Checkbox items (- [ ] / - [x])
    const cbMatch = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(line);
    if (cbMatch) {
      const done = cbMatch[1].toLowerCase() === 'x';
      const content = cbMatch[2].trim();
      if (!content) continue;

      if (section === 'shopping') {
        const starred = /[⭐★]/.test(content);
        const cleaned = content.replace(/[⭐★]/g, '').trim();
        const splitMatch = /^([^—|｜(（]+?)(?:\s*(?:—|\||｜)\s*(.+)|\s*[（(]([^）)]+)[）)])?$/.exec(cleaned);
        const name = (splitMatch?.[1] || cleaned).trim();
        const note = (splitMatch?.[2] || splitMatch?.[3] || '').trim();
        if (name) {
          shoppingList.push({
            name,
            category: VALID_SHOPPING_CATS.has(currentShopCat) ? currentShopCat : '其他',
            note,
            starred,
            done,
            sourceFile: file.relativePath,
          });
        }
        continue;
      }

      // Default checkbox -> TaskItem
      const dueMatch = /(?:📅\s*)?(\d{4}-\d{2}-\d{2})/.exec(content);
      const timeMatch = /(?:⏰\s*)?(\b\d{1,2}:\d{2}\b)/.exec(content);
      const inlineQ = detectQuadrantFromText(content) || currentQuadrant;
      const tags: string[] = [];
      for (const m of content.matchAll(/#([^\s#]+)/g)) {
        if (m[1]) tags.push(m[1]);
      }

      const cleanTitle = content
        .replace(/📅\s*\d{4}-\d{2}-\d{2}/g, '')
        .replace(/⏰\s*\d{1,2}:\d{2}/g, '')
        .replace(/（\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2})?）/g, '')
        .replace(/\(\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2})?\)/g, '')
        .replace(/#[^\s#]+/g, '')
        .replace(/\[(?:q[1-4]|Q[1-4])\]/g, '')
        .trim();

      if (cleanTitle) {
        const priority: PriorityLevel =
          inlineQ === 'q1' || /高优先|紧急|!!/.test(content) ? 'high' : inlineQ === 'q4' ? 'low' : 'medium';
        tasks.push({
          title: cleanTitle,
          done,
          quadrant: inlineQ,
          priority,
          due: dueMatch?.[1] || todayStr,
          time: timeMatch?.[1] ? timeMatch[1].padStart(5, '0') : '',
          tags: Array.from(new Set(['Obsidian', ...tags])),
          note: `同步自 Obsidian：${file.relativePath}`,
          sourceFile: file.relativePath,
        });
      }
      continue;
    }

    // 2. Event lines (- 2026-12-18 09:30-10:30 标题)
    const evMatch =
      /^[-*\d.]*\s*(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})(?:\s*[-~至]\s*(\d{1,2}:\d{2}))?\s+(.+)$/.exec(line);
    if (evMatch && (section === 'events' || section === 'tasks')) {
      const start = evMatch[2].padStart(5, '0');
      const end = evMatch[3] ? evMatch[3].padStart(5, '0') : addOneHour(start);
      const title = evMatch[4].trim();
      if (title) {
        events.push({
          title,
          date: evMatch[1],
          start,
          end,
          note: `同步自 Obsidian：${file.relativePath}`,
          color: 'sage',
          sourceFile: file.relativePath,
        });
      }
      continue;
    }

    // 3. Memos (numbered lines `1. xxx` or bullet `- xxx` inside memo files/sections)
    if (section === 'memos') {
      const memoMatch = /^(?:\d+\.\s+|[-*]\s+)(.+)$/.exec(line);
      const text = (memoMatch ? memoMatch[1] : line).trim();
      if (text && text.length >= 2) {
        memos.push({
          content: text,
          sourceFile: file.relativePath,
        });
      }
    }
  }

  return { tasks, shoppingList, memos, events };
}

export function parseObsidianFiles(files: ObsidianVirtualFile[]): ObsidianPullPayload {
  const tasks: ParsedObsidianTask[] = [];
  const shoppingList: ParsedObsidianShopping[] = [];
  const memos: ParsedObsidianMemo[] = [];
  const events: ParsedObsidianEvent[] = [];
  const longPlans: ParsedObsidianLongPlan[] = [];
  const scannedWorkbenchFiles: string[] = [];
  const scannedLongPlanFiles: string[] = [];

  for (const file of files) {
    if (file.folder === 'longPlans') {
      scannedLongPlanFiles.push(file.relativePath);
      const plan = parseLongPlanMarkdown(file);
      if (plan) longPlans.push(plan);
    } else {
      scannedWorkbenchFiles.push(file.relativePath);
      const parsed = parseWorkbenchMarkdown(file);
      tasks.push(...parsed.tasks);
      shoppingList.push(...parsed.shoppingList);
      memos.push(...parsed.memos);
      events.push(...parsed.events);
    }
  }

  return {
    tasks,
    shoppingList,
    memos,
    events,
    longPlans,
    scannedWorkbenchFiles,
    scannedLongPlanFiles,
  };
}

export function mergeObsidianPullIntoState(
  prev: WorkbenchState,
  payload: ObsidianPullPayload,
): { nextState: WorkbenchState; stats: ObsidianMergeStats } {
  const nowIso = new Date().toISOString();
  const stats: ObsidianMergeStats = {
    longPlansAdded: 0,
    longPlansUpdated: 0,
    tasksAdded: 0,
    tasksUpdated: 0,
    memosAdded: 0,
    shoppingAdded: 0,
    shoppingUpdated: 0,
    eventsAdded: 0,
  };

  // 1. Merge Long Plans
  const nextLongPlans: LongPlan[] = prev.longPlans.map((lp) => ({
    ...lp,
    milestones: lp.milestones.map((m) => ({ ...m })),
  }));
  for (const incoming of payload.longPlans) {
    const keyTitle = incoming.title.trim().toLowerCase();
    const existingIdx = nextLongPlans.findIndex(
      (lp) => (incoming.id && lp.id === incoming.id) || lp.title.trim().toLowerCase() === keyTitle,
    );
    if (existingIdx >= 0) {
      const target = nextLongPlans[existingIdx];
      const mergedMilestones: Milestone[] = target.milestones.map((m) => ({ ...m }));
      for (const ms of incoming.milestones) {
        const msKey = ms.title.trim().toLowerCase();
        const found = mergedMilestones.find((m) => m.title.trim().toLowerCase() === msKey);
        if (found) {
          found.done = ms.done;
        } else {
          mergedMilestones.push({ id: uid(), title: ms.title, done: ms.done });
        }
      }
      nextLongPlans[existingIdx] = {
        ...target,
        start: incoming.start || target.start,
        end: incoming.end || target.end,
        note: incoming.note || target.note,
        color: incoming.color || target.color,
        milestones: mergedMilestones,
      };
      stats.longPlansUpdated += 1;
    } else {
      nextLongPlans.push({
        id: incoming.id || uid(),
        title: incoming.title,
        start: incoming.start,
        end: incoming.end,
        note: incoming.note,
        color: incoming.color,
        milestones: incoming.milestones.map((m) => ({
          id: uid(),
          title: m.title,
          done: m.done,
        })),
        routines: [],
      });
      stats.longPlansAdded += 1;
    }
  }

  // 2. Merge Tasks (completed tasks auto-archive to Recycle Bin consistent with app rule)
  const nextTasks: TaskItem[] = prev.tasks.map((t) => ({ ...t }));
  for (const incoming of payload.tasks) {
    const key = incoming.title.trim().toLowerCase();
    const existingIdx = nextTasks.findIndex((t) => t.title.trim().toLowerCase() === key);
    if (existingIdx >= 0) {
      const target = nextTasks[existingIdx];
      const changed =
        target.done !== incoming.done ||
        target.quadrant !== incoming.quadrant ||
        (incoming.due && target.due !== incoming.due);
      if (changed) {
        nextTasks[existingIdx] = {
          ...target,
          quadrant: incoming.quadrant,
          due: incoming.due || target.due,
          time: incoming.time || target.time,
          done: incoming.done,
          completedAt: incoming.done ? target.completedAt || nowIso : null,
          deleted: incoming.done ? true : false,
          deletedAt: incoming.done ? target.deletedAt || nowIso : null,
        };
        stats.tasksUpdated += 1;
      }
    } else {
      nextTasks.unshift({
        id: uid(),
        title: incoming.title,
        note: incoming.note,
        due: incoming.due,
        time: incoming.time,
        priority: incoming.priority,
        tags: incoming.tags,
        repeat: 'none',
        quadrant: incoming.quadrant,
        done: incoming.done,
        completedAt: incoming.done ? nowIso : null,
        createdAt: nowIso,
        deleted: incoming.done,
        deletedAt: incoming.done ? nowIso : null,
        subtasks: [],
        focusMinutes: 0,
      });
      stats.tasksAdded += 1;
    }
  }

  // 3. Merge Memos (never auto-delete existing memos)
  const nextMemos: MemoItem[] = [...(prev.memos || [])];
  const existingMemoSet = new Set(nextMemos.map((m) => m.content.trim().toLowerCase()));
  for (const incoming of payload.memos) {
    const key = incoming.content.trim().toLowerCase();
    if (!key || existingMemoSet.has(key)) continue;
    nextMemos.push({
      id: uid(),
      content: incoming.content.trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    existingMemoSet.add(key);
    stats.memosAdded += 1;
  }

  // 4. Merge Shopping List
  const nextShopping: ShoppingItem[] = prev.shoppingList.map((s) => ({ ...s }));
  for (const incoming of payload.shoppingList) {
    const key = incoming.name.trim().toLowerCase();
    const existingIdx = nextShopping.findIndex((s) => s.name.trim().toLowerCase() === key);
    if (existingIdx >= 0) {
      const target = nextShopping[existingIdx];
      if (target.done !== incoming.done || (incoming.note && !target.note)) {
        nextShopping[existingIdx] = {
          ...target,
          done: incoming.done,
          starred: target.starred || incoming.starred,
          note: target.note || incoming.note,
        };
        stats.shoppingUpdated += 1;
      }
    } else {
      nextShopping.push({
        id: uid(),
        name: incoming.name,
        category: incoming.category,
        note: incoming.note,
        starred: incoming.starred,
        done: incoming.done,
      });
      stats.shoppingAdded += 1;
    }
  }

  // 5. Merge Calendar Events
  const nextEvents: CalendarEvent[] = [...prev.events];
  const existingEventKeys = new Set(
    nextEvents.map((e) => `${e.date}|${e.start}|${e.title.trim().toLowerCase()}`),
  );
  for (const incoming of payload.events) {
    const key = `${incoming.date}|${incoming.start}|${incoming.title.trim().toLowerCase()}`;
    if (existingEventKeys.has(key)) continue;
    nextEvents.push({
      id: uid(),
      title: incoming.title,
      date: incoming.date,
      start: incoming.start,
      end: incoming.end,
      note: incoming.note,
      color: incoming.color,
    });
    existingEventKeys.add(key);
    stats.eventsAdded += 1;
  }

  return {
    nextState: {
      ...prev,
      longPlans: nextLongPlans,
      tasks: nextTasks,
      memos: nextMemos,
      shoppingList: nextShopping,
      events: nextEvents,
      meta: { updatedAt: nowIso },
    },
    stats,
  };
}

export function sanitizeMarkdownFilename(rawTitle: string, fallback = '未命名计划'): string {
  const cleaned = rawTitle
    .replace(/[\\/:*?"<>|\r\n\t]+/g, '-')
    .replace(/\.+/g, '.')
    .replace(/^[-.\s]+|[-.\s]+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

export function mergeAutoSyncBlock(existingContent: string | null, generatedBlock: string, defaultDoc: string): string {
  if (!existingContent) return defaultDoc;
  const startIdx = existingContent.indexOf(AUTO_SYNC_START);
  const endIdx = existingContent.indexOf(AUTO_SYNC_END);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    return (
      existingContent.slice(0, startIdx) +
      generatedBlock +
      existingContent.slice(endIdx + AUTO_SYNC_END.length)
    );
  }
  return `${existingContent.trimEnd()}\n\n${generatedBlock}\n`;
}

export function generateWorkbenchOverviewMarkdown(state: WorkbenchState, dateStr = today()): {
  syncBlock: string;
  fullDoc: string;
} {
  const activeTasks = state.tasks.filter((t) => !t.deleted && !t.done);
  const todayEvents = state.events
    .filter((e) => e.date >= dateStr)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .slice(0, 10);
  const pendingShopping = state.shoppingList.filter((s) => !s.done);
  const memos = state.memos || [];

  const syncBlock = [
    AUTO_SYNC_START,
    `> 最近同步：${dateStr}（由拾光工作台自动更新）`,
    '',
    `- **未完成待办**：${activeTasks.length} 项（[[待办与四象限]]）`,
    `- **永久备忘录**：${memos.length} 条（[[备忘录]]）`,
    `- **待购清单**：${pendingShopping.length} 项（[[购物清单]]）`,
    `- **长期计划**：${state.longPlans.length} 项（见「长期计划」文件夹）`,
    ...(todayEvents.length > 0
      ? [
          '',
          '## 近期日程',
          ...todayEvents.map((e) => `- ${e.date} ${e.start}-${e.end} ${e.title}`),
        ]
      : []),
    AUTO_SYNC_END,
  ].join('\n');

  const fullDoc = [
    '---',
    'title: 拾光工作台总览',
    `updated: ${new Date().toISOString()}`,
    'tags: [拾光工作台, 总览]',
    '---',
    '',
    '# 拾光工作台总览',
    '',
    syncBlock,
    '',
    '## 个人笔记（不会被同步覆盖）',
    '',
  ].join('\n');

  return { syncBlock, fullDoc };
}

export function generateTasksMarkdown(state: WorkbenchState, dateStr = today()): string {
  const active = state.tasks.filter((t) => !t.deleted && !t.done);
  const doneRecent = state.tasks
    .filter((t) => t.done)
    .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')))
    .slice(0, 20);

  const quadrants: QuadrantKey[] = ['q1', 'q2', 'q3', 'q4'];
  const sections: string[] = [
    '---',
    'title: 待办与四象限',
    `updated: ${new Date().toISOString()}`,
    'tags: [拾光工作台, 待办, 四象限]',
    '---',
    '',
    '# 待办与四象限',
    '',
    `> 更新日期：${dateStr}｜在 Obsidian 中直接勾选或新增 \`- [ ] 任务\`，再点「从 Obsidian 拉取更新」即可同步回工作台。`,
    '',
  ];

  for (const q of quadrants) {
    const info = QUADRANT_INFO[q];
    const list = active.filter((t) => t.quadrant === q);
    sections.push(`## ${info.label}（${info.title}）`);
    if (list.length === 0) {
      sections.push('');
    } else {
      for (const t of list) {
        const metaParts: string[] = [];
        if (t.due) metaParts.push(`📅 ${t.due}`);
        if (t.time) metaParts.push(`⏰ ${t.time}`);
        const suffix = metaParts.length > 0 ? ` ${metaParts.join(' ')}` : '';
        sections.push(`- [ ] ${t.title}${suffix}`);
      }
      sections.push('');
    }
  }

  if (doneRecent.length > 0) {
    sections.push('## 最近已完成');
    for (const t of doneRecent) {
      sections.push(`- [x] ${t.title}${t.due ? ` 📅 ${t.due}` : ''}`);
    }
    sections.push('');
  }

  return sections.join('\n');
}

export function generateMemosMarkdown(state: WorkbenchState, dateStr = today()): string {
  const memos = state.memos || [];
  return [
    '---',
    'title: 备忘录',
    `updated: ${new Date().toISOString()}`,
    'tags: [拾光工作台, 备忘录]',
    '---',
    '',
    '# 备忘录',
    '',
    `> 更新日期：${dateStr}｜按序号排列，每行一条，新增内容可在工作台拉取同步。`,
    '',
    ...memos.map((m, idx) => `${idx + 1}. ${m.content.replace(/\n+/g, ' ')}`),
    '',
  ].join('\n');
}

export function generateShoppingMarkdown(state: WorkbenchState, dateStr = today()): string {
  const lines: string[] = [
    '---',
    'title: 购物清单',
    `updated: ${new Date().toISOString()}`,
    'tags: [拾光工作台, 购物清单]',
    '---',
    '',
    '# 购物清单',
    '',
    `> 更新日期：${dateStr}｜勾选或新增 \`- [ ] 物品\` 后可在工作台一键拉取同步。`,
    '',
  ];

  const grouped = new Map<string, ShoppingItem[]>();
  for (const item of state.shoppingList) {
    const cat = item.category || '其他';
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat)!.push(item);
  }

  const orderedCats = [...SHOPPING_CATS, ...Array.from(grouped.keys()).filter((c) => !SHOPPING_CATS.includes(c))];
  for (const cat of orderedCats) {
    const list = grouped.get(cat);
    if (!list || list.length === 0) continue;
    lines.push(`## ${cat}`);
    const sorted = [...list].sort((a, b) => Number(a.done) - Number(b.done));
    for (const item of sorted) {
      const star = item.starred ? '⭐ ' : '';
      const note = item.note ? ` — ${item.note}` : '';
      lines.push(`- [${item.done ? 'x' : ' '}] ${star}${item.name}${note}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function generateEventsMarkdown(state: WorkbenchState, dateStr = today()): string {
  const sorted = [...state.events].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  return [
    '---',
    'title: 日程规划',
    `updated: ${new Date().toISOString()}`,
    'tags: [拾光工作台, 日程]',
    '---',
    '',
    '# 日程规划',
    '',
    `> 更新日期：${dateStr}｜格式：\`- YYYY-MM-DD HH:MM-HH:MM 标题\``,
    '',
    ...sorted.map((e) => `- ${e.date} ${e.start}-${e.end} ${e.title}${e.note ? `（${e.note}）` : ''}`),
    '',
  ].join('\n');
}

export function generateLongPlanMarkdown(plan: LongPlan): {
  fileName: string;
  syncBlock: string;
  fullDoc: string;
} {
  const doneCount = plan.milestones.filter((m) => m.done).length;
  const totalCount = plan.milestones.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const syncBlock = [
    AUTO_SYNC_START,
    `> 周期：${plan.start} ~ ${plan.end} ｜ 进度：${doneCount}/${totalCount}（${pct}%）`,
    '',
    '## 里程碑清单',
    ...(plan.milestones.length > 0
      ? plan.milestones.map((m) => `- [${m.done ? 'x' : ' '}] ${m.title}`)
      : ['- [ ] 补充第一个阶段里程碑']),
    AUTO_SYNC_END,
  ].join('\n');

  const fullDoc = [
    '---',
    `id: ${plan.id}`,
    `title: ${plan.title}`,
    `start: ${plan.start}`,
    `end: ${plan.end}`,
    `color: ${plan.color}`,
    `updated: ${new Date().toISOString()}`,
    'tags: [长期计划, 拾光工作台]',
    '---',
    '',
    `# ${plan.title}`,
    '',
    ...(plan.note ? [plan.note, ''] : []),
    syncBlock,
    '',
    '## 复盘与笔记（不会被同步覆盖）',
    '',
  ].join('\n');

  return {
    fileName: `${sanitizeMarkdownFilename(plan.title, '长期计划')}.md`,
    syncBlock,
    fullDoc,
  };
}
