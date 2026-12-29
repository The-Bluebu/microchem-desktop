export function measureIntent7(q: string): 'distance' | 'angle' | 'dihedral' | 'cell' | undefined {
  if (typeof q !== 'string') return undefined;
  const text = q.trim();
  if (text.length === 0 || text.length > 512) return undefined;

  // A negative unrelated to measuring (for example “不要重新检索”) must not
  // suppress a later explicit measurement request in the same sentence.
  const negative = /(?:不要|别|无需|不需要|不必|不用|取消|禁止|忽略|跳过|不做|不测|不算)(?:重新|再次)?(?:进行|执行|做|去|给我)?(?:测量|测|计算|求(?:出)?|算)/.test(text);
  if (negative) return undefined;

  const dihedral = /(二面角|扭转角|扭角|dihedral|torsion)/i.test(text);
  const angle = /(键角|夹角|角度|angle)/i.test(text);
  const distance = /(键长|距离|间距|bond\s*length|distance)/i.test(text);
  const cell = /(晶胞参数|晶胞拆解|晶胞|晶格参数|lattice\s*param|unit\s*cell)/i.test(text);

  // A cell can qualify a distance without requesting a second operation.
  if(cell&&distance&&!angle&&!dihedral&&/最小镜像|周期距离/.test(text)&&!/晶胞参数|晶胞拆解|晶格参数/.test(text))return 'distance'
  const hits = [dihedral, angle, distance, cell].filter(Boolean).length;
  if (hits !== 1) return undefined;

  if (dihedral) return 'dihedral';
  if (cell) return 'cell';
  if (angle) return 'angle';
  if (distance) return 'distance';
  return undefined;
}
