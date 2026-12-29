import { useExperimentTimeline } from '../experimentRuntime'
import { temperatureAt } from '../experimentPositions'
import { useEffect, useState } from 'react'
import { downloadBlob } from '../../../export/exportUtils'
import { iceBrineFreezingScene } from '../../data/ice-brine-freezing-scene'
import { iceBrineAtTemperature, iceBrineFreezingOnsetC, type IceBrinePhaseReading } from '../../simulation/ice-brine-phase/iceBrinePhaseModel'
import { SimulationTimeline } from '../../simulation/timeline'
import type { CheckpointProps } from '../experimentCheckpoint'
import { iceBrineCoolingCheckpointSchema, iceBrineLessonTitle, type IceBrineCoolingSettings } from './iceBrineCheckpoint'
import '../../charts/chemistry-chart.css'
import './ice-brine-cooling.css'

const steps = 80
const initialSettings: IceBrineCoolingSettings = { primary: 5, comparison: 15 }
const phases = { liquid: '全液相', 'ice-and-liquid': '冰与盐水共存', ice: '仅有冰' } as const
const readings = [
  { label: '冰', mass: 'iceGrams', color: 'ice' },
  { label: '液相水', mass: 'liquidWaterGrams', color: 'water' },
  { label: '液相盐', mass: 'dissolvedSaltGrams', color: 'salt' },
] as const

const format = (value: number) => value.toFixed(2)
const degrees = (value: number) => format(value) + ' °C'

function compareCsv(settings: IceBrineCoolingSettings) {
  const lines = ['样品,初始 NaCl 质量分数 (%),温度 (°C),冰 (g),液相水 (g),液相盐 (g),总量 (g),液相 NaCl 质量分数 (%)']
  for (const [series, percent] of Object.entries(settings)) {
    for (let i = 0; i <= steps; i++) {
      const t = temperatureAt(i)
      const value = iceBrineAtTemperature(percent, t)
      lines.push([series, percent, t, value.iceGrams, value.liquidWaterGrams, value.dissolvedSaltGrams,
        value.totalGrams, value.liquidSaltMassPercent ?? ''].join(','))
    }
  }
  return '\uFEFF' + lines.join('\r\n')
}

function MassBar({ reading }: { reading: IceBrinePhaseReading }) {
  return <div aria-hidden="true" className="rx-ice-brine-bar">
    {readings.map(({ mass, color }) => <span key={mass} data-mass={color} style={{ width: reading[mass] + '%' }} />)}
  </div>
}

export default function IceBrineCoolingWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState(() => checkpoint
    ? iceBrineCoolingCheckpointSchema.parse(checkpoint.parameters) : initialSettings)
  const [timeline] = useState(() => {
    const clock = new SimulationTimeline(8000)
    clock.seek(checkpoint?.progress ?? .5)
    return clock
  })
  const [position, setPosition] = useState(() => Math.round(timeline.snapshot.progress * steps))
  const [playing, setPlaying] = useState(timeline.snapshot.playing)

  useEffect(() => {
    const unsubscribe = timeline.subscribe((snapshot) => {
      setPosition(Math.round(snapshot.progress * steps))
      setPlaying(snapshot.playing)
    })
    return () => { unsubscribe(); timeline.dispose() }
  }, [timeline])

  function seek(next: number) {
    timeline.pause()
    timeline.seek(next / steps)
  }

  const temperature = temperatureAt(position)
  const samples = [
    { id: 'primary', label: '样品 A', percent: settings.primary },
    { id: 'comparison', label: '样品 B', percent: settings.comparison },
  ] as const
  const data = samples.map(({ id, label, percent }) => ({
    id, label, onset: iceBrineFreezingOnsetC(percent), reading: iceBrineAtTemperature(percent, temperature),
  }))

  useExperimentTimeline(timeline)
  return <section className="chemistry-chart rx-ice-brine" aria-label={iceBrineLessonTitle + '工作台'}>
    <header className="chemistry-chart-header">
      <div><h2>{iceBrineLessonTitle}</h2><p>比较同一温度下两份 100 g 样品的冰、液相水及液相盐。</p></div>
      <div className="chemistry-chart-choices">
        {onSave && <button type="button" onClick={() => {
          timeline.pause()
          onSave(settings, position / steps)
        }}>保存实验到课件</button>}
        <button type="button" onClick={() => downloadBlob(
          new Blob([compareCsv(settings)], { type: 'text/csv;charset=utf-8' }), 'microchem-ice-brine.csv',
        )}>导出冰液质量 CSV</button>
      </div>
    </header>
    <div className="chemistry-chart-layout">
      <aside className="chemistry-chart-controls" aria-label="两份样品的初始配比">
        {samples.map(({ id, label, percent }) => <label key={id}>{label} 初始盐质量分数（%）
          <input type="range" min={0} max={20} step={1} value={percent}
            aria-label={label + ' 初始盐质量分数'} aria-valuetext={percent + '%'}
            onChange={(event) => setSettings({ ...settings, [id]: event.currentTarget.valueAsNumber })} />
          <output>{percent}%</output>
        </label>)}
        <button type="button" onClick={() => { setSettings(initialSettings); seek(40) }}>恢复 5% 和 15% 对照</button>
      </aside>
      <article className="chemistry-chart-main">
        <label className="chemistry-chart-position">指定模型温度 · {degrees(temperature)}
          <input type="range" min={0} max={steps} step={1} value={position} onChange={(event) => seek(event.currentTarget.valueAsNumber)}
            aria-label="温度扫描位置" aria-valuetext={degrees(temperature)} />
        </label>
        <div className="chemistry-chart-choices">
          <button type="button" onClick={() => seek(0)}>查看初始状态</button>
          <button type="button" onClick={() => seek(40)}>查看 −10 °C</button>
          <button type="button" onClick={() => {
            if (playing) timeline.pause()
            else timeline.play()
          }}>{playing ? '暂停温度扫描' : '播放温度扫描'}</button>
        </div>
        <div className="rx-ice-brine-legend" aria-label="质量颜色">
          {readings.map(({ label, color }) => <span key={color} data-mass={color}>{label}</span>)}
        </div>
        {data.map(({ id, label, onset, reading }) => <section key={id} aria-label={label + ' 两相质量'}>
          <h3>{label} · {phases[reading.phase]}</h3>
          <MassBar reading={reading} />
          <dl className="chemistry-chart-point">
            {readings.map(({ label: name, mass }) => <div key={mass}><dt>{name}</dt><dd>{format(reading[mass])} g</dd></div>)}
            <div><dt>合计</dt><dd>{format(reading.totalGrams)} g</dd></div>
            <div><dt>液相盐质量分数</dt><dd>{reading.liquidSaltMassPercent === null ? '无液相' : format(reading.liquidSaltMassPercent) + '%'}</dd></div>
            <div><dt>计算起冰温度</dt><dd>{degrees(onset)}</dd></div>
          </dl>
        </section>)}
      </article>
    </div>
    <details className="chemistry-chart-diagnostics">
      <summary>相图依据与边界</summary>
      {iceBrineFreezingScene.reaction.conditions.map((line) => <p key={line}>{line}</p>)}
      {iceBrineFreezingScene.reaction.limitations.map((line) => <p key={line}>{line}</p>)}
      {iceBrineFreezingScene.reaction.sources.map((source) => <p key={source.id}>
        <a href={source.url}>{source.title}</a> · {source.locator}
      </p>)}
    </details>
  </section>
}
