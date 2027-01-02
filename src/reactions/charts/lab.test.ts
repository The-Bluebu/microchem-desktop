import {it,expect} from 'vitest'
import {revise,replay,curve,volume,type Step} from './lab'
import {chartRequest} from './plots'
import type {Mix} from './solution'
const add=(reagent:Mix['doses'][number]['reagent'],mmol=.25,ml=25):Step=>({op:'add',to:'A',reagent,mmol,ml})
it('neutrality and buffer curve',()=>{
 const q=revise(undefined,{kind:'titration',append:[add('HCl'),add('NaOH')]})
 const f=replay(q)[2]!
 expect(f.solutions.A!.pH).toBeCloseTo(7,4)
 expect(curve(q,f,'A').find(p=>p[0]===12.5)![1]).toBeCloseTo(-Math.log10(.125/37.5),5)
 const p=revise(undefined,{kind:'titration',append:[add('CH3COOH'),add('NaOH',.125)]})
 expect(curve(p,replay(p)[2]!,'A').at(-1)![1]).toBeCloseTo(4.76,1)
})
it('solid inventory follows homogeneous aliquot',()=>{
 const q=revise(undefined,{kind:'phase',append:[add('MgCl2'),add('NaOH',.5),{op:'transfer',from:'A',ml:10},add('HCl',.45)]})
 const h=replay(q)
 expect(h[2]!.solutions.A!.solidMol).toBeGreaterThan(.00023)
 expect(h[3]!.solutions.B!.solidMol).toBeCloseTo(h[2]!.solutions.A!.solidMol/5,10)
 expect(h[4]!.solutions.A!.solidMol).toBe(0)
 expect(replay(revise(undefined,{kind:'phase',append:[add('AgNO3',.01),add('NaCl',.01)]}))[2]!.solutions.A!.solidMol).toBeGreaterThan(8e-6)
})
it('temperature and catalytic invariants',()=>{
 const h=replay(revise(undefined,{kind:'rate',append:[300,300,316].map((T,i)=>({op:'trial',T,cat:i===1}))}))
 const a=h[1]!.trial!,b=h[2]!.trial!,d=h[3]!.trial!
 expect(a.k).toBeCloseTo(.05,10);expect(a.K).toBeCloseTo(Math.exp(2500/(8.314*300)),4)
 expect(b.points.at(-1)!.t).toBeLessThan(a.points.at(-1)!.t)
 expect(b.K).toEqual(a.K);expect(b.k).toBeGreaterThan(a.k);expect(d.K!).toBeLessThan(a.K!)
})
it('atomic rejection, deterministic branches and mass',()=>{
 const p=revise(undefined,{kind:'phase',append:[add('MgCl2',.1,100)]})
 for(const s of [add('AgNO3'),add('HCl',1,170),{op:'transfer',from:'A',ml:101} as Step])expect(()=>revise(p,{append:[s]})).toThrow()
 expect(chartRequest.safeParse({model:'lab',labEdit:{pH:4}}).success).toBe(false)
 let seed=91
 for(let n=0;n<12;n++){
 let q=p
 for(let i=0;i<10;i++){
 seed=(seed*16807)%2147483647
 q=revise(q,{append:[{op:seed%2?'sample':'transfer',from:'A',ml:seed%6+1}]})
 const h=replay(q),r=h.at(-1)!
 expect(replay(JSON.parse(JSON.stringify(q)))).toEqual(h)
 const all=[...r.A,...r.B,...r.loss.flat()]
 expect(volume(all)).toBeCloseTo(100,10)
 expect(all.reduce((a,d)=>a+d.mmol,0)).toBeCloseTo(.1,12)
 }
 expect(revise(q,{cursor:1,append:[add('HCl')]}).steps).toHaveLength(2)
 }
 expect(p.steps).toHaveLength(1)
})