import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedAqueousEquilibria } from './reviewed-aqueous-equilibria'
import { reactionSeeds } from './seeds'

function formulaSignature(reaction: ReactionSides, keepPhase = true) {
  function normalize(term: Term): Term[] {
    const part = (formula: string, phase: Term['phase']): Term => {
      const { atoms, charge } = parseFormula(formula)
      const speciesId = JSON.stringify([Object.entries(atoms).sort(), charge])
      return { formula, speciesId, coefficient: term.coefficient, phase: keepPhase ? phase : undefined }
    }
    if (term.formula === 'H₃O⁺') return [part('H⁺', 'aq'), part('H₂O', 'l')]
    return [part(term.formula, term.phase)]
  }
  const normalized = { reactants: reaction.reactants.flatMap(normalize), products: reaction.products.flatMap(normalize) }
  if (validateReaction(normalized).issues.some(({ code }) => code === 'no-net-change')) return null
  return reactionSignature(normalized)
}

function id(suffix: string) {
  return reviewedAqueousEquilibria.find(({ id }) => id === 'rx-reviewed-' + suffix)!
}

describe('sourced aqueous species and pure phases at 25 °C', () => {
  it('registers 23 individually located reactions with complete phases, units and validation', () => {
    expect(reviewedAqueousEquilibria).toHaveLength(23)
    const categories = { solid: 0, aqueous: 0 }
    for (const record of reviewedAqueousEquilibria) {
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.conditions?.join('')).toContain('25 °C')
      expect(record.conditions?.join('')).toMatch(/Ksp|log K/)
      expect(record.sources?.[0]?.url).toMatch(/^https:\/\//)
      expect(record.sources?.[0]?.locator).toBeTruthy()
      expect(record.limitations?.[0]?.trim()).toBeTruthy()
      expect(record.scope).toBe('advanced_reference')
      expect([...record.reactants, ...record.products].every(({ phase }) => Boolean(phase)), record.id).toBe(true)
      expect(validateReaction(record).valid, record.id).toBe(true)
      const category = record.reactants.some(({ phase }) => phase === 's') ? 'solid' : 'aqueous'
      categories[category] += 1
      for (const variant of record.equationVariants ?? []) {
        const expression = typeof variant === 'string' ? variant : variant.expression
        const parsed = parseEquation(expression)
        const name = (term: typeof parsed.reactants[number]) => ({ ...term, speciesId: term.formula })
        expect(validateReaction({ reactants: parsed.reactants.map(name), products: parsed.products.map(name) }).valid).toBe(true)
      }
    }
    expect(categories).toEqual({ solid: 14, aqueous: 9 })
  })

  it('does not duplicate a prior reviewed entry, a candidate, or another equivalent formula', () => {
    const incomingIds = new Set(reviewedAqueousEquilibria.map(({ id }) => id))
    expect(referenceReactions.filter(({ id }) => incomingIds.has(id))).toHaveLength(incomingIds.size)
    const incoming = new Set(reviewedAqueousEquilibria.map((record) => formulaSignature(record, false)))
    expect(incoming.has(null)).toBe(false)
    expect(incoming.size).toBe(reviewedAqueousEquilibria.length)
    const existing = [
      ...referenceReactions.filter(({ id }) => !incomingIds.has(id)),
      ...playableScenes.map(({ reaction }) => reaction), ...reactionSeeds,
    ]
    for (const record of existing) expect(incoming.has(formulaSignature(record, false)), record.id).toBe(false)
  })

  it('uses the higher-hydrate solid identities and distinctly keeps neutral ion pairs in water', () => {
    const lead = id('sp-lead-ii-chloride')
    const leadPair = id('lead-chloride-aqueous-complex')
    expect(lead.reactants[0]).toMatchObject({ phase: 's', formula: 'PbCl₂' })
    expect(leadPair.products[0]).toMatchObject({ phase: 'aq', formula: 'PbCl⁺' })
    expect(id('magnesium-sulfate-aqueous-pair').products[0]).toMatchObject({ phase: 'aq', formula: 'MgSO₄' })
    const barium = id('sp-barium-hydroxide-octahydrate')
    expect(barium.reactants[0]).toMatchObject({ phase: 's', formula: 'Ba(OH)₂·8H₂O' })
    expect(barium.products.find(({ speciesId }) => speciesId === 'water')).toMatchObject({ phase: 'l', coefficient: 8 })
    expect(id('epsilon-zinc-hydroxide-dissolution').conditions?.join('')).toMatch(/酸溶 log K 11\.50.*log Ksp −16\.50/)
  })
})
