import type { ComputedChart } from '../../charts/chartData'
import { chlorideKsp, sourceJ } from '../selective/selectiveModel'

export const silverComplexationId = 'ideal-silver-chloride-ammonia-competition-v1'
export const silverComplexationScope = '固定体积的理想水相。以 c/c° 近似各水相组分的活度（c° 为 1 mol/L），纯 AgCl 固相活度取 1。投入的氨只在游离 NH₃ 与银氨络合物之间分配。模型省略 NH₄⁺、pH、混合和其他配位物、离子强度、光化学及动力学。高氯端只展示所选常数下的定性趋势。'

export const silverComplexationSources = {
  solubility: { ...sourceJ, locator: '表 J1 · AgCl(s) 的溶度积（25 °C）' },
  formation: {
    title: 'OpenStax Chemistry 2e · 附录 K 表 K1',
    url: 'https://openstax.org/books/chemistry-2e/pages/k-formation-constants-for-complex-ions',
    locator: '表 K1 · Ag⁺ + 2 NH₃ 与 Ag⁺ + 2 Cl⁻ 的总生成常数。原表未列温度与离子强度。',
  },
}
export const silverComplexationConstants = { chlorideKsp, diamminesilver: 1.7e7, dichloridoargentate: 1.8e5 } as const

export const ligandControls = {
  silverMicromolar: { label: '总银库存', unit: 'μmol/L', min: 0, max: 15, initial: 1, step: .05 },
  chlorideMillimolar: { label: '总氯化物库存', unit: 'mmol/L', min: 0, max: 60, initial: 4, step: .1 },
  ammoniaMillimolar: { label: '总氨配体库存', unit: 'mmol/L', min: 0, max: 80, initial: 0, step: .1 },
} as const

export const ligandKeys = ['silverMicromolar', 'chlorideMillimolar', 'ammoniaMillimolar'] as const
type LigandKey = (typeof ligandKeys)[number]
export type SilverInputs = Record<LigandKey, number> & { includeChlorideComplex: boolean }
export type LigandScan = 'chloride' | 'ammonia'
export const ligandScans = {
  chloride: { label: '扫总氯化物', key: 'chlorideMillimolar' },
  ammonia: { label: '扫总氨配体', key: 'ammoniaMillimolar' },
} as const
export const defaultSilverInputs: SilverInputs = {
  silverMicromolar: ligandControls.silverMicromolar.initial,
  chlorideMillimolar: ligandControls.chlorideMillimolar.initial,
  ammoniaMillimolar: ligandControls.ammoniaMillimolar.initial,
  includeChlorideComplex: true,
}

export const silverSeries = [
  { key: 'solid', label: 'AgCl(s)', unit: 'μmol/L' },
  { key: 'freeSilver', label: 'Ag⁺', unit: 'μmol/L' },
  { key: 'silverAmmonia', label: '[Ag(NH₃)₂]⁺', unit: 'μmol/L' },
  { key: 'silverChloride', label: '[AgCl₂]⁻', unit: 'μmol/L' },
] as const

/** Numerical values are normalized to the standard concentration 1 mol/L. */
function freeLigand(total: number, freeSilver: number, formationConstant: number) {
  // Stable positive root of total = ligand + 2 * formationConstant * freeSilver * ligand².
  return 2 * total / (1 + Math.sqrt(1 + 8 * formationConstant * freeSilver * total))
}

function bisectIncreasing(high: number, evaluate: (value: number) => number) {
  let low = 0
  for (let step = 0; step < 80; step++) {
    const middle = (low + high) / 2
    if (evaluate(middle) < 0) low = middle
    else high = middle
  }
  return (low + high) / 2
}

