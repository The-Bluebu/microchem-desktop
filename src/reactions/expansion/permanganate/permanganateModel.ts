import { parseFormula, prepareStoichiometry, type EvidenceRef } from '../../core'
import { reviewedElectrochemicalSeries } from '../../data/reviewed-electrochemical-series'

export const permanganateReactionId = 'rx-reviewed-permanganate-iron-ii-acid'
const record = reviewedElectrochemicalSeries.find(({ id }) => id === permanganateReactionId)
if (!record) throw new Error('酸性高锰酸根与亚铁离子的已审方程式未登记。')

export const permanganateReaction = record
export const permanganateSources: readonly EvidenceRef[] = [
  ...(record.sources ?? []),
  {
    id: 'openstax-chem17-1-permanganate-iron',
    title: 'OpenStax Chemistry · 17.1 氧化还原方程式配平',
    url: 'https://openstax.org/books/chemistry/pages/17-1-balancing-oxidation-reduction-reactions',
    locator: '酸性条件下 Fe²⁺ 与 MnO₄⁻ 的两个半式与完整净离子式',
    kind: 'textbook',
  },
]
export const permanganateHalves = record.equationVariants?.flatMap((variant) =>
  typeof variant !== 'string' && variant.kind === 'half-reaction' ? [variant.expression] : [],
) ?? []

export const permanganateModelId = 'ideal-acidic-permanganate-fe-ii-v1'
export const permanganateBoundary = '用 Mn²⁺ 水相产物的酸性净离子式核算理想计量上限。H⁺ 是此净式的可用酸当量，水读数是净生成量。'
export const permanganateLimitations = '投料量不能判定实际 pH 或锰产物。酸量受限或介质改变时，可能竞争形成其他锰形态或固相；此模型未求竞争、动力学、旁观离子及真实终点。'

export const permanganateInputs = {
  permanganate: { label: '高锰酸根 MnO₄⁻', min: 0, max: 4, step: .1 },
  ferrous: { label: '亚铁离子 Fe²⁺', min: 0, max: 20, step: .25 },
  proton: { label: '可用酸当量 H⁺', min: 0, max: 36, step: .5 },
} as const

type InputKey = keyof typeof permanganateInputs
export type PermanganateInputs = Record<InputKey, number>
export const inputKeys = Object.keys(permanganateInputs) as InputKey[]
export const defaultPermanganateInputs: Readonly<PermanganateInputs> = { permanganate: 1, ferrous: 5, proton: 12 }
export const acidLimitedInputs: Readonly<PermanganateInputs> = { permanganate: 1, ferrous: 5, proton: 4 }

const elements = ['Mn', 'Fe', 'H', 'O'] as const
const inventory = [...record.reactants, ...record.products].map(({ speciesId, formula }) => ({
  speciesId, ...parseFormula(formula),
}))

function totals(amounts: Readonly<Record<string, number>>) {
  const atoms = { Mn: 0, Fe: 0, H: 0, O: 0 }
  let charge = 0
  for (const { speciesId, atoms: composition, charge: unitCharge } of inventory) {
    const amount = amounts[speciesId] ?? 0
    for (const element of elements) atoms[element] += amount * (composition[element] ?? 0)
    charge += amount * unitCharge
  }
  return { atoms, charge }
}

export function createPermanganateModel(input: PermanganateInputs) {
  const start = { ...input }
  for (const key of inputKeys) {
    const { label, min, max } = permanganateInputs[key]
    if (!Number.isFinite(start[key]) || start[key] < min || start[key] > max) {
      throw new RangeError(label + '初始量超出模型范围。')
    }
  }
  const stoichiometry = prepareStoichiometry(permanganateReaction, start)
  const limiting = stoichiometry.limitingSpecies.filter((id): id is InputKey => inputKeys.some((key) => key === id))
  const acidLimited = limiting.includes('proton')
  const initial = totals(start)

  function at(progress: number) {
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
      throw new RangeError('模型进度须在 0%–100%。')
    }
    const { amounts, extent } = stoichiometry.sample(progress * stoichiometry.maxExtent)
    const current = totals(amounts)
    const atomResiduals = Object.fromEntries(elements.map((element) =>
      [element, current.atoms[element] - initial.atoms[element]] as const))
    const electronsDonatedMmol = start.ferrous - amounts.ferrous!
    const electronsReceivedMmol = 5 * (start.permanganate - amounts.permanganate!)
    return {
      amounts, extentMmol: extent, atomResiduals,
      electronsDonatedMmol, electronsReceivedMmol,
      trackedChargeMmol: current.charge,
      chargeResidualMmol: current.charge - initial.charge,
      electronResidualMmol: electronsDonatedMmol - electronsReceivedMmol,
    }
  }
  return {
    at, limiting, acidLimited, extentMaxMmol: stoichiometry.maxExtent,
    initialTrackedChargeMmol: initial.charge,
  }
}

export type PermanganatePoint = ReturnType<ReturnType<typeof createPermanganateModel>['at']>
