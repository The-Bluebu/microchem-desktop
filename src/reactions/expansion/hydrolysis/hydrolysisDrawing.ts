import { hydrolysisCurve, salts, type HydrolysisPoint } from './hydrolysisModel'

export const chartSize = { width: 1100, height: 365 }
export const labNotation = (value: number) => value === 0 ? '0' : value.toExponential(3)
export const modelPh = (value: number) => value.toFixed(value !== 7 && Math.abs(value - 7) < .01 ? 5 : 3)

export function drawHydrolysis(canvas: HTMLCanvasElement, point: HydrolysisPoint) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.save()
  context.scale(canvas.width / chartSize.width, canvas.height / chartSize.height)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, chartSize.width, chartSize.height)
  context.fillStyle = '#163e48'
  context.font = '700 22px "Microsoft YaHei UI", sans-serif'
  context.fillText('盐水解 · 同一分析浓度对照', 22, 31)
  context.font = '14px "Microsoft YaHei UI", sans-serif'
  context.fillText('25 °C · 理想平衡 · C = ' + labNotation(point.concentration) + ' mol/L', 22, 52)
  point.states.forEach(({ pH }, index) => {
    const salt = salts[index]!
    const x = 22 + index * 354
    context.fillStyle = '#f0f6f6'
    context.beginPath()
    context.roundRect(x, 67, 341, 54, 6)
    context.fill()
    context.fillStyle = salt.color
    context.font = '700 16px "Microsoft YaHei UI", sans-serif'
    context.fillText(salt.name + ' ' + salt.formula, x + 12, 86)
    context.font = '14px "Microsoft YaHei UI", sans-serif'
    context.fillText('pH ' + modelPh(pH) + '  ·  ' + salt.acidBase, x + 12, 107)
  })

  const axis = { x: 78, y: 153, w: 970, h: 143 }
  const xx = (p: number) => axis.x + axis.w * p
  const yy = (pH: number) => axis.y + axis.h * (8.5 - pH) / 3
  context.fillStyle = '#335e64'
  context.fillText('pH（计算）', 25, 144)
  for (let i = 0; i <= 6; i += 1) {
    const pH = 8.5 - i / 2
    const y = yy(pH)
    context.fillText(pH.toFixed(1), 27, y + 4)
    context.strokeStyle = pH === 7 ? '#a4bdbd' : '#d8e6e5'
    context.beginPath()
    context.moveTo(axis.x, y)
    context.lineTo(axis.x + axis.w, y)
    context.stroke()
    context.textAlign = 'center'
    context.fillText('10^' + (-2 - i), xx(i / 6), axis.y + axis.h + 20)
    context.textAlign = 'start'
  }
  context.strokeStyle = '#8fa8a8'
  context.setLineDash([4, 4])
  context.beginPath()
  context.moveTo(xx(point.progress), axis.y)
  context.lineTo(xx(point.progress), axis.y + axis.h)
  context.stroke()

  const lineStyles = [[], [9, 5], [3, 4]]
  point.states.forEach(({ pH }, index) => {
    context.beginPath()
    context.strokeStyle = salts[index]!.color
    context.fillStyle = salts[index]!.color
    context.lineWidth = 2.4
    context.setLineDash(lineStyles[index]!)
    hydrolysisCurve.forEach((sample, item) => {
      if (item) context.lineTo(xx(sample.progress), yy(sample.states[index]!.pH))
      else context.moveTo(xx(sample.progress), yy(sample.states[index]!.pH))
    })
    context.stroke()
    context.beginPath()
    context.arc(xx(point.progress), yy(pH), 4.4, 0, 2 * Math.PI)
    context.fill()
  })
  context.fillStyle = '#335e64'
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText('同一分析浓度（mol/L，对数刻度）  ·  实线：氯化钠　长虚线：乙酸钠　短虚线：氯化铵', axis.x, 340)
  context.fillStyle = '#4b6e74'
  context.font = '12px "Microsoft YaHei UI", sans-serif'
  context.fillText('理想溶液计算 · 常数和净式来源 OpenStax Chemistry 2e §14.2、§14.4、表 H1、表 I1', axis.x, 357)
  context.restore()
}
