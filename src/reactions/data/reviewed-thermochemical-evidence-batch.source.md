# 附录 G 热化学数据来源核验

本批 12 条标准生成反应由教材定义写出，使指定物态的产物与其标准态元素一一对应。为兼容整数系数，反应式可整体乘以 2 或 8。每 1 mol 产物的表列 ΔH°f 保留原精度。按所写整数净式的焓变以每 1 mol 反应进度表示。元素参照包括石墨与斜方硫。β-SiC 限定为立方相。统一引用教材约定温度 298.15 K 及 IUPAC 标准态压力 1 bar。各表列数据原始测量的压力和误差范围没有逐项重建。 [OpenStax Chemistry 2e 表 G1](https://openstax.org/books/chemistry-2e/pages/g-standard-thermodynamic-properties-for-selected-substances) · [OpenStax Chemistry 2e §5.3](https://openstax.org/books/chemistry-2e/pages/5-3-enthalpy)

## 三条盖斯定律复算

| 净式 | 按表列数据代入（kJ/mol 反应） | 页面值 |
|---|---|---:|
| CaSO₄·2H₂O(s) → CaSO₄(s) + 2 H₂O(l) | −1434.5 + 2 × (−285.83) − (−2022.63) = 16.47 | 16.5 |
| 2 Cu₂O(s) + O₂(g) → 4 CuO(s) | 4 × (−157.3) − 2 × (−168.6) = −292.0 | −292.0 |
| 2 SnO(s) + O₂(g) → 2 SnO₂(s) | 2 × (−577.6) − 2 × (−285.8) = −583.6 | −583.6 |

页面按输入最少小数位报告近似结果，不推导反应速率、操作条件或中间相态。石膏算例明确用液态水终态，因此不直接用于解释实际受热的放气温度或分阶段热重曲线。

## 可追溯的核对文件

抓取的表 G1 Markdown 快照为 .desktop-build/v3/evidence/openstax-appendix-g-thermal.md。SHA-256 为 4C62989A51F4A000377BFF427B76D918B360BFB7A0121C4B260D7924C6D6D759。自动逐行按源行标签匹配了 27 个物种及参照元素的 ΔH°f 字符串。匹配结果和快照哈希在 .desktop-build/v3/evidence/thermochemical-batch-g1-audit.json。正文 §5.3 资料的本地快照 SHA-256 为 65308F719255E130EF882D6F8926ED210CEC7FFD0771FAD41C1B1E290B89C97D。 [数据模块](reviewed-thermochemical-evidence-batch.ts) · [专项回归](reviewed-thermochemical-evidence-batch.test.ts)
