export function sparse35(docs: Map<string, string[]>): (query: string[]) => Map<string, number> {
  const N = docs.size;
  const df = new Map<string, number>();
  const tf = new Map<string, Map<string, number>>();
  const norm = new Map<string, number>();
  for (const [id, terms] of docs) {
    const termCounts = new Map<string, number>();
    for (const term of terms) {
      termCounts.set(term, (termCounts.get(term) ?? 0) + 1);
    }
    tf.set(id, termCounts);
    for (const term of termCounts.keys()) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }
  for (const [id, termCounts] of tf) {
    let sum = 0;
    for (const [term, count] of termCounts) {
      const dfTerm = df.get(term)!;
      const idf = 1 + Math.log((1 + N) / (1 + dfTerm));
      const weight = count * idf;
      sum += weight * weight;
    }
    norm.set(id, Math.sqrt(sum));
  }
  const idfCache = new Map<string, number>();
  for (const [term, documentFrequency] of df) {
    idfCache.set(term, 1 + Math.log((1 + N) / (1 + documentFrequency)));
  }
  return (query: string[]): Map<string, number> => {
    const queryCounts = new Map<string, number>();
    for (const term of query) {
      queryCounts.set(term, (queryCounts.get(term) ?? 0) + 1);
    }
    const queryWeights: [string, number][] = [];
    let queryNormSq = 0;
    for (const [term, count] of queryCounts) {
      if (!idfCache.has(term)) continue;
      const idf = idfCache.get(term)!;
      const weight = count * idf;
      queryWeights.push([term, weight]);
      queryNormSq += weight * weight;
    }
    const queryNorm = Math.sqrt(queryNormSq);
    if (queryWeights.length === 0 || queryNorm === 0) return new Map();
    const results = new Map<string, number>();
    for (const [id, docNorm] of norm) {
      if (docNorm === 0) continue;
      const docTerms = tf.get(id)!;
      let dot = 0;
      for (const [term, weight] of queryWeights) {
        const termCount = docTerms.get(term);
        if (termCount !== undefined) {
          const idf = idfCache.get(term)!;
          dot += weight * (termCount * idf);
        }
      }
      if (dot !== 0) {
        results.set(id, dot / (queryNorm * docNorm));
      }
    }
    return results;
  };
}
