import type { WaterElectrolysisPoint } from './waterElectrolysisModel'

export const canvasSize = { width: 1100, height: 420 } as const
export const measurement = (value: number) => value.toLocaleString('zh-CN', { maximumFractionDigits: 4 })

const colours = { hydrogen: '#17678a', oxygen: '#a65d23', electron: '#366d61', text: '#183f48' }

function arrow(context: CanvasRenderingContext2D, start: number, end: number, y: number, progress: number) {
  context.strokeStyle = '#52767b'
  context.fillStyle = '#52767b'
  context.lineWidth = 2
  context.beginPath()
  context.moveTo(start, y)
  context.lineTo(end, y)
  context.stroke()
  context.beginPath()
  context.moveTo(end, y)
  context.lineTo(end - 8, y - 5)
  context.lineTo(end - 8, y + 5)
  context.fill()
  if (!progress) return
  context.fillStyle = colours.electron
  const length = end - start - 12
  const opacity = Math.min(1, 25 * progress)
  for (let dot = 0; dot < 5; dot += 1) {
    const x = start + 6 + length * ((progress * 4.2 + dot / 5) % 1)
    context.globalAlpha = opacity
    context.beginPath()
    context.arc(x, y, 4.4, 0, 2 * Math.PI)
    context.fill()
  }
  context.globalAlpha = 1
}

function tile(context: CanvasRenderingContext2D, text: string, detail: string, x: number, width: number) {
  context.fillStyle = '#eaf4f4'
  context.beginPath()
  context.roundRect(x, 87, width, 64, 7)
  context.fill()
  context.fillStyle = colours.text
  context.font = '700 18px "Microsoft YaHei UI", sans-serif'
  context.fillText(text, x + 13, 112)
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText(detail, x + 13, 134)
}

function bar(context: CanvasRenderingContext2D, label: string, value: number, y: number, colour: string) {
  const x = 187
  const width = 742
  context.fillStyle = colours.text
  context.font = '700 16px "Microsoft YaHei UI", sans-serif'
  context.fillText(label, 29, y + 17)
  context.fillStyle = '#e9f2f2'
  context.beginPath()
  context.roundRect(x, y, width, 24, 4)
  context.fill()
  if (value > 0) {
    context.fillStyle = colour
    context.beginPath()
    context.roundRect(x, y, width * value / 2, 24, 4)
    context.fill()
  }
  context.fillStyle = colours.text
  context.fillText(measurement(value) + ' mmol', x + width + 12, y + 17)
}

export function paintWaterElectrolysis(canvas: HTMLCanvasElement, point: WaterElectrolysisPoint, progress: number) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.save()
  context.scale(canvas.width / canvasSize.width, canvas.height / canvasSize.height)
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvasSize.width, canvasSize.height)
  context.fillStyle = colours.text
  context.font = '700 22px "Microsoft YaHei UI", sans-serif'
  context.fillText('电解水 · 电子守恒与物质的量', 22, 32)
  context.font = '15px "Microsoft YaHei UI", sans-serif'
  context.fillText('模型电荷 Q = ' + measurement(point.modelCharge) + ' C · 电子转移 ' + measurement(point.electronMmol) + ' mmol', 22, 56)
  tile(context, '阳极 · 氧化', '失 e⁻ · 对应 O₂', 23, 190)
  tile(context, '外电路', '电子传递示意 · 记账量', 455, 190)
  tile(context, '阴极 · 还原', '得 e⁻ · 对应 H₂', 887, 190)
  arrow(context, 219, 448, 119, progress)
  arrow(context, 651, 881, 119, progress)
  context.fillStyle = '#46666e'
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillText('本图仅表示电子传递方向。溶液中通过离子迁移维持电荷平衡，电子不会沿溶液穿过两极。', 28, 177)

  context.fillStyle = colours.text
  context.font = '700 17px "Microsoft YaHei UI", sans-serif'
  context.fillText('累计物质的量（同一标尺） · ' + (point.ratio === undefined ? '尚无产物' : 'H₂ : O₂ = 2 : 1'), 28, 210)
  bar(context, '生成氢气 H₂', point.hydrogenMmol, 224, colours.hydrogen)
  bar(context, '生成氧气 O₂', point.oxygenMmol, 260, colours.oxygen)
  bar(context, '净消耗水 H₂O', point.consumedWaterMmol, 296, '#668290')

  context.strokeStyle = '#9bb8bb'
  context.lineWidth = 1
  context.font = '13px "Microsoft YaHei UI", sans-serif'
  context.fillStyle = '#315a64'
  for (let index = 0; index <= 4; index += 1) {
    const x = 187 + 742 * index / 4
    context.beginPath()
    context.moveTo(x, 325)
    context.lineTo(x, 331)
    context.stroke()
    context.textAlign = 'center'
    context.fillText(String(index / 2), x, 347)
  }
  context.textAlign = 'start'
  context.fillText('计量理想值。动画示意方向和量的变化，粒子图标不代表显微轨迹。', 28, 378)
  context.font = '12px "Microsoft YaHei UI", sans-serif'
  context.fillText('反应依据 OpenStax Chemistry 2e §17.7 · 法拉第常数依据 NIST 2022 CODATA', 28, 400)
  context.restore()
}
