import { describe, expect, it } from 'vitest'
import type { ChemicalEntity } from '../schema/lessonSchema'
import { areIsomorphic, graphFormula, graphFromAtoms, graphFromMolfile, graphToSerializableMolfile } from './graph'
import { createHistory, currentGraph, execute, redo, undo } from './history'
import { answerGraphs, builtinTasks, chemicalEntityToTask } from './tasks'
import { AttemptSchema, BuilderStateSchema, MolecularGraphSchema, StudentTaskSchema } from './schema'

describe('graph isomorphism', () => {
  it('ignores atom order, ids, coordinates and rotation', () => {
    const reordered = graphFromAtoms(['H', 'O', 'H'], [[1, 0, 1], [1, 2, 1]], { 1: 2 })
    reordered.atoms.forEach((atom, index) => { atom.id = `different-${index}`; atom.x *= -1; atom.y += 300 })
    reordered.bonds.forEach((bond, index) => { bond.id = `edge-${index}`; bond.atom1Id = reordered.atoms[index === 0 ? 1 : 2]!.id; bond.atom2Id = reordered.atoms[index === 0 ? 0 : 1]!.id })
    expect(areIsomorphic(answerGraphs.water, reordered, true)).toBe(true)
  })
  it('distinguishes structural isomers', () => expect(areIsomorphic(answerGraphs.ethanol, answerGraphs.dimethylEther)).toBe(false))
  it('distinguishes bond orders', () => expect(areIsomorphic(answerGraphs.ethane, answerGraphs.ethene)).toBe(false))
})

describe('pedagogical formula display', () => {
  it.each([[answerGraphs.methane, 'CH4'], [answerGraphs.ammonia, 'NH3'], [answerGraphs.water, 'H2O'], [answerGraphs.ammonium, 'NH4']] as const)('renders common classroom formula order', (graph, formula) => expect(graphFormula(graph)).toBe(formula))
})

describe('command/history integrity', () => {
  it('survives 100 edits then complete undo and redo without ghost atoms', () => {
    let history = createHistory(graphFromAtoms([], []))
    for (let index = 0; index < 100; index += 1) history = execute(history, `edit ${index}`, graphFromAtoms(Array.from({ length: (index % 9) + 1 }, () => 'C'), []))
    expect(currentGraph(history).atoms).toHaveLength(1)
    for (let index = 0; index < 100; index += 1) history = undo(history)
    expect(currentGraph(history).atoms).toHaveLength(0)
    for (let index = 0; index < 100; index += 1) history = redo(history)
    expect(currentGraph(history).atoms).toHaveLength(1)
    expect(new Set(currentGraph(history).atoms.map((atom) => atom.id)).size).toBe(currentGraph(history).atoms.length)
  })
  it('drops redo branch after a new command', () => { let history = createHistory(answerGraphs.water); history = execute(history, 'next', answerGraphs.ammonia); history = undo(history); history = execute(history, 'branch', answerGraphs.methane); expect(history.entries).toHaveLength(2); expect(currentGraph(history).atoms).toHaveLength(5) })
})

describe('strict schemas and lossless conversion', () => {
  it('validates all ten authored tasks', () => { expect(builtinTasks).toHaveLength(10); builtinTasks.forEach((task) => expect(StudentTaskSchema.parse(task)).toEqual(task)) })
  it('rejects duplicate bonds at runtime', () => { const graph = structuredClone(answerGraphs.water); graph.bonds.push({ ...graph.bonds[0]!, id: 'duplicate' }); expect(MolecularGraphSchema.safeParse(graph).success).toBe(false) })
  it('round-trips a molecular graph through V2000 molfile', () => expect(areIsomorphic(graphFromMolfile(graphToSerializableMolfile(answerGraphs.ammonium))!, answerGraphs.ammonium)).toBe(true))
  it('copies ChemicalEntity target graph without loss', () => {
    const entity: ChemicalEntity = { id: 'entity-water', nameZh: '水', nameEn: 'Water', formula: 'H₂O', structurePath: '/structures/h2o.xyz', format: 'xyz', sourceNote: 'test', reviewStatus: 'reviewed', version: '1.2.3', molecularGraph: answerGraphs.water }
    const task = chemicalEntityToTask(entity)
    expect(task.sourceEntityId).toBe(entity.id)
    expect(task.targets[0]?.graph).toEqual(entity.molecularGraph)
  })
  it('validates BuilderState and Attempt runtime schemas', () => {
    expect(BuilderStateSchema.safeParse({ schemaVersion: '1.0.0', graph: answerGraphs.water, selectedAtomIds: [], selectedBondId: null, rotationDegrees: 0, pendingLayout: null }).success).toBe(true)
    expect(AttemptSchema.safeParse({ schemaVersion: '1.0.0', id: 'attempt', taskId: null, taskVersion: null, ruleVersion: '3.0.0', startedAt: new Date().toISOString(), submittedAt: null, graph: answerGraphs.water, history: [], hintEvents: [], submissionCount: 0, verdict: null, results: [], backendVerdict: null, frontendBackendConflict: false }).success).toBe(true)
  })
})
