import { useEffect, useMemo, useState } from 'react'
import { CrystalViewer } from '../../../crystals/CrystalViewer'
import { downloadBlob } from '../../../export/exportUtils'
import { readCheckpoint, type CheckpointProps } from '../experimentCheckpoint'
import {
  crystalRows, crystalMaterialLabels, crystalMaterials, graphiteBasalRepeat, idealSaltCounts,
  idealSaltShares, loadCrystalModels, type CrystalEvidenceSettings, type CrystalModels,
} from './crystalEvidenceModel'
import '../../../crystals/crystals.css'
import './crystal-evidence.css'

const defaults: CrystalEvidenceSettings = { material: 'diamond', shell: 1, revealed: false }
const units = { angstrom: 'Å', normalized: 'a（归一化）' } as const
const elementLabels: Record<string, string> = { Na: 'Na⁺', Cl: 'Cl⁻', C: 'C' }
const positionLabels = { corner: '角点', face: '面心', edge: '棱心', body: '体心', internal: '胞内' } as const
const crystalsByLesson = {
  carbon: ['diamond', 'graphite'],
  salt: ['salt', 'ideal-salt'],
} as const
const format = (value: number) => Number(value.toFixed(5)).toString()
const elementName = (element: string) => elementLabels[element] ?? element

function exportCrystalRows(rows: ReturnType<typeof crystalRows>, shell: 1 | 2) {
  const lines = [['材料', '资料 ID', '来源', '来源设定', '代表位点', '距离壳层', '示意位点数', '占位加权半开计数',
    '占位与共享加权封闭计数', '邻位数', '距离', '单位', '最邻壳夹角下限 °', '最邻壳夹角上限 °']]
  for (const { material, model, center, neighbors, angles, count, shown, weighted } of rows) {
    lines.push([crystalMaterialLabels[material], model.id, model.source?.url ?? 'Microchem cell-sites-5.0.0',
      model.cell.setting, center.id, String(shell), String(shown), format(count), format(weighted), String(neighbors.length),
      neighbors[0] ? format(neighbors[0].distance) : '', units[model.cell.unit], angles[0] === undefined ? '' : format(angles[0]),
      angles.at(-1) === undefined ? '' : format(angles.at(-1)!)])
  }
  const csv = '\uFEFF' + lines.map((line) => line.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n'
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'microchem-crystal-evidence.csv')
}

