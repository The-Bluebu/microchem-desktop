# 锌、铜的两性羟合物：新增来源复核记录

## 来源与转录方式

- 原始资料：USGS《User's Guide to PHREEQC (Version 2)》Attachment B，`phreeqc.dat` 的 `SOLUTION_SPECIES` 数据块。页面地址 <https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm>，2026-12-09 读取。
- 转录口径：只取原表反应方向、物种写法与 `log_k` 数值。定位串保留原式与常数，可在来源页逐字核对。
- 常数条件：`log_k` 为 25 °C、1 atm 的标准态值，活度基准；带电物种活度系数由数据库的扩展 Debye–Hückel 表达式给出。本批次只引用 25 °C 值，不使用 `-analytic` 温度多项式。
- 常数含义：这四条都是从游离金属离子出发的**累积**水解常数（β₃、β₄），不是相邻形态之间的逐级常数。真正的物种分布必须联立第一、第二级水解、固相平衡与全部配体。

## 本次纳入的 4 条

| 记录 id | 原式 | log₁₀ K |
|---|---|---:|
| zinc-ii-third-hydrolysis | `Zn+2 + 3 H2O = Zn(OH)3- + 3 H+` | −28.400 |
| zinc-ii-fourth-hydrolysis | `Zn+2 + 4 H2O = Zn(OH)4-2 + 4 H+` | −41.200 |
| copper-ii-third-hydrolysis | `Cu+2 + 3 H2O = Cu(OH)3- + 3 H+` | −26.900 |
| copper-ii-fourth-hydrolysis | `Cu+2 + 4 H2O = Cu(OH)4-2 + 4 H+` | −39.600 |

## 教学用途

- 解释两性氢氧化物在强碱过量时继续溶解：游离金属离子经逐级水解转为带负电的羟合物，锌的第四级形态即通常所称“锌酸根”。
- 对比锌、铜：两条第四级累积常数分别比第三级更负，说明第四份水的配位在热力学上更弱，但高 pH 下仍可积累阴离子形态。
- 与前一批的 `ZnOH⁺` 记录衔接，形成“游离离子 → 单羟基阳离子 → 三／四羟基阴离子”的完整链条；铜的第一级水解已由既有批次覆盖。

## 去重结论

写入前对全目录（`referenceReactions`、`candidateReactions`、`reactionSeeds`、共用播放器反应）做了保留物态与去除物态两轮签名比较，并重写 OH⁻／H₃O⁺。以下同源行未纳入：

- `Zn+2 + 2 H2O = Zn(OH)2 + 2 H+`（−16.900）与氢氧化锌固相相关的净式重合，无法仅凭净式区分水相羟合物与固相。
- `Cu+2 + 2 H2O = Cu(OH)2 + 2 H+`（−13.680）同理，与氢氧化铜固相记录重合。
- `Cu+2 + H2O = CuOH+ + H+`、`Zn+2 + H2O = ZnOH+ + H+` 已分别由既有批次和上一批 `reviewed-metal-hydrolysis-complexes` 收录。
- `Zn+2 + 3 H2O`／`Cu+2 + 4 H2O` 的其它写法（如以 OH⁻ 表示）已由签名重写覆盖，不另计条数。
- 本次比较中仍独立的 `Fe3(OH)4+5`、`Fe(HS)2`、`Fe(HS)3-` 未纳入本批：前者属于铁(Ⅲ)多核水解，后两者属于硫化物体系，留待各自专题一并核对，避免在同一批混入无关化学情境。

签名断言在 `reviewed-amphoteric-hydroxides.test.ts`，每次运行都会重算全目录。

## 记录状态

4 条全部为 `source-reviewed` + `unreviewed`。来源复核只表示原式、系数、相态与常数可逐字核对；不代表教师审核通过，也不代表已在真实强碱溶液中验证物种分布。