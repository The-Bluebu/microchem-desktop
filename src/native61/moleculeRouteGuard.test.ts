import { describe, expect, it } from 'vitest'
import { resolveMoleculeOrStructureRoute } from './moleculeRouteGuard'
import type { TeachingTask } from './agent'

function task(input: {
  query?: string
  searchTerms?: string[]
  rows?: Array<{ id: string; title: string; aliases?: string[]; formulas: string[] }>
}): Pick<TeachingTask, 'hits' | 'query' | 'searchTerms'> {
  return {
    query: input.query ?? '',
    searchTerms: input.searchTerms ?? [],
    hits: (input.rows ?? []).map(row => ({
      score: 90,
      reason: 'test fixture',
      resource: {
        version: 1,
        id: row.id,
        kind: 'molecule',
        title: row.title,
        aliases: row.aliases ?? [],
        formulas: row.formulas,
        facts: [],
        sources: [],
        review: '待核对',
        target: row.id,
      },
    })),
  }
}

describe('molecule route capability and existing-resource guard', () => {
  it('routes an explicitly requested existing inorganic structure to the native structure selector', () => {
    const local = task({
      query: '请加入 NH₃ 分子的三维结构',
      searchTerms: ['氨分子结构'],
      rows: [{ id: 'catalog:ammonia', title: '氨', aliases: ['氨分子', 'ammonia'], formulas: ['NH₃'] }],
    })
    expect(resolveMoleculeOrStructureRoute(local, local.query, 'molecule')).toBe('structure')
  })

  it('routes an explicitly named existing structure to reuse without requiring a formula', () => {
    const local = task({
      query: '请展示氨分子并说明孤电子对',
      searchTerms: ['氨分子'],
      rows: [{ id: 'catalog:ammonia', title: '氨', aliases: ['氨分子'], formulas: ['NH₃'] }],
    })
    expect(resolveMoleculeOrStructureRoute(local, local.query, 'molecule')).toBe('structure')
  })

  it('recognizes a short formula against a returned candidate without treating project acronyms as formulas', () => {
    const carbonMonoxide = task({ query: '请展示 CO 分子', rows: [{ id: 'catalog:co', title: '一氧化碳', formulas: ['CO'] }] })
    expect(resolveMoleculeOrStructureRoute(carbonMonoxide, carbonMonoxide.query, 'molecule')).toBe('structure')

    const newOrganic = task({ query: '在 UI.1.3 中查找或构建紫杉醇分子结构', searchTerms: ['紫杉醇'] })
    expect(resolveMoleculeOrStructureRoute(newOrganic, newOrganic.query, 'molecule')).toBe('molecule')
  })

  it('does not auto-select multiple local structures sharing the requested formula', () => {
    const local = task({
      query: '查找 C2H6O 并在缺失时构建',
      searchTerms: ['C2H6O'],
      rows: [
        { id: 'catalog:ethanol', title: '乙醇', formulas: ['C₂H₆O'] },
        { id: 'catalog:ether', title: '二甲醚', formulas: ['C₂H₆O'] },
      ],
    })
    expect(resolveMoleculeOrStructureRoute(local, local.query, 'molecule')).toBe('explain')
  })

  it('keeps a missing neutral carbon-based molecule eligible for the guarded creation flow', () => {
    const local = task({ query: '查找或构建紫杉醇的中性分子结构', searchTerms: ['紫杉醇', 'paclitaxel'] })
    expect(resolveMoleculeOrStructureRoute(local, local.query, 'molecule')).toBe('molecule')
  })

  it('does not send a certainly non-carbon or charged formula to the organic proposal validator', () => {
    const nonCarbon = task({ query: '若缺少请构建 NH3 分子', searchTerms: ['NH3'] })
    const charged = task({ query: '若缺少请构建 NH4+ 离子', searchTerms: ['NH4+'] })
    expect(resolveMoleculeOrStructureRoute(nonCarbon, nonCarbon.query, 'molecule')).toBe('explain')
    expect(resolveMoleculeOrStructureRoute(charged, charged.query, 'molecule')).toBe('explain')
  })

  it('leaves unrelated action routes unchanged', () => {
    const local = task({ query: '解释 NH3' })
    expect(resolveMoleculeOrStructureRoute(local, local.query, 'explain')).toBe('explain')
  })

  it('opens one explicitly named local structure for a display request after the model selected a search route', () => {
    const local = task({
      query: '请把氨分子展示到当前画布',
      searchTerms: ['氨分子结构'],
      rows: [{ id: 'catalog:ammonia', title: '氨', aliases: ['氨分子'], formulas: ['NH₃'] }],
    })
    expect(resolveMoleculeOrStructureRoute(local, local.query, 'explain')).toBe('structure')
  })

  it('does not automatically open a candidate for a find-only request', () => {
    const local = task({
      query: '查找氨分子资源',
      searchTerms: ['氨分子'],
      rows: [{ id: 'catalog:ammonia', title: '氨', aliases: ['氨分子'], formulas: ['NH₃'] }],
    })
    expect(resolveMoleculeOrStructureRoute(local, local.query, 'explain')).toBe('explain')
  })
})
