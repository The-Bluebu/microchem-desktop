# Microchem · Science 01

[Windows x64 安装版 / Installer](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5-science.1/Microchem-6.1-Science01-Setup-x64.exe) · [SHA-256](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5-science.1/Microchem-6.1-Science01-Setup-x64.exe.sha256.txt)

运行安装向导，选择新目录，可取消勾选「创建桌面快捷方式」。仅为当前用户安装，从开始菜单启动，从 Windows 设置卸载。请先备份课件。安装包未签名，请先核对 SHA-256。

Choose a new folder and an optional desktop shortcut. This unsigned per-user installer adds a Start menu entry. Verify the EXE checksum before running. Uninstall from Windows Settings. Back up lessons first.

## Windows x64 · ZIP · Science 01

[下载 Windows x64 压缩包](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5-science.1/Microchem-6.1.0-ui2.preview.5-science.1-win-x64.zip) · [SHA-256](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5-science.1/SHA256SUMS.txt)

非商业使用免费，无需申请。商业使用须另获书面授权。经典工作区无需 API。教学助手、按需动画与智能结构生成需要自备 API，调用费用由服务商收取。

解压完整 ZIP，运行 Microchem 6.1 UI.2 Preview.exe。先从经典工作台打开结构资料库。使用助手时，点首页右上角 AI 设置，启用 AI，选择 DeepSeek，填写模型与自己的 API Key，保存。试问“展示水分子并测量 H—O—H 键角”。首次检索外部结构可能需要单独启用公共化学查询。

DeepSeek Flash 已实测。自定义兼容端点使用 /chat/completions，要求 HTTPS，本机回环可用 HTTP。未逐家验证其他服务商。软件界面为中文。

![AI](docs/settings.png)

未签名。仅从已核对的发布页下载，解压前比较 SHA256SUMS.txt。校验不一致时停止。旧版 v5 许可不适用于这一新版。

```powershell
Get-FileHash .\Microchem-6.1.0-ui2.preview.5-science.1-win-x64.zip -Algorithm SHA256
```

## Windows x64 · ZIP · Science 01

Free for noncommercial use without application. Commercial use requires separate written permission. Classic tools work without an API. Bring your own API key for the agent, on-demand animations and assisted structure generation. Provider fees apply.

Extract the entire ZIP and run Microchem 6.1 UI.2 Preview.exe. Try the structure library in Classic first. For assisted work, open AI settings at top right, enable AI, select DeepSeek, enter your model and API key, then save. Try “展示水分子并测量 H—O—H 键角” (show water and measure its bond angle). External lookup may require enabling public chemistry queries separately.

DeepSeek Flash tested. Custom compatible endpoints use /chat/completions over HTTPS, with HTTP allowed on loopback. Other providers have not been individually validated. The app UI is Chinese.

![AI](docs/settings.png)

Unsigned. Use only a verified release. Compare SHA256SUMS.txt before extraction and stop on a mismatch. The old v5 application process applies only to past versions.

```powershell
Get-FileHash .\Microchem-6.1.0-ui2.preview.5-science.1-win-x64.zip -Algorithm SHA256
```


> 第三方科研数据适用各自的许可条款。对于聚合数据库中的部分资料，我们无法保证每位贡献者均已授权所有用途。再分发或商业使用前，请核对原始记录及适用授权。 [科研数据来源](https://github.com/The-Bluebu/microchem-desktop/blob/v6.1.0-ui2.preview.5-science.1/licenses/structure-sources.tsv)

> Third-party scientific data retain their own terms. We cannot guarantee that every contributor to an aggregated database has authorised every form of reuse. Check the original records and applicable permissions before redistribution or commercial use. [Data sources](https://github.com/The-Bluebu/microchem-desktop/blob/v6.1.0-ui2.preview.5-science.1/licenses/structure-sources.tsv)


## Library 01 · 保留功能 / Included features

程序仍显示 preview.5。退出旧版，解压到新目录，保留旧目录和课件。Ctrl+S 保存到「我的课件」，可搜索、收藏或从回收站恢复。通过「版本与分享」导出前先保存，检查标题、来源与参数。分享不包含对话、笔记、标注和步骤，部分读图实验和手写半反应暂不支持。删除对话仅从本机列表和检索中移除，历史备份可能保留。

The app still shows preview.5. Close the previous build and extract to a new folder. Keep your old folder and lessons. Press Ctrl+S to save to My Lessons. Search, star or recover lessons from the recycle bin. Save before sharing and check titles, sources and parameters. Shared scenes exclude chats, notes, annotations and steps. Some graph-reading experiments and handwritten half-reactions cannot be shared. Removing a conversation hides it locally. Backup copies may remain.

## Science 01 · 可选量子组件 / Optional quantum component

软件内版本仍是 6.1.0-ui2.preview.5。下载后完整解压到新的可写目录。保留旧目录并备份课件，勿覆盖旧程序。解压后直接运行 Microchem 6.1 UI.2 Preview.exe。未签名，请先核对 SHA256SUMS.txt。中文界面。

普通轨道、滴定、绘图等工具解压即可使用。只有从头计算分子量子化学及静电势等任务需要另装本地组件。关闭软件，确认电脑已安装 Python 3（含 Windows py 启动器与 pip）和 PowerShell 7。在解压目录打开 PowerShell，运行以下命令。需要网络和充足磁盘空间，不需要模型密钥。安装脚本下载独立 Python、xTB 和科学计算依赖，并执行水分子自检。只在本版本的空白组件目录安装一次，勿从其他机器复制用户配置。

The app keeps version 6.1.0-ui2.preview.5. Extract to a fresh writable directory. Keep your previous folder and back up lessons. Verify the checksum before launching the unsigned executable. Hydrogen-like orbitals, titration and plotting require no extra installation. For local molecular quantum calculations, close the app and run the following in the extracted folder with PowerShell 7, Python 3, the Windows py launcher and pip. The script downloads a separate runtime and dependencies, then checks water. Internet access is required. No API key is needed.

```powershell
pwsh -File .\desktop\quantum-component.ps1 -Resources .\resources
```

第三方组件保留上游许可。科研资料再分发前请核对原始授权。 Third-party terms apply separately. Verify data rights at the original source.
