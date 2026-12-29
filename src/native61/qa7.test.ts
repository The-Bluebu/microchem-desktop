import {adviceMenu} from './advice7'
import {previewAdvice7} from './previewAdvice7'
import {it,expect} from 'vitest'
import {assemble,modelPlan,planSchema} from './plan'
import {ResourceIndex} from './search'
import {angleDelta7} from './angleDelta7'
import {reasoningRoute7} from './reasoningRoute7'
import {formulaTag7} from './formulaTag7'
import {proposalField} from './advice7'
import {metrics7} from './metrics7'
import {describe} from './semantic4'
import type {Resource} from './contracts'

it('never promotes an out of range, unsupported or self-approved suggestion',()=>{
 const make=(value:number,more={})=>({title:'教学',steps:[{kind:'workbench',model:'naclHydration',advice:{key:'saltG',reason:'控制投料',value},...more}]})
 expect(modelPlan.safeParse(make(10)).success).toBe(true)
 for(const v of [-1,1.1,31,Infinity])expect(modelPlan.safeParse(make(v)).success).toBe(false)
 expect(modelPlan.safeParse(make(1,{approved:true})).success).toBe(false)
 expect(proposalField('constructor',{key:'prototype',value:1,reason:'不合法'})).toBeUndefined()
})
it('a pending recapture remains blocked after a restart',async()=>{
 const clip={modelId:'naclHydration',title:'溶解',id:'document',modelRevision:1,parameters:{saltG:12,waterG:50,layers:1,showWaters:true},progress:0}
 const plan=planSchema.parse({title:'恢复',steps:[{kind:'workbench',model:'naclHydration',clip,requiresRecapture:true}]})
 expect(modelPlan.safeParse(plan).success).toBe(false)
 await expect(assemble(JSON.parse(JSON.stringify(plan)),[],{index:new ResourceIndex(),source:()=>undefined},new AbortController().signal,()=>{})).rejects.toThrow('采集')
})
it('guards formula case, charges, unsupported labels, torsion wrap and material questions',()=>{
 expect(formulaTag7('SF₆')).toEqual(['六氟化硫'])
 for(const s of ['BF4','BF₄⁻','sf6','SF6+','PCL5','FeCl3'])expect(formulaTag7(s)).toEqual([])
 expect(angleDelta7(180,-180,'dihedral')).toBe(0)
 expect(angleDelta7(180,-180,'angle')).toBe(Infinity)
 expect(reasoningRoute7('哪种晶体有这种堆积方式？',[])).toEqual([])
})
it('binds supplementary evidence only to the original target',()=>{
 const resource:Resource={id:'experiment:carbonate',kind:'experiment',title:'碳酸盐逐步酸化',version:1,aliases:[],target:'carbonate',sources:[],facts:[],formulas:[],review:'待审'}
 const r=describe(resource)
 expect(r.semantics?.evidence?.length).toBeGreaterThan(0)
 expect(r.review).toBe(resource.review)
 expect(describe({...resource,target:'other'}).semantics?.evidence).toBeUndefined()
 expect(metrics7([{expected:['x'],ranked:[],rewrite:['x']}]).ranking).toBe(1)
})

it('preserves preferred parameter groups and never populates an answer or stale data',()=>{
 expect(adviceMenu(['permanganate'],0)).toBe('')
 expect(adviceMenu(['permanganate'],190)).toMatch(/^permanganate /)
 const seed=previewAdvice7('ironCorrosion','铁',{key:'ironMmol',value:2.25,reason:'比较投料'})
 expect(seed?.parameters).toMatchObject({ironMmol:2.25,showAnswer:false})
 for(const key of ['showAnswer','__proto__','prediction'])expect(previewAdvice7('ironCorrosion','铁',{key,value:1,reason:'test'})).toBeUndefined()
})