export function solveSilverCompetition(input: SilverInputs) {
  for (const key of ligandKeys) {
    const { min, max, label } = ligandControls[key]
    if (!(input[key] >= min && input[key] <= max)) throw new RangeError(label + '超出理想演示域。')
  }
  const totalSilver = input.silverMicromolar / 1e6
  const totalChloride = input.chlorideMillimolar / 1e3
  const totalAmmonia = input.ammoniaMillimolar / 1e3
  const { diamminesilver, dichloridoargentate } = silverComplexationConstants
  const chlorideFormation = input.includeChlorideComplex ? dichloridoargentate : 0

  function species(freeSilver: number, freeChloride: number) {
    const freeAmmonia = freeLigand(totalAmmonia, freeSilver, diamminesilver)
    return {
      freeSilver, freeChloride, freeAmmonia,
      silverAmmonia: diamminesilver * freeSilver * freeAmmonia ** 2,
      silverChloride: chlorideFormation * freeSilver * freeChloride ** 2,
    }
  }

  function unsaturatedSpecies(freeSilver: number) {
    return species(freeSilver, freeLigand(totalChloride, freeSilver, chlorideFormation))
  }

  const dissolvedSilver = bisectIncreasing(totalSilver, (freeSilver) => {
    const dissolved = unsaturatedSpecies(freeSilver)
    return freeSilver + dissolved.silverAmmonia + dissolved.silverChloride - totalSilver
  })
  let dissolved = unsaturatedSpecies(dissolvedSilver)
  let solid = 0
  if (dissolved.freeSilver * dissolved.freeChloride > chlorideKsp) {
    // At saturation x*y = Ksp. Subtracting the Cl balance from the Ag balance eliminates solid.
    // x + ammoniaComplex increases with x; y + chlorideComplex decreases as 1/x.
    const freeSilver = bisectIncreasing(dissolvedSilver, (free) => {
      const matched = species(free, chlorideKsp / free)
      return free + matched.silverAmmonia - matched.freeChloride - matched.silverChloride
        - (totalSilver - totalChloride)
    })
    dissolved = species(freeSilver, chlorideKsp / freeSilver)
    solid = Math.max(0, totalSilver - freeSilver - dissolved.silverAmmonia - dissolved.silverChloride)
  }

  const saturation = dissolved.freeSilver * dissolved.freeChloride / chlorideKsp
  const { freeSilver, freeChloride, freeAmmonia, silverAmmonia, silverChloride } = dissolved
  return {
    ...dissolved, solid, saturation,
    phase: solid > 1e-18 ? 'solid' as const : saturation >= 1 - 1e-9 ? 'boundary' as const : 'unsaturated' as const,
    balances: {
      silver: freeSilver + silverAmmonia + silverChloride + solid - totalSilver,
      chloride: freeChloride + 2 * silverChloride + solid - totalChloride,
      ammonia: freeAmmonia + 2 * silverAmmonia - totalAmmonia,
      charge: freeSilver + silverAmmonia - freeChloride - silverChloride + totalChloride - totalSilver,
    },
  }
}

export function silverCompetitionSeries(input: SilverInputs, scan: LigandScan) {
  const key = ligandScans[scan].key
  const control = ligandControls[key]
  const positions = [...new Set([input[key], .01, .02, .05, .1, .2, .3, .5,
    ...Array.from({ length: 101 }, (_, point) => control.max * point / 100)])].sort((a, b) => a - b)
  const samples = positions.map((amount) => solveSilverCompetition({ ...input, [key]: amount }))
  const chart: Pick<ComputedChart, 'preset' | 'parameters' | 'points' | 'yRange'> = {
    preset: {
      title: '银盐沉淀与配位竞争', version: silverComplexationId,
      assumptions: silverComplexationScope + ' Ksp 出处 ' + silverComplexationSources.solubility.locator + ' ' + silverComplexationSources.solubility.url,
      source: silverComplexationSources.formation,
      x: { label: '扫描' + control.label, unit: control.unit }, y: { label: '所含银量', unit: 'μmol/L' },
      series: silverSeries,
      parameters: [
        ...ligandKeys.map((id) => ({ id, ...ligandControls[id], label: '基准' + ligandControls[id].label })),
        { id: 'includeChlorideComplex', label: '启用二氯合银形态', initial: 1, min: 0, max: 1, step: 1 },
      ],
      diagnostics: [
        { label: '游离 Cl⁻', unit: 'mol/L' }, { label: '游离 NH₃', unit: 'mol/L' },
        { label: 'Qsp/Ksp' },
        ...['银库存余差', '氯库存余差', '氨库存余差', '电荷余差'].map((label) => ({ label, unit: 'mol/L' })),
      ],
    },
    parameters: {
      ...input,
      includeChlorideComplex: Number(input.includeChlorideComplex),
    },
    points: samples.map((sample, index) => ({
      x: positions[index]!,
      values: silverSeries.map(({ key: speciesKey }) => sample[speciesKey] * 1e6),
      diagnostics: [sample.freeChloride, sample.freeAmmonia, sample.saturation, ...Object.values(sample.balances)],
    })),
    yRange: [0, Math.max(.05, input.silverMicromolar)],
  }
  return { chart, positions, samples }
}
