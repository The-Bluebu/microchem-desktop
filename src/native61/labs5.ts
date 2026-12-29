import {advice7,proposalField} from './advice7'
import {z} from 'zod'
import {experimentClipSchema} from '../scene/core/document'
import {experiments} from '../reactions/expansion/registry'
import {isSavableExperiment,readCheckpoint} from '../reactions/expansion/experimentCheckpoint'
import {inventory5} from './inventory5'
import {route5} from './route5'

const direct=['electrolytes','nitrogenDimer','phosphate','ammoniaBuffer','fuelCell','daniellCell']
export const inventory=inventory5(Object.keys(experiments),direct,isSavableExperiment)
export const guided=inventory.filter(r=>r.mode==='guided').map(r=>r.id)
const model=z.string().refine(id=>guided.includes(id))
export const proposal=z.strictObject({kind:z.literal('workbench'),model,advice:advice7.optional()})
export const captured=proposal.extend({clip:experimentClipSchema.optional(),requiresRecapture:z.literal(true).optional()}).refine(s=>{
  if(s.advice&&!proposalField(s.model,s.advice))return false
  if(!s.clip)return !s.requiresRecapture
  if(s.clip.modelId!==s.model||!isSavableExperiment(s.model))return false
  try{return !!readCheckpoint(s.model,s.clip)}catch{return false}
})
export const menu=route5(guided,Object.fromEntries(Object.entries(experiments).map(([k,v])=>[k,v.title])))
