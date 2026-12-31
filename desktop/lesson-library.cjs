const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')

function safeName(title) {
  let name = Array.from(String(title || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 65).join('').replace(/^[. ]+|[. ]+$/g, '')
  if (/^(con|nul|aux|prn|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i.test(name)) name = '_' + name
  return name || '未命名课件'
}

function library({profile, documents, install, scopeOf}) {
  const settings = path.join(profile, 'lessons-v1')
  const rootFile = path.join(settings, 'root.json')
  const hash = value => createHash('sha256').update(value).digest('hex')
  const key = file => hash(path.resolve(file).toLowerCase())
  const read = async file => {
    try { return JSON.parse(await fs.readFile(file,'utf8')) } catch { return null }
  }
  async function atomic(file, value) {
    await fs.mkdir(settings,{recursive:true})
    const tmp = file + '.' + randomUUID() + '.tmp'
    try {
      await fs.writeFile(tmp,JSON.stringify(value),{flag:'wx',flush:true})
      await fs.rename(tmp,file)
    } finally { await fs.unlink(tmp).catch(()=>{}) }
  }
  async function check(dir) {
    if (!path.isAbsolute(dir)) throw Error('请选择可写的课件目录。')
    await fs.mkdir(dir,{recursive:true})
    const real = await fs.realpath(dir)
    for (const base of [profile,install]) {
      const rel = path.relative(await fs.realpath(base),real)
      if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+path.sep)) throw Error('请在程序和运行数据目录之外选择课件目录。')
    }
    return real
  }
  async function root() {
    let config
    try { config = JSON.parse(await fs.readFile(rootFile,'utf8')) }
    catch (error) { if (error.code !== 'ENOENT') throw Error('无法读取课件目录配置，请重新选择目录。') }
    return check(config?.dir || path.join(documents,'Microchem','我的课件'))
  }
  async function choose(dir) {
    const real = await check(dir)
    const probe = path.join(real,'.microchem-'+randomUUID())
    await fs.writeFile(probe,'',{flag:'wx'})
    await fs.unlink(probe)
    await atomic(rootFile,{dir:real})
  }
  async function target(title) {
    const dir = await root()
    const stem = safeName(title)
    for (let n=1;n<10000;n++) {
      const file = path.join(dir,stem+(n===1?'':' ('+n+')')+'.microchem')
      try { await fs.lstat(file) } catch (e) { if(e.code==='ENOENT') return file; throw e }
    }
    throw Error('同名课件过多，请更改标题。')
  }
  const meta = file => path.join(settings,key(file)+'.json')
  async function thumbnail(file, data, digest) {
    if (typeof data !== 'string' || data.length>80000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data)) return
    await atomic(path.join(settings,key(file)+'.thumb'),{data,digest})
    return true
  }
  async function carryCover(from,to,state,saved) {
    const cached=await read(path.join(settings,key(from)+'.thumb'))
    if(cached && cached.digest===(state.coreDigest||state.digest))
      await thumbnail(to,cached.data,saved.coreDigest).catch(()=>{})
  }
  async function files() {
    const dir = await root()
    return (await fs.readdir(dir,{withFileTypes:true})).filter(d=>d.isFile() && !d.name.startsWith('.') && /\.microchem$/i.test(d.name)).map(d=>path.join(dir,d.name))
  }
  async function resolve(id) {
    const file = (await files()).find(f=>key(f)===id)
    if (!file || !(await fs.lstat(file)).isFile()) throw Error('课件位置已变更，请刷新。')
    return file
  }
  function discussions(tasks, pid, scope) {
    if (!scope) return []
    const local=tasks.filter(t=>t.projectId===pid && t.scopeId===scope)
    const origins=new Set(local.map(t=>t.chat.origin).filter(Boolean))
    const groups=new Map()
    for(const t of tasks.filter(t=>t.projectId===pid && (t.scopeId===scope || origins.has(t.scopeId))).sort((a,b)=>a.chat.started.localeCompare(b.chat.started))) {
      const group=groups.get(t.chat.thread)||{id:t.chat.thread,messages:[]}
      group.time=t.updatedAt
      group.messages.push(...t.chat.messages.map(m=>({role:m.role,text:m.text})))
      groups.set(group.id,group)
    }
    return [...groups.values()]
  }
  async function list(store, chats) {
    const rows = [], queue = await files()
    const tasks = chats ? (await store.listTasks()).filter(t=>t.chat?.version===1) : []
    await Promise.all(Array.from({length:8},async()=>{
      while(queue.length) {
        const file=queue.pop()
        try {
          const stat=await fs.stat(file)
          if(stat.size>4*1024*1024) continue
          const {doc,digest}=await store.readCoreInfo(file)
          const info=await read(meta(file))
          const scope=tasks.some(t=>t.projectId===doc.id) ? scopeOf(await store.inspectProject(file),file) : null
          const items=[...(doc.structures||[]),...(doc.reactionClips||[]),...(doc.experimentClips||[])]
          const types=['结构','反应','实验','教学步骤'].filter((_,i)=>[doc.structures,doc.reactionClips,doc.experimentClips,doc.steps][i]?.length)
          rows.push({id:key(file),scope,title:doc.title,edited:stat.mtimeMs,star:!!info?.star,tags:typeof info?.tags==='string'?info.tags:'',
            revision:doc.revision,types:types.join(' · ')||'课件',digest,
            terms:items.flatMap(i=>[i.title,i.name,i.sourceId,i.formula,i.snapshot?.formula,i.equation,i.reactionId,i.modelId]).filter(v=>typeof v==='string'),
            threads:discussions(tasks,doc.id,scope)})
        } catch { rows.push({id:key(file),title:path.basename(file,'.microchem'),edited:0,types:'请检查文件',terms:[],threads:[],tags:'',star:false}) }
      }
    }))
    if(chats) for (const draft of await store.unsavedChats()) {
      const threads=discussions(tasks,draft.projectId,draft.scopeId)
      if(threads.length) rows.push({id:draft.scopeId,scope:draft.scopeId,title:'未命名工程',threads,
        edited:Date.parse(draft.updatedAt),types:'本机草稿',tags:'',terms:[],star:false})
    }
    return rows.sort((a,b)=>b.edited-a.edited||a.id.localeCompare(b.id))
  }
  const recovery = require('./lesson-recovery.cjs')({ settings,root,resolve,meta,key,atomic,read,target,scopeOf })
  async function action(store, op, id, value) {
    if (['versions','restore','trash','bin','undo','purge','forget','share'].includes(op))
      return recovery(store,op,id,value)
    if(op==='list') return list(store,value===true)
    if(op==='thumb') {
      if(typeof id!=='string' || !/^[a-f0-9]{64}$/.test(id)) return null
      const cached=await read(path.join(settings,id+'.thumb'))
      return cached?.digest===value && /^data:image\/jpeg;base64,/.test(cached?.data) ? cached.data : null
    }
    const file=await resolve(id)
    const info=await read(meta(file))||{}
    if(op==='copy') {
      const to=await target((await store.readCoreInfo(file)).doc.title+' 副本')
      const lease=await store.acquireLease(to,{ownerId:'library-'+randomUUID()})
      try {
        const state=await store.inspectProject(file)
        if(!['legacy_core','paired_clean'].includes(state.state)) throw Error('请先打开工程检查版本。')
        const doc=JSON.parse(state.coreText)
        doc.title=path.basename(to,'.microchem')
        const copy=await store.saveProject(to,{lease,coreText:JSON.stringify(doc),expectedBaseDigest:null,...(state.companion?{companion:state.companion}:{})})
        await carryCover(file,to,state,copy)
      } finally { await store.releaseLease(lease) }
      return true
    }
    if(op==='star') info.star=!info.star
    else if(op==='name' && typeof value==='string' && value.trim()) {
      const lease=await store.acquireLease(file,{ownerId:'rename-'+randomUUID()})
      try {
        const state=await store.inspectProject(file)
        if(!['paired_clean','legacy_core'].includes(state.state)) throw Error('请先打开课件检查文件状态。')
        const doc=JSON.parse(state.coreText)
        doc.title=value.trim().slice(0,160)
        doc.revision+=1
        const renamed=await store.saveProject(file,{lease,coreText:JSON.stringify(doc),expectedBaseDigest:state.coreDigest||state.digest,...(state.companion?{companion:state.companion}:{})})
        await carryCover(file,file,state,renamed)
        return true
      } finally { await store.releaseLease(lease) }
    }
    else if(op==='tags' && typeof value==='string') info.tags=value.trim().slice(0,200)
    else throw Error('无效操作。')
    await atomic(meta(file),info)
    return true
  }
  return { root,choose,target,resolve,action,thumbnail }
}
module.exports={library,safeName}
