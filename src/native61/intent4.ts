export function intent4(text: string): boolean {
  // Normalize: remove spaces and punctuation
  const normalized = text.replace(/[\s，。！？、；：“”"'（）()[\]【】]/g, '');

  // Check for negation-like patterns
  const negationPatterns = [
    '不要', '无需', '不用', '没有', '不是', '禁止', '拒绝',
    '不需要', '不必', '勿'
  ];
  for (const neg of negationPatterns) {
    if (normalized.includes(neg)) {
      return false;
    }
  }

  // Patterns indicating only asking for formula, molecule, or crystal
  const staticPatterns = [
    '化学式', '分子式', '结构式', '分子结构', '晶体结构',
    '摩尔质量', '相对分子质量', '方程式', '反应式',
    '电子式', '结构简式', '键线式', '球棍模型', '比例模型',
    '化学方程式', '离子方程式', '电离方程式'
  ];
  for (const pat of staticPatterns) {
    if (normalized.includes(pat)) {
      return false;
    }
  }

  // Keywords indicating interactive chemistry experiment workspace
  const keywords = [
    '演示实验', '互动实验', '交互实验', '模拟实验', '虚拟实验',
    '可调模拟', '可调节模拟', '可调整模拟', '可调仿真', '可调节仿真',
    '观察曲线', '曲线变化', '观察变化', '动态变化',
    '调节浓度', '调整浓度', '改变浓度', '浓度调节',
    '调节温度', '调整温度', '改变温度', '温度调节',
    '调节压强', '调整压强', '改变压强', '压强调节',
    '调节体积', '调整体积', '改变体积', '体积调节',
    '调节pH', '调整pH', '改变pH', 'pH调节',
    '调节量', '调整量', '改变量',
    '拖动', '滑动条', '滑块', '按钮', '实时',
    '观察现象', '观察反应', '可视化', '操作',
    '实验工作台', '实验台', '工作区', '工作空间'
  ];

  for (const kw of keywords) {
    if (normalized.includes(kw)) {
      return true;
    }
  }

  // Additional patterns: require both an interactive verb and an experiment-related noun
  const interactiveVerbs = ['调节', '调整', '改变', '控制', '拖动', '滑动', '操作', '演示', '模拟', '仿真'];
  const experimentNouns = ['浓度', '温度', '压强', '体积', 'pH', '反应物', '生成物', '速率', '平衡', '实验', '曲线', '现象'];

  let hasVerb = false;
  for (const v of interactiveVerbs) {
    if (normalized.includes(v)) {
      hasVerb = true;
      break;
    }
  }
  if (!hasVerb) return false;

  let hasNoun = false;
  for (const n of experimentNouns) {
    if (normalized.includes(n)) {
      hasNoun = true;
      break;
    }
  }
  return hasNoun;
}
