import {z} from 'zod'
import {analyse} from './numeric'
export const modes={
 cal:['标准曲线','mmol/L','吸光度'],ir:['红外','cm⁻¹','吸光度'],trans:['红外','cm⁻¹','透过率 %'],
 nmr:['¹H NMR','ppm','相对信号'],ms:['质谱','m/z','相对强度'],uv:['紫外可见','nm','吸光度']
} as const
const mode=z.enum(['cal','ir','trans','nmr','ms','uv'])
type Mode=z.infer<typeof mode>
const val=z.number().finite().min(-1e9).max(1e9)
const pair=z.tuple([val,val])
export type Point=z.infer<typeof pair>
const safe=z.string().max(180).refine(t=>!/(?:[a-z]:[\\/]|\\\\|sk-[a-z0-9]{10}|[\r\n])/i.test(t))
const action=z.enum(['baseline','smooth'])
const ops=z.strictObject({residualOnly:z.boolean().optional(),unknown:val.optional(),steps:z.array(action).max(10),region:pair.optional()})
export const spectral=ops.extend({
 revision:z.literal(1),mode,points:z.array(pair).min(2).max(4000),
 source:z.enum(['合成教学样本','手动录入','本地文件','教师给定数据']),
 hash:z.string().regex(/^[a-f0-9]{64}$/).optional(),condition:safe,reference:safe,license:safe,
 omit:z.array(z.number().int().nonnegative()).max(500),
 marks:z.array(z.strictObject({x:val,smiles:z.string().max(180),hit:z.number().int().min(0).max(127),ids:z.array(z.number().int().positive()).max(32),source:z.enum(['人工','文献','计算']),reason:safe})).max(40)
})
export const spectrumEdit=ops.partial().extend({mode:mode.optional()})
export type Spectrum=z.infer<typeof spectral>
export const sample:Spectrum={revision:1,mode:'cal',points:[[0,.02],[1,.22],[2,.42],[3,.62],[4,.82]],unknown:.52,source:'合成教学样本',condition:'等权线性校准',reference:'本机合成',license:'教学示例',omit:[],steps:[],marks:[]}
export function fresh(mode:Mode,points:Point[],source:Spectrum['source'],hash?:string):Spectrum{
 return {revision:1,mode,points,source,hash,condition:'',reference:'',license:'',omit:[],steps:[],marks:[]}
}
function requireValue(v:unknown,msg:string):asserts v{if(!v)throw Error(msg)}
const scalar=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/
const num=(s:string)=>{requireValue(scalar.test(s.trim())&&Math.abs(+s)<=1e9,'需要两列有限数字，不支持缺失、公式或压缩编码');return +s}
export function parseReadings(raw:string,m:Mode):Point[]{
 requireValue(raw.length<=512000&&!raw.includes('\0'),'文件过大或编码不受支持')
 const lines=raw.replace(/\r?\n$/,'').split(/\r?\n/).map(s=>s.replace(/^ +| +$/g,''))
 let fx=1,fy=1,body=lines
 const meta=new Map<string,string>()
 if(lines[0]?.startsWith('##')){
  let start=-1
  for(const [i,line] of lines.entries()){
   if(start!==-1)break
   const match=/^##([^=]+)=(.*)$/.exec(line)
   requireValue(match,'JCAMP 头部无效')
   const k=match[1]!.trim().toUpperCase(),v=match[2]!.trim().toUpperCase()
   requireValue(!meta.has(k)&&!['BLOCKS','NTUPLES','XYDATA','PAGE','PEAK TABLE'].includes(k)&&v!=='LINK','拒绝重复、多块、压缩或不支持的 JCAMP 数据')
   meta.set(k,v)
   if(k==='XYPOINTS'){requireValue(v==='(XY..XY)','仅支持 XYPOINTS=(XY..XY)');start=i+1}
  }
  requireValue(start>0&&lines.at(-1)?.toUpperCase()==='##END='&&meta.has('JCAMP-DX')&&meta.has('NPOINTS'),'缺少 JCAMP-DX、点数或结束标志')
  const units:Record<Mode,string[][]>={cal:[['MMOL/L'],['ABSORBANCE']],uv:[['NM'],['ABSORBANCE']],ir:[['1/CM','CM-1'],['ABSORBANCE']],trans:[['1/CM','CM-1'],['%T','% TRANSMITTANCE']],nmr:[['PPM'],['ARBITRARY UNITS','RELATIVE INTENSITY']],ms:[['M/Z'],['RELATIVE INTENSITY','ARBITRARY UNITS']]}
  requireValue(units[m][0]!.includes(meta.get('XUNITS')??'')&&units[m][1]!.includes(meta.get('YUNITS')??''),'文件单位与所选谱种不符，透过率必须明确为百分数')
  fx=num(meta.get('XFACTOR')??'1');fy=num(meta.get('YFACTOR')??'1')
  requireValue(fx>0&&fy>0,'倍率须为正')
  body=lines.slice(start,-1)
 }else if(lines[0]===modes[m].slice(1).join(',')||lines[0]===modes[m].slice(1).join('\t')||/^[xX][,\t][yY]$/.test(lines[0]??''))body=lines.slice(1)
 if(meta.has('DATA TYPE')){
  const kind=meta.get('DATA TYPE')!
  requireValue((m==='ms'&&/MASS/.test(kind))||(m==='nmr'&&/NMR/.test(kind))||(['ir','trans'].includes(m)&&/INFRARED|^IR /.test(kind))||(m==='uv'&&/UV|ULTRAVIOLET/.test(kind)),'谱种声明不符')
 }
 if(meta.size&&meta.has('DELTAX'))requireValue(num(meta.get('DELTAX')!)!==0,'横轴步长不能为零')
 requireValue(body.length>=2&&body.length<=4000,'需要 2–4000 个数据点')
 const rows=body.map(line=>{
  const a=line.split(/[,\t]/)
  requireValue(a.length===2,'每行仅允许一对 XY，CSV 或 TSV，表头限 x,y 或对应单位')
  return pair.parse([num(a[0]!)*fx,num(a[1]!)*fy])
 })
 if(meta.size){
  requireValue(rows.length===num(meta.get('NPOINTS')!),'点数与声明不符')
  if(meta.has('FIRSTY')){
   const expected=num(meta.get('FIRSTY')!)
   requireValue(Math.abs(rows[0]![1]-expected)<=1e-9+Math.abs(expected)*1e-7,'首点强度与 FIRSTY 声明不符')
  }
  if(meta.has('DELTAX')){
   const step=num(meta.get('DELTAX')!)
   requireValue(rows.every(([x],i)=>!i||Math.abs(x-rows[i-1]![0]-step)<=1e-7*Math.abs(step)),'坐标步长与文件声明不符')
  }
  for(const [k,p] of [['FIRSTX',rows[0]!],['LASTX',rows.at(-1)!]] as const)if(meta.has(k))requireValue(Math.abs(num(meta.get(k)!)-p[0])<1e-7,'首末坐标与声明不符')
 }
 return rows
}
const numericPair=/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*[,，]\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi
const queryStart=/(?:反查|反算|查|未知(?:样品)?(?:吸光度)?|待测(?:样品)?(?:吸光度)?)\s*(?:为|是|[:：])?\s*(?=[+\-.\d])/
export function teacherUnknown(goal:string,value:number){
 const tail=goal.split(queryStart).at(-1)!
 requireValue(!tail.match(numericPair),'请仅给出一个待测吸光度，不要同时提供多个候选值。')
 const inputs=tail.match(/[-+]?\d*\.?\d+(?:e[+-]?\d+)?/gi)??[]
 requireValue(inputs.length===1&&Number(inputs[0])===value,'请单独给出一个待测吸光度，不使用标准点或推测值代替。')
}
export function teacherRows(goal:string):Point[]{
 const parts=goal.split(queryStart)
 requireValue(parts.length<3&&!parts[1]?.match(numericPair),'查询值与标准点混在一起，请把待测吸光度单独列出。')
 goal=parts[0]!
 requireValue(!/[=＠@]|(?:NaN|Infinity|N\/A|缺失)/i.test(goal),'请提供无缺失的纯数值点对')
 const rows=goal.match(numericPair)??[]
 requireValue(!goal.replace(numericPair,'').match(/\d\s*[,，](?!\s*[\u4e00-\u9fff])|(?:^|[;；\n])\s*[,，]\s*\d|(?:^|[;；\n])\s*[-+]?\d*\.?\d+\s*[,，]/),'请核对缺失的读数')
 requireValue(rows.length>=2&&!/\d\s*[,，]\s*\d+(?:\.\d+)?\s*[,，]\s*\d/.test(goal),'请把原始点按 x,y 每行一对列出，或本地导入。缺少数据不能推测光谱。')
 return parseReadings(rows.map(s=>s.replace('，',',')).join('\n'),'cal')
}
export function calculate(input:Spectrum){
 const q=spectral.parse(input),m=q.mode
 requireValue(!q.residualOnly||m==='cal','只有标准曲线可显示拟合残差')
 requireValue(q.points.every(([x,y])=>(m==='nmr'||x>=0)&&(m!=='trans'||y>=0&&y<=100)&&(m!=='ms'||y>=0)),'请核对坐标、强度和透过率范围')
 const points=q.points.map(([x,y],i)=>({x,y,i}))
 const sorted=[...points].sort((a,b)=>a.x-b.x)
 const low=sorted[0]!.x,high=sorted.at(-1)!.x
 const warning:string[]=[]
 if(m==='cal'){
  requireValue(!q.steps.length&&!q.region,'校准不做谱线处理')
  requireValue(q.omit.every(i=>i<points.length),'排除点不存在')
  const used=points.filter(a=>!q.omit.includes(a.i)),n=used.length
  requireValue(n>=3,'至少三个有效标准点才能检查残差')
  const mean=(a:number[])=>a.reduce((s,v)=>s+v,0)/n
  const X=mean(used.map(a=>a.x)),Y=mean(used.map(a=>a.y))
  const xx=used.reduce((s,a)=>s+(a.x-X)**2,0)
  requireValue(xx>1e-24*Math.max(1,X*X),'浓度相同或过于接近，无法拟合')
  const slope=used.reduce((s,a)=>s+(a.x-X)*(a.y-Y),0)/xx
  const intercept=Y-X*slope
  requireValue(Math.abs(slope)>1e-12,'响应近似恒定，不能可靠反算')
  const tolerance=32*Number.EPSILON*Math.max(...used.map(a=>Math.abs(a.y)))
  const residual=points.map(a=>{const delta=a.y-(intercept+slope*a.x);return Math.abs(delta)<=tolerance?0:delta})
  const rss=used.reduce((s,a)=>s+residual[a.i]!**2,0),sd=Math.sqrt(rss/(n-2))
  const r2=1-rss/used.reduce((s,a)=>s+(a.y-Y)**2,0)
  const from=Math.min(...used.map(a=>a.x)),to=Math.max(...used.map(a=>a.x))
  const estimate=q.unknown===undefined?undefined:(q.unknown-intercept)/slope
  if(estimate!==undefined&&estimate<0)warning.push('反算为负，不能解释为物理浓度')
  if(estimate!==undefined&&(estimate<from-1e-10||estimate>to+1e-10))warning.push('超出校准范围，外推仅供参考')
  if(!used.some(a=>a.x===0))warning.push('未含零浓度空白，不强制过原点')
  if(slope<0||r2<.99||used.some(a=>a.y>=2)||used.some(a=>a.x!==to&&a.y===used.find(b=>b.x===to)?.y))warning.push('检查非线性、响应平台或仪器饱和，未自动删除数据')
  return {sorted,warning,peaks:[] as number[],fit:{n,slope,intercept,r2,sd,estimate,from,to,residual}}
 }
 requireValue(!q.omit.length&&q.unknown===undefined,'谱图不能使用标准曲线参数')
 const direction=Math.sign(points[1]!.x-points[0]!.x)
 requireValue(direction&&points.every((p,i)=>!i||direction*(p.x-points[i-1]!.x)>0),'谱轴必须严格单调，不允许重复点')
 requireValue(!q.steps.length||m!=='ms'&&m!=='trans','棒谱和百分透过率保留原始信号')
 for(const step of q.steps){
  const a=sorted[0]!,b=sorted.at(-1)!
  const previous=sorted.map(p=>p.y)
  if(step==='baseline'){
   const l=a.y,r=b.y
   for(const p of sorted)p.y-=l+(r-l)*(p.x-low)/(high-low)
  }else{
   requireValue(sorted.length>=3&&sorted.every((p,i)=>!i||Math.abs(p.x-sorted[i-1]!.x-(high-low)/(sorted.length-1))<1e-7*(high-low)/(sorted.length-1)),'三点平均要求等间隔采样')
   for(let i=1;i<sorted.length-1;i++)sorted[i]!.y=(previous[i-1]!+previous[i]!+previous[i+1]!)/3
  }
 }
 const peaks=sorted.filter(({y},i)=>m==='ms'?y>0:i>0&&i<sorted.length-1&&(m==='trans'?y<sorted[i-1]!.y&&y<sorted[i+1]!.y:y>sorted[i-1]!.y&&y>sorted[i+1]!.y)).map(p=>p.x)
 if(q.marks.some(a=>!peaks.includes(a.x)))warning.push('部分已归属位置在当前处理后不再是峰，原记录仍保留。')
 const [l,r]=q.region??[low,high]
 const inRange=sorted.filter(p=>p.x>=l&&p.x<=r)
 requireValue(l>=low&&r<=high&&l<r&&(m!=='ms'||inRange.length>0),'请在采样范围内选择有效积分区间')
 if(m!=='ms'){
  const boundary=(x:number)=>{
   const i=sorted.findIndex(p=>p.x>=x),b=sorted[i]!
   if(b.x===x)return b
   const a=sorted[i-1]!
   return {i:-1,x,y:a.y+(b.y-a.y)*((x-a.x)/(b.x-a.x))}
  }
  if(inRange[0]?.x!==l)inRange.unshift(boundary(l))
  if(inRange.at(-1)?.x!==r)inRange.push(boundary(r))
 }
 const area=m==='ms'?inRange.reduce((s,p)=>s+p.y,0):analyse(inRange.map(p=>({x:p.x,values:[m==='trans'?100-p.y:p.y]})),0,undefined,0).area
 return {sorted,warning,peaks,area,start:inRange[0]!.x,end:inRange.at(-1)!.x}
}
export const fmt=(x:number)=>String(+x.toPrecision(6))
export function report(q:Spectrum){
 const d=calculate(q),f=d.fit
 return q.source+' · '+modes[q.mode].join(' / ')+' · '+q.points.length+' 点。'+(f?
 (q.residualOnly?'仅显示残差图 · ':'')+'等权最小二乘 n='+f.n+'，范围 '+f.from+'–'+f.to+' mmol/L，斜率 '+fmt(f.slope)+' L/mmol，截距 '+fmt(f.intercept)+'，R² '+fmt(f.r2)+'，残差标准差 '+fmt(f.sd)+(f.estimate===undefined?'':'，反算 '+fmt(f.estimate)+' mmol/L'):
 '峰位 '+(d.peaks.slice(0,15).join('、')||'未检出')+'；'+d.start+'–'+d.end+' '+(q.mode==='ms'?'棒强度之和':'梯形积分')+' '+fmt(d.area!))+'。'+d.warning.join('。')
}