import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseEquation, type ReactionRecord } from '../core'
import { flagships } from '../data/flagships'
import { referenceReactions } from '../data/library'
import ReactionNetwork from './ReactionNetwork'
import { buildReactionLinks, findTransferRoutes, speciesInLinks } from './transferGraph'

const flagshipRecords = flagships.map(({ reaction }) => reaction)
const records = [...flagshipRecords, ...referenceReactions]
const playableIds = new Set(flagshipRecords.map(({ id }) => id))
const reviewed: ReactionRecord['reviewState'] = { evidence: 'source-reviewed', teacher: 'unreviewed' }
const evidence: NonNullable<ReactionRecord['sources']> = [{
  id: 'fixture', title: 'TEST FIXTURE', url: 'https://example.test/fixture', locator: 'Algorithm test input',
}]

function fixture(id: string, equation: string): ReactionRecord {
  const { reactants, products, reversible } = parseEquation(equation)
  const named = (term: typeof reactants[number]) => ({ ...term, speciesId: term.formula })
  return {
    id, revision: 1, titleZh: id, reviewState: reviewed, sources: evidence, conditions: ['Fixture condition'], reversible,
    reactants: reactants.map(named), products: products.map(named),
  }
}

afterEach(cleanup)

describe('reviewed chemistry conversion links', () => {
  it('keeps each reaction group and its complete equation, with playable flagships distinguished', () => {
    const links = buildReactionLinks(records, 'Fe', playableIds)
    const link = links.find(({ record }) => record.id === 'rx-iron-comproportionation')!
    expect(link.from.map(({ speciesId }) => speciesId)).toEqual(['iron-metal', 'ferric'])
    expect(link.to).toEqual([expect.objectContaining({ speciesId: 'ferrous', coefficient: 3 })])
    expect(link).toMatchObject({ playable: true })
    const phosphate = links.find(({ record }) => record.id === 'rx-reviewed-iron-phosphate')!
    expect(phosphate).toMatchObject({ playable: false, from: [expect.objectContaining({ speciesId: 'ferric' })] })
    expect(phosphate.record.reactants.some(({ formula }) => formula === 'PO₄³⁻')).toBe(true)
  })

  it('excludes untouched carriers, disputed or unlocatable evidence, and unbalanced records', () => {
    const carrier = fixture('carrier', 'NaCl(aq) + H⁺(aq) + OH⁻(aq) → NaCl(aq) + H₂O(l)')
    const legitimate = fixture('precipitation', 'Ag⁺(aq) + Cl⁻(aq) → AgCl(s)')
    const absentPage = { ...legitimate, id: 'absent-page', sources: [{ ...evidence[0]!, locator: '' }] }
    const disputed = { ...legitimate, id: 'disputed', reviewState: { ...reviewed, evidence: 'disputed' } as const }
    const unspecified = { ...legitimate, id: 'missing-conditions', conditions: [] }
    const imbalance = fixture('imbalance', '2 Ag⁺(aq) + Cl⁻(aq) → AgCl(s)')
    expect(buildReactionLinks([carrier, legitimate, absentPage, disputed, unspecified, imbalance], 'Cl', playableIds)
      .map(({ record }) => record.id)).toEqual(['precipitation'])
  })

  it('finds alternative carbon routes in direction order and gives the diagram its actual reaction IDs', () => {
    const subset = records.filter(({ id }) => ['rx-reviewed-ethene-combustion',
      'rx-reviewed-ethane-combustion', 'rx-ethene-hydrogenation'].includes(id))
    const links = buildReactionLinks(subset, 'C', playableIds)
    const { routes } = findTransferRoutes(links, 'ethene@g', 'carbon-dioxide@g')
    expect(routes.map((route) => route.map(({ link }) => link.record.id))).toEqual([
      ['rx-reviewed-ethene-combustion'],
      ['rx-ethene-hydrogenation', 'rx-reviewed-ethane-combustion'],
    ])
    expect(findTransferRoutes(links, 'carbon-dioxide@g', 'ethene@g').routes).toHaveLength(0)
  })

  it('keeps equal formulas separate when stable identities distinguish their structures', () => {
    const checked = fixture('isomerization', 'C₂H₆O(l) → C₂H₆O(g)')
    const record = {
      ...checked,
      reactants: [{ ...checked.reactants[0]!, speciesId: 'ethanol', phase: 'g' as const }],
      products: [{ ...checked.products[0]!, speciesId: 'dimethyl-ether' }],
    }
    const links = buildReactionLinks([record], 'C', new Set())
    expect([...speciesInLinks(links).keys()]).toEqual(['ethanol@g', 'dimethyl-ether@g'])
  })

  it('keeps phase in the node identity and marks paths using explicitly reversible equations', () => {
    const links = buildReactionLinks([
      fixture('fixed-phase-equilibrium', 'CO₂(aq) ⇌ CO₂(g)'),
    ], 'C', new Set())
    const species = [...speciesInLinks(links)]
    expect(species).toHaveLength(2)
    const [aqueous, gas] = species.map(([id]) => id)
    expect(aqueous).toMatch(/@aq$/)
    expect(gas).toMatch(/@g$/)
    expect(findTransferRoutes(links, gas!, aqueous!).routes[0]![0]).toMatchObject({ reversed: true })
  })
})

