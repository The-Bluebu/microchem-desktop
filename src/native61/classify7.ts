export function classify7(lines: readonly string[]): { conditions: string[]; phenomena: string[]; objectives: string[] } {
  const conditions: string[] = [];
  const phenomena: string[] = [];
  const objectives: string[] = [];
  const seen = { conditions: new Set<string>(), phenomena: new Set<string>(), objectives: new Set<string>() };

  const conditionRe = /(保持|条件|前提|假设|约束|控制变量|相同|一致|不变|恒定|适宜|适量|一定|适量|密闭|隔绝|避免|防止|充分|均匀|同时|分别|只在|仅当|除.{0,6}外|对照)/;
  const phenomenonRe = /(产生|出现|变成|变(亮|暗|红|黄|蓝|绿|黑|白|紫|浊|浑)|冒泡|沉淀|放热|吸热|燃烧|沸腾|溶解|凝固|熔化|汽化|液化|发光|发热|变色|浑浊|气泡|气味|生成|析出|上升|下降|膨胀|收缩|振荡|漂白|褪色)/;
  const objectiveRe = /(实验目的|目的|为了|旨在|用于|便于|用来|据此|以此|比较|对照|判断|解释|验证|探究|观察|测定|测量|检验|证明|说明|认识|了解|理解|掌握|学会|培养)/;

  for (const line of lines) {
    const src = line;
    if (conditionRe.test(src) && !seen.conditions.has(src)) {
      seen.conditions.add(src);
      conditions.push(src);
    }
    if (phenomenonRe.test(src) && !seen.phenomena.has(src)) {
      seen.phenomena.add(src);
      phenomena.push(src);
    }
    if (objectiveRe.test(src) && !seen.objectives.has(src)) {
      seen.objectives.add(src);
      objectives.push(src);
    }
  }

  return { conditions, phenomena, objectives };
}
