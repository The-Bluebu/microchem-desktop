import {describe,it,expect} from 'vitest'
import {authoredScene} from '../data/custom'
import {story,indicatorReference,hasIndicatorReference} from './story'
import {createSimulationSampler,defaults} from './model'

const plan=(eq:string)=>story(authoredScene(eq,'结构对照'))
describe('generated teaching scenes',()=>{
  it.each([
    ['Cu^2+(aq) + OH^-(aq) -> Cu(OH)2(s)',true],
    ['Pb^2+(aq) + I^-(aq) -> PbI2(s)',true],
    ['Cu(s) + Ag^+(aq) -> Cu^2+(aq) + Ag(s)',false],
    ['NH3(g) + HCl(g) -> NH4Cl(s)',false],
    ['CaCO3(s) -> CaO(s) + CO2(g)',false],
  ])('qualifies solid effects %s',(eq,deposit)=>expect(plan(eq).deposit).toBe(deposit))
  it('restricts independent indicator comparisons to aqueous neutralisation',()=>{
    expect(hasIndicatorReference(authoredScene('H^+(aq) + OH^-(aq) -> H2O(l)','中和'))).toBe(true)
    expect(hasIndicatorReference(authoredScene('H2(g) + O2(g) -> H2O(l)','合成'))).toBe(false)
    expect(hasIndicatorReference(authoredScene('H+(aq) + OH-(aq) -> H2O(l)','中和'))).toBe(true)
    expect(indicatorReference(.5).ph).toBeCloseTo(7)
    expect(indicatorReference(1).label).toBe('粉红')
  })
  it('shows formal totals only on closed assignments',()=>{
    expect(plan('Zn(s) + Cu^2+(aq) -> Zn^2+(aq) + Cu(s)').electrons.join()).toContain('失2e')
    expect(plan('2 MnO4^-(aq) + 5 H2O2(aq) + 6 H^+(aq) -> 2 Mn^2+(aq) + 5 O2(g) + 8 H2O(l)').electrons.join()).toContain('得10e')
    expect(plan('C2H4(g) + Br2(l) -> C2H4Br2(l)').electrons).toEqual([])
  })
  it('requires connectivity and retains endpoint order',()=>{
    expect(plan('C2H4(g) + Br2(l) -> C2H4Br2(l)').map).toBeUndefined()
    const p=plan('C2H4(g) + Br2(l) -> CH2BrCH2Br(l)')
    expect(p.map?.from.map(a=>a.id)).toEqual(p.map?.to.map(a=>a.id))
    expect(p.map?.before.some(e=>e.order===2)).toBe(true)
    expect(p.map?.after.every(e=>e.order===1)).toBe(true)
    expect(p.sources.length).toBe(3)
  })
  it('rebuilds without replaying state',()=>{
    const scene=authoredScene('H2O2(aq) -> H2O(l) + O2(g)','过氧化物')
    const sample=createSimulationSampler(scene,defaults)
    const first=sample(.38)
    sample(1)
    expect(sample(.38)).toEqual(first)
    expect(story(scene).gas).toHaveLength(1)
    expect(story(scene).stages.map(s=>s[0])).toEqual([0,.23,.5,.78,1])
  })
})
