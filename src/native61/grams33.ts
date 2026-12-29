export function grams33(input: string, n = 2): string[] {
  if(!Number.isInteger(n)||n<1||n>4)return []
  const matches = input.match(/[一-龥]+|[A-Za-z0-9]+/g) || [];
  const result: string[] = [];
  for (const chunk of matches) {
    if (/[一-龥]/.test(chunk)) {
      if (chunk.length < n) {
        result.push(chunk);
      } else {
        for (let i = 0; i <= chunk.length - n; i++) {
          result.push(chunk.slice(i, i + n));
        }
      }
    } else {
      result.push(chunk);
    }
  }
  return result;
}
