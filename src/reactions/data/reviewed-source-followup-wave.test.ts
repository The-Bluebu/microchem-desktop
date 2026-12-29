import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedSourceFollowupWave } from './reviewed-source-followup-wave'
import { reactionSeeds } from './seeds'

function alternateEquation(expression: string): ReactionSides | null {
  try {
    const parsed = parseEquation(expression)
    const identify = (term: Omit<Term, 'speciesId'>): Term => ({ ...term, speciesId: term.formula })
    return { reactants: parsed.reactants.map(identify), products: parsed.products.map(identify) }
  } catch {
    // Some structural aliases intentionally cannot be read as a complete net equation.
    return null
  }
}

function atomIdentity(term: Term): Term {
  const { atoms, charge } = parseFormula(term.formula)
  return { ...term, phase: undefined, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
}

function acidBasisSignature(reaction: ReactionSides): string | null {
  const sides = [[], []] as [Term[], Term[]]
  for (const [index, terms] of [reaction.reactants, reaction.products].entries()) {
    const sameSide = sides[index]!
    const oppositeSide = sides[1 - index]!
    for (const term of terms) {
      const { atoms, charge } = parseFormula(term.formula)
      const hydrogenOxygen = atoms.O === 1 && Object.keys(atoms).length === 2
      if (hydrogenOxygen && atoms.H === 1 && charge === -1) {
        sameSide.push(atomIdentity({ ...term, formula: 'H₂O' }))
        oppositeSide.push(atomIdentity({ ...term, formula: 'H⁺' }))
      } else if (hydrogenOxygen && atoms.H === 3 && charge === 1) {
        sameSide.push(atomIdentity({ ...term, formula: 'H₂O' }), atomIdentity({ ...term, formula: 'H⁺' }))
      } else {
        sameSide.push(atomIdentity(term))
      }
    }
  }
  const adjusted = { reactants: sides[0], products: sides[1] }
  if (!validateReaction(adjusted).valid) return null
  return reactionSignature(adjusted, 'either')
}

function record(suffix: string) {
  return reviewedSourceFollowupWave.find(({ id }) => id === 'rx-reviewed-' + suffix)!
}

describe('OpenStax solid- and ligand-specific half reactions', () => {
  it('keeps all source directions, electron counts and voltages', () => {
    const checked = [
      ['hexafluoroaluminate-aluminium-reduction', '[AlF₆]³⁻', 'Al', 3, '−2.07'],
      ['cobalt-iii-hydroxide-cobalt-ii-hydroxide-reduction', 'Co(OH)₃', 'Co(OH)₂', 1, '+0.17'],
      ['tetrahydroxidochromate-chromium-reduction', '[Cr(OH)₄]⁻', 'Cr', 3, '−1.2'],
      ['chromium-iii-hydroxide-chromium-reduction', 'Cr(OH)₃', 'Cr', 3, '−1.48'],
      ['nickel-dioxide-aqueous-nickel-ii-reduction', 'NiO₂', 'Ni²⁺', 2, '+1.593'],
      ['nickel-dioxide-nickel-ii-hydroxide-reduction', 'NiO₂', 'Ni(OH)₂', 2, '+0.49'],
      ['tetrachloropalladate-palladium-reduction', '[PdCl₄]²⁻', 'Pd', 2, '+0.591'],
      ['tetrabromoplatinate-platinum-reduction', '[PtBr₄]²⁻', 'Pt', 2, '+0.58'],
      ['tetrachloroplatinate-platinum-reduction', '[PtCl₄]²⁻', 'Pt', 2, '+0.755'],
      ['hexachlororhodate-rhodium-reduction', '[RhCl₆]³⁻', 'Rh', 3, '+0.44'],
      ['hexafluorosilicate-silicon-reduction', '[SiF₆]²⁻', 'Si', 4, '−1.2'],
      ['silicon-dioxide-silicon-reduction', 'SiO₂', 'Si', 4, '−0.86'],
      ['hexafluorostannate-tin-reduction', '[SnF₆]²⁻', 'Sn', 4, '−0.25'],
      ['zinc-hydroxide-zinc-reduction', 'Zn(OH)₂', 'Zn', 2, '−1.245'],
    ] as const
    expect(reviewedSourceFollowupWave).toHaveLength(checked.length)
    expect(new Set(reviewedSourceFollowupWave.map(({ id }) => id)).size).toBe(checked.length)
    for (const [suffix, reactant, product, electrons, volts] of checked) {
      const row = record(suffix)
      expect(validateReaction(row), suffix).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
      expect(row.reactants[0]?.formula).toBe(reactant)
      expect(row.products[0]?.formula).toBe(product)
      expect(row.reactants.find(({ formula }) => formula === 'e⁻')).toMatchObject({ coefficient: electrons, phase: undefined })
      expect(row.products.some(({ formula }) => formula === 'e⁻')).toBe(false)
      expect(row.conditions?.[0]).toContain('E° = ' + volts + ' V')
      expect(row.sources?.[0]).toMatchObject({
        url: 'https://openstax.org/books/chemistry-2e/pages/l-standard-electrode-half-cell-potentials',
        locator: expect.stringContaining('E° = ' + volts + ' V'),
      })
      expect(row.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      for (const term of [...row.reactants, ...row.products]) {
        expect(term.nameZh).toBeTruthy()
        if (term.formula !== 'e⁻') expect(term.phase).toBeTruthy()
      }
    }
  })

  it('does not duplicate any catalog entry or parseable variant after removing phase and converting the acid basis', () => {
    const owned = new Set(reviewedSourceFollowupWave.map(({ id }) => id))
    const signatures = new Set(reviewedSourceFollowupWave.map(acidBasisSignature))
    expect(signatures.has(null)).toBe(false)
    expect(signatures.size).toBe(owned.size)
    const catalog = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const row of catalog) {
      if (owned.has(row.id)) continue
      expect(signatures.has(acidBasisSignature(row)), row.id).toBe(false)
      const variants = (row.equationVariants ?? []).map((variant) => typeof variant === 'string' ? variant : variant.expression)
      for (const expression of [...variants, ...(row.aliases ?? [])]) {
        const parsed = alternateEquation(expression)
        if (!parsed || !validateReaction(parsed).valid) continue
        expect(signatures.has(acidBasisSignature(parsed)), row.id + ' · ' + expression).toBe(false)
      }
    }
  })

  it('distinguishes a changed solvent basis from an independently specified product or ligand', () => {
    const silicon = record('silicon-dioxide-silicon-reduction')
    const hydronium = alternateEquation('SiO₂(s) + 4 H₃O⁺(aq) + 4 e⁻ → Si(s) + 6 H₂O(l)')!
    const hydroxide = alternateEquation('SiO₂(s) + 2 H₂O(l) + 4 e⁻ → Si(s) + 4 OH⁻(aq)')!
    expect(acidBasisSignature(silicon)).toBe(acidBasisSignature(hydronium))
    expect(acidBasisSignature(silicon)).toBe(acidBasisSignature(hydroxide))

    const solid = record('nickel-dioxide-nickel-ii-hydroxide-reduction')
    const aqueous = record('nickel-dioxide-aqueous-nickel-ii-reduction')
    expect(solid.products[0]).toMatchObject({ formula: 'Ni(OH)₂', phase: 's' })
    expect(aqueous.products[0]).toMatchObject({ formula: 'Ni²⁺', phase: 'aq' })
    expect(acidBasisSignature(solid)).not.toBe(acidBasisSignature(aqueous))
    expect(acidBasisSignature(record('tetrabromoplatinate-platinum-reduction')))
      .not.toBe(acidBasisSignature(record('tetrachloroplatinate-platinum-reduction')))
  })
})
