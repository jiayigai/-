import type {
  AccentKey,
  CalendarEvent,
  LongPlan,
  LongPlanRoutine,
  MemoItem,
  Milestone,
  PriorityLevel,
  QuadrantKey,
  RoutineCadence,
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
const diffDaysIso = (laterIso: string, earlierIso: string) => {
  const [y1, m1, d1] = laterIso.split('-').map(Number);
  const [y2, m2, d2] = earlierIso.split('-').map(Number);
  const a = new Date(y1, (m1 || 1) - 1, d1 || 1).getTime();
  const b = new Date(y2, (m2 || 1) - 1, d2 || 1).getTime();
  return Math.round((a - b) / 86400000);
};
const weekdayIso = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getDay(); // 0=Sun..6=Sat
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

export interface ParsedObsidianRoutine {
  title: string;
  cadence: RoutineCadence;
  targetCount?: number;
  intervalDays?: number;
  syncToTodo?: boolean;
}

export interface ParsedObsidianLongPlan {
  id?: string;
  title: string;
  start: string;
  end: string;
  note: string;
  color: AccentKey;
  milestones: Array<{ title: string; done: boolean }>;
  routines: ParsedObsidianRoutine[];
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

function extractInlineDate(line: string, fallbackYear: number): string | null {
  const isoMatch = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(line);
  if (isoMatch) {
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${isoMatch[1]}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const zhFullMatch = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/.exec(line);
  if (zhFullMatch) {
    return `${zhFullMatch[1]}-${zhFullMatch[2].padStart(2, '0')}-${zhFullMatch[3].padStart(2, '0')}`;
  }
  const zhShortMatch = /(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/.exec(line);
  if (zhShortMatch) {
    return `${fallbackYear}-${zhShortMatch[1].padStart(2, '0')}-${zhShortMatch[2].padStart(2, '0')}`;
  }
  return null;
}

function parseCnNumber(raw: string): number {
  const map: Record<string, number> = {
    一: 1,
    二: 2,
    两: 2,
    俩: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10,
    半: 0.5,
  };
  const trimmed = raw.trim();
  const num = Number(trimmed);
  if (Number.isFinite(num) && num > 0) return num;
  if (trimmed in map) return map[trimmed];
  if (trimmed.startsWith('十') && trimmed.length === 2 && trimmed[1] in map) {
    return 10 + map[trimmed[1]];
  }
  return NaN;
}

function extractDurationDays(line: string): number | null {
  // Match "1-2个月" / "2个月" / "3 个月" / "半年" / "1年" / "8周" / "60天"
  if (/半年/.test(line)) return 180;
  const yearMatch = /(?:周期|为期|持续|坚持|计划)?[：:\s]*(\d+|[一二两三])\s*年/.exec(line);
  if (yearMatch) {
    const n = parseCnNumber(yearMatch[1]);
    if (Number.isFinite(n) && n >= 1 && n <= 5) return Math.round(n * 365);
  }
  const monthRange = /(\d+|[一二两三四五六七八九十]+)\s*[-–~至到]\s*(\d+|[一二两三四五六七八九十]+)\s*个?月/.exec(line);
  if (monthRange) {
    const hi = parseCnNumber(monthRange[2]);
    if (Number.isFinite(hi) && hi > 0 && hi <= 24) return Math.round(hi * 30);
  }
  const monthMatch = /(?:周期|为期|持续|坚持|目标|时长|共计?)?[：:\s]*(\d+|[一二两三四五六七八九十]+)\s*个月/.exec(line);
  if (monthMatch) {
    const n = parseCnNumber(monthMatch[1]);
    if (Number.isFinite(n) && n > 0 && n <= 24) return Math.round(n * 30);
  }
  const weekRange = /(\d+|[一二两三四五六七八九十]+)\s*[-–~至到]\s*(\d+|[一二两三四五六七八九十]+)\s*周/.exec(line);
  if (weekRange) {
    const hi = parseCnNumber(weekRange[2]);
    if (Number.isFinite(hi) && hi > 0 && hi <= 52) return Math.round(hi * 7);
  }
  const weekMatch = /(?:周期|为期|持续|坚持|共|时长)[：:\s]*(\d+|[一二两三四五六七八九十]+)\s*周/.exec(line);
  if (weekMatch) {
    const n = parseCnNumber(weekMatch[1]);
    if (Number.isFinite(n) && n > 0 && n <= 52) return Math.round(n * 7);
  }
  const dayMatch = /(?:周期|为期|持续|坚持|共|时长|打卡)?[：:\s]*(\d{1,3})\s*天(?:计划|周期|打卡)?/.exec(line);
  if (dayMatch && !/每\s*\d+\s*天/.test(line)) {
    const n = Number(dayMatch[1]);
    if (Number.isFinite(n) && n >= 3 && n <= 365) return n;
  }
  return null;
}

function detectRoutineCadence(text: string): {
  cadence: RoutineCadence;
  targetCount?: number;
  intervalDays?: number;
} | null {
  // Specific interval: 每 N 天 / 每隔 N 天 / N 天一次 / 隔天 / 每两周 / 每月一次
  if (/隔天|每隔一天|每[2二两]天|[2二两]天一次/.test(text)) {
    return { cadence: 'every_n_days', intervalDays: 2 };
  }
  if (/每[2二两]周|双周/.test(text)) {
    return { cadence: 'every_n_days', intervalDays: 14 };
  }
  if (/每月[1一]?次|每[3三]0天/.test(text)) {
    return { cadence: 'every_n_days', intervalDays: 30 };
  }
  const everyN = /每隔?\s*(\d+|[二两三四五六七八九十])\s*天|(\d+|[二两三四五六七八九十])\s*天\s*[1一]次/.exec(text);
  if (everyN) {
    const n = parseCnNumber(everyN[1] || everyN[2] || '');
    if (Number.isFinite(n) && n >= 2 && n <= 30) {
      return { cadence: 'every_n_days', intervalDays: Math.round(n) };
    }
  }

  // Weekly N times or explicit weekdays
  const weeklyRange = /(?:每|一)周\s*(\d+|[一二两三四五六七])\s*[-–~至到]\s*(\d+|[一二两三四五六七])\s*次/.exec(text);
  if (weeklyRange) {
    const hi = parseCnNumber(weeklyRange[2]);
    if (Number.isFinite(hi) && hi >= 1 && hi <= 7) {
      return { cadence: 'weekly_n', targetCount: Math.round(hi) };
    }
  }
  const weeklyN = /(?:每|一)周\s*(\d+|[一二两三四五六七])\s*次/.exec(text);
  if (weeklyN) {
    const n = parseCnNumber(weeklyN[1]);
    if (Number.isFinite(n) && n >= 1 && n <= 7) {
      return { cadence: 'weekly_n', targetCount: Math.round(n) };
    }
  }
  const explicitWeekdays = extractExplicitWeekdays(text);
  if (explicitWeekdays.length > 0) {
    return { cadence: 'weekly_n', targetCount: Math.min(7, explicitWeekdays.length) };
  }
  if (/每周|一周一次|每星期/.test(text)) {
    return { cadence: 'weekly_n', targetCount: 1 };
  }

  // Daily
  if (/每日|每天|天天|早晚各|每天早晚|日常必做/.test(text)) {
    return { cadence: 'daily' };
  }

  return null;
}

export function extractExplicitWeekdays(text: string): number[] {
  const days = new Set<number>();
  if (/每?周末/.test(text)) {
    days.add(6);
    days.add(0);
  }
  if (/工作日/.test(text)) {
    [1, 2, 3, 4, 5].forEach((d) => days.add(d));
  }
  // Match patterns like "周一、三、五" or "周二四六" or "星期一 星期三"
  const groupRegex = /(?:每周|每星期|周|星期)([一二三四五六日天、,，\s和与]+)/g;
  const charMap: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    日: 0,
    天: 0,
  };
  for (const m of text.matchAll(groupRegex)) {
    const seq = m[1] || '';
    for (const ch of seq) {
      if (ch in charMap) days.add(charMap[ch]);
    }
  }
  return Array.from(days).sort((a, b) => a - b);
}

const DEFAULT_WEEKLY_PATTERNS: Record<number, number[]> = {
  1: [1], // Mon
  2: [2, 5], // Tue, Fri
  3: [1, 3, 5], // Mon, Wed, Fri
  4: [1, 2, 4, 6], // Mon, Tue, Thu, Sat
  5: [1, 2, 3, 4, 5], // Mon-Fri
  6: [1, 2, 3, 4, 5, 6], // Mon-Sat
  7: [0, 1, 2, 3, 4, 5, 6],
};

export function isRoutineScheduledOnDate(
  plan: Pick<LongPlan, 'start' | 'end'>,
  routine: Pick<LongPlanRoutine, 'title' | 'cadence' | 'targetCount' | 'intervalDays'>,
  dateStr: string,
): boolean {
  if (dateStr < plan.start || dateStr > plan.end) return false;
  if (routine.cadence === 'daily') return true;
  if (routine.cadence === 'every_n_days') {
    const interval = Math.max(2, Number(routine.intervalDays) || 3);
    const diff = diffDaysIso(dateStr, plan.start);
    return diff >= 0 && diff % interval === 0;
  }
  // weekly_n
  const wd = weekdayIso(dateStr);
  const explicit = extractExplicitWeekdays(routine.title);
  if (explicit.length > 0) {
    return explicit.includes(wd);
  }
  const target = Math.min(7, Math.max(1, Number(routine.targetCount) || 3));
  const pattern = DEFAULT_WEEKLY_PATTERNS[target] || DEFAULT_WEEKLY_PATTERNS[3];
  return pattern.includes(wd);
}

export function formatRoutineCadenceLabel(
  r: Pick<LongPlanRoutine, 'cadence' | 'targetCount' | 'intervalDays'>,
): string {
  if (r.cadence === 'daily') return '每日';
  if (r.cadence === 'weekly_n') return `每周 ${r.targetCount || 3} 次`;
  return `每 ${r.intervalDays || 3} 天一次`;
}

export function inferRoutinesFromExistingPlan(plan: LongPlan): LongPlanRoutine[] {
  const candidates: string[] = [
    ...(plan.milestones || []).map((m) => m.title),
    ...(plan.note || '').split(/[\n；;]+/),
  ];
  const seen = new Set<string>();
  const out: LongPlanRoutine[] = [];
  for (const raw of candidates) {
    const clean = raw.trim();
    if (!clean || clean.length < 2) continue;
    const cadence = detectRoutineCadence(clean);
    if (!cadence) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `rt_${uid()}`,
      title: clean.slice(0, 60),
      cadence: cadence.cadence,
      ...(cadence.cadence === 'weekly_n' ? { targetCount: cadence.targetCount || 3 } : {}),
      ...(cadence.cadence === 'every_n_days' ? { intervalDays: cadence.intervalDays || 3 } : {}),
      logs: [],
      syncToTodo: true,
    });
  }
  return out;
}

export function parseLongPlanMarkdownWithEvents(file: ObsidianVirtualFile): {
  plan: ParsedObsidianLongPlan | null;
  events: ParsedObsidianEvent[];
} {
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
  if (!title) return { plan: null, events: [] };

  const todayStr = today();
  const fallbackYear = Number(todayStr.slice(0, 4)) || new Date().getFullYear();
  let start = /^\d{4}-\d{2}-\d{2}$/.test(meta.start || '') ? meta.start : '';
  let end = /^\d{4}-\d{2}-\d{2}$/.test(meta.end || '') ? meta.end : '';
  let hasExplicitEnd = Boolean(end);
  let inferredDurationDays: number | null = null;

  const color: AccentKey = VALID_COLORS.has(meta.color as AccentKey) ? (meta.color as AccentKey) : 'sage';
  const milestones: Array<{ title: string; done: boolean }> = [];
  const routines: ParsedObsidianRoutine[] = [];
  const routineKeySet = new Set<string>();
  const events: ParsedObsidianEvent[] = [];
  const pendingRelativeMilestones: Array<{ title: string; offsetDays: number }> = [];
  const noteLines: string[] = [];

  let sectionCadence: { cadence: RoutineCadence; targetCount?: number; intervalDays?: number } | null = null;
  let inRoutineSection = false;
  let inMilestoneSection = false;

  const pushRoutine = (
    rawTitle: string,
    cad: { cadence: RoutineCadence; targetCount?: number; intervalDays?: number },
  ) => {
    const cleanTitle = rawTitle
      .replace(/[·|｜]\s*(?:每日|每天|每周\s*\d+\s*次|每\s*\d+\s*天一次)\s*$/, '')
      .replace(/^[-*•\d.]+\s*/, '')
      .trim();
    if (!cleanTitle) return;
    const key = cleanTitle.toLowerCase();
    if (routineKeySet.has(key)) return;
    routineKeySet.add(key);
    routines.push({
      title: cleanTitle,
      cadence: cad.cadence,
      ...(cad.cadence === 'weekly_n' ? { targetCount: cad.targetCount || 3 } : {}),
      ...(cad.cadence === 'every_n_days' ? { intervalDays: cad.intervalDays || 3 } : {}),
      syncToTodo: true,
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === AUTO_SYNC_START || line === AUTO_SYNC_END) continue;
    if (/^#\s+/.test(line)) {
      const d = extractDurationDays(line);
      if (d && !inferredDurationDays) inferredDurationDays = d;
      continue;
    }

    // Track section headings (e.g. ## 周期执行项, ## 每日执行, ## 每周 3 次, ## 里程碑)
    const headingMatch = /^#{2,6}\s+(.+)$/.exec(line);
    if (headingMatch) {
      const h = headingMatch[1].trim();
      const headingCadence = detectRoutineCadence(h);
      if (/周期执行|周期习惯|循环任务|频率|执行计划|打卡/.test(h) || headingCadence) {
        inRoutineSection = true;
        inMilestoneSection = false;
        sectionCadence = headingCadence;
      } else if (/里程碑|阶段目标|阶段评估|验收|节点/.test(h)) {
        inMilestoneSection = true;
        inRoutineSection = false;
        sectionCadence = null;
      } else {
        inRoutineSection = false;
        inMilestoneSection = false;
        sectionCadence = null;
      }
      continue;
    }

    // Extract date ranges: 2026-12-01 ~ 2027-03-01 / 2026.12.01-2027.03.01 / 12月18日-1月18日
    const isoRangeMatch =
      /(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})\s*(?:~|至|到|-|—|–)\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})/.exec(line);
    if (isoRangeMatch) {
      const s = extractInlineDate(isoRangeMatch[1], fallbackYear);
      const e = extractInlineDate(isoRangeMatch[2], fallbackYear);
      if (s && !start) start = s;
      if (e && !end) {
        end = e;
        hasExplicitEnd = true;
      }
      continue;
    }
    const zhRangeMatch =
      /(\d{1,2}\s*月\s*\d{1,2}\s*[日号]?)\s*(?:~|至|到|-|—|–)\s*(\d{1,2}\s*月\s*\d{1,2}\s*[日号]?)/.exec(line);
    if (zhRangeMatch) {
      const s = extractInlineDate(zhRangeMatch[1], fallbackYear);
      let e = extractInlineDate(zhRangeMatch[2], fallbackYear);
      if (s && e && e < s) {
        // Cross-year range e.g. 12月18日 ~ 2月18日 -> next year
        e = extractInlineDate(zhRangeMatch[2], fallbackYear + 1);
      }
      if (s && !start) start = s;
      if (e && !end) {
        end = e;
        hasExplicitEnd = true;
      }
      continue;
    }
    const startMatch = /(?:开始|起始|启动|start)[：:]\s*([^\s｜|]+)/i.exec(line);
    if (startMatch && !start) {
      const s = extractInlineDate(startMatch[1], fallbackYear);
      if (s) {
        start = s;
        continue;
      }
    }
    const endMatch = /(?:结束|截止|目标日期|end)[：:]\s*([^\s｜|]+)/i.exec(line);
    if (endMatch && !end) {
      const e = extractInlineDate(endMatch[1], fallbackYear);
      if (e) {
        end = e;
        hasExplicitEnd = true;
        continue;
      }
    }

    // Detect duration phrases like "周期：60天" / "坚持 1–2 个月" / "为期 8 周"
    if (!hasExplicitEnd && !inferredDurationDays) {
      const d = extractDurationDays(line);
      if (d) inferredDurationDays = d;
    }

    // Checkbox items (- [ ] / - [x])
    const cbMatch = /^[-*]\s+\[([ xX])\]\s+(.+)$/.exec(line);
    if (cbMatch) {
      const done = cbMatch[1].toLowerCase() === 'x';
      const itemText = cbMatch[2].trim();
      if (!itemText) continue;

      const inlineCadence = detectRoutineCadence(itemText);
      if ((inRoutineSection || inlineCadence) && !inMilestoneSection) {
        pushRoutine(itemText, inlineCadence || sectionCadence || { cadence: 'daily' });
        continue;
      }

      milestones.push({ title: itemText, done });

      // Dated milestone -> Calendar event
      const evDate = extractInlineDate(itemText, fallbackYear);
      if (evDate) {
        const timeRange = /(\d{1,2}:\d{2})(?:\s*[-~至]\s*(\d{1,2}:\d{2}))?/.exec(itemText);
        const evStart = timeRange ? timeRange[1].padStart(5, '0') : '09:00';
        const evEnd = timeRange?.[2] ? timeRange[2].padStart(5, '0') : addOneHour(evStart);
        const cleanLabel = itemText
          .replace(/📅\s*\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/g, '')
          .replace(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/g, '')
          .replace(/\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*[日号]?/g, '')
          .replace(/\d{1,2}\s*月\s*\d{1,2}\s*[日号]/g, '')
          .replace(/\d{1,2}:\d{2}(?:\s*[-~至]\s*\d{1,2}:\d{2})?/g, '')
          .trim();
        events.push({
          title: `[${title}] ${cleanLabel || itemText}`,
          date: evDate,
          start: evStart,
          end: evEnd,
          note: `来自 Obsidian 长期计划：${file.relativePath}`,
          color,
          sourceFile: file.relativePath,
        });
      } else {
        // Stage milestone e.g. "第 2 周评估" / "第 1 个月复盘"
        const wkMatch = /第\s*(\d+|[一二两三四五六七八九十]+)\s*周/.exec(itemText);
        const moMatch = /第\s*(\d+|[一二两三四五六七八九十]+)\s*个月/.exec(itemText);
        if (wkMatch) {
          const w = parseCnNumber(wkMatch[1]);
          if (Number.isFinite(w) && w >= 1 && w <= 52) {
            pendingRelativeMilestones.push({ title: itemText, offsetDays: Math.round(w * 7 - 1) });
          }
        } else if (moMatch) {
          const m = parseCnNumber(moMatch[1]);
          if (Number.isFinite(m) && m >= 1 && m <= 24) {
            pendingRelativeMilestones.push({ title: itemText, offsetDays: Math.round(m * 30 - 1) });
          }
        }
      }
      continue;
    }

    // Bullet / numbered list items (- xxx / 1. xxx)
    if (/^[-*•]\s+|^\d+\.\s+/.test(line)) {
      const itemText = line.replace(/^[-*•]\s+|^\d+\.\s+/, '').trim();
      if (!itemText) continue;

      const inlineCadence = detectRoutineCadence(itemText);
      if (inRoutineSection || inlineCadence) {
        pushRoutine(itemText, inlineCadence || sectionCadence || { cadence: 'daily' });
        continue;
      }

      const evDate = extractInlineDate(itemText, fallbackYear);
      if (evDate) {
        const timeRange = /(\d{1,2}:\d{2})(?:\s*[-~至]\s*(\d{1,2}:\d{2}))?/.exec(itemText);
        const evStart = timeRange ? timeRange[1].padStart(5, '0') : '09:00';
        const evEnd = timeRange?.[2] ? timeRange[2].padStart(5, '0') : addOneHour(evStart);
        const cleanLabel = itemText
          .replace(/📅\s*\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/g, '')
          .replace(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/g, '')
          .replace(/\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*[日号]?/g, '')
          .replace(/\d{1,2}\s*月\s*\d{1,2}\s*[日号]/g, '')
          .replace(/\d{1,2}:\d{2}(?:\s*[-~至]\s*\d{1,2}:\d{2})?/g, '')
          .replace(/^[：:、\s-]+/, '')
          .trim();
        if (cleanLabel) {
          events.push({
            title: `[${title}] ${cleanLabel}`,
            date: evDate,
            start: evStart,
            end: evEnd,
            note: `来自 Obsidian 长期计划：${file.relativePath}`,
            color,
            sourceFile: file.relativePath,
          });
        }
        continue;
      }

      if (inMilestoneSection) {
        milestones.push({ title: itemText, done: false });
        continue;
      }
    }

    // Collect concise plain description lines (skip metadata callouts)
    if (!/^>\s*(?:更新|同步|由拾光|周期)/.test(line)) {
      const cleaned = line.replace(/^>\s*/, '').trim();
      if (cleaned && noteLines.length < 6) {
        noteLines.push(cleaned);
      }
    }
  }

  if (!start) start = todayStr;
  if (!end || end < start) {
    const days = inferredDurationDays || 90;
    end = addDays(start, Math.max(1, days - 1));
    if (inferredDurationDays) hasExplicitEnd = true;
  }

  // Convert week/month relative milestones into dated calendar events
  for (const rel of pendingRelativeMilestones) {
    const targetDate = addDays(start, rel.offsetDays);
    if (targetDate <= addDays(end, 7)) {
      events.push({
        title: `[${title}] ${rel.title}`,
        date: targetDate,
        start: '10:00',
        end: '11:00',
        note: `来自 Obsidian 长期计划阶段节点：${file.relativePath}`,
        color,
        sourceFile: file.relativePath,
      });
    }
  }

  if (hasExplicitEnd && !events.some((e) => e.date === end && e.title.includes(title))) {
    events.push({
      title: `[长期计划节点] ${title} 截止`,
      date: end,
      start: '18:00',
      end: '19:00',
      note: `来自 Obsidian 长期计划：${file.relativePath}`,
      color,
      sourceFile: file.relativePath,
    });
  }

  const note = (meta.note || noteLines.join(' ')).trim().slice(0, 400);

  return {
    plan: {
      id: meta.id || undefined,
      title,
      start,
      end,
      note,
      color,
      milestones,
      routines,
      sourceFile: file.relativePath,
    },
    events,
  };
}

