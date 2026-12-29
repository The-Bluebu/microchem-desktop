# 金属离子水解与配位：新增来源复核记录

## 来源与转录方式

- 原始资料：USGS《User's Guide to PHREEQC (Version 2)》Attachment B，`phreeqc.dat` 的 `SOLUTION_SPECIES` 数据块。页面地址 <https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm>，2026-12-09 读取。
- 转录口径：只取原表的反应式方向、物种写法与 `log_k` 数值，不改写系数、不补写原表未给出的物种。每条的定位串保留原式与 `log₁₀ K`，可在来源页内逐字核对。
- 常数条件：`phreeqc.dat` 的 `log_k` 为 25 °C、1 atm 的标准态值，采用活度基准；带电物种的活度系数由数据库的扩展 Debye–Hückel 表达式给出。本批次只引用 25 °C 的 `log_k`，不使用表中的 `-analytic` 温度多项式，也不据此计算其他温度。
- 常数含义：原表各行都写成“游离金属离子 + n H₂O = 羟合物 + n H⁺”，所以这些 `log_k` 是从游离离子出发的**累积**常数；“第二级／第四级”只表示水解步骤数，不是相邻形态之间的逐级常数。需要逐级常数时应由相邻累积值相减，并且只在该模型定义内成立。
- 边界：这是平衡常数资料，不是溶液物种分布计算器。要得到实际物种分数，必须联立全部相关平衡、活度系数与质量平衡；本批次不含该求解过程，也不含沉淀、聚合或反应速率。

## 本次纳入的 10 条

| 记录 id | 原式 | log₁₀ K |
|---|---|---:|
| iron-iii-second-hydrolysis | `Fe+3 + 2 H2O = Fe(OH)2+ + 2 H+` | −5.67 |
| iron-iii-fourth-hydrolysis | `Fe+3 + 4 H2O = Fe(OH)4- + 4 H+` | −21.6 |
| iron-iii-trichloride-aqueous-formation | `Fe+3 + 3 Cl- = FeCl3` | 1.13 |
| iron-iii-fluoride-aqueous-formation | `Fe+3 + F- = FeF+2` | 6.2 |
| iron-iii-difluoride-aqueous-formation | `Fe+3 + 2 F- = FeF2+` | 10.8 |
| iron-iii-trifluoride-aqueous-formation | `Fe+3 + 3 F- = FeF3` | 14.0 |
| zinc-ii-first-hydrolysis | `Zn+2 + H2O = ZnOH+ + H+` | −8.96 |
| iron-ii-fluoride-aqueous-formation | `Fe+2 + F- = FeF+` | 1.000 |
| hydrogen-difluoride-formation | `H+ + 2 F- = HF2-` | 3.760 |
| magnesium-carbonate-aqueous-pairing | `Mg+2 + CO3-2 = MgCO3` | 2.98 |

## 教学用途

- 铁(Ⅲ)的分级水解：第二级与第四级补齐了既有第一级水解之外的两个单核步骤，可用于说明铁盐溶液显酸性、pH 升高时逐级生成羟合物，直到出现固相。
- 铁(Ⅱ)与铁(Ⅲ)的氟配位对比：两者常数差数个数量级，可用于说明为什么氟离子能掩蔽铁(Ⅲ)而亚铁受影响较小。
- 三氯合铁(Ⅲ)：解释浓盐酸中 FeCl₃ 溶液颜色加深的配位来源，但颜色本身仍需独立光谱证据。
- 二氟合氢酸根：说明浓氢氟酸中同离子缔合使表观酸度偏离单一 HF 平衡的简单估算。
- 碳酸镁离子对：说明实测溶解度高于纯固相溶度积理想估算时，水相离子对是可能原因之一；不把离子对当作固体。

## 去重结论

本批次在写入前对全目录（`referenceReactions`、`candidateReactions`、`reactionSeeds` 与共用播放器反应）做了两轮签名比较：保留物态与去除物态各一次，并对 OH⁻／H₃O⁺ 做等价重写。下列同源行因与既有记录实质相同而未纳入，避免重复计数：

- `Fe+3 + H2O = FeOH+2 + H+`（−2.19）已有 `rx-reviewed-iron-iii-first-hydrolysis`。
- `Fe+3 + 3 H2O = Fe(OH)3 + 3 H+`（−12.56）与氢氧化铁(Ⅲ)固相相关记录同净式，无法仅凭净式区分水相羟合物与固相。
- `Fe+3 + Cl- = FeCl+2`、`Fe+3 + 2 Cl- = FeCl2+`、`Fe+3 + SO4-2 = FeSO4+`、`Fe+3 + 2 SO4-2 = Fe(SO4)2-` 已有对应铁(Ⅲ)氯／硫酸配位记录。
- `Cu+2 + H2O = CuOH+ + H+`、`Cu+2 + SO4-2 = CuSO4`、`Mn+2 + 2 NO3- = Mn(NO3)2` 已有对应记录。
- 钙、镁、钡、锶、钠、钾的硫酸根、碳酸根、磷酸根离子对，以及铝的硫酸根、氟配位（含 `SiF6-2` 生成）均已被既有批次覆盖。
- `Fe+2 + 2 HS- = Fe(HS)2` 虽净式未重复，但属于硫化物体系的边缘物种，本批不纳入，留待与硫化物专题一并处理。

签名比较的正式断言在 `reviewed-metal-hydrolysis-complexes.test.ts`，每次运行都会重算全目录，新增或改写记录若与既有净式重合会直接失败。

## 记录状态

10 条全部为 `source-reviewed` + `unreviewed`。来源复核只表示方程、系数、相态与常数可在原表逐字核对，不代表教师审核通过，也不代表已在实际溶液条件下验证。