export function experimentLabels35(k: string): string {
  switch (k) {
    case "nitrogenMmol":
      return "NO₂ 计量总量 (mmol)";
    case "kelvin":
      return "温度 (K)";
    case "volume":
      return "体积 (L)";
    default:
      throw new RangeError(`Unknown key: ${k}`);
  }
}
