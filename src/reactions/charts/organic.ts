import {z} from 'zod'
import {apiRequest} from '../../chemistry/http'

import {features as groups,filters,catalogue,type Selection,type Profile} from './isomers'
export {groups}
export const organic=z.strictObject({
 revision:z.literal(1),filters:filters.optional(),ratio:z.array(z.number().int().positive().max(100)).min(1).max(32).optional(),product:z.string().regex(/^[A-Za-z0-9=#()]+$/).max(60).optional(),candidate:z.string().max(100).optional(),compare:z.number().int().min(0).max(899).optional(),mode:z.enum(['formula','structure','addition','rxn','paths']),
 text:z.string().min(1).max(24000),constraints:z.partialRecord(z.enum(groups),z.number().int().min(0).max(32)),
 index:z.number().int().min(0).max(127),hit:z.number().int().min(-1).max(127),
 frame:z.number().int().min(0).max(3)
})
export const orgEdit=organic.omit({revision:true,candidate:true}).partial().extend({
 mode:z.enum(['formula','structure','addition']).optional(),
 text:z.string().min(1).max(180).regex(/^[A-Za-z0-9@+#=()/\\[\]-]+$/).optional()
})
export type Organic=z.infer<typeof organic>
export const startOrg:Organic={revision:1,mode:'structure',text:'CC(=O)OCC',constraints:{},index:0,hit:0,frame:0}
export type OrganicResult={
 sites?:{image:string;count:number;ids:number[]}[];catalog?:Selection;profile?:Profile;problem?:string;summary:string;formula:string;smiles:string;image:string
 rows:{smiles:string;keep:boolean;reason:string}[]
 hits:{name:string;ids:number[];image:string;rule:string}[]
 equivalent:number[][];unknown:number;stereo:{smiles:string;label:string;ez:string;rs:string;mirror:string;meso:boolean;image:string;centers:number[]}[]
 frames:{sdf:string;method:string;energy:number;rms:number}[]
 reaction?:{before:string;after:string;changes:string[];limit:string}
}
export async function inferOrganic(input:Organic,signal:AbortSignal):Promise<OrganicResult>{
 const q=organic.parse(input)
 const {mode,text,index}=q
 if(mode==='formula'){
  const catalog=await catalogue(q,signal)
  const kept=catalog.rows.filter(x=>x.keep)
  const chosen=q.candidate?kept.find(x=>x.smiles===q.candidate):kept[index]
  const base={catalog,summary:catalog.summary,rows:catalog.rows}
  if(!chosen)return {...base,formula:text,smiles:'',hits:[],frames:[],stereo:[],image:'',equivalent:[],unknown:0} as OrganicResult
  try{return {...await inferOrganic({...startOrg,text:chosen.smiles},signal),...base}}
  catch(e){signal.throwIfAborted();return {...base,summary:base.summary+' · '+(e as Error).message,formula:text,smiles:'',hits:[],frames:[],stereo:[],image:'',equivalent:[],unknown:0} as OrganicResult}
 }
 const data=await apiRequest<OrganicResult>('/api/chem/organic',{method:'POST',signal,body:JSON.stringify({mode,text,constraints:{},index,hit:0,frames:true})})
 if(data.problem)throw Error(data.problem)
 return data
}
export function orgSummary(r:OrganicResult){
 if(r.reaction)return [r.reaction.before,r.reaction.after,...r.reaction.changes,r.reaction.limit].join(' · ')
 const remaining=r.rows.filter(x=>x.keep).map(x=>x.smiles)
 return [r.summary,r.catalog?.titles.join('；'),r.profile&&JSON.stringify(r.profile.route),remaining.length?'保留 '+remaining.slice(0,10).join('、')+(remaining.length>10?' 等':''):'',r.smiles?'查看 '+r.smiles+' · 分子式 '+r.formula+' · '+r.hits.map(x=>x.name+' '+x.ids.join('/')).join('、')+' · 未指定立体位点 '+r.unknown+' · 可比构象 '+r.frames.length+' · 立体标记 '+(r.stereo.map(x=>x.label).filter(Boolean).join('、')||'无'):'','仅限指定查询范围，不能推出唯一产物'].filter(Boolean).join('。')
}
export const diagramUrl=(encoded:string)=>'data:image/svg+xml;base64,'+btoa(atob(encoded).replaceAll('#FF7F7F','#B5E2D2').replaceAll('#000000','#193430').replaceAll('#FF0000','#B13D32').replaceAll('#0000FF','#375EAC'))
