import { describe, expect, it } from 'vitest'
import { parseEquation, parseFormula, reactionSignature, validateReaction, type ReactionSides, type Term } from '../core'
import { candidateReactions, referenceReactions } from './library'
import { playableScenes } from './playable-scenes'
import { reviewedAqueousAuthorityWave } from './reviewed-aqueous-authority-wave'
import { reactionSeeds } from './seeds'

function fromEquation(expression: string): ReactionSides {
  const { reactants, products } = parseEquation(expression)
  const identify = (term: Omit<Term, 'speciesId'>): Term => ({ ...term, speciesId: term.formula })
  return { reactants: reactants.map(identify), products: products.map(identify) }
}

function signature(reaction: ReactionSides, includePhase = false, ordered = false) {
  const normalize = ({ formula, coefficient, phase }: Term): Term => {
    const { atoms, charge } = parseFormula(formula)
    return { formula, coefficient, phase: includePhase ? phase : undefined,
      speciesId: JSON.stringify([Object.entries(atoms).sort(), charge]) }
  }
  const sides = { reactants: [] as Term[], products: [] as Term[] }
  const keys = ['reactants', 'products'] as const
  for (const [index, key] of keys.entries()) {
    for (const term of reaction[key]) {
      const { atoms, charge } = parseFormula(term.formula)
      const hydrogenOxygenOnly = atoms.O === 1 && Object.keys(atoms).length === 2
      if (hydrogenOxygenOnly && atoms.H === 1 && charge === -1) {
        sides[key].push(normalize({ ...term, formula: 'H₂O', phase: 'l' }))
        sides[keys[1 - index]!].push(normalize({ ...term, formula: 'H⁺', phase: 'aq' }))
      } else if (hydrogenOxygenOnly && atoms.H === 3 && charge === 1) {
        sides[key].push(normalize({ ...term, formula: 'H₂O', phase: 'l' }),
          normalize({ ...term, formula: 'H⁺', phase: 'aq' }))
      } else {
        sides[key].push(normalize(term))
      }
    }
  }
  if (!validateReaction(sides).valid) return null
  return reactionSignature(sides, ordered ? 'ordered' : 'either')
}

function assertNoEquivalent(expression: string, signatures: ReadonlySet<string | null>, path: string, includePhase: boolean) {
  let parsed: ReactionSides
  try {
    parsed = fromEquation(expression)
  } catch {
    // Structural and polymer text can intentionally use a non-net expression.
    return
  }
  if (validateReaction(parsed).valid) expect(signatures.has(signature(parsed, includePhase)), path).toBe(false)
}

function find(suffix: string) {
  return reviewedAqueousAuthorityWave.find(({ id }) => id === 'rx-reviewed-' + suffix)!
}

describe('new USGS aqueous authority records', () => {
  it('has 12 separately conserved records with named species, phases and official provenance', () => {
    expect(reviewedAqueousAuthorityWave).toHaveLength(12)
    expect(new Set(reviewedAqueousAuthorityWave.map(({ id }) => id)).size).toBe(12)
    for (const record of reviewedAqueousAuthorityWave) {
      expect(validateReaction(record), record.id).toMatchObject({ valid: true, complete: true, atoms: {}, charge: 0 })
      for (const term of [...record.reactants, ...record.products]) {
        expect(term.nameZh).toBeTruthy()
        if (term.formula === 'e⁻') expect(term.phase).toBeUndefined()
        else expect(term.phase).toBeTruthy()
      }
      expect(record.reviewState).toEqual({ evidence: 'source-reviewed', teacher: 'unreviewed' })
      expect(record.sources?.[0]).toMatchObject({
        url: 'https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm',
        locator: expect.stringMatching(/^phreeqc\.dat · (SOLUTION_SPECIES|PHASES) · .+ = .+/),
      })
    }
  })

  it('compares references, playable reactions, all seeds and variants after normalizing composition, direction, ratio and acid basis', () => {
    const added = new Set(reviewedAqueousAuthorityWave.map(({ id }) => id))
    const catalog = [...referenceReactions, ...candidateReactions, ...reactionSeeds, ...playableScenes.map(({ reaction }) => reaction)]
    for (const includePhase of [false, true]) {
      const signatures = new Set(reviewedAqueousAuthorityWave.map((record) => signature(record, includePhase)))
      expect(signatures.has(null)).toBe(false)
      expect(signatures.size).toBe(added.size)
      for (const row of catalog) {
        if (added.has(row.id)) continue
        expect(signatures.has(signature(row, includePhase)), row.id).toBe(false)
        const equationVariants = (row.equationVariants ?? []).map((variant) =>
          typeof variant === 'string' ? variant : variant.expression)
        for (const expression of [...equationVariants, ...(row.aliases ?? [])]) {
          assertNoEquivalent(expression, signatures, row.id + ' · ' + expression, includePhase)
        }
      }
    }
    const acid = fromEquation('MnOOH(s) + 3 H⁺(aq) + e⁻ ⇌ Mn²⁺(aq) + 2 H₂O(l)')
    const base = fromEquation('MnOOH(s) + H₂O(l) + e⁻ ⇌ Mn²⁺(aq) + 3 OH⁻(aq)')
    expect(signature(acid)).toBe(signature(base))
  })

  it('independently subtracts the primary reactions for the two derived equilibria', () => {
    const relations = [
      ['orthosilicic-acid-second-dissociation', 'H₄SiO₄(aq) ⇌ H₂SiO₄²⁻(aq) + 2 H⁺(aq)', 'H₄SiO₄(aq) ⇌ H₃SiO₄⁻(aq) + H⁺(aq)'],
      ['hydrogen-fluoride-second-fluoride-association', 'H⁺(aq) + 2 F⁻(aq) ⇌ HF₂⁻(aq)', 'H⁺(aq) + F⁻(aq) ⇌ HF(aq)'],
    ] as const
    for (const [suffix, overall, prior] of relations) {
      const big = fromEquation(overall)
      const small = fromEquation(prior)
      const difference = {
        reactants: [...big.reactants, ...small.products],
        products: [...big.products, ...small.reactants],
      }
      const record = find(suffix)
      expect(record.sources).toHaveLength(2)
      expect(signature(record, true, true)).toBe(signature(difference, true, true))
    }
  })

  it('keeps the three mineral half reactions at their distinct starting solids and electron counts', () => {
    const halves = [
      ['pyrite-aqueous-disulfide-reduction-half', 'FeS₂', 2, 'HS⁻', 2],
      ['hausmannite-aqueous-manganese-reduction-half', 'Mn₃O₄', 2, 'Mn²⁺', 3],
      ['manganite-aqueous-manganese-reduction-half', 'MnOOH', 1, 'Mn²⁺', 1],
    ] as const
    for (const [suffix, mineral, electrons, solute, yieldMol] of halves) {
      const record = find(suffix)
      expect(record.modelKind).toBe('electrochemical')
      expect(record.reactants).toEqual(expect.arrayContaining([
        expect.objectContaining({ formula: mineral, phase: 's', coefficient: 1 }),
        expect.objectContaining({ formula: 'e⁻', coefficient: electrons }),
      ]))
      expect(record.products).toContainEqual(expect.objectContaining({ formula: solute, phase: 'aq', coefficient: yieldMol }))
    }
  })
})
