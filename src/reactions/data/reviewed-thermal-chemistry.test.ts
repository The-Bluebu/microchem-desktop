import { describe, expect, it } from 'vitest'
import { parseFormula, reactionSignature, validateReaction, type ReactionRecord, type Term } from '../core'
import { playableScenes } from './playable-scenes'
import { reviewedAcidDissociations } from './reviewed-acid-dissociations'
import { reviewedNetwork } from './reviewed-network'
import { reviewedSolubility } from './reviewed-solubility'
import { reviewedSupplement } from './reviewed-supplement'
import { reviewedThermalChemistry, supersededThermalSeeds } from './reviewed-thermal-chemistry'
import { reactionSeeds } from './seeds'

// The six annex forms omit phases. Compare the balanced chemistry as well
// as the public records' more specific species identity.
function compositionSignature(reaction: ReactionRecord) {
  function identify(term: Term): Term {
    const { atoms, charge } = parseFormula(term.formula)
    const formulaKey = Object.entries(atoms).sort(([left], [right]) => left.localeCompare(right))
      .map(([element, count]) => element + count).join('')
    return { ...term, speciesId: formulaKey + '/' + charge, phase: undefined }
  }
  const sides = [reaction.reactants.map(identify), reaction.products.map(identify)] as const
  const forward = reactionSignature({ reactants: sides[0], products: sides[1] })
  const reverse = reactionSignature({ reactants: sides[1], products: sides[0] })
  return forward < reverse ? forward : reverse
}

describe('来源复核的热化学反应', () => {
  it('requires a located source, known phases, and an atom- and charge-balanced equation for every record', () => {
    expect(reviewedThermalChemistry).toHaveLength(10)
    for (const record of reviewedThermalChemistry) {
      expect(validateReaction(record)).toMatchObject({ valid: true, complete: true, charge: 0 })
      expect([...record.reactants, ...record.products].every(({ phase }) => Boolean(phase))).toBe(true)
      expect(record.sources?.every(({ url, locator }) => Boolean(url && locator))).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
    }
  })

  it('matches each retired annex candidate and introduces no duplicates against the existing library', () => {
    const reviewed = [...playableScenes.map(({ reaction }) => reaction), ...reviewedSupplement,
      ...reviewedSolubility, ...reviewedNetwork, ...reviewedAcidDissociations]
    const thermalById = new Map(reviewedThermalChemistry.map((record) => [record.id, record]))
    const otherReviewed = new Set<string>()
    for (const record of reviewed) {
      const same = thermalById.get(record.id)
      if (same) {
        expect(reactionSignature(record)).toBe(reactionSignature(same))
        expect(record.sources).toEqual(same.sources)
      } else {
        otherReviewed.add(compositionSignature(record))
      }
    }
    const thermalSignatures = new Set(reviewedThermalChemistry.map(compositionSignature))
    expect(thermalSignatures.size).toBe(reviewedThermalChemistry.length)
    for (const signature of thermalSignatures) expect(otherReviewed.has(signature)).toBe(false)

    const seedMatches = reactionSeeds.filter((seed) => thermalSignatures.has(compositionSignature(seed)))
    expect(seedMatches.map(({ id }) => id).sort()).toEqual([...supersededThermalSeeds].sort())
    expect(supersededThermalSeeds.size).toBe(6)
  })

  it('binds numerical claims to their states and the actual source', () => {
    const coOxidation = reviewedThermalChemistry.find(({ id }) => id.endsWith('co-complete-oxidation'))
    expect(coOxidation?.conditions?.[0]).toContain('298.15 K')
    expect(coOxidation?.sources?.filter(({ kind }) => kind === 'data')).toHaveLength(2)
    expect(coOxidation?.phenomenon).toContain('−565.96 kJ')
    const ethanol = reviewedThermalChemistry.find(({ id }) => id.endsWith('ethanol-complete-combustion'))
    expect(ethanol?.phenomenon).toContain('25 °C、1 atm')
    expect(ethanol?.products.find(({ speciesId }) => speciesId === 'water')?.phase).toBe('l')
  })
})
