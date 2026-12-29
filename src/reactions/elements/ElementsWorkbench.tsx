import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowUpRight, Play, Search } from 'lucide-react'
import { loadCatalog, type CatalogRecord } from '../../catalog/api'
import { localizedName, localizationLabels } from '../../catalog/localization'
import { equationText } from '../ui/equationText'
import {
  configurationReference, electronicStructure, elementBySymbol, elementTrend, familyNames, halogenRadii,
  matchElements, oxidationExamples, periodicElements, periodicReference, propertiesReference, reactionsForElement,
  type PeriodicElement,
} from './periodicData'
import './elements.css'

const classExamples = [
  'mol-xlyofnoqvpjjnp-uhfffaoysa-n', 'mol-qgzkdvfqnngyky-uhfffaoysa-n',
  'mol-vnwktokethgbqd-uhfffaoysa-n', 'mol-curltugmzlyldi-uhfffaoysa-n', 'mol-ijgrmhoshxdmsa-uhfffaoysa-n',
  'mol-mymofizgzyhomd-uhfffaoysa-n', 'mol-mhajpdpjqmaiiy-uhfffaoysa-n', 'mol-kzbuyrjdoakodt-uhfffaoysa-n',
  'mol-rahzwnyvwxnfoc-uhfffaoysa-n', 'mol-qaowncqodcnurd-uhfffaoysa-l', 'mol-vggsqfucumxweo-uhfffaoysa-n',
  'cod-9012293', 'cod-1200018', 'cod-9003308', 'cod-1011240', 'cod-1010914',
  'cod-1536409', 'cod-1557220', 'cod-1537315', 'cod-5000088', 'cod-4102355',
  'cod-1011127', 'cod-1010046', 'cod-1010990', 'cod-1011054', 'cod-1563565',
]
const representativeOrder = new Map(classExamples.map((id, index) => [id, index]))
const referenceLinks = [
  { url: periodicReference, text: 'IUPAC 周期表（原子序数、族和周期）' },
  { url: configurationReference, text: 'OpenStax Chemistry 2e §6.4（基态电子排布）' },
  { url: propertiesReference, text: 'OpenStax Chemistry 2e §6.5（周期趋势、表 6.2）' },
]
const superscript = '⁰¹²³⁴⁵⁶⁷⁸⁹'
const groupNumbers = Array.from({ length: 18 }, (_, index) => index + 1)
const periodNumbers = Array.from({ length: 7 }, (_, index) => index + 1)
const shellColors = ['#196754', '#2e6e82', '#894b1e', '#543783', '#9a464b', '#536b27', '#6a5319']

function configText(notation: string) {
  return notation.replace(/([spdf])(\d+)/g, (_, letter: string, count: string) => letter +
    [...count].map((digit) => superscript[Number(digit)]!).join(''))
}

function AtomicModel({ element }: { element: PeriodicElement }) {
  const data = electronicStructure(element.symbol)
  if (!data) return (
    <section className="rx-element-card">
      <h3>中性原子</h3>
      <p>{element.number} 个质子 · {element.number} 个电子</p>
      <p className="rx-element-muted">本地课堂排布样本未收录该元素。</p>
    </section>
  )
  return (
    <section className="rx-element-card">
      <h3>中性原子 · 基态</h3>
      <div className="rx-element-atom">
        <svg className="rx-element-shells" viewBox="0 0 240 240" role="img"
          aria-label={element.name + '基态中性原子的电子层计数，从内到外 ' + data.shells.join('、')}>
          <circle cx="120" cy="120" r="12" fill="#174c4d" />
          {data.shells.map((count, index) => {
            const radius = 24 + index * 15
            const color = shellColors[index]!
            const dots = Array.from({ length: count }, (_, offset) => {
              const angle = 2 * Math.PI * offset / count + index * .37
              return { cx: 120 + radius * Math.cos(angle), cy: 120 + radius * Math.sin(angle) }
            })
            return <g key={index}><circle cx="120" cy="120" r={radius} fill="none" stroke={color} opacity=".50" />
              {dots.map(({ cx, cy }, offset) => <circle key={offset} cx={cx} cy={cy} r="2.6" fill={color} />)}</g>
          })}
          <text x="120" y="124" textAnchor="middle" fill="white" fontSize="10">{element.number}</text>
        </svg>
        <div className="rx-element-atom-meta">
          <p>{element.number} 个质子 · {element.number} 个电子</p>
          <p><b>{configText(data.configuration)}</b></p>
          <dl>{data.shells.map((value, index) => <div key={index} style={{ borderColor: shellColors[index] }}>
            <dt>第 {index + 1} 层</dt><dd>{value} e⁻</dd>
          </div>)}</dl>
        </div>
      </div>
      <p className="rx-element-muted">圆环示意各主电子层的电子数，半径和点位仅用于排布示意。原子的实际空间分布由量子态描述。</p>
    </section>
  )
}

