export function pool36(routes: readonly (readonly string[])[], limit: number): string[] {
  if (limit <= 0 || routes.length === 0) return [];

  const result: string[] = [];
  const seen = new Set<string>();

  // Index for each route's first not-yet-emitted element
  const nextIndex = new Array(routes.length).fill(0);

  // Step 1: emit first element of each route in order (if not duplicate)
  for (let i = 0; i < routes.length; i++) {
    const route = routes[i]!;
    if (route.length > 0) {
      const item = route[0]!;
      if (!seen.has(item)) {
        seen.add(item);
        result.push(item);
        if (result.length >= limit) return result;
      }
      nextIndex[i] = 1;
    }
  }

  // Step 2: fill remaining with depth-discounted consensus then diverse tails
  while (result.length < limit) {
    // Compute depth-discounted scores for each candidate
    const candidates: { item: string; score: number; routeIdx: number; index: number }[] = [];

    for (let i = 0; i < routes.length; i++) {
      const route = routes[i]!;

      while (nextIndex[i] < route.length && seen.has(route[nextIndex[i]]!)) nextIndex[i]++;
      const idx = nextIndex[i];
      if (idx < route.length) {
        const item = route[idx]!;
        if (!seen.has(item)) {
          // Calculate score: depth discount (1/(index+1)) + number of routes that have this item at this position (consensus)
          let consensus = 0;
          for (let j = 0; j < routes.length; j++) {
            const rj = routes[j]!;
            if (rj.length > idx && rj[idx] === item) {
              consensus++;
            }
          }
          const depthDiscount = 1 / (idx + 1);
          const score = depthDiscount + consensus;
          candidates.push({ item, score, routeIdx: i, index: idx });
        }
      }
    }

    if (candidates.length === 0) break;

    // Find max score, tie-break by depth (lower index first), then route order, then item string
    candidates.sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score; // higher score first
      if (a.index !== b.index) return a.index - b.index; // lower depth first
      if (a.routeIdx !== b.routeIdx) return a.routeIdx - b.routeIdx; // earlier route first
      return a.item.localeCompare(b.item);
    });

    const best = candidates[0]!;
    seen.add(best.item);
    result.push(best.item);
    // Advance the index for the route that provided the selected item,
    // but only if that route's current nextIndex equals the selected index
    // (to avoid skipping if multiple same items? But we've removed duplicates,
    // so it's safe to just increment that route's nextIndex by 1)
    if (nextIndex[best.routeIdx] === best.index) {
      nextIndex[best.routeIdx]++;
    }

    if (result.length >= limit) break;
  }

  // Step 3: if still need more, diverse tails: pick from any route beyond its current index,
  // prioritizing by route order and depth, but avoid duplicates.
  if (result.length < limit) {
    // Collect all remaining unseen items from all routes, with priority based on
    // route order then index.
    const remaining: { item: string; routeIdx: number; index: number }[] = [];
    for (let i = 0; i < routes.length; i++) {
      const route = routes[i]!;
      for (let idx = nextIndex[i]; idx < route.length; idx++) {
        const item = route[idx]!;
        if (!seen.has(item)) {
          remaining.push({ item, routeIdx: i, index: idx });
        }
      }
    }
    // Sort by route order, then index (depth), then item string
    remaining.sort((a, b) => {
      if (a.routeIdx !== b.routeIdx) return a.routeIdx - b.routeIdx;
      if (a.index !== b.index) return a.index - b.index;
      return a.item.localeCompare(b.item);
    });

    for (const r of remaining) {
      if (result.length >= limit) break;
      if (!seen.has(r.item)) {
        seen.add(r.item);
        result.push(r.item);
      }
    }
  }

  // Ensure deterministic: result is already deterministic based on input order and scoring.
  // Limit to max 20
  return result.slice(0, Math.min(limit, 20));
}
