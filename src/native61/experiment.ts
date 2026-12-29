import {z} from 'zod'
import {readCheckpoint,experimentCheckpointRevision} from '../reactions/expansion/experimentCheckpoint'
import {compareElectrolytes} from '../reactions/expansion/electrolytes/electrolyteModel'
import type {SceneExperimentClip} from '../scene/core'

export function dilutionDraft(text:string){
  const args=z.strictObject({initial:z.number(),decades:z.number(),plot:z.string()}).parse(JSON.parse(text))
  const clip:SceneExperimentClip={id:crypto.randomUUID(),title:'弱酸稀释 · AI 参数草稿',modelId:'electrolytes',
    modelRevision:experimentCheckpointRevision,progress:0,parameters:{...args,mode:'dilution'}}
  const parameters=readCheckpoint('electrolytes',clip)!
  const points=[0,.5,1].map(progress=>compareElectrolytes(parameters,progress))
  for(const {weak,strong} of points){
    if(![weak.pH,strong.pH].every(Number.isFinite)||
       ![weak.chargeResidual,strong.chargeResidual,weak.massResidual].every(x=>Math.abs(x)<1e-9))
      throw Error('模型收支不闭合，无法预览')
  }
  return {clip,points}
}
