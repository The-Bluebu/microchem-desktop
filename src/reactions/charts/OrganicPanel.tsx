import {PlotSync} from './PlotSync'
import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import * as mol from '3dmol'
import {createScopedViewer,releaseViewer} from '../../viewerLifetime'
import type {KetcherPanelHandle} from '../../components/KetcherPanel'
import {routeSteps} from '../expansion/organic-route/organicRouteModel'
import {Candidates,Compare} from './Candidates'
import {inferOrganic,startOrg,type Organic,type OrganicResult} from './organic'
import type {Spec} from './plots'
import './organic.css'

const Editor=lazy(()=>import('../../components/KetcherPanel'))
const Paths=lazy(()=>import('../expansion/organic-pathways/OrganicPathwaysWorkbench'))
import {diagramUrl} from './organic'
const rotating=new WeakSet<Set<mol.GLViewer>>()
export function Spatial({sdf,ids,pool}:{sdf:string;ids:number[];pool?:Set<mol.GLViewer>}){
 const host=useRef<HTMLDivElement>(null),v=useRef<mol.GLViewer|undefined>(undefined)
 useEffect(()=>{
  const el=host.current!
  const viewer=createScopedViewer(()=>mol.createViewer(el,{backgroundColor:'#edf4f1',antialias:true}))
  v.current=viewer
  if(pool){
   pool.add(viewer)
   viewer.setViewChangeCallback(()=>{
    if(rotating.has(pool))return
    rotating.add(pool)
    try{pool.forEach(other=>{if(other!==viewer)other.setView([...other.getView().slice(0,4),...viewer.getView().slice(4)],true)})}
    finally{rotating.delete(pool)}
   })
  }
  const obs=new ResizeObserver(()=>viewer.resize())
  obs.observe(el)
  return ()=>{pool?.delete(viewer);obs.disconnect();releaseViewer(viewer);el.replaceChildren()}
 },[pool])
 const previous=useRef('')
 const key=ids.join(',')
 useEffect(()=>{
  const viewer=v.current!
  const camera=viewer.getView()
  viewer.removeAllModels();viewer.removeAllLabels();viewer.removeAllShapes()
  const mesh=viewer.addModel(sdf,'sdf')
  mesh.setStyle({},{stick:{radius:.11},sphere:{scale:.23}})
  if(key)for(const n of key.split(',').map(Number)){
   const a=mesh.selectedAtoms({index:n-1})[0]
   if(!a||a.x===undefined||a.y===undefined||a.z===undefined)continue
   mesh.setStyle({index:n-1},{stick:{radius:.15},sphere:{scale:.34}})
   viewer.addSphere({center:{x:a.x,y:a.y,z:a.z},radius:.75,color:'#52b696',opacity:.25})
  }
  if(previous.current!==sdf){
   viewer.setView([0,0,0,0,0,0,0,1])
   viewer.zoomTo();viewer.zoom(mesh.selectedAtoms({}).length<14?1.91:1.32)
   viewer.rotate(-14,'y');viewer.rotate(22,'x');previous.current=sdf
  }
  else viewer.setView(camera)
  viewer.render()
 },[sdf,key])
 return <div ref={host} className="org-space" tabIndex={0} aria-label="三维构象" onKeyDown={e=>{
 if(e.key.startsWith('Arrow')){e.preventDefault();v.current?.rotate(['ArrowRight','ArrowUp'].includes(e.key)?10:-10,['ArrowLeft','ArrowRight'].includes(e.key)?'y':'x')}
 if(e.key.toLowerCase()==='r'){v.current?.setView([0,0,0,0,0,0,0,1]);v.current?.zoomTo()}
 if(e.key==='+'||e.key==='-')v.current?.zoom(e.key==='+'?1.12:1/1.12)
 }}/>
}
export function OrganicPanel({initial=startOrg,save,close}:{initial?:Organic;save?:(s:Spec)=>void;close?:()=>void}){
 const [q,set]=useState(initial),[history,remember]=useState<Organic[]>([])
 const [text,type]=useState(q.text),[mode,change]=useState(q.mode),[drawing,draw]=useState(false)
 const [resolved,result]=useState<{request:string;value:OrganicResult}>(),[issue,report]=useState(''),[editorError,warn]=useState('')
 const editor=useRef<KetcherPanelHandle>(null)
 function apply(p:Partial<Organic>){
  point(-1);pair('')
  remember(h=>[...h.slice(-19),q])
  const next={...q,...p}
  set(next);type(next.text);change(next.mode);draw(false);warn('')
 }
 const request=JSON.stringify({...q,hit:0,frame:0})
 const r=resolved?.request===request?resolved.value:undefined
 useEffect(()=>{
  const control=new AbortController()
  active.current=control
  result(undefined);report('')
  if(JSON.parse(request).mode==='paths')return
  const t=setTimeout(()=>inferOrganic(JSON.parse(request),control.signal).then(x=>{if(!control.signal.aborted)result({request,value:x})}).catch(e=>{if(!control.signal.aborted)report(e.message)}),80)
  return ()=>{clearTimeout(t);control.abort()}
 },[request])
 const hit=r?.hits?.[q.hit],frame=r?.frames?.[q.frame],reaction=r?.reaction
 const [site,point]=useState(-1)
 const [kind,scope]=useState<'smiles'|'ez'|'rs'>('smiles')
 const [against,pair]=useState('')
 const active=useRef<AbortController|null>(null)
 const run=(s:string,m:Organic['mode'])=>apply({...startOrg,filters:undefined,ratio:undefined,product:undefined,candidate:undefined,compare:undefined,mode:m,text:m==='formula'?s.normalize('NFKC').trim():s})
 return <section className="org-lab">
 <header>{close&&<button onClick={close}>← 返回课程</button>}<strong>有机结构推断</strong>
 <select aria-label="分析方式" value={mode} onChange={e=>{change(e.target.value as Organic['mode']);type('')}}>
 <option value="structure">结构识别</option><option value="formula">分子式推断</option><option value="addition">{routeSteps.bromination.title}</option><option value="rxn">RXN 端点</option><option value="paths">取代与消去</option></select>
 {mode!=='paths'&&<input aria-label="结构输入" value={text.includes('\n')?'':text} maxLength={24000} onChange={e=>type(e.target.value)} placeholder={text.includes('\n')?'已载入二维画稿 · 输入新结构可替换':mode==='formula'?'C3H8O':mode==='rxn'?'请用二维绘制导入':'SMILES，如 CC=CC'} onKeyDown={e=>{if(e.key==='Enter'&&text.trim())run(text,mode)}}/>}
 <button className="org-primary" disabled={mode!=='paths'&&!text.trim()} onClick={()=>run(text||'paths',mode)}>分析</button>
 <button onClick={()=>draw(!drawing)}>{drawing?'关闭编辑':'二维绘制'}</button>
 <button disabled={!history.length} onClick={()=>{const prev=history.at(-1)!;point(-1);pair('');set(prev);change(prev.mode);type(prev.text);remember(history.slice(0,-1));draw(false)}}>撤销分支</button>
 {save&&<PlotSync save={save} spec={{model:'organic',id:'plot-main',version:1,org:q}} ready={!!r && !issue && q.text.length<=3000}/>}</header>
 {drawing&&<div className="org-editor"><div>
 <button onClick={async()=>{try{await editor.current!.setStructure(text);warn('')}catch{warn('暂不能载入，请检查结构并等待编辑器初始化')}}}>载入输入</button>
 <button onClick={async()=>{try{const rx=mode==='rxn';run(await (rx?editor.current!.getReaction():editor.current!.getMolfile()),rx?'rxn':mode==='addition'?'addition':'structure')}catch{warn('请检查分子或反应箭头及映射，等待初始化完成')}}}>分析画稿</button> {editorError}</div>
 <Suspense fallback="载入二维编辑器…"><Editor advanced ref={editor}/></Suspense></div>}
 {!drawing&&(issue?<p role="alert">{issue}</p>:q.mode==='paths'?<Suspense fallback="加载课程…"><Paths/></Suspense>:!r?<p role="status">本机核对结构与立体化学… <button onClick={()=>{active.current?.abort();report('已取消，未使用迟到结果')}}>取消任务</button></p>:reaction?<article>
 <h3>反应端点 · 原子映射号</h3><p>{reaction.before}</p>↓<p>{reaction.after}</p>
 <h4>键级变化 · 0 表示无键</h4>{reaction.changes.map(x=><p key={x}>{x}</p>)}<p>{reaction.limit}</p></article>:
 <><p className="org-summary" aria-live="polite">{r.smiles&&<strong>{r.formula.replace(/\d/g,d=>'₀₁₂₃₄₅₆₇₈₉'[+d]!)}</strong>} {r.rows.length>0&&r.summary}</p>
 {r.catalog&&<Candidates data={r.catalog} q={q} apply={apply}/>}
 {r.smiles&&(against||q.compare!==undefined&&r.rows.filter(x=>x.keep)[q.compare])&&<Compare key={against||q.compare} left={r} right={against||r.rows.filter(x=>x.keep)[q.compare!]!.smiles}/>}
 {r.smiles&&<><div className="org-grid"><div><b>二维结构</b><span className="org-ids">重原子编号</span>
 <img alt="结构与匹配位置" src={diagramUrl(r.sites?.[site]?.image??hit?.image??r.image)}/></div>
 <div><b>三维构象</b><small> {frame?'拖动旋转':'未生成'}</small>
  {frame&&hit&&site<0&&<span className="org-ids">选中 {hit.ids.map(i=>frame.sdf.split('\n')[3+i]?.slice(31,34).trim()+String(i)).join(' · ')}</span>}
 {frame?<Spatial sdf={frame.sdf} ids={r.sites?.[site]?.ids??hit?.ids??[]}/>:<p>{r.unknown?'请先选定立体构型。':'没有可核验的收敛构象。'}</p>}</div></div>
 <article className="org-results"><div><b>官能团</b> {r.hits.map((h,i)=><button key={i} aria-pressed={i===q.hit} onClick={()=>apply({hit:i})}>{h.name} · {h.ids.join('、')}</button>)}
 {!r.hits.length&&'当前规则未匹配'}
 </div>
 {!!r.sites?.length&&<div>图等价氢 {r.sites.map((siteData,i)=><button key={i} onClick={()=>point(site===i?-1:i)} aria-pressed={site===i}>{siteData.count} H · 位 {siteData.ids.join('、')}</button>)}<small>含交换氢，不能替代实测谱峰。</small></div>}
 {r.profile&&<p>{Object.entries(r.profile.route).map(([k,v])=>k+' → '+v.join(' / ')).join(' · ')}</p>}
 {!!r.equivalent.length&&<p>图对称等价组 {r.equivalent.map(x=>x.join('、')).join(' / ')}</p>}
 {!!r.unknown&&<p>有 {r.unknown} 个未指定立体位点。按图枚举，未证明稳定性。</p>}
 {!!r.unknown&&<div><select aria-label="构型口径" value={kind} onChange={e=>scope(e.target.value as typeof kind)}><option value="smiles">全部支持构型</option><option value="ez">仅双键构型</option><option value="rs">仅四面体构型</option></select>
 {new Set(r.stereo.map(x=>x[kind])).size} 种 · 当前构造
 {r.stereo.map((x,i)=>r.stereo.findIndex(y=>y[kind]===x[kind])===i&&<button key={x.smiles} onClick={()=>run(x[kind],'structure')}>{kind==='smiles'?x.label:''} · {x[kind]} {kind==='smiles'&&x.meso?'内消旋':''}</button>)}</div>}
 {r.stereo.filter(x=>x.label&&x.smiles!==x.mirror).map(x=><button key={x.smiles} onClick={()=>{run(x.smiles,'structure');pair(x.mirror)}}>镜像对照 · {x.label}</button>)}
 {!!r.frames.length&&<div><b>构象比较</b>
 {r.frames.map((a,i)=><button key={i} aria-pressed={q.frame===i} onClick={()=>apply({frame:i})}>构象 {i+1} <span>{a.energy.toFixed(2)} kcal/mol</span></button>)}{frame&&<small>{frame.method} · 相对构象 1 的 RMSD {frame.rms} Å</small>}</div>}
 </article></>}
 <details><summary>科学依据与范围</summary>{hit&&<p>原子 {hit.ids.join('、')} · SMARTS <code>{hit.rule}</code></p>}<p>构象按编号对齐，等价重原子最优匹配 RMSD 小于 0.20 Å 合并。仅比较同一力场的收敛构象。规范结构 {r.smiles}</p>RDKit 2025.09.6 · SMARTS 教学子集，ETKDGv3 固定种子采样 8 次，至多展示 4 个构象。能量不是实验值。立体枚举限 6 个未指定点。结构识别限 C、H、N、O、F、Cl 的中性单分子（Br、I 仅二维），最多 32 个重原子。只列候选，不能判定唯一产物。{q.text.length>3000&&'长画稿仅供当前查看。'}</details></>)}
 </section>
}
