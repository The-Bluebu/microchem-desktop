import { useExperimentTimeline } from '../experimentRuntime'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { formatPlotValue } from '../../charts/chartCanvas'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import type { OrganicStructureTerm } from '../../data/reviewed-organic-structure'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import { organicRouteOptions, routeAmountLimits, routeLedger, routeOptions, routePlan, routeReaction, routeScope, routeSteps,
  type RouteSettings } from './organicRouteModel'
import './organic-route.css'

const start: RouteSettings = { route: 'acetoacetate', feed: 4, supplement: 3, stages: 0 }
type StepId = keyof typeof routeSteps
const highlights: Record<string, string> = {
  'ethene': 'CH₂=CH₂', 'ethanol': 'OH', 'ethyl-acetate': 'C(=O)O',
  'ethyl-acetoacetate': 'C(=O)CH₂C(=O)O', '1-2-dibromoethane': 'Br',
}

function Structure({ term }: { term: OrganicStructureTerm }) {
  const formula = term.displayFormula ?? term.formula
  const marker = highlights[term.speciesId]
  const parts = marker ? formula.split(marker) : [formula]
  return <p><span>{term.nameZh}</span>{' '}
    <code>{parts.map((part, index) => <Fragment key={index}>{index > 0 && <mark>{marker}</mark>}{part}</Fragment>)}</code></p>
}

