import {it,expect} from 'vitest'
import {modelPlan,planSchema,assemble} from './plan'
import {ResourceIndex} from './search'
import {inventory,guided} from './labs5'
import {creators} from './creation4'
import {concept5} from './concept5'
import {ledger5} from './ledger5'
import {route5} from './route5'
import {links5} from './links5'
import {depth5} from './depth5'

it('allows only teacher-captured parameters after validating model, revision and field boundaries',()=>{
  const clip={id:'sample',title:'盐水解',modelId:'hydrolysis',modelRevision:1,parameters:{prediction:'unset'},progress:0}
  const make=(fields:object)=>({title:'样本',steps:[{kind:'workbench',model:'hydrolysis',...fields}]})
  expect(modelPlan.safeParse(make({})).success).toBe(true)
  expect(modelPlan.safeParse(make({clip})).success).toBe(false)
  expect(planSchema.safeParse(make({clip})).success).toBe(true)
  for(const change of [{modelId:'fuelCell'},{modelRevision:99},{progress:2},{parameters:{prediction:'forged'}}]){
    expect(planSchema.safeParse(make({clip:{...clip,...change}})).success).toBe(false)
  }
  expect(inventory.length).toBe(50)
  for(const row of inventory)expect(modelPlan.safeParse(make({model:row.id})).success).toBe(guided.includes(row.id))
})
it('refuses partial commit when a downstream dependency is missing',async()=>{
  const before=Object.keys(localStorage)
  const log:string[]=[]
  await expect(assemble({title:'失败',steps:[{kind:'fuelCell',hydrogen:4,oxygen:2},{kind:'crystal',query:'未知'}]},[],{index:new ResourceIndex(),source:()=>undefined},new AbortController().signal,x=>log.push(x))).rejects.toThrow('失效')
  expect(log).toHaveLength(1)
  expect(Object.keys(localStorage)).toEqual(before)
})
it('checks closed and interrupted electrochemical ledgers without revealing answers',()=>{
  for(const bridgeConnected of [true,false])for(const circuitClosed of [true,false]){
    const {clip}=creators.daniellCell.execute({kind:'daniellCell',zinc:2,copper:3,bridge:4,circuitClosed,bridgeConnected})
    expect(clip.parameters.revealLimit).toBe(false)
  }
  for(const hydrogen of [0,12])for(const oxygen of [0,8])expect(creators.fuelCell.execute({kind:'fuelCell',hydrogen,oxygen}).clip.parameters.showLimit).toBe(false)
  for(const hydrogen of [-1,.01,13])expect(()=>creators.fuelCell.execute({kind:'fuelCell',hydrogen,oxygen:2})).toThrow()
  const v={residuals:{a:0}}
  expect(ledger5([v,v,{residuals:{a:Number.NaN}}])).toBe(false)
})
it('keeps case and rejects inherited tool names and repeated evidence',()=>{
  expect(route5(['a','constructor','a'],{a:'甲'})).toBe('a=甲')
  expect(depth5([[' a '],['a'],[' b ']])).toBe(2)
  expect(links5([{id:'a',concepts:['CO']},{id:'b',concepts:['Co']}]).size).toBe(0)
  expect(concept5('constructor')).toEqual([])
})
