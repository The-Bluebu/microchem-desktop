const { app, BrowserWindow, Menu, protocol, net, dialog, shell, session, ipcMain, safeStorage } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes, createHash } = require('node:crypto');
const { validateBackup, MAX_BACKUP_BYTES } = require('./backup.cjs');
const { publishBundle, readProjectFile, writeProjectFile, MAX_PROJECT_BYTES, ProjectFileError, projectFingerprint } = require('./project-store.cjs');
const { createAiProvider, AiError } = require('./ai-provider.cjs');
const { createReactionAgent, ReactionAgentError } = require('./reaction-agent.cjs');
const { createResearchProvider, ResearchError } = require('./research-provider.cjs');

protocol.registerSchemesAsPrivileged([{ scheme: 'microchem', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const testing = process.env.CHEM_DESKTOP_TEST === '1';
// The isolated Preview package opts into UI.2 by its versioned build identity.
// Other builds keep their existing launch path and P1 default unchanged.
const ui2PreviewBuild = /^6\.1\.0-ui2\.preview\./.test(app.getVersion());
const previewProfile = app.getVersion() === '6.1.0-ui2.preview.5' ? 'Microchem 6.1 UI.2 Preview 5' : app.getVersion() === '6.1.0-ui2.preview.4' ? 'Microchem 6.1 UI.2 Preview 4' : 'Microchem 6.1 UI.2 Preview';
if (ui2PreviewBuild) process.env.MICROCHEM_UI2_P1 = '1';
if (testing && (!process.env.CHEM_DESKTOP_TEST_PROFILE ||
    !path.isAbsolute(process.env.CHEM_DESKTOP_TEST_PROFILE) ||
    !process.env.CHEM_DESKTOP_TEST_DOWNLOADS ||
    !path.isAbsolute(process.env.CHEM_DESKTOP_TEST_DOWNLOADS))) {
  console.error('Desktop verification requires absolute profile and download paths.');
  process.exit(1);
}
const qa61 = app.getVersion().startsWith('6.1.0-qa.');
let profile;
if (testing) {
  profile = process.env.CHEM_DESKTOP_TEST_PROFILE;
  fs.mkdirSync(profile, { recursive: true });
} else {
  try {
    profile = ui2PreviewBuild
      ? path.join(process.env.LOCALAPPDATA || app.getPath('appData'), previewProfile)
      : path.join(app.getPath('appData'), qa61 ? 'MicrochemDesktop61QA' : 'MicrochemDesktop6v3');
    // The preview owns a profile under the current Windows user's local app data.
    // Keep it independent on machines that do not have a D: drive as well.

    fs.mkdirSync(profile, { recursive: true });
  } catch {
    profile = ui2PreviewBuild
      ? path.join(app.getPath('appData'), previewProfile)
      : path.join(app.getPath('appData'), qa61 ? 'MicrochemDesktop61QA' : 'MicrochemDesktop6v3');
    fs.mkdirSync(profile, { recursive: true });
  }
}
app.setPath('userData', profile);
app.setPath('sessionData', path.join(profile, 'browser'));
const flashCheck = process.env.MICROCHEM_UI2_FLASH_ACCEPTANCE === '1';
const ai = createAiProvider({ profile, safeStorage,
  // A dev-only acceptance run uses the configured Preview provider without
  // locking the teacher's normal profile to a test policy after the run.
  ...(testing && !app.isPackaged && flashCheck ? {
    continuation: process.env.MICROCHEM_PHASE5_CONTINUE === '1',
    acceptanceDirectory: path.resolve(__dirname, '../.desktop-build/p5-live'),
  } : {}),
  requireAcceptance: flashCheck,
});
const research = createResearchProvider();
const reactionAgent = createReactionAgent({
  ai, research,
  getTools() {
    const directory = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..', '.desktop-build', 'v3');
    return require(path.join(directory, 'agent', 'local-tools.cjs'));
  },
});
const logDir = path.join(profile, 'logs');
fs.mkdirSync(logDir, { recursive: true });
const logPath = path.join(logDir, 'desktop.log');
if (fs.existsSync(logPath) && fs.statSync(logPath).size > 2 * 1024 * 1024) fs.renameSync(logPath, path.join(logDir, 'desktop.previous.log'));
function log(message) { fs.appendFileSync(logPath, `${new Date().toISOString()} ${message}\n`); }
const token = randomBytes(32).toString('hex');
let child, window, endpoint, quitting = false;
const origin = 'microchem://app';
const csp = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob:; worker-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-src 'none'";
const projectFilters = [{ name: 'Microchem 工程', extensions: ['microchem'] }];
const projectRecoveryPrefix = 'microchem:project-recovery:';
let projectDialogBusy = false;
const projectHandles = new Map();

function bindProjectPath(owner, filePath, contents) {
  const handle = randomBytes(24).toString('hex');
  projectHandles.set(handle, { owner, filePath, fingerprint: projectFingerprint(contents) });
  while (projectHandles.size > 4) projectHandles.delete(projectHandles.keys().next().value);
  return handle;
}

function isWorkbenchSender(event) {
  if (!window || window.isDestroyed() || event.sender !== window.webContents) return false;
  const frame = event.senderFrame;
  if (!frame || frame !== window.webContents.mainFrame) return false;
  try {
    const url = new URL(frame.url);
    return url.protocol === 'microchem:' && url.hostname === 'app' && !url.port &&
      !url.username && !url.password && (url.pathname === '/' || url.pathname === '/index.html');
  } catch {
    return false;
  }
}

function projectRequest(operation) {
  return async (event, ...args) => {
    if (!isWorkbenchSender(event)) return { ok: false, message: '当前页面不能访问工程文件。' };
    if (projectDialogBusy) return { ok: false, message: '请先结束当前文件操作。' };
    projectDialogBusy = true;
    try {
      return { ok: true, value: await operation(event, ...args) };
    } catch (error) {
      const message = error instanceof ProjectFileError ? error.message : '工程文件操作失败。请检查文件或目标目录。';
      return { ok: false, message };
    } finally {
      projectDialogBusy = false;
    }
  };
}

async function chooseProject(event, tracked) {
  const choice = await dialog.showOpenDialog(window, {
    title: '打开 Microchem 工程',
    properties: ['openFile'],
    filters: projectFilters,
  });
  if (choice.canceled || !isWorkbenchSender(event)) return null;
  const target = choice.filePaths[0];
  const text = await readProjectFile(target);
  if (!isWorkbenchSender(event)) return null;
  return tracked ? { text, handle: bindProjectPath(event.sender.id, target, text) } : text;
}

ipcMain.handle('microchem:project:bundle', projectRequest(async (event,texts)=>{
  const choice=await dialog.showOpenDialog(window,{title:'选择新建独立课件组的位置',properties:['openDirectory']})
  if(choice.canceled||!isWorkbenchSender(event))return null
  return publishBundle(choice.filePaths[0],texts,()=>isWorkbenchSender(event),async names=>{
    if(!isWorkbenchSender(event))return false
    const result=await dialog.showMessageBox(window,{
      type:'warning',title:'课件组保存核对',message:'发现同一课件组的暂存目录，可能来自中断或另一窗口。',
      detail:'不会读取、删除或覆盖暂存内容。可取消并等待其他窗口，或按本次已核验的课件重新生成。\n'+names.slice(0,4).join('\n'),
      buttons:['取消','重新生成独立副本'],cancelId:0,defaultId:0
    })
    return result.response===1&&isWorkbenchSender(event)
  })
}))
ipcMain.handle('microchem:project:open', projectRequest(event => chooseProject(event, false)));
ipcMain.handle('microchem:project:open-tracked', projectRequest(event => chooseProject(event, true)));

function validateProjectPayload(text) {
  if (typeof text !== 'string') throw new ProjectFileError('invalid-document', '保存时缺少工程内容。');
  if (Buffer.byteLength(text, 'utf8') > MAX_PROJECT_BYTES) {
    throw new ProjectFileError('size', '工程文件超过 4 MiB。');
  }
}

async function chooseProjectDestination(event) {
  const choice = await dialog.showSaveDialog(window, {
    title: '保存 Microchem 工程',
    defaultPath: path.join(profile, '未命名.microchem'),
    filters: projectFilters,
  });
  return choice.canceled || !isWorkbenchSender(event) ? null : choice.filePath;
}

ipcMain.handle('microchem:project:save', projectRequest(async (event, text) => {
  validateProjectPayload(text);
  const target = await chooseProjectDestination(event);
  if (!target) return false;
  await writeProjectFile(target, text);
  return true;
}));

ipcMain.handle('microchem:project:save-tracked', projectRequest(async (event, text, handle) => {
  validateProjectPayload(text);
  if (handle !== undefined && (typeof handle !== 'string' || !/^[a-f0-9]{48}$/.test(handle))) {
    throw new ProjectFileError('invalid-handle', '工程文件授权无效，请另存为。');
  }
  const authorized = handle && projectHandles.get(handle);
  if (handle && authorized?.owner !== event.sender.id) {
    throw new ProjectFileError('invalid-handle', '工程文件授权已过期，请另存为。');
  }
  const target = authorized ? authorized.filePath : await chooseProjectDestination(event);
  if (!target) return null;
  if (!isWorkbenchSender(event)) return null;
  await writeProjectFile(target, text, authorized ? authorized.fingerprint : undefined);
  if (handle) projectHandles.delete(handle);
  return bindProjectPath(event.sender.id, target, text);
}));

// UI.2 P1 persistent foundation. Default OFF; the existing UI.1.5 project
// handlers above remain the only active save/open path. The new module is
// lazily loaded so packaged builds with the flag off keep their old file list.
let ui2P1Store = null;
const ui2P1Handles = new Map();
let ui2P1DialogBusy = false;
function getUi2P1Store() {
  if (process.env.MICROCHEM_UI2_P1 !== '1') return null;
  if (!ui2P1Store) {
    try {
      const { createUi2ProjectStore } = require('./ui2-project-store.cjs');
      ui2P1Store = createUi2ProjectStore({ profileRoot: path.join(profile, 'ui2-p1') });
      // Safe maintenance only: pending/partial/orphaned drafts are never purged.
      void ui2P1Store.cleanupDrafts().catch(error => log(`ui2-p1 draft cleanup: ${error.message}`));
      // Unknown in-flight tasks become interrupted; no model/tool is started.
      void ui2P1Store.recoverTasksAfterRestart().catch(error => log(`ui2-p1 task recovery: ${error.message}`));
    } catch (error) {
      log(`ui2-p1 module unavailable: ${error.message}`);
      return null;
    }
  }
  return ui2P1Store;
}
function ui2P1Forbidden() { return { ok: false, code: 'forbidden', message: '当前页面不能访问 UI.2 P1 持久化服务。' }; }
function ui2P1Request(operation) {
  return async (event, ...args) => {
    if (!isWorkbenchSender(event)) return ui2P1Forbidden();
    const store = getUi2P1Store();
    if (!store) return { ok: false, code: 'disabled', message: 'UI.2 P1 功能默认关闭；当前使用原有 UI.1.5 保存路径。' };
    try { return { ok: true, value: await operation(store, event, ...args) }; }
    catch (error) { return { ok: false, code: error?.code || 'ui2-error', message: error?.message || 'UI.2 操作未完成。' }; }
  };
}
function ui2P1Handle(store, event, handle) {
  if (typeof handle !== 'string' || !/^[a-f0-9]{48}$/.test(handle)) throw Object.assign(new Error('工程句柄无效，请重新打开。'), { code: 'invalid-handle' });
  const record = ui2P1Handles.get(handle);
  if (!record || record.owner !== event.sender.id) throw Object.assign(new Error('工程句柄已失效或不属于此窗口。'), { code: 'invalid-handle' });
  return record;
}
async function releaseUi2P1Handles(owner) {
  for (const [handle, record] of ui2P1Handles) {
    if (owner !== undefined && record.owner !== owner) continue;
    ui2P1Handles.delete(handle);
    await getUi2P1Store()?.releaseLease(record.lease).catch(() => {});
  }
}
ipcMain.handle('microchem:ui2:p1:status', async (event) => {
  if (!isWorkbenchSender(event)) return ui2P1Forbidden();
  const store = getUi2P1Store();
  return { ok: true, value: { enabled: !!store, protocolVersion: 1, policy: store?.policy ?? null } };
});
const ui2P1RecentFile = () => path.join(profile, 'ui2-p1', 'recent-projects.json');
// P3 identity: lineage is the primary conversation/task/draft scope. Before the
// first paired save there is no lineage yet; use an opaque path hash or an
// explicitly unsaved renderer id, then hand over to the lineage scope on save.
function ui2P1PathScope(prefix, corePath) {
  return prefix + '-' + createHash('sha256').update(path.resolve(corePath)).digest('hex').slice(0, 24);
}
function ui2P1ScopeId(state, corePath) {
  if (state.state === 'paired_clean' && state.lineageId) return 'lineage-' + state.lineageId;
  if (state.state === 'copy_detected') return ui2P1PathScope('copy', corePath);
  if (state.state === 'legacy_core') return ui2P1PathScope('legacy', corePath);
  return null;
}
function ui2P1ReadRecent() {
  try {
    const value = JSON.parse(fs.readFileSync(ui2P1RecentFile(), 'utf8'));
    return Array.isArray(value) ? value.filter(entry => entry && typeof entry.corePath === 'string' && typeof entry.title === 'string') : [];
  } catch { return []; }
}
function ui2P1RememberRecent(corePath, info) {
  try {
    const entry = {
      corePath, title: String(info.title || '未命名工程').slice(0, 160),
      projectId: String(info.projectId || ''), revision: Number.isSafeInteger(info.revision) ? info.revision : 0,
      lineageId: typeof info.lineageId === 'string' ? info.lineageId : null,
      scopeId: typeof info.scopeId === 'string' ? info.scopeId : null,
      lastOpenedAt: new Date().toISOString(),
    };
    const next = [entry, ...ui2P1ReadRecent().filter(item => item.corePath !== corePath)].slice(0, 6);
    fs.mkdirSync(path.dirname(ui2P1RecentFile()), { recursive: true });
    const temporary = ui2P1RecentFile() + '.' + randomBytes(4).toString('hex') + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(temporary, ui2P1RecentFile());
  } catch (error) { log(`ui2-p1 recent write: ${error.message}`); }
}
function ui2P1PublicRecent() {
  return ui2P1ReadRecent().map(({ title, projectId, revision, lastOpenedAt, corePath, scopeId }) => ({
    title, projectId, revision, scopeId: scopeId ?? null, lastOpenedAt, available: fs.existsSync(corePath),
  }));
}
async function ui2P1OpenPath(store, event, filePath) {
  const lease = await store.acquireLease(filePath, { ownerId: `renderer:${event.sender.id}` });
  let keep = false;
  try {
    const recovery = await store.recoverProject(filePath, { lease });
    const rawState = await store.inspectProject(filePath);
    // Legacy/v1 inspection historically returned only coreInfo; normalise the
    // metadata the UI necessarily needs for recent-project entries and digests.
    const state = {
      ...rawState,
      coreDigest: rawState.coreDigest ?? rawState.digest ?? null,
      projectId: rawState.projectId ?? rawState.doc?.id ?? null,
      revision: rawState.revision ?? rawState.doc?.revision ?? null,
      title: rawState.title ?? rawState.doc?.title ?? null,
    };
    const writable = state.state === 'paired_clean' || state.state === 'legacy_core';
    const forkable = state.state === 'copy_detected' && state.forkable === true;
    const scopeId = ui2P1ScopeId(state, filePath);
    const summary = {
      inLibrary: await inLibrary(filePath), state: state.state, coreText: state.coreText ?? null, coreDigest: state.coreDigest ?? null,
      projectId: state.projectId ?? null, revision: state.revision ?? null, title: state.title ?? null,
      lineageId: state.lineageId ?? null, companion: state.companion ?? null,
      scopeId,
      reason: state.reason ?? null, readOnly: !writable, writable, forkable,
      recovery: recovery.results.map(entry => ({ status: entry.status, readOnly: !!entry.readOnly })).filter(entry => entry.status !== 'aborted_uncommitted'),
    };
    if (writable && summary.projectId) ui2P1RememberRecent(filePath, summary);
    // A copied same-source project needs an opaque handle so the user can explicitly fork it.
    if (!writable && !forkable) return { ...summary, handle: null };
    const handle = randomBytes(24).toString('hex');
    ui2P1Handles.set(handle, { owner: event.sender.id, lease, corePath: filePath });
    while (ui2P1Handles.size > 8) {
      const [oldHandle, oldRecord] = ui2P1Handles.entries().next().value;
      ui2P1Handles.delete(oldHandle);
      await store.releaseLease(oldRecord.lease).catch(() => {});
    }
    keep = true;
    return { ...summary, handle };
  } finally { if (!keep) await store.releaseLease(lease).catch(() => {}); }
}
const lessons = require('./lesson-library.cjs').library({
  profile, install: path.dirname(process.execPath), scopeOf: ui2P1ScopeId,
  documents: testing ? path.join(process.env.CHEM_DESKTOP_TEST_DOWNLOADS, '隔离文档') : app.getPath('documents'),
});
const inLibrary = async file => {
  const folder = await lessons.root().catch(() => null);
  return !!folder && path.relative(folder, path.dirname(path.resolve(file))) === '';
};
ipcMain.handle('microchem:ui2:p1:library', ui2P1Request(async (store,event,op,id,value) => {
  if(op==='removeRecent'){
    const rows=ui2P1ReadRecent();
    const index=Number(id);
    if(!Number.isInteger(index)||rows[index]?.lastOpenedAt!==value||!value)throw Error('最近记录已变更。');
    const tmp=ui2P1RecentFile()+'.'+randomBytes(8).toString('hex')+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify(rows.filter((_,i)=>i!==index)),{flag:'wx'});
    fs.renameSync(tmp,ui2P1RecentFile());
    return ui2P1PublicRecent();
  }
  if(['trash','forget','purge','share'].includes(op)){
    if(projectDialogBusy||ui2P1DialogBusy)throw Error('请先结束当前文件操作。');
    ui2P1DialogBusy=true;
    try {
      if(op==='share'){
        const data=await lessons.action(store,op,id,value);
        const result=await dialog.showSaveDialog(window,{title:'分享已保存版本 · 请核对标题及来源',defaultPath:path.join(app.getPath('documents'),'分享课件.microchem'),filters:projectFilters});
        if(result.canceled||!isWorkbenchSender(event))return false;
        const file=result.filePath;
        if(!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.microchem'||path.basename(file).includes(':'))throw Error('请选择本机 .microchem 文件。');
        if(file.startsWith('\\\\')||file.startsWith('//'))throw Error('请先导出到本机。');
        const handle=await fs.promises.open(file,'wx',0o600).catch(error=>{
          if(error.code==='EEXIST')throw Error('文件已存在，请选择新文件名。')
          throw error
        });
        try {await handle.writeFile(data);await handle.sync()} finally {await handle.close()}
        return true;
      }
      const [action,detail]={
        trash:['移入回收站','可在我的课件中恢复。'],
        purge:['永久删除','仅删除回收站中的课件，无法撤销。历史代次和备份可能仍有副本。'],
        forget:['删除对话','从本机对话、摘要及检索中移除。保留课件，原始任务及历史备份仍可能包含记录。']
      }[op];
      const choice=await dialog.showMessageBox(window,{type:'warning',buttons:['取消',action],cancelId:0,defaultId:0,message:action+'？',detail});
      if(choice.response!==1||!isWorkbenchSender(event))return false;
      return await lessons.action(store,op,id,value);
    } finally {ui2P1DialogBusy=false}
  }
  if(op === 'choose') {
    const selection = await dialog.showOpenDialog(window, { title: '选择我的课件目录', properties: ['openDirectory','createDirectory'] });
    if(selection.canceled || !isWorkbenchSender(event)) return false;
    await lessons.choose(selection.filePaths[0]);
    return true;
  }
  if(op === 'open') {
    const filePath=await lessons.resolve(id);
    if([...ui2P1Handles.values()].some(r=>r.owner===event.sender.id && r.corePath.toLowerCase()===filePath.toLowerCase())) return null;
    return ui2P1OpenPath(store,event,filePath);
  }
  if(op === 'folder') return shell.openPath(await lessons.root());
  return lessons.action(store,op,id,value);
}));
ipcMain.handle('microchem:ui2:p1:open', ui2P1Request(async (store, event) => {
  if (projectDialogBusy || ui2P1DialogBusy) throw Object.assign(new Error('请先结束当前文件操作。'), { code: 'busy' });
  projectDialogBusy = true; ui2P1DialogBusy = true;
  try {
    const choice = await dialog.showOpenDialog(window, { title: '打开 Microchem 工程（UI.2）', properties: ['openFile'], filters: projectFilters });
    if (choice.canceled || !isWorkbenchSender(event)) return null;
    const file=choice.filePaths[0];
    if(!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.microchem'||path.basename(file).includes(':'))throw Error('请选择 .microchem 工程文件。');
    return await ui2P1OpenPath(store, event, file);
  } finally { ui2P1DialogBusy = false; projectDialogBusy = false; }
}));
ipcMain.handle('microchem:ui2:p1:create', ui2P1Request(async (store, event, payload) => {
  const coreText = typeof payload === 'string' ? payload : payload && typeof payload === 'object' ? payload.coreText : undefined;
  const companion = payload && typeof payload === 'object' && payload.companion !== undefined ? payload.companion : undefined;
  if (typeof coreText !== 'string') throw Object.assign(new Error('缺少新工程内容。'), { code: 'invalid-request' });
  if (projectDialogBusy || ui2P1DialogBusy) throw Object.assign(new Error('请先结束当前文件操作。'), { code: 'busy' });
  projectDialogBusy = true; ui2P1DialogBusy = true;
  try {
    const doc = JSON.parse(coreText);
    const subject = doc.structures?.[0]?.title || doc.reactionClips?.[0]?.title || doc.experimentClips?.[0]?.title;
    const target = await lessons.target(doc.title && doc.title !== '未命名工程' ? doc.title : subject || doc.title);
    const lease = await store.acquireLease(target, { ownerId: `renderer:${event.sender.id}` });
    let keep = false;
    try {
      const saved = await store.saveProject(target, { lease, coreText, expectedBaseDigest: null, ...(companion === undefined ? {} : { companion }) });
      const state = await store.inspectProject(target);
      const coverSaved = !!await lessons.thumbnail(target,payload.thumbnail,saved.coreDigest).catch(()=>false);
      const scopeId = ui2P1ScopeId(state, target);
      const handle = randomBytes(24).toString('hex');
      ui2P1Handles.set(handle, { owner: event.sender.id, lease, corePath: target });
      ui2P1RememberRecent(target, { title: state.title, projectId: state.projectId, revision: state.revision, lineageId: state.lineageId, scopeId });
      keep = true;
      return {
        inLibrary: true, coverSaved, handle, ...saved, state: state.state, coreText: state.coreText, coreDigest: state.coreDigest,
        projectId: state.projectId, revision: state.revision, title: state.title,
        lineageId: state.lineageId, scopeId, companion: state.companion, writable: true, readOnly: false, recovery: [],
      };
    } finally { if (!keep) await store.releaseLease(lease).catch(() => {}); }
  } finally { ui2P1DialogBusy = false; projectDialogBusy = false; }
}));
ipcMain.handle('microchem:ui2:p1:recent:list', ui2P1Request(async (store) => ({ projects: ui2P1PublicRecent() })));
ipcMain.handle('microchem:ui2:p1:recent:open', ui2P1Request(async (store, event, index) => {
  const recent = ui2P1ReadRecent();
  if (!Number.isInteger(index) || index < 0 || index >= recent.length) throw Object.assign(new Error('最近项目记录不存在。'), { code: 'recent-missing' });
  const filePath = recent[index].corePath;
  if (!fs.existsSync(filePath)) throw Object.assign(new Error('最近项目文件已不在原位置；请使用“打开”重新定位。'), { code: 'recent-missing' });
  if (projectDialogBusy || ui2P1DialogBusy) throw Object.assign(new Error('请先结束当前文件操作。'), { code: 'busy' });
  return ui2P1OpenPath(store, event, filePath);
}));
ipcMain.handle('microchem:ui2:p1:save', ui2P1Request(async (store, event, payload) => {
  if (!payload || typeof payload !== 'object') throw Object.assign(new Error('缺少保存请求。'), { code: 'invalid-request' });
  const record = ui2P1Handle(store, event, payload.handle);
  const saved = await store.saveProject(record.corePath, {
    lease: record.lease, coreText: payload.coreText,
    ...(payload.companion === undefined ? {} : { companion: payload.companion }),
    ...(payload.expectedBaseDigest === undefined ? {} : { expectedBaseDigest: payload.expectedBaseDigest }),
  });
  try {
    const state = await store.inspectProject(record.corePath);
    ui2P1RememberRecent(record.corePath, { title: state.title, projectId: state.projectId, revision: state.revision, lineageId: state.lineageId, scopeId: ui2P1ScopeId(state, record.corePath) });
  } catch (error) { log(`ui2-p1 recent refresh: ${error.message}`); }
  const inside = await inLibrary(record.corePath);
  const coverSaved = inside && !!await lessons.thumbnail(record.corePath,payload.thumbnail,saved.coreDigest).catch(()=>false);
  return { ...saved, coverSaved, inLibrary: inside, scopeId: 'lineage-' + saved.lineageId };
}));
ipcMain.handle('microchem:ui2:p1:close', ui2P1Request(async (store, event, handle) => {
  const record = ui2P1Handle(store, event, handle);
  ui2P1Handles.delete(handle);
  return store.releaseLease(record.lease);
}));
ipcMain.handle('microchem:ui2:p1:fork', ui2P1Request(async (store, event, handle) => {
  const record = ui2P1Handle(store, event, handle);
  const result = await store.forkCopy(record.corePath, { lease: record.lease });
  const state = await store.inspectProject(record.corePath);
  if (state.state === 'paired_clean') ui2P1RememberRecent(record.corePath, { title: state.title, projectId: state.projectId, revision: state.revision, lineageId: state.lineageId, scopeId: ui2P1ScopeId(state, record.corePath) });
  return { ...result, scopeId: 'lineage-' + result.lineageId, state: state.state, revision: state.revision, coreDigest: state.coreDigest, writable: state.state === 'paired_clean' };
}));
ipcMain.handle('microchem:ui2:p1:save-as', ui2P1Request(async (store, event, handle, working) => {
  const record = ui2P1Handle(store, event, handle);
  if (projectDialogBusy || ui2P1DialogBusy) throw Object.assign(new Error('请先结束当前文件操作。'), { code: 'busy' });
  projectDialogBusy = true; ui2P1DialogBusy = true;
  try {
    const choice = await dialog.showSaveDialog(window, { title: '另存为新的 UI.2 项目', defaultPath: path.join(app.getPath('documents'), '课件副本.microchem'), filters: projectFilters });
    if (choice.canceled || !isWorkbenchSender(event)) return null;
    const target = choice.filePath;
    const lease = await store.acquireLease(target, { ownerId: `renderer:${event.sender.id}` });
    let keep = false;
    try {
      if (fs.existsSync(target)) throw Error('另存目标已存在，请换一个名称。');
      const saved = working?.coreText ? await store.saveProject(target, {
        lease, coreText:working.coreText, expectedBaseDigest:null,
        ...(working.companion === undefined ? {} : {companion:working.companion}),
      }) : await store.saveAsFork(record.corePath, target, { lease });
      const nextScope = 'lineage-' + saved.lineageId;
      try {
        const state = await store.inspectProject(target);
        ui2P1RememberRecent(target, { title: state.title, projectId: state.projectId, revision: state.revision, lineageId: state.lineageId, scopeId: nextScope });
      } catch (error) { log(`ui2-p1 save-as recent: ${error.message}`); }
      const nextHandle = randomBytes(24).toString('hex');
      ui2P1Handles.set(nextHandle, { owner: event.sender.id, lease, corePath: target });
      keep = true;
      return { handle: nextHandle, ...saved, scopeId: nextScope, inLibrary: await inLibrary(target) };
    } finally { if (!keep) await store.releaseLease(lease).catch(() => {}); }
  } finally { ui2P1DialogBusy = false; projectDialogBusy = false; }
}));
ipcMain.handle('microchem:ui2:p1:draft:list', ui2P1Request((store, _event, projectId) => store.listDrafts(projectId ? { projectId } : {})));
ipcMain.handle('microchem:ui2:p1:draft:read', ui2P1Request((store, _event, draftId, revision) => store.readDraft(draftId, revision === undefined ? {} : { revision })));
ipcMain.handle('microchem:ui2:p1:draft:save', ui2P1Request((store, _event, snapshot, expectedRevision) => store.saveDraft(snapshot, { expectedRevision })));
ipcMain.handle('microchem:ui2:p1:draft:restore', ui2P1Request((store, _event, draftId, revision) => store.restoreDraftRevision(draftId, revision)));
ipcMain.handle('microchem:ui2:p1:draft:recover', ui2P1Request((store, _event, draftId) => store.recoverDraftHead(draftId)));
ipcMain.handle('microchem:ui2:p1:draft:prune', ui2P1Request((store, _event, draftId, keep) => store.pruneDraftHistory(draftId, keep === undefined ? {} : { keep })));
ipcMain.handle('microchem:ui2:p1:chat:unsaved', ui2P1Request(store => store.unsavedChats()));
ipcMain.handle('microchem:ui2:p1:chat:page', ui2P1Request((store, _event, project, scope, before) => store.chatPage(project, scope, before)));
ipcMain.handle('microchem:ui2:p1:task:list', ui2P1Request((store, _event, projectId) => store.listTasks(projectId ? { projectId } : {})));
ipcMain.handle('microchem:ui2:p1:task:read', ui2P1Request((store, _event, taskId) => store.readTask(taskId)));
ipcMain.handle('microchem:ui2:p1:task:save', ui2P1Request((store, _event, task, expectedRevision) => store.saveTask(task, { expectedRevision })));
ipcMain.handle('microchem:ui2:p1:task:recover', ui2P1Request(async store => {
  const { interrupted, automaticActions } = await store.recoverTasksAfterRestart();
  return { interrupted, automaticActions };
}));

// P3/P4 active-execution lease. Only one window may run an Agent for the
// same lineage/project scope. Different scopes stay independent; a dead
// lease expires after five minutes. This is in-memory per app instance.
const ui2P1Executions = new Map();
function ui2P1CleanExecutions() {
  const now = Date.now();
  for (const [key, value] of ui2P1Executions) if (now - value.updatedAt > 5 * 60 * 1000) ui2P1Executions.delete(key);
}
function ui2P1ExecutionKey(scopeId) {
  if (typeof scopeId !== 'string' || !/^(lineage|unsaved|legacy|copy|project)-[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(scopeId)) {
    throw Object.assign(new Error('执行作用域身份无效。'), { code: 'invalid-scope' });
  }
  return scopeId;
}
ipcMain.handle('microchem:ui2:p1:execution:acquire', ui2P1Request((store, event, scopeId, ownerId, taskId) => {
  ui2P1CleanExecutions();
  const key = ui2P1ExecutionKey(scopeId);
  if (typeof ownerId !== 'string' || !ownerId || ownerId.length > 160) throw Object.assign(new Error('执行窗口身份无效。'), { code: 'invalid-owner' });
  const existing = ui2P1Executions.get(key);
  if (existing && existing.ownerId !== ownerId) {
    return { acquired: false, scopeId: key, ownerId: existing.ownerId, taskId: existing.taskId || '', reason: '另一个窗口正在该项目上执行 AI 任务；本窗口不能同时启动。' };
  }
  const record = { scopeId: key, ownerId, taskId: typeof taskId === 'string' ? taskId.slice(0, 120) : '', acquiredAt: existing?.acquiredAt || Date.now(), updatedAt: Date.now() };
  ui2P1Executions.set(key, record);
  return { acquired: true, scopeId: key, ownerId, taskId: record.taskId };
}));
ipcMain.handle('microchem:ui2:p1:execution:release', ui2P1Request((store, event, scopeId, ownerId) => {
  const key = ui2P1ExecutionKey(scopeId);
  const existing = ui2P1Executions.get(key);
  if (!existing || existing.ownerId !== ownerId) return { released: false, scopeId: key };
  ui2P1Executions.delete(key);
  return { released: true, scopeId: key };
}));
ipcMain.handle('microchem:ui2:p1:execution:status', ui2P1Request((store, event, scopeId) => {
  ui2P1CleanExecutions();
  const key = ui2P1ExecutionKey(scopeId);
  const existing = ui2P1Executions.get(key);
  return { scopeId: key, active: Boolean(existing), ...(existing ? { ownerId: existing.ownerId, taskId: existing.taskId, updatedAt: existing.updatedAt } : {}) };
}));

for (const method of ['state', 'configure', 'models', 'complete', 'cancel']) {
  ipcMain.handle('microchem:ai:' + method, async (event, value) => {
    if (!isWorkbenchSender(event)) return { ok: false, message: '当前页面不能访问 AI 辅助。' };
    try {
      if (method === 'configure') reactionAgent.cancel();
      const emit = (id, text) => {
        if (isWorkbenchSender(event)) event.sender.send('microchem:ai:chunk', { id, text });
      };
      return { ok: true, value: await ai[method](value, emit) };
    } catch (error) {
      return { ok: false, message: error instanceof AiError ? error.message : 'AI 辅助暂不可用。' };
    }
  });
}

ipcMain.handle('microchem:research:pubchem-lookup', async (event, input) => {
  if (!isWorkbenchSender(event)) return { ok: false, code: 'blocked', message: '当前页面不能查询公开化学结构。' };
  try {
    return { ok: true, value: await research.pubchemLookup(input, {
      verifyName: new URL(event.sender.getURL()).searchParams.get('ui2') === '1',
    }) };
  } catch (error) {
    return {
      ok: false,
      code: error instanceof ResearchError ? error.code : 'unavailable',
      message: error instanceof ResearchError ? error.message : '公开化学结构服务暂时不可用。',
    };
  }
});

const reactionHandlers = {
  run: (input) => reactionAgent.run(input),
  cancel: () => reactionAgent.cancel(),
  'search-key': (key) => reactionAgent.configureSearch(key),
  'search-status': () => reactionAgent.hasSearchKey(),
};

for (const [name, handle] of Object.entries(reactionHandlers)) {
  ipcMain.handle('microchem:reaction:' + name, async (event, input) => {
    if (!isWorkbenchSender(event)) return { ok: false, message: '当前页面不能访问反应代理。' };
    try {
      return { ok: true, value: await handle(input) };
    } catch (error) {
      return { ok: false, message: error instanceof ReactionAgentError || error instanceof AiError ? error.message : '反应代理暂时无法运行。' };
    }
  });
}

function stopBackend() { if (child && child.exitCode === null) { child.stdin.end(); child.kill(); } }
function fatal(message) {
  log(message);
  if (testing) { stopBackend(); app.exit(1); return; }
  dialog.showErrorBox('微观化学演示台启动/运行失败', `${message}\n\n请退出后重新打开。日志目录：${logDir}\n已有学习记录未被清除。`);
  app.quit();
}
async function startBackend() {
  const root = path.dirname(__dirname);
  const executable = app.isPackaged ? path.join(process.resourcesPath, 'backend', 'chemistry-service.exe') : path.join(root, '.venv', 'Scripts', 'python.exe');
  const args = app.isPackaged ? [] : [path.join(__dirname, 'backend_entry.py')];
  const frontend = testing && process.env.CHEM_DESKTOP_TEST_FRONTEND ? path.resolve(process.env.CHEM_DESKTOP_TEST_FRONTEND) : app.isPackaged ? path.join(process.resourcesPath, 'frontend') : path.join(root, '.desktop-build', 'v3', 'frontend');
  if (!fs.existsSync(executable) || !fs.existsSync(path.join(frontend, 'index.html'))) throw new Error('缺少内置计算服务或页面资源，请重新下载完整安装包。');
  const childEnv = { ...process.env, CHEM_DESKTOP_TOKEN: token, CHEM_FRONTEND_DIST: frontend, PYTHONIOENCODING: 'utf-8' };
  if (!app.isPackaged) childEnv.PYTHONPATH = path.join(root, 'backend'); else delete childEnv.PYTHONPATH;
  child = spawn(executable, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: childEnv });
  child.stderr.on('data', data => log(`backend: ${data.toString().slice(0, 4000)}`));
  child.on('exit', code => { log(`backend exit ${code}`); if (!quitting && endpoint) fatal('内置化学计算服务意外停止。'); });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('内置计算服务启动超时（60 秒）。')), 60000);
    let buffer = '';
    child.once('error', err => { clearTimeout(timer); reject(err); });
    child.once('exit', () => { clearTimeout(timer); reject(new Error('内置计算服务未能启动。')); });
    child.stdout.on('data', data => {
      buffer += data.toString();
      const lines = buffer.split('\n'); buffer = lines.pop();
      for (const line of lines) {
        try { const status = JSON.parse(line); if (status.desktop_ready && Number.isInteger(status.port) && status.port > 0 && status.port < 65536) { endpoint = `http://127.0.0.1:${status.port}`; clearTimeout(timer); resolve(); } } catch { }
      }
    });
  });
  for (let i = 0; i < 100; i++) {
    try { const response = await net.fetch(`${endpoint}/api/chem/health`, { headers: { 'x-chem-desktop': token } }); if (response.ok) return; } catch { }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('内置服务未通过健康检查。');
}
async function safeExternal(url) {
  let parsed; try { parsed = new URL(url); } catch { return; }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || testing) return;
  const choice = await dialog.showMessageBox(window, { type: 'question', buttons: ['取消', '在浏览器打开'], defaultId: 0, cancelId: 0, message: '此来源链接需要联网，将在系统浏览器打开。', detail: parsed.href });
  if (choice.response === 1) await shell.openExternal(parsed.href);
}
function localPage() { return window && !window.isDestroyed() && window.webContents.getURL().startsWith(`${origin}/`); }
async function backup() {
  if (!localPage()) return;
  const entries = await window.webContents.executeJavaScript(`Object.fromEntries(
    Object.entries(localStorage).filter(([key]) =>
      key.startsWith('microchem:') && !key.startsWith(${JSON.stringify(projectRecoveryPrefix)}))
  )`);
  const value = { format: 'microchem-desktop-backup', version: 1, appVersion: app.getVersion(), createdAt: new Date().toISOString(), entries };
  validateBackup(value);
  const choice = await dialog.showSaveDialog(window, { defaultPath: path.join(profile, `化学学习记录备份-${Date.now()}.json`), filters: [{ name: 'JSON 备份', extensions: ['json'] }] });
  if (!choice.canceled) { fs.writeFileSync(choice.filePath, JSON.stringify(value, null, 2), 'utf8'); await dialog.showMessageBox(window, { message: '学习记录已备份。' }); }
}
async function restore() {
  if (!localPage()) return;
  const choice = await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: 'JSON 备份', extensions: ['json'] }] });
  if (choice.canceled) return;
  if (fs.statSync(choice.filePaths[0]).size > MAX_BACKUP_BYTES) throw new Error('备份超过 20 MB 限制。');
  const entries = validateBackup(JSON.parse(fs.readFileSync(choice.filePaths[0], 'utf8')))
    .filter(([key]) => !key.startsWith(projectRecoveryPrefix));
  const confirm = await dialog.showMessageBox(window, { type: 'warning', buttons: ['取消', '合并恢复'], defaultId: 0, cancelId: 0, message: '恢复会替换现有同名记录；其它记录不删除。建议先备份当前记录。' });
  if (confirm.response !== 1) return;
  await window.webContents.executeJavaScript(`(() => { const entries = ${JSON.stringify(entries)}; const old = entries.map(([k]) => [k, localStorage.getItem(k)]); try { for (const [k,v] of entries) localStorage.setItem(k,v); } catch(e) { for (const [k,v] of old) { if(v === null) localStorage.removeItem(k); else localStorage.setItem(k,v); } throw e; } })()`);
  window.reload();
}
function action(fn) { return () => Promise.resolve().then(fn).catch(err => { log(`menu error: ${err.message}`); dialog.showErrorBox('操作未完成', err.message); }); }
const unifiedBar = ui2PreviewBuild && process.platform === 'win32';
ipcMain.on('microchem:caption-height', (event, height) => {
  if (!unifiedBar || !window || window.isDestroyed() || event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame || !event.sender.getURL().startsWith(origin + '/') ||
      ![36, 54, 64, 84].includes(height)) return;
  window.setTitleBarOverlay({ height });
});
ipcMain.on('microchem:window-menu', event => {
  if (!unifiedBar || !window || window.isDestroyed() || event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame || !event.sender.getURL().startsWith(origin + '/')) return;
  Menu.getApplicationMenu()?.popup({ window, x: 8, y: 48 });
});
function makeMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '文件', submenu: [
      { label: '返回首页', accelerator: 'CmdOrCtrl+Home', click: () => window.loadURL(`${origin}/`) },
      { type: 'separator' }, { label: '备份学习记录…', click: action(backup) }, { label: '恢复学习记录…', click: action(restore) },
      { label: '打开数据目录', click: () => shell.openPath(profile) }, { type: 'separator' }, { label: '退出', accelerator: 'Alt+F4', click: () => app.quit() },
    ] },
    { label: '视图', submenu: [
      { label: '课堂全屏', accelerator: 'F11', click: () => window.setFullScreen(!window.isFullScreen()) },
      { label: '重新加载', accelerator: 'CmdOrCtrl+R', click: () => window.reload() },
      { label: '放大', role: 'zoomIn' }, { label: '缩小', role: 'zoomOut' }, { label: '恢复原始大小', role: 'resetZoom' },
    ] },
    { label: '帮助', submenu: [
      { label: '打开日志目录', click: () => shell.openPath(logDir) },
      { label: '关于', click: () => dialog.showMessageBox(window, { title: '关于', message: `微观化学演示台 ${app.getVersion()} · Windows 离线桌面版`, detail: `核心教学与 RDKit 计算无需联网。\n本地记录不自动上传。\n数据目录：${profile}\n本版本未代码签名。\n第三方与数据许可：安装目录 resources/notices。` }) },
    ] },
  ]));
}
async function createWindow() {
  protocol.handle('microchem', async request => {
    const url = new URL(request.url);
    if (url.hostname !== 'app' || url.port || url.username || url.password) return new Response('Forbidden', { status: 403 });
    try {
      const headers = new Headers({ 'x-chem-desktop': token });
      if (request.headers.has('content-type')) headers.set('content-type', request.headers.get('content-type'));
      const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();
      const response = await net.fetch(`${endpoint}${url.pathname}${url.search}`, { method: request.method, headers, body, redirect: 'error' });
      const outgoing = new Headers(response.headers);
      outgoing.set('Content-Security-Policy', csp); outgoing.set('Cache-Control', 'no-store'); outgoing.set('X-Content-Type-Options', 'nosniff');
      outgoing.delete('content-length'); outgoing.delete('content-encoding');
      return new Response(response.body, { status: response.status, headers: outgoing });
    } catch { return new Response('内置服务暂不可用，请重新打开 App。', { status: 503 }); }
  });
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => callback(permission === 'fullscreen'));
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => permission === 'fullscreen');
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = new URL(details.url);
    const allowed = url.protocol === 'microchem:' || ['blob:', 'data:', 'devtools:'].includes(url.protocol) || url.origin === endpoint;
    callback({ cancel: !allowed });
  });
  session.defaultSession.on('will-download', (_event, item) => {
    if (testing && process.env.CHEM_DESKTOP_TEST_DOWNLOADS) {
      fs.mkdirSync(process.env.CHEM_DESKTOP_TEST_DOWNLOADS, { recursive: true });
      item.setSavePath(path.join(process.env.CHEM_DESKTOP_TEST_DOWNLOADS, path.basename(item.getFilename())));
    } else {
      item.setSaveDialogOptions({ defaultPath: path.join(profile, path.basename(item.getFilename())) });
    }
  });
  window = new BrowserWindow({
    ...(unifiedBar ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#29453d', height: 36 } } : {}),
    width: 1440, height: 960, minWidth: 760, minHeight: 440, show: false, title: app.getName(), backgroundColor: '#f4f7f5', webPreferences: { additionalArguments: unifiedBar ? ['--mc-unified-bar'] : [], preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true } });
  window.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(`${origin}/`)) { event.preventDefault(); void safeExternal(url); } });
  window.webContents.setWindowOpenHandler(({ url }) => { void safeExternal(url); return { action: 'deny' }; });
  const ui2Owner = window.webContents.id;
  window.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => { if (isMainFrame && !isInPlace) void releaseUi2P1Handles(ui2Owner); });
  window.webContents.on('destroyed', () => { void releaseUi2P1Handles(ui2Owner); });
  window.webContents.on('render-process-gone', () => { if (!quitting) fatal('页面渲染进程停止，请重新打开 App。'); });
  window.webContents.on('did-fail-load', (_e, code, _desc, _url, mainFrame) => { if (mainFrame && code !== -3 && !quitting) fatal('页面资源加载失败，请重新下载完整安装包。'); });
  makeMenu();
  if (unifiedBar) window.setMenuBarVisibility(false);
  const startupUrl = ui2PreviewBuild
    ? `${origin}/?ui2=1&p3=1&p4=1&p5=1&p6=1&p6-shell=1`
    : `${origin}/`;
  await window.loadURL(startupUrl);
  if (testing && process.env.CHEM_DESKTOP_TEST_VISIBLE !== '1') window.showInactive();
  else {
    window.show();
    if (process.env.CHEM_DESKTOP_TEST_VISIBLE === '1') window.maximize();
    window.focus();
  }
  log(`ready version=${app.getVersion()} packaged=${app.isPackaged} backendPid=${child.pid}`);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } });
  app.on('before-quit', () => { reactionAgent.cancel(); quitting = true; ai.cancel(); stopBackend(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(startBackend).then(createWindow).catch(err => fatal(err.message));
}
