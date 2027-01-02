import {PlotBaseline} from './plotBaseline'
import {PlotSync} from './PlotSync'
import {LabPanel} from './LabPanel'
import {QuantumPanel} from './QuantumPanel'
import {RatePanel} from './RatePanel'
import {LinkedPanel} from './LinkedPanel'
import {Mixture} from './Mixture'
import {example} from './solution'
import {useEffect,useMemo,useRef,useState} from 'react'
import {downloadBlob} from '../../export/exportUtils'
import {chartPresets} from './chartData'
import {analysePlot,models,table,csv,makePlot,type Plot,type Spec} from './plots'
import './plot.css'

const colors=['#08695d','#aa472b','#345ca1','#864193','#666811','#1d708e','#814958','#605735']
const fmt=(v:number)=>Number.isFinite(v)?String(+v.toPrecision(6)):'—'
import {SpectraPanel} from './SpectraPanel'
import {OrganicPanel} from './OrganicPanel'
import {OrbitalPanel} from './OrbitalPanel'
const label=(m:Spec['model'])=>!m?'':m==='lab'?'组合实验':m==='quantum'?'量子化学':m==='spectrum'?'光谱与数据':m==='organic'?'有机推断':m==='orbital'?'电子结构':m==='rates'?'动力学与热力学':m==='solution'?'溶液与多重平衡':m==='phosphate'?'磷酸分布':m==='expression'?'数学表达式':chartPresets[m].title
function scale(low:number,high:number,log=false){
 const f=log?Math.log10:(x:number)=>x
 return (x:number)=>(f(x)-f(low))/(f(high)-f(low)||1)
}
function Graph({p,s,change}:{p:Plot;s:Spec;change:(v:Spec)=>void}){
 const svg=useRef<SVGSVGElement>(null)
 const [fraction,set]=useState(p.snapshot?1:.5)
 const [page,turn]=useState(0)
 const [tangent,show]=useState(false)
 const [range,zoom]=useState([0,1])
 const [error,fail]=useState('')
 const rows=useMemo(()=>p.rows.slice(Math.floor(range[0]!*(p.rows.length-1)),Math.ceil(range[1]!*(p.rows.length-1))+1),[range,p])
 const index=Math.round(fraction*(rows.length-1)),row=rows[index]!
 const a=rows[0]!.x,b=rows.at(-1)!.x
 const graph=useMemo(()=>{
  const ids=p.names.map((_,i)=>i).filter(i=>!s.hidden?.includes(i))
  const right=(i:number)=>!!p.right&&p.names[i]!.endsWith('['+p.right+']')
  if(!ids.length||s.logX&&a<=0)return
  const ys=[false,true].map(side=>{
   const values=ids.filter(i=>right(i)===side).flatMap(i=>rows.map(r=>r.values[i]!)).filter(Number.isFinite)
   let lo=Math.min(...values),hi=Math.max(...values)
   if(!values.length)return
   if(!s.logY&&p.fraction){lo=0;hi=1}

   if(s.logY&&lo<=0)return
   if(lo===hi){lo=s.logY?lo/2:lo-1;hi=s.logY?hi*2:hi+1}
   const f=scale(lo,hi,s.logY)
   return {y:(v:number)=>342-282*f(v),lo,hi}
  })
  if(ids.some(i=>!ys[+right(i)]))return
  const X=scale(a,b,s.logX),x=(v:number)=>102+690*X(v)
  const paths=ids.map(i=>{
   const {y}=ys[+right(i)]!
   let pen=false
   const d=rows.map(r=>{
    const v=r.values[i]!
    if(!Number.isFinite(v)){pen=false;return ''}
    const cmd=pen?'L':'M';pen=true
    return cmd+x(r.x).toFixed(2)+' '+y(v).toFixed(2)
   }).join('')
   return <path key={i} d={d} stroke={colors[i]} strokeWidth="2.6" fill="none"/>
  })
  return {ids,ys,x,paths,right}
 },[a,b,p,rows,s])
 if(!graph)return <p role="alert">没有有效点，或对数轴包含非正值。<button onClick={()=>{zoom([0,1]);change({logX:false,logY:false,hidden:[]})}}>复位</button></p>
 const {ids,ys,x,paths,right}=graph
 const j=ids[0]!,axis=ys[+right(j)]!,k=ids.find(i=>i!==j&&right(i)===right(j))
 const stats=analysePlot(p,rows,j,k,index)
 const ticks=(l:number,h:number,t:number,log?:boolean)=>log?l*(h/l)**t:l+(h-l)*t
 function exportGraph(png:boolean){
  const blob=new Blob([new XMLSerializer().serializeToString(svg.current!)],{type:'image/svg+xml;charset=utf-8'})
  if(!png)return downloadBlob(blob,'Microchem.svg')
  const img=new Image(),url=URL.createObjectURL(blob)
  img.onload=()=>{
   const canvas=document.createElement('canvas')
   canvas.width=2700;canvas.height=1440
   canvas.getContext('2d')!.drawImage(img,0,0,2700,1440)
   URL.revokeObjectURL(url)
   canvas.toBlob(b=>b&&downloadBlob(b,'Microchem.png'))
  }
  img.onerror=()=>{URL.revokeObjectURL(url);fail('导出失败')}
  img.src=url
 }
 const pos=(v:number)=>x(v)
 const lines=p.markers.filter(v=>v>=a&&v<=b)
 return <>
 <div className="plotbar">{p.names.map((name,i)=><button key={i} style={{color:colors[i]}} aria-pressed={ids.includes(i)} disabled={ids.length===1&&j===i} onClick={()=>change({hidden:ids.includes(i)?[...s.hidden??[],i]:s.hidden?.filter(v=>v!==i)})}>{ids.includes(i)?'●':'○'} {name} {fmt(row.values[i]!)}</button>)}</div>
 <svg ref={svg} role="img" aria-label={p.title} viewBox="0 0 900 480" width="900" height="480" fontFamily="Segoe UI, Microsoft YaHei, sans-serif" fontSize="15" fill="#223e38"
 onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);seek(e.currentTarget,e.clientX)}}
 onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))seek(e.currentTarget,e.clientX)}}>
 <rect width="900" height="480" fill="white"/>
 <text x="102" y="29">{p.unit}{s.logY?' · log':''}</text><text x="450" y="29" textAnchor="middle" fontWeight="600">{p.title}</text>
 {p.right&&<text x="792" y="29" textAnchor="end">右轴 / {p.right}</text>}
 {[0,.2,.4,.6,.8,1].map(t=><g key={t}>
 <path d={'M102 '+(342-282*t)+'h690'} stroke="#dfe9e6"/>
 {ys.map((axis,i)=>axis&&<text key={i} x={i?802:92} y={347-282*t} textAnchor={i?'start':'end'}>{fmt(ticks(axis.lo,axis.hi,t,s.logY))}</text>)}
 <text x={102+t*690} y="366" textAnchor="middle">{fmt(ticks(a,b,t,s.logX))}</text></g>)}
 <text x="447" y="392" textAnchor="middle">{p.x}{s.logX?' · log':''}</text>
 {lines.map(v=><g key={v}><path d={'M'+x(v)+' 60v282'} stroke="#5d7366" strokeDasharray="4 5"/><text x={x(v)} y="54" textAnchor="middle">{s.model==='phosphate'?'pKa ':''}{fmt(v)}</text></g>)}
 {paths}
 {tangent&&!s.logX&&!s.logY&&Number.isFinite(stats.slope)&&<svg x="102" y="60" width="690" height="282"><line x1="0" x2="690" y1={axis.y(row.values[j]!+stats.slope*(a-row.x))-60} y2={axis.y(row.values[j]!+stats.slope*(b-row.x))-60} stroke="#172622" strokeDasharray="7 4"/></svg>}
 <path d={'M'+pos(row.x)+' 60v282'} stroke="#193931" opacity=".55"/>
 {ids.map((i,n)=><g key={i} fill={colors[i]}>{Number.isFinite(row.values[i])&&<circle cx={x(row.x)} cy={ys[+right(i)]!.y(row.values[i]!)} r="5"/>}
 <text x={24+n%4*216} y={423+Math.floor(n/4)*21}>{p.names[i]!.slice(0,19)}</text></g>)}
 <text x="24" y="469" fontSize="13">{p.x} = {fmt(row.x)} · {p.source.slice(0,68)}</text>
 </svg>
 <div className="plotbar"><span>{p.x} {fmt(row.x)}</span><input aria-label="曲线游标" type="range" min={0} max={rows.length-1} value={index} onChange={e=>set(+e.target.value/(rows.length-1))}/>
 <button onClick={()=>zoom([0,1])}>复位区间</button>{['SVG','PNG','CSV'].map(t=><button key={t} onClick={()=>t==='CSV'?downloadBlob(new Blob(['\ufeff',csv(p)],{type:'text/csv;charset=utf-8'}),'Microchem.csv'):exportGraph(t==='PNG')}>{t}</button>)}</div>
 {error}
 <details><summary>区间缩放与数值分析 · {fmt(a)} – {fmt(b)}</summary>
 <div className="plotbar">{range.map((v,i)=><label key={i}>{i?'终点':'起点'}<input type="range" min={0} max={1} step=".001" value={v} onChange={e=>{const r=range.slice();r[i]=+e.target.value;if(r[1]!>r[0]!)zoom(r)}}/></label>)}
 <button disabled={s.logX||s.logY} aria-pressed={tangent} onClick={()=>show(!tangent)}>切线</button></div>
 <p>{p.names[j]} · 区间积分 {fmt(stats.area)} 粗细网格差 {fmt(stats.error)} 游标斜率 {fmt(stats.slope)} 局部极值 x = {stats.extrema.slice(0,12).map(fmt).join('、')||'—'}</p>
 {k!==undefined&&<p>与 {p.names[k]} 的交点（有限采样，可能漏掉切触或窄峰）x ≈ {stats.cross.slice(0,12).map(fmt).join('、')||'—'}</p>}
 <small>分段线性插值，梯形积分，邻点割线估算斜率。网格差仅供估计，非误差上界。积分单位为纵轴单位乘横轴单位。断点不跨段积分，最多列出前 12 个位置。</small></details>
 <details><summary>数据表 · 全部 {p.rows.length} 行</summary><button disabled={!page} onClick={()=>turn(page-1)}>上一页</button><button disabled={(page+1)*25>=p.rows.length} onClick={()=>turn(page+1)}>下一页</button>
 <table><thead><tr>{[p.x,...p.names].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{p.rows.slice(page*25,page*25+25).map(r=><tr key={r.x}>{[r.x,...r.values].map((v,i)=><td key={i}>{fmt(v)}</td>)}</tr>)}</tbody></table></details>
 <details><summary>科学依据与适用范围 · v{p.version}</summary>{p.source} {p.markers.map(fmt).join(' / ')} 仅显示层隐藏曲线，不重算比例。CSV 包含全部系列。</details>
 </>
 function seek(el:SVGSVGElement,client:number){
  const rect=el.getBoundingClientRect()
  const t=Math.max(0,Math.min(1,((client-rect.left)*900/rect.width-102)/690))
  const value=ticks(a,b,t,s.logX)
  let l=0,h=rows.length-1
  while(l<h){const m=(l+h)>>1;if(rows[m]!.x<value)l=m+1;else h=m}
  set(l/(rows.length-1))
 }
}

