import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedReferenceNextWave } from './reviewed-reference-next-wave'
import { reactionSeeds } from './seeds'

const source = 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm'

const sourceRows = [
  ['H3BO3 + F- = BF(OH)3-', '−0.400'],
  ['H3BO3 + 2 F- + H+ = BF2(OH)2- + H2O', '7.63'],
  ['H3BO3 + 2 H+ + 3 F- = BF3OH- + 2 H2O', '13.67'],
  ['H3BO3 + 3 H+ + 4 F- = BF4- + 3 H2O', '20.28'],
  ['Mn+2 + 3 Cl- = MnCl3-', '−0.310'],
  ['Mn+2 = Mn+3 + e-', '−25.510'],
  ['Al+3 + 2 F- = AlF2+', '12.700'],
  ['Al+3 + 3 F- = AlF3', '16.800'],
  ['Al+3 + 4 F- = AlF4-', '19.400'],
  ['Al+3 + 5 F- = AlF5-2', '20.600'],
] as const

function identify(term: Omit<Term, 'speciesId'>, keepPhase: boolean): Term {
  const { atoms, charge } = parseFormula(term.formula)
  return {
    ...term,
    phase: keepPhase ? term.phase : undefined,
    speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]),
  }
}

function parseVariant(expression: string): ReactionSides {
  const { reactants, products } = parseEquation(expression)
  const asTerm = (term: Omit<Term, 'speciesId'>) => identify(term, true)
  return { reactants: reactants.map(asTerm), products: products.map(asTerm) }
}

function parseSourceRow(raw: string): ReactionSides {
  const formatted = raw.split(' = ').map((side) => side.split(' + ').map((term) => {
    const uncharged = term.replace(/([+-])(\d*)$/u, (_, sign: string, magnitude: string) =>
      '^' + magnitude + sign)
    if (uncharged === 'e^-') return uncharged
    return uncharged + (/\bH2O$/u.test(uncharged) ? '(l)' : '(aq)')
  }).join(' + ')).join(' ⇌ ')
  return parseVariant(formatted)
}

function compositionSignature(record: ReactionSides, keepPhase: boolean, rebase: boolean) {
  const sides: [Term[], Term[]] = [[], []]
  for (const [index, terms] of [record.reactants, record.products].entries()) {
    for (const term of terms) {
      const { atoms, charge } = parseFormula(term.formula)
      const hydrogenOxygen = atoms.O === 1 && Object.keys(atoms).length === 2
      if (rebase && hydrogenOxygen && atoms.H === 1 && charge === -1) {
        const water = identify({ ...term, formula: 'H₂O', phase: 'l' }, keepPhase)
        const proton = identify({ ...term, formula: 'H⁺', phase: 'aq' }, keepPhase)
        sides[index]!.push(water)
        sides[1 - index]!.push(proton)
      } else if (rebase && hydrogenOxygen && atoms.H === 3 && charge === 1) {
        sides[index]!.push(
          identify({ ...term, formula: 'H₂O', phase: 'l' }, keepPhase),
          identify({ ...term, formula: 'H⁺', phase: 'aq' }, keepPhase),
        )
      } else {
        sides[index]!.push(identify(term, keepPhase))
      }
    }
  }
  const normalized = { reactants: sides[0], products: sides[1] }
  return validateReaction(normalized).valid ? reactionSignature(normalized, rebase ? 'either' : 'ordered') : null
}

describe('additional PHREEQC SOLUTION_SPECIES rows', () => {
  it('matches the original equation direction, phases, and tabulated log K', () => {
    expect(reviewedReferenceNextWave).toHaveLength(sourceRows.length)
    expect(new Set(reviewedReferenceNextWave.map(({ id }) => id)).size).toBe(sourceRows.length)

    for (const [raw, logK] of sourceRows) {
      const locator = 'phreeqc.dat · SOLUTION_SPECIES · ' + raw + ' · log₁₀ K = ' + logK
      const record = reviewedReferenceNextWave.find((item) => item.sources?.[0]?.locator === locator)!
      expect(record.sources?.[0], raw).toMatchObject({ url: source, kind: 'data', locator })
      expect(record.conditions?.[0]).toContain(logK)
      expect(record.scope).toBe('advanced_reference')
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.reversible).toBe(true)
      expect(record.modelKind).toBe(raw.endsWith(' + e-') ? 'electrochemical' : 'equilibrium')
      expect(validateReaction(record), raw).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
      const original = parseSourceRow(raw)
      expect(compositionSignature(record, true, false), raw).toBe(reactionSignature(original, 'ordered'))
      for (const term of [...record.reactants, ...record.products]) {
        expect(term.phase).toBe(term.formula === 'e⁻' ? undefined : term.formula === 'H₂O' ? 'l' : 'aq')
      }
    }
  })

  it('keeps distinct net equations against the reference and candidate catalogs, scenes, seeds and aliases', () => {
    const owned = new Set(reviewedReferenceNextWave.map(({ id }) => id))
    const catalog = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const keepPhase of [false, true]) {
      const signatures = new Set(reviewedReferenceNextWave.map((record) => compositionSignature(record, keepPhase, true)))
      expect(signatures.has(null)).toBe(false)
      expect(signatures.size).toBe(sourceRows.length)
      for (const record of catalog) {
        if (owned.has(record.id)) continue
        expect(signatures.has(compositionSignature(record, keepPhase, true)), record.id).toBe(false)
        const variants = (record.equationVariants ?? []).map((variant) => typeof variant === 'string' ? variant : variant.expression)
        for (const expression of [...variants, ...(record.aliases ?? [])]) {
          let parsed: ReactionSides
          try {
            parsed = parseVariant(expression)
          } catch {
            continue
          }
          expect(signatures.has(compositionSignature(parsed, keepPhase, true)), record.id + ' · ' + expression).toBe(false)
        }
      }
    }
  })

  it('identifies reversed, scaled, hydroxide and hydronium expressions of the same net boron reaction', () => {
    const canonical = parseVariant('B(OH)₃(aq) + 2 F⁻(aq) + H⁺(aq) ⇌ [BF₂(OH)₂]⁻(aq) + H₂O(l)')
    const hydronium = parseVariant('2 [BF₂(OH)₂]⁻(aq) + 4 H₂O(l) ⇌ 2 B(OH)₃(aq) + 4 F⁻(aq) + 2 H₃O⁺(aq)')
    const hydroxide = parseVariant('B(OH)₃(aq) + 2 F⁻(aq) ⇌ [BF₂(OH)₂]⁻(aq) + OH⁻(aq)')
    const signature = compositionSignature(canonical, true, true)
    expect(signature).not.toBeNull()
    expect(compositionSignature(hydronium, true, true)).toBe(signature)
    expect(compositionSignature(hydroxide, true, true)).toBe(signature)
  })
})
