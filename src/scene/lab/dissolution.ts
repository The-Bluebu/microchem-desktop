export const PAIR_OPTIONS = [4, 6, 8] as const
export type PairCount = typeof PAIR_OPTIONS[number]
export type IonSymbol = 'Na⁺' | 'Cl⁻'
export type DissolutionState = ReturnType<typeof modelDissolution>

const solutionSites = [
  [47, 52], [142, 88], [258, 46], [367, 86],
  [85, 124], [197, 56], [308, 124], [420, 51],
  [49, 185], [153, 160], [259, 121], [361, 181],
  [112, 244], [219, 231], [318, 224], [422, 224],
] as const

function clampProgress(progress: number) {
  return Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0
}

export function modelDissolution(progress: number, pairCount: PairCount) {
  const position = clampProgress(progress)
  const hydrated = Math.floor(position * pairCount / 100)
  const crystal = pairCount - hydrated

  const ions = solutionSites.slice(0, pairCount * 2).map(([solutionX, solutionY], index) => {
    const symbol: IonSymbol = index % 2 === 0 ? 'Na⁺' : 'Cl⁻'
    const row = Math.floor(index / 4)
    const column = index % 4
    const crystalColumn = row % 2 === 0 ? column : column ^ 1
    const latticeX = 184 + crystalColumn * 35
    const latticeY = 146 + row * 33
    const inSolution = Math.floor(index / 2) < hydrated
    const dispersal = inSolution ? Math.min(1, (position / 100 - ((Math.floor(index / 2) + 1) / pairCount)) * 1.8 + 0.75) : 0
    return {
      id: symbol + '-' + Math.floor(index / 2),
      symbol,
      inSolution,
      x: latticeX + dispersal * (solutionX - latticeX),
      y: latticeY + dispersal * (solutionY - latticeY),
    }
  })
  return { progress: position, pairCount, hydrated, crystal, ions }
}

export function describeDissolution(state: DissolutionState) {
  return 'NaCl 入水 · 教学示意 · 过程 ' + state.progress + '%\n' +
    '晶格中各有 ' + state.crystal + ' 个 Na⁺ 和 Cl⁻；水中各有 ' + state.hydrated +
    ' 个水合离子；两种离子分别合计 ' + state.pairCount + ' 个。'
}
