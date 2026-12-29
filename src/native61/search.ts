import {constrain} from './constraints'
import {promote7} from './promote7'
import {reasoningRoute7} from './reasoningRoute7'
import {measureIntent7} from './measureIntent7'
import {recall7} from './recall7'
import {describe} from './semantic4'
import {intent4} from './intent4'
import {rrf34} from './rrf34'
import {StructureIndex35} from './structureIndex35'
import {conventional,bonds} from './structuralNotation'
import {discover,mineralTitle} from './discovery34'
import {EvidenceIndex} from './evidenceIndex'
import {role33} from './role33'
import {shape} from './shape'
import {facets,descriptors} from './semantics'
import {coverageScore} from './coverageScore'
import { taskTerms } from './taskTerms'
import { focusTerms } from './termFocus'
import { overlap } from './termOverlap'
import type { Hit, Kind, Resource, SearchService } from './contracts'
import { expand } from './aliases'
import { lexical } from './lexical'
import { norm as fold } from './notation'
import { parseFormula, parseEquation, reactionSignature } from '../reactions/core'

// Mark explicit charge magnitudes before Unicode normalization can turn them into subscripts.
function norm(value: string) {
  return fold(value.replace(/([A-Za-z0-9)\]])\s+([2-9])\s*([−+-])(?=$|[^a-zA-Z0-9])/g,'$1^$2$3').replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)([⁺⁻])/gu,'^$1$2'))
    .replace(/(^|[^A-Za-z0-9])(Fe|Cu|Zn|Co|Ni|Mg|Al|Mn|Ca|Ba|Cr)([2-6])([+-])(?=$|[^A-Za-z0-9])/g, '$1$2^$3$4')
    .replace(/\^1?([+-])/g,'$1')
}
// An explicit scientific identifier is a constraint, not a suggestion.
// Use the existing local index for identity, including multiple isomers.
export function fixedIdentity(query:string){
  const raw=query.trim()
  if(!raw||raw.length>512||/[一-龥]/u.test(raw))return false
  if(canonical(raw)!==undefined)return true
  // Preserve explicit superscript charge before folding ambiguous ASCII.
  for(const form of new Set([raw,norm(raw)])){
    try{parseFormula(form);return true}catch{ /* try the alternate notation */ }
  }
  return false
}
function canonical(text: string) {
  if (!/→|⇌|->|<=>/.test(text)) return
  try {
    const parsed = parseEquation(text)
    const side = (terms: typeof parsed.reactants) => terms.map(t => ({ ...t, speciesId: norm(t.formula) }))
    return String(parsed.reversible) + reactionSignature({ reactants: side(parsed.reactants), products: side(parsed.products) }, 'ordered')
  } catch { return }
}

export function investigation(text:string){
  if(text.length<16||text.length>512||/[A-Zαβγ→⇌]|异构|价态|晶型|分子结构|晶体结构|晶胞|结构式|不同构型|不要实验|不需要实验|只看结构|顺式|反式/.test(text))return false
  return /变化|改变|调节|观察|比较|解释|测定|判断|对照|现象|条件|过程|曲线|如何|怎样|为什么/.test(text)&&/[，。？]|实验/.test(text)
}

