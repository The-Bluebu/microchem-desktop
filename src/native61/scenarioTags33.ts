export function scenarioTags33(row: {
  type: string;
  formula?: string;
  molecularGeometry?: string;
  centralAtom?: string;
  lattice?: string;
  structureName?: string;
  idealAngle?: string;
}): string[] {
  const tags: string[] = [];
  if (row.formula) tags.push(row.formula);
  if (row.molecularGeometry) tags.push(row.molecularGeometry);
  if (row.centralAtom) tags.push(row.centralAtom);
  if (row.lattice) tags.push(row.lattice);
  if (row.structureName) tags.push(row.structureName);
  if (row.idealAngle) tags.push(row.idealAngle);
  if (row.type === "unit-cell") tags.push("晶胞");
  if (row.type === "vsepr") tags.push("分子构型");
  return tags;
}
