import { areIsomorphic, atomBondOrder, atomDegree, containsSubstructure, graphFormula, neighborIds, netCharge } from './graph'
import type { MolecularAtom, MolecularGraph, RuleId, StudentTask, ValidationResult, Verdict } from './schema'

export interface RuleContext { graph: MolecularGraph; task: StudentTask | null }
export interface ValidationRule { id: RuleId; title: string; evaluate: (context: RuleContext) => ValidationResult[] }

const result = (ruleId: RuleId, severity: ValidationResult['severity'], studentMessage: string, teacherMessage: string, atomIds: string[] = [], bondIds: string[] = [], hints?: [string, string, string]): ValidationResult => ({ ruleId, severity, atomIds, bondIds, studentMessage, teacherMessage, ...(hints ? { hints } : {}) })

function components(graph: MolecularGraph): string[][] {
  const pending = new Set(graph.atoms.map((atom) => atom.id))
  const groups: string[][] = []
  while (pending.size) {
    const first = pending.values().next().value as string
    const group: string[] = []
    const queue = [first]
    pending.delete(first)
    while (queue.length) {
      const id = queue.shift()!
      group.push(id)
      neighborIds(graph, id).forEach((neighbor) => { if (pending.delete(neighbor)) queue.push(neighbor) })
    }
    groups.push(group)
  }
  return groups
}

export const graphIntegrityRule: ValidationRule = {
  id: 'graph.integrity', title: '图结构合法性', evaluate: ({ graph }) => {
    if (graph.atoms.length === 0) return [result('graph.integrity', 'error', '画布还是空的，请先添加原子。', '空图不能作为学生答案。', [], [], ['画布中还没有原子。', '先从元素面板选择一个中心原子。', '点击一个元素按钮添加第一个原子。'])]
    const groups = components(graph)
    if (groups.length > 1) return [result('graph.integrity', 'error', `当前结构分成 ${groups.length} 个互不相连的片段。`, '当前高中常见分子任务默认要求单一连通分子；可由任务配置扩展。', groups.flat(), [], ['有些原子还没有连入主体。', '检查每个原子是否通过化学键与主体相连。', `请连接或删除独立片段中的原子。`])]
    return [result('graph.integrity', 'success', '原子和化学键形成一个连通结构。', '图结构引用完整且为单片段。')]
  },
}

const COMMON_VALENCES: Record<MolecularAtom['element'], number[]> = { H: [1], C: [4], N: [3, 4], O: [1, 2, 3], F: [1], P: [3, 5], S: [2, 4, 6], Cl: [1] }
function expectedValences(atom: MolecularAtom): number[] {
  if (atom.element === 'N') return atom.formalCharge === 1 ? [4] : atom.formalCharge === -1 ? [2] : [3]
  if (atom.element === 'O') return atom.formalCharge === 1 ? [3] : atom.formalCharge === -1 ? [1] : [2]
  return COMMON_VALENCES[atom.element]
}

export const valenceRule: ValidationRule = {
  id: 'valence.common', title: '常见价态', evaluate: ({ graph }) => graph.atoms.flatMap((atom) => {
    const order = atomBondOrder(graph, atom.id)
    const expected = expectedValences(atom)
    if (order > Math.max(...expected)) return [result('valence.common', 'error', `这个 ${atom.element} 原子周围的总键级为 ${order}，超过当前模型中的常见价态。`, `原子 ${atom.id}（${atom.element}）总键级 ${order}，允许集合 ${expected.join('/') }。`, [atom.id], [], [`这个原子连接得可能太多。`, `回忆 ${atom.element} 在高中常见结构中的价态。`, `请减少 ${atom.element} 原子上的键或降低键级。`])]
    if (!expected.includes(order)) return [result('valence.common', 'warning', `这个 ${atom.element} 原子当前总键级为 ${order}，常见目标是 ${expected.join(' 或 ')}。`, `原子 ${atom.id} 欠价；搭建过程实时提示为 warning，提交时结合其他规则判断。`, [atom.id], [], ['这个原子的成键还没有完成。', `比较当前总键级 ${order} 与常见价态。`, `请检查 ${atom.element} 原子还需增加哪条键或提高哪条键级。`])]
    return []
  }),
}

const VALENCE_ELECTRONS: Record<MolecularAtom['element'], number> = { H: 1, C: 4, N: 5, O: 6, F: 7, P: 5, S: 6, Cl: 7 }
export function calculatedFormalCharge(graph: MolecularGraph, atom: MolecularAtom): number {
  return VALENCE_ELECTRONS[atom.element] - atom.lonePairs * 2 - atomBondOrder(graph, atom.id)
}

