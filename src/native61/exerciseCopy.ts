export function readExercise(text: string, ids: readonly string[]): { id: string; title: string; prompt: string } | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length !== 3 || !['id','title','prompt'].every(k=>keys.includes(k))) return null;
    for (const key of keys) {
      if (typeof obj[key] !== 'string') return null;
    }
    const id = obj.id as string;
    const titleRaw = obj.title as string;
    const promptRaw = obj.prompt as string;
    if (!ids.includes(id)) return null;
    const title = titleRaw.trim();
    const prompt = promptRaw.trim();
    if (title.length < 1 || title.length > 80 || prompt.length < 1 || prompt.length > 400) return null;
    const forbidden = (s: string) => /\p{Cc}/u.test(s) || s.length === 0 || /[<>]/.test(s) || /https?:\/\//i.test(s);
    if (forbidden(titleRaw) || forbidden(promptRaw)) return null;
    return { id, title, prompt };
  } catch {
    return null;
  }
}
