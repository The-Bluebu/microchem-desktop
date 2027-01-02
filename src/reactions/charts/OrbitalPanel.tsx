import { useStageFullscreen } from '../useStageFullscreen'
import {PlotSync} from './PlotSync'
import {useEffect,useRef,useState} from 'react'
import * as mol from '3dmol'
import {createScopedViewer,releaseViewer} from '../../viewerLifetime'
import {hydrogen,ionState,ions} from './hydrogen'
import {describe,geometry,initialOrb,names,overlap,type Orb,type Field,type Kind} from './orbital'
import {structure,surface,color,plus,rho} from './orbitalDraw'
import type {Spec} from './plots'
import './orbital.css'

type Props={initial?:Orb;save?:(s:Spec)=>void;close?:()=>void}
function Slice({q,f}:{q:Orb;f:Field}){
 const canvas=useRef<HTMLCanvasElement>(null)
 const j=['yz','xz','xy'].indexOf(q.plane),axes=[0,1,2].filter(i=>i!==j)
 const k=Math.round((q.offset+1)*(f.n[j]!-1)/2)
 const analytic=hydrogen.has(q.kind)
 const width=analytic?401:f.n[axes[0]!]!,height=analytic?401:f.n[axes[1]!]!
 useEffect(()=>{
  const ctx=canvas.current?.getContext('2d')
  if(!ctx)return
  const state=analytic?ionState(q.kind,q.nuclearCharge):undefined
  const im=ctx.createImageData(width,height)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const p=[x,height-y-1];p.splice(j,0,k)
   const coord=(axis:number)=>f.origin[axis]!+f.step[axis]!*(
    axis===j?(q.offset+1)*(f.n[j]!-1)/2:p[axis]!*(f.n[axis]!-1)/(width-1))
   const wave=state?.value(coord(0),coord(1),coord(2))
   const v=wave!==undefined?(q.density?wave*wave:q.flip?-wave:wave):f.data[(p[0]!*f.n[1]!+p[1]!)*f.n[2]!+p[2]!]!
   const target=q.density||q.field==='density'?[60,97,137]:v<0?[211,139,67]:[22,107,119]
   const t=Math.sqrt(Math.abs(v)/f.max)
   im.data.set([...target.map(s=>250+(s-250)*t),255],4*(y*width+x))
  }
  ctx.putImageData(im,0,0)
 },[f,j,k,width,height,q.density,q.field,q.kind,q.nuclearCharge,q.flip,q.offset,analytic])
 return <><canvas ref={canvas} width={width} height={height} aria-label="标量场切片" style={{aspectRatio:String((width-1)*f.step[axes[0]!]!/((height-1)*f.step[axes[1]!]!))}}/>
 <small>{q.plane} 切片 · {'xyz'[j]} = {+(f.origin[j]!+(analytic?(q.offset+1)*(f.n[j]!-1)/2:k)*f.step[j]!).toPrecision(4)} a₀ · 浅色近零</small></>
}
export function OrbitalPanel({initial=initialOrb,save,close}:Props){
  const stageFull = useStageFullscreen()
 const [q,set]=useState(initial),[selected,select]=useState(''),[raw,bind]=useState(''),[err,error]=useState(''),[grid,field]=useState<{job:string;data:Field}>()
 const host=useRef<HTMLDivElement>(null),viewer=useRef<mol.GLViewer|undefined>(undefined),key=useRef(''),token=useRef(0)
 const geo=geometry(q.kind),file=q.kind==='cube',density=q.density||q.field==='density'
 const patch=(p:Partial<Orb>)=>set(old=>({...old,...p}))
 const choose=(kind:Kind)=>{token.current++;select('');field(undefined);error('');bind('');set({...initialOrb,kind,level:/^[3-8]s$/.test(kind)?.01:initialOrb.level,nuclearCharge:hydrogen.has(kind)?q.nuclearCharge:undefined,plane:/py$|dxy$|dx2-y2$/.test(kind)?'xy':kind.endsWith('dyz')?'yz':'xz',...(kind==='cube'?{field:'orbit' as const}:{})})}
 useEffect(()=>{
  const el=host.current!
  const v=createScopedViewer(()=>mol.createViewer(el,{backgroundColor:'#edf3f1',antialias:true}))
  viewer.current=v
  const r=new ResizeObserver(()=>v.resize())
  r.observe(el)
  return ()=>{r.disconnect();releaseViewer(v);viewer.current=undefined;el.replaceChildren()}
 },[])
 const job=JSON.stringify({nuclearCharge:q.nuclearCharge,kind:q.kind,level:q.level,flip:q.flip,density:q.density,field:q.field})
 const f=grid?.job===job?grid.data:undefined
 useEffect(()=>{
  if(geo||file&&!raw)return
  const w=new Worker(new URL('./orbitalWorker.ts',import.meta.url),{type:'module'})
  let active=true
  const t=setTimeout(()=>w.postMessage({q:{...initialOrb,...JSON.parse(job)},text:raw}),90)
  w.onmessage=e=>{if(active){error(e.data.error??'');field(e.data.result?{job,data:e.data.result}:undefined);w.terminate()}}
  w.onerror=()=>{if(active){error('场计算未完成');field(undefined)}}
  return ()=>{active=false;clearTimeout(t);w.terminate()}
 },[job,raw,file,geo])
 function reset(){
  const v=viewer.current
  if(!v)return
  v.setView([0,0,0,0,0,0,0,1])
  v.zoomTo()
  if(geo)v.zoom(q.kind==='glycine'?1.12:1.76)
  else if(f){
   const span=f.step[0]!*(f.n[0]!-1)
   v.zoom(file?1:.88*Math.max(1,Math.min(25,6/span)))
  }
  const tilt=/dyz$|pz$|dz2$|dxz$/.test(q.kind)||overlap(q.kind)
  v.rotate(geo?26:q.kind.endsWith('dyz')?70:18,'y');v.rotate(geo?-18:tilt&&!q.kind.endsWith('dyz')?65:20,'x');v.render()
 }
 const resetRef=useRef(reset)
 resetRef.current=reset
 const drawing=JSON.stringify({kind:q.kind,opacity:q.opacity,legend:q.legend,nodes:q.nodes,domains:q.domains,pairs:q.pairs,plane:q.plane,offset:q.offset})
 useEffect(()=>{
  const v=viewer.current!
  if(!geo&&!f&&grid&&!err)return
  const camera=v.getView()
  v.removeAllShapes();v.removeAllLabels()
  try{
   const config={...initialOrb,...JSON.parse(job),...JSON.parse(drawing)}
   if(geo)structure(v,config,select,selected)
   else if(f)surface(v,config,f,select)
   else {v.render();return}
   const identity=config.kind+':'+(config.nuclearCharge??1)+':'+(f?.step[0]??0)
   if(key.current!==identity){key.current=identity;resetRef.current()}
   else v.setView(camera).render()
  }catch(e){error(String(e))}
 },[f,drawing,geo,job,selected,grid,err])
 async function load(file:File){
  const n=++token.current
  try{
   if(file.size>8388608)throw Error('文件超过 8 MiB')
   const bytes=await file.arrayBuffer()
   const digest=await crypto.subtle.digest('SHA-256',bytes)
   const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
   if(n!==token.current)return
   if(q.hash&&hash!==q.hash)throw Error('文件指纹不匹配。要载入不同来源请先解除绑定。')
   const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
   if(!text.trim())throw Error('空文件')
   key.current='';bind(text);patch({hash});error('')
  }catch(e){if(n===token.current)error(String(e))}
 }
 function toggle(k:'domains'|'pairs'|'legend'|'nodes'|'flip'|'density',label:string){
  return <label><input type="checkbox" checked={q[k]} onChange={()=>patch({[k]:!q[k]})}/>{label}</label>
 }
 const kinds=Object.keys(names) as Kind[]
 const elements=geo?({NH3:['N','H'],H2O:['O','H'],glycine:['C','N','O','H'],methanol:['C','H','O']} as Record<string,string[]>)[q.kind]!:Array.from(new Set(f?.atoms.map(a=>a.el)))
 const pick=<select aria-label="选择轨道或结构" value={q.kind} onChange={e=>choose(e.target.value as Kind)}>{Array.from({length:9},(_,n)=><optgroup key={n} label={n?'n = '+n:'其他模型'}>{kinds.filter(k=>(hydrogen.get(k)?.n??0)===n).map(k=><option key={k} value={k}>{names[k]}</option>)}</optgroup>)}</select>
 const [spin,play]=useState(false)
 useEffect(()=>{const v=viewer.current!;v.spin(spin?'y':false,.35);return ()=>{v.spin(false)}},[spin])
 return <div className={'orb-lab'+(close?' course':'')}>
 <header>{close&&<button onClick={close}>← 返回课程</button>}<strong>电子结构与轨道</strong>{pick}
 {hydrogen.has(q.kind)&&<select aria-label="单电子体系" value={q.nuclearCharge??1} onChange={e=>{select('');patch({nuclearCharge:Number(e.target.value)})}}>
 {ions.map((ion,i)=><option key={ion} value={i+1}>{ion} · Z={i+1}</option>)}</select>}
 {toggle('legend','图例')}{save&&<PlotSync save={save} spec={{model:'orbital',id:'plot-main',version:1,orb:q}} ready={!file || !!f && !err}/>}
 <button ref={stageFull.control} aria-pressed={stageFull.active} onClick={e=>document.fullscreenElement?document.exitFullscreen():e.currentTarget.closest('.orb-lab')?.requestFullscreen()}>{stageFull.active?'退出全屏':'全屏'}</button></header>
 {close&&<nav>{kinds.filter(k=>!/^\d/.test(k)||k===q.kind||/^(1s|2s|2px|2py|2pz|3d)/.test(k)).map(k=><button key={k} aria-pressed={q.kind===k} onClick={()=>choose(k)}>{names[k]}</button>)}</nav>}
 <div className="orb-stage" ref={host} tabIndex={0} aria-label="三维科学画布" onPointerDown={()=>play(false)} onKeyDown={e=>{
 const v=viewer.current!
 if(e.key.startsWith('Arrow'))v.rotate(['ArrowRight','ArrowUp'].includes(e.key)?10:-10,['ArrowLeft','ArrowRight'].includes(e.key)?'y':'x')
 else if(e.key==='+'||e.key==='-')v.zoom(e.key==='+'?1.1:1/1.1)
 else if(e.key.toLowerCase()==='r')reset()
 else return
 e.preventDefault();play(false)
 }}/>
 <aside><p>{describe(q)}</p>
 {q.legend&&<div className="orb-key">{elements.map(e=><b key={e}><i style={{background:color(e)}}/>{e}</b>)}
 {!geo&&(density?<b style={{color:rho}}>{overlap(q.kind)?"平方场":"电子密度"} · 切片深色较高</b>:<><b style={{color:plus}}>＋ 正相</b><b style={{color:'#91501d'}}>− 负相</b><small>相位不是电荷，整体反号不改变密度。</small></>)}</div>}
 {file&&<>
 <select aria-label="文件字段" value={q.field} onChange={e=>{choose('cube');patch({field:e.target.value as Orb['field']})}}><option value="orbit">轨道振幅</option><option value="density">电子密度</option></select>
 <p>第二行须含 BOHR 和 {q.field==='density'?'DENSITY':'ORBITAL'}。正交单场，最多 30 万体素。</p>
 <input type="file" aria-label="绑定 CUBE" accept=".cube,.cub" onChange={e=>{const file=e.target.files?.[0];if(file)void load(file);e.target.value=''}}/>
 <small>课件只保存指纹和显示参数，重开需原文件。</small>{q.hash&&<><small>{raw?'SHA-256':'缺少原文件，请重新绑定'} · {q.hash}</small><button onClick={()=>choose('cube')}>解除绑定</button></>}</>}
 {err&&<p role="alert">{err}</p>}
 {!geo&&!f&&!err&&(!file||raw)&&<small role="status">计算网格中…</small>}
 {geo?<>{q.kind!=='glycine'&&<div>{toggle('domains','电子域')}{toggle('pairs','孤电子对')}</div>}
 <small>几何示意，未加载分子轨道。{q.kind!=='glycine'&&'橙色双点表示孤电子对，采用近似四面体方向。'}</small></>:<>
 {q.field!=='density'&&<div>{toggle('density','显示 ψ²')}{!q.density&&toggle('flip','整体反号')}</div>}
 {/^[3-8]/.test(q.kind)&&<small>s 轨道按阈值自动取景。三维网格可能漏显内层，节点请看解析切片和径向图。f 及以上后缀 c/s 为余弦/正弦，数字为 |m|。</small>}
 {toggle('nodes','坐标与截面框')}
 <Radial kind={q.kind} Z={q.nuclearCharge??1}/>
 {f&&<><Slice q={q} f={f}/>
 <select aria-label="切面" value={q.plane} onChange={e=>patch({plane:e.target.value as Orb['plane']})}>{['xy','xz','yz'].map(p=><option key={p}>{p}</option>)}</select>
 <input aria-label="切面位置" type="range" min="-1" max="1" step=".01" value={q.offset} onChange={e=>patch({offset:+e.target.value})}/>
 <small>等值 {+f.level.toPrecision(4)} {overlap(q.kind)?'相对单位':density?'e/a₀³':'a₀⁻³ᐟ²'} · {f.n.join(' × ')}</small>
 {f.edge&&<p>等值面触及边界，可能截断。</p>}
 {!density&&(!f.positive||!f.negative)&&<small>当前阈值仅见单相。</small>}</>}
 </>}
 {selected&&<small>已选择 {selected}</small>}
 <small>拖动旋转 · 滚轮缩放 · 方向键 / ± / R</small>
 </aside>
 <footer><button onClick={()=>play(!spin)}>{spin?'暂停':'旋转'}</button>
 <button onClick={()=>viewer.current?.zoom(.85)}>−</button><button onClick={()=>viewer.current?.zoom(1.16)}>＋</button>
 <button onClick={()=>{play(false);reset()}}>复位</button>
 {!geo&&<><label>阈值 {Math.round(q.level*100)}%<input type="range" aria-label="等值阈值" min=".01" max=".95" step=".01" value={q.level} onChange={e=>patch({level:+e.target.value})}/></label>
 <label>不透明度<input aria-label="不透明度" type="range" min=".15" max="1" step=".05" value={q.opacity} onChange={e=>patch({opacity:+e.target.value})}/></label></>}</footer>
 </div>
}

function Radial({kind,Z}:{kind:Kind;Z:number}){
 if(!hydrogen.has(kind))return null
 const state=ionState(kind,Z)
 const {nodes,limit,probability}=state
 const samples=Array.from({length:601},(_,i)=>probability(i*limit/600))
 const peak=Math.max(...samples)
 return <div style={{display:'grid',gap:4,width:'100%'}}>
 <small>径向概率分布 r²|R|² · 相对峰值</small>
 <svg role="img" aria-label="径向概率分布，虚线标记径向节点" viewBox="0 0 300 70" width="100%">
 {nodes.map(r=><path key={r} d={`M${300*r/limit} 0v67`} stroke="#aa6334" strokeDasharray="3 3"/>)}
 <polyline fill="none" stroke="#266d61" strokeWidth="1.8" points={samples.map((v,i)=>i/2+','+(66-62*v/peak)).join(' ')}/>
 </svg>
 <small>0 — {+limit.toPrecision(5)} a₀ {nodes.length>0&&' · 节点 '+nodes.map(r=>r.toFixed(2)).join('、')+' a₀'}</small>
 </div>
}
