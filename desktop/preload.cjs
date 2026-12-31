const { contextBridge, ipcRenderer } = require('electron');

async function request(channel, ...args) {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (!result.ok) throw new Error(result.message);
  return result.value;
}

contextBridge.exposeInMainWorld('microchemProject', {
  bundle: texts => request('microchem:project:bundle',texts),
  open: () => request('microchem:project:open'),
  openTracked: () => request('microchem:project:open-tracked'),
  saveTracked: (text, handle) => request('microchem:project:save-tracked', text, handle),
  save: text => request('microchem:project:save', text),
});

async function ui2P1Request(channel, ...args) {
  const result = await ipcRenderer.invoke('microchem:ui2:p1:' + channel, ...args);
  if (!result.ok) {
    const error = new Error(result.message);
    error.code = result.code;
    throw error;
  }
  return result.value;
}

// UI.2 P1 foundation API. Default OFF in main (MICROCHEM_UI2_P1=1 enables it);
// no UI.1.5 surface calls these methods and no filesystem path/permission is exposed.
contextBridge.exposeInMainWorld('microchemUi2P1', {
  status: () => ui2P1Request('status'),
  library: (op,id,value) => ui2P1Request('library',op,id,value),
  openProject: () => ui2P1Request('open'),
  createProject: (coreText, options = {}) => ui2P1Request('create', { coreText, companion: options.companion, thumbnail: options.thumbnail }),
  listRecentProjects: () => ui2P1Request('recent:list'),
  openRecentProject: index => ui2P1Request('recent:open', index),
  saveProject: (handle, coreText, options = {}) => ui2P1Request('save', {
    handle, coreText, thumbnail: options.thumbnail,
    ...(options.companion === undefined ? {} : { companion: options.companion }),
    ...(options.expectedBaseDigest === undefined ? {} : { expectedBaseDigest: options.expectedBaseDigest }),
  }),
  closeProject: handle => ui2P1Request('close', handle),
  forkCopiedProject: handle => ui2P1Request('fork', handle),
  saveProjectAs: (handle, working) => ui2P1Request('save-as', handle, working),
  listDrafts: projectId => ui2P1Request('draft:list', projectId),
  readDraft: (draftId, revision) => ui2P1Request('draft:read', draftId, revision),
  saveDraft: (snapshot, expectedRevision) => ui2P1Request('draft:save', snapshot, expectedRevision),
  restoreDraftRevision: (draftId, revision) => ui2P1Request('draft:restore', draftId, revision),
  recoverDraftHead: draftId => ui2P1Request('draft:recover', draftId),
  pruneDraftHistory: (draftId, keep) => ui2P1Request('draft:prune', draftId, keep),
  unsavedChats: () => ui2P1Request('chat:unsaved'),
  chatPage: (project, scope, before) => ui2P1Request('chat:page', project, scope, before),
  listTasks: projectId => ui2P1Request('task:list', projectId),
  readTask: taskId => ui2P1Request('task:read', taskId),
  saveTask: (task, expectedRevision) => ui2P1Request('task:save', task, expectedRevision),
  recoverTasksAfterRestart: () => ui2P1Request('task:recover'),
  acquireExecution: (scopeId, ownerId, taskId) => ui2P1Request('execution:acquire', scopeId, ownerId, taskId),
  releaseExecution: (scopeId, ownerId) => ui2P1Request('execution:release', scopeId, ownerId),
  executionStatus: scopeId => ui2P1Request('execution:status', scopeId),
});

contextBridge.exposeInMainWorld('microchemAi', {
  state: () => request('microchem:ai:state'),
  configure: settings => request('microchem:ai:configure', settings),
  models: destination => request('microchem:ai:models', destination),
  complete: input => request('microchem:ai:complete', input),
  cancel: () => request('microchem:ai:cancel'),
  onChunk: callback => {
    const receive = (_event, chunk) => callback(chunk);
    ipcRenderer.on('microchem:ai:chunk', receive);
    return () => ipcRenderer.removeListener('microchem:ai:chunk', receive);
  },
});

contextBridge.exposeInMainWorld('microchemResearch', {
  pubchemLookup: input => ipcRenderer.invoke('microchem:research:pubchem-lookup', input),
});

contextBridge.exposeInMainWorld('microchemReactionAgent', {
  run: input => request('microchem:reaction:run', input),
  cancel: () => request('microchem:reaction:cancel'),
  setSearchKey: key => request('microchem:reaction:search-key', key),
  hasSearchKey: () => request('microchem:reaction:search-status'),
});

