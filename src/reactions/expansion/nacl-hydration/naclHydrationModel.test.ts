import { describe, expect, it } from 'vitest'
import { parseEquation, validateReaction } from '../../core'
import {
  defaultHydration, defaultIonId, dissolutionEquation, hydrateState, latticeSites, molarMass,
  naclHydrationCsv, projectedPosition, waterAroundIon,
} from './naclHydrationModel'

describe('continuous ideal NaCl dissolution and hydration model', () => {
  it('preserves stable site IDs, parity and paired Na and Cl across layer counts', () => {
    const sites = latticeSites(3)
    expect(sites).toHaveLength(48)
    expect(new Set(sites.map(({ id }) => id)).size).toBe(48)
    for (let pair = 0; pair < 24; pair += 1) {
      expect(sites.filter(({ pairIndex }) => pairIndex === pair).map(({ species }) => species).sort()).toEqual(['Cl⁻', 'Na⁺'])
    }
    for (const site of latticeSites(1)) {
      expect(sites.find(({ id }) => id === site.id)).toMatchObject({ layer: site.layer, row: site.row, column: site.column, species: site.species })
    }
    expect(sites.find(({ id }) => id === defaultIonId)?.species).toBe('Na⁺')
  })

  it('closes all counts throughout both the full and saturation-limited traces', () => {
    for (const parameters of [defaultHydration, { saltG: 14, waterG: 20, layers: 3 } as const]) {
      for (const progress of [0, .037, .25, .5, .75, 1]) {
        const state = hydrateState(parameters, progress)
        const projected = state.ions.reduce((total, ion) => total + ion.displaced, 0)
        expect(projected / state.ions.length).toBeCloseTo(state.dissolutionFraction, 12)
        expect(state.solidG + state.dissolvedG).toBeCloseTo(parameters.saltG, 13)
        expect(state.solidMmol + state.sodiumMmol).toBeCloseTo(state.initialMmol, 12)
        expect(state.sodiumMmol).toBe(state.chlorideMmol)
        expect(state.liquidChargeMmol).toBe(0)
      }
    }
    const limited = hydrateState({ saltG: 14, waterG: 20, layers: 2 }, 1)
    expect(limited.capacityG).toBeCloseTo(7.2, 14)
    expect(limited.solidG).toBeCloseTo(6.8, 14)
    expect(limited.molality).toBeCloseTo(360 / molarMass, 12)
    expect(limited.saturatedAtEnd).toBe(true)
    const ample = hydrateState(defaultHydration, 1)
    expect(ample.solidG).toBe(0)
    expect(ample.ions.every(({ displaced }) => displaced === 1)).toBe(true)
    expect(hydrateState({ saltG: 0, waterG: 20, layers: 1 }, .7).ions).toEqual([])
    expect(() => hydrateState({ saltG: 14, waterG: 0, layers: 1 }, .7)).toThrow()
  })

  it('keeps positions continuous at the beginning and end of each paired transfer', () => {
    const parameters = { saltG: 4, waterG: 30, layers: 1 } as const
    const site = latticeSites(1).find(({ pairIndex }) => pairIndex === 1)!
    function locate(time: number) {
      return projectedPosition(hydrateState(parameters, time).ions.find(({ id }) => id === site.id)!)
    }
    for (const boundary of [.125, .25]) {
      const left = locate(boundary - 1e-7)
      const right = locate(boundary + 1e-7)
      expect(Math.hypot(left.x - right.x, left.y - right.y)).toBeLessThan(1e-7)
    }
    expect(locate(0)).not.toEqual(locate(1))
  })

  it('places water’s oxygen toward Na⁺ and hydrogen side toward Cl⁻', () => {
    for (const angle of [0, .65, Math.PI, 2.39]) {
      const projection = (p: { x: number; y: number }) => Math.cos(angle) * p.x + Math.sin(angle) * p.y
      const sodium = waterAroundIon('Na⁺', angle, 30, 13)
      const chloride = waterAroundIon('Cl⁻', angle, 30, 13)
      for (const h of sodium.hydrogens) expect(projection(h)).toBeGreaterThan(projection(sodium.oxygen))
      for (const h of chloride.hydrogens) expect(projection(h)).toBeLessThan(projection(chloride.oxygen))
    }
  })

  it('keeps the dissolution formula balanced and exports sourced 101 rows', () => {
    const parsed = parseEquation(dissolutionEquation)
    const named = (terms: typeof parsed.reactants) => terms.map((term) => ({ ...term, speciesId: term.formula }))
    expect(validateReaction({ reactants: named(parsed.reactants), products: named(parsed.products) }).valid).toBe(true)
    const csv = naclHydrationCsv(defaultHydration)
    expect(csv).toContain('CID 5234')
    expect(csv).toContain('Cl⁻ mmol')
    expect(csv.split('\r\n').filter((line) => /^\d/.test(line))).toHaveLength(101)
    const threeLayers = hydrateState({ ...defaultHydration, layers: 3 }, .58)
    const baseLayers = hydrateState(defaultHydration, .58)
    expect(threeLayers.sodiumMmol).toBe(baseLayers.sodiumMmol)
    expect(threeLayers.chlorideMmol).toBe(baseLayers.chlorideMmol)
    for (const site of baseLayers.ions) {
      const corresponding = threeLayers.ions.find((candidate) => candidate.id === site.id)!
      expect(corresponding.displaced).toBe(site.displaced)
      expect(projectedPosition(corresponding)).toEqual(projectedPosition(site))
    }
  })
})
