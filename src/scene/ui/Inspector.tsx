import { useEffect, useMemo, useState } from 'react'
import { normalizeQuery } from '../../catalog/search'
import { periodicNeighbors } from '../../crystals/geometry'
import { measureGeometry, type MeasurementKind } from '../science/measurements'
import { minimumImage } from '../science/periodic'
import type { SceneMeasurement, SceneView, StructureInstance } from '../core'
import type { ModelPoint, ViewerData } from './SceneViewer'
import { matchSource, modelAvailable, type SourceRecord } from './sources'

export function OfflineLibrary({ records, warnings, loading, add }: {
  records: SourceRecord[]
  warnings: string[]
  loading: boolean
  add: (record: SourceRecord) => void
}) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const [source, setSource] = useState('all')
  const [advanced, setAdvanced] = useState(false)
  const [limit, setLimit] = useState(35)
  const knownSources = [...new Set(records.map((record) => record.source))].sort()
  const filtered = records.filter((record) => (type === 'all' || record.kind === type) && (source === 'all' || source === record.source))
  const exact = query.trim() ? filtered.filter((record) => normalizeQuery(record.formula) === normalizeQuery(query)) : []
  const results = exact.length ? exact : filtered.filter((record) => matchSource(record, query))

  return (
    <section className="mc-source-library" aria-label="本地结构资料">
      <div className="mc-toolbar">
        <input aria-label="搜索结构" placeholder="化学式、名称、别名或晶型" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(35) }} />
        <select aria-label="结构类型" value={type} onChange={(event) => { setType(event.target.value); setLimit(35) }}>
          <option value="all">全部</option><option value="molecule">分子和分子库</option><option value="crystal">晶体</option>
        </select>
        <select aria-label="资料来源" value={source} onChange={(event) => { setSource(event.target.value); setLimit(35) }}>
          <option value="all">全部来源</option>
          {knownSources.map((name) => <option value={name} key={name}>{name}</option>)}
        </select>
        <label><input type="checkbox" checked={advanced} onChange={(event) => {
          setAdvanced(event.target.checked); setLimit(35)
        }} /> 展开拓展结构</label>
      </div>
      {loading && <p role="status">正在读取本地资料…</p>}
      {warnings.map((warning, index) => <p className="mc-muted" key={index}>{warning}</p>)}
      {!loading && results.length === 0 && <p>本地资料中未收录匹配条目。</p>}
      <div className="mc-sources-list">
        {results.slice(0, limit).map((record) => (
          <article key={record.id} className="mc-source-card">
            <div><strong>{record.name}</strong><span>{record.formula}</span></div>
            <p>{record.category} · {record.review}</p>
            <details><summary>来源与限制</summary><SourceDetails record={record} /></details>
            <button disabled={!modelAvailable(record)} onClick={() => add(record)}>{modelAvailable(record) ? '加入工程' : '无可用模型'}</button>
          </article>
        ))}
      </div>
      {results.length > limit && <button onClick={() => setLimit(limit + 35)}>显示更多（{results.length} 条）</button>}
    </section>
  )
}

export function SourceDetails({ record, loaded }: { record: SourceRecord; loaded?: ViewerData | null }) {
  const structure = loaded?.structure
  return (
    <div className="mc-details">
      <p>{record.category} · {record.review}</p>
      {!structure && record.details?.map((detail) => <p key={detail}>{detail}</p>)}
      {record.limitation && <p>{record.limitation}</p>}
      {record.references.map((reference) => (
        <p key={reference.label}>{reference.url
          ? <a href={reference.url} target="_blank" rel="noreferrer">{reference.label}</a>
          : reference.label}</p>
      ))}
      {structure && (
        <>
          <p>空间群 {structure.cell.spaceGroup}（{structure.cell.spaceGroupNumber}） · {structure.phase || '晶型未标注'}</p>
          <p>{[structure.cell.a, structure.cell.b, structure.cell.c].map((value) => value.toFixed(4)).join(' × ')}
            {' '}{structure.cell.unit === 'normalized' ? '模型单位' : 'Å'}</p>
          <p>α {structure.cell.alpha.toFixed(2)}° · β {structure.cell.beta.toFixed(2)}° · γ {structure.cell.gamma.toFixed(2)}°</p>
          {structure.source && <p><a href={structure.source.url} target="_blank" rel="noreferrer">{structure.source.title || 'COD ' + structure.source.recordId}</a>
            {' · '}{structure.source.authors.join(', ')} · {structure.source.license}</p>}
          <p>温度 {structure.conditions.temperatureK ?? '未记录'}{structure.conditions.temperatureK !== null && ' K'}
            {' · '}压力 {structure.conditions.pressureKPa ?? '未记录'}{structure.conditions.pressureKPa !== null && ' kPa'}</p>
          {structure.limits.map((text) => <p key={text}>{text}</p>)}
        </>
      )}
    </div>
  )
}

