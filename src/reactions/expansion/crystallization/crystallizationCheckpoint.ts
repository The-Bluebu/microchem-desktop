import { z } from 'zod'
import { crystallizationFields, paths } from './crystalCharts'
import { interpolationNodes, type CrystallizationInput } from './crystallization'

export const crystallizationModelId = 'crystallization'
export const crystallizationPredictions = {
  cooling: paths[0].title + '更多', evaporation: paths[1].title + '更多', equal: '两条路径相同',
} as const
export const crystallizationReasons = {
  capacity: '冷却改变平衡溶解度，蒸发减少水量，需要比较两条路径的终点饱和容量。',
  heat: '只要知道哪条路径温度更低，就能判断哪条路径结晶更多。',
  solute: '两条路径投料相同，因此终点析晶一定相同。',
} as const
export const crystallizationEvidenceChoices = ['measured', 'fitted', 'interpolated'] as const

function field(id: keyof CrystallizationInput) {
  const { min, max } = crystallizationFields.find((item) => item.id === id)!
  return z.number().int().min(min).max(max)
}

export const crystallizationCheckpointSchema = z.strictObject({
  startC: field('startC'), endCoolingC: field('endCoolingC'), initialWaterG: field('initialWaterG'),
  soluteG: field('soluteG'), endWaterPercent: field('endWaterPercent'),
  mode: z.enum(['comparison', 'measurements']), measurementIndex: z.number().int().min(0).max(interpolationNodes.length - 1),
  lessonStage: z.enum(['explore', 'predict', 'revealed']),
  prediction: z.enum(['cooling', 'evaporation', 'equal']).optional(),
  reason: z.enum(['capacity', 'heat', 'solute']).optional(),
  interpolationAnswer: z.number().finite().min(0).max(100).optional(),
  evidenceChoice: z.enum(crystallizationEvidenceChoices).optional(),
  evidenceChecked: z.boolean(),
}).refine(({ lessonStage, prediction, reason, interpolationAnswer, evidenceChoice, evidenceChecked, mode }) => {
  if (lessonStage === 'explore') return prediction === undefined && reason === undefined
    && interpolationAnswer === undefined && evidenceChoice === undefined && !evidenceChecked
  if (lessonStage === 'predict') return mode === 'comparison'
    && interpolationAnswer === undefined && evidenceChoice === undefined && !evidenceChecked
  return prediction !== undefined && reason !== undefined
    && (!evidenceChecked || (interpolationAnswer !== undefined && evidenceChoice !== undefined))
}, '结晶课例预判、揭示和证据核对的状态不一致。')

export type CrystallizationCheckpoint = z.infer<typeof crystallizationCheckpointSchema>
export type CrystallizationLesson = Pick<CrystallizationCheckpoint,
  'lessonStage' | 'prediction' | 'reason' | 'interpolationAnswer' | 'evidenceChoice' | 'evidenceChecked'>

export const initialCrystallizationLesson: CrystallizationLesson = { lessonStage: 'explore', evidenceChecked: false }