export default function CrystalEvidenceWorkbench({ checkpoint, onSave }: CheckpointProps) {
  const [settings, setSettings] = useState(() => readCheckpoint('crystalEvidence', checkpoint) ?? defaults)
  const [models, setModels] = useState<CrystalModels | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    loadCrystalModels().then((assets) => { if (live) setModels(assets) }).catch((failure: unknown) => {
      if (live) setError(failure instanceof Error ? failure.message : '晶体数据载入失败。')
    })
    return () => { live = false }
  }, [])
  const carbonLesson = settings.material === 'diamond' || settings.material === 'graphite'
  const selected = carbonLesson ? crystalsByLesson.carbon : crystalsByLesson.salt
  const current = models?.[settings.material]
  const rows = useMemo(() => models ? crystalRows(models, selected, settings.shell) : [], [models, selected, settings.shell])

  return <section className="rx-crystal-evidence" aria-label="晶体结构与堆积对照">
    <header>
      <h2>晶体结构与堆积对照</h2>
      <p>从晶格坐标量出距离与几何夹角，再按占位和共享规则核对晶胞中的粒子数。</p>
    </header>
    <div className="rx-actions" role="group" aria-label="选择晶体">
      {crystalMaterials.map((material) => <button key={material} type="button" aria-pressed={settings.material === material}
        onClick={() => setSettings((previous) => ({ ...previous, material, revealed: false }))}>{crystalMaterialLabels[material]}</button>)}
    </div>
    {error && <p role="alert">{error}</p>}
    {!models && !error && <p role="status">正在校验本地晶胞资料…</p>}
    {models && current && <>
      <div className="rx-crystal-layout">
        <article className="rx-crystal-panel" aria-label="晶胞三维模型">
          <h3>{crystalMaterialLabels[settings.material]}三维晶胞</h3>
          <CrystalViewer key={current.id} structure={current} />
        </article>
        <article className="rx-crystal-panel" aria-label="晶胞出处与参数">
          <h3>晶胞出处与参数</h3>
          <dl className="rx-crystal-provenance">
            <dt>资料类型</dt><dd>{current.sourceKind === 'experimental' ? '实验晶格数据' : '归一化理想模型'}</dd>
            <dt>原始设定</dt><dd>{current.cell.setting}</dd>
            <dt>晶格边长</dt><dd>{[current.cell.a, current.cell.b, current.cell.c].map(format).join(' / ')} {units[current.cell.unit]}</dd>
            <dt>晶格夹角</dt><dd>{[current.cell.alpha, current.cell.beta, current.cell.gamma].map(format).join('° / ')}°</dd>
            <dt>温度</dt><dd>{current.conditions.cellTemperatureK ?? current.conditions.temperatureK ?? '来源未标注'}{(current.conditions.cellTemperatureK ?? current.conditions.temperatureK) == null ? '' : ' K'}</dd>
          </dl>
          {current.source ? <p><a href={current.source.url} target="_blank" rel="noreferrer">COD {current.source.recordId} · {current.source.title.trim()}</a></p>
            : <p>内置 NaCl 常规晶胞，来源为 Microchem cell-sites-5.0.0。晶格边长取 1。</p>}
          <p>{current.limits.join(' ')}</p>
        </article>
      </div>
      <article className="rx-crystal-panel" aria-label="周期邻位几何">
        <h3>周期邻位几何</h3>
        <div className="rx-actions">
          <label>距离壳层 <select value={settings.shell}
            onChange={(event) => setSettings((previous) => ({ ...previous, shell: event.target.value === '2' ? 2 : 1 }))}>
            <option value={1}>第一壳层</option><option value={2}>第二壳层</option>
          </select></label>
          <button type="button" onClick={() => exportCrystalRows(rows, settings.shell)}>导出晶体比较 CSV</button>
          {onSave && <button type="button" onClick={() => onSave(settings, 0)}>保存晶体对照</button>}
        </div>
        <div className="rx-crystal-table-wrap">
          <table>
            <caption>以每种元素的一个代表位点为中心，计入相邻晶胞。</caption>
            <thead><tr><th scope="col">模型和中心</th><th scope="col">同壳邻位</th><th scope="col">壳层距离</th><th scope="col">第一壳夹角范围</th></tr></thead>
            <tbody>{rows.map(({ material, model, center, neighbors, angles }) => <tr key={model.id + center.id}>
              <th scope="row">{crystalMaterialLabels[material]} · {elementName(center.element)}</th>
              <td>{neighbors.length} 个 {neighbors[0] ? elementName(neighbors[0].element) : ''}</td>
              <td>{neighbors[0] ? format(neighbors[0].distance) + ' ' + units[model.cell.unit] : '无'}</td>
              <td>{angles[0] === undefined ? '无' : format(angles[0]) + '° 至 ' + format(angles.at(-1)!) + '°'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p>距离相差小于 0.0001 晶格长度单位归入同壳。显示末位是计算精度。配位含义、导电性和结合能另需证据。</p>
        {carbonLesson && <p>石墨 3R 的菱方原设定中，(111) 基面几何重复距约为 {format(graphiteBasalRepeat(models.graphite))} Å。该数字由晶格矩阵得到。</p>}
      </article>
      {!carbonLesson && <article className="rx-crystal-panel" aria-label="NaCl 晶胞计数比较">
        <h3>NaCl 晶胞计数</h3>
        <div className="rx-crystal-table-wrap">
          <table>
            <thead><tr><th scope="col">模型和离子</th><th scope="col">封闭边界显示</th><th scope="col">占位及共享加权</th><th scope="col">半开胞占位计数</th></tr></thead>
            <tbody>{rows.map(({ material, model, center, shown, weighted, count }) => <tr key={model.id + center.id}>
              <th scope="row">{crystalMaterialLabels[material]} · {elementName(center.element)}</th>
              <td>{shown}</td><td>{format(weighted)}</td><td>{format(count)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p>内置常规胞保留的课堂分摊。{idealSaltShares.map(({ element, position, displayed, sharedBy }) =>
          elementName(element) + ' ' + positionLabels[position] + ' ' + displayed + ' ÷ ' + sharedBy).join('，')}。每胞合计 {idealSaltCounts.Na} Na⁺ 和 {idealSaltCounts.Cl} Cl⁻。</p>
      </article>}
      <footer className="rx-crystal-panel">
        <p>{carbonLesson ? '先猜两种碳结构第一壳层的邻位数，再用距离与夹角解释几何差别。'
          : '先用角、面、棱、体心的共享分数计算理想模型，再切到实测晶胞核对两种离子的总数。'}</p>
        <button type="button" aria-expanded={settings.revealed} onClick={() => setSettings((previous) => ({ ...previous, revealed: !previous.revealed }))}>
          {settings.revealed ? '收起核对提示' : '核对结构结论'}
        </button>
        {settings.revealed && <p role="status">{carbonLesson
          ? '比较第一壳。金刚石的四个位点近似四面体排列，石墨 3R 的三个位点角度接近 120°。转动晶胞可以检视空间取向。'
          : '两个模型的总数均为 4 Na⁺ 和 4 Cl⁻。来源的原点选择影响哪种离子出现于角点，封闭边界的球数也随显示改变。'}</p>}
      </footer>
    </>}
  </section>
}
