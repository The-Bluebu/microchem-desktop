import { parseEquation, type EvidenceRef, type ReactionRecord, type Term } from '../core'

const sourceUrl = 'https://openstax.org/books/chemistry-2e/pages/l-standard-electrode-half-cell-potentials'

type NamedSpecies = readonly [id: string, nameZh: string]

const species: Readonly<Record<string, NamedSpecies>> = {
  'Li⁺': ['lithium-ion', '锂离子'],
  Li: ['lithium-metal', '锂'],
  'K⁺': ['potassium-ion', '钾离子'],
  K: ['potassium-metal', '钾'],
  'Na⁺': ['sodium-ion', '钠离子'],
  Na: ['sodium-metal', '钠'],
  'Ca²⁺': ['calcium-ion', '钙离子'],
  Ca: ['calcium-metal', '钙'],
  'Mg²⁺': ['magnesium-ion', '镁离子'],
  Mg: ['magnesium-metal', '镁'],
  'Al³⁺': ['aluminum-ion', '铝离子'],
  Al: ['aluminum-metal', '铝'],
  'Ni²⁺': ['nickel-ii-ion', '镍(Ⅱ)离子'],
  Ni: ['nickel-metal', '镍'],
  'Co²⁺': ['cobalt-ii-ion', '钴(Ⅱ)离子'],
  Co: ['cobalt-metal', '钴'],
  'Cd²⁺': ['cadmium-ii-ion', '镉(Ⅱ)离子'],
  Cd: ['cadmium-metal', '镉'],
  'Fe²⁺': ['ferrous', '亚铁离子'],
  Fe: ['iron-metal', '铁'],
  'Hg²⁺': ['mercuric', '汞(Ⅱ)离子'],
  'Hg₂²⁺': ['mercury-i-dimer', '二聚汞(Ⅰ)离子'],
  'Hg₂Cl₂': ['mercury-i-chloride', '氯化亚汞'],
  'Pb²⁺': ['lead-ii-ion', '铅(Ⅱ)离子'],
  Pb: ['lead-metal', '铅'],
  'NO₃⁻': ['nitrate', '硝酸根'],
  'HNO₂': ['nitrous-acid', '亚硝酸'],
  Hg: ['mercury-metal', '汞'],
  'Pt²⁺': ['platinum-ii-ion', '铂(Ⅱ)离子'],
  Pt: ['platinum-metal', '铂'],
  'Au³⁺': ['gold-iii-ion', '金(Ⅲ)离子'],
  Au: ['gold-metal', '金'],
  'F₂': ['fluorine', '氟气'],
  'F⁻': ['fluoride', '氟离子'],
  'Cl₂': ['chlorine', '氯气'],
  'Cl⁻': ['chloride', '氯离子'],
  'Br₂': ['bromine', '溴'],
  'Br⁻': ['bromide', '溴离子'],
  'H₂O₂': ['hydrogen-peroxide', '过氧化氢'],
  'H₃O⁺': ['hydronium', '水合氢离子'],
  'H₂O': ['water', '水'],
  'O₂': ['oxygen', '氧气'],
  'OH⁻': ['hydroxide', '氢氧根'],
  'Cr₂O₇²⁻': ['dichromate', '重铬酸根'],
  'Cr³⁺': ['chromium-iii-ion', '铬(Ⅲ)离子'],
  'MnO₂': ['manganese-dioxide', '二氧化锰'],
  'H⁺': ['proton', '氢离子'],
  'Mn²⁺': ['manganese-ii-ion', '锰(Ⅱ)离子'],
  AgCl: ['silver-chloride', '氯化银'],
  Ag: ['silver-metal', '银'],
  'Ag₂CrO₄': ['silver-chromate', '铬酸银'],
  'CrO₄²⁻': ['chromate', '铬酸根'],
  'Ag⁺': ['silver-ion', '银离子'],
  'Sn²⁺': ['tin-ii-ion', '锡(Ⅱ)离子'],
  Sn: ['tin-metal', '锡'],
  'Ba²⁺': ['barium-ion', '钡离子'],
  Ba: ['barium-metal', '钡'],
  'Cu²⁺': ['cupric', '铜(Ⅱ)离子'],
  Cu: ['copper-metal', '铜'],
  'e⁻': ['electron', '电子'],
  'Be²⁺': ['beryllium-ion', '铍(Ⅱ)离子'],
  'Be': ['beryllium-metal', '铍'],
  'Ce': ['cerium-metal', '铈'],
  'La³⁺': ['lanthanum-iii-ion', '镧(Ⅲ)离子'],
  'La': ['lanthanum-metal', '镧'],
  'Nd³⁺': ['neodymium-iii-ion', '钕(Ⅲ)离子'],
  'Nd': ['neodymium-metal', '钕'],
  'Sm³⁺': ['samarium-iii-ion', '钐(Ⅲ)离子'],
  'Sm': ['samarium-metal', '钐'],
  'Gd³⁺': ['gadolinium-iii-ion', '钆(Ⅲ)离子'],
  'Gd': ['gadolinium-metal', '钆'],
  'Lu³⁺': ['lutetium-iii-ion', '镥(Ⅲ)离子'],
  'Lu': ['lutetium-metal', '镥'],
  'Sc³⁺': ['scandium-iii-ion', '钪(Ⅲ)离子'],
  'Sc': ['scandium-metal', '钪'],
  'Y³⁺': ['yttrium-iii-ion', '钇(Ⅲ)离子'],
  'Y': ['yttrium-metal', '钇'],
  'Zr⁴⁺': ['zirconium-iv-ion', '锆(Ⅳ)离子'],
  'Zr': ['zirconium-metal', '锆'],
  'Hf⁴⁺': ['hafnium-iv-ion', '铪(Ⅳ)离子'],
  'Hf': ['hafnium-metal', '铪'],
  'SiO₃²⁻': ['metasilicate', '偏硅酸根'],
  'Si': ['silicon', '硅'],
  'TeO₂': ['tellurium-dioxide', '二氧化碲'],
  'Te': ['tellurium', '碲'],
  'I₂': ['iodine', '碘'],
  'I⁻': ['iodide', '碘离子'],
  '[Zn(NH₃)₄]²⁺': ['tetraamminezinc-ii', '四氨合锌(Ⅱ)离子'],
  'Zn': ['zinc-metal', '锌'],
  'NH₃': ['ammonia', '氨'],
  'Au⁺': ['gold-i-ion', '金(Ⅰ)离子'],
  'Ce⁴⁺': ['cerium-iv-ion', '铈(Ⅳ)离子'],
  'Ce³⁺': ['cerium-iii-ion', '铈(Ⅲ)离子'],
  'Cr²⁺': ['chromium-ii-ion', '铬(Ⅱ)离子'],
  'Ga³⁺': ['gallium-iii-ion', '镓(Ⅲ)离子'],
  'In³⁺': ['indium-iii-ion', '铟(Ⅲ)离子'],
  'Pd²⁺': ['palladium-ii-ion', '钯(Ⅱ)离子'],
  'Rb⁺': ['rubidium-ion', '铷离子'],
  'Ti²⁺': ['titanium-ii-ion', '钛(Ⅱ)离子'],
  'V²⁺': ['vanadium-ii-ion', '钒(Ⅱ)离子'],
  'Sr²⁺': ['strontium-ion', '锶离子'],
  'Cr': ['chromium-metal', '铬'],
  'Ga': ['gallium-metal', '镓'],
  'In': ['indium-metal', '铟'],
  'Pd': ['palladium-metal', '钯'],
  'Mn': ['manganese-metal', '锰'],
  'Rb': ['rubidium-metal', '铷'],
  'Sr': ['strontium-metal', '锶'],
  'Ti': ['titanium-metal', '钛'],
  'V': ['vanadium-metal', '钒'],
}

