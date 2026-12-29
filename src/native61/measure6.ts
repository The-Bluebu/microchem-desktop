/**
 * Euclidean distance between two 3D points, or angle in degrees at the middle
 * point of three 3D points. Throws on invalid input.
 */
export function measure6(points: readonly (readonly number[])[]): number {
  const n = points.length;
  if (n !== 2 && n !== 3) {
    throw new RangeError(`measure6: expected 2 or 3 points, got ${n}`);
  }
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    if (p.length !== 3) {
      throw new RangeError(`measure6: point ${i} must have 3 coordinates, got ${p.length}`);
    }
    for (let j = 0; j < 3; j++) {
      if (!Number.isFinite(p[j])) {
        throw new RangeError(`measure6: point ${i} coordinate ${j} is not finite`);
      }
    }
  }

  if (n === 2) {
    const [a, b] = points as readonly [readonly number[], readonly number[]];
    const dx = b[0]! - a[0]!;
    const dy = b[1]! - a[1]!;
    const dz = b[2]! - a[2]!;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  const [a, b, c] = points as readonly [
    readonly number[],
    readonly number[],
    readonly number[],
  ];
  const ux = a[0]! - b[0]!;
  const uy = a[1]! - b[1]!;
  const uz = a[2]! - b[2]!;
  const vx = c[0]! - b[0]!;
  const vy = c[1]! - b[1]!;
  const vz = c[2]! - b[2]!;
  const nu = Math.sqrt(ux * ux + uy * uy + uz * uz);
  const nv = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (nu === 0 || nv === 0) {
    throw new RangeError("measure6: zero-length vector at middle point");
  }
  const dot = ux * vx + uy * vy + uz * vz;
  const cos = Math.max(-1, Math.min(1, dot / (nu * nv)));
  return (Math.acos(cos) * 180) / Math.PI;
}
