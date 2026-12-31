import { expect, it } from 'vitest'
import { lessonMatch } from './lessonSearch'

it('normalizes chemistry only for lookup and preserves symbols and charges', () => {
  expect(lessonMatch('紫杉醇与 H₂O', '紫杉醇 H2O')).toBe(true)
  expect(lessonMatch('铁 Fe³⁺', 'Fe^3+')).toBe(true)
  expect(lessonMatch('Fe²⁺', 'Fe³⁺')).toBe(false)
  expect(lessonMatch('Co', 'CO')).toBe(false)
  expect(lessonMatch('CO₂', 'CO')).toBe(false)
})
