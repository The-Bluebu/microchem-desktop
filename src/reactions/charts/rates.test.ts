import {expect,it} from 'vitest'
import {base,carbonHess,runRates,thermo,units} from './rates'
it('checks order-specific dimensions, depletion and analytical oracles',()=>{
 const a=runRates({...base,kind:'zero',unit:units.zero})
 expect(a.at(8).y).toEqual([0,.4,0])
 expect(a.at(10).loss).toBe(0)
 expect(a.points.every(p=>p.y.every(v=>v>=0))).toBe(true)
 const b=runRates({...base,kind:'first'})
 expect(b.half).toBeCloseTo(Math.log(2)/.05,10)
 expect(b.at(b.half!).y[0]).toBeCloseTo(.2,10)
 const c=runRates({...base,kind:'second',unit:units.second})
 expect(c.at(50).y[0]).toBeCloseTo(.2,8)
 expect(c.half).toBeCloseTo(50)
 expect(()=>runRates({...base,kind:'second'})).toThrow(/量纲/)
})
it('checks intermediate peak, parallel branching and conservation',()=>{
 const a=runRates({...base,kind:'chain'}),peak=Math.log(.05/.02)/.03
 const b=a.at(peak).y[1]!
 expect(b).toBeCloseTo(.4*.05/.03*(Math.exp(-.02*peak)-Math.exp(-.05*peak)),8)
 expect(a.at(peak-1).y[1]).toBeLessThan(b)
 expect(a.at(peak+1).y[1]).toBeLessThan(b)
 const c=runRates({...base,kind:'split'})
 expect(c.at(10).y[1]!/c.at(10).y[2]!).toBeCloseTo(2.5,9)
 expect(Math.max(c.error,a.error)).toBeLessThan(1e-12)
})
it('checks catalytic detailed balance, steady state and van’t Hoff ratio',()=>{
 const q={...base,duration:500}
 const a=runRates(q),b=runRates(q,300,true),c=runRates(q,315)
 expect(b.k).toBeGreaterThan(a.k)
 expect(b.K).toBe(a.K)
 for(const m of [a,b,c]){
  expect(m.k/m.k2).toBeCloseTo(m.K!,10)
  expect(m.at(500).y[1]!/m.at(500).y[0]!).toBeCloseTo(m.K!,8)
  expect(m.at(500).loss).toBeCloseTo(0,9)
 }
 expect(Math.log(c.K!/a.K!)).toBeCloseTo(10000/8.314*(1/315-1/300),10)
 expect(thermo(q,300,a.K).actual).toBeCloseTo(0,10)
})
it('checks Hess path and standard state transformations',()=>{
 const a=carbonHess(base),b=carbonHess({...base,back:true}),c=carbonHess({...base,factor:2})
 expect(a.H).toBe(-393.51)
 expect(a.steps[0].delta+a.steps[1].delta).toBeCloseTo(a.H,10)
 expect(b.H).toBe(-a.H)
 expect(b.K*a.K).toBeCloseTo(1,10)
 expect(c.K/a.K**2).toBeCloseTo(1,10)
 expect(thermo(base,300).G).toBeCloseTo(-2.5)
})
it('rejects missing entropy, wrong temperature, stiffness and cancellation',()=>{
 expect(()=>runRates({...base,S:null})).toThrow(/熵/)
 expect(()=>thermo(base,360)).toThrow()
 expect(()=>runRates({...base,k:1e6})).toThrow(/刚性/)
 expect(()=>runRates(base,300,false,AbortSignal.abort())).toThrow(/取消/)
})

it('reports both directions and respects the sign of enthalpy',async()=>{
 const {ratePlot}=await import('./rates')
 expect(ratePlot({...base,H:4,S:12}).source).toContain('平衡向 B')
 expect(ratePlot(base).source).toContain('平衡向 A')
 expect(ratePlot({...base,kind:'split',k:.03,k2:.06,T:310}).source).toContain('B/C = 0.5')
})
