import {PlotSync} from './PlotSync'
import {useEffect,useMemo,useState} from 'react'
import {SimulationTimeline} from '../simulation/timeline'
import {catalysisSample} from '../thermal/thermalModel'
import {carbonHess,modes,runRates,thermo,units,type Mode,type Rates} from './rates'
import type {Spec} from './plots'
import './plot.css'

const fmt=(x:number)=>String(+x.toPrecision(5))
const colors=['#176955','#ba4c24','#385bb6']
const equations={zero:'A → B · v = k',first:'A → B · v = k[A]',second:'A → B · v = k[A]²',chain:'A → B → C · k[A]，k₂[B]',split:'A → B 和 A → C · k[A]，k₂[A]',reverse:'A(g) ⇌ B(g) · k₊[A] − k₋[B]'}
type Props={initial:Rates;save?:(s:Spec)=>void}
export function RatePanel({initial,save}:Props){
 const [q,set]=useState(initial)
 const rev=q.kind==='reverse'
 const result=useMemo(()=>{try{
  const a=runRates(q)
  return {a,all:rev?[a,runRates(q,q.T,true),runRates(q,q.compare)]:[a]}
 }catch(e){return {error:String(e)}}},[q,rev])
 function field(key:keyof Rates,title:string,step=1){
  const v=q[key]
  return <label>{title} <input type="number" style={{width:94}} step={step} value={typeof v==='number'&&Number.isFinite(v)?v:''} onChange={e=>{const n=e.target.valueAsNumber;set({...q,[key]:n,time:key==='duration'&&n>0?Math.min(q.time,n):q.time})}}/></label>
 }
 return <div className="science-plot rate-lab">
 <div className="plotbar"><strong>动力学与热力学</strong>
 <select aria-label="动力学模型" value={q.kind} onChange={e=>{const kind=e.target.value as Mode;set({...q,kind,unit:units[kind]})}}>
 {Object.entries(modes).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select>
 <strong>{equations[q.kind]}</strong><small>教学参数 · 定容等温 · 浓度 mol/L</small></div>
 <div className="plotbar">{field('initial','初始 A',.1)}{field('k','k₃₀₀ ('+q.unit+')',.01)}
 {['chain','split'].includes(q.kind)&&field('k2','k₂,₃₀₀ (1/s)',.01)}
 {field('T','基准 K')}{rev&&field('compare','对照 K')}{field('duration','时长 s',5)}
 </div>
 {rev&&<div className="plotbar">{field('H','ΔH° (kJ/mol)')}{field('S','ΔS° (J/mol/K)')}{field('barrier','催化附加能垒 65–75 (kJ/mol)')}</div>}
 {result.all?<Playback key={JSON.stringify({...q,factor:1,back:false})} change={patch=>set({...q,...patch})} q={q} all={result.all} save={save}/>:<p role="alert">{result.error}</p>}
 </div>
}
type Model=ReturnType<typeof runRates>
function Playback({q,all,save,change}:{change:(patch:Partial<Rates>)=>void;q:Rates;all:Model[];save?:Props['save']}){
 const [clock]=useState(()=>{const t=new SimulationTimeline(q.duration*1000);t.seek(q.time/q.duration);return t})
 const [state,set]=useState(clock.snapshot)
 useEffect(()=>{const off=clock.subscribe(set);return ()=>{off();clock.dispose()}},[clock])
 const t=q.duration*state.progress,main=all[0]!,p=main.at(t),rev=q.kind==='reverse'
 const labels=rev?['基准','同温催化','变温']:['A','B','C'].slice(0,['chain','split'].includes(q.kind)?3:2)
 const h=carbonHess(q)
 const Q=p.y[0]!>0&&p.y[1]!>0?p.y[1]!/p.y[0]!:undefined
 const g=rev?thermo(q,q.T,Q):undefined
 const move=(v:number)=>{clock.pause();clock.seek(v/q.duration)}
 const lines=useMemo(()=>Array.from({length:labels.length}).map((_,i)=>(rev?all[i]!:main).points.map(r=>[46+516*r.t/q.duration,244-216*r.y[rev?1:i]!/q.initial].join(',')).join(' ')),[all,main,q,rev,labels.length])
 return <>
 <div className="plotbar">
 <button onClick={()=>state.playing?clock.pause():clock.play()}>{state.playing?'暂停':'播放'}</button>
 <button onClick={()=>clock.reset()}>复位</button>
 <button onClick={()=>move(t-.1)}>−0.1 s</button><button onClick={()=>move(t+.1)}>+0.1 s</button>
 <input aria-label="模型时间" style={{flex:1,minWidth:100}} type="range" min={0} max={q.duration} step="any" value={t} onKeyDown={e=>{
  if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)){
   e.preventDefault()
   move(t+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1)*Math.min(.1,q.duration/100))
  }
 }} onChange={e=>move(+e.target.value)}/>
 <b>{fmt(t)} s</b><select aria-label="时间倍率" value={state.speed} onChange={e=>clock.setSpeed(+e.target.value)}>{[.25,1,2,4].map(v=><option value={v} key={v}>{v}×</option>)}</select>
 {save&&<PlotSync save={save} spec={{version:1,id:'plot-main',model:'rates',kinetics:{...q,time:t}}} ready={!state.playing}/>}
 </div>
 <div className="rate-pair"><section>
 <strong>{rev?'B 浓度对照':'浓度随时间变化'} · mol/L</strong>
 <svg viewBox="0 0 600 280" onClick={e=>{const b=e.currentTarget.getScreenCTM();if(b)move((new DOMPoint(e.clientX,0).matrixTransform(b.inverse()).x-46)/516*q.duration)}}>
 {[0,.25,.5,.75,1].map(f=><g key={f}><path stroke="#d2dedb" d={'M46 '+(244-216*f)+'h516'}/><text textAnchor="end" x="43" y={249-216*f}>{fmt(f*q.initial)}</text><text textAnchor="middle" x={46+516*f} y="267">{fmt(f*q.duration)}</text></g>)}
 <text x="587" y="267">s</text>
 <path stroke="#647e74" strokeDasharray="4 3" d={'M'+(46+516*state.progress)+' 22v222'}/>
 {lines.map((line,i)=><g key={i}><polyline points={line} fill="none" stroke={colors[i]} strokeWidth="2.6"/><circle cx={46+516*state.progress} cy={244-216*(rev?all[i]!.at(t).y[1]!:p.y[i]!)/q.initial} r="5" fill={colors[i]}/></g>)}
 </svg>
 {labels.map((l,i)=><span key={l} style={{color:colors[i],marginRight:14}}>{l} {fmt(rev?all[i]!.at(t).y[1]!:p.y[i]!)}</span>)}
 </section>
 <section><strong>{rev?'能量剖面 · 示意 / kJ mol⁻¹':'组成 · 按浓度比例'}</strong>
 {rev?<svg viewBox="0 0 460 238">
 {(['uncatalyzed','catalyzed'] as const).map((path,i)=><g key={path}>
 <polyline fill="none" stroke={colors[i]} strokeWidth="3" points={Array.from({length:101},(_,j)=>[25+4*j,184-catalysisSample(main.energy,path,j/100).energy*1.18].join(',')).join(' ')}/>
 <text x="20" y={15+i*18} fill={colors[i]}>{labels[i]} · 正 / 逆 {all[i]!.barrier.forward} / {all[i]!.barrier.reverse}</text></g>)}
 <text x="20" y="201">A</text><text x="426" y={189-q.H*1.18}>B</text><text x="126" y="232">反应坐标 · 非时间轴</text></svg>:
 labels.map((l,i)=><p key={l}>{l} <meter min={0} max={q.initial} value={p.y[i]!}/> {fmt(p.y[i]!)}</p>)}
 基准 A 半衰期 {main.half===null?'不达到':fmt(main.half)+' s'} · 守恒误差 ≤ {Math.max(...all.map(a=>a.error)).toExponential(2)} mol/L（采样点）
 {q.kind==='zero'&&<p>耗尽时刻 {fmt(q.initial/main.k)} s，随后停止反应</p>}
 </section></div>
 <div style={{overflowX:'auto'}}><table><thead><tr>{['条件','A','B','C','通道 1','通道 2','A 净消耗','k₁','k₂','K','平衡 B'].map(n=><th key={n}>{n}</th>)}</tr></thead>
 <tbody>{all.map((a,i)=>{const r=a.at(t);return <tr key={i}><th style={{color:colors[i]}}>{rev?labels[i]:'基准'} {a.T} K</th>
 {[...r.y,r.v[0],rev||labels.length===3?r.v[1]:undefined,r.loss,a.k,rev||labels.length===3?a.k2:undefined,a.K,a.K?q.initial*a.K/(1+a.K):undefined].map((v,j)=><td key={j}>{v===undefined?'—':fmt(v)}</td>)}</tr>})}</tbody></table></div>
 <small>通道及净速率 mol/L/s · k₁ {q.unit}，k₂ 1/s · {rev?'通道 1 正向，通道 2 逆向。K 无量纲。':'初始仅 A。'}</small>
 {g&&<p>基准 A ⇌ B · ΔG° {fmt(g.G/(q.back?-q.factor:q.factor))} kJ/mol · Q = {Q?fmt(Q):'0'} · ΔG {g.actual===undefined?'无有限值':fmt(g.actual/(q.back?-q.factor:q.factor))+' kJ/mol'}</p>}
 {rev&&<div className="plotbar">{all.map((a,i)=><label key={i} style={{color:colors[i]}}>{labels[i]} B 占比 <meter min={0} max={q.initial} value={a.at(t).y[1]!}/> {fmt(100*a.at(t).y[1]!/q.initial)}%</label>)}</div>}
 <details><summary>热力学换算与盖斯路径 · 数据来源和限制</summary>
 <div className="plotbar"><span>仅换算下列反应式</span>{[.5,1,2].map(n=><button key={n} aria-pressed={q.factor===n} onClick={()=>change({factor:n as Rates['factor']})}>{n} 倍</button>)}<button aria-pressed={q.back} onClick={()=>change({back:!q.back})}>反转反应</button></div>
 {g&&<p>{q.factor} × {q.back?'B ⇌ A':'A ⇌ B'} · ΔH° {fmt(g.H)} kJ/mol · ΔS° {fmt(g.S)} J/mol/K · ΔG° {fmt(g.G)} kJ/mol · K {fmt(g.K)} · ΔG {g.actual===undefined?'无有限值':fmt(g.actual)+' kJ/mol'}</p>}
 <p>{h.direct.text} · 298.15 K，1 bar · ΔH° {fmt(h.H)} = {h.steps.map(s=>fmt(s.delta)).join(' + ')} kJ/mol · ΔS° {fmt(h.S)} J/mol/K · ΔG° {fmt(h.G)} kJ/mol · K {fmt(h.K)}</p>
 <p>{h.steps.map(s=>s.text).join('；')}。沿用本机盖斯生成焓，标准熵取 NIST Chemistry WebBook 的石墨、氧气、二氧化碳，分别为 5.6 ± 0.5、205.152、213.785 J/mol/K。石墨取汇编均值，气体取 CODATA。K 仅供估算，无分压不算实际 ΔG。</p>
 <p>教学模型 A、B、C 为假想等组成物种。理想气体标准压 1 bar，Q = pB/pA。260–350 K 内近似恒焓恒熵，按范特霍夫关系变温。Arrhenius 教学假设同指前因子，催化同时降低正逆能垒。不可逆各通道取 50 kJ/mol。OpenStax Chemistry 2e §12.3–5、12.7。能量剖面不代表真实机理。</p>
 </details></>
}
