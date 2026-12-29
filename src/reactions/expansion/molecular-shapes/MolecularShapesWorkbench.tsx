import {readCheckpoint,type CheckpointProps} from '../experimentCheckpoint'
import {measure6} from '../../../native61/measure6'
import { useCallback, useEffect, useState } from 'react'
import '../../charts/chemistry-chart.css'
import { MolecularShapeViewer } from './MolecularShapeViewer'
import {
  geometrySource, measureMolecularAngle, measureMolecularRange, moleculeIds, molecules, loadModel, type LoadResult,
  type MoleculeId,
} from './molecularShapesModel'
import './molecular-shapes.css'

const degrees = (value: number) => value.toFixed(2) + '°'
const predictions = [
  ['ch4-nh3-h2o', '甲烷 ＞ 氨 ＞ 水'], ['h2o-nh3-ch4', '水 ＞ 氨 ＞ 甲烷'],
  ['nh3-ch4-h2o', '氨 ＞ 甲烷 ＞ 水'], ['same', '三种相同'],
] as const

function Comparison({ loads, prediction }: { loads: LoadResult[]; prediction: string }) {
  const measured = loads.flatMap((entry) => {
    if (!('model' in entry)) return []
    const angles = measureMolecularRange(entry.model)
    return angles ? [{ id: entry.id, angles }] : []
  })
  const sorted = [...measured].sort((a, b) => b.angles.min - a.angles.min)
  const ordering = sorted.map(({ id }) => id).join('-')
  return <div>
    {prediction && measured.length === moleculeIds.length && <p role="status">
      {prediction === ordering ? '本地坐标读数支持你的排序。' : '本地坐标读数的排序为 ' + sorted.map(({ id }) => molecules[id].title).join(' ＞ ') + '。'}
    </p>}
    <div className="rx-molecule-results">
      <table>
        <caption>全部氢原子配对的坐标测量与参考值</caption>
        <thead><tr><th scope="col">分子</th><th scope="col">成键域／孤电子对</th><th scope="col">分子构型</th>
          <th scope="col">本地 XYZ 读数</th><th scope="col">独立参考</th></tr></thead>
        <tbody>{moleculeIds.map((id) => {
          const { formula, title, bonds, lonePairs, shape, reference } = molecules[id]
          const angles = measured.find((entry) => entry.id === id)?.angles
          const angleLabel = angles ? degrees(angles.min) + (degrees(angles.min) !== degrees(angles.max) ? '–' + degrees(angles.max) : '')
            : '无法测量'
          return <tr key={id}>
            <th scope="row">{formula} {title}</th><td>{bonds}／{lonePairs}</td><td>{shape}</td>
            <td>{angleLabel}{angles && `（${angles.count} 对）`}</td>
            <td><a href={reference.url} target="_blank" rel="noreferrer">{reference.value}°</a> · {reference.label}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <p>三种分子的中心都有四个电子域。把孤电子对也算进去，电子域近似按四面体排布。只看原子核位置，构型依次为正四面体、三角锥和 V 形。孤电子对在中心附近占据较大的空间，可用于解释同组分子中键角减小的趋势。</p>
    <p>水的 H–O–H 夹角可从任意方向测量。朝不同方向观察，屏幕上的投影角会变化，三维坐标计算的夹角不随视角变化。</p>
  </div>
}

export default function MolecularShapesWorkbench({checkpoint,onSave}:CheckpointProps = {}) {
  const saved = readCheckpoint('molecularShapes',checkpoint)
  const [active, setActive] = useState<MoleculeId>(saved ? saved.active : 'ch4')
  const [loads, setLoads] = useState<LoadResult[]>()
  const [retry, setRetry] = useState(0)
  const [selection, setSelection] = useState<number[]>(saved ? [saved.left,saved.right].filter(n=>n>=0) : [])
  const [prediction, setPrediction] = useState('')
  const [revealed, setRevealed] = useState(false)
  const entry = loads?.find(({ id }) => id === active)
  const model = entry && 'model' in entry ? entry.model : undefined
  const definition = molecules[active]
  const angle = model && measureMolecularAngle(model, selection)

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all(moleculeIds.map((id) => loadModel(id, controller.signal))).then((loaded) => {
      if (!controller.signal.aborted) setLoads(loaded)
    })
    return () => controller.abort()
  }, [retry])

  const chooseLigand = useCallback((serial: number) => {
    if (!model?.ligands.some((atom) => atom.serial === serial)) return
    setSelection((previous) => previous.includes(serial) ? previous.filter((id) => id !== serial) : [...previous.slice(-1), serial])
  }, [model])

  return <section className="chemistry-chart rx-molecular-shapes" aria-label="分子构型测量工作台">
      {onSave&&<button type="button" onClick={()=>onSave({active,left:selection[0]??-1,right:selection[1]??-1},0)}>保存实验到课件</button>}
    <header className="chemistry-chart-header">
      <div><h2>分子构型测量</h2><p>选取同一分子的两个氢原子，测量它们与中心原子形成的三维键角。</p></div>
      <div className="chemistry-chart-choices" role="group" aria-label="选择分子">
        {moleculeIds.map((id) => <button type="button" key={id} aria-pressed={active === id} onClick={() => {
          if (id !== active) { setActive(id); setSelection([]) }
        }}>{molecules[id].title} {molecules[id].formula}</button>)}
      </div>
    </header>
    {!loads && <p role="status">正在读取本地分子坐标…</p>}
    {entry && 'error' in entry && <div className="chemistry-chart-choices">
      <p role="alert">{entry.error}</p><button type="button" onClick={() => { setLoads(undefined); setRetry((value) => value + 1) }}>重新读取坐标</button>
    </div>}
    {model && <div className="rx-molecule-grid">
      <MolecularShapeViewer model={model} selection={selection} onPick={chooseLigand} label={definition.title + '三维分子模型'} />
      <aside className="chemistry-chart-controls" aria-label="选择并测量键角">
        <h3>{definition.formula} · {definition.title}</h3>
        <div className="chemistry-chart-choices" role="group" aria-label="选择氢原子">
          {model.ligands.map(({ serial }, index) => <button type="button" key={serial} aria-pressed={selection.includes(serial)}
            onClick={() => chooseLigand(serial)}>H{index + 1}</button>)}
        </div>
        <dl className="chemistry-chart-point" aria-label="键角测量值">
          <div><dt>选中原子</dt><dd>{selection.length ? [`H${model.ligands.findIndex(({ serial }) => serial === selection[0]) + 1}`, definition.center,
            ...(selection.length === 2 ? [`H${model.ligands.findIndex(({ serial }) => serial === selection[1]) + 1}`] : [])].join('—') : '尚未选取'}</dd></div>
          <div><dt>本地 XYZ 读数</dt><dd><output aria-label="本地键角">{angle === undefined ? '请选取两个氢原子' : degrees(angle)}</output></dd></div>
        </dl>
        {model&&model.ligands.filter(a=>selection.includes(a.serial)).map(a=><p key={a.serial}>中心键长 · {measure6([model.center.position,a.position]).toFixed(3)} Å（当前坐标）</p>)}
        {selection.length > 0 && <button type="button" onClick={() => setSelection([])}>清除已选原子</button>}
        <p>拖动模型可改变观察方向，原子按钮适合键盘选取。</p>
      </aside>
    </div>}
    <section className="rx-molecule-lesson" aria-label="课堂比较">
      <h3>先预测，再比较</h3>
      <div className="chemistry-chart-choices">
        <label>预测键角由大到小 <select value={prediction} onChange={(event) => setPrediction(event.currentTarget.value)}>
          <option value="">尚未选择</option>{predictions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button type="button" aria-expanded={revealed} disabled={!loads} onClick={() => setRevealed((value) => !value)}>
          {revealed ? '收起测量对照' : '显示测量对照'}</button>
      </div>
      {revealed && loads && <Comparison loads={loads} prediction={prediction} />}
    </section>
    <details className="chemistry-chart-diagnostics">
      <summary>模型范围和科学出处</summary>
      <p>本地 XYZ 是教学用坐标。甲烷采用理想正四面体，氨与水采用圆整的近似构型。模型球体与棒代表原子与相邻关系。引用角保持原来源给出的位数，本地读数统一显示到 0.01°。</p>
      <p>{geometrySource.location} · <a href={geometrySource.url} target="_blank" rel="noreferrer">{geometrySource.title}</a></p>
      <ul>{moleculeIds.map((id) => <li key={id}>{molecules[id].formula} · <a href={molecules[id].reference.url}
        target="_blank" rel="noreferrer">{molecules[id].reference.location}</a></li>)}</ul>
      <p><a href="#/lesson/vsepr-comparison">打开原有三分子连续演示课件</a></p>
    </details>
  </section>
}
