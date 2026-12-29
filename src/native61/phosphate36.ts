import {z} from 'zod'
import {phosphateControls,titratePhosphate} from '../reactions/expansion/phosphate-equilibrium/phosphateModel'
import {readCheckpoint,experimentCheckpointRevision} from '../reactions/expansion/experimentCheckpoint'
import {phosphateAudit36} from './phosphateAudit36'
import {grid36} from './grid36'
import type {SceneExperimentClip} from '../scene/core'

export const fields36=['total','acid','base'] as const
export {phosphateControls}
const parameter=(key:typeof fields36[number])=>z.number().refine(v=>grid36(v,phosphateControls[key]))
export const phosphateStep=z.strictObject({kind:z.literal('phosphate'),total:parameter('total'),acid:parameter('acid'),base:parameter('base')})
export function phosphateDraft(input:z.infer<typeof phosphateStep>){
  const {total,acid,base}=phosphateStep.parse(input)
  const clip:SceneExperimentClip={id:crypto.randomUUID(),title:'磷酸逐级电离与强碱滴定',modelId:'phosphate',
    modelRevision:experimentCheckpointRevision,progress:0,parameters:{total,acid,base,mode:'titration'}}
  readCheckpoint('phosphate',clip)
  const samples=[0,.5,1,1.5,2,2.5,3,3.6].map(n=>titratePhosphate(total,acid,base,n))
  if(!phosphateAudit36(samples))throw Error('磷酸物料、电荷或滴定趋势异常')
  return clip
}
