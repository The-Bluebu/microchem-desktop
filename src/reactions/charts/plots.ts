import {lab,labEdit} from './lab'
import {quantum,quantumEdit} from './quantum'
import {spectral,spectrumEdit} from './spectra'
import {organic,orgEdit} from './organic'
import {orbital} from './orbital'
import {rates,ratePlot} from './rates'
import {linkSchema,linkedPlot} from './linked'
import {dose,mixture,solutionPlot,type Snapshot} from './solution'
import {z} from 'zod'
import {chartPresets,computeChart,defaultChartParameters} from './chartData'
import {phosphateAtPh,phosphateBoundary,phosphatePka,phosphateSource,phosphateSpecies} from '../expansion/phosphate-equilibrium/phosphateModel'
import {analyse,bisect,compile,sample,type Row} from './numeric'
export const models=['phosphate','titration','weak-titration','speciation','common-ion','expression','solution'] as const
export const plotInput=z.strictObject({
 link:linkSchema.optional(),mix:mixture.optional(),append:dose.optional(),
 version:z.literal(1).optional(),id:z.literal('plot-main').optional(),lab:lab.optional(),quantum:quantum.optional(),spectrum:spectral.optional(),org:organic.optional(),orb:orbital.optional(),kinetics:rates.optional(),model:z.enum([...models,'rates','orbital','organic','spectrum','lab','quantum']).optional(),formula:z.string().max(200).optional(),
 min:z.number().finite().optional(),max:z.number().finite().optional(),count:z.number().int().min(3).max(10000).optional(),
 params:z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,31}$/),z.number().finite()).optional(),
 hidden:z.array(z.number().int().min(0).max(7)).max(8).optional(),logX:z.boolean().optional(),logY:z.boolean().optional()
})
// Accept a list of functions only at the agent boundary. Persist the canonical spec.
const concentration=z.number().finite().nonnegative()
const titration=z.strictObject({
 initial:z.array(z.strictObject({reagent:dose.shape.reagent,ml:z.number().positive(),M:concentration})).min(1).max(15),
 titrant:z.strictObject({reagent:dose.shape.reagent,maxMl:z.number().positive(),M:concentration.positive()})
})
export const chartRequest=z.preprocess(value=>{
 if(!value||typeof value!=='object'||Array.isArray(value))return value
 const v=value as Record<string,unknown>
 if(v.titration!==undefined&&v.mix===undefined&&v.link&&(v.model==='solution'||v.model==='titration'||!v.model)){
  const parsed=titration.safeParse(v.titration)
  if(!parsed.success)return value
  const {initial,titrant}=parsed.data
  const rest={...v};delete rest.titration
  return {...rest,model:'solution',mix:{temperature:25,doses:[...initial.map(d=>({reagent:d.reagent,ml:d.ml,mmol:d.ml*d.M})),
   {reagent:titrant.reagent,ml:titrant.maxMl,mmol:titrant.maxMl*titrant.M}]}}
 }
 if(v.model!=='expression'||v.formula!==undefined||!Array.isArray(v.params))return value
 if(!v.params.length||v.params.length>6||!v.params.every(f=>typeof f==='string'&&f.length<=200&&!f.includes(';')))return value
 return {...v,params:undefined,formula:v.params.join(';')}
},plotInput.omit({lab:true,quantum:true}).extend({labEdit:labEdit.optional(),quantumEdit:quantumEdit.optional(),spectrumEdit:spectrumEdit.optional(),orgEdit:orgEdit.optional(),orbEdit:orbital.omit({revision:true,hash:true,field:true}).partial().optional(),rateEdit:rates.omit({revision:true}).partial().optional(),changeM:z.strictObject({reagent:dose.shape.reagent,M:concentration.positive()}).optional(),seekPh:z.number().finite().min(0).max(14).optional()}))
export type Spec=z.infer<typeof plotInput>
export interface Plot {expression?:true;difference?:string;snapshot?:Snapshot;fraction?:boolean;title:string;version:string;source:string;unit:string;x:string;names:readonly string[];rows:Row[];markers:number[];right?:string;warning?:string}
export function analysePlot(p:Plot,rows:Row[],j:number,k:number|undefined,index:number){
 const functions=p.expression?p.names.map(compile):[]
 return analyse(rows,j,k,index,functions.length&&k!==undefined?x=>functions[j]!(x)-functions[k]!(x):undefined)
}
export function expressionReport(p:Plot,hidden:number[]=[]){
 const [j,k]=p.names.map((_,i)=>i).filter(i=>!hidden.includes(i))
 if(!p.expression||j===undefined)return ''
 const stats=analysePlot(p,p.rows,j,k,Math.floor(p.rows.length/2))
 const fmt=(x:number)=>Number(x.toPrecision(7))
 const list=(xs:number[])=>xs.slice(0,8).map(fmt).join('、')||'未检出'
 const ends=[p.rows[0],p.rows.at(-1)].flatMap(row=>{
  const y=row?.values[j]
  return row&&typeof y==='number'&&Number.isFinite(y)?['x='+fmt(row.x)+' 时 y='+fmt(y)]:[]
 })
 return p.names[j]+' · '+ends.join('，')+' · '+p.names[j]+' 的区间积分（梯形近似）'+(Number.isFinite(stats.area)?fmt(stats.area):'不可用，存在断点或超限')+
   '，局部极值位置 x ≈ '+list(stats.extrema)+(k===undefined?'':'。与 '+p.names[k]+' 的交点横坐标 x ≈ '+list(stats.cross))+
   '。各列前 8 项，有限采样可能遗漏切点或窄峰。'
}
export function makePlot(s:Spec,signal?:AbortSignal):Plot{
 const {model,params={}}=plotInput.parse(s)
 if(model==='lab')throw Error('请打开组合实验')
 if(model==='quantum')throw Error('请在量子化学画布查看')
 if(model==='spectrum')throw Error('请在光谱画布查看')
 if(model==='organic')throw Error('请在结构推断画布查看')
 if(model==='orbital')throw Error('请在三维画布查看轨道')
 if(model==='rates'){
  if(!s.kinetics||Object.keys(s).some(k=>!['id','version','model','kinetics'].includes(k)))throw Error('动力学仅接受版本化模型参数')
  return ratePlot(s.kinetics,signal)
 }
 if(s.kinetics)throw Error('模型参数不匹配')
 if(s.link&&model!=='solution')throw Error('仅溶液支持滴定联动')
 if(s.append||model!=='solution'&&s.mix)throw Error('投料参数须用于溶液平衡')
 if(model==='solution'){
  if(!s.mix||s.formula||s.params||s.min!==undefined||s.max!==undefined||s.count!==undefined)throw Error('请提供投料与体积，不能同时指定 pH 或横轴')
  if(s.link&&(s.logX||s.logY||s.hidden?.length))throw Error('联动图请使用视图和横轴切换，不支持对数或隐藏单线')
  if(s.link)return linkedPlot(s.mix,s.link)
  const plot=solutionPlot(s.mix)
  if(s.hidden?.some(i=>i>=plot.names.length)||plot.names.every((_,i)=>s.hidden?.includes(i)))throw Error('请保留有效的可见系列')
  if(s.logX||s.logY&&plot.rows.some(r=>r.values.some((v,i)=>!s.hidden?.includes(i)&&v<=0)))throw Error('对数轴要求全部可见值为正')
  return plot
 }
 if(model!=='expression'&&s.formula!==undefined||model==='expression'&&Object.keys(params).length)throw Error('模型与输入类型不符')
 if(!model)throw Error('需要图表模型')
 let plot:Plot
 if(model==='expression'){
  const fs=(s.formula??'').split(';').map(compile)
  if(fs.length>6)throw Error('最多六条曲线')
  const rows=sample(s.min??-2,s.max??2,s.count??801,x=>fs.map(f=>{const y=f(x);return Number.isFinite(y)?y:NaN}))
  for(let i=1;i<rows.length;i++){
   const a=rows[i-1]!,b=rows[i]!
   fs.forEach((f,j)=>{
    const mid=f((a.x+b.x)/2)
    if(!Number.isFinite(b.values[j])||!Number.isFinite(mid)||a.values[j]!*b.values[j]!<0&&bisect(f,a.x,b.x).error)b.values[j]=NaN
   })
  }
  plot={expression:true,title:'函数图像',version:'1',unit:'y',x:'x',names:s.formula!.split(';'),rows,markers:[],source:'本机计算 · 无量纲表达式，有限采样不能识别所有奇点。'}
 }else if(model==='phosphate'){
  const total=params.total??.01
  if(total<.001||total>.05||Object.keys(params).some(k=>k!=='total'))throw Error('磷酸总浓度须为 0.001–0.05 mol/L')
  const rows=sample(0,14,s.count??281,x=>phosphateAtPh(total,x).fractions)
  plot={title:'磷酸 · 四种形态的分布分数',version:'1',fraction:true,unit:'分布分数 α',x:'pH',rows,names:phosphateSpecies,markers:phosphatePka,source:phosphateSource.title+' · '+phosphateSource.locator+'。'+phosphateBoundary+' 相邻形态等量处为 pKa。'}
 }else{
  const defaults=defaultChartParameters(model)
  if(Object.keys(params).some(k=>!Object.hasOwn(defaults,k)))throw Error('模型参数不匹配')
  const {points,marker}=computeChart(model,{...defaults,...params})
  const p=chartPresets[model]
  plot={title:p.title,unit:[p.y.label,p.y.unit].filter(Boolean).join(' / '),x:[p.x.label,p.x.unit].filter(Boolean).join(' / '),names:p.series.map(a=>a.label),version:p.version,source:p.assumptions+' '+(p.source?.title??''),rows:points,markers:marker?[marker.x]:[]}
 }
 if(model!=='expression')plot.rows=plot.rows.filter(r=>r.x>=(s.min??-Infinity)&&r.x<=(s.max??Infinity))
 if(plot.rows.length<2||!plot.names.some((_,i)=>!s.hidden?.includes(i))||s.hidden?.some(i=>i>=plot.names.length))throw Error('请检查区间或可见系列')
 if(s.logX&&plot.rows[0]!.x<=0||s.logY&&plot.rows.some(r=>r.values.some((y,i)=>!s.hidden?.includes(i)&&y<=0)))throw Error('对数轴要求正值，请调整区间')
 return plot
}
export function table(text:string):Plot{
 if(text.length>2000000)throw Error('表格过大')
 const [head,...lines]=text.trim().split(/\r?\n/).map(s=>s.split(/[,\t]/).map(x=>x.trim()))
 if(!head||head.length<2||head.length>9||new Set(head).size!==head.length||head.some(x=>!x||x.length>60||/^[=+@-]|["<>]|:\/\//.test(x)))throw Error('列名重复、为空或不安全。请使用 名称[单位] 格式')
 const names=head.slice(1)
 const units=names.map(n=>n.match(/\[([^\]]+)\]$/)?.[1]??'无量纲')
 if(new Set(units).size>2||units.some((v,i)=>i>0&&v!==units[0]&&v!==units.at(-1)))throw Error('单位冲突，请分组排列，最多两种纵轴单位')
 const right=units.findIndex(v=>v!==units[0])
 if(right>=0&&units.slice(right).some(v=>v===units[0]))throw Error('单位冲突，请将右轴系列放在末尾')
 if(lines.length<2||lines.length>10000)throw Error('需要 2–10000 行数据')
 let prev=-Infinity,missing=0
 const rows=lines.map((line,i)=>{
  if(line.length!==head.length||!line[0])throw Error('缺少列或横坐标，行 '+(i+2))
  const [x,...values]=line.map(t=>{
   if(!t){missing++;return NaN}
   if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(t)||!Number.isFinite(+t))throw Error('非数值或公式，行 '+(i+2))
   return +t
  })
  if(!(x!>prev))throw Error('横坐标须严格递增')
  prev=x!
  return {x:x!,values}
 })
 return {version:'1',title:'表格数据',x:head[0]!,unit:units[0]!,right:right<0?undefined:units[right],names,rows,markers:[],source:'教师输入 · 数据待核验，按列名末尾 [单位] 区分左右轴。',warning:missing?'缺失 '+missing+' 点，已分段。':''}
}
export function csv(p:Plot){
 const esc=(s:string)=>'"'+(/^[\s=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
 return [[p.x,...p.names].map(esc).join(','),...p.rows.map(r=>[r.x,...r.values].map(v=>Number.isFinite(v)?v:'').join(','))].join('\r\n')
}
export function readSpec(notes:{id:string;text:string}[]){
 const note=notes.find(n=>n.id==='plot-main')
 if(note)try{const spec=plotInput.parse(JSON.parse(note.text))
 if(spec.version===1&&spec.id==='plot-main'&&spec.model){return spec}}catch{return undefined}
}
