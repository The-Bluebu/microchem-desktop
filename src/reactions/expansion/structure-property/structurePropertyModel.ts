import { z } from 'zod'
import type { Vec3 } from '../../../crystals/schema'

export const moleculeIds = ['co2', 'ocs', 'so2', 'ch4', 'ch3cl'] as const
export const polarityPredictions = ['unset', 'cancels', 'polar'] as const
export const structurePropertyCheckpointSchema = z.strictObject({
  molecule: z.enum(moleculeIds),
  yaw: z.number().finite().min(0).max(180),
  prediction: z.enum(polarityPredictions),
  revealed: z.boolean(),
})
export type StructurePropertySettings = z.infer<typeof structurePropertyCheckpointSchema>
export type MoleculeId = StructurePropertySettings['molecule']

export const defaultStructurePropertySettings: StructurePropertySettings = {
  molecule: 'co2', yaw: 0, prediction: 'unset', revealed: false,
}

const nist = 'https://cccbdb.nist.gov/exp2x.asp?casno='
export const vectorConceptSource = {
  title: 'OpenStax Chemistry 2e §7.6',
  url: 'https://openstax.org/books/chemistry-2e/pages/7-6-molecular-structure-and-polarity#CNX_Chem_07_06_CO2H2Odip',
  locator: '图 7.27 及其上下文 · 由键偶极的方向和几何构型判断矢量和',
}
export const vectorBoundary = '键箭头从局部 δ⁺ 指向 δ⁻。方向取理想几何或注明的参考角度，长度是课堂设定的相对量。当前分步构造和视角投影不改变真实分子。资料列出的气相偶极矩以 D（德拜，电偶极矩单位）表示，独立于示意计算。'
const zero = [0, 0, 0] satisfies Vec3
const radial = Math.sqrt(8) / 3
const tetrahedron: readonly Vec3[] = [
  [1, 0, 0], [-1 / 3, radial, 0],
  [-1 / 3, -radial / 2, Math.sqrt(3) * radial / 2],
  [-1 / 3, -radial / 2, -Math.sqrt(3) * radial / 2],
]
const halfSulfurAngle = 119.5 * Math.PI / 360

interface ArrowBond {
  ligand: string
  label: string
  direction: Vec3
  weight: number
}

function bond(ligand: string, label: string, direction: Vec3, weight: number): ArrowBond {
  return { ligand, label, direction, weight }
}

function tetrahedralBonds(chlorinated: boolean): ArrowBond[] {
  return tetrahedron.map((direction, index) => chlorinated && index === 0
    ? bond('Cl', 'C–Cl', direction, 1)
    : bond('H', 'C–H' + (chlorinated ? index : index + 1), direction, -.25))
}

interface MoleculeEvidence {
  title: string
  center: string
  geometry: string
  bonds: readonly ArrowBond[]
  conclusion: string
  evidence: {
    dipole: string
    kind: '定量实测汇编' | '对称性零值汇编'
    note: string
    url: string
  }
}

