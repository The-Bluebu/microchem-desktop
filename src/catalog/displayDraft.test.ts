import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CatalogRecord } from './api'
import { appendMaterial, canGrade, materialRef, type Material } from './displayDraft'
import { localizedName } from './localization'

const records = ['core-crystals', 'core-molecules', 'biomolecule-gallery'].flatMap(id => {
  const read = (file: string) => JSON.parse(readFileSync('public/content-packs/' + id + '/' + file + '.json', 'utf8'))
  const pack = read('manifest')
  return (read('entities') as CatalogRecord['entity'][]).map(entity => ({ entity, pack } as CatalogRecord))
})

describe('catalog presentation materials', () => {
  it('adds every displayable asset by provenance without granting grading rights', () => {
    const items = records.reduce<Material[]>(appendMaterial, [])
    expect(items.length).toBe(438)
    expect(records.some(canGrade)).toBe(false)
    for (const record of records) expect(appendMaterial(items, record)).toBe(items)
  })
  it('does not substitute changed assets or allow unsupported rendering', () => {
    const record = structuredClone(records[0]!)
    const ref = materialRef(record)
    record.pack.assetHashes[record.entity.structurePath] = '0'.repeat(64)
    expect(materialRef(record)).not.toBe(ref)
    record.entity.renderSupport.level = 'unsupported'
    expect(() => appendMaterial([], record)).toThrow()
  })
  it('marks missing formulas without deriving them from translated names', () => {
    const missing = records.find(r => r.entity.formula === 'formula unavailable')!
    expect(localizedName(missing.entity).formula).toBe('化学式待核实')
  })
})
