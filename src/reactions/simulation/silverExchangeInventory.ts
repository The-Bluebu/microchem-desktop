import type { SimulationState } from './model'

export const silverExchangeSpecies = {
  agCl: 'silver-chloride',
  agI: 'silver-iodide',
  chloride: 'chloride',
  iodide: 'iodide',
} as const

export function silverExchangeInventory({ amounts, initial, endpoint }: Pick<SimulationState, 'amounts' | 'initial' | 'endpoint'>) {
  const { agCl, agI, chloride, iodide } = silverExchangeSpecies
  const solidAgCl = amounts[agCl] ?? 0
  const solidAgI = amounts[agI] ?? 0
  const aqueousCl = amounts[chloride] ?? 0
  const aqueousI = amounts[iodide] ?? 0
  const inputAgCl = initial[agCl] ?? 0
  const inputI = initial[iodide] ?? 0
  const elements = [
    { element: 'Ag', initialMol: inputAgCl, solidMol: solidAgCl + solidAgI, aqueousMol: 0 },
    { element: 'Cl', initialMol: inputAgCl, solidMol: solidAgCl, aqueousMol: aqueousCl },
    { element: 'I', initialMol: inputI, solidMol: solidAgI, aqueousMol: aqueousI },
  ].map((entry) => ({ ...entry, residualMol: entry.solidMol + entry.aqueousMol - entry.initialMol }))
  return {
    solids: { agCl: solidAgCl, agI: solidAgI },
    aqueous: { chloride: aqueousCl, iodide: aqueousI },
    inputAgCl, inputI, endpoint, elements,
  }
}
