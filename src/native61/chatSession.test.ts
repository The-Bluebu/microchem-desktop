import {describe,expect,it} from 'vitest'
import {conversationNeedsManualResume,conversationSnapshotKey,readConversationSnapshot,writeConversationSnapshot,type ConversationSnapshot} from './chatSession'

const example:ConversationSnapshot={version:1,items:[
  {id:'teacher-1',role:'user',text:'比较水和二氧化碳的空间结构'},
  {id:'assistant-1',role:'assistant',text:'水分子为弯曲结构；二氧化碳为直线结构。'},
],turns:[{question:'比较水和二氧化碳的空间结构',answer:'水分子为弯曲结构；二氧化碳为直线结构。'}]}

describe('local conversation checkpoint',()=>{
  it('round-trips a bounded transcript and recent model context',()=>{
    localStorage.removeItem(conversationSnapshotKey)
    expect(writeConversationSnapshot(example)).toBe(true)
    expect(readConversationSnapshot()).toEqual(example)
  })
  it('does not treat an interrupted user or tool message as a completed task',()=>{
    expect(conversationNeedsManualResume({...example,items:[...example.items,{id:'teacher-2',role:'user',text:'继续修改'}]})).toBe(true)
    expect(conversationNeedsManualResume({...example,items:[...example.items,{id:'tool-2',role:'tool',text:'本机检索完成'}]})).toBe(true)
    expect(conversationNeedsManualResume(example)).toBe(false)
  })
  it('ignores malformed or oversized snapshots without throwing',()=>{
    localStorage.setItem(conversationSnapshotKey,JSON.stringify({...example,items:[{...example.items[0],role:'system'}]}))
    expect(readConversationSnapshot()).toBeUndefined()
    expect(writeConversationSnapshot({...example,items:[{id:'huge',role:'assistant',text:'x'.repeat(262_145)}],turns:[]})).toBe(false)
  })
  it('leaves an existing valid checkpoint intact when browser storage rejects a write',()=>{
    localStorage.setItem(conversationSnapshotKey,JSON.stringify(example))
    const blocked={setItem(){throw new DOMException('blocked','QuotaExceededError')}}
    expect(writeConversationSnapshot({...example,items:[]},blocked)).toBe(false)
    expect(readConversationSnapshot()).toEqual(example)
  })
  it('can isolate P2 transcripts by project while leaving the legacy default key untouched',()=>{
    localStorage.clear()
    const other={...example,items:[{id:'teacher-other',role:'user' as const,text:'另一个项目的问题'}]}
    expect(writeConversationSnapshot(example,localStorage,'microchem:conversation:ui2:project-a')).toBe(true)
    expect(writeConversationSnapshot(other,localStorage,'microchem:conversation:ui2:project-b')).toBe(true)
    expect(readConversationSnapshot(localStorage,'microchem:conversation:ui2:project-a')).toEqual(example)
    expect(readConversationSnapshot(localStorage,'microchem:conversation:ui2:project-b')).toEqual(other)
    expect(readConversationSnapshot()).toBeUndefined()
    writeConversationSnapshot(other)
    expect(readConversationSnapshot()).toEqual(other)
    expect(readConversationSnapshot(localStorage,'microchem:conversation:ui2:project-a')).toEqual(example)
  })
})
