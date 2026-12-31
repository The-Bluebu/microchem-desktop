'use strict';

/**
 * UI.2 P1 local persistence service (Electron main process / Node tests).
 *
 * Two deliberately separate stores live here:
 *  1. Independent draft ledger (`drafts/` under the app profile).
 *  2. Compatibility core + versioned companion pair store (P1-C, appended
 *     below the draft ledger in this same module).
 *
 * Nothing here calls an AI provider. Draft auto-save and recovery can never
 * mark a formal project saved, and opening/recovering never invokes a model.
 */

const fs = require('node:fs/promises');
const { constants: fsConstants } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const UI2_P1_VERSION = 1;
const SCENE_SCHEMA_VERSION = 1;
const MAX_PROJECT_BYTES = 4 * 1024 * 1024;
const MAX_COMPANION_BYTES = 16 * 1024 * 1024;
const PROJECT_COLLECTIONS = ['structures', 'views', 'annotations', 'measurements', 'steps', 'notes'];
const DRAFT_STATUSES = new Set(['building', 'awaiting_review', 'partially_applied', 'fully_resolved', 'abandoned', 'stale', 'orphaned', 'archived']);
const TERMINAL_DRAFT_STATUSES = new Set(['fully_resolved', 'abandoned']);

const DEFAULT_POLICY = Object.freeze({
  draftHistoryLimit: 20,
  terminalContentRetentionDays: 7,
  auditRetentionDays: 30,
  orphanReminderDays: 14,
  keepOldGenerations: 2,
  maxDraftLedgerBytes: 64 * 1024 * 1024,
});

class Ui2StoreError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'Ui2StoreError';
    this.code = code;
    this.details = details;
  }
}

function resolvePolicy(overrides = {}) {
  const merged = { ...DEFAULT_POLICY, ...overrides };
  for (const [key, value] of Object.entries(merged)) {
    if (!Number.isInteger(value) || value < 1) throw new Ui2StoreError('policy', `Invalid UI2 policy value: ${key}`);
  }
  return merged;
}

function nowDate(clock) {
  const value = typeof clock === 'function' ? clock() : new Date();
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Ui2StoreError('clock', 'UI2 clock returned an invalid time.');
  return date;
}

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function validateSafeId(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value)) {
    throw new Ui2StoreError('invalid-id', `${label} 不是有效的 UI2 标识。`);
  }
}

async function pathExists(target) {
  try {
    await fs.lstat(target);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function fsyncDirectory(directory) {
  try {
    const handle = await fs.open(directory, 'r');
    try { await handle.sync(); } finally { await handle.close(); }
  } catch (error) {
    // Windows does not allow opening directories as files on every filesystem.
    if (!['EISDIR', 'EPERM', 'EACCES', 'EINVAL', 'ENOTSUP', 'EBADF'].includes(error.code)) throw error;
  }
}

const WINDOWS_REPLACE_RETRY = [0, 30, 60, 120, 240];
const WINDOWS_REPLACE_ERRORS = new Set(['EACCES', 'EPERM', 'EBUSY']);

async function replaceByRename(temporary, target, { retry = true } = {}) {
  const waits = process.platform === 'win32' && retry ? WINDOWS_REPLACE_RETRY : [0];
  for (let attempt = 0; attempt < waits.length; attempt += 1) {
    if (waits[attempt]) await delay(waits[attempt]);
    try {
      await fs.rename(temporary, target);
      return;
    } catch (error) {
      if (!WINDOWS_REPLACE_ERRORS.has(error.code) || attempt === waits.length - 1) {
        if (WINDOWS_REPLACE_ERRORS.has(error.code)) {
          throw new Ui2StoreError('replace-denied', '目标文件正被占用或暂时不能替换，请关闭占用程序或另存。', { causeCode: error.code });
        }
        throw error;
      }
    }
  }
}

async function writeTempFile(target, data) {
  const handle = await fs.open(target, 'wx', 0o600);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Durable single-file replacement: same-directory temp + fsync + atomic rename. */
async function atomicWriteFile(target, data) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temporary = path.join(path.dirname(target), `.${path.basename(target)}.${randomUUID()}.tmp`);
  let created = false;
  try {
    await writeTempFile(temporary, data);
    created = true;
    await replaceByRename(temporary, target);
    created = false;
    await fsyncDirectory(path.dirname(target));
  } finally {
    if (created) await fs.unlink(temporary).catch(() => {});
  }
}

async function readJsonFile(target) {
  const text = await fs.readFile(target, 'utf8');
  try {
    return { value: JSON.parse(text), text };
  } catch {
    throw new Ui2StoreError('invalid-json', `文件不是有效 JSON：${path.basename(target)}`);
  }
}

async function directoryBytes(directory) {
  let total = 0;
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const entry of entries) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) total += await directoryBytes(target);
    else if (entry.isFile()) total += (await fs.stat(target)).size;
  }
  return total;
}

function hasUnprocessedDraftWork(snapshot) {
  if (['building', 'awaiting_review', 'partially_applied', 'stale', 'orphaned'].includes(snapshot.status)) return true;
  return Array.isArray(snapshot.items) && snapshot.items.some((item) => item && (item.state === 'pending' || item.state === 'blocked'));
}

function validateDraftSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw new Ui2StoreError('invalid-draft', '草稿内容无效。');
  validateSafeId(snapshot.draftId, 'draftId');
  validateSafeId(snapshot.taskId, 'taskId');
  validateSafeId(snapshot.projectId, 'projectId');
  if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0) throw new Ui2StoreError('invalid-draft', '草稿修订号无效。');
  if (!DRAFT_STATUSES.has(snapshot.status)) throw new Ui2StoreError('invalid-draft', '草稿状态无效。');
  if (!Array.isArray(snapshot.items)) throw new Ui2StoreError('invalid-draft', '草稿 items 必须为数组。');
  if (!Number.isSafeInteger(snapshot.baseWorkingVersion) || snapshot.baseWorkingVersion < 0) throw new Ui2StoreError('invalid-draft', '草稿基准版本无效。');
  return snapshot;
}

// ── Independent draft ledger ────────────────────────────────────────────────

/**
 * Store drafts independently of any project/companion file. Each successful
 * revision is an immutable JSON snapshot; HEAD is the only commit pointer.
 * Pending work is never purged for age or orphan status.
 */
