import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../../core'
import type { ComputedChart } from '../../charts/chartData'

const openStax = 'https://openstax.org/books/chemistry-2e/pages/'
export const corrosionSources = {
  corrosion: {
    id: 'openstax-chem2e-iron-corrosion', title: 'OpenStax Chemistry 2e · §17.6 腐蚀',
    url: openStax + '17-6-corrosion',
    locator: '铁腐蚀的铁氧化半式、连续涂层的隔离作用及图 17.17 前后的锌或镁牺牲阳极说明',
    kind: 'textbook',
  },
  potentials: {
    id: 'openstax-chem2e-corrosion-half-cell-potentials', title: 'OpenStax Chemistry 2e · 附录 L 标准电极电势',
    url: openStax + 'l-standard-electrode-half-cell-potentials',
    locator: '标准还原电势表的 O₂/ OH⁻（+0.401 V）和 Zn²⁺/Zn（−0.7618 V）两行',
    kind: 'textbook',
  },
} as const satisfies Record<string, EvidenceRef>

export const corrosionEquations = {
  ironAnode: 'Fe(s) → Fe²⁺(aq) + 2 e⁻',
  zincAnode: 'Zn(s) → Zn²⁺(aq) + 2 e⁻',
  cathode: 'O₂(g) + 2 H₂O(l) + 4 e⁻ → 4 OH⁻(aq)',
  ironNet: '2 Fe(s) + O₂(g) + 2 H₂O(l) → 2 Fe²⁺(aq) + 4 OH⁻(aq)',
  zincNet: '2 Zn(s) + O₂(g) + 2 H₂O(l) → 2 Zn²⁺(aq) + 4 OH⁻(aq)',
} as const

export const corrosionBoundary = '模型只核算氧化的金属、供给的氧和生成的形式离子。两组使用相同初始铁量和氧库存。时间轴按氧库存的理论需电子量逐级推进，横轴百分比表示计量位置。两组各自满足物料与电荷守恒。'
export const corrosionLimit = '同一湿润水相、过量水，仅使用所示氧还原半式。连通的牺牲锌优先供电子、用尽后才切换到铁，完整屏障假定完全隔离，破损组按与对照相同的可接触库存计算。这些是教学假设。显示的金属离子和 OH⁻ 是进入后续反应前的形式账目，模型不计算酸碱平衡、沉淀、锈层组成、真实腐蚀速率或保护寿命。'

const species: Record<string, readonly [id: string, nameZh: string, structureId?: string]> = {
  Fe: ['iron-metal', '铁'], 'Fe²⁺': ['ferrous', '亚铁离子'],
  Zn: ['zinc-metal', '锌'], 'Zn²⁺': ['zinc-ion', '锌离子'],
  'O₂': ['oxygen', '氧气', 'o2'], 'H₂O': ['water', '水', 'h2o'],
  'OH⁻': ['hydroxide', '氢氧根'], 'e⁻': ['electron', '电子'],
}

function nameSpecies(term: ReturnType<typeof parseEquation>['reactants'][number]): Term {
  const labels = species[term.formula]
  if (!labels) throw new Error('未知的腐蚀物种。')
  const [speciesId, nameZh, structureId] = labels
  return { ...term, speciesId, nameZh, structureId }
}

export const corrosionRecords: readonly ReactionRecord[] = ([
  ['iron-corrosion-oxygen-ledger', '铁与氧的腐蚀初步计量', 'ironNet', '铁作为电子来源；水相产生所列形式离子。'],
  ['zinc-sacrificial-oxygen-ledger', '锌作为牺牲阳极的氧消耗计量', 'zincNet', '锌作为电子来源，受到保护的铁在这一步不进入净式。'],
] as const).map(([id, titleZh, equation, phenomenon]) => {
  const parsed = parseEquation(corrosionEquations[equation])
  return {
    id: 'rx-reviewed-' + id, revision: 1, titleZh, aliases: [corrosionEquations[equation]],
    reactants: parsed.reactants.map(nameSpecies), products: parsed.products.map(nameSpecies),
    modelKind: 'electrochemical', topics: ['redox', 'electrochemistry'], scope: 'jiangsu_context',
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
    phenomenon, conditions: ['按教材所示金属氧化与附录 L 的含水氧还原半式相加；水过量，只核算第一步。'],
    limitations: [corrosionLimit], sources: Object.values(corrosionSources),
    equationVariants: [
      { id: id + '-metal-half', kind: 'half-reaction', titleZh: '阳极金属氧化',
        expression: corrosionEquations[equation === 'ironNet' ? 'ironAnode' : 'zincAnode'] },
      { id: id + '-oxygen-half', kind: 'half-reaction', titleZh: '阴极还原氧', expression: corrosionEquations.cathode },
    ],
  }
})

