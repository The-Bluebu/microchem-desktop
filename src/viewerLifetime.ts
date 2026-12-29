import type {GLViewer} from '3dmol'

// 3Dmol binds fresh functions to global targets in its synchronous constructor.
// clear() frees scene contents, but cannot remove those bound functions.
const registrations=new WeakMap<GLViewer,()=>void>()
export function createScopedViewer(create:()=>GLViewer):GLViewer{
 const cleanups:(()=>void)[]=[]
 const restore:(()=>void)[]=[]
 function watch(target:EventTarget,types:string[]){
  const original=target.addEventListener
  const descriptor=Object.getOwnPropertyDescriptor(target,'addEventListener')
  const track:EventTarget['addEventListener']=function(this:EventTarget,type,listener,options){
   original.call(this,type,listener,options)
   if(this===target&&types.includes(type)&&listener){
    cleanups.push(()=>target.removeEventListener(type,listener,options))
   }
  }
  Object.defineProperty(target,'addEventListener',{configurable:true,writable:true,value:track})
  restore.push(()=>{
   if(descriptor)Object.defineProperty(target,'addEventListener',descriptor)
   else Reflect.deleteProperty(target,'addEventListener')
  })
 }
 const release=()=>{for(const off of cleanups.splice(0))off()}
 try{
  watch(window,['resize'])
  watch(document.body,['mouseup','touchend'])
  const viewer=create()
  registrations.set(viewer,release)
  return viewer
 }catch(e){
  release()
  throw e
 }finally{
  for(const reset of restore.reverse())reset()
 }
}
export function releaseViewer(viewer?:GLViewer){
 if(!viewer)return
 const release=registrations.get(viewer)
 if(!release)return
 registrations.delete(viewer)
 release()
 // Some versions use a shared offscreen GL context. Never lose it globally.
 const internal=viewer as unknown as {divwatcher?:ResizeObserver;intwatcher?:IntersectionObserver}
 internal.divwatcher?.disconnect()
 internal.intwatcher?.disconnect()
 viewer.stopAnimate?.()
 viewer.spin?.(false)
 viewer.setViewChangeCallback?.(null)
 viewer.clear()
}
