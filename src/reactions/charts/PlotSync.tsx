import {useContext,useLayoutEffect} from 'react'
import {PlotBaseline} from './plotBaseline'
import type {Spec} from './plots'

export function PlotSync({spec,save,ready=true}:{spec:Spec;save:(value:Spec)=>void;ready?:boolean}){
 const previous=useContext(PlotBaseline)
 useLayoutEffect(()=>{
  if(!previous)return
  const key=JSON.stringify(spec)
  if(previous.current===undefined){previous.current=key;return}
  if(!ready||previous.current===key)return
  previous.current=key
  save(spec)
 },[spec,save,ready,previous])
 return null
}
