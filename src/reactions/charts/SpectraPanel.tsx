import {PlotSync} from './PlotSync'
import {useEffect,useMemo,useRef,useState} from 'react'
import {calculate,fmt,fresh,modes,parseReadings,sample,spectral,type Spectrum} from './spectra'
import {inferOrganic,startOrg,type OrganicResult} from './organic'
import {diagramUrl} from './organic'
import {Spatial} from './OrganicPanel'
import type {Spec} from './plots'
import './spectra.css'

function Chart({q,pick,selected}:{q:Spectrum;pick:(x:number)=>void;selected?:number}){
 const {sorted,fit,peaks}=useMemo(()=>calculate(q),[q])
 const [title,xu,yu]=modes[q.mode]
 const lo=sorted[0]!.x,hi=sorted.at(-1)!.x
 const desc=['ir','trans','nmr'].includes(q.mode)
 const x=(t:number)=>76+680*(desc?hi-t:t-lo)/(hi-lo)
 const fitY=(t:number)=>fit?fit.slope*t+fit.intercept:0
 const values=[...sorted.map(p=>p.y),...q.points.map(p=>p[1]),fitY(lo),fitY(hi)]
 const min=Math.min(...values),max=Math.max(...values)
 const y=(v:number)=>292-254*(v-min)/(max-min||1)
 const resid=Math.max(1e-10,...fit?.residual.map(Math.abs)??[])
 const tick=(n:number)=>String(+n.toPrecision(4))
 if(fit&&q.residualOnly)return <svg viewBox="0 0 800 322" role="img" aria-label="标准曲线拟合残差">
 <text x="76" y="22">残差 · 观测吸光度 − 拟合吸光度</text>
 {[-1,0,1].map(n=><g key={n}><path d={'M76 '+(148-n*100)+'H756'} stroke={n?'#dce6e2':'#557367'}/>
 <text x="68" y={153-n*100} textAnchor="end">{tick(n*resid)}</text></g>)}
 {sorted.map(p=><circle key={p.i} cx={x(p.x)} cy={148-100*fit.residual[p.i]!/resid} r="5" fill={q.omit.includes(p.i)?'#abb3af':'#236858'}><title>{p.x} · {fmt(fit.residual[p.i]!)}</title></circle>)}
 {[0,1,2,3,4].map(i=><text key={i} x={x(lo+(hi-lo)*i/4)} y="280" textAnchor="middle">{tick(lo+(hi-lo)*i/4)}</text>)}
 <text x="756" y="308" textAnchor="end">{xu}</text></svg>
 return <svg viewBox={'0 0 800 '+(fit?460:350)} aria-label={title+' · '+xu+' · '+yu} role="img">
 <text x="12" y="18">{yu}</text>
 {[0,1,2,3,4].map(i=><g key={i}><path d={'M76 '+(292-i*63.5)+'h680'} stroke="#dce6e2"/><text x="68" y={297-i*63.5} textAnchor="end">{tick(min+(max-min)*i/4)}</text>
 <text x={x(lo+(hi-lo)*i/4)} y="315" textAnchor="middle">{tick(lo+(hi-lo)*i/4)}</text></g>)}
 <text x="756" y="340" textAnchor="end">{xu}</text>
 {fit?<><path d={'M'+x(fit.from)+' '+y(fitY(fit.from))+' L'+x(fit.to)+' '+y(fitY(fit.to))} stroke="#347765" strokeWidth="2.5"/>
 <text x="12" y="365">残差</text><path d="M76 405H756" stroke="#9cafab"/><text x="68" y="410" textAnchor="end">0</text>
 {sorted.map(p=><g key={p.i} fill={q.omit.includes(p.i)?'#abb3af':'#236858'}><title>{p.x} · {p.y} / 残差 {fmt(fit.residual[p.i]!)}</title>
 <circle cx={x(p.x)} cy={y(p.y)} r="5"/><rect x={x(p.x)-4} y={Math.min(405,405-40*fit.residual[p.i]!/resid)} width="8" height={Math.max(1,40*Math.abs(fit.residual[p.i]!)/resid)}/></g>)}</>:
 <>{q.mode==='ms'?sorted.map(p=><path key={p.i} d={'M'+x(p.x)+' '+y(0)+'V'+y(p.y)} stroke="#296b60" strokeWidth="3"/>):<>
 {!!q.steps.length&&<polyline points={q.points.map(p=>x(p[0])+','+y(p[1])).join(' ')} stroke="#a4b2af" fill="none" strokeDasharray="5 3"/>}
 <polyline points={sorted.map(p=>x(p.x)+','+y(p.y)).join(' ')} fill="none" stroke="#296b60" strokeWidth="2.4"/></>}
 {sorted.filter(p=>peaks.includes(p.x)).map(p=><circle key={p.i} cx={x(p.x)} cy={y(p.y)} r={selected===p.x?7:5} fill={selected===p.x?'#be6e32':'#25695d'} stroke="white" onClick={()=>pick(p.x)} style={{cursor:'pointer'}}><title>{p.x} · {fmt(p.y)}</title></circle>)}</>}
 </svg>
}
function Assignment({q,peak,apply}:{q:Spectrum;peak:number;apply:(p:Partial<Spectrum>,s:string)=>void}){
 const marks=q.marks.filter(m=>m.x===peak)
 const [smiles,write]=useState(marks.at(-1)?.smiles??''),[active,set]=useState(marks.at(-1)?.smiles??''),[hit,select]=useState(marks.at(-1)?.hit??0)
 const [source,change]=useState<Spectrum['marks'][number]['source']>('人工'),[reason,type]=useState('')
 const [data,show]=useState<OrganicResult>(),[err,error]=useState('')
 useEffect(()=>{
  const ctl=new AbortController()
  show(undefined);error('')
  if(active)inferOrganic({...startOrg,text:active},ctl.signal).then(r=>{if(!ctl.signal.aborted)show(r)}).catch(e=>{if(!ctl.signal.aborted)error(e.message)})
  return ()=>ctl.abort()
 },[active])
 const group=data?.hits[hit]
 return <article><b>峰位 {peak} · 候选归属</b>
 <p>按证据关联官能团，不自动推测碎片或唯一结构。</p>
 {marks.map((m,i)=><div key={i}><button onClick={()=>{set(m.smiles);write(m.smiles);select(m.hit)}}>{m.smiles} · 原子 {m.ids.join('、')}</button> {m.source} · {m.reason} <button onClick={()=>apply({marks:q.marks.filter(x=>x!==m)},'取消归属')}>取消归属</button></div>)}
 <div className="sp-row"><input aria-label="候选结构" value={smiles} maxLength={180} onChange={e=>write(e.target.value)} placeholder="候选 SMILES"/><button disabled={!smiles} onClick={()=>{set(smiles);select(0)}}>核对结构</button></div>
 {active&&!data&&!err&&<p>正在核对…</p>}{err&&<p role="alert">{err}</p>}
 {data&&<><div className="org-grid"><div><img alt="结构归属高亮" src={diagramUrl(group?.image??data.image)}/></div><div>{data.frames[0]?<Spatial sdf={data.frames[0].sdf} ids={group?.ids??[]}/>:<p>无已核验构象，查看二维编号。</p>}</div></div>
 {data.hits.map((g,i)=><button key={i} aria-pressed={hit===i} onClick={()=>select(i)}>{g.name} · {g.ids.join('、')}</button>)}
 {!data.hits.length&&'未找到登记的官能团'}
 <div className="sp-row"><select aria-label="归属来源" value={source} onChange={e=>change(e.target.value as typeof source)}>{['人工','文献','计算'].map(x=><option key={x}>{x}</option>)}</select>
 <input placeholder="依据或引用" aria-label="归属依据" value={reason} maxLength={180} onChange={e=>type(e.target.value)}/>
 <button disabled={!reason.trim()||!group||smiles!==active} onClick={()=>group&&apply({marks:[...q.marks,{x:peak,smiles:data.smiles,hit,ids:group.ids,source,reason}]},'关联候选')}>记录归属</button></div></>}</article>
}
export function SpectraPanel({initial=sample,close,save}:{initial?:Spectrum;close?:()=>void;save?:(s:Spec)=>void}){
 const [q,set]=useState(initial),[history,store]=useState<{q:Spectrum;name:string;peak?:number}[]>([])
 const [mode,choose]=useState(q.mode),[text,write]=useState(''),[error,warn]=useState(''),[peak,pick]=useState<number>()
 const serial=useRef(0)
 const [lo,left]=useState(String(q.region?.[0]??'')),[hi,right]=useState(String(q.region?.[1]??'')),[unknown,read]=useState(String(q.unknown??''))
 const file=useRef<HTMLInputElement>(null)
 const parsed=useMemo(()=>{try{return calculate(q)}catch{return undefined}},[q])
 function apply(p:Partial<Spectrum>,name:string){
  try{
   serial.current++
   const next=spectral.parse({...q,...p})
   calculate(next);store(h=>[...h.slice(-24),{q,name,peak}]);set(next);warn('');if('region' in p){left(String(next.region?.[0]??''));right(String(next.region?.[1]??''))}
   if(p.points||p.steps)pick(undefined)
  }catch(e){warn(e instanceof Error&&e.name!=='ZodError'?e.message:'请检查字段长度、路径或数值范围')}
 }
 async function load(f?:File){
  const id=++serial.current
  try{
   if(f&&f.size>512000)throw Error('文件超过 512000 字节')
   const bytes=f?await f.arrayBuffer():new TextEncoder().encode(text)
   const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
   if(f&&/\.(jdx|dx)$/i.test(f.name)&&!raw.trimStart().startsWith('##'))throw Error('缺少 JCAMP 文件头')
   const points=parseReadings(raw,mode)
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
   if(id!==serial.current)return
   const next=fresh(mode,points,f?'本地文件':'手动录入',hash)
   calculate(next);store(h=>[...h.slice(-24),{q,name:'导入数据',peak}]);set(next);pick(undefined);read('');warn('');write('');left('');right('')
  }catch(e){if(id!==serial.current)return;warn(e instanceof TypeError?'请使用 UTF-8 编码':e instanceof Error&&e.name!=='ZodError'?e.message:'数据超出范围')}
 }
 if(!parsed)return <p role="alert">数据不完整或超出支持范围。</p>
 const {fit,peaks,area,start,end,warning}=parsed
 const spec={model:'spectrum' as const,id:'plot-main' as const,version:1 as const,spectrum:q}
 const dirty=lo!==String(q.region?.[0]??'')||hi!==String(q.region?.[1]??'')
 function exportArea(){
  const file=new Blob([JSON.stringify({model:'spectrum',revision:q.revision,mode:q.mode,source:q.source,hash:q.hash,
   units:modes[q.mode],steps:q.steps,requested:q.region,range:[start,end],area,method:q.mode==='ms'?'sum':q.mode==='trans'?'trapezoid(100-%T)':'trapezoid',
   points:q.points},null,2)],{type:'application/json'})
  const link=document.createElement('a')
  link.href=URL.createObjectURL(file);link.download='光谱积分.json';link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
 }
 const large=JSON.stringify(spec).length>16000
 return <section className="sp-lab">
 <header>{close&&<button onClick={close}>← 返回课程</button>}<strong>光谱与实验数据</strong>
 <select aria-label="导入类型" value={mode} onChange={e=>{serial.current++;choose(e.target.value as Spectrum['mode'])}}>{Object.entries(modes).map(([k,v])=><option key={k} value={k}>{v.join(' · ')}</option>)}</select>
 <input hidden ref={file} type="file" accept=".csv,.tsv,.jdx,.dx,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)void load(f);e.target.value=''}}/>
 <button onClick={()=>file.current?.click()}>导入文件</button>
 <button disabled={!history.length} onClick={()=>{const h=history.at(-1)!;serial.current++;left(String(h.q.region?.[0]??''));right(String(h.q.region?.[1]??''));set(h.q);choose(h.q.mode);store(history.slice(0,-1));read(String(h.q.unknown??''));warn('');pick(h.peak)}}>撤销处理</button>
 {save&&<PlotSync save={save} spec={spec} ready={!large && !dirty}/>}</header>
 <details><summary>录入表格与导入说明</summary>
 <p>UTF-8 · CSV / TSV 每行一对数字，表头可省略或用 x,y。JCAMP-DX 仅支持未压缩 XYPOINTS=(XY..XY)。按上方所选单位导入，切换选项不改变已读数据。</p>
 <textarea aria-label="手动表格" rows={5} value={text} onChange={e=>{serial.current++;write(e.target.value)}} placeholder="粘贴两列数据，每行一对"/><button disabled={!text} onClick={()=>void load()}>读取表格</button></details>
 {error&&<p role="alert">{error}。当前数据未替换。</p>}
 {large&&<p role="alert">超出课件笔记容量，仅供本次查看，请保留原文件。</p>}
 <div className="sp-main"><article><h3>{modes[q.mode][0]} <small>{q.source} · {q.points.length} 点</small></h3>
 <Chart q={q} pick={pick} selected={peak}/>{!!q.steps.length&&<small>虚线为原始读数 · {q.steps.map(x=>x==='baseline'?'端点基线':'三点平均').join(' → ')}</small>}
 {warning.map(w=><p role="alert" key={w}>{w}</p>)}</article>
 <aside>{fit?<><b>等权线性回归</b><h3>y = {fmt(fit.slope)} x {fit.intercept<0?'−':'+'} {fmt(Math.abs(fit.intercept))}</h3>
 <p>n = {fit.n} · {fit.from}–{fit.to} mmol/L</p><p>R² {fmt(fit.r2)} · 残差标准差 {fmt(fit.sd)}</p>
 <label>未知样品吸光度<input type="number" value={unknown} onChange={e=>read(e.target.value)}/></label>
 <button aria-pressed={!!q.residualOnly} onClick={()=>apply({residualOnly:!q.residualOnly},'残差显示')}>{q.residualOnly?'返回标准曲线':'仅看残差'}</button>
 <button disabled={!unknown} onClick={()=>apply({unknown:+unknown},'反算')}>反算</button>
 {fit.estimate!==undefined&&<h3>浓度 {fmt(fit.estimate)} mmol/L</h3>}<small>请核对下方残差，异常点由教师选择排除。</small></>:<>
 <b>信号处理</b>
 {q.mode!=='ms'&&q.mode!=='trans'&&<div className="sp-row"><button onClick={()=>apply({steps:[...q.steps,'baseline']},'端点基线')}>扣除基线</button><button onClick={()=>apply({steps:[...q.steps,'smooth']},'三点平均')}>平滑</button></div>}
 <p>{q.mode==='ms'?'棒强度之和':q.mode==='trans'?'100 − %T 的积分':'梯形积分'} · {fmt(area!)}</p><small>采样区间 {start}–{end} {modes[q.mode][1]} · {q.mode==='nmr'?'相对积分，非氢原子数':q.mode==='ms'?'相对强度':modes[q.mode][2]+' × '+modes[q.mode][1]}</small>
 <div className="sp-row"><input aria-label="区间下限" placeholder="下限" type="number" value={lo} onChange={e=>{serial.current++;left(e.target.value)}}/><input aria-label="区间上限" placeholder="上限" type="number" value={hi} onChange={e=>{serial.current++;right(e.target.value)}}/><button disabled={Boolean(lo)!==Boolean(hi)} onClick={()=>apply({region:lo&&hi?[+lo,+hi]:undefined},'选择区间')}>积分</button><button disabled={dirty} onClick={exportArea}>导出积分</button>{dirty&&<small>区间未应用，当前显示上次积分。</small>}</div>
 <label>选峰 · {peaks.length} 处<select aria-label="选择峰位" value={peak??''} onChange={e=>pick(e.target.value?+e.target.value:undefined)}><option value="">查看峰位</option>{peaks.map(x=><option key={x}>{x}</option>)}</select></label><small>{q.mode==='ms'?'所有正强度棒。':'严格局部极值，未自动判定噪声。'} 不由分子量推测峰位。</small></>}
 </aside></div>
 {peak!==undefined&&peaks.includes(peak)&&<Assignment key={peak+'-'+q.marks.length} q={q} peak={peak} apply={apply}/>}
 <details><summary>原始读数{fit?'与残差':''}</summary><div className="sp-table"><table><thead><tr><th>{modes[q.mode][1]}</th><th>{modes[q.mode][2]}</th>{fit&&<><th>残差</th><th>拟合</th></>}</tr></thead>
 <tbody>{q.points.map(([x,y],i)=><tr key={i}><td>{x}</td><td>{y}</td>{fit&&<><td>{fmt(fit.residual[i]!)}</td><td><button onClick={()=>apply({omit:q.omit.includes(i)?q.omit.filter(k=>k!==i):[...q.omit,i]},'调整拟合点')}>{q.omit.includes(i)?'恢复':'排除'}</button></td></>}</tr>)}</tbody></table></div></details>
 <details><summary>来源、条件与处理记录</summary>
 <small>SHA-256 {q.hash??'无文件'} · 不记录文件路径。归属来自填写者，需另行复核。</small>
 <div className="sp-row">{(['condition','reference','license'] as const).map((k,i)=><label key={k}>{['实验条件','引用','许可'][i]}<input key={q[k]} defaultValue={q[k]} onBlur={e=>{if(q[k]!==e.target.value)apply({[k]:e.target.value},'来源信息')}}/></label>)}</div>
 <p>原始读数按录入次序保留，光谱积分按横轴升序处理，连续谱选区端点按相邻点线性插值，质谱只统计区内棒。端点基线为首尾连线，三点平均保持两端。校准残差低于最大响应的 32 倍机器精度按零显示。</p><p>{history.map(h=>h.name).join(' → ')||'本次未操作'}</p>
 {q.marks.map((m,i)=><p key={i}>{m.x} · {m.smiles} · {m.source} · {m.reason}</p>)}</details>
 </section>
}
