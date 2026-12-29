export function role33(q: string): "product" | "reactant" | "either" {
  const s = q.replace(/\s+/g, '');

  const reactantHints = [
    '反应物',
    '原料',
    '作为反应物',
    '作为原料',
    '反应物是',
    '原料是',
    '哪些是反应物',
    '哪些是原料',
    '属于反应物',
    '属于原料',
    '做反应物',
    '做原料',
    '用作反应物',
    '用作原料',
    '反应物为',
    '原料为',
    '反应物有',
    '原料有',
    '反应物包括',
    '原料包括',
    '参加反应的物质',
    '参与反应的物质',
    '消耗的物质',
    '起始物质',
    '投入的物质',
    '加入的物质',
    '所用的物质',
    '反应前存在的物质'
  ];

  const productHints = [
    '生成物',
    '产物',
    '反应产物',
    '生成的物质',
    '产生的物质',
    '得到',
    '制得',
    '制备',
    '生成',
    '产生',
    '制取',
    '析出',
    '收集到',
    '获得',
    '主要产物',
    '最终产物',
    '目标产物',
    '反应生成',
    '反应产生',
    '反应得到',
    '反应制得',
    '反应析出',
    '反应收集',
    '反应获得',
    '生成物是',
    '产物是',
    '生成物为',
    '产物为',
    '生成物有',
    '产物有',
    '生成物包括',
    '产物包括',
    '哪些是生成物',
    '哪些是产物',
    '属于生成物',
    '属于产物',
    '做生成物',
    '做产物',
    '用作生成物',
    '用作产物',
    '反应后存在的物质',
    '反应新生成的物质'
  ];

  if (reactantHints.some(h => s.includes(h))) {
    if (productHints.some(h => s.includes(h))) return "either";
    return "reactant";
  }
  if (productHints.some(h => s.includes(h))) return "product";

  const lower = q.toLowerCase();
  if (/reactant|starting material|substrate|reagent|原料|反应物/.test(lower)) return "reactant";
  if (/product|产物|生成物|生成|产生|制得|得到|制备|制取|析出|收集/.test(lower)) return "product";

  return "either";
}
