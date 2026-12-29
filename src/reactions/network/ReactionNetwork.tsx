import { useId, useMemo, useRef, useState } from 'react'
import { termKey, type Term } from '../core'
import { playableScenes } from '../data/playable-scenes'
import { referenceReactions } from '../data/library'
import { equationText, termText } from '../ui/equationText'
import { reactionReviewText } from '../ui/reviewText'
import {
  buildReactionLinks, findTransferRoutes, networkTopics, speciesInLinks, type NetworkElement, type ReactionLink,
} from './transferGraph'
import './reaction-network.css'

const sceneRecords = playableScenes.map(({ reaction }) => reaction)
const networkRecords = [...sceneRecords, ...referenceReactions]
const playableIds = new Set(sceneRecords.map(({ id }) => id))
const phaseText = { aq: '水相', s: '固态', l: '液态', g: '气态' }
const topicEntries = Object.entries(networkTopics) as [NetworkElement, string][]

function speciesLabel(term: Term) {
  const formula = term.displayFormula || term.formula
  return [term.nameZh, formula, term.phase && phaseText[term.phase]].filter(Boolean).join(' · ')
}

function NetworkSpecies({
  terms, selected, onSelect,
}: {
  terms: readonly Term[]
  selected: string
  onSelect: (key: string) => void
}) {
  return <div className="rx-network-species">
    {terms.map((term) => {
      const key = termKey(term)
      return <button type="button" key={key} aria-pressed={selected === key}
        title={speciesLabel(term)} onClick={() => onSelect(key)}>
        {termText(term)}
      </button>
    })}
  </div>
}

function LinkDetails({ link, open }: { link: ReactionLink; open: (id: string) => void }) {
  const { record } = link
  return <article className="rx-panel rx-network-details" aria-label="所选反应">
    <h3>{record.titleZh}</h3>
    <p className="rx-card-equation">{equationText(record)}</p>
    <dl>
      <dt>适用条件</dt>
      <dd>{record.conditions?.join('。') || '材料未提供适用条件。'}</dd>
      {record.phenomenon && <><dt>现象与结果</dt><dd>{record.phenomenon}</dd></>}
      {record.limitations?.length ? <><dt>科学边界</dt><dd>{record.limitations.join(' ')}</dd></> : null}
      <dt>审核状态</dt>
      <dd>{reactionReviewText(record.reviewState)}</dd>
    </dl>
    <ul className="rx-network-sources">
      {record.sources?.map(({ id, title, locator, url }) => <li key={id}>
        {url?.startsWith('https://') ? <a href={url} target="_blank" rel="noopener noreferrer">{title}</a> : title}
        {locator && ' · ' + locator}
      </li>)}
    </ul>
    {link.playable
      ? <button className="rx-primary" type="button" onClick={() => open(record.id)}>播放此反应场景</button>
      : <small className="rx-network-badge">方程式资料</small>}
  </article>
}