function SpeciesLinks({ records, selected }: { records: CatalogRecord[] | null; selected: PeriodicElement }) {
  const items = (records ?? []).flatMap((record) => {
    const { entity, pack } = record
    if (!entity.offlineAvailable || pack.tier !== 'core' || !entity.elements.includes(selected.symbol)) return []
    const name = localizedName(entity)
    if (name.state === 'unverified' || name.state === 'conflict') return []
    const order = representativeOrder.get(entity.id)
    return order !== undefined || (name.classroom && ['retained', 'source-confirmed'].includes(name.state))
      ? [{ record, name, order: order ?? classExamples.length }] : []
  }).sort((left, right) => left.order - right.order).slice(0, 5)
  return <section className="rx-element-card">
    <h3>代表物质 · 离线三维结构</h3>
    {records === null && <p role="status" className="rx-element-muted">正在核对本地结构库…</p>}
    {records !== null && items.length === 0 && <p className="rx-element-muted">暂无已关联的课堂代表结构。</p>}
    <ul className="rx-element-structures">{items.map(({ name, record }) =>
      <li key={record.entity.id}>
        <a href={'#/catalog/' + encodeURIComponent(record.entity.id)}>{name.title} <b>{name.formula}</b> <ArrowUpRight size={14} aria-hidden="true" /></a>
        <small>{localizationLabels[name.state]}</small>
      </li>)}</ul>
  </section>
}

function ReactionLinks({ selected, onOpenReaction }: { selected: PeriodicElement; onOpenReaction: (id: string) => void }) {
  const reactions = reactionsForElement(selected.symbol)
  return <section className="rx-element-card">
    <h3>相关反应与平衡</h3>
    {!reactions.length && <p className="rx-element-muted">暂无含该元素的已核对来源反应。</p>}
    <ul className="rx-element-reactions">{reactions.map(({ reaction, playable }) => <li key={reaction.id}>
      <details>
        <summary>{reaction.titleZh} <small>{playable ? '可播放' : '方程式资料'}</small></summary>
        <p><b>{equationText(reaction)}</b></p>
        {reaction.conditions?.map((condition) => <p key={condition}>{condition}</p>)}
        {reaction.sources?.map(({ id, title, url, locator }) =>
          <p key={id}>{url ? <a href={url} target="_blank" rel="noreferrer">{title}</a> : title}{locator && ' · ' + locator}</p>)}
        {playable && <button className="rx-primary" onClick={() => onOpenReaction(reaction.id)}><Play size={14} aria-hidden="true" /> 打开{reaction.titleZh}</button>}
      </details>
    </li>)}</ul>
  </section>
}

