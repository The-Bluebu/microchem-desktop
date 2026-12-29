export function voteLabel35(value: "exact" | "partial" | "missing" | "ambiguous" | "failed"): string {
  switch (value) {
    case "exact":
      return "完全匹配";
    case "partial":
      return "部分匹配";
    case "missing":
      return "本轮未找到";
    case "ambiguous":
      return "匹配不唯一";
    case "failed":
      return "检索失败";
  }
}
