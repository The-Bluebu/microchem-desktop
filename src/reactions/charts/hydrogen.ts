// Normalized real tesseral basis, atomic units, no Condon–Shortley sign.
const factorial=(n:number):number=>n<2?1:n*factorial(n-1)
function basis(n:number,l:number,m:number){
 const b=Math.abs(m),p=n-l-1
 const scale=Math.sqrt((2/n)**3*factorial(p)/(2*n*factorial(n+l))*(2*l+1)/(4*Math.PI)*factorial(l-b)/factorial(l+b)*(b?2:1))
 const radial=(r:number)=>{
  const t=2*r/n,a=2*l+1
  let prev=0,v=1
  for(let j=1;j<=p;j++) [prev,v]=[v,((2*j-1+a-t)*v-(j-1+a)*prev)/j]
  return Math.exp(-t/2)*v
 }
 const value=(x:number,y:number,z:number)=>{
  const r2=x*x+y*y+z*z
  let re=1,im=0
  for(let j=1;j<=b;j++) {
   const k=2*j-1
   ;[re,im]=[k*(x*re-y*im),k*(x*im+y*re)]
  }
  let prev=0,v=m<0?im:re
  for(let j=b+1;j<=l;j++) [prev,v]=[v,((2*j-1)*z*v-(j+b-1)*r2*prev)/(j-b)]
  return scale*(2/n)**l*v*radial(Math.sqrt(r2))
 }
 const probability=(r:number)=>(2/n)**3*factorial(p)/(2*n*factorial(n+l))*(r*radial(r)*(2*r/n)**l)**2
 const nodes:number[]=[]
 const limit=2*n*n+3*n
 for(let j=1;j<=1024;j++){
  let a=(j-1)*limit/1024,h=j*limit/1024
  if(radial(a)===0||radial(a)*radial(h)>0)continue
  for(let i=0;i<45;i++){
   const mid=(a+h)/2
   if(radial(a)*radial(mid)<=0)h=mid
   else a=mid
  }
  nodes.push((a+h)/2)
 }
 return {n,l,m,value,probability,nodes,limit}
}
export const hydrogen=new Map<string,ReturnType<typeof basis>>()
for(let n=1;n<=8;n++)for(let l=0;l<n;l++)for(let m=-l;m<=l;m++){
 const suffix=[['s'],['py','pz','px'],['dxy','dyz','dz2','dxz','dx2-y2']][l]?.[m+l]??'spdfghik'[l]+(m===0?'0':(m>0?'c':'s')+Math.abs(m))
 hydrogen.set(n+suffix,basis(n,l,m))
}

export const ions=['H','He⁺','Li²⁺','Be³⁺','B⁴⁺','C⁵⁺','N⁶⁺','O⁷⁺','F⁸⁺','Ne⁹⁺'] as const
export function ionState(kind:string,Z=1){
 const state=hydrogen.get(kind)
 if(!state||!Number.isInteger(Z)||Z<1||Z>ions.length)throw Error('需要受支持的单电子体系')
 const amplitude=Z**1.5
 return {...state,ion:ions[Z-1]!,energy:-13.605693123*Z**2/state.n**2,
  limit:state.limit/Z,nodes:state.nodes.map(r=>r/Z),
  probability:(r:number)=>Z*state.probability(Z*r),
  value:(x:number,y:number,z:number)=>amplitude*state.value(Z*x,Z*y,Z*z)}
}
