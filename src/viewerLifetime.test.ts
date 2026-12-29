import {expect,it,vi} from 'vitest'
import type {GLViewer} from '3dmol'
import {createScopedViewer,releaseViewer} from './viewerLifetime'

it('releases only the owning viewer, even after a failed mount',()=>{
 const original=window.addEventListener
 const other=vi.fn(),first=vi.fn(),second=vi.fn(),observer=vi.fn()
 window.addEventListener('resize',other)
 const mount=(callback:()=>void)=>createScopedViewer(()=>{
  window.addEventListener('resize',callback)
  document.body.addEventListener('mouseup',callback)
  return {clear:vi.fn(),intwatcher:{disconnect:observer}} as unknown as GLViewer
 })
 try{
  const a=mount(first),b=mount(second)
  expect(()=>createScopedViewer(()=>{window.addEventListener('resize',first);throw Error('setup')})).toThrow('setup')
  expect(window.addEventListener).toBe(original)
  releaseViewer(a)
  releaseViewer(a)
  window.dispatchEvent(new Event('resize'))
  document.body.dispatchEvent(new Event('mouseup'))
  expect(first).not.toHaveBeenCalled()
  expect(second).toHaveBeenCalledTimes(2)
  expect(other).toHaveBeenCalledTimes(1)
  expect(observer).toHaveBeenCalledTimes(1)
  releaseViewer(b)
 }finally{window.removeEventListener('resize',other)}
})
