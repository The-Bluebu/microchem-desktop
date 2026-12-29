const elementaryCharge = 1.602176634e-19
const avogadro = 6.02214076e23
export const faradayConstant = elementaryCharge * avogadro
export const modelId = 'water-electrolysis-charge-bookkeeping-v1'
export const modelMaximumElectronMmol = 4

export const waterElectrolysisSources = [
  {
    title: 'OpenStax Chemistry 2e §17.7',
    locator: 'The Electrolysis of Water：水电解的两条半反应与总反应；电荷和电子物质的量的换算',
    url: 'https://openstax.org/books/chemistry-2e/pages/17-7-electrolysis#CNX_Chem_17_07_Water',
  },
  {
    title: 'NIST · 2022 CODATA',
    locator: 'Faraday constant：每摩尔电子的电荷量，SI 定义值',
    url: 'https://physics.nist.gov/cgi-bin/cuu/Value?f',
  },
] as const

export const conceptBoundary = '虚拟净计量模型。所有模型电荷都计入所示两条半反应，省略副反应、溶解、损耗以及能量和速率。氢气与氧气以物质的量计。播放时长仅控制画面。'

export const halfReactions = {
  anode: '6 H₂O(l) → O₂(g) + 4 H₃O⁺(aq) + 4 e⁻',
  cathode: '4 H₃O⁺(aq) + 4 e⁻ → 2 H₂(g) + 4 H₂O(l)',
  net: '2 H₂O(l) → 2 H₂(g) + O₂(g)',
} as const

export function electrolysisPoint(electronMmol: number) {
  if (!(electronMmol >= 0 && electronMmol <= modelMaximumElectronMmol)) {
    throw new RangeError('模型电子转移量须在 0–4 mmol 范围内。')
  }
  const extentMmol = electronMmol / 4
  const hydrogenMmol = 2 * extentMmol
  const oxygenMmol = extentMmol
  const consumedWaterMmol = 2 * extentMmol
  const releasedElectronMmol = oxygenMmol * 4
  const receivedElectronMmol = hydrogenMmol * 2

  return {
    electronMmol, extentMmol, hydrogenMmol, oxygenMmol, consumedWaterMmol,
    releasedElectronMmol, receivedElectronMmol, modelCharge: (electronMmol / 1000) * faradayConstant,
    electronResidualMmol: releasedElectronMmol - receivedElectronMmol,
    hydrogenResidualMmol: 2 * hydrogenMmol - 2 * consumedWaterMmol,
    oxygenResidualMmol: 2 * oxygenMmol - consumedWaterMmol,
    ratio: oxygenMmol > 0 ? hydrogenMmol / oxygenMmol : undefined,
  }
}

export type WaterElectrolysisPoint = ReturnType<typeof electrolysisPoint>

export function waterElectrolysisCsv() {
  const context = [
    '模型,' + modelId, '常数 F C/mol,' + faradayConstant, '假设,' + conceptBoundary,
    ...waterElectrolysisSources.map(({ title, url }) => '来源,' + title + ',' + url),
    '阳极氧化,' + halfReactions.anode, '阴极还原,' + halfReactions.cathode, '总反应,' + halfReactions.net, '',
  ]
  const columns = ['模型电荷 C', '转移 e⁻ mmol', '反应进度 mmol', '生成 H₂ mmol', '生成 O₂ mmol', '净消耗 H₂O mmol',
    '阳极失 e⁻ mmol', '阴极得 e⁻ mmol', '电子残差 mmol', '氢原子残差 mmol', '氧原子残差 mmol', 'H₂/O₂ 摩尔比']
  const rows = Array.from({ length: 101 }, (_, step) => {
    const p = electrolysisPoint(modelMaximumElectronMmol * step / 100)
    return [p.modelCharge, p.electronMmol, p.extentMmol, p.hydrogenMmol, p.oxygenMmol, p.consumedWaterMmol,
      p.releasedElectronMmol, p.receivedElectronMmol, p.electronResidualMmol, p.hydrogenResidualMmol, p.oxygenResidualMmol, p.ratio ?? '',
    ].map((value) => typeof value === 'number' && value !== 0 ? value.toPrecision(12) : value).join(',')
  })
  return '\uFEFF' + [...context, columns.join(','), ...rows].join('\r\n') + '\r\n'
}
