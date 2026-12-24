// UNTRUSTED_SOURCE: URL git, tarball, arquivo local ou registry não autorizado.
export function untrustedSource(request) {
    if (request.source === "registry")
        return [];
    return [
        {
            code: "UNTRUSTED_SOURCE",
            package: request.name,
            path: [request.name],
            evidence: { source: request.source },
        },
    ];
}
//# sourceMappingURL=untrusted-source.js.map