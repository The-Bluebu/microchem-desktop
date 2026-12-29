import { describe, expect, it } from 'vitest'
import { parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedFormationConstantsAppendixK } from './reviewed-formation-constants-appendix-k'
import { reactionSeeds } from './seeds'

const appendixK = 'https://openstax.org/books/chemistry-2e/pages/k-formation-constants-for-complex-ions'

const expected = [
  ['tetraamminecadmium-formation', 'Cd²⁺', '1.3 × 10⁷'],
  ['tetracyanocadmate-formation', 'Cd²⁺', '3 × 10¹⁸'],
  ['dicyanocuprate-i-formation', 'Cu⁺', '1.0 × 10¹⁶'],
  ['tetracyanocuprate-ii-formation', 'Cu²⁺', '1.0 × 10²⁵'],
  ['hexacyanoferrate-ii-formation', 'Fe²⁺', '1.5 × 10³⁵'],
  ['hexacyanoferrate-iii-formation', 'Fe³⁺', '2 × 10⁴³'],
  ['hexathiocyanatoferrate-iii-formation', 'Fe³⁺', '3.2 × 10³'],
  ['tetrachloromercurate-formation', 'Hg²⁺', '1.1 × 10¹⁶'],
  ['dicyanoargentate-formation', 'Ag⁺', '1 × 10²¹'],
  ['tetracyanozincate-formation', 'Zn²⁺', '2.1 × 10¹⁹'],
  ['tetrathiocyanatoargentate-formation', 'Ag⁺', '1.2 × 10¹⁰'],
  ['tetrachloroplatinate-formation', 'Pt²⁺', '1 × 10¹⁶'],
] as const

function identify(term: Omit<Term, 'speciesId'>, keepPhase: boolean): Term {
  const { atoms, charge } = parseFormula(term.formula)
  return { ...term, phase: keepPhase ? term.phase : undefined, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
}

// Same normalization as the earlier reviewed waves: tolerate missing phases and
// rewrite OH-/H3O+ so an equivalent formulation cannot hide a duplicate.
function compositionSignature(record: ReactionSides, keepPhase: boolean) {
  const sides: [Term[], Term[]] = [[], []]
  for (const [index, terms] of [record.reactants, record.products].entries()) {
    for (const term of terms) {
      const { atoms, charge } = parseFormula(term.formula)
      const hydrogenOxygen = atoms.O === 1 && Object.keys(atoms).length === 2
      if (hydrogenOxygen && atoms.H === 1 && charge === -1) {
        sides[index]!.push(identify({ ...term, formula: 'H₂O', phase: 'l' }, keepPhase))
        sides[1 - index]!.push(identify({ ...term, formula: 'H⁺', phase: 'aq' }, keepPhase))
      } else if (hydrogenOxygen && atoms.H === 3 && charge === 1) {
        sides[index]!.push(identify({ ...term, formula: 'H₂O', phase: 'l' }, keepPhase), identify({ ...term, formula: 'H⁺', phase: 'aq' }, keepPhase))
      } else sides[index]!.push(identify(term, keepPhase))
    }
  }
  const normalized = { reactants: sides[0], products: sides[1] }
  return validateReaction(normalized).valid ? reactionSignature(normalized, 'ordered') : null
}

describe('OpenStax Appendix K formation constants', () => {
  it('keeps the twelve rows that are not already in the catalogue', () => {
    expect(reviewedFormationConstantsAppendixK).toHaveLength(12)
    expect(reviewedFormationConstantsAppendixK.map(({ id }) => id)).toEqual(expected.map(([id]) => 'rx-reviewed-' + id))
  })

  it('keeps every equation balanced with unchanged metal oxidation states', () => {
    for (const record of reviewedFormationConstantsAppendixK) {
      const validity = validateReaction(record)
      expect(validity.valid, record.id + ' ' + JSON.stringify(validity)).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.sources?.[0]?.url).toBe(appendixK)
      const metal = record.reactants.find((term) => !term.formula.startsWith('NH₃') && !['CN⁻', 'Cl⁻', 'SCN⁻'].includes(term.formula))
      expect(metal, record.id).toBeTruthy()
      // The free metal ion carries the positive charge that the complex keeps in reduced form.
      expect(parseFormula(metal!.formula).charge).toBeGreaterThan(0)
      const ligand = record.reactants.find((term) => term !== metal)!
      expect(record.reactants.find((term) => term === ligand)!.coefficient).toBeGreaterThan(1)
    }
  })

  it('matches each Kf and locator to the published row', () => {
    for (const [id, metalFormula, kf] of expected) {
      const record = reviewedFormationConstantsAppendixK.find(({ id: value }) => value === 'rx-reviewed-' + id)!
      expect(record.reactants[0]?.formula).toBe(metalFormula)
      expect(record.sources?.[0]?.locator).toContain(metalFormula)
      expect(record.sources?.[0]?.locator).toContain('Kf = ' + kf)
    }
  })

  it('has no duplicate net equation anywhere in the catalogue', () => {
    const catalogue = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const record of reviewedFormationConstantsAppendixK) {
      for (const keepPhase of [false, true]) {
        const signature = compositionSignature(record, keepPhase)
        expect(signature).toBeTruthy()
        const collisions = catalogue.filter((other) => other.id !== record.id && compositionSignature(other, keepPhase) === signature)
        expect(collisions.map(({ id }) => id), record.id).toEqual([])
        const siblings = reviewedFormationConstantsAppendixK.filter((other) => other.id !== record.id
          && compositionSignature(other, keepPhase) === signature)
        expect(siblings.map(({ id }) => id), record.id).toEqual([])
      }
    }
  })
})