function TrendCard({ selected, select }: { selected: PeriodicElement; select: (element: PeriodicElement) => void }) {
  return <section className="rx-element-card">
    <h3>周期规律</h3>
    <p>{elementTrend(selected)}</p>
    <details open={selected.family === 'halogen' ? true : undefined}>
      <summary>比较卤素共价半径</summary>
      <p className="rx-element-muted">单位 pm（皮米）。均采用 OpenStax 表 6.2 的来源定义。</p>
      <div className="rx-element-radii">
        {halogenRadii.map(({ symbol, radius, atomicNumber }) => <button type="button" key={symbol}
          aria-label={symbol + '，共价半径 ' + radius + ' 皮米'} aria-pressed={selected.number === atomicNumber}
          onClick={() => { const next = elementBySymbol.get(symbol); if (next) select(next) }}>
          <b>{symbol}</b> <span aria-hidden="true" className="rx-element-radius-bar"><i style={{ width: (100 * radius / 133) + '%' }} /></span>
          <span>{radius}</span>
        </button>)}
      </div>
    </details>
  </section>
}

function nearestElement(start: PeriodicElement, key: string) {
  const vertical = key === 'ArrowUp' || key === 'ArrowDown'
  const direction = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
  const matched = periodicElements.filter((element) => vertical
    ? (element.row - start.row) * direction > 0
    : element.row === start.row && (element.column - start.column) * direction > 0)
  return matched.sort((left, right) => vertical
    ? Math.abs(left.row - start.row) - Math.abs(right.row - start.row) ||
      Math.abs(left.column - start.column) - Math.abs(right.column - start.column)
    : Math.abs(left.column - start.column) - Math.abs(right.column - start.column))[0]
}

