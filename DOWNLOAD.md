# Windows x64 · ZIP · Public Preview

[下载 Windows x64 压缩包](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5/Microchem-6.1.0-ui2.preview.5-win-x64.zip) · [SHA-256](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5/SHA256SUMS.txt)

非商业使用免费，无需申请。商业使用须另获书面授权。经典工作区无需 API。教学助手、按需动画与智能结构生成需要自备 API，调用费用由服务商收取。

解压完整 ZIP，运行 Microchem 6.1 UI.2 Preview.exe。先从经典工作台打开结构资料库。使用助手时，点首页右上角 AI 设置，启用 AI，选择 DeepSeek，填写模型与自己的 API Key，保存。试问“展示水分子并测量 H—O—H 键角”。首次检索外部结构可能需要单独启用公共化学查询。

DeepSeek Flash 已实测。自定义兼容端点使用 /chat/completions，要求 HTTPS，本机回环可用 HTTP。未逐家验证其他服务商。软件界面为中文。

![AI](docs/settings.png)

未签名。仅从已核对的发布页下载，解压前比较 SHA256SUMS.txt。校验不一致时停止。旧版 v5 许可不适用于这一新版。

```powershell
Get-FileHash .\Microchem-6.1.0-ui2.preview.5-win-x64.zip -Algorithm SHA256
```

# Windows x64 · ZIP · Public Preview

Free for noncommercial use without application. Commercial use requires separate written permission. Classic tools work without an API. Bring your own API key for the agent, on-demand animations and assisted structure generation. Provider fees apply.

Extract the entire ZIP and run Microchem 6.1 UI.2 Preview.exe. Try the structure library in Classic first. For assisted work, open AI settings at top right, enable AI, select DeepSeek, enter your model and API key, then save. Try “展示水分子并测量 H—O—H 键角” (show water and measure its bond angle). External lookup may require enabling public chemistry queries separately.

DeepSeek Flash tested. Custom compatible endpoints use /chat/completions over HTTPS, with HTTP allowed on loopback. Other providers have not been individually validated. The app UI is Chinese.

![AI](docs/settings.png)

Unsigned. Use only a verified release. Compare SHA256SUMS.txt before extraction and stop on a mismatch. The old v5 application process applies only to past versions.

```powershell
Get-FileHash .\Microchem-6.1.0-ui2.preview.5-win-x64.zip -Algorithm SHA256
```


> 第三方科研数据适用各自的许可条款。对于聚合数据库中的部分资料，我们无法保证每位贡献者均已授权所有用途。再分发或商业使用前，请核对原始记录及适用授权。 [科研数据来源](https://github.com/The-Bluebu/microchem-desktop/blob/v6.1.0-ui2.preview.5/licenses/structure-sources.tsv)

> Third-party scientific data retain their own terms. We cannot guarantee that every contributor to an aggregated database has authorised every form of reuse. Check the original records and applicable permissions before redistribution or commercial use. [Data sources](https://github.com/The-Bluebu/microchem-desktop/blob/v6.1.0-ui2.preview.5/licenses/structure-sources.tsv)
