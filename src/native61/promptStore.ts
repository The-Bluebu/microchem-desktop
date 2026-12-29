export type Prompt = {
  id: string;
  category: string;
  text: string;
  favorite: boolean;
  custom: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const validText = (text: unknown): text is string =>
  typeof text === 'string' && text.trim().length >= 1 && text.trim().length <= 512;

const toPrompt = (value: unknown): Prompt | null => {
  if (!isRecord(value)) return null;
  const { id, category, text, favorite, custom } = value;
  if (typeof id !== 'string' || id.length === 0) return null;
  if (typeof category !== 'string') return null;
  if (!validText(text)) return null;
  if (typeof favorite !== 'boolean' || typeof custom !== 'boolean') return null;
  return { id, category, text, favorite, custom };
};

export function restore(raw: string | null, defaults: Prompt[]): Prompt[] {
  const builtinById = new Map<string, Prompt>();
  for (const prompt of defaults) {
    const clean = toPrompt(prompt);
    if (clean === null || clean.custom) continue;
    if (!builtinById.has(clean.id)) builtinById.set(clean.id, clean);
  }

  const ids = new Set<string>();
  const result: Prompt[] = [];

  const add = (candidate: Prompt | null): void => {
    if (candidate === null || ids.has(candidate.id)) return;
    ids.add(candidate.id);
    result.push(candidate);
  };

  let parsed: unknown = null;
  if (raw !== null) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  if (Array.isArray(parsed)) {
    for (const entry of parsed) {
      const prompt = toPrompt(entry);
      if (prompt === null || ids.has(prompt.id)) continue;
      const builtin = builtinById.get(prompt.id);
      if (builtin !== undefined) {
        add({ ...builtin, favorite: prompt.favorite });
      } else if (!prompt.custom) {
        continue;
      } else {
        add(prompt);
      }
    }
  }

  for (const builtin of builtinById.values()) add(builtin);
  return result;
}

export function change(
  rows: Prompt[],
  id: string,
  action: 'favorite' | 'delete' | 'edit',
  text?: string,
): Prompt[] {
  const target = rows.find((row) => row.id === id);
  if (target === undefined) return rows;
  if (action === 'favorite') {
    return rows.map((row) => (row.id === id ? { ...row, favorite: !row.favorite } : row));
  }
  if (!target.custom) return rows;
  if (action === 'delete') return rows.filter((row) => row.id !== id);
  if (text === undefined) return rows;
  const trimmed = text.trim();
  if (trimmed.length < 1 || trimmed.length > 512) return rows;
  return rows.map((row) => (row.id === id ? { ...row, text: trimmed } : row));
}
