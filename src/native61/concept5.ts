/**
 * Maps known concept identifiers to verified Chinese descriptors.
 * Unknown or inherited keys (e.g. "constructor", "__proto__") return an empty array.
 */
export function concept5(id: string): string[] {
  switch (id) {
    case "reasoning:packing-sc":
      return ["简单立方逐层堆积","立方晶胞"];
    case "reasoning:packing-bcc":
      return ["体心立方逐层堆积","体心堆积"];
    case "reasoning:packing-fcc":
      return ["面心立方逐层堆积","面心堆积"];
    case "reasoning:packing-hcp":
      return ["六方最密堆积","六方堆积"];
    case "reasoning:property-h2o":
      return ["水分子结构与沸点","水的沸点"];
    case "reasoning:property-nacl-molecular":
      return ["氯化钠与分子晶体比较","氯化钠晶体"];
    case "tab:library":
      return ["反应检索","反应式查询"];
    case "tab:textbooks":
      return ["教材章节","按章节查找"];
    case "tab:jiangsu":
      return ["江苏化学专题","江苏教材专题"];
    case "tab:review":
      return ["核对反应审核记录","来源审核"];
    case "tab:thermal":
      return ["热化学与反应热","反应热"];
    case "tab:experiments":
      return ["交互实验工作台","实验模拟"];
    case "tab:equation":
      return ["编辑化学方程式","方程式编辑"];
    default:
      return [];
  }
}