export const formalChargeRule: ValidationRule = {
  id: 'charge.formal', title: '形式电荷与净电荷', evaluate: ({ graph, task }) => {
    const findings = graph.atoms.flatMap((atom) => {
      const calculated = calculatedFormalCharge(graph, atom)
      return calculated === atom.formalCharge ? [] : [result('charge.formal', 'error', `这个 ${atom.element} 原子的电子记账得到形式电荷 ${calculated > 0 ? '+' : ''}${calculated}，与标注的 ${atom.formalCharge > 0 ? '+' : ''}${atom.formalCharge} 不一致。`, `原子 ${atom.id} 的 FC=${VALENCE_ELECTRONS[atom.element]}−${atom.lonePairs * 2}−${atomBondOrder(graph, atom.id)}=${calculated}。`, [atom.id], [], ['形式电荷标注与电子记账不一致。', '使用“价电子数－孤电子数－成键电子对数”检查。', `请调整该原子的孤电子对、键级或形式电荷标注。`])]
    })
    if (task?.targetNetCharge !== null && task?.targetNetCharge !== undefined && netCharge(graph) !== task.targetNetCharge) findings.push(result('charge.formal', 'error', `当前净电荷为 ${netCharge(graph) >= 0 ? '+' : ''}${netCharge(graph)}，题目要求 ${task.targetNetCharge >= 0 ? '+' : ''}${task.targetNetCharge}。`, '所有形式电荷之和与任务目标净电荷不一致。', graph.atoms.map((atom) => atom.id), [], ['所有原子的形式电荷相加后还不符合题意。', '净电荷等于各原子形式电荷的代数和。', '请检查需要标注正、负形式电荷的原子。']))
    return findings.length ? findings : [result('charge.formal', 'success', `形式电荷记账一致，净电荷为 ${netCharge(graph) >= 0 ? '+' : ''}${netCharge(graph)}。`, '逐原子形式电荷与净电荷目标一致。')]
  },
}

export const octetRule: ValidationRule = {
  id: 'electrons.octet', title: '二电子/八隅体与例外', evaluate: ({ graph }) => graph.atoms.flatMap((atom) => {
    const electrons = atomBondOrder(graph, atom.id) * 2 + atom.lonePairs * 2
    const allowed = atom.element === 'H' ? [2] : atom.element === 'P' || atom.element === 'S' ? [8, 10, 12] : [8]
    if (allowed.includes(electrons)) return []
    const tooMany = electrons > Math.max(...allowed)
    return [result('electrons.octet', tooMany ? 'error' : 'warning', `${atom.element} 原子周围计入 ${electrons} 个电子；${atom.element === 'H' ? '氢遵循二电子规则' : '请检查八隅体与预定义例外'}。`, `原子 ${atom.id} 周围电子数 ${electrons}，允许集合 ${allowed.join('/')}；P/S 的扩展价层仅作预定义例外。`, [atom.id], [], ['这个原子周围的电子数还不合适。', atom.element === 'H' ? '氢原子只需要 2 个电子。' : '数一数成键电子与孤电子；八隅体不是毫无例外的普遍定律。', '请调整相连键级或孤电子对数量。'])]
  }),
}

export const lonePairsRule: ValidationRule = {
  id: 'lone-pairs.count', title: '孤电子对数量', evaluate: ({ graph }) => graph.atoms.flatMap((atom) => {
    const remainder = VALENCE_ELECTRONS[atom.element] - atom.formalCharge - atomBondOrder(graph, atom.id)
    if (remainder < 0 || remainder % 2 !== 0) return []
    const expected = remainder / 2
    return expected === atom.lonePairs ? [] : [result('lone-pairs.count', 'error', `这个 ${atom.element} 原子应有 ${expected} 对孤电子对，当前画了 ${atom.lonePairs} 对。`, `由价电子数、标注形式电荷与总键级推得原子 ${atom.id} 应有 ${expected} 对孤电子对。`, [atom.id], [], ['孤电子对数量还没有补完整。', '完成成键后，把未参与成键的价电子两两配对。', `请把该 ${atom.element} 原子的孤电子对改为 ${expected} 对。`])]
  }),
}

export function geometryFor(domains: number, bondedAtoms: number): string {
  if (domains === 2) return '直线形'
  if (domains === 3) return bondedAtoms === 2 ? 'V 形（电子域为平面三角形）' : '平面三角形'
  if (domains === 4) return bondedAtoms === 2 ? 'V 形（电子域为四面体）' : bondedAtoms === 3 ? '三角锥形' : '正四面体'
  if (domains === 5) return '三角双锥电子域（本阶段仅给出基础建议）'
  if (domains === 6) return '八面体电子域（本阶段仅给出基础建议）'
  return '当前模型无法可靠给出构型建议'
}

