import { expect, it } from 'vitest'
import { defaultIronCycle, ironCycleCsv, ironCycleOrders, ironCycleStages, prepareIronCycle } from './ironRedoxCycleModel'

it('carries the iron amounts to the next stage and leaves acid, manganese and iodine in separate inventories', () => {
  const simulation = prepareIronCycle(defaultIronCycle)
  const middle = simulation.sample(.5)
  expect(middle.iron).toEqual({ ferrous: 2, ferric: 6 })
  expect(middle.stagePoints.reduction.iron).toEqual(middle.iron)
  expect(middle.stagePoints.reduction.amounts.iodide).toBe(3)
  expect(middle.stagePoints.oxidation.donated).toBe(4)
  expect(middle.stagePoints.oxidation.accepted).toBe(4)
  expect(simulation.limits.oxidation.limiting).toEqual(['proton'])
  const end = simulation.sample(1)
  expect(end.iron).toEqual({ ferrous: 5, ferric: 3 })
  expect(end.stock['manganese-ii-ion']).toBeCloseTo(.8, 12)
  expect(end.stock.permanganate).toBeCloseTo(.2, 12)
  expect(end.stock.proton).toBeCloseTo(0, 12)
  expect(end.stock.iodine).toBeCloseTo(1.5, 12)
  expect(end.stagePoints.reduction.electronResidual).toBe(0)
  expect(simulation.limits.reduction.limiting).toEqual(['iodide'])
})

it('pairs iron with different partners while swapping which reaction can access the initial inventory', () => {
  const simulation = prepareIronCycle({ ...defaultIronCycle, order: 'reduction-first' })
  expect(simulation.order).toEqual(['reduction', 'oxidation'])
  expect(simulation.sample(.5).iron).toEqual({ ferrous: 8, ferric: 0 })
  const end = simulation.sample(1)
  expect(end.iron).toEqual({ ferrous: 4, ferric: 4 })
  expect(end.stock.iodide).toBeCloseTo(1, 12)
  expect(end.stock.iodine).toBeCloseTo(1, 12)
  expect(simulation.limits.reduction.limiting).toEqual(['ferric'])
  expect(end.stagePoints.reduction.donated).toBeCloseTo(2, 12)
  expect(end.stagePoints.oxidation.accepted).toBeCloseTo(4, 12)
})

it('conserves all tracked atoms, charge and each stage electron total through the whole path', () => {
  for (const order of ironCycleOrders) for (const ferrous of [0, .5, 12]) for (const ferric of [0, 3, 12]) {
    for (const proton of [0, 2.4, 24]) for (const iodide of [0, 1.5, 12]) {
      const simulation = prepareIronCycle({ ...defaultIronCycle, order, ferrous, ferric, proton, iodide })
      for (const progress of [0, .173, .499, .5, .501, .827, 1]) {
        const point = simulation.sample(progress)
        expect(point.atomResiduals).toEqual([0, 0, 0, 0, 0])
        expect(point.chargeResidual).toBe(0)
        expect(point.stagePoints.oxidation.electronResidual).toBe(0)
        expect(point.stagePoints.reduction.electronResidual).toBe(0)
        expect(Object.values(point.stock).every((amount) => amount >= 0)).toBe(true)
      }
    }
  }
})

it('retains source net equations and records both electronic ledgers and the model boundary', () => {
  expect(ironCycleStages.oxidation.reaction.sources?.[0]?.url).toContain('edu.rsc.org')
  expect(ironCycleStages.reduction.reaction.sources?.[0]?.url).toContain('4-exercises')
  const csv = ironCycleCsv(defaultIronCycle, prepareIronCycle(defaultIronCycle))
  expect(csv).toContain('I₂(aq)')
  expect(csv).toContain('中点只交接上一段的 Fe²⁺ 与 Fe³⁺ 数值')
  expect(csv).toContain('还原段电子接受（mmol）')
  expect(csv).toContain('50,"二价铁氧化",2,6')
  expect(csv).toContain('100,"三价铁还原",5,3')
  expect(() => prepareIronCycle({ ...defaultIronCycle, iodide: -1 })).toThrow()
  expect(() => prepareIronCycle(defaultIronCycle).sample(Number.NaN)).toThrow()
})
