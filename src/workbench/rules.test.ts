import { describe, expect, it } from 'vitest'
import { analyzeOrganicSelection, deriveVsepr, dipoleConclusion, packingFacts, unitCellContribution, unitCellCounts } from './rules'
import type { OrganicGeometryScenario, UnitCellScenario } from './schema'

describe('Stage 4 deterministic chemistry rules', () => {
  it.each([
    [2, 0, '线形'], [3, 0, '平面三角形'], [4, 0, '正四面体'], [3, 1, '三角锥'], [2, 2, 'V 形'], [5, 0, '三角双锥'], [6, 0, '八面体'],
  ])('derives supported VSEPR geometries', (bonding, lonePairs, expected) => expect(deriveVsepr({ centralAtom: 'X', bondingDomains: bonding, lonePairs })).toMatchObject({ supported: true, molecularGeometry: expected }))
  it('counts a multiple bond as one domain and refuses unsupported chemistry', () => {
    expect(deriveVsepr({ centralAtom: 'C', bondingDomains: 2, lonePairs: 0, multipleBondDomains: 2 }).electronDomains).toBe(2)
    expect(deriveVsepr({ centralAtom: 'Fe', bondingDomains: 6, lonePairs: 0, unsupportedClass: 'transition-metal' }).supported).toBe(false)
  })
  it('distinguishes symmetric and non-zero dipole resultants', () => {
    expect(dipoleConclusion([[1, 0, 0], [-1, 0, 0]])).toBe('cancels')
    expect(dipoleConclusion([[1, 0, 0], [0, 1, 0]])).toBe('nonzero')
  })
  it('uses explicit crystal sharing fractions', () => {
    expect(unitCellContribution(8, 8)).toBe(1); expect(unitCellContribution(6, 2)).toBe(3); expect(unitCellContribution(1, 1)).toBe(1)
    const scenario = { sites: [{ id: 'na-corner', element: 'Na', position: 'corner', displayed: 8, sharedBy: 8 }, { id: 'cl-body', element: 'Cl', position: 'body', displayed: 1, sharedBy: 1 }] } as UnitCellScenario
    expect(unitCellCounts(scenario)).toEqual({ Na: 1, Cl: 1 })
  })
  it('keeps BCC distinct from close packing and validates FCC/HCP constants', () => {
    expect(packingFacts.BCC.closePacked).toBe(false); expect(packingFacts.FCC.sequence).toEqual(['A', 'B', 'C']); expect(packingFacts.HCP.sequence).toEqual(['A', 'B', 'A'])
    expect(packingFacts.FCC.packingFraction).toBeCloseTo(.74048, 4)
  })
  it('bases organic guarantees on rules, not current coordinates', () => {
    const scenario = { guaranteedPlanar: ['c1', 'c2', 'c3'], guaranteedCollinear: ['c1', 'c2', 'h1'], rotatableBonds: ['b-single'], lockedBonds: ['b-double'] } as OrganicGeometryScenario
    expect(analyzeOrganicSelection(scenario, ['c1', 'c2', 'c3'])).toBe('guaranteed-planar')
    expect(analyzeOrganicSelection(scenario, [], 'b-single')).toBe('rotatable-not-guaranteed')
    expect(analyzeOrganicSelection(scenario, [], 'b-double')).toBe('locked')
  })
})
