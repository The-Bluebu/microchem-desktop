import { lessonMatch } from './lessonSearch'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, Clock3, Search, Star, X } from 'lucide-react'
import { ui2P1Bridge } from './p1Bridge'
import './lesson-library.css'

interface Thread { id: string; time: string; messages: { role: string; text: string }[] }
interface Row {
  id: string; title: string; scope: string; edited: number; revision: number; digest: string
  tags: string; types: string; star: boolean; terms: string[]; threads: Thread[]
}

function Cover({ row }: { row: Row }) {
  const [src,setSrc] = useState('')
  useEffect(() => {
    let live = true
    if (row.digest) void ui2P1Bridge()?.library?.('thumb',row.id,row.digest).then(data => {
      if (live && typeof data === 'string') setSrc(data)
    }).catch(() => {})
    return () => { live = false }
  }, [row.id,row.digest])
  return <span className="mc-cover">{src ? <img src={src} alt="" onError={() => setSrc('')} /> : <BookOpen size={21} />}</span>
}

export function LessonLibrary({ conversations, close, open, activeScope }: {
  conversations: boolean; close: () => void; open: (id: string) => Promise<void>; activeScope?: string
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const [rows,setRows] = useState<Row[]>([])
  const [chats,setChats] = useState(conversations)
  const [searchChats,setSearchChats] = useState(false)
  const [favorite,setFavorite] = useState(false)
  const [q,setQ] = useState('')
  const [limit,setLimit] = useState(32)
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [edit,setEdit] = useState<{row:Row; field:'name'|'tags'}>()
  const [selected,setSelected] = useState<{row:Row;thread:Thread}>()
  type Entry = {time:string;title:string}
  const [bin,setBin] = useState<(Entry & {id:string})[]>()
  const [history,setHistory] = useState<{id:string;title:string;saved:(Entry & {number:number})[];draft:boolean}>()
  const [notice,setNotice] = useState('')
  const api = ui2P1Bridge()?.library
  const include = chats || searchChats
  const run = useCallback(async (op='list',id?:string,value?:string) => {
    if (!api) return
    setBusy(true)
    setError('')
    try {
      setNotice('')
      const result = op === 'list' ? null : await api(op,id,value)
      if(result===false)return
      if(op==='versions'){
        setHistory({id:id!,title:value!,...result as {saved:(Entry & {number:number})[];draft:boolean}})
        return
      }
      if(['bin','undo','purge'].includes(op))setBin((op==='bin'?result:await api('bin')) as (Entry & {id:string})[])
      if(op==='forget')setSelected(undefined)
      if(['restore','trash'].includes(op)){setHistory(undefined);setQ('');setFavorite(false)}
      if(op==='restore')setNotice('已恢复为独立副本，原件保留。')
      if(op==='share')setNotice('已导出分享课件。')
      if(op==='trash')setNotice('已移入回收站，可随时恢复。')
      setRows(await api('list',undefined,include) as Row[])
      setEdit(undefined)
    } catch (e) { setError(e instanceof Error ? e.message : '无法读取课件，请另选目录。') }
    finally { setBusy(false) }
  },[api,include])
  useEffect(() => { modal.current?.showModal() },[])
  useEffect(() => { void run() },[run])
  const matches = (row:Row, thread?:Thread) => lessonMatch([row.title,row.tags,row.types,...row.terms,
    ...(include ? (thread ? [thread] : row.threads).flatMap(t=>t.messages.map(m=>m.text)) : [])].join(' '),q)
  const subset = rows.filter(row=>!favorite || row.star)
  const results = subset.filter(row=>!row.id.startsWith('unsaved-') && matches(row))
  const threads = subset.flatMap(row=>row.threads.filter(t=>matches(row,t)).map(thread=>({row,thread})))
    .sort((a,b)=>b.thread.time.localeCompare(a.thread.time))
  const count = chats ? threads.length : results.length
  const enter = async (row:Row) => {
    if (row.scope === activeScope) { close(); return }
    setBusy(true)
    try { await open(row.id); close() }
    catch(e) { setError(e instanceof Error ? e.message : '暂时无法打开。') }
    finally { setBusy(false) }
  }
  return <dialog ref={modal} className="mc-lessons" aria-label="我的课件" onCancel={close}>
    <header>
      <button aria-pressed={!chats&&!bin} onClick={()=>{setNotice('');setHistory(undefined);setBin(undefined);setChats(false);setSelected(undefined)}}><BookOpen size={17}/>我的课件</button>
      <button aria-pressed={chats} onClick={()=>{setNotice('');setHistory(undefined);setBin(undefined);setChats(true);setSelected(undefined)}}><Clock3 size={17}/>最近对话</button>
      <button disabled={busy} aria-pressed={!!bin} onClick={()=>{setHistory(undefined);setSelected(undefined);setChats(false);void run('bin')}}>回收站</button>
      <button className="mc-push" aria-label="关闭课件库" onClick={close}><X size={18}/></button>
    </header>
    {notice&&<small role="status">{notice}</small>}
    {bin ? <div className="mc-shelf">
      {!bin.length && <p>回收站为空</p>}
      {bin.map(item=><article key={item.id}><span>{item.title}<small> · {new Date(item.time).toLocaleString()}</small></span>
        <button className="mc-push" disabled={busy} onClick={()=>void run('undo',item.id)}>恢复</button>
        <button disabled={busy} onClick={()=>void run('purge',item.id)}>永久删除</button></article>)}
    </div> : history ? <>
      <section><button onClick={()=>setHistory(undefined)}>← 返回</button><strong>{history.title}</strong></section>
      <section className="mc-history-actions"><button disabled={busy} onClick={()=>void run('share',history.id)}>导出分享课件</button>
      <button disabled={busy || (!!activeScope && rows.some(r=>r.id===history.id && r.scope===activeScope))} onClick={()=>void run('trash',history.id)}>移入回收站</button></section>
      <div className="mc-export-scope">
        <strong>只分享最近保存的科学对象和显示设置</strong>
        <p>不含聊天、笔记、标注、教学步骤和科学图表。请核对标题与来源，另选新文件名。</p>
        <details><summary>哪些图表不会分享？</summary>组合实验步骤、溶液、动力学、热力学、量子化学、光谱与实验表格、有机推断、轨道及本地网格。</details>
      </div>
      <div className="mc-shelf mc-history-list">
        <strong>自动恢复草稿</strong>
        {history.draft?<article><button disabled={busy} onClick={()=>void run('restore',history.id,'draft')}>草稿恢复为副本</button></article>:<p>暂无可用草稿</p>}
        <strong>已保存版本</strong>
        {!history.saved.length&&<p>暂无本机版本记录</p>}
        {history.saved.map(v=><article key={v.number}>版本 {v.number} · {new Date(v.time).toLocaleString()}<button disabled={busy} className="mc-push" onClick={()=>void run('restore',history.id,String(v.number))}>恢复为副本</button></article>)}
      </div>
    </> : selected ? <>
      <section><button onClick={()=>setSelected(undefined)}>← 全部对话</button>
        <button onClick={()=>void enter(selected.row)}>{selected.row.revision === undefined ? '继续未命名对话' : '打开当前课件'}</button>
        <button disabled={busy||!!activeScope} title="请在首页管理对话" onClick={()=>void run('forget',selected.row.id,selected.thread.id)}>删除对话</button></section>
      <p>{selected.row.title} · {new Date(selected.thread.time).toLocaleString()} · 历史只读，打开后显示{selected.row.revision === undefined ? '本机工程，可按提示恢复草稿' : '当前版本（修订 ' + selected.row.revision + '）'}，可能与当时不同。</p>
      <div className="mc-shelf">{selected.thread.messages.map((m,i)=><p key={i}><strong>{m.role==='user'?'你':'教学助手'}</strong><br/>{m.text}</p>)}</div>
    </> : <>
      <section>
        <label className="mc-find"><Search size={17}/><input aria-label="搜索课件" placeholder="搜索名称、标签或化学式" value={q} onChange={e=>{setQ(e.target.value);setLimit(32)}}/></label>
        {!chats && <label><input type="checkbox" checked={searchChats} onChange={e=>setSearchChats(e.target.checked)}/> 搜索对话</label>}
        <button aria-pressed={favorite} onClick={()=>setFavorite(!favorite)}>只看收藏</button>
      </section>
      {edit && <form onSubmit={e=>{e.preventDefault();void run(edit.field,edit.row.id,String(new FormData(e.currentTarget).get('text')))}}>
        <input name="text" key={edit.field+edit.row.id} aria-label="修改内容" required={edit.field==='name'} maxLength={160} defaultValue={edit.field==='name'?edit.row.title:edit.row.tags}/>
        <button disabled={busy}>确定</button><button type="button" onClick={()=>setEdit(undefined)}>取消</button>
      </form>}
      <div className="mc-shelf" onScroll={e=>{const el=e.currentTarget;if(el.scrollHeight-el.scrollTop-el.clientHeight<160)setLimit(n=>n+32)}}>
        {chats ? threads.slice(0,limit).map(({row,thread})=><article key={row.id+thread.id}>
          <button className="mc-entry" onClick={()=>setSelected({row,thread})}><span>{thread.messages[0]?.text}<small>{row.title} · {new Date(thread.time).toLocaleString()}</small></span></button>
        </article>) : results.slice(0,limit).map(row=><article key={row.id}>
          <button className="mc-entry" title={row.title} disabled={busy} onClick={()=>void enter(row)}><Cover key={row.digest} row={row}/>
            <span>{row.title}<small>{row.types} · {new Date(row.edited).toLocaleString()} {row.tags}</small></span></button>
          <button aria-label={'收藏 '+row.title} disabled={busy} aria-pressed={row.star} onClick={()=>void run('star',row.id)}><Star size={16} fill={row.star?'currentColor':'none'}/></button>
          <button onClick={()=>setEdit({row,field:'name'})}>重命名</button>
          <button onClick={()=>setEdit({row,field:'tags'})}>标签</button>
          <button disabled={busy} onClick={()=>void run('copy',row.id)}>复制</button>
          <button disabled={busy} onClick={()=>void run('versions',row.id,row.title)}>版本与分享</button>
        </article>)}
        {!count && <p>{busy?'正在读取本机课件…':q?'没有符合条件的结果':chats?'本目录尚无关联对话':'保存后，课件会出现在这里。'}</p>}
        {count>limit && <button onClick={()=>setLimit(n=>n+32)}>显示更多</button>}
      </div>
      <footer><small>{count} 项 · 按最近时间排序</small><button className="mc-push" onClick={()=>void run('folder')}>打开目录</button><button disabled={busy} onClick={()=>void run('choose')}>更改目录</button></footer>
    </>}
    {error && <p role="alert">{error}</p>}
  </dialog>
}
