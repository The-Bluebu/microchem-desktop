const fs = require('node:fs/promises')
const path = require('node:path')
const {randomUUID} = require('node:crypto')

const pick = (obj, keys) => Object.fromEntries(keys.split(' ').filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]))
function portable(doc) {
  const data = {schemaVersion:1,id:randomUUID(),title:doc.title,revision:0,notes:[],annotations:[],steps:[]}
  const fields = {
    structures:'id sourceId kind title visible revision groupId sourceRevision',
    groups:'id title visible parentId',
    views:'id structureId camera selection hidden display background crystalSupercell',
    measurements:'id structureId structureRevision kind pointIds coordinates value unit coordinateMode method',
    reactionClips:'id title reactionId reactionRevision origin equation progress speed',
    experimentClips:'id title modelId modelRevision progress',
  }
  data.synchronizeViews = !!doc.synchronizeViews
  for (const [name,keys] of Object.entries(fields)) {
    data[name]=(doc[name]||[]).map(src=>{
      const item=pick(src,keys)
      if(name==='structures'){
        if(src.provenance) item.provenance=pick(src.provenance,'origin sourceId citation sourceUrl method conditions license limitations reviewStatus')
        if(src.snapshot){
          item.snapshot=pick(src.snapshot,'format data formula name normalizedSmiles')
          const sdf=item.snapshot.data.split(/\r?\n/)
          const end=sdf.findIndex(line=>/^M  END\s*$/.test(line))
          if(end<4) throw Error('无法安全提取结构快照。')
          item.snapshot.data=['Microchem','  Microchem','',...sdf.slice(3,end+1),'$$$$',''].join('\n')
        }
      }
      if(name==='views' && item.camera && !Array.isArray(item.camera)) item.camera=pick(item.camera,'position target up zoom')
      if(name==='reactionClips'){
        item.parameters=pick(src.parameters,'first second equilibriumK volume')
        item.layers=pick(src.layers,'macro micro equation quantity')
      }
      if(name==='experimentClips'){
        if(src.reading || src.halfReactions) throw Error('含读图数据或手写半反应，当前无法安全分享。')
        item.parameters=Object.fromEntries(Object.entries(src.parameters).filter(([k,v])=>/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(k)&&['boolean','number','string'].includes(typeof v)))
      }
      return item
    })
  }
  // Only projected records, tuples and primitive lists are portable.
  function check(value,key='') {
    if(Array.isArray(value)){
      for(const entry of value)check(entry,key)
    }else if(value && typeof value==='object'){
      if(key && !Object.hasOwn(fields,key) && !['camera','snapshot','provenance','parameters','layers'].includes(key))
        throw Error('分享字段中含未识别内容。')
      for(const [name,child] of Object.entries(value))check(child,name)
    }else if(typeof value==='string'){
      if(/^(?:\/|\\)|(?:^|\s)\/[^/\s]+\/|(?:^|[^\w])[a-z]:[\\/]|https?:\/\/[^/\s]*@|gh[pousr]_[\w]{16,}/i.test(value))throw Error('请检查分享内容中的路径或访问凭据。')
      if(key==='sourceUrl'){
        const url=new URL(value)
        if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)
          throw Error('请检查来源链接中的参数或凭据。')
      }
    }
  }
  check(data)
  const text=JSON.stringify(data)
  if (/(?:(?<![a-z])[a-z]:[\\/]|\\\\|\/(?:users|home|mnt|tmp|var|private|Volumes)\/|file:|[?&](?:key|token|signature)=|sk-[\w-]{8,}|authorization|bearer |api[_ -]?key|password|access[_-]?token|data:image|javascript:)/i.test(text)) throw Error('检测到本机路径或敏感字段，未导出。请检查标题、来源和参数。')
  if(Buffer.byteLength(text)>4194304) throw Error('分享文件超过 4 MiB。')
  return text
}

