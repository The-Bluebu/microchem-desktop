import {z} from 'zod'
import type {Hit,SearchService} from './contracts'
import {routeAdvice} from './routeAdvice'

export const intentSchema=z.strictObject({
  action:z.enum(['explain','structure','plan','scene','equation','exercise','dilution','molecule']),
  searches:z.array(z.string().trim().min(1).max(96).regex(/^[^<>\p{Cc}]+$/u)).min(1).max(3),
  constraints:z.string().trim().min(1).max(180).regex(/^[^<>\p{Cc}]+$/u)
})
export const requestDecision='你是教学任务规划器。依据本轮问题和已提供的候选，返回纯 JSON，只有 action、searches、constraints 三项。action 为 explain 解释或查找、structure 已有结构、plan 组合结构课件、scene 已有反应动画、equation 缺失的净式、exercise 练习改编、dilution 强弱酸稀释或 molecule 缺失的中性有机分子。searches 为一至三个简短本地检索词，优先标准名称，保留电荷、物态、反应条件和角色，避免臆造。constraints 是不超过180字的约束与需澄清事项。不得输出保存、路径或权限字段。仅作建议，已有资源优先。'
type Intent=z.infer<typeof intentSchema>
export type Decision={intent:Intent;steps:{query:string;hits:Hit[];status:string}[]}
export async function resolveDecision(raw:string,index:SearchService,signal:AbortSignal,notify:()=>void){
  let intent:Intent
  try{intent=intentSchema.parse(JSON.parse(raw))}catch{throw Error(routeAdvice('schema'))}
  const steps:Decision['steps']=[]
  for(const query of new Set(intent.searches)){
    signal.throwIfAborted()
    await new Promise(resolve=>setTimeout(resolve,0))
    signal.throwIfAborted()
    let hits:Hit[]
    try{hits=index.search(query)}catch{throw Error('本地检索异常，请重载索引。不能据此判断缺失。')}
    const exact=hits.filter(h=>h.score===100)
    const status=exact.length===1?'检索词精确命中':hits.length?'相关或有歧义':routeAdvice('empty')
    steps.push({query,status,hits:hits.slice(0,5)})
    notify()
  }
  signal.throwIfAborted()
  return {intent,steps}
}
