import { useExperimentTimeline } from '../experimentRuntime'
import { useEffect, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import '../../charts/chemistry-chart.css'
import { SimulationTimeline } from '../../simulation/timeline'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  daniellBoundary, daniellCases, daniellControls, daniellCsv, daniellEquations, daniellPoint, daniellSources,
  defaultDaniellSettings, type DaniellSettings,
} from './daniellCellModel'
import './daniell-cell.css'

const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3, useGrouping: false })
const measurement = (value: number) => format.format(Math.abs(value) < 1e-9 ? 0 : value)
const mmol = (value: number) => measurement(value) + ' mmol'

const inventoryNames = { zinc: 'Zn(s)', copper: 'Cu²⁺(aq)', bridge: '盐桥可迁移离子对' }
const residualNames = {
  zinc: '锌物料余差', copper: '铜物料余差', nitrate: '硝酸根物料余差', potassium: '钾物料余差',
  electrons: '外路电子余差', anodeCharge: '锌槽电荷余差', cathodeCharge: '铜槽电荷余差', bridgeCharge: '盐桥电荷余差',
} satisfies Record<keyof ReturnType<typeof daniellPoint>['residuals'], string>

type DirectionTrackProps = {
  species: string
  direction: 'left' | 'right'
  label: string
  progress: number
  active: boolean
  connected: boolean
}

function DirectionTrack({ species, direction, label, progress, active, connected }: DirectionTrackProps) {
  return <div className="daniell-track" data-connected={connected} data-direction={direction}>
    <span>{label}</span>
    <div className="daniell-track-rail" aria-hidden="true">
      {active && [0, 1 / 3, 2 / 3].map((offset) => {
        const position = (progress * 5 + offset) % 1
        return <i key={offset} style={{ left: (direction === 'right' ? position : 1 - position) * 84 + 8 + '%' }}>{species}</i>
      })}
    </div>
  </div>
}