describe('conversion workspace', () => {
  it('highlights network branches, shows conditions and directs only playable reactions to the scene', () => {
    const open = vi.fn()
    render(<ReactionNetwork onOpenReaction={open} />)
    const comproportionation = screen.getByRole('button', { name: /离子归中.*可播放/ }).closest('article')!
    fireEvent.click(within(comproportionation).getByRole('button', { name: '2 Fe³⁺(aq)' }))
    expect(screen.getByText(/已选 三价铁离子 · Fe³⁺/)).toBeInTheDocument()
    const related = screen.getAllByRole('article').filter((item) => item.dataset.related === 'true')
    expect(related.map((item) => item.textContent)).toEqual(expect.arrayContaining([
      expect.stringContaining('归中'), expect.stringContaining('磷酸铁'),
    ]))
    fireEvent.click(screen.getByRole('button', { name: /磷酸铁.*方程式资料/ }))
    const detail = screen.getByRole('article', { name: '所选反应' })
    expect(within(detail).getByText(/磷酸根与三价铁的离子积/)).toBeInTheDocument()
    expect(within(detail).getByRole('link')).toHaveAttribute('href', expect.stringMatching(/^https:/))
    expect(within(detail).queryByRole('button', { name: '播放此反应场景' })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: '只看可播放反应' }))
    expect(screen.queryByRole('button', { name: /磷酸铁.*方程式资料/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /离子归中.*可播放/ }))
    fireEvent.click(screen.getByRole('button', { name: '播放此反应场景' }))
    expect(open).toHaveBeenCalledExactlyOnceWith('rx-iron-comproportionation')
    fireEvent.change(screen.getByRole('textbox', { name: '按条件筛选' }), { target: { value: '没有匹配反应的条件' } })
    expect(screen.getByText('当前条件下没有匹配的反应。')).toBeInTheDocument()
  })

  it('recomputes alternative paths and removes unavailable endpoints when the filter changes', () => {
    render(<ReactionNetwork onOpenReaction={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '碳 C' }))
    const routes = within(screen.getByRole('region', { name: '多步转化' }))
    fireEvent.change(routes.getByRole('combobox', { name: '起点' }), { target: { value: 'ethene@g' } })
    fireEvent.change(routes.getByRole('combobox', { name: '终点' }), { target: { value: 'carbon-dioxide@g' } })
    expect(routes.getAllByRole('heading', { name: '1 步转化' })).toHaveLength(2)
    expect(routes.getByRole('button', { name: /二氧化碳气相加氢生成乙烯的题设净式/ })).toBeInTheDocument()
    expect(routes.getAllByRole('heading', { name: '2 步转化' }).length).toBeGreaterThan(0)
    fireEvent.click(routes.getByRole('button', { name: '乙烯催化加氢' }))
    expect(within(screen.getByRole('article', { name: '所选反应' })).getByRole('heading')).toHaveTextContent('乙烯催化加氢')
    fireEvent.click(screen.getByRole('checkbox', { name: '只看可播放反应' }))
    expect(routes.getByRole('combobox', { name: '起点' })).toHaveValue('ethene@g')
    expect(routes.getByRole('combobox', { name: '终点' })).toHaveValue('carbon-dioxide@g')
    expect(routes.getByRole('status')).toHaveTextContent('当前筛选中未找到五步以内的连接。')
    expect(routes.queryByRole('heading', { name: '1 步转化' })).toBeNull()

    fireEvent.click(screen.getByRole('checkbox', { name: '只看可播放反应' }))
    fireEvent.change(routes.getByRole('combobox', { name: '终点' }), { target: { value: 'ethanol@l' } })
    expect(routes.getByRole('combobox', { name: '终点' })).toHaveValue('ethanol@l')
    fireEvent.click(screen.getByRole('checkbox', { name: '只看可播放反应' }))
    expect(routes.getByRole('combobox', { name: '终点' })).toHaveValue('')
  })

  it('loads the reviewed sulfur route across acid ionization and salt equilibrium', () => {
    render(<ReactionNetwork onOpenReaction={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '硫 S' }))
    expect(screen.getByRole('button', { name: /硫酸银溶解平衡/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /硫酸的第一步电离/ })).toBeInTheDocument()
    const routes = within(screen.getByRole('region', { name: '多步转化' }))
    fireEvent.change(routes.getByRole('combobox', { name: '起点' }), { target: { value: 'sulfuric-acid@aq' } })
    fireEvent.change(routes.getByRole('combobox', { name: '终点' }), { target: { value: 'silver-sulfate@s' } })
    const textbookPath = routes.getAllByRole('article').find((route) =>
      within(route).queryByRole('button', { name: '硫酸氢根电离' }) !== null)
    expect(textbookPath).toBeDefined()
    const steps = within(textbookPath!)
    expect(steps.getByRole('heading', { name: '3 步转化' })).toBeInTheDocument()
    expect(steps.getByRole('button', { name: '硫酸的第一步电离' })).toBeInTheDocument()
    expect(steps.getByRole('button', { name: '硫酸银溶解平衡（逆向）' })).toBeInTheDocument()
    fireEvent.change(routes.getByRole('combobox', { name: '起点' }), { target: { value: 'silver-sulfate@s' } })
    fireEvent.change(routes.getByRole('combobox', { name: '终点' }), { target: { value: 'sulfuric-acid@aq' } })
    expect(routes.getByText('当前筛选中未找到五步以内的连接。')).toBeInTheDocument()
  })
})
