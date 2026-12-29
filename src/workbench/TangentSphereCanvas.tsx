import { useEffect, useRef, useState } from 'react'
import { createTangentRenderer, type TangentFrame } from './tangentRenderer'

export function TangentSphereCanvas({ frame, label, events, onZoom }: { frame: TangentFrame; label: string; events: React.HTMLAttributes<HTMLCanvasElement>; onZoom: (factor:number)=>void }) {
  const canvas = useRef<HTMLCanvasElement>(null); const latest = useRef(frame); latest.current = frame
  const renderer = useRef<ReturnType<typeof createTangentRenderer> | null>(null); const [error,setError]=useState('')
  const zoom=useRef(onZoom);zoom.current=onZoom
  useEffect(() => {
    const node=canvas.current!; let request=0; let visible=true
    const draw=()=>{request=0;if(!visible || document.hidden)return;try{renderer.current?.draw(latest.current)}catch(e){setError(String(e));renderer.current?.dispose();renderer.current=null}}
    const schedule=()=>{if(!request)request=requestAnimationFrame(draw)}
    try{renderer.current=createTangentRenderer(node)}catch(e){setError(String(e))}
    const resize=new ResizeObserver(schedule);resize.observe(node)
    const intersection=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??true;if(visible)schedule()});intersection.observe(node)
    const visibility=()=>{if(!document.hidden)schedule()};document.addEventListener('visibilitychange',visibility)
    const lost=(e:Event)=>{e.preventDefault();setError(previous=>previous||'WebGL 上下文已丢失，请切换简洁示意后再返回实体相切。')}
    node.addEventListener('webglcontextlost',lost);schedule()
    const wheel=(e:WheelEvent)=>{e.preventDefault();zoom.current(e.deltaY>0?.9:1.1)};node.addEventListener('wheel',wheel,{passive:false})
    return()=>{cancelAnimationFrame(request);resize.disconnect();intersection.disconnect();document.removeEventListener('visibilitychange',visibility);node.removeEventListener('webglcontextlost',lost);node.removeEventListener('wheel',wheel);renderer.current?.dispose();renderer.current=null}
  },[])
  useEffect(()=>{try{renderer.current?.draw(frame)}catch(e){setError(String(e));renderer.current?.dispose();renderer.current=null}},[frame])
  return <>{error&&<p className="model-observation" role="alert">{error} · 请使用上方“简洁示意”。</p>}<canvas ref={canvas} className="reasoning-model tangent-canvas" data-surface="analytic-world-sphere" role="img" aria-label={label} {...events}/></>
}
