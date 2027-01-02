# Microchem 6.1 · Science 01

[简体中文指南 / Windows guide](https://github.com/The-Bluebu/microchem-desktop/blob/codex/public-release/DOWNLOAD.md) · [官网 / Website](https://the-bluebu.github.io/microchem-desktop/)

[Windows x64 安装版 / Installer](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5-science.1/Microchem-6.1-Science01-Setup-x64.exe) · [SHA-256](https://github.com/The-Bluebu/microchem-desktop/releases/download/v6.1.0-ui2.preview.5-science.1/Microchem-6.1-Science01-Setup-x64.exe.sha256.txt)

运行安装向导，选择新目录，可取消勾选「创建桌面快捷方式」。仅为当前用户安装，从开始菜单启动，从 Windows 设置卸载。请先备份课件。安装包未签名，请先核对 SHA-256。

Choose a new folder and an optional desktop shortcut. This unsigned per-user installer adds a Start menu entry. Verify the EXE checksum before running. Uninstall from Windows Settings. Back up lessons first.

**便携版用户请下载附件中的 win-x64.zip**，完整解压至新目录后运行 `Microchem 6.1 UI.2 Preview.exe`。请保留原目录并备份课件。程序未签名，解压前核对 SHA256SUMS.txt。GitHub 的 Source code 是开发者源码，不是可直接运行的软件。

## 从 Library 01 到 Science 01

- **从一滴液体到四个视图。** 在同一滴定状态下观察装置、粒子比例、pH 与物种分布。更改横轴或反查曲线，检查当前投入量和计算假设。
- **从函数到实验。** 新增科学绘图与数值计算、溶液多重平衡、动力学与热力学对照、光谱分析和可组合虚拟实验。
- **从结构到证据。** 观察氢及类氢离子轨道，比较相位、截面和径向概率。结合官能团、结构枚举和实验约束筛选有机候选。分子量子化学和静电势需按安装指南另装本机组件。
- **沿用同一个工程。** 手动改参后，教学助手可结合当前画布继续处理追问。Ctrl+S 保存工程，重开课件继续。长对话的上下文有容量限制，建议核对关键条件。
- **课堂交互。** 改进科学工具的控件布局、全屏观察和模型间切换。官网可直接操作滴定和 He⁺ 三维等值面，案例重演不调用在线模型。

Science 01 为本次正式发行名。程序内部仍标识为 6.1.0-ui2.preview.5，保留原数据目录规则。非商业使用免费，无需申请。商业使用需另获书面授权。经典工作台无需 API。助手使用自备 API，费用由服务商收取；请求和必要上下文发往所选服务商。请勿输入学生隐私。

## English

For portable use, download the **win-x64.zip** asset, verify SHA256SUMS.txt and extract into a fresh folder. Run `Microchem 6.1 UI.2 Preview.exe`. Keep the previous folder and back up lessons. The unsigned Windows x64 app retains the internal version 6.1.0-ui2.preview.5 and the existing profile convention. The desktop UI is in Chinese.

Science 01 adds linked titration views, numerical plotting, solution equilibria, kinetics and thermodynamics, hydrogen-like orbitals, organic candidate filtering, spectra and composable virtual experiments. Edit a parameter, continue the conversation and save the project with Ctrl+S. Molecular quantum calculations require a separate optional runtime. Classic tools need no API. Assistant requests and relevant context go to your configured provider and may incur charges.

## 验证与边界 / Verification

本轮公开源码构建前端通过，定向前端测试 173 项、后端测试 25 项通过。已验证 ZIP 解压启动与可选量子组件水分子自检。本次没有重新进行付费模型测试。工程测试不代表真实课堂效果或模型成功率。请复核条件、单位、适用范围与结论。

The frontend built from the release source. 173 targeted frontend and 25 backend tests passed. ZIP startup and the optional water smoke test were checked. These checks do not establish live model reliability or classroom outcomes.

SHA-256 · Windows x64 ZIP

```text
9d013be7060e8bba870763bb20c867aef9fe41d19614d02035acdab284693d48  Microchem-6.1.0-ui2.preview.5-science.1-win-x64.zip
```

第三方科研数据适用各自许可，聚合数据库的部分记录无法保证已获所有用途授权。再分发或商业使用前请核对原始记录。Third-party materials retain their own terms. Verify original records and rights before reuse.
