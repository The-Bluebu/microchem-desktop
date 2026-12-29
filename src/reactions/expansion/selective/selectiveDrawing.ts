import type { SelectivePoint, SelectiveSolid, SelectiveSweep } from './selectiveModel'

export const canvasSize = { width: 1100, height: 475 } as const
export type SelectiveChart = 'fraction' | 'saturation'

export function concentration(value: number) {
  return value === 0 ? '0' : value.toExponential(3)
}

export const solidColours = { AgCl: '#385a90', AgI: '#855600' }
const fills = { AgCl: '#ebf3ff', AgI: '#fff1cc' }

function legend(context: CanvasRenderingContext2D, x: number, y: number, colour: string, dashed: boolean, text: string) {
  context.save()
  context.strokeStyle = colour
  context.lineWidth = 3
  context.setLineDash(dashed ? [5, 4] : [])
  context.beginPath()
  context.moveTo(x, y - 4)
  context.lineTo(x + 26, y - 4)
  context.stroke()
  context.fillStyle = '#2f565b'
  context.fillText(text, x + 32, y)
  context.restore()
}

function solidScene(context: CanvasRenderingContext2D, left: number, solid: SelectiveSolid, progress: number) {
  const { phase, fraction, saturation } = solid
  context.save()
  context.translate(left, 70)
  context.beginPath()
  context.roundRect(0, 0, 515, 136, 8)
  context.fillStyle = fills[phase]
  context.fill()
  context.strokeStyle = '#c2d9db'
  context.stroke()
  context.fillStyle = solidColours[phase]
  context.font = '700 19px "Microsoft YaHei UI", sans-serif'
  context.fillText(phase + ' · ' + (phase === 'AgCl' ? '氯化银' : '碘化银'), 15, 25)
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText('固相 ' + concentration(solid.solid) + ' mol/L · ' + (fraction * 100).toFixed(2) + '% · Qsp/Ksp ' + concentration(saturation), 15, 46)
  context.fillStyle = '#ffffffdf'
  context.beginPath()
  context.roundRect(14, 55, 487, 66, 5)
  context.fill()
  context.fillStyle = solidColours[phase]
  const count = 48
  for (let index = 0; index < count; index += 1) {
    const weight = Math.max(0, Math.min(1, count * fraction - index))
    if (!weight) break
    const spacing = 23.5
    const ordered = index % 20
    const column = (ordered * 7) % 20
    const row = Math.floor(index / 20)
    const jitter = (2.2 - 1.2 * weight) * Math.sin(index * 2.4 + progress * 20)
    const x = 32 + spacing * column + jitter
    const y = 111 - 13 * row
    context.globalAlpha = weight
    context.fillRect(x - 3.5, y - 3.5, 7, 7)
  }
  context.restore()
}

function graph(context: CanvasRenderingContext2D, sweep: SelectiveSweep, point: SelectivePoint, chart: SelectiveChart) {
  const axis = { x: 74, y: 273, width: 978, height: 130 }
  const phases = ['chloride', 'iodide'] as const
  const floor = -14
  const bounds = chart === 'fraction' ? [0, 100] as const : [floor, 0] as const
  const toX = (x: number) => axis.x + x * axis.width
  const toY = (value: number) => axis.y + ((bounds[1] - value) / (bounds[1] - bounds[0])) * axis.height
  const value = (sample: SelectiveSolid) => chart === 'fraction'
    ? sample.fraction * 100 : Math.max(floor, Math.min(0, Math.log10(sample.saturation)))
  context.fillStyle = '#244850'
  context.font = '700 17px "Microsoft YaHei UI", sans-serif'
  context.fillText(chart === 'fraction' ? '各自卤离子转为固相的比例（%）' : '各相离子积与溶度积之比（对数轴）', axis.x, 255)
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  legend(context, 805, 255, solidColours.AgCl, false, 'AgCl')
  legend(context, 910, 255, solidColours.AgI, true, 'AgI')

  for (let tick = 0; tick <= 4; tick += 1) {
    const y = axis.y + axis.height * tick / 4
    const tickValue = bounds[1] + (bounds[0] - bounds[1]) * tick / 4
    context.fillStyle = '#2c575e'
    context.fillText(chart === 'fraction' ? tickValue.toFixed(0) : '10^' + tickValue, 15, y + 4)
    context.strokeStyle = '#d3e6e6'
    context.beginPath()
    context.moveTo(axis.x, y)
    context.lineTo(axis.x + axis.width, y)
    context.stroke()
    context.textAlign = 'center'
    context.fillText((tick * 25) + '%', toX(tick / 4), axis.y + axis.height + 18)
    context.textAlign = 'start'
  }

  context.save()
  context.setLineDash([3, 4])
  context.strokeStyle = '#a7a39a'
  for (const onset of sweep.onsets) {
    if (onset.progress > 1) continue
    const x = toX(onset.progress)
    context.beginPath()
    context.moveTo(x, axis.y)
    context.lineTo(x, axis.y + axis.height)
    context.stroke()
  }
  context.strokeStyle = '#455f62'
  context.beginPath()
  context.moveTo(toX(point.progress), axis.y)
  context.lineTo(toX(point.progress), axis.y + axis.height)
  context.stroke()

  for (const phase of phases) {
    const colour = solidColours[point.state[phase].phase]
    context.strokeStyle = colour
    context.fillStyle = colour
    context.setLineDash(phase === 'iodide' ? [6, 5] : [])
    context.lineWidth = 2.3
    context.beginPath()
    sweep.points.forEach((sample, index) => {
      const x = toX(sample.progress)
      const y = toY(value(sample.state[phase]))
      if (index) context.lineTo(x, y)
      else context.moveTo(x, y)
    })
    context.stroke()
    context.beginPath()
    context.arc(toX(point.progress), toY(value(point.state[phase])), 4, 0, 2 * Math.PI)
    context.fill()
  }
  context.restore()
  context.fillStyle = '#375f64'
  context.fillText(chart === 'fraction' ? '扫描进度为折算总银浓度的对数间隔。竖虚线标出饱和边界。' : '低于 10⁻¹⁴ 的点贴在下边界；精确数值见表。竖虚线标出饱和边界。', axis.x, 446)
}

export function drawSelective(canvas: HTMLCanvasElement, sweep: SelectiveSweep, point: SelectivePoint, chart: SelectiveChart) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.save()
  context.scale(canvas.width / canvasSize.width, canvas.height / canvasSize.height)
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvasSize.width, canvasSize.height)
  context.fillStyle = '#173944'
  context.font = '700 22px "Microsoft YaHei UI", sans-serif'
  context.fillText('选择性沉淀 · 两种银盐平衡', 22, 32)
  context.font = '15px "Microsoft YaHei UI", sans-serif'
  context.fillText('25 °C · 总银 ' + concentration(point.state.silverTotal) + ' mol/L · 游离 Ag⁺ ' + concentration(point.state.silver) + ' mol/L', 22, 55)
  solidScene(context, 22, point.state.chloride, point.progress)
  solidScene(context, 562, point.state.iodide, point.progress)
  context.fillStyle = '#3c636b'
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText('每幅固相示意按对应卤离子总量归一化。两区图标数不能直接比较银盐的绝对生成量。', 22, 225)
  graph(context, sweep, point, chart)
  context.fillStyle = '#496d70'
  context.font = '12px "Microsoft YaHei UI", sans-serif'
  context.fillText('理想平衡计算 · Ksp 来源 OpenStax Chemistry 2e 附录 J 表 J1（25 °C）', 22, 465)
  context.restore()
}
