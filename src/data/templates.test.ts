import { describe, expect, it } from 'vitest'
import { filterTemplates, templates } from './templates'

describe('template search', () => {
  it.each([
    ['CH₄', 'methane-tetrahedral'],
    ['H2O', 'water-bent'],
    ['孤电子对', 'ammonia-pyramidal'],
    ['金刚石', 'carbon-allotropes'],
  ])('finds %s by title, formula or knowledge point', (query, expectedId) => {
    expect(filterTemplates(templates, query, '全部').some((item) => item.id === expectedId)).toBe(true)
  })

  it('combines category and query filters', () => {
    expect(filterTemplates(templates, '结构', '晶体结构').map((item) => item.id)).toEqual(['carbon-allotropes'])
    expect(filterTemplates(templates, '不存在', '全部')).toEqual([])
  })
})
