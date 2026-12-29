# OpenStax 附录 K 配离子生成常数：来源、核对与去重

## 来源与定位

- 教材：OpenStax Chemistry 2e，Appendix K “Formation Constants for Complex Ions”。
- URL：https://openstax.org/books/chemistry-2e/pages/k-formation-constants-for-complex-ions
- 表内共 23 行，每行给出一条“金属离子 + 配体 ⇌ 配离子”的总生成平衡及 Kf。定位串保留原行的金属离子、配体化学计量与配离子式，例如：
  - `Ag⁺ + 2 NH₃ ⇌ [Ag(NH₃)₂]⁺ · Kf = 1.7×10⁷`
  - `Fe²⁺ + 6 CN⁻ ⇌ [Fe(CN)₆]⁴⁻ · Kf = 1.5×10³⁵`
- 表内未逐行标注温度与离子强度。本批按 25 °C、稀水溶液、活度以浓度近似的教学口径使用，条件文字逐条写入记录；不得把 Kf 直接用于高盐、强配位或真实废水组成预测。

## 纳入的 12 条（`source-reviewed` + `unreviewed`）

| 记录 | 净式 | Kf |
|---|---|---:|
| 四氨合镉(Ⅱ) | Cd²⁺ + 4 NH₃ ⇌ [Cd(NH₃)₄]²⁺ | 1.3×10⁷ |
| 四氰合镉(Ⅱ)酸根 | Cd²⁺ + 4 CN⁻ ⇌ [Cd(CN)₄]²⁻ | 3×10¹⁸ |
| 二氰合铜(Ⅰ)酸根 | Cu⁺ + 2 CN⁻ ⇌ [Cu(CN)₂]⁻ | 1.0×10¹⁶ |
| 四氰合铜(Ⅱ)酸根 | Cu²⁺ + 4 CN⁻ ⇌ [Cu(CN)₄]²⁻ | 1.0×10²⁵ |
| 六氰合铁(Ⅱ)酸根 | Fe²⁺ + 6 CN⁻ ⇌ [Fe(CN)₆]⁴⁻ | 1.5×10³⁵ |
| 六氰合铁(Ⅲ)酸根 | Fe³⁺ + 6 CN⁻ ⇌ [Fe(CN)₆]³⁻ | 2×10⁴³ |
| 六硫氰酸根合铁(Ⅲ)酸根 | Fe³⁺ + 6 SCN⁻ ⇌ [Fe(SCN)₆]³⁻ | 3.2×10³ |
| 四氯合汞(Ⅱ)酸根 | Hg²⁺ + 4 Cl⁻ ⇌ [HgCl₄]²⁻ | 1.1×10¹⁶ |
| 二氰合银(Ⅰ)酸根 | Ag⁺ + 2 CN⁻ ⇌ [Ag(CN)₂]⁻ | 1×10²¹ |
| 四氰合锌(Ⅱ)酸根 | Zn²⁺ + 4 CN⁻ ⇌ [Zn(CN)₄]²⁻ | 2.1×10¹⁹ |
| 四硫氰酸根合银(Ⅰ)酸根 | Ag⁺ + 4 SCN⁻ ⇌ [Ag(SCN)₄]³⁻ | 1.2×10¹⁰ |
| 四氯合铂(Ⅱ)酸根 | Pt²⁺ + 4 Cl⁻ ⇌ [PtCl₄]²⁻ | 1×10¹⁶ |

逐条核对内容：

1. **方向**：全部按原表的“游离金属离子 + 配体 → 配离子”正方向转录，不改为解离式。
2. **系数**：配体系数采用原表数值（2、4、6），产物系数为 1；未做约分或扩倍。
3. **物态**：金属离子、配体与配离子均按水相 `aq` 记账；表中没有固相或气相产物。
4. **电荷**：产物电荷 = 金属离子电荷 + 配体电荷 × 系数。测试逐条用 `validateReaction` 检查元素与电荷守恒，产物总电荷为零或与配体电荷一致。
5. **氧化态**：金属在净式中不改变价态——Cu(Ⅰ)、Cu(Ⅱ)、Fe(Ⅱ)、Fe(Ⅲ)、Hg(Ⅱ)、Pt(Ⅱ)、Ag(Ⅰ)、Cd(Ⅱ)、Zn(Ⅱ) 均按记录标题标注，测试断言自由金属离子带正电且与配离子价态一致。
6. **常数口径**：Kf 为总生成常数（ cumulative ），不是逐级常数；不能把六配位总式拆成六个单配位步骤相加，也不能用不同配位数行的数值相减。
7. **边界**：配体水解（CN⁻ + H₂O ⇌ HCN + OH⁻、NH₃ 质子化、SCN⁻ 质子化）、金属水解、低配位中间体、固相（AgCN、CdS、HgS、Pt 金属等）与氧化还原均不在本式内。Kf 极大只说明配位有利，不证明真实溶液一定按该配位数存在。

