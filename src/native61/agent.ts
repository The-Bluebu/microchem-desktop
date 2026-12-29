import {resolveDecision} from './decision'
import { z } from 'zod'
import type { Hit, SearchService } from './contracts'
import { checkUserEquation } from '../reactions/data/custom'
import { equationText } from '../reactions/ui/equationText'

export const tools = z.discriminatedUnion('tool', [
  z.strictObject({tool: z.literal('search'), query: z.string().trim().min(1).max(512)}),
  z.strictObject({tool: z.literal('previewEquation'), title: z.string().trim().min(1).max(100), equation: z.string().trim().min(1).max(500)}),
])
type Phase = 'plan'|'search'|'exact'|'partial'|'missing'|'canvas'|'validate'|'preview'|'saved'|'failed'|'cancelled'
export type Draft = { title: string; equation: string }
export class TeachingTask {
  private controller = new AbortController()
  private current: Phase = 'plan'
  private lastToolSignature = ''
  private pending?: Draft
  readonly trace: Phase[] = ['plan']
  searchTerms: string[] = []
  agentConstraints = ''
  hits: Hit[] = []
  error = ''
  query = ''
  get canRevise(){return this.phase==='preview'}
  get phase() { return this.current }
  get draft() { return this.pending && {...this.pending} }
  constructor(private readonly index: SearchService, readonly originalQuestion?:string) {}
  async decide(raw:string,signal:AbortSignal,notify:()=>void){
    if(!['exact','partial','missing'].includes(this.phase)||this.controller.signal.aborted)throw Error('须先完成检索')
    return resolveDecision(raw,this.index,AbortSignal.any([signal,this.controller.signal]),notify)
  }
  private move(next: Phase) {
    this.current = next
    this.trace.push(next)
  }
  cancel() {
    if (this.phase === 'saved' || this.controller.signal.aborted) return
    this.controller.abort()
    this.move('cancelled')
  }
  async execute(input: unknown) {
    const request = tools.parse(input)
    if (this.controller.signal.aborted) throw Error('本机任务已停止，当前工具请求未运行。')
    const signature=request.tool==='previewEquation'?JSON.stringify(request):''
    if(signature&&signature===this.lastToolSignature)throw Error('重复的本机工具请求，未重复执行。')
    if(signature)this.lastToolSignature=signature
    if (request.tool === 'search') {
      if (this.phase !== 'plan') throw Error('请新建检索任务')
      this.query = request.query
      this.move('search')
      await new Promise(resolve => setTimeout(resolve, 0))
      if (this.controller.signal.aborted) return
      try {
        this.hits = this.index.search(this.query)
        const exact = this.hits.filter(h => h.score === 100)
        this.move(!this.hits.length ? 'missing' : exact.length === 1 ? 'exact' : 'partial')
      } catch {
        this.error = '索引检索失败，不能据此判定缺失'
        this.move('failed')
      }
      return
    }
    if (!['missing','partial','preview'].includes(this.phase)) throw Error('须先检索并检查已有资源')
    const previous=this.hits.length?'partial':'missing'
    this.error=''
    this.move('validate')
    this.pending = undefined
    try {
      const scene = checkUserEquation(request.equation, request.title, false)
      const equation = equationText(scene.reaction)
      const duplicate = this.index.search(equation).find(h => h.score === 100)
      if (duplicate) {
        this.hits = [duplicate]
        this.move('exact')
        return
      }
      this.pending = { title:request.title, equation }
      this.move('preview')
    } catch (e) {
      this.error = e instanceof Error ? e.message : '无法验证方程式'
      this.move('failed')
      this.move(previous)
    }
  }

  async searchQueries(queries: readonly string[], displayQuery: string, signal?: AbortSignal) {
    const unique = [...new Set(queries.map(query => query.trim()).filter(Boolean))].slice(0, 3)
    if (this.phase !== 'plan' || !unique.length || !displayQuery.trim()) throw Error('没有可执行的本地检索计划')
    if (this.controller.signal.aborted) throw Error('本机任务已停止，当前检索未运行。')
    this.query = displayQuery.trim()
    this.searchTerms = unique
    this.error = ''
    this.hits = []
    this.move('search')
    const combined = new Map<string, Hit>()
    try {
      for (const query of unique) {
        const active = signal ? AbortSignal.any([signal, this.controller.signal]) : this.controller.signal
        active.throwIfAborted()
        await new Promise(resolve => setTimeout(resolve, 0))
        active.throwIfAborted()
        for (const hit of this.index.search(query)) {
          const previous = combined.get(hit.resource.id)
          if (!previous || hit.score > previous.score) combined.set(hit.resource.id, hit)
        }
      }
      (signal ? AbortSignal.any([signal, this.controller.signal]) : this.controller.signal).throwIfAborted()
      this.hits = [...combined.values()].sort((left, right) => right.score - left.score || left.resource.title.localeCompare(right.resource.title, 'zh-CN'))
      const exact = this.hits.filter(hit => hit.score === 100)
      this.move(!this.hits.length ? 'missing' : exact.length === 1 ? 'exact' : 'partial')
    } catch (error) {
      if (this.controller.signal.aborted || signal?.aborted) this.move('cancelled')
      else {
        const detail=error instanceof Error?error.message.trim():''
        this.error = `本地资源检索失败${detail&&detail.length<=180?`：${detail}`:''}；不能据此判定资源缺失。`
        this.move('failed')
      }
    }
  }
  /** Starts a current-canvas measurement task without pretending a catalogue search ran. */
  startCanvasMeasurement(query: string) {
    if (this.phase !== 'plan') throw Error('当前任务不能切换为画布测量')
    const normalized = query.trim()
    if (!normalized || normalized.length > 512) throw Error('画布测量请求为空或过长')
    this.query = normalized
    this.searchTerms = []
    this.hits = []
    this.error = ''
    this.move('canvas')
  }
  revise(){
    if(!this.canRevise)throw Error('没有可修改的预览')
    this.pending=undefined
    this.lastToolSignature=''
    this.move(this.hits.length?'partial':'missing')
  }
  // Local UI only. No model tool can grant approval or persist content.
  confirm(approved: boolean, persist: (draft: Draft) => void) {
    if (!approved || this.phase !== 'preview' || !this.pending) throw Error('需要教师确认当前预览')
    persist({...this.pending})
    this.move('saved')
  }
}
