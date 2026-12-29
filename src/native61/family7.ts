const CLUES: readonly (readonly [string, readonly string[]])[] = [
  [
    'molecular-geometry',
    [
      '价层电子','构型','几何形状','极性','构象',
      '电子对互斥',
      'vsepr',
      '空间构型',
      '分子构型',
      '分子形状',
      '立体构型',
      '键角',
      '键长',
      '孤电子对',
      '孤对电子',
      '电子域',
      '电子对数目',
      '成键电子对',
      '杂化轨道',
      '杂化类型',
      '中心原子',
      '分子极性',
      '极性分子',
      '非极性分子',
      '球棍模型',
      '空间填充模型',
      '比例模型',
      '正四面体',
      '三角锥',
      '平面三角形',
      '折线形',
      'v形',
      '直线形',
    ],
  ],
  [
    'unit-cell',
    [
      '晶胞',
      '晶格',
      '点阵',
      '均摊法',
      '均摊',
      '配位数',
      '配位',
      '密度计算',
      '晶体密度',
      '每个晶胞',
      '一个晶胞',
      '晶胞参数',
      '晶胞体积',
      '边长',
      '顶点',
      '棱上',
      '面心',
      '体心',
      '空间利用率',
      '原子个数比',
      '粒子数',
      '晶胞中',
      '单位晶胞',
      '最密堆积',
      '四面体空隙',
      '八面体空隙',
      '空隙',
      '坐标参数',
      '分数坐标',
    ],
  ],
  [
    'crystal-packing',
    [
      '堆积方式','原子层','层序',
      '堆积模型',
      '密堆积',
      '最密堆积',
      '面心立方',
      '体心立方',
      '六方最密',
      '简单立方',
      '层状',
      '层间',
      '堆积层',
      '层的堆积',
      'abab',
      'abcabc',
      'a-b-a',
      'a-b-c',
      '层顺序',
      '堆积顺序',
      '重复周期',
      '三维网状',
      '骨架',
      '层内',
      '配位数',
      '空间利用率',
      '空隙',
      '堆积',
      '晶体类型',
      '离子晶体',
      '原子晶体',
      '共价晶体',
      '金属晶体',
      '分子晶体',
    ],
  ],
  [
    'organic-geometry',
    [
      '共平面','空间约束','几何形状',
      '共面',
      '同一平面',
      '同一平面内',
      '平面结构',
      '共线',
      '同一直线',
      '共直线',
      '旋转',
      '内旋转',
      '可旋转',
      '自由旋转',
      '单键',
      '双键',
      '三键',
      '碳碳双键',
      '碳碳三键',
      '苯环',
      '平面六元环',
      '芳香环',
      '饱和碳',
      '四面体',
      '空间排列',
      '立体异构',
      '顺反',
      '对映',
      '手性',
      '手性碳',
      '构象',
      '链状',
      '环状',
      '平面性',
      '共面原子',
      '最大共面',
      '最多',
      '最少',
      '最少几个',
    ],
  ],
  [
    'structure-property',
    [
      '分子间作用力',
      '分子间力',
      '范德华力',
      '氢键',
      '沸点',
      '熔点',
      '熔沸点',
      '升华',
      '挥发性',
      '溶解性',
      '溶解度',
      '硬度',
      '导电性',
      '热稳定性',
      '稳定性',
      '密度',
      '相对分子质量',
      '极性强弱',
      '极性大小',
      '偶极',
      '色散力',
      '取向力',
      '诱导力',
      '沸点高低',
      '熔点高低',
      '比较沸点',
      '比较熔点',
      '性质差异',
      '熔融',
      '升华热',
    ],
  ],
];

const normalize = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。；：、？！“”"'’‘（）()【】[\]{}<>·,.;:!?\-_—–/\\]/g, '');

export function family7(query: string): string[] {
  const q = normalize(query);
  if (!q) return [];

  const firstPos = new Map<string, number>();
  const hits = new Set<string>();

  for (const [id, keywords] of CLUES) {
    for (const kw of keywords) {
      const k = normalize(kw);
      if (!k) continue;
      const idx = q.indexOf(k);
      if (idx >= 0) {
        hits.add(id);
        const prev = firstPos.get(id);
        if (prev === undefined || idx < prev) firstPos.set(id, idx);
      }
    }
  }

  const order = new Map<string, number>();
  CLUES.forEach(([id], i) => order.set(id, i));

  return [...hits].sort((a, b) => {
    const pa = firstPos.get(a) ?? Number.MAX_SAFE_INTEGER;
    const pb = firstPos.get(b) ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return (order.get(a) ?? 0) - (order.get(b) ?? 0);
  });
}
