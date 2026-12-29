import {z} from 'zod'
import {experimentCheckpointRevision,readCheckpoint} from '../reactions/expansion/experimentCheckpoint'
import {dimerControls,planDimer} from '../reactions/expansion/nitrogen-dimer/nitrogenDimerModel'
import type {SceneExperimentClip} from '../scene/core'
import {dimerAudit35} from './dimerAudit35'

function control(x:{min:number;max:number;step:number}){
  return z.number().finite().min(x.min).max(x.max).refine(v=>{
    const units=(v-x.min)/x.step
    return Math.abs(units-Math.round(units))<1e-8
  })
}
export const dimerStep=z.strictObject({kind:z.literal('nitrogenDimer'),
  nitrogenMmol:control(dimerControls.nitrogenMmol),kelvin:control(dimerControls.kelvin),volume:control(dimerControls.volume)})
export function dimerDraft(step:z.infer<typeof dimerStep>){
  const {nitrogenMmol,kelvin,volume}=dimerStep.parse(step)
  const clip:SceneExperimentClip={id:crypto.randomUUID(),title:'二氧化氮二聚平衡 · 课堂探究',
    modelId:'nitrogenDimer',modelRevision:experimentCheckpointRevision,progress:0,
    parameters:{nitrogenMmol,kelvin,volume,prediction:'none',revealed:false}}
  const local=readCheckpoint('nitrogenDimer',clip)!
  const plan=planDimer(local)
  const fraction=dimerAudit35([0,.5,1].map(t=>plan.pointAt(t)),nitrogenMmol,plan.equilibrium.constant)
  return {clip,fraction}
}
