export const extractionSource = {
  title: 'David Harvey · Analytical Chemistry 2.1',
  url: 'https://chem.libretexts.org/Bookshelves/Analytical_Chemistry/Analytical_Chemistry_2.1_by_David_Harvey/Analytical_Chemistry_2.1_(Harvey)/07%3A_Obtaining_and_Preparing_Samples_for_Analysis/7.07%3A_Liquid-Liquid_Extractions',
  locator: '第 7.7 节，图 7.7.1／7.7.3 和例 7.7.1／7.7.2，分配比、串联萃取及一元弱酸的水相电离',
}

export const extractionBoundary = '理想稀溶液，水相与有机相完全不互溶、体积固定，每次接触到达平衡。水相 pH 由外部给定，只有中性 HA 进入有机相。相的容器位置不表示密度，播放进度仅表示操作阶段。'

export const defaultExtraction = {
  amount: 10, water: 100, organic: 100, wash: 100, portions: 3, coefficient: 3, pKa: 5, forwardPh: 3, backPh: 7,
}
export type ExtractionInputs = typeof defaultExtraction

export const extractionControls = {
  amount: { label: '起始溶质量', unit: 'mmol', min: 0, max: 25, step: .5 },
  water: { label: '起始水相', unit: 'mL', min: 20, max: 200, step: 5 },
  organic: { label: '有机相总体积', unit: 'mL', min: 20, max: 200, step: 5 },
  wash: { label: '反萃水相', unit: 'mL', min: 20, max: 200, step: 5 },
  coefficient: { label: '中性 HA 分配系数 K', unit: '', min: .25, max: 10, step: .25 },
  pKa: { label: '酸电离常数负对数 pKa', unit: '', min: 2, max: 10, step: .1 },
  forwardPh: { label: '萃取水相 pH', unit: '', min: 2, max: 12, step: .1 },
  backPh: { label: '反萃水相 pH', unit: '', min: 2, max: 12, step: .1 },
} as const satisfies Record<Exclude<keyof ExtractionInputs, 'portions'>, { label: string; unit: string; min: number; max: number; step: number }>

interface Inventory {
  aqueous: number
  organic: number
  recovered: number
}

interface Stage {
  label: string
  from: Inventory
  to: Inventory
}

export function distributionRatio(coefficient: number, pH: number, pKa: number) {
  return coefficient / (1 + 10 ** (pH - pKa))
}

function aqueousShare(ratio: number, water: number, organic: number) {
  return water / (water + ratio * organic)
}

export function planExtraction(input: ExtractionInputs) {
  for (const key of Object.keys(extractionControls) as (keyof typeof extractionControls)[]) {
    const { min, max } = extractionControls[key]
    if (!(input[key] >= min && input[key] <= max)) throw new RangeError(extractionControls[key].label)
  }
  if (!Number.isInteger(input.portions) || input.portions < 1 || input.portions > 5) throw new RangeError('萃取份数')

  const forwardRatio = distributionRatio(input.coefficient, input.forwardPh, input.pKa)
  const backRatio = distributionRatio(input.coefficient, input.backPh, input.pKa)
  const single = input.amount * (1 - aqueousShare(forwardRatio, input.water, input.organic))
  const perPortion = aqueousShare(forwardRatio, input.water, input.organic / input.portions)
  const stages: Stage[] = []
  let inventory: Inventory = { aqueous: input.amount, organic: 0, recovered: 0 }
  for (let index = 0; index < input.portions; index += 1) {
    const aqueous = inventory.aqueous * perPortion
    const next = { aqueous, organic: input.amount - aqueous, recovered: 0 }
    stages.push({ label: `第 ${index + 1} 份萃取`, from: inventory, to: next })
    inventory = next
  }
  const recovered = inventory.organic * aqueousShare(backRatio, input.wash, input.organic)
  const end = { aqueous: inventory.aqueous, organic: inventory.organic - recovered, recovered }
  stages.push({ label: '合并有机相后反萃', from: inventory, to: end })
  return { input, stages, forwardRatio, backRatio, single, beforeRecovery: inventory.organic, end }
}

export type ExtractionPlan = ReturnType<typeof planExtraction>

export function extractionPoint(plan: ExtractionPlan, progress: number) {
  if (!Number.isFinite(progress)) throw new RangeError('操作进度')
  const phase = Math.min(1, Math.max(0, progress)) * plan.stages.length
  const index = Math.min(plan.stages.length - 1, Math.floor(phase))
  const fraction = phase - index
  const stage = plan.stages[index]!
  const ease = fraction * fraction * (3 - 2 * fraction)
  const interpolate = (kind: keyof Inventory) => stage.from[kind] + (stage.to[kind] - stage.from[kind]) * ease
  const aqueous = interpolate('aqueous')
  const organic = interpolate('organic')
  const recovered = interpolate('recovered')
  const residual = plan.input.amount - (aqueous + organic + recovered)
  return { aqueous, organic, recovered, residual, operation: stage.label, phase }
}

export function extractionCsv(plan: ExtractionPlan) {
  return [
    '模型,ideal-monoprotic-liquid-extraction-v1',
    '来源,' + extractionSource.url,
    '说明,' + extractionBoundary,
    '萃取分配比 D,' + plan.forwardRatio,
    '反萃分配比 D,' + plan.backRatio,
    '有机相总体积 mL,' + plan.input.organic,
    '一次萃取量 mmol,' + plan.single,
    '阶段,操作完成度,原水相 mmol,有机相合计 mmol,反萃水相 mmol,物料残差 mmol',
    ...Array.from({ length: 101 }, (_, index) => {
      const point = extractionPoint(plan, index / 100)
      return [point.operation, index / 100, point.aqueous, point.organic, point.recovered, point.residual].join(',')
    }),
  ].join('\n') + '\n'
}
