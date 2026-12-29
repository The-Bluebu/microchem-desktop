import {z} from 'zod'

const item=z.strictObject({
  id:z.string().min(1).max(96),
  role:z.enum(['user','assistant','tool']),
  text:z.string().max(16_384),
})
const turn=z.strictObject({question:z.string().max(4_096),answer:z.string().max(12_288)})
const snapshot=z.strictObject({version:z.literal(1),items:z.array(item).max(80),turns:z.array(turn).max(2)})
  .superRefine((value,context)=>{
    const size=[...value.items.map(row=>row.text),...value.turns.flatMap(row=>[row.question,row.answer])]
      .reduce((total,text)=>total+text.length,0)
    if(size>262_144)context.addIssue({code:'custom',path:[],message:'本机对话快照超过安全容量'})
  })

export type ConversationChatItem=z.infer<typeof item>
export type ConversationSnapshot=z.infer<typeof snapshot>
export const conversationSnapshotKey='microchem:conversation:ui13:v1'

/** Reads only bounded local conversation text; no provider credentials or canvas state are stored here. */
export function readConversationSnapshot(storage:Pick<Storage,'getItem'>=localStorage,key=conversationSnapshotKey):ConversationSnapshot|undefined{
  try{
    const raw=storage.getItem(key)
    if(!raw)return undefined
    const result=snapshot.safeParse(JSON.parse(raw))
    return result.success?result.data:undefined
  }catch{return undefined}
}

/** Writes a bounded local transcript checkpoint. A failed write leaves the prior checkpoint intact. */
export function writeConversationSnapshot(value:ConversationSnapshot,storage:Pick<Storage,'setItem'>=localStorage,key=conversationSnapshotKey):boolean{
  const safe=snapshot.safeParse(value)
  if(!safe.success)return false
  try{storage.setItem(key,JSON.stringify(safe.data));return true}catch{return false}
}

export function conversationNeedsManualResume(value:ConversationSnapshot|undefined){
  const last=value?.items.at(-1)
  return !!last&&(last.role==='user'||last.role==='tool')
}