export function PlotPanel(props:{initial?:Spec;save?:(s:Spec)=>void}){
 const baseline=useRef<string|undefined>(undefined)
 return <PlotBaseline.Provider value={baseline}><PlotBody {...props}/></PlotBaseline.Provider>
}
function PlotBody(props:{initial?:Spec;save?:(s:Spec)=>void}){
 if(props.initial?.model==='lab'&&props.initial.lab)return <LabPanel key={JSON.stringify(props.initial.lab)} initial={props.initial.lab} save={props.save}/>
 if(props.initial?.model==='quantum'&&props.initial.quantum)return <QuantumPanel key={JSON.stringify(props.initial.quantum)} initial={props.initial.quantum} save={props.save}/>
 if(props.initial?.model==='spectrum'&&props.initial.spectrum)return <SpectraPanel initial={props.initial.spectrum} save={props.save}/>
 if(props.initial?.model==='organic'&&props.initial.org)return <OrganicPanel initial={props.initial.org} save={props.save}/>
 if(props.initial?.model==='orbital'&&props.initial.orb)return <OrbitalPanel initial={props.initial.orb} save={props.save}/>
 if(props.initial?.model==='rates'&&props.initial.kinetics)return <RatePanel initial={props.initial.kinetics} save={props.save}/>
 if(props.initial?.model==='solution'&&props.initial.link&&props.initial.mix)return <LinkedPanel initial={props.initial} save={props.save}/>
 return <StandardPanel {...props}/>
}
function StandardPanel({initial,save}:{initial?:Spec;save?:(s:Spec)=>void}){
 const [s,update]=useState<Spec>(initial??{model:'phosphate'})
 const [past,history]=useState<Spec[]>([])
 const [data,setData]=useState('')
 const [input,setInput]=useState('x[s],速度[m/s]\n0,0\n1,1\n2,4')
 const [error,fail]=useState('')
 const load=useRef(0)
 const model=s.model!
 const [retry,retryJob]=useState(0)
 const [job,finish]=useState<{data:string;p?:Plot;error?:string}>()
 const pending=useRef<Worker|null>(null)
 useEffect(()=>{
  if(data.length<16000)return
  const worker=new Worker(new URL('./plotWorker.ts',import.meta.url),{type:'module'})
  pending.current=worker
  const done=(value:{p?:Plot;error?:string})=>{
   if(pending.current!==worker)return
   pending.current=null
   worker.terminate()
   finish({data,...value})
  }
  worker.onmessage=e=>done(e.data)
  worker.onerror=()=>done({error:'绘图计算失败'})
  worker.postMessage(data)
  return ()=>{worker.terminate();pending.current=null}
 },[data,retry])
 const result=useMemo(()=>{
  if(data.length>=16000)return job?.data===data?job:{error:'正在读取数据…',p:undefined}
  try{return {p:data?table(data):makePlot(s)}}catch(e){return {error:String(e)}}
 },[s,data,job])
 function change(v:Spec){history([...past.slice(-20),s]);update({...s,...v})}
 const params=model==='phosphate'?[{id:'total',min:.001,max:.05,step:.001,label:'分析浓度',unit:'mol/L',initial:.01}]:model==='expression'||model==='solution'||model==='lab'||model==='quantum'||model==='spectrum'||model==='organic'||model==='orbital'||model==='rates'?[]:chartPresets[model].parameters
 return <div className="science-plot">
 <div className="plotbar"><strong>科学绘图</strong><select aria-label="图表模型" value={data?'csv':model} onChange={e=>{
 load.current++;fail('');history([])
 const m=e.target.value
 setData(m==='csv'?input:'')
 update({version:1,id:'plot-main',model:m==='csv'?'expression':m as Spec['model'],...m==='solution'?{mix:example}:m==='expression'?{formula:'x^2',min:0,max:2}:{}})
 }}>{models.map(m=><option value={m} key={m}>{label(m)}</option>)}<option value="csv">表格 / CSV</option></select>
 {(['logX','logY'] as const).map(k=><label key={k}><input type="checkbox" checked={!!s[k]} onChange={()=>change({[k]:!s[k]})}/>{k==='logX'?'横':'纵'}轴对数</label>)}
 <button disabled={!past.length} onClick={()=>{update(past.at(-1)!);history(past.slice(0,-1))}}>回退参数</button>
 {save&&<PlotSync save={save} spec={s} ready={!data && !!result.p}/>}</div>
 {model==='solution'&&s.mix?<Mixture mix={s.mix} set={mix=>change({mix,hidden:[],logX:false,logY:false})} difference={result.p?.difference} result={result.p?.snapshot}/>:data?<details open><summary>粘贴表格或选择本地文件 · 仅本次绘图</summary>
 <textarea value={input} onChange={e=>{load.current++;setInput(e.target.value)}}/>
 <input type="file" accept=".csv,.tsv" onChange={async e=>{
 const file=e.target.files?.[0],id=++load.current
 if(!file)return
 if(file.size>2000000)return fail('文件超过 2 MB')
 try{const str=await file.text();if(load.current===id){setInput(str);setData(str||' ');fail('')}}catch{if(load.current===id)fail('读取失败')}
 }}/><button onClick={()=>{load.current++;setData(input||' ');if(job?.error&&job.data===input){finish(undefined);retryJob(n=>n+1)}fail('')}}>更新数据</button><button onClick={()=>{load.current++;if(pending.current){pending.current.terminate();pending.current=null;finish({data,error:'已取消'})}fail('已取消读取')}}>取消读取</button>{error}</details>:
 <div className="plotbar">{model==='expression'&&<label title="sin cos ln exp sqrt abs log10，分号分隔多条曲线">y = <input aria-label="表达式" value={s.formula??''} onChange={e=>change({formula:e.target.value})}/></label>}
 {(['min','max'] as const).map(k=><label key={k}>{k==='min'?'起点':'终点'} <input type="number" value={s[k]??''} placeholder="自动" onChange={e=>change({[k]:e.target.value?+e.target.value:undefined})}/></label>)}
 {params.map(p=><label key={p.id}>{p.label} {s.params?.[p.id]??p.initial} {p.unit}<input type="range" min={p.min} max={p.max} step={p.step} value={s.params?.[p.id]??p.initial} onChange={e=>change({params:{...s.params,[p.id]:+e.target.value}})}/></label>)}</div>}
 {result.p?<>{result.p.warning}<Graph key={model+Boolean(data)+(model==='solution'?JSON.stringify(s.mix):'')} p={result.p} s={s} change={change}/></>:<p role="alert">{result.error}</p>}
 </div>
}
