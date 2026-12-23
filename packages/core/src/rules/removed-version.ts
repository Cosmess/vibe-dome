// REMOVED_VERSION: a versão consta no histórico, mas foi retirada (despublicada no npm,
// yanked no PyPI).

import { finding, type Rule } from "./context.ts";

export const removedVersion: Rule = (context) => {
  const { metadata, requestedExact } = context;
  if (!metadata || !requestedExact) return [];
  if (metadata.removedVersions.has(requestedExact)) {
    return [finding(context, "REMOVED_VERSION", { reason: "unpublished" }, requestedExact)];
  }
  if (metadata.versions.get(requestedExact)?.yanked) {
    return [finding(context, "REMOVED_VERSION", { reason: "yanked" }, requestedExact)];
  }
  return [];
};
