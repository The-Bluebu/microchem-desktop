export function nearestSample(positions: readonly number[], target: number) {
  return positions.reduce((nearest, amount, index) =>
    Math.abs(amount - target) < Math.abs(positions[nearest]! - target) ? index : nearest, 0)
}

export const temperatureAt = (sample: number) => sample === 0 ? 0 : -sample / 4

export const bridgeStage = (progress: number) => progress < .38 ? 0 : progress < .75 ? 1 : 2
