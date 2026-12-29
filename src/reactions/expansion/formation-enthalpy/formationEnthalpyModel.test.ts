import { describe, expect, it } from 'vitest'
import {
  defaultFormationEnthalpySelection, formationEnthalpyAtExtent, formationEnthalpyCheckpointSchema,
  formationEnthalpyCsv, readFormationEnthalpy,
} from './formationEnthalpyModel'

describe('standard formation enthalpy workbench', () => {
  it('maintains the eightfold convention for the integer barium sulfate equation', () => {
    const model = readFormationEnthalpy(defaultFormationEnthalpySelection('barium-sulfate'))
    expect(model.product.coefficient).toBe(8)
    expect(model.reaction.reactants.some(({ formula, phase }) => formula === 'S₈' && phase === 's')).toBe(true)
    expect(model.perReactionMol).toBeCloseTo(-11785.6, 8)
    expect(model.perProductMol).toBeCloseTo(-1473.2, 8)
    expect(model.productFormationMol).toBeCloseTo(-1473.2, 8)
    expect(model.extentPerProductMol).toBe(0.125)
    expect(formationEnthalpyAtExtent(model, model.extentPerProductMol)).toEqual({ productMol: 1, heatKj: -1473.2 })
    expect(formationEnthalpyAtExtent(model, 0)).toEqual({ productMol: 0, heatKj: 0 })
  })

  it('changes gypsum normalization without changing the underlying liquid-water reaction', () => {
    const calciumBasis = readFormationEnthalpy(defaultFormationEnthalpySelection('gypsum-water'))
    const waterBasis = readFormationEnthalpy({ caseId: 'gypsum-water', productId: 'water' })
    expect(waterBasis.product).toMatchObject({ formula: 'H₂O', coefficient: 2, phase: 'l' })
    expect(calciumBasis.perReactionMol).toBeCloseTo(16.47, 8)
    expect(calciumBasis.perProductMol).toBeCloseTo(16.47, 8)
    expect(calciumBasis.productFormationMol).toBeCloseTo(-1434.5, 8)
    expect(waterBasis.perReactionMol).toBeCloseTo(16.47, 8)
    expect(waterBasis.perProductMol).toBeCloseTo(8.235, 8)
    expect(waterBasis.productFormationMol).toBeCloseTo(-285.83, 8)
    expect(formationEnthalpyAtExtent(waterBasis, 0.5)).toMatchObject({ productMol: 1 })
    expect(formationEnthalpyAtExtent(waterBasis, 0.5).heatKj).toBeCloseTo(8.235, 8)
  })

  it('weights the copper oxide data by phase and reaction side before normalizing by product', () => {
    const model = readFormationEnthalpy(defaultFormationEnthalpySelection('copper-oxides'))
    expect(model.contributions.map(({ signedContribution }) => signedContribution)).toEqual([337.2, 0, -629.2])
    expect(model.perReactionMol).toBeCloseTo(-292, 8)
    expect(model.perProductMol).toBeCloseTo(-73, 8)
    expect(model.productFormationMol).toBeCloseTo(-157.3, 8)
    expect(model.extentPerProductMol).toBe(0.25)
    expect(formationEnthalpyAtExtent(model, 2).heatKj).toBeCloseTo(-584, 8)
    expect(() => formationEnthalpyAtExtent(model, -0.1)).toThrow()
    expect(() => formationEnthalpyAtExtent(model, Infinity)).toThrow()
    expect(() => formationEnthalpyAtExtent(model, 2.1)).toThrow()
  })

  it('exports unit-tagged numeric cells, signed contributions and the supporting source', () => {
    const csv = formationEnthalpyCsv({ caseId: 'gypsum-water', productId: 'water' }, 0.5)
    expect(csv).toMatch(/^\uFEFF"分组","项目","值","单位"/)
    expect(csv).toContain('"当前状态","当前计算总焓变","8.235","kJ"')
    expect(csv).toContain('"教材参考值","指定产物的标准生成焓 ΔfH°","-285.83","kJ/mol 物质"')
    expect(csv).toContain('"产物","H₂O(l)","-285.83","kJ/mol 物质","2","-571.66"')
    expect(csv).toContain('表 G1')
    expect(csv).toContain('https://openstax.org/books/chemistry-2e/pages/g-standard-thermodynamic-properties-for-selected-substances')
  })

  it('rejects stale and unsupported checkpoint selections', () => {
    expect(formationEnthalpyCheckpointSchema.safeParse({ caseId: 'barium-sulfate', productId: 'water' }).success).toBe(false)
    expect(formationEnthalpyCheckpointSchema.safeParse({ caseId: 'unknown', productId: 'water' }).success).toBe(false)
    expect(formationEnthalpyCheckpointSchema.safeParse({ caseId: 'gypsum-water', productId: 'water', phase: 'g' }).success).toBe(false)
  })
})
