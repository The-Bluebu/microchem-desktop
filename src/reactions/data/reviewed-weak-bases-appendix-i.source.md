# OpenStax 附录 I 弱碱电离常数 · 来源与去重记录

- 来源：OpenStax Chemistry 2e · Appendix I · Ionization Constants of Weak Bases
- URL：https://openstax.org/books/chemistry-2e/pages/i-ionization-constants-of-weak-bases
- 抓取：2026-12-10 解析该页表格及其图注文本，逐行核对碱名与 25 °C 的 Kb。
- 条件：25 °C 稀水溶液；Kb 按 B + H₂O ⇌ BH⁺ + OH⁻ 定义。

## 收录（3 条）

| 碱 | 反应 | Kb（25 °C） | 定位 |
|---|---|---|---|
| 二甲胺 | (CH₃)₂NH + H₂O ⇌ (CH₃)₂NH₂⁺ + OH⁻ | 5.9×10⁻⁴ | Appendix I · dimethylamine |
| 甲胺 | CH₃NH₂ + H₂O ⇌ CH₃NH₃⁺ + OH⁻ | 4.4×10⁻⁴ | Appendix I · methylamine |
| 苯胺 | C₆H₅NH₂ + H₂O ⇌ C₆H₅NH₃⁺ + OH⁻ | 4.3×10⁻¹⁰ | Appendix I · phenylamine (aniline) |

## 排除（同净式已在目录）

| 碱 | Kb | 排除理由 |
|---|---|---|
| 氨 | 1.8×10⁻⁵ | 目录已有 NH₃ + H₂O ⇌ NH₄⁺ + OH⁻ 的同净式记录（氨平衡专题亦使用该式），再收会重复计数。 |
| 三甲胺 | 6.3×10⁻⁵ | 目录已有同净式记录（签名相同），排除。 |

## 核对要点

- 每条只有一份水参与、生成一份 OH⁻，共轭酸电荷为 +1；`validateReaction` 的 `valid` 与 `complete` 均通过。
- 常数只写入 `conditions` 文本，不换算成 pKb，也不与温度修正混写。
- 有机碱的缩写式（如 C₆H₅NH₂）由 `parseFormula` 解析为元素组成，不主张结构式或异构体身份。

## 边界

- 本批只描述碱式电离，不含活度系数、离子强度、温度修正与后续络合。
- 附录 I 表列弱碱有限；其余弱碱（如吡啶、羟胺）若需要，必须另找可定位的权威表并逐条核对，不能由本表推导。
- 教师审核状态保持 `unreviewed`。