# OpenStax 附录 J 补充溶度积：新增来源复核记录

## 来源与转录方式

- 原始资料：OpenStax Chemistry 2e，Appendix J “Solubility Products”，<https://openstax.org/books/chemistry-2e/pages/j-solubility-products>，2026-12-09 读取页面表格。
- 转录口径：只取原表“物质—Ksp”两列，固体化学式与表列数值逐字保留；定位串同时包含固体式和 Ksp，可在来源页表格内核对。表内以 `×× 10⁻ⁿ` 表示的数值，本批写作 `a×10⁻ⁿ`。
- 条件：Ksp 为 25 °C、以纯固相活度为 1 的活度基准；平衡式按该固相解离为自由离子书写，不引入水解、配位或多相转化。
- 边界：表列 Ksp 是热力学溶度积，不是任意条件下实测的溶解度。硫化物行以 S²⁻ 为基准，实际水中 S²⁻ 与 HS⁻、H₂S 平衡，因此这些数值不能直接换算为总硫溶解度；汞(Ⅰ)按 Hg₂²⁺ 二聚离子整体记账；BiO⁺ 是铋水解体系中的形式物种。上述限制均写入每条记录的 `limitations`。

## 本次纳入的 13 条

| 记录 id | 固相 | 平衡式 | Ksp |
|---|---|---|---:|
| silver-cyanide-dissolution | AgCN | AgCN(s) ⇌ Ag⁺ + CN⁻ | 1.2×10⁻¹⁶ |
| silver-sulfide-dissolution | Ag₂S | Ag₂S(s) ⇌ 2 Ag⁺ + S²⁻ | 1.6×10⁻⁴⁹ |
| lead-chromate-dissolution | PbCrO₄ | PbCrO₄(s) ⇌ Pb²⁺ + CrO₄²⁻ | 2×10⁻¹⁶ |
| mercury-i-chloride-dissolution | Hg₂Cl₂ | Hg₂Cl₂(s) ⇌ Hg₂²⁺ + 2 Cl⁻ | 1.1×10⁻¹⁸ |
| mercury-i-iodide-dissolution | Hg₂I₂ | Hg₂I₂(s) ⇌ Hg₂²⁺ + 2 I⁻ | 4.5×10⁻²⁹ |
| mercury-i-sulfate-dissolution | Hg₂SO₄ | Hg₂SO₄(s) ⇌ Hg₂²⁺ + SO₄²⁻ | 7.4×10⁻⁷ |
| copper-ii-sulfide-dissolution | CuS | CuS(s) ⇌ Cu²⁺ + S²⁻ | 8.5×10⁻⁴⁵ |
| cadmium-sulfide-dissolution | CdS | CdS(s) ⇌ Cd²⁺ + S²⁻ | 1.0×10⁻²⁸ |
| bismuth-iii-sulfide-dissolution | Bi₂S₃ | Bi₂S₃(s) ⇌ 2 Bi³⁺ + 3 S²⁻ | 1×10⁻⁹⁷ |
| bismuth-oxychloride-dissolution | BiOCl | BiOCl(s) ⇌ BiO⁺ + Cl⁻ | 1.8×10⁻³¹ |
| barium-chromate-dissolution | BaCrO₄ | BaCrO₄(s) ⇌ Ba²⁺ + CrO₄²⁻ | 8.5×10⁻¹¹ |
| nickel-ii-hydroxide-dissolution | Ni(OH)₂ | Ni(OH)₂(s) ⇌ Ni²⁺ + 2 OH⁻ | 1.6×10⁻¹⁶ |
| tin-ii-sulfide-dissolution | SnS | SnS(s) ⇌ Sn²⁺ + S²⁻ | 1×10⁻²⁶ |

## 教学用途

- 定性分析分组：Ag₂S、CuS、CdS、Bi₂S₃、SnS 的 Ksp 跨多个数量级，可用于比较同一沉淀剂下不同金属的析出顺序，但必须同时说明硫形态与酸度的作用。
- 卤化亚汞与甘汞：Hg₂Cl₂、Hg₂I₂ 展示“二聚离子”记账方式，避免把汞(Ⅰ)误写成 Hg⁺。
- 铬酸盐沉淀：PbCrO₄ 与 BaCrO₄ 可比较沉淀倾向，并与既有铬酸银记录一起支持分步沉淀练习。
- 氯氧化铋：说明铋(Ⅲ)在氯离子存在下的沉淀形式，同时提示 BiO⁺ 只是形式物种。
- 氰化银与氢氧化镍：补充银、镍的难溶盐，便于与既有 AgCl、AgBr、AgI、NiCO₃ 记录组成对照。

## 去重结论

写入前对全目录（`referenceReactions`、`candidateReactions`、`reactionSeeds`、共用播放器反应）做保留物态与去除物态两轮签名比较，并重写 OH⁻／H₃O⁺。以下附录 J 行与既有记录同净式，未纳入：

- AgSCN、Ag₂CrO₄、Ag₂CO₃、Ag₂SO₄、Ag₃PO₄：已有银盐活度平衡或溶度积记录。
- PbCl₂、PbBr₂、PbI₂、PbF₂、Pb(OH)₂：已有卤化铅、氟化铅、氢氧化铅(Ⅱ)记录。
- CuBr、CuSCN、CuCO₃、Cu(OH)₂：已有对应铜盐记录；其中 CuCO₃ 在真实固体中多为碱式碳酸铜，本身不宜单列。
- CdCO₃、Cd(OH)₂、NiCO₃、CoCO₃、SrCO₃、ZnCO₃：已有碳酸盐或氢氧化物记录。
- MgNH₄PO₄、KHC₄H₄O₆、CaHPO₄：已有对应活度平衡。
- SrCrO₄：已有铬酸锶记录。
- 含结晶水的行（BaC₂O₄·2H₂O、CaC₂O₄·H₂O、MgCO₃·3H₂O、Sr(OH)₂·8H₂O、Ba(OH)₂·8H₂O）与多晶型行（CoS、NiS 的 α/β）未纳入：前者需要额外的水合态与结合水计量，后者需要指定具体晶型，均不宜以单一 Ksp 记录概括。

签名与计量断言在 `reviewed-solubility-products-appendix-j.test.ts`，每次运行都会重算全目录并检查离子积系数是否为最简整数比、产物离子总电荷是否为零。

## 记录状态

13 条全部为 `source-reviewed` + `unreviewed`。来源复核只表示固相、离子、系数与 Ksp 可在原表核对，不代表教师审核通过，也不代表真实沉淀条件（酸度、配体、共沉淀、动力学）已验证。