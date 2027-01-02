import {z} from 'zod'
import {apiRequest} from '../../chemistry/http'
export const features=['醇羟基','酚羟基','羧酸','酯','醚','酰胺','胺','烯键','炔键','芳香六碳环','醛','酮','卤代','伯醇','仲醇','叔醇','腈','甲酸酯','酚酯','邻位','间位','对位','羟基酮','过氧键','烯醇','同碳二羟基','氨基酸','邻二醇','环','小环','可旋转键','手性中心','氢组','共轭键','氢数','碳数','孤碳','伯碳','仲碳','叔碳','季碳','芳香烃','烷烃','环烷烃','烯烃','二烯烃','炔烃','多元醇','多元羧酸','羟基酸','最长碳链'] as const
export const tests=['加聚位','缩聚位','碳质量分数','银镜','水解后银镜','钠放氢','碱耗','碳酸氢钠','析银','水解','酯化位','酚显色位','铜还原','氧化成醛','碳碳加氢','溴水','酸性高锰酸钾','消去','相对分子质量','燃烧CO2','燃烧水'] as const
export const predicate=z.strictObject({name:z.enum([...features,...tests]),op:z.enum(['=','≠','≥','≤']),value:z.number().min(0).max(2000)})
export const filters=z.array(z.array(predicate).min(1).max(5)).max(16)
export type Profile={tags:Record<string,number>;props:Record<string,number>;ratio:number[];rings:number[];route:Record<string,string[]>}
type Row=Profile&{smiles:string;coords:[number,number,string][];edges:[number,number,number][]}
type Data={rows:Row[];meta:{trace:number[];attempts:number;dbe:number};problem?:string}
type Args={text:string;constraints:Record<string,number|undefined>;filters?:z.infer<typeof filters>;ratio?:number[];product?:string}
const cache=new Map<string,Data>()
export async function catalogue(q:Args,signal:AbortSignal){
 const text=q.text.normalize('NFKC').trim()
 const data=cache.get(text)??await apiRequest<Data>('/api/chem/organic',{method:'POST',signal,body:JSON.stringify({mode:'catalog',text,constraints:{},index:0,hit:0,frames:false})})
 signal.throwIfAborted()
 if(data.problem)throw Error(data.problem)
 if(!cache.has(text)&&cache.size>=4)cache.delete(cache.keys().next().value!)
 cache.set(text,data)
 return select(data,q)
}
function ratio(ns:number[]){
 const gcd=(a:number,b:number):number=>b?gcd(b,a%b):a
 const d=ns.reduce(gcd)
 return ns.map(n=>n/d).sort((a,b)=>a-b).join(':')
}
export function select(data:Data,q:Args){
 const clauses=[...Object.entries(q.constraints).map(([name,value])=>[{name,op:'=',value:value!}]),...q.filters??[]]
 const titles=clauses.map(c=>c.map(t=>t.name+t.op+t.value).join(' 或 '))
 if(q.ratio)titles.push('氢比 '+ratio(q.ratio))
 if(q.product)titles.push('产物 '+q.product)
 const rows=data.rows.map(x=>{
  const checks=clauses.map(c=>{
   const results=c.map(({name,op,value})=>{
    const a=(features as readonly string[]).includes(name)?name==='最长碳链'&&x.rings.length?undefined:x.tags[name]??0:x.props[name]
    return a===undefined?0:(op==='='?a===value:op==='≠'?a!==value:op==='≥'?a>=value:a<=value)?1:-1
   })
   return Math.max(...results)
  })
  if(q.ratio)checks.push(x.ratio.length&&ratio(x.ratio)===ratio(q.ratio)?1:-1)
  if(q.product)checks.push(Object.values(x.route).flat().includes(q.product)?1:0)
  const score=Math.min(1,...checks)
  return {...x,checks,score,keep:score===1,reason:checks.map((n,i)=>n===1?'':titles[i]+(n===0?' 待核':' 不符')).filter(Boolean).join('；')||'满足'}
 })
 const yes=rows.filter(x=>x.keep).length,maybe=rows.filter(x=>!x.score).length
 const summary='DBE '+data.meta.dbe+' · 固定价态构造 '+rows.length+' · 满足 '+yes+' · 排除 '+(rows.length-yes-maybe)+' · 待核 '+maybe+(!yes&&!maybe?' · 限定范围内无解':'')
 return {rows,titles,summary,meta:data.meta}
}
export type Selection=ReturnType<typeof select>
