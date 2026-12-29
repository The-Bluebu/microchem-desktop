import { formatChemicalFormula } from '../../catalog/localization'
import { sha256Text } from '../../ui2/evidence/hash'
import { equationText } from '../ui/equationText'
import { balanceEquation, parseEquation, validateReaction, type ReactionRecord } from '../core'
import type { Flagship } from './flagships'

export function parseUserNet(text: string, title: string) {
  const equation = parseEquation(text)
  const identity = new Map<string, string>()
  function terms(side: typeof equation.reactants) {
    return side.map((term) => {
      const key = JSON.stringify([term.formula, term.phase])
      const speciesId = identity.get(key) || 'term-' + (identity.size + 1)
      identity.set(key, speciesId)
      return { ...term, speciesId }
    })
  }
  const reaction: ReactionRecord = {
    id: 'rx-user-equation', revision: 1, titleZh: title.trim() || '用户净式草稿', reactants: terms(equation.reactants),
    products: terms(equation.products), reversible: equation.reversible, modelKind: 'stoichiometry',
    limitations: ['自编方程式。守恒校验的结果只用于计量预览；现象、反应方向和条件仍待复核。'],
    reviewState: { evidence: 'unreviewed', teacher: 'unreviewed' },
  }
  return reaction
}

export function checkUserEquation(text: string, title: string, tryBalance: boolean): Flagship {
  let reaction = parseUserNet(text, title)
  if (tryBalance) {
    const result = balanceEquation(reaction)
    if (result.status !== 'balanced') throw new Error(result.reason)
    reaction = {
      ...reaction,
      reactants: reaction.reactants.map((term, index) => ({ ...term, coefficient: result.reactants[index]! })),
      products: reaction.products.map((term, index) => ({ ...term, coefficient: result.products[index]! })),
    }
  }
  const validation = validateReaction(reaction)
  if (!validation.valid) throw new Error(validation.issues.map((issue) => issue.message).join(' '))
  if (reaction.reversible || reaction.reactants.length > 4 || reaction.products.length > 4 ||
    new Set([...reaction.reactants, ...reaction.products].map((term) => term.speciesId)).size !== reaction.reactants.length + reaction.products.length) {
    throw new Error('方程式已守恒。通用动画支持无双侧重复物种、最多四个反应物和四个生成物的单向净式。可另行设置专用模型。')
  }
  return {
    kind: 'net-model', reaction, template: '自定义净计量草稿',
    teaching: (reaction.reactants.length > 2 ? '第三、四种反应物按第一种的初始量和计量比联动。' : '') + '改变初始量及拖动时间轴，核对守恒与理论终值。',
    misconception: '配平确认的是计量关系。实际反应条件和机理需要证据支持。',
  }
}

// A clip stores a portable equation, never model-generated frames or executable code.
export function authoredScene(equation: string, title: string, expectedId?: string): Flagship {
  const parsed = parseUserNet(equation, title)
  const balance = balanceEquation(parsed)
  const suppliedRatio = balance.status === 'ambiguous'
  if (suppliedRatio && !validateReaction(parsed).valid)
    throw new Error('守恒不能唯一配平。请提供有依据且已配平的完整反应式，勿任选系数。')
  // Under-determined systems may only illustrate an explicitly supplied,
  // independently validated ratio. Never select a null-space solution.
  const scene = checkUserEquation(equation, title, !expectedId && !suppliedRatio)
  if (suppliedRatio) scene.reaction.limitations = [
    '采用输入方程式的配比。原子与电荷守恒，但不能由守恒唯一确定，未验证实际途径。',
    ...(scene.reaction.limitations ?? []),
  ]
  const canonical = equationText(scene.reaction)
  const terms = [...scene.reaction.reactants, ...scene.reaction.products]
  if (canonical.length > 750 || terms.some(t => t.formula.length > 28 || t.coefficient > 100))
    throw new Error('超出课堂动画可读范围，请简化为较短的净反应式。')
  const id = 'rx-net-' + sha256Text(canonical)
  if (expectedId && expectedId !== id) throw new Error('反应式与原动画不一致，请重新核对。')
  const display = (terms: ReactionRecord['reactants']) => terms.map(term => ({
    ...term, displayFormula: formatChemicalFormula(term.formula),
  }))
  return { ...scene, template: suppliedRatio ? '输入配比示意 · 守恒不能唯一确定配比' : '净反应计量示意 · 条件与机理待核实', reaction: {
    ...scene.reaction, id, reactants: display(scene.reaction.reactants), products: display(scene.reaction.products),
  } }
}
