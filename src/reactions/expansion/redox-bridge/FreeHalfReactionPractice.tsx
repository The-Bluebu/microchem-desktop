import { useId, useState } from 'react'
import { termText } from '../../ui/equationText'
import { combineFreeHalfReactions, freeHalfLengthLimit, freeHalfReactionBoundary, type FreeHalfInputs, type FreeHalfResult } from './freeHalfReactionModel'
import { bridgeEquation, redoxBridgeExamples } from './redoxBridgeModel'

interface PracticeProps {
  example: FreeHalfInputs
  saved?: FreeHalfInputs
  checked?: boolean
  onSave?: (draft: FreeHalfInputs, progress: number) => void
}

const labels = { first: '第一条半反应', second: '第二条半反应' }
const fields = ['first', 'second'] as const
const direction = { oxidation: '氧化，失电子', reduction: '还原，得电子' }
const medium = { acidic: '检出酸性半反应标记', basic: '检出碱性半反应标记', unspecified: '没有检出净酸碱标记，介质仍待确认' }

function HalfResults({ result }: { result: Extract<FreeHalfResult, { status: 'balanced' }> }) {
  const { first, second, electronCount } = result
  return <section className="redox-bridge-card" aria-label="自由核算结果">
    <h3>形式电子账</h3>
    <p role="status">两条半反应均已配平。失去和获得的电子均为 {electronCount} e⁻，差值为 0。</p>
    <dl className="redox-bridge-equations">
      <div><dt>第一条 · {direction[first.direction]}</dt><dd>{first.electrons} e⁻ × {result.firstFactor}</dd></div>
      <div><dt>第二条 · {direction[second.direction]}</dt><dd>{second.electrons} e⁻ × {result.secondFactor}</dd></div>
      <div><dt>电子数的最小公倍数</dt><dd>{electronCount}</dd></div>
      <div><dt>第一条倍乘后</dt><dd>{bridgeEquation(result.scaledFirst)}</dd></div>
      <div><dt>第二条倍乘后</dt><dd>{bridgeEquation(result.scaledSecond)}</dd></div>
      <div><dt>物种相消</dt><dd>{result.canceledSpecies.length ? result.canceledSpecies.map(termText).join('、') : '无额外相消物种'}</dd></div>
      {result.netDivisor > 1 && <div><dt>相加后的净式</dt><dd>{bridgeEquation(result.combined)}（系数再除以 {result.netDivisor}）</dd></div>}
      <div><dt>最简净式</dt><dd>{bridgeEquation(result.net)}</dd></div>
      <div><dt>介质核对</dt><dd>{medium[result.medium]}</dd></div>
    </dl>
    <div className="redox-bridge-table">
      <table>
        <caption>最简净式的守恒核对</caption>
        <thead><tr><th scope="col">核对项</th><th scope="col">反应物合计</th><th scope="col">产物合计</th></tr></thead>
        <tbody>
          {result.atoms.map(({ species, reactants, products }) => <tr key={species}>
            <th scope="row">{species}</th><td>{reactants}</td><td>{products}</td>
          </tr>)}
          <tr><th scope="row">总电荷</th><td>{result.charge.reactants}</td><td>{result.charge.products}</td></tr>
        </tbody>
      </table>
    </div>
  </section>
}

export function FreeHalfReactionPractice({ example, saved, checked, onSave }: PracticeProps) {
  const instructionsId = useId()
  const errorId = useId()
  const [draft, setDraft] = useState<FreeHalfInputs>(() => saved ?? { first: '', second: '' })
  const [result, setResult] = useState<FreeHalfResult | undefined>(() => saved && checked ? combineFreeHalfReactions(saved) : undefined)

  return <section className="redox-bridge-practice" aria-label="自由输入半反应">
    <form className="redox-bridge-card" onSubmit={(event) => {
      event.preventDefault()
      setResult(combineFreeHalfReactions(draft))
    }}>
      <h3>输入两条已配平的半反应</h3>
      <p id={instructionsId}>请从题设分别写出失电子和得电子的半反应，两条可以互换顺序。先核对两边的原子数和总电荷。每条写在一行，最多 {freeHalfLengthLimit} 字，用 → 或 -&gt; 指定方向，
        物种之间的 + 两侧留空格。物种请注明 (s) 固态、(l) 液态、(g) 气态或 (aq) 水溶液，可用 Fe^2+(aq)、MnO4^-(aq)、e^- 的键盘写法。</p>
      <div className="redox-bridge-inputs">
        {fields.map((field) => {
          const invalid = result?.status === 'invalid' && result.field === field
          return <label key={field}>{labels[field]}
            <textarea value={draft[field]} maxLength={freeHalfLengthLimit} rows={2} spellCheck={false}
              placeholder={example[field]} aria-invalid={invalid} aria-describedby={invalid ? `${instructionsId} ${errorId}` : instructionsId}
              onChange={(event) => {
                const value = event.currentTarget.value
                setDraft((prior) => ({ ...prior, [field]: value }))
                setResult(undefined)
              }} />
          </label>
        })}
      </div>
      <div className="chemistry-chart-choices" role="group" aria-label="半反应输入操作">
        <button type="submit">核算并合并</button>
        <button type="button" onClick={() => { setDraft(example); setResult(undefined) }}>填入当前例题</button>
        {onSave && <button type="button" onClick={() => onSave(draft, result ? 1 : 0)}>保存自由输入到课件</button>}
      </div>
      {result?.status === 'invalid' && <p id={errorId} className="chemistry-chart-warning" role="alert">
        {result.field && `${labels[result.field]}。`}{result.message}
      </p>}
    </form>
    {result?.status === 'balanced' && <HalfResults result={result} />}
    <div className="redox-bridge-card chemistry-chart-boundary">
      <p>{freeHalfReactionBoundary}</p>
      <p>相消要求化学式拼写和物态相同。普通数字和下标以及等价的电荷写法可以匹配。同一同位素请统一写法。同分异构体、同式同相的不同晶型或配位物种需要按题设另行核对身份，超出本工具的相消范围。</p>
      {redoxBridgeExamples['acid-permanganate'].sources.map(({ id, title, url }) => <p key={id}>
        {url ? <a href={url} target="_blank" rel="noreferrer">{title}</a> : title}
      </p>)}
    </div>
  </section>
}
