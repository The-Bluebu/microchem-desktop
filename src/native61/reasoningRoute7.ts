import {family7} from './family7'
import {formulaTag7} from './formulaTag7'
import {recall7} from './recall7'
import type {Resource,Hit} from './contracts'

const digits=(s:string)=>s.replace(/[₀-₉]/g,c=>String(c.charCodeAt(0)-0x2080))
type Entry={resource:Resource}
export function reasoningRoute7(query:string,rows:Iterable<Entry>):Hit[]{
 // Questions that seek a substance identity must keep the chemistry candidates first.
 if(/哪(?:一)?种|哪个(?:物质|分子|晶体|化合物|元素)|寻找物质|什么物质/.test(query))return []
 if(query.length<4||query.length>512||/不要|无需|不必|[⁺⁻→⇌]|异构|晶型|价态|化学式|反应式|(?:[A-Za-z0-9])[+-]/.test(query))return []
 const families=family7(query)
 if(/结构|几何|空间/.test(query)&&!families.includes('molecular-geometry'))families.push('molecular-geometry')
 if(/几何|空间|排布/.test(query)&&!families.includes('organic-geometry'))families.push('organic-geometry')
 if(!families.length)return []
 const text=digits(query)
 const entries=Array.from(rows,r=>r.resource)
 const topics=entries.filter(r=>r.kind==='reference'&&r.id.startsWith('reasoning:')&&families.includes(r.semantics?.moduleId??''))
 const evidence=recall7(query,topics.map(r=>({id:r.id,text:[r.title,...r.facts,...r.semantics?.objectives??[]].join(' ')})))
 const hits:{hit:Hit;at:number;weight:number}[]=[]
 for(const r of topics){
  const mod=r.semantics!.moduleId
  const subject=digits(r.semantics!.subject||'')
  const names=new Set<string>()
  const title=r.title.split(' · ').at(-1)??''
  const primary=title.split(/：|完整常规|逐层堆积|空间约束|从结构到|与分子晶体/)[0]!
  if(primary.length>1)names.add(digits(primary))
  if(mod==='structure-property'){
   for(const concept of r.semantics?.concepts??[]){
    for(const item of entries){
     if(item.kind==='crystal'&&item.id.startsWith('structure:')){
       const mineral=item.title.split('（')[0]!
       if(mineral.length>=2&&concept.startsWith(mineral))names.add(mineral)
     }
     if(item.kind!=='molecule'||!item.id.startsWith('structure:')||!concept.startsWith(item.title+'分子'))continue
     names.add(item.title+'分子')
     if(item.title.length===1&&text.startsWith(item.title+'的'))names.add(item.title+'的')
    }
   }
  }
  if(primary.length===1&&text.includes(primary+'分子'))names.add(primary+'分子')
  if(mod==='molecular-geometry')for(const tag of formulaTag7(subject))names.add(tag)
  if(mod==='crystal-packing')for(const name of r.semantics?.concepts??[])if(name.endsWith('堆积'))names.add(name.replace(/(?:逐层)?堆积$/,''))
  if(subject.length>=2)names.add(subject)
  // One-way discovery only. Never equate crystal polymorphs or organic isomers by formula.
  if((mod==='molecular-geometry'||mod==='unit-cell')&&subject.length>=2){
   const type=mod==='unit-cell'?'crystal':'molecule'
   for(const item of entries){
    if(item.kind!==type||!item.id.startsWith('structure:')||digits(item.formulas[0]??'')!==subject)continue
    const base=item.title.split(/[（(]/)[0]!
    if(base.length===1&&text.includes(base+'分子')&&mod==='molecular-geometry')names.add(base+'分子')
    if(base.length<2||!text.includes(base))continue
    const phase=item.title.match(/[（(]([^）)]+)[）)]/)?.[1]
    if(phase&&!title.includes(phase)&&entries.some(x=>x.kind===type&&x.title.startsWith(base+'（')&&x.title!==item.title))continue

    if(entries.some(x=>x.kind===type&&x.title.startsWith(base+'（')&&x.title!==item.title&&text.includes(x.title.split('（')[1]!.split('）')[0]!)))continue
    names.add(base)
   }
  }
  const matches=[...names].filter(name=>name.length>=2&&(/^[A-Za-z0-9]+$/.test(name)?text.match(/[A-Za-z0-9]+/g)?.includes(name):text.includes(name)))
  const score=evidence.find(x=>x.id===r.id)?.score??0
  if(!matches.length)continue
  hits.push({hit:{resource:r,reason:'原生推演 · '+matches.join('、')+'，请核对模型范围',score:88},
    at:Math.min(...matches.map(x=>text.indexOf(x))),weight:score})
 }
 return hits.sort((a,b)=>a.at-b.at||b.weight-a.weight||a.hit.resource.id.localeCompare(b.hit.resource.id)).slice(0,2).map(x=>x.hit)
}
