import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedMineralPhaseExtension } from './reviewed-mineral-phase-extension'
import { reactionSeeds } from './seeds'

function acidSignature(reaction: ReactionSides, keepPhase: boolean) {
  const normalize = (term: Term, formula = term.formula, phase = term.phase): Term => {
    const { atoms, charge } = parseFormula(formula)
    return { ...term, formula, phase: keepPhase ? phase : undefined, speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  }
  const sides = [[], []] as [Term[], Term[]]
  for (const [side, terms] of [reaction.reactants, reaction.products].entries()) {
    for (const term of terms) {
      const { atoms, charge } = parseFormula(term.formula)
      const hydrogenOxygenOnly = atoms.O === 1 && Object.keys(atoms).length === 2
      if (hydrogenOxygenOnly && atoms.H === 1 && charge === -1) {
        sides[side]!.push(normalize(term, 'H₂O', 'l'))
        sides[1 - side]!.push(normalize(term, 'H⁺', 'aq'))
      } else if (hydrogenOxygenOnly && atoms.H === 3 && charge === 1) {
        sides[side]!.push(normalize(term, 'H₂O', 'l'), normalize(term, 'H⁺', 'aq'))
      } else {
        sides[side]!.push(normalize(term))
      }
    }
  }
  const adjusted = { reactants: sides[0], products: sides[1] }
  return validateReaction(adjusted).valid ? reactionSignature(adjusted, 'either') : null
}

function parseVariant(expression: string): ReactionSides | null {
  try {
    const equation = parseEquation(expression)
    const identify = (term: Omit<Term, 'speciesId'>): Term => ({ ...term, speciesId: term.formula })
    return { reactants: equation.reactants.map(identify), products: equation.products.map(identify) }
  } catch {
    return null
  }
}

describe('additional USGS PHASES equations', () => {
  it('preserves each distinct table row, composition, phase and stated equilibrium constant', () => {
    const checked = [
      ['Mackinawite', 'FeS', '−4.648'],
      ['Melanterite', 'FeSO₄·7H₂O', '−2.209'],
      ['Jarosite-K', 'KFe₃(SO₄)₂(OH)₆', '−9.210'],
      ['Sphalerite', 'ZnS', '−11.618'],
      ['Willemite', 'Zn₂SiO₄', '15.33'],
      ['Cd(OH)2', 'Cd(OH)₂', '13.650'],
      ['Otavite', 'CdCO₃', '−12.1'],
      ['CdSiO3', 'CdSiO₃', '9.06'],
      ['CdSO4', 'CdSO₄', '−0.1'],
    ] as const
    const owned = new Set(reviewedMineralPhaseExtension.map(({ id }) => id))
    expect(owned.size).toBe(checked.length)
    expect(reviewedMineralPhaseExtension).toHaveLength(checked.length)
    for (const [row, solid, value] of checked) {
      const record = reviewedMineralPhaseExtension.find(({ aliases }) => aliases?.includes(row))!
      expect(validateReaction(record), row).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
      expect(record.reactants[0]).toMatchObject({ formula: solid, coefficient: 1, phase: 's' })
      for (const term of record.products) {
        expect(term.phase).toBe(term.formula === 'H₂O' ? 'l' : 'aq')
      }
      expect(record.reversible).toBe(true)
      expect(record.scope).toBe('advanced_reference')
      expect(record.conditions?.[0]).toContain('log₁₀ K = ' + value)
      expect(record.sources?.[0]).toMatchObject({
        url: 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm',
        locator: expect.stringContaining('PHASES · ' + row + ' · '),
      })
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
    }
  })

  it('conserves each formula-unit inventory and keeps precipitate and polymorph records out', () => {
    const hydrates = reviewedMineralPhaseExtension.find(({ id }) => id.endsWith('melanterite-dissolution'))!
    expect(hydrates.products.find(({ formula }) => formula === 'H₂O')).toMatchObject({ coefficient: 7, phase: 'l' })
    const phases = reviewedMineralPhaseExtension.filter((record) => record.reactants[0]?.formula === 'FeS')
    expect(phases).toHaveLength(1)
    expect(phases[0]?.aliases).toContain('Mackinawite')
  })

  it('compares existing library, playable scenes, seeds and valid variants after basis, scale and direction normalization', () => {
    const owned = new Set(reviewedMineralPhaseExtension.map(({ id }) => id))
    const catalog = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const keepPhase of [false, true]) {
      const signatures = new Set(reviewedMineralPhaseExtension.map((record) => acidSignature(record, keepPhase)))
      expect(signatures.has(null)).toBe(false)
      expect(signatures.size).toBe(reviewedMineralPhaseExtension.length)
      for (const record of catalog) {
        if (owned.has(record.id)) continue
        expect(signatures.has(acidSignature(record, keepPhase)), record.id).toBe(false)
        const variants = (record.equationVariants ?? []).map((variant) => typeof variant === 'string' ? variant : variant.expression)
        for (const expression of [...variants, ...(record.aliases ?? [])]) {
          const parsed = parseVariant(expression)
          if (!parsed || !validateReaction(parsed).valid) continue
          expect(signatures.has(acidSignature(parsed, keepPhase)), record.id + ' · ' + expression).toBe(false)
        }
      }
    }
    const acid = parseVariant('Cd(OH)₂(s) + 2 H⁺(aq) ⇌ Cd²⁺(aq) + 2 H₂O(l)')!
    const hydronium = parseVariant('Cd(OH)₂(s) + 2 H₃O⁺(aq) ⇌ Cd²⁺(aq) + 4 H₂O(l)')!
    const hydroxide = parseVariant('Cd^2+(aq) + 2 OH-(aq) ⇌ Cd(OH)2(s)')!
    expect(acidSignature(acid, true)).toBe(acidSignature(hydronium, true))
    expect(acidSignature(acid, false)).toBe(acidSignature(hydroxide, false))
  })
})
