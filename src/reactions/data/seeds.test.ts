import { describe, expect, it } from 'vitest'
import { reactionSignature, validateReaction } from '../core'
import { flagshipSeedLinks, reactionSeedAudit, reactionSeeds } from './seeds'

describe('v3 appendix import', () => {
  it('accounts for every annex row and rejects unresolved polymer and grouped candidates', () => {
    expect(reactionSeedAudit).toHaveLength(214)
    expect(new Set(reactionSeedAudit.map((item) => item.id)).size).toBe(214)
    expect(reactionSeedAudit.filter((item) => item.status === 'invalid')).toEqual([])
    expect(reactionSeedAudit.filter((item) => item.status === 'unresolved').map((item) => item.id)).toEqual([
      'v3-seed-f-35', 'v3-seed-f-38', 'v3-seed-f-39', 'v3-seed-f-40', 'v3-seed-f-41', 'v3-seed-f-42',
    ])
    expect(reactionSeedAudit.filter((item) => item.status === 'duplicate')).toHaveLength(21)
    expect(reactionSeeds).toHaveLength(187)
    expect(new Set(reactionSeeds.map((record) => reactionSignature(record))).size).toBe(reactionSeeds.length)
  })

  it('keeps conservation findings distinct from independent provenance and teacher review', () => {
    for (const record of reactionSeeds) {
      expect(validateReaction(record).valid, record.id).toBe(true)
      expect(record.reviewState).toEqual({ evidence: 'unreviewed', teacher: 'unreviewed' })
      expect(record.sources?.[0]).toMatchObject({ kind: 'authored' })
      expect(record.sources?.[0]?.locator).toContain('第')
    }
    for (const id of Object.keys(flagshipSeedLinks)) expect(reactionSeeds.some((record) => record.id === id)).toBe(true)
  })

  it('preserves linked chemistry expressions and distinct isomers and charge states', () => {
    const composition = (id: string) => reactionSeeds.find((record) => record.id === 'v3-seed-' + id)
    expect(composition('a-01')?.equationVariants).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'v3-seed-d-33', kind: 'condition' }),
      expect.objectContaining({ id: 'v3-seed-e-15', kind: 'reverse' }),
    ]))
    expect(composition('f-34')?.products).toEqual([
      expect.objectContaining({ speciesId: 'glucose', formula: 'C₆H₁₂O₆', coefficient: 1 }),
      expect.objectContaining({ speciesId: 'fructose', formula: 'C₆H₁₂O₆', coefficient: 1 }),
    ])
    expect(composition('f-31')?.products[0]).toMatchObject({
      speciesId: 'alanine-cation', formula: 'C₃H₈NO₂⁺', displayFormula: 'CH₃CH(NH₃⁺)COOH',
    })
    expect(composition('e-13')?.reactants[0]?.phase).toBeUndefined()
    expect(composition('a-33')?.reactants[0]?.phase).toBe('s')
  })
})
