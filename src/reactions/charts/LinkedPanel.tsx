import { useStageFullscreen } from '../useStageFullscreen'
import {PlotSync} from './PlotSync'
import {memo,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {candidates,diagnostics,linkedStore,presets,series,type Link,type Point,type Series} from './linked'
import type {Spec} from './plots'

import './plot.css'

const colors=['#146b60','#ac492f','#3e61af','#8656a4']
const fmt=(x:number)=>String(+x.toPrecision(6))
const labels={timeline:'播放',load:'载入',input:'体积',ph:'pH 曲线',species:'分布曲线',step:'步进',reset:'复位',reverse:'反查'}
const Lines=memo(function Lines({a,dist,ph}:{a:Series;dist:boolean;ph:boolean}){
 return <>{(dist?a.points[0]!.names:['pH']).map((n,i)=><polyline key={n} fill="none" stroke={colors[i]} strokeWidth="2.5"
 points={(ph?a.distribution:a.points).map(p=>[40+410*("ml" in p?(p as Point).ml/a.max:p.pH/14),166-148*(dist?p.values[i]!:p.pH/14)].join(',')).join(' ')}/>)}</>
})
function Curve({a,p,dist,move,ph=false}:{ph?:boolean;a:Series;p:Point;dist:boolean;move:(v:number)=>void}){
 const x=40+410*(ph?p.pH/14:p.ml/a.max)
 const [notice,warn]=useState('')
 function locate(ratio:number){
  if(!ph)return move(ratio*a.max)
  const hits=candidates(a,ratio*14)
  if(hits.length!==1||hits[0]!.end!==undefined){
   warn(hits.length?'多解，请用下方反查选择体积':'本次滴定无法达到该 pH')
   return
  }
  warn('');move(hits[0]!.ml)
 }
 const title=dist?(a.strong?'H⁺ 与 OH⁻ 相对占比':'物种分布分数'):'pH 曲线'
 function seek(el:SVGSVGElement,v:number){
  const b=el.getScreenCTM();if(!b)return
  locate(Math.min(1,Math.max(0,(new DOMPoint(v,0).matrixTransform(b.inverse()).x-40)/410)))
 }
 return <section data-batch={p.batch}>
 <strong>{title}</strong><span>{dist?(ph?'α · 横轴 pH · 当前 '+fmt(p.pH):'α · 横轴 mL'):'pH '+fmt(p.pH)} · {fmt(p.ml)} mL</span>
 <svg viewBox="0 0 480 204" tabIndex={0} role="slider" aria-label={title} aria-valuenow={p.ml} aria-valuemin={0} aria-valuemax={a.max}
 onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(Math.min(a.max,Math.max(0,p.ml+(e.key==='ArrowLeft'?-1:1)*(ph&&a.points[0]!.pH>a.points.at(-1)!.pH?-1:1)*a.max/160)))}}}
 onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);seek(e.currentTarget,e.clientX)}}
 onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))seek(e.currentTarget,e.clientX)}}>
 {[0,.25,.5,.75,1].map(t=><g key={t}><path stroke="#d9e6e2" d={'M40 '+(166-148*t)+'h410'}/><text x="34" y={171-148*t} textAnchor="end">{dist?t:t*14}</text><text x={40+410*t} y="186" textAnchor="middle">{fmt((ph?14:a.max)*t)}</text></g>)}
 {ph&&<rect x={40+410*a.minPh/14} y={18} width={410*(a.maxPh-a.minPh)/14} height={148} fill="#178664" opacity=".07"/>}
 <Lines a={a} dist={dist} ph={ph}/><path stroke="#296753" strokeDasharray="4 3" d={'M'+x+' 14v154'}/>
 {(dist?p.values:[p.pH/14]).map((v,i)=><circle key={i} cx={x} cy={166-148*v} r="5" stroke="white" fill={colors[i]}/>)}
 </svg>
 <small>{dist?p.names.map((n,i)=><b key={n} style={{color:colors[i]}}>{n} {fmt(p.values[i]!)} </b>):'横轴为滴加体积 / mL · 点击或拖动定位'}</small>
 {ph&&<small style={{display:'block'}}>浅绿区域为本次滴定范围 · {notice||'全曲线为指定 pH 下的理论分布'}</small>}
 </section>
}
function Scene({p,a}:{p:Point;a:Series}){
 const level=138-55*p.s.volume/a.points.at(-1)!.s.volume
 let sum=0
 const limits=p.values.map(v=>sum+=v)
 return <>
 <section data-batch={p.batch}><strong>滴定装置</strong><span>混合后 {fmt(p.s.volume*1000)} mL</span>
 <svg viewBox="0 0 440 148" role="img" aria-label="滴定管与容器示意">
 <path d="M106 4v56h14V4 M113 60v12 M102 64h22 M52 76v63h122V76" fill="none" stroke="#577976" strokeWidth="2"/>
 <rect x="108" y={6+52*p.ml/a.max} width="10" height={52*(1-p.ml/a.max)} fill="#7dbeb3"/>
 <rect x="54" y={level} width="118" height={138-level} fill="#d1ece9"/>
 {Array.from({length:9},(_,i)=><path key={i} stroke="#577976" d={'M119 '+(8+6*i)+'h6'}/>)}
 <text x="206" y="34">{a.last.reagent} · {fmt(a.last.mmol/a.max)} M</text>
 <text x="206" y="70" fontSize="23">{fmt(p.ml)} mL</text>
 <text x="206" y="103">已加入 {fmt(a.last.mmol*p.ml/a.max)} mmol</text>
 <text x="206" y="131">液位示意 · 非实测颜色</text>
 </svg></section>
 <section data-batch={p.batch}><strong>微观组成</strong><span>100 点抽样示意 · 非实际粒子数</span>
 <svg viewBox="0 0 440 148" role="img" aria-label="选定酸碱族组成示意">
 {Array.from({length:100},(_,i)=><circle key={i} cx={10+i%20*11} cy={23+Math.floor(i/20)*24+(i%3)*3} r="4.7" fill={colors[limits.findIndex(v=>v>((i*37)%100+.5)/100)]}/>)}
 {p.names.map((n,i)=><text key={n} x="240" y={30+31*i} fill={colors[i]}>{n} {fmt(p.values[i]!*100)}%</text>)}
 </svg></section></>
}
type Props={initial:Spec;save?:(s:Spec)=>void}
export function LinkedPanel({initial,save}:Props){
 const [mix,setMix]=useState(initial.mix!)
 const build=(input:typeof mix,ml:number)=>{
  const a=series(input)
  return {a,store:linkedStore(a,ml)}
 }
 const [model,commit]=useState(()=>{
  try{return build(initial.mix!,initial.link!.ml)}
  catch{return undefined}
 })
 const [error,fail]=useState(model?'':'原课件参数超出模型范围，请检查投料。')
 const [axis,setAxis]=useState(initial.link!.axis??'ph')
 const [layout,arrange]=useState<Link['layout']>(initial.link!.layout??'all')
 function change(next:typeof mix,reset=false){
  model?.store.pause()
  setMix(next)
  try{
   const ml=reset?0:model?.store.get().point.ml??0
   const updated=build(next,ml)
   if(updated.a.revision!==model?.a.revision||reset)commit(updated)
   fail('')
  }catch(e){fail('参数未生效，保留上次有效结果。'+String(e))}
 }
 return <div className="science-plot linked">
 <div className="plotbar"><strong>滴定联动</strong>
 <select aria-label="切换实验" value={Object.keys(presets).find(k=>JSON.stringify(presets[k])===JSON.stringify(mix))??''} onChange={e=>{change(presets[e.target.value]!,true)}}>
 <option value="" disabled>课件投料</option>{Object.keys(presets).map(k=><option key={k}>{k}</option>)}</select>
 <details><summary>编辑投料 · 末行为滴定液</summary>
 {mix.doses.map((d,i)=><div className="plotbar" key={i}>{d.reagent}
 {(['mmol','ml'] as const).map(k=><label key={k}>{k}<input aria-label={d.reagent+k+i} type="number" min="0" step="any" value={Number.isFinite(d[k])?d[k]:''} onChange={e=>{change({...mix,doses:mix.doses.map((v,j)=>i===j?{...v,[k]:e.target.valueAsNumber}:v)})}}/></label>)}</div>)}</details></div>
 {error&&<p role="alert">{error}{model&&<button onClick={()=>{setMix(model.a.mix);fail('')}}>恢复有效投料</button>}</p>}
 {model&&<Views key={model.store.version} {...model} initial={initial} axis={axis} setAxis={setAxis} layout={layout} arrange={arrange} save={error?undefined:save}/>}
 </div>
}
function Views({a,initial,save,store,axis,setAxis,layout,arrange}:Props&{
 a:Series;store:ReturnType<typeof linkedStore>;axis:NonNullable<Link['axis']>;setAxis:(v:NonNullable<Link['axis']>)=>void
 layout:Link['layout'];arrange:(v:Link['layout'])=>void
}){
 const state=useSyncExternalStore(store.subscribe,store.get)
 const p=state.point

 const [frozen,freeze]=useState<Point>()

 const [target,query]=useState(''),[index,choose]=useState(-1)
 const [draft,edit]=useState<string>()
 const results=useMemo(()=>target?candidates(a,Number(target),index):[],[a,index,target])
 const stageFull = useStageFullscreen()
 const ref=useRef<HTMLDivElement>(null)
 function step(dir:number){store.dispatch(Math.max(0,Math.min(a.max,p.ml+dir*a.max/160)),'step')}
 return <div ref={ref} className="linked-live" data-ml={p.ml} data-ph={p.pH} data-id={p.experimentId} data-version={state.version} data-batch={p.batch} data-solves={a.solves} data-callbacks={diagnostics.callbacks} data-subs={diagnostics.subscriptions}>
 <div className="plotbar">
 <button onClick={()=>state.playing?store.pause():store.play()}>{state.playing?'暂停':'播放'}</button>
 <button onClick={()=>{freeze(undefined);edit(undefined);store.dispatch(0,'reset')}}>复位</button>
 {[-16,-1,1,16].map((d,i)=><button key={d} onClick={()=>step(d)}>{['快退','上一步','下一步','快进'][i]}</button>)}
 <button aria-pressed={!frozen} onClick={()=>freeze(frozen?undefined:p)}>{frozen?'恢复联动':'独立观察分布'}</button>
 <select aria-label="视图布局" value={layout} onChange={e=>arrange(e.target.value as Link['layout'])}>
 <option value="all">四图联动</option><option value="ph">主图</option><option value="scene">装置与粒子</option><option value="species">分布对照</option></select>
 <select aria-label="分布横轴" value={axis} onChange={e=>setAxis(e.target.value==='ph'?'ph':'volume')}><option value="ph">分布随 pH</option><option value="volume">分布随体积</option></select>
 <button ref={stageFull.control} aria-pressed={stageFull.active} onClick={()=>document.fullscreenElement?document.exitFullscreen():ref.current?.requestFullscreen()}>{stageFull.active?'退出全屏':'切换全屏'}</button>
 {save&&<PlotSync save={save} spec={{...initial,mix:a.mix,link:{revision:1,ml:p.ml,layout,axis}}} ready={!state.playing}/>}
 </div>
 <div className="plotbar"><label>滴加 <input aria-label="滴加体积" type="number" min={0} max={a.max} step="any" value={draft??fmt(p.ml)} onFocus={()=>store.pause()} onChange={e=>{
 const v=e.target.valueAsNumber;edit(e.target.value)
 if(v>=0&&v<=a.max)store.dispatch(v,'input')
 }} onBlur={()=>edit(undefined)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/> mL</label>
 <input style={{flex:1,minWidth:130}} type="range" aria-label="滴定进度" min={0} max={a.max} step="any" value={p.ml} onChange={e=>store.dispatch(+e.target.value,'input')}/>
 <b>pH {fmt(p.pH)}</b><span>播放 {fmt(state.progress*100)}% · 非实验时间</span></div>
 {draft!==undefined&&(!draft||+draft<0||+draft>a.max)&&<span role="alert">请输入 0–{a.max} mL，保持原状态</span>}
 <div className="linked-grid" data-layout={layout}>
 {(layout==='all'||layout==='scene')&&<Scene p={p} a={a}/>}
 <Curve a={a} p={p} dist={false} move={v=>store.dispatch(v,'ph')}/>
 {(layout==='all'||layout==='species')&&<Curve a={a} key={axis} ph={axis==="ph"} p={frozen??p} dist move={v=>frozen?freeze(a.at(v)):store.dispatch(v,'species')}/>}
 </div>
 {frozen&&<b>分布独立观察 · {fmt(frozen.ml)} mL，pH {fmt(frozen.pH)}，其余视图仍联动</b>}
 <div className="plotbar"><select aria-label="反查变量" value={index} onChange={e=>{choose(+e.target.value);query('')}}><option value="-1">pH 反查</option>{p.names.map((n,i)=><option value={i} key={n}>{n} 分数</option>)}</select>
 <input style={{maxWidth:144}} aria-label="目标读数" type="number" step="any" placeholder={index<0?'目标 pH':'0–1'} value={target} onChange={e=>query(e.target.value)}/>
 {target&&!results.length&&'采样范围内未找到交点'}
 {results.map(r=><button key={r.ml} onClick={()=>{freeze(undefined);store.dispatch(r.ml,'reverse')}}>{fmt(r.ml)}{r.end?'–'+fmt(r.end)+' 取左端':''} mL</button>)}
 <small>扫描区间反查，可能漏过切点</small></div>
 <details data-batch={p.batch}><summary>本机平衡 · 批次 {state.version}/{p.batch} · {labels[state.source]} · 归一残差 {p.s.residual.toExponential(2)}</summary>
 <p>{a.mix.doses.map((d,i)=>d.reagent+' '+fmt(i===a.mix.doses.length-1?d.mmol*p.ml/a.max:d.mmol)+' mmol').join(' + ')} · {fmt(p.s.volume*1000)} mL</p>
 <p>{p.s.ions.map(v=>v.name+' '+fmt(v.c)+' M').join(' · ')}</p>
 <p>电荷残差 {p.s.charge.toExponential(3)} mol/L · {p.s.provenance} {a.strong?'仅以 [H⁺] + [OH⁻] 为分母，不含其他离子。':'仅展示所选酸碱族内的分布。'}模型 v1</p>
 </details></div>
}
