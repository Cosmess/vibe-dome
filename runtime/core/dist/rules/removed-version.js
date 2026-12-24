// REMOVED_VERSION: a versão consta no histórico, mas foi retirada (despublicada no npm,
// yanked no PyPI).
import { finding } from "./context.js";
export const removedVersion = (context) => {
    const { metadata, requestedExact } = context;
    if (!metadata || !requestedExact)
        return [];
    if (metadata.removedVersions.has(requestedExact)) {
        return [finding(context, "REMOVED_VERSION", { reason: "unpublished" }, requestedExact)];
    }
    if (metadata.versions.get(requestedExact)?.yanked) {
        return [finding(context, "REMOVED_VERSION", { reason: "yanked" }, requestedExact)];
    }
    return [];
};
//# sourceMappingURL=removed-version.js.map