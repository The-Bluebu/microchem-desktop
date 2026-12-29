export function recall7(
  query: string,
  rows: readonly { id: string; text: string }[],
): { id: string; score: number }[] {
  const ALNUM = /[A-Za-z0-9]+/g;
  const HAN_RUN = /\p{Script=Han}+/gu;

  // Uninformative teacher directives/requests stripped from text before indexing.
  const NOISE: readonly RegExp[] = [
    /(?:请|麻烦|请帮我|帮我|给我|帮忙|劳驾|能否|能不能|可否|可以|请你|请老师|老师请|老师帮我|请帮忙|帮忙看看|请看看|请写出|请回答|请解答|请说明|请判断|请选择|请计算|请分析|请简述|请详细说明|请简要说明|请列出|请给出|请用|请按|请根据|请你帮我|请帮我看看)[^\n。；;!！?？]*?(?:答案|回答|解答|谢谢|谢谢老师|拜托)?[。；;!！?？]?/g,
    /(?:谢谢|感谢|多谢|麻烦了|辛苦|辛苦了|好的|明白|收到|再见)[。；;!！?？]?/g,
    /(?:请问|问一下|我想知道|想知道|请教)[，,：: ]*/g,
  ];

  const clean = (s: string): string => {
    let t = s;
    for (const re of NOISE) t = t.replace(re, ' ');
    return t;
  };

  const tokenize = (raw: string): string[] => {
    const t = clean(raw);
    const out: string[] = [];
    for (const m of t.matchAll(ALNUM)) out.push('A:' + m[0]);
    for (const m of t.matchAll(HAN_RUN)) {
      const run = m[0];
      const chars = [...run];
      for (let n = 2; n <= 3; n++) {
        for (let i = 0; i + n <= chars.length; i++) {
          out.push('H:' + chars.slice(i, i + n).join(''));
        }
      }
    }
    return out;
  };

  const qTokens = tokenize(query);
  if (qTokens.length === 0 || rows.length === 0) return [];

  const qTf = new Map<string, number>();
  for (const t of qTokens) qTf.set(t, (qTf.get(t) ?? 0) + 1);

  const docs: { id: string; tf: Map<string, number>; len: number }[] = [];
  const df = new Map<string, number>();
  let totalLen = 0;

  for (const row of rows) {
    const toks = tokenize(row.text);
    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    for (const t of tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    totalLen += toks.length;
    docs.push({ id: row.id, tf, len: toks.length });
  }

  const N = docs.length;
  const avgdl = totalLen / N || 1;
  const k1 = 1.5;
  const b = 0.75;

  const scored = docs.map((d) => {
    let score = 0;
    const denomBase = k1 * (1 - b + b * (d.len / avgdl));
    for (const [q, qCount] of qTf) {
      const f = d.tf.get(q);
      if (!f) continue;
      const n = df.get(q) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      const tfPart = (f * (k1 + 1)) / (f + denomBase);
      score += (idf > 0 ? idf : 0) * tfPart * qCount;
    }
    return { id: d.id, score };
  });

  return scored
    .filter((r) => r.score > 0)
    .sort((a, b2) => (b2.score - a.score) || (a.id < b2.id ? -1 : a.id > b2.id ? 1 : 0));
}
