import { GoogleGenAI } from '@google/genai';

export interface IncomingImageInput {
  mimeType: string;
  data: string;
}

export interface WorkbenchContextSummary {
  today: string;
  weekday: string;
  activeTasks?: Array<{ title: string; due?: string; quadrant?: string; time?: string }>;
  pendingShopping?: Array<{ name: string; category?: string }>;
  recentMemos?: Array<{ index: number; content: string }>;
  upcomingEvents?: Array<{ title: string; date: string; start?: string; end?: string }>;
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
  quadrant?: 'q1' | 'q2' | 'q3' | 'q4';
  priority?: 'high' | 'medium' | 'low';
  color?: 'rose' | 'sage' | 'lavender' | 'sand';
  page?: string;
}

export interface WorkbenchCommandResult {
  reply: string;
  actions: WorkbenchAiAction[];
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_IMAGES = 4;
const MAX_IMAGE_BASE64_LEN = 5_600_000; // ~4.1 MB raw bytes
const MAX_TEXT_LEN = 4000;

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getGeminiClient(): GoogleGenAI {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error('GEMINI_API_KEY_MISSING');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export function validateAndNormalizeCommandInput(body: unknown): {
  text: string;
  images: IncomingImageInput[];
  context: WorkbenchContextSummary;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('请求内容格式无效');
  }
  const obj = body as Record<string, unknown>;
  const rawText = typeof obj.text === 'string' ? obj.text.trim() : '';
  if (rawText.length > MAX_TEXT_LEN) {
    throw new Error(`输入文字过长，请控制在 ${MAX_TEXT_LEN} 字以内`);
  }

  const rawImages = Array.isArray(obj.images) ? obj.images : [];
  if (rawImages.length > MAX_IMAGES) {
    throw new Error(`单次最多附加 ${MAX_IMAGES} 张图片`);
  }

  const images: IncomingImageInput[] = [];
  for (const item of rawImages) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('图片格式无效');
    }
    const imgObj = item as Record<string, unknown>;
    const mimeType = typeof imgObj.mimeType === 'string' ? imgObj.mimeType.trim().toLowerCase() : '';
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      throw new Error('仅支持 JPG、PNG、WebP 或 GIF 格式的图片');
    }
    let data = typeof imgObj.data === 'string' ? imgObj.data.trim() : '';
    const commaIdx = data.indexOf(',');
    if (data.startsWith('data:') && commaIdx !== -1) {
      data = data.slice(commaIdx + 1).trim();
    }
    if (!data || data.length > MAX_IMAGE_BASE64_LEN) {
      throw new Error('单张图片过大，请选择较小的图片');
    }
    if (!/^[A-Za-z0-9+/=\r\n]+$/.test(data)) {
      throw new Error('图片编码数据无效');
    }
    images.push({ mimeType, data: data.replace(/\s+/g, '') });
  }

  if (!rawText && images.length === 0) {
    throw new Error('请输入指令文字或添加至少一张图片');
  }

  const rawCtx =
    obj.context && typeof obj.context === 'object' && !Array.isArray(obj.context)
      ? (obj.context as Record<string, unknown>)
      : {};

  const todayStr =
    typeof rawCtx.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawCtx.today)
      ? rawCtx.today
      : new Date().toISOString().slice(0, 10);

  const weekdayStr = typeof rawCtx.weekday === 'string' ? rawCtx.weekday.slice(0, 16) : '';

  const safeTasks = Array.isArray(rawCtx.activeTasks)
    ? rawCtx.activeTasks
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        .slice(0, 40)
        .map((t) => ({
          title: String(t.title || '').slice(0, 120),
          due: typeof t.due === 'string' ? t.due.slice(0, 10) : '',
          quadrant: typeof t.quadrant === 'string' ? t.quadrant.slice(0, 4) : '',
          time: typeof t.time === 'string' ? t.time.slice(0, 10) : '',
        }))
        .filter((t) => t.title)
    : [];

  const safeShopping = Array.isArray(rawCtx.pendingShopping)
    ? rawCtx.pendingShopping
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .slice(0, 60)
        .map((s) => ({
          name: String(s.name || '').slice(0, 80),
          category: typeof s.category === 'string' ? s.category.slice(0, 30) : '',
        }))
        .filter((s) => s.name)
    : [];

  const safeMemos = Array.isArray(rawCtx.recentMemos)
    ? rawCtx.recentMemos
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .slice(0, 30)
        .map((m, idx) => ({
          index: Number.isFinite(Number(m.index)) ? Number(m.index) : idx + 1,
          content: String(m.content || '').slice(0, 200),
        }))
        .filter((m) => m.content)
    : [];

  const safeEvents = Array.isArray(rawCtx.upcomingEvents)
    ? rawCtx.upcomingEvents
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .slice(0, 30)
        .map((e) => ({
          title: String(e.title || '').slice(0, 120),
          date: typeof e.date === 'string' ? e.date.slice(0, 10) : '',
          start: typeof e.start === 'string' ? e.start.slice(0, 10) : '',
          end: typeof e.end === 'string' ? e.end.slice(0, 10) : '',
        }))
        .filter((e) => e.title)
    : [];

  return {
    text: rawText,
    images,
    context: {
      today: todayStr,
      weekday: weekdayStr,
      activeTasks: safeTasks,
      pendingShopping: safeShopping,
      recentMemos: safeMemos,
      upcomingEvents: safeEvents,
    },
  };
}

