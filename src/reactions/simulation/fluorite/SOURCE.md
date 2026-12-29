# 萤石的有限溶解与共同氟离子

稳定反应 ID 为 rx-reviewed-sp-calcium-fluoride。计算用 USGS PHREEQC 附录 B 的 PHASES · Fluorite 原式与 log₁₀Kₛₚ = −10.600，得 Kₛₚ ≈ 2.5119×10⁻¹¹。OpenStax 表 J1 有另一取值 4.0×10⁻¹¹，本场景只使用前者。固定虚拟体积 10 mL，忽略水相物种相互作用与其他相。 [USGS 原始条目](https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm) · [OpenStax 数值](https://openstax.org/books/chemistry-2e/pages/j-solubility-products)

令 x 为水相新溶解的 CaF₂ 式量浓度。初始游离 F⁻ 浓度为 f，离子积 Qₛₚ = (x/c°)((f + 2x)/c°)²，c° = 1 mol/L。f = 0 时饱和根为 (Kₛₚ/4)^(1/3) × c°。足量固相且无共同离子时应溶解约 1.8449305 µmol。加入虚拟初始 F⁻ 库存 4 µmol 后，独立用十进制二分复算为 0.8006261 µmol。只有 0.5 µmol 初始固相且无共同离子时，全部耗尽并且 Qₛₚ/Kₛₚ 约 0.01990536。

画布用颜色区分水相预存氟与来自固相的氟。比值由同一状态计算，曲线时间为课堂插值。模型不包含真实配液、酸碱变体、颗粒形状或可测的溶解速度。