export default function OrganicRouteWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [initial] = useState(() => {
    const restored = readCheckpoint('organicRoute', checkpoint)
    if (!restored) return { settings: start, selectedNext: false }
    const { selectedNext, ...settings } = restored
    return { settings, selectedNext: selectedNext ?? (checkpoint?.progress ?? 0) > 0 }
  })
  const [settings, setSettings] = useState(initial.settings)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(4400)
    clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  const plan = useMemo(() => routePlan(settings), [settings])
  const options = routeOptions[settings.route]
  const [chosen, setChosen] = useState<StepId | undefined>(() => initial.selectedNext ? plan.current : undefined)
  const candidate = useMemo(() => chosen ? plan.inspect(chosen) : undefined, [chosen, plan])
  const matching = chosen !== undefined && chosen === plan.current
  const enabled = matching && !!candidate?.model.maxExtent
  const progress = enabled ? snapshot.progress : 0
  const preview = matching && candidate ? candidate.sample(progress) : plan.stock
  const ledger = routeLedger(plan.species, plan.initial, preview)
  const reaction = chosen ? routeReaction(chosen) : undefined
  const completed = settings.stages === plan.steps.length
  const limitNames = candidate?.model.limitingSpecies.map((id) => plan.species.get(id)?.nameZh ?? id).join('、')

  useEffect(() => {
    const unsubscribe = timeline.subscribe(setSnapshot)
    return () => { unsubscribe(); timeline.dispose() }
  }, [timeline])

  function resetSelection() {
    timeline.reset()
    setChosen(undefined)
  }

  function updateStock(values: Partial<Pick<RouteSettings, 'route' | 'feed' | 'supplement'>>) {
    resetSelection()
    setSettings((state) => ({ ...state, ...values, stages: 0 }))
  }

  function advance() {
    if (!enabled || progress !== 1) return
    resetSelection()
    setSettings((state) => ({ ...state, stages: state.stages + 1 }))
  }

  function exportInventory() {
    const cells = [
      ['路线', '起始原料库存 (mmol)', '辅料库存 (mmol)', '已应用步骤', '当前预览比例', '物料', '起始 (mmol)', '已确认 (mmol)', '预览 (mmol)'],
      ...[...plan.species].map(([id, term]) => [options.label, settings.feed, settings.supplement, settings.stages,
        progress, term.nameZh, plan.initial[id], plan.stock[id], preview[id]]),
    ]
    cells.push([], ['模型边界', routeScope], ['步骤来源', '版本', '出处', '定位'])
    for (const id of plan.steps) {
      const record = routeReaction(id)
      for (const ref of record.sources ?? []) {
        cells.push([routeSteps[id].title, record.revision, ref.url ?? ref.title, ref.locator ?? ''])
      }
    }
    const csv = cells.map((row) => row.map((value) => '"' + String(value).replaceAll('"', '""') + '"').join(',')).join(String.fromCharCode(13, 10))
    downloadBlob(new Blob([String.fromCharCode(0xfeff), csv], { type: 'text/csv;charset=utf-8' }), 'microchem-organic-route.csv')
  }

  useExperimentTimeline(timeline, enabled)
  return <section className="chemistry-chart" aria-label="官能团合成路线工作台">
    <header className="chemistry-chart-header">
      <div><h2>官能团合成路线</h2><p>{routeScope}</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => onSave({ ...settings, selectedNext: matching }, progress)}>保存实验到课件</button>}
        <button type="button" onClick={exportInventory}>导出物料 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="路线与初始库存">
        <label>合成目标
          <select value={settings.route} onChange={(event) => {
            const route = organicRouteOptions.find((option) => option === event.currentTarget.value)
            if (route) updateStock({ route })
          }}>
            {organicRouteOptions.map((id) => <option key={id} value={id}>{routeOptions[id].label}</option>)}
          </select>
        </label>
        <label>起始有机物 · {plan.species.get(plan.source)?.nameZh}
          <input type="range" aria-label="起始有机物库存" {...routeAmountLimits} value={settings.feed}
            onChange={(event) => updateStock({ feed: event.currentTarget.valueAsNumber })} />
          <output>{formatPlotValue(settings.feed)} mmol</output>
        </label>
        <label>限量辅料 · {plan.species.get(plan.reagent)?.nameZh}
          <input type="range" aria-label="限量辅料库存" {...routeAmountLimits} value={settings.supplement}
            onChange={(event) => updateStock({ supplement: event.currentTarget.valueAsNumber })} />
          <output>{formatPlotValue(settings.supplement)} mmol</output>
        </label>
        <p>每条路线的水初始库存为起始有机物的 1.5 倍。</p>
        <p>先按当前库存推断下一步，再对照结构与来源。拖动计量条可逐点读数。确认后才更新下一步库存。</p>
      </aside>
      <article className="chemistry-chart-main">
        <h3>已确认 {settings.stages} / {plan.steps.length} 步</h3>
        {settings.stages > 0 && <ol aria-label="已确认步骤">
          {plan.steps.slice(0, settings.stages).map((id) => <li key={id}>{routeSteps[id].title}</li>)}
        </ol>}
        <div className="chemistry-chart-choices" role="group" aria-label="候选步骤">
          {options.options.map((id) => <button key={id} type="button" aria-pressed={chosen === id}
            onClick={() => { timeline.reset(); setChosen(id) }}>{routeSteps[id].title}</button>)}
        </div>
        {chosen && reaction && <div className="organic-route-step">
          <div className="organic-route-structures" aria-label="两端官能团对照">
            <Structure term={plan.species.get(routeSteps[chosen].from)!} />
            <span aria-hidden="true">→</span>
            <Structure term={plan.species.get(routeSteps[chosen].to)!} />
          </div>
          <p>{routeSteps[chosen].changes}</p>
          <p>{reaction.reactants.map((term) => formatTerm(term)).join(' + ')} {'→'} {reaction.products.map((term) => formatTerm(term)).join(' + ')}</p>
          <p>{reaction.conditions?.join(' ')} {reaction.limitations?.join(' ')}</p>
          <ul aria-label="步骤来源">{reaction.sources?.map((ref) => <li key={ref.id}>
            {ref.url ? <a href={ref.url} target="_blank" rel="noreferrer">{ref.title}</a> : ref.title} · {ref.locator}
          </li>)}</ul>
          {!completed && !matching && <p role="status" aria-label="步骤核验">该步骤不能承接当前路线。检查库存中的中间体和净式方向。</p>}
          {matching && <p role="status" aria-label="步骤核验">限量物种 {limitNames}。该步理论反应进度上限 {formatPlotValue(candidate?.model.maxExtent ?? 0)} mmol。</p>}
        </div>}
        {enabled && <div className="organic-route-playhead">
          <label>步骤计量进度
            <input type="range" aria-label="步骤计量进度" min="0" max="100" value={Math.round(progress * 100)}
              onChange={(event) => { timeline.pause(); timeline.seek(event.currentTarget.valueAsNumber / 100) }} />
            <output>{Math.round(progress * 100)}%</output>
          </label>
          <div className="chemistry-chart-choices">
            <button type="button" onClick={() => snapshot.playing ? timeline.pause() : timeline.play()}>
              {snapshot.playing ? '暂停计量变化' : '播放计量变化'}</button>
            <button type="button" onClick={() => timeline.seek(1)}>查看本步理论终点</button>
            <button type="button" disabled={progress !== 1} onClick={advance}>确认并进入下一步</button>
          </div>
        </div>}
        {settings.stages > 0 && <button type="button" onClick={() => {
          resetSelection(); setSettings((state) => ({ ...state, stages: state.stages - 1 }))
        }}>撤回上一确认步骤</button>}
        <table className="organic-route-stock" aria-label="合成路线物料账">
          <thead><tr><th scope="col">物种</th><th scope="col">初始 mmol</th><th scope="col">已确认 mmol</th><th scope="col">本步预览 mmol</th></tr></thead>
          <tbody>{[...plan.species].map(([id, term]) => <tr key={id}>
            <th scope="row">{term.nameZh}</th><td>{formatPlotValue(plan.initial[id]!)}</td>
            <td>{formatPlotValue(plan.stock[id]!)}</td><td>{formatPlotValue(preview[id]!)}</td>
          </tr>)}</tbody>
        </table>
        <p>原子账差 {Array.from(ledger.elements, ([id, delta]) => id + ' ' + formatPlotValue(delta)).join('，')} mmol。电荷账差 {formatPlotValue(ledger.charge)} mmol。</p>
        {completed && <p role="status" aria-label="路线完成">已到达目标。确认库存中的{plan.species.get(plan.target)?.nameZh}
          {' '}{formatPlotValue(plan.stock[plan.target]!)} mmol 是路线计量值。</p>}
      </article>
    </div>
  </section>
}

function formatTerm(term: OrganicStructureTerm) {
  return (term.coefficient === 1 ? '' : term.coefficient + ' ') + (term.displayFormula ?? term.formula)
}
