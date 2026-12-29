import { solveAqueousAcidBase, type AqueousIon } from '../../core/aqueous'
import { acetateKa, waterKw } from '../electrolytes/electrolyteModel'

export const ammoniaKb = 1.8e-5
export const ammoniumKa = waterKw / ammoniaKb
export const acetateKb = waterKw / acetateKa
export const hydrolysisModel = 'ideal-salt-hydrolysis-v1'
export const hydrolysisBoundary = '25 °C、完全溶解的稀水溶液。使用 c/c° 近似活度，c° = 1 mol/L。模型考虑水自电离，忽略外界 CO₂、挥发、活度系数与其他物质。每个采样点单独达到平衡，播放速度不是水解速率。'
export const maximumConcentration = .01
export const minimumConcentration = 1e-8
export const references = [
  { title: 'OpenStax Chemistry 2e §14.4', locator: 'Hydrolysis of Salts：氯化铵、乙酸钠的净式与平衡关系，以及强酸强碱盐的中性例',
    url: 'https://openstax.org/books/chemistry-2e/pages/14-4-hydrolysis-of-salts' },
  { title: 'OpenStax Chemistry 2e §14.2', locator: 'The pH Scale：25 °C 的 K_w = 1.0 × 10⁻¹⁴ 与中性水',
    url: 'https://openstax.org/books/chemistry-2e/pages/14-2-ph-and-poh' },
  { title: 'OpenStax Chemistry 2e 附录 H', locator: 'Table H1 · Acetic acid，25 °C Kₐ = 1.8 × 10⁻⁵',
    url: 'https://openstax.org/books/chemistry-2e/pages/h-ionization-constants-of-weak-acids' },
  { title: 'OpenStax Chemistry 2e 附录 I', locator: 'Table I1 · Ammonia，25 °C K_b = 1.8 × 10⁻⁵',
    url: 'https://openstax.org/books/chemistry-2e/pages/i-ionization-constants-of-weak-bases' },
] as const

export const salts = [
  { id: 'nacl', name: '氯化钠', formula: 'NaCl', color: '#426b72', acidBase: '中性',
    equation: 'NaCl(s) → Na⁺(aq) + Cl⁻(aq)', distinction: '溶解的两个离子在模型中均视为旁观离子，无可计入的离子水解净式。' },
  { id: 'naac', name: '乙酸钠', formula: 'CH₃COONa', color: '#136952', acidBase: '碱性',
    equation: 'CH₃COO⁻(aq) + H₂O(l) ⇌ CH₃COOH(aq) + OH⁻(aq)', distinction: '乙酸根是弱酸乙酸的共轭碱，Na⁺ 为旁观离子。' },
  { id: 'nh4cl', name: '氯化铵', formula: 'NH₄Cl', color: '#9d4127', acidBase: '酸性',
    equation: 'NH₄⁺(aq) + H₂O(l) ⇌ NH₃(aq) + H₃O⁺(aq)', distinction: '铵根是弱碱氨的共轭酸，Cl⁻ 为旁观离子。' },
] as const
export type SaltId = typeof salts[number]['id']

type Concentration = { name: string; formula: string; concentration: number }
function ion(id: string, charge: number, concentration: number): AqueousIon {
  return { id, charge, concentration }
}

export function saltState(id: SaltId, c: number) {
  if (!Number.isFinite(c) || c < minimumConcentration || c > maximumConcentration) {
    throw new RangeError('分析浓度须为 1e−8–1e−2 mol/L。')
  }
  const acetate = id === 'naac'
  const ammonium = id === 'nh4cl'
  const families = acetate
    ? [{ id: 'acetate', total: c, fullyProtonatedCharge: 0, ka: [acetateKa] }]
    : ammonium ? [{ id: 'ammonium', total: c, fullyProtonatedCharge: 1, ka: [ammoniumKa] }] : []
  const spectators = [
    ...(!ammonium ? [ion('sodium', 1, c)] : []),
    ...(!acetate ? [ion('chloride', -1, c)] : []),
  ]
  const result = solveAqueousAcidBase({ kw: waterKw, families, spectators })
  const family = result.distributions[0]
  const converted = family?.states[acetate ? 0 : 1]
  const original = family?.states[acetate ? 1 : 0]
  const ions: Concentration[] = [
    { name: '水合氢离子', formula: 'H₃O⁺', concentration: result.hydrogen },
    { name: '氢氧根', formula: 'OH⁻', concentration: result.hydroxide },
    ...spectators.map((item) => ({
      name: item.charge > 0 ? '钠离子（旁观）' : '氯离子（旁观）',
      formula: item.charge > 0 ? 'Na⁺' : 'Cl⁻',
      concentration: item.concentration,
    })),
  ]
  if (converted && original) {
    ions.push(
      { name: acetate ? '乙酸根' : '铵根', formula: acetate ? 'CH₃COO⁻' : 'NH₄⁺', concentration: original.concentration },
      { name: acetate ? '乙酸' : '溶解氨', formula: acetate ? 'CH₃COOH' : 'NH₃', concentration: converted.concentration },
    )
  }
  return {
    id, pH: result.pH, hydrogen: result.hydrogen, hydroxide: result.hydroxide, ions, converted,
    chargeResidual: result.chargeResidual, massResidual: family?.massResidual ?? 0,
  }
}

export function hydrolysisPoint(progress: number) {
  if (!(progress >= 0 && progress <= 1)) throw new RangeError('浓度扫描位置须在 0–1 之间。')
  const concentration = 10 ** (-2 - progress * 6)
  return { progress, concentration, states: salts.map(({ id }) => saltState(id, concentration)) }
}

export const hydrolysisCurve = Array.from({ length: 121 }, (_, index) => hydrolysisPoint(index / 120))
export type SaltState = ReturnType<typeof saltState>
export type HydrolysisPoint = ReturnType<typeof hydrolysisPoint>

export function hydrolysisCsv() {
  const compositionColumns = hydrolysisCurve[0]!.states.flatMap((state, index) =>
    state.ions.slice(2).map(({ formula }) => salts[index]!.name + ' ' + formula + ' mol/L'))
  const colNames = ['稀释扫描 %', '分析浓度 mol/L',
    ...salts.flatMap(({ name }) => [name + ' pH', name + ' H₃O⁺ mol/L', name + ' OH⁻ mol/L', name + ' 水解比例 %',
      name + ' 转化形态 mol/L', name + ' 物料残差 mol/L', name + ' 电荷残差 mol/L']), ...compositionColumns]
  const header = [
    '模型,' + hydrolysisModel, '温度 °C,25', '条件,' + hydrolysisBoundary,
    '水 Kw,' + waterKw, '乙酸 Ka,' + acetateKa, '氨 Kb,' + ammoniaKb,
    ...references.map(({ title, url }) => '来源,' + title + ',' + url), '',
  ]
  const data = hydrolysisCurve.map(({ progress, concentration, states }) => [
    progress * 100, concentration,
    ...states.flatMap((state) => [state.pH, state.hydrogen, state.hydroxide, state.converted ? 100 * state.converted.fraction : '',
      state.converted?.concentration ?? '', state.massResidual, state.chargeResidual]),
    ...states.flatMap(({ ions }) => ions.slice(2).map(({ concentration }) => concentration)),
  ].map((value) => typeof value === 'number' && value !== 0 ? value.toPrecision(10) : value).join(','))
  return '\uFEFF' + [...header, colNames.join(','), ...data].join('\r\n') + '\r\n'
}
