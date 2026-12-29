export function tokens35(input: string): string[] {
  const out: string[] = [];
  const s = input.normalize("NFKC");
  const re = /\p{Script=Han}+|[\p{Script=Latin}0-9]+/gu;
  let m: RegExpExecArray | null = re.exec(s);
  while (m !== null) {
    const tok = m[0];
    if (/^\p{Script=Han}+$/u.test(tok)) {
      for (const n of [2, 3]) {
        for (let i = 0; i + n <= tok.length; i += 1) {
          out.push(tok.slice(i, i + n));
        }
      }
    } else {
      out.push(tok);
    }
    m = re.exec(s);
  }
  return out;
}
