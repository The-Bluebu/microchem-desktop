import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../../core'
import { copperRefiningCsv, copperRefiningEquations, defaultCopperInputs, makeCopperRefiningModel } from './copperRefiningModel'

describe('铜电解精炼物料与电子账目', () => {
  it('keeps all three formal half reactions atom- and charge-balanced', () => {
    for (const expression of Object.values(copperRefiningEquations)) {
      const equation = parseEquation(expression)
      const identify = (terms: typeof equation.reactants) => terms.map((term) => ({ ...term, speciesId: term.formula }))
      expect(validateReaction({ reactants: identify(equation.reactants), products: identify(equation.products) }))
        .toMatchObject({ valid: true, atoms: {}, charge: 0 })
    }
  })

  it('distinguishes dissolved copper, cathode deposition, water-phase iron and metal silver at the endpoint', () => {
    const model = makeCopperRefiningModel(defaultCopperInputs)
    expect(model.maximumElectronMmol).toBe(10)
    expect(model.limiting).toEqual(['budget', 'reactiveAnode'])
    expect(model.at(1)).toMatchObject({
      dissolvedCopperMmol: 4, copperCathodeMmol: 5, copperSolutionMmol: 1, dissolvedIronMmol: 1,
      silverSludgeMmol: .5, electronsAnodeMmol: 10, electronsCathodeMmol: 10,
      copperElectronsMmol: 8, ironElectronsMmol: 2,
    })
  })

  it('limits charge if the model aqueous copper reservoir is used up', () => {
    const model = makeCopperRefiningModel({ ...defaultCopperInputs, copperSolution: .5, ironAnode: 2 })
    expect(model.maximumElectronMmol).toBe(3)
    expect(model.limiting).toEqual(['copperBath'])
    expect(model.at(1)).toMatchObject({
      copperSolutionMmol: 0, dissolvedCopperMmol: 1, dissolvedIronMmol: .5, copperCathodeMmol: 1.5,
      silverSludgeMmol: .125, remainingAnodeCopperMmol: 3, electronsAnodeMmol: 3, electronsCathodeMmol: 3,
    })
  })

  it('separates silver release from current and copper deposition, and leaves the copper bath unchanged without iron', () => {
    const base = { ...defaultCopperInputs, electronBudget: 4, silverAnode: 0 }
    const none = makeCopperRefiningModel(base).at(1)
    const silver = makeCopperRefiningModel({ ...base, silverAnode: 2 }).at(1)
    expect(silver.silverSludgeMmol).toBeCloseTo(.8, 12)
    expect(silver.copperCathodeMmol).toBe(none.copperCathodeMmol)
    expect(silver.electronsAnodeMmol).toBe(none.electronsAnodeMmol)
    const noIron = makeCopperRefiningModel({ ...base, ironAnode: 0 }).at(1)
    expect(noIron.copperSolutionMmol).toBe(base.copperSolution)
    expect(noIron.dissolvedCopperMmol).toEqual(noIron.copperCathodeMmol)
    expect(none.copperSolutionMmol).toBeCloseTo(1.6, 12)
  })

  it('closes the three metal ledgers, electron balance and tracked-water-charge balance over boundary inventories', () => {
    for (const copperAnode of [1, 4.25, 8]) {
      for (const ironAnode of [0, 1.25, 2]) {
        for (const copperSolution of [.25, 3, 6]) {
          const model = makeCopperRefiningModel({ copperAnode, ironAnode, copperSolution, silverAnode: 1.75, electronBudget: 24 })
          for (const position of [0, .024, .25, .75, .93, 1]) {
            const point = model.at(position)
            expect(point.copperSolutionMmol).toBeGreaterThanOrEqual(0)
            expect(point.copperCathodeMmol).toBeCloseTo(point.dissolvedCopperMmol + point.dissolvedIronMmol, 12)
            for (const value of [point.copperResidualMmol, point.ironResidualMmol, point.silverResidualMmol,
              point.electronResidualMmol, point.solutionTrackedChargeResidual]) {
              expect(Math.abs(value)).toBeLessThan(1e-12)
            }
          }
        }
      }
    }
    expect(makeCopperRefiningModel({ ...defaultCopperInputs, electronBudget: 0 }).at(1).copperCathodeMmol).toBe(0)
    expect(() => makeCopperRefiningModel({ ...defaultCopperInputs, copperSolution: 0 })).toThrow(RangeError)
    expect(() => makeCopperRefiningModel({ ...defaultCopperInputs, ironAnode: -1 })).toThrow(RangeError)
    expect(() => makeCopperRefiningModel(defaultCopperInputs).at(Infinity)).toThrow(RangeError)
  })

  it('exports a reproducible CSV with the exact terminal row and reference links', () => {
    const csv = copperRefiningCsv(makeCopperRefiningModel(defaultCopperInputs), defaultCopperInputs)
    const lines = csv.split('\r\n')
    expect(lines).toHaveLength(102)
    expect(lines[0]).toContain('阳极泥中银')
    expect(lines[1]).toContain('17.05%3A_Refining_of_Copper')
    expect(lines[1]).toContain('ideal-copper-refining-ledger-v1')
    expect(lines.at(-1)).toMatch(/,100,10,4,0,1,5,1,0,0\.5,0,8,2,10,10,0,0,0,0,0$/)
  })
})
