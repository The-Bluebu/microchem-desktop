export function costUnits35(input: number, output: number): number {
  if (!Number.isSafeInteger(input) || input < 0) throw new RangeError("input");
  if (!Number.isSafeInteger(output) || output < 0) throw new RangeError("output");
  const inputUnits = input * 2;
  const outputUnits = output * 8;
  if (!Number.isSafeInteger(inputUnits) || !Number.isSafeInteger(outputUnits)) throw new RangeError("overflow");
  const total = inputUnits + outputUnits;
  if (!Number.isSafeInteger(total)) throw new RangeError("overflow");
  return total;
}
