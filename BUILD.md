# Windows x64 · 从源码构建 / Build the desktop preview

Node 24.19.0 · npm · Python 3.12.14 x64 · PowerShell 7. Use a short, writable path. Use the desktop build only. Internal legacy release commands are omitted. The root version is historical. Electron extraMetadata supplies the preview version.

在空目录中解压源码，使用短路径。依赖下载需要网络。只使用以下桌面构建流程。根包版本沿用历史值，预览版号来自 Electron 构建参数。

```powershell
npm ci
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt -r desktop/requirements-build.txt
$stage = Join-Path $PWD '.desktop-build/public'
$env:MICROCHEM_UI2_P7_BUILD_ROOT = $stage
$env:MICROCHEM_DESKTOP_OUTPUT_ROOT = $stage
$env:MICROCHEM_UI2_P7_VERSION = '6.1.0-ui2.preview.5'
npm run desktop:frontend
.venv\Scripts\python.exe -m PyInstaller --noconfirm --distpath "$stage/backend" --workpath "$stage/pyinstaller" desktop/backend.spec
npm run desktop:notices
node_modules/.bin/electron-builder.cmd --config desktop/builder.ui2-preview.cjs --config.electronDist=node_modules/electron/dist --win --x64 --dir
node_modules/.bin/vitest.cmd run src/ui2/orchestration/engine.test.ts src/scene/ai/provider.test.ts
```

Run the EXE under `.desktop-build/public/release/win-unpacked`. Check every command for errors. Test in a disposable Windows account without real student data. Before redistribution keep LICENSE, NOTICE.md, licenses, data attributions, backend licenses and the bundled Electron/Chromium notices. See [download](DOWNLOAD.md).

从 release/win-unpacked 打开程序。每一步失败时停止。用独立测试用户验证。分发时保留上述许可和署名文件。网站从 docs 目录静态提供，不需要 API。

## Science 01

Run the additional regression suites with `node_modules/.bin/vitest.cmd run src/reactions/charts src/ui2/orchestration` and, from backend with pytest installed, `python -m pytest tests -q`. The optional runtime is built separately following [DOWNLOAD.md](DOWNLOAD.md) with the output program's resources directory. The embedded version selects the existing 6.1 user profile. Keep it unchanged.

额外测试覆盖绘图、平衡、轨道、对话编排和有机结构计算。量子组件按下载指南独立安装。官网为 docs 下的静态文件，使用 HTTP 服务预览。旧站保留在 docs/2026。
