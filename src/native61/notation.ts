export function norm(s: string): string {
  let out = "";
  for (const c of s.normalize("NFKC")) {
    if (!/\s/.test(c)) {
      out += c === "−" ? "-" : c;
    }
  }
  return out.replace(/<=>/g, "⇌").replace(/->/g, "→");
}
