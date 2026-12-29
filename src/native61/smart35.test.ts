import {it,expect,vi} from 'vitest'
import {localReview,retryHint,collect,interpretation,verifyChoice,evaluationPrompt} from './smart35'
import {ResourceIndex} from './search'
const plan=interpretation.parse({goal:'查找',conditions:[],entities:['水'],ambiguous:false,searches:['水','水']})
const water={version:1 as const,id:'structure:water',kind:'molecule' as const,title:'水',aliases:[],formulas:['H2O'],sources:[],facts:[],review:'待核对',target:'water'}
it('rejects external ids, hidden tools, and stale candidates',()=>{
 const db=new ResourceIndex()
 db.put(water)
 db.put({...water,id:'personal:water',title:'私有记录',aliases:['水']})
 const items=collect('寻找水',plan,db,new AbortController().signal)
 expect(items.map(x=>x.id)).toEqual([water.id])
 expect(evaluationPrompt('寻找水',plan,items)).not.toContain('私有记录')
 const decide=(picks:number[],extra={})=>verifyChoice(JSON.stringify({status:'exact',picks,reason:'核对',...extra}),plan,items,db)
 for(const votes of [[0],[2],[1,1]])expect(()=>decide(votes)).toThrow()
 expect(()=>decide([1],{save:true})).toThrow()
 expect(decide([1]).status).toBe('partial')
 db.remove(water.id)
 expect(()=>decide([1])).toThrow()
})
it('bounds repeated searches, separates failure and cancellation, refreshes vectors',()=>{
 const db=new ResourceIndex()
 db.put(water)
 expect(db.vector35('H2O').has(water.id)).toBe(true)
 db.remove(water.id)
 expect(db.vector35('H2O').size).toBe(0)
 const spy=vi.spyOn(db,'search')
 const c=new AbortController()
 expect(collect('水',plan,db,c.signal)).toEqual([])
 expect(spy).toHaveBeenCalledTimes(1)
 spy.mockImplementationOnce(()=>{throw Error()})
 expect(()=>collect('水',plan,db,c.signal)).toThrow(/失败/)
 c.abort()
 expect(()=>collect('水',plan,db,c.signal)).toThrow()
})
it('never elevates model confidence above local evidence or resolves competing structures',()=>{
 const db=new ResourceIndex()
 db.put(water);db.put({...water,id:'catalog:water'})
 const rows=collect('水',plan,db,new AbortController().signal)
 const result=verifyChoice('{"status":"exact","picks":[2],"reason":"候选"}',plan,rows,db)
 expect(result.status).toBe('ambiguous')
 expect(rows).toHaveLength(2)
})

it('includes built-in exercises and lessons while excluding private copies',()=>{
 const db=new ResourceIndex()
 for(const kind of ['exercise','lesson'] as const){
   for(const prefix of ['','personal:'])db.put({...water,kind,id:prefix+kind+':water',title:prefix+'水',formulas:[]})
 }
 const items=collect('水',plan,db,new AbortController().signal)
 expect(items.map(x=>x.id).sort()).toEqual(['exercise:water','lesson:water'])
})

it('keeps failed output out of the next confirmation and preserves strict validation',()=>{
 const result=interpretation.safeParse({...plan,entities:Array(6).fill('untrusted'),conditions:Array(6).fill('untrusted')})
 if(result.success)throw Error('expected format failure')
 const hint=retryHint(result.error)
 expect(hint).toContain('entities')
 expect(hint).toContain('conditions')
 expect(hint).not.toContain('untrusted')
 expect(retryHint(new Error('untrusted'))).toBe('')
})

it('returns only offline identities after a malformed intent, never sends model output to the index',()=>{
 const db=new ResourceIndex()
 db.put(water)
 const spy=vi.spyOn(db,'search')
 const items=localReview(water.title,db)
 expect(spy.mock.calls[0]).toEqual([water.title])
 expect(items).toContainEqual({id:water.id,title:water.title,kind:water.kind})
 db.remove(water.id)
 expect(localReview(water.title,db)).toEqual([])
})

it('binds the experiment evidence to shipped identity and leaves the original question intact',()=>{
 const entry={id:'experiment:carbonate',title:'碳酸盐逐步酸化',kind:'experiment',formula:'',via:'source',direct:false}
 const query='保留原条件，不改变气压'
 const prompt=evaluationPrompt(query,plan,[entry])
 expect(prompt).toContain(query)
 expect(prompt).toContain('原生功能依据')
 for(const altered of [{...entry,id:'personal:carbonate'},{...entry,title:'custom'}]){
   expect(evaluationPrompt(query,plan,[altered])).not.toContain('原生功能依据')
 }
})
