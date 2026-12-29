export function angleDelta7(
  observed: number,
  expected: number,
  kind: 'distance' | 'angle' | 'dihedral',
): number {
  if (!Number.isFinite(observed) || !Number.isFinite(expected)) return Infinity;

  switch (kind) {
    case 'distance':
      if (observed < 0 || expected < 0) return Infinity;
      return Math.abs(observed - expected);

    case 'angle':
      if (
        observed < 0 ||
        observed > 180 ||
        expected < 0 ||
        expected > 180
      ) {
        return Infinity;
      }
      return Math.abs(observed - expected);

    case 'dihedral':
      if (
        observed < -180 ||
        observed > 180 ||
        expected < -180 ||
        expected > 180
      ) {
        return Infinity;
      }
      return Math.min(
        Math.abs(observed - expected),
        360 - Math.abs(observed - expected),
      );

    default:
      return Infinity;
  }
}
