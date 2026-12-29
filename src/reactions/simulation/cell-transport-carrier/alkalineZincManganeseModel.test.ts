import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type Term } from '../../core'
import { alkalineZincManganeseCarrierScene } from '../../data/alkaline-zinc-manganese-carrier-scene'
import { playableScenes } from '../../data/playable-scenes'
import {
  alkalineZincManganeseCases, alkalineZincManganeseModel, alkalineZincManganeseReaction,
  alkalineZincManganeseSpecies, createAlkalineZincManganeseSampler, isAlkalineZincManganeseState,
} from './alkalineZincManganeseModel'

const scale = 1e6

describe('alkaline zinc–manganese first-electron carrier ledger', () => {
  it('reuses the unique source record and recovers its net by adding the electrode equations', () => {
    const reaction = alkalineZincManganeseCarrierScene.reaction
    expect(reaction.id).toBe('rx-reviewed-alkaline-zinc-manganese-net')
    expect(reaction.sources).toEqual(alkalineZincManganeseReaction.sources)
    expect(reaction.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
    expect(reactionSignature(reaction)).toBe(reactionSignature(alkalineZincManganeseReaction))
    expect(playableScenes.filter(({ reaction: candidate }) => candidate.id !== reaction.id)
      .some(({ reaction: candidate }) => reactionSignature(candidate) === reactionSignature(reaction))).toBe(false)
    const [anode, cathode] = reaction.equationVariants!.map((variant) => {
      if (typeof variant === 'string') throw new Error('要求完整的带来源半反应。')
      const { reactants, products } = parseEquation(variant.expression)
      const normalize = (terms: readonly Omit<Term, 'speciesId'>[]) => terms.map((term) => {
        const source = [...reaction.reactants, ...reaction.products].find(({ formula }) => formula === term.formula)
        return { ...term, speciesId: source?.speciesId ?? term.formula }
      })
      const half = { reactants: normalize(reactants), products: normalize(products) }
      expect(validateReaction(half).valid).toBe(true)
      return half
    })
    const twice = (terms: readonly Term[]) => terms.map((term) => ({ ...term, coefficient: term.coefficient * 2 }))
    expect(reactionSignature({
      reactants: [...anode!.reactants, ...twice(cathode!.reactants)],
      products: [...anode!.products, ...twice(cathode!.products)],
    }, 'ordered')).toBe(reactionSignature(reaction, 'ordered'))
  })

  it('has different limiting solids and different net water use for the two contrasting inventories', () => {
    const { zinc, manganeseDioxide, zincOxide, manganeseOxyhydroxide, water } = alkalineZincManganeseSpecies
    for (const [inventory, expected, limiting, waterAmounts] of [
      [alkalineZincManganeseCases.zincLimited, [0, 1, 1, 2, 4], zinc, [2, 3, 1, 1]],
      [alkalineZincManganeseCases.manganeseDioxideLimited, [1, 0, 2, 4, 3], manganeseDioxide, [4, 1, 2, 2]],
    ] as const) {
      const state = createAlkalineZincManganeseSampler(inventory)(1)
      expect(isAlkalineZincManganeseState(state)).toBe(true)
      expect(state.calculatedAtEquilibrium).toBe(false)
      expect(state.limitingSpecies).toEqual([limiting])
      const ids = [zinc, manganeseDioxide, zincOxide, manganeseOxyhydroxide, water]
      for (const [i, id] of ids.entries()) {
        expect(state.amounts[id]! * scale).toBeCloseTo(expected[i]!, 10)
      }
      const ledger = state.carrierLedger.waterMol
      const readings = [ledger.cathodeConsumed, ledger.cathodeRemaining, ledger.anodeProduced, ledger.netConsumed]
      for (const [i, amount] of readings.entries()) {
        expect(amount * scale).toBeCloseTo(waterAmounts[i]!, 10)
      }
    }
  })

  it('maintains independent charge, water and elemental ledgers at every checked seek position', () => {
    const { externalPath, ionPath } = alkalineZincManganeseModel
    expect(externalPath).toEqual({ carrier: 'e⁻', from: 'anode', to: 'cathode' })
    expect(ionPath).toEqual({ carrier: 'OH⁻', from: 'cathode', to: 'anode' })
    const species = [...alkalineZincManganeseReaction.reactants, ...alkalineZincManganeseReaction.products]
      .map(({ speciesId, formula }) => ({ speciesId, atoms: parseFormula(formula).atoms }))
    const atomsIn = (amounts: Record<string, number>, element: string) =>
      species.reduce((total, { speciesId, atoms }) => total + (amounts[speciesId] ?? 0) * (atoms[element] ?? 0), 0)
    for (const first of [0, .2, 1, 2, 4]) for (const second of [0, .5, 2, 3, 4]) {
      const sample = createAlkalineZincManganeseSampler({ first, second })
      for (let i = 0; i <= 100; i++) {
        const state = sample(i / 100)
        const { carrierLedger: ledger } = state
        expect(Object.values(state.amounts).every((value) => value >= 0)).toBe(true)
        expect(ledger.waterMol.cathodeRemaining).toBeGreaterThan(0)
        expect(ledger.electronsMol.releasedAtAnode).toBeCloseTo(2 * state.extent, 14)
        expect(ledger.electronsMol.receivedAtCathode).toBeCloseTo(ledger.electronsMol.releasedAtAnode, 14)
        expect(ledger.hydroxideMol.consumedAtAnode).toBeCloseTo(ledger.hydroxideMol.producedAtCathode, 14)
        for (const residual of Object.values(ledger.residualsMol)) expect(Math.abs(residual)).toBeLessThan(1e-18)
        for (const element of ['Zn', 'Mn', 'O', 'H']) {
          expect(atomsIn(state.amounts, element)).toBeCloseTo(atomsIn(state.initial, element), 14)
        }
      }
    }
  })

  it('reports tied or absent inventories and has deterministic bounded seeking', () => {
    const { zinc, manganeseDioxide } = alkalineZincManganeseSpecies
    const balanced = createAlkalineZincManganeseSampler({ first: 2, second: 4 })
    expect(balanced(1).limitingSpecies).toEqual([zinc, manganeseDioxide])
    expect(balanced(.5).extent * scale).toBeCloseTo(1, 12)
    expect(balanced(.5)).toEqual(balanced(.5))
    expect(balanced(-1)).toEqual(balanced(0))
    expect(balanced(4)).toEqual(balanced(1))
    expect(balanced(NaN)).toEqual(balanced(0))
    const empty = createAlkalineZincManganeseSampler({ first: 0, second: 4 })(1)
    expect(empty.extent).toBe(0)
    expect(empty.carrierLedger.electronsMol.releasedAtAnode).toBe(0)
    expect(empty.carrierLedger.hydroxideMol.consumedAtAnode).toBe(0)
    expect(() => createAlkalineZincManganeseSampler({ first: 4.01, second: 1 })).toThrow(RangeError)
    expect(() => createAlkalineZincManganeseSampler({ first: 2, second: -1 })).toThrow(RangeError)
  })
})
