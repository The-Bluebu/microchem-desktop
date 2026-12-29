export function hint7(
  key: string,
  raw: number,
  min: number,
  max: number,
  step: number
): { key: string; value: number } | null {
  if (typeof key !== "string" || key.length < 1 || key.length > 48) return null;
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(key)) return null;
  if (key in Object.prototype) return null;

  if (
    typeof raw !== "number" ||
    typeof min !== "number" ||
    typeof max !== "number" ||
    typeof step !== "number"
  ) {
    return null;
  }

  if (
    !Number.isFinite(raw) ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    !Number.isFinite(step)
  ) {
    return null;
  }

  if (step <= 0 || min > max) return null;
  if (raw < min || raw > max) return null;

  const steps = (raw - min) / step;
  if (!Number.isFinite(steps)) return null;

  const nearest = Math.round(steps);
  if (Math.abs(steps - nearest) > 1e-8) return null;

  return { key, value: raw };
}
