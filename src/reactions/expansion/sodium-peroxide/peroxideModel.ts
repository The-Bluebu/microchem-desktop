import { parseFormula, prepareStoichiometry } from '../../core'
import { reviewedPeroxideChemistry } from '../../data/reviewed-peroxide-chemistry'

export const peroxideControls = {
  sodium: { label: '虚拟过氧化钠', min: 0, max: 8, step: .25 },
  water: { label: '虚拟水量', min: 0, max: 20, step: .25 },
  decomposition: { label: '过氧化氢分解份额', min: 0, max: 100, step: 5 },
} as const
export type PeroxideInputs = Record<keyof typeof peroxideControls, number>
export const defaultPeroxide: PeroxideInputs = { sodium: 4, water: 8, decomposition: 100 }
export const peroxideBoundary = '把题设净式与过氧化氢分解作为两套相继的虚拟账目。观察进度表示计量划分，分解份额由操作者给定。模型省略真实动力学、温度和气液交换。'
export const peroxideStages = reviewedPeroxideChemistry

const tracked = ['sodium-peroxide', 'water', 'hydrogen-peroxide', 'sodium-hydroxide', 'oxygen'] as const
const formulaById = new Map(peroxideStages.flatMap(({ reactants, products }) => [...reactants, ...products])
  .map(({ speciesId, formula }) => [speciesId, parseFormula(formula)] as const))

export function planPeroxide(input: PeroxideInputs) {
  for (const key of Object.keys(peroxideControls) as Array<keyof PeroxideInputs>) {
    const { min, max, label } = peroxideControls[key]
    if (!(input[key] >= min && input[key] <= max)) throw new RangeError(`${label}超出模型范围。`)
  }
  const initial = { 'sodium-peroxide': input.sodium, water: input.water }
  const first = prepareStoichiometry(peroxideStages[0], initial)
  const afterFirst = first.sample(first.maxExtent).amounts
  const second = prepareStoichiometry(peroxideStages[1], { 'hydrogen-peroxide': afterFirst['hydrogen-peroxide']! })
  return {
    limit: first.maxExtent,
    limiting: first.limitingSpecies,
    at(progress: number) {
      if (!(progress >= 0 && progress <= 1)) throw new RangeError('模型进度须在 0% 至 100%。')
      const hydrated = progress >= .5 ? afterFirst : first.sample(first.maxExtent * (2 * progress)).amounts
      const extent = Math.max(0, 2 * progress - 1) * second.maxExtent * input.decomposition / 100
      const decomposed = second.sample(extent).amounts
      const amounts = {
        'sodium-peroxide': hydrated['sodium-peroxide']!, water: hydrated.water! + decomposed.water!,
        'hydrogen-peroxide': progress >= .5 ? decomposed['hydrogen-peroxide']! : hydrated['hydrogen-peroxide']!,
        'sodium-hydroxide': hydrated['sodium-hydroxide']!, oxygen: decomposed.oxygen!,
      }
      const atomResidual = { Na: 0, H: 0, O: 0 }
      for (const id of tracked) {
        const { atoms } = formulaById.get(id)!
        const delta = amounts[id] - (id === 'sodium-peroxide' || id === 'water' ? initial[id] : 0)
        for (const element of ['Na', 'H', 'O'] as const) atomResidual[element] += delta * (atoms[element] ?? 0)
      }
      return { amounts, atomResidual, electronsFromOxidation: 2 * amounts.oxygen, electronsFromReduction: 2 * extent }
    },
  }
}
