import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import {
  reviewedVerifiedAnnexCandidates, supersededVerifiedAnnexCandidateIds, verifiedAnnexCandidateLinks,
} from './reviewed-verified-annex-candidates'
import { reactionSeeds } from './seeds'

function normalizedSignature(reaction: ReactionSides, keepPhase: boolean, ordered = false) {
  function identify(formula: string, coefficient: number, phase?: Term['phase']): Term {
    const { atoms, charge } = parseFormula(formula)
    return { formula, coefficient, phase: keepPhase ? phase : undefined, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  }
  const normalize = ({ formula, coefficient, phase }: Term) => {
    if (formula === 'H₃O⁺') return [identify('H⁺', coefficient, 'aq'), identify('H₂O', coefficient, 'l')]
    if (phase === 'aq' || !phase) {
      if (formula === 'NaOH') return [identify('Na⁺', coefficient, phase), identify('OH⁻', coefficient, phase)]
      if (formula === 'Na₂CO₃') return [identify('Na⁺', 2 * coefficient, phase), identify('CO₃²⁻', coefficient, phase)]
    }
    return [identify(formula, coefficient, phase)]
  }
  const sides = { reactants: reaction.reactants.flatMap(normalize), products: reaction.products.flatMap(normalize) }
  const { issues } = validateReaction(sides)
  if (issues.length === 1 && issues[0]?.code === 'no-net-change') return null
  return reactionSignature(sides, ordered ? 'ordered' : 'either')
}

function parseVariant(expression: string) {
  try {
    const parsed = parseEquation(expression)
    const label = (term: typeof parsed.reactants[number]) => ({ ...term, speciesId: term.formula })
    return { reactants: parsed.reactants.map(label), products: parsed.products.map(label) }
  } catch {
    return null
  }
}

describe('classroom annex candidate promotion', () => {
  it('retains a unique and directed replacement for each real candidate row', () => {
    expect(reviewedVerifiedAnnexCandidates).toHaveLength(13)
    expect(supersededVerifiedAnnexCandidateIds.size).toBe(13)
    expect(new Set(verifiedAnnexCandidateLinks.values()).size).toBe(13)
    for (const [candidateId, reviewedId] of verifiedAnnexCandidateLinks) {
      const candidate = reactionSeeds.find(({ id }) => id === candidateId)
      const reviewed = reviewedVerifiedAnnexCandidates.find(({ id }) => id === reviewedId)
      expect(candidate, candidateId).toBeDefined()
      expect(reviewed, reviewedId).toBeDefined()
      expect(candidateReactions.some(({ id }) => id === candidateId)).toBe(false)
      // A promoted row may be delivered either as a static reviewed record or as the
      // playable scene built from the same net equation (the library then drops the
      // static duplicate so the reaction is never counted twice).
      const asReference = referenceReactions.some(({ id }) => id === reviewedId)
      const asPlayable = playableScenes.some(({ reaction }) =>
        normalizedSignature(reaction, false, true) === normalizedSignature(reviewed!, false, true))
      expect(asReference || asPlayable, reviewedId).toBe(true)
      if (!candidate || !reviewed) continue
      expect(normalizedSignature(reviewed, false, true)).toBe(normalizedSignature(candidate, false, true))
      expect(validateReaction(reviewed), reviewedId).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
      expect([...reviewed.reactants, ...reviewed.products].every(({ phase, nameZh, speciesId }) =>
        phase && nameZh && !speciesId.startsWith('annex-formula:'))).toBe(true)
      expect(reviewed.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(reviewed.sources?.[0]).toMatchObject({ locator: expect.stringMatching(/\S/), url: expect.stringContaining('#') })
      expect(reviewed.conditions?.[0]).toBeTruthy()
      expect(reviewed.limitations?.[0]).toBeTruthy()
    }
  })

  it('has zero equivalent entries among the remaining annex, reviewed, or playable records', () => {
    const replacementIds = new Set(verifiedAnnexCandidateLinks.values())
    const oldRecords = [
      ...candidateReactions, ...referenceReactions, ...playableScenes.map(({ reaction }) => reaction),
    ].filter(({ id }) => !supersededVerifiedAnnexCandidateIds.has(id) && !replacementIds.has(id))
for (const keepPhase of [false, true]) {
      const promoted = new Set(reviewedVerifiedAnnexCandidates.map((record) => normalizedSignature(record, keepPhase)))
      expect(promoted.size).toBe(13)
      expect(promoted.has(null)).toBe(false)
      // The playable scene that carries a promoted net equation is that row's
      // replacement, not a second copy of it.
      const playableReplacements = new Set(playableScenes
        .filter(({ reaction }) => promoted.has(normalizedSignature(reaction, keepPhase)))
        .map(({ reaction }) => reaction.id))
      for (const record of oldRecords) {
        if (playableReplacements.has(record.id)) continue
        expect(promoted.has(normalizedSignature(record, keepPhase)), record.id).toBe(false)
        for (const variant of record.equationVariants ?? []) {
          const expression = typeof variant === 'string' ? variant : variant.expression
          const parsed = parseVariant(expression)
          if (parsed && validateReaction(parsed).valid) {
            expect(promoted.has(normalizedSignature(parsed, keepPhase)), record.id + ' · ' + expression).toBe(false)
          }
        }
      }
    }
  })

  it('distinguishes a liquid slag, aqueous ethanol, and two independently sourced silver equilibria', () => {
    const reviewed = (suffix: string) => reviewedVerifiedAnnexCandidates.find(({ id }) => id === 'rx-reviewed-' + suffix)!
    expect(reviewed('calcium-oxide-silica-slag-balance').products).toMatchObject([{ formula: 'CaSiO₃', phase: 'l' }])
    expect(reviewed('glucose-ethanol-fermentation-balance').products).toMatchObject([
      { speciesId: 'ethanol', phase: 'aq', coefficient: 2 }, { speciesId: 'carbon-dioxide', phase: 'g', coefficient: 2 },
    ])
    const silver = reviewed('silver-chloride-ammonia-coupled-dissolution')
    expect(silver.reversible).toBe(true)
    expect(silver.sources?.map(({ url }) => url?.split('#')[1])).toEqual(['fs-idm70908128', 'fs-idm30882864'])
  })
})
