import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { distance } from '../../workbench/geometry'
import { MAX_TANGENT_SPHERES } from '../../workbench/tangentRenderer'
import { PackingWorkspace } from './PackingWorkspace'
import { MAX_PACKING_LAYERS, packingSnapshot } from './packingModel'

vi.mock('../../workbench/TangentSphereCanvas', () => ({
  TangentSphereCanvas: ({ label }: { label: string }) => <div role="img" aria-label={label} />,
}))
afterEach(cleanup)

describe('packing workspace', () => {
  it('unrolls each sequence, preserves hidden positions, and renders an in-limit tangent patch', () => {
    const cubic = packingSnapshot('FCC', MAX_PACKING_LAYERS, [])
    const hexagonal = packingSnapshot('HCP', MAX_PACKING_LAYERS, [1])
    expect(cubic.layers.map((layer) => layer.letter).join('')).toBe('ABCABC')
    expect(hexagonal.layers.map((layer) => layer.letter).join('')).toBe('ABABAB')
    expect(cubic.spheres.length).toBeLessThanOrEqual(MAX_TANGENT_SPHERES)
    expect(hexagonal.spheres).toHaveLength(20)
    expect(hexagonal.spheres.filter((sphere) => sphere.index === 2).map((sphere) => sphere.center[2]))
      .toEqual(Array(4).fill(2 * Math.sqrt(8 / 3)))
    expect(hexagonal.spheres.map((sphere) => sphere.index)).not.toContain(1)
    for (const snapshot of [cubic, hexagonal]) {
      expect(snapshot.contacts.length).toBeGreaterThan(0)
      expect(snapshot.facts.packingFraction).toBeCloseTo(.74048, 5)
      for (const [a, b] of snapshot.contacts) expect(distance(a.center, b.center)).toBeCloseTo(2, 8)
      snapshot.built.forEach((first, index) => {
        for (const second of snapshot.built.slice(index + 1)) {
          expect(distance(first.center, second.center)).toBeGreaterThan(2 - 1e-7)
        }
      })
    }
  })

  it('changes display mode, hides a layer without rebuilding it, and removes the top layer explicitly', () => {
    render(<PackingWorkspace />)
    fireEvent.click(screen.getByRole('button', { name: '简洁示意' }))
    const diagram = screen.getByRole('img', { name: 'FCC 硬球投影' })
    const middle = screen.getByRole('button', { name: '第 2 层 B' })
    expect(diagram.querySelectorAll('[data-pack-layer="1"]')).toHaveLength(4)
    fireEvent.click(middle)
    expect(middle).toHaveAttribute('aria-pressed', 'false')
    expect(diagram.querySelectorAll('[data-pack-layer="1"]')).toHaveLength(0)
    expect(diagram.querySelectorAll('[data-pack-layer="2"]')).toHaveLength(4)

    fireEvent.click(screen.getByRole('button', { name: 'HCP · AB' }))
    expect(screen.getByRole('img', { name: 'HCP 硬球投影' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '第 3 层 A' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '移除顶层' }))
    expect(screen.queryByRole('button', { name: '第 3 层 A' })).not.toBeInTheDocument()
  })

  it('shows verified sharing totals for each conventional cell and links the table to model sites', () => {
    render(<PackingWorkspace />)
    fireEvent.click(screen.getByRole('button', { name: 'FCC 常规胞' }))
    let share = within(screen.getByRole('region', { name: '晶胞共享计数' }))
    expect(share.getByText('4 A')).toBeInTheDocument()
    fireEvent.click(share.getByRole('button', { name: 'A · 角点' }))
    expect(share.getByRole('status')).toHaveTextContent('每个位点为 8 个晶胞共享')

    fireEvent.click(screen.getByRole('button', { name: 'NaCl 常规胞' }))
    share = within(screen.getByRole('region', { name: '晶胞共享计数' }))
    expect(share.getByText('4 Na⁺ + 4 Cl⁻')).toBeInTheDocument()
    expect(share.getByText(/COD 9003308/)).toBeInTheDocument()
    fireEvent.click(share.getByRole('button', { name: 'Na⁺ · 体心' }))
    expect(share.getByRole('status')).toHaveTextContent('该位点完全属于这个晶胞')
  })
})