interface Row {
  id: string
  titleZh: string
  expression: string
  e0: string
  locator: string
  boundary?: string
}

const rows: readonly Row[] = [
  {
    id: 'lithium', titleZh: '锂离子还原为金属锂', expression: 'Li⁺(aq) + e⁻ → Li(s)', e0: '−3.04',
    locator: 'Appendix L · Standard Electrode (Half-Cell) Potentials · Li⁺ + e⁻ ⟶ Li · E° = −3.04 V',
  },
  {
    id: 'potassium', titleZh: '钾离子还原为金属钾', expression: 'K⁺(aq) + e⁻ → K(s)', e0: '−2.931',
    locator: 'Appendix L · K⁺ + e⁻ ⟶ K · E° = −2.931 V',
  },
  {
    id: 'sodium', titleZh: '钠离子还原为金属钠', expression: 'Na⁺(aq) + e⁻ → Na(s)', e0: '−2.71',
    locator: 'Appendix L · Na⁺ + e⁻ ⟶ Na · E° = −2.71 V',
  },
  {
    id: 'magnesium', titleZh: '镁离子还原为金属镁', expression: 'Mg²⁺(aq) + 2 e⁻ → Mg(s)', e0: '−2.372',
    locator: 'Appendix L · Mg²⁺ + 2 e⁻ ⟶ Mg · E° = −2.372 V',
  },
  {
    id: 'cadmium', titleZh: '镉(Ⅱ)离子还原为金属镉', expression: 'Cd²⁺(aq) + 2 e⁻ → Cd(s)', e0: '−0.4030',
    locator: 'Appendix L · Cd²⁺ + 2 e⁻ ⟶ Cd · E° = −0.4030 V',
  },
  {
    id: 'iron', titleZh: '亚铁离子还原为金属铁', expression: 'Fe²⁺(aq) + 2 e⁻ → Fe(s)', e0: '−0.447',
    locator: 'Appendix L · Fe²⁺ + 2 e⁻ ⟶ Fe · E° = −0.447 V',
  },
  {
    id: 'mercury', titleZh: '汞(Ⅱ)离子还原为金属汞', expression: 'Hg²⁺(aq) + 2 e⁻ → Hg(l)', e0: '+0.851',
    locator: 'Appendix L · Hg²⁺ + 2 e⁻ ⟶ Hg · E° = +0.851 V',
  },
  {
    id: 'platinum', titleZh: '铂(Ⅱ)离子还原为金属铂', expression: 'Pt²⁺(aq) + 2 e⁻ → Pt(s)', e0: '+1.20',
    locator: 'Appendix L · Pt²⁺ + 2 e⁻ ⟶ Pt · E° = +1.20 V',
  },
  {
    id: 'gold', titleZh: '金(Ⅲ)离子还原为金属金', expression: 'Au³⁺(aq) + 3 e⁻ → Au(s)', e0: '+1.498',
    locator: 'Appendix L · Au³⁺ + 3 e⁻ ⟶ Au · E° = +1.498 V',
  },
  {
    id: 'fluorine', titleZh: '氟气还原为氟离子', expression: 'F₂(g) + 2 e⁻ → 2 F⁻(aq)', e0: '+2.866',
    locator: 'Appendix L · F₂ + 2 e⁻ ⟶ 2 F⁻ · E° = +2.866 V',
  },
  {
    id: 'chlorine', titleZh: '氯气还原为氯离子', expression: 'Cl₂(g) + 2 e⁻ → 2 Cl⁻(aq)', e0: '+1.35827',
    locator: 'Appendix L · Cl₂ + 2 e⁻ ⟶ 2 Cl⁻ · E° = +1.35827 V',
  },
  {
    id: 'bromine', titleZh: '溴还原为溴离子', expression: 'Br₂(aq) + 2 e⁻ → 2 Br⁻(aq)', e0: '+1.0873',
    locator: 'Appendix L · Br₂(aq) + 2 e⁻ ⟶ 2 Br⁻ · E° = +1.0873 V',
  },
  {
    id: 'oxygen-alkaline', titleZh: '氧气在碱性条件下还原', expression: 'O₂(g) + 2 H₂O(l) + 4 e⁻ → 4 OH⁻(aq)', e0: '+0.401',
    locator: 'Appendix L · O₂ + 2 H₂O + 4 e⁻ ⟶ 4 OH⁻ · E° = +0.401 V',
  },
  {
    id: 'dichromate', titleZh: '酸性重铬酸根还原为铬(Ⅲ)', expression: 'Cr₂O₇²⁻(aq) + 14 H₃O⁺(aq) + 6 e⁻ → 2 Cr³⁺(aq) + 21 H₂O(l)', e0: '+1.232',
    locator: 'Appendix L · Cr₂O₇²⁻ + 14 H₃O⁺ + 6 e⁻ ⟶ 2 Cr³⁺ + 21 H₂O · E° = +1.232 V',
  },
  {
    id: 'silver-chloride', titleZh: '氯化银电极的银还原', expression: 'AgCl(s) + e⁻ → Ag(s) + Cl⁻(aq)', e0: '+0.22233',
    locator: 'Appendix L · AgCl + e⁻ ⟶ Ag + Cl⁻ · E° = +0.22233 V',
  },
  {
    id: 'silver-chromate', titleZh: '铬酸银的银还原', expression: 'Ag₂CrO₄(s) + 2 e⁻ → 2 Ag(s) + CrO₄²⁻(aq)', e0: '+0.45',
    locator: 'Appendix L · Ag₂CrO₄ + 2 e⁻ ⟶ 2 Ag + CrO₄²⁻ · E° = +0.45 V',
  },
  {
    id: 'silver', titleZh: '银离子还原为金属银', expression: 'Ag⁺(aq) + e⁻ → Ag(s)', e0: '+0.7996',
    locator: 'Appendix L · Ag⁺ + e⁻ ⟶ Ag · E° = +0.7996 V',
  },
  {
    id: 'copper', titleZh: '铜(Ⅱ)离子还原为金属铜', expression: 'Cu²⁺(aq) + 2 e⁻ → Cu(s)', e0: '+0.337',
    locator: 'Appendix L · Cu²⁺ + 2 e⁻ ⟶ Cu · E° = +0.337 V',
  },
  {
    id: 'gold-i', titleZh: '金(Ⅰ)离子还原为金', expression: 'Au⁺(aq) + e⁻ → Au(s)', e0: '+1.692',
    locator: 'Appendix L · Au⁺ + e⁻ ⟶ Au · E° = +1.692 V',
  },
  {
    id: 'cerium-iv-iii', titleZh: '铈(Ⅳ)离子还原为铈(Ⅲ)离子', expression: 'Ce⁴⁺(aq) + e⁻ → Ce³⁺(aq)', e0: '+1.61',
    locator: 'Appendix L · Ce⁴⁺ + e⁻ ⟶ Ce³⁺ · E° = +1.61 V',
  },
  {
    id: 'chromium-iii-metal', titleZh: '铬(Ⅲ)离子还原为铬', expression: 'Cr³⁺(aq) + 3 e⁻ → Cr(s)', e0: '−0.744',
    locator: 'Appendix L · Cr³⁺ + 3 e⁻ ⟶ Cr · E° = −0.744 V',
  },
  {
    id: 'chromium-iii-ii', titleZh: '铬(Ⅲ)离子还原为铬(Ⅱ)离子', expression: 'Cr³⁺(aq) + e⁻ → Cr²⁺(aq)', e0: '−0.407',
    locator: 'Appendix L · Cr³⁺ + e⁻ ⟶ Cr²⁺ · E° = −0.407 V',
  },
  {
    id: 'chromium-ii-metal', titleZh: '铬(Ⅱ)离子还原为铬', expression: 'Cr²⁺(aq) + 2 e⁻ → Cr(s)', e0: '−0.913',
    locator: 'Appendix L · Cr²⁺ + 2 e⁻ ⟶ Cr · E° = −0.913 V',
  },
  {
    id: 'gallium', titleZh: '镓(Ⅲ)离子还原为镓', expression: 'Ga³⁺(aq) + 3 e⁻ → Ga(s)', e0: '−0.549',
    locator: 'Appendix L · Ga³⁺ + 3 e⁻ ⟶ Ga · E° = −0.549 V',
  },
  {
    id: 'indium', titleZh: '铟(Ⅲ)离子还原为铟', expression: 'In³⁺(aq) + 3 e⁻ → In(s)', e0: '−0.3382',
    locator: 'Appendix L · In³⁺ + 3 e⁻ ⟶ In · E° = −0.3382 V',
  },
  {
    id: 'palladium', titleZh: '钯(Ⅱ)离子还原为钯', expression: 'Pd²⁺(aq) + 2 e⁻ → Pd(s)', e0: '+0.987',
    locator: 'Appendix L · Pd²⁺ + 2 e⁻ ⟶ Pd · E° = +0.987 V',
  },
  {
    id: 'manganese-metal', titleZh: '锰(Ⅱ)离子还原为锰', expression: 'Mn²⁺(aq) + 2 e⁻ → Mn(s)', e0: '−1.185',
    locator: 'Appendix L · Mn²⁺ + 2 e⁻ ⟶ Mn · E° = −1.185 V',
  },
  {
    id: 'strontium', titleZh: '锶离子还原为锶', expression: 'Sr²⁺(aq) + 2 e⁻ → Sr(s)', e0: '−2.89',
    locator: 'Appendix L · Sr²⁺ + 2 e⁻ ⟶ Sr · E° = −2.89 V',
  },
  {
    id: 'rubidium', titleZh: '铷离子还原为铷', expression: 'Rb⁺(aq) + e⁻ → Rb(s)', e0: '−2.98',
    locator: 'Appendix L · Rb⁺ + e⁻ ⟶ Rb · E° = −2.98 V',
  },
  {
    id: 'titanium-ii', titleZh: '钛(Ⅱ)离子还原为钛', expression: 'Ti²⁺(aq) + 2 e⁻ → Ti(s)', e0: '−1.630',
    locator: 'Appendix L · Ti²⁺ + 2 e⁻ ⟶ Ti · E° = −1.630 V',
  },
  {
    id: 'vanadium-ii', titleZh: '钒(Ⅱ)离子还原为钒', expression: 'V²⁺(aq) + 2 e⁻ → V(s)', e0: '−1.19',
    locator: 'Appendix L · V²⁺ + 2 e⁻ ⟶ V · E° = −1.19 V',
  },
  {
    id: 'beryllium', titleZh: '铍(Ⅱ)离子还原为铍', expression: 'Be²⁺(aq) + 2 e⁻ → Be(s)', e0: '−1.847',
    locator: 'Appendix L · Be²⁺ + 2 e⁻ ⟶ Be · E° = −1.847 V',
  },
  {
    id: 'cerium-iii-metal', titleZh: '铈(Ⅲ)离子还原为铈', expression: 'Ce³⁺(aq) + 3 e⁻ → Ce(s)', e0: '−2.483',
    locator: 'Appendix L · Ce³⁺ + 3 e⁻ ⟶ Ce · E° = −2.483 V',
  },
  {
    id: 'lanthanum', titleZh: '镧(Ⅲ)离子还原为镧', expression: 'La³⁺(aq) + 3 e⁻ → La(s)', e0: '−2.52',
    locator: 'Appendix L · La³⁺ + 3 e⁻ ⟶ La · E° = −2.52 V',
  },
  {
    id: 'neodymium', titleZh: '钕(Ⅲ)离子还原为钕', expression: 'Nd³⁺(aq) + 3 e⁻ → Nd(s)', e0: '−2.323',
    locator: 'Appendix L · Nd³⁺ + 3 e⁻ ⟶ Nd · E° = −2.323 V',
  },
  {
    id: 'samarium', titleZh: '钐(Ⅲ)离子还原为钐', expression: 'Sm³⁺(aq) + 3 e⁻ → Sm(s)', e0: '−2.304',
    locator: 'Appendix L · Sm³⁺ + 3 e⁻ ⟶ Sm · E° = −2.304 V',
  },
  {
    id: 'gadolinium', titleZh: '钆(Ⅲ)离子还原为钆', expression: 'Gd³⁺(aq) + 3 e⁻ → Gd(s)', e0: '−2.279',
    locator: 'Appendix L · Gd³⁺ + 3 e⁻ ⟶ Gd · E° = −2.279 V',
  },
  {
    id: 'lutetium', titleZh: '镥(Ⅲ)离子还原为镥', expression: 'Lu³⁺(aq) + 3 e⁻ → Lu(s)', e0: '−2.28',
    locator: 'Appendix L · Lu³⁺ + 3 e⁻ ⟶ Lu · E° = −2.28 V',
  },
  {
    id: 'scandium', titleZh: '钪(Ⅲ)离子还原为钪', expression: 'Sc³⁺(aq) + 3 e⁻ → Sc(s)', e0: '−2.09',
    locator: 'Appendix L · Sc³⁺ + 3 e⁻ ⟶ Sc · E° = −2.09 V',
  },
  {
    id: 'yttrium', titleZh: '钇(Ⅲ)离子还原为钇', expression: 'Y³⁺(aq) + 3 e⁻ → Y(s)', e0: '−2.37',
    locator: 'Appendix L · Y³⁺ + 3 e⁻ ⟶ Y · E° = −2.37 V',
  },
  {
    id: 'zirconium', titleZh: '锆(Ⅳ)离子还原为锆', expression: 'Zr⁴⁺(aq) + 4 e⁻ → Zr(s)', e0: '−1.539',
    locator: 'Appendix L · Zr⁴⁺ + 4 e⁻ ⟶ Zr · E° = −1.539 V',
  },
  {
    id: 'hafnium', titleZh: '铪(Ⅳ)离子还原为铪', expression: 'Hf⁴⁺(aq) + 4 e⁻ → Hf(s)', e0: '−1.55',
    locator: 'Appendix L · Hf⁴⁺ + 4 e⁻ ⟶ Hf · E° = −1.55 V',
  },
  {
    id: 'silicate-metal', titleZh: '硅酸根在碱性表列半式中还原为硅', expression: 'SiO₃²⁻(aq) + 3 H₂O(l) + 4 e⁻ → Si(s) + 6 OH⁻(aq)', e0: '−1.697',
    locator: 'Appendix L · SiO₃²⁻ + 3 H₂O + 4 e⁻ ⟶ Si + 6 OH⁻ · E° = −1.697 V',
    boundary: 'SiO₃²⁻ 沿用原表的形式物种，不能据此判断实际水相的质子化或聚合分布。',
  },
  {
    id: 'tellurium-oxide', titleZh: '二氧化碲在酸性表列半式中还原为碲', expression: 'TeO₂(s) + 4 H⁺(aq) + 4 e⁻ → Te(s) + 2 H₂O(l)', e0: '+0.593',
    locator: 'Appendix L · TeO₂ + 4 H⁺ + 4 e⁻ ⟶ Te + 2 H₂O · E° = +0.593 V',
  },
  {
    id: 'iodine', titleZh: '碘还原为碘离子', expression: 'I₂(s) + 2 e⁻ → 2 I⁻(aq)', e0: '+0.5355',
    locator: 'Appendix L · I₂ + 2 e⁻ ⟶ 2 I⁻ · E° = +0.5355 V',
  },
  {
    id: 'tetraamminezinc', titleZh: '四氨合锌(Ⅱ)还原为锌', expression: '[Zn(NH₃)₄]²⁺(aq) + 2 e⁻ → Zn(s) + 4 NH₃(aq)', e0: '−1.04',
    locator: 'Appendix L · [Zn(NH₃)₄]²⁺ + 2 e⁻ ⟶ Zn + 4 NH₃ · E° = −1.04 V',
  },
  {
    id: 'mercuric-mercurous', titleZh: '汞(Ⅱ)离子还原为二聚汞(Ⅰ)离子', expression: '2 Hg²⁺(aq) + 2 e⁻ → Hg₂²⁺(aq)', e0: '+0.92',
    locator: 'Appendix L · 2 Hg²⁺ + 2 e⁻ ⟶ Hg₂²⁺ · E° = +0.92 V',
  },
  {
    id: 'mercurous-metal', titleZh: '二聚汞(Ⅰ)离子还原为汞', expression: 'Hg₂²⁺(aq) + 2 e⁻ → 2 Hg(l)', e0: '+0.7973',
    locator: 'Appendix L · Hg₂²⁺ + 2 e⁻ ⟶ 2 Hg · E° = +0.7973 V',
  },
  {
    id: 'calomel', titleZh: '氯化亚汞还原为汞', expression: 'Hg₂Cl₂(s) + 2 e⁻ → 2 Hg(l) + 2 Cl⁻(aq)', e0: '+0.26808',
    locator: 'Appendix L · Hg₂Cl₂ + 2 e⁻ ⟶ 2 Hg + 2 Cl⁻ · E° = +0.26808 V',
  },
  {
    id: 'lead-metal', titleZh: '铅(Ⅱ)离子还原为铅', expression: 'Pb²⁺(aq) + 2 e⁻ → Pb(s)', e0: '−0.1262',
    locator: 'Appendix L · Pb²⁺ + 2 e⁻ ⟶ Pb · E° = −0.1262 V',
  },
  {
    id: 'nitrate-nitrous-acid', titleZh: '硝酸根在酸性表列半式中还原为亚硝酸', expression: 'NO₃⁻(aq) + 3 H⁺(aq) + 2 e⁻ → HNO₂(aq) + H₂O(l)', e0: '+0.92',
    locator: 'Appendix L · NO₃⁻ + 3 H⁺ + 2 e⁻ ⟶ HNO₂ + H₂O · E° = +0.92 V',
  },
]

