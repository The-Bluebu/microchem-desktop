# USGS PHREEQC 水相反应核验

本批纳入 12 条可独立验证的资料记录。10 条沿表列方向，另有两条对同一数据库的行作反应相减。以 SOLUTION_SPECIES 判断所列溶质的水相身份，以 PHASES 中的相名绑定起始固相，水写为 H₂O(l)。电子为半反应的形式计量项。共用播放器和教师审核单独验收。 [USGS PHREEQC v1 Attachment B](https://wwwbrr.cr.usgs.gov/projects/GWC_coupled/phreeqc.v1/html/phqc_66.htm)

## 逐条定位

本地核对文本是 `.desktop-build/v3/evidence/phreeqc-attachment-b-additional.txt`。SHA-256 为 `98ce64e17ce09d21149e9ed22804cefb11c6fe9e71f3891b1223a6565ee98b76`。行号指此固定快照。数据库的式子保留反应方向，界面标出相态。未在本批为活度、离子强度或温度相关数值作参数化断言。

| 数据库位置与快照行 | 原式或相减依据 | 软件记录的具体边界 |
|---|---|---|
| SOLUTION_SPECIES 382 | Fe+2 + HCO3- = FeHCO3+ | 配体为碳酸氢根，产物是溶解态亚铁配合物 |
| SOLUTION_SPECIES 389 | Fe+2 + HSO4- = FeHSO4+ | 亚铁价态保持二价，硫酸根配合物分开计量 |
| SOLUTION_SPECIES 428 | 2 Fe+3 + 2 H2O = Fe2(OH)2+4 + 2 H+ | 水相二核组成，连接方式需要独立结构证据 |
| SOLUTION_SPECIES 774 | Pb+2 + NO3- = PbNO3+ | 游离铅(Ⅱ)与一份硝酸根的溶解态缔合 |
| SOLUTION_SPECIES 659 | Zn+2 + 2 Cl- = ZnCl2 | 中性水相组分与同组成固体分开 |
| SOLUTION_SPECIES 570、565 | H4SiO4 = H2SiO4-2 + 2 H+；H4SiO4 = H3SiO4- + H+ | 总式减去一级解离，得到 H₃SiO₄⁻ ⇌ H₂SiO₄²⁻ + H⁺ |
| SOLUTION_SPECIES 270、265 | H+ + 2 F- = HF2-；H+ + F- = HF | 两个缔合行相减，得到 HF + F⁻ ⇌ HF₂⁻ |
| SOLUTION_SPECIES 575 | H4SiO4 + 4 H+ + 6 F- = SiF6-2 + 4 H2O | 起始硅与生成硅均在水相，保持四价 |
| PHASES 926–927 | Chrysotile · Mg3Si2O5(OH)4 + 6 H+ = H2O + 2 H4SiO4 + 3 Mg+2 | 指定温石棉固相，水相产物为正硅酸和镁离子 |
| PHASES 954–955 | Pyrite · FeS2 + 2 H+ + 2 e- = Fe+2 + 2 HS- | 二硫化物半式，电子须和另一个半式相消 |
| PHASES 981–982 | Hausmannite · Mn3O4 + 8 H+ + 2 e- = 3 Mn+2 + 4 H2O | 指定黑锰矿固相，终态写为水相 Mn²⁺ |
| PHASES 986–987 | Manganite · MnOOH + 3 H+ + e- = Mn+2 + 2 H2O | 起始水锰矿与 MnO₂ 转化为 MnOOH 的放电半式各自单列 |

## 去重与验证

- Fe(SO₄)₂⁻ 的水相总缔合已由 `rx-reviewed-iron-iii-disulfate-aqueous-pairing` 收录。正式批次扣除该式。
- 方解石、文石用相同组成的溶解式分别建相记录。SiO2(a)、Chalcedony、Quartz 也共享对应水相净式。本批将这些相态差异留在已有反应关联中。
- Fe(OH)3(a) 的酸溶式与现有组成相同的铁氢氧化物酸溶和溶度积关系相关。中性 Fe(OH)₃ 水相条目另有配位和相态问题，因此暂列为待核查。
- 独立 Python 逐条比对官方行与应用记录的化学组成、电荷、相态和有向净系数。应用 Vitest 另对已核验记录、可播放场景、所有原始种子及可解析变体检验净式等价，包括互逆、共同倍乘和酸碱写法。六氟合硅酸根、黄铁矿和锰矿半式只计所列科学反应。

定向运行 `npx vitest run src/reactions/data/reviewed-aqueous-authority-wave.test.ts` 和范围内 ESLint。
