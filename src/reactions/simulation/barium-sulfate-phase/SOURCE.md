# 硫酸钡固相形成的计量与平衡

共用模型使用同一条已复核的可逆净式。资料库从重晶石的溶解方向登记为 BaSO₄(s) ⇌ Ba²⁺(aq) + SO₄²⁻(aq)，稳定 ID 为 `rx-reviewed-sp-barium-sulfate`。播放器采用相反的表达方向，使正反应进度对应净生成的固体。净式本身的离子、电荷和物相由现有反应记录提供。 [原反应记录](../../data/reviewed-solubility.ts)

## 常数和适用条件

- 采用现有硫酸钡专题所用的 USGS PHREEQC 重晶石（Barite）条目，25 °C 的 log₁₀ Kₛₚ = −9.970，Kₛₚ ≈ 1.071519305×10⁻¹⁰。版本 2 手册附录 B 的定位为打印页 301、PDF 页 315。版本 1 官方数据库的 `PHASES → Barite` 条目独立定位了同一条净式和 log₁₀ K。现有本地版本 1 文本第 836–838 行，对应 SHA-256 `98ce64e17ce09d21149e9ed22804cefb11c6fe9e71f3891b1223a6565ee98b76`。 [USGS v2 手册](https://water.usgs.gov/water-resources/software/PHREEQC/Phreeqc_2_1999_manual.pdf#page=315) · [USGS v1 数据库](https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm)
- 反应资料的 OpenStax 附录 J 来源保留为硫酸钡条目定位。其本地网页转换第 376 行显示 2.3×10⁻⁸，与选用的 USGS 数值不同。此模型固定使用 USGS 记录，来源差异保留待进一步核查。转换文件 SHA-256 为 `bf211911d96774721d2507ccacba000cf509d26de9f19fdea85d9f46b7c3cd22`。 [OpenStax Appendix J](https://openstax.org/books/chemistry-2e/pages/j-solubility-products)
- 固定 40 mL 的教学模型，初始离子各输入 0–4 µmol，折算为 0–100 µmol/L。初始固相为零。用浓度除以标准浓度 1 mol/L 近似活动度，纯 BaSO₄ 固相活动度取 1。Na⁺ 与 Cl⁻ 只用于核验总电荷。离子对、其他固相、成核与动力学未纳入。稀释已有固体的独立对照仍由硫酸钡专题完成。 [共享平衡约定与现有专题](../../expansion/barium-sulfate/bariumSulfateModel.ts)

## 计算与复验

以 µmol 表示初始离子量 a、b，体积 V 以 L 表示。定义 c = Kₛₚ(V × 10⁶)²。若 ab ≤ c，模型无净析出；若 ab > c，反应进度 x 满足 (a − x)(b − x) = c。独立测试使用避免根相减消去有效数字的式子 x = 2(ab − c) / [a + b + √((a − b)² + 4c)]，复算由共享离子模型给出的平衡终点。两相的钡和硫酸根分别守恒，含旁观离子的电荷总和为零。

默认 a = 1.0、b = 1.6 µmol 时，初始 Qₛₚ/Kₛₚ ≈ 9.33254。平衡时固体、游离钡、游离硫酸根分别为 0.78868494、0.21131506、0.81131506 µmol，Qₛₚ/Kₛₚ = 1。a = b ≈ 0.41405687 µmol 为饱和边界。两种离子的初始量均为 0.2 µmol 时，体系保持无固相的未饱和状态。

播放轴将初态与平衡终态按一条平滑曲线插值，保留每一帧的守恒。中间点可以仍为过饱和态，横轴没有物理时间单位。模型测试覆盖 36 组投料与 51 个进度点，共 1,836 组物料或电荷核验，另核对饱和边界、缺失离子、投料边界和与既有专题一致性。此证据验证科学模型，播放器画布、课件与 Windows 制品由集成阶段分别验证。 [专项测试](bariumSulfatePhaseModel.test.ts)
