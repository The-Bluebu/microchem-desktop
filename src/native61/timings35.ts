export function timings35(rows: { ms: number; tokens: number }[]): { totalMs: number; totalTokens: number; n: number } {
  let totalMs = 0;
  let totalTokens = 0;
  let n = 0;
  for (const row of rows) {
    const { ms, tokens } = row;
    if (typeof ms !== "number" || typeof tokens !== "number" || !Number.isFinite(ms) || !Number.isFinite(tokens) || ms < 0 || tokens < 0) {
      throw new RangeError("Invalid timing row");
    }
    totalMs += ms;
    totalTokens += tokens;
    n += 1;
  }
  return { totalMs, totalTokens, n };
}
