import { z } from 'zod'

export const calciteEvidenceSource = {
  title: 'Kemp、Lewis 与 Rushton (2022) · Applied Geochemistry 146, 105465',
  locator: '图 2a 黑色 TGA 实测轨迹，第 4.1 节升温程序，以及第 5.1 节方解石标准的失重报告',
  url: 'https://doi.org/10.1016/j.apgeochem.2022.105465',
  figureUrl: 'https://nora.nerc.ac.uk/id/eprint/533276/1/Kemp%20et%20al_2022_Applied%20Geochemistry_TGA-MS%20of%20carbonates.pdf#page=3',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  sample: '英国地质调查局标准库的爱尔兰方解石，称样约 75 mg，研磨后粒径小于 0.125 mm',
  atmosphere: '流动 N₂，40 mL/min',
  program: '30 °C 保持 10 min，30–500 °C 以 50 °C/min 升温，500–1000 °C 以 10 °C/min 升温',
  reportedLossPercent: 43.97,
  carbonDioxidePeakC: 805,
} as const

export const calciteDigitizationBoundary =
  '本组点来自论文矢量图的黑色曲线。按共享时间轴和两段升温程序换算温度，以图示 43.97% 失重标定纵轴。' +
  '图读值保留一位小数，陡降区按约 1 个百分点的读图尺度解释。连线用于帮助定位。' +
  '这一尺度描述数字化图读的分辨范围。论文仅给出该图的约略称样量，应用按相对质量呈现。'

const curve = [
  [30, 100.0], [100, 100.0], [200, 100.0], [300, 100.0], [400, 100.0], [450, 100.0],
  [500, 100.0], [525, 100.0], [550, 100.0], [575, 99.9], [600, 99.8], [625, 99.5],
  [650, 98.9], [675, 97.8], [700, 96.0], [725, 92.9], [750, 88.2], [760, 85.6],
  [770, 82.7], [780, 79.3], [790, 75.4], [800, 70.3], [805, 67.5], [810, 64.8],
  [820, 59.7], [830, 56.3], [840, 56.1], [850, 56.1], [875, 56.1], [900, 56.1],
  [925, 56.0], [950, 56.0], [975, 56.0], [1000, 56.0],
] as const

export const calciteEvidenceCheckpoint = z.strictObject({ sample: z.literal('kemp-calcite-2022') })

export function calciteProgramTime(temperatureC: number) {
  if (!Number.isFinite(temperatureC) || temperatureC < 30 || temperatureC > 1000) {
    throw new RangeError('图读温度须在 30–1000 °C 之间。')
  }
  if (temperatureC === 30) return 5
  return temperatureC <= 500 ? 10 + (temperatureC - 30) / 50 : 19.4 + (temperatureC - 500) / 10
}

export const calciteEvidencePoints = curve.map(([temperatureC, retainedPercent]) => ({
  temperatureC,
  retainedPercent,
  programTimeMinutes: calciteProgramTime(temperatureC),
}))

export function calciteEvidenceCsv() {
  const published = calciteEvidenceSource
  const rows = [
    ['类别', '来源或量', '数值或说明'],
    ['论文', published.title, published.url],
    ['图与方法', published.locator, published.figureUrl],
    ['许可', published.license, published.licenseUrl],
    ['样品', published.sample, ''],
    ['气氛', published.atmosphere, ''],
    ['升温程序', published.program, ''],
    ['数字化边界', calciteDigitizationBoundary, ''],
    ['论文报告', '全程失重（%）', published.reportedLossPercent],
    ['论文报告', 'CO₂ 释放信号峰温（°C）', published.carbonDioxidePeakC],
    ['数据类型', '温度（°C）', '图读留样质量（初始质量的 %）', '对应程序时刻（min，按升温程序换算）'],
    ...calciteEvidencePoints.map(({ temperatureC, retainedPercent, programTimeMinutes }) =>
      ['曲线数字化', temperatureC, retainedPercent.toFixed(1), programTimeMinutes.toFixed(2)]),
  ]
  return '\uFEFF' + rows.map((row) => row.map((part) => '"' + String(part).replaceAll('"', '""') + '"').join(',')).join('\r\n')
}
