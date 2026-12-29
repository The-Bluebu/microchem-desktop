import {guide70} from './guide70'
import {guide71} from './guide71'
import {guide72} from './guide72'
import {guide73} from './guide73'
import {guide74} from './guide74'
import profiles from './semantic7.json'
import fields6 from './fields6.json'
import {concept5} from './concept5'
import metadata from './experiment-index.json'
import type {Resource} from './contracts'

const inquiry:Record<string,string>={...guide70(),...guide71(),...guide72(),...guide73(),...guide74()}
export interface Description {
  moduleId?:string
  subject?:string
  evidence?:string[][]
  suggestedQuestion?:string
  interfaceLabels?:string[]
  observations?:string[]
  concepts?:string[]
  conditions?:string[]
  phenomena?:string[]
  objectives?:string[]
  parameters?:string[]
  operations?:string[]
  relatedIds?:string[]
  validation?:string
  origin?:string
}
export function describe(r:Resource):Resource {
  const entry=r.kind==='experiment'&&r.id==='experiment:'+r.target&&Object.hasOwn(metadata,r.target)
    ?metadata[r.target as keyof typeof metadata]:undefined
  const semantics:Description={...r.semantics}
  const concepts=concept5(r.id)
  if(r.kind==='reference'&&/^(tab:|reasoning:)/.test(r.id)){
    semantics.operations=[r.id.startsWith('tab:')?'打开反应工具':'打开结构推演']
    semantics.objectives=[r.title]
    semantics.validation=r.review
    if(!concepts.length)concepts.push(...r.facts)
    semantics.concepts=concepts
    semantics.origin=r.id.startsWith('tab:')?'src/reactions/ui/reactionTabs.ts':'src/workbench/lessons'
  }
  if(entry?.title===r.title){
    semantics.origin=entry.source
    const details=fields6[r.target as keyof typeof fields6]
    semantics.interfaceLabels=details.fields
    semantics.observations=details.notes
    semantics.validation=r.review
    semantics.operations=['打开实验','原生选参','采集快照']
    semantics.objectives=[entry.title]
  }
  const profile=Object.hasOwn(profiles,r.id)?profiles[r.id as keyof typeof profiles]:undefined
  const sources=[...r.sources]
  if(profile&&profile.title===r.title&&((r.kind==='experiment'&&entry)||(
    r.kind==='reference'&&(r.id==='tab:'+r.target||r.id.startsWith('reasoning:')&&r.target.split('/').includes(r.id.slice(10)))
  ))){
    semantics.origin=profile.origin
    semantics.objectives=profile.objectives
    semantics.conditions=profile.conditions
    semantics.phenomena='phenomena' in profile&&Array.isArray(profile.phenomena)?profile.phenomena:[]
    semantics.concepts=[...new Set([...(semantics.concepts??[]),...profile.concepts])]
    semantics.relatedIds=profile.relatedIds
    semantics.evidence=profile.evidence
    if('moduleId' in profile&&typeof profile.moduleId==='string')semantics.moduleId=profile.moduleId
    if('subject' in profile&&typeof profile.subject==='string')semantics.subject=profile.subject
    if(entry)semantics.suggestedQuestion=inquiry[r.target]
    const first=profile.evidence[0]
    if(first)sources.push('原生教学依据（待复核） · '+first[1]+' · '+first[0])
  }
  const facts=[...new Set([...r.facts,...(entry?.title===r.title?entry.facts:[]),
    ...semantics.interfaceLabels??[],...semantics.concepts??[],...semantics.conditions??[],...semantics.phenomena??[],
    ...semantics.objectives??[],...semantics.parameters??[]].map(x=>x.trim()).filter(Boolean))]
  return {...r,semantics,facts,sources:[...new Set(sources)]}
}
