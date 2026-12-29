import type { HistoryEntry, MolecularGraph } from './schema'
import { cloneGraph } from './graph'

export interface GraphHistory {
  entries: HistoryEntry[]
  index: number
}

function entry(label: string, graph: MolecularGraph): HistoryEntry {
  return { id: crypto.randomUUID(), timestamp: new Date().toISOString(), label, graph: cloneGraph(graph) }
}

export function createHistory(graph: MolecularGraph): GraphHistory {
  return { entries: [entry('开始搭建', graph)], index: 0 }
}

export function execute(history: GraphHistory, label: string, graph: MolecularGraph): GraphHistory {
  const active = history.entries.slice(0, history.index + 1)
  return { entries: [...active, entry(label, graph)], index: active.length }
}

export function undo(history: GraphHistory): GraphHistory {
  return { ...history, index: Math.max(0, history.index - 1) }
}

export function redo(history: GraphHistory): GraphHistory {
  return { ...history, index: Math.min(history.entries.length - 1, history.index + 1) }
}

export function currentGraph(history: GraphHistory): MolecularGraph {
  return cloneGraph(history.entries[history.index]!.graph)
}
