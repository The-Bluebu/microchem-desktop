import {concept34} from './concept34'
import {chain34} from './chain34'
import {organicClues34} from './organicClues34'
import {gasClues34} from './gasClues34'
import {solidClues34} from './solidClues34'

// Hints affect candidate discovery only. No scientific validation or exact match derives from them.
const hints=new Map<string,Set<string>>()
for(const source of [organicClues34,gasClues34,solidClues34]){
  for(const [name,phrases] of Object.entries(source)){
    const words=hints.get(name)??new Set<string>()
    for(const phrase of phrases){
      words.add(phrase)
      for(const fragment of phrase.split(/(?:主要|成分|用于|常用|可作|具有|性质|色液体|气味|晶体|结构|溶液|反应)/)){
        if(fragment.length>=2&&!/^(无色|有毒|重要|刺激|可燃|气体|有机)$/.test(fragment))words.add(fragment)
      }
    }
    hints.set(name,words)
  }
}
// Descriptive terms can support several candidates. They never authorize exact identity.
const properties:Record<string,string[]>={
  水:['水蒸气','极性溶剂','极性分子','两个氢','氢键','冰点'],
  氨:['三角锥','孤对电子','氨工业','三个氢','氮原子','碱性气体','铵盐'],
  二氧化碳:['直线形','直线结构','两个双键','碳酸','碳循环'],
  乙醇:['酒类','白酒','饮酒','酒里','酒精饮料','发酵','消毒','酒精'],
  乙酸:['食醋','醋酸','乙酸菌','羧酸'],甲醛:['装修','室内污染','装修房','新装修','甲醛溶液','防腐'],
  石墨:['润滑','层状','石墨层','导电','铅笔'],金刚石:['硬度','最硬','磨料','空间网状','钻头'],
  硫:['硫磺','淡黄色','二硫化碳','黄色固体'],苯:['芳香烃','苯环','六元环','平面正六边形'],
  葡萄糖:['血糖','尿糖','还原性糖','单糖'],二氧化硫:['品红','漂白','酸雨','含硫','硫酸工业']
}
for(const [key,values] of Object.entries(properties))hints.set(key,new Set([...(hints.get(key)??[]),...values]))
const entries=Array.from(hints)
const groups=entries.map(([,words])=>[...words])
export function discover(q:string){
  const result=new Map<string,number>()
  for(const i of concept34(q,groups)){
    const [name,terms]=entries[i]!
    const hits=[...terms].filter(x=>q.includes(x))
    const support=hits.filter(x=>!hits.some(y=>x!==y&&y.includes(x)))
    result.set(name,Math.min(96,55+support.reduce((s,x)=>s+Math.min(21,x.length*5),0)))
  }
  for(const name of chain34(q))result.set(name,98)
  const substituent=q.match(/苯环?(?:上)?(?:连接|连|带|有|含有)(?:一个)?([甲乙])基|([甲乙])基取代的苯/)
  if(substituent&&!/二甲|两个|多个|[邻间对]位/.test(q))result.set((substituent[1]??substituent[2])==='甲'?'甲苯':'乙苯',98)
  return result
}
export function mineralTitle(title:string){
  return title.replace(/[（(][^()（）]*[）)]$/u,'').replace(/晶体$/,'')
}
