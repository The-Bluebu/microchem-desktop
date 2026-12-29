import { z } from 'zod'
import { iceBrinePhase } from '../../simulation/ice-brine-phase/iceBrinePhaseModel'

const percent = z.number().int().min(0).max(iceBrinePhase.maxSaltMassPercent)

export const iceBrineLessonTitle = '盐水结冰与液相浓缩'
export const iceBrineCoolingCheckpointSchema = z.strictObject({ primary: percent, comparison: percent })
export type IceBrineCoolingSettings = z.infer<typeof iceBrineCoolingCheckpointSchema>
