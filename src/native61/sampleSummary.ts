export function summarize(ms: readonly number[]): { count: number; p95: number; max: number } {
  if (!Array.isArray(ms)) {
    throw new TypeError("expected an array of numbers");
  }
  const count = ms.length;
  if (count === 0) {
    throw new RangeError("cannot summarize an empty array");
  }

  const sorted: number[] = [];
  for (let i = 0; i < count; i++) {
    const value = ms[i];
    if (typeof value !== "number") {
      throw new TypeError("expected all elements to be numbers");
    }
    if (Number.isNaN(value)) {
      throw new RangeError("NaN is not allowed");
    }
    if (!Number.isFinite(value)) {
      throw new RangeError("infinite values are not allowed");
    }
    if (value < 0) {
      throw new RangeError("negative values are not allowed");
    }
    sorted.push(value);
  }

  sorted.sort((a, b) => a - b);

  const max = sorted[count - 1];
  if (max === undefined) {
    throw new RangeError("cannot summarize an empty array");
  }

  const rank = Math.ceil((95 / 100) * count);
  const index = rank < 1 ? 0 : rank - 1;
  const p95 = sorted[index];
  if (p95 === undefined) {
    throw new RangeError("unable to compute percentile");
  }

  return { count, p95, max };
}
