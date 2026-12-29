import { solveAqueousAcidBase } from '../../core/aqueous'

export const acetateKa = 1.8e-5
export const waterKw = 1e-14
export const temperatureC = 25
export const modelId = 'ideal-hcl-acetic-dilution-v1'

export const electrolyteSources = [
  {
    title: 'OpenStax Chemistry 2e §14.3',
    url: 'https://openstax.org/books/chemistry-2e/pages/14-3-relative-strengths-of-acids-and-bases',
    locator: 'Relative Strength of Acids: HCl 与乙酸的电离式，乙酸 Kₐ = 1.8 × 10⁻⁵；Percent Ionization',
  },
  {
    title: 'OpenStax Chemistry 2e §14.2',
    url: 'https://openstax.org/books/chemistry-2e/pages/14-2-ph-and-poh',
    locator: 'The pH Scale: 25 °C 的水离子积 K_w = 1.0 × 10⁻¹⁴ 与中性水',
  },
  {
    title: 'OpenStax Chemistry 2e 附录 H',
    url: 'https://openstax.org/books/chemistry-2e/pages/h-ionization-constants-of-weak-acids',
    locator: 'Table H1：acetic，25 °C 的 Kₐ = 1.8 × 10⁻⁵',
  },
] as const

export const modelBoundary = '25 °C；理想稀水溶液，设 c° = 1 mol/L，以 c/c° 近似活度。忽略外界 CO₂、活度系数和非加和体积效应。路径连接逐点平衡，播放时间不对应反应速率。'
export const modelConductivity = '离子可以传递电荷。电导率还取决于离子迁移率、温度和离子间相互作用，本模型只给出组成和浓度。'

export const minInitial = 1e-4
export const maxInitial = .1
export const maxDecades = 6
export const defaultParameters = { initial: .01, decades: 4 }
export interface DilutionParameters {
  initial: number
  decades: number
}

export const teachingSteps = {
  comparison: [
    '在 0% 进度观察等分析浓度的两杯。先预测哪杯 pH 更低、哪杯酸族以未电离分子为主。',
    '暂停后用物种表核对 H₃O⁺、Cl⁻ 与 CH₃COO⁻。说明盐酸栏 100% 来自理想完全电离设定。',
    '保持同温与同倍数继续稀释，核对两杯 pH 向中性水靠近。强弱表示电离和酸性平衡，浓稀表示给定体积中酸的投料。',
  ],
  dilution: [
    '先预测对同一份乙酸加水后，乙酸根在酸族中的比例与其浓度将怎样变化。',
    '将时间轴拖到 0%、50%、100%，并记录 α、[CH₃COO⁻] 与 pH。酸族总投料固定，增大的体积可使浓度下降。',
    '把目标稀释设为 10⁶ 倍。检查为什么 pH 靠近 7 时，水自身的电离依然重要。',
  ],
} as const

export function compareElectrolytes({ initial, decades }: DilutionParameters, progress: number) {
  if (!(initial >= minInitial && initial <= maxInitial) || !Number.isInteger(decades) || decades < 1 || decades > maxDecades) {
    throw new RangeError('起始分析浓度需在 0.0001 至 0.1 mol/L 之间，目标稀释指数需为 1 至 6 的整数。')
  }
  if (!(progress >= 0 && progress <= 1)) throw new RangeError('稀释位置需要在 0 和 1 之间。')
  const dilutionExponent = progress * decades
  const dilution = 10 ** dilutionExponent
  const analytical = initial / dilution

  const hcl = solveAqueousAcidBase({
    kw: waterKw,
    families: [],
    spectators: [{ id: 'chloride', charge: -1, concentration: analytical }],
  })
  const acetic = solveAqueousAcidBase({
    kw: waterKw,
    families: [{ id: 'acetate', total: analytical, fullyProtonatedCharge: 0, ka: [acetateKa] }],
    spectators: [],
  })
  const distribution = acetic.distributions[0]!
  const [neutral, charged] = distribution.states
  return {
    progress, analytical, dilution, dilutionExponent,
    strong: { pH: hcl.pH, hydrogen: hcl.hydrogen, hydroxide: hcl.hydroxide, chloride: analytical, fraction: 1,
      chargedSpecies: hcl.hydrogen + hcl.hydroxide + analytical, chargeResidual: hcl.chargeResidual },
    weak: { pH: acetic.pH, hydrogen: acetic.hydrogen, hydroxide: acetic.hydroxide, acid: neutral!.concentration,
      acetate: charged!.concentration, fraction: charged!.fraction, chargedSpecies: acetic.hydrogen + acetic.hydroxide + charged!.concentration,
      chargeResidual: acetic.chargeResidual, massResidual: distribution.massResidual },
  }
}

export type DilutionPoint = ReturnType<typeof compareElectrolytes>

export function dilutionCurve(parameters: DilutionParameters) {
  return Array.from({ length: 101 }, (_, index) => compareElectrolytes(parameters, index / 100))
}

export function dilutionCsv(curve: readonly DilutionPoint[]) {
  const metadata = [
    '模型,' + modelId,
    '温度 °C,' + temperatureC,
    '乙酸 Ka,' + acetateKa,
    '水 Kw,' + waterKw,
    '模型条件,' + modelBoundary,
    ...electrolyteSources.map(({ title, url }) => '来源,' + title + ',' + url),
    '',
  ]
  const fields = [
    '进度 %', '稀释倍数', '分析浓度（两杯） mol/L', '盐酸 pH', '盐酸电离比例 %', '盐酸 H₃O⁺ mol/L',
    '盐酸 OH⁻ mol/L', '盐酸 Cl⁻ mol/L', '盐酸带电粒子浓度和 mol/L', '盐酸电荷残差 mol/L',
    '乙酸 pH', '乙酸电离比例 %', '乙酸 H₃O⁺ mol/L', '乙酸 OH⁻ mol/L', '乙酸 CH₃COOH mol/L',
    '乙酸 CH₃COO⁻ mol/L', '乙酸带电粒子浓度和 mol/L', '乙酸电荷残差 mol/L', '乙酸酸族物料残差 mol/L',
  ]
  const rows = curve.map(({ progress, dilution, analytical, strong, weak }) => [
    100 * progress, dilution, analytical, strong.pH, 100 * strong.fraction, strong.hydrogen, strong.hydroxide,
    strong.chloride, strong.chargedSpecies, strong.chargeResidual, weak.pH, 100 * weak.fraction, weak.hydrogen,
    weak.hydroxide, weak.acid, weak.acetate, weak.chargedSpecies, weak.chargeResidual, weak.massResidual,
  ].map((value) => value === 0 ? '0' : value.toPrecision(10)).join(','))
  return '\uFEFF' + [...metadata, fields.join(','), ...rows].join('\r\n') + '\r\n'
}
