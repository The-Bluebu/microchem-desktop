import {z} from 'zod'
import {apiRequest} from '../../chemistry/http'
export const molecule=z.strictObject({smiles:z.string().min(1).max(90).regex(/^[A-Za-z0-9@+\-[\]()=#/\\]+$/),charge:z.number().int().min(-2).max(2),spin:z.number().int().min(1).max(3)})
export const quantum=z.strictObject({
 revision:z.literal(1), molecules:z.array(molecule).min(1).max(3),level:z.enum(['quick','standard','fine']),opt:z.boolean(),
 view:z.enum(['esp','density','HOMO','LUMO','pair','slice','difference']),range:z.number().min(.005).max(1),opacity:z.number().min(.15).max(1),
 unit:z.enum(['au','V']),channel:z.number().int().min(0).max(1),index:z.number().int().positive().max(110).optional(),
 receipts:z.array(z.string().max(350)).max(3).optional()
})
export const quantumEdit=quantum.omit({revision:true,receipts:true}).partial()
export type Q=z.infer<typeof quantum>
export const seed:Q={revision:1,molecules:[{smiles:'O',charge:0,spin:1}],level:'standard',opt:false,view:'esp',range:.08,opacity:.9,unit:'au',channel:0}
export type Mesh={v:number[][];f:number[]}
export type Result={xtb:number|null;fingerprint:string;identity:string;formula:string;geometry:string;engine:string;rdkit:string;method:string;basis:string;nao:number;energy:number;before:number;cycles:number;s2:number;dip:number[];charge:number;spin:number;charges:number[];orders:number[][];atoms:string[];pos:number[][];initial:number[][];shell:Mesh;esp:number[];mos:Mesh[][];levels:{index:number;channel:number;occ:number;ev:number;tag:string;mesh:number;parity?:number;quarter?:number;half?:number;overlap?:number[][]}[];rho:number[][];delta:number[][]|null;origin:number[];plane:number;step:number;shape:number[];digest:string;worker:string;seconds:number;memory:number;problem?:string;converged:boolean}
export function key(q:Q){return JSON.stringify([q.molecules,q.level,q.opt])}
export function receipt(r:Result){return [r.identity,r.method,r.basis,r.engine,r.rdkit,r.fingerprint,r.worker].join(' ')}
export function summary(r:Result){
 return r.formula+' · '+r.method+'/'+r.basis+' · SCF 收敛 · '+r.energy.toFixed(6)+' Eh · |μ| '+Math.hypot(...r.dip).toFixed(4)+' D'+(r.charge?'（离子依赖原点）':'')+' · 表面势 '+Math.min(...r.esp).toFixed(4)+' 至 '+Math.max(...r.esp).toFixed(4)+' a.u.'+(r.xtb!=null?' · 独立 GFN2-xTB 单点 '+r.xtb.toFixed(6)+' Eh':'')
}
const cache=new Map<string,Result>()
export async function compute(q:Q,signal:AbortSignal,progress?:(n:number)=>void){
 const results:Result[]=[]
 for(const m of q.molecules){
  signal.throwIfAborted()
  progress?.(results.length+1)
  const body=JSON.stringify({...m,level:q.level,opt:q.opt})
  const id=crypto.randomUUID()
  const stop=()=>void apiRequest('/api/chem/quantum/stop?task='+id,{method:'POST',body:'{}'}).catch(()=>{})
  signal.addEventListener('abort',stop,{once:true})
  const r=cache.get(body)??await apiRequest<Result>('/api/chem/quantum?task='+id,{method:'POST',body,signal}).finally(()=>signal.removeEventListener('abort',stop))
  signal.removeEventListener('abort',stop)
  signal.throwIfAborted()
  if(r.problem||!r.converged||!Number.isFinite(r.energy)||!r.esp.length)throw Error(r.problem||'计算未通过校验')
  if(!cache.has(body)&&cache.size>=5)cache.delete(cache.keys().next().value!)
  cache.set(body,r)
  if(q.view==='difference'&&!r.delta)throw Error('离子不使用中性原子参考态')
  if(['HOMO','LUMO','pair'].includes(q.view)&&!r.levels.some(l=>l.channel===q.channel&&l.mesh>=0&&(q.index&&q.view!=='pair'?l.index===q.index:l.tag===(q.view==='pair'?'HOMO':q.view))))throw Error('请检查自旋通道或轨道范围')
  results.push(r)
 }
 return results
}
