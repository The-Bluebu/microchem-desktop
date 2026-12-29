import {pendingBundles,restoreBundle,stageBundle} from './bundleRecovery7'
import {reviewPeriodic7} from './periodicReview7'
import {angleDelta7} from './angleDelta7'
import {measureGeometry} from '../scene/science/measurements'
import {prefix,savedLessons} from './lessonLibrary'
import {useEffect,useRef,useState} from 'react'
import {decodeSceneDocument,encodeSceneDocument,type SceneDocument} from '../scene/core'
import type {SourceRecord} from '../scene/ui/sources'
import {buildLesson} from './structureLesson'

export function LessonComposer({records,version,rows,remove,open,onSaved,assisted}:{records:readonly SourceRecord[];version:number;assisted:boolean;onSaved:(doc:SceneDocument)=>void;rows:SourceRecord[];remove:(id:string)=>void;open:(text:string)=>void}){
  const [batch,select]=useState<SceneDocument[]>([])
  const [pending,refreshPending]=useState(pendingBundles)
  const [receipt,notify]=useState('')
  const [saved,setSaved]=useState(savedLessons)
  useEffect(()=>{setSaved(savedLessons())},[version])
  const [copy,setCopy]=useState<SceneDocument>()
  const [draft,setDraft]=useState<SceneDocument>()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const active=useRef<AbortController|undefined>(undefined)
  useEffect(()=>{
    return ()=>active.current?.abort()
  },[])
  const valid=draft&&draft.steps.every(s=>s.origin===(assisted?'ai':'user'))&&rows.length===draft.structures.length&&rows.every((r,i)=>r.id===draft.structures[i]?.sourceId)
  async function build(){
    const controller=active.current=new AbortController()
    setBusy(true);setError('');setDraft(undefined)
    try{
      const next=await buildLesson(rows,controller.signal,assisted)
      if(!controller.signal.aborted)setDraft(next)
    }catch{if(!controller.signal.aborted)setError('无法核验结构或工程，未保存。')}
    finally{setBusy(false)}
  }
  if(!rows.length&&!saved.length)return null
  return <section aria-label="结构课件">
    {rows.length>0&&<article>
      <h3>结构探究 · {assisted?'AI 辅助选材 · ':''}{rows.length} / 2</h3>
      {rows.map(r=><div key={r.id}>{r.name} · {r.category} · {r.review}
        <button disabled={busy} onClick={()=>{setDraft(undefined);remove(r.id)}}>移除{r.name}</button></div>)}
      {busy?<button onClick={()=>active.current?.abort()}>取消结构读取</button>:<button onClick={build}>核验坐标并编排课件</button>}
      {error&&<p role="alert">{error}</p>}
      {valid&&draft&&<>
        {draft.steps.map(step=><p key={step.id}><b>{step.title}</b> {step.description}</p>)}
        <button onClick={()=>open(encodeSceneDocument(draft))}>预览双栏或单栏工程</button>
        <button disabled={saved.some(d=>d.id===draft.id)} onClick={()=>{
          try{
            const key=prefix+draft.id
            if(localStorage.getItem(key)!==null)throw Error()
            localStorage.setItem(key,encodeSceneDocument(draft))
            onSaved(draft);setSaved(savedLessons())
          }catch{setError('保存失败，请检查存储空间和版本。')}
        }}>教师确认保存结构课件</button>
      </>}
    </article>}
    {window.microchemProject?.bundle&&saved.length>1&&<fieldset disabled={busy}>
      <legend>跨文件保存 · 独立课件组</legend>
      <p>选择 2–12 份已保存的课件，按勾选顺序生成新文件夹。原稿保留，同一组内容重复提交会核对原副本。</p>
      {pending.map(({key,count})=><button key={key} onClick={async()=>{
        setBusy(true)
        try{select(await restoreBundle(key));notify('已恢复原顺序，请核对勾选内容并重新确认目标文件夹。')}
        catch{select([]);notify('原课件已变更或无法核对，未恢复选择。请重新勾选。')}
        finally{setBusy(false)}
      }}>恢复未确认课件组 · {count} 份 · {key.slice(-6)}</button>)}
      {saved.map(doc=><label key={doc.id}><input type="checkbox" checked={batch.some(r=>r.id===doc.id)} onChange={e=>{
        notify('');select(e.target.checked?[...batch,doc]:batch.filter(r=>r.id!==doc.id))
      }}/>{doc.title} · 修订 {doc.revision}</label>)}
      <button disabled={batch.length<2||batch.length>12} onClick={async()=>{
        setBusy(true)
        try{
          const stage=await stageBundle(batch,records,AbortSignal.timeout(30000))
          const result=await window.microchemProject!.bundle!(stage.texts)
          stage.finish()
          notify(result?'课件组已核对 · '+result:'已取消')
        }catch(e){notify(e instanceof Error&&e.message.startsWith('暂存清理未完成')?e.message:'保存未确认。请检查课件版本及目录，重新选择后重试。')}
        finally{setBusy(false);refreshPending(pendingBundles())}
      }}>确认另存课件组</button><output>{receipt}</output>
    </fieldset>}
    {saved.map(doc=><div key={doc.id}><button onClick={()=>open(encodeSceneDocument(doc))}>重开{doc.title}</button>
      <button disabled={busy} onClick={()=>{setError('');setCopy({...doc,id:crypto.randomUUID(),revision:0,title:('副本 · '+doc.title).slice(0,160)})}}>改编副本 · {doc.title}</button></div>)}
    {copy&&<fieldset disabled={busy}>
      <legend>个人课件副本 · 不改动原工程</legend>
      <input aria-label="课件副本标题" value={copy.title} maxLength={160} onChange={e=>setCopy({...copy,title:e.target.value})}/>
      <button disabled={copy.steps.length>=200} onClick={()=>setCopy({...copy,steps:[...copy.steps,{
        id:crypto.randomUUID(),title:'探究环节 '+(copy.steps.length+1),description:'',cameras:[],viewAssignments:[],visibleStructureIds:copy.structures.map(x=>x.id),annotationIds:[],origin:'user'
      }]})}>添加课程环节</button>
      {copy.measurements.map(m=><div key={m.id}>
        <span>{m.pointIds.join(' → ')} · {m.value} {m.unit} · {m.method}</span>
        {<button disabled={copy.steps.length>=200} onClick={async()=>{
          try{
            setBusy(true)
            setError('')
            const owner=copy.structures.find(r=>r.id===m.structureId)
            if(!owner||owner.revision!==m.structureRevision)throw Error()
            let v:number
            if(m.coordinateMode==='minimum-image'){
              v=await reviewPeriodic7(m,owner,records,AbortSignal.timeout(10000))
            }else{
              const result=measureGeometry(m.kind,m.coordinates)
              if(!result.ok)throw Error()
              v=result.value
            }
            if(angleDelta7(v,m.value,m.kind)>1e-3)throw Error()
            setCopy({...copy,steps:[...copy.steps,{id:crypto.randomUUID(),title:m.coordinateMode==='minimum-image'?'最小镜像距离复核':m.kind==='distance'?'距离复核':m.kind==='dihedral'?'二面角复核':'夹角复核',
              description:m.pointIds.join(' → ')+' · '+v.toFixed(3)+' '+m.unit+' · '+m.method,cameras:[],viewAssignments:[],visibleStructureIds:[m.structureId],annotationIds:[],origin:'user'}]})
          }catch{setError('坐标与原测量不符，或原版本不可用，请返回原结构重新测量')}finally{setBusy(false)}
        }}>复算并加入课程</button>}
      </div>)}
      {copy.steps.map((step,i)=><label key={step.id}>{step.title}
        <textarea aria-label={'副本讲解 '+(i+1)} value={step.description} maxLength={1000} onChange={e=>setCopy({...copy,steps:copy.steps.map((v,j)=>i===j?{...v,description:e.target.value,origin:'user'}:v)})}/>
      </label>)}
      <button onClick={()=>setCopy(undefined)}>放弃副本</button>
      <button disabled={!copy.title.trim()} onClick={()=>{
        try{
          const clean=decodeSceneDocument(encodeSceneDocument(copy))
          const key=prefix+clean.id
          if(localStorage.getItem(key)!==null)throw Error()
          localStorage.setItem(key,encodeSceneDocument(clean))
          onSaved(clean);setSaved(savedLessons());setCopy(undefined);setError('')
        }catch{setError('副本未通过工程检查或写入失败，请检查存储空间')}
      }}>教师确认保存课件副本</button>
      {error&&<p role="alert">{error}</p>}
    </fieldset>}
  </section>
}
