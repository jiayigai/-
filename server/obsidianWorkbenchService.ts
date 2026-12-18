import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { WorkbenchState } from '../src/types/workbench.ts';
import {
  generateEventsMarkdown,
  generateLongPlanMarkdown,
  generateMemosMarkdown,
  generateShoppingMarkdown,
  generateTasksMarkdown,
  generateWorkbenchOverviewMarkdown,
  mergeAutoSyncBlock,
  parseObsidianFiles,
  type ObsidianPullPayload,
  type ObsidianVirtualFile,
} from '../src/utils/obsidianMarkdown.ts';

export const DEFAULT_WORKBENCH_DIR = '工作台';
export const DEFAULT_LONG_PLANS_DIR = '长期计划';

const MAX_FILES_PER_FOLDER = 100;
const MAX_SCAN_DEPTH = 3;
const MAX_FILE_BYTES = 512 * 1024;

export interface ObsidianFolderOptions {
  workbenchDir?: string;
  longPlansDir?: string;
}

export interface ObsidianVaultStatus {
  usingFallbackDir: boolean;
  workbenchDir: string;
  longPlansDir: string;
  workbenchExists: boolean;
  longPlansExists: boolean;
  workbenchFiles: Array<{ path: string; updatedAt: string }>;
  longPlanFiles: Array<{ path: string; updatedAt: string }>;
}

export interface ObsidianPushResult {
  syncedAt: string;
  usingFallbackDir: boolean;
  workbenchDir: string;
  longPlansDir: string;
  writtenFiles: string[];
}

