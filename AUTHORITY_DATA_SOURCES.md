# 权威结构数据源

更新核对日期：2026-09-09。资料库只下载科学数据并在本站统一展示，不 iframe 外站，也不复制外站页面样式。

| 来源 | 本项目用途 | 许可/治理 | 获取策略 |
| --- | --- | --- | --- |
| PubChem | 小分子标识符、连接关系、可用的计算 3D 构象 | PubChem 聚合多提交方；不能把所有扩展注释笼统声明为公共领域。首包仅发布结构记录，并保留 CID、来源说明和逐条哈希 | 小清单 PUG REST ≤5 req/s；大规模改用官方 FTP/bulk |
| ChEBI | 3-star 规范名称、式、净电荷、InChI/InChIKey | CC BY 4.0；保留 ChEBI Curation Team / EMBL-EBI 署名。3-star 不等于本站教师审核 | 小清单 REST；扩容用月度 3-star SDF/bulk |
| COD | 无机物、矿物和典型晶体 CIF | CC0 1.0；仍保留 COD ID、原论文作者与书目信息 | 人工清单式 CIF；gemmi 验证晶胞与 atom_site |
| RCSB PDB / wwPDB | 少量蛋白质、DNA 展示样例 | PDB 档案与 API 为 CC0 1.0；尽可能署名原沉积者与论文 | 显式扩展包；全部 out-of-scope |
| NIST Chemistry WebBook | 光谱/热化学外链参考 | 不批量复制页面文本、谱图或图片 | 不作为三维结构源 |
| Materials Project | 暂缓 | 尚未完成服务条款、认证和再分发审查 | 当前适配器不存在 |

官方域名在 `catalog/sources/base.py` 白名单内；只允许 HTTPS、拒绝重定向、限制单文件 25 MiB，并检查响应类型。企业 Windows 证书环境可设置 `MICROCHEM_FETCH_BACKEND=curl` 使用系统信任库；默认 httpx 仍严格验证 TLS。

2026.09.2 的概念候选来自 ChEBI 官方 `chebi_3_stars.sdf.gz` 2026-09 月度文件（本地 SHA-256 `306927a5621d8e0635dfbf1e4dda9c96676348ba646e896b35d2301834560119`）。最终身份另经 PubChem PUG REST 属性 JSON/SDF 核验。COD 使用官方 REST search 与 CIF，PDB 使用 RCSB Data API 与官方 mmCIF；网页标题从不作为身份确认依据。

## 方解石热重读图

Kemp、Lewis 与 Rushton，2022，Applied Geochemistry 146，105465，图 2a。方解石实测 TGA 轨迹按图示相对质量尺度数字化选取 34 点，附原作者、版权标注、原文实验条件和数字化误差范围。改绘数据保留 CC BY 4.0 许可。 [原始论文](https://doi.org/10.1016/j.apgeochem.2022.105465) · [许可](https://creativecommons.org/licenses/by/4.0/)

## UI.2 preview.5 公开物质名称对照

《国家基本药物目录》（2018 年版）第一部分，[原始发布页](https://www.gov.cn/zhengce/zhengceku/2018-12/31/content_5435470.htm)。仅选取 117 条单行中英文名称及条目号、页码，详见 src/ui2/draft-sandbox/public-names.ts。名称用于检索，不能代替 PubChem 返回名称、分子式、InChIKey 和本机构象校验。未内置该来源的结构或坐标。
