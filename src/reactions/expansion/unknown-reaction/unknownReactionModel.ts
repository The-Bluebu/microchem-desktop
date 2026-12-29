import { z } from 'zod'
import type { ComputedChart } from '../../charts/chartData'
import { parseFormula, prepareStoichiometry, termKey, validateReaction } from '../../core'
import { parseUserNet } from '../../data/custom'

export const sourceCase = {
  title: '2024 江苏卷 · 第 8 题锌锰电池',
  url: 'https://www.jszs.com/uploads/file/202409/25/1727253941610993.pdf#page=2',
  locator: '公开试卷副本 PDF 第 2 页。净式见试卷，库存、投料对照及读图任务为教学改编',
  equation: 'Zn + 2 MnO₂ + H₂O → ZnO + 2 MnOOH',
}

const amount = z.number().finite().min(0).max(500)
export const caseSchema = z.strictObject({
  format: z.literal('microchem-reaction-reading-case'),
  version: z.literal(1),
  title: z.string().trim().min(1).max(120),
  prompt: z.string().trim().max(3000),
  equation: z.string().trim().min(1).max(500),
  stock: z.array(amount).min(2).max(12),
  strategy: z.enum(['batch', 'feed']),
  fedReactant: z.number().int().min(0).max(5),
  observable: z.number().int().min(0).max(11),
  progress: z.number().min(0).max(1),
  measured: z.strictObject({ amount, progress: z.number().min(0).max(1), note: z.string().trim().max(300) }).nullable(),
})
export type ReadingCase = z.infer<typeof caseSchema>

export const exampleReadingCase: ReadingCase = {
  format: 'microchem-reaction-reading-case', version: 1,
  title: sourceCase.title, prompt: '给定教学库存，比较等比例推进和分批加入二氧化锰。观察锌何时成为限量物，再解释两条路径的终态。',
  equation: sourceCase.equation, stock: [4, 10, 20, 0, 0], strategy: 'feed', fedReactant: 1,
  observable: 4, progress: 0, measured: null,
}

export function readingEquation(text: string, title: string) {
  const record = parseUserNet(text, title)
  const validation = validateReaction(record)
  if (!validation.valid) throw new Error(validation.issues.map(({ message }) => message).join(' '))
  const terms = [...record.reactants, ...record.products]
  if (record.reversible || record.reactants.length > 6 || record.products.length > 6) {
    throw new Error('读图模型支持两侧各至多六项的单向净式。可逆平衡需要独立模型。')
  }
  const identities = new Set<string>()
  for (const term of terms) {
    const { atoms, charge } = parseFormula(term.formula)
    if (!Object.keys(atoms).length) throw new Error('请先用完整净式消去外路电子。')
    const identity = JSON.stringify([Object.entries(atoms).sort(), charge, term.phase ?? ''])
    if (identities.has(identity)) throw new Error('净式含组成、相态相同的物种。请合并同类项，并消去两侧旁观物种。')
    identities.add(identity)
  }
  return { record, terms }
}

export function readCase(value: unknown) {
  const parsed = caseSchema.parse(value)
  const equation = readingEquation(parsed.equation, parsed.title)
  if (parsed.stock.length !== equation.terms.length || parsed.observable >= equation.terms.length ||
      parsed.fedReactant >= equation.record.reactants.length) {
    throw new Error('题设的库存或选择项与当前净式不匹配。')
  }
  return { ...equation, setup: parsed }
}

export function readingPlan(setup: ReadingCase) {
  const { record, terms } = readCase(setup)
  const inventory = Object.fromEntries(terms.map((term, index) => [termKey(term), setup.stock[index]!]))
  const full = prepareStoichiometry(record, inventory)
  const fedTerm = record.reactants[setup.fedReactant]!
  const fedKey = termKey(fedTerm)
  const feed = inventory[fedKey]!
  return {
    record, terms, full,
    pointAt(progress: number) {
      if (setup.strategy === 'batch') return { ...full.sample(full.maxExtent * progress), admitted: feed, unfed: 0 }
      const admitted = feed * progress
      const unfed = feed - admitted
      const feedExtent = admitted / fedTerm.coefficient
      const maxExtent = Math.min(full.maxExtent, feedExtent)
      const point = full.sample(maxExtent)
      const tolerance = 16 * Number.EPSILON * Math.max(full.maxExtent, feedExtent, Number.MIN_VALUE)
      const limitingSpecies = feedExtent < full.maxExtent - tolerance ? [fedKey]
        : Math.abs(feedExtent - full.maxExtent) <= tolerance ? [...new Set([...point.limitingSpecies, fedKey])] : point.limitingSpecies
      return { ...point, maxExtent, limitingSpecies,
        amounts: { ...point.amounts, [fedKey]: Math.max(0, admitted - fedTerm.coefficient * point.extent) }, admitted, unfed }
    },
  }
}

export const readingBoundary = '单向理论净计量。批式路径按理论反应进度取样；逐步投料路径假设每个点的可用反应物立即达到该库存允许的计量上限。横轴是模型进度。真实条件、产率、选择性和速率须凭独立证据核对。'

export const readingSamples = 100
export function readingChart(setup: ReadingCase): Pick<ComputedChart, 'preset' | 'points' | 'parameters' | 'yRange'> {
  const batch = readingPlan({ ...setup, strategy: 'batch' })
  const feed = readingPlan({ ...setup, strategy: 'feed' })
  const observable = batch.terms[setup.observable]!
  const label = observable.formula + (observable.phase ? '(' + observable.phase + ')' : '')
  const key = termKey(observable)
  const progress = [...new Set([...Array.from({ length: readingSamples + 1 }, (_, index) => index / readingSamples),
    ...(setup.measured ? [setup.measured.progress] : [])])].sort((left, right) => left - right)
  const points = progress.map((sample) => {
    const batchPoint = batch.pointAt(sample)
    const feedPoint = feed.pointAt(sample)
    return { x: 100 * sample, values: [batchPoint.amounts[key]!, feedPoint.amounts[key]!],
      diagnostics: [batchPoint.extent, feedPoint.extent, feedPoint.admitted, feedPoint.unfed] }
  })
  const source = setup.equation === sourceCase.equation ? sourceCase : undefined
  const top = Math.max(1, ...points.map((point) => Math.max(...point.values)))
  return {
    parameters: {},
    points, yRange: [0, top * 1.05],
    preset: {
      title: '两条计量路径读图', version: 'user-net-reaction-reading-v1',
      x: { label: '教学进度', unit: '%' }, y: { label, unit: 'mmol' },
      series: [{ label: '批式计量', unit: 'mmol' }, { label: '逐步投料计量', unit: 'mmol' }],
      diagnostics: [{ label: '批式反应进度', unit: 'mmol' }, { label: '逐步投料反应进度', unit: 'mmol' },
        { label: '已加入量', unit: 'mmol' }, { label: '未加入库存', unit: 'mmol' }],
      assumptions: readingBoundary,
      parameters: [], source,
    },
  }
}
