import {collect} from './smart35'
import {expect,it} from 'vitest'
import {ResourceIndex} from './search'
import {TeachingTask} from './agent'
import {metricStats} from './metricStats'
import type {Resource} from './contracts'

const pairs:[string,string][]=[['Co','CO'],['Fe²⁺','Fe³⁺'],['NO2⁻','NO3⁻'],['OH⁻','O²⁻'],['SO4²⁻','SO3²⁻'],
  ['CO3²⁻','C2O4²⁻'],['ClO⁻','ClO2⁻'],['MnO4⁻','MnO4²⁻'],['NH4⁺','NH3'],['Cu⁺','Cu²⁺'],
  ['O2⁻','O2²⁻'],['HSO4⁻','HSO3⁻'],['CrO4²⁻','Cr2O7²⁻']]
const entry=(id:string,title:string,formula:string):Resource=>({id,title,kind:'molecule',formulas:[formula],target:id,version:1,aliases:[],facts:[],sources:[],review:'待审'})
it('keeps chemical identities separate and detects unavailable species in a controlled index',async()=>{
  const index=new ResourceIndex()
  for(const formula of pairs.flat())index.put(entry(formula,'样本',formula))
  for(const [i,name] of ['乙醇','二甲醚','金刚石','石墨'].entries())index.put(entry(name,name,i<2?'C2H6O':'C'))
  let incorrect=0
  for(const f of pairs.flat()){
    const hits=index.search(f)
    if(hits.length!==1||hits[0]?.resource.id!==f)incorrect++
  }
  for(const f of ['C2H6O','C']){
    const task=new TeachingTask(index)
    await task.execute({tool:'search',query:f})
    expect(task.phase).toBe('partial')
    expect(task.hits.length).toBe(2)
  }
  const missing=['Fe⁺','NO⁺','CO2','NO2','SO4⁻','NH2⁻','NaCl','Cu','O2','Co²⁺','ClO4⁻','H2O']
  let detected=0
  for(const f of missing){
    const task=new TeachingTask(index)
    await task.execute({tool:'search',query:f})
    if(task.phase==='missing')detected++
  }
  console.log({incorrect,total:pairs.flat().length,detected,missing:missing.length})
  expect(incorrect).toBe(0)
  expect(detected).toBe(missing.length)
})
it('refreshes Chinese vocabulary, compound constraints, and nearest-rank statistics',()=>{
  const db=new ResourceIndex()
  db.put(entry('first','异丙醇','C3H8O'))
  expect(db.search('展示异丙醇分子形状')[0]?.resource.id).toBe('first')
  db.remove('first')
  expect(db.search('展示异丙醇分子形状')).toEqual([])
  db.put({...entry('dual','课堂',''),aliases:['异丙醇','乙醇']})
  db.put(entry('single','乙醇','C2H6O'))
  expect(db.search('比较异丙醇与乙醇')[0]?.resource.id).toBe('dual')
  expect(metricStats([0,2,1,NaN])).toEqual({n:3,p95:2})
})

it('does not split locants, English words or ignore independent formula constraints',()=>{
 const db=new ResourceIndex()
 db.put(entry('ring','苯','C6H6'))
 expect(db.search('请介绍苯的性质')[0]?.resource.id).toBe('ring')
 expect(db.search('观察甲苯的分子结构').some(r=>r.resource.id==='ring'&&r.score>=99)).toBe(false)
 db.put(entry('a','N-甲基乙酰胺','C3H7NO'))
 db.put(entry('b','乙酰胺','C2H5NO'))
 db.put(entry('c','2-Methylpentane','C6H14'))
 expect(db.search('请看N-甲基乙酰胺的分子结构')[0]?.resource.id).toBe('a')
 expect(db.search('我想观察2-Methylpentane的三维模型')[0]?.resource.id).toBe('c')
 expect(db.search('比较N-甲基乙酰胺与Fe³⁺')).toHaveLength(0)
 expect(db.search('比较N-甲基乙酰胺与CO')).toHaveLength(0)
})

it('keeps a full alias ahead of a structural name contained inside it',()=>{
 const db=new ResourceIndex()
 db.put(entry('base','乙醇','C2H6O'))
 db.put({...entry('full','2-氯乙醇','C2H5ClO'),aliases:['氯乙醇']})
 expect(db.search('氯乙醇')[0]?.resource.id).toBe('full')
 expect(db.search('请展示乙醇的分子结构')[0]?.resource.id).toBe('base')
})

it('does not let an incompatible rewrite expand a bare formula or equation beyond the local scientific index',()=>{
 const db=new ResourceIndex()
 for(const f of pairs.flat())db.put(entry('catalog:'+f,'样本',f))
 const signal=new AbortController().signal
 const run=(query:string,wrong:string)=>collect(query,{goal:'判断物种',entities:[wrong],conditions:[],ambiguous:false,searches:[wrong]},db,signal).map(r=>r.id)
 const conflicts=pairs.flatMap<[string,string]>(([a,b])=>[[a,b],[b,a]]).filter(([query,wrong])=>run(query,wrong).join()!=='catalog:'+query)
 const missing=['Fe⁺','NO⁺','CO2','NO2','SO4⁻','NH2⁻','NaCl','Cu','O2','Co²⁺','ClO4⁻','H2O']
 const extra=missing.filter(f=>run(f,'Co').length)
 console.log({conflicts:conflicts.length,missingWithDistractors:extra.length})
 expect(conflicts).toEqual([])
 expect(extra).toEqual([])
 expect(run('2H2 + O2 -> 2H2O','Co')).toEqual([])
})
