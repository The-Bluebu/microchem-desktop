import { builtinTasks } from '../student/tasks'
import { StudentTaskSchema,type StudentTask } from '../student/schema'
import { evaluateGraph } from '../student/rules'
import type { ResourceIndex } from './search'
import type { TeachingTask } from './agent'
import { readExercise } from './exerciseCopy'

export function registerExercise(index:ResourceIndex,value:StudentTask,personal:boolean){
  const id=(personal?'personal:exercise:':'exercise:')+value.id
  index.put({id,version:1,kind:'exercise',title:value.title,aliases:value.targets.map(t=>t.label),
    formulas:[],facts:[value.prompt,...value.learningObjectives,...(value.targetFormula?[value.targetFormula]:[])],
    sources:[value.scopeNote],review:personal?'个人草稿 · 待审核':'内置练习',target:value.id})
}
export function options(task:TeachingTask){
  return task.hits.flatMap(({resource:r})=>{
    const source=builtinTasks.find(t=>'exercise:'+t.id===r.id)
    return source&&source.scope==='supported'&&source.targets.length?[source]:[]
  }).slice(0,4)
}
export function compileExercise(task:TeachingTask,text:string){
  const list=options(task)
  const copy=readExercise(text,list.map(t=>t.id))
  const source=list.find(t=>t.id===copy?.id)
  if(!copy||!source)throw Error('只能改编检索到的受支持练习')
  const result=StudentTaskSchema.parse({...structuredClone(source),id:'user-61-'+crypto.randomUUID(),
    title:copy.title,prompt:copy.prompt,contentOrigin:'user',reviewStatus:'pending',
    scopeNote:'AI 辅助改编自 '+source.id+' · '+source.scopeNote})
  for(const target of result.targets){
    if(!['correct-exact','correct-equivalent'].includes(evaluateGraph(target.graph,result).verdict))
      throw Error('参考图未通过本机规则')
  }
  return result
}
