import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { measureMolecularAngle, measureMolecularRange, moleculeIds, molecules, readMoleculeXyz } from './molecularShapesModel'

const projectPublic = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../public')
const load = (id: 'ch4' | 'nh3' | 'h2o') => readMoleculeXyz(id,
  readFileSync(resolve(projectPublic, molecules[id].xyzPath.slice(1)), 'utf8'))

describe('local XYZ molecular geometry', () => {
  it('computes all hydrogen pairs from the shipped coordinates', () => {
    const [methane, ammonia, water] = moleculeIds.map((id) => measureMolecularRange(load(id))!)
    expect(methane?.count).toBe(6)
    expect(methane?.min).toBeCloseTo(109.4712, 3)
    expect(methane?.max).toBeCloseTo(methane!.min, 8)
    expect(ammonia?.count).toBe(3)
    expect(ammonia?.min).toBeGreaterThan(106)
    expect(ammonia?.max).toBeLessThan(108)
    expect(water?.count).toBe(1)
    expect(water?.min).toBeGreaterThan(104)
    expect(water?.max).toBeLessThan(105)
    expect(methane!.min).toBeGreaterThan(ammonia!.max)
    expect(ammonia!.min).toBeGreaterThan(water!.max)
  })

  it('keeps the angle under view rotation and refuses duplicate or central atoms', () => {
    const model = load('h2o')
    const rotated = readMoleculeXyz('h2o', '3\nRotated coordinates\nO 0 0 0\nH 0 0.586 -0.757\nH 0 0.586 0.757')
    expect(measureMolecularAngle(model, [1, 2])).toBeCloseTo(measureMolecularAngle(rotated, [1, 2])!, 8)
    expect(measureMolecularAngle(model, [1, 1])).toBeUndefined()
    expect(measureMolecularAngle(model, [0, 1])).toBeUndefined()
  })

  it('rejects inconsistent coordinates rather than silently showing a reference value', () => {
    expect(() => readMoleculeXyz('ch4', '1\nwrong count\nC 0 0 0')).toThrow('原子数')
    expect(() => readMoleculeXyz('h2o', '3\nwrong atom\nN 0 0 0\nH 1 0 0\nH 0 1 0')).toThrow('元素')
    expect(() => readMoleculeXyz('h2o', '3\nbad coordinate\nO 0 0 0\nH 1 0 0\nH NAN 1 0')).toThrow('坐标')
  })
})
