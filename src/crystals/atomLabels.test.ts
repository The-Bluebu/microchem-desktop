import { describe,it,expect } from 'vitest'
import { elementColor,elementInk,visibleAtomLabels,type ProjectedAtom } from './atomLabels'
const atom=(values:Partial<ProjectedAtom>={}):ProjectedAtom=>({x:30,y:30,depth:0,radius:12,element:'Na',opaque:true,...values})
describe('sphere element markings',()=>{
  it('uses stable element colors and contrasting text without inventing ionic charges',()=>{
    expect(elementColor('Na')).not.toBe(elementColor('Cl'));expect(elementColor('Xe')).toMatch(/^#[0-9a-f]{6}$/)
    expect(elementColor('Xe')).toBe(elementColor('Xe'));expect(elementInk('H')).toBe('#16231f');expect(elementInk('Cl')).toBe('#ffffff')
  })
  it('hides rear markings covered by an opaque front sphere',()=>{
    expect(visibleAtomLabels([atom(),atom({depth:2,element:'Cl'})]).map(a=>a.element)).toEqual(['Cl'])
    expect(visibleAtomLabels([atom(),atom({depth:2,x:60})])).toHaveLength(2)
  })
  it('does not make partial occupancy opaque or remove equal-depth distinct sites',()=>{
    expect(visibleAtomLabels([atom(),atom({depth:2,opaque:false})])).toHaveLength(2)
    expect(visibleAtomLabels([atom(),atom({element:'Cl'})])).toHaveLength(2)
  })
  it('leaves subpixel dense marks for zooming rather than covering the crystal in oversized text',()=>{
    expect(visibleAtomLabels([atom({radius:2}),atom({x:70})])).toHaveLength(1)
  })
})
