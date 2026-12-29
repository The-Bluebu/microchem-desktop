import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reactionSeeds } from './seeds'
import { reviewedSolubilityProductsAppendixJ } from './reviewed-solubility-products-appendix-j'

const source = 'https://openstax.org/books/chemistry-2e/pages/j-solubility-products'

const sourceRows = [
  ['silver-cyanide-dissolution', 'AgCN', '1.2×10⁻¹⁶'],
  ['silver-sulfide-dissolution', 'Ag₂S', '1.6×10⁻⁴⁹'],
  ['lead-chromate-dissolution', 'PbCrO₄', '2×10⁻¹⁶'],
  ['mercury-i-chloride-dissolution', 'Hg₂Cl₂', '1.1×10⁻¹⁸'],
  ['mercury-i-iodide-dissolution', 'Hg₂I₂', '4.5×10⁻²⁹'],
  ['mercury-i-sulfate-dissolution', 'Hg₂SO₄', '7.4×10⁻⁷'],
  ['copper-ii-sulfide-dissolution', 'CuS', '8.5×10⁻⁴⁵'],
  ['cadmium-sulfide-dissolution', 'CdS', '1.0×10⁻²⁸'],
  ['bismuth-iii-sulfide-dissolution', 'Bi₂S₃', '1×10⁻⁹⁷'],
  ['bismuth-oxychloride-dissolution', 'BiOCl', '1.8×10⁻³¹'],
  ['barium-chromate-dissolution', 'BaCrO₄', '8.5×10⁻¹¹'],
  ['nickel-ii-hydroxide-dissolution', 'Ni(OH)₂', '1.6×10⁻¹⁶'],
  ['tin-ii-sulfide-dissolution', 'SnS', '1×10⁻²⁶'],
] as const

function identify(term: Omit<Term, 'speciesId'>, keepPhase: boolean): Term {
  const { atoms, charge } = parseFormula(term.formula)
  return {
    ...term,
    phase: keepPhase ? term.phase : undefined,
    speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]),
  }
}

function parseVariant(expression: string): ReactionSides {
  const { reactants, products } = parseEquation(expression)
  const asTerm = (term: Omit<Term, 'speciesId'>) => identify(term, true)
  return { reactants: reactants.map(asTerm), products: products.map(asTerm) }
}

function compositionSignature(record: ReactionSides, keepPhase: boolean, rebase: boolean) {
  const sides: [Term[], Term[]] = [[], []]
  for (const [index, terms] of [record.reactants, record.products].entries()) {
    for (const term of terms) {
      const { atoms, charge } = parseFormula(term.formula)
      const hydrogenOxygen = atoms.O === 1 && Object.keys(atoms).length === 2
      if (rebase && hydrogenOxygen && atoms.H === 1 && charge === -1) {
        sides[index]!.push(identify({ ...term, formula: 'H₂O', phase: 'l' }, keepPhase))
        sides[1 - index]!.push(identify({ ...term, formula: 'H⁺', phase: 'aq' }, keepPhase))
      } else if (rebase && hydrogenOxygen && atoms.H === 3 && charge === 1) {
        sides[index]!.push(
          identify({ ...term, formula: 'H₂O', phase: 'l' }, keepPhase),
          identify({ ...term, formula: 'H⁺', phase: 'aq' }, keepPhase),
        )
      } else {
        sides[index]!.push(identify(term, keepPhase))
      }
    }
  }
  const normalized = { reactants: sides[0], products: sides[1] }
  return validateReaction(normalized).valid ? reactionSignature(normalized, rebase ? 'either' : 'ordered') : null
}

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b)
}

