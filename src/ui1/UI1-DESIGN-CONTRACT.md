# UI.1 交互与样式契约（内部预览）

## 视觉方向

- Microchem 面向高中化学教师；默认首页是克制的自然语言入口，右下角保留经典工作台。
- 三套可切换方案：A 深海分子工作室（墨色底、矿物青与冷光）、B 纸本科学编辑台（暖纸底、钴蓝与朱砂、编辑式排版）、C 苔影实验室（推荐：石灰白与松针绿，少量荧光柚绿，围绕真实分子素材）。
- 中文使用 Windows 友好 sans 字体栈；科学内容保留元素/键的实际颜色语义。禁止 Emoji 当图标。
- 组件圆角：工具控件 9px、按钮 12px、输入 16px、内容 20px、主输入框 26px。阴影仅用于明确浮层。
- 动效只声明具体属性，不写 `transition: all`；悬停约 140ms、展开约 190ms、面板约 260ms。支持 `prefers-reduced-motion`。

## 控件展示组件要求

请实现独立的 `ControlShowcase`，供 UI.1「方案对比」浮层展示，不接触业务状态、AI 设置、密钥或用户课件。

- 展示主按钮、次按钮、轻按钮、禁用状态；文本输入、选择器、分段切换、开关、状态标签与提示。
- 控件应使用父级传入的 CSS design tokens；不得建立第二套品牌色。
- 给 icon-only controls 提供可读标签；常规控件使用 `<button>`, `<input>`, `<select>`。
- 内部交互仅改变样板状态（示范 `hover`, focus, pressed, disabled, reduced motion），不写 localStorage、不发送网络请求。
- 输出只允许 `src/ui1/ControlShowcase.tsx` 与 `src/ui1/control-showcase.css`。
