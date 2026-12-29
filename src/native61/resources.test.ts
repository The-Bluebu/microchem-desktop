import { describe, expect, it } from 'vitest'
import type { SourceRecord } from '../scene/ui/sources'
import { sourceRecordForResource } from './resources'

function crystalSource(id: string, structureId: string, formula = 'NaCl') {
  return {
    id,
    kind: 'crystal',
    name: '氯化钠晶体（岩盐型）',
    formula,
    search: ['NaCl', '氯化钠', '岩盐型'],
    category: '离子晶体',
    source: 'COD 9003308',
    revision: 'test',
    limitation: '仅用于映射测试',
    review: '机器校验 · 待教师审核',
    references: [],
    candidate: { structureId },
  } as unknown as SourceRecord
}

describe('native resource source resolution', () => {
  it('resolves catalog crystal IDs to one canonical source by exact structure ID', () => {
    const source = crystalSource('crystal-sodium-chloride-halite', 'cod-9003308')

    expect(sourceRecordForResource({ id: 'catalog:cod-9003308', kind: 'crystal' }, [source])).toBe(source)
  })

  it('fails closed when multiple crystal sources claim the same structure ID', () => {
    const sources = [
      crystalSource('crystal-sodium-chloride-halite', 'cod-9003308'),
      crystalSource('another-crystal-record', 'cod-9003308'),
    ]

    expect(sourceRecordForResource({ id: 'catalog:cod-9003308', kind: 'crystal' }, sources)).toBeUndefined()
  })

  it('does not join crystal records by formula or display name', () => {
    const source = crystalSource('crystal-rock-salt', 'cod-different-entry')

    expect(sourceRecordForResource({ id: 'catalog:cod-9003308', kind: 'crystal' }, [source])).toBeUndefined()
  })

  it('keeps exact molecule mappings kind-specific', () => {
    const molecule = {
      id: 'h2o',
      kind: 'molecule',
      name: '水',
      formula: 'H₂O',
      search: ['water'],
      category: '分子',
      source: 'test',
      revision: 'test',
      limitation: '',
      review: 'test',
      references: [],
    } as unknown as SourceRecord

    expect(sourceRecordForResource({ id: 'catalog:h2o', kind: 'molecule' }, [molecule])).toBe(molecule)
    expect(sourceRecordForResource({ id: 'catalog:h2o', kind: 'crystal' }, [molecule])).toBeUndefined()
  })
})
