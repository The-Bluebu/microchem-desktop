import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import {
  annexSourceFollowupExistingReferenceLinks, annexSourceFollowupLinks,
  reviewedAnnexSourceFollowup, supersededAnnexSourceFollowupCandidateIds,
} from './reviewed-annex-source-followup'
import { reactionSeeds } from './seeds'
import { tableFormationEnthalpy, tableReactionEnthalpy } from './standardEnthalpyReference'

function parseSides(expression: string): ReactionSides {
  const { reactants, products } = parseEquation(expression)
  return {
    reactants: reactants.map((term) => ({ ...term, speciesId: term.formula })),
    products: products.map((term) => ({ ...term, speciesId: term.formula })),
  }
}

function normalizedSignature(reaction: ReactionSides, keepPhase = false, ordered = false) {
  const label = (term: Term) => {
    const { atoms, charge } = parseFormula(term.formula)
    return {
      ...term, phase: keepPhase ? term.phase : undefined,
      speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]),
    }
  }
  const normalize = (term: Term): Term[] => term.formula === 'H₃O⁺' ? [
    label({ ...term, formula: 'H⁺', phase: 'aq' }),
    label({ ...term, formula: 'H₂O', phase: 'l' }),
  ] : [label(term)]
  const sides = { reactants: reaction.reactants.flatMap(normalize), products: reaction.products.flatMap(normalize) }
  const { issues } = validateReaction(sides)
  if (issues.length === 1 && issues[0]?.code === 'no-net-change') return null
  return reactionSignature(sides, ordered ? 'ordered' : 'either')
}

function scaledTerms(terms: readonly Term[], scale: number) {
  return terms.map((term) => ({ ...term, coefficient: term.coefficient * scale }))
}

function findReviewed(candidateId: string) {
  return reviewedAnnexSourceFollowup.find(({ id }) => id === annexSourceFollowupLinks.get(candidateId))!
}

