import { amineScenes } from '../data/amine-scenes'
import { expect, it } from 'vitest'
import { amineSampler, amines, type AmineKind } from './amineSweep'
import { defaults } from './model'

const endpoints = {
  'aniline-dilution': [7.629829, 7.307484, 7.216927],
  'methylamine-acid': [11.051063, 6.498049, 2.397940],
  'dimethylamine-salt': [11.103563, 10.853841, 10.669044],
}
for (const kind of Object.keys(endpoints) as AmineKind[]) {
  it(kind + ' meets independently solved pH anchors and charge, family and Kb equations', () => {
    const sample = amineSampler(kind, { ...defaults, first: 4, second: amines[kind].dose })
    endpoints[kind].forEach((ph, i) => expect(sample(i / 2).amine.pH).toBeCloseTo(ph, 5))
    for (let i = 0; i <= 100; i++) {
      const p = sample(i / 100).amine
      expect(p.net + p.free).toBeCloseTo(4e-6, 14)
      expect(p.bound + p.hydrogen * p.volume).toBeCloseTo(p.oh * p.volume + p.chloride * 1e-6, 13)
      expect(p.bound * p.oh / (p.free * amines[kind].kb)).toBeCloseTo(1, 7)
    }
    if (kind === 'aniline-dilution') expect(sample(1).amine.fraction).toBeGreaterThan(sample(0).amine.fraction!)
    if (kind === 'dimethylamine-salt') {
      expect(sample(1).amine.bound).toBeGreaterThan(sample(0).amine.bound)
      expect(sample(1).amine.net).toBeLessThan(sample(0).amine.net)
    }
    const blank = amineSampler(kind, { ...defaults, first: 0, second: 0 })(1).amine
    expect(blank.pH).toBeCloseTo(7, 7)
    expect(blank.fraction).toBeNull()
  })
}

it('compares the tabulated base constants rather than pH magnitudes', () => {
  const ratio = amines['methylamine-acid'].kb / amines['aniline-dilution'].kb
  expect(Math.log10(ratio)).toBeCloseTo(6, 1)
  expect(amineScenes.find(s => s.kind === 'aniline-dilution')?.reaction.limitations?.join('')).toContain('Kb 比甲胺低约六个数量级')
})
