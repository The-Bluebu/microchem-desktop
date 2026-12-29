import { describe, expect, it } from 'vitest'
import { parseFormula } from '../../core'
import { atomLedger, atomTally, connectedGroups, linkedAtoms, mappingCsv, pathways } from './organicPathwayModel'

function signature({ elements, charge }: { elements: Readonly<Record<string, number>>; charge: number }) {
  return JSON.stringify([Object.entries(elements).filter(([, count]) => count > 0).sort(), charge])
}

describe('mapped substitution and elimination endpoints', () => {
  it('preserves every explicit atom and total charge and gives the catalogued molecule groups', () => {
    for (const path of Object.values(pathways)) {
      expect(path.end.atoms.map(({ id, element }) => [id, element])).toEqual(path.start.atoms.map(({ id, element }) => [id, element]))
      expect(atomTally(path.start.atoms)).toEqual(atomTally(path.end.atoms))
      expect(atomTally(path.end.atoms).charge).toBe(-1)
      for (const [graph, terms] of [[path.start, path.record.reactants], [path.end, path.record.products]] as const) {
        const catalogued = terms.flatMap((term) => {
          const { atoms, charge } = parseFormula(term.formula)
          return Array.from({ length: term.coefficient }, () => signature({ elements: atoms, charge }))
        }).sort()
        const groups = connectedGroups(graph).map((group) => signature(atomTally(group))).sort()
        expect(groups).toEqual(catalogued)
        const ids = new Set(graph.atoms.map(({ id }) => id))
        expect(ids.size).toBe(graph.atoms.length)
        expect(graph.bonds.every(({ a, b }) => a !== b && ids.has(a) && ids.has(b))).toBe(true)
        for (const { id, element, charge } of graph.atoms) {
          const bondOrder = linkedAtoms(graph, id).reduce((total, relation) => total + relation.order, 0)
          expect(bondOrder).toBe(({ C: 4, H: 1, O: 2, Br: 1 })[element] + charge)
        }
      }
    }
  })

  it('moves only the catalogued set of bonds and does not lose the eliminated proton or leaving group', () => {
    const substitution = pathways.substitution
    const elimination = pathways.elimination
    expect(substitution.changes).toEqual([
      { a: 'C2', b: 'Br', from: 1, to: 0 }, { a: 'C2', b: 'O', from: 0, to: 1 },
    ])
    expect(elimination.changes).toHaveLength(4)
    expect(elimination.changes).toContainEqual({ a: 'C2', b: 'C3', from: 1, to: 2 })
    expect(atomLedger(elimination, 'H31')).toEqual({
      before: [{ neighbor: 'C3', order: 1 }], after: [{ neighbor: 'O', order: 1 }], chargeBefore: 0, chargeAfter: 0,
    })
    for (const path of [substitution, elimination]) {
      expect(atomLedger(path, 'Br')).toEqual({ before: [{ neighbor: 'C2', order: 1 }], after: [], chargeBefore: 0, chargeAfter: -1 })
      expect(atomLedger(path, 'O')).toMatchObject({ chargeBefore: -1, chargeAfter: 0 })
    }
    expect(substitution.stereo).toContain('构型反转')
    expect(elimination.stereo).toContain('E/Z')
  })

  it('exports all atom IDs, neighbors, charge changes and original sources in a BOM-prefixed CSV', () => {
    const csv = mappingCsv()
    const rows = csv.trimEnd().split('\r\n')
    expect(csv.charCodeAt(0)).toBe(0xFEFF)
    expect(rows).toHaveLength(1 + pathways.substitution.start.atoms.length + pathways.elimination.start.atoms.length)
    expect(rows.some((r) => r.includes('"H31","H","C3(1)","O(1)","0","0"'))).toBe(true)
    expect(csv).toContain('11-2-the-sn2-reaction')
    expect(csv).toContain('11-7-elimination-reactions-zaitsevs-rule')
  })
})
