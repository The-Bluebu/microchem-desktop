'use strict';

const https = require('node:https');
const { Buffer } = require('node:buffer');
const { TextDecoder } = require('node:util');
const dns = require('node:dns');
const { BlockList, isIP } = require('node:net');

const DEFAULT_TIMEOUT = 12_000;
const DOCUMENT_LIMIT = 512 * 1024;
const JSON_LIMIT = 128 * 1024;
const PUBCHEM_PROPERTIES = 'MolecularFormula,InChIKey,SMILES,IUPACName';
const BRAVE_HOST = 'api.search.brave.com';
const MAX_CITATION_TEXT = 8_000;

const authorityRoutes = new Map(Object.entries({
  'www.moe.gov.cn': { provider: 'MOE', paths: /^\/(?:srcsite|jyb_xwfb|s[0-9][0-9a-z_-]*)\/[a-z0-9_./-]+\.s?html$/i },
  'www.jseea.cn': { provider: 'JSEEA', paths: /^\/[a-z0-9_./-]+\.s?html$/i },
  'www.pep.com.cn': { provider: 'PEP', paths: /^\/(?:products|kb|zx|c)\/[a-z0-9_./-]+\.s?html$/i },
  'www.cnterm.cn': { provider: 'CNTERM', paths: /^\/(?:sd|sdgb|newsite)\/[a-z0-9_./-]+\.s?html$/i },
  'pubchem.ncbi.nlm.nih.gov': { provider: 'PubChem', paths: /^\/compound\/[1-9]\d{0,8}\/?$/ },
  'www.crystallography.net': { provider: 'COD', paths: /^\/cod\/[1-9]\d{6}\.html$/ },
  'webbook.nist.gov': { provider: 'NIST', paths: /^\/cgi\/cbook\.cgi$/, query: 'nist' },
  'goldbook.iupac.org': { provider: 'IUPAC', paths: /^\/terms\/view\/[A-Z]\d{5}(?:\/html)?\/?$/ },
  'edu.rsc.org': { provider: 'RSC', paths: /^\/[a-z0-9_-]+\/[a-z0-9_./-]+\.article$/i },
  'phet.colorado.edu': { provider: 'PhET', paths: /^\/(?:[a-z]{2}(?:_[A-Z]{2})?\/)?simulations\/[a-z0-9-]+\/?$/ },
  'openstax.org': { provider: 'OpenStax', paths: /^\/books\/chemistry(?:-2e)?\/pages\/[a-z0-9-]+\/?$/ },
}));
const searchDomains = Object.freeze([...authorityRoutes.keys()]);
const defaultDomains = ['www.moe.gov.cn', 'www.jseea.cn', 'openstax.org', 'edu.rsc.org', 'goldbook.iupac.org'];

class ResearchError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ResearchError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new ResearchError(code, message);
}

function plain(value, keys) {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    Object.keys(value).every((key) => keys.includes(key));
}

function integer(value, minimum, maximum) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

function normalizeInput(value, limit) {
  return typeof value === 'string' && value.length <= limit
    ? value.normalize('NFKC').trim()
    : '';
}

function authorityUrl(value) {
  if (typeof value !== 'string' || value.length > 1_024 || !/^https:\/\//.test(value) ||
      /[\u0000-\u0020\u007f\\#%]/.test(value) || /(?:^|\/)\.{1,2}(?:\/|$)/.test(value)) {
    fail('destination', '请使用支持的机构资料页 HTTPS 地址。');
  }
  let address;
  try { address = new URL(value); } catch { fail('destination', '公开资料地址无效。'); }
  const route = authorityRoutes.get(address.hostname);
  if (address.protocol !== 'https:' || address.port || address.username || address.password ||
      !route || !route.paths.test(address.pathname)) {
    fail('destination', '此地址超出公开资料白名单。');
  }
  if (route.query === 'nist') {
    const entries = [...address.searchParams];
    const unique = new Set(entries.map(([key]) => key));
    if (entries.length < 1 || entries.length > 3 || unique.size !== entries.length ||
        !/^C[1-9]\d{1,11}$/.test(address.searchParams.get('ID') || '') ||
        entries.some(([key, item]) => key !== 'ID' && (key !== 'Units' || !/^(SI|CAL)$/.test(item))
          && (key !== 'Mask' || !/^[1-9A-Fa-f][0-9A-Fa-f]{0,5}$/.test(item)))) {
      fail('destination', 'NIST 仅读取有确定化合物编号的公开条目。');
    }
  } else if (address.search) {
    fail('destination', '此资料页地址不能附带查询参数。');
  }
  return { address, provider: route.provider };
}

const specialIpv4 = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) specialIpv4.addSubnet(address, prefix, 'ipv4');