export const polarityMolecules: Record<MoleculeId, MoleculeEvidence> = {
  co2: {
    title: 'CO₂', center: 'C', geometry: '直线形，两侧配体相同',
    bonds: [bond('O', 'C=O₁', [1, 0, 0], 1), bond('O', 'C=O₂', [-1, 0, 0], 1)],
    conclusion: '两个等长箭头反向，完整矢量和为零。中心反演对称性要求永久偶极矩为零。',
    evidence: { dipole: '0.000', kind: '对称性零值汇编', note: '气相条目 D∞h，NSRDS-NBS 10。零值与反演对称性一致。', url: nist + '124389#NSRDS-NBS10' },
  },
  ocs: {
    title: 'OCS', center: 'C', geometry: '直线形，两侧配体不同',
    bonds: [bond('O', 'C=O', [1, 0, 0], 1), bond('S', 'C=S', [-1, 0, 0], .2)],
    conclusion: '两侧配体不同，直线形本身不能推出抵消。NIST 条目的气相测量支持永久偶极矩非零。',
    evidence: { dipole: '0.715', kind: '定量实测汇编', note: 'NISTtriatomic，气相微波基振动态 μ₀。', url: nist + '463581#NISTtriatomic' },
  },
  so2: {
    title: 'SO₂', center: 'S', geometry: '折线形，两侧配体相同',
    bonds: [
      bond('O', 'S–O₁', [Math.cos(halfSulfurAngle), Math.sin(halfSulfurAngle), 0], 1),
      bond('O', 'S–O₂', [Math.cos(halfSulfurAngle), -Math.sin(halfSulfurAngle), 0], 1),
    ],
    conclusion: '两个等长箭头沿角平分线的分量相加，垂直于角平分线的分量抵消。图形使用 CCCBDB 的 119.5° 参考角度。',
    evidence: { dipole: '1.633', kind: '定量实测汇编', note: '1979 Pat/Mar，气相微波 μ₀。采用基振动态值。', url: nist + '7446095#1979Pat/Mar:2740-2747' },
  },
  ch4: {
    title: 'CH₄', center: 'C', geometry: '正四面体，四个相同配体',
    bonds: tetrahedralBonds(false),
    conclusion: '四条等权箭头在正四面体中抵消，Tᵈ 对称性要求永久偶极矩为零。',
    evidence: { dipole: '0.000', kind: '对称性零值汇编', note: '气相条目 Tᵈ，NSRDS-NBS 10。零值与四面体对称性一致。', url: nist + '74828#NSRDS-NBS10' },
  },
  ch3cl: {
    title: 'CH₃Cl', center: 'C', geometry: '理想四面体位点，一个配体换成 Cl',
    bonds: tetrahedralBonds(true),
    conclusion: '换掉一个配体会破坏四条等权的抵消关系。C₃ 轴之外的分量相消，沿轴的分量可以保留。',
    evidence: { dipole: '1.870', kind: '定量实测汇编', note: 'NSRDS-NBS 10，气相微波数据，数据库报告偶极矩大小。', url: nist + '74873#NSRDS-NBS10' },
  },
}

function addVectors(first: Vec3, second: Vec3): Vec3 {
  return [first[0] + second[0], first[1] + second[1], first[2] + second[2]]
}

function scaleVector(vector: Vec3, scale: number): Vec3 {
  return [vector[0] * scale, vector[1] * scale, vector[2] * scale]
}

export function vectorConstruction(molecule: MoleculeId, progress: number) {
  if (!(progress >= 0 && progress <= 1)) throw new RangeError('矢量构造进度须在 0–1 之间。')
  const { bonds } = polarityMolecules[molecule]
  let total: Vec3 = zero
  const segments = bonds.map(({ label, direction, weight }, index) => {
    const contribution = Math.min(1, Math.max(0, progress * bonds.length - index))
    const vector = scaleVector(direction, weight * contribution)
    const start = total
    total = addVectors(start, vector)
    return { label, contribution, vector, start, end: total }
  })
  const norm = Math.hypot(...total)
  return { segments, total, magnitude: norm < 1e-10 ? 0 : norm }
}

export function projectVector([x, y, z]: Vec3, yaw: number): [number, number] {
  const angle = yaw * Math.PI / 180
  return [Math.cos(angle) * x - Math.sin(angle) * z, y]
}

export function polarityCorrectAnswer(molecule: MoleculeId) {
  return vectorConstruction(molecule, 1).magnitude === 0 ? 'cancels' : 'polar'
}

export function exportPolarityEvidence(molecule: MoleculeId, progress: number) {
  const { title, geometry, evidence } = polarityMolecules[molecule]
  const { segments, total, magnitude } = vectorConstruction(molecule, progress)
  const rounded = (value: number) => Number(value.toFixed(8))
  const rows: Array<Array<string | number>> = [
    ['课堂示意模型', title, geometry, vectorBoundary],
    ['原理教材', vectorConceptSource.url, vectorConceptSource.locator],
    ['构造进度（%）', rounded(100 * progress)],
    ['键', '纳入比例', 'x（相对量）', 'y（相对量）', 'z（相对量）'],
    ...segments.map(({ label, contribution, vector }) => [label, rounded(contribution), ...vector.map(rounded)]),
    ['当前相对合成量', rounded(magnitude), ...total.map(rounded)],
    [],
    ['独立气相证据', '永久偶极矩（D）', '出处信息', '数据条目'],
    [evidence.kind, evidence.dipole, evidence.note, evidence.url],
  ]
  return String.fromCharCode(0xfeff) + rows.map((row) => row.map((value) =>
    '"' + String(value).replaceAll('"', '""') + '"').join(',')).join('\r\n')
}
