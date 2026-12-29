import { chemicalEntities } from '../../data/entities'
import { vseprRule } from '../../student/rules'
import type { SceneDocument } from '../../scene/core'
import { isLessonStep } from '../lessons/catalog'
import type { P3PlanNode } from './types'

export function publicSource(output?:Record<string,unknown>) {
  const source = output?.pubchem
  if (!source || Array.isArray(source) || typeof source!=='object' || !('cid' in source) || !Number.isSafeInteger(source.cid) || !output?.identityVerified || !output.conformerConverged) return ''
  return `${output.title}（${output.formula}）的结构来自 PubChem CID ${source.cid}。三维坐标由本机 RDKit 通过 ETKDGv3 生成，已用 ${output.forceField} 优化收敛。这是计算构象，不能当作实验坐标或全局最低能量构象。`
}

// Use only the active validated document for numeric facts and teaching order.
export function nativeSummary(goal:string, plan:P3PlanNode[], doc:SceneDocument, answer:string) {
  const done = plan.filter(n=>n.status==='done')
  const sources = done.filter(n=>n.tool==='molecule.create_from_pubchem').map(n=>publicSource(n.output)).filter(Boolean)
  const geometry = /构型|形状|空间结构/.test(goal) && doc.views.length>1 ? doc.views.flatMap(v=>{
    const s = doc.structures.find(s=>s.id===v.structureId)
    if (!s || s.snapshot || s.provenance?.origin!=='ideal') return []
    const graph = chemicalEntities.find(e=>e.id===s.sourceId)?.molecularGraph
    if (!graph) return []
    const result = vseprRule.evaluate({graph,task:null})[0]
    return result ? [s.title+'：'+result.studentMessage] : []
  }) : []
  const measured = done.flatMap(n=>{
    const output = n.output
    if (!n.tool.startsWith('measurement.') || !output || !Array.isArray(output.pointLabels)) return []
    const m = doc.measurements.find(m=>m.id===output.measurementId)
    const structure = doc.structures.find(s=>s.id===m?.structureId)
    if (!structure || !m || m.structureRevision!==structure.revision || m.value!==output.value) return []
    return [structure.title+' '+output.pointLabels.join('–')+' = '+Number(m.value.toFixed(5))+' '+m.unit+'（'+m.method+'）']
  })
  const steps = done.some(n=>n.tool==='lesson.compose' || n.tool==='lesson.revise') ? doc.steps.filter(isLessonStep):[]
  const sequence = steps.length ? ['当前教学副本共 '+steps.length+' 步，'+steps.slice(0,8).map((s,i)=>(i+1)+'. '+s.title).join(' → ')+(steps.length>8?'…':'。')] : []
  if (!sources.length && geometry.length<2 && !sequence.length && !measured.length) return answer
  const facts = [...sources,...geometry,...new Set(measured),...sequence]
  if (/为什么|解释|分析|说明原因|作用|讲解/.test(goal) && !sources.length && geometry.length<2) facts.push(answer)
  return facts.join('\n')
}
