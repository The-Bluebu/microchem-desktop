export function failureKind(query: string, rank: number, returned: number): string {
  if (rank >= 1 && rank <= 5) {
    return "命中";
  }

  if (rank > 5) {
    return "排序";
  }

  if (returned === 0) {
    return "无结果判断";
  }

  const ambiguity = ["之一", "同系物", "金属阳离子"];
  if (ambiguity.some((cue) => query.includes(cue))) {
    return "歧义处理";
  }

  const roleWords = ["产物", "生成", "阴极", "阳极"];
  if (roleWords.some((word) => query.includes(word))) {
    return "意图理解";
  }

  const entityCues = ["化学式", "形", "原子"];
  if (/[A-Z]/.test(query)||entityCues.some((cue) => query.includes(cue))) {
    return "实体识别";
  }

  return "候选召回";
}