describe('OpenStax Appendix J solubility products', () => {
  it('keeps each tabulated solid, ion charge and Ksp value with its source locator', () => {
    expect(reviewedSolubilityProductsAppendixJ).toHaveLength(sourceRows.length)
    expect(new Set(reviewedSolubilityProductsAppendixJ.map(({ id }) => id)).size).toBe(sourceRows.length)

    for (const [id, solidFormula, ksp] of sourceRows) {
      const record = reviewedSolubilityProductsAppendixJ.find((item) => item.id === 'rx-reviewed-' + id)!
      expect(record, id).toBeDefined()
      expect(record.sources?.[0]).toMatchObject({ url: source, kind: 'data' })
      expect(record.sources?.[0]?.locator).toContain(solidFormula)
      expect(record.sources?.[0]?.locator).toContain(ksp)
      expect(record.conditions?.[0]).toContain(ksp)
      expect(record.scope).toBe('advanced_reference')
      expect(record.modelKind).toBe('equilibrium')
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(validateReaction(record), id).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })

      expect(record.reactants, id).toHaveLength(1)
      expect(record.reactants[0]!.formula).toBe(solidFormula)
      expect(record.reactants[0]!.phase).toBe('s')
      for (const ion of record.products) {
        expect(ion.phase, id + ' · ' + ion.formula).toBe('aq')
        expect(ion.speciesId, id + ' · ' + ion.formula).toBeTruthy()
      }
      if (id === 'bismuth-oxychloride-dissolution') {
        expect(record.products.find(({ formula }) => formula === 'BiO⁺')?.nameZh).toBe('氧铋(Ⅲ)离子')
      }
    }
  })

  it('uses the smallest whole-number dissolution stoichiometry for each ion product', () => {
    for (const [id] of sourceRows) {
      const record = reviewedSolubilityProductsAppendixJ.find((item) => item.id === 'rx-reviewed-' + id)!
      const coefficients = record.products.map((term) => term.coefficient)
      expect(coefficients.every((value) => Number.isInteger(value) && value > 0), id).toBe(true)
      expect(coefficients.reduce((a, b) => gcd(a, b)), id).toBe(1)
      const positive = record.products.reduce((sum, term) => sum + term.coefficient * parseFormula(term.formula).charge, 0)
      expect(positive, id).toBe(0)
    }
  })

  it('keeps the bismuth oxidation state at +III in the BiO+ formal species', () => {
    const record = reviewedSolubilityProductsAppendixJ.find((item) => item.id === 'rx-reviewed-bismuth-oxychloride-dissolution')!
    const bismuthyl = record.products.find((term) => term.formula === 'BiO⁺')!
    expect(bismuthyl.nameZh).toContain('Ⅲ')
    const { atoms, charge } = parseFormula(bismuthyl.formula)
    expect(atoms).toMatchObject({ Bi: 1, O: 1 })
    expect(charge).toBe(1)
    // Bi + (−2) = +1, so bismuth remains +III; a +I label would be chemically wrong.
    expect(charge - (atoms.O ?? 0) * -2).toBe(3)
  })

  it('keeps distinct net equations against the reference and candidate catalogs, scenes, seeds and aliases', () => {
    const owned = new Set(reviewedSolubilityProductsAppendixJ.map(({ id }) => id))
    const catalog = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const keepPhase of [false, true]) {
      const signatures = new Set(reviewedSolubilityProductsAppendixJ.map((record) => compositionSignature(record, keepPhase, true)))
      expect(signatures.has(null)).toBe(false)
      expect(signatures.size).toBe(sourceRows.length)
      for (const record of catalog) {
        if (owned.has(record.id)) continue
        expect(signatures.has(compositionSignature(record, keepPhase, true)), record.id).toBe(false)
        const variants = (record.equationVariants ?? []).map((variant) => typeof variant === 'string' ? variant : variant.expression)
        for (const expression of [...variants, ...(record.aliases ?? [])]) {
          let parsed: ReactionSides
          try {
            parsed = parseVariant(expression)
          } catch {
            continue
          }
          expect(signatures.has(compositionSignature(parsed, keepPhase, true)), record.id + ' · ' + expression).toBe(false)
        }
      }
    }
  })

  it('ships every row as a reference record rather than an unverified candidate', () => {
    const references = new Set(referenceReactions.map(({ id }) => id))
    const candidates = new Set(candidateReactions.map(({ id }) => id))
    for (const { id } of reviewedSolubilityProductsAppendixJ) {
      expect(references.has(id), id).toBe(true)
      expect(candidates.has(id), id).toBe(false)
    }
  })
})
