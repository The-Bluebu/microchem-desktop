export function branches35(routes: string[][], limit = 12): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(...routes.map(r => r.length));
  let added = 0;
  for (let pos = 0; pos < maxLen && added < limit; pos++) {
    for (let r = 0; r < routes.length && added < limit; r++) {
      const route = routes[r];
      if (route === undefined || pos >= route.length) continue;
      const branch = route[pos];
      if (branch === undefined || branch === "" || seen.has(branch)) continue;
      seen.add(branch);
      result.push(branch);
      added++;
    }
  }
  return result;
}
