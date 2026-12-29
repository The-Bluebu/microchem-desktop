import { useState } from 'react'
import type { CatalogRecord } from '../api'
import { canDisplay, materialRef, type Material } from '../displayDraft'
import { CatalogViewer } from './CatalogViewer'
import { localizedName } from '../localization'

export function DisplayDraft({items,records,save,loading}:{
  items:Material[]; records:CatalogRecord[]; save:(items:Material[])=>void; loading:boolean
}) {
  const [active,setActive]=useState('')
  const index=Math.max(0,items.findIndex(item=>item.ref===active))
  const current=items[index]
  const record=current && records.find(r=>materialRef(r)===current.ref)
  function move(from:number,to:number) {
    const next=items.slice()
    const item=next.splice(from,1)[0]!
    next.splice(to,0,item)
    save(next)
    setActive(item.ref)
  }
  return <section className="catalog-browser">
    <h2>课程草稿</h2>
    <p>结构展示 · 保存在本机。可调整顺序、旋转模型并编辑教学提示。加入素材不会更改审核状态或启用自动判题。</p>
    {!current ? <a href="#/catalog">前往全部结构添加素材</a> :
      <div className="catalog-draft-layout">
        <div>{items.map((item,i)=><div className="catalog-draft-row" key={item.ref}>
          <button aria-pressed={current.ref===item.ref} onClick={()=>setActive(item.ref)}>{i+1}. {item.title}</button>
          <button disabled={!i} onClick={()=>move(i,i-1)}>上移</button>
          <button disabled={i===items.length-1} onClick={()=>move(i,i+1)}>下移</button>
        </div>)}
        <p><a href="#/catalog">＋ 继续添加结构</a></p></div>
        <div>
          <h3>{current.title} {record && localizedName(record.entity).formula}</h3>
          {loading ? <p>正在读取结构…</p> : record && canDisplay(record) ? <>
            <CatalogViewer key={current.ref} record={record}/>
            <p>{record.entity.sourceReferences.map(r=>r.sourceDatabase+' '+r.sourceRecordId).join(' / ')} · {record.entity.review.teacherReviewed?'教师已审核':'待教师审核'}</p>
            <p>{record.entity.coordinateProvenance.limitation}</p>
          </> : <p role="alert">原结构不可用或版本已变化，请检查内容包。未替换原素材。</p>}
          <label>教学提示<textarea maxLength={2000} value={current.note} rows={3}
            onChange={e=>save(items.map(item=>item===current?{...item,note:e.target.value}:item))}/></label>
          <button onClick={()=>{if(window.confirm('从课程草稿移除此结构及提示？原始资料将保留。')) save(items.filter(item=>item!==current))}}>移出草稿</button>
        </div>
      </div>}
  </section>
}
