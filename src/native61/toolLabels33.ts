export function toolLabels33(action: string): string {
  const labels: Record<string, string> = {
    explain: "解释",
    molecule: "分子",
    plan: "计划",
    structure: "结构",
    dilution: "稀释",
    exercise: "练习",
    equation: "方程",
    scene: "场景",
  };
  const key = action.trim().toLowerCase();
  const label = labels[key];
  return Object.hasOwn(labels,key) && label !== undefined ? label : "未知任务";
}
