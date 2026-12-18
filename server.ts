import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { createMarketService } from './server/marketService.ts';
import { runWorkbenchAiCommand } from './server/geminiService.ts';
import {
  getObsidianVaultStatus,
  pullWorkbenchFromObsidian,
  pushWorkbenchToObsidian,
} from './server/obsidianWorkbenchService.ts';
import type { WorkbenchState } from './src/types/workbench.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const APP_MODE = process.env.APP_MODE === 'liubai' ? 'liubai' : 'all';
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const STATE_FILE = path.join(DATA_DIR, 'workbench.json');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const LIUBAI_STATE_FILE = path.join(DATA_DIR, 'liubai.json');
const LIUBAI_AUTH_FILE = path.join(DATA_DIR, 'liubai-auth.json');
const LIUBAI_BACKUPS_DIR = path.join(DATA_DIR, 'liubai-backups');
const OBSIDIAN_FALLBACK_DIR = path.join(DATA_DIR, 'obsidian-export');
const MAX_BACKUPS = 30;
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_PASSPHRASE_LEN = 8;
const marketService = createMarketService(DATA_DIR);

// Signing secret for Bearer tokens: env override or per-process cryptographic fallback
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

interface StoredStateEnvelope {
  revision: number;
  updatedAt: string;
  state: Record<string, unknown>;
}

interface StoredAuthRecord {
  salt: string;
  hash: string;
  createdAt: string;
}

interface BackupMeta {
  id: string;
  createdAt: string;
  reason: string;
  taskCount: number;
  shoppingCount: number;
  scoreDays: number;
}

interface BackupFileEnvelope extends BackupMeta {
  revision: number;
  state: Record<string, unknown>;
}

interface AuthSocketMeta {
  authenticated: boolean;
  clientId: string;
  isAlive: boolean;
}

// Per-IP rate limiter for auth endpoints (15 attempts / 15 min)
const authAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = authAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 15) return false;
  entry.count += 1;
  return true;
}

function resetAuthRateLimit(ip: string) {
  authAttempts.delete(ip);
}

// Periodic cleanup of expired rate-limit entries
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of authAttempts.entries()) {
    if (v.resetAt <= now) authAttempts.delete(k);
  }
}, 5 * 60 * 1000).unref();

// Serialized async write queue to keep disk writes atomic and race-free
let writeQueue: Promise<void> = Promise.resolve();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(task, task);
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function ensureDataDirs() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(BACKUPS_DIR, { recursive: true });
  await fs.mkdir(LIUBAI_BACKUPS_DIR, { recursive: true });
}

async function atomicWriteJson(filePath: string, data: unknown) {
  await ensureDataDirs();
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

function getEnvPassphrase(): string {
  return String(process.env.SYNC_PASSPHRASE || '').trim();
}

async function readAuthRecord(): Promise<StoredAuthRecord | null> {
  try {
    const raw = await fs.readFile(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAuthRecord>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt: String(parsed.createdAt || new Date().toISOString()),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function hashPassphrase(passphrase: string, salt = crypto.randomBytes(16).toString('hex')): StoredAuthRecord {
  const derived = crypto.scryptSync(passphrase, salt, 64).toString('hex');
  return { salt, hash: derived, createdAt: new Date().toISOString() };
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const digA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digA, digB);
}

async function verifyPassphrase(candidate: string): Promise<boolean> {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const envPass = getEnvPassphrase();
  if (envPass) {
    return timingSafeCompareStrings(trimmed, envPass);
  }
  const stored = await readAuthRecord();
  if (!stored) return false;
  const derived = crypto.scryptSync(trimmed, stored.salt, 64);
  const storedBuf = Buffer.from(stored.hash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

async function getAuthStatus(): Promise<{ configured: boolean; viaEnv: boolean }> {
  const envPass = getEnvPassphrase();
  if (envPass) return { configured: true, viaEnv: true };
  const stored = await readAuthRecord();
  return { configured: Boolean(stored), viaEnv: false };
}

function issueSessionToken(sub: 'workbench-owner' | 'liubai-owner' = 'workbench-owner'): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      iat: Date.now(),
      exp: Date.now() + TOKEN_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8',
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(
  token: string | undefined,
  expectedSub: 'workbench-owner' | 'liubai-owner' = 'workbench-owner',
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!timingSafeCompareStrings(sig, expected)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: number; sub?: string };
    return parsed.sub === expectedSub && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim();
}

function requireSyncAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!verifySessionToken(token, 'workbench-owner')) {
    res.status(401).json({ error: '未授权或同步会话已过期，请重新验证同步口令' });
    return;
  }
  next();
}

function requireLiubaiAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!verifySessionToken(token, 'liubai-owner')) {
    res.status(401).json({ error: '未授权或留白同步会话已过期，请重新验证同步口令' });
    return;
  }
  next();
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function isValidWorkbenchPayload(v: unknown): v is Record<string, unknown> {
  if (!isPlainObject(v)) return false;
  return (
    Array.isArray(v.tasks) ||
    Array.isArray(v.shoppingList) ||
    isPlainObject(v.habitScore) ||
    isPlainObject(v.daily) ||
    isPlainObject(v.plans)
  );
}

function summarizeWorkbenchState(state: Record<string, unknown>): {
  taskCount: number;
  shoppingCount: number;
  scoreDays: number;
} {
  const tasks = Array.isArray(state.tasks) ? state.tasks : [];
  const taskCount = tasks.filter((t) => isPlainObject(t) && !t.deleted).length;
  const shoppingCount = Array.isArray(state.shoppingList) ? state.shoppingList.length : 0;
  const hs = isPlainObject(state.habitScore) ? state.habitScore : null;
  const records = hs && isPlainObject(hs.records) ? hs.records : null;
  const scoreDays = records ? Object.keys(records).length : 0;
  return { taskCount, shoppingCount, scoreDays };
}

let cachedEnvelope: StoredStateEnvelope | null = null;
let lastAutoBackupAt = 0;

async function readStoredState(): Promise<StoredStateEnvelope | null> {
  if (cachedEnvelope) return cachedEnvelope;
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredStateEnvelope>;
    if (isValidWorkbenchPayload(parsed.state)) {
      cachedEnvelope = {
        revision: Math.max(1, Number(parsed.revision) || 1),
        updatedAt: String(parsed.updatedAt || new Date().toISOString()),
        state: parsed.state,
      };
      return cachedEnvelope;
    }
    return null;
  } catch {
    return null;
  }
}

async function listServerBackups(): Promise<BackupMeta[]> {
  await ensureDataDirs();
  try {
    const entries = await fs.readdir(BACKUPS_DIR);
    const jsonFiles = entries
      .filter((name) => name.endsWith('.json') && /^[a-zA-Z0-9_-]+\.json$/.test(name))
      .sort()
      .reverse()
      .slice(0, MAX_BACKUPS);

    const metas: BackupMeta[] = [];
    for (const file of jsonFiles) {
      try {
        const resolved = path.resolve(BACKUPS_DIR, file);
        if (!resolved.startsWith(BACKUPS_DIR + path.sep)) continue;
        const raw = await fs.readFile(resolved, 'utf8');
        const parsed = JSON.parse(raw) as Partial<BackupFileEnvelope>;
        if (parsed.id && isValidWorkbenchPayload(parsed.state)) {
          const stats = summarizeWorkbenchState(parsed.state);
          metas.push({
            id: String(parsed.id),
            createdAt: String(parsed.createdAt || new Date().toISOString()),
            reason: String(parsed.reason || '服务器自动备份'),
            taskCount: Number.isFinite(parsed.taskCount) ? Number(parsed.taskCount) : stats.taskCount,
            shoppingCount: Number.isFinite(parsed.shoppingCount) ? Number(parsed.shoppingCount) : stats.shoppingCount,
            scoreDays: Number.isFinite(parsed.scoreDays) ? Number(parsed.scoreDays) : stats.scoreDays,
          });
        }
      } catch {
        // Ignore malformed backup entries
      }
    }
    return metas;
  } catch {
    return [];
  }
}

