const { constants } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const MAX_PROJECT_BYTES = 4 * 1024 * 1024;
const SCENE_SCHEMA_VERSION = 1;
const collections = ['structures', 'views', 'annotations', 'measurements', 'steps', 'notes'];
const writes = new Map();
const windowsShareRetry = [0, 30, 60, 120, 240];
const windowsReplaceErrors = new Set(['EACCES', 'EPERM', 'EBUSY']);

class ProjectFileError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ProjectFileError';
    this.code = code;
  }
}

function validatePath(filePath) {
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath) || filePath.includes('\0') ||
      path.extname(filePath).toLowerCase() !== '.microchem') {
    throw new ProjectFileError('invalid-path', '请选择扩展名为 .microchem 的工程文件。');
  }
}

function validateSize(size) {
  if (size > MAX_PROJECT_BYTES) {
    throw new ProjectFileError('size', '工程文件超过 4 MiB。');
  }
}

function validateEnvelope(text) {
  let record;
  try {
    record = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new ProjectFileError('invalid-json', '工程文件不是有效的 JSON。');
  }
  if (record && typeof record.schemaVersion === 'number' && record.schemaVersion > SCENE_SCHEMA_VERSION) {
    throw new ProjectFileError('unsupported-version', '此工程由更新版本的 Microchem 创建。请用相应版本打开原文件。');
  }
  if (!record || record.schemaVersion !== SCENE_SCHEMA_VERSION ||
      typeof record.id !== 'string' || typeof record.title !== 'string' ||
      !Number.isSafeInteger(record.revision) || record.revision < 0 ||
      !collections.every((field) => Array.isArray(record[field]))) {
    throw new ProjectFileError('invalid-document', '工程文件的版本或基础字段无效。');
  }
  return record;
}

async function ensureRegularFile(filePath, allowMissing = false) {
  const info = await fs.lstat(filePath).catch((error) => {
    if (allowMissing && error.code === 'ENOENT') return null;
    throw error;
  });
  if (info && !info.isFile()) {
    throw new ProjectFileError('not-a-file', '工程必须是普通文件。');
  }
}

async function readProjectFile(filePath) {
  validatePath(filePath);
  await ensureRegularFile(filePath);
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const file = await fs.open(filePath, flags);
  let data;
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new ProjectFileError('not-a-file', '工程必须是普通文件。');
    validateSize(info.size);
    // Reserve one byte to detect a file that grew after stat().
    const buffer = Buffer.allocUnsafe(info.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    validateSize(length);
    if (length !== info.size) {
      throw new ProjectFileError('invalid-document', '工程文件在读取期间发生变化。请重新打开。');
    }
    data = buffer.subarray(0, length);
  } finally {
    await file.close();
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    throw new ProjectFileError('encoding', '工程文件必须使用 UTF-8 编码。');
  }
  validateEnvelope(text);
  return text;
}

