import { parseFormula } from '../core/formula'
import { formulae, molarMasses } from '../expansion/thermogravimetry/thermogravimetryModel'
import type { SimulationState } from './model'

export const calciteMassSpecies = {
  calcite: 'calcium-carbonate',
  lime: 'calcium-oxide',
  gas: 'carbon-dioxide',
} as const

export const calciteMassElements = ['Ca', 'C', 'O'] as const

const atomCounts = {
  calcite: parseFormula(formulae.calcite).atoms,
  lime: parseFormula(formulae.lime).atoms,
  gas: parseFormula(formulae.gas).atoms,
}

export function calciteMassLedger({ amounts, initial }: Pick<SimulationState, 'amounts' | 'initial'>) {
  const calcite = amounts[calciteMassSpecies.calcite] ?? 0
  const lime = amounts[calciteMassSpecies.lime] ?? 0
  const gas = amounts[calciteMassSpecies.gas] ?? 0
  const sample = initial[calciteMassSpecies.calcite] ?? 0
  const mass = {
    calcite: calcite * molarMasses.calcite,
    lime: lime * molarMasses.lime,
    gas: gas * molarMasses.gas,
  }
  const initialMass = sample * molarMasses.calcite
  const retainedMass = mass.calcite + mass.lime
  const accountedMass = retainedMass + mass.gas
  const atoms = calciteMassElements.map((element) => {
    const initialMol = sample * (atomCounts.calcite[element] ?? 0)
    const retainedMol = calcite * (atomCounts.calcite[element] ?? 0) + lime * (atomCounts.lime[element] ?? 0)
    const gasMol = gas * (atomCounts.gas[element] ?? 0)
    return { element, initialMol, retainedMol, gasMol, residualMol: retainedMol + gasMol - initialMol }
  })
  return { mass, initialMass, retainedMass, accountedMass, atoms, massResidual: accountedMass - initialMass }
}
