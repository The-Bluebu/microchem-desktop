import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedMainGroup, supersededMainGroupSeeds } from './reviewed-main-group'
import { reactionSeeds } from './seeds'

function compositionSignature(reaction: ReactionSides) {
  const identify = (formula: string, coefficient: number): Term => {
    const { atoms, charge } = parseFormula(formula)
    return { formula, coefficient, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  }
  const normalize = ({ formula, coefficient, phase }: Term): Term[] => {
    if (formula === 'H₃O⁺') return [identify('H⁺', coefficient), identify('H₂O', coefficient)]
    if (phase === 'aq' || !phase) {
      if (formula === 'NaOH') return [identify('Na⁺', coefficient), identify('OH⁻', coefficient)]
      if (formula === 'NaHCO₃') return [identify('Na⁺', coefficient), identify('HCO₃⁻', coefficient)]
      if (formula === 'Ca(HCO₃)₂') return [identify('Ca²⁺', coefficient), identify('HCO₃⁻', 2 * coefficient)]
    }
    return [identify(formula, coefficient)]
  }
  const normalized = { reactants: reaction.reactants.flatMap(normalize), products: reaction.products.flatMap(normalize) }
  // Molecular shorthand can erase the whole distinction for a separately sourced association or phase change.
  const { issues } = validateReaction(normalized)
  if (issues.length === 1 && issues[0]?.code === 'no-net-change') return null
  return reactionSignature(normalized)
}

describe('source-reviewed main group transformations', () => {
  it('has source locators, conservation, phases, conditions and limits on all records', () => {
    expect(reviewedMainGroup).toHaveLength(21)
    for (const record of reviewedMainGroup) {
      expect(validateReaction(record).valid, record.id).toBe(true)
      expect(record.sources?.[0]).toMatchObject({ kind: 'textbook', locator: expect.stringMatching(/\S/),
        url: expect.stringMatching(/^https:\/\/openstax\.org\/books\/chemistry-2e\/pages\/.+/) })
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.phenomenon).toBeTruthy()
      expect(record.conditions?.[0]).toBeTruthy()
      expect(record.limitations?.[0]).toBeTruthy()
      expect([...record.reactants, ...record.products].every(({ nameZh, phase }) => nameZh && phase)).toBe(true)
      for (const variant of record.equationVariants ?? []) {
        const parsed = parseEquation(typeof variant === 'string' ? variant : variant.expression)
        const identify = (term: typeof parsed.reactants[number]) => ({ ...term, speciesId: term.formula })
        expect(compositionSignature(record)).toBe(compositionSignature({
          reactants: parsed.reactants.map(identify), products: parsed.products.map(identify),
        }))
      }
    }
  })

  it('finds only explicit annex matches after ignoring direction, omitted phases and molecular shorthand', () => {
    const signatures = new Set(reviewedMainGroup.map(compositionSignature))
    const ids = new Set(reviewedMainGroup.map(({ id }) => id))
    const reviewedCatalog = [...referenceReactions, ...playableScenes.map(({ reaction }) => reaction)]
    for (const original of reviewedMainGroup) {
      const entries = reviewedCatalog.filter(({ id }) => id === original.id)
      expect(entries, original.id).toHaveLength(1)
      expect(compositionSignature(entries[0]!), original.id).toBe(compositionSignature(original))
    }
    expect(signatures.size).toBe(reviewedMainGroup.length)
    expect(signatures.has(null)).toBe(false)
    expect(ids.size).toBe(reviewedMainGroup.length)
    for (const record of reviewedCatalog) {
      if (!ids.has(record.id)) expect(signatures.has(compositionSignature(record)), record.id).toBe(false)
    }
    const matchingSeeds = reactionSeeds.filter((record) => signatures.has(compositionSignature(record))).map(({ id }) => id)
    expect(new Set(matchingSeeds)).toEqual(supersededMainGroupSeeds)
    expect(supersededMainGroupSeeds).toEqual(new Set(['v3-seed-a-07', 'v3-seed-b-02', 'v3-seed-b-10', 'v3-seed-b-12', 'v3-seed-c-31']))
  })

  it('keeps selected potassium oxidation products and phosphorus oxyacids distinct', () => {
    const find = (suffix: string) => reviewedMainGroup.find(({ id }) => id === 'rx-reviewed-' + suffix)!
    expect(find('potassium-peroxide-formation').products[0]?.formula).toBe('K₂O₂')
    expect(find('potassium-superoxide-formation').products[0]?.formula).toBe('KO₂')
    expect(find('phosphorus-iii-oxide-hydration').products[0]?.formula).toBe('H₃PO₃')
    expect(find('phosphorus-v-oxide-hydration').products[0]?.formula).toBe('H₃PO₄')
  })
})
