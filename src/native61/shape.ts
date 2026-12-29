export function shape(text:string){
  const value=text.replace(/\s/g,'').replaceAll('型','形').replace(/折线形|V形/g,'角形')
  const geometry=value.match(/平面三角形|三角锥|三角双锥|四面体|八面体|角形|线形/)?.[0]
  const center=value.match(/中心原子[为是]?([一-龥])/)?.[1]
  return {geometry,center}
}