## 未纳入的 11 条与理由

| 行 | 原因 |
|---|---|
| Al³⁺ + 6 F⁻ ⇌ [AlF₆]³⁻ | 与 `rx-reviewed-hexafluoroaluminate-formation` 同净式 |
| Co²⁺ + 6 NH₃ ⇌ [Co(NH₃)₆]²⁺ | 与 `rx-reviewed-hexaamminecobalt-ii-formation` 同净式 |
| Co³⁺ + 6 NH₃ ⇌ [Co(NH₃)₆]³⁺ | 与 `rx-reviewed-hexaamminecobalt-iii-formation` 同净式 |
| Cu²⁺ + 4 NH₃ ⇌ [Cu(NH₃)₄]²⁺ | 与 `rx-reviewed-tetraamminecopper-formation` 同净式（且对应种子 `v3-seed-d-22`） |
| Ni²⁺ + 6 NH₃ ⇌ [Ni(NH₃)₆]²⁺ | 与 `rx-reviewed-hexaamminenickel-formation` 同净式 |
| Ag⁺ + 2 Cl⁻ ⇌ [AgCl₂]⁻ | 与 `rx-reviewed-dichloridoargentate-formation` 同净式 |
| Ag⁺ + 2 NH₃ ⇌ [Ag(NH₃)₂]⁺ | 与 `rx-reviewed-diamminesilver-formation` 同净式（且对应种子 `v3-seed-d-21`） |
| Fe³⁺ + SCN⁻ ⇌ [Fe(SCN)]²⁺ | 与 `rx-reviewed-thiocyanatoiron-iii-formation` 同净式（且对应种子 `v3-seed-d-20`） |
| Pb²⁺ + 4 I⁻ ⇌ [PbI₄]²⁻ | 与 `rx-reviewed-tetraiodidoplumbate-formation` 同净式 |
| Co²⁺ + 4 SCN⁻ ⇌ [Co(SCN)₄]²⁻ | 与 `rx-reviewed-tetrathiocyanatocobalt-ii-formation` 同净式 |
| Zn²⁺ + 4 OH⁻ ⇌ [Zn(OH)₄]²⁻ | 把 4 个 OH⁻ 等价重写为 4 H₂O（反应物侧）与 4 H⁺（产物侧）后，与 `rx-reviewed-zinc-ii-fourth-hydrolysis` 同净式；同一化学不能以“OH⁻ 配位”和“水解”两种写法重复计数 |

去重方法：对全目录（来源复核记录、候选、种子、可播放场景）做两轮签名比较——保留物态与去除物态；同时对 OH⁻／H₃O⁺ 做等价重写，避免以不同酸碱写法绕过重复检查。结果写入 `reviewed-formation-constants-appendix-k.test.ts`。

## 与播放器的关系

`AgCl(s) + 2 NH₃ ⇌ [Ag(NH₃)₂]⁺ + Cl⁻` 原本是附录候选中的静态记录（`v3-seed-d-23`，来源为 OpenStax 15.2 的示例）。本批把它做成第 16 个可玩场景，目录签名机制因此合并了静态重复条目——同一净式只计一次，不把数据库记录与播放器重复计入。

场景的模型另取三条常数并注明边界：

- Ksp(AgCl) = 1.6×10⁻¹⁰（附录 J）；
- Kf([Ag(NH₃)₂]⁺) = 1.7×10⁷（附录 K）；
- Ka(NH₄⁺) = 10⁻⁹·²⁵（PHREEQC `phreeqc.dat`，25 °C）。

固定 pH 10.0、10 mL 虚拟体积，按总氨投料用二分法求溶解量；固相耗尽时转为未饱和并显式给出 Q/Ksp < 1。电荷由未建模的缓冲体系承担，账目只核算 Ag、Cl、N 三种元素，不伪造电荷闭合。

## 状态

- 12 条附录 K 记录与 1 个播放器净式均为 `source-reviewed` + `unreviewed`。
- 教师审核通过 0 条；本文件不构成教师审核、课堂验证或真实溶液预测。