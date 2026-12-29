import type { OrganicStructure } from './schema'
import { add, mul, rotateAroundAxis, type Vec3 } from './geometry'

type Atom = OrganicStructure['atomData'][number]
type Bond = OrganicStructure['bondData'][number]
const atom = (id: string, element: 'C' | 'H', position: Vec3, role: Atom['role'] = element === 'H' ? 'hydrogen' : 'backbone'): Atom => ({ id, element, position, role })
const bond = (from: string, to: string, order: 1 | 2 | 3 = 1, rotatable = false, aromatic = false, id = `b-${from}-${to}`): Bond => ({ id, from, to, order, rotatable, aromatic })
const source = 'OpenStax Organic Chemistry §§1.8–1.9、7.4、14.1、15.2；理想 sp/sp²/sp³ 教学坐标（Å 单位示意），非数据库实测或能量优化结果。'
const structure = (atomData: Atom[], bondData: Bond[], planarGroups: string[][], collinearGroups: string[][], teachingNote: string): OrganicStructure => ({ version: 'feedback-1', atomData, bondData, planarGroups, collinearGroups, coordinateSource: source, teachingNote })
const sq = Math.sqrt(3)
const etheneAtoms = [atom('c1', 'C', [-.67, 0, 0]), atom('c2', 'C', [.67, 0, 0]), atom('h1', 'H', [-1.21, .54 * sq, 0]), atom('h2', 'H', [-1.21, -.54 * sq, 0]), atom('h3', 'H', [1.21, .54 * sq, 0]), atom('h4', 'H', [1.21, -.54 * sq, 0])]
const ethene = structure(etheneAtoms, [bond('c1', 'c2', 2), bond('c1', 'h1'), bond('c1', 'h2'), bond('c2', 'h3'), bond('c2', 'h4')], [etheneAtoms.map(a => a.id)], [], '乙烯：两个 C 和四个 H 在理想模型中共面；C=C 不可自由旋转。')
const ethyneAtoms = [atom('h1', 'H', [-1.66, 0, 0]), atom('c1', 'C', [-.60, 0, 0]), atom('c2', 'C', [.60, 0, 0]), atom('h2', 'H', [1.66, 0, 0])]
const ethyne = structure(ethyneAtoms, [bond('h1', 'c1'), bond('c1', 'c2', 3), bond('c2', 'h2')], [ethyneAtoms.map(a => a.id)], [ethyneAtoms.map(a => a.id)], '乙炔：四个原子一定共线，因此也共面；共线点不能确定唯一平面。')
function aromaticRing(toluene = false): OrganicStructure {
  const carbons = Array.from({ length: 6 }, (_, i) => atom(`c${i + 1}`, 'C', [1.39 * Math.cos(i * Math.PI / 3), 1.39 * Math.sin(i * Math.PI / 3), 0], 'ring'))
  const hydrogens = Array.from({ length: 6 }, (_, i) => atom(`h${i + 1}`, 'H', [2.47 * Math.cos(i * Math.PI / 3), 2.47 * Math.sin(i * Math.PI / 3), 0])).filter(a => !toluene || a.id !== 'h1')
  const bonds = carbons.map((a, i) => bond(a.id, carbons[(i + 1) % 6]!.id, 1, false, true))
  hydrogens.forEach(h => bonds.push(bond(`c${h.id.slice(1)}`, h.id)))
  const atoms = [...carbons, ...hydrogens]
  if (toluene) {
    const methyl: Vec3 = [2.90, 0, 0]; atoms.push(atom('methyl', 'C', methyl, 'methyl-carbon')); bonds.push(bond('c1', 'methyl', 1, true, false, 'b-ring-methyl'))
    // Ring-to-methyl axis is in the aromatic plane; tetrahedral C–H directions are not.
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; const id = `hm${i + 1}`; atoms.push(atom(id, 'H', add(methyl, [1.09 / 3, 1.09 * Math.sqrt(8 / 9) * Math.cos(a), 1.09 * Math.sqrt(8 / 9) * Math.sin(a)]), 'methyl-hydrogen')); bonds.push(bond('methyl', id)) }
  }
  return structure(atoms, bonds, [[...carbons, ...hydrogens].map(a => a.id).concat(toluene ? ['methyl'] : [])], [], toluene ? '甲苯：环 C、环 H 与甲基碳由环上 sp² 键方向保证共面；三个甲基 H 不全部共面。只旋转甲基内部片段。' : '苯：六 C 六 H 的芳香环平面；六条芳香 C—C 键用实线加内侧虚线表示等价离域，不是可折叠的单键链。')
}
const c2: Vec3 = [-.735, 0, 0]; const c3: Vec3 = [.735, 0, 0]
const c1 = add(c2, [-.67, 1.34 * sq / 2, 0]); const c4 = add(c3, [.67, -1.34 * sq / 2, 0])
const dieneAtoms = [atom('c1', 'C', c1), atom('c2', 'C', c2), atom('c3', 'C', c3), atom('c4', 'C', c4), atom('h1', 'H', add(c1, [-1.08, 0, 0])), atom('h2', 'H', add(c1, [.54, 1.08 * sq / 2, 0])), atom('h3', 'H', add(c2, [-.54, -1.08 * sq / 2, 0])), atom('h4', 'H', add(c3, [.54, 1.08 * sq / 2, 0])), atom('h5', 'H', add(c4, [1.08, 0, 0])), atom('h6', 'H', add(c4, [-.54, -1.08 * sq / 2, 0]))]
const diene = structure(dieneAtoms, [bond('c1', 'c2', 2), bond('c2', 'c3', 1, true), bond('c3', 'c4', 2), bond('c1', 'h1'), bond('c1', 'h2'), bond('c2', 'h3'), bond('c3', 'h4'), bond('c4', 'h5'), bond('c4', 'h6')], [['c1', 'c2', 'c3', 'h1', 'h2', 'h3'], ['c2', 'c3', 'c4', 'h4', 'h5', 'h6']], [], '1,3-丁二烯：初始 s-trans 平面；调节中间单键改变两个局部平面，不保证全分子始终共面。旋转是几何演示，有能量代价；不计算能量或热平衡。')
function butene(): OrganicStructure {
  const left: Vec3 = [-.67, 0, 0]; const right: Vec3 = [.67, 0, 0]
  const m1 = add(left, [-.75, 1.5 * sq / 2, 0]); const m2 = add(right, [.75, 1.5 * sq / 2, 0])
  const atoms = [atom('c1', 'C', left), atom('c2', 'C', right), atom('g1', 'C', m1, 'methyl-carbon'), atom('g2', 'C', m2, 'methyl-carbon'), atom('h1', 'H', add(left, [-.54, -1.08 * sq / 2, 0])), atom('h2', 'H', add(right, [.54, -1.08 * sq / 2, 0]))]
  const bonds = [bond('c1', 'c2', 2), bond('c1', 'g1'), bond('c2', 'g2'), bond('c1', 'h1'), bond('c2', 'h2')]
  for (const [id, center, direction] of [['g1', m1, [-.5, sq / 2, 0]], ['g2', m2, [.5, sq / 2, 0]]] as Array<[string, Vec3, Vec3]>) {
    const tangent: Vec3 = [-direction[1], direction[0], 0]
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; const hid = `h-${id}-${i + 1}`; atoms.push(atom(hid, 'H', add(center, add(mul(direction, 1.09 / 3), add(mul(tangent, 1.09 * Math.sqrt(8 / 9) * Math.cos(a)), [0, 0, 1.09 * Math.sqrt(8 / 9) * Math.sin(a)]))), 'methyl-hydrogen')); bonds.push(bond(id, hid)) }
  }
  const result = structure(atoms, bonds, [['c1', 'c2', 'g1', 'g2', 'h1', 'h2']], [], '顺/反-2-丁烯：g1、g2 是明确的甲基碳，带三个真实 H；同侧/异侧指双键两侧甲基。切换是加载另一异构体，不是绕 C=C 旋转；整体转动不会改变顺反。')
  result.stereoAlternative = atoms.map(a => ({ id: a.id, position: ['g2', 'h2'].includes(a.id) || a.id.startsWith('h-g2-') ? [a.position[0], -a.position[1], -a.position[2]] : a.position }))
  return result
}
export const organicStructures: Record<string, OrganicStructure> = { 'organic-ethene': ethene, 'organic-ethyne': ethyne, 'organic-benzene': aromaticRing(), 'organic-butadiene': diene, 'organic-toluene': aromaticRing(true), 'organic-cis-trans': butene() }