export default function DaniellCellWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [restored] = useState(() => readCheckpoint('daniellCell', checkpoint))
  const [settings, setSettings] = useState<DaniellSettings>(() => {
    if (!restored) return defaultDaniellSettings
    const { zinc, copper, bridge, circuitClosed, bridgeConnected } = restored
    return { zinc, copper, bridge, circuitClosed, bridgeConnected }
  })
  const [revealLimit, setRevealLimit] = useState(restored?.revealLimit ?? false)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(12_000)
    clock.seek(checkpoint?.progress ?? 0)
    return clock
  })
  const [snapshot, setSnapshot] = useState(timeline.snapshot)
  useEffect(() => timeline.subscribe(setSnapshot), [timeline])
  useEffect(() => () => timeline.dispose(), [timeline])

  const point = daniellPoint(settings, snapshot.progress)
  const moving = point.maxExtent > 0 && snapshot.progress > 0 && snapshot.progress < 1
  const reason = settings.circuitClosed
    ? settings.bridgeConnected ? '外电路闭合，盐桥连通。' : '盐桥已断开，水相失去持续补偿路径。'
    : settings.bridgeConnected ? '外电路已断开，电子无法在两电极间持续传递。' : '外电路与盐桥均已断开。'

  function configure(update: Partial<DaniellSettings>) {
    timeline.reset()
    setSettings((current) => ({ ...current, ...update }))
    setRevealLimit(false)
  }

  function seek(progress: number) {
    timeline.pause()
    timeline.seek(progress)
  }

  const matter = [
    ['锌片剩余 Zn(s)', point.zincRemaining], ['锌槽 Zn²⁺(aq)', point.zincIons],
    ['铜槽剩余 Cu²⁺(aq)', point.copperIons], ['铜片新增 Cu(s)', point.copperAdded],
    ['外路输送 e⁻', point.electronReceived], ['迁往锌槽 NO₃⁻', point.anodeNitrate],
    ['迁往铜槽 K⁺', point.cathodePotassium], ['桥内剩余离子对', point.remainingPotassium],
  ] as const

  useExperimentTimeline(timeline, point.maxExtent > 0)
  return <section className="chemistry-chart daniell-workbench" aria-label="锌铜原电池与盐桥工作台">
    <header className="chemistry-chart-header">
      <div><h2>锌铜原电池与盐桥</h2><p>比较电子和两种盐桥离子的迁移方向，核对两槽电中性。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave({ ...settings, revealLimit }, timeline.snapshot.progress)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(new Blob([daniellCsv(settings)], { type: 'text/csv;charset=utf-8' }),
          'microchem-zinc-copper-cell.csv')}>导出原电池 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="原电池模型参数">
        <div className="chemistry-chart-choices" role="group" aria-label="库存情境">
          {daniellCases.map(({ id, label, inventory }) => <button type="button" key={id}
            aria-pressed={daniellControls.every(({ id: key }) => settings[key] === inventory[key])}
            onClick={() => configure(inventory)}>{label}</button>)}
        </div>
        {daniellControls.map(({ id, label, min, max, step }) => <label key={id}>{label}
          <input type="range" aria-label={label} aria-valuetext={mmol(settings[id])} min={min} max={max} step={step}
            value={settings[id]} onChange={(event) => configure({ [id]: event.currentTarget.valueAsNumber })} />
          <output>{mmol(settings[id])}</output>
        </label>)}
        <p>每毫摩尔可迁移盐桥库存含 K⁺ 和 NO₃⁻ 各 1 mmol。锌槽初始含 2 mmol Zn²⁺。</p>
        <div className="chemistry-chart-choices" role="group" aria-label="接通路径">
          <button type="button" aria-pressed={settings.circuitClosed}
            onClick={() => configure({ circuitClosed: !settings.circuitClosed })}>外电路闭合</button>
          <button type="button" aria-pressed={settings.bridgeConnected}
            onClick={() => configure({ bridgeConnected: !settings.bridgeConnected })}>盐桥连通</button>
        </div>
        <p>{reason} 更改初值或连接状态会回到起点。</p>
      </aside>
      <article className="chemistry-chart-main">
        <section className="daniell-stage" aria-label="外回路与盐桥迁移示意">
          <DirectionTrack species="e⁻" direction="right" label="外电路电子 e⁻：锌端 → 铜端" progress={snapshot.progress}
            active={moving} connected={settings.circuitClosed} />
          <div className="daniell-electrodes">
            <div><b>负极 · 锌阳极</b><p>氧化生成 Zn²⁺</p></div>
            <div><b>正极 · 铜阴极</b><p>还原析出 Cu</p></div>
          </div>
          <div className="daniell-bridge" role="group" aria-label="硝酸钾盐桥离子流">
            <DirectionTrack species="NO₃⁻" direction="left" label="盐桥阴离子 NO₃⁻：移向左侧锌槽" progress={snapshot.progress}
              active={moving} connected={settings.bridgeConnected} />
            <DirectionTrack species="K⁺" direction="right" label="盐桥阳离子 K⁺：移向右侧铜槽" progress={snapshot.progress}
              active={moving} connected={settings.bridgeConnected} />
          </div>
        </section>
        <label className="chemistry-chart-position">模型进度 {measurement(snapshot.progress * 100)}%
          <input type="range" aria-label="原电池模型进度" aria-valuetext={measurement(snapshot.progress * 100) + '%'}
            min={0} max={1000} step={1} value={Math.round(snapshot.progress * 1000)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber / 1000)} />
        </label>
        <div className="chemistry-chart-choices" role="group" aria-label="原电池回放">
          <button type="button" onClick={() => seek(0)}>起点</button>
          <button type="button" disabled={point.maxExtent === 0} onClick={() =>
            snapshot.playing ? timeline.pause() : timeline.play()}>{snapshot.playing ? '暂停计量' : '播放计量'}</button>
          <button type="button" onClick={() => seek(.5)}>中点</button>
          <button type="button" onClick={() => seek(1)}>计量终态</button>
        </div>
        <dl className="chemistry-chart-point" aria-label="原电池物料账目">
          {matter.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{mmol(value)}</dd></div>)}
          <div><dt>累计外路电荷</dt><dd>{measurement(point.circuitCharge)} C</dd></div>
        </dl>
      </article>
    </div>
    <section className="daniell-review" aria-label="原电池教学任务">
      <h3>预测限量与迁移补偿</h3>
      <p>固定两个电极库存并降低盐桥库存后，三种迁移物质最多各能转移多少？哪一槽的原有正电荷会减少？</p>
      <button type="button" aria-expanded={revealLimit} onClick={() => setRevealLimit(!revealLimit)}>
        {revealLimit ? '收起限量核对' : '核对限量'}
      </button>
      {revealLimit && <p role="status">{point.conducting
        ? '库存限制项 ' + point.capacityLimits.map((id) => inventoryNames[id]).join('、') + '。净反应上限 ' + mmol(point.maxExtent) + '。'
        : reason + ' 当前净反应上限为 0 mmol。'}每消耗 1 mmol Cu²⁺，铜槽少 2 mmol 正电荷当量，需要 2 mmol K⁺ 来补偿。锌槽按相同数量接收 NO₃⁻。</p>}
    </section>
    <details className="chemistry-chart-diagnostics">
      <summary>半反应、物料守恒与来源</summary>
      <ul>
        <li>阳极氧化 · {daniellEquations.anode}</li>
        <li>阴极还原 · {daniellEquations.cathode}</li>
        <li>总反应 · {daniellEquations.net}</li>
      </ul>
      <dl className="chemistry-chart-point" aria-label="原电池守恒余差">
        {Object.entries(residualNames).map(([id, name]) => <div key={id}><dt>{name}</dt>
          <dd>{mmol(point.residuals[id as keyof typeof residualNames])}</dd></div>)}
      </dl>
      <p>{daniellBoundary}</p>
      <ul>{daniellSources.map(({ url, title, locator }) => <li key={url}>{locator}。 <a href={url} rel="noreferrer" target="_blank">{title}</a></li>)}</ul>
    </details>
  </section>
}
