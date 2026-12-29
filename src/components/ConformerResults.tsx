import { useCallback, useMemo, useState } from 'react'
import { Info } from 'lucide-react'
import type { ConformerJob } from '../chemistry/types'
import { convergenceLabel } from '../chemistry/conformer'
import { graphFromMolfile } from '../student/graph'
import type { MolecularGraph } from '../student/schema'
import { ConformerViewer } from './ConformerViewer'
import './conformer-results.css'

function TopologyDiagram({ graph, selected, onSelect }: {
  graph: MolecularGraph
  selected: number | null
  onSelect: (index: number) => void
}) {
  const atoms = graph.atoms
  const byId = new Map(atoms.map(atom => [atom.id, atom]))
  const xs = atoms.map(atom => atom.x)
  const ys = atoms.map(atom => atom.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const width = Math.max(...xs) - left
  const height = Math.max(...ys) - top
  return <svg viewBox={`${left - 26} ${top - 26} ${width + 52} ${height + 52}`} aria-label="输入结构二维投影">
    {graph.bonds.map(bond => {
      const from = byId.get(bond.atom1Id)
      const to = byId.get(bond.atom2Id)
      if (!from || !to) return null
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
      const offsets = bond.order === 2 ? [-2.3, 2.3] : bond.order === 3 ? [-4.5, 0, 4.5] : [0]
      return <g key={bond.id}>{offsets.map(offset => {
        const dx = (to.y - from.y) / length * offset
        const dy = (from.x - to.x) / length * offset
        return <line key={offset} x1={from.x + dx} y1={from.y + dy} x2={to.x + dx} y2={to.y + dy} />
      })}</g>
    })}
    {atoms.map((atom, index) => <g key={atom.id} className={selected === index ? 'selected' : undefined} onClick={() => onSelect(index)}>
      <title>{atom.element} · 输入原子 {index + 1}</title>
      <circle cx={atom.x} cy={atom.y} r={11} />
      <text x={atom.x} y={atom.y} dy=".35em" textAnchor="middle">{atom.element}</text>
    </g>)}
  </svg>
}

interface ConformerResultsProps {
  job: ConformerJob
  normalizedMolfile: string
  selectedConformer: number
  onConformerChange: (index: number) => void
}

export function ConformerResults({ job, normalizedMolfile, selectedConformer, onConformerChange }: ConformerResultsProps) {
  const [selectedSerial, setSelectedSerial] = useState<number>()
  const graph = useMemo(() => graphFromMolfile(normalizedMolfile), [normalizedMolfile])
  const mapping = job.atom_mapping?.source_to_sdf
  const inputAtom = selectedSerial === undefined ? -1 : mapping?.indexOf(selectedSerial) ?? -1
  const selectInputAtom = (index: number) => setSelectedSerial(mapping?.[index])
  const selectOutputAtom = useCallback((serial: number) => setSelectedSerial(serial), [])
  const conformer = job.conformers[selectedConformer]
  if (!conformer) return <p role="alert">当前任务没有可显示的构象。</p>

  return <>
    <div className="method-summary">
      <span><small>生成方法</small><b>{job.metadata?.embedding_method ?? 'ETKDGv3'} + {job.method}</b></span>
      <span><small>引擎与随机种子</small><b>{job.metadata ? `RDKit ${job.metadata.rdkit_version} · ${job.metadata.random_seed}` : '未记录'}</b></span>
      <span><small>所选构象的力场收敛</small><b>{convergenceLabel(conformer)}</b></span>
      <span><small>立体化学检查</small><b>{job.metadata?.stereochemistry_check === 'topology-tags' && job.stereochemistry_preserved ? '分子图标签一致' : '未确认'}</b></span>
    </div>
    <div className="conformer-layout conformer-linked">
      <div className="conformer-tabs" aria-label="候选构象">
        {job.conformers.map((item, index) => <button
          className={selectedConformer === index ? 'active' : ''} aria-pressed={selectedConformer === index}
          onClick={() => onConformerChange(index)} key={item.index}>
          <b>构象 {index + 1}</b>
          <span>相对能量 {item.relative_energy.toFixed(3)} {item.energy_unit}</span>
          <span>{convergenceLabel(item)}</span>
        </button>)}
      </div>
      {mapping?.length ? <div className="conformer-mapping">
        <label htmlFor="conformer-input-atom">输入与三维原子对应</label>
        <select id="conformer-input-atom" value={inputAtom >= 0 ? inputAtom : ''}
          onChange={event => {
            if (event.target.value === '') setSelectedSerial(undefined)
            else selectInputAtom(Number(event.target.value))
          }}>
          <option value="">选择输入原子</option>
          {mapping.map((serial, index) => <option value={index} key={serial}>输入 {index + 1} {graph?.atoms[index]?.element ?? ''} → 三维 {serial + 1}</option>)}
        </select>
        {graph && graph.atoms.length === mapping.length
          ? <TopologyDiagram graph={graph} selected={inputAtom >= 0 ? inputAtom : null} onSelect={selectInputAtom} />
          : <p>可通过列表核对已经记录的原子对应关系。</p>}
        <p role="status">{selectedSerial === undefined ? `已对应 ${mapping.length} 个输入原子`
          : inputAtom >= 0 ? `输入原子 ${inputAtom + 1} ↔ 三维原子 ${selectedSerial + 1}`
            : `三维原子 ${selectedSerial + 1} 由构象生成时补入`}</p>
      </div> : null}
      <ConformerViewer sdf={conformer.sdf} label={`构象 ${selectedConformer + 1} 三维预览`}
        selectedSerial={selectedSerial} onAtomSelect={mapping ? selectOutputAtom : undefined} />
    </div>
    <div className="limitation-note"><Info />
      <div>{job.limitation} {job.hydrogens_added ? '生成时为隐式氢增加了坐标。' : '生成时未新增氢原子。'}
        {job.metadata && <>力场迭代上限 {job.metadata.max_iterations} 次。立体标签检查基于分子图。</>}
      </div>
    </div>
  </>
}
