export function orbitalTargets(goal:string) {
  const text=goal.normalize('NFKC').toLowerCase().replace(/[−–]/g,'-')
  const labels=Array.from(text.matchAll(/(?<![a-z0-9.])([1-9]\d*)\s*(s|p\s*[_ (]?\s*[xyz]\)?|d\s*[_ (]?\s*(?:x2-y2|z2|xy|xz|yz)\)?|[fghik](?:0|[cs][1-9])?)(?![a-z0-9])/g),
    m=>({
      name:m[1]+m[2]!.replace(/[ _()]/g,''),
      negative:/(?:不要|不是|不画|不用|排除|别)(?:再|用|画|显示|展示|选择|改成|换成|\s)*$/.test(text.slice(0,m.index))
    }))
  return {wanted:[...new Set(labels.filter(x=>!x.negative).map(x=>x.name))],
    excluded:labels.filter(x=>x.negative).map(x=>x.name)}
}

export function requestedOrbital(goal:string){
  const {wanted}=orbitalTargets(goal)
  return wanted.length===1?wanted[0]:undefined
}
