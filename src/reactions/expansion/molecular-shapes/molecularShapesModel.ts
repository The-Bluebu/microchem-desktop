import { measureGeometry, type Vec3 } from '../../../scene/science/measurements'

const textbookUrl = 'https://openstax.org/books/chemistry-2e/pages/7-6-molecular-structure-and-polarity'
export const geometrySource = {
  title: 'OpenStax Chemistry 2e · §7.6', url: textbookUrl, location: '图 7.17、7.18、7.23',
}

export const molecules = {
  ch4: {
    formula: 'CH₄', title: '甲烷', center: 'C', bonds: 4, lonePairs: 0, shape: '正四面体形',
    xyzPath: '/structures/ch4.xyz',
    reference: { value: '109.471', label: '气相实验结构条目', url: 'https://cccbdb.nist.gov/exp2x.asp?casno=74828&charge=0',
      location: 'NIST CCCBDB · aHCH（1974 Sve/Kov）' },
  },
  nh3: {
    formula: 'NH₃', title: '氨', center: 'N', bonds: 3, lonePairs: 1, shape: '三角锥形',
    xyzPath: '/structures/nh3.xyz',
    reference: { value: '106.67', label: '气相实验结构条目', url: 'https://cccbdb.nist.gov/exp2x.asp?casno=7664417&charge=0',
      location: 'NIST CCCBDB · aHNH（1966 Herzberg）' },
  },
  h2o: {
    formula: 'H₂O', title: '水', center: 'O', bonds: 2, lonePairs: 2, shape: 'V 形',
    xyzPath: '/structures/h2o.xyz',
    reference: { value: '104.4776', label: '气相平衡结构角', url: 'https://cccbdb.nist.gov/exp2x.asp?casno=7732185&charge=0',
      location: 'NIST CCCBDB · aHOH（1979 Hoy/Bunker）' },
  },
} as const

export type MoleculeId = keyof typeof molecules
export const moleculeIds = Object.keys(molecules) as MoleculeId[]

interface XyzAtom { serial: number; element: string; position: Vec3 }
export interface LocalMolecule {
  xyz: string
  center: XyzAtom
  ligands: XyzAtom[]
}

export function readMoleculeXyz(id: MoleculeId, xyz: string): LocalMolecule {
  const molecule = molecules[id]
  const [header, , ...rows] = xyz.trim().split(/\r?\n/)
  if (Number(header) !== molecule.bonds + 1 || rows.length !== Number(header)) {
    throw new Error(`${molecule.title}的 XYZ 文件原子数不符。`)
  }
  const atoms = rows.map((row, serial): XyzAtom => {
    const [element, ...coords] = row.trim().split(/\s+/)
    const [x, y, z] = coords.map(Number)
    if (!element || coords.length !== 3 || x === undefined || y === undefined || z === undefined
      || ![x, y, z].every(Number.isFinite)) throw new Error(`${molecule.title}的 XYZ 文件含无效坐标。`)
    return { serial, element, position: [x, y, z] }
  })
  const center = atoms.find(({ element }) => element === molecule.center)
  const ligands = atoms.filter(({ element }) => element === 'H')
  if (!center || ligands.length !== molecule.bonds) throw new Error(`${molecule.title}的 XYZ 文件元素不符。`)
  return { xyz, center, ligands }
}

export function measureMolecularAngle(model: LocalMolecule, selection: readonly number[]) {
  const [a, b] = selection
  if (selection.length !== 2 || a === b) return undefined
  const first = model.ligands.find(({ serial }) => serial === a)
  const second = model.ligands.find(({ serial }) => serial === b)
  if (!first || !second) return undefined
  const result = measureGeometry('angle', [first.position, model.center.position, second.position])
  return result.ok ? result.value : undefined
}

export function measureMolecularRange(model: LocalMolecule) {
  const angles = model.ligands.flatMap((first, index) => model.ligands.slice(index + 1).flatMap((second) => {
    const angle = measureMolecularAngle(model, [first.serial, second.serial])
    return angle === undefined ? [] : [angle]
  }))
  if (!angles.length) return undefined
  return { min: Math.min(...angles), max: Math.max(...angles), count: angles.length }
}

export type LoadResult = { id: MoleculeId; model: LocalMolecule } | { id: MoleculeId; error: string }
export async function loadModel(id: MoleculeId, signal: AbortSignal): Promise<LoadResult> {
  const molecule = molecules[id]
  try {
    const response = await fetch(molecule.xyzPath, { signal })
    if (!response.ok) throw new Error(`${molecule.title}的本地 XYZ 文件读取失败。`)
    return { id, model: readMoleculeXyz(id, await response.text()) }
  } catch (error) {
    return { id, error: error instanceof Error ? error.message : `${molecule.title}结构读取失败。` }
  }
}
