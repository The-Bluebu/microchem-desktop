import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CrystalStructureSchema } from '../../../crystals/schema'
import {
  countCrystalSites, crystalEvidenceCheckpoint, experimentalIds, graphiteBasalRepeat, idealSalt, idealSaltCounts, localCrystalGeometry,
} from './crystalEvidenceModel'

function loadFixture(id: string) {
  const file = new URL('../../../../public/crystal-library/v1/structures/' + id + '.json', import.meta.url)
  return CrystalStructureSchema.parse(JSON.parse(readFileSync(file, 'utf-8')))
}

describe('quantitative crystal evidence from included COD files', () => {
  const diamond = loadFixture(experimentalIds.diamond)
  const graphite = loadFixture(experimentalIds.graphite)
  const salt = loadFixture(experimentalIds.salt)

  it('reconstructs tetrahedral diamond and separates the next neighbor shell', () => {
    const result = localCrystalGeometry(diamond, 'C:0')
    expect(result.shells.map((shell) => shell.length)).toEqual([4, 12])
    expect(result.shells[0]![0]!.distance).toBeCloseTo(diamond.cell.a * Math.sqrt(3) / 4, 9)
    expect(result.shells[1]![0]!.distance).toBeCloseTo(diamond.cell.a / Math.sqrt(2), 9)
    expect(result.angles).toHaveLength(6)
    result.angles.forEach((angle) => expect(angle).toBeCloseTo(109.47122, 4))
  })

  it('preserves the 3R rhombohedral setting and independent basal distance', () => {
    expect(graphite.phase).toContain('3R')
    const result = localCrystalGeometry(graphite, 'C1:0')
    expect(result.shells[0]).toHaveLength(3)
    expect(result.shells[0]![0]!.distance).toBeCloseTo(1.42, 2)
    expect(result.angles).toHaveLength(3)
    result.angles.forEach((angle) => expect(angle).toBeCloseTo(119.85, 0))
    const { a, alpha } = graphite.cell
    const predicted = a * Math.sqrt((1 + 2 * Math.cos(alpha * Math.PI / 180)) / 3)
    expect(graphiteBasalRepeat(graphite)).toBeCloseTo(predicted, 8)
    expect(graphiteBasalRepeat(graphite)).toBeCloseTo(3.35, 1)
    expect(() => graphiteBasalRepeat(diamond)).toThrow('石墨 3R')
  })

  it('reconciles both NaCl counting paths even when the origins exchange displayed species', () => {
    const actual = countCrystalSites(salt)
    const ideal = countCrystalSites(idealSalt)
    expect(idealSaltCounts).toEqual({ Na: 4, Cl: 4 })
    expect(actual.halfOpen).toEqual({ Na: 4, Cl: 4 })
    expect(ideal.halfOpen).toEqual(actual.halfOpen)
    expect(actual.weighted).toEqual(actual.halfOpen)
    expect(ideal.weighted).toEqual(ideal.halfOpen)
    expect(actual.shown).toEqual({ Na: 14, Cl: 13 })
    expect(ideal.shown).toEqual({ Cl: 14, Na: 13 })
  })

  it('keeps experimental angstroms separate from the ideal metric', () => {
    for (const model of [salt, idealSalt]) {
      for (const element of ['Na', 'Cl']) {
        const site = model.basis.find((entry) => entry.element === element)!
        const [first, second] = localCrystalGeometry(model, site.id).shells
        expect(first).toHaveLength(6)
        expect(second).toHaveLength(12)
        expect(first!.every((neighbor) => neighbor.element !== element)).toBe(true)
        expect(second!.every((neighbor) => neighbor.element === element)).toBe(true)
        expect(first![0]!.distance).toBeCloseTo(model.cell.a / 2, 8)
        expect(second![0]!.distance).toBeCloseTo(model.cell.a / Math.sqrt(2), 8)
      }
    }
    expect(salt.cell.unit).toBe('angstrom')
    expect(idealSalt.cell.unit).toBe('normalized')
    expect(salt.source?.recordId).toBe('9003308')
    expect(idealSalt.source).toBeNull()
  })

  it('validates only reproducible range and teaching branch settings for saved lessons', () => {
    expect(crystalEvidenceCheckpoint.parse({ material: 'ideal-salt', shell: 2, revealed: true }))
      .toEqual({ material: 'ideal-salt', shell: 2, revealed: true })
    expect(crystalEvidenceCheckpoint.safeParse({ material: 'unknown', shell: 3, revealed: false }).success).toBe(false)
  })
})
