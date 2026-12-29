export function hintRows33(
  rows: readonly { title: string; kind: string; review: string }[],
): string[] {
  const labels: string[] = [];
  let index = 0;
  while (index < rows.length && labels.length < 5) {
    const row = rows[index];
    index += 1;
    if (row === undefined) {
      continue;
    }
    const title = row.title.trim();
    const review = row.review.trim();
    const kind = row.kind.trim();
    const parts: string[] = [];
    if (title.length > 0) {
      parts.push(title);
    }
    if (kind.length > 0) {
      parts.push(`（${kind}）`);
    }
    if (review.length > 0) {
      parts.push(review);
    }
    const label = parts.join(" ");
    if (label.length > 0) {
      labels.push(label);
    }
  }
  return labels;
}