module.exports = ({settings,root,resolve,meta,key,atomic,read,target,scopeOf})=>{
  const record = id=>path.join(settings,'bin-'+id+'.json')
  const hidden = (dir,id)=>path.join(dir,'.mc-trash-'+id)
  async function regular(file) {
    const stat=await fs.lstat(file)
    if(!stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1) throw Error('目标不是独立普通文件，操作已停止。')
  }
  async function move(file,to) {
    await regular(file)
    await fs.link(file,to) // exclusive destination; no rename-overwrite
    await fs.unlink(file)
  }
  async function leased(store,file,fn) {
    const lease=await store.acquireLease(file,{ownerId:'lesson-'+randomUUID()})
    try { return await fn(lease) } finally { await store.releaseLease(lease) }
  }
  return async (store,op,id,value)=>{
    const dir=await root()
    if(op==='bin'){
      const rows=[]
      for(const name of await fs.readdir(settings).catch(()=>[])){
        if(!/^bin-[a-f0-9-]{36}\.json$/.test(name))continue
        const info=await read(path.join(settings,name))
        if(info?.dir===key(dir))rows.push({id:name.slice(4,-5),title:info.name,time:info.time})
      }
      return rows.sort((a,b)=>b.time.localeCompare(a.time))
    }
    if(op==='undo'||op==='purge'){
      if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('回收记录无效。')
      const info=await read(record(id))
      if(info?.dir!==key(dir)||!info.name.toLowerCase().endsWith('.microchem')||/[\\/:]/.test(info.name))throw Error('原位置不可用。')
      const source=hidden(dir,id)
      const original=path.join(dir,info.name)
      const dest=typeof info.dest==='string' && /\.microchem$/i.test(info.dest) && !/[\\/:]/.test(info.dest)?path.join(dir,info.dest):original
      const stat=await fs.lstat(source,{bigint:true}).catch(()=>null)
      const other=await fs.lstat(dest,{bigint:true}).catch(()=>null)
      const matches=s=>s?.isFile() && String(s.ino)===info.ino && s.dev.toString()===info.dev
      if(stat && !matches(stat))throw Error('文件身份已变更，请检查备份。')
      if(!stat && !matches(other))throw Error('回收文件缺失，请检查独立备份。')
      if(op==='purge'&&(!stat||matches(other)))throw Error('移动尚未完成，请先恢复。')
      if(stat && matches(other)){
        if(stat.nlink!==2n)throw Error('发现额外链接，请人工检查。')
        await fs.unlink(source)
      }else if(stat){
        await regular(source)
        if(op==='purge'){
          await fs.unlink(source)
          await fs.unlink(record(id))
          return true
        }
        const to=other?await target(path.basename(info.name,'.microchem')):original
        await atomic(record(id),{...info,dest:path.basename(to)})
        await leased(store,to,async()=>move(source,to))
        await atomic(meta(to),info.meta||{})
      }
      if(op==='undo' && matches(other))await atomic(meta(dest),info.meta||{})
      await fs.unlink(record(id))
      return true
    }
    if(op==='forget'){
      const rows=await store.listTasks()
      const scope=id.startsWith('unsaved-') ? (await store.unsavedChats()).find(t=>t.scopeId===id)?.scopeId : await (async()=>{
        const file=await resolve(id)
        return scopeOf(await store.inspectProject(file),file)
      })()
      if(!scope)throw Error('无法核验会话归属。')
      if(typeof value!=='string'||!value)throw Error('对话标识无效。')
      const origins=new Set(rows.filter(t=>t.scopeId===scope).map(t=>t.chat?.origin).filter(Boolean))
      const ids=rows.filter(t=>(t.scopeId===scope||origins.has(t.scopeId))&&t.chat?.thread===value).map(t=>t.taskId)
      if(!ids.length)throw Error('对话不存在。')
      await store.hideThread(ids)
      return true
    }
    const file=await resolve(id)
    await regular(file)
    const state=await store.inspectProject(file)
    if(!['paired_clean','legacy_core'].includes(state.state))throw Error('请先打开课件完成检查或异常恢复。')
    if(op==='share')return portable((await store.readCoreInfo(file)).doc)
    if(op==='trash')return leased(store,file,async()=>{
      const uuid=randomUUID()
      const stat=await fs.lstat(file,{bigint:true})
      await atomic(record(uuid),{name:path.basename(file),dir:key(dir),ino:String(stat.ino),dev:String(stat.dev),time:new Date().toISOString(),meta:await read(meta(file))})
      await move(file,hidden(dir,uuid))
      await fs.unlink(meta(file)).catch(()=>{})
      return true
    })
    const draft=await store.readDraft('editor-'+scopeOf(state,file)).catch(()=>null)
    const editor=draft && draft.snapshot?.projectId===(state.projectId??state.doc?.id)?draft.snapshot.editor:null
    if(op==='versions')return {saved:await store.committedVersions(file),draft:!!editor?.sceneText}
    const old=value==='draft'?{doc:JSON.parse(editor.sceneText),companion:editor.p4?.companion}:await store.committedVersions(file,Number(value))
    if(!old.doc || old.doc.id!==(state.projectId??state.doc?.id))throw Error('版本缺失或已损坏。')
    const to=await target(old.doc.title+' 恢复副本')
    await leased(store,to,lease=>store.saveProject(to,{lease,expectedBaseDigest:null,coreText:JSON.stringify({...old.doc,title:path.basename(to,'.microchem')}),...(old.companion?{companion:old.companion}:{})}))
    return true
  }
}
