import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedMetalHydrolysisComplexes } from './reviewed-metal-hydrolysis-complexes'
import { reactionSeeds } from './seeds'

const source = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'

const sourceRows = [
  ['iron-iii-second-hydrolysis', 'Fe+3 + 2 H2O = Fe(OH)2+ + 2 H+', '−5.67'],
  ['iron-iii-fourth-hydrolysis', 'Fe+3 + 4 H2O = Fe(OH)4- + 4 H+', '−21.6'],
  ['iron-iii-trichloride-aqueous-formation', 'Fe+3 + 3 Cl- = FeCl3', '1.13'],
  ['iron-iii-fluoride-aqueous-formation', 'Fe+3 + F- = FeF+2', '6.2'],
  ['iron-iii-difluoride-aqueous-formation', 'Fe+3 + 2 F- = FeF2+', '10.8'],
  ['iron-iii-trifluoride-aqueous-formation', 'Fe+3 + 3 F- = FeF3', '14.0'],
  ['zinc-ii-first-hydrolysis', 'Zn+2 + H2O = ZnOH+ + H+', '−8.96'],
  ['iron-ii-fluoride-aqueous-formation', 'Fe+2 + F- = FeF+', '1.000'],
  ['hydrogen-difluoride-formation', 'H+ + 2 F- = HF2-', '3.760'],
  ['magnesium-carbonate-aqueous-pairing', 'Mg+2 + CO3-2 = MgCO3', '2.98'],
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

// Same normalized comparison used by the reference wave: tolerate omitted phases
// and rewrite hydroxide/hydronium so OH- and H3O+ forms cannot hide a duplicate.
function compositionSignature(record: ReactionSides, keepPhase: boolean, rebase: boolean) {
  const sides: [Term[], Term[]] = [[], []]
  for (const [index, terms] of [record.reactants, record.products].entries()) {
    for (const term of terms) {
      const { atoms, charge } = parseFormula(term.formula)
      const hydrogenOxygen = atoms.O === 1 && Object.keys(atoms).length === 2
      if (rebase && hydrogenOxygen && atoms.H === 1 && charge === -1) {
        const water = identify({ ...term, formula: 'H₂O', phase: 'l' }, keepPhase)
        const proton = identify({ ...term, formula: 'H⁺', phase: 'aq' }, keepPhase)
        sides[index]!.push(water)
        sides[1 - index]!.push(proton)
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

describe('metal hydrolysis and complexation rows from PHREEQC SOLUTION_SPECIES', () => {
  it('matches the original direction, phases, species composition and tabulated 25 °C log K', () => {
    expect(reviewedMetalHydrolysisComplexes).toHaveLength(sourceRows.length)
    expect(new Set(reviewedMetalHydrolysisComplexes.map(({ id }) => id)).size).toBe(sourceRows.length)

    for (const [id, raw, logK] of sourceRows) {
      const record = reviewedMetalHydrolysisComplexes.find((item) => item.id === 'rx-reviewed-' + id)!
      expect(record, id).toBeDefined()
      expect(record.sources?.[0]).toMatchObject({ url: source, kind: 'data' })
      expect(record.sources?.[0]?.locator).toContain(raw)
      expect(record.sources?.[0]?.locator).toContain('log₁₀ K = ' + logK)
      expect(record.conditions?.[0]).toContain(logK)
      expect(record.scope).toBe('advanced_reference')
      expect(record.modelKind).toBe('equilibrium')
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.reversible).toBe(true)
      expect(validateReaction(record), id).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })

      for (const term of [...record.reactants, ...record.products]) {
        const formula = term.formula
        const expectedPhase = formula === 'H₂O' ? 'l' : 'aq'
        expect(term.phase, id + ' · ' + formula).toBe(expectedPhase)
        expect(term.speciesId, id + ' · ' + formula).toBeTruthy()
        expect(term.nameZh, id + ' · ' + formula).toBeTruthy()
      }
    }
  })

  it('keeps the proton coefficient equal to the consumed water in each single-core hydrolysis step', () => {
    const hydrolysis = ['iron-iii-second-hydrolysis', 'iron-iii-fourth-hydrolysis', 'zinc-ii-first-hydrolysis']
    for (const id of hydrolysis) {
      const record = reviewedMetalHydrolysisComplexes.find((item) => item.id === 'rx-reviewed-' + id)!
      const water = record.reactants.filter((term) => term.formula === 'H₂O').reduce((sum, term) => sum + term.coefficient, 0)
      const protons = record.products.filter((term) => term.formula === 'H⁺').reduce((sum, term) => sum + term.coefficient, 0)
      expect(water, id).toBeGreaterThan(0)
      expect(protons, id).toBe(water)
      const hydroxoProducts = record.products.filter((term) => term.formula.includes('OH'))
      expect(hydroxoProducts, id).toHaveLength(1)
    }
  })

  it('keeps distinct net equations against the reference and candidate catalogs, scenes, seeds and aliases', () => {
    const owned = new Set(reviewedMetalHydrolysisComplexes.map(({ id }) => id))
    const catalog = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const keepPhase of [false, true]) {
      const signatures = new Set(reviewedMetalHydrolysisComplexes.map((record) => compositionSignature(record, keepPhase, true)))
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
    for (const { id } of reviewedMetalHydrolysisComplexes) {
      expect(references.has(id), id).toBe(true)
      expect(candidates.has(id), id).toBe(false)
    }
  })
})