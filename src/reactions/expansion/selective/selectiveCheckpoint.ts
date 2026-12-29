import { z } from 'zod'
import { presets, silverEquivalentsRange, validHalide } from './selectiveModel'

export const selectiveModelId = 'selective'
export const classroomSamples = ['样品 A', '样品 B', '样品 C'] as const

const halide = z.number().finite().refine(validHalide, '初始卤离子需为 0 或 1e−15–0.01 mol/L。')
export const selectiveCheckpointSchema = z.strictObject({
  chloride: halide, iodide: halide,
  silverEquivalents: z.number().finite().min(silverEquivalentsRange.min).max(silverEquivalentsRange.max),
  presetId: z.enum(['iodide-first', 'coincidence', 'chloride-first', 'custom']),
  chart: z.enum(['fraction', 'saturation']),
  lessonStage: z.enum(['explore', 'predict', 'revealed']),
  prediction: z.enum(['AgCl', 'AgI', 'simultaneous']).optional(),
  reason: z.enum(['threshold', 'constant', 'feed']).optional(),
}).refine(({ chloride, iodide, silverEquivalents, presetId, lessonStage, prediction, reason }) => {
  if (chloride + iodide <= 0) return false
  const preset = presets.find(({ id }) => id === presetId)
  if (preset && (preset.parameters.chloride !== chloride || preset.parameters.iodide !== iodide
    || preset.parameters.silverEquivalents !== silverEquivalents)) return false
  if (lessonStage === 'explore') return prediction === undefined && reason === undefined
  if (chloride <= 0 || iodide <= 0) return false
  return lessonStage === 'predict' || (prediction !== undefined && reason !== undefined)
}, '选择性沉淀参数、预设或已揭示的预判状态不一致。')

export type SelectiveCheckpoint = z.infer<typeof selectiveCheckpointSchema>
export type SelectiveLesson = Pick<SelectiveCheckpoint, 'lessonStage' | 'prediction' | 'reason'>
export const initialSelectiveLesson: SelectiveLesson = { lessonStage: 'explore' }
