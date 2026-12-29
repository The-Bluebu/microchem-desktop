import { describe, expect, it } from 'vitest'
import { parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedOrganicStructure, supersededOrganicStructureSeeds } from './reviewed-organic-structure'
import { reactionSeeds } from './seeds'

function compositionSignature(reaction: ReactionSides) {
  const normalize = (term: Term) => {
    const { atoms, charge } = parseFormula(term.formula)
    return { ...term, phase: undefined, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  }
  return reactionSignature({ reactants: reaction.reactants.map(normalize), products: reaction.products.map(normalize) })
}

describe('source-reviewed organic net structure changes', () => {
  it('enters the library with distinct conserved reactions and the exact annex overlaps removed', () => {
    expect(reviewedOrganicStructure).toHaveLength(14)
    const knownIds = new Set(reviewedOrganicStructure.map(({ id }) => id))
    const signatures = new Set(reviewedOrganicStructure.map(compositionSignature))
    expect(signatures.size).toBe(knownIds.size)
    const reviewedCatalog = [...referenceReactions, ...playableScenes.map(({ reaction }) => reaction)]
    for (const original of reviewedOrganicStructure) {
      const entries = reviewedCatalog.filter(({ id }) => id === original.id)
      expect(entries, original.id).toHaveLength(1)
      expect(compositionSignature(entries[0]!), original.id).toBe(compositionSignature(original))
    }
    for (const record of [...reviewedCatalog, ...candidateReactions]) {
      if (!knownIds.has(record.id)) expect(signatures.has(compositionSignature(record)), record.id).toBe(false)
    }
    for (const seed of reactionSeeds.filter(({ id }) => supersededOrganicStructureSeeds.has(id))) {
      expect(signatures.has(compositionSignature(seed)), seed.id).toBe(true)
    }
    for (const { id } of candidateReactions) expect(supersededOrganicStructureSeeds.has(id)).toBe(false)
  })

  it('cites each structural example, flags unknown phases and conserves atoms and charge', () => {
    for (const record of reviewedOrganicStructure) {
      expect(validateReaction(record).valid, record.id).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.sources?.[0]?.url).toMatch(/^https:\/\/openstax\.org\//)
      expect(record.sources?.[0]?.locator).toBeTruthy()
      expect(record.phenomenon).toBeTruthy()
      const terms = [...record.reactants, ...record.products]
      expect(terms.every(({ smiles, displayFormula }) => Boolean(smiles && displayFormula))).toBe(true)
      if (terms.some(({ phase }) => !phase)) expect(record.limitations?.join('')).toContain('物态依赖具体反应环境')
    }
  })

  it('distinguishes structural isomers, stereochemistry and the actual elimination medium', () => {
    const record = (suffix: string) => reviewedOrganicStructure.find(({ id }) => id === 'rx-reviewed-' + suffix)!
    const sucrose = record('sucrose-hydrolysis-distinct-sugars').products
    expect(sucrose.map(({ speciesId, formula }) => [speciesId, formula])).toEqual([['glucose', 'C₆H₁₂O₆'], ['fructose', 'C₆H₁₂O₆']])
    expect(sucrose[0]?.smiles).not.toBe(sucrose[1]?.smiles)
    expect(record('oxirane-hydrolysis').reactants[0]).toMatchObject({ formula: 'C₂H₄O', smiles: 'C1CO1' })
    expect(record('ethanal-aldol-condensation').reactants[0]).toMatchObject({ formula: 'C₂H₄O', smiles: 'CC=O' })
    const inversion = record('sn2-bromobutane-inversion')
    expect(inversion.reactants[0]?.smiles).toContain('[C@H]')
    expect(inversion.products[0]?.smiles).toContain('[C@@H]')
    const elimination = record('e2-bromobutane-but-2-ene')
    expect(elimination.reactants.some(({ speciesId }) => speciesId === 'ethoxide')).toBe(true)
    expect(elimination.products.some(({ speciesId }) => speciesId === 'ethanol')).toBe(true)
  })
})
