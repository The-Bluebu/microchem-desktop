const CACHE = 'micro-chemistry-stage-v12-reaction-v3'
const CURRICULUM = ['curriculum_topics', 'textbook_mappings', 'exam_evidence', 'reaction_topics']
  .map((name) => '/curriculum/' + name + '.json')
const STRUCTURES = ['/structures/ch4.xyz', '/structures/nh3.xyz', '/structures/h2o.xyz', '/structures/co2.xyz', '/structures/diamond.xyz', '/structures/graphite.xyz']
const CATALOG_INDEXES = [
  '/content-packs/core-molecules/manifest.json', '/content-packs/core-molecules/entities.json', '/content-packs/core-molecules/index.jsonl',
  '/content-packs/core-crystals/manifest.json', '/content-packs/core-crystals/entities.json', '/content-packs/core-crystals/index.jsonl',
  '/content-packs/biomolecule-gallery/manifest.json',
  '/crystal-library/v1/manifest.json', '/crystal-library/v1/index.json', '/crystal-library/v1/scene-metadata.json',
]
self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE)
  const htmlResponse = await fetch('/', { cache: 'reload' })
  if (!htmlResponse.ok || htmlResponse.redirected || new URL(htmlResponse.url).pathname === '/teacher-login') { await self.skipWaiting(); return }
  const html = await htmlResponse.clone().text()
  await cache.put('/', htmlResponse.clone())
  await cache.put('/index.html', htmlResponse)
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
  await Promise.all([...new Set([...STRUCTURES, ...CATALOG_INDEXES, ...CURRICULUM, ...assets])].map(async (url) => {
    const response = await fetch(url, { cache: 'reload' })
    if (!response.ok) throw new Error(`Offline precache failed: ${url}`)
    await cache.put(url, response)
  }))
  const crystals = await (await cache.match('/crystal-library/v1/manifest.json')).json()
  // The complete small local cell package is pre-cached; no network lookup at runtime.
  for (const relative of Object.keys(crystals.assetHashes)) {
    const url = '/crystal-library/v1/' + relative
    const response = await fetch(url, { cache: 'reload' })
    if (!response.ok) throw new Error(`Offline crystal precache failed: ${relative}`)
    await cache.put(url, response)
  }
  const crystalIndex = await (await cache.match('/crystal-library/v1/index.json')).json()
  for (const item of crystalIndex.filter(item => item.assetPath)) {
    const url = `/crystal-library/v1/previews/${item.structureId}.png`
    const response = await fetch(url, { cache: 'reload' })
    if (!response.ok) throw new Error(`Offline crystal thumbnail failed: ${item.structureId}`)
    await cache.put(url, response)
  }
  await self.skipWaiting()
})()))
self.addEventListener('activate', (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('micro-chemistry-') && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())))
self.addEventListener('message', (event) => {
  if (event.data?.type === 'CHEM_LOGOUT') event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('micro-chemistry-')).map((key) => caches.delete(key)))))
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/teacher-login' || url.pathname === '/trial-login.js') return
  event.respondWith((async () => {
    const path = new URL(event.request.url).pathname
    // Navigations must see the current deployment while online. Cache-first HTML can
    // reference obsolete hashed chunks and leave React with an empty root.
    if (event.request.mode === 'navigate') {
      try {
        const response = await fetch(event.request)
        if (response.ok && !response.redirected && new URL(response.url).pathname !== '/teacher-login') {
          const cache = await caches.open(CACHE)
          await cache.put('/', response.clone())
          await cache.put('/index.html', response.clone())
        }
        return response
      } catch {
        const cache = await caches.open(CACHE)
        return (await cache.match('/index.html')) || (await cache.match('/')) || Response.error()
      }
    }
    if (!['/assets/', '/structures/', '/content-packs/', '/crystal-library/', '/curriculum/'].some((prefix) => path.startsWith(prefix))) return fetch(event.request)
    const cache = await caches.open(CACHE)
    const cached = await cache.match(event.request)
    if (cached) return cached
    try {
      const response = await fetch(event.request)
      if (response.ok && !response.redirected) {
        await cache.put(event.request, response.clone())
      }
      return response
    } catch {
      return Response.error()
    }
  })())
})
