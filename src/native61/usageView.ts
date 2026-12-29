export function usageLabel(spent: number, limit: number): string {
  if (limit === 0) {
    return `${spent} / 未设上限`;
  }
  const remaining = Math.max(0, limit - spent);
  return `${spent} / ${limit}，剩余 ${remaining}`;
}
