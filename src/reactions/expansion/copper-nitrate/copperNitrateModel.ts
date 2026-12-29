import { parseFormula, prepareStoichiometry } from '../../core'
import { reviewedNitrogenSulfur } from '../../data/reviewed-nitrogen-sulfur'

const branches = [
  { id: 'rx-reviewed-copper-nitric-oxide-ionic', label: '教材稀酸支路', gasId: 'nitric-oxide', product: 'NO', oxidation: '+2', electronsPerN: 3 },
  { id: 'rx-reviewed-copper-nitrogen-dioxide-ionic', label: '教材浓酸支路', gasId: 'nitrogen-dioxide', product: 'NO₂', oxidation: '+4', electronsPerN: 1 },
] as const

export const copperNitrateBoundary = '两条支路分别采用教材给出的净式。虚拟库存的单位是计量份，模型只核算该分支所能达到的计量上限。'
export const copperNitrateLimit = '酸当量不是酸浓度，改变库存不会在两支间自动切换。两条支路不预测实际气体组成、颜色、速率和转化率。气相 NO 的后续氧化及 NO₂ 二聚也未求解。'

export const copperNitrateControls = {
  copper: { label: '初始铜', min: 0, max: 8, step: .25 },
  nitrate: { label: '可用硝酸根', min: 0, max: 16, step: .25 },
  acid: { label: '虚拟可用酸当量', min: 0, max: 32, step: .25 },
} as const
export type CopperNitrateKey = keyof typeof copperNitrateControls
export type CopperNitrateInput = Record<CopperNitrateKey, number>
export const copperNitrateKeys = Object.keys(copperNitrateControls) as CopperNitrateKey[]
export const defaultCopperNitrate: CopperNitrateInput = { copper: 3, nitrate: 6, acid: 16 }
const elements = ['Cu', 'N', 'H', 'O'] as const
const limitLabels: Readonly<Record<string, string>> = { 'copper-metal': '铜', nitrate: '硝酸根', hydronium: '酸当量' }

function createBranch(definition: typeof branches[number], initial: Record<string, number>) {
  const record = reviewedNitrogenSulfur.find(({ id }) => id === definition.id)
  if (!record) throw new Error('铜与硝酸根的份数记录未登记。')
  const solver = prepareStoichiometry(record, initial)
  const species = [...record.reactants, ...record.products].map(({ formula, speciesId }) => ({ speciesId, ...parseFormula(formula) }))
  const stoichiometricPremise = record.conditions?.[0]
  return {
    ...definition, record, stoichiometricPremise, limit: solver.maxExtent,
    limiting: solver.limitingSpecies.map((id) => limitLabels[id] ?? id),
    at(progress: number) {
      if (!(progress >= 0 && progress <= 1)) throw new RangeError('虚拟进度须在 0% 至 100%。')
      const { amounts, extent } = solver.sample(solver.maxExtent * progress)
      const atomResidual = { Cu: 0, N: 0, H: 0, O: 0 }
      let chargeResidual = 0
      for (const { speciesId, atoms, charge } of species) {
        const change = amounts[speciesId]! - (initial[speciesId] ?? 0)
        for (const element of elements) atomResidual[element] += change * (atoms[element] ?? 0)
        chargeResidual += change * charge
      }
      const gas = amounts[definition.gasId]!
      const copperIon = amounts.cupric!
      const released = 2 * copperIon
      const accepted = definition.electronsPerN * gas
      return { extent, gas, copperIon, remainingAcid: amounts.hydronium!, remainingNitrate: amounts.nitrate!,
        remainingCopper: amounts['copper-metal']!, released, accepted,
        electronResidual: released - accepted, atomResidual, chargeResidual }
    },
  }
}

export function compareCopperNitrate(input: CopperNitrateInput) {
  for (const key of copperNitrateKeys) {
    const { min, max, label } = copperNitrateControls[key]
    if (!(input[key] >= min && input[key] <= max)) throw new RangeError(`${label}超出虚拟计量范围。`)
  }
  const initial = { 'copper-metal': input.copper, nitrate: input.nitrate, hydronium: input.acid }
  return branches.map((branch) => createBranch(branch, initial))
}

export function copperNitrateCsv(input: CopperNitrateInput, cases: ReturnType<typeof compareCopperNitrate>) {
  const header = ['支路', '铜初始份数', '硝酸根初始份数', '酸当量初始份数', '各支路相对进度', '反应进度份数',
    '指定气体', '气体产物份数', '水相铜离子份数', '余酸当量份数', '铜失电子份数', '氮得电子份数', '电子残差',
    'Cu 原子残差', 'N 原子残差', 'H 原子残差', 'O 原子残差', '电荷残差', '模型出处']
  const rows = cases.flatMap((branch) => Array.from({ length: 101 }, (_, step) => {
    const progress = step / 100
    const point = branch.at(progress)
    return [branch.label, input.copper, input.nitrate, input.acid, progress, point.extent, branch.product, point.gas,
      point.copperIon, point.remainingAcid, point.released, point.accepted, point.electronResidual,
      point.atomResidual.Cu, point.atomResidual.N, point.atomResidual.H, point.atomResidual.O, point.chargeResidual,
      branch.record.sources?.[0]?.url ?? '']
  }))
  return ['模型,ideal-copper-nitrate-branches-v1', [header, ...rows].map((row) => row.join(',')).join('\r\n')].join('\r\n') + '\r\n'
}
