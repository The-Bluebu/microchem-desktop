/**
 * capMenu7
 *
 * 将字段说明以 "|" 拼接为菜单字符串。
 * 保留完整字段说明（不截断），先去重，再按顺序拼接：
 *   1. 优先使用 preferred 中存在的自身 key（按 preferred 顺序）；
 *   2. 依次附加其他自身 key（按 groups 自身 key 的插入顺序）。
 * 若加入某一条后总字符数超过 limit，则跳过该条（不截断），继续尝试后续条目。
 *
 * @param groups - 字段映射：key 为字段名，value 为字段说明。仅使用对象自身可枚举 key。
 * @param preferred - 优先 key 列表，按给定顺序尝试；其中不在 groups 自身 key 中的项会被忽略。
 * @param limit - 总字符数上限（0 不包含任何项）。
 * @returns 以 "|" 连接的字符串。
 */
export function capMenu7(
  groups: Record<string, string>,
  preferred: string[],
  limit: number,
): string {
  if(!Number.isFinite(limit)||limit<=0)return ''
  const ownKeys: string[] = Object.keys(groups);
  const ownKeySet: ReadonlySet<string> = new Set<string>(ownKeys);

  const orderedKeys: string[] = [];
  const seen: Set<string> = new Set<string>();

  for (const key of preferred) {
    if (ownKeySet.has(key) && !seen.has(key)) {
      seen.add(key);
      orderedKeys.push(key);
    }
  }

  for (const key of ownKeys) {
    if (!seen.has(key)) {
      seen.add(key);
      orderedKeys.push(key);
    }
  }

  const result: string[] = [];
  let length: number = 0;
  const hasLimit: boolean = Number.isFinite(limit) && limit > 0;

  for (const key of orderedKeys) {
    const description: string = groups[key] as string;
    const entry: string = description;
    const entryLength: number = entry.length;
    const separatorLength: number = result.length > 0 ? 1 : 0;
    const nextLength: number = length + separatorLength + entryLength;

    if (hasLimit && nextLength > limit) {
      continue;
    }

    result.push(entry);
    length = nextLength;
  }

  return result.join("|");
}
