import { generatePacking, packingContacts, packingLayer } from '../../workbench/packing'
import { packingFacts } from '../../workbench/rules'
import { MAX_TANGENT_SPHERES } from '../../workbench/tangentRenderer'

export const MAX_PACKING_LAYERS = Math.floor(MAX_TANGENT_SPHERES / 4)
export type PackingKind = 'FCC' | 'HCP'

// Take the same contiguous 2-by-2 lattice patch in each layer of the established teaching model.
const patchIndices = new Set([1, 2, 4, 5])

export function packingSnapshot(kind: PackingKind, addedLayers: number, hidden: readonly number[]) {
  const layers = Array.from({ length: addedLayers }, (_, index) => ({
    index,
    letter: packingLayer(kind, index),
    visible: !hidden.includes(index),
  }))
  const built = generatePacking(kind, addedLayers, 1).filter((_, index) => patchIndices.has(index % 9))
  const spheres = built.filter((sphere) => layers[sphere.index]?.visible)
  return {
    layers,
    built,
    spheres,
    contacts: packingContacts(spheres),
    facts: packingFacts[kind],
    sequence: kind === 'FCC' ? 'ABCABC…' : 'ABABAB…',
  }
}
