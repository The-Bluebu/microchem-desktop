import { describe,expect,it,vi } from 'vitest'
import { bounds,distance,dot } from './geometry'
import { generatePacking,packingContacts } from './packing'
import { createTangentRenderer,packingBasis,sphereRayHit,sphereUniforms,tangentContactPoint } from './tangentRenderer'
import { applyAction,initialModelState } from './modelActions'
import { reasoningLessons } from './lessons'

describe('actual tangent shader input and scientific invariants',()=>{
 it.each(['SC','BCC','FCC','HCP'] as const)('%s uses unchanged world center and radius for every supported layer count',kind=>{
  for(const count of [1,2,3]){
   const spheres=generatePacking(kind,count,1);const data=sphereUniforms(spheres)
   spheres.forEach((s,i)=>{expect(data[i*4+3]).toBe(s.radius);s.center.forEach((x,j)=>expect(data[i*4+j]).toBeCloseTo(x,6));expect(s.radius).toBeGreaterThan(0)})
   spheres.forEach((a,i)=>spheres.slice(i+1).forEach(b=>expect(distance(a.center,b.center)).toBeGreaterThanOrEqual(a.radius+b.radius-1e-7)))
   packingContacts(spheres).forEach(([a,b])=>{expect(distance(a.center,b.center)).toBeCloseTo(a.radius+b.radius,10);const touch=tangentContactPoint(a,b);expect(distance(touch,a.center)).toBeCloseTo(a.radius,10);expect(distance(touch,b.center)).toBeCloseTo(b.radius,10)})
  }
 })
 it.each([['SC',6],['BCC',8],['FCC',12],['HCP',12]] as const)('%s representative internal coordination remains %i', (kind,cn)=>{
  const spheres=generatePacking(kind,5,2);const center=spheres.filter(s=>s.index===2).sort((a,b)=>Math.hypot(a.center[0],a.center[1])-Math.hypot(b.center[0],b.center[1]))[0]!
  expect(packingContacts(spheres).filter(([a,b])=>a===center||b===center)).toHaveLength(cn)
 })
 it('B ball falls into three A-ball hollows; FCC ABC and HCP ABA preserve height and offset',()=>{
  for(const kind of ['FCC','HCP'] as const){
   const spheres=generatePacking(kind,3,1);const ball=spheres.find(s=>s.index===1&&Math.abs(s.center[0]-1)<1e-7&&Math.abs(s.center[1]-Math.sqrt(3)/3)<1e-7)!
   const lower=spheres.filter(s=>s.index===0&&Math.abs(distance(s.center,ball.center)-2)<1e-7)
   expect(lower).toHaveLength(3);expect(ball.center[2]).toBeCloseTo(Math.sqrt(8/3),12)
   for(let i=0;i<3;i++)expect(distance(lower[i]!.center,lower[(i+1)%3]!.center)).toBeCloseTo(2,12)
   const a=spheres.filter(s=>s.index===0).map(s=>s.center.slice(0,2));const c=spheres.filter(s=>s.index===2).map(s=>s.center.slice(0,2));if(kind==='HCP')expect(c).toEqual(a);else expect(c).not.toEqual(a)
  }
 })
 it('unit sphere rays reach exact surface and miss the gap, without a screen-radius surrogate',()=>{
  const s=generatePacking('SC',1,1).find(s=>s.id==='sphere-0')!
  expect(sphereRayHit([0,0,10],[0,0,-1],s)).toBe(9)
  expect(sphereRayHit([1,0,10],[0,0,-1],s)).toBe(10)
  expect(sphereRayHit([1.00001,0,10],[0,0,-1],s)).toBeNull()
 })
 it('camera changes only a projection basis, never structural data',()=>{
  const spheres=generatePacking('FCC',3,1);const original=JSON.stringify(spheres)
  for(const [yaw,pitch] of [[-20,55],[0,90],[45,0],[180,-50]]){const basis=packingBasis(yaw!,pitch!);expect(dot(basis.right,basis.up)).toBeCloseTo(0,12);expect(dot(basis.up,basis.sight)).toBeCloseTo(0,12);expect(dot(basis.sight,basis.sight)).toBeCloseTo(1,12)}
  expect(JSON.stringify(spheres)).toBe(original)
 })
 it('existing FCC course action replay is A → AB → ABC with stable geometry',()=>{
  const lesson=reasoningLessons.find(l=>l.id==='lesson-fcc-packing')!;let state=initialModelState
  lesson.steps.forEach((step,i)=>{for(const action of step.modelActions)state=applyAction(state,action);expect(state.layers.map(l=>l.layer).join('')).toBe(['A','AB','ABC','ABC'][i]);expect(generatePacking('FCC',state.layers.length,1).find(s=>s.id==='sphere-0')!.center).toEqual([0,0,0])})
 })
 it('actual WebGL uniform upload uses the model radius; cleanup deletes resources idempotently',()=>{
  let uploaded:Float32Array|undefined
  const gl={VERTEX_SHADER:1,FRAGMENT_SHADER:2,COMPILE_STATUS:3,LINK_STATUS:4,ARRAY_BUFFER:5,STATIC_DRAW:6,FLOAT:7,TRIANGLES:8,NO_ERROR:0,SCISSOR_TEST:9,COLOR_BUFFER_BIT:10,enable:vi.fn(),disable:vi.fn(),clear:vi.fn(),clearColor:vi.fn(),scissor:vi.fn(),
   createShader:vi.fn(()=>({})),shaderSource:vi.fn(),compileShader:vi.fn(),getShaderParameter:vi.fn(()=>true),createProgram:vi.fn(()=>({})),createBuffer:vi.fn(()=>({})),attachShader:vi.fn(),linkProgram:vi.fn(),getProgramParameter:vi.fn(()=>true),useProgram:vi.fn(),bindBuffer:vi.fn(),bufferData:vi.fn(),getAttribLocation:vi.fn(()=>0),enableVertexAttribArray:vi.fn(),vertexAttribPointer:vi.fn(),getUniformLocation:vi.fn((_p:unknown,n:string)=>n),uniform3fv:vi.fn(),uniform4fv:vi.fn((_l:unknown,d:Float32Array)=>{uploaded=d}),uniform2f:vi.fn(),uniform1i:vi.fn(),uniform1f:vi.fn(),viewport:vi.fn(),drawArrays:vi.fn(),getError:vi.fn(()=>0),isContextLost:vi.fn(()=>false),deleteShader:vi.fn(),deleteProgram:vi.fn(),deleteBuffer:vi.fn(),getExtension:vi.fn(()=>({loseContext:vi.fn()}))}
  const canvas=document.createElement('canvas');vi.spyOn(canvas,'getContext').mockReturnValue(gl as unknown as WebGLRenderingContext);vi.spyOn(canvas,'getBoundingClientRect').mockReturnValue({width:420,height:310} as DOMRect)
  const spheres=generatePacking('FCC',2,1);const renderer=createTangentRenderer(canvas);const bb=bounds(spheres.map(s=>s.center),1)
  renderer.draw({spheres,basis:packingBasis(-20,55),center:bb.center,scale:30,transparent:false,perspective:false,representative:null,hollows:[]})
  expect(uploaded).toEqual(sphereUniforms(spheres));expect(JSON.parse(canvas.dataset.uploadedSpheres!)[0].radius).toBe(1)
  renderer.dispose();renderer.dispose();expect(gl.deleteShader).toHaveBeenCalledTimes(2);expect(gl.deleteProgram).toHaveBeenCalledTimes(1);expect(gl.deleteBuffer).toHaveBeenCalledTimes(1)
 })
})
