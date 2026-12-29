// Explicit conventional abbreviations only. Do not canonicalize by atom count.
const notation:Record<string,string[]>={
  甲醇:['CH3OH'],乙醇:['C2H5OH','CH3CH2OH'],乙二醇:['HOCH2CH2OH'],
  甲醛:['HCHO'],乙醛:['CH3CHO'],甲酸:['HCOOH'],乙酸:['CH3COOH'],
  乙酸乙酯:['CH3COOC2H5','CH3COOCH2CH3'],丙酮:['CH3COCH3'],
  甲苯:['C6H5CH3'],乙苯:['C6H5CH2CH3','C6H5C2H5'],苯酚:['C6H5OH'],
  苯甲酸:['C6H5COOH'],草酸:['H2C2O4','HOOC-COOH'],二氧化碳:['O=C=O'],
  乙烯:['CH2=CH2'],丙烯:['CH2=CHCH3','CH3CH=CH2'],乙炔:['HC≡CH'],
  '1-丁烯':['CH2=CHCH2CH3','CH3CH2CH=CH2'],二甲醚:['CH3OCH3']
}
export function conventional(title:string){
  return Object.hasOwn(notation,title)?notation[title]!:[]
}
export function bonds(s:string){
  return s.replace(/([A-Za-z0-9])-(?=[A-Z])/g,'$1')
}
