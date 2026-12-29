import {z} from 'zod'
import {decodeSceneDocument,encodeSceneDocument,type SceneDocument} from '../scene/core'
import {isSavableExperiment,readCheckpoint} from '../reactions/expansion/experimentCheckpoint'
import {playableScenes} from '../reactions/data/playable-scenes'
import {loadModel,modelAvailable,type SourceRecord} from '../scene/ui/sources'
import {prefix} from './lessonLibrary'

const checkpoint=z.array(z.strictObject({id:z.string().min(1).max(160),revision:z.number().int().nonnegative(),digest:z.string().regex(/^[0-9a-f]{64}$/)})).min(2).max(12)
const keyPrefix='microchem:bundle:pending:7:'
async function digest(text:string){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
export function pendingBundles(){
 return Object.keys(localStorage).filter(k=>k.startsWith(keyPrefix)&&/^[0-9a-f]{64}$/.test(k.slice(keyPrefix.length))).flatMap(key=>{
  try{
   const rows=checkpoint.parse(JSON.parse(localStorage.getItem(key)!))
   return [{key,count:rows.length}]
  }catch{return []}
 })
}
function latest(id:string){
 const doc=decodeSceneDocument(localStorage.getItem(prefix+id)??'')
 if(doc.id!==id)throw Error('identity')
 return doc
}
export async function restoreBundle(key:string){
 const text=localStorage.getItem(key)
 if(!text||key!==keyPrefix+await digest(text))throw Error('checkpoint')
 const rows=checkpoint.parse(JSON.parse(text))
 return Promise.all(rows.map(async row=>{
   const doc=latest(row.id)
   if(doc.revision!==row.revision||await digest(encodeSceneDocument(doc))!==row.digest)throw Error('revision')
   return doc
 }))
}
export async function stageBundle(docs:SceneDocument[],records:readonly SourceRecord[],signal:AbortSignal){
 if(docs.length<2||docs.length>12||new Set(docs.map(d=>d.id)).size!==docs.length)throw Error('selection')
 await validateDependencies(docs,records,signal)
 const texts=docs.map(d=>encodeSceneDocument(d))
 const rows=await Promise.all(docs.map(async(d,i)=>({id:d.id,revision:d.revision,digest:await digest(texts[i]!)})))
 const body=JSON.stringify(checkpoint.parse(rows))
 const key=keyPrefix+await digest(body)
 signal.throwIfAborted()
 for(const [i,doc] of docs.entries())if(encodeSceneDocument(latest(doc.id))!==texts[i])throw Error('stale')
 localStorage.setItem(key,body)
 return {texts,key,finish(){
   if(localStorage.getItem(key)===body)localStorage.removeItem(key)
 }}
}

export async function validateDependencies(docs:SceneDocument[],records:readonly SourceRecord[],signal:AbortSignal){
 const checked=new Set<SourceRecord>()
 for(const doc of docs){
  signal.throwIfAborted()
  for(const s of doc.structures){
    if(s.snapshot)continue
    const record=records.find(r=>r.id===s.sourceId&&r.kind===s.kind&&r.revision===s.sourceRevision)
    if(!record||!modelAvailable(record)||record.candidate?.status==='pending')throw Error('source')
    if(!checked.has(record)){
      const data=await loadModel(record,signal)
      if(data.kind!==s.kind)throw Error('model')
      checked.add(record)
    }
  }
  for(const clip of doc.experimentClips??[]){
    if(!isSavableExperiment(clip.modelId)||!readCheckpoint(clip.modelId,clip))throw Error('experiment')
  }
  for(const clip of doc.reactionClips??[]){
    if(!playableScenes.some(s=>s.reaction.id===clip.reactionId&&s.reaction.revision===clip.reactionRevision))throw Error('reaction')
  }
 }
 signal.throwIfAborted()
}