describe('six source-verified annex promotions', () => {
  it('keeps the directed net and uses named species, complete phases, specific sources and independent teacher state', () => {
    expect([...supersededAnnexSourceFollowupCandidateIds].sort()).toEqual([
      'v3-seed-a-06', 'v3-seed-a-15', 'v3-seed-a-32', 'v3-seed-b-01', 'v3-seed-b-29', 'v3-seed-d-13',
    ])
    expect(new Set(reviewedAnnexSourceFollowup.map(({ id }) => id)).size).toBe(6)
    for (const [candidateId, replacementId] of annexSourceFollowupLinks) {
      const candidate = reactionSeeds.find(({ id }) => id === candidateId)!
      const record = findReviewed(candidateId)
      expect(record.id).toBe(replacementId)
      expect(normalizedSignature(record, false, true)).toBe(normalizedSignature(candidate, false, true))
      expect(validateReaction(record), replacementId).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
      expect([...record.reactants, ...record.products].every(({ phase, nameZh }) => Boolean(phase && nameZh))).toBe(true)
      expect(record.conditions?.[0]).toBeTruthy()
      expect(record.limitations?.[0]).toBeTruthy()
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.sources?.length).toBeGreaterThan(0)
      for (const source of record.sources ?? []) {
        expect(source.url).toMatch(/^https:\/\//)
        expect(source.locator).toMatch(/\S/)
      }
    }
  })

  it('finds no equivalent existing reaction or variant after normalizing direction, scale, hydronium and phase', () => {
    const claimedIds = new Set([...annexSourceFollowupLinks.keys(), ...annexSourceFollowupLinks.values()])
    const compared = [...candidateReactions, ...referenceReactions, ...playableScenes.map(({ reaction }) => reaction)]
      .filter(({ id }) => !claimedIds.has(id))

    for (const keepPhase of [false, true]) {
      const promotionSignatures = new Set(reviewedAnnexSourceFollowup.map((record) => normalizedSignature(record, keepPhase)))
      expect(promotionSignatures.size).toBe(6)
      expect(promotionSignatures.has(null)).toBe(false)
      for (const record of compared) {
        expect(promotionSignatures.has(normalizedSignature(record, keepPhase)), record.id).toBe(false)
        for (const variant of record.equationVariants ?? []) {
          const expression = typeof variant === 'string' ? variant : variant.expression
          let parsed: ReactionSides
          try {
            parsed = parseSides(expression)
          } catch {
            // Structural and polymer notation can describe an illustration rather than a parseable net equation.
            continue
          }
          if (validateReaction(parsed).valid) {
            expect(promotionSignatures.has(normalizedSignature(parsed, keepPhase)), record.id + ' · ' + expression).toBe(false)
          }
        }
      }
    }
  })

  it('reproduces both the table value per product and the standard enthalpy of each written equation', () => {
    const pairs = [
      ['v3-seed-a-06', -1676, -3352, 'Al2O3(s) −1676'],
      ['v3-seed-b-01', -414.2, -828.4, 'Na2O(s) −414.2'],
    ] as const
    for (const [candidateId, productEnthalpy, reactionEnthalpy, sourceRow] of pairs) {
      const record = findReviewed(candidateId)
      expect(record.products[0]).toMatchObject({ coefficient: 2, phase: 's' })
      expect(tableFormationEnthalpy(record.products[0]!)).toBe(productEnthalpy)
      expect(tableReactionEnthalpy(record)).toBe(reactionEnthalpy)
      expect(record.sources?.[0]?.locator).toContain(sourceRow)
      expect(record.phenomenon).toContain(String(reactionEnthalpy).replace('-', '−'))
      expect(record.limitations?.[1]).toContain('速率没有建模')
    }
  })

  it('reproduces the sourced compositions by adding the phase and protonation rows or combining the half-reactions', () => {
    const carbonate = findReviewed('v3-seed-a-15')
    const witherite = findReviewed('v3-seed-a-32')
    const iron = findReviewed('v3-seed-b-29')
    const fluoride = findReviewed('v3-seed-d-13')
    const carbonateEquation = parseSides('CO₃²⁻(aq) + 2 H⁺(aq) ⇌ CO₂(aq) + H₂O(l)')
    expect(normalizedSignature(carbonate, true, true)).toBe(normalizedSignature(carbonateEquation, true, true))

    const dissolve = parseSides('BaCO₃(s) ⇌ Ba²⁺(aq) + CO₃²⁻(aq)')
    const combined = {
      reactants: [...dissolve.reactants, ...carbonateEquation.reactants],
      products: [...dissolve.products, ...carbonateEquation.products],
    }
    expect(normalizedSignature(witherite, true, true)).toBe(normalizedSignature(combined, true, true))
    expect(witherite.sources?.map(({ id }) => id)).toEqual([
      'usgs-phreeqc-v1-witherite-dissolution', 'usgs-phreeqc-v1-carbonate-carbon-dioxide',
    ])

    const ironHalf = parseSides('Fe²⁺(aq) ⇌ Fe³⁺(aq) + e⁻')
    const waterHalf = parseSides('2 H₂O(l) ⇌ O₂(aq) + 4 H⁺(aq) + 4 e⁻')
    const halves = {
      reactants: [...scaledTerms(ironHalf.reactants, 4), ...waterHalf.products],
      products: [...scaledTerms(ironHalf.products, 4), ...waterHalf.reactants],
    }
    expect(normalizedSignature(iron, true, true)).toBe(normalizedSignature(halves, true, true))
    expect(iron.reactants.find(({ formula }) => formula === 'O₂')).toMatchObject({ phase: 'aq' })
    expect(iron.products.some(({ formula }) => formula === 'e⁻')).toBe(false)
    expect(fluoride.conditions?.[0]).toContain('6.4×10⁻⁴')
    expect(fluoride.products).toMatchObject([{ formula: 'H₃O⁺', phase: 'aq' }, { formula: 'F⁻', phase: 'aq' }])
  })

  it('identifies the two Jiangsu seed duplicates separately from the six promotions', () => {
    for (const [seedId, referenceId] of Object.entries(annexSourceFollowupExistingReferenceLinks)) {
      const seed = reactionSeeds.find(({ id }) => id === seedId)!
      const reference = referenceReactions.find(({ id }) => id === referenceId)!
      expect(normalizedSignature(seed, false, true)).toBe(normalizedSignature(reference, false, true))
      expect(normalizedSignature(seed, true, true)).not.toBe(normalizedSignature(reference, true, true))
      expect(supersededAnnexSourceFollowupCandidateIds.has(seedId)).toBe(false)
    }
    expect(supersededAnnexSourceFollowupCandidateIds.has('v3-seed-a-29')).toBe(false)
  })
})