export const corrosionControls = {
  ironMmol: { label: '起始铁 Fe(s)', min: 0, max: 12, step: .25, initial: 6, unit: 'mmol' },
  oxygenMmol: { label: '可用 O₂ 库存', min: 0, max: 6, step: .25, initial: 3, unit: 'mmol' },
  zincMmol: { label: '牺牲锌 Zn(s) 库存', min: 0, max: 12, step: .25, initial: 2, unit: 'mmol' },
} as const

export const corrosionStrategies = ['zinc', 'barrier'] as const
export type CorrosionStrategy = (typeof corrosionStrategies)[number]
export interface CorrosionSettings {
  ironMmol: number
  oxygenMmol: number
  zincMmol: number
  protection: CorrosionStrategy
  protectionEnabled: boolean
}
export const defaultCorrosionSettings: CorrosionSettings = {
  ironMmol: corrosionControls.ironMmol.initial, oxygenMmol: corrosionControls.oxygenMmol.initial,
  zincMmol: corrosionControls.zincMmol.initial, protection: 'zinc', protectionEnabled: true,
}
export const corrosionWaterMmol = 24
export const corrosionInventoryKeys = Object.keys(corrosionControls) as Array<keyof typeof corrosionControls>
export const corrosionPanels = { zinc: '牺牲锌', barrier: '隔离屏障' } as const
const corrosionRangeError = '虚拟腐蚀库存或计量进度超出范围。'

function ledger(settings: CorrosionSettings, ironUsed: number, zincUsed: number) {
  const metalOxidized = ironUsed + zincUsed
  const oxygenUsed = .5 * metalOxidized
  const oxygenLeft = settings.oxygenMmol - oxygenUsed
  const waterLeft = corrosionWaterMmol - metalOxidized
  const hydroxide = 2 * metalOxidized
  const ironLeft = settings.ironMmol - ironUsed
  const zincLeft = settings.zincMmol - zincUsed
  const electronsReleased = 2 * ironUsed + 2 * zincUsed
  const electronsReceived = 4 * oxygenUsed
  return {
    ironUsed, zincUsed, ironLeft, zincLeft, oxygenUsed, oxygenLeft, waterLeft, hydroxide, electronsReleased, electronsReceived,
    residuals: {
      Fe: ironLeft + ironUsed - settings.ironMmol,
      Zn: zincLeft + zincUsed - settings.zincMmol,
      O: 2 * oxygenLeft + waterLeft + hydroxide - (2 * settings.oxygenMmol + corrosionWaterMmol),
      H: 2 * waterLeft + hydroxide - 2 * corrosionWaterMmol,
      charge: 2 * ironUsed + 2 * zincUsed - hydroxide,
      electrons: electronsReleased - electronsReceived,
    },
  }
}

export function corrosionPoint(settings: CorrosionSettings, progress: number) {
  for (const key of corrosionInventoryKeys) {
    const { min, max } = corrosionControls[key]
    if (!(settings[key] >= min && settings[key] <= max)) throw new RangeError(corrosionRangeError)
  }
  if (!(progress >= 0 && progress <= 1) || !corrosionStrategies.includes(settings.protection)) {
    throw new RangeError(corrosionRangeError)
  }

  const requestedMetal = 2 * settings.oxygenMmol * progress
  const exposedIron = Math.min(settings.ironMmol, requestedMetal)
  const activeBarrier = settings.protectionEnabled && settings.protection === 'barrier'
  const activeZinc = settings.protectionEnabled && settings.protection === 'zinc'
  const protectedZinc = activeZinc ? Math.min(settings.zincMmol, requestedMetal) : 0
  const protectedIron = activeBarrier ? 0 : Math.min(settings.ironMmol, requestedMetal - protectedZinc)
  return {
    requestedMetal,
    exposed: ledger(settings, exposedIron, 0),
    protected: ledger(settings, protectedIron, protectedZinc),
    ironPreserved: exposedIron - protectedIron,
    zincDepletionProgress: activeZinc && settings.oxygenMmol > 0 && settings.zincMmol > 0
      && settings.zincMmol <= 2 * settings.oxygenMmol ? settings.zincMmol / (2 * settings.oxygenMmol) : null,
  }
}

