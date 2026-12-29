export function controlsQA7<
  T extends Record<
    string,
    { label: string; min: number; max: number; step: number; unit?: string }
  >
>(
  controls: T,
  keys: readonly (keyof T & string)[]
): Record<string, readonly [string, number, number, number]> {
  const out: Record<string, readonly [string, number, number, number]> = {};

  for (const key of keys) {
    if (typeof key !== "string" || key.length === 0) {
      throw new TypeError("controlsQA7: key must be a non-empty string");
    }
    if (key === "__proto__" || key === "prototype" || key === "constructor") {
      throw new Error(`controlsQA7: rejected prototype-pollution key ${JSON.stringify(key)}`);
    }
    if (!Object.prototype.hasOwnProperty.call(controls, key)) {
      throw new Error(`controlsQA7: key ${JSON.stringify(key)} is not an own property`);
    }

    const entry: unknown = (controls as Record<string, unknown>)[key];
    if (entry === null || typeof entry !== "object") {
      throw new TypeError(`controlsQA7: control ${JSON.stringify(key)} must be an object`);
    }

    const { label, min, max, step, unit } = entry as {
      label: unknown;
      min: unknown;
      max: unknown;
      step: unknown;
      unit?: unknown;
    };

    if (typeof label !== "string") {
      throw new TypeError(`controlsQA7: control ${JSON.stringify(key)} label must be a string`);
    }
    if (unit !== undefined && typeof unit !== "string") {
      throw new TypeError(`controlsQA7: control ${JSON.stringify(key)} unit must be a string when provided`);
    }
    if (typeof min !== "number" || !Number.isFinite(min)) {
      throw new RangeError(`controlsQA7: control ${JSON.stringify(key)} min must be a finite number`);
    }
    if (typeof max !== "number" || !Number.isFinite(max)) {
      throw new RangeError(`controlsQA7: control ${JSON.stringify(key)} max must be a finite number`);
    }
    if (typeof step !== "number" || !Number.isFinite(step)) {
      throw new RangeError(`controlsQA7: control ${JSON.stringify(key)} step must be a finite number`);
    }
    if (min >= max) {
      throw new RangeError(`controlsQA7: control ${JSON.stringify(key)} must satisfy min < max`);
    }
    if (step <= 0) {
      throw new RangeError(`controlsQA7: control ${JSON.stringify(key)} must satisfy step > 0`);
    }

    const text = `${label}${unit === undefined ? "" : ` ${unit}`}`.trim();
    const tuple: readonly [string, number, number, number] = [text, min, max, step];

    Object.defineProperty(out, key, {
      value: tuple,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  return out;
}