// Removing the selected bond must split the graph. Rings/ambiguous fragments are unsupported.
export function rotationFragment(model: OrganicStructure, bondId: string): Set<string> | null {
  const b = model.bondData.find(b => b.id === bondId)
  if (!b || !b.rotatable || b.order !== 1 || b.aromatic) return null
  const fragment = new Set([b.to]); const queue = [b.to]
  while (queue.length) { const current = queue.shift()!; for (const edge of model.bondData) { if (edge.id === bondId) continue; const other = edge.from === current ? edge.to : edge.to === current ? edge.from : null; if (other && !fragment.has(other)) { fragment.add(other); queue.push(other) } } }
  return fragment.has(b.from) ? null : fragment
}
export function organicCoordinates(model: OrganicStructure, bondId: string | undefined, degrees: number, trans = false): Record<string, Vec3> {
  const coords = Object.fromEntries(model.atomData.map(a => [a.id, (trans ? model.stereoAlternative?.find(p => p.id === a.id)?.position : undefined) ?? a.position]))
  const fragment = bondId ? rotationFragment(model, bondId) : null; const b = model.bondData.find(b => b.id === bondId)
  if (!fragment || !b || !degrees) return coords
  return Object.fromEntries(Object.entries(coords).map(([id, point]) => [id, fragment.has(id) ? rotateAroundAxis(point, coords[b.from]!, coords[b.to]!, degrees) : point]))
}
