import { describe, expect, it } from 'vitest'
import { resolveStructureSelection } from './structureSelection'
import type { TeachingTask } from './agent'

function task(query: string, rows: Array<{ id: string; title: string; formula: string; score: number; kind?: 'molecule' | 'crystal' }>): Pick<TeachingTask, 'query' | 'originalQuestion' | 'hits'> {
  return {
    query,
    originalQuestion: query,
    hits: rows.map(row => ({
      resource: {
        version: 1,
        id: row.id,
        kind: row.kind ?? 'molecule',
        title: row.title,
        aliases: [],
        formulas: [row.formula],
        sources: [],
        facts: [],
        review: '待审核',
        target: row.id,
      },
      score: row.score,
      reason: 'test evidence',
    })),
  }
}

describe('generic native structure selection', () => {
  it('keeps one locally ranked record when the model selects duplicate sources for one molecule', () => {
    const value = task('请将 NH₃ 氨分子加入画布观察孤电子对。', [
      { id: 'structure:nh3', title: '氨', formula: 'NH₃', score: 100 },
      { id: 'catalog:ammonia', title: '氨', formula: 'NH3', score: 97 },
    ])

    expect(resolveStructureSelection(value, ['catalog:ammonia', 'structure:nh3'])).toEqual({
      ids: ['structure:nh3'],
      notice: '本机候选中有多个同名同式分子来源；已按本地检索排序选用首位来源，未重复加入画布。',
    })
  })

  it('preserves two distinct structures for an explicit natural-language comparison', () => {
    const value = task('把 H₂O 和 CO₂ 并排展示，比较空间构型。', [
      { id: 'structure:water', title: '水', formula: 'H₂O', score: 100 },
      { id: 'structure:co2', title: '二氧化碳', formula: 'CO₂', score: 99 },
    ])
    expect(resolveStructureSelection(value, ['structure:water', 'structure:co2'])).toEqual({
      ids: ['structure:water', 'structure:co2'],
    })
  })

  it('does not merge distinct isomer names just because the formulas match', () => {
    const value = task('请加入 C₈H₁₀ 结构观察。', [
      { id: 'structure:o-xylene', title: '邻二甲苯', formula: 'C₈H₁₀', score: 99 },
      { id: 'structure:p-xylene', title: '对二甲苯', formula: 'C8H10', score: 98 },
    ])
    expect(resolveStructureSelection(value, ['structure:o-xylene', 'structure:p-xylene'])).toEqual({
      error: '教师要求单一结构，但 Agent 选出了多个不同或无法合并的对象；请收窄请求或明确要求比较。画布未更改。',
    })
  })

  it('rejects foreign or repeated ids before opening a native preview', () => {
    const value = task('展示水分子。', [{ id: 'structure:water', title: '水', formula: 'H₂O', score: 100 }])
    expect(resolveStructureSelection(value, ['structure:water', 'unknown'])).toEqual({
      error: '模型选择了当前本机候选之外的结构；未更改画布。',
    })
    expect(resolveStructureSelection(value, ['structure:water', 'structure:water'])).toEqual({
      error: '结构选择数量或资源标识无效；未更改画布。',
    })
  })
})