function createUi2DraftStore(options = {}) {
  if (typeof options.profileRoot !== 'string' || !path.isAbsolute(options.profileRoot)) {
    throw new Ui2StoreError('invalid-root', 'UI2 草稿存储根目录必须是绝对路径。');
  }
  const profileRoot = path.resolve(options.profileRoot);
  const policy = resolvePolicy(options.policy || {});
  const draftsRoot = path.join(profileRoot, 'drafts');
  const auditsRoot = path.join(profileRoot, 'draft-audits');
  const clock = options.now || (() => new Date());
  const hooks = options.hooks || {};
  const nowIso = () => nowDate(clock).toISOString();

  function draftDir(draftId) {
    validateSafeId(draftId, 'draftId');
    return path.join(draftsRoot, draftId);
  }
  function revisionFile(draftId, revision) {
    return path.join(draftDir(draftId), 'revisions', `r${String(revision).padStart(8, '0')}.json`);
  }
  function headFile(draftId) { return path.join(draftDir(draftId), 'HEAD.json'); }

  async function readRevisionFile(draftId, revision) {
    const target = revisionFile(draftId, revision);
    let wrapper;
    try { wrapper = (await readJsonFile(target)).value; } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw new Ui2StoreError('draft-corrupt', `草稿版本 r${revision} 损坏或无法读取。`, { revision });
    }
    if (!wrapper || wrapper.format !== 'microchem.ui2.draft-revision' || wrapper.schemaVersion !== 1 ||
        wrapper.draftId !== draftId || wrapper.revision !== revision || !wrapper.snapshot) {
      throw new Ui2StoreError('draft-corrupt', `草稿版本 r${revision} 头部无效。`, { revision });
    }
    if (wrapper.snapshotDigest !== sha256Hex(canonicalJson(wrapper.snapshot))) {
      throw new Ui2StoreError('draft-corrupt', `草稿版本 r${revision} 完整性校验失败。`, { revision });
    }
    validateDraftSnapshot(wrapper.snapshot);
    return wrapper;
  }

  async function readHead(draftId) {
    let head;
    try { head = (await readJsonFile(headFile(draftId))).value; } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw new Ui2StoreError('draft-corrupt', '草稿 HEAD 指针损坏。');
    }
    if (!head || head.format !== 'microchem.ui2.draft-head' || head.schemaVersion !== 1 ||
        head.draftId !== draftId || !Number.isSafeInteger(head.revision) || typeof head.digest !== 'string') {
      throw new Ui2StoreError('draft-corrupt', '草稿 HEAD 指针格式无效。');
    }
    return head;
  }

  async function verifiedRevisions(draftId) {
    const folder = path.join(draftDir(draftId), 'revisions');
    const names = await fs.readdir(folder).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const revisions = names.map((name) => /^r(\d{8})\.json$/.exec(name)).filter(Boolean)
      .map((match) => Number(match[1])).sort((a, b) => b - a);
    const valid = [];
    for (const revision of revisions) {
      try {
        const wrapper = await readRevisionFile(draftId, revision);
        if (wrapper) valid.push(wrapper);
      } catch {
        // A corrupt newer snapshot is skipped only by explicit recovery/read fallback.
      }
    }
    return valid;
  }

  async function readDraft(draftId, { revision, fallbackOnCorrupt = true } = {}) {
    validateSafeId(draftId, 'draftId');
    if (revision !== undefined) {
      if (!Number.isSafeInteger(revision) || revision < 1) throw new Ui2StoreError('invalid-revision', '草稿修订号无效。');
      const wrapper = await readRevisionFile(draftId, revision);
      if (!wrapper) return null;
      return { snapshot: wrapper.snapshot, revision: wrapper.revision, recovered: false };
    }
    let head;
    let headError;
    try { head = await readHead(draftId); } catch (error) { headError = error; }
    if (head) {
      try {
        const wrapper = await readRevisionFile(draftId, head.revision);
        if (!wrapper) throw new Ui2StoreError('draft-corrupt', '草稿 HEAD 指向的版本缺失。');
        const raw = await fs.readFile(revisionFile(draftId, head.revision));
        if (sha256Hex(raw) !== head.digest) throw new Ui2StoreError('draft-corrupt', '草稿 HEAD 摘要不匹配。');
        return { snapshot: wrapper.snapshot, revision: wrapper.revision, recovered: false };
      } catch (error) {
        if (!fallbackOnCorrupt) throw error;
        headError = error;
      }
    }
    if (!fallbackOnCorrupt) return null;
    const valid = await verifiedRevisions(draftId);
    if (!valid.length) {
      if (headError) throw headError;
      return null;
    }
    const latest = valid[0];
    return {
      snapshot: latest.snapshot, revision: latest.revision, recovered: true,
      warning: headError ? `草稿 HEAD 或最新版本损坏，已回退到可验证的 r${latest.revision}。` : `草稿 HEAD 未提交完成，已恢复到可验证的 r${latest.revision}。`,
    };
  }

  async function writeHead(draftId, revision, digest, updatedAt) {
    const value = { format: 'microchem.ui2.draft-head', schemaVersion: 1, draftId, revision, digest, updatedAt };
    await atomicWriteFile(headFile(draftId), Buffer.from(JSON.stringify(value), 'utf8'));
  }

  async function saveDraft(snapshot, { expectedRevision } = {}) {
    validateDraftSnapshot(snapshot);
    const draftId = snapshot.draftId;
    let head = null;
    try { head = await readHead(draftId); } catch (error) {
      throw new Ui2StoreError('draft-corrupt', '草稿 HEAD 损坏，请先恢复草稿版本后再保存。');
    }
    const currentRevision = head ? head.revision : 0;
    if (expectedRevision !== undefined && expectedRevision !== currentRevision) {
      throw new Ui2StoreError('draft-conflict', '草稿已在其他位置更新，请重新读取后再保存。', { expectedRevision, currentRevision });
    }
    if (snapshot.revision !== currentRevision) {
      throw new Ui2StoreError('draft-conflict', '草稿基准修订与已提交版本不一致。', { expectedRevision: currentRevision, actual: snapshot.revision });
    }
    const newRevision = currentRevision + 1;
    const savedAt = nowIso();
    const nextSnapshot = { ...snapshot, revision: newRevision, previousRevision: currentRevision, updatedAt: savedAt };
    validateDraftSnapshot(nextSnapshot);
    const snapshotDigest = sha256Hex(canonicalJson(nextSnapshot));
    const wrapper = {
      format: 'microchem.ui2.draft-revision', schemaVersion: 1, draftId,
      revision: newRevision, previousRevision: currentRevision, storedAt: savedAt,
      snapshotDigest, snapshot: nextSnapshot,
    };
    const serialized = JSON.stringify(wrapper);
    const bytes = Buffer.byteLength(serialized, 'utf8');
    const usage = await directoryBytes(draftsRoot);
    if (usage + bytes > policy.maxDraftLedgerBytes) {
      throw new Ui2StoreError('draft-quota', '本机草稿存储空间不足；上一版本仍保留，请清理旧草稿或导出后重试。', {
        usage, incoming: bytes, limit: policy.maxDraftLedgerBytes,
      });
    }
    const revisionsFolder = path.join(draftDir(draftId), 'revisions');
    await fs.mkdir(revisionsFolder, { recursive: true });
    const target = revisionFile(draftId, newRevision);
    const temporary = path.join(revisionsFolder, `.r${newRevision}.${randomUUID()}.tmp`);
    let tempCreated = false;
    try {
      await writeTempFile(temporary, Buffer.from(serialized, 'utf8'));
      tempCreated = true;
      await replaceByRename(temporary, target);
      tempCreated = false;
      await fsyncDirectory(revisionsFolder);
      await hooks.onCheckpoint?.('draft-after-revision', { draftId, revision: newRevision });
      await writeHead(draftId, newRevision, sha256Hex(Buffer.from(serialized, 'utf8')), savedAt);
      await hooks.onCheckpoint?.('draft-after-head', { draftId, revision: newRevision });
    } catch (error) {
      if (tempCreated) await fs.unlink(temporary).catch(() => {});
      if (error instanceof Ui2StoreError) throw error;
      throw new Ui2StoreError('draft-write-failed', '草稿暂存失败；上一已提交版本仍保留。', { causeCode: error.code });
    }
    let pruned = [];
    try {
      // Keep history bounded automatically (default 20); current HEAD is never pruned.
      pruned = (await pruneDraftHistory(draftId, { keep: policy.draftHistoryLimit })).removed;
    } catch { /* Retention cleanup is best-effort after a committed revision; it must not fail a saved draft. */ }
    return { revision: newRevision, snapshot: nextSnapshot, pruned };
  }

  async function recoverDraftHead(draftId) {
    validateSafeId(draftId, 'draftId');
    const valid = await verifiedRevisions(draftId);
    if (!valid.length) return null;
    const latest = valid[0];
    const bytes = await fs.readFile(revisionFile(draftId, latest.revision));
    await writeHead(draftId, latest.revision, sha256Hex(bytes), nowIso());
    return { snapshot: latest.snapshot, revision: latest.revision, recovered: true };
  }

  async function listDrafts({ projectId } = {}) {
    const entries = await fs.readdir(draftsRoot, { withFileTypes: true }).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const result = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(entry.name)) continue;
      let read;
      try { read = await readDraft(entry.name); } catch (error) { result.push({ draftId: entry.name, error: error.message }); continue; }
      if (!read) continue;
      if (projectId && read.snapshot.projectId !== projectId) continue;
      result.push({
        draftId: entry.name, revision: read.revision, status: read.snapshot.status,
        projectId: read.snapshot.projectId, taskId: read.snapshot.taskId,
        recovered: read.recovered, updatedAt: read.snapshot.updatedAt,
      });
    }
    return result.sort((a, b) => String(a.draftId).localeCompare(String(b.draftId)));
  }

  async function restoreDraftRevision(draftId, revisionToRestore) {
    const old = await readDraft(draftId, { revision: revisionToRestore });
    if (!old) throw new Ui2StoreError('draft-revision-missing', '指定的草稿历史版本不存在。');
    const head = await readHead(draftId);
    const currentRevision = head ? head.revision : 0;
    return saveDraft({ ...old.snapshot, revision: currentRevision, restoredFromRevision: revisionToRestore }, { expectedRevision: currentRevision });
  }

  async function pruneDraftHistory(draftId, { keep = policy.draftHistoryLimit } = {}) {
    validateSafeId(draftId, 'draftId');
    if (!Number.isInteger(keep) || keep < 1) throw new Ui2StoreError('invalid-policy', '草稿历史保留数必须为正整数。');
    const folder = path.join(draftDir(draftId), 'revisions');
    const names = await fs.readdir(folder).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const revisions = names.map((name) => /^r(\d{8})\.json$/.exec(name)).filter(Boolean)
      .map((match) => Number(match[1])).sort((a, b) => b - a);
    const head = await readHead(draftId);
    const keepSet = new Set(revisions.slice(0, keep));
    if (head) keepSet.add(head.revision);
    const removed = [];
    for (const revision of revisions) {
      if (keepSet.has(revision)) continue;
      await fs.unlink(revisionFile(draftId, revision)).catch((error) => { if (error.code !== 'ENOENT') throw error; });
      removed.push(revision);
    }
    return { removed: removed.sort((a, b) => a - b) };
  }

  async function cleanupDrafts({ now } = {}) {
    const at = now === undefined ? nowDate(clock) : nowDate(() => now);
    const atMs = at.getTime();
    const day = 86_400_000;
    const purged = [];
    const reminders = [];
    const skipped = [];
    const entries = await fs.readdir(draftsRoot, { withFileTypes: true }).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      let read;
      try { read = await readDraft(entry.name, { fallbackOnCorrupt: false }); } catch { skipped.push({ draftId: entry.name, reason: 'corrupt' }); continue; }
      if (!read) continue;
      const snapshot = read.snapshot;
      const referenceTime = Date.parse(snapshot.terminalAt || snapshot.updatedAt || '');
      if (snapshot.status === 'orphaned') {
        if (Number.isFinite(referenceTime) && atMs - referenceTime >= policy.orphanReminderDays * day) reminders.push({ draftId: entry.name, revision: read.revision, since: snapshot.terminalAt || snapshot.updatedAt });
        continue;
      }
      if (!TERMINAL_DRAFT_STATUSES.has(snapshot.status) || hasUnprocessedDraftWork(snapshot)) continue;
      if (!Number.isFinite(referenceTime) || atMs - referenceTime < policy.terminalContentRetentionDays * day) continue;
      const audit = {
        format: 'microchem.ui2.draft-audit', schemaVersion: 1, draftId: entry.name,
        projectId: snapshot.projectId, taskId: snapshot.taskId, status: snapshot.status,
        revision: read.revision, createdAt: snapshot.createdAt, terminalAt: snapshot.terminalAt || snapshot.updatedAt,
        purgedAt: at.toISOString(), itemCount: snapshot.items.length,
      };
      await atomicWriteFile(path.join(auditsRoot, `${entry.name}.json`), Buffer.from(JSON.stringify(audit), 'utf8'));
      await hooks.onCheckpoint?.('draft-before-terminal-purge', { draftId: entry.name, revision: read.revision });
      await fs.rm(draftDir(entry.name), { recursive: true, force: true });
      purged.push({ draftId: entry.name, revision: read.revision, status: snapshot.status, auditRetainedUntil: new Date(atMs + policy.auditRetentionDays * day).toISOString() });
    }
    const auditRemoved = [];
    const audits = await fs.readdir(auditsRoot).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const name of audits) {
      if (!name.endsWith('.json')) continue;
      const target = path.join(auditsRoot, name);
      try {
        const audit = (await readJsonFile(target)).value;
        const purgedMs = Date.parse(audit.purgedAt);
        if (Number.isFinite(purgedMs) && atMs - purgedMs >= policy.auditRetentionDays * day) {
          await fs.unlink(target);
          auditRemoved.push(audit.draftId);
        }
      } catch { skipped.push({ draftId: name, reason: 'audit-corrupt' }); }
    }
    return { purged, reminders, skipped, auditRemoved };
  }

  async function getLedgerUsage() { return directoryBytes(draftsRoot); }

  return {
    policy, draftsRoot, auditsRoot,
    saveDraft, readDraft, recoverDraftHead, listDrafts, restoreDraftRevision,
    pruneDraftHistory, cleanupDrafts, getLedgerUsage,
  };
}

// ── Durable Task ledger (execution history; never applies or calls a model) ──

const TASK_STATUSES = new Set([
  'created', 'planning', 'running', 'waiting_teacher', 'paused', 'succeeded',
  'partially_completed', 'failed', 'cancelled', 'interrupted', 'handed_off', 'closed',
]);
const ACTIVE_TASK_STATUSES = new Set(['created', 'planning', 'running', 'waiting_teacher', 'paused']);

function validateTaskRecord(task) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) throw new Ui2StoreError('invalid-task', '任务记录无效。');
  validateSafeId(task.taskId, 'taskId'); validateSafeId(task.projectId, 'projectId');
  if (task.scopeId !== undefined) validateSafeId(task.scopeId, 'scopeId');
  if (task.lineageId !== undefined && (typeof task.lineageId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(task.lineageId))) throw new Ui2StoreError('invalid-task', '任务血缘身份无效。');
  if (typeof task.goal !== 'string') throw new Ui2StoreError('invalid-task', '任务目标必须是文本。');
  if (!TASK_STATUSES.has(task.status)) throw new Ui2StoreError('invalid-task', '任务状态无效。');
  if (!Number.isSafeInteger(task.revision) || task.revision < 1) throw new Ui2StoreError('invalid-task', '任务修订号无效。');
  return task;
}

// Public transcript only. Never serialize model requests, reasoning, or tool payloads here.
function chatTurn(task) {
  const e = task.execution;
  const thread = e.threadId || task.taskId;
  validateSafeId(thread, 'threadId');
  const messages = [];
  function add(key, role, text) {
    if (typeof text !== 'string' || !text) return;
    const safe = /(?:\bsk-[\w-]{10,}|authorization\s*:|bearer\s+\S+|api[_ -]?key\s*[:=]|<think>)/i.test(text)
      ? '（敏感内容已隐藏）' : text;
    messages.push({ id: task.taskId + ':' + key, seq: messages.length + 1, role, text: safe,
      time: task.chat?.messages?.find(m => m.id === task.taskId + ':' + key)?.time || task.updatedAt });
  }
  add('goal', 'user', task.goal);
  const pairs = e.clarifications || [];
  pairs.forEach(({question, answer}, i) => {
    add('q' + i, 'assistant', question);
    add('a' + i, 'user', answer);
  });
  if (e.pendingQuestion) add('q' + pairs.length, 'assistant', e.pendingQuestion.question);
  else add('reply', 'assistant', e.resultMessage);
  const objects = (e.plan || []).filter(n => n.status === 'done').flatMap(n =>
    [n.output?.structureId, n.output?.reactionId, n.output?.experimentId, n.output?.clipId]).filter(id => typeof id === 'string' && /^[\w.-]{1,128}$/.test(id));
  return { version: 1, thread, taskId: task.taskId, projectId: task.projectId, scopeId: task.scopeId,
    started: e.startedAt || task.updatedAt, status: task.status, objects, messages,
    complete: task.status === 'succeeded' && !!e.resultMessage && !e.pendingQuestion };
}

