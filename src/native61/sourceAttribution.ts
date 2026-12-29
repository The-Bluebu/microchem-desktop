export function attribution(r: {
  id: string;
  category: string;
  limitation: string;
  references: { label: string; url?: string }[];
}): {
  sourceId: string;
  citation?: string;
  sourceUrl?: string;
  origin: 'ideal' | 'computed' | 'experiment' | 'literature';
  limitations: string[];
  reviewStatus: 'unreviewed';
} {
  const firstReference = r.references[0];
  let citation: string | undefined;
  if (firstReference && firstReference.label) {
    citation = firstReference.label.length > 2048 ? firstReference.label.slice(0, 2048) : firstReference.label;
  }

  let sourceUrl: string | undefined;
  if (firstReference && firstReference.url) {
    const url = firstReference.url;
    try {
      const parsed = new URL(url);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.username && !parsed.password && url.length <= 2048) {
        sourceUrl = url;
      }
    } catch {
      // invalid URL, sourceUrl remains undefined
    }
  }

  let origin: 'ideal' | 'computed' | 'experiment' | 'literature';
  if (r.category.includes('理想')) {
    origin = 'ideal';
  } else if (r.category.includes('计算')) {
    origin = 'computed';
  } else if (r.category.includes('实验')) {
    origin = 'experiment';
  } else {
    origin = 'literature';
  }

  let limitations: string[];
  const trimmedLimitation = r.limitation.trim();
  if (trimmedLimitation.length > 0) {
    limitations = [trimmedLimitation.slice(0,1024)];
  } else {
    limitations = [];
  }

  return {
    sourceId: r.id,
    citation,
    sourceUrl,
    origin,
    limitations,
    reviewStatus: 'unreviewed',
  };
}