export function parseLongPlanMarkdown(file: ObsidianVirtualFile): ParsedObsidianLongPlan | null {
  return parseLongPlanMarkdownWithEvents(file).plan;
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
      const { plan, events: planEvents } = parseLongPlanMarkdownWithEvents(file);
      if (plan) longPlans.push(plan);
      if (planEvents.length > 0) events.push(...planEvents);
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

  // 1. Merge Long Plans (including milestones & periodic routines)
  const nextLongPlans: LongPlan[] = prev.longPlans.map((lp) => ({
    ...lp,
    milestones: lp.milestones.map((m) => ({ ...m })),
    routines: (lp.routines || []).map((r) => ({ ...r, logs: [...(r.logs || [])] })),
  }));
  for (const incoming of payload.longPlans) {
    const keyTitle = incoming.title.trim().toLowerCase();
    const existingIdx = nextLongPlans.findIndex(
      (lp) => (incoming.id && lp.id === incoming.id) || lp.title.trim().toLowerCase() === keyTitle,
    );
    const incomingRoutines = Array.isArray(incoming.routines) ? incoming.routines : [];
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
      const mergedRoutines: LongPlanRoutine[] = (target.routines || []).map((r) => ({
        ...r,
        logs: [...(r.logs || [])],
      }));
      for (const rt of incomingRoutines) {
        const rtKey = rt.title.trim().toLowerCase();
        const found = mergedRoutines.find((r) => r.title.trim().toLowerCase() === rtKey);
        if (found) {
          found.cadence = rt.cadence;
          if (rt.cadence === 'weekly_n') found.targetCount = rt.targetCount || 3;
          if (rt.cadence === 'every_n_days') found.intervalDays = rt.intervalDays || 3;
        } else {
          mergedRoutines.push({
            id: `rt_${uid()}`,
            title: rt.title,
            cadence: rt.cadence,
            ...(rt.cadence === 'weekly_n' ? { targetCount: rt.targetCount || 3 } : {}),
            ...(rt.cadence === 'every_n_days' ? { intervalDays: rt.intervalDays || 3 } : {}),
            logs: [],
            syncToTodo: rt.syncToTodo !== false,
          });
        }
      }
      nextLongPlans[existingIdx] = {
        ...target,
        start: incoming.start || target.start,
        end: incoming.end || target.end,
        note: incoming.note || target.note,
        color: incoming.color || target.color,
        milestones: mergedMilestones,
        routines: mergedRoutines,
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
        routines: incomingRoutines.map((rt) => ({
          id: `rt_${uid()}`,
          title: rt.title,
          cadence: rt.cadence,
          ...(rt.cadence === 'weekly_n' ? { targetCount: rt.targetCount || 3 } : {}),
          ...(rt.cadence === 'every_n_days' ? { intervalDays: rt.intervalDays || 3 } : {}),
          logs: [],
          syncToTodo: rt.syncToTodo !== false,
        })),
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

  const routinesList = Array.isArray(plan.routines) ? plan.routines : [];
  const syncBlock = [
    AUTO_SYNC_START,
    `> 周期：${plan.start} ~ ${plan.end} ｜ 进度：${doneCount}/${totalCount}（${pct}%）`,
    ...(routinesList.length > 0
      ? [
          '',
          '## 周期执行项',
          ...routinesList.map((r) => `- ${r.title} · ${formatRoutineCadenceLabel(r)}`),
        ]
      : []),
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
