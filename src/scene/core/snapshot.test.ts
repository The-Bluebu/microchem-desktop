import { expect, it } from 'vitest'
import { createSceneDocument, createSceneHistory, decodeSceneDocument, encodeSceneDocument, executeSceneCommands } from './index'
import { isMoleculeSnapshotSdf } from './snapshot'

const v2000 = [
  'H₂ fixture', 'Microchem', '',
  '  2  1  0  0  0  0  0  0  0  0999 V2000',
  '    0.0000    0.0000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '    0.7414    0.0000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0  0  0  0', 'M  END', '$$$$', '',
].join('\r\n')
const v3000 = [
  'H₂ fixture', 'Microchem', '',
  '  0  0  0     0  0            999 V3000',
  'M  V30 BEGIN CTAB', 'M  V30 COUNTS 2 1 0 0 0',
  'M  V30 BEGIN ATOM', 'M  V30 1 H 0 0 0 0', 'M  V30 2 H 0.7414 0 0 0', 'M  V30 END ATOM',
  'M  V30 BEGIN BOND', 'M  V30 1 1 1 2', 'M  V30 END BOND',
  'M  V30 END CTAB', 'M  END', '$$$$', '',
].join('\n')

it('saves one SDF record with model source revision and retains old documents', () => {
  const empty = createSceneHistory(createSceneDocument())
  const snapshot = { format: 'sdf' as const, data: v2000, formula: 'H2', name: '氢气', normalizedSmiles: '[H][H]' }
  for (const data of [v2000, v3000]) {
    const changed = executeSceneCommands(empty, [{
      type: 'structure.add',
      structure: {
        id: 'h2', title: '氢气', sourceId: 'local-h2', kind: 'molecule',
        sourceRevision: 'chemistry-data-1', snapshot: { ...snapshot, data },
      },
    }])
    const restored = decodeSceneDocument(encodeSceneDocument(changed.document))
    expect(restored.structures[0]?.snapshot).toEqual({ ...snapshot, data })
    expect(restored.structures[0]?.sourceRevision).toBe('chemistry-data-1')
  }
  expect(decodeSceneDocument(encodeSceneDocument(empty.document))).toEqual(empty.document)
  expect(() => executeSceneCommands(empty, [{
    type: 'structure.add',
    structure: { id: 'salt', title: '盐', sourceId: 'local-salt', kind: 'crystal', snapshot },
  }])).toThrow('只有分子结构可嵌入')
})

it('rejects broken counts, invalid coordinates or references, and extra records', () => {
  expect(isMoleculeSnapshotSdf(v2000.replace('  2  1  0', '  3  1  0'))).toBe(false)
  expect(isMoleculeSnapshotSdf(v2000.replace('0.7414', 'NaN   '))).toBe(false)
  expect(isMoleculeSnapshotSdf(v3000.replace('V30 1 1 1 2', 'V30 1 1 1 3'))).toBe(false)
  expect(isMoleculeSnapshotSdf(v3000 + v2000)).toBe(false)
  expect(isMoleculeSnapshotSdf(v2000 + String.fromCharCode(0))).toBe(false)
})
