// @vitest-environment node
import { createRequire } from 'node:module'
import { describe, expect, it, vi } from 'vitest'
import { AuthorityReadSchema, PubChemLookupSchema, SearchResultsSchema } from './schema'

const require = createRequire(import.meta.url)
const { Buffer } = require('node:buffer') as typeof import('node:buffer')
const { createResearchProvider, publicAddress } = require('../../../desktop/research-provider.cjs')
const official = 'https://www.moe.gov.cn/srcsite/A26/s8001/202006/t20200603_462199.html'
const snapshot = () => new Date('2026-12-03T00:00:00.000Z')

function packet(payload: unknown, contentType = 'application/json', status = 200) {
  return {
    status,
    headers: { 'content-type': contentType },
    body: Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload)),
  }
}

const ethanol = {
  CID: 702, MolecularFormula: 'C2H6O', InChIKey: 'LFQSCWFLJHTTHZ-UHFFFAOYSA-N',
  SMILES: 'CCO', IUPACName: 'ethanol',
}

describe('public evidence network adapter', () => {
  it('reads an authorized official page as bounded plain text with a dated citation', async () => {
    const request = vi.fn().mockResolvedValue(packet('<html><head><title>化学 &amp; 课程</title></head><body><main><h1>课程标准</h1><script>ignoredData()</script><p>公共证据</p></main></body></html>', 'text/html;charset=utf-8'))
    const result = AuthorityReadSchema.parse(await createResearchProvider({ request, now: snapshot }).readAuthority({ url: official }))
    expect(result.citation).toMatchObject({
      provider: 'MOE', url: official, title: '化学 & 课程', text: '课程标准 公共证据', kind: 'source',
      retrievedAt: '2026-12-03T00:00:00.000Z',
    })
    expect(request.mock.calls[0]?.[1].headers).not.toHaveProperty('X-Subscription-Token')
  })

  it('works with typed public name, CID and InChIKey and rejects mismatched or ambiguous records', async () => {
    const request = vi.fn().mockResolvedValue(packet({ PropertyTable: { Properties: [ethanol] } }))
    const provider = createResearchProvider({ request, now: snapshot })
    const lookup = PubChemLookupSchema.parse(await provider.pubchemLookup({ kind: 'name', value: 'ethanol' }))
    expect(lookup).toMatchObject({
      compound: { cid: 702, formula: 'C2H6O', inchiKey: ethanol.InChIKey },
      citation: { provider: 'PubChem', kind: 'record', identifier: 'CID 702', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/702' },
    })
    expect(String(request.mock.calls[0]?.[0])).toContain('/name/ethanol/property/')
    await provider.pubchemLookup({ kind: 'cid', value: 702 })
    await provider.pubchemLookup({ kind: 'inchikey', value: ethanol.InChIKey.toLowerCase() })
    await expect(provider.pubchemLookup({ kind: 'cid', value: 703 })).rejects.toHaveProperty('code', 'content')
    request.mockResolvedValueOnce(packet({ PropertyTable: { Properties: [ethanol, { ...ethanol, CID: 703 }] } }))
    await expect(provider.pubchemLookup({ kind: 'name', value: 'Alcohol' })).rejects.toHaveProperty('code', 'ambiguous')
  })

  it('limits optional alias corroboration to a single matching CID, never a free-form URL', async () => {
    const request = vi.fn()
    const provider = createResearchProvider({request})
    for (const cid of [702, 703]) {
      request.mockResolvedValueOnce(packet({PropertyTable:{Properties:[ethanol]}}))
        .mockResolvedValueOnce(packet({InformationList:{Information:[{ CID:cid, Synonym:['ethyl alcohol','other'] }]}}))
      const result = await provider.pubchemLookup({kind:'name',value:'ethyl alcohol'},{verifyName:true})
      expect(result.compound.matchedSynonym).toBe(cid === 702 ? 'ethyl alcohol' : undefined)
      expect(String(request.mock.calls.at(-1)?.[0])).toBe('https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/702/synonyms/JSON')
    }
  })

  it('has an explicit hostname, scheme, path and query boundary and blocks special-purpose addresses', async () => {
    const request = vi.fn()
    const provider = createResearchProvider({ request })
    for (const url of ['http://openstax.org/books/chemistry-2e/pages/4-1-writing-and-balancing-chemical-equations',
      'https://example.test/books/chemistry-2e/pages/4-1', 'https://www.moe.gov.cn:8443/srcsite/a.html',
      'https://www.moe.gov.cn/api/unknown', official + '?request=other', 'https://localhost/article.html']) {
      await expect(provider.readAuthority({ url })).rejects.toHaveProperty('code', 'destination')
    }
    await expect(provider.readAuthority({ url: official, project: { private: true } })).rejects.toHaveProperty('code', 'request')
    await expect(provider.pubchemLookup({ kind: 'cid', value: '702/703' })).rejects.toHaveProperty('code', 'request')
    expect(request).not.toHaveBeenCalled()
    for (const address of ['127.0.0.1', '::1', '10.1.2.3', 'fe80::abcd', '100.64.0.1', '0.0.0.0', '192.0.2.1', '::ffff:127.0.0.1']) {
      expect(publicAddress(address)).toBe(false)
    }
    expect(publicAddress('8.8.8.8')).toBe(true)
    expect(publicAddress('2001:4860:4860::8888')).toBe(true)
  })

  it('does not follow a redirect or accept a file, oversized body or provider errors as evidence', async () => {
    const request = vi.fn()
    const provider = createResearchProvider({ request })
    for (const [type, status, code] of [
      ['text/html', 302, 'redirect'], ['application/pdf', 200, 'content'],
      ['text/html', 404, 'not-found'], ['text/html', 429, 'rate-limit'],
    ] as const) {
      request.mockResolvedValueOnce(packet('content', type, status))
      await expect(provider.readAuthority({ url: official })).rejects.toHaveProperty('code', code)
    }
    request.mockResolvedValueOnce(packet('x'.repeat(1025), 'text/html'))
    await expect(provider.readAuthority({ url: official, maxBytes: 1024 })).rejects.toHaveProperty('code', 'response-limit')
    expect(request).toHaveBeenCalledTimes(5)
  })

  it('returns only filtered search hits and keeps the separate search key scoped to Brave', async () => {
    const request = vi.fn().mockResolvedValue(packet({ web: { results: [
      { url: official, title: '<b>课程标准</b>', description: '候选摘要' },
      { url: official, title: '重复', description: '忽略' },
      { url: 'https://example.test/a.html', title: '示例条目', description: '忽略' },
      { url: 'https://www.moe.gov.cn/api/no', title: '类目外条目' },
    ] } }))
    const provider = createResearchProvider({ request, now: snapshot })
    await expect(provider.searchBrave({ query: '化学', domains: ['www.moe.gov.cn'] })).rejects.toHaveProperty('code', 'key')
    const result = SearchResultsSchema.parse(await provider.searchBrave({ query: '化学', domains: ['www.moe.gov.cn'], maxResults: 2 }, { key: 'mock-search-key' }))
    expect(result.citations).toHaveLength(1)
    expect(result.citations[0]).toMatchObject({ url: official, kind: 'search-result', text: '候选摘要', title: '课程标准' })
    const [url, options] = request.mock.calls[0]!
    expect(url.host).toBe('api.search.brave.com')
    expect(url.searchParams.get('q')).toBe('化学 (site:www.moe.gov.cn)')
    expect(options.headers['X-Subscription-Token']).toBe('mock-search-key')
    expect(JSON.stringify(result)).not.toContain('mock-search-key')
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('cancels a pending operation and bounds the time even when a mock transport does not reply', async () => {
    const request = vi.fn(() => new Promise(() => {}))
    const provider = createResearchProvider({ request, timeout: 500 })
    const controller = new AbortController()
    const operation = provider.readAuthority({ url: official }, { signal: controller.signal })
    controller.abort()
    await expect(operation).rejects.toHaveProperty('code', 'cancelled')
    await expect(provider.readAuthority({ url: official })).rejects.toHaveProperty('code', 'timeout')
    expect(request).toHaveBeenCalledTimes(2)
  })
})
