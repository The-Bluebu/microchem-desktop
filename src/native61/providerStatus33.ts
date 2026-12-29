export function providerStatus33(
  model: string,
  available: readonly string[],
  stream: boolean,
  tools: boolean,
): string {
  const found = available.some((m) => m === model);
  const visibility = found ? "模型可见" : "未列出";
  const streamLabel = stream ? "已配置流式" : "未配置流式";
  const toolsLabel = tools ? "已配置工具" : "未配置工具";
  const settingsNote = "（仅表示配置项，未经测试）";
  return `${model}：${visibility}；${streamLabel}；${toolsLabel}${settingsNote}`;
}
