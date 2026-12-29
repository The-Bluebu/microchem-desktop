import {previewAdvice7} from './previewAdvice7'
import {validateDependencies} from './bundleRecovery7'
import type {SourceRecord} from '../scene/ui/sources'
import {proposalField} from './advice7'
import fields6 from './fields6.json'
import {Suspense} from 'react'
import {guided,captured} from './labs5'
import {experiments} from '../reactions/expansion/registry'
import {fuelCellControls,fuelCellBoundary} from '../reactions/expansion/fuel-cell/fuelCellModel'
import {daniellControls,daniellBoundary} from '../reactions/expansion/daniell-cell/daniellCellModel'
import {experimentCheckpointRevision,type CheckpointProps} from '../reactions/expansion/experimentCheckpoint'
import {creators,bufferOptions} from './creation4'
import {order4} from './order4'
import {fields4} from './fields4'
import {fields36,phosphateControls} from './phosphate36'
import {dimerControls,dimerKeys,defaultDimerInput} from '../reactions/expansion/nitrogen-dimer/nitrogenDimerModel'
import {experimentLabels35} from './experimentLabels35'
import {useEffect,useRef,useState} from 'react'
import {z} from 'zod'
import {phaseProgress} from './phaseProgress'
import {planLabels} from './planLabels'
import {checkpoint,planKey,assemble,planSchema,resolveOptions,clearPlanCheckpointIfMatches,type Plan,type Lookup} from './plan'
import {commitPlan,record,rejectReview,withRunLock,type Pending} from './journal36'
import {encodeSceneDocument,type SceneDocument} from '../scene/core'

