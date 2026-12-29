import { useState } from 'react'
import { Check, ChevronDown, Eye, EyeOff, Info, Minus, Plus, SlidersHorizontal } from 'lucide-react'

export function ControlShowcase() {
  const [display, setDisplay] = useState<'球棍' | '空间填充'>('球棍')
  const [labelAtoms, setLabelAtoms] = useState(true)
  const [reduceMotion, setReduceMotion] = useState(false)
  const [opacity, setOpacity] = useState(78)
  const [notice, setNotice] = useState('参数仅用于交互样板')
  return <section className={`ui1-control-showcase ${reduceMotion ? 'ui1-demo-reduced-motion' : ''}`} aria-labelledby="ui1-controls-title">
    <header className="ui1-control-showcase-head"><div><span>DESIGN SYSTEM · 01</span><h3 id="ui1-controls-title">操作控件</h3></div><span className="ui1-controls-version">圆角 / 层级 / 状态</span></header>
    <div className="ui1-control-showcase-grid">
      <div className="ui1-control-group"><span className="ui1-control-label">按钮层级</span><div className="ui1-control-buttons"><button className="ui1-demo-button ui1-demo-primary" onClick={() => setNotice('主操作已触发样板反馈')}>主操作 <Check size={14} /></button><button className="ui1-demo-button ui1-demo-secondary" onClick={() => setNotice('次操作已触发样板反馈')}>次操作</button><button className="ui1-demo-button ui1-demo-quiet" onClick={() => setNotice('轻操作已触发样板反馈')}>轻操作</button><button className="ui1-demo-button" disabled>禁用示例</button></div></div>
      <label className="ui1-control-group"><span className="ui1-control-label">输入内容</span><span className="ui1-demo-input-wrap"><SlidersHorizontal size={15} /><input aria-label="示例输入内容" value="水分子 · 键角" readOnly /><button type="button" aria-label="调整示例文字" onClick={() => setNotice('这是仅供观察的输入控件样式')}><Info size={14} /></button></span></label>
      <label className="ui1-control-group"><span className="ui1-control-label">显示方式</span><span className="ui1-demo-select-wrap"><select aria-label="分子显示方式" value={display} onChange={event => setDisplay(event.target.value as typeof display)}><option>球棍</option><option>空间填充</option></select><ChevronDown size={14} /></span></label>
      <div className="ui1-control-group"><span className="ui1-control-label">分段切换</span><div className="ui1-demo-segmented" role="group" aria-label="结构显示密度"><button aria-pressed={display === '球棍'} onClick={() => setDisplay('球棍')}>球棍</button><button aria-pressed={display === '空间填充'} onClick={() => setDisplay('空间填充')}>空间填充</button></div></div>
      <div className="ui1-control-group"><span className="ui1-control-label">开关</span><button className="ui1-demo-switch-row" role="switch" aria-checked={labelAtoms} onClick={() => setLabelAtoms(value => !value)}><span>{labelAtoms ? <Eye size={15} /> : <EyeOff size={15} />} 显示原子标签</span><i aria-hidden="true"><b /></i></button></div>
      <div className="ui1-control-group"><span className="ui1-control-label">动效偏好</span><button className="ui1-demo-switch-row" role="switch" aria-checked={reduceMotion} onClick={() => setReduceMotion(value => !value)}><span>{reduceMotion ? <Minus size={15} /> : <Plus size={15} />} 减少动态效果</span><i aria-hidden="true"><b /></i></button></div>
      <label className="ui1-control-group"><span className="ui1-control-label">透明度 <b>{opacity}%</b></span><span className="ui1-demo-range"><button type="button" aria-label="降低透明度" onClick={() => setOpacity(value => Math.max(0, value - 1))}><Minus size={13} /></button><input aria-label="透明度" type="range" min="0" max="100" value={opacity} onChange={event => setOpacity(Number(event.target.value))} /><button type="button" aria-label="提高透明度" onClick={() => setOpacity(value => Math.min(100, value + 1))}><Plus size={13} /></button></span></label>
    </div>
    <footer className="ui1-control-showcase-footer"><span className="ui1-demo-status"><i />就绪</span><span role="status">{notice}</span><button type="button" className="ui1-demo-tooltip" aria-label="提示：悬停或聚焦可见" title="悬停或键盘聚焦时显示的简短提示"><Info size={15} /></button></footer>
  </section>
}