function toTerm(term: { formula: string; coefficient: number; phase?: Term['phase'] }): Term {
  const [speciesId, nameZh] = species[term.formula] ?? ['appendix-l-' + term.formula, term.formula]
  return { speciesId, formula: term.formula, coefficient: term.coefficient, phase: term.phase, nameZh }
}

export const reviewedStandardPotentialsAppendixL: ReactionRecord[] = rows.map((row) => {
  const parsed = parseEquation(row.expression)
  const source: EvidenceRef = {
    id: 'openstax-chem2e-appendix-l-' + row.id,
    title: 'OpenStax Chemistry 2e · Appendix L',
    url: sourceUrl,
    locator: row.locator,
    kind: 'data',
  }
  return {
    id: 'rx-reviewed-standard-potential-' + row.id,
    revision: 1,
    titleZh: row.titleZh,
    reactants: parsed.reactants.map(toTerm),
    products: parsed.products.map(toTerm),
    conditions: ['25 °C、各物种活度为 1 的标准态，相对标准氢电极；表列值按还原方向书写，E° = ' + row.e0 + ' V。'],
    reversible: true,
    modelKind: 'electrochemical',
    scope: 'advanced_reference',
    topics: ['redox', 'electrochemistry'],
    phenomenon: '氧化态物种得到电子转为较低氧化态或金属单质，电子按式左侧计量计入。',
    limitations: [
      '半反应不能独立发生，必须与另一电极半反应按电子数联立成电池净反应。',
      'E° 只表示标准态的热力学趋势，不含过电位、动力学、络合与活度系数修正。',
      ...(row.boundary ? [row.boundary] : []),
    ],
    sources: [source],
    reviewState: { evidence: 'source-reviewed', teacher: 'unreviewed' },
  }
})
