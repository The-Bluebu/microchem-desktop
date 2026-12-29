export function rankSummary(ranks: readonly number[]): { n: number; first: number; five: number; miss: number } {
  let first = 0;
  let five = 0;
  let miss = 0;
  for (const rank of ranks) {
    if (rank === 1) {
      first += 1;
    } else if (rank >= 2 && rank <= 5) {
      five += 1;
    } else {
      miss += 1;
    }
  }
  return { n: ranks.length, first, five: five+first, miss };
}
