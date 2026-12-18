import type { WorkbenchState } from '../types/workbench';
import {
  parseObsidianFiles,
  type ObsidianPullPayload,
  type ObsidianVirtualFile,
} from './obsidianMarkdown';
import { buildApiUrl } from './serverEndpoint';

export interface ObsidianFolderPrefs {
  workbenchDir: string;
  longPlansDir: string;
}

export interface ObsidianServerStatus {
  usingFallbackDir: boolean;
  workbenchDir: string;
  longPlansDir: string;
  workbenchExists: boolean;
  longPlansExists: boolean;
  workbenchFiles: Array<{ path: string; updatedAt: string }>;
  longPlanFiles: Array<{ path: string; updatedAt: string }>;
}

export interface ObsidianPushApiResult {
  syncedAt: string;
  usingFallbackDir: boolean;
  workbenchDir: string;
  longPlansDir: string;
  writtenFiles: string[];
}

const PREFS_KEY = 'shiguang-obsidian-folders-v1';

export function loadObsidianFolderPrefs(): ObsidianFolderPrefs {
  if (typeof window === 'undefined') {
    return { workbenchDir: '工作台', longPlansDir: '长期计划' };
  }
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { workbenchDir: '工作台', longPlansDir: '长期计划' };
    const parsed = JSON.parse(raw) as Partial<ObsidianFolderPrefs>;
    return {
      workbenchDir: typeof parsed.workbenchDir === 'string' && parsed.workbenchDir.trim()
        ? parsed.workbenchDir.trim()
        : '工作台',
      longPlansDir: typeof parsed.longPlansDir === 'string' && parsed.longPlansDir.trim()
        ? parsed.longPlansDir.trim()
        : '长期计划',
    };
  } catch {
    return { workbenchDir: '工作台', longPlansDir: '长期计划' };
  }
}

export function saveObsidianFolderPrefs(prefs: ObsidianFolderPrefs): ObsidianFolderPrefs {
  const clean: ObsidianFolderPrefs = {
    workbenchDir: prefs.workbenchDir.trim() || '工作台',
    longPlansDir: prefs.longPlansDir.trim() || '长期计划',
  };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

export async function fetchObsidianStatus(
  authHeaders: Record<string, string>,
  prefs: ObsidianFolderPrefs,
): Promise<ObsidianServerStatus> {
  const qs = new URLSearchParams({
    workbenchDir: prefs.workbenchDir,
    longPlansDir: prefs.longPlansDir,
  });
  const res = await fetch(buildApiUrl(`/api/obsidian/status?${qs.toString()}`), {
    method: 'GET',
    headers: { ...authHeaders },
  });
  const data = (await res.json().catch(() => ({}))) as Partial<ObsidianServerStatus> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `无法读取 Obsidian 状态 (${res.status})`);
  }
  return {
    usingFallbackDir: Boolean(data.usingFallbackDir),
    workbenchDir: data.workbenchDir || prefs.workbenchDir,
    longPlansDir: data.longPlansDir || prefs.longPlansDir,
    workbenchExists: Boolean(data.workbenchExists),
    longPlansExists: Boolean(data.longPlansExists),
    workbenchFiles: Array.isArray(data.workbenchFiles) ? data.workbenchFiles : [],
    longPlanFiles: Array.isArray(data.longPlanFiles) ? data.longPlanFiles : [],
  };
}

export async function pullFromServerObsidian(
  authHeaders: Record<string, string>,
  prefs: ObsidianFolderPrefs,
): Promise<ObsidianPullPayload & { usingFallbackDir: boolean }> {
  const res = await fetch(buildApiUrl('/api/obsidian/pull'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      workbenchDir: prefs.workbenchDir,
      longPlansDir: prefs.longPlansDir,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<ObsidianPullPayload> & {
    usingFallbackDir?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `拉取 Obsidian 失败 (${res.status})`);
  }
  return {
    tasks: Array.isArray(data.tasks) ? data.tasks : [],
    shoppingList: Array.isArray(data.shoppingList) ? data.shoppingList : [],
    memos: Array.isArray(data.memos) ? data.memos : [],
    events: Array.isArray(data.events) ? data.events : [],
    longPlans: Array.isArray(data.longPlans) ? data.longPlans : [],
    scannedWorkbenchFiles: Array.isArray(data.scannedWorkbenchFiles) ? data.scannedWorkbenchFiles : [],
    scannedLongPlanFiles: Array.isArray(data.scannedLongPlanFiles) ? data.scannedLongPlanFiles : [],
    usingFallbackDir: Boolean(data.usingFallbackDir),
  };
}

export async function pushToServerObsidian(
  authHeaders: Record<string, string>,
  state: WorkbenchState,
  prefs: ObsidianFolderPrefs,
): Promise<ObsidianPushApiResult> {
  const res = await fetch(buildApiUrl('/api/obsidian/push'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      workbenchDir: prefs.workbenchDir,
      longPlansDir: prefs.longPlansDir,
      state,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<ObsidianPushApiResult> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `推送到 Obsidian 失败 (${res.status})`);
  }
  return {
    syncedAt: data.syncedAt || new Date().toISOString(),
    usingFallbackDir: Boolean(data.usingFallbackDir),
    workbenchDir: data.workbenchDir || prefs.workbenchDir,
    longPlansDir: data.longPlansDir || prefs.longPlansDir,
    writtenFiles: Array.isArray(data.writtenFiles) ? data.writtenFiles : [],
  };
}

export async function parseLocalObsidianDirectoryFiles(
  fileList: FileList | File[],
  prefs: ObsidianFolderPrefs,
): Promise<ObsidianPullPayload> {
  const wbName = prefs.workbenchDir.trim() || '工作台';
  const lpName = prefs.longPlansDir.trim() || '长期计划';
  const virtualFiles: ObsidianVirtualFile[] = [];

  for (const file of Array.from(fileList)) {
    if (!/\.md$/i.test(file.name)) continue;
    if (file.size > 512 * 1024) continue;
    const rawRel =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const segments = rawRel.split('/').filter(Boolean);
    if (segments.some((s) => s.startsWith('.'))) continue;

    let folder: 'workbench' | 'longPlans' | null = null;
    // Match folder segment exact name anywhere in path (e.g. Vault/工作台/待办.md OR 工作台/待办.md)
    if (segments.slice(0, -1).includes(lpName)) {
      folder = 'longPlans';
    } else if (segments.slice(0, -1).includes(wbName)) {
      folder = 'workbench';
    }
    if (!folder) continue;

    const content = await file.text();
    virtualFiles.push({
      folder,
      relativePath: rawRel,
      fileName: file.name,
      content,
      updatedAt: new Date(file.lastModified).toISOString(),
    });
  }

  return parseObsidianFiles(virtualFiles);
}
