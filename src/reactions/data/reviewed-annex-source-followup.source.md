# 附录候选补充核验

本批核验 6 个现有附录候选。两条按标准生成焓定义重述，一条按弱酸表核对，另三条来自数据库原式或标明输入方程的组合。审阅状态为来源复核及待教师审核。

| 附录候选 | 核验后净式 | 原文定位及口径 |
|---|---|---|
| v3-seed-a-06 | 4 Al(s) + 3 O₂(g) → 2 Al₂O₃(s) | 表 G1 的 Al(s)、Al₂O₃(s) 与 O₂(g) 行。对应快照行 11、14、282。固态 Al₂O₃ 每摩尔标准生成焓 −1676 kJ/mol，所写整数方程式为 −3352 kJ/mol 反应。晶型按表中未细分的固体标签记录。 [OpenStax 表 G1](https://openstax.org/books/chemistry-2e/pages/g-standard-thermodynamic-properties-for-selected-substances) |
| v3-seed-b-01 | 4 Na(s) + O₂(g) → 2 Na₂O(s) | 表 G1 的 Na(s)、Na₂O(s) 与 O₂(g) 行。对应快照行 333、336、282。固态 Na₂O 每摩尔标准生成焓 −414.2 kJ/mol，所写整数方程式为 −828.4 kJ/mol 反应。其他钠氧化产物使用各自的标准态数据。 [OpenStax 表 G1](https://openstax.org/books/chemistry-2e/pages/g-standard-thermodynamic-properties-for-selected-substances) |
| v3-seed-d-13 | HF(aq) + H₂O(l) ⇌ H₃O⁺(aq) + F⁻(aq) | 表 H1 的 hydrofluoric 行，快照行 382，25 °C 的 Kₐ 为 6.4×10⁻⁴。PHREEQC 另在 SOLUTION_SPECIES 给出反向缔合式 H+ + F- = HF，见快照行 265–266。两处参考值各自引用。HF₂⁻ 在数据库单独列出，见行 270–271。 [OpenStax 表 H1](https://openstax.org/books/chemistry-2e/pages/h-ionization-constants-of-weak-acids) · [USGS 附录 B](https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm) |
| v3-seed-a-15 | CO₃²⁻(aq) + 2 H⁺(aq) ⇌ CO₂(aq) + H₂O(l) | SOLUTION_SPECIES 中的 CO3-2 + 2 H+ = CO2 + H2O，见快照行 186–188。数据库气相 CO₂ 另见 PHASES 行 994–996。 [USGS 附录 B](https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm) |
| v3-seed-a-32 | BaCO₃(s) + 2 H⁺(aq) ⇌ Ba²⁺(aq) + CO₂(aq) + H₂O(l) | PHASES 的 Witherite 溶解式 BaCO3 = Ba+2 + CO3-2，见快照行 812–815。加上 SOLUTION_SPECIES 中行 186–188 的碳酸根酸化式，消去游离碳酸根。约束为毒重石反应物与溶解 CO₂ 产物。 [USGS 附录 B](https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm) |
| v3-seed-b-29 | 4 Fe²⁺(aq) + O₂(aq) + 4 H⁺(aq) ⇌ 4 Fe³⁺(aq) + 2 H₂O(l) | SOLUTION_SPECIES 中行 407–409 的 Fe+2 = Fe+3 + e- 乘以 4，加上反向书写的行 172–174 半式 2 H2O = O2 + 4 H+ + 4 e-，消去电子。所用 O₂ 属于水相，气相 O₂ 另见 PHASES 行 1000–1002。水解、锈层、反应速率和气液传质需要各自独立的证据。 [USGS 附录 B](https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm) |

两个标准生成式使用 §5.3 的定义，将表列产物的每摩尔焓值换算到所写方程式的两摩尔产物。实际氧化路径、产物分布、热量释放速度与操作条件不由这个热化学换算决定。数据库组合式着重展示净计量，本批未写入组合平衡常数。 [OpenStax §5.3](https://openstax.org/books/chemistry-2e/pages/5-3-enthalpy)

## 重叠与排除

- v3-seed-a-14 可以由碳酸根总酸化式与第一步质子化式之差得到。建议保留为碳酸体系相邻物种的辅助表达。
- v3-seed-a-29 的 Fe(OH)₃ 酸式在 PHASES 行 950–952 指向特定无定形固相。目录已有以 OH⁻ 表达的氢氧化铁固相平衡，当前缺少一份可逐条区分两处固体身份的资料，故本批不计入。v3-seed-a-30 保持待审核，PHREEQC 行 629–630 的 Cu(OH)₂ 属于 SOLUTION_SPECIES 的水相中性物种。
- v3-seed-d-27 和 rx-reviewed-co-methanol-jiangsu-2025 在忽略未知物态后净式相同。v3-seed-d-28 和 rx-reviewed-co2-ethylene-jiangsu-2026 同样匹配。可合并候选显示并回链至既有江苏题来源，两条建议不增加来源复核数。

## 本地复验

工作区快照位于 .desktop-build/v3/evidence。三份文件的 SHA-256 如下，行号用于定位同一份快照。界面引用按公开来源章节和表项定位。

| 文件 | SHA-256 |
|---|---|
| openstax-appendix-g-thermal.md | 4C62989A51F4A000377BFF427B76D918B360BFB7A0121C4B260D7924C6D6D759 |
| openstax-weak-acids.md | E4C6191E5588A8751E75AA216FDDE6B5AF91A47B2CCD4C9A1077F02A54EB51D6 |
| phreeqc-attachment-b-additional.txt | 98CE64E17CE09D21149E9ED22804CEFB11C6FE9E71F3891B1223A6565EE98B76 |

专项 Vitest 5 项通过。对照原候选、目录及可解析变体，核对了原子、电荷、相态、方向、方程式倍数和水合氢离子简写。另独立用所列相平衡式及半反应复算两个组合净式，并单测两个已收录江苏题对应项。 [来源模块](reviewed-annex-source-followup.ts) · [专项回归](reviewed-annex-source-followup.test.ts)
