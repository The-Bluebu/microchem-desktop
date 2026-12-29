export function planLabels(items: readonly { kind: string; query?: string }[]): string[] {
  return items.map((item, index) => {
    const raw = item.query ?? "";
    const query = raw.trim();
    let kindLabel: string;
    switch (item.kind) {
      case "molecule":
        kindLabel = "分子";
        break;
      case "crystal":
        kindLabel = "晶体";
        break;
      case "animation":
        kindLabel = "反应动画";
        break;
      case "phosphate": kindLabel = "磷酸滴定"; break;
      case "nitrogenDimer": kindLabel = "二氧化氮二聚平衡"; break;
      case "dilution":
        kindLabel = "稀释实验";
        break;
      default:
        kindLabel = "未知";
        break;
    }
    const title = `${index + 1}. ${kindLabel}`;
    return query ? `${title} · ${query}` : title;
  });
}
