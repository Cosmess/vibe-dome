// NEW_PACKAGE: criado há menos de 30 dias e pouco usado.
// No PyPI, sem downloads confiáveis, "pouco usado" é estar fora da lista de populares.

import { ageInDays, finding, type Rule } from "./context.ts";

export const newPackage: Rule = (context) => {
  const { metadata, limits, popular, weeklyDownloads } = context;
  if (!metadata?.exists || popular) return [];
  const age = ageInDays(metadata.createdAt, context.now);
  if (age === null || age >= limits.newPackageMaxAgeDays) return [];
  if (weeklyDownloads !== null && weeklyDownloads >= limits.newPackageMaxWeeklyDownloads) return [];
  const evidence: Record<string, number> = { ageDays: Math.floor(age) };
  if (weeklyDownloads !== null) evidence.weeklyDownloads = weeklyDownloads;
  return [finding(context, "NEW_PACKAGE", evidence)];
};
