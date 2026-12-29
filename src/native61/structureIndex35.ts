import {sparse35} from './sparse35'
import {tokens35} from './tokens35'
import {atomClue35} from './atomClue35'
import type {Resource} from './contracts'
import {norm} from './notation'

function key(counts:Record<string,number>){
  return Object.entries(counts).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+v).join('/')
}
function composition(formula:string){
  const text=norm(formula)
  if(!/^(?:[A-Z][a-z]?\d*)+$/.test(text))return ''
  const c:Record<string,number>={}
  for(const [,symbol,n] of text.matchAll(/([A-Z][a-z]?)(\d*)/g)){
    if(c[symbol!]!==undefined)return ''
    c[symbol!]=Number(n||1)
  }
  return key(c)
}
export class StructureIndex35{
  private vectors:ReturnType<typeof sparse35>
  private atoms=new Map<string,string[]>()
  private formulas=new Map<string,string[]>()
  constructor(rows:Iterable<{resource:Resource;tags:string[]}>){
    const docs=new Map<string,string[]>()
    for(const {resource:r,tags} of rows){
      if(!['crystal','molecule'].includes(r.kind))continue
      const f=r.formulas[0]??''
      const tokens=[r.title,...r.aliases.filter(x=>x.length<=28),...r.facts,...tags,f].flatMap(tokens35)
      docs.set(r.id,tokens)
      const k=composition(f)
      if(k)this.atoms.set(k,[...(this.atoms.get(k)??[]),r.id])
      const literal=norm(f)
      if(literal)this.formulas.set(literal,[...(this.formulas.get(literal)??[]),r.id])
    }
    this.vectors=sparse35(docs)
  }
  vector(text:string){return this.vectors(tokens35(text))}
  related(text:string){
    const hints=new Map<string,string>()
    const atoms=atomClue35(text)
    if(atoms&&!/电荷|离子|正电|负电|反应|[+−-]/.test(text)){
      for(const id of this.atoms.get(key(atoms))??[])hints.set(id,'原子计数相符，结构和电荷待核')
    }
    const formulas=norm(text).match(/(?:[A-Z][a-z]?\d*){2,}/g)??[]
    if(formulas.length===1&&!/[+−\-→⇌·]|水合|晶型|价态|离子|生成|反应|制取/.test(text)){
      for(const id of this.formulas.get(formulas[0]!)??[])hints.set(id,'原句包含结构式线索，需核对角色')
    }
    return hints
  }
}
