import {scenarioBindings,scenarioById} from '../workbench/lessons'
import {scenarioTags33} from './scenarioTags33'
import {routePath33} from './routePath33'
import {geometryFacts} from './shapeEvidence'
import {tabs} from '../reactions/ui/reactionTabs'
import {builtinTasks,loadUserTasks} from '../student/tasks'
import {registerExercise} from './exercises'
import {savedLessons,indexLesson} from './lessonLibrary'
import { loadSceneSources, modelAvailable, type SourceRecord } from '../scene/ui/sources'
import { loadCatalog } from '../catalog/api'
import { localizedName, catalogSearchTerms } from '../catalog/localization'
import { templates } from '../data/templates'
import { playableScenes } from '../reactions/data/playable-scenes'
import { referenceReactions, candidateReactions } from '../reactions/data/library'
import { equationText } from '../reactions/ui/equationText'
import { experiments } from '../reactions/expansion/registry'
import { checkUserEquation } from '../reactions/data/custom'
import type { Draft } from './agent'
import type { Resource } from './contracts'
import { ResourceIndex } from './search'

export type Saved = Draft & { id: string }
const empty = { version:1 as const, review:'待审核', sources:[], facts:[], aliases:[], formulas:[] }

/** Resolves a search result to its local model source without conflating crystal identities. */
export function sourceRecordForResource(resource: Pick<Resource, 'id' | 'kind'>, sources: readonly SourceRecord[]) {
  const direct = sources.find(row => row.kind === resource.kind &&
    (`structure:${row.id}` === resource.id || `catalog:${row.id}` === resource.id))
  if (direct) return direct
  if (resource.kind !== 'crystal' || !resource.id.startsWith('catalog:')) return undefined

  // Crystal catalog records are keyed by their COD entry, while the crystal
  // package uses a concept ID. Join only on the exact backing structure ID;
  // never fall back to formula/name, which can merge polymorphs.
  const sourceId = resource.id.slice('catalog:'.length)
  const exact = sources.filter(row => row.kind === 'crystal' && row.candidate?.structureId === sourceId)
  return exact.length === 1 ? exact[0] : undefined
}

export function addSaved(index: ResourceIndex, item: Saved) {
  if(!/^personal:[a-zA-Z0-9_-]{1,100}$/.test(item.id)||index.get(item.id))throw Error('个人资源标识无效或重复')
  const scene = checkUserEquation(item.equation,item.title,false)
  index.put({...empty, id:item.id, title:item.title, kind:'animation', target:item.id,
    formulas:[equationText(scene.reaction)], review:'个人草稿 · 仅验证守恒'})
}
export async function resources(saved: Saved[]) {
  const index = new ResourceIndex()
  for(const binding of scenarioBindings){
    const row=scenarioById.get(binding.scenarioId)
    if(!row||row.courseStatus==='out-of-scope')continue
    index.put({...empty,id:'reasoning:'+row.id,title:'结构推演 · '+row.title,kind:'reference',
      target:routePath33(binding.moduleId,row.id,binding.lessonId??undefined),
      facts:scenarioTags33(row).filter(t=>t.length>1),review:'原生教学模型 · '+row.reviewStatus})
  }
  for(const [target,title] of Object.entries(tabs)){
    if(target==='drafts')continue // Requires a host document.
    index.put({...empty,id:'tab:'+target,title,kind:'reference',target,review:'本机功能入口',
      aliases:target==='elements'?['元素周期表']:target==='network'?['反应网络']:target==='charts'?['反应曲线']:[]})
  }
  for(const t of builtinTasks)registerExercise(index,t,false)
  for(const t of loadUserTasks())registerExercise(index,t,true)
  for (const {id,title,entityIds,knowledgePoints,learningObjectives,category} of templates)
    index.put({...empty,id:'lesson:'+id,title,kind:'lesson',target:'#/lesson/'+id,semantics:{concepts:[...knowledgePoints],objectives:[...learningObjectives],origin:'src/data/templates'},aliases:[...entityIds],facts:[category,...knowledgePoints,...learningObjectives]})
  for (const [key,{title}] of Object.entries(experiments))
    index.put({...empty,id:'experiment:'+key,title,kind:'experiment',target:key,aliases:key==='electrolytes'?['弱酸稀释','乙酸稀释','盐酸与乙酸','强弱电解质对比']:[]})
  const players = new Set(playableScenes.map(s => s.reaction.id))
  for (const r of [...playableScenes.map(s=>s.reaction),...referenceReactions,...candidateReactions]) {
    const terms = [...r.reactants,...r.products]
    const aliases = [...(r.aliases ?? []), ...terms.map(t=>t.nameZh ?? '')]
    if (r.id === 'rx-strong-neutralization') aliases.push('HCl+NaOH','NaOH+HCl','氢氧化钠和盐酸反应')
    if (r.titleZh === '石灰水的过量二氧化碳效应') aliases.push('先浑浊后澄清','先变浑浊后来又变清','二氧化碳通入石灰水')
    index.put({ ...empty,id:r.id,title:r.titleZh,kind:players.has(r.id)?'animation':'reaction',target:r.id,
      sides:{reactant:r.reactants.map(t=>t.nameZh??''),product:r.products.map(t=>t.nameZh??'')},aliases, formulas:[equationText(r),...terms.map(t=>t.formula)],
      semantics:{conditions:r.conditions?[...r.conditions]:[],phenomena:r.phenomenon?[r.phenomenon]:[],concepts:[...(r.topics??[])],origin:'反应库 · '+r.id},
      facts:[r.phenomenon ?? '',...(r.conditions ?? []),...(r.topics ?? [])],
      sources:(r.sources ?? []).map(s=>[s.title,s.locator].filter(Boolean).join(' · ')),
      review:r.reviewState?.evidence==='source-reviewed'?'来源复核 · 待教师审核':'待审核' })
  }
  for(const doc of savedLessons())indexLesson(index,doc)
  const accepted:Saved[]=[]
  for(const item of saved){
    try{
      if(!item||typeof item.title!=='string'||!item.title.trim()||item.title.length>100||
         typeof item.equation!=='string'||item.equation.length>1000||typeof item.id!=='string')continue
      addSaved(index,item)
      accepted.push(item)
    }catch{ /* Keep invalid entries on disk, never register them as built-in records. */ }
  }
  const [catalog,models] = await Promise.all([loadCatalog(),loadSceneSources()])
  for (const {entity:e} of catalog.records) {
    const name = localizedName(e)
    index.put({...empty,id:'catalog:'+e.id,title:name.title,kind:e.kind==='crystal'?'crystal':'molecule',
      aliases:catalogSearchTerms(e).filter(s=>s!==e.formula && s!==name.plainFormula),formulas:[name.formula],
      target:'#/catalog/'+encodeURIComponent(e.id),semantics:{concepts:[...e.topics],origin:e.id},facts:[...e.topics,...(e.kind==='molecule'?geometryFacts(name.formula):[])],sources:e.sourceReferences.map(s=>s.sourceUrl)})
  }
  const sources=models.records.filter(r=>modelAvailable(r)&&r.candidate?.status!=='pending')
  for(const r of sources){
    if(r.kind==='molecule' && index.get('catalog:'+r.id))continue
    index.put({...empty,id:'structure:'+r.id,target:r.id,title:r.name,kind:r.kind,
      formulas:[r.formula],aliases:r.search,facts:[r.category,...(r.kind==='molecule'?geometryFacts(r.formula):[])],review:r.review,sources:[r.source]})
  }
  return {index, sources, accepted, records:catalog.records, issues:Math.max(catalog.issues.length,models.warnings.length)}
}
