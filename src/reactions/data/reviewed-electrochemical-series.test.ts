import { describe, expect, it } from 'vitest'
import { parseEquation, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedElectrochemicalSeries, supersededElectrochemicalSeeds } from './reviewed-electrochemical-series'
import { reactionSeeds } from './seeds'

function comparableFormula(term: Pick<Term, 'formula' | 'coefficient'>): Term[] {
  const { formula, coefficient } = term
  const symbol = (formula: string, multiplier = 1) => ({ speciesId: formula, formula, coefficient: multiplier * coefficient })
  if (formula === 'H₃O⁺') return [symbol('H⁺'), symbol('H₂O')]
  if (formula === 'HSO₄⁻') return [symbol('H⁺'), symbol('SO₄²⁻')]
  if (formula === 'H₂SO₄') return [symbol('H⁺', 2), symbol('SO₄²⁻')]
  return [symbol(formula)]
}

function classroomSignature(reaction: ReactionSides, direction: 'either' | 'ordered' = 'either') {
  const simplified = {
    reactants: reaction.reactants.flatMap(comparableFormula),
    products: reaction.products.flatMap(comparableFormula),
  }
  if (validateReaction(simplified).issues.some(({ code }) => code === 'no-net-change')) return null
  return reactionSignature(simplified, direction)
}

function parseVariant(expression: string) {
  const { reactants, products } = parseEquation(expression)
  const name = (item: typeof reactants[number]) => ({ ...item, speciesId: item.formula })
  return { reactants: reactants.map(name), products: products.map(name) }
}

function record(suffix: string) {
  return reviewedElectrochemicalSeries.find(({ id }) => id === 'rx-reviewed-' + suffix)!
}

describe('independently source-reviewed redox and electrochemical data', () => {
  it('conserves atoms and charge including all retained equation variants', () => {
    expect(reviewedElectrochemicalSeries).toHaveLength(16)
    let halfCount = 0
    for (const item of reviewedElectrochemicalSeries) {
      expect(validateReaction(item).valid, item.id).toBe(true)
      expect(item.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(item.sources?.[0]?.url).toMatch(/^https:\/\//)
      expect(item.sources?.[0]?.locator).toBeTruthy()
      expect(item.conditions?.length).toBeGreaterThan(0)
      expect(item.limitations?.length).toBeGreaterThan(0)
      expect(item.scope).toBeTruthy()
      const terms = [...item.reactants, ...item.products]
      expect(terms.every(({ speciesId, phase }) => speciesId === 'electron' ? phase === undefined : Boolean(phase)), item.id).toBe(true)
      if (terms.some(({ speciesId }) => speciesId === 'electron')) {
        halfCount += 1
        expect(item.equationVariants?.some((variant) =>
          typeof variant !== 'string' && variant.kind === 'net-ionic' && variant.titleZh?.includes('完整'))).toBe(true)
        expect(item.conditions?.[0]).toMatch(/酸性水相|碱性锌锰/)
      }
      for (const variant of item.equationVariants ?? []) {
        const expression = typeof variant === 'string' ? variant : variant.expression
        expect(validateReaction(parseVariant(expression)).valid, expression).toBe(true)
      }
    }
    expect(halfCount).toBe(4)
  })

  it('avoids duplicates even when phases were omitted or acid conventions differ and links ten exact seeds', () => {
    const incoming = new Set(reviewedElectrochemicalSeries.map((item) => classroomSignature(item)))
    expect(incoming.has(null)).toBe(false)
    expect(incoming.size).toBe(reviewedElectrochemicalSeries.length)
    const ownIds = new Set(reviewedElectrochemicalSeries.map(({ id }) => id))
    const canonical = [...referenceReactions, ...playableScenes.map(({ reaction }) => reaction)]
    for (const source of reviewedElectrochemicalSeries) {
      const matches = canonical.filter(({ id }) => id === source.id)
      expect(matches, source.id).toHaveLength(1)
      const [canonicalRecord] = matches
      if (!canonicalRecord) throw new Error('Missing canonical reaction: ' + source.id)
      expect(classroomSignature(canonicalRecord), source.id).toBe(classroomSignature(source))
      expect(canonicalRecord.reviewState, source.id).toEqual(source.reviewState)
      expect(canonicalRecord.sources, source.id).toEqual(source.sources)
    }
    for (const item of canonical.filter(({ id }) => !ownIds.has(id))) {
      expect(incoming.has(classroomSignature(item)), item.id).toBe(false)
    }
    const seeds = reactionSeeds.filter(({ id }) => supersededElectrochemicalSeeds.has(id))
    expect(seeds).toHaveLength(10)
    for (const seed of seeds) expect(incoming.has(classroomSignature(seed)), seed.id).toBe(true)
  })

  it('cancels electron and medium bookkeeping when the cathode and anode are recombined', () => {
    const leadAnode = record('lead-acid-battery-anode')
    const leadCathode = record('lead-acid-battery-cathode')
    const alkalineAnode = record('alkaline-zinc-anode')
    const alkalineCathode = record('alkaline-manganese-cathode')
    const doubled = (terms: readonly Term[]) => terms.map((term) => ({ ...term, coefficient: 2 * term.coefficient }))
    expect(classroomSignature({
      reactants: [...leadAnode.reactants, ...leadCathode.reactants],
      products: [...leadAnode.products, ...leadCathode.products],
    }, 'ordered')).toBe(classroomSignature(record('lead-acid-battery-net'), 'ordered'))
    expect(classroomSignature({
      reactants: [...alkalineAnode.reactants, ...doubled(alkalineCathode.reactants)],
      products: [...alkalineAnode.products, ...doubled(alkalineCathode.products)],
    }, 'ordered')).toBe(classroomSignature(record('alkaline-zinc-manganese-net'), 'ordered'))
  })

  it('rejects the original brief’s four-Fe alternative for acidic permanganate', () => {
    const corrected = record('permanganate-iron-ii-acid')
    const changed = { ...corrected, reactants: corrected.reactants.map((term) => term.speciesId === 'ferrous'
      ? { ...term, coefficient: 4 } : term) }
    expect(validateReaction(changed)).toMatchObject({ valid: false, atoms: { Fe: 1 }, charge: 2 })
  })
})
