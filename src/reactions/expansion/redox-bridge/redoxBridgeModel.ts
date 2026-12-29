import { z } from 'zod'
import {
  greatestCommonDivisor, parseEquation, parseFormula, reactionSignature, solveOxidationNumbers,
  termKey, validateReaction, type DeclaredOxidationState, type ReactionRecord, type ReactionSides, type Term,
} from '../../core'
import { flagships } from '../../data/flagships'
import { equationText } from '../../ui/equationText'
import { permanganateHalves, permanganateReaction, permanganateSources } from '../permanganate/permanganateModel'

export const redoxBridgeModelId = 'redoxBridge'
export const redoxBridgeCases = ['iron-comproportionation', 'acid-permanganate'] as const
export const redoxFactorLimit = 10
const factor = z.number().int().min(1).max(redoxFactorLimit)
export const redoxBridgeCheckpointSchema = z.strictObject({
  example: z.enum(redoxBridgeCases), oxidationFactor: factor, reductionFactor: factor,
})
export type RedoxBridgeInput = z.infer<typeof redoxBridgeCheckpointSchema>
export const initialRedoxBridge: Readonly<RedoxBridgeInput> = {
  example: 'iron-comproportionation', oxidationFactor: 1, reductionFactor: 1,
}
export const redoxBridgeBoundary = '以指定物种、物态及半反应追踪形式电子数。桥线连接同类元素的前后状态，账面电子从还原剂侧转给氧化剂侧。形式氧化数、配平与演示进度不提供反应机理、实际自由电子路径、速率或产率。'

const electron = 'formal-electron'
const oxygenInPermanganate: DeclaredOxidationState = {
  element: 'O', value: -2, appliesTo: 'equivalent-atoms', evidenceId: 'openstax-chemistry-2e-17-1-oxidation-reduction',
}
const iron = flagships.find(({ reaction }) => reaction.id === 'rx-iron-comproportionation')?.reaction
if (!iron) throw new Error('铁归中专题的来源方程式未登记。')

interface OxidationTrack {
  element: string
  from: string
  to: string
  initialDeclarations?: readonly DeclaredOxidationState[]
}

function oxidationNumber(formula: string, element: string, declarations?: readonly DeclaredOxidationState[]) {
  const result = solveOxidationNumbers(formula, declarations)
  const state = result.states.find((state) => state.element === element)
  if (result.status !== 'resolved' || !state || state.value.denominator !== 1) {
    throw new Error('此例的形式氧化数须由经核对的适用规则确定。')
  }
  return state.value.numerator
}

function halfReaction(record: ReactionRecord, expression: string, track: OxidationTrack, mode: 'oxidation' | 'reduction') {
  const terms = [...record.reactants, ...record.products]
  const parsed = parseEquation(expression)
  if (parsed.reversible) throw new Error('半反应须在专题中明确当前方向。')
  const convert = (side: typeof parsed.reactants) => side.map((term): Term => {
    if (term.formula === 'e⁻' && !term.phase) return { ...term, speciesId: electron }
    const known = terms.find(({ formula, phase }) => formula === term.formula && phase === term.phase)
    if (!known) throw new Error('半反应物种与来源净式的身份或物态不一致。')
    return { ...known, coefficient: term.coefficient }
  })
  const reaction = { reactants: convert(parsed.reactants), products: convert(parsed.products) }
  if (!validateReaction(reaction).valid) throw new Error('来源半反应未通过元素与电荷守恒。')
  const from = reaction.reactants.find(({ formula }) => formula === track.from)
  const to = reaction.products.find(({ formula }) => formula === track.to)
  if (!from || !to) throw new Error('半反应缺少桥线对应的物种。')
  const initial = oxidationNumber(from.formula, track.element, track.initialDeclarations)
  const final = oxidationNumber(to.formula, track.element)
  const count = from.coefficient * (parseFormula(from.formula).atoms[track.element] ?? 0)
  const productCount = to.coefficient * (parseFormula(to.formula).atoms[track.element] ?? 0)
  const gain = final - initial
  const signedElectron = reaction.products.find(({ speciesId }) => speciesId === electron)?.coefficient ??
    -(reaction.reactants.find(({ speciesId }) => speciesId === electron)?.coefficient ?? 0)
  if (count === 0 || count !== productCount || count * gain !== signedElectron ||
    (mode === 'oxidation' ? signedElectron <= 0 : signedElectron >= 0)) {
    throw new Error('形式氧化数、电子方向与来源半反应须一致。')
  }
  return { reaction, from, to, initial, final, element: track.element, atomCount: count, electrons: Math.abs(signedElectron) }
}

function example(
  title: string, record: ReactionRecord, halves: readonly string[], tracks: readonly [OxidationTrack, OxidationTrack],
  sources = record.sources ?? [],
) {
  const [oxidation, reduction] = halves
  if (halves.length !== 2 || !oxidation || !reduction) throw new Error('专题需分别登记一条氧化半反应和一条还原半反应。')
  return {
    title, record, sources,
    oxidation: halfReaction(record, oxidation, tracks[0], 'oxidation'),
    reduction: halfReaction(record, reduction, tracks[1], 'reduction'),
  }
}