async function writeServerBackup(envelope: StoredStateEnvelope, reason: string): Promise<BackupMeta> {
  await ensureDataDirs();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const id = `srv_${stamp}_${crypto.randomBytes(3).toString('hex')}`;
  const stats = summarizeWorkbenchState(envelope.state);
  const backupDoc: BackupFileEnvelope = {
    id,
    createdAt: new Date().toISOString(),
    reason,
    revision: envelope.revision,
    taskCount: stats.taskCount,
    shoppingCount: stats.shoppingCount,
    scoreDays: stats.scoreDays,
    state: envelope.state,
  };
  const targetPath = path.resolve(BACKUPS_DIR, `${id}.json`);
  if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid backup path');
  }
  await atomicWriteJson(targetPath, backupDoc);

  // Prune oldest backups beyond MAX_BACKUPS
  const files = (await fs.readdir(BACKUPS_DIR))
    .filter((f) => f.endsWith('.json') && /^[a-zA-Z0-9_-]+\.json$/.test(f))
    .sort()
    .reverse();
  for (const stale of files.slice(MAX_BACKUPS)) {
    const stalePath = path.resolve(BACKUPS_DIR, stale);
    if (stalePath.startsWith(BACKUPS_DIR + path.sep)) {
      await fs.unlink(stalePath).catch(() => undefined);
    }
  }

  lastAutoBackupAt = Date.now();
  return {
    id: backupDoc.id,
    createdAt: backupDoc.createdAt,
    reason: backupDoc.reason,
    taskCount: backupDoc.taskCount,
    shoppingCount: backupDoc.shoppingCount,
    scoreDays: backupDoc.scoreDays,
  };
}

async function saveStateAtomic(
  nextState: Record<string, unknown>,
  options?: { backupReason?: string; forceBackup?: boolean },
): Promise<StoredStateEnvelope> {
  return enqueueWrite(async () => {
    const prev = await readStoredState();
    if (prev) {
      const prevStats = summarizeWorkbenchState(prev.state);
      const nextStats = summarizeWorkbenchState(nextState);
      const shrank =
        (prevStats.taskCount > 0 && (nextStats.taskCount === 0 || prevStats.taskCount - nextStats.taskCount >= 2)) ||
        (prevStats.shoppingCount > 0 && prevStats.shoppingCount - nextStats.shoppingCount >= 3) ||
        (prevStats.scoreDays > 0 && nextStats.scoreDays < prevStats.scoreDays);
      const periodicDue = Date.now() - lastAutoBackupAt > 30 * 60 * 1000;

      if (options?.forceBackup) {
        await writeServerBackup(prev, options.backupReason || '操作前服务器自动备份');
      } else if (shrank) {
        await writeServerBackup(prev, '检测到数据量减少前自动保护快照');
      } else if (periodicDue && (prevStats.taskCount > 0 || prevStats.shoppingCount > 0 || prevStats.scoreDays > 0)) {
        await writeServerBackup(prev, '服务器定时安全快照');
      }
    }

    const nextEnvelope: StoredStateEnvelope = {
      revision: (prev?.revision || 0) + 1,
      updatedAt: new Date().toISOString(),
      state: nextState,
    };
    await atomicWriteJson(STATE_FILE, nextEnvelope);
    cachedEnvelope = nextEnvelope;
    return nextEnvelope;
  });
}

// ========== STANDALONE LIUBAI APP STORAGE, AUTH & OBSIDIAN EXPORT ==========

interface LiubaiBackupMeta {
  id: string;
  createdAt: string;
  reason: string;
  totalPool: number;
  longTermCount: number;
  coolingCount: number;
}

interface LiubaiBackupEnvelope extends LiubaiBackupMeta {
  revision: number;
  state: Record<string, unknown>;
}

let cachedLiubaiEnvelope: StoredStateEnvelope | null = null;
let lastLiubaiAutoBackupAt = 0;

function getLiubaiEnvPassphrase(): string {
  return String(process.env.LIUBAI_PASSPHRASE || process.env.SYNC_PASSPHRASE || '').trim();
}

