import {it,expect} from 'vitest'
import {dimerCases35} from './dimerCases35'
import {dimerDraft} from './dimer35'
import {dimerAudit35} from './dimerAudit35'
import {planSchema} from './plan'
import {readCheckpoint} from '../reactions/expansion/experimentCheckpoint'
import {createSceneDocument,createSceneHistory,executeSceneCommands,decodeSceneDocument,encodeSceneDocument} from '../scene/core'
it.each(dimerCases35)('preserves dimer controls and neutral teacher state %j',input=>{
 const {clip,fraction}=dimerDraft({...input,kind:'nitrogenDimer'})
 expect(fraction).toBeGreaterThan(0)
 expect(fraction).toBeLessThan(1)
 const doc=executeSceneCommands(createSceneHistory(createSceneDocument('验证')), [{type:'experiment.upsert',clip}]).document
 const saved=decodeSceneDocument(encodeSceneDocument(doc))
 expect(readCheckpoint('nitrogenDimer',saved.experimentClips?.[0])).toEqual({...input,prediction:'none',revealed:false})
})
it('rejects invalid thermodynamic bounds, duplicate experiments and fabricated review',()=>{
 const step={kind:'nitrogenDimer',nitrogenMmol:30,kelvin:298.15,volume:1.5}
 const parse=(extra:unknown[])=>planSchema.safeParse({title:'二聚平衡',steps:[{kind:'molecule',query:'氮气'},...extra]}).success
 expect(parse([step])).toBe(true)
 for(const bad of [{volume:0},{kelvin:300.001},{nitrogenMmol:99},{revealed:true},{prediction:'forward'}])expect(parse([{...step,...bad}])).toBe(false)
 expect(parse([step,{kind:'dilution',initial:.01,decades:2,plot:'pH'}])).toBe(false)
 const p={monomerMmol:6,dimerMmol:2,quotient:3,nitrogenResidual:-1e-15}
 expect(dimerAudit35([p,p,p],10,3)).toBe(.6)
 expect(()=>dimerAudit35([{...p,nitrogenResidual:.1},p,p],10,3)).toThrow()
})
