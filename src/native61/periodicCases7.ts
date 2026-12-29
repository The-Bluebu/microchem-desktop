export function periodicCases7(): { matrix: [[number,number,number],[number,number,number],[number,number,number]]; from: [number, number, number]; to: [number, number, number]; expected: number }[] {
  const h = 0.125;
  const q = 0.875;
  const half = 0.5;

  const cases: { matrix: [[number,number,number],[number,number,number],[number,number,number]]; from: [number, number, number]; to: [number, number, number] }[] = [
    // 1. Single boundary crossing along x.
    { matrix: [[8, 0, 0], [0, 7, 0], [0, 0, 6]], from: [q, half, half], to: [h, half, half] },
    // 2. Single boundary crossing along y.
    { matrix: [[5, 0, 0], [0, 9, 0], [0, 0, 4]], from: [half, q, half], to: [half, h, half] },
    // 3. Double boundary crossing along x and y.
    { matrix: [[8, 0, 0], [0, 6, 0], [0, 0, 7]], from: [q, q, half], to: [h, h, half] },
    // 4. Double boundary crossing along y and z.
    { matrix: [[4, 0, 0], [0, 10, 0], [0, 0, 6]], from: [half, q, q], to: [half, h, h] },
    // 5. Triple boundary crossing along x, y, and z.
    { matrix: [[8, 0, 0], [0, 6, 0], [0, 0, 5]], from: [q, q, q], to: [h, h, h] },
    // 6. Triple crossing with a lattice translation in z.
    { matrix: [[7, 0, 0], [0, 5, 0], [0, 0, 9]], from: [q, q, q], to: [h, h, h] },
    // 7. Double crossing with a lattice translation in x.
    { matrix: [[6, 0, 0], [0, 8, 0], [0, 0, 4]], from: [q, q, half], to: [h, h, half] },
    // 8. Single crossing along x.
    { matrix: [[10, 0, 0], [0, 7, 0], [0, 0, 6]], from: [q, half, half], to: [h, half, half] },
  ];

  return cases.map(({ matrix, from, to }) => {
    const delta: [number, number, number] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const wrapped: [number, number, number] = [
      delta[0] - Math.round(delta[0]),
      delta[1] - Math.round(delta[1]),
      delta[2] - Math.round(delta[2]),
    ];
    const cartesian: [number, number, number] = [
      wrapped[0] * matrix[0][0] + wrapped[1] * matrix[1][0] + wrapped[2] * matrix[2][0],
      wrapped[0] * matrix[0][1] + wrapped[1] * matrix[1][1] + wrapped[2] * matrix[2][1],
      wrapped[0] * matrix[0][2] + wrapped[1] * matrix[1][2] + wrapped[2] * matrix[2][2],
    ];
    return {
      matrix,
      from,
      to,
      expected: Math.hypot(cartesian[0], cartesian[1], cartesian[2]),
    };
  });
}
