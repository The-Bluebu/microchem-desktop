import {useEffect,useState} from 'react'
import {features,tests,type Selection,type predicate} from './isomers'
import {diagramUrl,inferOrganic,startOrg,type Organic,type OrganicResult} from './organic'
import type {z} from 'zod'
import {Spatial} from './OrganicPanel'
type Row=Selection['rows'][number]
function Skeleton({row}:{row:Row}){
 const a=row.coords,x=a.map(p=>p[0]),y=a.map(p=>p[1])
 const dx=Math.min(...x),dy=Math.min(...y)
 return <svg role="img" aria-label={row.smiles} viewBox={[dx-.65,dy-.65,Math.max(...x)-dx+1.3,Math.max(...y)-dy+1.3].join(' ')}>
 {row.edges.map(([i,j,n])=>{
 const [l,t]=a[i]!,[r,b]=a[j]!
 return <g key={i+'-'+j} transform={'translate('+l+' '+t+') rotate('+Math.atan2(b-t,r-l)*180/Math.PI+')'}>{Array.from({length:Math.ceil(n)},(_,k)=><line key={k} x1={0} x2={Math.hypot(b-t,r-l)} y1={(k-(Math.ceil(n)-1)/2)*.15} y2={(k-(Math.ceil(n)-1)/2)*.15} stroke={n===1?'#364c48':'#266c5c'} strokeWidth=".055" strokeDasharray={n===1.5&&k?'.14 .1':undefined}/>)}</g>
 })}
 {a.map(([l,t,s],i)=>s==='C'&&a.length>1?null:<g key={i}><circle cx={l} cy={t} r=".37" fill="white"/><text x={l} y={t+.17} fontSize=".5" textAnchor="middle" fill={s==='O'?'#ad4632':'#205c82'}>{s}</text></g>)}
 </svg>
}
export function Candidates({data,q,apply}:{data:Selection;q:Organic;apply:(p:Partial<Organic>)=>void}){
 const [at,go]=useState(0),[auto,play]=useState(false),[stage,step]=useState(data.titles.length),[status,filter]=useState(data.titles.length&&data.rows.some(x=>x.keep)?1:2)
 const [name,pick]=useState<z.infer<typeof predicate>['name']>('醇羟基'),[value,set]=useState('1'),[op,choose]=useState<z.infer<typeof predicate>['op']>('=')
 const [ratio,ratioSet]=useState(q.ratio?.join(':')??''),[product,type]=useState(q.product??'')
 const all=data.rows.map(r=>({...r,now:Math.min(1,...r.checks.slice(0,stage))}))
 const items=all.filter(r=>status===2||r.now===status),row=items[at],keep=data.rows.filter(x=>x.keep)
 const page=Math.floor(at/6)
 useEffect(()=>{
  if(!auto)return
  const id=setTimeout(()=>{if(at+1<items.length)go(at+1);else play(false)},1500)
  return ()=>clearTimeout(id)
 },[auto,at,items.length])
 const reset=(p:Partial<Organic>)=>apply({...p,index:0,hit:0,frame:0,candidate:undefined,compare:undefined})
 const counts=['全部','符合','待核','排除']
 return <article className="iso">
 <div><select aria-label="官能团条件" value={name} onChange={e=>pick(e.target.value as typeof name)}>{[...features,...tests].map(x=><option key={x}>{x}</option>)}</select>
 <select aria-label="关系" value={op} onChange={e=>choose(e.target.value as typeof op)}>{['=','≠','≥','≤'].map(x=><option key={x}>{x}</option>)}</select>
 <input type="number" min={0} step="any" aria-label="匹配数" value={value} onChange={e=>set(e.target.value)}/>
 <button disabled={!value||+value<0||+value>2000||(q.filters?.length??0)>=16} onClick={()=>reset({filters:[...q.filters??[],[{name,op,value:+value}]]})}>添加条件</button>
 <input placeholder="氢比 1:3" aria-label="氢比" value={ratio} onChange={e=>ratioSet(e.target.value)}/><button disabled={!/^[1-9]\d?(?::[1-9]\d?){0,31}$/.test(ratio)} onClick={()=>reset({ratio:ratio.split(':').map(Number)})}>按氢比</button>
 <input placeholder="产物 SMILES" aria-label="反推产物" value={product} onChange={e=>type(e.target.value)}/><button disabled={!/^[A-Za-z0-9=#()]{1,60}$/.test(product)} onClick={()=>reset({product})}>按产物</button>
 <button onClick={()=>reset({constraints:{},filters:[],ratio:undefined,product:undefined})}>清空条件</button></div>
 <div>{['初始',...data.titles].map((t,i)=><button key={i} aria-pressed={i===stage} onClick={()=>{step(i);go(0);filter(2);play(false)}}>{i} · {t}</button>)} {stage<data.titles.length&&'回看筛选步骤 · 下方详情保留最终选择'}</div>
 <div>{counts.map((t,i)=><button key={i} aria-pressed={status===2-i} onClick={()=>{filter(2-i);go(0);play(false)}}>{t} {i===0?all.length:all.filter(x=>x.now===2-i).length}</button>)}
 <button disabled={!page} onClick={()=>go((page-1)*6)}>上页</button><button disabled={(page+1)*6>=items.length} onClick={()=>go((page+1)*6)}>下页</button>
 <button disabled={!at} onClick={()=>{play(false);go(at-1)}}>上一步</button><button disabled={!row} onClick={()=>{if(!auto&&at===items.length-1)go(0);play(!auto)}}>{auto?'暂停':'逐项演示'}</button><button disabled={at+1>=items.length} onClick={()=>{play(false);go(at+1)}}>下一步</button>
 <button onClick={()=>{go(0);play(false)}}>回到开头</button><button onClick={e=>{if(document.fullscreenElement)void document.exitFullscreen();else void e.currentTarget.closest('article')?.requestFullscreen()}}>全屏</button></div>
 <div className="iso-list">{items.slice(page*6,page*6+6).map((x,i)=><button key={x.smiles} aria-pressed={x===row} onClick={()=>{go(page*6+i);play(false)}}><Skeleton row={x}/><span>{page*6+i+1} · {x.smiles}</span></button>)}</div>
 {row&&<div className="iso-focus"><Skeleton key={row.smiles} row={row}/><div><strong>{row.smiles} · {counts[2-row.now]}</strong>
 <p>{stage===data.titles.length?row.reason:data.titles.slice(0,stage).map((t,i)=>t+' '+counts[2-row.checks[i]!]).join(' / ')}</p>
 <p>{Object.entries(row.tags).filter(([k])=>!['碳数','氢数','氢组'].includes(k)).map(([k,v])=>k+' × '+v).join(' · ')}</p>
 <p>{Object.entries(row.props).filter(([k])=>data.titles.some(x=>x.includes(k))).map(([k,v])=>k+' '+v).join(' · ')}</p>
 <p>图等价氢 {row.ratio.join(' : ')||'无'} · 相对分子质量 {row.props.相对分子质量} · 环大小 {row.rings.join(' / ')||'无'}</p>
 {Object.entries(row.route).map(([k,v])=><span key={k}>{k} → {v.join('、')} </span>)}
 <div><button disabled={!row.keep} onClick={()=>apply({candidate:row.smiles,index:0,hit:0,frame:0})}>查看此结构</button>
 <button disabled={!row.keep} onClick={()=>apply({compare:keep.findIndex(x=>x.smiles===row.smiles)})}>加入对照</button></div></div></div>}
 <details><summary>枚举证据与实验约定</summary>
 <p>构造演示，不是反应轨迹。缩略图只示重原子连接，虚线为芳香键。固定 C4、N3、O2、卤素1 的中性图，从单碳逐层加叶，再以每单位不饱和度闭环或升键。各层去重后 {data.meta.trace.join(' → ')}，尝试 {data.meta.attempts} 次。每个连通图都可退回生成树，末层经 RDKit 规范化回读。同一规范连接只计一次，不含构象与立体构型，不保证稳定存在。</p>
 <p>规则 v1 · 图等价氢含交换氢，不考虑非对映异位与峰重叠。银镜按简化碱性醛与甲酸衍生物模型。水解后银镜仅限饱和开链单酯。钠放氢、碳酸氢钠、碱耗（充分皂化含酚酯）、析银、碳碳加氢和完全燃烧按每摩尔的理论量。显色位和反应位点不是现象保证。反推仅匹配已列规范产物，未覆盖路径列待核。</p></details>
 </article>
}
export function Compare({left,right}:{left:OrganicResult;right:string}){
 const [pool]=useState(()=>new Set<import('3dmol').GLViewer>())
 const [other,show]=useState<OrganicResult>(),[err,tell]=useState('')
 useEffect(()=>{const job=new AbortController();void inferOrganic({...startOrg,text:right},job.signal).then(x=>{if(!job.signal.aborted)show(x)}).catch(e=>{if(!job.signal.aborted)tell(e.message)});return ()=>job.abort()},[right])
 return <article><strong>并排比较 · {left.smiles} / {right}</strong>{err||!other?err||'准备构象…':<div className="org-grid">{[left,other].map((r,i)=><div key={i}>{r.frames[0]?<Spatial pool={pool} sdf={r.frames[0].sdf} ids={r.stereo[0]?.centers??[]}/>:<img src={diagramUrl(r.image)} alt={r.smiles}/>}</div>)}</div>}</article>
}
