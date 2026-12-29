import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedThermochemicalEvidenceBatch } from './reviewed-thermochemical-evidence-batch'
import { reviewedThermochemicalExtension } from './reviewed-thermochemical-extension'
import { reactionSeeds } from './seeds'

const ID_PREFIX = 'rx-reviewed-thermochemical-'
const roundedReactionH: Readonly<Record<string, string>> = {
  'barium-oxide-from-elements': '−1096.0',
  'calcium-oxide-from-elements': '−1269.8',
  'cobalt-ii-oxide-from-elements': '−475.8',
  'cobalt-ii-iii-oxide-from-elements': '−910.02',
  'cementite-from-elements': '25.10',
  'iron-ii-oxide-from-elements': '−544.0',
  'boric-acid-from-elements': '−2188.66',
  'potassium-chloride-from-elements': '−873.0',
  'lithium-fluoride-from-elements': '−1232.0',
  'manganese-dioxide-from-elements': '−520.03',
  'tin-ii-oxide-from-elements': '−571.6',
  'titanium-dioxide-from-elements': '−944.0',
  'tungsten-trioxide-from-elements': '−1685.8',
  'zinc-chloride-from-elements': '−415.1',
  'zinc-sulfide-from-elements': '−1648.0',
  'zinc-sulfate-from-elements': '−7862.4',
  'magnetite-oxygen-uptake-hess': '−471.6',
  'cobalt-oxide-oxygen-uptake-hess': '−392.6',
  'calcium-sulfite-hydrate-oxygen-uptake-hess': '31.76',
}

function compositionSignature(reaction: ReactionSides) {
  function identify({ formula, coefficient }: Pick<Term, 'formula' | 'coefficient'>): Term {
    const { atoms, charge } = parseFormula(formula)
    // The S atom convention has the same sulfur inventory as S₈. Compare all
    // terms using an eightfold scale so that even fractional S₈ stays integral.
    const elementalSulfur = charge === 0 && Object.keys(atoms).length === 1 && atoms.S === 1
    return elementalSulfur
      ? { formula: 'S₈', coefficient, speciesId: JSON.stringify([[['S', 8]], 0]) }
      : { formula, coefficient: coefficient * 8, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  }
  const normalized = { reactants: reaction.reactants.map(identify), products: reaction.products.map(identify) }
  return validateReaction(normalized).valid ? reactionSignature(normalized) : null
}

function variantSignature(expression: string) {
  try {
    const { reactants, products } = parseEquation(expression)
    const identify = (term: Omit<Term, 'speciesId'>): Term => ({ ...term, speciesId: term.formula })
    return compositionSignature({ reactants: reactants.map(identify), products: products.map(identify) })
  } catch {
    // Qualitative, polymer and mechanism labels can legitimately be non-net expressions.
    return null
  }
}

describe('additional OpenStax standard enthalpy records', () => {
  it('preserves the independently checked phase, atom balance, evidence and displayed precision for each result', () => {
    expect(reviewedThermochemicalExtension.map(({ id }) => id.slice(ID_PREFIX.length)).sort()).toEqual(Object.keys(roundedReactionH).sort())
    for (const record of reviewedThermochemicalExtension) {
      const expectedH = roundedReactionH[record.id.slice(ID_PREFIX.length)]
      expect(validateReaction(record), record.id).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
      expect([...record.reactants, ...record.products].every(({ phase, nameZh }) => Boolean(phase && nameZh))).toBe(true)
      expect(record.conditions?.[0]).toContain('298.15 K')
      expect(record.phenomenon).toContain('标准反应焓约为 ' + expectedH + ' kJ/mol')
      expect(record.sources?.[0]).toMatchObject({
        url: 'https://openstax.org/books/chemistry-2e/pages/g-standard-thermodynamic-properties-for-selected-substances',
        locator: expect.stringMatching(/^表 G1 · ΔH°f/),
      })
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
    }
  })

  it('uses eightfold sulfur coefficients and the stated liquid water and hydrate end states', () => {
    const get = (id: string) => reviewedThermochemicalExtension.find((record) => record.id === ID_PREFIX + id)!
    const zincSulfide = get('zinc-sulfide-from-elements')
    expect(zincSulfide.reactants.find(({ formula }) => formula === 'S₈')).toMatchObject({ phase: 's', coefficient: 1 })
    expect(zincSulfide.products[0]?.coefficient).toBe(8)
    expect(zincSulfide.phenomenon).toContain('每 1 mol 产物的表列标准生成焓为 −206.0 kJ/mol')
    const calcium = get('calcium-sulfite-hydrate-oxygen-uptake-hess')
    expect(calcium.reactants).toEqual(expect.arrayContaining([
      expect.objectContaining({ formula: 'CaSO₃·H₂O', phase: 's', coefficient: 2 }),
      expect.objectContaining({ formula: 'H₂O', phase: 'l', coefficient: 2 }),
    ]))
    expect(calcium.products[0]).toMatchObject({ formula: 'CaSO₄·2H₂O', phase: 's', coefficient: 2 })
    expect(calcium.sources?.[0]?.locator).toContain('CaSO3·H2O(s) −1752.68')
    expect(get('cementite-from-elements').reactants.find(({ formula }) => formula === 'C')).toMatchObject({ speciesId: 'graphite' })
  })

  it('excludes matching net compositions across current references, candidates, seeds, prior thermochemistry and playable scenes', () => {
    const ids = new Set(reviewedThermochemicalExtension.map(({ id }) => id))
    const signatures = new Set(reviewedThermochemicalExtension.map(compositionSignature))
    expect(signatures.has(null)).toBe(false)
    expect(signatures.size).toBe(ids.size)
    expect(variantSignature('8 Zn + S₈ → 8 ZnS')).toBe(variantSignature('ZnS → Zn + S'))
    const catalog = [
      ...referenceReactions, ...candidateReactions, ...reactionSeeds,
      ...reviewedThermochemicalEvidenceBatch, ...playableScenes.map(({ reaction }) => reaction),
    ]
    const matches: string[] = []
    for (const record of catalog) {
      if (ids.has(record.id)) continue
      if (signatures.has(compositionSignature(record))) matches.push(record.id)
      for (const variant of record.equationVariants ?? []) {
        const expression = typeof variant === 'string' ? variant : variant.expression
        if (signatures.has(variantSignature(expression))) matches.push(record.id + ' · ' + expression)
      }
    }
    expect(matches).toEqual([])
  })
})
