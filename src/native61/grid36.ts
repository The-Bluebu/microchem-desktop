export function grid36(
  value: number,
  control: { min: number; max: number; step: number },
): boolean {
  const { min, max, step } = control;

  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(step)) {
    return false;
  }

  if (step <= 0) {
    return false;
  }

  if (value < min || value > max) {
    return false;
  }

  const units = (value - min) / step;
  const nearest = Math.round(units);
  const tolerance = 1e-8;

  return Math.abs(units - nearest) <= tolerance;
}
