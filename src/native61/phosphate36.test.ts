import {it,expect} from 'vitest'
import {phosphateDraft} from './phosphate36'
import {phosphateAudit36} from './phosphateAudit36'
import {planSchema} from './plan'

it('validates all eight corners and rejects fractional control steps and invalid samples',()=>{
  for(const total of [.001,.05])for(const acid of [20,50])for(const base of [.005,.05]){
    const clip=phosphateDraft({kind:'phosphate',total,acid,base})
    expect(clip.parameters).toEqual({total,acid,base,mode:'titration'})
  }
  expect(()=>phosphateDraft({kind:'phosphate',total:.0015,acid:25,base:.02})).toThrow()
  const rows=[2,7,12].map(pH=>({pH,fractions:[.1,.2,.3,.4],chargeResidual:0,phosphateResidual:0}))
  expect(phosphateAudit36(rows)).toBe(true)
  for(const bad of [{pH:1},{fractions:[1,0,0]},{phosphateResidual:NaN},{chargeResidual:-1}]){
    expect(phosphateAudit36([...rows,{...rows[2]!,pH:13,...bad}])).toBe(false)
  }
  const step={kind:'phosphate',total:.01,acid:25,base:.01}
  expect(planSchema.safeParse({title:'滴定',steps:[{kind:'crystal',query:'冰'},step,step]}).success).toBe(false)
})
