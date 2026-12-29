[简体中文](README.md)　|　[English](README.en.md)

# Microchem

## 尽精微，见万象。

**Public Preview　·　6.1.0-ui2.preview.5　·　Windows x64**

为化学课堂设计的智能科学工作台。用一句话提出问题，让教学助手调用科学工具，把结果放到可以旋转、暂停、测量的画布上。

[☉ 产品官网](https://the-bluebu.github.io/microchem-desktop/)　·　[下载 Windows x64 压缩包](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5/Microchem-6.1.0-ui2.preview.5-win-x64.zip) · [Windows Guide](DOWNLOAD.md)　·　[GitHub Releases](https://github.com/The-Bluebu/microchem-desktop/releases/tag/v6.1.0-ui2.preview.5)

> Windows x64 · ZIP · Public Preview · 非商业使用免费，无需申请。商业使用须另获书面授权。经典工作区无需 API。教学助手、按需动画与智能结构生成需要自备 API，调用费用由服务商收取。

![Microchem UI.2](docs/home.png)

## 紫色褪去时，谁得到了电子？

现成动画能回答备好的问题。学生临时问起酸性条件下高锰酸根与过氧化氢怎样反应，老师还需要能停下来讲清楚每一个系数。课堂上可以从溶液颜色切换到微观计量，再回到净离子方程式。

[![紫色褪去时，谁得到了电子？](docs/rx.png)](docs/rx.mp4)

**2 MnO₄⁻ + 5 H₂O₂ + 6 H⁺ → 2 Mn²⁺ + 5 O₂ + 8 H₂O**

酸性介质中，两个 Mn 从 +7 降至 +2，共得 10 e⁻。五个 H₂O₂ 中的氧从 −1 升至 0，共失 10 e⁻。两侧电荷均为 +4。颜色和气泡仅作示意，进度不代表真实速率，形式电子收支不能证明机理。

## 紫杉醇，换个角度看

[![紫杉醇，换个角度看](docs/tax.png)](docs/tax.mp4)

按 PubChem CID 36314 核对身份，在本机用 RDKit 计算三维构象。拖动观察环系和侧链。这里展示一个计算构象，不能据此推断溶液中的唯一形状。 [PubChem ↗](https://pubchem.ncbi.nlm.nih.gov/compound/36314) · [SDF](docs/taxol.sdf)

> Windows 开发版 Electron 实录 · DeepSeek Flash。反应片段在 11 秒处切至候选桌面包内同一方程式的工程回放。紫杉醇结构由自动化操作旋转。片长不代表任务耗时。

## 课堂与备课

备课时对照分子构型与晶胞。上课时暂停反应、切换图层，或改变虚拟实验参数。课后保存工程，重开检查。

## 快速开始

解压完整 ZIP，运行 Microchem 6.1 UI.2 Preview.exe。先从经典工作台打开结构资料库。使用助手时，点首页右上角 AI 设置，启用 AI，选择 DeepSeek，填写模型与自己的 API Key，保存。试问“展示水分子并测量 H—O—H 键角”。首次检索外部结构可能需要单独启用公共化学查询。

DeepSeek Flash 已实测。自定义兼容端点使用 /chat/completions，要求 HTTPS，本机回环可用 HTTP。未逐家验证其他服务商。软件界面为中文。

<details><summary>查看空白配置界面</summary>

![AI](docs/settings.png)

</details>

## 谁决定下一步，谁检查结果？

![Agent → tools → review](docs/flow-zh.svg)

- **课堂问题** · 说明物质、介质与想让学生观察的变化。
- **Agent 规划** · 模型提出工具请求，条件不明确时需澄清。
- **工具与数据** · 本机检查参数，调用结构库、PubChem 查询或 RDKit。
- **计算与核验** · 反应工具检验原子和电荷守恒。配平本身不能证明反应发生。
- **画布与复核** · 渲染可操作的草稿，老师检查证据后保存。

[Agent](src/ui2/orchestration/engine.ts) · [API](desktop/ai-provider.cjs) · [RDKit](backend/app/) · [Reaction engine](src/reactions/)

## 2026　/　v5 → 6.1

2026 年，公开版 v5 集中展示结构资源。6.1 预览版把问题、工具和可继续编辑的工程放到了同一个工作区。

<details><summary>v5.0.0-public.1</summary>

![v5](docs/01-home.png)

</details>

## 边界与隐私

请求内容和必要上下文会发送至所选服务商。公共检索可能发送物质名称。请勿输入学生信息或密钥。教师需复核条件、来源与结论。工程测试、历史模型任务与课堂反馈分别记录，本候选未做真人课堂验收。

## 参与项目

[Build](BUILD.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Roadmap](ROADMAP.md) · [Conduct](CODE_OF_CONDUCT.md)

原创部分按 Microchem 非商业源码许可 1.0 提供，可用于非商业教学、学习、研究、二次开发与免费再分发。收费销售或商业集成须另获书面授权。本许可不属于 OSI 认可的开源许可。第三方及历史版本保留原条款。
[非商业源码许可](LICENSE) · [Notices](NOTICE.md) · [v5](https://github.com/The-Bluebu/microchem-desktop/blob/a5ff64b/LICENSE.md)

## 为什么做 Microchem

“没有动画，很抽象。”这句教师反馈，让有计算机专业背景的 Bluebu 把注意力从积累模型，转向让老师在提问时就能组织演示。

> 第三方科研数据适用各自的许可条款。对于聚合数据库中的部分资料，我们无法保证每位贡献者均已授权所有用途。再分发或商业使用前，请核对原始记录及适用授权。 [科研数据来源](https://github.com/The-Bluebu/microchem-desktop/blob/v6.1.0-ui2.preview.5/licenses/structure-sources.tsv)
