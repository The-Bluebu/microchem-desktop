import { describe, expect, it } from 'vitest'
import { evaluateGraph, formalChargeRule, formulaRule, graphIntegrityRule, lonePairsRule, octetRule, targetRule, valenceRule, vseprRule } from './rules'
import { answerGraphs, builtinTasks } from './tasks'
import { graphFromAtoms } from './graph'

const task = (id: string) => builtinTasks.find((item) => item.id === id)!

describe('graph.integrity', () => {
  it('accepts one connected graph', () => expect(graphIntegrityRule.evaluate({ graph: answerGraphs.water, task: null })[0]?.severity).toBe('success'))
  it('rejects disconnected fragments and locates atoms', () => { const output = graphIntegrityRule.evaluate({ graph: graphFromAtoms(['H', 'H'], []), task: null })[0]!; expect(output.severity).toBe('error'); expect(output.atomIds).toHaveLength(2) })
  it('rejects the empty boundary', () => expect(graphIntegrityRule.evaluate({ graph: graphFromAtoms([], []), task: null })[0]?.studentMessage).toContain('空'))
})

describe('valence.common', () => {
  it('accepts methane carbon', () => expect(valenceRule.evaluate({ graph: answerGraphs.methane, task: null }).filter((item) => item.severity === 'error')).toHaveLength(0))
  it('pinpoints five-bond carbon', () => { const graph = graphFromAtoms(['C', 'H', 'H', 'H', 'H', 'H'], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1]]); const output = valenceRule.evaluate({ graph, task: null }).find((item) => item.severity === 'error')!; expect(output.atomIds).toEqual(['a0']); expect(output.studentMessage).toContain('总键级为 5') })
  it('allows predefined expanded-valence P boundary', () => { const graph = graphFromAtoms(['P', 'F', 'F', 'F', 'F', 'F'], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1]], { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3 }); expect(valenceRule.evaluate({ graph, task: null }).some((item) => item.atomIds.includes('a0'))).toBe(false) })
})

describe('charge.formal', () => {
  it('accepts water electron bookkeeping', () => expect(formalChargeRule.evaluate({ graph: answerGraphs.water, task: task('build-water') })[0]?.severity).toBe('success'))
  it('explains a mismatched oxygen charge', () => { const graph = structuredClone(answerGraphs.water); graph.atoms[0]!.formalCharge = 1; expect(formalChargeRule.evaluate({ graph, task: task('build-water') }).some((item) => item.atomIds.includes('a0'))).toBe(true) })
  it('accepts teacher-reviewed ammonium charge exception', () => expect(formalChargeRule.evaluate({ graph: answerGraphs.ammonium, task: task('teacher-approved-ion') })[0]?.severity).toBe('success'))
})

describe('electrons.octet', () => {
  it('accepts hydrogen duet and water octets', () => expect(octetRule.evaluate({ graph: answerGraphs.water, task: null })).toEqual([]))
  it('rejects hydrogen with excess electrons', () => { const graph = graphFromAtoms(['H', 'H'], [[0, 1, 1]], { 0: 1 }); expect(octetRule.evaluate({ graph, task: null }).some((item) => item.atomIds.includes('a0') && item.severity === 'error')).toBe(true) })
  it('allows predefined sulfur expanded-octet exception without claiming universality', () => { const graph = graphFromAtoms(['S', 'F', 'F', 'F', 'F', 'F', 'F'], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1], [0, 6, 1]], { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3 }); expect(octetRule.evaluate({ graph, task: null }).some((item) => item.atomIds.includes('a0'))).toBe(false) })
})

describe('lone-pairs.count', () => {
  it('accepts both lone pairs on water oxygen', () => expect(lonePairsRule.evaluate({ graph: answerGraphs.water, task: null })).toEqual([]))
  it('finds a missing pair', () => { const graph = structuredClone(answerGraphs.water); graph.atoms[0]!.lonePairs = 1; expect(lonePairsRule.evaluate({ graph, task: null })[0]?.studentMessage).toContain('应有 2 对') })
  it('handles charged ammonium boundary', () => expect(lonePairsRule.evaluate({ graph: answerGraphs.ammonium, task: null })).toEqual([]))
})

describe('vsepr.geometry', () => {
  it('suggests tetrahedral methane', () => expect(vseprRule.evaluate({ graph: answerGraphs.methane, task: null })[0]?.studentMessage).toContain('正四面体'))
  it('suggests pyramidal ammonia', () => expect(vseprRule.evaluate({ graph: answerGraphs.ammonia, task: null })[0]?.studentMessage).toContain('三角锥'))
  it('counts a double bond as one domain for linear CO2', () => expect(vseprRule.evaluate({ graph: answerGraphs.carbonDioxide, task: null })[0]?.studentMessage).toContain('直线形'))
})

describe('formula.match', () => {
  it('normalizes subscript target formula', () => expect(formulaRule.evaluate({ graph: answerGraphs.water, task: task('build-water') })[0]?.severity).toBe('success'))
  it('rejects wrong atom count', () => expect(formulaRule.evaluate({ graph: answerGraphs.ammonia, task: task('build-water') })[0]?.severity).toBe('error'))
  it('skips formula when task permits several formulas', () => expect(formulaRule.evaluate({ graph: answerGraphs.ethene, task: task('carbon-carbon-bonds') })).toEqual([]))
})

describe('graph.target and verdict classes', () => {
  it('matches exact target', () => expect(targetRule.evaluate({ graph: answerGraphs.ethanol, task: task('ethanol-vs-ether') })[0]?.severity).toBe('success'))
  it('distinguishes ethanol from dimethyl ether despite same formula', () => expect(targetRule.evaluate({ graph: answerGraphs.dimethylEther, task: task('ethanol-vs-ether') })[0]?.severity).toBe('error'))
  it('accepts multiple configured hydrocarbon answers', () => expect(targetRule.evaluate({ graph: answerGraphs.ethyne, task: task('carbon-carbon-bonds') })[0]?.severity).toBe('success'))
  it('separates invalid, legal non-target, equivalent and out-of-scope', () => {
    const fiveBond = graphFromAtoms(['C', 'H', 'H', 'H', 'H', 'H'], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1]])
    expect(evaluateGraph(fiveBond, task('repair-five-bond-carbon')).verdict).toBe('invalid')
    expect(evaluateGraph(answerGraphs.dimethylEther, task('ethanol-vs-ether')).verdict).toBe('valid-non-target')
    expect(['correct-exact', 'correct-equivalent']).toContain(evaluateGraph(answerGraphs.water, task('build-water')).verdict)
    expect(evaluateGraph(answerGraphs.nitrateRepresentative, task('honest-out-of-scope')).verdict).toBe('out-of-scope')
  })
})