function projectFingerprint(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

async function commitProjectReplacement(temporary, filePath, expectedFingerprint) {
  const retry = process.platform === 'win32' ? windowsShareRetry : [0];
  for (const [attempt, wait] of retry.entries()) {
    if (wait) await delay(wait);
    if (expectedFingerprint !== undefined) {
      const current = await readProjectFile(filePath).catch(() => null);
      if (current === null || projectFingerprint(current) !== expectedFingerprint) {
        throw new ProjectFileError('conflict', '磁盘上的工程已变更或不可读。请另存为，或重新打开确认。');
      }
    } else {
      await ensureRegularFile(filePath, true);
    }
    try {
      await fs.rename(temporary, filePath);
      return;
    } catch (error) {
      if (retry.length === 1 || !windowsReplaceErrors.has(error.code)) throw error;
      if (attempt === retry.length - 1) {
        throw new ProjectFileError('replace-denied', '暂时无法替换工程文件。请确认目标可写且未被其他程序占用，或另存为。');
      }
    }
  }
}

async function replaceProjectFile(filePath, text, expectedFingerprint) {
  await ensureRegularFile(filePath, true);
  const temporary = path.join(path.dirname(filePath), '.microchem-' + randomUUID() + '.tmp');
  let created = false;
  try {
    const file = await fs.open(temporary, 'wx', 0o600);
    created = true;
    try {
      await file.writeFile(text, 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    await commitProjectReplacement(temporary, filePath, expectedFingerprint);
    created = false;
  } finally {
    if (created) await fs.unlink(temporary).catch(() => {});
  }
}

async function writeProjectFile(filePath, text, expectedFingerprint) {
  validatePath(filePath);
  if (typeof text !== 'string') {
    throw new ProjectFileError('invalid-document', '保存时缺少工程内容。');
  }
  validateSize(Buffer.byteLength(text, 'utf8'));
  validateEnvelope(text);

  const selected = path.resolve(filePath);
  const key = process.platform === 'win32' ? selected.toLowerCase() : selected;
  const prior = writes.get(key);
  const pending = (prior ?? Promise.resolve()).catch(() => {}).then(async () => {
    const parent = await fs.realpath(path.dirname(selected));
    await replaceProjectFile(path.join(parent, path.basename(selected)), text, expectedFingerprint);
  });
  writes.set(key, pending);
  try {
    await pending;
  } finally {
    if (writes.get(key) === pending) writes.delete(key);
  }
}

function pending7(names, bundle) {
  const bundleMatch = /^Microchem-([0-9a-f]{24})$/.exec(bundle);
  if (!bundleMatch) return [];
  const id = bundleMatch[1];
  const pendingPattern = new RegExp(`^\\.microchem-pending-${id}-[A-Za-z0-9]{6}$`);
  const result = new Set();
  for (const name of names) {
    if (pendingPattern.test(name)) result.add(name);
  }
  return [...result].sort();
}

// Every bundle is immutable. Publish only after all sibling files have been flushed.
async function publishBundle(folder, texts, guard = () => true, reviewPending) {
  if (!Array.isArray(texts) || texts.length < 2 || texts.length > 12) throw new Error('batch size')
  const seen = new Set()
  const entries = texts.map((text,i) => {
    if(typeof text !== 'string') throw new Error('invalid body')
    validateSize(Buffer.byteLength(text))
    const {id,revision}=validateEnvelope(text)
    if(seen.has(id)) throw new Error('duplicate')
    seen.add(id)
    return {id,revision,file:String(i+1)+'.microchem',sha256:createHash('sha256').update(text).digest('hex')}
  })
  const body=JSON.stringify({version:1,entries})
  const name='Microchem-'+createHash('sha256').update(body).digest('hex').slice(0,24)
  const dest=path.join(folder,name)
  async function verifyExisting(){
  const exists=await fs.lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(exists){
    if(!exists.isDirectory()||exists.isSymbolicLink())throw new Error('collision')
    for(const [i,e] of entries.entries()){
      await ensureRegularFile(path.join(dest,e.file),false)
      if(await fs.readFile(path.join(dest,e.file),'utf8')!==texts[i])throw new ProjectFileError('conflict','已存在副本发生变化，请保留原件并另选目录。')
    }
    await ensureRegularFile(path.join(dest,'manifest.json'),false)
    if(await fs.readFile(path.join(dest,'manifest.json'),'utf8')!==body)throw new Error('manifest conflict')
    return name
  }
  }
  if(await verifyExisting())return name
  if(reviewPending){
    const dirs=await fs.readdir(folder,{withFileTypes:true})
    const pending=pending7(dirs.filter(e=>e.isDirectory()&&!e.isSymbolicLink()).map(e=>e.name),name)
    if(pending.length&&!await reviewPending(pending))return null
    if(await verifyExisting())return name
  }
  const temp=await fs.mkdtemp(path.join(folder,'.microchem-pending-'+name.slice(10)+'-'))
  const owned=[]
  try{
    for(const [i,file] of [...entries.map(e=>e.file),'manifest.json'].entries()){
      if(!guard(i))throw new Error('cancelled')
      const target=path.join(temp,file)
      const handle=await fs.open(target,'wx',0o600)
      owned.push(target)
      try{await handle.writeFile(texts[i]??body,'utf8');await handle.sync()}finally{await handle.close()}
    }
    if(!guard(entries.length+1))throw new Error('cancelled')
    await fs.rename(temp,dest)
    return name
  }catch(error){
    // Only clean paths created by this attempt. A racing writer may have committed.
    const failures=[]
    for(const file of owned.reverse()){
      try{await fs.unlink(file)}catch(e){if(e.code!=='ENOENT')failures.push(e.code)}
    }
    try{await fs.rmdir(temp)}catch(e){if(e.code!=='ENOENT')failures.push(e.code)}
    if(failures.length)throw new ProjectFileError('rollback-incomplete',
      '暂存清理未完成，原件不变。请在同一目录重新提交核对。保留目录 '+path.basename(temp))
    if(['EEXIST','ENOTEMPTY','EPERM','EACCES'].includes(error.code)&&await verifyExisting())return name
    throw error
  }
}
module.exports = { pending7, publishBundle, MAX_PROJECT_BYTES, ProjectFileError, projectFingerprint, readProjectFile, writeProjectFile };
