export type Kind = 'reaction' | 'animation' | 'lesson' | 'experiment' | 'molecule' | 'crystal' | 'reference' | 'exercise'
export interface Resource {
  semantics?:import('./semantic4').Description
  version: 1
  id: string
  kind: Kind
  title: string
  aliases: string[]
  formulas: string[]
  sides?:{product:string[];reactant:string[]}
  facts: string[]
  sources: string[]
  review: string
  target: string
}
export interface Hit { resource: Resource; score: number; reason: string }
export interface SearchService {
  search(query: string, kind?: Kind): Hit[]
  get(id: string): Resource | undefined
}
