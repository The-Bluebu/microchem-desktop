import {it,expect,vi} from 'vitest'
import {coordinates,scienceScope} from './constraints'
import {ResourceIndex} from './search'
import {providerStep} from './providerStep'
import {phaseLog} from './phaseLog'
import {collect,verifyChoice} from './smart35'
import type {Resource} from './contracts'

const resource=(id:string,formula:string,title:string,kind:Resource['kind']='crystal'):Resource=>({
 id,version:1,kind,formulas:[formula],aliases:[],sources:[],facts:[],title,target:id,review:'pending'
})
it('respects short and long periods and refuses ambiguous sites',()=>{
 expect(coordinates('第1周期18族 第二周期第ⅦA族 第五周期第12族 第六周期第十六族')).toEqual(['He','F','Cd','Po'])
 expect(coordinates('第二周期第3族')).toEqual([])
 expect(coordinates('第六周期第3族')).toEqual([])
})
it('constrains both the original and model routes',()=>{
 const db=new ResourceIndex()
 db.put(resource('structure:x','ZnO','氧化锌'))
 db.put(resource('structure:y','ZnS','硫化锌'))
 const plan={goal:'晶体',entities:['ZnS'],conditions:[],searches:['硫化锌'],ambiguous:false}
 const items=collect('找第四周期第12族和第二周期第16族的1比1晶体',plan,db,new AbortController().signal)
 expect(items.map(i=>i.id)).toEqual(['structure:x'])
 expect(verifyChoice(JSON.stringify({picks:[1],reason:'test',status:'exact'}),plan,items,db).status).toBe('partial')
})
it('recalls constitutional isomers without asserting connectivity or merging sources',()=>{
 const db=new ResourceIndex()
 for(const [key,title] of [['a','乙醇'],['b','二甲醚']] as const)db.put(resource('catalog:'+key,'C₂H₆O',title,'molecule'))
 const hits=db.search('展示CH₃–CH₂–OH结构')
 expect(hits).toHaveLength(2)
 expect(hits.every(h=>h.score<94)).toBe(true)
 expect(scienceScope('CH3-COO⁻')).toBeUndefined()
 expect(scienceScope('CH3–OH和CH3–CH3')).toBeUndefined()
 const a=resource('catalog:cod-1234567','ZnO','氧化锌')
 const b=resource('structure:z','ZnO','氧化锌')
 db.put(a);db.put(b)
 expect(db.search('结构目录中氧化锌').map(x=>x.resource.id)).toContain(a.id)
 expect(db.search('结构目录中氧化锌').map(x=>x.resource.id)).not.toContain(b.id)
})
it('does not log arbitrary strings or return mutable state',()=>{
 const log=phaseLog(()=>1);log.mark('start');log.mark('private');log.snapshot().pop()
 expect(log.snapshot()).toEqual([{stage:'start',ms:0}])
})
it('does not expire at the former harness deadline, cancels hung calls and ignores late results',async()=>{
 vi.useFakeTimers()
 try{
  const ok=providerStep(()=>new Promise(resolve=>setTimeout(()=>resolve('ok'),21000)),new AbortController(),37500)
  await vi.advanceTimersByTimeAsync(21000);expect(await ok).toBe('ok')
  const c=new AbortController()
  const hung=expect(providerStep(()=>new Promise(()=>{}),c,37500)).rejects.toThrow('interrupted')
  await vi.advanceTimersByTimeAsync(37500);await hung
  expect(c.signal.reason).toBe('deadline')
  const teacher=new AbortController()
  const late=providerStep(()=>new Promise(resolve=>setTimeout(()=>resolve(1),20)),teacher,5000)
  teacher.abort()
  await expect(late).rejects.toThrow()
  await vi.advanceTimersByTimeAsync(30);expect(vi.getTimerCount()).toBe(0)
 }finally{vi.useRealTimers()}
})

it('uses registered indicated hydrogen locants without dropping a standalone isotope',()=>{
 const db=new ResourceIndex()
 const ring=resource('catalog:ring','C8H7N','1H-吲哚','molecule')
 db.put(ring)
 expect(db.search('展示1H吲哚的分子模型')[0]?.resource.id).toBe(ring.id)
 expect(db.search('2H').some(x=>x.resource.id===ring.id)).toBe(false)
})

it('separates elemental polytypes from compounds and preserves ion signs',()=>{
 const db=new ResourceIndex()
 db.put(resource('catalog:carbon','C','2H 型碳'))
 db.put(resource('catalog:carbide','SiC','2H 型碳化硅'))
 expect(db.search('碳单质的二层六方结构').map(x=>x.resource.id)).toEqual(['catalog:carbon'])
 const ion=resource('rx-calcium','CaCO₃ → Ca²⁺ + CO₃²⁻','溶解','reaction')
 ion.formulas.push('Ca²⁺','CO₃²⁻')
 db.put(ion)
 expect(db.search('Ca²⁺ CO₃²⁻ 方程式')[0]?.resource.id).toBe(ion.id)
 expect(db.search('Ca²⁻ CO₃²⁻ 方程式').some(x=>x.reason.startsWith('多物种符合'))).toBe(false)
})
