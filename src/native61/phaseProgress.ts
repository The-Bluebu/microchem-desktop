export function phaseProgress(done: number, total: number): string {
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  const safeDone = Number.isFinite(done) ? Math.max(0, Math.floor(done)) : 0;
  const clampedDone = Math.min(safeDone, safeTotal);
  const percent = safeTotal === 0 ? 0 : Math.round((clampedDone / safeTotal) * 100);
  return `已核验 ${clampedDone} / ${safeTotal} · ${percent}%`;
}