const COMMAND_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: '简洁友善的中文回复，总结识别到的图片内容或已规划的操作，或直接回答用户的查询。',
    },
    actions: {
      type: 'array',
      description: '需要在拾光工作台中执行的结构化操作列表；若用户只是提问或闲聊可返回空数组。',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: [
              'add_shopping',
              'complete_shopping',
              'delete_shopping',
              'add_task',
              'complete_task',
              'delete_task',
              'add_event',
              'add_memo',
              'delete_memo',
              'navigate',
            ],
          },
          title: { type: 'string', description: '任务或日程标题' },
          name: { type: 'string', description: '购物清单物品名称' },
          content: { type: 'string', description: '备忘录正文内容' },
          query: { type: 'string', description: '完成或删除时用于匹配现有条目的关键词或标题' },
          category: {
            type: 'string',
            enum: ['厨房用品与调料', '食材', '玩具', '日用护理与健康事项', '其他'],
            description: '购物清单分类',
          },
          note: { type: 'string', description: '备注说明' },
          starred: { type: 'boolean', description: '购物清单是否星标重点' },
          due: { type: 'string', description: '任务截止日期 YYYY-MM-DD' },
          date: { type: 'string', description: '日程日期 YYYY-MM-DD' },
          time: { type: 'string', description: '任务时间 HH:MM（24小时制）' },
          start: { type: 'string', description: '日程开始时间 HH:MM（24小时制）' },
          end: { type: 'string', description: '日程结束时间 HH:MM（24小时制）' },
          quadrant: {
            type: 'string',
            enum: ['q1', 'q2', 'q3', 'q4'],
            description: '四象限：q1重要且紧急、q2重要不紧急、q3紧急不重要、q4不重要不紧急',
          },
          priority: {
            type: 'string',
            enum: ['high', 'medium', 'low'],
            description: '任务优先级',
          },
          color: {
            type: 'string',
            enum: ['rose', 'sage', 'lavender', 'sand'],
            description: '日程颜色标签',
          },
          page: {
            type: 'string',
            enum: [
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
            ],
            description: '要跳转的工作台页面 ID',
          },
        },
        required: ['type'],
      },
    },
  },
  required: ['reply', 'actions'],
};