function createUi2TaskLedger(options = {}) {
  if (typeof options.profileRoot !== 'string' || !path.isAbsolute(options.profileRoot)) throw new Ui2StoreError('invalid-root', '任务账本根目录必须是绝对路径。');
  const tasksRoot = path.join(path.resolve(options.profileRoot), 'tasks');
  const clock = options.now || (() => new Date());
  const nowIso = () => nowDate(clock).toISOString();
  function taskFile(taskId) { validateSafeId(taskId, 'taskId'); return path.join(tasksRoot, `${taskId}.json`); }
  const hiddenFile = id => path.join(tasksRoot, '.removed-' + sha256Hex(id))
  async function hideThread(ids) {
    for (const id of ids) {
      validateSafeId(id,'taskId')
      await atomicWriteFile(hiddenFile(id), Buffer.from('1'))
    }
  }
  async function readTask(taskId) {
    validateSafeId(taskId, 'taskId')
    if (await pathExists(hiddenFile(taskId))) return null
    let record;
    try { record = (await readJsonFile(taskFile(taskId))).value; } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw new Ui2StoreError('task-corrupt', '任务记录损坏或无法读取。');
    }
    if (!record || record.format !== 'microchem.ui2.task' || record.schemaVersion !== 1) throw new Ui2StoreError('task-corrupt', '任务记录格式无效。');
    validateTaskRecord(record); return record;
  }
  async function saveTask(task, { expectedRevision } = {}) {
    validateSafeId(task?.taskId, 'taskId'); validateSafeId(task?.projectId, 'projectId');
    if (task.scopeId !== undefined) validateSafeId(task.scopeId, 'scopeId');
    if (typeof task.goal !== 'string' || !TASK_STATUSES.has(task.status)) throw new Ui2StoreError('invalid-task', '任务内容无效。');
    let execution;
    if (task.execution !== undefined) {
      if (!task.execution || typeof task.execution !== 'object' || Array.isArray(task.execution)) throw new Ui2StoreError('invalid-task', '任务执行账本无效。');
      try { execution = JSON.parse(JSON.stringify(task.execution)); } catch { throw new Ui2StoreError('invalid-task', '任务执行账本必须可序列化。'); }
      if (Buffer.byteLength(JSON.stringify(execution), 'utf8') > 512 * 1024) throw new Ui2StoreError('invalid-task', '任务执行账本超过 512 KiB 上限。');
    }
    if (await pathExists(hiddenFile(task.taskId))) throw new Ui2StoreError('removed','对话已删除，请新建对话。')
    const existing = await readTask(task.taskId);
    if (existing && existing.projectId !== task.projectId) throw new Ui2StoreError('task-conflict', '任务不能改绑到另一个项目。');
    const currentRevision = existing?.revision ?? 0;
    if (expectedRevision !== undefined && expectedRevision !== currentRevision) throw new Ui2StoreError('task-conflict', '任务已在其他位置更新，请重新读取。', { expectedRevision, currentRevision });
    if (existing && expectedRevision === undefined) throw new Ui2StoreError('task-conflict', '更新已有任务时必须提供 expectedRevision。');
    const record = {
      format: 'microchem.ui2.task', schemaVersion: 1, taskId: task.taskId, projectId: task.projectId,
      goal: task.goal, status: task.status, revision: currentRevision + 1, updatedAt: nowIso(),
      ...(task.interruptedFrom ? { interruptedFrom: task.interruptedFrom } : {}),
      ...(task.draftId ? { draftId: task.draftId } : {}),
      ...(task.scopeId ? { scopeId: task.scopeId } : {}),
      ...(task.lineageId ? { lineageId: task.lineageId } : {}),
      ...(execution !== undefined ? { execution } : {}),
    };
    if (execution?.startedAt && task.scopeId) {
      if (execution.scopeId !== task.scopeId || execution.projectId !== task.projectId || execution.taskId !== task.taskId)
        throw new Ui2StoreError('task-conflict', '会话与任务归属不一致。');
      record.chat = chatTurn({ ...record, chat: existing?.chat });
      // Only a ledger-observed first save can link the original unsaved history.
      if (existing?.scopeId?.startsWith('unsaved-') && existing.scopeId !== task.scopeId && task.scopeId.startsWith('lineage-'))
        record.chat.origin = existing.scopeId;
      else if (existing?.scopeId === task.scopeId && existing.chat?.origin) record.chat.origin = existing.chat.origin;
    }
    await atomicWriteFile(taskFile(task.taskId), Buffer.from(JSON.stringify(record), 'utf8'));
    return record;
  }
  async function listTasks({ projectId } = {}) {
    const names = await fs.readdir(tasksRoot).catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
    const tasks = [];
    for (const name of names) {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.json$/.test(name)) continue;
      try { const task = await readTask(name.slice(0, -5)); if (task && (!projectId || task.projectId === projectId)) tasks.push(task); }
      catch (error) { tasks.push({ taskId: name.slice(0, -5), error: error.message }); }
    }
    return tasks.sort((a, b) => String(a.taskId).localeCompare(String(b.taskId)));
  }
  /**
   * Startup-safe task recovery. Unknown in-flight tasks become interrupted;
   * terminal tasks stay unchanged. It returns no actions to run.
   */
  async function recoverTasksAfterRestart() {
    const tasks = await listTasks();
    const interrupted = [];
    const recovered = [];
    for (const task of tasks) {
      if (task.error) continue;
      if (!ACTIVE_TASK_STATUSES.has(task.status)) { recovered.push(task); continue; }
      const next = { ...task, status: 'interrupted', interruptedFrom: task.status, revision: task.revision + 1, updatedAt: nowIso() };
      await atomicWriteFile(taskFile(task.taskId), Buffer.from(JSON.stringify(next), 'utf8'));
      interrupted.push(task.taskId); recovered.push(next);
    }
    return { tasks: recovered, interrupted, automaticActions: [] };
  }
  async function chatPage(projectId, scopeId, before) {
    validateSafeId(projectId, 'projectId'); validateSafeId(scopeId, 'scopeId');
    const records = (await listTasks({ projectId })).filter(t => t.projectId === projectId && t.execution &&
      t.execution.projectId === projectId && t.execution.scopeId === t.scopeId);
    const migrated = new Set(records.map(t => t.chat?.origin).filter(Boolean));
    if (migrated.has(scopeId)) return { turns: [], facts: [] };
    const origins = new Set(records.filter(t => t.scopeId === scopeId && t.chat?.origin).map(t => t.chat.origin));
    const turns = records.filter(t => t.scopeId === scopeId || origins.has(t.scopeId))
      .map(t => chatTurn(t)).sort((a,b) => a.started.localeCompare(b.started) || a.taskId.localeCompare(b.taskId));
    const end = before ? turns.findIndex(t => t.taskId === before) : turns.length;
    if (end < 0) throw new Ui2StoreError('task-conflict', '会话分页位置已变更。');
    const start = Math.max(0, end - 12);
    const facts = [];
    if (!before) for (const t of turns.slice(0, start)) {
      if (!t.complete) continue;
      for (const m of t.messages) if (m.role === 'user' && /[0-9]|酸性|碱性|中性|改为|改成|更正|纠正|介质|过量|少量|加热|催化/.test(m.text))
        facts.push({ thread: t.thread, id: m.id, text: m.text.slice(-200) });
    }
    return { turns: turns.slice(start,end), before: start ? turns[start].taskId : undefined, facts };
  }
  async function unsavedChats() {
    const records = await listTasks();
    const moved = new Set(records.map(t => t.chat?.origin).filter(Boolean));
    const seen = new Set();
    const result = [];
    for (const t of records.sort((a,b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))) {
      if (!t.scopeId?.startsWith('unsaved-') || !t.execution || moved.has(t.scopeId) || seen.has(t.scopeId)) continue;
      seen.add(t.scopeId);
      result.push({ projectId: t.projectId, scopeId: t.scopeId, updatedAt: t.updatedAt });
    }
    return result;
  }
  return { tasksRoot, hideThread, unsavedChats, chatPage, readTask, saveTask, listTasks, recoverTasksAfterRestart };
}

// ── Paired project store (P1-C) ─────────────────────────────────────────────

const PAIR_FORMAT = {
  generation: 'microchem.ui2.generation',
  current: 'microchem.ui2.current',
  journal: 'microchem.ui2.save-journal',
  binding: 'microchem.ui2.binding',
  lock: 'microchem.ui2.project-lock',
  companion: 'microchem.ui2.companion',
};
const GEN_COUNT = 12;
const ACTIVE_PROCESS_LOCKS = new Map();

function padGeneration(generation) {
  if (!Number.isSafeInteger(generation) || generation < 0) throw new Ui2StoreError('generation', '无效的 UI2 代际号。');
  return String(generation).padStart(GEN_COUNT, '0');
}

async function regularFileBytes(filePath, { allowMissing = false, maxBytes = MAX_PROJECT_BYTES } = {}) {
  let info;
  try { info = await fs.lstat(filePath); } catch (error) {
    if (allowMissing && error.code === 'ENOENT') return null;
    throw error;
  }
  if (!info.isFile() || info.isSymbolicLink()) throw new Ui2StoreError('invalid-path', '目标必须是普通文件，不能是链接或目录。');
  if (info.size > maxBytes) throw new Ui2StoreError('size', '文件超过允许的大小限制。');
  return fs.readFile(filePath);
}

function validateCoreText(text) {
  if (typeof text !== 'string') throw new Ui2StoreError('invalid-core', '缺少核心工程文本。');
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length > MAX_PROJECT_BYTES) throw new Ui2StoreError('size', '工程文件超过 4 MiB。');
  let doc;
  try { doc = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Ui2StoreError('invalid-core', '工程文件不是有效的 JSON。'); }
  if (doc && typeof doc.schemaVersion === 'number' && doc.schemaVersion > SCENE_SCHEMA_VERSION) {
    throw new Ui2StoreError('unsupported-version', '此工程由更新版本的 Microchem 创建，请使用对应版本。');
  }
  if (!doc || doc.schemaVersion !== SCENE_SCHEMA_VERSION || typeof doc.id !== 'string' || typeof doc.title !== 'string' ||
      !Number.isSafeInteger(doc.revision) || doc.revision < 0 || !PROJECT_COLLECTIONS.every((field) => Array.isArray(doc[field]))) {
    throw new Ui2StoreError('invalid-core', '工程文件的 v1 基础字段无效。');
  }
  return { bytes, doc };
}

function validateCompanion(companion, projectId) {
  if (!companion || typeof companion !== 'object' || Array.isArray(companion)) throw new Ui2StoreError('invalid-companion', '伴随层内容无效。');
  if (companion.format !== PAIR_FORMAT.companion || companion.schemaVersion !== 1) {
    throw new Ui2StoreError('invalid-companion', '伴随层格式或版本不受支持。');
  }
  if (companion.projectId !== projectId) throw new Ui2StoreError('invalid-companion', '伴随层与核心工程身份不匹配。');
  if (!companion.layers || typeof companion.layers !== 'object' || Array.isArray(companion.layers)) throw new Ui2StoreError('invalid-companion', '伴随层缺少版本化 layers。');
  for (const layer of ['teaching', 'evidence', 'review']) {
    const value = companion.layers[layer];
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.schemaVersion !== 1) {
      throw new Ui2StoreError('invalid-companion', `伴随层 ${layer} 缺少受支持的 schemaVersion。`);
    }
  }
  return companion;
}

