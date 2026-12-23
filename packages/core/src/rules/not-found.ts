// NOT_FOUND: o nome não existe no registry, não tem nada instalável, ou a versão exata
// pedida nunca existiu.

import { finding, type Rule } from "./context.ts";

export const notFound: Rule = (context) => {
  const { metadata, requestedExact } = context;
  if (metadata === null) return [finding(context, "NOT_FOUND", { reason: "name" })];
  if (!metadata.exists) {
    return [
      finding(context, "NOT_FOUND", {
        reason: metadata.unpublished ? "unpublished" : "no-installable-version",
      }),
    ];
  }
  if (
    requestedExact &&
    !metadata.versions.has(requestedExact) &&
    !metadata.removedVersions.has(requestedExact)
  ) {
    return [finding(context, "NOT_FOUND", { reason: "version" }, requestedExact)];
  }
  return [];
};