export const vseprRule: ValidationRule = {
  id: 'vsepr.geometry', title: 'VSEPR 基础构型', evaluate: ({ graph }) => {
    if (!graph.atoms.length) return []
    const center = [...graph.atoms].sort((left, right) => atomDegree(graph, right.id) - atomDegree(graph, left.id))[0]!
    const domains = atomDegree(graph, center.id) + center.lonePairs
    const geometry = geometryFor(domains, atomDegree(graph, center.id))
    return [result('vsepr.geometry', domains >= 2 && domains <= 6 ? 'info' : 'warning', `以 ${center.element} 为中心时共有 ${domains} 个电子域，基础 VSEPR 建议：${geometry}。`, `多键按一个电子域计；中心原子 ${center.id} 有 ${atomDegree(graph, center.id)} 个成键域和 ${center.lonePairs} 对孤电子对。`, [center.id])]
  },
}

export const formulaRule: ValidationRule = {
  id: 'formula.match', title: '分子式匹配', evaluate: ({ graph, task }) => {
    if (!task?.targetFormula) return []
    const actual = graphFormula(graph)
    const normalize = (value: string) => value.replace(/[₀-₉]/g, (digit) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(digit)))
    return normalize(actual) === normalize(task.targetFormula)
      ? [result('formula.match', 'success', `分子式 ${actual} 与任务一致。`, '元素计数匹配。')]
      : [result('formula.match', 'error', `当前分子式是 ${actual}，题目目标是 ${task.targetFormula}。`, '元素种类或原子数量不匹配。', graph.atoms.map((atom) => atom.id), [], ['原子总数或元素种类还不符合题目。', '逐种元素清点下标。', `请把画布调整为 ${task.targetFormula}。`])]
  },
}

export const targetRule: ValidationRule = {
  id: 'graph.target', title: '目标结构比较', evaluate: ({ graph, task }) => {
    if (!task || task.acceptedRelationship === 'any-valid' || task.targets.length === 0) return []
    const strict = task.strictness === 'strict'
    const matched = task.targets.find((target) => task.acceptedRelationship === 'substructure' ? containsSubstructure(graph, target.graph) : areIsomorphic(graph, target.graph, strict))
    return matched
      ? [result('graph.target', 'success', `连接关系与“${matched.label}”一致；原子编号、绘制顺序和画面旋转不会影响判断。`, `通过图同构匹配目标 ${matched.id}。`)]
      : [result('graph.target', 'error', '这个结构在模型范围内可以成立，但连接关系不是本题目标。', `分子式可能相同，但未与 ${task.targets.map((target) => target.label).join('、')} 的图同构匹配。`, graph.atoms.map((atom) => atom.id), graph.bonds.map((bond) => bond.id), ['原子数可能正确，但连接关系不同。', '同分子式不等于同一种物质；比较哪些原子彼此相连。', `请对照题目指定的 ${task.targets.map((target) => target.label).join('或')} 调整连接。`])]
  },
}

export const scopeRule: ValidationRule = {
  id: 'scope.supported', title: '支持范围', evaluate: ({ graph, task }) => {
    if (task?.scope === 'out-of-scope') return [result('scope.supported', 'warning', '超出当前判定范围：系统不会把这个复杂体系武断判错。', task.scopeNote, graph.atoms.map((atom) => atom.id))]
    return []
  },
}

export const rules: ValidationRule[] = [scopeRule, graphIntegrityRule, valenceRule, formalChargeRule, octetRule, lonePairsRule, vseprRule, formulaRule, targetRule]

export interface Evaluation { verdict: Verdict; results: ValidationResult[]; problemCount: number }

export function evaluateGraph(graph: MolecularGraph, task: StudentTask | null, realtime = false): Evaluation {
  if (task?.scope === 'out-of-scope') {
    const results = scopeRule.evaluate({ graph, task })
    return { verdict: 'out-of-scope', results, problemCount: 0 }
  }
  const enabled = task ? new Set(task.enabledRuleIds) : new Set<RuleId>(rules.map((rule) => rule.id))
  const selected = rules.filter((rule) => enabled.has(rule.id) && rule.id !== 'scope.supported' && (!realtime || !['graph.target'].includes(rule.id)))
  const results = selected.flatMap((rule) => rule.evaluate({ graph, task }))
  const errors = results.filter((item) => item.severity === 'error')
  const structuralErrors = errors.filter((item) => !['formula.match', 'graph.target'].includes(item.ruleId))
  const targetError = errors.some((item) => item.ruleId === 'graph.target' || item.ruleId === 'formula.match')
  let verdict: Verdict = structuralErrors.length ? 'invalid' : targetError ? 'valid-non-target' : 'correct-exact'
  if (verdict === 'correct-exact' && task?.targets.length && task.targets.some((target) => areIsomorphic(graph, target.graph)) && graph.atoms.some((atom, index) => atom.id !== task.targets[0]!.graph.atoms[index]?.id)) verdict = 'correct-equivalent'
  return { verdict, results, problemCount: results.filter((item) => item.severity === 'error' || item.severity === 'warning').length }
}
