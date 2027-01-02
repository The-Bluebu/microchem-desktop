import {it,expect} from 'vitest'
import {psi,cube,initialOrb,fieldGrid} from './orbital'
import {chartRequest} from './plots'
it('hydrogen in atomic units',()=>{
 expect(psi('1s',0,0,0)).toBeCloseTo(.56418958355,9)
 expect(psi('2s',2,0,0)).toBe(0)
 expect(psi('2s',1,0,0)*psi('2s',3,0,0)).toBeLessThan(0)
 expect(psi('2px',0,2,3)).toBe(0)
 expect(psi('2pz',0,0,2)).toBeCloseTo(.07338133,6)
 expect(psi('3dz2',1,1,1)).toBe(0)
 expect(psi('3dx2-y2',1,-1,0)).toBe(0)
 for(const k of ['3dxy','3dxz','3dyz'] as const)expect(psi(k,1,1,1)).toBeGreaterThan(0)
 expect(psi('3dxy',1,2,0)).toBe(-psi('3dxy',-1,2,0))
 expect(psi('piStar',0,2,3)).toBe(0)
})
const header='sample\nBOHR ORBITAL\n1 -1 -1 -1\n3 1 0 0\n3 0 1 0\n3 0 0 1\n1 1 0 0 0\n'
const raw=header+Array.from({length:27},(_,i)=>Math.floor(i/9)-1).join(' ')
it('xyz order, threshold and overall sign',()=>{
 const q={...initialOrb,kind:'cube' as const,field:'orbit' as const,level:.5}
 const f=fieldGrid(q,raw)
 expect([f.data[0],f.data[13],f.data[26],f.level,f.positive,f.negative]).toEqual([-1,0,1,.5,true,true])
 expect(fieldGrid({...q,flip:true},raw).data[0]).toBe(1)
 expect(fieldGrid({...q,flip:true,density:true},raw).data).toEqual(fieldGrid({...q,density:true},raw).data)
 expect(()=>cube(raw.replace('ORBITAL','DENSITY'),'density')).toThrow()
})
it.each([raw.replace('BOHR','unknown'),raw.replace('3 1','81 1'),raw.slice(0,-2),raw+' 1',raw.replace('1 -1','-1 -1'),raw.replace('3 1 0','3 1 1'),raw.replace('1 1 0','1 1 9'),raw.replace('1 1 0','1 NaN 0')])('reject invalid grids',s=>expect(()=>cube(s,'orbit')).toThrow())
it('constrains model changes',()=>{
 for(const orbEdit of [{hash:'abc'},{kind:'code'},{level:2},{plane:'oblique'},{script:'run'}])expect(chartRequest.safeParse({model:'orbital',orbEdit}).success).toBe(false)
})

it('resolves compact high-n density lobes without clipping and preserves ion scaling',()=>{
 const q={...initialOrb,kind:'7dxz' as const,density:true,level:.18}
 const a=fieldGrid({...q,nuclearCharge:1}),b=fieldGrid({...q,nuclearCharge:3})
 expect(b.edge).toBe(false)
 expect(b.positive).toBe(true)
 expect(b.step[0]!*3).toBeCloseTo(a.step[0]!,6)
 expect(b.max/a.max).toBeCloseTo(27,3)
 expect(b.step[0]!).toBeLessThan(.2)
})
