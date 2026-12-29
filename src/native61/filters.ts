export function filterHits<T extends { resource: { kind: string; review: string; facts: string[] } }>(
  rows: T[],
  kind: string,
  review: string,
  topic: string,
): T[] {
  const trimmedTopic = topic.trim();

  return rows.filter((row) => {
    const { resource } = row;

    if (kind.length > 0 && resource.kind !== kind) {
      return false;
    }

    if (review.length > 0 && !resource.review.includes(review)) {
      return false;
    }

    if (trimmedTopic.length > 0) {
      let matched = false;
      for (const fact of resource.facts) {
        if (fact.includes(trimmedTopic)) {
          matched = true;
          break;
        }
      }
      if (!matched) {
        return false;
      }
    }

    return true;
  });
}