const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');
const specialIpv6 = new BlockList();
for (const [address, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
]) specialIpv6.addSubnet(address, prefix, 'ipv6');

function publicAddress(address) {
  switch (isIP(address)) {
    case 4: return !specialIpv4.check(address, 'ipv4');
    case 6: return globalIpv6.check(address, 'ipv6') && !specialIpv6.check(address, 'ipv6');
    default: return false;
  }
}

function lookupPublicAddress(host, options, callback) {
  // This resolver feeds the socket directly. Resolving first and then using an implicit
  // second lookup at connection time would discard the result of this validation.
  dns.lookup(host, { all: true, family: options.family || 0 }, (error, records) => {
    if (error) return callback(error);
    if (!records.length || records.some((record) => !publicAddress(record.address))) {
      return callback(new ResearchError('destination', '该资料站点解析到不可访问的网络地址。'));
    }
    if (options.all) return callback(null, records);
    return callback(null, records[0].address, records[0].family);
  });
}

const directAgent = new https.Agent({ keepAlive: false, lookup: lookupPublicAddress, maxSockets: 4 });

function httpsGet(url, { headers, signal, timeout, maxBytes }) {
  return new Promise((resolve, reject) => {
    let timer;
    const clean = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); };
    const abort = () => request.destroy(new ResearchError('cancelled', '已取消资料查找。'));
    const request = https.get(url, {
      agent: directAgent, lookup: lookupPublicAddress, headers: { ...headers, 'Accept-Encoding': 'identity' },
    }, (response) => {
      const status = response.statusCode ?? 0;
      if (status < 200 || status >= 300) {
        clean();
        response.destroy();
        resolve({ status, headers: response.headers, body: Buffer.alloc(0) });
        return;
      }
      const declared = response.headers['content-length'];
      const encoding = response.headers['content-encoding'];
      if ((declared !== undefined && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) ||
          (encoding !== undefined && encoding.toLowerCase() !== 'identity')) {
        clean();
        response.destroy();
        reject(new ResearchError('response-limit', '资料响应超出大小限制或使用不支持的编码。'));
        return;
      }
      let received = 0;
      const chunks = [];
      response.on('data', (chunk) => {
        received += chunk.length;
        if (received > maxBytes) {
          request.destroy(new ResearchError('response-limit', '资料响应超出大小限制。'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => {
        clean();
        resolve({ status, headers: response.headers, body: Buffer.concat(chunks, received) });
      });
      response.on('error', (error) => {
        clean();
        reject(error);
      });
    });
    request.on('error', (error) => { clean(); reject(error); });
    timer = setTimeout(() => request.destroy(new ResearchError('timeout', '公开资料站点响应超时。')), timeout);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}

function compact(value, limit) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, limit)
    : '';
}

function textWithoutMarkup(markup, maxLength = MAX_CITATION_TEXT) {
  const encoded = markup
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(?:script|style|noscript|template)\b[^>]*>[\s\S]*?<\/(?:script|style|noscript|template)\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#(\d{1,7})|#x([a-fA-F\d]{1,6})|(amp|lt|gt|quot|apos|nbsp));/g, (_, decimal, hex, entity) => {
      if (entity) return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[entity];
      const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
      return code >= 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ' ';
    });
  return compact(encoded, maxLength);
}

function parseJson(body) {
  try { return JSON.parse(body.toString('utf8')); }
  catch { fail('content', '资料站点未返回可解析的数据。'); }
}

