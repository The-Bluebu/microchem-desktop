import {parseFormula} from '../reactions/core'
import type {Resource,Hit} from './contracts'

const rows=['H He','Li Be B C N O F Ne','Na Mg Al Si P S Cl Ar',
 'K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr','Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe',
 'Cs Ba - Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn','Fr Ra - Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og']
const numbers='零 一 二 三 四 五 六 七 八 九 十 十一 十二 十三 十四 十五 十六 十七 十八'.split(' ')
const num=(s:string)=>Number(s)||numbers.indexOf(s)
export function coordinates(q:string){
 const symbols:string[]=[]
 for(const m of q.normalize('NFKC').matchAll(/第\s*([一二三四五六七1-7])\s*周期\s*第?\s*([一二三四五六七八九十\d]+|[IV]+[AB])\s*族/g)){
  const label=m[2]!,ord=['','I','II','III','IV','V','VI','VII'].indexOf(label.slice(0,-1))
  const g=ord>0&&/[AB]$/.test(label)?ord+(label.endsWith('A')?ord>2?10:0:ord<=2?10:0):num(label)
  const row=rows[num(m[1]!)-1]?.trim().split(/ +/)
  if(!row||g<1||g>18)return []
  const slot=g-19+row.length
  if((row.length===2&&g!==1&&g!==18)||(row.length===8&&g>2&&g<13))return []
  const element=row[row.length<18&&g<=2?g-1:slot]
  if(!element||element==='-')return []
  symbols.push(element)
 }
 return symbols
}

function composition(formula:string){
 try{
  const {atoms,charge}=parseFormula(formula)
  if(!charge)return Object.entries(atoms).sort(([a],[b])=>a.localeCompare(b))
 }catch{ /* Unsupported notation must not acquire an identity. */ }
}

function stacking(q:string){
 const m=q.match(/([一二三四五六七八九十0-9]+)(?:个[^，。]{0,6}双)?层/)
 if(!m||!(/六方/.test(q)||/双层/.test(q)&&/周期/.test(q)))return
 const n=num(m[1]!)
 if(n>0&&n<=100)return String(n)+(/六方/.test(q)?'H':'')
}

export function scienceScope(q:string){
 if(q.length>512||/不要|排除|不是|对比|比较|反应|方程式|[→⇌]/.test(q))return
 const elements=coordinates(q)
 const source=/结构目录|结构资料库|COD\s*[0-9]{5,}/i.test(q)?'catalog:':/晶体工作台|原生晶胞/.test(q)?'structure:':''
 const tokens=q.normalize('NFKC').match(/[A-Za-z0-9()=≡#−–—+.-]+/g)??[]
 const bonds=tokens.filter(t=>/^[A-Z]/.test(t)&&/[=≡#−–—()-]/.test(t))
 const token=bonds[0]
 const counts=token&&tokens.length===1&&bonds.length===1&&!/[+−-]$|--|[a-z]{2}|^\d/.test(token)&&!/[⁺⁻]/.test(q)
    ?composition(token.replace(/[=≡#−–—-]/g,'')):undefined
 if(!source&&!stacking(q)&&!elements.length&&(!counts||!counts.some(([e])=>e==='C')||!counts.some(([e])=>e==='H')))return
 const cod=q.match(/COD\s*([0-9]{5,})/i)?.[1]
 const poly=counts?'':stacking(q)??(source?q.match(/(?:^|[^A-Za-z0-9])(\d+[HCR])(?![a-z0-9])/i)?.[1]:'')
 const single=q.match(/([一-龥])单质/)?.[1]
 const binary=elements.length===2&&/1\s*[:∶比]\s*1|一比一/.test(q)
 return (r:Resource)=>{
  if(!['crystal','molecule'].includes(r.kind)||!r.id.startsWith(source))return false
  if(cod&&!r.aliases.includes(cod)&&!r.id.endsWith('-'+cod))return false
  if(poly&&![r.title,...r.aliases].some(s=>new RegExp('(?:^|[^0-9])'+poly+(/\d$/.test(poly)?'[HCR]':'')+'(?![a-z0-9₀-₉])','i').test(s)))return false
  if(single&&poly&&(!r.title.includes(single)||!r.formulas.some(f=>composition(f)?.length===1)))return false
  if(!counts&&!elements.length)return true
  if(elements.length&&/晶体|晶胞/.test(q)&&r.kind!=='crystal')return false
  return r.formulas.some(formula=>{
   const parts=composition(formula)
   if(!parts||counts&&JSON.stringify(counts)!==JSON.stringify(parts))return false
   return (!binary||parts.length===2&&parts[0]![1]===parts[1]![1])&&elements.every(e=>parts.some(([a])=>a===e))
  })
 }
}

export function constrain(q:string,rows:Iterable<{resource:Resource}>,ordinary:Hit[],kind?:string){
 const accepts=scienceScope(q)
 if(!accepts){
  if(kind&&kind!=='reaction'||q.length>512||!/(?:反应|方程式|计量|配平)/.test(q)||/[→⇌]|不要|排除|不是/.test(q))return ordinary
  const tokens=q.normalize('NFKC').replaceAll('−','-').split(/\s+/).filter(t=>/^[A-Z([][A-Za-z0-9()[\]+-]*$/.test(t))
  if(new Set(tokens).size<2)return ordinary
  const strong:Hit[]=[]
  for(const {resource} of rows){
   if(resource.kind!=='reaction')continue
   const species=resource.formulas.slice(1).map(x=>x.normalize('NFKC').replaceAll('−','-'))
   if(tokens.every(token=>species.includes(token)))strong.push({resource,score:91,reason:'多物种符合，需核对方向与相态'})
  }
  return [...strong,...ordinary.filter(h=>!strong.some(x=>x.resource.id===h.resource.id))]
 }
 const matches=ordinary.filter(x=>accepts(x.resource))
 if(coordinates(q).length||stacking(q)||/COD\s*\d{5,}/i.test(q)||(!/结构目录|结构资料库|晶体工作台|原生晶胞/.test(q)&&/[=≡#–—()-]/.test(q))){
  const ids=new Set(matches.map(x=>x.resource.id))
  for(const {resource} of rows){
   if((!kind||kind===resource.kind)&&!ids.has(resource.id)&&accepts(resource)){
    matches.push({resource,score:75,reason:'组成符合，需核对连接关系、晶型与来源'})
   }
  }
 }
 return matches.map(x=>({...x,score:Math.min(x.score,93),reason:'原始条件筛选，需复核 · '+x.reason}))
}
