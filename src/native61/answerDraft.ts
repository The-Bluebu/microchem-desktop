export function readDraft(text: string): { title: string; equation: string } | null {
  const fence = /^```json\n([\s\S]*?)\n```$/;
  const match = text.match(fence);
  const body = match ? match[1]! : text;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length !== 2) return null;
  if (!("title" in obj) || !("equation" in obj)) return null;
  const title = obj.title;
  const equation = obj.equation;
  if (typeof title !== "string" || typeof equation !== "string") return null;
  if (!title.trim() || !equation.trim()) return null;
  if (title.length > 100 || equation.length > 500) return null;
  const ctrl = /\p{Cc}/u;
  if (ctrl.test(title) || ctrl.test(equation)) return null;
  return { title, equation };
}
