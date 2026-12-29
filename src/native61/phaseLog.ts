const ALLOWED = new Set(["start","interpret","judge","render","tool","save","reopen","cancel","timeout","error","complete","network","provider"]);
export interface PhaseLog { mark(stage: string): void; snapshot(): { stage: string; ms: number }[]; }
export function phaseLog(now: () => number): PhaseLog {
  const base = now();
  let last = 0;
  const rows: { stage: string; ms: number }[] = [];
  const mark = (stage: string): void => {
    if (!ALLOWED.has(stage)) return;
    const ms = Math.max(last, Math.floor(now() - base));
    last = ms;
    rows.push({ stage, ms });
    if (rows.length > 32) rows.shift();
  };
  return { mark, snapshot: () => rows.map((r) => ({ stage: r.stage, ms: r.ms })) };
}
