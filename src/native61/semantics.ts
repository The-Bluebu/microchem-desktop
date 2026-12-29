import {chemGloss} from './chemGloss'
import {entitySpans} from './entitySpans'

// Associations support discovery only. Neither a material's use nor its colour proves identity.
const associated:Record<string,string[]>={
  甲烷:['沼气','天然气','瓦斯','最简单的烷烃'],乙烯:['CH2=CH2','催熟','最简单的烯烃'],
  乙炔:['电石气','氧炔焰','HC≡CH','CH≡CH'],甲苯:['甲基苯','TNT'],乙醇:['酒精','CH3CH2OH'],
  乙酸:['醋酸','冰醋酸'],甲醛:['福尔马林'],丙酮:['二甲基酮'],
  二氧化氮:['红棕色','刺激性','有毒','气体'],一氧化氮:['无色','遇空气','变红棕色','气体'],
  氯气:['黄绿色','刺激性','有毒','气体'],硫化氢:['臭鸡蛋','有毒','气体'],
  氨气:['刺激性','易溶','碱性','气体'],二氧化硫:['刺激性','漂白','气体'],
  氯化氢:['盐酸','挥发','刺激性','气体'],二氧化碳:['干冰','温室气体','灭火'],
  氧气:['助燃','气体'],氢气:['可燃','气体'],一氧化碳:['无色','无味','有毒','气体'],
  过氧化氢:['双氧水'],氧化钙:['生石灰'],氢氧化钙:['消石灰','熟石灰'],碳酸钠:['纯碱','苏打'],
  锌铜原电池:['丹尼尔电池','铜锌原电池','锌铜电池'],铅酸电池:['铅蓄电池'],
  铜电解精炼:['精炼铜','粗铜精炼'],盐水解:['盐类水解'],溶解平衡:['溶度积','同离子效应'],
}
const concepts=Object.entries(chemGloss)
const indicators=new Set(Object.values(associated).flat().filter(x=>x!=='气体'))
const substitutions:Record<string,string>={琉:'硫',炭:'碳',禄:'氯',安:'氨',完:'烷',那:'钠',盖:'钙',拱:'汞',梅:'镁',碌:'氯',林:'磷',笨:'苯'}
export function facets(text:string,names:ReadonlySet<string>){
  const conceptsInQuery=concepts.filter(([name,alts])=>[name,...alts].some(s=>text.includes(s))).map(([name])=>name)
  const clues=Array.from(indicators).filter(s=>text.includes(s))
  const terms=entitySpans(text,names)
  const corrected=new Set<string>()
  if(!/[A-Za-z0-9]/.test(text)){
    for(const word of text.match(/[一-龥]+/gu)??[]){
      for(let i=0;i<Math.min(word.length,64);i++){
        const fixed=substitutions[word[i]!]
        if(!fixed)continue
        const around=word.slice(Math.max(0,i-7),i)+fixed+word.slice(i+1,i+8)
        for(const name of entitySpans(around,names))if(name.includes(fixed)&&!word.includes(name))corrected.add(name)
      }
    }
  }
  return {terms,clues,conceptsInQuery,corrected:[...corrected]}
}
export function descriptors(title:string,aliases:string[]){
  const tags:string[]=[]
  for(const [name,clues] of Object.entries(associated)){
    if(title===name||title.startsWith(name)||aliases.includes(name))tags.push(...clues)
  }
  return tags
}
