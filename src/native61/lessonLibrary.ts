import {decodeSceneDocument,type SceneDocument} from '../scene/core'
import type {ResourceIndex} from './search'
export const prefix='microchem:lesson:61:'
export function savedLessons(){
  const list:SceneDocument[]=[]
  for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
    try{
      const doc=decodeSceneDocument(localStorage.getItem(key)??'')
      if(prefix+doc.id===key)list.push(doc)
    }catch{ /* Retain unreadable entries for manual recovery. */ }
  }
  return list
}

export function indexLesson(index:ResourceIndex,doc:SceneDocument){
  index.put({version:1,id:'personal:lesson:'+doc.id,title:doc.title,kind:'lesson',target:doc.id,
    aliases:[...doc.structures,...doc.reactionClips??[],...doc.experimentClips??[]].map(r=>r.title),formulas:[],facts:doc.steps.map(r=>r.title),
    review:'个人草稿 · 待审核',sources:doc.structures.map(r=>r.provenance?.citation??r.sourceId)})
}
