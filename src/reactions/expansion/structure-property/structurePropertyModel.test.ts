import { expect, it } from 'vitest'
import { exportPolarityEvidence, polarityCorrectAnswer, projectVector, vectorConstruction } from './structurePropertyModel'

it('cancels equal bond arrows only after including the full symmetric structure', () => {
  expect(vectorConstruction('co2', .5).total).toEqual([1, 0, 0])
  expect(vectorConstruction('co2', 1).magnitude).toBe(0)
  expect(vectorConstruction('ch4', .75).magnitude).toBeCloseTo(.25, 12)
  expect(vectorConstruction('ch4', 1).magnitude).toBe(0)
  expect(polarityCorrectAnswer('co2')).toBe('cancels')
  expect(polarityCorrectAnswer('ch4')).toBe('cancels')
})

it('retains a three-dimensional result independently of whether the projection conceals it', () => {
  const { total, magnitude } = vectorConstruction('ocs', 1)
  expect(total).toEqual([.8, 0, 0])
  expect(Math.hypot(...projectVector(total, 90))).toBeCloseTo(0, 12)
  expect(magnitude).toBe(.8)
  expect(vectorConstruction('so2', 1).magnitude).toBeCloseTo(2 * Math.cos(119.5 * Math.PI / 360), 12)
  expect(vectorConstruction('ch3cl', 1).magnitude).toBeCloseTo(1.25, 12)
  for (const molecule of ['ocs', 'so2', 'ch3cl'] as const) expect(polarityCorrectAnswer(molecule)).toBe('polar')
  expect(() => vectorConstruction('ocs', Number.NaN)).toThrow(RangeError)
})

it('exports independent gas-phase evidence with its units alongside the relative model', () => {
  const csv = exportPolarityEvidence('ocs', .75)
  expect(csv).toContain('"当前相对合成量","0.9"')
  expect(csv).toContain('"永久偶极矩（D）"')
  expect(csv).toContain('"定量实测汇编","0.715"')
  expect(csv).toContain('casno=463581#NISTtriatomic')
})
