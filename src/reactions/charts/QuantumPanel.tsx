import {PlotSync} from './PlotSync'
import {useEffect,useMemo,useRef,useState} from 'react'
import * as mol from '3dmol'
import {createScopedViewer,releaseViewer} from '../../viewerLifetime'
import {compute,key,quantum,receipt,seed,type Q,type Result} from './quantum'
import type {Spec} from './plots'
import './quantum.css'

const views={esp:'静电势',density:'电子密度',pair:'前线对照',HOMO:'HOMO',LUMO:'LUMO',slice:'密度切片',difference:'差分切片'}
const xyz=([x,y,z]:number[])=>({x:x!,y:y!,z:z!})
const vec=(a:number[])=>a.map(x=>x.toFixed(3)).join('  ')
const factor=(q:Q)=>q.unit==='V'?27.211386:1
const fmt=(n:number,q:Q)=>(n*factor(q)).toFixed(4)+(q.unit==='V'?' V':' a.u.')
function shade(v:number){
 const t=Math.min(1,Math.abs(v)),end=v<0?[207,46,58]:[39,97,201]
 return end.reduce((n,x)=>256*n+Math.round(248+(x-248)*t),0)
}
type Pool=Set<mol.GLViewer>
const syncing=new WeakSet<Pool>()
function frame(v:mol.GLViewer,r:Result){
 v.zoomTo()
 const radius=Math.max(...r.pos.map(a=>Math.hypot(...a)))
 v.zoom(Math.min(1.98,5.3/(radius+1.8)))
}
function formula(s:string){return s.replace(/[0-9]/g,n=>'₀₁₂₃₄₅₆₇₈₉'[+n]!)}
function Slice({r,diff}:{r:Result;diff:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null),[tip,set]=useState('')
 const data=diff?r.delta:r.rho
 useEffect(()=>{
  if(!data)return
  const ctx=canvas.current!.getContext('2d')!
  data.forEach((row,j)=>row.forEach((v,i)=>{
   ctx.fillStyle='#'+shade(diff?v/.04:Math.log1p(100*Math.max(v,0))/Math.log(101)).toString(16).padStart(6,'0')
   ctx.fillRect(i,data.length-j-1,1,1)
  }))
 },[data,diff])
 if(!data)return <p>离子不提供中性参考差分</p>
 return <><canvas className="qm-slice" ref={canvas} width={data[0]!.length} height={data.length} onMouseMove={e=>{
  const b=e.currentTarget.getBoundingClientRect(),i=Math.floor((e.clientX-b.left)/b.width*data[0]!.length),j=data.length-1-Math.floor((e.clientY-b.top)/b.height*data.length)
  const v=data[j]?.[i]
  if(v!==undefined)set(vec([r.origin[0]!+i*r.step*.529177,r.origin[1]!+j*r.step*.529177,r.plane])+' Å · '+v.toPrecision(5)+' e/a₀³')
 }}/><small>{tip||'移动查看网格点 · z = '+r.plane.toFixed(3)+' Å'}</small>
 <p>{diff?'总密度 − 同位置中性原子初猜密度 · 红减蓝增 ±0.04':'总电子密度 · 对数着色 0–1'} e/a₀³，超限同色</p></>
}
function Model({r,q,pool,mo}:{r:Result;q:Q;pool:Pool;mo?:Result['levels'][number]}){
 const host=useRef<HTMLDivElement>(null),tip=useRef<HTMLElement>(null),viewer=useRef<mol.GLViewer|null>(null)
 const [marks,toggle]=useState(false)
 const extrema=useMemo(()=>[r.esp.indexOf(Math.min(...r.esp)),r.esp.indexOf(Math.max(...r.esp))],[r])
 useEffect(()=>{
  const el=host.current!
  const v=createScopedViewer(()=>mol.createViewer(el,{backgroundColor:'#f3f7f6',antialias:true}))
  viewer.current=v
  pool.add(v)
  const peer=Array.from(pool).find(w=>w!==v)
  if(peer)v.setView([...v.getView().slice(0,4),...peer.getView().slice(4)],true)
  v.setViewChangeCallback(()=>{
   if(syncing.has(pool))return
   syncing.add(pool)
   try{for(const other of pool)if(other!==v)other.setView([...other.getView().slice(0,4),...v.getView().slice(4)],true)}finally{syncing.delete(pool)}
  })
  const observer=new ResizeObserver(()=>v.resize())
  observer.observe(el)
  return ()=>{observer.disconnect();pool.delete(v);releaseViewer(v);el.replaceChildren();viewer.current=null}
 },[pool])
 useEffect(()=>{
  const v=viewer.current!,old=v.getView()
  const keep=v.getModel()!=null
  v.clear()
  v.addModel(r.atoms.length+'\n\n'+r.pos.map((p,i)=>r.atoms[i]+' '+p.join(' ')).join('\n'),'xyz')
  v.setStyle({},{stick:{radius:.095},sphere:{scale:.21}})
  const vertices=r.shell.v.map(xyz)
  if(mo){
   r.mos[mo.mesh]?.forEach((mesh,i)=>{if(mesh.v.length)v.addCustom({vertexArr:mesh.v.map(xyz),faceArr:mesh.f,color:i?'#db813e':'#267b91',opacity:q.opacity})})
  }else{
   v.addCustom({vertexArr:vertices,faceArr:r.shell.f,color:q.view==='esp'?r.esp.map(x=>shade(x/q.range)):'#5ca998',opacity:q.opacity})
   if(marks&&q.view==='esp')for(const i of extrema)v.addLabel(fmt(r.esp[i]!,q),{position:vertices[i],fontSize:12,backgroundColor:'#234a42'})
  }
  if(keep)v.setView(old)
  else frame(v,r)
  v.render()
  const el=host.current!
  let last=0
  const move=(e:MouseEvent)=>{
   if(e.buttons||mo||q.view!=='esp'||performance.now()-last<80)return
   last=performance.now()
   const projected=v.modelToScreen(vertices) as {x:number;y:number}[]
   let best=144,hit=-1
   projected.forEach(({x,y},i)=>{const d=(x-e.pageX)**2+(y-e.pageY)**2;if(d<best){hit=i;best=d}})
   tip.current!.textContent=hit<0?'悬停查询投影最近的表面采样点':fmt(r.esp[hit]!,q)+' · '+vec(r.shell.v[hit]!)+' Å'
  }
  el.addEventListener('mousemove',move)
  return ()=>el.removeEventListener('mousemove',move)
 },[r,q,mo,marks,extrema])
 return <><div className="qm-host" ref={host} tabIndex={0} aria-label="三维分子，方向键旋转" onKeyDown={e=>{
  if(e.key.startsWith('Arrow')){e.preventDefault();viewer.current?.rotate(['ArrowLeft','ArrowDown'].includes(e.key)?-12:12,['ArrowLeft','ArrowRight'].includes(e.key)?'y':'x')}
 }}/>
 <small ref={tip} key={q.view}>{mo?'蓝绿正相 · 橙负相 · ±0.045 a₀⁻³ᐟ²':q.view==='esp'?'悬停查询投影最近的表面采样点':'等密度面 0.001 e/a₀³'}</small>
 {q.view==='esp'&&<button aria-pressed={marks} onClick={()=>toggle(!marks)}>表面极值 {extrema.map(i=>fmt(r.esp[i]!,q)).join(' / ')}</button>}</>
}
function Character({mo,r}:{mo:Result['levels'][number];r:Result}){
 const pair=mo.overlap?.[0]
 const symmetry=(mo.parity??0)<-.95?'分子平面反射变号 · π 型候选':(mo.half??0)<-.95&&Math.abs(mo.quarter??1)<.05?'绕轴半周变号 · π 型候选':(mo.quarter??0)>.95&&(mo.half??0)>.95?'绕轴旋转保持 · σ 型候选':'对称性未分类'
 return <div><p>{mo.ev.toFixed(3)} eV · 占据 {mo.occ} · {symmetry}</p>
 {pair&&Math.abs(pair[2]!)>.02&&<p>{r.atoms[pair[0]!-1]}{pair[0]}–{r.atoms[pair[1]!-1]}{pair[1]} · 单轨道重叠布居 {pair[2]!.toFixed(3)} · 局部{pair[2]!>0?'成键':'反键'}倾向</p>}
 <details><summary>逐键依据</summary>按每电子 2 cᵀₐ Sₐᵦ cᵦ 计算，依赖基组。上方仅提示绝对值最大的原子对，虚轨道不计入基态键级。简并子空间内轨道可混合。
 {mo.overlap?.map(([i,j,x])=><div key={i+'-'+j}>{i}–{j} {x!.toFixed(4)}</div>)}</details></div>
}
function Evidence({r}:{r:Result}){
 return <details><summary>计算依据与原子数据</summary>
 <p>PySCF {r.engine} · {r.method}/{r.basis} · {r.nao} 个基函数 · {r.cycles} 轮收敛 · {r.energy.toFixed(8)} Eh · ⟨S²⟩ {r.s2.toFixed(4)}</p>
 {r.xtb!=null&&<p>独立半经验对照 · GFN2-xTB 6.8.0 · 同几何单点 {r.xtb.toFixed(7)} Eh。不同方法的绝对能量不可直接相减。曲面使用 PySCF 密度。</p>}
 <p>RDKit {r.rdkit} · ETKDGv3 / {r.geometry} · {r.identity} · 电荷 {r.charge} · 多重度 {r.spin} · 偶极向量 {vec(r.dip)} D（负指向正，离子依赖原点）</p>
 <p>气相单构象 · 初始能量 {r.before.toFixed(8)} Eh · 网格 {r.shape.join(' × ')} · 步长 {r.step} a₀ · {r.seconds.toFixed(2)} s · 峰值 {(r.memory/1048576).toFixed()} MiB</p>
 <p>原子 · Mulliken 电荷 | 起始 → 计算坐标 / Å</p>
 {r.atoms.map((a,i)=><div key={i}>{a}{i+1} · {r.charges[i]!.toFixed(3)} | {vec(r.initial[i]!)} → {vec(r.pos[i]!)}</div>)}
 <p>表面最小 / 最大势位置（Å）{[Math.min(...r.esp),Math.max(...r.esp)].map(x=>vec(r.shell.v[r.esp.indexOf(x)]!)).join(' / ')}</p>
 {r.orders.length>0&&<p>Mayer 键级 · {r.orders.map(([i,j,x])=>i+'–'+j+' '+x!.toFixed(2)).join(' · ')}</p>}
 <p>部分电荷和键级依赖模型及基组。优化不证明全局最低能。重算核对（坐标、能量、偶极等）{r.fingerprint} · 结果 SHA-256 {r.digest} · 组件 {r.worker}</p>
 </details>
}
export function QuantumPanel({initial,save}:{initial:Q;save?:(s:Spec)=>void}){
 const [loaded]=useState(initial)
 const [q,set]=useState(initial),[form,edit]=useState(initial),[data,show]=useState<Result[]>([]),[status,tell]=useState(''),[busy,wait]=useState(false)
 const run=useRef<AbortController|null>(null),pool=useRef<Pool>(new Set())
 const patch=(changes:Partial<Q>)=>set(v=>({...v,...changes}))
 async function submit(input:Q){
  run.current?.abort()
  const job=run.current=new AbortController()
  wait(true)
  try{
   const parsed=quantum.safeParse(input)
   if(!parsed.success)throw Error('请核对 SMILES、电荷和多重度')
   const result=await compute(parsed.data,job.signal,i=>tell('本机求解 '+i+' / '+input.molecules.length+' · 构象、自洽场及空间网格'))
   if(job.signal.aborted)return
   const receipts=result.map(receipt)
   tell(input.receipts&&JSON.stringify(input.receipts)!==JSON.stringify(receipts)?'本次重算指纹不同，请重新核验。':'')
   show(result);set({...parsed.data,receipts})
  }catch(e){if(!job.signal.aborted)tell((e as Error).message)}
  finally{if(run.current===job)wait(false)}
 }
 useEffect(()=>{if(loaded.receipts)void submit(loaded);return ()=>run.current?.abort()},[loaded])
 const orbit=['HOMO','LUMO','pair'].includes(q.view)
 const panels=data.flatMap(r=>(q.view==='pair'?['HOMO','LUMO']:[q.view]).map(view=>({r,view,mo:orbit?r.levels.find(l=>l.channel===q.channel&&(q.index&&q.view!=='pair'?l.index===q.index:l.tag===view)):undefined})))
 return <section className="qm">
 <div className="qm-heading"><b>量子化学</b><span>分子静电势与电子结构</span></div>
 <form onSubmit={e=>{e.preventDefault();void submit({...form,view:q.view,range:q.range,unit:q.unit,opacity:q.opacity,index:undefined,channel:0,receipts:undefined})}}>
 {form.molecules.map((m,i)=><div key={i}>
 <label>SMILES <input aria-label={'分子 '+(i+1)} value={m.smiles} onChange={e=>edit({...form,molecules:form.molecules.map((x,j)=>i===j?{...x,smiles:e.target.value}:x)})}/></label>
 {(['charge','spin'] as const).map(k=><label key={k}>{k==='charge'?'电荷':'多重度'} <select aria-label={(k==='charge'?'电荷':'多重度')+' '+(i+1)} value={m[k]} onChange={e=>edit({...form,molecules:form.molecules.map((x,j)=>i===j?{...x,[k]:Number(e.target.value)}:x)})}>{(k==='charge'?[-2,-1,0,1,2]:[1,2,3]).map(n=><option key={n}>{n}</option>)}</select></label>)}
 {i>0&&<button type="button" onClick={()=>edit({...form,molecules:form.molecules.filter((_,j)=>j!==i)})}>移除</button>}
 </div>)}
 {form.molecules.length<3&&<button type="button" onClick={()=>edit({...form,molecules:[...form.molecules,{...seed.molecules[0]!,smiles:''}]})}>＋ 对照</button>}
 <select aria-label="量化方法" value={form.level} onChange={e=>edit({...form,level:e.target.value as Q['level']})}><option value="quick">快速 · HF / STO-3G</option><option value="standard">标准 · HF / 6-31G*</option><option value="fine">精细 · PBE0 / def2-SVP</option></select>
 <label><input type="checkbox" checked={form.opt} onChange={e=>edit({...form,opt:e.target.checked})}/> 量化优化</label>
 <button disabled={busy} className="qm-run">本机计算</button>
 {busy&&<button type="button" onClick={()=>{run.current?.abort();wait(false);tell('已取消')}}>取消计算</button>}
 </form>
 {status&&<p role="status">{status}</p>}
 {!data.length?<p>输入单个分子的 SMILES，核对质子化形式、电荷与多重度。高自旋须显式写出自由基并启用优化。最多三组对照。</p>:<>
 {key(form)!==key(q)&&<p>输入已改动，下方仍是上次计算。</p>}
 <div className="qm-bar">{Object.entries(views).map(([v,title])=><button key={v} aria-pressed={q.view===v&&!q.index} disabled={v==='difference'&&data.some(r=>!r.delta)} onClick={()=>patch({view:v as Q['view'],index:undefined,channel:0})}>{title}</button>)}
 <button onClick={()=>Array.from(pool.current).forEach((v,i)=>{v.setView([0,0,0,0,0,0,0,1]);frame(v,panels[i]!.r);v.render()})}>复位</button>
 {save&&<PlotSync save={save} spec={{model:'quantum',quantum:q,id:'plot-main',version:1}}/>}</div>
 {q.view==='esp'&&<div className="qm-bar"><span>负 {fmt(-q.range,q)}</span><i>0</i><span>正 +{fmt(q.range,q)}</span><input type="range" aria-label="共同色标" min=".005" max=".5" step=".005" value={q.range} onChange={e=>patch({range:+e.target.value})}/><button onClick={()=>patch({unit:q.unit==='au'?'V':'au'})}>切换单位</button><small>ρ = 0.001 e/a₀³ · 超限同色</small></div>}
 <div className="qm-grid">{panels.map(({r,view,mo},i)=><article key={i+r.identity}>
 <header><b>{formula(r.formula)} · {mo?(mo.channel?'β ':'α ')+mo.index+' '+mo.tag:r.identity}</b><span>|μ| {Math.hypot(...r.dip).toFixed(4)} D {r.charge?'· 依赖原点':''}</span></header>
 {view==='slice'||view==='difference'?<Slice r={r} diff={view==='difference'}/>:orbit&&(!mo||mo.mesh<0)?<p>此通道或轨道不在已计算的展示范围内</p>:<Model r={r} q={q} pool={pool.current} mo={mo}/>}
 <small>{r.method} / {r.basis} · SCF 已收敛 {r.spin>1?' · 指定高自旋态 · ⟨S²⟩ '+r.s2.toFixed(3):''}</small>
 {mo&&<Character mo={mo} r={r}/>}
 </article>)}</div>
 <div className="qm-bar"><label>不透明度 <input type="range" min=".15" max="1" step=".05" value={q.opacity} onChange={e=>patch({opacity:+e.target.value})}/></label>拖动同步旋转 · 滚轮缩放 · 方向键旋转</div>
 {data.map((r,i)=><div key={i}><details open={orbit}><summary>{formula(r.formula)} · 轨道能级与占据</summary>
 {Array.from({length:r.spin>1?2:1},(_,ch)=>{
 const ls=r.levels.filter(l=>l.channel===ch),h=ls.find(l=>l.tag==='HOMO'),l=ls.find(l=>l.tag==='LUMO')
 return <div key={ch}><p>{ch?'β':'α'} {h&&l?'前线能隙 '+(l.ev-h.ev).toFixed(3)+' eV · 非实验光学带隙':''}</p>
 <div className="qm-levels">{ls.filter(a=>a.mesh>=0).map(a=><button disabled={data.length>1} title={data.length>1?'单分子视图可选择具体能级':'查看此轨道'} key={a.index} aria-pressed={panels.some(p=>p.mo===a)} onClick={()=>patch({view:a.occ?'HOMO':'LUMO',channel:ch,index:a.index})}><strong>{a.index} {a.tag} {a.occ===2?'↑↓':a.occ?ch?'↓':'↑':'空'}</strong><span style={{width:(10+85*(a.ev-ls[0]!.ev)/Math.max(.01,ls.at(-1)!.ev-ls[0]!.ev))+'%'}}/>{a.ev.toFixed(3)} eV</button>)}</div>
 {data.length>1&&<small>不同分子的编号不可直接对应，请保留单个分子后选择其他轨道。</small>}<details><summary>全部能级 / eV</summary>{ls.map(a=>a.index+' ('+a.occ+') '+a.ev.toFixed(3)).join(' ')}</details></div>
 })}</details><Evidence r={r}/></div>)}
 <p>偶极矩是矢量和，局部静电势不均匀也可伴随接近零的总偶极矩。氢键位点还须核对供受体与几何条件。气相单构象计算。势由原子核和总电子密度共同决定，不能仅凭颜色判定成键或氢键。轨道颜色表示相位。课件保存参数与指纹，重启后本机重算。</p>
 </>}
 </section>
}
