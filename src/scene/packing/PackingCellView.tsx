import { useState } from 'react'
import { cellDefinitions, effectiveCellCounts } from '../../workbench/cells'
import { cameraBasis, directionBasis, spatialProject, type Vec3 } from '../../workbench/geometry'

type CellKind = 'FCC' | 'NaCl'
type CellPosition = (typeof cellDefinitions.FCC.particles)[number]['position']
const positionNames: Record<CellPosition, string> = {
  corner: '角点', face: '面心', edge: '棱心', body: '体心', internal: '胞内',
}
const elementNames: Record<string, string> = { A: 'A', Na: 'Na⁺', Cl: 'Cl⁻' }

const corners = cellDefinitions.SC.particles.map((particle) => particle.fractional)
const edges = corners.flatMap((corner, index) =>
  corners.slice(index + 1).flatMap((other, offset) =>
    corner.filter((coordinate, axis) => coordinate !== other[axis]).length === 1
      ? [[index, index + offset + 1] as const]
      : [],
  ),
)

const bases = {
  spatial: cameraBasis(-37, 25),
  '100': directionBasis([1, 0, 0]),
  '110': directionBasis([1, 1, 0]),
  '111': directionBasis([1, 1, 1]),
}

export function PackingCellView({ cell }: { cell: CellKind }) {
  const [direction, setDirection] = useState<keyof typeof bases>('spatial')
  const [selected, setSelected] = useState<string | null>(null)
  const model = cellDefinitions[cell]
  const totals = effectiveCellCounts(model)
  const project = (position: Vec3) => spatialProject(position, bases[direction], [.5, .5, .5], 145)
  const nodes = model.particles.map((particle) => ({
    particle,
    screen: project(particle.fractional),
    group: particle.element.toLowerCase() + '-' + particle.position,
  })).sort((a, b) => b.screen.z - a.screen.z)
  const picked = nodes.find((node) => node.particle.id === selected)
  const group = model.sites.find((site) => site.id === (picked?.group ?? selected))
  const source = cell === 'FCC'
    ? '内置理想面心立方常规晶胞，位点来自 Microchem cell-sites-5.0.0。A 表示抽象格点。'
    : '内置岩盐型 NaCl 理想常规晶胞，位点来自 Microchem cell-sites-5.0.0。真实晶体条目见资料库 COD 9003308。'
  const totalsText = Object.entries(totals).sort(([a], [b]) => a === 'Na' ? -1 : b === 'Na' ? 1 : a.localeCompare(b))
    .map(([element, quantity]) => quantity + ' ' + elementNames[element]).join(' + ')

  return (
    <div className="mc-packing-cell">
      <div className="mc-packing-model">
        <div className="mc-packing-actions" role="group" aria-label="晶胞视角">
          <button type="button" aria-pressed={direction === 'spatial'} onClick={() => setDirection('spatial')}>立体</button>
          {(['100', '110', '111'] as const).map((axis) => (
            <button key={axis} type="button" aria-pressed={direction === axis} onClick={() => setDirection(axis)}>[{axis}]</button>
          ))}
        </div>
        <svg viewBox="0 0 420 300" className="mc-packing-diagram" role="img" aria-label={cell + ' 理想常规晶胞位点投影'}>
          {edges.map(([first, second]) => {
            const start = project(corners[first]!)
            const end = project(corners[second]!)
            return <line key={first + '-' + second} className="mc-cell-edge" x1={start.x} y1={start.y} x2={end.x} y2={end.y} />
          })}
          {nodes.map(({ particle, screen, group: nodeGroup }) => (
            <g key={particle.id} transform={'translate(' + screen.x + ' ' + screen.y + ')'}
              className={'mc-cell-particle mc-cell-' + particle.element.toLowerCase() +
                (group?.id === nodeGroup ? ' mc-cell-group' : '') + (picked?.particle.id === particle.id ? ' mc-cell-picked' : '')}
              onClick={() => setSelected(particle.id)}>
              <circle r="12" />
              <text y="3" textAnchor="middle">{elementNames[particle.element]}</text>
              <title>{elementNames[particle.element]} · {positionNames[particle.position]} · ({particle.fractional.join(', ')})</title>
            </g>
          ))}
        </svg>
        <label className="mc-packing-select">
          选择特定位点
          <select value={picked?.particle.id ?? ''} onChange={(event) => setSelected(event.currentTarget.value || null)}>
            <option value="">选择位点（含投影重合）</option>
            {model.particles.map((particle) => (
              <option key={particle.id} value={particle.id}>
                {elementNames[particle.element]} · {positionNames[particle.position]} · ({particle.fractional.join(', ')})
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="mc-packing-share" aria-label="晶胞共享计数">
        <h3>一个常规晶胞的贡献</h3>
        <p className="mc-packing-total" aria-live="polite">{totalsText}</p>
        <table>
          <thead><tr><th scope="col">位点类型</th><th scope="col">画出</th><th scope="col">单个位点贡献</th><th scope="col">合计</th></tr></thead>
          <tbody>{model.sites.map((site) => (
            <tr key={site.id} className={group?.id === site.id ? 'mc-cell-group-row' : ''}>
              <th scope="row"><button type="button" aria-pressed={group?.id === site.id}
                onClick={() => setSelected(group?.id === site.id ? null : site.id)}>
                {elementNames[site.element]} · {positionNames[site.position]}
              </button></th>
              <td>{site.displayed}</td><td>{site.sharedBy === 1 ? '1' : '1/' + site.sharedBy}</td><td>{site.displayed / site.sharedBy}</td>
            </tr>
          ))}</tbody>
        </table>
        {group && <p className="mc-packing-selection" role="status">
          {picked
            ? '所选分数坐标 (' + picked.particle.fractional.join(', ') + ')。'
            : positionNames[group.position] + '显示 ' + group.displayed + ' 个位点。'}
          {group.sharedBy === 1 ? '该位点完全属于这个晶胞。' : '每个位点为 ' + group.sharedBy + ' 个晶胞共享。'}
        </p>}
        <p>{source}</p>
        <p>图中小球标出理想位点，球大小仅便于辨认。真实结构的占位、无序和特殊位置应按原始结构数据单独核对。</p>
      </section>
    </div>
  )
}
