import type { P3Snapshot } from './types'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
}

export interface Fact { thread: string; id: string; text: string }
export interface ChatPage {
  turns: (Turn & { taskId: string; projectId: string; scopeId: string })[]
  before?: string
  facts: Fact[]
}

interface Turn {
  thread: string
  messages: ChatMessage[]
  complete: boolean
}

// Owned by one project orchestrator. Recovery never guesses thread membership.
export class Conversation {
  private turns = new Map<string, Turn>()

  before?: string
  private facts: Fact[] = []

  restore(page: ChatPage, older = false) {
    const loaded = new Map<string, Turn>(page.turns.map(turn => [turn.taskId, turn]))
    this.turns = new Map([...loaded, ...this.turns])
    this.before = page.before
    if (!older) this.facts = page.facts
  }

  summary(id: string) {
    const thread = this.turns.get(id)?.thread
    const facts = this.facts.filter(f => f.thread === thread)
    for (const [key, turn] of this.turns) {
      if (key === id) break
      if (turn.thread !== thread || !turn.complete) continue
      for (const m of turn.messages) if (m.role === 'user') facts.push({ thread, id: m.id, text: m.text })
    }
    const latest = new Map<string, { source: string; value: string }>()
    for (const fact of facts) {
      for (const sentence of fact.text.split(/[。；\n]/)) {
        const value = sentence.trim()
        // A question about a condition is not a replacement for its last value.
        if (/[?？]$|多少|是否|什么|哪种|如何|为什么/.test(value)) continue
        if (/浓度|温度/.test(value) && !/\d/.test(value)) continue
        const kind = /浓度|mol\s*[·/]\s*l/i.test(value) ? '浓度' : /酸性|碱性|中性|介质/.test(value) ? '介质'
          : /温度|℃|°C/.test(value) ? '温度' : /改为|改成|更正|纠正/.test(value) ? '纠正'
          : /过量|少量|加热|催化|[0-9]\s*[a-zA-Z]/.test(value) ? '条件' : ''
        if (!kind || value.length > 200) continue
        latest.delete(kind)
        latest.set(kind, { source: fact.id, value })
      }
    }
    return [...latest].reverse().map(([kind, item]) => ({ kind, ...item }))
  }

  begin(id: string, previous?: string) {
    const thread = (previous && this.turns.get(previous)?.thread) || crypto.randomUUID()
    this.turns.set(id, { thread, messages: [], complete: false })
    return thread
  }

  update({ task, running, thoughts }: P3Snapshot) {
    if (!task) return
    const id = task.taskId
    if (!this.turns.has(id)) this.turns.set(id, { thread: task.execution?.threadId ?? id, messages: [], complete: false })
    const turn = this.turns.get(id)!
    const execution = task.execution
    const messages: ChatMessage[] = []
    const add = (key: string, role: ChatMessage['role'], text: string) =>
      messages.push({ id: id + ':' + key, role, text })
    add('goal', 'user', task.goal)
    const pairs = execution?.clarifications ?? []
    pairs.forEach(({ question, answer }, i) => {
      add('q' + i, 'assistant', question)
      add('a' + i, 'user', answer)
    })
    if (execution?.pendingQuestion) add('q' + pairs.length, 'assistant', execution.pendingQuestion.question)
    else {
      const reply = running ? thoughts.at(-1) : execution?.resultMessage || thoughts.at(-1)
      if (reply) add('reply', 'assistant', reply)
    }
    turn.messages = messages
    turn.complete = !running && !!execution?.resultMessage && !execution.pendingQuestion && task.status === 'succeeded'
  }

  view(id: string) {
    const current = this.turns.get(id)
    const past: ChatMessage[] = []
    const archives = new Map<string, ChatMessage[]>()
    let reached = false
    for (const [key, turn] of this.turns) {
      if (key === id) reached = true
      if (turn.thread === current?.thread) {
        if (!reached) past.push(...turn.messages)
      } else {
        if (!archives.has(turn.thread)) archives.set(turn.thread, [])
        archives.get(turn.thread)!.push(...turn.messages)
      }
    }
    return { thread: current?.thread, past, current: current?.messages ?? [], archives }
  }

  // Use the immediately preceding instruction as intent only, never as evidence
  // of a successful edit. Never cross a conversation boundary.
  previousGoal(id:string){
    const thread=this.turns.get(id)?.thread
    let goal=''
    for(const [key,turn] of this.turns){
      if(key===id)break
      if(thread&&turn.thread===thread)goal=turn.messages.find(m=>m.role==='user')?.text??''
    }
    return goal
  }

  context(id: string) {
    const thread = this.turns.get(id)?.thread
    const turns: ChatMessage[][] = []
    for (const [key, turn] of this.turns) {
      if (key === id) break
      if (thread === turn.thread && turn.complete) turns.push(turn.messages)
    }
    return turns.slice(-3).map(messages => messages.map(({ role, text }) => [role, text]))
  }
}
