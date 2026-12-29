import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reactionSeeds } from './seeds'
import { reviewedStandardPotentialsAppendixL } from './reviewed-standard-potentials-appendix-l'

const appendixL = 'https://openstax.org/books/chemistry-2e/pages/l-standard-electrode-half-cell-potentials'

const followup = [
  ['gold-i', '+1.692', 1],
  ['cerium-iv-iii', '+1.61', 1],
  ['chromium-iii-metal', '−0.744', 3],
  ['chromium-iii-ii', '−0.407', 1],
  ['chromium-ii-metal', '−0.913', 2],
  ['gallium', '−0.549', 3],
  ['indium', '−0.3382', 3],
  ['palladium', '+0.987', 2],
  ['manganese-metal', '−1.185', 2],
  ['strontium', '−2.89', 2],
  ['rubidium', '−2.98', 1],
  ['titanium-ii', '−1.630', 2],
  ['vanadium-ii', '−1.19', 2],
  ['beryllium', '−1.847', 2],
  ['cerium-iii-metal', '−2.483', 3],
  ['lanthanum', '−2.52', 3],
  ['neodymium', '−2.323', 3],
  ['samarium', '−2.304', 3],
  ['gadolinium', '−2.279', 3],
  ['lutetium', '−2.28', 3],
  ['scandium', '−2.09', 3],
  ['yttrium', '−2.37', 3],
  ['zirconium', '−1.539', 4],
  ['hafnium', '−1.55', 4],
  ['silicate-metal', '−1.697', 4],
  ['tellurium-oxide', '+0.593', 4],
  ['iodine', '+0.5355', 2],
  ['tetraamminezinc', '−1.04', 2],
  ['mercuric-mercurous', '+0.92', 2],
  ['mercurous-metal', '+0.7973', 2],
  ['calomel', '+0.26808', 2],
  ['lead-metal', '−0.1262', 2],
  ['nitrate-nitrous-acid', '+0.92', 2],
] as const

function compositionSignature(record: ReactionSides) {
  const normalise = (terms: ReactionSides['reactants']) => terms.map((term) => {
    const { atoms, charge } = parseFormula(term.formula)
    return { ...term, phase: undefined, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  })
  return reactionSignature({ reactants: normalise(record.reactants), products: normalise(record.products) })
}

describe('OpenStax Appendix L standard reduction potentials', () => {
  it('keeps all fifty-one half-reactions in the source-reviewed catalogue', () => {
    expect(reviewedStandardPotentialsAppendixL).toHaveLength(51)
    const ids = reviewedStandardPotentialsAppendixL.map(({ id }) => id)
    expect(new Set(ids).size).toBe(ids.length)
    const referenced = new Set(referenceReactions.map(({ id }) => id))
    for (const id of ids) expect(referenced.has(id), id).toBe(true)
    const candidates = new Set(candidateReactions.map(({ id }) => id))
    for (const id of ids) expect(candidates.has(id), id).toBe(false)
  })

  it('keeps every half-reaction balanced, charged and cited to Appendix L', () => {
    for (const record of reviewedStandardPotentialsAppendixL) {
      const validity = validateReaction(record)
      expect(validity.valid, record.id + ' ' + JSON.stringify(validity)).toBe(true)
      expect(validity.complete, record.id).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.sources?.[0]?.url).toBe(appendixL)
      expect(record.sources?.[0]?.locator).toContain('E°')
      expect(record.reactants.some(({ formula }) => formula === 'e⁻'), record.id).toBe(true)
      expect(record.products.some(({ formula }) => formula === 'e⁻'), record.id).toBe(false)
    }
  })

  it('preserves the table values and the reduction direction for representative rows', () => {
    const byId = new Map(reviewedStandardPotentialsAppendixL.map((record) => [record.id, record]))
    expect(byId.get('rx-reviewed-standard-potential-lithium')?.conditions?.[0]).toContain('−3.04 V')
    expect(byId.get('rx-reviewed-standard-potential-fluorine')?.conditions?.[0]).toContain('+2.866 V')
    expect(byId.get('rx-reviewed-standard-potential-silver-chloride')?.conditions?.[0]).toContain('+0.22233 V')
    const chlorine = byId.get('rx-reviewed-standard-potential-chlorine')!
    expect(chlorine.products.filter(({ formula }) => formula === 'Cl⁻')[0]?.coefficient).toBe(2)
    expect(chlorine.reactants.find(({ formula }) => formula === 'Cl₂')?.coefficient).toBe(1)
  })

  it('counts electrons explicitly so a reversed row can be rebalanced', () => {
    for (const record of reviewedStandardPotentialsAppendixL) {
      const electrons = record.reactants.find(({ formula }) => formula === 'e⁻')!
      // The electron coefficient equals the total positive charge drop of the redox centres.
      expect(Number.isInteger(electrons.coefficient)).toBe(true)
      expect(electrons.coefficient).toBeGreaterThan(0)
      expect(electrons.coefficient).toBeLessThanOrEqual(6)
    }
  })

  it('checks each follow-up value, electron coefficient and duplicate across published variants', () => {
    const records = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    const known = records.flatMap((record) => [
      { id: record.id, signature: compositionSignature(record) },
      ...(record.equationVariants ?? []).flatMap((variant) => {
        const expression = typeof variant === 'string' ? variant : variant.expression
        try {
          const parsed = parseEquation(expression)
          const identify = (term: (typeof parsed.reactants)[number]) => ({ ...term, speciesId: term.formula })
          return [{ id: record.id, signature: compositionSignature({
            reactants: parsed.reactants.map(identify), products: parsed.products.map(identify),
          }) }]
        } catch { return [] }
      }),
    ])
    for (const [slug, value, count] of followup) {
      const id = 'rx-reviewed-standard-potential-' + slug
      const entry = reviewedStandardPotentialsAppendixL.find((record) => record.id === id)!
      expect(entry.sources?.[0]?.locator, id).toContain('E° = ' + value + ' V')
      expect(entry.reactants.find(({ speciesId }) => speciesId === 'electron')?.coefficient, id).toBe(count)
      expect(known.filter((item) => item.signature === compositionSignature(entry)).map((item) => item.id), id)
        .toEqual([id])
    }
    // Add standard Gibbs energies when combining the chromium half-reactions.
    expect((-0.407 + 2 * -0.913) / 3).toBeCloseTo(-0.744, 3)
  })
})
