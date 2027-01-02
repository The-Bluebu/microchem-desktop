import {expect,it,vi} from 'vitest'
import {series,presets,candidates,linkedStore,linkSchema} from './linked'

it('tracks the equilibrium fractions on both axes and keeps inverse branches',()=>{
 const a=series(presets['磷酸滴定']!)
 expect(a.at(0).pH).toBeCloseTo(2.46461,5)
 expect(a.at(40).pH).toBeGreaterThan(11)
 for(const {pH,values} of a.distribution){
  expect(values.reduce((s,v)=>s+v,0)).toBeCloseTo(1,12)
  expect(values[2]!/values[1]!).toBeCloseTo(6.2e-8*10**pH,7)
 }
 const hits=candidates(a,.85,1)
 expect(hits).toHaveLength(2)
 hits.forEach(r=>expect(a.at(r.ml).values[1]).toBeCloseTo(.85,7))
 expect(candidates(a,14)).toEqual([])
 expect(()=>a.at(-1)).toThrow()
 expect(linkSchema.safeParse({revision:2,ml:0}).success).toBe(false)
})
it('single emission, immutable point, rejects stale callbacks after replacement',async()=>{
 const a=series(presets['乙酸缓冲']!),s=linkedStore(a,0),n=a.solves
 const fn=vi.fn(),stop=s.subscribe(fn)
 s.dispatch(3.14159,'input')
 s.dispatch(3.14159,'ph')
 expect(a.solves).toBe(n+1)
 expect(fn).toHaveBeenCalledTimes(1)
 expect(Object.isFrozen(s.get().point.s.ions)).toBe(true)
 const next=linkedStore(a,0),off=next.subscribe(fn)
 const pending=Promise.resolve().then(()=>{next.dispatch(8,'input',s.version);s.dispatch(9,'step')})
 stop();await pending
 expect(next.get().point.ml).toBe(0)
 expect(fn).toHaveBeenCalledTimes(1)
 off()
})

it('keeps titrant capacity distinct from the selected point',async()=>{
 const {chartRequest}=await import('./plots')
 const request=chartRequest.parse({model:'solution',link:{revision:1,ml:4},titration:{
  initial:[{reagent:'CH3COONa',ml:20,M:.01}],titrant:{reagent:'HCl',maxMl:35,M:.01}}})
 expect(request.mix!.doses[1]!.ml).toBe(35)
 expect(request.mix!.doses[1]!.mmol).toBeCloseTo(.35)
 expect(chartRequest.parse(request)).toEqual(request)
 const a=series(request.mix!)
 expect(candidates(a,4.7)).toHaveLength(1)
 expect(candidates(a,13)).toHaveLength(0)
})

it('normalizes only free water ions for strong acid/base in either direction',()=>{
 for(const reverse of [false,true]){
  const a=series({temperature:25,doses:[{reagent:reverse?'NaOH':'HCl',ml:29,mmol:.348},{reagent:reverse?'HCl':'NaOH',ml:25,mmol:.5}]})
  expect(a.strong).toBe(true)
  expect(a.at(17.4).pH).toBeCloseTo(7,5)
  expect(candidates(a,7)[0]!.ml).toBeCloseTo(17.4,5)
  expect(a.at(17.4).values[0]).toBeCloseTo(.5,5)
  expect(a.distribution[280]!.values[1]).toBeCloseTo(.5,6)
 }
})