function compoundInput(input) {
  if (!plain(input, ['kind', 'value'])) fail('request', '请输入公开的物质查询字段。');
  const raw = input.value;
  if (input.kind === 'cid') {
    const key = typeof raw === 'number' ? String(raw) : normalizeInput(raw, 9);
    if (/^[1-9]\d{0,8}$/.test(key)) return ['cid', key];
  } else if (input.kind === 'inchikey') {
    const key = normalizeInput(raw, 27).toUpperCase();
    if (/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/.test(key)) return ['inchikey', key];
  } else if (input.kind === 'name') {
    const key = normalizeInput(raw, 96);
    if (/^[\p{L}\p{N}][\p{L}\p{N}\p{M}()+,\-._' ]{0,95}$/u.test(key)) return ['name', key];
  }
  fail('request', '请输入 1–9 位 CID、标准 InChIKey 或简短物质名称。');
}

function braveInput(input) {
  if (!plain(input, ['query', 'domains', 'maxResults'])) fail('request', '搜索只接受已预览的查询词、资料站点和条数。');
  const query = normalizeInput(input.query, 220);
  if (!query || /(?:\bsite:|https?:\/\/|[\\\u0000-\u001f\u007f])/i.test(query)) {
    fail('request', '请输入普通搜索词并通过站点选项限定查询。');
  }
  const domains = input.domains ?? defaultDomains;
  if (!Array.isArray(domains) || domains.length < 1 || domains.length > 5 ||
      domains.some((domain) => typeof domain !== 'string' || !authorityRoutes.has(domain)) ||
      new Set(domains).size !== domains.length) fail('request', '查询站点超出白名单。');
  const maxResults = input.maxResults ?? 5;
  if (!integer(maxResults, 1, 10)) fail('request', '搜索条数应为 1–10。');
  return { query, domains, maxResults };
}

function createResearchProvider({ request = httpsGet, now = () => new Date(), timeout = DEFAULT_TIMEOUT } = {}) {
  if (!integer(timeout, 500, 30_000)) throw new TypeError('Research timeout must be 500–30000 ms.');
  function citation({ address, provider, title, text, kind, identifier }) {
    return { url: address.href, provider, title, text, kind, retrievedAt: now().toISOString(),
      ...(identifier ? { identifier } : {}) };
  }
  async function get(url, { signal, maxBytes = JSON_LIMIT, acceptJson = true, braveKey } = {}) {
    if (signal?.aborted) fail('cancelled', '已取消资料查找。');
    const headers = {
      Accept: acceptJson ? 'application/json' : 'text/html,text/plain;q=0.9',
      'User-Agent': 'MicrochemDesktop/6.0 (+offline-first chemistry education)',
    };
    if (braveKey !== undefined) {
      if (url.hostname !== BRAVE_HOST) fail('destination', '搜索凭据目标无效。');
      headers['X-Subscription-Token'] = braveKey;
    }
    const controller = new AbortController();
    const abort = () => controller.abort(new ResearchError('cancelled', '已取消资料查找。'));
    const timer = setTimeout(() => controller.abort(new ResearchError('timeout', '公开资料站点响应超时。')), timeout);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    let response;
    const wait = new Promise((_, reject) => {
      if (controller.signal.aborted) reject(controller.signal.reason);
      else controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
    });
    try {
      response = await Promise.race([wait, request(url, { headers, signal: controller.signal, timeout, maxBytes })]);
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason;
      if (error instanceof ResearchError) throw error;
      fail('network', '公开资料站点连接失败。');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    if (response.status >= 300 && response.status < 400) fail('redirect', '该资料页返回了重定向。请通过已核对的目标地址重试。');
    if (response.status === 404) fail('not-found', '未找到对应公开记录。');
    if (response.status === 401 || response.status === 403) fail('access', '公开资料服务拒绝了请求。');
    if (response.status === 429) fail('rate-limit', '公开资料服务限流，请稍后重试。');
    if (response.status !== 200) fail('upstream', '公开资料服务暂时不可用。');
    if (!Buffer.isBuffer(response.body) || response.body.length > maxBytes) fail('response-limit', '资料响应超出大小限制。');
    const contentType = String(response.headers?.['content-type'] ?? '');
    if (acceptJson ? !/^application\/(?:json|[\w.-]+\+json)(?:;|$)/i.test(contentType)
      : !/^text\/(?:html|plain)(?:;|$)/i.test(contentType)) fail('content', '资料类型超出可读取范围。');
    return { body: response.body, contentType };
  }

  async function pubchemLookup(input, { signal, verifyName = false } = {}) {
    const [kind, key] = compoundInput(input);
    const address = new URL('https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/' + kind + '/' +
      encodeURIComponent(key) + '/property/' + PUBCHEM_PROPERTIES + '/JSON');
    const { body } = await get(address, { signal });
    const properties = parseJson(body)?.PropertyTable?.Properties;
    if (!Array.isArray(properties) || properties.length === 0) fail('not-found', '未找到对应 PubChem 结构记录。');
    if (properties.length !== 1) fail('ambiguous', '此名称对应多个记录。请选择准确的 PubChem CID 或 InChIKey。');
    const item = properties[0];
    const compound = {
      cid: item?.CID,
      formula: compact(item?.MolecularFormula, 100),
      inchiKey: compact(item?.InChIKey, 27),
      smiles: compact(item?.SMILES ?? item?.IsomericSMILES ?? item?.CanonicalSMILES ?? item?.ConnectivitySMILES, 500),
      iupacName: compact(item?.IUPACName, 300),
    };
    if (!integer(compound.cid, 1, 999_999_999) || !/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/.test(compound.inchiKey) ||
        !compound.formula || (kind === 'cid' && String(compound.cid) !== key) ||
        (kind === 'inchikey' && compound.inchiKey !== key)) fail('content', 'PubChem 返回的记录身份未能核对。');
    // UI.2 may verify a public name against the same record. The second
    // address contains only a validated numeric CID, never free-form text.
    if (verifyName && kind === 'name' && key !== compound.iupacName) {
      try {
        const aliases = new URL('https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/' + compound.cid + '/synonyms/JSON');
        const response = await get(aliases, { signal });
        const rows = parseJson(response.body)?.InformationList?.Information;
        const row = Array.isArray(rows) && rows.length === 1 ? rows[0] : undefined;
        if (row?.CID === compound.cid && Array.isArray(row.Synonym)) {
          const match = row.Synonym.find(name => typeof name === 'string' && name.length <= 96 &&
            (name.normalize('NFKC').trim() === key.normalize('NFKC').trim() ||
              (/^[A-Za-z]{5,}$/.test(key) && name.toLowerCase() === key.toLowerCase())));
          if (match) compound.matchedSynonym = match;
        }
      } catch (error) {
        if (signal?.aborted) throw error;
        // Missing or unreadable aliases cannot promote a candidate.
      }
    }
    return {
      compound,
      citation: citation({
        address: new URL('https://pubchem.ncbi.nlm.nih.gov/compound/' + compound.cid),
        provider: 'PubChem', title: compound.iupacName || 'PubChem CID ' + compound.cid,
        identifier: 'CID ' + compound.cid, kind: 'record',
        text: [compound.formula, compound.inchiKey, compound.smiles, compound.iupacName].filter(Boolean).join(' · '),
      }),
    };
  }

  async function readAuthority(input, { signal } = {}) {
    if (!plain(input, ['url', 'maxBytes'])) fail('request', '读取公开资料仅支持 URL 和体积上限。');
    const maxBytes = input.maxBytes ?? DOCUMENT_LIMIT;
    if (!integer(maxBytes, 1_024, DOCUMENT_LIMIT)) fail('request', '资料体积上限应为 1–512 KiB。');
    const { address, provider } = authorityUrl(input.url);
    const { body, contentType } = await get(address, { signal, maxBytes, acceptJson: false });
    const meta = body.subarray(0, 4_096).toString('latin1');
    const charset = (contentType.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]
      || meta.match(/<meta\b[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1] || 'utf-8').toLowerCase();
    let decoded;
    try { decoded = new TextDecoder(charset, { fatal: false }).decode(body); }
    catch { fail('content', '公开资料使用无法识别的文字编码。'); }
    const html = /^text\/html/i.test(contentType);
    const title = (html ? textWithoutMarkup(decoded.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] ?? '', 240) : '') ||
      address.hostname + address.pathname;
    const text = html
      ? textWithoutMarkup(decoded.match(/<(?:article|main)\b[^>]*>([\s\S]*?)<\/(?:article|main)\s*>/i)?.[1]
        ?? decoded.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1] ?? decoded)
      : compact(decoded, MAX_CITATION_TEXT);
    if (!text) fail('content', '该资料页目前没有可读取的正文。');
    return { citation: citation({ address, provider, title, text, kind: 'source' }) };
  }

  async function searchBrave(input, { key, signal } = {}) {
    const { query, domains, maxResults } = braveInput(input);
    if (typeof key !== 'string' || !/^[\x21-\x7e]{8,256}$/.test(key)) {
      fail('key', '请单独配置有效的 Brave Search 凭据。');
    }
    const queryWithSites = query + ' (' + domains.map((domain) => 'site:' + domain).join(' OR ') + ')';
    const address = new URL('https://' + BRAVE_HOST + '/res/v1/web/search');
    address.searchParams.set('q', queryWithSites);
    address.searchParams.set('count', String(maxResults));
    address.searchParams.set('safesearch', 'strict');
    const { body } = await get(address, { signal, braveKey: key });
    const items = parseJson(body)?.web?.results;
    if (items !== undefined && !Array.isArray(items)) fail('content', '搜索服务返回的资料索引格式无效。');
    const citations = [];
    const seen = new Set();
    for (const item of (items ?? []).slice(0, 40)) {
      let page;
      try { page = authorityUrl(item?.url); } catch { continue; }
      if (!domains.includes(page.address.hostname) || seen.has(page.address.href)) continue;
      const title = textWithoutMarkup(compact(item?.title, 600), 240);
      if (!title) continue;
      seen.add(page.address.href);
      citations.push(citation({ ...page, title, text: textWithoutMarkup(compact(item?.description, 2_000), 1_000), kind: 'search-result' }));
      if (citations.length === maxResults) break;
    }
    return { citations };
  }

  return { pubchemLookup, readAuthority, searchBrave };
}

module.exports = { createResearchProvider, ResearchError, authorityUrl, searchDomains, publicAddress };
