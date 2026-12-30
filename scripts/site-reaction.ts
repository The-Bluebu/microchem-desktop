// Rebuild from the repository root with the esbuild shipped with Vite:
// node scripts/build-site-reaction.cjs
import {authoredScene} from '../src/reactions/data/custom'
import {createSimulationSampler} from '../src/reactions/simulation/model'
import {drawSimulation} from '../src/reactions/simulation/drawing'
import {SimulationTimeline} from '../src/reactions/simulation/timeline'
export {SimulationTimeline}
const scene=authoredScene('2 MnO4^-(aq) + 5 H2O2(aq) + 6 H^+(aq) → 2 Mn^2+(aq) + 5 O2(g) + 8 H2O(l)','酸性条件下高锰酸根与过氧化氢','rx-net-de683ade08921bb5c8758cd949cb6845d5f79c98511e3ef56e07a4e62579c946')
export const sample=createSimulationSampler(scene,{first:4/3,second:3.333333333333333,equilibriumK:10,volume:1})
export function draw(canvas:HTMLCanvasElement,progress:number,layer:number,reduced:boolean,selected?:string) {
 const state=sample(progress)
 const hits=drawSimulation(canvas,scene,state,{macro:layer!==2,micro:layer!==1,selected,labels:true,contrast:false,reduced,zoom:1,panX:0,panY:0})
 return {hits,amounts:state.amounts,extent:state.extent}
}