function defaultCompanion(projectId) {
  return {
    format: PAIR_FORMAT.companion, schemaVersion: 1, projectId,
    layers: {
      teaching: { schemaVersion: 1, notes: [] },
      evidence: { schemaVersion: 1, records: [] },
      review: { schemaVersion: 1, batches: [] },
    },
  };
}

function canonicalProjectPath(filePath) {
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath) || filePath.includes('\0') || path.extname(filePath).toLowerCase() !== '.microchem') {
    throw new Ui2StoreError('invalid-path', '请提供绝对的 .microchem 工程文件路径。');
  }
  let resolved = path.resolve(filePath);
  if (process.platform === 'win32') resolved = resolved.toLowerCase();
  return resolved;
}

async function canonicalExistingParentPath(filePath) {
  const resolved = canonicalProjectPath(filePath);
  let parent;
  try { parent = await fs.realpath(path.dirname(resolved)); } catch (error) {
    if (error.code === 'ENOENT') throw new Ui2StoreError('invalid-path', '工程所在目录不存在。');
    throw error;
  }
  return path.join(process.platform === 'win32' ? parent.toLowerCase() : parent, path.basename(resolved));
}

function ui2DirFor(corePath) { return path.join(path.dirname(corePath), '.microchem-ui2'); }
function lineagesRootFor(corePath) { return path.join(ui2DirFor(corePath), 'lineages'); }
function generationDir(lineageDir, generation) { return path.join(lineageDir, 'generations', padGeneration(generation)); }
function stagingDir(lineageDir, txId) { return path.join(lineageDir, 'staging', txId); }
function journalFile(lineageDir, txId) { return path.join(lineageDir, 'journal', `${txId}.json`); }
function currentFile(lineageDir) { return path.join(lineageDir, 'CURRENT.json'); }

