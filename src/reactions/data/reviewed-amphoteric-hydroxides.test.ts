import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { reviewedAmphotericHydroxides } from './reviewed-amphoteric-hydroxides'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reactionSeeds } from './seeds'

const source = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'

const sourceRows = [
  ['zinc-ii-third-hydrolysis', 'Zn+2 + 3 H2O = Zn(OH)3- + 3 H+', '−28.400'],
  ['zinc-ii-fourth-hydrolysis', 'Zn+2 + 4 H2O = Zn(OH)4-2 + 4 H+', '−41.200'],
  ['copper-ii-third-hydrolysis', 'Cu+2 + 3 H2O = Cu(OH)3- + 3 H+', '−26.900'],
  ['copper-ii-fourth-hydrolysis', 'Cu+2 + 4 H2O = Cu(OH)4-2 + 4 H+', '−39.600'],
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

describe('amphoteric zinc and copper hydroxo complexes', () => {
  it('keeps the original direction, aqueous phases and tabulated cumulative constants', () => {
    expect(reviewedAmphotericHydroxides).toHaveLength(sourceRows.length)
    expect(new Set(reviewedAmphotericHydroxides.map(({ id }) => id)).size).toBe(sourceRows.length)

    for (const [id, raw, logK] of sourceRows) {
      const record = reviewedAmphotericHydroxides.find((item) => item.id === 'rx-reviewed-' + id)!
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
        expect(term.phase, id + ' · ' + term.formula).toBe(term.formula === 'H₂O' ? 'l' : 'aq')
        expect(term.speciesId, id + ' · ' + term.formula).toBeTruthy()
      }
    }
  })

  it('pairs each added hydroxide with one consumed water and one released proton', () => {
    for (const [id, , logK] of sourceRows) {
      const record = reviewedAmphotericHydroxides.find((item) => item.id === 'rx-reviewed-' + id)!
      const water = record.reactants.filter((term) => term.formula === 'H₂O').reduce((sum, term) => sum + term.coefficient, 0)
      const protons = record.products.filter((term) => term.formula === 'H⁺').reduce((sum, term) => sum + term.coefficient, 0)
      expect(water, id).toBeGreaterThanOrEqual(3)
      expect(protons, id).toBe(water)
      const hydroxo = record.products.find((term) => term.formula.includes('OH'))!
      expect(hydroxo.coefficient, id).toBe(1)
      // The tabulated cumulative constant must remain negative for these anionic hydroxo species.
      expect(Number(logK.replace('−', '-')), id).toBeLessThan(0)
    }
  })

  it('orders the cumulative constants so the fourth step is weaker than the third for each metal', () => {
    const value = (id: string) => {
      const record = reviewedAmphotericHydroxides.find((item) => item.id === 'rx-reviewed-' + id)!
      return Number(record.conditions![0]!.match(/log₁₀ K = (−?[\d.]+)/u)![1]!.replace('−', '-'))
    }
    expect(value('zinc-ii-third-hydrolysis')).toBeGreaterThan(value('zinc-ii-fourth-hydrolysis'))
    expect(value('copper-ii-third-hydrolysis')).toBeGreaterThan(value('copper-ii-fourth-hydrolysis'))
    expect(value('zinc-ii-third-hydrolysis')!).toBeLessThan(0)
    expect(value('copper-ii-third-hydrolysis')!).toBeLessThan(0)
  })

  it('keeps distinct net equations against the reference and candidate catalogs, scenes, seeds and aliases', () => {
    const owned = new Set(reviewedAmphotericHydroxides.map(({ id }) => id))
    const catalog = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const keepPhase of [false, true]) {
      const signatures = new Set(reviewedAmphotericHydroxides.map((record) => compositionSignature(record, keepPhase, true)))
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
    for (const { id } of reviewedAmphotericHydroxides) {
      expect(references.has(id), id).toBe(true)
      expect(candidates.has(id), id).toBe(false)
    }
  })
})