export default function ReactionNetwork({ onOpenReaction }: { onOpenReaction: (id: string) => void }) {
  const [element, setElement] = useState<NetworkElement>('Fe')
  const [condition, setCondition] = useState('')
  const [onlyPlayable, setOnlyPlayable] = useState(false)
  const [selectedNode, setSelectedNode] = useState('')
  const [selectedLink, setSelectedLink] = useState('')
  const [start, setStart] = useState('')
  const [target, setTarget] = useState('')
  const detailId = useId()
  const detailPanel = useRef<HTMLDivElement>(null)

  const links = useMemo(() => buildReactionLinks(networkRecords, element, playableIds), [element])
  const matchingLinks = useMemo(() => {
    const query = condition.trim().toLowerCase()
    return links.filter(({ record, playable }) => (!onlyPlayable || playable)
      && (!query || record.conditions?.some((text) => text.toLowerCase().includes(query))))
  }, [condition, links, onlyPlayable])
  const species = useMemo(() => speciesInLinks(matchingLinks), [matchingLinks])
  const visibleNode = species.get(selectedNode)
  const visibleStart = species.has(start) ? start : ''
  const visibleTarget = species.has(target) ? target : ''
  const detail = matchingLinks.find(({ record }) => record.id === selectedLink)
  const search = useMemo(() => findTransferRoutes(matchingLinks, visibleStart, visibleTarget),
    [matchingLinks, visibleStart, visibleTarget])

  function switchElement(next: NetworkElement) {
    setElement(next)
    setCondition('')
    setSelectedNode('')
    setSelectedLink('')
    setStart('')
    setTarget('')
  }

  function chooseNode(key: string) {
    setSelectedNode((previous) => previous === key ? '' : key)
    setSelectedLink('')
  }

  const endpointOptions = [...species].map(([key, term]) => <option key={key} value={key}>{speciesLabel(term)}</option>)
  return <section className="rx-library rx-network" aria-label="物质转化网络">
    <header className="rx-network-header">
      <div><h2>物质转化网络</h2><p>沿同一元素查阅来源已核对的反应。点选物质可查看支路，点选中间的反应查看完整方程式、条件和来源。</p></div>
      <div className="rx-actions" role="group" aria-label="转化专题">
        {topicEntries.map(([key, title]) => <button type="button" key={key} aria-pressed={element === key}
          onClick={() => switchElement(key)}>{title} <span>{key}</span></button>)}
      </div>
    </header>
    <div className="rx-network-filter">
      <label>按条件筛选 <input value={condition} placeholder="例如 水溶液" maxLength={80}
        onChange={(event) => setCondition(event.target.value)} /></label>
      <label><input type="checkbox" checked={onlyPlayable}
        onChange={(event) => setOnlyPlayable(event.target.checked)} /> 只看可播放反应</label>
      <output>{matchingLinks.length} 条反应 · {species.size} 种物质</output>
    </div>
    {matchingLinks.length > 0 ? <>
      <div className="rx-network-grid">
        <section className="rx-panel rx-network-graph" aria-label="反应支路">
          {visibleNode && <div className="rx-network-focus">
            <strong>已选 {speciesLabel(visibleNode)}</strong>
            <button type="button" onClick={() => setStart(selectedNode)}>设为起点</button>
            <button type="button" onClick={() => setTarget(selectedNode)}>设为终点</button>
            <button type="button" onClick={() => setSelectedNode('')}>清除选中</button>
          </div>}
          {matchingLinks.map((link) => {
            const { record, from, to, playable } = link
            const related = Boolean(visibleNode) && [...from, ...to].some((term) => termKey(term) === selectedNode)
            return <article className="rx-network-row" data-related={related} key={record.id}>
              <NetworkSpecies terms={from} selected={selectedNode} onSelect={chooseNode} />
              <button className="rx-network-link" type="button" aria-controls={detailId} aria-pressed={selectedLink === record.id}
                onClick={() => setSelectedLink(record.id)}>
                <span>{record.titleZh}</span>
                <span className="rx-network-direction" role="img" aria-label={record.reversible ? '可逆箭头' : '单向箭头'}>{record.reversible ? '⇌' : '→'}</span>
                <small>{playable ? '可播放' : '方程式资料'}</small>
              </button>
              <NetworkSpecies terms={to} selected={selectedNode} onSelect={chooseNode} />
            </article>
          })}
        </section>
        <div ref={detailPanel} id={detailId}>
          {detail
            ? <LinkDetails link={detail} open={onOpenReaction} />
            : <section className="rx-panel rx-network-details" aria-label="反应详情"><p>点选一条反应查看共反应物、条件和出处。</p></section>}
        </div>
      </div>
      <section className="rx-panel rx-network-route" aria-label="多步转化">
        <h3>多步转化</h3>
        <div className="rx-network-filter">
          <label>起点 <select value={visibleStart} onChange={(event) => setStart(event.target.value)}>
            <option value="">选择物质</option>{endpointOptions}
          </select></label>
          <label>终点 <select value={visibleTarget} onChange={(event) => setTarget(event.target.value)}>
            <option value="">选择物质</option>{endpointOptions}
          </select></label>
        </div>
        <p>路径按当前筛选连接物质与净计量式。每步须分别核对共反应物、介质和适用条件，工业可行性与原子去向需另行取证。</p>
        {visibleStart && visibleTarget && visibleStart === visibleTarget && <p role="status">请选择不同的起点和终点。</p>}
        {visibleStart && visibleTarget && visibleStart !== visibleTarget && !search.routes.length &&
          <p role="status">当前筛选中未找到五步以内的连接。</p>}
        {search.routes.map((steps, index) => <article className="rx-network-path" key={index}>
          <h4>{steps.length} 步转化</h4>
          <ol>
            {steps.map(({ link, from, to, reversed }) => <li key={link.record.id}>
              <span>{speciesLabel(from)} → {speciesLabel(to)}</span>
              <button type="button" aria-controls={detailId} aria-pressed={selectedLink === link.record.id} onClick={() => {
                setSelectedLink(link.record.id)
                detailPanel.current?.scrollIntoView?.({ block: 'nearest' })
              }}>{link.record.titleZh}{reversed ? '（逆向）' : ''}</button>
            </li>)}
          </ol>
        </article>)}
        {search.searchLimited && <p>搜索最多检查五步，展示至多三条连接。</p>}
      </section>
    </> : <p className="rx-panel" role="status">{links.length
      ? '当前条件下没有匹配的反应。'
      : '此专题暂缺有来源定位且通过守恒校验的反应。'}</p>}
  </section>
}
