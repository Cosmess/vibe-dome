// Contexto que o motor monta para as regras. Cada regra é uma função pura dele.
export function finding(context, code, evidence, version) {
    const out = {
        code,
        package: context.request.name,
        path: context.path,
        evidence,
    };
    if (version)
        out.version = version;
    return out;
}
export const DAY = 86_400_000;
export function ageInDays(date, now) {
    return date ? (now.getTime() - date.getTime()) / DAY : null;
}
//# sourceMappingURL=context.js.map