export default function ElementsWorkbench({ onOpenReaction }: { onOpenReaction: (id: string) => void }) {
  const [selected, setSelected] = useState(() => elementBySymbol.get('Fe')!)
  const [query, setQuery] = useState('')
  const [records, setRecords] = useState<CatalogRecord[] | null>(null)
  const [failed, setFailed] = useState(false)
  const board = useRef<HTMLDivElement>(null)
  const matches = matchElements(query)
  const showingMatches = Boolean(query.trim())
  const chemistryExamples = oxidationExamples[selected.symbol]

  useEffect(() => {
    let current = true
    loadCatalog().then((result) => {
      if (!current) return
      setRecords(result.records)
      setFailed(result.issues.length > 0)
    }).catch(() => {
      if (!current) return
      setRecords([])
      setFailed(true)
    })
    return () => { current = false }
  }, [])

  function choose(element: PeriodicElement, focus = false) {
    setSelected(element)
    const cell = board.current?.querySelector<HTMLButtonElement>('button[data-atomic-number="' + element.number + '"]')
    if (focus) cell?.focus({ preventScroll: true })
    if (cell && board.current) {
      const cellBounds = cell.getBoundingClientRect()
      const boardBounds = board.current.getBoundingClientRect()
      if (cellBounds.left < boardBounds.left) board.current.scrollLeft += cellBounds.left - boardBounds.left - 4
      else if (cellBounds.right > boardBounds.right) board.current.scrollLeft += cellBounds.right - boardBounds.right + 4
    }
  }

  function move(event: KeyboardEvent<HTMLButtonElement>, from: PeriodicElement) {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? periodicElements[0] : event.key === 'End' ? periodicElements.at(-1) : nearestElement(from, event.key)
    if (next) choose(next, true)
  }

  return <section className="rx-elements" aria-labelledby="rx-element-title">
    <header className="rx-element-header">
      <div><h2 id="rx-element-title">元素周期表</h2><p>请选择元素，观察原子结构并追踪代表物质与反应。</p></div>
      <form className="rx-element-search" onSubmit={(event) => {
        event.preventDefault()
        if (matches[0]) { choose(matches[0], true); setQuery('') }
      }}>
        <Search size={17} aria-hidden="true" />
        <input type="search" aria-label="搜索周期表元素" placeholder="名称、符号或原子序数" value={query}
          onChange={(event) => setQuery(event.currentTarget.value)} />
        <button type="submit" disabled={!matches.length}>定位</button>
        {showingMatches && <div className="rx-element-results" aria-label="元素搜索结果">
          {matches.length ? matches.slice(0, 8).map((item) => <button key={item.number} type="button" onClick={() => {
            choose(item, true)
            setQuery('')
          }}>{item.number} · {item.symbol} · {item.name}</button>) : <span role="status">没有匹配的元素</span>}
        </div>}
      </form>
    </header>

    <div className="rx-element-board" ref={board} role="group" aria-label="元素周期表，按方向键移动，Home 和 End 跳至首末">
      <div className="rx-element-grid">
        {groupNumbers.map((group) => <span key={group} aria-hidden="true" className="rx-element-axis" style={{ gridColumn: group + 1, gridRow: 1 }}>{group}</span>)}
        {periodNumbers.map((period) => <span key={period} aria-hidden="true" className="rx-element-axis" style={{ gridColumn: 1, gridRow: period + 1 }}>{period}</span>)}
        <span className="rx-element-axis rx-element-decoupled" aria-hidden="true" style={{ gridColumn: 4, gridRow: 7 }}>57–71</span>
        <span className="rx-element-axis rx-element-decoupled" aria-hidden="true" style={{ gridColumn: 4, gridRow: 8 }}>89–103</span>
        <span className="rx-element-axis" aria-hidden="true" style={{ gridColumn: '2 / 4', gridRow: 9 }}>镧系</span>
        <span className="rx-element-axis" aria-hidden="true" style={{ gridColumn: '2 / 4', gridRow: 10 }}>锕系</span>
        {periodicElements.map((element) => <button type="button" key={element.number} className="rx-element-cell"
          aria-label={element.name + ' ' + element.symbol + '，原子序数 ' + element.number}
          aria-pressed={selected.number === element.number} data-atomic-number={element.number}
          data-family={element.family} tabIndex={selected.number === element.number ? 0 : -1}
          style={{ gridColumn: element.column + 1, gridRow: element.row + 1 }}
          onClick={() => choose(element)}
          onKeyDown={(event) => move(event, element)}
        ><small>{element.number}</small><strong>{element.symbol}</strong><span>{element.name}</span></button>)}
      </div>
    </div>
    <div className="rx-element-legend" aria-label="周期表着色说明">
      {Object.entries(familyNames).map(([kind, label]) => <span key={kind} data-family={kind}>{label}</span>)}
    </div>

    <section className="rx-element-detail" aria-labelledby="rx-element-heading">
      <header className="rx-element-selected">
        <div className="rx-element-token" data-family={selected.family}><small>{selected.number}</small><strong>{selected.symbol}</strong></div>
        <div><h2 id="rx-element-heading">{selected.name} <span lang="en">{selected.english}</span></h2>
          <p>第 {selected.period} 周期 · {selected.group ? '第 ' + selected.group + ' 族' : familyNames[selected.family]}</p>
        </div>
      </header>
      <div className="rx-element-detail-grid">
        <AtomicModel element={selected} />
        <section className="rx-element-card">
          <h3>常见氧化数示例</h3>
          {chemistryExamples?.length ? <>
            <ul className="rx-element-oxidation">{chemistryExamples.map(({ number, compound }) =>
              <li key={number}><b>{number > 0 ? '+' : '−'}{Math.abs(number)}</b> {compound}</li>)}</ul>
            <p className="rx-element-muted">氧化数是形式记账，需注明化合物或离子。</p>
          </> : <p className="rx-element-muted">本地课堂示例未覆盖该元素的化合物氧化数。</p>}
          <p>元素以单质存在时氧化数为 0。</p>
        </section>
        <TrendCard key={selected.number} selected={selected} select={choose} />
        <SpeciesLinks records={records} selected={selected} />
        <ReactionLinks selected={selected} onOpenReaction={onOpenReaction} />
      </div>
      {failed && <p className="rx-element-muted" role="status">部分结构包未完成校验，代表结构清单可能不完整。</p>}
      <footer className="rx-element-sources">
        {referenceLinks.map(({ url, text }) => <a key={url} href={url} target="_blank" rel="noreferrer">{text}</a>)}
      </footer>
    </section>
  </section>
}
