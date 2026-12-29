type ResumeAction = 'decide' | 'plan' | 'molecule' | 'exercise' | 'structure' | 'dilution' | 'explain' | 'scene' | 'equation' | 'measure';

export function readResume(raw: string | null): { query: string; action: ResumeAction } | null {
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const keys = Object.keys(parsed);
  if (keys.length !== 2) return null;
  if (!keys.includes('query') || !keys.includes('action')) return null;
  const rec = parsed as Record<string, unknown>;
  const q = rec['query'];
  const a = rec['action'];
  if (typeof q !== 'string' || typeof a !== 'string') return null;
  if (a !== 'decide' && a !== 'plan' && a !== 'molecule' && a !== 'exercise' && a !== 'dilution' && a !== 'structure' && a !== 'explain' && a !== 'scene' && a !== 'equation' && a !== 'measure') return null;
  const trimmed = q.trim();
  const len = trimmed.length;
  if (len < 1 || len > 512) return null;
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return { query: trimmed, action: a };
}
