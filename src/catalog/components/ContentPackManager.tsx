import type { ContentPackManifest } from '../schema'
import { installedExtensionPacks, setExtensionInstalled } from '../api'

export function ContentPackManager({ packs, onChanged }: { packs: ContentPackManifest[]; onChanged: () => void }) {
  const installed = installedExtensionPacks()
  return <section className="pack-manager" aria-labelledby="pack-heading">
    <div className="catalog-section-heading"><div><span>CONTENT PACKS</span><h2 id="pack-heading">内容包管理</h2></div><p>所有实体随站点发布；扩展包需显式启用后才读取实体与大型结构。</p></div>
    <div className="pack-grid">{packs.map((pack) => {
      const active = pack.tier === 'core' || installed.includes(pack.packId)
      return <article key={pack.packId}>
        <div><b>{pack.packId}</b><span>{pack.tier === 'core' ? '核心包 · 不可停用' : '随站点发布的扩展展示包'}</span></div>
        <dl><div><dt>版本</dt><dd>{pack.packVersion}</dd></div><div><dt>结构数</dt><dd>{pack.entityIds.length}</dd></div><div><dt>大小</dt><dd>{(pack.totalBytes / 1024).toFixed(1)} KiB</dd></div><div><dt>来源</dt><dd>{Object.keys(pack.sourceReleases).join(' · ')}</dd></div><div><dt>状态</dt><dd>{active ? '已安装' : '未安装'}</dd></div></dl>
        {pack.tier === 'extension' && <button onClick={() => { setExtensionInstalled(pack.packId, !active); onChanged() }}>{active ? '停用扩展包' : '启用扩展包'}</button>}
      </article>
    })}</div>
  </section>
}