const pointCounts = { distance: 2, angle: 3, dihedral: 4 } as const
interface MeasureProps {
  initialKind?: MeasurementKind
  saveLabel?: string
  view: SceneView
  structure: StructureInstance
  data: ViewerData | null
  onView: (patch: Partial<SceneView>) => void
  onSave: (measurement: SceneMeasurement) => void
  onNeighbors: (ids: string[]) => void
}

export function MeasurementPanel({ initialKind, saveLabel = '保存测量', view, structure, data, onView, onSave, onNeighbors }: MeasureProps) {
  const [kind, setKind] = useState<MeasurementKind>(initialKind??'distance')
  const [minimum, setMinimum] = useState(false)
  const [cutoff, setCutoff] = useState(3)
  const [neighbors, setNeighbors] = useState<string[]>([])
  const [neighborError, setNeighborError] = useState('')
  const points = useMemo(() => new Map((data?.points ?? []).map((point) => [point.id, point])), [data])
  const selected = view.selection.map((id) => points.get(id)).filter((point): point is ModelPoint => Boolean(point))
  const availableBonds = data?.bonds.filter(([from, to]) => !view.hidden.includes(from) && !view.hidden.includes(to)) ?? []
  const coordinates = selected.map((point) => point.position)
  const required = pointCounts[kind]
  const crystal = data?.structure
  const asMinimum = !!crystal && kind === 'distance' && minimum
  const normalized = crystal?.cell.unit === 'normalized'
  const unit = kind !== 'distance' ? '°' : normalized ? '模型单位' : 'Å'
  const from = selected[0]?.fractional
  const to = selected[1]?.fractional
  const distance = asMinimum && from && to && selected.length === 2 ? minimumImage(crystal.cell.matrix, from, to) : undefined
  const metric = selected.length === required ? measureGeometry(kind, coordinates) : undefined
  const value = asMinimum ? distance?.ok ? distance.distance : undefined : metric?.ok ? metric.value : undefined
  const method = asMinimum ? '非正交晶格最小镜像 · 精确整数搜索'
    : kind === 'dihedral' ? '笛卡尔有符号二面角 · B→C 右手方向'
      : kind === 'angle' ? '笛卡尔三点夹角 · 第二点为顶点'
        : crystal ? '所选超胞实例的笛卡尔位移' : '笛卡尔两点距离'
  const lastPoint = selected.at(-1)
  useEffect(() => { setNeighbors([]); setNeighborError('') }, [lastPoint?.siteId, cutoff])

  function queryNeighbors() {
    if (!crystal || !lastPoint?.siteId || !lastPoint.fractional) return
    try {
      const result = periodicNeighbors(crystal, lastPoint.siteId, cutoff)
      const center = crystal.basis.find((site) => site.id === lastPoint.siteId)
      const matches = new Set<string>()
      if (center) {
        const selectedTranslation = lastPoint.fractional.map((value, axis) => Math.round(value - center.fractional[axis]!))
        const key = (site: string, cell: number[]) => JSON.stringify([site, cell])
        const neighborKeys = new Set(result.map((neighbor) => key(neighbor.siteId,
          neighbor.translation.map((value, axis) => value + selectedTranslation[axis]!))))
        const basis = new Map(crystal.basis.map((site) => [site.id, site.fractional]))
        for (const point of points.values()) {
          const origin = point.siteId ? basis.get(point.siteId) : undefined
          if (origin && point.siteId && point.fractional && neighborKeys.has(key(point.siteId,
            point.fractional.map((value, axis) => Math.round(value - origin[axis]!))))) matches.add(point.id)
        }
      }
      onNeighbors([...matches])
      setNeighbors(result.slice(0, 80).map((item) => item.siteId + ' [' + item.translation.join(', ') + '] · '
        + item.distance.toFixed(4) + ' ' + (normalized ? '模型单位' : 'Å')))
      setNeighborError(result.length === 0 ? '该截断内没有其他周期位点。' : '找到 ' + result.length + ' 个周期邻位。')
    } catch (error) {
      onNeighbors([])
      setNeighbors([])
      setNeighborError(error instanceof Error ? error.message : '邻位计算失败。')
    }
  }

  return (
    <section className="mc-inspector-section" aria-label="坐标测量">
      <h3>坐标测量</h3>
      <select aria-label="测量类型" value={kind} onChange={(event) => setKind(event.target.value as MeasurementKind)}>
        <option value="distance">两点距离</option><option value="angle">三点夹角</option><option value="dihedral">四点有符号二面角</option>
      </select>
      <p>按顺序选 {required} 个点。{kind === 'angle' ? '第二点为顶点。' : ''}</p>
      <select aria-label="按编号选点" disabled={!data} value="" onChange={(event) => {
        const id = event.target.value
        if (!id) return
        onView({ selection: view.selection.includes(id) ? view.selection.filter((current) => current !== id) : [...view.selection, id].slice(-4) })
      }}>
        <option value="">从模型选点</option>
        {[...points.values()].filter((point) => !view.hidden.includes(point.id)).map((point) =>
          <option value={point.id} key={point.id}>{point.element} {point.index + 1} {point.siteId ? '· ' + point.siteId : ''}</option>)}
      </select>
      {availableBonds.length > 0 && <select aria-label="选择分子键" value="" onChange={(event) => {
        if (event.target.value === '') return
        const bond = availableBonds[Number(event.target.value)]
        if (bond) { setKind('distance'); onView({ selection: bond }) }
      }}>
        <option value="">选择键的两端</option>
        {availableBonds.map(([from, to], index) => {
          const left = points.get(from)
          const right = points.get(to)
          return <option value={index} key={from + ':' + to}>{left?.element} {(left?.index ?? 0) + 1} — {right?.element} {(right?.index ?? 0) + 1}</option>
        })}
      </select>}
      {selected.length > 0 && <ol className="mc-point-list">
        {selected.map((point) => (
          <li key={point.id}>
            <span>{point.element} {point.index + 1}</span>
            <small>{point.position.map((coordinate) => coordinate.toFixed(4)).join(', ')}</small>
            {point.fractional && <small>分数坐标 {point.fractional.map((coordinate) => coordinate.toFixed(4)).join(', ')} · 占位 {point.occupancy}</small>}
          </li>
        ))}
      </ol>}
      {crystal && kind === 'distance' && <label><input type="checkbox" checked={minimum} onChange={(event) => setMinimum(event.target.checked)} /> 显示最小镜像距离</label>}
      {(metric || distance) && <output className="mc-result" aria-label="测量结果">
        {value === undefined ? '所选坐标不可计算' : value.toFixed(4) + ' ' + unit}
        <small>{method}</small>
      </output>}
      <div className="mc-toolbar">
        <button aria-label="清除当前测量点选" disabled={!view.selection.length} onClick={() => onView({ selection: [] })}>清除点选</button>
        <button disabled={value === undefined} onClick={() => {
          if (value === undefined) return
          onSave({
            id: crypto.randomUUID(), structureId: structure.id, structureRevision: structure.revision,
            kind, pointIds: selected.map((point) => point.id), coordinates, value, unit,
            coordinateMode: asMinimum ? 'minimum-image' : crystal ? 'periodic-instance' : 'cartesian', method,
          })
        }}>{saveLabel}</button>
      </div>
      {crystal && lastPoint?.siteId && (
        <details>
          <summary>周期邻位</summary>
          <p>按坐标和截断列出周期近邻。保留部分占位；画布用橙色标出当前可见的邻位。</p>
          <label>距离截断（{normalized ? '模型单位' : 'Å'}） <input type="number" aria-label="邻位距离截断" min=".1" max="20" step=".1" value={cutoff} onChange={(event) => setCutoff(event.target.valueAsNumber || 0)} /></label>
          <button disabled={cutoff <= 0 || cutoff > 20} onClick={queryNeighbors}>计算邻位</button>
          <button onClick={() => { onNeighbors([]); setNeighbors([]); setNeighborError('') }}>清除邻位</button>
          <p>{neighborError}</p>
          {neighbors.map((neighbor) => <p key={neighbor}>{neighbor}</p>)}
        </details>
      )}
    </section>
  )
}