export function PlanEditor({initial,records,local,open,saved,close}:{records:readonly SourceRecord[];initial:z.infer<typeof checkpoint> & {run?:string;attempt?:string};local:Lookup;open:(v:string,row:z.infer<typeof checkpoint> & {run?:string;attempt?:string})=>void;saved:(doc:SceneDocument)=>void;close:()=>void}){
  const experimentsArea=useRef(new Map<string,HTMLDivElement>())
  const verifyButton=useRef<HTMLButtonElement>(null)
  const token=useRef(initial.run)
  const latest=useRef<Pending|undefined>(undefined)
  const [mounted,setMounted]=useState<Record<string,string>>({})
  const [plan,setPlan]=useState(initial.plan)
  const [ids,choose]=useState(initial.ids)
  const [rows,setRows]=useState(()=>resolveOptions(plan,local))
  const [logs,log]=useState<string[]>([])
  const [message,say]=useState('')
  const [draft,preview]=useState<SceneDocument>()
  const [busy,setBusy]=useState(false)
  const [stored,mark]=useState(false)
  const active=useRef<AbortController|undefined>(undefined)
  useEffect(()=>()=>active.current?.abort(),[])
  function invalidate(reset=true){if(reset&&stored){token.current=undefined;latest.current=undefined}log([]);preview(undefined);say('');mark(false)}
  function revise(next:Plan){invalidate();setPlan(next)}
  async function run(){
    if(stored||busy||active.current)return
    invalidate(false)
    const id=token.current??=crypto.randomUUID()
    const attempt=crypto.randomUUID()
    let completed=0
    function persist(phase:Pending['phase']){
      const row={plan,ids,run:id,attempt,phase,completed}
      record(row,latest.current?.attempt??(initial.run===id?initial.attempt:undefined))
      latest.current=row
    }
    const controller=active.current=new AbortController()
    setBusy(true)
    try{await withRunLock(id,async()=>{
    controller.signal.throwIfAborted()
    try{persist('checking')}catch{say('无法创建恢复记录，或该任务已经保存');return}
    try{
      const result=await assemble(plan,ids,local,AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]),m=>{completed++;persist("checking");log(a=>[...a,m])})
      controller.signal.throwIfAborted();persist("review");preview({...result,id})
    }catch(e){try{persist(controller.signal.aborted?"cancelled":"failed")}catch{say("断点更新失败，请检查本机存储");return}say(controller.signal.aborted?'已取消，本次未保存':e instanceof Error&&e.message.length<80?e.message:'校验失败，请核对标题、选材与参数')}
    })}catch{say('任务正在其他窗口处理或无法取得锁，请恢复最新断点')}
    finally{active.current=undefined;setBusy(false)}
  }
  function selectExperiment(kind:string,index:number){
    if(guided.includes(kind)){
      revise({...plan,steps:plan.steps.map((s,j)=>j!==index?s:{kind:'workbench',model:kind})})
      return
    }
    if(kind==='fuelCell'||kind==='daniellCell'){
      const cell:Plan["steps"][number]=kind==='fuelCell'?{kind,hydrogen:4,oxygen:2}:{kind,zinc:4,copper:4,bridge:8,circuitClosed:true,bridgeConnected:true}
      revise({...plan,steps:plan.steps.map((s,j)=>j!==index?s:cell)})
      return
    }
    if(kind!=='phosphate'&&kind!=='ammoniaBuffer'&&kind!=='nitrogenDimer'&&kind!=='dilution')return
    const step:Plan["steps"][number]=kind==='phosphate'?{kind,total:.01,acid:25,base:.01}:kind==='ammoniaBuffer'?{kind,totalMmol:5 as const,initialAmmoniumFraction:.5 as const}:kind==='nitrogenDimer'?{kind,...defaultDimerInput}:{kind,initial:.01 as const,decades:2,plot:'pH' as const}
    revise({...plan,steps:plan.steps.map((s,j)=>j!==index?s:step)})
  }
  const labels=planLabels(plan.steps.map(s=>s.kind==='dilution'?{kind:s.kind}:s))
  const ready=planSchema.safeParse(plan).success&&plan.steps.every((s,i)=>s.kind==='workbench'?!!s.clip&&!s.requiresRecapture:!('query' in s)||rows[i]?.some(r=>r.id===ids[i]))
  return <section aria-label="组合课件计划">
    <h2>组合课件 · 待教师审核</h2>
    <fieldset disabled={busy}>
      <label>课件标题<input value={plan.title} maxLength={96} onChange={e=>revise({...plan,title:e.target.value})}/></label>
      {(['molecule','crystal','animation','dilution','nitrogenDimer','phosphate','ammoniaBuffer'] as const).map((kind,i)=><button key={kind} disabled={plan.steps.length>=4||(Object.hasOwn(creators,kind)?plan.steps.some(s=>!('query' in s)&&s.kind!=='workbench'):kind==='animation'?plan.steps.some(s=>s.kind===kind):plan.steps.filter(s=>s.kind==='crystal'||s.kind==='molecule').length>=2)} onClick={()=>{
        revise({...plan,steps:[...plan.steps,kind==='ammoniaBuffer'?{kind,totalMmol:5,initialAmmoniumFraction:.5}:kind==='phosphate'?{kind,total:.01,acid:25,base:.01}:kind==='nitrogenDimer'?{kind,...defaultDimerInput}:kind==='dilution'?{kind,initial:.01,decades:2,plot:'pH'}:{kind,query:''}]})
        setRows([...rows,[]])
      }}>加入{['分子','晶体','动画','稀释实验','二氧化氮二聚实验','磷酸滴定实验','氨与铵根缓冲实验'][i]}</button>)}
      <button disabled={plan.steps.length>=4} onClick={()=>{
        const model=guided.find(k=>!plan.steps.some(s=>s.kind==='workbench'&&s.model===k))
        if(!model)return
        revise({...plan,steps:[...plan.steps,{kind:'workbench',model}]})
        setRows([...rows,[]])
      }}>加入教师选参实验</button>
      {!planSchema.safeParse(plan).success&&plan.title.trim()&&<p>请检查标题和组合。直接设参实验限一项，选参实验请使用不同模型。</p>}
      {plan.steps.map((s,i)=><article key={s.kind==='workbench'?s.model+'-'+i:i}>
        <b>{'query' in s?labels[i]:s.kind==='workbench'?'教师选参':creators[s.kind].label}</b>
        {i>0&&<button onClick={()=>{
          revise({...plan,steps:order4(plan.steps,i,-1)})
          choose(order4(plan.steps.map((_,j)=>ids[j]??''),i,-1))
          setRows(order4(rows,i,-1))
        }}>上移第 {i+1} 项</button>}
        <button disabled={plan.steps.length===1} onClick={()=>{
          revise({...plan,steps:plan.steps.filter((_,j)=>j!==i)})
          choose(ids.filter((_,j)=>i!==j))
          setRows(rows.filter((_,j)=>i!==j))
        }}>移除第 {i+1} 项</button>
        {!('query' in s)&&<label>实验模型<select value={s.kind==="workbench"?s.model:s.kind} onChange={e=>selectExperiment(e.target.value,i)}>
          {Object.entries(creators).map(([k,t])=><option key={k} value={k}>{t.label}</option>)}
          <optgroup label="教师在原生界面选参">{guided.map(k=><option key={k} value={k}>{experiments[k as keyof typeof experiments].title}</option>)}</optgroup>
        </select></label>}
        {s.kind==='workbench'?(()=>{
          const item=experiments[s.model as keyof typeof experiments]
          const advice=s.advice
          const seed=!s.clip&&advice?previewAdvice7(s.model,item.title,advice):undefined
          const field=advice&&proposalField(s.model,advice)
          const hints=fields6[s.model as keyof typeof fields6]
          const View=item.Workbench as React.ComponentType<CheckpointProps>
          const capture:CheckpointProps['onSave']=(parameters,progress,halfReactions,reading)=>{
            const result=captured.safeParse({...s,requiresRecapture:undefined,clip:{id:crypto.randomUUID(),title:item.title,modelId:s.model,modelRevision:experimentCheckpointRevision,parameters,progress,...(reading?{reading}:{}),...(halfReactions?{halfReactions}:{})}})
            if(!result.success){invalidate();say('参数未通过模型检查');return}
            revise({...plan,steps:plan.steps.map((a,j)=>j===i?result.data:a)})
          }
          return <div><details><summary>选参建议与观察依据</summary><p>从原生初始值开始，每次只改变一个条件。对照界面和读数 · {hints.fields.slice(0,6).join("、")}</p>{hints.notes.map(n=><p key={n}>{n}</p>)}</details><p>在下方操作后，用实验内的保存按钮采集参数。只提交最后采集的快照，修改后请重新采集。</p>
            {advice&&field&&<aside aria-label="模型选参建议">
              <p>AI 建议 · {field.label} → {advice.value} · {advice.reason}</p>
              {seed?<p>建议已预填到原生实验，可直接调整。核对读数后采集才会写入草稿。</p>:<p>应用时从上次快照载入，核对读数后请重新采集。</p>}
              {seed&&<button onClick={()=>{
                setMounted(previous=>({...previous,[s.model]:crypto.randomUUID()}))
                revise({...plan,steps:plan.steps.map((a,j)=>j===i?{kind:'workbench',model:s.model}:a)})
              }}>拒绝建议并恢复默认参数</button>}
              <button disabled={!s.clip||s.requiresRecapture} onClick={()=>{
                if(!s.clip)return
                const next=captured.safeParse({...s,requiresRecapture:true,clip:{...s.clip,id:crypto.randomUUID(),parameters:{...s.clip.parameters,[advice.key]:advice.value}}})
                if(!next.success){say('建议与当前实验条件不兼容');return}
                setMounted(previous=>({...previous,[s.model]:next.data.clip!.id}))
                revise({...plan,steps:plan.steps.map((a,j)=>j===i?next.data:a)})
              }}>应用建议并重新计算</button>
            </aside>}
            {s.requiresRecapture&&<p role="alert">已更新原生控件，请核对并再次采集后组合。</p>}
            {s.clip&&!s.requiresRecapture&&<output> 已采集快照 · {s.clip.reading?.title??JSON.stringify(s.clip.parameters)} · 进度 {Math.round(100*s.clip.progress)}%</output>}
            {s.clip&&!s.requiresRecapture&&<button type="button" onClick={()=>verifyButton.current?.scrollIntoView({block:'center'})}>前往组合核验</button>}
            <button type="button" onClick={()=>experimentsArea.current.get(String(i))?.scrollIntoView({block:'start'})}>定位实验与采集按钮</button>
            <div ref={node=>{if(node)experimentsArea.current.set(String(i),node);else experimentsArea.current.delete(String(i))}} onChangeCapture={()=>{
              // Keep the live experiment mounted while revoking the old approval.
              // Only an explicit proposal application remounts with new parameters.
              if(!s.clip||s.requiresRecapture)return
              revise({...plan,steps:plan.steps.map((a,j)=>j===i?{...s,requiresRecapture:true}:a)})
            }}>
              <Suspense fallback="正在读取实验"><View key={mounted[s.model]??s.model} checkpoint={s.clip??seed} onSave={capture}/></Suspense>
            </div>
            <button type="button" onClick={()=>experimentsArea.current.get(String(i))?.scrollIntoView({block:'start'})}>返回实验顶部采集参数</button></div>
        })():s.kind==='fuelCell'||s.kind==='daniellCell'?<div>
          <p>{s.kind==='fuelCell'?fuelCellBoundary:daniellBoundary}</p>
          {(s.kind==='fuelCell'?fuelCellControls:daniellControls).map(({id,label,min,max,step})=><label key={id}>{label} (mmol)
            <input type="number" min={min} max={max} step={step} value={Number.isFinite(Reflect.get(s,id))?Reflect.get(s,id):''} onChange={e=>revise({...plan,steps:plan.steps.map((a,j)=>i===j?{...s,[id]:e.target.valueAsNumber}:a)})}/>
          </label>)}
          {s.kind==='daniellCell'&&(['circuitClosed','bridgeConnected'] as const).map(key=><label key={key}>
            <input type="checkbox" checked={s[key]} onChange={e=>revise({...plan,steps:plan.steps.map((a,j)=>i===j?{...s,[key]:e.target.checked}:a)})}/>{key==='circuitClosed'?'闭合外电路':'接入盐桥'}
          </label>)}
        </div>:s.kind==='ammoniaBuffer'?<div>
          <p>25 °C 理想稀水相，固定液相体积。比较相同加酸或加碱当量下的 pH 变化。</p>
          {(['totalMmol','initialAmmoniumFraction'] as const).map(key=><label key={key}>
            {fields4([key],{totalMmol:'总氨 (mmol)',initialAmmoniumFraction:'铵根初始形式分数'})}
            <select value={s[key]} onChange={e=>revise({...plan,steps:plan.steps.map((a,j)=>i===j?{...s,[key]:Number(e.target.value)}:a)})}>
              {bufferOptions[key].map(v=><option key={v}>{v}</option>)}
            </select>
          </label>)}
        </div>:s.kind==='phosphate'?<div>
          <p>25 °C 理想稀溶液，独立平衡点。忽略活度校正、沉淀和络合。</p>
          {fields36.map(key=>{
            const {label,unit,min,max,step}=phosphateControls[key]
            return <label key={key}>{label} ({unit})
              <input type="number" min={min} max={max} step={step} value={Number.isFinite(s[key])?s[key]:''}
                onChange={e=>revise({...plan,steps:plan.steps.map((a,j)=>i===j?{...s,[key]:e.target.valueAsNumber}:a)})}/>
            </label>
          })}
        </div>:s.kind==='nitrogenDimer'?<div>
          <p>2 NO₂ ⇌ N₂O₄ · 理想气相模型，进度为教学插值。学生预判与揭示状态均重置。</p>
          {dimerKeys.map(key=><label key={key}>{experimentLabels35(key)}
            <input type="number" value={Number.isFinite(s[key])?s[key]:''} min={dimerControls[key].min} max={dimerControls[key].max} step={dimerControls[key].step}
              onChange={e=>revise({...plan,steps:plan.steps.map((a,j)=>i===j?{...s,[key]:e.target.valueAsNumber}:a)})}/>
          </label>)}
        </div>:s.kind==='dilution'?<p>盐酸与乙酸 · {s.initial} mol/L · 十倍稀释 <select aria-label="稀释次数" value={s.decades} onChange={e=>revise({...plan,steps:plan.steps.map((a,j)=>i===j?{...s,decades:Number(e.target.value)}:a)})}>{[1,2,3,4,5,6].map(n=><option key={n}>{n}</option>)}</select> 次 · {s.plot} · 25 °C 理想模型</p>:<>
          <input aria-label={'子查询 '+(i+1)} maxLength={96} value={s.query} onChange={e=>{
            revise({...plan,steps:plan.steps.map((a,j)=>i===j?{...s,query:e.target.value}:a)})
            choose(plan.steps.map((_,j)=>i===j?'':ids[j]??''))
            setRows(rows.map((r,j)=>i===j?[]:r))
          }}/>
          <button onClick={()=>{invalidate();setRows(resolveOptions(plan,local))}}>重新检索第 {i+1} 项</button>
          <select aria-label={'选择资源 '+(i+1)} value={ids[i]??''} onChange={e=>{invalidate();choose(plan.steps.map((_,j)=>i===j?e.target.value:ids[j]??''))}}>
            <option value="">{rows[i]?.length?'核对后选择':'没有可用资源，请修改后重新检索'}</option>
            {rows[i]?.map(r=><option value={r.id} key={r.id}>{r.title} · {r.formulas[0]} · {r.id}</option>)}
          </select>
        </>}
      </article>)}
      <button disabled={!planSchema.safeParse(plan).success} onClick={()=>{
        try{localStorage.setItem(planKey,JSON.stringify(checkpoint.parse({plan,ids})));say('选材已存为本机断点，恢复时将重新校验')}
        catch{say('无法写入断点')}
      }}>保存组合断点</button>
      <button ref={verifyButton} disabled={stored||!ready} onClick={run}>核验并组合</button>
      <button onClick={close}>关闭计划</button>
    </fieldset>
    {busy&&<button onClick={()=>active.current?.abort()}>取消核验</button>}
    <p role="status">{phaseProgress(logs.length,plan.steps.length)} {message}</p>
    {logs.map((m,i)=><p key={i}>{m}</p>)}
    {draft&&<>
      <p>课件含 {draft.structures.length} 个结构、{draft.reactionClips?.length??0} 个反应、{draft.experimentClips?.length??0} 个实验。核对科学依据和教学适用性后保存。</p>
      <button disabled={stored||busy} onClick={async()=>{
        const row=latest.current
        if(!row||active.current)return
        setBusy(true)
        try{
          const controller=active.current=new AbortController()
          await withRunLock(row.run,async()=>{
            const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])
            await validateDependencies([draft],records,signal)
            signal.throwIfAborted()
            commitPlan(row,draft)
          })
          mark(true)
          clearPlanCheckpointIfMatches(initial,{plan,ids})
          try{saved(draft);say('已保存个人课件，仍待审核')}
          catch{say('课件已保存，索引更新失败，请重新打开工作台')}
        }catch{say('未写入副本，请核对任务状态和个人库')}
        finally{active.current=undefined;setBusy(false)}
      }}>教师确认保存组合课件</button>
      <button disabled={stored||busy} onClick={async()=>{
        const row=latest.current
        if(!row||active.current)return
        setBusy(true)
        try{
          await withRunLock(row.run,()=>{latest.current=rejectReview(row)})
          invalidate(false);say('已拒绝，修改后需要重新核验')
        }catch{say('拒绝记录未能写入，请检查存储');preview(undefined)}finally{setBusy(false)}
      }}>拒绝并修改</button>
      <button disabled={busy} onClick={()=>open(encodeSceneDocument(draft),{plan,ids,...(stored?{}:{run:draft.id,attempt:latest.current?.attempt})})}>在科学工作台预览与编辑</button>
    </>}
  </section>
}
