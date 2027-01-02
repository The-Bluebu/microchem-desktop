type Fn=(x:number)=>number
const funcs:Record<string,Fn>={sin:Math.sin,cos:Math.cos,exp:Math.exp,ln:Math.log,sqrt:Math.sqrt,abs:Math.abs,log10:Math.log10}
export function compile(source:string):Fn{
 const tokens=source.match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[a-z][a-z0-9]*|\S/g)??[]
 let i=0
 function fail():never{throw Error('仅支持 x、数字、括号、四则、^ 和列出的函数')}
 if(source.length>200||tokens.length>100)fail()
 function parse(min=0,depth=0):Fn{
  if(depth>16)fail()
  const t=tokens[i++]!
  let f:Fn
  if(t==='x')f=x=>x
  else if(Number.isFinite(Number(t)))f=()=>Number(t)
  else if(t==='-'){const g=parse(3,depth+1);f=x=>-g(x)}
  else if(t==='('||Object.hasOwn(funcs,t)){
   if(t!=='('&&tokens[i++]!=='(')fail()
   const g=parse(0,depth+1)
   if(tokens[i++]!==')')fail()
   f=t==='('?g:x=>funcs[t]!(g(x))
  }else return fail()
  while(i<tokens.length){
   const op=tokens[i]!,p=op==='^'?3:op==='*'||op==='/'?2:op==='+'||op==='-'?1:0
   if(!p||p<min)break
   i++
   const a:Fn=f,b=parse(op==='^'?p:p+1,depth+1)
   f=x=>{const l=a(x),r=b(x);if(!Number.isFinite(l)||!Number.isFinite(r))return NaN
    return op==='+'?l+r:op==='-'?l-r:op==='*'?l*r:op==='/'?l/r:l**r}
  }
  return f
 }
 const result=parse()
 if(i!==tokens.length)fail()
 return result
}
export function bisect(f:Fn,a:number,b:number){
 let lo=f(a),hi=f(b),x=a,residual=Infinity
 for(let iterations=0;iterations<80;iterations++){
  x=lo===0?a:hi===0?b:(a+b)/2
  const y=f(x)
  residual=Math.abs(y)
  if(![lo,hi,y].every(Number.isFinite)||lo*hi>0)return {x,residual,iterations,error:'区间不连续或没有异号包围'}
  if(residual<1e-11)return {x,residual,iterations}
  if(y*lo>0){lo=y;a=x}else{hi=y;b=x}
 }
 return {x,residual,iterations:80,error:'残差未收敛'}
}
export function sample(a:number,b:number,n:number,f:(x:number)=>number[]){
 if(!Number.isInteger(n)||n<2||n>10000||!(a<b)||!Number.isFinite(b-a))throw Error('请检查区间与采样数（2–10000）')
 const end=performance.now()+1500
 return Array.from({length:n},(_,i)=>{
  if(performance.now()>end)throw Error('计算超时，请降低采样数')
  const x=a+(b-a)*i/(n-1)
  return {x,values:f(x)}
 })
}
export function litres(value:number,unit:'mL'|'L'){return unit==='mL'?value/1000:value}
export type Row={x:number;values:number[]}
export function analyse(rows:Row[],j:number,k:number|undefined,index:number,difference?:Fn){
 const v=(i:number)=>rows[i]?.values[j]??NaN
 const cross:number[]=[],extrema:number[]=[]
 let area=0,coarse=0,gap=false
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1]!,b=rows[i]!,dy=v(i)-v(i-1)
  if(!Number.isFinite(dy)){gap=true;continue}
  const strip=(v(i)+v(i-1))*(b.x-a.x)/2
  area+=strip
  if(i%2===0)coarse+=(v(i)+v(i-2))*(b.x-rows[i-2]!.x)/2
  else if(i===rows.length-1)coarse+=strip
  if(dy*(v(i+1)-v(i))<0)extrema.push(b.x)
  if(k!==undefined){
   const l=v(i-1)-a.values[k]!,r=v(i)-b.values[k]!
   // Confirm a possible tangency against the function, never infer it from a table.
   if(difference&&i>1&&l*r>0){
    const prev=rows[i-2]!,p=v(i-2)-prev.values[k]!
    if(p*l>0&&Math.abs(l)<=Math.min(Math.abs(p),Math.abs(r))&&Number.isFinite(p+r)){
     const h=a.x-prev.x,d=b.x-a.x,left=(l-p)/h,right=(r-l)/d
     const curvature=(right-left)/(h+d)
     const x=a.x-(left+curvature*h)/(2*curvature)
     if(x>=a.x-h/2&&x<=a.x+d/2&&Math.abs(difference(x))<=1e-12*Math.max(Math.abs(p),Math.abs(r))&&Math.abs(x-(cross.at(-1)??-Infinity))>1e-12)cross.push(x)
    }
   }
   if(l*r<0||l===0&&r!==0||i===rows.length-1&&r===0&&l!==0){
    const root=bisect(t=>difference?difference(a.x+(b.x-a.x)*t):l+(r-l)*t,0,1)
    if(!root.error)cross.push(a.x+(b.x-a.x)*root.x)
   }
  }
 }
 function localSlope(){
  const h=rows[index]!.x-rows[index-1]!.x,k=rows[index+1]!.x-rows[index]!.x
  return (k*(v(index)-v(index-1))/h+h*(v(index+1)-v(index))/k)/(h+k)
 }
 const slope=index>0&&index<rows.length-1&&Number.isFinite(v(index))?localSlope():NaN
 return {area:gap?NaN:area,error:gap||rows.length<3?NaN:Math.abs(area-coarse),cross,extrema,slope}
}
