import { expect, it } from 'vitest'
import { TeachingTask,tools } from './agent'
import { ResourceIndex } from './search'

function fixture(){
  const db = new ResourceIndex()
  for(const formula of ['Co','CO','NO₂⁻','NO₃⁻','Fe²⁺','Fe³⁺','O²⁻','O₂⁻','C2H6O','C₂H₆O','2H2 + O2 → 2H2O'])
    db.put({id:'id:'+formula,title:'样本',kind:'molecule',formulas:[formula],facts:[],aliases:[],sources:[],review:'待审',target:formula,version:1})
  return db
}
it('preserves formula case, charge, isomers and equation direction',()=>{
  const db=fixture()
  for(const term of ['Co','CO','NO2-','NO3-','Fe2+','Fe3+']) expect(db.search(term)).toHaveLength(1)
  expect(db.search('O²⁻').map(x=>x.resource.target)).toEqual(['O²⁻'])
  expect(db.search('O₂⁻').map(x=>x.resource.target)).toEqual(['O₂⁻'])
  expect(db.search('C2H6O')).toHaveLength(2)
  expect(db.search('2O2 + 4H2 → 4H2O')).toHaveLength(1)
  expect(db.search('2H2O → 2H2 + O2')).toHaveLength(0)
})
it('never routes search failure to creation and refuses unknown capabilities',async()=>{
  const task=new TeachingTask({search(){throw Error()},get:()=>undefined})
  await task.execute({tool:'search',query:'unknown'})
  expect(task.phase).toBe('failed')
  expect(tools.safeParse({tool:'save',approved:true}).success).toBe(false)
  await expect(task.execute({tool:'previewEquation',title:'a',equation:'H2 -> 2H'})).rejects.toThrow()
})
it('retains a bounded local index error instead of silently classifying a search as a miss',async()=>{
  const task=new TeachingTask({search(){throw Error('index snapshot revision mismatch')},get:()=>undefined})
  await task.searchQueries(['氯化钠'],'查找氯化钠')
  expect(task.phase).toBe('failed')
  expect(task.error).toContain('index snapshot revision mismatch')
  expect(task.error).toContain('不能据此判定资源缺失')
})
it('cancels pending work',async()=>{
  const task=new TeachingTask(fixture())
  const wait=task.execute({tool:'search',query:'CO'})
  task.cancel()
  await wait
  expect(task.phase).toBe('cancelled')
})

it('binds a current-canvas measurement without fabricating a catalogue-search result',()=>{
  const task=new TeachingTask(fixture())
  task.startCanvasMeasurement('测量当前画布 Na 1 与 Cl 23 的周期距离')
  expect(task.phase).toBe('canvas')
  expect(task.query).toContain('Na 1')
  expect(task.searchTerms).toEqual([])
  expect(task.hits).toEqual([])
})
it('runs model-planned multi-query local search only after the API step and merges duplicate resources deterministically',async()=>{
  const db=fixture()
  const task=new TeachingTask(db)
  await task.searchQueries(['Fe²⁺','Fe3+','O₂⁻'],'Compare iron charge states')
  expect(task.searchTerms).toEqual(['Fe²⁺','Fe3+','O₂⁻'])
  expect(task.query).toBe('Compare iron charge states')
  expect(task.phase).toBe('partial')
  expect(task.hits.map(hit=>hit.resource.target).sort()).toEqual(['Fe²⁺','Fe³⁺','O₂⁻'].sort())
})
it('requires approval for a specific balanced draft and never marks failed persistence saved',async()=>{
  const task=new TeachingTask(fixture())
  await task.execute({tool:'search',query:'LiCl'})
  await task.execute({tool:'previewEquation',title:'锂盐',equation:'2Li + Cl2 -> 2LiCl'})
  expect(task.phase).toBe('preview')
  expect(()=>task.confirm(false,()=>{})).toThrow()
  expect(()=>task.confirm(true,()=>{throw Error('quota')})).toThrow()
  expect(task.phase).toBe('preview')
  task.confirm(true,()=>{})
  expect(task.phase).toBe('saved')
  expect(()=>task.confirm(true,()=>{})).toThrow()
})

it('permits correction of an invalid formula and revokes approval on edit',async()=>{
  const task=new TeachingTask(fixture())
  await task.execute({tool:'search',query:'LiCl'})
  await task.execute({tool:'previewEquation',title:'LiCl',equation:'Li + Cl2 -> LiCl'})
  expect(task.error).toBeTruthy()
  expect(task.phase).toBe('missing')
  await task.execute({tool:'previewEquation',title:'LiCl',equation:'2Li + Cl2 -> 2LiCl'})
  expect(task.error).toBe('')
  task.revise()
  expect(()=>task.confirm(true,()=>{})).toThrow()
})

it('allows teacher-directed local validation beyond the old call cap while stopping an identical repeat',async()=>{
  const task=new TeachingTask({search:()=>[],get:()=>undefined})
  await task.searchQueries(['水的生成'],'逐次核验水的生成反应')
  const same={tool:'previewEquation',title:'水的生成',equation:'2H2 + O2 -> 2H2O'}
  await task.execute(same)
  expect(task.phase).toBe('preview')
  await expect(task.execute(same)).rejects.toThrow('重复的本机工具请求，未重复执行。')

  for(let attempt=1;attempt<5;attempt++){
    task.revise()
    await task.execute({...same,title:`水的生成（第${attempt+1}次复核）`})
    expect(task.phase).toBe('preview')
  }
})

it('matches inline species while preserving case, multiple constraints and charge',()=>{
  const db=fixture()
  for(const term of ['Co','CO','Fe²⁺','Fe³⁺','O₂⁻']){
    const hits=db.search('解释'+term+'的性质')
    expect(hits.map(r=>r.resource.target)).toEqual([term])
    expect(hits[0]!.score).toBeLessThan(100)
  }
  expect(db.search('比较Fe2+和Fe3+')).toHaveLength(0)
  expect(db.search('O 2-').map(r=>r.resource.target)).toEqual(['O²⁻'])
})
