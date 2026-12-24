// Contrato do core (docs/SPEC.md, "Contrato do core").
//
// O core devolve códigos e evidências; o texto para o usuário é montado fora dele.

export type Ecosystem = "npm" | "pypi";

export type PackageSource = "registry" | "git" | "url" | "file";

export interface PackageRequest {
  ecosystem: Ecosystem;
  name: string;
  /** Range ou versão pedida; ausente significa a última versão. */
  range?: string;
  /** Extras do PyPI: `uvicorn[standard]` traz dependências a mais. */
  extras?: string[];
  source: PackageSource;
}

export const REASON_CODES = [
  "NOT_FOUND",
  "KNOWN_MALWARE",
  "LOOKALIKE",
  "IMPORT_NAME",
  "NEW_PACKAGE",
  "FRESH_VERSION",
  "REMOVED_VERSION",
  "INSTALL_SCRIPT",
  "UNTRUSTED_SOURCE",
  "UNVERIFIABLE",
  "CANARY",
] as const;

export type ReasonCode = (typeof REASON_CODES)[number];

export type Evidence = Record<string, string | number | boolean>;

export interface Finding {
  code: ReasonCode;
  package: string;
  version?: string;
  /** Caminho na árvore até o pacote; o primeiro é o pacote pedido. */
  path: string[];
  evidence: Evidence;
}

export interface Suggestion {
  name: string;
  version?: string;
  command?: string;
}

export interface Verdict {
  decision: "allow" | "deny";
  findings: Finding[];
  suggestion?: Suggestion;
  offline: boolean;
}