export function sanitizeFolderName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 60) return fallback;
  if (
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    /[\0\r\n\t]/.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

function assertInsideRoot(rootDir: string, targetPath: string): string {
  const normalizedRoot = path.resolve(rootDir);
  const resolved = path.resolve(targetPath);
  if (resolved !== normalizedRoot && !resolved.startsWith(normalizedRoot + path.sep)) {
    throw new Error('Blocked path outside Obsidian vault');
  }
  return resolved;
}

async function atomicWriteUtf8(rootDir: string, targetPath: string, content: string) {
  const safePath = assertInsideRoot(rootDir, targetPath);
  await fs.mkdir(path.dirname(safePath), { recursive: true });
  const tmpPath = `${safePath}.${crypto.randomBytes(5).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, content, 'utf8');
  await fs.rename(tmpPath, safePath);
}

async function scanMarkdownFolder(
  vaultRoot: string,
  folderName: string,
  kind: 'workbench' | 'longPlans',
): Promise<{
  exists: boolean;
  files: ObsidianVirtualFile[];
}> {
  const folderRoot = assertInsideRoot(vaultRoot, path.join(vaultRoot, folderName));
  try {
    const stat = await fs.stat(folderRoot);
    if (!stat.isDirectory()) return { exists: false, files: [] };
  } catch {
    return { exists: false, files: [] };
  }

  const collected: ObsidianVirtualFile[] = [];

  const walk = async (dirPath: string, depth: number) => {
    if (depth > MAX_SCAN_DEPTH || collected.length >= MAX_FILES_PER_FOLDER) return;
    const safeDir = assertInsideRoot(folderRoot, dirPath);
    let entries;
    try {
      entries = await fs.readdir(safeDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    for (const entry of entries) {
      if (collected.length >= MAX_FILES_PER_FOLDER) break;
      if (!entry.name || entry.name.startsWith('.')) continue;

      const full = assertInsideRoot(folderRoot, path.join(safeDir, entry.name));
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
        try {
          const st = await fs.stat(full);
          if (st.size > MAX_FILE_BYTES) continue;
          const content = await fs.readFile(full, 'utf8');
          const relFromVault = path.relative(vaultRoot, full).split(path.sep).join('/');
          collected.push({
            folder: kind,
            relativePath: relFromVault,
            fileName: entry.name,
            content,
            updatedAt: st.mtime.toISOString(),
          });
        } catch {
          // Ignore unreadable individual markdown file
        }
      }
    }
  };

  await walk(folderRoot, 0);
  return { exists: true, files: collected };
}

export async function getObsidianVaultStatus(
  vault: { rootDir: string; usingFallbackDir: boolean },
  opts?: ObsidianFolderOptions,
): Promise<ObsidianVaultStatus> {
  const workbenchDir = sanitizeFolderName(opts?.workbenchDir, DEFAULT_WORKBENCH_DIR);
  const longPlansDir = sanitizeFolderName(opts?.longPlansDir, DEFAULT_LONG_PLANS_DIR);

  const [wb, lp] = await Promise.all([
    scanMarkdownFolder(vault.rootDir, workbenchDir, 'workbench'),
    scanMarkdownFolder(vault.rootDir, longPlansDir, 'longPlans'),
  ]);

  return {
    usingFallbackDir: vault.usingFallbackDir,
    workbenchDir,
    longPlansDir,
    workbenchExists: wb.exists,
    longPlansExists: lp.exists,
    workbenchFiles: wb.files.map((f) => ({
      path: f.relativePath,
      updatedAt: f.updatedAt || new Date().toISOString(),
    })),
    longPlanFiles: lp.files.map((f) => ({
      path: f.relativePath,
      updatedAt: f.updatedAt || new Date().toISOString(),
    })),
  };
}

export async function pullWorkbenchFromObsidian(
  vault: { rootDir: string; usingFallbackDir: boolean },
  opts?: ObsidianFolderOptions,
): Promise<ObsidianPullPayload & { usingFallbackDir: boolean; workbenchDir: string; longPlansDir: string }> {
  const workbenchDir = sanitizeFolderName(opts?.workbenchDir, DEFAULT_WORKBENCH_DIR);
  const longPlansDir = sanitizeFolderName(opts?.longPlansDir, DEFAULT_LONG_PLANS_DIR);

  const [wb, lp] = await Promise.all([
    scanMarkdownFolder(vault.rootDir, workbenchDir, 'workbench'),
    scanMarkdownFolder(vault.rootDir, longPlansDir, 'longPlans'),
  ]);

  const parsed = parseObsidianFiles([...wb.files, ...lp.files]);
  return {
    ...parsed,
    usingFallbackDir: vault.usingFallbackDir,
    workbenchDir,
    longPlansDir,
  };
}

export async function pushWorkbenchToObsidian(
  vault: { rootDir: string; usingFallbackDir: boolean },
  state: WorkbenchState,
  opts?: ObsidianFolderOptions & { dateStr?: string },
): Promise<ObsidianPushResult> {
  const workbenchDir = sanitizeFolderName(opts?.workbenchDir, DEFAULT_WORKBENCH_DIR);
  const longPlansDir = sanitizeFolderName(opts?.longPlansDir, DEFAULT_LONG_PLANS_DIR);
  const dateStr = opts?.dateStr || new Date().toISOString().slice(0, 10);

  const writtenFiles: string[] = [];

  // 1. Write / update files inside 「工作台」 folder
  const overviewRel = path.join(workbenchDir, '00-工作台总览.md');
  const overviewAbs = assertInsideRoot(vault.rootDir, path.join(vault.rootDir, overviewRel));
  const { syncBlock: overviewSync, fullDoc: overviewDefault } = generateWorkbenchOverviewMarkdown(state, dateStr);
  let existingOverview: string | null = null;
  try {
    existingOverview = await fs.readFile(overviewAbs, 'utf8');
  } catch {
    existingOverview = null;
  }
  await atomicWriteUtf8(
    vault.rootDir,
    overviewAbs,
    mergeAutoSyncBlock(existingOverview, overviewSync, overviewDefault),
  );
  writtenFiles.push(overviewRel.split(path.sep).join('/'));

  const workbenchDocs: Array<{ fileName: string; content: string }> = [
    { fileName: '待办与四象限.md', content: generateTasksMarkdown(state, dateStr) },
    { fileName: '备忘录.md', content: generateMemosMarkdown(state, dateStr) },
    { fileName: '购物清单.md', content: generateShoppingMarkdown(state, dateStr) },
    { fileName: '日程规划.md', content: generateEventsMarkdown(state, dateStr) },
  ];

  for (const doc of workbenchDocs) {
    const rel = path.join(workbenchDir, doc.fileName);
    const abs = assertInsideRoot(vault.rootDir, path.join(vault.rootDir, rel));
    await atomicWriteUtf8(vault.rootDir, abs, doc.content);
    writtenFiles.push(rel.split(path.sep).join('/'));
  }

  // 2. Write / update each LongPlan inside 「长期计划」 folder (preserving user prose outside markers)
  const plans = Array.isArray(state.longPlans) ? state.longPlans : [];
  const longPlansAbsDir = assertInsideRoot(vault.rootDir, path.join(vault.rootDir, longPlansDir));
  await fs.mkdir(longPlansAbsDir, { recursive: true });

  for (const plan of plans) {
    const { fileName, syncBlock, fullDoc } = generateLongPlanMarkdown(plan);
    const rel = path.join(longPlansDir, fileName);
    const abs = assertInsideRoot(longPlansAbsDir, path.join(longPlansAbsDir, fileName));
    let existing: string | null = null;
    try {
      existing = await fs.readFile(abs, 'utf8');
    } catch {
      existing = null;
    }
    await atomicWriteUtf8(vault.rootDir, abs, mergeAutoSyncBlock(existing, syncBlock, fullDoc));
    writtenFiles.push(rel.split(path.sep).join('/'));
  }

  return {
    syncedAt: new Date().toISOString(),
    usingFallbackDir: vault.usingFallbackDir,
    workbenchDir,
    longPlansDir,
    writtenFiles,
  };
}
