import {PlotSync} from './PlotSync'
import {useMemo,useState,useRef,useEffect} from 'react'
import {lab,curve,kinds,replay,report,revise,volume,type Lab,type Step,type Frame} from './lab'
import {reagents} from './solution'
import type {Spec} from './plots'
import './lab.css'

const startLab:Lab={revision:1,kind:'titration',steps:[],cursor:0}
function Graph({q,f,id}:{q:Lab;f:Frame;id:'A'|'B'}){
 try{
 const rows=curve(q,f,id)
 if(!rows.length)return <p>选择一次追加投料，查看该次加入过程。速率实验请选择试次。</p>
 const end=rows.at(-1)![0],high=Math.max(...rows.map(r=>r[1])),low=Math.min(...rows.map(r=>r[1]))
 const ph=q.kind==='titration',min=ph?Math.floor((low-.05)*10)/10:0
 const max=ph?Math.ceil((high+.05)*10)/10:Math.max(high,1e-8)
 if(!ph&&!high)return <p>本次加入过程中未算得固相。</p>
 return <figure><figcaption>{f.trial?'[A] / mol·L⁻¹ 时间 / s（各试次自动取景）':id+' · '+(q.kind==='phase'?'固相 / mmol':'pH')+' 末次加入 / mL'}</figcaption>{!!f.solutions[id]?.totals.Ag&&!!f.solutions[id]?.totals.N&&<small>起点与终点均计入氨、氯络合。先前二元盐近似未计氯络合，固相可能不同。</small>}<small>起点 {+rows[0]![1].toPrecision(5)} → 终点 {+rows.at(-1)![1].toPrecision(5)}</small>
 <svg viewBox="0 0 400 188" role="img" aria-label="计算曲线">{[0,.5,1].map(v=><g key={v}><path stroke="#d3dfdb" d={'M56 '+(156-136*v)+'h320'}/><text x="2" y={160-136*v}>{+(min+(max-min)*v).toPrecision(4)}</text><text x={56+320*v} y="180" textAnchor="middle">{+(end*v).toPrecision(4)}</text></g>)}
 <polyline fill="none" stroke="#267363" strokeWidth="2" points={rows.map(([x,y])=>[56+x/end*320,156-(y-min)/(max-min)*136].join(',')).join(' ')}/></svg></figure>
 }catch(e){return <p>曲线超出模型范围 · {String(e)}</p>}
}
export function LabPanel({initial=startLab,save}:{initial?:Lab;save?:(s:Spec)=>void}){
 const [q,set]=useState(initial),[id,target]=useState<'A'|'B'>('A'),[error,alert]=useState('')
 const generation=useRef(0)
 useEffect(()=>()=>{generation.current++},[])
 const history=useMemo(()=>{try{return replay(q)}catch{return []}},[q])
 const f=history[q.cursor]
 if(!f)return <p role="alert">无法重建实验，请检查模型版本或恢复历史课件。</p>
 function apply(e:Parameters<typeof revise>[1]){
  try{generation.current++;set(revise(q,e));alert('')}catch(err){alert((err as Error).message)}
 }
 const append=(s:Step)=>apply({append:[s]})
 const n=q.cursor,rate=q.kind==='rate'
 return <section className="mc-lab">
 <header><strong>组合实验</strong>{(Object.keys(kinds) as Lab['kind'][]).map(kind=><button key={kind} aria-pressed={q.kind===kind} onClick={()=>{if(!q.steps.length||confirm('切换将重新开始本次实验，继续吗？'))apply({kind})}}>{kinds[kind]}</button>)}
 <button onClick={()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(q)],{type:'application/json'}))
  a.download='组合实验.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 }}>导出步骤</button>
 <label className="lab-file">载入步骤<input type="file" accept=".json" onChange={async e=>{
  const file=e.target.files?.[0];e.target.value=''
  if(!file)return
  const token=++generation.current
  try{
   if(file.size>32000)throw Error()
   const parsed=lab.parse(JSON.parse(await file.text()))
   if(token!==generation.current)return
   replay(parsed)
   if(confirm('用本地步骤替换当前实验？')){set(parsed);alert('')}
  }catch{if(token===generation.current)alert('文件超限或不符合实验模型')}
 }}/></label>
 {save&&<PlotSync save={save} spec={{model:'lab',lab:q,id:'plot-main',version:1}}/>}</header>
 <form key={q.kind} onSubmit={e=>{
  e.preventDefault()
  const data=new FormData(e.currentTarget),op=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')||'add',ml=Number(data.get('ml'))
  if(rate)append({op:'trial',T:Number(data.get('T')),cat:data.has('cat')})
  else if(op==='measure')append({op,from:id})
  else if(op==='sample'||op==='transfer')append({op,from:id,ml})
  else append({op:'add',to:id,ml,reagent:data.get('reagent') as typeof reagents[number],mmol:Number(data.get('mmol'))})
 }}>
 {rate?<><label>温度 / K <input name="T" type="number" defaultValue="300" required step="any"/></label><label><input name="cat" type="checkbox"/> 催化剂</label><button>开始对照试次</button></>:<>
 <label>容器 <select value={id} onChange={e=>target(e.target.value as typeof id)}><option>A</option><option>B</option></select></label>
 <label>试剂 <select name="reagent" defaultValue={q.kind==='phase'?'MgCl2':'HCl'}>{reagents.filter(r=>!['AgCl','Mg(OH)2'].includes(r)&&(q.kind==='phase'||! /^(Ag|Mg)/.test(r))).map(r=><option key={r}>{r}</option>)}</select></label>
 <label>mL <input name="ml" type="number" step="any" defaultValue="25" required/></label>
 <label>mmol <input name="mmol" type="number" step="any" defaultValue="0.25" required/></label>
 <button value="add">加入</button><button value="transfer">转至 {id==='A'?'B':'A'}</button><button value="sample">取样移出</button><button value="measure">测量</button></>}
 </form>
 {error&&<p role="alert">{error}</p>}
 <div className="lab-layout"><article>
 <strong aria-live="polite">{report(f)}</strong>
 {!rate&&<div className="lab-vessels">{(['A','B'] as const).map(k=><button key={k} aria-pressed={id===k} onClick={()=>target(k)}><span className="lab-glass"><span style={{height:volume(f[k])/2,borderBottom:f.solutions[k]?.solidMol?'4px dotted #765b32':''}}/></span>{k} · {volume(f[k]).toFixed(2)} mL</button>)}</div>}
 {rate?<p>A ⇌ B 初始 [A] = 0.4 mol/L，起点相同，独立恒温试次。比较 k 与 K，催化只改变速率。</p>:<small>25 ℃ · 取样累计 {volume(f.loss.flat()).toFixed(2)} mL · 液位按体积，点线仅示意固相</small>}
 {q.pin!==undefined&&<p>对照 #{q.pin} {report(history[q.pin]!)}</p>}
 </article><article><Graph q={q} f={f} id={id}/></article></div>
 <header><button onClick={()=>apply({cursor:0})}>回到初态</button><button disabled={!n} onClick={()=>apply({cursor:n-1})}>上一步</button>{n} / {q.steps.length}<button disabled={n===q.steps.length} onClick={()=>apply({cursor:n+1})}>下一步</button><button onClick={()=>apply({pin:n})}>固定对照</button>{q.pin!==undefined&&<button onClick={()=>apply({pin:null})}>解除对照</button>}
 {n<q.steps.length&&<small>此处追加会替换后续步骤</small>}</header>
 <ol>{history.map((h,i)=><li key={i}><button aria-pressed={n===i} onClick={()=>apply({cursor:i})}>{i} {h.label}</button></li>)}</ol>
 <details><summary>模型范围与计算依据</summary>{rate?'本机可逆一级模型，260–350 K，300 K 正向 k = 0.05 s⁻¹，ΔH = −10 kJ/mol，ΔS = −25 J/(mol·K)。教学参数，不预测实际加热过程。':'本机稀溶液平衡，容量各 250 mL。假设体积可加，均匀转移含固相的悬液，取样移出不返回。水填 0 mmol。无蒸发或气体交换。未建模组合不可推断。'} {f.solutions[id]?.provenance} 仅作教学模拟，不能据此判题或指导实际操作。</details>
 </section>
}