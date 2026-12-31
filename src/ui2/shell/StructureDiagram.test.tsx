import { render, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { SceneDocument } from '../../scene/core'
import { StructureDiagram } from './StructureDiagram'

const request = vi.hoisted(() => vi.fn())
vi.mock('../../chemistry/http', () => ({ apiRequest: request }))

function doc(data: string) {
  return {
    views: [{ structureId: 'same' }],
    structures: [{ id: 'same', title: 'same', snapshot: { format: 'sdf', data }, provenance: { origin: 'computed' } }],
  } as unknown as SceneDocument
}

it('matches exact SDF, limits retention, and retries failed or oversized responses', async () => {
  request.mockResolvedValue({ png: 'AA==' })
  async function open(data: string, error = false) {
    const page = render(<StructureDiagram doc={doc(data)} />)
    await waitFor(() => expect(page.container.querySelector(error ? 'small' : 'img')?.textContent).toBe(error ? '本机未能生成结构图' : ''))
    page.unmount()
  }
  await open('a')
  await open('a')
  expect(request).toHaveBeenCalledTimes(1)
  for (const key of 'bcdefghi') await open(key)
  await open('a')
  expect(request).toHaveBeenCalledTimes(10)
  request.mockRejectedValueOnce(new Error('unavailable'))
  await open('retry', true)
  await open('retry')
  request.mockResolvedValueOnce({ png: 'A'.repeat(524288) })
  await open('large')
  await open('large')
  expect(request).toHaveBeenCalledTimes(14)
})
