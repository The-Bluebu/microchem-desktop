import {createSceneDocument,createSceneHistory,executeSceneCommands,encodeSceneDocument,decodeSceneDocument,type SceneCommand} from '../scene/core'
import {loadModel,modelAvailable,type SourceRecord} from '../scene/ui/sources'
import {attribution} from './sourceAttribution'
import {lessonSteps} from './lessonSteps'

export async function buildLesson(rows:SourceRecord[],signal:AbortSignal,assisted=false){
  if(!rows.length||rows.length>2||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('请选一至两个不同的结构')
  const commands:SceneCommand[]=[]
  const items=[]
  for(const record of rows){
    signal.throwIfAborted()
    if(!modelAvailable(record)||record.candidate?.status==='pending')throw Error('缺少已核验的结构文件')
    const data=await loadModel(record,signal)
    signal.throwIfAborted()
    if(data.kind!==record.kind || (data.kind==='molecule'&&!data.data.trim()))throw Error('结构数据不匹配')
    const id=crypto.randomUUID()
    commands.push({type:'structure.add',structure:{id,sourceId:record.id,sourceRevision:record.revision,
      title:record.name.slice(0,160),kind:record.kind,provenance:attribution(record)}},
    {type:'view.set',view:{id:items.length?'right':'left',structureId:id}})
    items.push({id,name:record.name,kind:record.kind,limitation:record.limitation||'资料未注明局限，需补充核验'})
  }
  for(const step of lessonSteps(items))commands.push({type:'step.upsert',step:{...step,origin:assisted?'ai':'user'}})
  const initial=createSceneDocument(('结构探究 · '+items.map(r=>r.name).join('与')).slice(0,160))
  return decodeSceneDocument(encodeSceneDocument(executeSceneCommands(createSceneHistory(initial),commands).document))
}
