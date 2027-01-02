import {z} from 'zod'
import {kineticAssumptions,solveFirstOrder} from '../expansion/kinetics/kineticsModel'
import {makeCatalysisModel,makeHessModel} from '../thermal/thermalModel'
import type {Plot} from './plots'

export const modes={zero:'零级',first:'一级',second:'二级',reverse:'可逆',chain:'串联',split:'并联'}
export type Mode=keyof typeof modes
export const units={zero:'mol/L/s',first:'1/s',second:'L/mol/s',reverse:'1/s',chain:'1/s',split:'1/s'} as const
export const rates=z.strictObject({
 revision:z.literal(1),kind:z.enum(['zero','first','second','reverse','chain','split']),
 initial:z.number().min(.001).max(1),k:z.number().min(1e-10).max(1e6),unit:z.enum(['mol/L/s','L/mol/s','1/s']),
 k2:z.number().min(1e-10).max(1e6),T:z.number().min(260).max(350),compare:z.number().min(260).max(350),
 duration:z.number().positive().max(3600),time:z.number().nonnegative(),
 H:z.number().min(-30).max(30),S:z.number().min(-100).max(100).nullable(),barrier:z.number().min(65).max(75),
 factor:z.union([z.literal(.5),z.literal(1),z.literal(2)]),back:z.boolean()
})
export type Rates=z.infer<typeof rates>
export const base:Rates={revision:1,kind:'reverse',initial:.4,k:.05,unit:'1/s',k2:.02,T:300,compare:315,duration:100,time:5,H:-10,S:-25,barrier:75,factor:1,back:false}
const R=kineticAssumptions.gasConstantJMolK
export function thermo(q:Rates,T:number,Q?:number){
 if(T<260||T>350||!Number.isFinite(T))throw Error('温度仅限 260–350 K')
 if(q.S===null)throw Error('缺少标准熵变，不能计算 ΔG° 和 K')
 if(Q!==undefined&&(!(Q>0)||!Number.isFinite(Q)))throw Error('Q 必须有限且大于零')
 const m=q.factor*(q.back?-1:1),H=m*q.H,S=m*q.S,G=H-T*S/1000
 return {H,S,G,K:Math.exp(-G*1000/(R*T)),actual:Q===undefined?undefined:G+m*R*T*Math.log(Q)/1000}
}
const matrix={single:[[-1],[1],[0]],reverse:[[-1,1],[1,-1],[0,0]],chain:[[-1,0],[1,-1],[0,1]],split:[[-1,-1],[1,0],[0,1]]}
export function runRates(input:Rates,T=input.T,cat=false,signal?:AbortSignal){
 const q=rates.parse(input),{kind,initial,duration}=q
 if(q.time>duration||duration<.001)throw Error('检查时间须在模拟区间内，时长至少 0.001 s')
 if(units[kind]!==q.unit)throw Error('速率常数量纲不符，需 '+units[kind])
 if(signal?.aborted)throw Error('已取消')
 const reversible=kind==='reverse'
 if(cat&&!reversible)throw Error('催化对照仅支持可逆模型')
 const energy=makeCatalysisModel(q.H,q.barrier)
 const barrier=energy.barriers[cat?'catalyzed':'uncatalyzed']
 const first=solveFirstOrder({temperatureK:T,concentrationMolL:initial})
 const k=reversible?q.k*Math.exp(1000*(energy.barriers.uncatalyzed.forward/300-barrier.forward/T)/R):q.k*first.rateConstantPerSecond/.05
 const K=reversible?thermo({...q,factor:1,back:false},T).K:undefined
 const k2=K?k/K:q.k2*first.rateConstantPerSecond/.05
 const stoich=matrix[kind==='chain'||kind==='split'||kind==='reverse'?kind:'single']
 const flux=([a,b]:number[])=>[k*(kind==='zero'?Number(a!>0):kind==='second'?a!**2:a!),stoich[0]!.length===1?0:k2*(kind==='split'?a!:b!)]
 function derivative(y:number[]){
  const v=flux(y)
  return stoich.map(row=>row.reduce((s,x,j)=>s+x*v[j]!,0))
 }
 const add=(y:number[],d:number[],h:number)=>y.map((v,i)=>v+h*d[i]!)
 function rk(y:number[],h:number){
  const a=derivative(y),b=derivative(add(y,a,h/2)),c=derivative(add(y,b,h/2)),d=derivative(add(y,c,h))
  return y.map((v,i)=>v+h*(a[i]!+2*b[i]!+2*c[i]!+d[i]!)/6)
 }
 const limit=kind==='second'?2*k*initial:k+k2
 const numerical=kind!=='zero'&&kind!=='first'
 const unstable=()=>Error('速率尺度过大或系统可能刚性，显式积分停止。请缩短时长或降低速率常数。')
 if(numerical&&limit*duration>12000)throw unstable()
 function advance(y:number[],start:number,end:number){
  let steps=0
  const dt=end-start
  if(kind==='zero'){const a=end>=initial/k?0:initial-k*end;return [a,initial-a,0]}
  if(kind==='first'){const p=first.at(end*q.k/.05);return [p.reactantMolL,p.productMolL,0]}
  let t=0,h=Math.min(dt,.8/limit)
  while(t<dt){
   if(signal?.aborted)throw Error('已取消')
   if(++steps>40000||t+h===t)throw unstable()
   const full=rk(y,h),half=rk(rk(y,h/2),h/2)
   const err=Math.max(...half.map((v,i)=>Math.abs(v-full[i]!)/(15*(1e-12+1e-9*Math.abs(v)))))
   if(!Number.isFinite(err))throw unstable()
   if(err<=1&&half.every(v=>v>=0)){y=half;t+=h}
   else if(half.some(v=>v<0)){h/=2;continue}
   h=Math.min(dt-t,.8/limit,h*Math.min(2,.9*Math.max(err,1e-8)**(-.2)))
  }
  return y
 }
 function point(t:number,y:number[]){
  const v=flux(y)
  return {t,y,v,loss:v[0]!+(kind==='split'?v[1]!:reversible?-v[1]!:0),error:Math.abs(y.reduce((a,b)=>a+b,0)-initial)}
 }
 let y=[initial,0,0],last=0
 const times=Array.from({length:241},(_,i)=>duration*(i/240))
 if(kind!=='zero'){
  const early=Math.min(duration,6/(kind==='first'?k:limit))
  if(early<duration)for(let i=1;i<=80;i++)times.push(early*(i/80))
 }
 if(kind==='zero'&&initial/k<duration)times.push(initial/k)
 const points=[...new Set(times)].sort((a,b)=>a-b).map(t=>{y=advance(y,last,t);last=t;return point(t,y)})
 const at=(t:number)=>{
  if(!Number.isFinite(t)||t<0||t>duration)throw Error('时间越界')
  const p=points[points.findIndex(r=>r.t>t)-1]??points[points.length-1]!
  return t===p.t?p:point(t,advance(p.y,p.t,t))
 }
 const half=kind==='zero'?initial/(2*k):kind==='second'?1/(initial*k):kind==='split'?Math.LN2/(k+k2):K?K>1?Math.log(2*K/(K-1))/(k+k2):null:Math.LN2/k
 return {T,points,at,k,k2,K,half,energy,barrier,error:Math.max(...points.map(p=>p.error))}
}
export function ratePlot(q:Rates,signal?:AbortSignal):Plot{
 const a=runRates(q,q.T,false,signal),p=a.at(q.time)
 const format=(x:number)=>Number(x.toPrecision(6))
 let report=modes[q.kind]+' · 教学参数 · '+q.T+' K · '+q.time+' s，'+(q.kind==='chain'||q.kind==='split'?'A/B/C 浓度 ':'A/B 浓度 ')+p.y.slice(0,q.kind==='chain'||q.kind==='split'?3:2).map(format).join(' / ')+' mol/L，A 净消耗速率 '+format(p.loss)+' mol/L/s。'
 if(a.half!==null)report+=' 基准 A 半衰期 '+format(a.half)+' s。'
 if(q.kind==='split'){
  report+=' 两支路活化能均取 50 kJ/mol，升温时两个速率常数按相同比例增加，选择性不变。'
  report+=q.time>0?'此时 B/C = '+format(a.k/a.k2)+'。':'初始两种产物均为零。'
 }
 if(q.kind==='reverse'){
  const cat=runRates(q,q.T,true,signal),other=runRates(q,q.compare,false,signal)
  for(const [index,m] of [a,cat,other].entries()){
   const r=m.at(q.time)
   report+='\n'+['基准','同温催化','温度对照'][index]+' '+m.T+' K，K = '+format(m.K!)+
    '，平衡 B '+format(q.initial*m.K!/(1+m.K!))+' mol/L，当前 B '+format(r.y[1]!)+' mol/L，正逆速率 '+r.v.map(format).join(' / ')+' mol/L/s。'
  }
  report+='\n催化降低正逆能垒，加快趋近平衡，不改变同温平衡。'
  if(q.compare!==q.T)report+=(q.compare>q.T?'升温':'降温')+(q.H===0?'时恒焓模型的 K 不变。':(q.compare-q.T)*q.H>0?'使 K 增大，平衡向 B 移动。':'使 K 减小，平衡向 A 移动。')
 }
 return {title:'动力学与热力学 · '+modes[q.kind],version:'1',unit:'mol/L',x:'时间 / s',source:report,names:['A','B','C'],markers:[],rows:a.points.map(p=>({x:p.t,values:p.y}))}
}
export function carbonHess(q:Rates){
 const route=makeHessModel(q.factor,q.back)
 // S°(CO2,g) − S°(O2,g) − S°(graphite), 298.15 K, 1 bar
 return {...route,...thermo({...q,H:route.direct.delta/(q.factor*(q.back?-1:1)),S:213.785-205.152-5.6},298.15)}
}
