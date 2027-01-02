import {it,expect} from 'vitest'
import {hydrogen,ionState} from './hydrogen'
import {fieldGrid,initialOrb,type Kind} from './orbital'
it('normalizes every radial and angular factor and counts nodes',()=>{
 expect(hydrogen.size).toBe(204)
 for(const {n,l,value,probability,nodes} of hydrogen.values()){
  expect(nodes).toHaveLength(n-l-1)
  let integral=0,angular=0
  for(let j=0;j<40000;j++)integral+=probability((j+.5)/100)*.01
  expect(integral).toBeCloseTo(1,7)
  for(let j=0;j<1200;j++)for(let k=0;k<24;k++){
   const z=(j+.5)/600-1,s=Math.sqrt(1-z*z),a=k*Math.PI/12
   angular+=value(s*Math.cos(a),s*Math.sin(a),z)**2
  }
  expect(angular*4*Math.PI/28800/probability(1)).toBeCloseTo(1,3)
 }
 expect(hydrogen.get('2s')!.nodes[0]).toBeCloseTo(2,9)
 expect(hydrogen.get('4pz')!.value(2,3,0)).toBe(0)
})
it('renders higher shells at default level',()=>{
 for(const kind of [...hydrogen.keys()] as Kind[])expect(fieldGrid({...initialOrb,kind}).budget).toBeGreaterThan(0)
},180000)

it('scales one-electron fields, energy, nodes and radial probability',()=>{
 const he=ionState('1s',2)
 expect(he.value(0,0,0)**2).toBeCloseTo(8/Math.PI,10)
 expect(he.energy).toBeCloseTo(-54.42277,4)
 expect(ionState('2s',3).nodes[0]).toBeCloseTo(2/3,9)
 expect(ionState('6pz',4).probability(2)).toBeCloseTo(4*ionState('6pz').probability(8),10)
 expect(()=>ionState('9s')).toThrow()
 expect(()=>ionState('5s',0)).toThrow()
})

it('resamples the visible core of high s orbitals',()=>{
 const core=fieldGrid({...initialOrb,kind:'7s',nuclearCharge:10})
 // At least ten grid intervals between the nucleus and first radial zero.
 expect(core.step[0]!*10).toBeLessThan(ionState('7s',10).nodes[0]!)
 expect(core.edge).toBe(false)
 for(const kind of ['3s','4s','5s','6s','7s','8s'] as Kind[]){
  const grid=fieldGrid({...initialOrb,kind,level:.01})
  expect(grid.budget).toBeGreaterThan(0)
  expect(grid.negative).toBe(true)
 }
},30000)
