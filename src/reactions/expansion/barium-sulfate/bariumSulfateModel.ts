import { solveBinarySaltEquilibrium } from '../../core/aqueous'

export const bariumLogKsp = -9.970
export const bariumKsp = 10 ** bariumLogKsp
export const bariumTemperatureC = 25
export const bariumModelId = 'ideal-barium-sulfate-v1'

export const bariumSource = {
  title: 'USGS · PHREEQC Version 2，附录 B',
  url: 'https://water.usgs.gov/water-resources/software/PHREEQC/Phreeqc_2_1999_manual.pdf#page=315',
  locator: 'phreeqc.dat · PHASES · Barite，打印页 301 的 log_k = −9.970',
  conventionUrl: 'https://water.usgs.gov/water-resources/software/PHREEQC/Phreeqc_2_1999_manual.pdf#page=132',
}
export const bariumAssumptions = '25 °C、理想稀水溶液，浓度除以标准浓度 1 mol/L 近似活度，纯 BaSO₄ 固相活度取 1。只考虑一种固相，略去络合与其他反应。'

const molPerMicromole = 1e-6
const disappearanceToleranceMolPerReferenceL = 1e-15
export const maxBariumInput = 100
export const maxBariumDilution = 12
export const defaultBariumInputs = { barium: 25, sulfate: 40 } as const

export interface BariumInputs {
  /** Analytical micromoles per litre of the starting reference volume. */
  barium: number
  sulfate: number
}

export type BariumMode = 'mixing' | 'dilution'

interface Inventory {
  freeBarium: number
  freeSulfate: number
  solid: number
}

function solveSample(totalBarium: number, totalSulfate: number, initial: Inventory, dilution: number) {
  const { freeBarium, freeSulfate, solid } = initial
  const initialProduct = (freeBarium / dilution) * (freeSulfate / dilution)
  const equilibrium = solveBinarySaltEquilibrium({
    ksp: bariumKsp,
    cation: { coefficient: 1, charge: 2, initial: freeBarium / dilution },
    anion: { coefficient: 1, charge: -2, initial: freeSulfate / dilution },
    initialSolid: solid / dilution,
    spectators: [
      { id: 'chloride', charge: -1, concentration: 2 * totalBarium / dilution },
      { id: 'sodium', charge: 1, concentration: 2 * totalSulfate / dilution },
    ],
  })
  const finalSolid = equilibrium.solidConcentration * dilution
  const change = finalSolid - solid
  // Ignore roundoff when the incoming sample is already exactly at equilibrium.
  const solidChange = Math.abs(change) < disappearanceToleranceMolPerReferenceL ? 0 : change
  return {
    dilution,
    bariumTotalMicromolarReference: totalBarium / molPerMicromole,
    sulfateTotalMicromolarReference: totalSulfate / molPerMicromole,
    aqueousBariumMicromolar: equilibrium.cationConcentration / molPerMicromole,
    aqueousSulfateMicromolar: equilibrium.anionConcentration / molPerMicromole,
    initialSolidMicromolarReference: solid / molPerMicromole,
    solidMicromolarReference: finalSolid / molPerMicromole,
    solidChangeMicromolarReference: solidChange / molPerMicromole,
    qBefore: initialProduct,
    qAfter: equilibrium.ionProduct,
    chargeResidualMolL: equilibrium.chargeResidual,
    bariumResidualMolReferenceL: equilibrium.cationMassResidual * dilution,
    sulfateResidualMolReferenceL: equilibrium.anionMassResidual * dilution,
  }
}

export function createBariumScan({ barium, sulfate }: BariumInputs, mode: BariumMode) {
  for (const value of [barium, sulfate]) {
    if (!Number.isFinite(value) || value < 0 || value > maxBariumInput) {
      throw new RangeError('投料模型的分析量需在 0–100 µmol/L（以起始体积折合）。')
    }
  }
  const bariumMolL = barium * molPerMicromole
  const sulfateMolL = sulfate * molPerMicromole
  const initialFull = mode === 'dilution'
    ? solveSample(bariumMolL, sulfateMolL, { freeBarium: bariumMolL, freeSulfate: sulfateMolL, solid: 0 }, 1)
    : undefined
  const heldMixture = initialFull && {
    freeBarium: initialFull.aqueousBariumMicromolar * molPerMicromole,
    freeSulfate: initialFull.aqueousSulfateMicromolar * molPerMicromole,
    solid: initialFull.solidMicromolarReference * molPerMicromole,
  }

  return (progress: number) => {
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
      throw new RangeError('扫描位置须在 0%–100%。')
    }
    if (heldMixture) {
      const dilution = 1 + progress * (maxBariumDilution - 1)
      return solveSample(bariumMolL, sulfateMolL, heldMixture, dilution)
    }
    const addedSulfate = progress * sulfateMolL
    return solveSample(bariumMolL, addedSulfate, { freeBarium: bariumMolL, freeSulfate: addedSulfate, solid: 0 }, 1)
  }
}

export type BariumPoint = ReturnType<ReturnType<typeof createBariumScan>>
