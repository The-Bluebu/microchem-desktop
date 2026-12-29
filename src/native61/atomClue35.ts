export function atomClue35(text:string):Record<string,number>|null {
    const pairs = /([一两二三四五六七八九])个?([氢碳氮氧硫磷氯钠])原子/g
    const matches = [...text.matchAll(pairs)]
    if (matches.length === 0) return null
    const symbolMap: Record<string,string> = {
        '氢':'H','碳':'C','氮':'N','氧':'O','硫':'S','磷':'P','氯':'Cl','钠':'Na'
    }
    const countMap: Record<string,number> = {
        '一':1,'两':2,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9
    }
    const result: Record<string,number> = {}
    for (const m of matches) {
        const numChar = m[1]!
        const atomChar = m[2]!
        const symbol = symbolMap[atomChar]!
        if (symbol in result) return null
        result[symbol] = countMap[numChar]!
    }
    if (text.includes('十')) return null
    const totalAtoms = (text.match(/原子/g) || []).length
    if (totalAtoms !== matches.length) return null
    return result
}
