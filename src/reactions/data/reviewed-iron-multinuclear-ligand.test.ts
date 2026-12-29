import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { reviewedIronMultinuclearLigand } from './reviewed-iron-multinuclear-ligand'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reactionSeeds } from './seeds'

const source = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'

const sourceRows = [
  ['iron-iii-trinuclear-hydrolysis', '3 Fe+3 + 4 H2O = Fe3(OH)4+5 + 4 H+', '−6.3'],
  ['iron-ii-bisulfide-formation', 'Fe+2 + 2HS- = Fe(HS)2', '8.95'],
  ['iron-ii-trisulfide-formation', 'Fe+2 + 3HS- = Fe(HS)3-', '10.987'],
  ['iron-ii-hydrogen-phosphate-pairing', 'Fe+2 + HPO4-2 = FeHPO4', '3.6'],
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

describe('iron multinuclear hydrolysis and ligand pairing rows', () => {
  it('keeps the original direction, aqueous phases and tabulated cumulative constants', () => {
    expect(reviewedIronMultinuclearLigand).toHaveLength(sourceRows.length)
    expect(new Set(reviewedIronMultinuclearLigand.map(({ id }) => id)).size).toBe(sourceRows.length)

    for (const [id, raw, logK] of sourceRows) {
      const record = reviewedIronMultinuclearLigand.find((item) => item.id === 'rx-reviewed-' + id)!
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

  it('releases fewer protons per iron in the trinuclear species than a second hydrolysis step would', () => {
    const record = reviewedIronMultinuclearLigand.find((item) => item.id === 'rx-reviewed-iron-iii-trinuclear-hydrolysis')!
    const iron = record.reactants.find((term) => term.formula === 'Fe³⁺')!
    const cluster = record.products.find((term) => term.formula === '[Fe₃(OH)₄]⁵⁺')!
    const protons = record.products.find((term) => term.formula === 'H⁺')!
    const water = record.reactants.find((term) => term.formula === 'H₂O')!
    expect(iron.coefficient).toBe(3)
    expect(cluster.coefficient).toBe(1)
    expect(protons.coefficient).toBe(water.coefficient)
    expect(protons.coefficient / iron.coefficient).toBeLessThan(2)
    const { atoms, charge } = parseFormula(cluster.formula)
    expect(atoms).toMatchObject({ Fe: 3, O: 4, H: 4 })
    expect(charge).toBe(5)
  })

  it('matches each bisulfide or phosphate ligand count to the written stoichiometry', () => {
    for (const [id] of sourceRows) {
      const record = reviewedIronMultinuclearLigand.find((item) => item.id === 'rx-reviewed-' + id)!
      const iron = record.reactants.find((term) => term.formula === 'Fe²⁺')
      if (iron) {
        const ligandCount = (formula: string) => record.reactants
          .filter((term) => term.formula === formula)
          .reduce((sum, term) => sum + term.coefficient, 0)
        const complex = record.products.find((term) => term.formula.includes('Fe') && term.formula !== 'Fe²⁺')!
        const { atoms } = parseFormula(complex.formula)
        if (atoms.S) expect(atoms.S, id).toBe(ligandCount('HS⁻'))
        if (atoms.P) expect(atoms.P, id).toBe(ligandCount('HPO₄²⁻'))
        expect(complex.coefficient, id).toBe(1)
      }
    }
  })

  it('keeps distinct net equations against the reference and candidate catalogs, scenes, seeds and aliases', () => {
    const owned = new Set(reviewedIronMultinuclearLigand.map(({ id }) => id))
    const catalog = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const keepPhase of [false, true]) {
      const signatures = new Set(reviewedIronMultinuclearLigand.map((record) => compositionSignature(record, keepPhase, true)))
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
    for (const { id } of reviewedIronMultinuclearLigand) {
      expect(references.has(id), id).toBe(true)
      expect(candidates.has(id), id).toBe(false)
    }
  })
})