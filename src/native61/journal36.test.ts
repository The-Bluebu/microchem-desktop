import {it,expect,afterEach} from 'vitest'
import {commitPlan,journalPrefix,pending,record,rejectReview,type Pending} from './journal36'
import {prefix} from './lessonLibrary'
import type {SceneDocument} from '../scene/core'
const run=crypto.randomUUID()
const row:Pending={run,attempt:crypto.randomUUID(),plan:{title:'恢复',steps:[{kind:'molecule',query:'水'}]},ids:[],phase:'review',completed:1}
afterEach(()=>{localStorage.removeItem(journalPrefix+run);localStorage.removeItem(prefix+run)})
it('rejects forged approvals, stale windows, and interrupted commits',()=>{
  localStorage.setItem(journalPrefix+run,JSON.stringify({...row,confirmed:true}))
  expect(pending()).toEqual([])
  record(row)
  expect(pending()).toEqual([row])
  record({...row,attempt:crypto.randomUUID(),phase:'rejected'},row.attempt)
  expect(()=>commitPlan(row,{id:run} as SceneDocument)).toThrow()
  expect(()=>record(row,row.attempt)).toThrow()
  expect(localStorage.getItem(prefix+run)).toBeNull()
})
it('never resumes a committed lesson even if journal cleanup failed',()=>{
  record(row)
  localStorage.setItem(prefix+run,'existing')
  expect(pending()).toEqual([])
  expect(()=>record(row)).toThrow()
  expect(()=>commitPlan(row,{id:run} as SceneDocument)).toThrow()
  expect(localStorage.getItem(prefix+run)).toBe('existing')
})

it('revokes old editor revisions after rejection but permits a fresh teacher revision',()=>{
  record(row)
  const rejected=rejectReview(row)
  expect(rejected.attempt).not.toBe(row.attempt)
  expect(()=>rejectReview(row)).toThrow()
  const revised:Pending={...row,phase:'checking',attempt:crypto.randomUUID(),completed:0}
  expect(()=>record(revised,row.attempt)).toThrow()
  expect(pending()).toEqual([rejected])
  record(revised,rejected.attempt)
  expect(pending()).toEqual([revised])
})
