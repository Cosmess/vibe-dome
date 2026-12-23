// UNTRUSTED_SOURCE: URL git, tarball, arquivo local ou registry não autorizado.

import type { Finding, PackageRequest } from "../types.ts";

export function untrustedSource(request: PackageRequest): Finding[] {
  if (request.source === "registry") return [];
  return [
    {
      code: "UNTRUSTED_SOURCE",
      package: request.name,
      path: [request.name],
      evidence: { source: request.source },
    },
  ];
}
