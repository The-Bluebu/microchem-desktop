export function routePath33(
  moduleId: string,
  scenarioId: string,
  lessonId?: string
): string {
  const allowedModules = [
    "molecular-geometry",
    "unit-cell",
    "crystal-packing",
    "organic-geometry",
    "structure-property",
  ];
  if (!allowedModules.includes(moduleId)) {
    throw new Error("Invalid moduleId");
  }
  const segmentPattern = /^[A-Za-z0-9_-]{1,120}$/;
  if (!segmentPattern.test(scenarioId)) {
    throw new Error("Invalid scenarioId");
  }
  if (lessonId !== undefined && !segmentPattern.test(lessonId)) {
    throw new Error("Invalid lessonId");
  }
  return lessonId !== undefined
    ? `#/workbench/${moduleId}/${scenarioId}/${lessonId}`
    : `#/workbench/${moduleId}/${scenarioId}`;
}