export class ResourceIndex implements SearchService {
  private structural?:StructureIndex35
  private structures(){return this.structural??=new StructureIndex35(this.rows.values())}
  vector35(q:string){return this.structures().vector(q)}
  private evidence?:EvidenceIndex
  private literal=new Set<string>()
  private names=new Set<string>()
  private frequencies=new Map<string,number>()
  private dirty=true
  private labDocuments=new Map<string,string>()
  private labCandidates(query:string){
    return recall7(query,Array.from(this.labDocuments,([id,text])=>({id,text})))
  }
  private rows = new Map<string, { resource: Resource; terms: string[]; tags:string[]; chemistry: string[]; signature?: string }>()
  get(id: string) { return this.rows.get(id)?.resource }
  remove(id: string) { this.labDocuments.delete(id);this.rows.delete(id);this.structural=undefined;this.dirty=true }
  put(input: Resource) {
    const resource=describe(input)
    this.labDocuments.delete(resource.id)
    if(resource.kind==='experiment'&&resource.semantics?.evidence){
      this.labDocuments.set(resource.id,[resource.title,...resource.facts,resource.semantics.suggestedQuestion,...resource.semantics.evidence.map(x=>x[0])].join(' '))
    }
    const terms = [resource.title, ...resource.aliases, ...resource.facts].filter(Boolean)
    const chemistry = [...resource.formulas,...(resource.kind==='molecule'?conventional(resource.title):[]), ...terms.filter(t=>!resource.formulas.length||!/^([A-Z][a-z]?)+$/.test(t)||t===resource.title)].map(norm)
    this.structural=undefined;this.dirty=true
    this.rows.set(resource.id, { resource, terms, tags:descriptors(resource.title,resource.aliases), chemistry, signature: canonical(resource.formulas[0] ?? '') })
  }
  rankTerms(query:string,method:'ngram'|'bm25'='bm25',k=1.2,b=.75){
    if(this.dirty||!this.evidence)this.evidence=new EvidenceIndex(this.rows.values())
    return this.evidence.rank(query,method,k,b)
  }
  search(query: string, kind?: Kind, strategy:'legacy'|'semantic'|'previous'|'hybrid'|'graph'|'focused'='graph'):Hit[] {
    const ordinary=this.searchBase(query,kind,strategy)
    return strategy==='graph'?constrain(query,this.rows.values(),ordinary,kind):ordinary
  }
  private searchBase(query:string,kind:Kind|undefined,strategy:'legacy'|'semantic'|'previous'|'hybrid'|'graph'|'focused'):Hit[]{
    if(!kind&&strategy==='graph'&&query.length<=512&&taskTerms(query).length&&!/不要|不需要|无需|排除|不是|不想/.test(query)){
      const global=this.rankUnscoped(query,kind,strategy)
      const scoped=this.search(query,'exercise','focused')
      const tag=(h:Hit)=>({id:h.resource.id,score:h.score,h})
      return promote7(global.map(tag),scoped.map(tag)).map(x=>x.h)
    }
    return this.rankUnscoped(query,kind,strategy)
  }
  private rankUnscoped(query:string,kind:Kind|undefined,strategy:'legacy'|'semantic'|'previous'|'hybrid'|'graph'|'focused'):Hit[]{
    const metric=!kind&&strategy==='graph'?measureIntent7(query):undefined
    if(metric&&metric!=='cell'){
      const subject=query.trim().replace(/^(?:请|帮我|查看|测量|计算|打开|想看|看一下|测一下|测)+/u,'')
        .replace(/(?:分子|晶胞)?(?:的)?(?:周期最小镜像|最小镜像|周期)?(?:二面角|扭转角|键角|夹角|键长|距离|间距)[？。]?$/u,'').trim()
      if(subject&&subject!==query){
        const exact=this.search(subject,undefined,'focused').filter(h=>h.score>=94&&['molecule','crystal'].includes(h.resource.kind))
        if(exact.length){
          const chosen=new Set(exact.map(h=>h.resource.id))
          return [...exact.map(h=>({...h,reason:'结构测量 · '+h.reason,score:96})),...this.search(query,undefined,'focused').filter(h=>!chosen.has(h.resource.id))]
        }
      }
    }
    if(!kind&&strategy==='graph'&&!intent4(query)&&/推演|分析|怎样|如何|为何|为什么|解释|判断|求|计算|拆解|探究|[？?]/.test(query)){
      const tools=reasoningRoute7(query,this.rows.values())
      if(tools.length){
        const ordinary=this.search(query,undefined,'focused').filter(h=>!tools.some(t=>t.resource.id===h.resource.id))
        const split=ordinary.findIndex(h=>h.score<100)
        const first=split<0?ordinary.length:split
        return [...ordinary.slice(0,first),...tools,...ordinary.slice(first).map(h=>({...h,score:Math.min(87,h.score)}))]
      }
    }
    if(!kind&&strategy==='graph'&&query.length<=512&&(intent4(query)||investigation(query))){
      const all=this.search(query,undefined,'focused')
      if(all.some(h=>h.score>=99))return all
      const focused=this.search(query,'experiment')
      const evidence=this.labCandidates(query)
      if(!intent4(query)&&(evidence[0]?.score??0)<4)return all
      const preferred:Hit[]=[]
      const ids=new Set<string>()
      for(let i=0;i<5;i++){
        for(const id of [focused[i]?.resource.id,evidence[i]?.id]){
          if(!id||ids.has(id)||preferred.length>=5)continue
          const resource=this.get(id)
          if(!resource)continue
          ids.add(id)
          preferred.push({resource,score:80,reason:'原生教学资料相关，需核对条件'})
        }
      }
      const rest=all.filter(h=>!preferred.some(x=>x.resource.id===h.resource.id))
      return [...preferred.map((h,i)=>({...h,score:90-i,reason:'实验意图 · '+h.reason})),...rest.map(h=>({...h,score:Math.min(85,h.score)}))]
    }
    const graph=strategy==='focused'||strategy==='graph'
    if(graph)strategy='hybrid'
    const q = norm(query)
    if (!q || q.length > 512) return []
    if(this.dirty){
      this.literal.clear()
      this.names.clear()
      this.frequencies.clear()
      for(const {resource:r,tags} of this.rows.values()){
        for(const value of [r.title,...r.aliases,...r.formulas])if(value)this.literal.add(norm(value))
        for(const n of [r.title,...r.aliases])if(/^[一-龥]{2,20}$/.test(n))this.names.add(n)
        for(const t of new Set(tags))this.frequencies.set(t,1+(this.frequencies.get(t)??0))
      }
      this.evidence=undefined
      this.dirty=false
    }
    const {terms:entities,clues,corrected,conceptsInQuery}=facets(query,this.names)
    const signature = canonical(query)
    const formulaOnly = /^[A-Z0-9(][a-zA-Z0-9^()+\-→⇌.[\]]*$/.test(q)
    const exercises=taskTerms(query)
    const variants = [...new Set([...expand(query),...focusTerms(query),...exercises].map(norm))]
    const focused = variants.filter(t=>t.length>1&&t.length<=12&&/^[一-龥]+$/u.test(t))
    const preferCrystal = /晶胞|晶型|晶体/.test(query)
    const preferMolecule = /分子|构型/.test(query)
    // Mask only full names inside prose. Keep other explicit formulae as hard constraints.
    const named=new Set<string>()
    let remaining=q
    if(!this.literal.has(q)&&!formulaOnly&&!signature&&/[一-龥]/u.test(q)&&!/[→⇌]/.test(q)){
      const spans:string[]=[]
      for(const {resource:r} of this.rows.values()){
        if(r.kind!=='molecule'&&r.kind!=='crystal')continue
        const name=norm(r.title)
        if(/^[一-龥]$/.test(name)){
          // Single-character names inside derivatives are not independent mentions.
          const at=q.indexOf(name)
          if(at>=0&&/(?:^|[，、。和与]|观察|展示|查找|分析|比较|关于|介绍|检索)$/.test(q.slice(0,at))&&
            /^(?:$|的|分子|晶体|晶胞|[，、。和与])/.test(q.slice(at+1)))named.add(name)
        }
        if(name.length>=2&&q.includes(name)&&!/^([A-Z][a-z]?\d*)+$/.test(name))spans.push(name)
      }
      for(const name of spans.sort((a,b)=>b.length-a.length)){
        const at=remaining.indexOf(name)
        if(at<0)continue
        if(/[a-zA-Z0-9,.-]/.test(remaining[at-1]??'')||/[a-zA-Z0-9,.-]/.test(remaining[at+name.length]??''))continue
        named.add(name)
        remaining=remaining.replaceAll(name,' ')
      }
    }
    for(const clue of clues)if(/[A-Z]/.test(clue))remaining=remaining.replaceAll(clue,' ')
    if(conceptsInQuery.length)remaining=remaining.replace(/^(Ksp|FCC|BCC|HCP)/,'')
    // Indicated hydrogen in heterocycle nomenclature is a locant, not
    // a separate elemental H constraint. Keep the locant in q for ranking.
    if(!formulaOnly&&!signature){
      remaining=remaining.replace(/(^|[^A-Za-z0-9^])([1-9]\d?)H-?([一-龥]{2,}|[a-z]{3,})/gu,
        (original,prefix:string,position:string,stem:string)=>{
          const marker=position+'H-'+stem.slice(0,2)
          for(const {resource:r} of this.rows.values()){
            if(r.kind==='molecule'&&[r.title,...r.aliases].some(name=>name.includes(marker)))return prefix+position+' '+stem
          }
          return original
        })
    }
    const structuralTokens=remaining.match(/(?:[A-Z][a-z]?\d*)+(?:(?:[=≡-]|·\d*)(?:[A-Z][a-z]?\d*)+)+/g)??[]
    const bondQuery=structuralTokens.length===1&&structuralTokens[0]===q
    const identifiers = formulaOnly||bondQuery?[]:[...structuralTokens.map(bonds),...(remaining.replace(/(?:[A-Z][a-z]?\d*)+(?:(?:[=≡-]|·\d*)(?:[A-Z][a-z]?\d*)+)+/g,' ').replace(/V(?=[形型])/g,'').replace(/mol\/L|pH/g,'').match(/(?:[A-Z][a-z]?\d*|\((?:[A-Z][a-z]?\d*)+\)\d*)+(?:\^\d+)?[+-]?/g)??[])
      .filter(id=>id.length>1||/^[A-Z]$/.test(id))]
    const language=!bondQuery&&!formulaOnly&&!signature&&!identifiers.length&&!/[→⇌]/.test(q)&&q.length>=3
    const evidence=language&&(strategy==='hybrid'||strategy==='previous')?this.rankTerms(query):null
    const role=language?role33(query):'either'
    const target=shape(query)
    const support=language&&strategy==='hybrid'?discover(query):null
    const hits: Hit[] = []
    for (const {resource, terms, tags, chemistry, signature: key} of this.rows.values()) {
      if (kind && resource.kind !== kind) continue
      let score = 0
      let reason = ''
      if (resource.id === query || norm(resource.title) === q || norm(resource.formulas[0] ?? '') === q || signature && key === signature) {
        score = 100
        reason = '精确标识或方程式'
      } else if (chemistry.includes(q)||bondQuery&&chemistry.includes(bonds(q))) {
        score = !formulaOnly&&resource.aliases.some(alias=>norm(alias)===q)?99.95:94
        reason = '别名或参与物种'
      } else if (formulaOnly||bondQuery) {
        if (q.includes('+') && chemistry.some(t => t.startsWith(q + '→') || t.startsWith(q + '⇌'))) {
          score = 88
          reason = '反应物匹配'
        }
      } else if (!signature && !/[→⇌]/.test(q)) {
        if (identifiers.some(id => !chemistry.includes(id))) continue
        if (identifiers.length) {
          const primary=identifiers.includes(norm(resource.formulas[0]??''))
          const preferred=(preferCrystal&&resource.kind==='crystal')||(preferMolecule&&resource.kind==='molecule')
          score=preferred?98:primary?95:84
          reason='问题中的化学标识 · '+identifiers.join('、')
        }
        const words = terms.filter(s => /[\u4e00-\u9fff]/.test(s) && s.length > 1)
        for (const variant of variants) {
          const value = norm(resource.title)===variant?96:chemistry.includes(variant) ? 89 : lexical(variant, words) * 80
          if (value > score) {
            score = value
            reason = variant === q ? '关键词或近似匹配' : '扩展词 · ' + variant
          }
        }
      }
      if (!formulaOnly && !identifiers.length && !signature && score<70 &&
          focused.some(v=>[resource.title,...resource.aliases].some(t=>overlap(v,t)>0))) {
        score=70
        reason='可能有错字，请核对名称'
      }
      if(score<100&&!signature&&!/[→⇌]/.test(q)&&!identifiers.length&&(!formulaOnly||clues.includes(q)||conceptsInQuery.length)){
        const primary=[resource.title,...resource.aliases]
        const structural=resource.kind==='crystal'||resource.kind==='molecule'
        const nameHit=entities.filter(n=>primary.includes(n)||resource.title.startsWith(n))
        const offer=(value:number,label:string)=>{if(value>score){score=value;reason=label}}
        if(nameHit.length){
          const preferred=preferCrystal&&resource.kind==='crystal'||preferMolecule&&resource.kind==='molecule'
          const complete=nameHit.length===entities.length
          offer(complete?(preferred?99:structural?94:86):62,'名称线索 · '+nameHit.join('、'))
        }
        if(corrected.some(n=>primary.includes(n)))offer(structural?98:89,'可能有错字，请核对 · '+corrected.join('、'))
        if(conceptsInQuery.some(n=>terms.some(s=>s.includes(n))))offer(81,'相关知识点 · '+conceptsInQuery.join('、'))
        if(clues.length&&tags.length){
          const portion=coverageScore(clues,tags,this.frequencies,this.rows.size)
          if(portion>0)offer(60+portion*33+(structural?4:0),'关联线索，需核对 · '+clues.filter(c=>tags.includes(c)).join('、'))
        }
        if(entities.length>1&&nameHit.length<entities.length)score=Math.min(score,69)
      }
      if(score<100&&named.has(norm(resource.title))&&
        (entities.length<=1||entities.every(n=>resource.title.includes(n)||resource.aliases.includes(n)))&&
        (resource.kind==='molecule'||resource.kind==='crystal')&&identifiers.every(id=>chemistry.includes(id))){
        const preferred=preferCrystal&&resource.kind==='crystal'||preferMolecule&&resource.kind==='molecule'
        score=preferred?99.9:99.5
        reason='问题中出现完整结构名，需核对条件'
      }
      if (exercises.length&&resource.kind==='exercise'&&score>=50&&score<100)score=Math.min(99,score+18)
      if(language&&strategy!=='legacy'&&score<99){
        const strength=evidence?.get(resource.id)??0
        if(strength>=7&&q.length>4){
          const weight=Math.min(15,strength/2)
          if(score<39){score=39+weight;reason='文档词项相似，需核对条件'}
          else score=Math.min(98.5,score+weight*.35)
        }
        if(target.geometry&&resource.kind==='molecule'&&resource.facts.some(x=>x.startsWith('中心原子'))){
          const fact=shape(resource.facts.join(' '))
          if(fact.geometry===target.geometry&&(!target.center||fact.center===target.center)){
            score=99.8;reason='本机构型模型 · '+fact.geometry+' · 核对中心原子及条件'
          }else if(target.center)score=Math.min(score,38)
        }
        if(role!=='either'&&resource.sides){
          const upstream=role==='product'?'reactant':'product'
          if(resource.sides[upstream].some(n=>n.length>1&&query.includes(n))){
            score=Math.max(score,88+Math.min(9,strength/2))
            reason='反应方向线索 · '+(role==='product'?'查生成物':'查反应物')+'，需核对条件'
          }
        }
      }
      if(strategy==='hybrid'&&score<100&&!formulaOnly&&!signature&&!identifiers.length&&!/[→⇌]/.test(q)){
        const structure=resource.kind==='molecule'||resource.kind==='crystal'
        const stem=structure?mineralTitle(resource.title):resource.title
        if(structure&&stem.length>=2&&norm(stem)===q&&score<99.9){
          score=99.9;reason='结构名称相符，请核对晶型和物态'
        }
        if(support?.size){
          const clues=structure?[stem,resource.kind==='crystal'?stem.replace(/^[αβγ]-/,''):stem,resource.title,...resource.aliases]:resource.aliases
          for(const key of clues){
            const value=support.get(key)
            if(value&&score<value-(structure?0:16)){
              score=value-(structure?0:16)
              reason='性质或类别线索 · '+key+'，请核对身份和条件'
            }
          }
        }
      }
      if (score >= 39) hits.push({ resource, score, reason })
    }
    if(graph&&!signature&&!formulaOnly&&!/[→⇌]/.test(q)&&/[一-龥]/.test(q)){
      const known=new Set(hits.map(h=>h.resource.id))
      for(const [id,reason] of this.structures().related(query)){
        const r=this.get(id)
        if(r&&(!kind||kind===r.kind)&&!known.has(id))hits.push({resource:r,reason,score:63})
      }
    }
    const ordered=hits.sort((a,b) => b.score - a.score || Number(b.resource.kind==='animation') - Number(a.resource.kind==='animation') || a.resource.id.localeCompare(b.resource.id))
    // Never let statistical neighbours assert a chemical identity.
    if(!graph||!language||q.length<9||!/[一-龥]/u.test(q)||ordered.some(x=>x.score>=99)||/异构|价态|晶型|离子|电荷|[αβγ]|顺式|反式/.test(query))return ordered
    const best=(scores:Map<string,number>)=>[...scores].filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,40).map(([id])=>id)
    const byId=new Map(ordered.map(h=>[h.resource.id,h]))
    const routes=[ordered.slice(0,40).map(h=>h.resource.id),best(this.vector35(query)),best(this.rankTerms(query))]
    const mix=best(rrf34(routes,[1,4,2],2))
    const result:Hit[]=[]
    for(const id of mix){
      const resource=this.get(id)
      if(!resource||(kind&&resource.kind!==kind))continue
      result.push({resource,score:78-result.length*.6,reason:'文字与结构索引相关，需核对 · '+(byId.get(id)?.reason??'统计线索')})
      byId.delete(id)
    }
    return result.concat([...byId.values()].map(h=>({...h,score:Math.min(h.score,53)})))
  }
}
