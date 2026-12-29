import { describe, expect, it } from 'vitest'
import { validateReaction } from '../../core'
import { organicRouteOptions, routeLedger, routeOptions, routePlan, routeReaction } from './organicRouteModel'

describe('ordered organic synthesis route balances', () => {
  it('calculates the forward route from limited ethene and acetic acid, retaining released ethanol', () => {
    const base = { route: 'acetoacetate', feed: 4, supplement: 3 } as const
    const start = routePlan({ ...base, stages: 0 })
    expect(start.current).toBe('hydration')
    expect(start.inspect('claisen').model.maxExtent).toBe(0)
    const first = start.inspect('hydration')
    expect(first.sample(.5)).toMatchObject({ ethene: 2, ethanol: 2, water: 4 })
    const second = routePlan({ ...base, stages: 1 }).inspect('esterification')
    expect(second.model.limitingSpecies).toEqual(['acetic-acid'])
    expect(second.sample(1)).toMatchObject({ 'ethyl-acetate': 3, 'acetic-acid': 0, ethanol: 1, water: 5 })
    const end = routePlan({ ...base, stages: 3 })
    expect(end.stock).toMatchObject({ 'ethyl-acetoacetate': 1.5, 'ethyl-acetate': 0, ethanol: 2.5, water: 5 })
    expect(end.current).toBeUndefined()
  })

  it('uses the two reverse records and limits the final addition by the independent reagent stock', () => {
    const base = { route: 'dibromoethane', feed: 4, supplement: 2 } as const
    expect(routeReaction('hydrolysis').reactants[0]?.speciesId).toBe('ethyl-acetate')
    expect(routeReaction('dehydration').products[0]?.speciesId).toBe('ethene')
    expect(routeReaction('hydrolysis').sources?.map((source) => source.id)).toEqual([
      'os-organic-21-6-acid-ester-hydrolysis', 'os-chem2e-ethyl-acetate-fischer',
    ])
    expect(routeReaction('dehydration').sources?.[0]?.locator).toMatch(/乙醇脱水结构图/)
    const second = routePlan({ ...base, stages: 2 })
    expect(second.stock).toMatchObject({ ethene: 4, ethanol: 0, 'acetic-acid': 4, water: 6 })
    const end = routePlan({ ...base, stages: 3 })
    expect(end.stock).toMatchObject({ '1-2-dibromoethane': 2, ethene: 2, bromine: 0, water: 6 })
  })

  it('rechecks source identity and conservation for all stage boundaries and intermediate samples', () => {
    for (const route of organicRouteOptions) {
      for (const id of routeOptions[route].steps) {
        const entry = routeReaction(id)
        expect(entry.sources?.[0]?.locator).toBeTruthy()
        expect(validateReaction(entry).valid).toBe(true)
      }
      for (const [feed, supplement] of [[.5, 20], [20, .5], [5.5, 9.2]] as const) {
        for (let stage = 0; stage < 3; stage++) {
          const plan = routePlan({ route, feed, supplement, stages: stage })
          for (const fraction of [0, .13, .6, 1]) {
            const sampled = plan.inspect(plan.current!).sample(fraction)
            expect(Object.values(sampled).every((value) => value >= 0)).toBe(true)
            const balance = routeLedger(plan.species, plan.initial, sampled)
            expect([...balance.elements.values()].every((delta) => Math.abs(delta) < 1e-9)).toBe(true)
            expect(balance.charge).toBe(0)
          }
        }
      }
    }
  })

  it('rejects unavailable steps and invalid saved state', () => {
    const settings = { route: 'dibromoethane', feed: 4, supplement: 3, stages: 0 } as const
    expect(() => routePlan(settings).inspect('claisen')).toThrow(/未|没有/)
    expect(() => routePlan({ ...settings, stages: 4 })).toThrow(/超出/)
    expect(() => routePlan({ ...settings, feed: Infinity })).toThrow(/超出/)
  })
})
