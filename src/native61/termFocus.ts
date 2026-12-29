export function focusTerms(query: string): string[] {
  const source = query.trim();
  if (source.length === 0) return [];

  const results: string[] = [];
  const seen = new Set<string>([source]);

  const push = (raw: string): void => {
    const term = raw.trim();
    if (term.length < 2 || term.length > 80) return;
    if (seen.has(term)) return;
    seen.add(term);
    results.push(term);
  };

  const leading = [
    /^(?:请问|请|想问一下|想问|我想问|想请教一下|想请教|请教一下|请教|麻烦问一下|麻烦问|帮我查一下|帮我查|帮忙查一下|老师好|老师|你好|您好)[\s,，。:：]*/u,
    /^(?:谁能告诉我|告诉我|解释一下|解释|说明一下|说明|介绍一下|介绍|讲讲|讲讲看|说一下|说说)[\s,，。:：]*/u,
  ];
  const trailing = [
    /[\s,，。、:：;；!！?？…~～]*(?:是什么|是哪些|有哪些|是什么呢|是啥|是哪个|吗|呢|啊|呀|吧|哦|么|嘛|请问|好吗|对不对|对不对呢|对不对呀|是否|可以吗|行吗)?[\s,，。、:：;；!！?？…~～]*$/u,
  ];

  let current = source;
  let changed = true;
  while (changed) {
    changed = false;
    for (const re of leading) {
      const next = current.replace(re, "");
      if (next !== current) {
        current = next;
        changed = true;
        push(current);
      }
    }
  }

  const strippedTrailing = current.replace(trailing[0] ?? /$/u, "").trim();
  if (strippedTrailing !== current) {
    current = strippedTrailing;
    push(current);
  }

  const shiIndex = source.indexOf("是什么");
  if (shiIndex > 0) {
    push(source.slice(0, shiIndex));
  }

  for (const base of [current, source]) {
    const deMatch = /^(.+?)的(.+)$/u.exec(base);
    if (deMatch) {
      const left = deMatch[1];
      const right = deMatch[2];
      if (left !== undefined && right !== undefined) {
        if (/^(电解|燃烧|水解|分解|溶解|氧化|还原)$/.test(right)) push(right + left);
        push(left + right);
      }
    }
  }

  return results;
}
