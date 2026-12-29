/**
 * Return a Chinese stoichiometric search label for a small set of
 * binary covalent formulas: B, C, N, P or S combined with F or Cl
 * (1–6 halogen atoms), but only for formulas that appear in the
 * verified VSEPR lesson set.
 */
import profiles from './semantic7.json'
const verified=new Set(Object.values(profiles).flatMap(p=>'moduleId' in p&&p.moduleId==='molecular-geometry'&&'subject' in p&&typeof p.subject==='string'?[p.subject.normalize('NFKC')]:[]))
export function formulaTag7(formula: string): string[] {
  if (typeof formula !== "string" || formula.length === 0) return [];

  // Normalize Unicode subscript digits (U+2080–U+2089) only.
  let normalized = "";
  for (const ch of formula) {
    const code = ch.codePointAt(0)!;
    if (code >= 0x2080 && code <= 0x2089) {
      normalized += String.fromCharCode(0x30 + (code - 0x2080));
    } else {
      normalized += ch;
    }
  }

  // Reject whitespace, charges, separators and any non-formula characters.
  if(!verified.has(normalized))return []

  const match = /^(B|C|N|P|S)(F|Cl)([1-6])?$/.exec(normalized);
  if (!match) return [];

  // Called only for a formula bound to a native VSEPR scenario.
  const center=({B:'硼',C:'碳',N:'氮',P:'磷',S:'硫'} as Record<string,string>)[match[1]!]
  if(!center||!match[3])return []
  return ['〇一二三四五六'[Number(match[3])]!+(match[2]==='Cl'?'氯':'氟')+'化'+center]
}
