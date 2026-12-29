import {bm25} from './bm25'
import {grams33} from './grams33'
import type {Resource} from './contracts'

export class EvidenceIndex {
  private terms=new Map<string,Map<string,number>>()
  private lengths=new Map<string,number>()
  private total=0
  constructor(rows:Iterable<{resource:Resource;tags:string[]}>){
    for(const {resource:r,tags} of rows){
      const tokens=[r.title,...r.aliases,...r.facts,...tags].flatMap(t=>grams33(t))
      this.lengths.set(r.id,tokens.length)
      this.total+=tokens.length
      for(const token of tokens){
        const docs=this.terms.get(token)??new Map<string,number>()
        docs.set(r.id,(docs.get(r.id)??0)+1)
        this.terms.set(token,docs)
      }
    }
  }
  rank(text:string,method:'bm25'|'ngram'='bm25',k=1.2,b=.75){
    const values=new Map<string,number>()
    const tokens=new Set(grams33(text).filter(t=>t.length>=2))
    const size=this.lengths.size
    for(const token of tokens){
      const docs=this.terms.get(token)
      if(!docs)continue
      for(const [id,tf] of docs){
        const term=method==='ngram'?1/tokens.size:bm25(tf,docs.size,size,this.lengths.get(id)!,this.total/size,k,b)
        values.set(id,(values.get(id)??0)+term)
      }
    }
    return values
  }
}
