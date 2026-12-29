export function phaseLabel(p: string): string {
  const labels: ReadonlyMap<string, string> = new Map<string, string>([
    ["ready", "就绪"],
    ["streaming", "流式"],
    ["tools", "工具"],
    ["checking", "检查"],
    ["done", "完成"],
    ["failed", "失败"],
    ["cancelled", "已取消"],
    ["starting", "启动"],
  ]);
  const label: string | undefined = labels.get(p);
  return label ?? "";
}