function buildSystemInstruction(ctx: WorkbenchContextSummary): string {
  const activeTaskText =
    ctx.activeTasks && ctx.activeTasks.length > 0
      ? ctx.activeTasks
          .map((t) => `- ${t.title}${t.due ? ` (${t.due}${t.time ? ` ${t.time}` : ''})` : ''}${t.quadrant ? ` [${t.quadrant}]` : ''}`)
          .join('\n')
      : '（暂无未完成待办）';

  const shoppingText =
    ctx.pendingShopping && ctx.pendingShopping.length > 0
      ? ctx.pendingShopping.map((s) => `- ${s.name}${s.category ? `（${s.category}）` : ''}`).join('\n')
      : '（暂无待购物品）';

  const memoText =
    ctx.recentMemos && ctx.recentMemos.length > 0
      ? ctx.recentMemos.map((m) => `${m.index}. ${m.content}`).join('\n')
      : '（暂无备忘录）';

  const eventText =
    ctx.upcomingEvents && ctx.upcomingEvents.length > 0
      ? ctx.upcomingEvents
          .map((e) => `- ${e.date} ${e.start || ''}${e.end ? `-${e.end}` : ''} ${e.title}`.trim())
          .join('\n')
      : '（暂无近期日程）';

  return `你是「拾光工作台」的智能管家。请根据用户的自然语言指令以及用户附带的图片（如有），解析意图并输出 JSON 格式的回复与可执行操作。

当前日期：${ctx.today} ${ctx.weekday}

【当前工作台摘要（供查询、匹配、避免重复）】
待办任务：
${activeTaskText}

待购购物清单：
${shoppingText}

现有备忘录：
${memoText}

近期日程：
${eventText}

【解析规则】
1. 相对日期（如“今天”“明天”“后天”“下周一”）必须严格以「当前日期 ${ctx.today}」推算为 YYYY-MM-DD 格式。
2. 购物清单（add_shopping）：
   - 自动将物品归入最合适的分类：'厨房用品与调料' | '食材' | '玩具' | '日用护理与健康事项' | '其他'。
   - 若一句话或一张图里包含多个物品，请拆分为多条 add_shopping 操作。
3. 待办与四象限（add_task）：
   - q1=重要且紧急，q2=重要不紧急，q3=紧急不重要，q4=不重要不紧急；默认 q2，priority 默认 medium。
   - 未指定日期时 due 默认填 ${ctx.today}。
4. 日程（add_event）：
   - 需要提供 title、date（YYYY-MM-DD）、start（HH:MM）、end（HH:MM，若未说明结束时间可默认比 start 晚 1 小时）。
5. 备忘录（add_memo）：
   - 备忘录会永久保留直至手动删除；适合零散笔记、灵感、地址、清单摘录、图片文字提取。
6. 图片理解规则：
   - 如果用户上传了图片（如聊天记录截图、会议通知、课程表、购物清单、小票、手写笔记、商品照片）：
     * 如果用户附带了明确指令（如“把图里的食材加入购物清单”“把截图里的日程加进日历”），严格按用户指令提取并生成对应 actions。
     * 如果用户只发了图片没写文字，请自动判断图片最适合录入的模块（如菜谱/商品/小票→购物清单，会议/票务/行程→日程，待办清单→待办任务，笔记/信息卡片→备忘录），提取清晰条目并生成对应 actions，并在 reply 中简要说明你从图里识别了什么。
7. 完成或删除现有条目时，请从上方摘要里准确匹配对应名称填入 query 字段；若只是查询工作台状态（如“我今天有什么安排？”），直接基于摘要在 reply 中回答并将 actions 设为空数组。
8. 严格输出符合 JSON Schema 的有效 JSON，回复简明清晰（一般 1-3 句）。`;
}

export async function runWorkbenchAiCommand(body: unknown): Promise<WorkbenchCommandResult> {
  const { text, images, context } = validateAndNormalizeCommandInput(body);
  const ai = getGeminiClient();

  const contentBlocks: Array<
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'text'; text: string }
  > = [];

  for (const img of images) {
    contentBlocks.push({
      type: 'image',
      mime_type: img.mimeType,
      data: img.data,
    });
  }

  contentBlocks.push({
    type: 'text',
    text:
      text ||
      '请识别图片中的关键信息，并自动整理并添加到拾光工作台最合适的模块（购物清单、日程、待办或备忘录）中。',
  });

  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: contentBlocks,
        system_instruction: buildSystemInstruction(context),
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COMMAND_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawSteps = (interaction as unknown as { outputs?: Array<{ text?: unknown }> }).outputs;
      const rawTextFromOutputs = Array.isArray(rawSteps)
        ? rawSteps
            .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
            .join('')
            .trim()
        : '';
      const rawOutput = (interaction.output_text?.trim() || rawTextFromOutputs).trim();
      if (!rawOutput) {
        throw new Error('模型未返回有效结果，请重试');
      }
      const cleanedJson = rawOutput
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const parsed = JSON.parse(cleanedJson) as Partial<WorkbenchCommandResult>;
      const reply = typeof parsed.reply === 'string' && parsed.reply.trim() ? parsed.reply.trim() : '已为你处理完成。';
      const actions = Array.isArray(parsed.actions)
        ? parsed.actions.filter((a): a is WorkbenchAiAction => Boolean(a && typeof a === 'object' && typeof a.type === 'string'))
        : [];
      return { reply, actions };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        attempt < maxAttempts &&
        (/503|500|UNAVAILABLE|DEADLINE_EXCEEDED|fetch failed|ECONNRESET/i.test(msg));
      if (!isRetryable) break;
      await new Promise((r) => setTimeout(r, 600 * attempt));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini 指令解析失败');
}
