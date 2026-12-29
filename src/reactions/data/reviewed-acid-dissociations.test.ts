import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedAcidDissociations } from './reviewed-acid-dissociations'

const expected = [
  ['arsenic-acid', '5.5×10⁻³', undefined],
  ['dihydrogen-arsenate', '1.7×10⁻⁷', undefined],
  ['hydrogen-arsenate', '3.0×10⁻¹²', undefined],
  ['arsenous-acid', '5.1×10⁻¹⁰', undefined],
  ['hydrazoic-acid', '2.5×10⁻⁵', undefined],
  ['hydrogen-selenide', '1.29×10⁻⁴', undefined],
  ['hydrogen-selenide-ion', '1×10⁻¹²', undefined],
  ['hydrogen-telluride', '2.3×10⁻³', undefined],
  ['hydrogen-telluride-ion', '1.6×10⁻¹¹', undefined],
  ['isocyanic-acid', '2×10⁻⁴', undefined],
  ['hydrocyanic-acid', '4.9×10⁻¹⁰', undefined],
  ['trifluoroacetic-acid', '0.59', '0.23'],
  ['glycolic-acid', '1.5×10⁻⁴', '3.84'],
  ['benzoic-acid', '6.46×10⁻⁵', '4.19'],
  ['acrylic-acid', '5.6×10⁻⁵', '4.25'],
  ['propanoic-acid', '1.34×10⁻⁵', '4.87'],
] as const

function protonSignature(record: ReactionSides) {
  const normalize = (terms: readonly Term[]) => terms.flatMap((term) => {
    const key = (formula: string) => {
      const { atoms, charge } = parseFormula(formula)
      return { ...term, formula, phase: undefined, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
    }
    return term.formula === 'H₃O⁺' ? [key('H⁺'), key('H₂O')] : [key(term.formula)]
  })
  return reactionSignature({ reactants: normalize(record.reactants), products: normalize(record.products) })
}

describe('sourced acid dissociation follow-up', () => {
  it('preserves each tabulated step and checks the machine balance and catalogue placement', () => {
    const all = [...referenceReactions, ...candidateReactions, ...playableScenes.map(({ reaction }) => reaction)]
    const entries = all.flatMap((record) => [
      { id: record.id, signature: protonSignature(record) },
      ...(record.equationVariants ?? []).flatMap((variant) => {
        const formula = typeof variant === 'string' ? variant : variant.expression
        try {
          const parsed = parseEquation(formula)
          const identify = (term: (typeof parsed.reactants)[number]): Term => ({ ...term, speciesId: term.formula })
          const signature = protonSignature({ reactants: parsed.reactants.map(identify), products: parsed.products.map(identify) })
          return [{ id: record.id, signature }]
        } catch { return [] }
      }),
    ])
    for (const [slug, ka, pka] of expected) {
      const id = 'rx-reviewed-proton-transfer-' + slug
      const record = reviewedAcidDissociations.find((row) => row.id === id)!
      expect(validateReaction(record), id).toMatchObject({ valid: true, complete: true })
      expect(referenceReactions.some((row) => row.id === id), id).toBe(true)
      expect(record.conditions?.[0], id).toContain('Kₐ = ' + ka)
      expect(record.sources?.[0]?.url, id).toContain(pka ? '#table-00002' : 'h-ionization-constants-of-weak-acids')
      if (pka) expect(record.conditions?.[0], id).toContain('pKₐ = ' + pka)
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.products[0]?.formula).toBe('H₃O⁺')
      expect(new Set(entries.filter((item) => item.signature === protonSignature(record)).map((item) => item.id)), id)
        .toEqual(new Set([id]))
    }
  })
})