async function readLiubaiAuthRecord(): Promise<StoredAuthRecord | null> {
  try {
    const raw = await fs.readFile(LIUBAI_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAuthRecord>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        createdAt: String(parsed.createdAt || new Date().toISOString()),
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function getLiubaiAuthStatus(): Promise<{ configured: boolean; viaEnv: boolean }> {
  const stored = await readLiubaiAuthRecord();
  if (stored) return { configured: true, viaEnv: false };
  const envPass = getLiubaiEnvPassphrase();
  if (envPass) return { configured: true, viaEnv: true };
  return { configured: false, viaEnv: false };
}

async function verifyLiubaiPassphrase(candidate: string): Promise<boolean> {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const stored = await readLiubaiAuthRecord();
  if (stored) {
    const derived = crypto.scryptSync(trimmed, stored.salt, 64);
    const storedBuf = Buffer.from(stored.hash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  }
  const envPass = getLiubaiEnvPassphrase();
  if (envPass) {
    return timingSafeCompareStrings(trimmed, envPass);
  }
  return false;
}

function isValidLiubaiPayload(v: unknown): v is Record<string, unknown> {
  if (!isPlainObject(v)) return false;
  return (
    Array.isArray(v.etfHoldings) ||
    Array.isArray(v.longTermItems) ||
    Array.isArray(v.emotionalExpenses) ||
    Array.isArray(v.selfGrowthItems) ||
    Array.isArray(v.coolingItems)
  );
}

function summarizeLiubaiState(state: Record<string, unknown>) {
  const cash = Number(state.liquidCash) || 0;
  const etfs = Array.isArray(state.etfHoldings) ? state.etfHoldings.filter(isPlainObject) : [];
  const others = Array.isArray(state.otherInvestments) ? state.otherInvestments.filter(isPlainObject) : [];
  const etfMv = etfs.reduce((s, h) => s + (Number(h.marketValue) || 0), 0);
  const otherMv = others.reduce((s, o) => s + (Number(o.marketValue) || 0), 0);
  const longTermCount = Array.isArray(state.longTermItems) ? state.longTermItems.length : 0;
  const coolingCount = Array.isArray(state.coolingItems) ? state.coolingItems.length : 0;
  return { totalPool: cash + etfMv + otherMv, longTermCount, coolingCount };
}

async function readStoredLiubaiState(): Promise<StoredStateEnvelope | null> {
  if (cachedLiubaiEnvelope) return cachedLiubaiEnvelope;
  try {
    const raw = await fs.readFile(LIUBAI_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredStateEnvelope>;
    if (isValidLiubaiPayload(parsed.state)) {
      cachedLiubaiEnvelope = {
        revision: Math.max(1, Number(parsed.revision) || 1),
        updatedAt: String(parsed.updatedAt || new Date().toISOString()),
        state: parsed.state,
      };
      return cachedLiubaiEnvelope;
    }
    return null;
  } catch {
    return null;
  }
}

async function listLiubaiBackups(): Promise<LiubaiBackupMeta[]> {
  await ensureDataDirs();
  try {
    const entries = await fs.readdir(LIUBAI_BACKUPS_DIR);
    const jsonFiles = entries
      .filter((name) => name.endsWith('.json') && /^[a-zA-Z0-9_-]+\.json$/.test(name))
      .sort()
      .reverse()
      .slice(0, MAX_BACKUPS);

    const metas: LiubaiBackupMeta[] = [];
    for (const file of jsonFiles) {
      try {
        const resolved = path.resolve(LIUBAI_BACKUPS_DIR, file);
        if (!resolved.startsWith(LIUBAI_BACKUPS_DIR + path.sep)) continue;
        const raw = await fs.readFile(resolved, 'utf8');
        const parsed = JSON.parse(raw) as Partial<LiubaiBackupEnvelope>;
        if (parsed.id && isValidLiubaiPayload(parsed.state)) {
          const stats = summarizeLiubaiState(parsed.state);
          metas.push({
            id: String(parsed.id),
            createdAt: String(parsed.createdAt || new Date().toISOString()),
            reason: String(parsed.reason || '留白服务器快照'),
            totalPool: Number.isFinite(parsed.totalPool) ? Number(parsed.totalPool) : stats.totalPool,
            longTermCount: Number.isFinite(parsed.longTermCount) ? Number(parsed.longTermCount) : stats.longTermCount,
            coolingCount: Number.isFinite(parsed.coolingCount) ? Number(parsed.coolingCount) : stats.coolingCount,
          });
        }
      } catch {
        // ignore malformed backup entry
      }
    }
    return metas;
  } catch {
    return [];
  }
}

async function writeLiubaiBackup(envelope: StoredStateEnvelope, reason: string): Promise<LiubaiBackupMeta> {
  await ensureDataDirs();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const id = `lb_${stamp}_${crypto.randomBytes(3).toString('hex')}`;
  const stats = summarizeLiubaiState(envelope.state);
  const backupDoc: LiubaiBackupEnvelope = {
    id,
    createdAt: new Date().toISOString(),
    reason,
    revision: envelope.revision,
    totalPool: stats.totalPool,
    longTermCount: stats.longTermCount,
    coolingCount: stats.coolingCount,
    state: envelope.state,
  };
  const targetPath = path.resolve(LIUBAI_BACKUPS_DIR, `${id}.json`);
  if (!targetPath.startsWith(LIUBAI_BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid Liubai backup path');
  }
  await atomicWriteJson(targetPath, backupDoc);

  const files = (await fs.readdir(LIUBAI_BACKUPS_DIR))
    .filter((f) => f.endsWith('.json') && /^[a-zA-Z0-9_-]+\.json$/.test(f))
    .sort()
    .reverse();
  for (const stale of files.slice(MAX_BACKUPS)) {
    const stalePath = path.resolve(LIUBAI_BACKUPS_DIR, stale);
    if (stalePath.startsWith(LIUBAI_BACKUPS_DIR + path.sep)) {
      await fs.unlink(stalePath).catch(() => undefined);
    }
  }

  lastLiubaiAutoBackupAt = Date.now();
  return {
    id: backupDoc.id,
    createdAt: backupDoc.createdAt,
    reason: backupDoc.reason,
    totalPool: backupDoc.totalPool,
    longTermCount: backupDoc.longTermCount,
    coolingCount: backupDoc.coolingCount,
  };
}

async function saveLiubaiStateAtomic(
  nextState: Record<string, unknown>,
  options?: { backupReason?: string; forceBackup?: boolean },
): Promise<StoredStateEnvelope> {
  return enqueueWrite(async () => {
    const prev = await readStoredLiubaiState();
    if (prev) {
      const periodicDue = Date.now() - lastLiubaiAutoBackupAt > 30 * 60 * 1000;
      if (options?.forceBackup) {
        await writeLiubaiBackup(prev, options.backupReason || '操作前自动备份');
      } else if (periodicDue) {
        await writeLiubaiBackup(prev, '留白定时安全快照');
      }
    }
    const nextEnvelope: StoredStateEnvelope = {
      revision: (prev?.revision || 0) + 1,
      updatedAt: new Date().toISOString(),
      state: nextState,
    };
    await atomicWriteJson(LIUBAI_STATE_FILE, nextEnvelope);
    cachedLiubaiEnvelope = nextEnvelope;
    return nextEnvelope;
  });
}

function getBeijingDateStr(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function fmtMoney(n: number): string {
  const val = Number.isFinite(n) ? n : 0;
  return `${val < 0 ? '-' : ''}¥${Math.abs(val).toLocaleString('zh-CN', { maximumFractionDigits: 0 })}`;
}

function fmtPct(ratio: number, signed = false): string {
  const pct = (Number.isFinite(ratio) ? ratio : 0) * 100;
  return `${signed && pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

async function resolveObsidianVaultRoot(): Promise<{ rootDir: string; usingFallbackDir: boolean }> {
  const candidates = [
    String(process.env.OBSIDIAN_VAULT_DIR || '').trim(),
    '/www/obsidian-vault',
  ].filter(Boolean);

  for (const dir of candidates) {
    const resolved = path.resolve(dir);
    try {
      const stat = await fs.stat(resolved);
      if (stat.isDirectory()) {
        await fs.access(resolved, fs.constants.W_OK);
        return { rootDir: resolved, usingFallbackDir: false };
      }
    } catch {
      // Try next candidate
    }
  }
  await fs.mkdir(OBSIDIAN_FALLBACK_DIR, { recursive: true });
  return { rootDir: OBSIDIAN_FALLBACK_DIR, usingFallbackDir: true };
}

async function writeLiubaiObsidianNote(state: Record<string, unknown>): Promise<{
  syncedAt: string;
  file: string;
  files: string[];
  usingFallbackDir: boolean;
}> {
  const dateStr = getBeijingDateStr();
  const vault = await resolveObsidianVaultRoot();
  const liquidCash = Number(state.liquidCash) || 0;
  const etfHoldings = Array.isArray(state.etfHoldings) ? state.etfHoldings.filter(isPlainObject) : [];
  const otherInv = Array.isArray(state.otherInvestments) ? state.otherInvestments.filter(isPlainObject) : [];
  const longTermItems = Array.isArray(state.longTermItems) ? state.longTermItems.filter(isPlainObject) : [];
  const emotionalExpenses = Array.isArray(state.emotionalExpenses) ? state.emotionalExpenses.filter(isPlainObject) : [];
  const selfGrowthItems = Array.isArray(state.selfGrowthItems) ? state.selfGrowthItems.filter(isPlainObject) : [];
  const lifeExperiences = Array.isArray(state.lifeExperiences) ? state.lifeExperiences.filter(isPlainObject) : [];
  const coolingItems = Array.isArray(state.coolingItems) ? state.coolingItems.filter(isPlainObject) : [];
  const settings = isPlainObject(state.settings) ? state.settings : {};

  const etfCost = etfHoldings.reduce((s, h) => s + (Number(h.costBasis) || 0), 0);
  const etfMv = etfHoldings.reduce((s, h) => s + (Number(h.marketValue) || 0), 0);
  const otherCost = otherInv.reduce((s, o) => s + (Number(o.costBasis) || 0), 0);
  const otherMv = otherInv.reduce((s, o) => s + (Number(o.marketValue) || 0), 0);
  const totalPool = liquidCash + etfMv + otherMv;
  const etfTarget = Math.max(1, Number(settings.etfTotalTarget) || 200000);
  const expBudget = Math.max(0, Number(settings.experienceBudgetPerCycle) || 1000);
  const coolingSaved = coolingItems
    .filter((c) => c.status === 'saved')
    .reduce((s, c) => s + (Number(c.price) || 0), 0);
  const coolingActiveCount = coolingItems.filter((c) => c.status === 'cooling').length;
  const completedExp = lifeExperiences.filter((e) => e.status === 'completed');
  const wishlistExp = lifeExperiences.filter((e) => e.status === 'wishlist');
  const totalExpInvested = completedExp.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const completedGrowthCount = selfGrowthItems.filter((x) => x.status === 'completed').length;
  const activeGrowthCount = selfGrowthItems.filter(
    (x) => x.status === 'not_started' || x.status === 'in_progress',
  ).length;

  const md = [
    '---',
    'title: 留白与资产定力',
    `updated: ${new Date().toISOString()}`,
    'tags: [留白, 反消费主义, ETF资产池, 人生体验]',
    '---',
    '',
    '# 留白 · 反消费主义与资产定力',
    '',
    `> 更新日期：${dateStr}（由独立应用「留白」自动同步）`,
    '',
    '## 一、总资金池三层结构',
    `- **总资金池**：${fmtMoney(totalPool)}`,
    `- **流动现金**：${fmtMoney(liquidCash)}`,
    `- **核心 ETF**：${fmtMoney(etfMv)}（投入本金 ${fmtMoney(etfCost)}，盈亏 ${etfMv - etfCost >= 0 ? '+' : ''}${fmtMoney(etfMv - etfCost)}，进度 ${fmtPct(etfMv / etfTarget)}）`,
    `- **其他理财**：${fmtMoney(otherMv)}（投入本金 ${fmtMoney(otherCost)}）`,
    '',
    '## 二、核心 ETF 仓位偏离表',
    '| 标的 | 投入本金 | 当前市值 | 实际占比 | 目标占比 | 偏离度 |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...etfHoldings.map((h) => {
      const mv = Number(h.marketValue) || 0;
      const cb = Number(h.costBasis) || 0;
      const tgt = Number(h.targetAmount) || 0;
      const actualR = etfMv > 0 ? mv / etfMv : 0;
      const targetR = tgt / etfTarget;
      return `| ${String(h.name || '')} | ${fmtMoney(cb)} | ${fmtMoney(mv)} | ${fmtPct(actualR)} | ${fmtPct(targetR)} | ${fmtPct(actualR - targetR, true)} |`;
    }),
    '',
    '## 三、反消费与消化进度',
    `- **冷静箱累计省下**：${fmtMoney(coolingSaved)}（冷静中 ${coolingActiveCount} 件）`,
    `- **服役中长期物品**：${longTermItems.filter((x) => x.status !== 'retired').length} 件`,
    `- **待回访情绪消费**：${emotionalExpenses.filter((x) => x.review === 'pending').length} 笔`,
    `- **未开始/进行中自我提升**：${activeGrowthCount} 项（已完成 ${completedGrowthCount} 项）`,
    '',
    '## 四、人生体验 · 记忆复利（Life is about experience）',
    `- **每月体验基金**：${fmtMoney(expBudget)}`,
    `- **累计人生体验投资**：${fmtMoney(totalExpInvested)}（已沉淀 ${completedExp.length} 段记忆，心愿单 ${wishlistExp.length} 项）`,
    ...(completedExp.length > 0
      ? [
          '',
          ...completedExp.slice(0, 6).map((e) => {
            const note = typeof e.memoryDividend === 'string' && e.memoryDividend.trim() ? `：${e.memoryDividend.trim()}` : '';
            return `- **${String(e.date || dateStr)} · ${String(e.title || '')}**（${String(e.category || '')} · ${fmtMoney(Number(e.amount) || 0)}）${note}`;
          }),
        ]
      : []),
    '',
  ].join('\n');

  const autoSyncBlock = [
    '<!-- AUTO_SYNC_START -->',
    `## 实时联动快照（${dateStr}）`,
    `- **资产底气**：总资金池 ${fmtMoney(totalPool)} ｜ 核心 ETF 进度 ${fmtPct(etfMv / etfTarget)} ｜ 冷静箱累计省下 ${fmtMoney(coolingSaved)}`,
    `- **自我提升**：已完成 ${completedGrowthCount} 项 ｜ 待消化 ${activeGrowthCount} 项`,
    `- **人生体验**：每月体验基金 ${fmtMoney(expBudget)} ｜ 累计投资 ${fmtMoney(totalExpInvested)}（${completedExp.length} 段记忆复利 · 心愿单 ${wishlistExp.length} 项）`,
    ...(completedExp.length > 0
      ? [
          '',
          '### 最近沉淀的人生体验',
          ...completedExp.slice(0, 5).map((e) => {
            const note = typeof e.memoryDividend === 'string' && e.memoryDividend.trim() ? ` — ${e.memoryDividend.trim()}` : '';
            return `- ${String(e.date || dateStr)} **${String(e.title || '')}**（${String(e.category || '')} · ${fmtMoney(Number(e.amount) || 0)}）${note}`;
          }),
        ]
      : []),
    '<!-- AUTO_SYNC_END -->',
  ].join('\n');

  const defaultMasterMd = [
    '---',
    'title: 人生总纲领',
    `updated: ${new Date().toISOString()}`,
    'tags: [总纲领, 身体健康, 良好习惯, 自我提升, 人生体验]',
    '---',
    '',
    '# 人生总纲领',
    '',
    '> 身体健康 · 良好习惯 · 自我提升 · 人生体验',
    '> *Life is about experience — 好的经历与好资产一样，都会在时间里复利。*',
    '',
    '## 一、身体健康（底盘）',
    '- 核心关注：规律作息、每周运动频次、饮食克制、年度体检',
    '- 关联笔记：[[01-身体健康/运动与体能记录]] · [[01-身体健康/体检与睡眠观察]]',
    '',
    '## 二、良好习惯（日常复利）',
    '- 执行入口：拾光工作台（每日微习惯打卡、四象限推进、晚间复盘）',
    '- 关联笔记：[[02-良好习惯/习惯系统与复盘]]',
    '',
    '## 三、自我提升（认知与能力复利）',
    '- 核心原则：拒绝“囤课焦虑”，重视消化率与输出沉淀',
    '- 关联笔记：[[03-自我提升/阅读与输入输出]] · [[留白/00-留白与资产定力]]',
    '',
    '## 四、人生体验（记忆复利）',
    '- 核心原则：每月专款留一部分给自己，把钱花在真正带来长期回味的人生经历上',
    '- 关联笔记：[[04-人生体验/记忆复利清单]] · [[留白/00-留白与资产定力]]',
    '',
    autoSyncBlock,
    '',
    '## 个人随笔与季度回顾',
    '- （此区域不会被自动同步覆盖，可自由在 Obsidian 中书写复盘）',
    '',
  ].join('\n');

  const writeVaultFileAtomic = async (relPath: string, content: string) => {
    const resolved = path.resolve(vault.rootDir, relPath);
    if (!resolved.startsWith(vault.rootDir + path.sep)) {
      throw new Error('Blocked path outside Obsidian vault');
    }
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    const tmpPath = `${resolved}.${crypto.randomBytes(5).toString('hex')}.tmp`;
    await fs.writeFile(tmpPath, content, 'utf8');
    await fs.rename(tmpPath, resolved);
  };

  const liubaiRel = path.join('留白', '00-留白与资产定力.md');
  const masterRel = '00-人生总纲领.md';

  await writeVaultFileAtomic(liubaiRel, md);

  // Non-destructively update 00-人生总纲领.md (preserve user prose outside AUTO_SYNC markers)
  const masterResolved = path.resolve(vault.rootDir, masterRel);
  if (!masterResolved.startsWith(vault.rootDir + path.sep)) {
    throw new Error('Blocked path outside Obsidian vault');
  }
  let nextMaster = defaultMasterMd;
  try {
    const existing = await fs.readFile(masterResolved, 'utf8');
    const startIdx = existing.indexOf('<!-- AUTO_SYNC_START -->');
    const endIdx = existing.indexOf('<!-- AUTO_SYNC_END -->');
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      nextMaster =
        existing.slice(0, startIdx) +
        autoSyncBlock +
        existing.slice(endIdx + '<!-- AUTO_SYNC_END -->'.length);
    } else {
      nextMaster = `${existing.trimEnd()}\n\n${autoSyncBlock}\n`;
    }
  } catch {
    // Master file does not exist yet -> create with default 4-pillar template
  }
  await writeVaultFileAtomic(masterRel, nextMaster);

  const files = [masterRel, liubaiRel.split(path.sep).join('/')];
  return {
    syncedAt: new Date().toISOString(),
    file: files.join(' & '),
    files,
    usingFallbackDir: vault.usingFallbackDir,
  };
}

async function startServer() {
  await ensureDataDirs();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  // Strict CORS allowlist for Capacitor native APK WebView origins (no wildcard on authenticated APIs)
  const extraOrigins = String(process.env.CORS_ALLOW_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowedApiOrigins = new Set<string>([
    'http://localhost',
    'https://localhost',
    'capacitor://localhost',
    'ionic://localhost',
    ...extraOrigins,
  ]);

  app.use('/api', (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (origin && allowedApiOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 10 * 1024 * 1024 });
  const liubaiWss = new WebSocketServer({ noServer: true, maxPayload: 10 * 1024 * 1024 });
  const socketMeta = new WeakMap<WebSocket, AuthSocketMeta>();
  const liubaiSocketMeta = new WeakMap<WebSocket, AuthSocketMeta>();

  const getConnectedDeviceCount = () => {
    let count = 0;
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN && socketMeta.get(client)?.authenticated) {
        count += 1;
      }
    }
    return count;
  };

  const getLiubaiConnectedDeviceCount = () => {
    let count = 0;
    for (const client of liubaiWss.clients) {
      if (client.readyState === WebSocket.OPEN && liubaiSocketMeta.get(client)?.authenticated) {
        count += 1;
      }
    }
    return count;
  };

  const broadcastPresence = () => {
    const msg = JSON.stringify({
      type: 'presence',
      connectedDevices: getConnectedDeviceCount(),
    });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN && socketMeta.get(client)?.authenticated) {
        client.send(msg);
      }
    }
  };

  const broadcastLiubaiPresence = () => {
    const msg = JSON.stringify({
      type: 'presence',
      connectedDevices: getLiubaiConnectedDeviceCount(),
    });
    for (const client of liubaiWss.clients) {
      if (client.readyState === WebSocket.OPEN && liubaiSocketMeta.get(client)?.authenticated) {
        client.send(msg);
      }
    }
  };

  const broadcastStateUpdated = (envelope: StoredStateEnvelope, sourceClientId?: string) => {
    const msg = JSON.stringify({
      type: 'state:updated',
      revision: envelope.revision,
      updatedAt: envelope.updatedAt,
      sourceClientId: sourceClientId || '',
      state: envelope.state,
    });
    for (const client of wss.clients) {
      const meta = socketMeta.get(client);
      if (client.readyState !== WebSocket.OPEN || !meta?.authenticated) continue;
      if (sourceClientId && meta.clientId === sourceClientId) continue;
      client.send(msg);
    }
  };

  const broadcastLiubaiUpdated = (envelope: StoredStateEnvelope, sourceClientId?: string) => {
    const msg = JSON.stringify({
      type: 'state:updated',
      revision: envelope.revision,
      updatedAt: envelope.updatedAt,
      sourceClientId: sourceClientId || '',
      state: envelope.state,
    });
    for (const client of liubaiWss.clients) {
      const meta = liubaiSocketMeta.get(client);
      if (client.readyState !== WebSocket.OPEN || !meta?.authenticated) continue;
      if (sourceClientId && meta.clientId === sourceClientId) continue;
      client.send(msg);
    }
  };

  wss.on('error', (err) => {
    console.error('[Workbench WSS Error]', err);
  });
  liubaiWss.on('error', (err) => {
    console.error('[Liubai WSS Error]', err);
  });
  httpServer.on('clientError', (err, socket) => {
    if ((err as NodeJS.ErrnoException)?.code === 'ECONNRESET' || !socket.writable) return;
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  });

  // Handle WebSocket upgrade for /ws/sync (workbench) and /ws/liubai (standalone Liubai)
  httpServer.on('upgrade', (req, socket, head) => {
    socket.on('error', () => undefined);
    let pathname = '/';
    try {
      const safeHost = typeof req.headers.host === 'string' && req.headers.host ? req.headers.host : 'localhost';
      pathname = new URL(req.url || '/', `http://${safeHost}`).pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname === '/ws/sync') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      return;
    }
    if (pathname === '/ws/liubai') {
      liubaiWss.handleUpgrade(req, socket, head, (ws) => {
        liubaiWss.emit('connection', ws, req);
      });
      return;
    }
    if (IS_PROD) {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    const meta: AuthSocketMeta = { authenticated: false, clientId: '', isAlive: true };
    socketMeta.set(ws, meta);

    ws.on('error', (err) => {
      console.error('[Workbench WS Client Error]', err.message);
    });

    const authTimeout = setTimeout(() => {
      if (!meta.authenticated && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 8000);

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.on('message', async (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        meta.isAlive = true;
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
        return;
      }

      if (!meta.authenticated) {
        if (
          msg.type !== 'auth' ||
          !verifySessionToken(typeof msg.token === 'string' ? msg.token : undefined, 'workbench-owner')
        ) {
          ws.close(4001, 'Unauthorized');
          return;
        }
        clearTimeout(authTimeout);
        meta.authenticated = true;
        meta.clientId = typeof msg.clientId === 'string' ? msg.clientId.slice(0, 64) : crypto.randomUUID();

        const current = await readStoredState();
        const stats = current ? summarizeWorkbenchState(current.state) : null;
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'auth:ok',
              revision: current?.revision || 0,
              updatedAt: current?.updatedAt || null,
              hasState: Boolean(current),
              stats,
              connectedDevices: getConnectedDeviceCount(),
            }),
          );
        }
        broadcastPresence();
        return;
      }

      if (msg.type === 'state:push' && isValidWorkbenchPayload(msg.state)) {
        try {
          const sourceId = typeof msg.clientId === 'string' ? msg.clientId.slice(0, 64) : meta.clientId;
          const saved = await saveStateAtomic(msg.state);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'state:ack',
                revision: saved.revision,
                updatedAt: saved.updatedAt,
              }),
            );
          }
          broadcastStateUpdated(saved, sourceId);
        } catch (err) {
          console.error('WS state:push failed:', err);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: '服务器保存失败' }));
          }
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (meta.authenticated) {
        broadcastPresence();
      }
    });
  });

  liubaiWss.on('connection', (ws) => {
    const meta: AuthSocketMeta = { authenticated: false, clientId: '', isAlive: true };
    liubaiSocketMeta.set(ws, meta);

    ws.on('error', (err) => {
      console.error('[Liubai WS Client Error]', err.message);
    });

    const authTimeout = setTimeout(() => {
      if (!meta.authenticated && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 8000);

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.on('message', async (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        meta.isAlive = true;
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
        return;
      }

      if (!meta.authenticated) {
        if (
          msg.type !== 'auth' ||
          !verifySessionToken(typeof msg.token === 'string' ? msg.token : undefined, 'liubai-owner')
        ) {
          ws.close(4001, 'Unauthorized');
          return;
        }
        clearTimeout(authTimeout);
        meta.authenticated = true;
        meta.clientId = typeof msg.clientId === 'string' ? msg.clientId.slice(0, 64) : crypto.randomUUID();

        const current = await readStoredLiubaiState();
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'auth:ok',
              revision: current?.revision || 0,
              updatedAt: current?.updatedAt || null,
              hasState: Boolean(current),
              connectedDevices: getLiubaiConnectedDeviceCount(),
            }),
          );
        }
        broadcastLiubaiPresence();
        return;
      }

      if (msg.type === 'state:push' && isValidLiubaiPayload(msg.state)) {
        try {
          const sourceId = typeof msg.clientId === 'string' ? msg.clientId.slice(0, 64) : meta.clientId;
          const saved = await saveLiubaiStateAtomic(msg.state);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'state:ack',
                revision: saved.revision,
                updatedAt: saved.updatedAt,
              }),
            );
          }
          broadcastLiubaiUpdated(saved, sourceId);
        } catch (err) {
          console.error('Liubai WS state:push failed:', err);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: '留白服务器保存失败' }));
          }
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (meta.authenticated) {
        broadcastLiubaiPresence();
      }
    });
  });

  // WebSocket heartbeat to clean up dead mobile connections
  setInterval(() => {
    for (const [server, metaMap] of [
      [wss, socketMeta],
      [liubaiWss, liubaiSocketMeta],
    ] as const) {
      for (const client of server.clients) {
        const meta = metaMap.get(client);
        if (!meta) continue;
        if (!meta.isAlive) {
          client.terminate();
          continue;
        }
        meta.isAlive = false;
        client.ping();
      }
    }
  }, 25_000).unref();

  // ========== REST API ROUTES ==========

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.get('/api/sync/status', async (_req, res) => {
    const authInfo = await getAuthStatus();
    const current = await readStoredState();
    res.json({
      ok: true,
      configured: authInfo.configured,
      viaEnv: authInfo.viaEnv,
      hasState: Boolean(current),
      revision: current?.revision || 0,
      updatedAt: current?.updatedAt || null,
    });
  });

  // One-time first-run passphrase claim (disabled once claimed OR whenever SYNC_PASSPHRASE env var is set)
  app.post('/api/sync/setup', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: '尝试次数过多，请 15 分钟后再试' });
      return;
    }

    const authInfo = await getAuthStatus();
    if (authInfo.configured) {
      res.status(403).json({ error: '同步口令已初始化，请直接输入口令登录' });
      return;
    }

    const passphrase = typeof req.body?.passphrase === 'string' ? req.body.passphrase.trim() : '';
    if (passphrase.length < MIN_PASSPHRASE_LEN || passphrase.length > 128) {
      res.status(400).json({ error: `同步口令长度需在 ${MIN_PASSPHRASE_LEN} 至 128 位之间` });
      return;
    }

    try {
      await enqueueWrite(async () => {
        const recheck = await getAuthStatus();
        if (recheck.configured) {
          throw new Error('ALREADY_CONFIGURED');
        }
        const record = hashPassphrase(passphrase);
        await atomicWriteJson(AUTH_FILE, record);
      });
      resetAuthRateLimit(ip);
      const token = issueSessionToken();
      res.json({ ok: true, token });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CONFIGURED') {
        res.status(403).json({ error: '同步口令已初始化，请直接输入口令登录' });
        return;
      }
      console.error('Setup passphrase error:', err);
      res.status(500).json({ error: '保存同步口令失败，请检查服务器数据目录权限' });
    }
  });

  app.post('/api/sync/login', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: '口令错误次数过多，请 15 分钟后再试' });
      return;
    }

    const authInfo = await getAuthStatus();
    if (!authInfo.configured) {
      res.status(400).json({ error: '服务器尚未设置同步口令，请先初始化口令' });
      return;
    }

    const passphrase = typeof req.body?.passphrase === 'string' ? req.body.passphrase : '';
    const valid = await verifyPassphrase(passphrase);
    if (!valid) {
      res.status(401).json({ error: '同步口令不正确' });
      return;
    }

    resetAuthRateLimit(ip);
    const token = issueSessionToken();
    const current = await readStoredState();
    const stats = current ? summarizeWorkbenchState(current.state) : null;
    res.json({
      ok: true,
      token,
      hasState: Boolean(current),
      revision: current?.revision || 0,
      updatedAt: current?.updatedAt || null,
      stats,
      connectedDevices: getConnectedDeviceCount(),
    });
  });

  app.get('/api/sync/state', requireSyncAuth, async (_req, res) => {
    const current = await readStoredState();
    const backups = await listServerBackups();
    res.json({
      ok: true,
      hasState: Boolean(current),
      revision: current?.revision || 0,
      updatedAt: current?.updatedAt || null,
      state: current?.state || null,
      backups,
      connectedDevices: getConnectedDeviceCount(),
    });
  });

  app.put('/api/sync/state', requireSyncAuth, async (req, res) => {
    const incomingState = req.body?.state;
    const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : '';
    const forceBackup = Boolean(req.body?.forceBackup);
    const backupReason = typeof req.body?.backupReason === 'string' ? req.body.backupReason.slice(0, 80) : undefined;

    if (!isValidWorkbenchPayload(incomingState)) {
      res.status(400).json({ error: '提交的工作台数据格式无效' });
      return;
    }

    try {
      const saved = await saveStateAtomic(incomingState, { forceBackup, backupReason });
      broadcastStateUpdated(saved, clientId);
      const backups = await listServerBackups();
      res.json({
        ok: true,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
        backups,
      });
    } catch (err) {
      console.error('PUT /api/sync/state failed:', err);
      res.status(500).json({ error: '服务器写入失败，请检查磁盘空间与权限' });
    }
  });

  app.get('/api/sync/backups', requireSyncAuth, async (_req, res) => {
    const backups = await listServerBackups();
    res.json({ ok: true, backups });
  });

  app.post('/api/sync/backups/create', requireSyncAuth, async (req, res) => {
    const current = await readStoredState();
    if (!current) {
      res.status(404).json({ error: '服务器暂无可备份数据' });
      return;
    }
    const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim().slice(0, 80)
      : '手动创建服务器快照';
    const meta = await enqueueWrite(() => writeServerBackup(current, reason));
    const backups = await listServerBackups();
    res.json({ ok: true, backup: meta, backups });
  });

  app.post('/api/sync/backups/:id/restore', requireSyncAuth, async (req, res) => {
    const rawId = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{4,80}$/.test(rawId)) {
      res.status(400).json({ error: '无效的快照编号' });
      return;
    }
    const targetPath = path.resolve(BACKUPS_DIR, `${rawId}.json`);
    if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
      res.status(400).json({ error: '无效的快照路径' });
      return;
    }
    try {
      const raw = await fs.readFile(targetPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<BackupFileEnvelope>;
      if (!isValidWorkbenchPayload(parsed.state)) {
        res.status(400).json({ error: '快照文件内容无效' });
        return;
      }
      const saved = await saveStateAtomic(parsed.state, {
        forceBackup: true,
        backupReason: '恢复服务器快照前自动保护',
      });
      broadcastStateUpdated(saved);
      const backups = await listServerBackups();
      res.json({
        ok: true,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
        state: saved.state,
        backups,
      });
    } catch {
      res.status(404).json({ error: '未找到指定服务器快照' });
    }
  });

  // ========== STANDALONE LIUBAI REST API ROUTES ==========

  app.get('/api/liubai/status', async (_req, res) => {
    const authInfo = await getLiubaiAuthStatus();
    const current = await readStoredLiubaiState();
    res.json({
      ok: true,
      configured: authInfo.configured,
      viaEnv: authInfo.viaEnv,
      hasState: Boolean(current),
      revision: current?.revision || 0,
      updatedAt: current?.updatedAt || null,
    });
  });

  app.post('/api/liubai/setup', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: '尝试次数过多，请 15 分钟后再试' });
      return;
    }

    const authInfo = await getLiubaiAuthStatus();
    if (authInfo.configured) {
      res.status(403).json({ error: '留白同步口令已初始化，请直接输入口令连接' });
      return;
    }

    const passphrase = typeof req.body?.passphrase === 'string' ? req.body.passphrase.trim() : '';
    if (passphrase.length < MIN_PASSPHRASE_LEN || passphrase.length > 128) {
      res.status(400).json({ error: `同步口令长度需在 ${MIN_PASSPHRASE_LEN} 至 128 位之间` });
      return;
    }

    try {
      await enqueueWrite(async () => {
        const recheck = await getLiubaiAuthStatus();
        if (recheck.configured) throw new Error('ALREADY_CONFIGURED');
        const record = hashPassphrase(passphrase);
        await atomicWriteJson(LIUBAI_AUTH_FILE, record);
      });
      resetAuthRateLimit(ip);
      const token = issueSessionToken('liubai-owner');
      res.json({ ok: true, token });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CONFIGURED') {
        res.status(403).json({ error: '留白同步口令已初始化，请直接输入口令连接' });
        return;
      }
      console.error('Liubai setup passphrase error:', err);
      res.status(500).json({ error: '保存留白同步口令失败，请检查服务器数据目录权限' });
    }
  });

  app.post('/api/liubai/login', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: '口令错误次数过多，请 15 分钟后再试' });
      return;
    }

    const authInfo = await getLiubaiAuthStatus();
    if (!authInfo.configured) {
      res.status(400).json({ error: '服务器尚未设置同步口令，请先初始化口令' });
      return;
    }

    const passphrase = typeof req.body?.passphrase === 'string' ? req.body.passphrase : '';
    const valid = await verifyLiubaiPassphrase(passphrase);
    if (!valid) {
      res.status(401).json({ error: '同步口令不正确' });
      return;
    }

    resetAuthRateLimit(ip);
    const token = issueSessionToken('liubai-owner');
    const current = await readStoredLiubaiState();
    res.json({
      ok: true,
      token,
      hasState: Boolean(current),
      revision: current?.revision || 0,
      updatedAt: current?.updatedAt || null,
      connectedDevices: getLiubaiConnectedDeviceCount(),
    });
  });

  app.get('/api/liubai/state', requireLiubaiAuth, async (_req, res) => {
    const current = await readStoredLiubaiState();
    const backups = await listLiubaiBackups();
    res.json({
      ok: true,
      hasState: Boolean(current),
      revision: current?.revision || 0,
      updatedAt: current?.updatedAt || null,
      state: current?.state || null,
      backups,
      connectedDevices: getLiubaiConnectedDeviceCount(),
    });
  });

  app.put('/api/liubai/state', requireLiubaiAuth, async (req, res) => {
    const incomingState = req.body?.state;
    const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.slice(0, 64) : '';
    const forceBackup = Boolean(req.body?.forceBackup);
    const backupReason = typeof req.body?.backupReason === 'string' ? req.body.backupReason.slice(0, 80) : undefined;

    if (!isValidLiubaiPayload(incomingState)) {
      res.status(400).json({ error: '提交的留白数据格式无效' });
      return;
    }

    try {
      const saved = await saveLiubaiStateAtomic(incomingState, { forceBackup, backupReason });
      broadcastLiubaiUpdated(saved, clientId);
      const backups = await listLiubaiBackups();
      res.json({
        ok: true,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
        backups,
      });
    } catch (err) {
      console.error('PUT /api/liubai/state failed:', err);
      res.status(500).json({ error: '留白服务器写入失败，请检查磁盘权限' });
    }
  });

  app.post('/api/liubai/backups/create', requireLiubaiAuth, async (req, res) => {
    const current = await readStoredLiubaiState();
    if (!current) {
      res.status(404).json({ error: '暂无可备份的留白数据' });
      return;
    }
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 80)
        : '手动创建留白快照';
    const backup = await enqueueWrite(() => writeLiubaiBackup(current, reason));
    const backups = await listLiubaiBackups();
    res.json({ ok: true, backup, backups });
  });

  app.post('/api/liubai/backups/:id/restore', requireLiubaiAuth, async (req, res) => {
    const rawId = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{4,80}$/.test(rawId)) {
      res.status(400).json({ error: '无效的快照编号' });
      return;
    }
    const targetPath = path.resolve(LIUBAI_BACKUPS_DIR, `${rawId}.json`);
    if (!targetPath.startsWith(LIUBAI_BACKUPS_DIR + path.sep)) {
      res.status(400).json({ error: '无效的快照路径' });
      return;
    }
    try {
      const raw = await fs.readFile(targetPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LiubaiBackupEnvelope>;
      if (!isValidLiubaiPayload(parsed.state)) {
        res.status(400).json({ error: '快照文件内容无效' });
        return;
      }
      const saved = await saveLiubaiStateAtomic(parsed.state, {
        forceBackup: true,
        backupReason: '恢复留白快照前自动保护',
      });
      broadcastLiubaiUpdated(saved);
      const backups = await listLiubaiBackups();
      res.json({
        ok: true,
        revision: saved.revision,
        updatedAt: saved.updatedAt,
        state: saved.state,
        backups,
      });
    } catch {
      res.status(404).json({ error: '未找到指定留白快照' });
    }
  });

  app.post('/api/liubai/obsidian-sync', requireLiubaiAuth, async (req, res) => {
    try {
      const bodyState = req.body?.state;
      const stored = await readStoredLiubaiState();
      const targetState = isValidLiubaiPayload(bodyState) ? bodyState : stored?.state;
      if (!targetState) {
        res.status(400).json({ error: '暂无可写入的留白数据' });
        return;
      }
      const result = await enqueueWrite(() => writeLiubaiObsidianNote(targetState));
      res.json({ ok: true, ...result });
    } catch (err) {
      console.error('POST /api/liubai/obsidian-sync failed:', err);
      res.status(500).json({ error: '写入 Obsidian 笔记失败，请检查目录权限' });
    }
  });

  // ========== INTEGRATED MARKET WATCH ROUTES (WORKBENCH) ==========

  app.get('/api/market/quotes', async (req, res) => {
    try {
      const force = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await marketService.fetchLiveQuotesAndIndicators(force);
      res.json({ ok: true, ...data });
    } catch (err) {
      console.error('GET /api/market/quotes failed:', err);
      res.status(500).json({ error: '拉取实时行情失败，请稍后重试' });
    }
  });

  app.get('/api/market/state', requireSyncAuth, async (_req, res) => {
    try {
      const statePayload = await marketService.getServerState();
      res.json({ ok: true, ...statePayload });
    } catch (err) {
      console.error('GET /api/market/state failed:', err);
      res.status(500).json({ error: '读取服务器看盘状态失败' });
    }
  });

  app.post('/api/market/team/auto-scan', requireSyncAuth, async (req, res) => {
    try {
      const commit = Boolean(req.body?.save);
      const result = await marketService.runAutoScanAndSave(commit);
      res.json({ ok: true, ...result });
    } catch (err) {
      console.error('POST /api/market/team/auto-scan failed:', err);
      res.status(500).json({ error: '自动扫描核心ETF失败，请检查服务器网络' });
    }
  });

  app.post('/api/market/team/add', requireSyncAuth, async (req, res) => {
    try {
      const rawDeltas = req.body?.deltas;
      if (!isPlainObject(rawDeltas)) {
        res.status(400).json({ error: '增量数据格式无效' });
        return;
      }
      const deltas: Record<string, number> = {};
      for (const [k, v] of Object.entries(rawDeltas)) {
        const num = Number(v);
        if (Number.isFinite(num) && num !== 0) deltas[k] = num;
      }
      if (Object.keys(deltas).length === 0) {
        res.status(400).json({ error: '请至少录入一项非零增量' });
        return;
      }
      const result = await marketService.applyTeamDeltas(deltas);
      res.json({ ok: true, ...result });
    } catch (err) {
      console.error('POST /api/market/team/add failed:', err);
      res.status(500).json({ error: '保存国家队指数增量失败' });
    }
  });

  app.put('/api/market/team/state', requireSyncAuth, async (req, res) => {
    try {
      const next = req.body?.teamState;
      if (!isPlainObject(next) || !isPlainObject(next.indices)) {
        res.status(400).json({ error: '国家队基线配置格式无效' });
        return;
      }
      const saved = await marketService.updateTeamStateFull(next as unknown as Parameters<typeof marketService.updateTeamStateFull>[0]);
      res.json({ ok: true, teamState: saved });
    } catch (err) {
      console.error('PUT /api/market/team/state failed:', err);
      res.status(500).json({ error: '更新国家队基线配置失败' });
    }
  });

  app.post('/api/market/portfolio/buy', requireSyncAuth, async (req, res) => {
    try {
      const targetName = typeof req.body?.targetName === 'string' ? req.body.targetName.trim() : '';
      const action = req.body?.action === 'undo' ? -1 : 1;
      if (!targetName) {
        res.status(400).json({ error: '请指定标的' });
        return;
      }
      const portfolio = await marketService.stepPortfolioBuy(targetName, action);
      res.json({ ok: true, portfolio });
    } catch (err) {
      console.error('POST /api/market/portfolio/buy failed:', err);
      res.status(400).json({ error: err instanceof Error ? err.message : '登记买入批次失败' });
    }
  });

  app.post('/api/market/portfolio/dividend', requireSyncAuth, async (req, res) => {
    try {
      const raw = req.body?.dividendYield;
      const val = raw === null || raw === '' || raw === undefined ? null : Number(raw);
      if (val !== null && (!Number.isFinite(val) || val < 0 || val > 50)) {
        res.status(400).json({ error: '股息率数值无效' });
        return;
      }
      const portfolio = await marketService.updateDividendYield(val);
      res.json({ ok: true, portfolio });
    } catch (err) {
      console.error('POST /api/market/portfolio/dividend failed:', err);
      res.status(500).json({ error: '保存红利低波100股息率失败' });
    }
  });

  // Per-IP rate limiter for AI workbench commands (30 requests / 10 min)
  const aiAttempts = new Map<string, { count: number; resetAt: number }>();
  const checkAiRateLimit = (ip: string): boolean => {
    const now = Date.now();
    const entry = aiAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      aiAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
      return true;
    }
    if (entry.count >= 30) return false;
    entry.count += 1;
    return true;
  };
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of aiAttempts.entries()) {
      if (v.resetAt <= now) aiAttempts.delete(k);
    }
  }, 5 * 60 * 1000).unref();

  app.post('/api/ai/workbench-command', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkAiRateLimit(ip)) {
      res.status(429).json({ error: '指令发送过于频繁，请稍后再试' });
      return;
    }

    // When deployed on a passphrase-protected self-hosted server, require Bearer auth
    const authInfo = await getAuthStatus();
    if (authInfo.configured) {
      const token = extractBearerToken(req);
      if (!verifySessionToken(token, 'workbench-owner')) {
        res.status(401).json({ error: '请先在「同步设置」中连接自有服务器同步口令后再使用 AI 指令' });
        return;
      }
    }

    try {
      const result = await runWorkbenchAiCommand(req.body);
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const statusCode = (err as { statusCode?: number; status?: number })?.statusCode ||
        (err as { status?: number })?.status;

      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: '服务器尚未配置 GEMINI_API_KEY，请在 AI Studio 的 Settings > Secrets 或服务器 .env 中配置后重试',
        });
        return;
      }
      if (/PERMISSION_DENIED|API_KEY_INVALID|403/i.test(msg)) {
        res.status(403).json({
          error: 'Gemini API 密钥无效或权限不足，请检查 Settings > Secrets 或服务器 .env 中的 GEMINI_API_KEY',
        });
        return;
      }
      if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
        res.status(429).json({
          error: 'Gemini API 配额已达上限，请稍后再试或在 Settings > Secrets 中检查账单配额',
        });
        return;
      }
      if (
        statusCode === 400 ||
        /格式无效|过长|最多附加|仅支持|过大|编码数据无效|请输入指令/.test(msg)
      ) {
        res.status(400).json({ error: msg });
        return;
      }
      console.error('POST /api/ai/workbench-command failed:', err);
      res.status(502).json({ error: 'Gemini 解析指令失败，请稍后重试' });
    }
  });

  app.get('/api/obsidian/status', requireSyncAuth, async (req, res) => {
    try {
      const vault = await resolveObsidianVaultRoot();
      const status = await getObsidianVaultStatus(vault, {
        workbenchDir: typeof req.query.workbenchDir === 'string' ? req.query.workbenchDir : undefined,
        longPlansDir: typeof req.query.longPlansDir === 'string' ? req.query.longPlansDir : undefined,
      });
      res.json({ ok: true, ...status });
    } catch (err) {
      console.error('GET /api/obsidian/status failed:', err);
      res.status(500).json({ error: '读取 Obsidian 仓库状态失败' });
    }
  });

  app.post('/api/obsidian/pull', requireSyncAuth, async (req, res) => {
    try {
      const vault = await resolveObsidianVaultRoot();
      const payload = await pullWorkbenchFromObsidian(vault, {
        workbenchDir: typeof req.body?.workbenchDir === 'string' ? req.body.workbenchDir : undefined,
        longPlansDir: typeof req.body?.longPlansDir === 'string' ? req.body.longPlansDir : undefined,
      });
      res.json({ ok: true, ...payload });
    } catch (err) {
      console.error('POST /api/obsidian/pull failed:', err);
      res.status(500).json({ error: '从 Obsidian 文件夹拉取更新失败' });
    }
  });

  app.post('/api/obsidian/push', requireSyncAuth, async (req, res) => {
    try {
      const incomingState = isValidWorkbenchPayload(req.body?.state)
        ? (req.body.state as unknown as WorkbenchState)
        : ((await readStoredState())?.state as unknown as WorkbenchState | undefined);
      if (!incomingState) {
        res.status(400).json({ error: '缺少有效的工作台数据，无法推送到 Obsidian' });
        return;
      }
      const vault = await resolveObsidianVaultRoot();
      const result = await pushWorkbenchToObsidian(vault, incomingState, {
        workbenchDir: typeof req.body?.workbenchDir === 'string' ? req.body.workbenchDir : undefined,
        longPlansDir: typeof req.body?.longPlansDir === 'string' ? req.body.longPlansDir : undefined,
        dateStr: getBeijingDateStr(),
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      console.error('POST /api/obsidian/push failed:', err);
      res.status(500).json({ error: '推送工作台到 Obsidian 失败' });
    }
  });

  // Return JSON 404 for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // ========== FRONTEND SERVING (DEV VITE MIDDLEWARE / PROD DIST) ==========

  const STATIC_ASSET_EXT_RE = /\.(?:js|mjs|cjs|css|map|png|jpe?g|gif|svg|ico|webp|woff2?|ttf|eot|json|webmanifest|txt|xml)$/i;

  const serveStaticDist = () => {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.join(distDir, 'index.html');

    const sendAppHtml = async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      try {
        const html = await fs.readFile(indexPath, 'utf8');
        const body =
          APP_MODE === 'liubai'
            ? html.replace('<head>', '<head><script>window.__APP_MODE__="liubai";</script>')
            : html;
        res.type('text/html; charset=utf-8').send(body);
      } catch (err) {
        console.error('[serveStaticDist] Failed to read dist/index.html:', err);
        res.status(503).type('text/plain; charset=utf-8').send('前端构建文件缺失，请在服务器运行 npm run build');
      }
    };

    app.get('/', (req, res) => {
      void sendAppHtml(req, res);
    });

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base === 'liubai-manifest.json'
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );

    app.get('*', (req, res) => {
      if (req.path.startsWith('/assets/') || STATIC_ASSET_EXT_RE.test(req.path)) {
        res.status(404).type('text/plain; charset=utf-8').send('Not Found');
        return;
      }
      void sendAppHtml(req, res);
    });
  };

  if (IS_PROD) {
    serveStaticDist();
  } else {
    try {
      const { createServer: createViteServer } = await import('vite');
      const disableHmr = process.env.DISABLE_HMR === 'true';
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          ws: disableHmr ? false : undefined,
          hmr: disableHmr ? false : { server: httpServer },
          watch: disableHmr ? null : {},
        },
        appType: 'spa',
      });
      if (disableHmr) {
        // Vite 8 still serves /@vite/client pointing at port 24678 in middlewareMode even when
        // server.ws === false. Provide a lightweight no-WebSocket shim with all client exports.
        app.get('/@vite/client', (_req, res) => {
          res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + hash;
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
        });
      }
      app.use(vite.middlewares);
    } catch {
      serveStaticDist();
    }
  }

  // Global Express error middleware (e.g. malformed JSON body)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Express Error]', err);
    if (res.headersSent) return;
    res.status(400).json({ error: '请求格式错误或服务器内部异常' });
  });

  httpServer.on('error', (err) => {
    console.error('[Shiguang Sync Server] Fatal listen error:', err);
    process.exit(1);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Shiguang Sync Server] listening on http://0.0.0.0:${PORT} (mode=${APP_MODE}, env=${IS_PROD ? 'production' : 'development'})`,
    );
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[Shiguang Sync Server] Unhandled Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Shiguang Sync Server] Uncaught Exception:', err);
});

void startServer();