export const redoxBridgeExamples = {
  'iron-comproportionation': example('铁与三价铁归中', iron,
    ['Fe(s) → Fe²⁺(aq) + 2 e⁻', 'Fe³⁺(aq) + e⁻ → Fe²⁺(aq)'],
    [{ element: 'Fe', from: 'Fe', to: 'Fe²⁺' }, { element: 'Fe', from: 'Fe³⁺', to: 'Fe²⁺' }]),
  'acid-permanganate': example('酸性高锰酸根氧化亚铁', permanganateReaction, permanganateHalves,
    [{ element: 'Fe', from: 'Fe²⁺', to: 'Fe³⁺' },
      { element: 'Mn', from: 'MnO₄⁻', to: 'Mn²⁺', initialDeclarations: [oxygenInPermanganate] }], permanganateSources),
}

export function bridgeEquation(reaction: ReactionSides) {
  return equationText({ id: 'redox-bridge-equation', revision: 1, titleZh: '双线桥计量式', ...reaction })
}

function scale(reaction: ReactionSides, multiplier: number): ReactionSides {
  return {
    reactants: reaction.reactants.map((term) => ({ ...term, coefficient: term.coefficient * multiplier })),
    products: reaction.products.map((term) => ({ ...term, coefficient: term.coefficient * multiplier })),
  }
}

function combine(oxidation: ReactionSides, reduction: ReactionSides, order: ReactionRecord): ReactionSides {
  const net = new Map<string, number>()
  for (const side of ['reactants', 'products'] as const) {
    for (const term of [...oxidation[side], ...reduction[side]]) {
      const key = termKey(term)
      net.set(key, (net.get(key) ?? 0) + (side === 'products' ? term.coefficient : -term.coefficient))
    }
  }

  const buildSide = (side: 'reactants' | 'products') => order[side].flatMap((term) => {
    const value = net.get(termKey(term)) ?? 0
    const coefficient = side === 'products' ? value : -value
    if (coefficient <= 0) return []
    net.delete(termKey(term))
    return [{ ...term, coefficient }]
  })
  const merged = { reactants: buildSide('reactants'), products: buildSide('products') }
  if ([...net.values()].some((coefficient) => coefficient !== 0) || !validateReaction(merged).valid ||
    reactionSignature(merged, 'ordered') !== reactionSignature(order, 'ordered')) {
    throw new Error('半反应合并后须相消全部形式电子，并与所引净式方向和计量一致。')
  }
  return merged
}

export function planRedoxBridge(input: RedoxBridgeInput) {
  const { example: selected, oxidationFactor, reductionFactor } = redoxBridgeCheckpointSchema.parse(input)
  const lesson = redoxBridgeExamples[selected]
  const { oxidation, reduction } = lesson
  const divisor = Number(greatestCommonDivisor(BigInt(oxidation.electrons), BigInt(reduction.electrons)))
  const minimalFactors = { oxidationFactor: reduction.electrons / divisor, reductionFactor: oxidation.electrons / divisor }
  const scaledOxidation = scale(oxidation.reaction, oxidationFactor)
  const scaledReduction = scale(reduction.reaction, reductionFactor)
  const donated = oxidation.electrons * oxidationFactor
  const accepted = reduction.electrons * reductionFactor
  const residual = donated - accepted
  const net = residual === 0 ? combine(scaledOxidation, scaledReduction, lesson.record) : undefined
  const smallestNet = net && combine(scale(oxidation.reaction, minimalFactors.oxidationFactor),
    scale(reduction.reaction, minimalFactors.reductionFactor), lesson.record)
  return { lesson, oxidation, reduction, scaledOxidation, scaledReduction, donated, accepted, residual, minimalFactors, net, smallestNet }
}

export function redoxBridgeCsv(input: RedoxBridgeInput) {
  const plan = planRedoxBridge(input)
  const { oxidation, reduction, lesson, net, smallestNet } = plan
  const rows = [
    ['模型', '案例', '适用条件', '模型边界', '氧化半式（选定倍数）', '氧化元素', '氧化前', '氧化后', '每份氧化半式所追踪原子数',
      '氧化半式倍数', '失电子数', '还原半式（选定倍数）', '还原元素', '还原前', '还原后',
      '每份还原半式所追踪原子数', '还原半式倍数', '得电子数', '失减得', '选定倍数净式', '最简净式', '资料与定位'],
    [redoxBridgeModelId, lesson.title, lesson.record.conditions?.join(' · ') ?? '', redoxBridgeBoundary,
      bridgeEquation(plan.scaledOxidation), oxidation.element, oxidation.initial, oxidation.final, oxidation.atomCount,
      input.oxidationFactor, plan.donated, bridgeEquation(plan.scaledReduction), reduction.element, reduction.initial,
      reduction.final, reduction.atomCount, input.reductionFactor, plan.accepted, plan.residual,
      net ? bridgeEquation(net) : '', smallestNet ? bridgeEquation(smallestNet) : '',
      lesson.sources.map(({ title, url, locator }) => [title, locator, url].filter(Boolean).join(' · ')).join(' | ')],
  ]
  return rows.map((row) => row.map((value) => typeof value === 'number' ? String(value)
    : '"' + value.replaceAll('"', '""') + '"').join(',')).join('\r\n')
}
