export function phosphateAudit36(rows: readonly {
  pH: number;
  fractions: readonly number[];
  chargeResidual: number;
  phosphateResidual: number;
}[]): boolean {
  let validSamples = 0;
  let previousPH = -Infinity;

  for (const row of rows) {
    const { pH, fractions, chargeResidual, phosphateResidual } = row;

    if (!Number.isFinite(pH) || pH < 0 || pH > 14) return false;
    if (!Number.isFinite(chargeResidual) || Math.abs(chargeResidual) > 1e-9) return false;
    if (!Number.isFinite(phosphateResidual) || Math.abs(phosphateResidual) > 1e-9) return false;
    if (!Array.isArray(fractions) || fractions.length !== 4) return false;

    let allFinite = true;
    let sum = 0;
    for (const f of fractions) {
      if (!Number.isFinite(f) || f < 0 || f > 1) {
        allFinite = false;
        break;
      }
      sum += f;
    }
    if (!allFinite) return false;
    if (Math.abs(sum - 1) > 1e-9) return false;

    if (pH <= previousPH) return false;
    previousPH = pH;
    validSamples++;
  }

  return validSamples >= 3;
}
