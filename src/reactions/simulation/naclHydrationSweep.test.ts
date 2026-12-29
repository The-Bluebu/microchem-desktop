import { expect, it } from 'vitest'
import { defaults } from './model'
import { createHydrationSampler } from './naclHydrationSweep'

it('balances solid, hydrated ions and water-based molality across the saturation boundary', () => {
  for (const first of [0, 3.6, 4]) {
    for (const second of [0, 10, 90]) {
      const sample = createHydrationSampler({ ...defaults, first, second })
      for (let i = 0; i <= 100; i++) {
        const { amounts, extent, hydration } = sample(i / 100)
        const mol = Math.min(first, .36 * (10 + second)) * i / 100 / 58.44
        expect(extent).toBeCloseTo(mol, 12)
        if (amounts['sodium-chloride'] === undefined || amounts.chloride === undefined) throw new Error('缺少盐或氯离子库存')
        expect(amounts['sodium-chloride'] + amounts.chloride).toBeCloseTo(first / 58.44, 12)
        expect(amounts['sodium-ion']).toBe(amounts.chloride)
        expect(hydration.molality).toBeCloseTo(1000 * mol / (10 + second), 11)
      }
    }
  }
})

it('handles exact saturation and bounds extra water from a shared project parameter', () => {
  expect(createHydrationSampler({ ...defaults, first: 3.6, second: 0 })(1).hydration)
    .toMatchObject({ saturatedAtEnd: true, solidG: 0 })
  expect(createHydrationSampler({ ...defaults, first: 0, second: 200 })(1).hydration)
    .toMatchObject({ waterG: 100, ions: [], molality: 0 })
})
