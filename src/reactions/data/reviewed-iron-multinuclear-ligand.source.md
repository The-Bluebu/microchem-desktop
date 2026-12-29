# 铁的多核水解与配体缔合：新增来源复核记录

## 来源与转录方式

- 原始资料：USGS《User's Guide to PHREEQC (Version 2)》Attachment B，`phreeqc.dat` 的 `SOLUTION_SPECIES` 数据块。页面地址 <https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm>，2026-12-09 读取。
- 转录口径：只取原表反应方向、物种写法与 `log_k` 数值，不改写系数。定位串保留原式与常数，可在来源页内逐字核对。
- 常数条件与定义：`log_k` 为 25 °C、1 atm 的标准态值，活度基准，带电物种的活度系数由数据库的扩展 Debye–Hückel 表达式给出；本批次只引用 25 °C 值。四行都以游离离子为基准书写，属于**累积**常数；多核行（`3 Fe³⁺`）也不能拆成三个单核步骤相加，其常数按三核反应式整体定义。含硫氢根的行按 HS⁻ 活度表示，只在原表的硫化物体系内成立。
- 不含：物种分布求解、固相沉淀、聚合速率、氧化还原电位推断、其它温度换算。

## 本次纳入的 4 条

| 记录 id | 原式 | log₁₀ K |
|---|---|---:|
| iron-iii-trinuclear-hydrolysis | `3 Fe+3 + 4 H2O = Fe3(OH)4+5 + 4 H+` | −6.3 |
| iron-ii-bisulfide-formation | `Fe+2 + 2HS- = Fe(HS)2` | 8.95 |
| iron-ii-trisulfide-formation | `Fe+2 + 3HS- = Fe(HS)3-` | 10.987 |
| iron-ii-hydrogen-phosphate-pairing | `Fe+2 + HPO4-2 = FeHPO4` | 3.6 |

## 教学用途

- 三核水解说明铁(Ⅲ)的羟合并不止单核步骤：三个铁共用四个羟基，平均每个铁释放的质子少于第二级单核水解（4/3 < 2），因此不能把多核形态当作若干单核步骤的简单叠加。
- 硫氢配位行说明还原性、富硫水中亚铁可以以中性或阴离子硫氢合物存在，与其后的硫化亚铁沉淀是不同身份。
- 磷酸氢铁(Ⅱ)离子对说明中性至微碱性水中磷被铁固定的水相途径之一，与磷酸铁固相沉淀、吸附分开记录。

## 去重结论

写入前对全目录做保留物态与去除物态两轮签名比较，并重写 OH⁻／H₃O⁺。以下同源候选未纳入：

- `Fe+3 + H2O = FeOH+2 + H+`、`Fe+3 + 2 H2O = Fe(OH)2+ + 2 H+`、`Fe+3 + 4 H2O = Fe(OH)4- + 4 H+` 已由既有批次收录；`Fe+3 + 3 H2O = Fe(OH)3 + 3 H+` 与固相净式重合。
- `2 Fe+3 + 2 H2O = Fe2(OH)2+4 + 2 H+` 已有 `rx-reviewed-iron-iii-dinuclear-hydrolysis`；本次只补三核形态，与二核是不同净式。
- 铁的氯、硫酸、氟配位均已由前两批或既有记录覆盖。
- `H4SiO4 = H2SiO4-2 + 2 H+`（−23.0）、`Sr+2 + CO3-2 + H+ = SrHCO3+`（11.509）虽净式独立，但属于硅酸与锶的碳酸盐体系，留待与各自主题一并核对，避免单批混入无关情境。
- 磷酸钙、磷酸镁、磷酸铁(Ⅲ)的酸式离子对已有对应记录，未重复。

签名断言在 `reviewed-iron-multinuclear-ligand.test.ts`，每次运行都会重算全目录。

## 记录状态

4 条全部为 `source-reviewed` + `unreviewed`。来源复核只表示原式、系数、相态与常数可逐字核对，不代表教师审核通过，也不代表在真实水体条件下验证过物种分布。