async function pathIsDirectory(target) {
  try { return (await fs.stat(target)).isDirectory(); } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function fileIdentity(corePath) {
  try {
    const stat = await fs.stat(corePath, { bigint: true });
    if (stat.ino !== 0n) return `${stat.dev}:${stat.ino}`;
    return null;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function parseCoreBytes(bytes) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new Ui2StoreError('core-invalid', '核心工程不是有效 UTF-8。'); }
  const validated = validateCoreText(text);
  return { bytes, text, doc: validated.doc, digest: sha256Hex(bytes) };
}

async function readCoreInfo(corePath) {
  const bytes = await regularFileBytes(corePath);
  return parseCoreBytes(bytes);
}

async function readCoreInfoIfExists(corePath) {
  try { return await readCoreInfo(corePath); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function listLocalLineages(corePath) {
  const root = lineagesRootFor(corePath);
  const entries = await fs.readdir(root, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return entries.filter((entry) => entry.isDirectory() && /^[a-f0-9-]{16,64}$/i.test(entry.name)).map((entry) => ({ lineageId: entry.name, dir: path.join(root, entry.name) }))
    .sort((a, b) => a.lineageId.localeCompare(b.lineageId));
}

async function readGenerationUnsafe(lineageDir, generation) {
  const directory = generationDir(lineageDir, generation);
  const manifestRaw = await regularFileBytes(path.join(directory, 'manifest.json'), { maxBytes: 64 * 1024 });
  if (!manifestRaw) throw new Ui2StoreError('companion-missing', '代际 manifest 缺失。');
  let manifest;
  try { manifest = JSON.parse(manifestRaw.toString('utf8')); } catch { throw new Ui2StoreError('companion-corrupt', '代际 manifest 不是有效 JSON。'); }
  const manifestDigest = sha256Hex(manifestRaw);
  if (!manifest || manifest.format !== PAIR_FORMAT.generation || manifest.schemaVersion !== 1 ||
      manifest.generation !== generation || typeof manifest.lineageId !== 'string' || typeof manifest.projectId !== 'string' ||
      !Number.isSafeInteger(manifest.coreRevision) || typeof manifest.coreDigest !== 'string' || typeof manifest.companionDigest !== 'string') {
    throw new Ui2StoreError('companion-corrupt', '代际 manifest 格式无效。');
  }
  const coreSnapshotRaw = await regularFileBytes(path.join(directory, 'core.snapshot'), { maxBytes: MAX_PROJECT_BYTES });
  if (!coreSnapshotRaw || sha256Hex(coreSnapshotRaw) !== manifest.coreDigest) throw new Ui2StoreError('companion-corrupt', '核心快照完整性失败。');
  const coreSnapshot = parseCoreBytes(coreSnapshotRaw);
  if (coreSnapshot.doc.id !== manifest.projectId || coreSnapshot.doc.revision !== manifest.coreRevision) throw new Ui2StoreError('companion-corrupt', '核心快照身份与 manifest 不一致。');
  const companionRaw = await regularFileBytes(path.join(directory, 'companion.json'), { maxBytes: MAX_COMPANION_BYTES });
  if (!companionRaw || sha256Hex(companionRaw) !== manifest.companionDigest) throw new Ui2StoreError('companion-corrupt', '伴随层完整性失败。');
  let companion;
  try { companion = JSON.parse(companionRaw.toString('utf8')); } catch { throw new Ui2StoreError('companion-corrupt', '伴随层不是有效 JSON。'); }
  validateCompanion(companion, manifest.projectId);
  return { generation, manifest, manifestDigest, manifestRaw, coreSnapshotRaw, coreSnapshot, companionRaw, companion };
}

async function readGenerationSafe(lineageDir, generation) {
  try { return { ok: true, value: await readGenerationUnsafe(lineageDir, generation) }; }
  catch (error) { return { ok: false, error }; }
}

async function readCurrentUnsafe(lineageDir) {
  let raw;
  try { raw = await regularFileBytes(currentFile(lineageDir), { maxBytes: 64 * 1024 }); } catch (error) {
    if (error.code === 'ENOENT') throw new Ui2StoreError('current-missing', 'CURRENT 提交指针不存在。');
    throw error;
  }
  let pointer;
  try { pointer = JSON.parse(raw.toString('utf8')); } catch { throw new Ui2StoreError('current-corrupt', 'CURRENT 提交指针不是有效 JSON。'); }
  if (!pointer || pointer.format !== PAIR_FORMAT.current || pointer.schemaVersion !== 1 || typeof pointer.lineageId !== 'string' ||
      !Number.isSafeInteger(pointer.generation) || typeof pointer.manifestDigest !== 'string') {
    throw new Ui2StoreError('current-corrupt', 'CURRENT 指针格式无效。');
  }
  return { pointer, rawDigest: sha256Hex(raw) };
}

async function readCurrentSafe(lineageDir) {
  try { return { ok: true, ...(await readCurrentUnsafe(lineageDir)) }; }
  catch (error) {
    if (error.code === 'current-missing') return { ok: false, missing: true, error };
    return { ok: false, missing: false, error };
  }
}

async function writeCurrent(lineageDir, lineageId, generation, manifestDigest) {
  const pointer = { format: PAIR_FORMAT.current, schemaVersion: 1, lineageId, generation, manifestDigest };
  await atomicWriteFile(currentFile(lineageDir), Buffer.from(JSON.stringify(pointer), 'utf8'));
}

async function listJournals(lineageDir) {
  const directory = path.join(lineageDir, 'journal');
  const names = await fs.readdir(directory).catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
  return names.filter((name) => /^[a-f0-9-]{16,64}\.json$/i.test(name)).sort().map((name) => path.join(directory, name));
}

function validateJournal(journal, lineageId) {
  if (!journal || journal.format !== PAIR_FORMAT.journal || journal.schemaVersion !== 1 ||
      !['save', 'attach-baseline'].includes(journal.kind) || journal.lineageId !== lineageId ||
      typeof journal.txId !== 'string' || !Number.isSafeInteger(journal.candidateGeneration) ||
      typeof journal.corePath !== 'string' ||
      typeof journal.projectId !== 'string' || typeof journal.candidateCoreDigest !== 'string' ||
      typeof journal.candidateCompanionDigest !== 'string' || typeof journal.manifestDigest !== 'string') {
    throw new Ui2StoreError('journal-corrupt', '保存事务日志无效。');
  }
  if (journal.prevGeneration !== null && !Number.isSafeInteger(journal.prevGeneration)) throw new Ui2StoreError('journal-corrupt', '保存事务的前驱代际无效。');
  return journal;
}

async function readJournal(filePath, lineageId) {
  const raw = await regularFileBytes(filePath, { maxBytes: 64 * 1024 });
  if (!raw) throw new Ui2StoreError('journal-corrupt', '保存事务日志缺失。');
  let journal;
  try { journal = JSON.parse(raw.toString('utf8')); } catch { throw new Ui2StoreError('journal-corrupt', '保存事务日志不是有效 JSON。'); }
  return { journal: validateJournal(journal, lineageId), rawDigest: sha256Hex(raw) };
}

async function listGenerationNumbers(lineageDir) {
  const names = await fs.readdir(path.join(lineageDir, 'generations')).catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
  return names.map((name) => /^\d{12}$/.test(name) ? Number(name) : null).filter((value) => value !== null).sort((a, b) => a - b);
}

function createUi2ProjectStore(options = {}) {
  if (typeof options.profileRoot !== 'string' || !path.isAbsolute(options.profileRoot)) {
    throw new Ui2StoreError('invalid-root', 'UI2 持久化根目录必须是绝对路径。');
  }
  const profileRoot = path.resolve(options.profileRoot);
  const policy = resolvePolicy(options.policy || {});
  const clock = options.now || (() => new Date());
  const hooks = options.hooks || {};
  const nowIso = () => nowDate(clock).toISOString();
  const registryRoot = path.join(profileRoot, 'project-registry');
  const locksRoot = path.join(profileRoot, 'project-locks');
  const draftStore = createUi2DraftStore(options);
  const taskLedger = createUi2TaskLedger(options);
  const leases = new Map();
  const writeQueues = new Map();

  /**
   * Multiple in-flight renderer calls may share one lease. Serialize all
   * mutating operations for that lease so generation allocation, staging and
   * CURRENT/read-back cannot interleave. Read-only inspect stays unlocked.
   */
  function serializeLeaseWrite(lease, operation) {
    const token = lease && typeof lease.token === 'string' ? lease.token : null;
    if (!token) return Promise.resolve().then(operation);
    const prior = writeQueues.get(token) || Promise.resolve();
    const run = prior.catch(() => {}).then(operation);
    const settled = run.then(() => undefined, () => undefined);
    writeQueues.set(token, settled);
    return run.finally(() => { if (writeQueues.get(token) === settled) writeQueues.delete(token); });
  }

  async function checkpoint(name, context = {}) { await hooks.onCheckpoint?.(name, context); }

  async function acquireLease(corePath, { ownerId = 'ui2-p1-workspace' } = {}) {
    const key = await canonicalExistingParentPath(corePath);
    if (ACTIVE_PROCESS_LOCKS.has(key)) {
      throw new Ui2StoreError('lease-busy', '此工程已在本进程的另一个工作区打开；当前只读。', { ownerPid: process.pid });
    }
    await fs.mkdir(locksRoot, { recursive: true });
    const token = randomUUID();
    const lockPath = path.join(locksRoot, `${sha256Hex(key)}.json`);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const payload = { format: PAIR_FORMAT.lock, schemaVersion: 1, key, token, pid: process.pid, ownerId, acquiredAt: nowIso() };
      try {
        const handle = await fs.open(lockPath, 'wx', 0o600);
        try {
          await handle.writeFile(Buffer.from(JSON.stringify(payload), 'utf8'));
          await handle.sync();
        } finally { await handle.close(); }
        ACTIVE_PROCESS_LOCKS.set(key, token);
        const lease = Object.freeze({ token, key, corePath: key, ownerId });
        leases.set(token, lease);
        return lease;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        let existing;
        try { existing = (await readJsonFile(lockPath)).value; } catch { throw new Ui2StoreError('lease-corrupt', '工程锁信息损坏或无法判断归属；已进入只读保护。'); }
        if (!existing || existing.format !== PAIR_FORMAT.lock || typeof existing.pid !== 'number' || typeof existing.token !== 'string' || typeof existing.key !== 'string') {
          throw new Ui2StoreError('lease-corrupt', '工程锁信息无效；请确认没有其他窗口后手动处理旧锁文件。', { lockFile: lockPath });
        }
        let alive;
        if (existing.pid === process.pid) alive = ACTIVE_PROCESS_LOCKS.has(existing.key) && ACTIVE_PROCESS_LOCKS.get(existing.key) === existing.token;
        else { try { process.kill(existing.pid, 0); alive = true; } catch (killError) { alive = killError.code === 'EPERM'; } }
        if (alive) throw new Ui2StoreError('lease-busy', '此工程已在另一个工作区打开；当前窗口只读。', { ownerPid: existing.pid, ownerId: existing.ownerId });
        // The owning process is gone. Keep any unknown/corrupt file untouched; only reclaim a valid dead-owner lock.
        await fs.unlink(lockPath).catch((unlinkError) => { if (unlinkError.code !== 'ENOENT') throw unlinkError; });
      }
    }
    throw new Ui2StoreError('lease-busy', '无法获得工程写锁，请稍后重试。');
  }

  async function releaseLease(lease) {
    if (!lease || typeof lease.token !== 'string') return false;
    const owned = leases.get(lease.token);
    if (!owned) return false;
    const lockPath = path.join(locksRoot, `${sha256Hex(owned.key)}.json`);
    try {
      const existing = (await readJsonFile(lockPath)).value;
      if (existing?.format === PAIR_FORMAT.lock && existing.token === lease.token) await fs.unlink(lockPath).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Ui2StoreError('lease-release-failed', '工程锁释放失败；请保留窗口或人工确认锁文件。');
    }
    leases.delete(lease.token);
    if (ACTIVE_PROCESS_LOCKS.get(owned.key) === lease.token) ACTIVE_PROCESS_LOCKS.delete(owned.key);
    return true;
  }

  async function assertLease(lease, corePath) {
    const key = await canonicalExistingParentPath(corePath);
    if (!lease || typeof lease.token !== 'string' || !leases.has(lease.token)) throw new Ui2StoreError('lease-required', '此写操作需要当前工作区持有的工程锁。');
    const owned = leases.get(lease.token);
    if (owned.key !== key || owned.corePath !== key || ACTIVE_PROCESS_LOCKS.get(key) !== lease.token) throw new Ui2StoreError('lease-invalid', '工程锁与目标工程不匹配或已失效。');
    return owned;
  }

  async function listRegistry() {
    const names = await fs.readdir(registryRoot).catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
    const entries = [];
    for (const name of names) {
      if (!name.endsWith('.json') || name.startsWith('.')) continue;
      try {
        const entry = (await readJsonFile(path.join(registryRoot, name))).value;
        if (entry?.format === PAIR_FORMAT.binding && entry.schemaVersion === 1 && typeof entry.lineageId === 'string' && typeof entry.companionDir === 'string' && typeof entry.corePath === 'string') entries.push(entry);
      } catch { /* A damaged registry entry must not silently re-bind a project. */ }
    }
    return entries;
  }

  async function writeRegistryBinding(corePath, lineageId, lineageDir, coreInfo) {
    const entry = {
      format: PAIR_FORMAT.binding, schemaVersion: 1, lineageId, projectId: coreInfo.doc.id,
      corePath: await canonicalExistingParentPath(corePath), companionDir: path.resolve(lineageDir),
      fileIdentity: await fileIdentity(corePath), updatedAt: nowIso(),
    };
    await atomicWriteFile(path.join(registryRoot, `${lineageId}.json`), Buffer.from(JSON.stringify(entry), 'utf8'));
  }

  function bindingMatchesReg(entry, key) { return entry.fileIdentity && entry.fileIdentity !== '' && entry.fileIdentity === key; }

  async function inspectLineage(corePath, coreInfo, lineageId, lineageDir, bindingKind) {
    const base = {
      corePath: await canonicalExistingParentPath(corePath), coreText: coreInfo.text, coreDigest: coreInfo.digest,
      projectId: coreInfo.doc.id, revision: coreInfo.doc.revision, title: coreInfo.doc.title,
      lineageId, companionDir: path.resolve(lineageDir), bindingKind,
    };
    const journals = await listJournals(lineageDir);
    if (journals.length) return { ...base, state: 'recovery_required', pendingJournals: journals.length, writable: false, readOnly: true };
    const current = await readCurrentSafe(lineageDir);
    if (!current.ok) {
      if (current.missing) {
        const generations = await listGenerationNumbers(lineageDir).catch(() => []);
        if (generations.length) return { ...base, state: 'companion_unbound', writable: false, readOnly: true, reason: 'CURRENT 缺失，但存在未绑定代际；不会自动加载。' };
        return { ...base, state: 'legacy_core', writable: true, readOnly: false };
      }
      return { ...base, state: 'companion_corrupt', writable: false, readOnly: true, reason: current.error.message };
    }
    if (current.pointer.lineageId !== lineageId) return { ...base, state: 'ambiguous_binding', writable: false, readOnly: true, reason: 'CURRENT 的 lineage 与目录不一致。' };
    const loaded = await readGenerationSafe(lineageDir, current.pointer.generation);
    if (!loaded.ok) return { ...base, state: 'companion_corrupt', writable: false, readOnly: true, reason: loaded.error.message };
    const gen = loaded.value;
    if (gen.manifestDigest !== current.pointer.manifestDigest) return { ...base, state: 'companion_corrupt', writable: false, readOnly: true, reason: 'CURRENT 的 manifest 摘要不匹配。' };
    if (gen.manifest.lineageId !== lineageId) return { ...base, state: 'companion_corrupt', writable: false, readOnly: true, reason: '代际 manifest 的 lineage 不匹配。' };
    if (gen.manifest.projectId !== coreInfo.doc.id || gen.manifest.coreRevision !== coreInfo.doc.revision || gen.manifest.coreDigest !== coreInfo.digest) {
      return {
        ...base, state: 'external_changed', writable: false, readOnly: true, generation: current.pointer.generation,
        companionGeneration: current.pointer.generation,
        reason: '当前核心 v1 与已提交伴层不属于同一保存版本；旧伴层已暂停只读。',
      };
    }
    return {
      ...base, state: 'paired_clean', writable: true, readOnly: false,
      generation: current.pointer.generation, companionGeneration: current.pointer.generation,
      companion: gen.companion, companionDigest: gen.manifest.companionDigest,
    };
  }

  async function inspectProject(corePath) {
    const key = await canonicalExistingParentPath(corePath);
    const localLineages = await listLocalLineages(key);
    const registry = await listRegistry();
    let coreInfo = null;
    try { coreInfo = await readCoreInfo(key); } catch (error) {
      if (error.code === 'ENOENT') {
        let liveLineages = 0;
        for (const local of localLineages) {
          // Sibling lineages in the same directory belong to other core files, not this missing path.
          const boundHere = registry.find((entry) => entry.lineageId === local.lineageId);
          if (boundHere && path.resolve(boundHere.corePath) !== path.resolve(key)) continue;
          const hasCurrent = await pathExists(currentFile(local.dir));
          const hasGenerations = (await listGenerationNumbers(local.dir).catch(() => [])).length > 0;
          const hasJournal = (await listJournals(local.dir).catch(() => [])).length > 0;
          if (hasCurrent || hasGenerations || hasJournal) liveLineages += 1;
        }
        if (liveLineages) return { state: 'orphan_companion', corePath: key, writable: false, readOnly: true, lineages: liveLineages };
        return { state: 'core_missing', corePath: key, writable: false, readOnly: true };
      }
      return { state: 'core_invalid', corePath: key, writable: false, readOnly: true, reason: error.message };
    }
    const identity = await fileIdentity(key);
    const bound = registry.find((entry) => bindingMatchesReg(entry, identity) && entry.projectId === coreInfo.doc.id);
    const localById = new Map(localLineages.map((lineage) => [lineage.lineageId, lineage]));

    if (bound) {
      let dir = bound.companionDir;
      if (!(await pathIsDirectory(dir))) dir = localById.get(bound.lineageId)?.dir ?? '';
      if (dir) return inspectLineage(key, coreInfo, bound.lineageId, dir, bound.companionDir === dir ? 'identity' : 'identity-relocated');
    }

    // A journal is authoritative evidence of an interrupted transaction and must be
    // surfaced before candidate heuristics (especially for a first save with no CURRENT).
    for (const local of localLineages) {
      if ((await listJournals(local.dir)).length) return inspectLineage(key, coreInfo, local.lineageId, local.dir, 'recovery');
    }

    // Detect an identical copy: another registry-bound copy still exists at a different path and its lineage is present here.
    for (const entry of registry) {
      if (entry.projectId !== coreInfo.doc.id) continue;
      if (path.resolve(entry.corePath) === path.resolve(key)) continue;
      if (!(await pathExists(entry.corePath))) continue;
      const local = localById.get(entry.lineageId);
      if (!local) continue;
      const loaded = await readCurrentSafe(local.dir).catch(() => ({ ok: false }));
      if (loaded.ok && loaded.pointer.generation !== undefined) {
        const gen = await readGenerationSafe(local.dir, loaded.pointer.generation);
        if (gen.ok && gen.value.manifest.projectId === coreInfo.doc.id &&
            gen.value.manifest.coreDigest === coreInfo.digest && gen.value.manifest.coreRevision === coreInfo.doc.revision) {
          return {
            state: 'copy_detected', corePath: key, coreText: coreInfo.text, coreDigest: coreInfo.digest,
            projectId: coreInfo.doc.id, revision: coreInfo.doc.revision, title: coreInfo.doc.title,
            sourceLineageId: entry.lineageId, lineageId: entry.lineageId, lineageDir: local.dir,
            writable: false, readOnly: true, forkable: true,
            reason: '检测到另一个仍存在的同源工程；这是独立副本，不能共用原 lineage 的 CURRENT/WAL。',
          };
        }
      }
    }

    if (localLineages.length) {
      const validCandidates = [];
      let corruptCount = 0;
      let ignoredEmpty = 0;
      for (const local of localLineages) {
        const current = await readCurrentSafe(local.dir);
        if (!current.ok) {
          if (current.missing && (await listGenerationNumbers(local.dir).catch(() => [])).length === 0) { ignoredEmpty += 1; continue; }
          corruptCount += 1; continue;
        }
        const loaded = await readGenerationSafe(local.dir, current.pointer.generation);
        if (!loaded.ok || loaded.value.manifestDigest !== current.pointer.manifestDigest) { corruptCount += 1; continue; }
        if (loaded.value.manifest.lineageId !== local.lineageId) { corruptCount += 1; continue; }
        validCandidates.push({ local, gen: loaded.value, pointer: current.pointer });
      }
      const exact = validCandidates.filter((candidate) => candidate.gen.manifest.coreDigest === coreInfo.digest && candidate.gen.manifest.projectId === coreInfo.doc.id);
      if (exact.length === 1) return inspectLineage(key, coreInfo, exact[0].local.lineageId, exact[0].local.dir, 'local');
      if (exact.length > 1) return { state: 'ambiguous_binding', corePath: key, writable: false, readOnly: true, reason: '多个伴随血缘都与当前核心摘要匹配，需教师选择，不能猜测。' };
      const sameProject = validCandidates.filter((candidate) => candidate.gen.manifest.projectId === coreInfo.doc.id);
      if (sameProject.length === 1) return inspectLineage(key, coreInfo, sameProject[0].local.lineageId, sameProject[0].local.dir, 'local');
      if (sameProject.length > 1) return { state: 'ambiguous_binding', corePath: key, writable: false, readOnly: true, reason: '同目录存在多个同项目伴随血缘，需教师指定。' };
      // An intact sibling's metadata cannot own an unrelated v1 file. A stale
      // binding at this path or an unreadable generation still requires review.
      if (corruptCount || registry.some(entry => path.resolve(entry.corePath) === path.resolve(key))) return { state: 'companion_corrupt', corePath: key, writable: false, readOnly: true, reason: '同目录存在损坏或失效的伴随层，已进入只读保护。' };
      if ((ignoredEmpty || validCandidates.length) && !corruptCount) return { ...coreInfo, coreText: coreInfo.text, state: 'legacy_core', corePath: key, writable: true, readOnly: false };
    }

    return { ...coreInfo, coreText: coreInfo.text, state: 'legacy_core', corePath: key, writable: true, readOnly: false };
  }

  async function writeGenerationFiles(directory, data) {
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, 'core.snapshot'), data.coreBytes);
    await fs.writeFile(path.join(directory, 'companion.json'), data.companionBytes);
    await fs.writeFile(path.join(directory, 'manifest.json'), data.manifestBytes);
    for (const name of ['core.snapshot', 'companion.json', 'manifest.json']) {
      const handle = await fs.open(path.join(directory, name), 'r+');
      try { await handle.sync(); } finally { await handle.close(); }
    }
    await fsyncDirectory(directory);
  }

  function makeGenerationData({ lineageId, generation, parentGeneration, coreInfo, coreBytes, companion, createdAt }) {
    validateCompanion(companion, coreInfo.doc.id);
    const companionBytes = Buffer.from(JSON.stringify(companion), 'utf8');
    if (companionBytes.length > MAX_COMPANION_BYTES) {
      throw new Ui2StoreError('companion-too-large', '伴随层内容超过 16 MiB 上限；未开始保存，原版本保持不变。', { bytes: companionBytes.length, limit: MAX_COMPANION_BYTES });
    }
    const manifest = {
      format: PAIR_FORMAT.generation, schemaVersion: 1, lineageId, generation, parentGeneration,
      projectId: coreInfo.doc.id, coreRevision: coreInfo.doc.revision, coreDigest: sha256Hex(coreBytes),
      coreBytes: coreBytes.length, companionDigest: sha256Hex(companionBytes), companionBytes: companionBytes.length,
      createdAt,
    };
    const manifestBytes = Buffer.from(JSON.stringify(manifest), 'utf8');
    return { coreBytes, companionBytes, manifestBytes, manifestDigest: sha256Hex(manifestBytes), manifest };
  }

  async function writeJournal(lineageDir, journal) {
    await atomicWriteFile(journalFile(lineageDir, journal.txId), Buffer.from(JSON.stringify(journal), 'utf8'));
  }

  async function cleanupJournalAndStaging(lineageDir, txId) {
    await fs.unlink(journalFile(lineageDir, txId)).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    await fs.rm(stagingDir(lineageDir, txId), { recursive: true, force: true }).catch(() => {});
  }

  async function installCoreBytes(corePath, bytes, { beforeReplace } = {}) {
    const temporary = path.join(path.dirname(corePath), `.microchem-ui2-${randomUUID()}.tmp`);
    let created = false;
    try {
      await writeTempFile(temporary, bytes);
      created = true;
      // Final narrow recheck after the temp file is durable, immediately before rename.
      // A non-cooperating old writer can still race the final rename; such a race is
      // detected later by CURRENT/core digest mismatch rather than silently hidden.
      if (beforeReplace) await beforeReplace();
      await replaceByRename(temporary, corePath);
      created = false;
      await fsyncDirectory(path.dirname(corePath));
    } finally {
      if (created) await fs.unlink(temporary).catch(() => {});
    }
  }

  async function verifyPair(corePath, lineageDir, expectedGeneration) {
    const current = await readCurrentUnsafe(lineageDir);
    if (current.pointer.generation !== expectedGeneration) throw new Ui2StoreError('readback', 'CURRENT 不是本次提交的代际。');
    const gen = await readGenerationUnsafe(lineageDir, expectedGeneration);
    if (current.pointer.manifestDigest !== gen.manifestDigest) throw new Ui2StoreError('readback', 'CURRENT 的 manifest 摘要不匹配。');
    const core = await readCoreInfo(corePath);
    if (gen.manifest.lineageId !== current.pointer.lineageId || gen.manifest.lineageId !== path.basename(lineageDir) ||
        gen.manifest.projectId !== core.doc.id || gen.manifest.coreRevision !== core.doc.revision) {
      throw new Ui2StoreError('readback', '核心身份/修订或伴层 lineage 与 manifest 不一致。');
    }
    if (core.digest !== gen.manifest.coreDigest || core.digest !== sha256Hex(gen.coreSnapshotRaw)) throw new Ui2StoreError('readback', '最终核心与已提交核心快照不一致。');
    return { generation: expectedGeneration, manifest: gen.manifest, core, companion: gen.companion, companionDigest: gen.manifest.companionDigest };
  }

  async function attachBaseline(corePath, lease, coreInfo, { hooks: callHooks } = {}) {
    await assertLease(lease, corePath);
    const key = await canonicalExistingParentPath(corePath);
    const lineageId = randomUUID();
    const lineageDir = path.join(lineagesRootFor(key), lineageId);
    await fs.mkdir(path.join(lineageDir, 'generations'), { recursive: true });
    await fs.mkdir(path.join(lineageDir, 'staging'), { recursive: true });
    await fs.mkdir(path.join(lineageDir, 'journal'), { recursive: true });
    const txId = randomUUID(); const generation = 0;
    const createdAt = nowIso();
    const companion = defaultCompanion(coreInfo.doc.id);
    const data = makeGenerationData({ lineageId, generation, parentGeneration: null, coreInfo, coreBytes: coreInfo.bytes, companion, createdAt });
    const staged = stagingDir(lineageDir, txId);
    const emit = async (name, context = {}) => {
      await checkpoint(name, context);
      await callHooks?.onCheckpoint?.(name, context);
    };
    try {
      await emit('attach:before-baseline-write', { lineageId, txId });
      await writeGenerationFiles(staged, data);
      await emit('attach:after-baseline', { lineageId, txId });
      const journal = {
        format: PAIR_FORMAT.journal, schemaVersion: 1, kind: 'attach-baseline', txId, lineageId,
        corePath: key,
        projectId: coreInfo.doc.id, prevGeneration: null, candidateGeneration: generation,
        expectedBaseDigest: coreInfo.digest, candidateCoreDigest: sha256Hex(coreInfo.bytes),
        candidateRevision: coreInfo.doc.revision, candidateCompanionDigest: data.manifest.companionDigest,
        manifestDigest: data.manifestDigest, createdAt,
      };
      await emit('attach:before-journal', { lineageId, txId });
      await writeJournal(lineageDir, journal);
      await emit('attach:after-wal', { lineageId, txId });
      await fs.rename(staged, generationDir(lineageDir, generation));
      await fsyncDirectory(path.join(lineageDir, 'generations'));
      await emit('attach:after-generation', { lineageId, txId });
      const now = await readCoreInfoIfExists(key);
      if (!now || now.digest !== coreInfo.digest) throw new Ui2StoreError('core-changed', '建立伴随层前核心文件已发生变化。');
      await emit('attach:before-current', { lineageId, txId });
      await writeCurrent(lineageDir, lineageId, generation, data.manifestDigest);
      await emit('attach:after-current', { lineageId, txId });
      await verifyPair(key, lineageDir, generation);
      await cleanupJournalAndStaging(lineageDir, txId).catch(() => {});
      await writeRegistryBinding(key, lineageId, lineageDir, coreInfo).catch(() => {});
      return { lineageId, lineageDir, generation, companion };
    } catch (error) {
      // If CURRENT never reached the baseline, the legacy core is untouched. Clean only our uncommitted attempt.
      const current = await readCurrentSafe(lineageDir);
      if (!(current.ok && current.pointer.generation === generation)) {
        await fs.unlink(journalFile(lineageDir, txId)).catch(() => {});
        await fs.rm(staged, { recursive: true, force: true }).catch(() => {});
        await fs.rm(generationDir(lineageDir, generation), { recursive: true, force: true }).catch(() => {});
        throw error instanceof Ui2StoreError ? error : new Ui2StoreError('attach-failed', '首次建立伴随层未完成，原核心文件未被改动。', { cause: String(error) });
      }
      await cleanupJournalAndStaging(lineageDir, txId).catch(() => {});
      return { lineageId, lineageDir, generation, companion };
    }
  }

  async function saveProjectUnlocked(corePath, { lease, coreText, companion, expectedBaseDigest, hooks: saveHooks } = {}) {
    await assertLease(lease, corePath);
    const key = await canonicalExistingParentPath(corePath);
    let incoming;
    try { incoming = validateCoreText(coreText); } catch (error) { throw error instanceof Ui2StoreError ? error : new Ui2StoreError('invalid-core', '工程内容无效。'); }
    if (expectedBaseDigest !== undefined && expectedBaseDigest !== null && typeof expectedBaseDigest !== 'string') throw new Ui2StoreError('invalid-request', 'expectedBaseDigest 必须为字符串或 null。');
    let state = await inspectProject(key);
    let lineageId; let lineageDir; let previousGeneration = null; let previousCoreInfo = null;
    const baseBefore = await readCoreInfoIfExists(key).catch((error) => { throw error; });
    if (state.state === 'recovery_required') throw new Ui2StoreError('recovery-required', '此工程有未完成的保存事务，必须先恢复，不能继续覆盖保存。');
    if (state.state === 'copy_detected') throw new Ui2StoreError('copy-detected', '这是同源工程的独立副本；请先建立独立血缘后再保存。');
    if (state.state === 'external_changed') throw new Ui2StoreError('external-change', '核心工程与伴层不属于同一版本；旧伴层已暂停，请先对账。');
    if (['companion_corrupt', 'companion_unbound', 'ambiguous_binding', 'core_invalid', 'orphan_companion'].includes(state.state)) {
      throw new Ui2StoreError(state.state, state.reason || '工程或伴随层状态不允许写入；已进入只读保护。');
    }
    if (baseBefore) {
      const expected = expectedBaseDigest === undefined ? baseBefore.digest : expectedBaseDigest;
      if (expected !== baseBefore.digest) throw new Ui2StoreError('conflict', '磁盘核心工程已变化；未覆盖该版本。', { expected, actual: baseBefore.digest });
      if (state.state === 'legacy_core') {
        const attached = await attachBaseline(key, lease, baseBefore, { hooks: saveHooks });
        lineageId = attached.lineageId; lineageDir = attached.lineageDir; previousGeneration = attached.generation;
        previousCoreInfo = baseBefore;
      } else if (state.state === 'paired_clean') {
        lineageId = state.lineageId; lineageDir = state.companionDir; previousGeneration = state.generation; previousCoreInfo = baseBefore;
      } else {
        throw new Ui2StoreError('invalid-state', `当前工程状态 ${state.state} 不允许保存。`);
      }
    } else {
      if (state.state !== 'core_missing') throw new Ui2StoreError('invalid-state', `当前工程状态 ${state.state} 不允许首次保存。`);
      if (expectedBaseDigest !== undefined && expectedBaseDigest !== null) throw new Ui2StoreError('conflict', '磁盘不存在可匹配的旧核心工程。');
      lineageId = randomUUID();
      lineageDir = path.join(lineagesRootFor(key), lineageId);
      await fs.mkdir(path.join(lineageDir, 'generations'), { recursive: true });
      await fs.mkdir(path.join(lineageDir, 'staging'), { recursive: true });
      await fs.mkdir(path.join(lineageDir, 'journal'), { recursive: true });
      previousGeneration = null; previousCoreInfo = null;
    }
    const doc = incoming.doc;
    if (previousCoreInfo && previousCoreInfo.doc.id !== doc.id) throw new Ui2StoreError('invalid-core', '替换核心不能改变工程 id；另存请使用独立副本。');
    let nextCompanion;
    if (companion === undefined) {
      if (previousGeneration !== null) {
        const prev = await readGenerationUnsafe(lineageDir, previousGeneration);
        nextCompanion = prev.companion;
      } else nextCompanion = defaultCompanion(doc.id);
    } else nextCompanion = validateCompanion(companion, doc.id);
    nextCompanion = JSON.parse(JSON.stringify(nextCompanion));
    const txId = randomUUID();
    const generationNumbers = await listGenerationNumbers(lineageDir);
    const newGeneration = Math.max(previousGeneration ?? 0, ...generationNumbers) + 1;
    const parentGeneration = previousGeneration;
    const createdAt = nowIso();
    const incomingInfo = { doc, bytes: incoming.bytes };
    const data = makeGenerationData({ lineageId, generation: newGeneration, parentGeneration, coreInfo: incomingInfo, coreBytes: incoming.bytes, companion: nextCompanion, createdAt });
    const staged = stagingDir(lineageDir, txId);
    const finalGenerationDir = generationDir(lineageDir, newGeneration);
    const journal = {
      format: PAIR_FORMAT.journal, schemaVersion: 1, kind: 'save', txId, lineageId, projectId: doc.id,
      corePath: key,
      prevGeneration: previousGeneration, candidateGeneration: newGeneration, expectedBaseDigest: previousCoreInfo?.digest ?? null,
      candidateCoreDigest: sha256Hex(incoming.bytes), candidateRevision: doc.revision,
      candidateCompanionDigest: data.manifest.companionDigest, manifestDigest: data.manifestDigest, createdAt,
    };
    let coreInstalled = false;
    let committed = false;
    let manifestPublished = false;
    const emit = async (name, context = {}) => {
      await checkpoint(name, context);
      await saveHooks?.onCheckpoint?.(name, context);
    };
    try {
      await emit('save:before-staging', { txId, generation: newGeneration });
      await fs.mkdir(staged, { recursive: true });
      await emit('save:before-companion-write', { txId, generation: newGeneration });
      await writeGenerationFiles(staged, data);
      await emit('save:after-staging', { txId, generation: newGeneration });
      await emit('save:before-journal', { txId, generation: newGeneration });
      await writeJournal(lineageDir, journal);
      await emit('save:after-wal', { txId, generation: newGeneration });
      await fs.rename(staged, finalGenerationDir);
      manifestPublished = true;
      await fsyncDirectory(path.join(lineageDir, 'generations'));
      await emit('save:after-generation', { txId, generation: newGeneration });
      const currentBase = await readCoreInfoIfExists(key);
      const baseDigest = previousCoreInfo?.digest ?? null;
      if ((currentBase?.digest ?? null) !== baseDigest || currentBase?.doc.id !== (previousCoreInfo?.doc.id ?? currentBase?.doc.id)) {
        throw new Ui2StoreError('conflict', '保存准备期间核心工程被外部修改；已中止且未覆盖。');
      }
      await emit('save:before-core-install', { txId, generation: newGeneration });
      if (currentBase === null) {
        // Verify no file appeared immediately before installation.
        if (await readCoreInfoIfExists(key)) throw new Ui2StoreError('conflict', '保存准备期间核心文件被创建；已中止。');
      }
      await installCoreBytes(key, incoming.bytes, {
        beforeReplace: async () => {
          const latest = await readCoreInfoIfExists(key);
          if ((latest?.digest ?? null) !== baseDigest || (latest?.doc.id ?? null) !== (previousCoreInfo?.doc.id ?? null)) {
            throw new Ui2StoreError('conflict', '替换前最后一次核对发现核心工程已被外部修改；候选作废，未覆盖。');
          }
        },
      });
      coreInstalled = true;
      await emit('save:after-core-install', { txId, generation: newGeneration });
      await emit('save:before-current-switch', { txId, generation: newGeneration });
      await writeCurrent(lineageDir, lineageId, newGeneration, data.manifestDigest);
      committed = true;
      await emit('save:after-current-switch', { txId, generation: newGeneration });
      await emit('save:before-readback', { txId, generation: newGeneration });
      const verified = await verifyPair(key, lineageDir, newGeneration);
      await emit('save:after-readback', { txId, generation: newGeneration });
      await cleanupJournalAndStaging(lineageDir, txId).catch(() => {});
      let registryWarning;
      try { await writeRegistryBinding(key, lineageId, lineageDir, verified.core); } catch (error) { registryWarning = error.message; }
      return {
        status: 'saved', lineageId, generation: newGeneration, coreRevision: doc.revision,
        coreDigest: verified.manifest.coreDigest, companionDigest: verified.manifest.companionDigest,
        readbackVerified: true, savedAt: createdAt, ...(registryWarning ? { registryWarning } : {}),
      };
    } catch (error) {
      let pointerAdvanced = committed;
      if (!pointerAdvanced) {
        const current = await readCurrentSafe(lineageDir).catch(() => ({ ok: false }));
        if (current.ok && current.pointer.generation === newGeneration) pointerAdvanced = true;
      }
      if (pointerAdvanced) {
        // CURRENT is the commit point. Do not overwrite anything here: recovery must verify or quarantine.
        throw error instanceof Ui2StoreError && error.code === 'READBACK_FAILED'
          ? error : new Ui2StoreError('readback-failed', '提交点已写入但读回未完成；未显示保存成功，请重新打开以恢复确认。', { committed: true, recoveryRequired: true, cause: error.message });
      }
      if (coreInstalled) {
        const restored = await rollbackCoreBytes(key, lineageDir, previousGeneration, previousCoreInfo)
          .then(() => true).catch(() => false);
        if (!restored) throw new Ui2StoreError('recovery-required', '保存失败且旧核心恢复未完成；请保留窗口并由恢复流程处理。', { recoveryRequired: true });
        const restoredInfo = await readCoreInfoIfExists(key).catch(() => null);
        if (restoredInfo) await writeRegistryBinding(key, lineageId, lineageDir, restoredInfo).catch(() => {});
      }
      await cleanupJournalAndStaging(lineageDir, txId).catch(() => {});
      if (manifestPublished) await fs.rm(finalGenerationDir, { recursive: true, force: true }).catch(() => {});
      if (error instanceof Ui2StoreError && ['conflict', 'core-changed'].includes(error.code)) throw error;
      throw new Ui2StoreError('save-failed', '保存未提交；原工程保持上一次完整版本，候选已作废。', { cause: error.message });
    }
  }

  async function rollbackCoreBytes(corePath, lineageDir, previousGeneration, previousCoreInfo) {
    if (previousGeneration !== null) {
      const prev = await readGenerationUnsafe(lineageDir, previousGeneration);
      await installCoreBytes(corePath, prev.coreSnapshotRaw);
      const now = await readCoreInfo(corePath);
      if (now.digest !== prev.manifest.coreDigest) throw new Ui2StoreError('rollback', '恢复旧核心后校验失败。');
      return;
    }
    try { await fs.unlink(corePath); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    try { await fsyncDirectory(path.dirname(corePath)); } catch { /* best effort */ }
  }

  async function recoverProjectUnlocked(corePath, { lease } = {}) {
    await assertLease(lease, corePath);
    const key = await canonicalExistingParentPath(corePath);
    const local = await listLocalLineages(key);
    const registry = await listRegistry();
    const identity = await fileIdentity(key);
    const bound = registry.find((entry) => bindingMatchesReg(entry, identity) && entry.corePath === key) || registry.find((entry) => bindingMatchesReg(entry, identity));
    const localById = new Map(local.map((lineage) => [lineage.lineageId, lineage.dir]));
    const dirs = new Map();
    // Recovery must be scoped to this core, not every lineage that shares the directory.
    // Many same-project files (forks/copies) can coexist under one .microchem-ui2.
    if (bound) {
      const boundDir = (await pathIsDirectory(bound.companionDir)) ? bound.companionDir : localById.get(bound.lineageId);
      if (boundDir) dirs.set(bound.lineageId, boundDir);
    } else {
      for (const lineage of local) {
        const entry = registry.find((candidate) => candidate.lineageId === lineage.lineageId);
        if (entry && (entry.corePath === key || (identity && entry.fileIdentity === identity))) { dirs.set(lineage.lineageId, lineage.dir); continue; }
        if (entry) continue; // explicitly belongs to another core
        // First-save/attach WAL has no registry entry yet; its journal records the intended core path.
        const journalNames = await listJournals(lineage.dir);
        let matchesThisCore = false;
        for (const journalPath of journalNames) {
          try { const { value: journal } = await readJsonFile(journalPath); if (journal?.corePath === key) { matchesThisCore = true; break; } } catch { /* handled below when selected by explicit ownership */ }
        }
        if (matchesThisCore) dirs.set(lineage.lineageId, lineage.dir);
      }
    }
    const results = [];
    for (const [lineageId, lineageDir] of dirs) {
      const journals = await listJournals(lineageDir);
      if (!journals.length) continue;
      if (journals.length > 1) { results.push({ status: 'manual-required', lineageId, reason: '存在多个未结保存事务，不能猜测次序。', readOnly: true }); continue; }
      let journal;
      try { journal = (await readJournal(journals[0], lineageId)).journal; }
      catch (error) { results.push({ status: 'manual-required', lineageId, reason: error.message, readOnly: true }); continue; }
      const report = await recoverOne(key, lineageId, lineageDir, journal);
      results.push(report);
    }
    return { results, recoveryRequired: results.some((entry) => entry.readOnly), writable: !results.some((entry) => entry.readOnly) };
  }

  async function recoverOne(corePath, lineageId, lineageDir, journal) {
    const candidateLoaded = await readGenerationSafe(lineageDir, journal.candidateGeneration);
    const candidate = candidateLoaded.ok ? candidateLoaded.value : null;
    const candidateValid = !!candidate && candidate.manifestDigest === journal.manifestDigest &&
      candidate.manifest.projectId === journal.projectId && candidate.manifest.lineageId === lineageId &&
      candidate.manifest.coreDigest === journal.candidateCoreDigest &&
      candidate.manifest.companionDigest === journal.candidateCompanionDigest;
    const current = await readCurrentSafe(lineageDir);
    let finalCore = null; let coreError = null;
    try { finalCore = await readCoreInfo(corePath); } catch (error) { if (error.code !== 'ENOENT') coreError = error; }
    if (finalCore && finalCore.doc.id !== journal.projectId) return { status: 'manual-required', lineageId, reason: '最终核心的 projectId 与本事务不一致；不覆盖。', readOnly: true, conflict: true };
    let prev = null;
    if (journal.prevGeneration !== null) {
      const loaded = await readGenerationSafe(lineageDir, journal.prevGeneration);
      if (loaded.ok) prev = loaded.value;
    }
    const finish = async (status, extra = {}) => {
      await cleanupJournalAndStaging(lineageDir, journal.txId).catch(() => {});
      return { status, lineageId, ...extra };
    };
    const manual = (reason, extra = {}) => ({ status: 'manual-required', lineageId, reason, readOnly: true, ...extra });

    if (current.ok) {
      if (current.pointer.lineageId !== lineageId) return manual('CURRENT 的 lineage 与事务不一致。');
      const pointerGeneration = current.pointer.generation;
      if (pointerGeneration === journal.candidateGeneration) {
        if (!candidateValid) return manual('CURRENT 指向新代，但候选代校验失败；须保留证据由教师处理。');
        if (finalCore && finalCore.digest === candidate.manifest.coreDigest) {
          try { await verifyPair(corePath, lineageDir, pointerGeneration); } catch (error) { return manual(error.message); }
          await writeRegistryBinding(corePath, lineageId, lineageDir, finalCore).catch(() => {});
          return finish('confirmed_committed', { generation: pointerGeneration, readOnly: false });
        }
        if (finalCore === null || coreError) {
          // CURRENT commits the new generation. Only restore when the final core is absent/corrupt, never over another valid v1.
          if (coreError || !finalCore) {
            await installCoreBytes(corePath, candidate.coreSnapshotRaw).catch(() => {});
            try { await verifyPair(corePath, lineageDir, pointerGeneration); } catch (error) { return manual(error.message); }
            const restored = await readCoreInfo(corePath);
            await writeRegistryBinding(corePath, lineageId, lineageDir, restored).catch(() => {});
            return finish('restored_committed_core', { generation: pointerGeneration, readOnly: false });
          }
        }
        return manual('CURRENT 已提交，但最终核心是另一个有效版本；不会覆盖，保持只读冲突。', { generation: pointerGeneration, conflict: true });
      }
      if (pointerGeneration === journal.prevGeneration) {
        if (!prev) return manual('前驱完整代不可用，无法自动回滚。');
        if (finalCore && finalCore.digest === prev.manifest.coreDigest) {
          await writeRegistryBinding(corePath, lineageId, lineageDir, finalCore).catch(() => {});
          return finish('aborted_uncommitted', { generation: pointerGeneration, readOnly: false });
        }
        if (finalCore && finalCore.digest === candidate?.manifest.coreDigest) {
          await installCoreBytes(corePath, prev.coreSnapshotRaw).catch(() => {});
          try { await verifyPair(corePath, lineageDir, pointerGeneration); } catch (error) { return manual(error.message); }
          const restored = await readCoreInfo(corePath);
          await writeRegistryBinding(corePath, lineageId, lineageDir, restored).catch(() => {});
          return finish('rolled_back_uncommitted', { generation: pointerGeneration, readOnly: false });
        }
        if (!finalCore && !coreError) {
          await installCoreBytes(corePath, prev.coreSnapshotRaw).catch(() => {});
          try { await verifyPair(corePath, lineageDir, pointerGeneration); } catch (error) { return manual(error.message); }
          const restored = await readCoreInfo(corePath);
          await writeRegistryBinding(corePath, lineageId, lineageDir, restored).catch(() => {});
          return finish('restored_previous_core', { generation: pointerGeneration, readOnly: false });
        }
        return manual('最终核心与旧/新代际均不匹配；不覆盖未知有效版本，保持只读保护。', { generation: pointerGeneration, conflict: true });
      }
      return manual('CURRENT 指向无法由该事务解释的代际。');
    }

    // No usable CURRENT pointer. Only an intact complete candidate may make forward progress; never guess over another valid file.
    if (current.missing) {
      if (!candidateValid) {
        if (finalCore && !coreError) {
          await cleanupJournalAndStaging(lineageDir, journal.txId).catch(() => {});
          return { status: journal.kind === 'attach-baseline' ? 'aborted_attach' : 'aborted_uncommitted', lineageId, readOnly: false };
        }
        if (!finalCore && !coreError) {
          await cleanupJournalAndStaging(lineageDir, journal.txId).catch(() => {});
          return { status: 'aborted_uncommitted', lineageId, readOnly: false, noProjectWasCreated: true };
        }
        return manual('事务缺少完整候选代，最终核心也没有可核验的已提交版本；保留原件只读。');
      }
      if (finalCore && finalCore.digest !== candidate.manifest.coreDigest) {
        return manual('最终核心是不同于事务候选的有效 v1；不覆盖未知来源文件。', { conflict: true });
      }
      let installed = false;
      if (!finalCore) {
        await installCoreBytes(corePath, candidate.coreSnapshotRaw).catch(() => {});
        installed = true;
      }
      try { await writeCurrent(lineageDir, lineageId, journal.candidateGeneration, candidate.manifestDigest); }
      catch (error) { return manual(`提交恢复失败：${error.message}`); }
      try { await verifyPair(corePath, lineageDir, journal.candidateGeneration); } catch (error) { return manual(error.message); }
      const nowCore = await readCoreInfo(corePath);
      await writeRegistryBinding(corePath, lineageId, lineageDir, nowCore).catch(() => {});
      return finish(journal.kind === 'attach-baseline' ? 'baseline_attached_on_recovery' : 'first_save_completed_on_recovery', {
        generation: journal.candidateGeneration, readOnly: false, restoredCoreFromSnapshot: installed,
      });
    }
    return manual(current.error?.message || 'CURRENT 损坏，不猜测当前代际；请保留文件并从备份恢复。');
  }

  async function forkCopyUnlocked(corePath, { lease } = {}) {
    await assertLease(lease, corePath);
    const key = await canonicalExistingParentPath(corePath);
    const state = await inspectProject(key);
    if (state.state !== 'copy_detected') throw new Ui2StoreError('invalid-state', '只有被识别的同源副本才能建立独立血缘。');
    const sourceGen = await readGenerationUnsafe(state.lineageDir, (await readCurrentUnsafe(state.lineageDir)).pointer.generation);
    const core = await readCoreInfo(key);
    const newLineageId = randomUUID();
    const newDir = path.join(lineagesRootFor(key), newLineageId);
    const staging = path.join(newDir, `.fork-${randomUUID()}`);
    const data = makeGenerationData({
      lineageId: newLineageId, generation: 1, parentGeneration: null, coreInfo: core,
      coreBytes: core.bytes, companion: sourceGen.companion, createdAt: nowIso(),
    });
    await fs.mkdir(path.join(newDir, 'generations'), { recursive: true });
    try {
      await writeGenerationFiles(staging, data);
      await fs.rename(staging, generationDir(newDir, 1));
      await writeCurrent(newDir, newLineageId, 1, data.manifestDigest);
      await verifyPair(key, newDir, 1);
      await writeRegistryBinding(key, newLineageId, newDir, core);
      return { lineageId: newLineageId, lineageDir: newDir, generation: 1, state: 'paired_clean' };
    } catch (error) {
      await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
      throw error instanceof Ui2StoreError ? error : new Ui2StoreError('fork-failed', '建立独立副本失败；原工程与源血缘未被修改。', { cause: error.message });
    }
  }

  async function saveAsFork(sourceCorePath, targetCorePath, { lease } = {}) {
    const sourceKey = await canonicalExistingParentPath(sourceCorePath);
    const source = await inspectProject(sourceKey);
    if (source.state !== 'paired_clean') throw new Ui2StoreError('invalid-state', '只有完整成对保存的工程才能另存为新血缘。');
    const targetKey = await canonicalExistingParentPath(targetCorePath);
    await assertLease(lease, targetKey);
    if (await pathExists(targetKey)) throw new Ui2StoreError('conflict', '另存目标已存在；不会覆盖。');
    const companion = source.companion;
    return saveProject(targetKey, { lease, coreText: source.coreText, companion, expectedBaseDigest: null, hooks: { onCheckpoint: checkpoint } });
  }

  async function committedVersions(file, wanted) {
    const state = await inspectProject(file)
    if (state.state !== 'paired_clean') return []
    const result = []
    let cursor = state.generation
    while (Number.isSafeInteger(cursor) && cursor > 0) {
      const loaded = await readGenerationSafe(state.companionDir, cursor)
      if (!loaded.ok) break
      const {manifest,coreSnapshot,companion} = loaded.value
      if (manifest.lineageId !== state.lineageId || manifest.projectId !== state.projectId || manifest.generation !== cursor) break
      if (cursor === wanted) return {doc: coreSnapshot.doc,companion}
      result.push({number:cursor,title:coreSnapshot.doc.title,time:manifest.createdAt})
      if (!(manifest.parentGeneration < cursor)) break
      cursor = manifest.parentGeneration
    }
    return result
  }

  async function pruneGenerationsUnlocked(corePath, { lease } = {}) {
    await assertLease(lease, corePath);
    const key = await canonicalExistingParentPath(corePath);
    const state = await inspectProject(key);
    if (state.state !== 'paired_clean') throw new Ui2StoreError('invalid-state', '只能在完整成对保存的工程上清理旧代。');
    const lineageDir = state.companionDir;
    const lineages = await listJournals(lineageDir);
    if (lineages.length) throw new Ui2StoreError('recovery-required', '存在未结事务时不能清理代际。');
    const keep = new Set([state.generation]);
    let cursor = state.generation;
    for (let count = 0; count < policy.keepOldGenerations; count += 1) {
      const loaded = await readGenerationSafe(lineageDir, cursor);
      if (!loaded.ok || loaded.value.manifest.parentGeneration === null) break;
      const parent = loaded.value.manifest.parentGeneration;
      keep.add(parent); cursor = parent;
    }
    const removed = [];
    for (const generation of await listGenerationNumbers(lineageDir)) {
      if (keep.has(generation)) continue;
      await fs.rm(generationDir(lineageDir, generation), { recursive: true, force: true });
      removed.push(generation);
    }
    return { kept: [...keep].sort((a, b) => a - b), removed };
  }

  async function saveProject(corePath, options = {}) {
    return serializeLeaseWrite(options.lease, () => saveProjectUnlocked(corePath, options));
  }
  async function recoverProject(corePath, options = {}) {
    return serializeLeaseWrite(options.lease, () => recoverProjectUnlocked(corePath, options));
  }
  async function forkCopy(corePath, options = {}) {
    return serializeLeaseWrite(options.lease, () => forkCopyUnlocked(corePath, options));
  }
  async function pruneGenerations(corePath, options = {}) {
    return serializeLeaseWrite(options.lease, () => pruneGenerationsUnlocked(corePath, options));
  }

  return {
    ...draftStore,
    ...taskLedger,
    policy, profileRoot, registryRoot, locksRoot,
    acquireLease, releaseLease,
    committedVersions, readCoreInfo, inspectProject, saveProject, recoverProject, forkCopy, saveAsFork, pruneGenerations,
  };
}

module.exports = {
  UI2_P1_VERSION, DEFAULT_POLICY, Ui2StoreError, resolvePolicy, canonicalJson, sha256Hex,
  createUi2DraftStore, createUi2TaskLedger, createUi2ProjectStore, defaultCompanion,
};
