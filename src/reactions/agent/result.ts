import { z } from 'zod'
const layers = z.object({ macro: z.boolean(), micro: z.boolean(), equation: z.boolean(), quantity: z.boolean() })
type PreviousDraft = {
  reactionId: string; first: number; second: number; equilibriumK: number
  volume: number; speed: number; progress: number; microOnly: boolean
}
export const resultSchema = z.object({
  text: z.string(), usage: z.number().nullable(),
  evidence: z.array(z.object({
    url: z.url({ protocol: /^https$/ }), title: z.string(), kind: z.string(), retrievedAt: z.string(),
    identifier: z.string().optional(), locator: z.string().optional(),
  })).max(18),
  toolLog: z.array(z.object({ tool: z.string(), ok: z.boolean() })).max(18),
  draft: z.object({
    reactionId: z.string().max(100), reactionRevision: z.number().int().positive(), title: z.string().max(160),
    origin: z.literal('ai'),
    parameters: z.object({
      first: z.number().min(0).max(4), second: z.number().min(0).max(4), equilibriumK: z.number().min(.01).max(100), volume: z.number().min(.2).max(5),
    }),
    progress: z.number().min(0).max(1), speed: z.number().min(.25).max(4), layers,
    sources: z.array(z.object({ title: z.string(), url: z.url({ protocol: /^https$/ }).optional(), locator: z.string().optional() })).max(12),
    limitations: z.array(z.string()).max(14),
  }).nullable(),
})
export type AgentResult = z.infer<typeof resultSchema>
export type Preview = { configurationRevision?: number; prompt: string; destination: string; allowResearch: boolean; publicQuery?: string; previous?: PreviousDraft; requireCheckedScene?: boolean; target?:string }