export function corrosionChart(settings: CorrosionSettings): Pick<ComputedChart, 'preset' | 'points' | 'yRange' | 'marker' | 'parameters'> {
  const endpoints = corrosionPoint(settings, 1)
  const mark = endpoints.zincDepletionProgress
  const samples = Array.from({ length: 101 }, (_, index) => index)
  if (mark !== null && !samples.includes(mark * 100)) {
    samples.push(mark * 100)
    samples.sort((left, right) => left - right)
  }
  const unit = 'mmol'
  return {
    preset: {
      title: '铁腐蚀与保护', version: 'ideal-corrosion-oxygen-accounting-v1',
      x: { label: '氧库存计量位置', unit: '%' }, y: { label: '已氧化金属', unit },
      series: [{ label: '露铁组 Fe', unit }, { label: '保护对照组 Fe', unit }, { label: '保护对照组 Zn', unit }],
      diagnostics: [
        { label: '露铁组剩余 O₂', unit }, { label: '保护对照组剩余 O₂', unit },
        { label: '保护对照组放出电子', unit }, { label: '保护对照组氧接收电子', unit },
      ],
      parameters: corrosionInventoryKeys.map((id) => ({ id, ...corrosionControls[id] })),
      assumptions: corrosionBoundary + corrosionLimit,
      source: { title: corrosionSources.corrosion.title, url: corrosionSources.corrosion.url, locator: corrosionSources.corrosion.locator },
    },
    parameters: { ironMmol: settings.ironMmol, oxygenMmol: settings.oxygenMmol, zincMmol: settings.zincMmol },
    points: samples.map((x) => {
      const point = corrosionPoint(settings, x / 100)
      return {
        x, values: [point.exposed.ironUsed, point.protected.ironUsed, point.protected.zincUsed],
        diagnostics: [point.exposed.oxygenLeft, point.protected.oxygenLeft, point.protected.electronsReleased, point.protected.electronsReceived],
      }
    }),
    yRange: [0, Math.max(1, endpoints.exposed.ironUsed, endpoints.protected.zincUsed) * 1.12],
    marker: mark === null ? undefined : { x: 100 * mark, label: '牺牲锌用尽' },
  }
}

export function corrosionCsv(settings: CorrosionSettings) {
  const points = corrosionChart(settings).points
  const headers = ['氧库存计量位置 %', '露铁氧化 Fe mmol', '保护组氧化 Fe mmol', '保护组氧化 Zn mmol',
    '保全铁 mmol', '保护组剩余 O₂ mmol', '保护组形式 OH⁻ mmol', '保护组放出 e⁻ mmol', '保护组氧接收 e⁻ mmol',
    'Fe 余差 mmol', 'Zn 余差 mmol', 'O 余差 mmol', 'H 余差 mmol', '电荷余差 mmol', '电子余差 mmol']
  const metadata = [
    ['模型', 'ideal-corrosion-oxygen-accounting-v1'], ['模型边界', corrosionBoundary + corrosionLimit],
    ...Object.values(corrosionSources).map(({ title, url, locator }) => ['出处', title, url, locator]),
    ['保护方式', corrosionPanels[settings.protection]], ['保护状态', settings.protectionEnabled ? '有效' : '已取消'],
    ['起始铁 mmol', settings.ironMmol], ['起始氧 mmol', settings.oxygenMmol], ['起始牺牲锌 mmol', settings.zincMmol],
  ]
  const data = points.map(({ x }) => {
    const { exposed, protected: side, ironPreserved } = corrosionPoint(settings, x / 100)
    return [x, exposed.ironUsed, side.ironUsed, side.zincUsed, ironPreserved, side.oxygenLeft, side.hydroxide,
      side.electronsReleased, side.electronsReceived, ...Object.values(side.residuals)]
  })
  const cell = (value: string | number) => typeof value === 'number'
    ? String(Number(value.toPrecision(12))) : '"' + value.replaceAll('"', '""') + '"'
  return '\uFEFF' + [...metadata, headers, ...data].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