// Windows owns caption buttons, resizing, system menu and snap layouts.
if (process.argv.includes('--mc-unified-bar') && process.isMainFrame) {
  window.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = `
      :root { --mc-caption: max(144px, calc(100vw - env(titlebar-area-width, 100vw) + 8px)); }
      #mc-window-menu { position: fixed; z-index: 10000; left: 10px; top: 13px; width: 36px; height: 36px;
        display: grid; place-items: center; background: transparent; color: #34544b; border: none;
        cursor: pointer; border-radius: 11px; padding: 0; -webkit-app-region: no-drag; }
      body .ui1-shell .ui1-topbar { height: 64px; }
      body:has(.ui1-topbar) #mc-window-menu { top: 14px; }
      body:has(.ui1-classic-bar) #mc-window-menu { top: 9px; }
      body .ui1-classic-shell {
        display: grid; height: 100dvh; grid-template-rows: auto minmax(0, 1fr);
      }
      body .ui1-classic-shell > .ui1-classic-content { min-height: 0; min-width: 0; overflow: auto; }
      @media (forced-colors: none) {
        :where(html, body, .ui1-app-root, .ui1-app-root *) {
          scrollbar-width: thin; scrollbar-color: #91aa9f transparent;
        }
      }
      #mc-window-menu:hover { background: #e5eee6; }
      #mc-window-menu::after { content: ""; width: 16px; height: 2px; background: currentColor;
        border-radius: 2px; box-shadow: 0 -5px currentColor, 0 5px currentColor; }
      body :is(.ui1-topbar,.ui1-classic-bar,.ui2-topbar,.ui2-assistant-head) {
        -webkit-app-region: drag; background: #fafbf6 !important;
      }
      body :is(.ui1-topbar,.ui1-classic-bar,.ui2-topbar,.ui2-assistant-head) :is(button,a,input,select,details,summary,nav,[role=menu],[role=button]),
      body:has(dialog[open]) :is(.ui1-topbar,.ui1-classic-bar,.ui2-topbar,.ui2-assistant-head) { -webkit-app-region: no-drag; }
      body :is(.ui1-topbar,.ui1-classic-bar,.ui2-topbar) { padding-left: 54px !important; }
      body :is(.ui1-topbar,.ui1-classic-bar,.ui2-assistant-head),
      body .ui2-workspace[data-assistant-collapsed=true] .ui2-topbar { padding-right: var(--mc-caption) !important; }
      body:has(.ui1-ui2-route-host:not([aria-hidden=true]) .ui2-workspace) #mc-window-menu {
        top: 24px; left: 20px;
      }
      body .ui2-workspace:not([data-presentation=true]) .ui2-topbar {
        margin: 12px 14px 0;
        flex-basis: 60px;
        border: 1px solid #d6dfd4;
        border-radius: 20px;
        box-shadow: 0 4px 14px #21372c09;
      }
      body .ui2-workspace:not([data-presentation=true]) .ui2-assistant-panel {
        border: 1px solid #d6dfd4;
        border-radius: 22px;
        box-shadow: 0 6px 20px #21372c0a;
      }
      body .ui2-workspace[data-assistant-collapsed=true]:not([data-presentation=true]) .ui2-topbar {
        margin-right: var(--mc-caption) !important; padding-right: 12px !important;
      }
      @media(min-width:1081px) {
        body .ui2-workspace:not([data-presentation=true]) .ui2-assistant-panel {
          margin: calc(env(titlebar-area-height, 36px) + 8px) 14px 14px 0;
        }
        body .ui2-workspace:not([data-presentation=true]) .ui2-assistant-head {
          padding: 0 12px !important; align-items: center;
          gap: 6px; flex-basis: 48px !important;
        }
        body .ui2-assistant-head .ui11-assistant-identity { white-space: nowrap; min-height: 24px; }
        body .ui2-assistant-head .ui11-assistant-identity :is(small,.ui11-assistant-mark) { display:none; }
        body .ui2-assistant-head .ui11-assistant-head-actions { min-width: 0; }
        body .ui2-assistant-head .ui11-assistant-runtime { min-width: 0; overflow: hidden; white-space: nowrap; }
      }
      @media(max-width:1080px) {
        body .ui2-workspace .ui2-topbar { margin-right: var(--mc-caption) !important; padding-right: 10px !important; }
        body .ui2-workspace .ui2-assistant-panel { top: 84px; right: 14px; bottom: 14px; }
        body .ui2-workspace .ui2-assistant-head { padding-right: 10px !important; }
        body .ui2-assistant-head .ui11-assistant-identity { white-space: nowrap; }
        body .ui2-assistant-head .ui11-assistant-mark { display: none; }
      }
      body:has(.ui2-workspace[data-presentation=true]) #mc-window-menu, :fullscreen #mc-window-menu { display:none; }
    `;
    const button = document.createElement('button');
    button.id = 'mc-window-menu';
    button.title = '文件、视图、帮助 (Alt+M)';
    button.setAttribute('aria-label', '应用菜单');
    button.setAttribute('aria-haspopup', 'menu');
    button.onclick = () => ipcRenderer.send('microchem:window-menu');
    document.head.append(style);
    document.body.append(button);
    let captionHeight;
    const syncCaption = () => {
      const height = document.querySelector('.ui1-classic-bar') ? 54
        : document.querySelector('.ui1-ui2-route-host:not([aria-hidden=true]) .ui2-workspace:not([data-presentation=true])') ? 84
        : document.querySelector('.ui1-topbar') ? 64 : 36;
      if (height === captionHeight) return;
      captionHeight = height;
      ipcRenderer.send('microchem:caption-height', height);
    };
    new MutationObserver(syncCaption).observe(document.getElementById('root'), { childList: true, subtree: true, attributeFilter: ['aria-hidden', 'data-presentation'] });
    syncCaption();
    window.addEventListener('keydown', e => {
      if (e.altKey && e.code === 'KeyM' && !e.repeat && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        button.click();
      }
    });
  });
}
